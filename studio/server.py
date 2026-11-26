"""Amy portfolio studio: prompt an AI agent to edit the 3D model page, preview, then Keep or Undo.

Two listeners (stdlib only):
  127.0.0.1:4510  the live site (site/ of the main checkout), Cache-Control: no-cache so a kept change shows
                  on the next reload. Tailscale serves it as https://<host>:4510/model/
  127.0.0.1:4512  the studio: UI (/), the staging copy (/preview/...), and the API (/api/...).
                  Tailscale serves it as https://<host>:4512/  (tailnet only)

Flow: a prompt runs Claude Code headless in the staging worktree (branch `studio`, cwd site/model, file tools
only, no shell). Follow-up prompts continue the same Claude session until the change is kept or undone.
Keep = one commit on `studio`, fast-forwarded into the main checkout (live). Undo = reset staging to main.
Revert = `git revert` of a kept studio commit on main. Anything the agent touches outside site/model is
discarded before you see the preview.

Access: requests must come through Tailscale serve from an allowed tailnet login (Tailscale-User-Login header),
or carry the local token in studio/.token (for tests on this Mac). POSTs also need a same-origin JSON request.
"""
import json, os, re, secrets, shutil, signal, subprocess, sys, threading, time, traceback
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
CFG = json.loads((HERE / "config.json").read_text())
STAGE = Path(os.path.expanduser(CFG["stage_dir"]))
SCOPE = CFG.get("scope", "site/model/")
ALLOWED = set(CFG.get("allowed_logins", []))
CLAUDE = shutil.which("claude") or "/opt/homebrew/bin/claude"
MODEL = CFG.get("model", "")                       # Claude Code model alias for the agent (e.g. "opus"); "" = Claude Code's default
PUBLISH = CFG.get("publish", False)                # after Keep / Revert, publish the page to Vercel (studio/publish.sh)
STATE_F = HERE / ".state.json"
TOKEN_F = HERE / ".token"
if not TOKEN_F.exists():
    TOKEN_F.write_text(secrets.token_urlsafe(24)); os.chmod(TOKEN_F, 0o600)
TOKEN = TOKEN_F.read_text().strip()
AUTHOR = ["-c", "user.name=Eric Weng", "-c", "user.email=122854008+erictweng@users.noreply.github.com"]

SYSTEM = (HERE / "agent_prompt.md").read_text()
UPLOADS = HERE / "uploads"; UPLOADS.mkdir(exist_ok=True)
IMG_DIR = "assets/img"                      # inside SCOPE: where attached pictures land in the page copy
MAX_IMGS, MAX_IMG_BYTES, MAX_BODY = 6, 15_000_000, 80_000_000


# ------------------------------------------------------------------ pictures attached to a prompt
def sniff(b):
    if b[:8] == b"\x89PNG\r\n\x1a\n": return "png"
    if b[:3] == b"\xff\xd8\xff": return "jpg"
    if b[:6] in (b"GIF87a", b"GIF89a"): return "gif"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP": return "webp"
    if b[4:8] == b"ftyp" and b[8:12] in (b"heic", b"heix", b"hevc", b"mif1", b"msf1"): return "heic"
    return None


def save_images(items):
    """data URLs from the chat -> files in studio/uploads (HEIC -> JPEG, longest side <= 2000 px)."""
    out = []
    for i, it in enumerate(items[:MAX_IMGS]):
        data = str(it.get("data", ""))
        raw = __import__("base64").b64decode(data.split(",", 1)[-1], validate=False)
        if len(raw) > MAX_IMG_BYTES: raise RuntimeError(f"{it.get('name') or 'picture'} is over 15 MB")
        kind = sniff(raw)
        if not kind: raise RuntimeError(f"{it.get('name') or 'picture'} isn't a PNG, JPEG, GIF, WebP or HEIC picture")
        stem = re.sub(r"[^a-z0-9]+", "-", Path(str(it.get("name") or "picture")).stem.lower()).strip("-")[:40] or "picture"
        name = f"{time.strftime('%Y%m%d-%H%M%S')}-{i}-{stem}"
        fp = UPLOADS / f"{name}.{kind}"; fp.write_bytes(raw)
        if kind == "heic":                      # browsers and the agent can't read HEIC
            jp = UPLOADS / f"{name}.jpg"
            subprocess.run(["sips", "-s", "format", "jpeg", str(fp), "--out", str(jp)], capture_output=True, check=True)
            fp.unlink(); fp = jp
        if fp.suffix in (".jpg", ".png", ".webp"):
            subprocess.run(["sips", "-Z", "2000", str(fp)], capture_output=True)   # no-op when already smaller
        out.append(fp.name)
    return out


def git(*a, cwd=REPO, check=True):
    r = subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"git {' '.join(a)}: {r.stderr.strip() or r.stdout.strip()}")
    return r.stdout.strip()


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ------------------------------------------------------------------ state
LOCK = threading.RLock()
S = {"busy": False, "session": None, "events": [], "seq": 0, "history": [], "pending": None, "proc": None}


def save():
    with LOCK:
        STATE_F.write_text(json.dumps({"session": S["session"], "history": S["history"][-200:],
                                       "events": S["events"][-400:], "seq": S["seq"]}))


def load():
    if STATE_F.exists():
        d = json.loads(STATE_F.read_text())
        S.update(session=d.get("session"), history=d.get("history", []), events=d.get("events", []), seq=d.get("seq", 0))


def emit(kind, **kw):
    with LOCK:
        S["seq"] += 1
        S["events"].append({"seq": S["seq"], "t": time.time(), "kind": kind, **kw})
        S["events"] = S["events"][-400:]
    save()


# ------------------------------------------------------------------ staging worktree
def ensure_stage():
    if not (STAGE / ".git").exists():
        log("creating staging worktree", STAGE)
        if git("branch", "--list", "studio"): git("worktree", "add", "--no-checkout", str(STAGE), "studio")
        else: git("worktree", "add", "--no-checkout", "-b", "studio", str(STAGE), "HEAD")
        git("sparse-checkout", "set", "site", cwd=STAGE)
        git("checkout", "studio", cwd=STAGE)
    if not pending_files():                      # nothing waiting: follow live
        sync_stage()


def sync_stage():
    git("reset", "--hard", git("rev-parse", "HEAD"), cwd=STAGE)
    git("clean", "-fdq", "--", "site", cwd=STAGE)


def pending_files():
    raw = subprocess.run(["git", "status", "--porcelain", "-z", "--untracked-files=all"], cwd=STAGE,
                         capture_output=True, text=True, check=True).stdout   # unstripped: the status columns matter
    files, parts, i = [], raw.split("\0"), 0
    while i < len(parts):
        e = parts[i]; i += 1
        if len(e) < 4: continue
        code, path = e[:2], e[3:]
        if code[0] in "RC": i += 1                   # rename/copy: the next field is the old path
        files.append({"code": code.strip(), "path": path})
    return files


def scrub_out_of_scope():
    """Undo anything outside SCOPE (the agent is only allowed to touch the model page)."""
    bad = [f["path"] for f in pending_files() if not f["path"].startswith(SCOPE)]
    for p in bad:
        tracked = subprocess.run(["git", "ls-files", "--error-unmatch", p], cwd=STAGE, capture_output=True).returncode == 0
        if tracked: git("checkout", "--", p, cwd=STAGE)
        else:
            fp = STAGE / p
            if fp.is_file(): fp.unlink()
            elif fp.is_dir(): shutil.rmtree(fp)
    return bad


def pending_summary():
    files = pending_files()
    if not files: return None
    git("add", "-A", "--", SCOPE, cwd=STAGE)
    stat = git("diff", "--cached", "--numstat", cwd=STAGE)
    diff = git("diff", "--cached", "--", SCOPE, cwd=STAGE)
    git("reset", "-q", cwd=STAGE)
    rows = []
    for line in stat.splitlines():
        a, d, p = line.split("\t", 2)
        rows.append({"path": p, "add": a, "del": d})
    if len(diff) > 60000: diff = diff[:60000] + "\n… (diff truncated)"
    return {"files": rows, "diff": diff}


# ------------------------------------------------------------------ the agent
def run_agent(prompt, images=()):
    placed = []
    try:
        ensure_stage()
        if images:
            # a copy of every picture goes into the page copy too, in case Eric wants it shown on the page;
            # copies the agent doesn't end up using are removed again after the run
            dst = STAGE / SCOPE / IMG_DIR; dst.mkdir(parents=True, exist_ok=True)
            for n in images:
                if not (dst / n).exists(): shutil.copy2(UPLOADS / n, dst / n); placed.append(n)
            prompt += ("\n\nEric attached %d picture%s. Look at %s with the Read tool before deciding anything:\n" %
                       (len(images), "" if len(images) == 1 else "s", "it" if len(images) == 1 else "each one")) + \
                "\n".join(f"- {UPLOADS / n}" for n in images) + \
                f"\nIf he wants a picture shown on the page, it is already in the page folder as {IMG_DIR}/<same file name>: " \
                "reference that relative path (from index.html, or from model.js as a URL). Otherwise treat the pictures as " \
                "references (screenshots, mark-ups, mood images) and don't put them on the page."
        args = [CLAUDE, "-p", prompt, "--output-format", "stream-json", "--verbose",
                "--permission-mode", "acceptEdits", "--permission-prompts", "none",
                "--allowedTools", "Read", "Edit", "Write", "Glob", "Grep", "MultiEdit",
                "--disallowedTools", "Bash", "WebFetch", "WebSearch", "Task", "NotebookEdit",
                "--append-system-prompt", SYSTEM]
        if MODEL: args += ["--model", MODEL]
        args += ["--add-dir", str(UPLOADS)]
        if S["session"]: args += ["--resume", S["session"]]
        cwd = STAGE / SCOPE
        emit("status", text="Agent started")
        p = subprocess.Popen(args, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1,
                             start_new_session=True, env={**os.environ, "NO_COLOR": "1"})
        with LOCK: S["proc"] = p
        result, err_tail = None, []
        threading.Thread(target=lambda: err_tail.extend(p.stderr.read().splitlines()[-20:]), daemon=True).start()
        for line in p.stdout:
            line = line.strip()
            if not line: continue
            try: m = json.loads(line)
            except ValueError: continue
            t = m.get("type")
            if t == "system" and m.get("subtype") == "init":
                with LOCK: S["session"] = m.get("session_id")
            elif t == "assistant":
                for c in m.get("message", {}).get("content", []):
                    if c.get("type") == "text" and c.get("text", "").strip():
                        emit("agent", text=c["text"].strip())
                    elif c.get("type") == "tool_use":
                        inp = c.get("input", {})
                        target = inp.get("file_path") or inp.get("pattern") or inp.get("path") or ""
                        target = str(target).replace(str(STAGE) + "/", "")
                        if target.startswith(str(UPLOADS)): target = "your attached picture"
                        emit("tool", name=c.get("name"), target=target)
            elif t == "result":
                result = m
                with LOCK: S["session"] = m.get("session_id") or S["session"]
        p.wait()
        with LOCK: S["proc"] = None
        unused_pictures(placed)
        bad = scrub_out_of_scope()
        if bad: emit("warn", text="Discarded changes outside the model page: " + ", ".join(bad))
        pend = pending_summary()
        if p.returncode and not result:
            emit("error", text="Agent exited with code %s. %s" % (p.returncode, " ".join(err_tail[-3:])[:400]))
        elif result and result.get("is_error"):
            emit("error", text=str(result.get("result") or result.get("subtype"))[:600])
        emit("done", changed=bool(pend), files=[f["path"] for f in (pend or {}).get("files", [])],
             cost=(result or {}).get("total_cost_usd"), secs=round(((result or {}).get("duration_ms") or 0) / 1000))
    except Exception as e:
        traceback.print_exc(); emit("error", text=f"Studio error: {e}")
    finally:
        with LOCK: S["busy"] = False; S["proc"] = None
        save()


def unused_pictures(placed):
    """Remove picture copies that no page file mentions (they were only references for the agent)."""
    if not placed: return
    root = STAGE / SCOPE
    text = ""
    for f in root.rglob("*"):
        if f.is_file() and f.suffix in (".html", ".js", ".css", ".json", ".md") and IMG_DIR not in str(f.relative_to(root).parent):
            try: text += f.read_text(errors="ignore")
            except OSError: pass
    for n in placed:
        if n not in text: (root / IMG_DIR / n).unlink(missing_ok=True)
    d = root / IMG_DIR
    if d.exists() and not any(d.iterdir()): d.rmdir()


# ------------------------------------------------------------------ keep / undo / revert
def keep(message):
    pend = pending_summary()
    if not pend: raise RuntimeError("Nothing to keep")
    if git("status", "--porcelain", "--", SCOPE):          # someone edited the live model page by hand
        raise RuntimeError("The live checkout has uncommitted edits in " + SCOPE + "; commit or discard them first")
    git("add", "-A", "--", SCOPE, cwd=STAGE)
    title = re.sub(r"\s+", " ", message).strip()[:72] or "Studio change"
    git(*AUTHOR, "commit", "-q", "-m", f"Studio: {title}", "-m", "Made in the studio (Claude Code), kept by Eric.", cwd=STAGE)
    main = git("rev-parse", "HEAD")
    if git("merge-base", "studio", main, cwd=STAGE) != main:   # live moved on since the preview started
        git("rebase", "-q", main, cwd=STAGE)
    git("merge", "--ff-only", "-q", "studio")
    sha = git("rev-parse", "--short", "HEAD")
    with LOCK:
        S["history"].append({"sha": sha, "title": title, "t": time.time(), "files": [f["path"] for f in pend["files"]]})
        S["session"] = None
    emit("kept", sha=sha, title=title)
    publish()


PUB_LOCK = threading.Lock()
def publish():
    """Push the live page to the public Vercel site (in the background; a failure never blocks the studio)."""
    if not PUBLISH: return
    def run():
        with PUB_LOCK:
            try:
                r = subprocess.run(["/bin/bash", str(HERE / "publish.sh")], capture_output=True, text=True, timeout=600)
                out = (r.stdout or "").strip().splitlines()
                url = next((l.split(" ", 1)[1] for l in out if l.startswith("PUBLISHED ")), None)
                if url: emit("status", text="Published to the public site: " + CFG.get("public_url", url))
                elif r.returncode == 3: emit("warn", text="Saved, but not published: Vercel isn't logged in on the Mac mini yet (ask Eric).")
                else: emit("warn", text="Saved, but publishing to the public site failed (ask Eric): " + " ".join(out[-2:])[:200])
            except Exception as e:
                emit("warn", text="Saved, but publishing to the public site failed (ask Eric): " + str(e)[:200])
    emit("status", text="Publishing to the public site…")
    threading.Thread(target=run, daemon=True).start()


def undo():
    sync_stage()
    with LOCK: S["session"] = None
    emit("undone")


def revert(sha):
    with LOCK: ok = any(h["sha"] == sha for h in S["history"])
    if not ok: raise RuntimeError("Only studio changes can be reverted here")
    files = git("show", "--name-only", "--format=", sha).splitlines()
    if any(not f.startswith(SCOPE) for f in files): raise RuntimeError("That commit touches files outside the model page")
    if pending_files(): raise RuntimeError("Keep or undo the change in preview first")
    git(*AUTHOR, "revert", "--no-edit", sha)
    new = git("rev-parse", "--short", "HEAD")
    sync_stage()
    with LOCK:
        for h in S["history"]:
            if h["sha"] == sha: h["reverted_by"] = new
    emit("reverted", sha=sha, by=new)
    publish()


# ------------------------------------------------------------------ HTTP
class Static(SimpleHTTPRequestHandler):
    no_store = False
    def end_headers(self):
        self.send_header("Cache-Control", "no-store" if self.no_store else "no-cache")
        super().end_headers()
    def log_message(self, *a): pass


class Live(Static):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(REPO / "site"), **k)


class Studio(Static):
    no_store = True
    _set_cookie = False

    def end_headers(self):
        if self._set_cookie: self.send_header("Set-Cookie", f"studio_token={TOKEN}; Path=/; HttpOnly; SameSite=Strict")
        super().end_headers()

    def __init__(self, *a, **k): super().__init__(*a, directory=str(HERE / "ui"), **k)

    def allowed(self):
        login = self.headers.get("Tailscale-User-Login")
        if login: return login in ALLOWED
        cookie = dict(c.strip().split("=", 1) for c in self.headers.get("Cookie", "").split(";") if "=" in c)
        q = parse_qs(urlparse(self.path).query).get("token", [""])[0]
        if q and secrets.compare_digest(q, TOKEN): self._set_cookie = True
        return any(secrets.compare_digest(v, TOKEN) for v in (self.headers.get("X-Studio-Token", ""), q, cookie.get("studio_token", "")) if v)

    def deny(self):
        self.send_response(403); self.send_header("Content-Type", "text/plain"); self.end_headers()
        self.wfile.write(b"Not allowed. The studio only opens for the Tailscale logins Eric has allowed.\n")

    def json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b)))
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        if not self.allowed(): return self.deny()
        u = urlparse(self.path)
        if u.path.startswith("/uploads/"):
            n = Path(u.path).name
            if not re.fullmatch(r"[\w.-]+", n) or not (UPLOADS / n).is_file(): return self.json({"error": "not found"}, 404)
            self.directory = str(UPLOADS); self.path = "/" + n
            return super().do_GET()
        if u.path.startswith("/preview/"):
            self.directory = str(STAGE / "site"); self.path = self.path[len("/preview"):]
            return super().do_GET()
        if u.path == "/api/state":
            since = int(parse_qs(u.query).get("since", ["0"])[0])
            with LOCK:
                ev = [e for e in S["events"] if e["seq"] > since]
                st = {"busy": S["busy"], "session": bool(S["session"]), "events": ev, "seq": S["seq"],
                      "history": S["history"][-30:][::-1], "live_sha": git("rev-parse", "--short", "HEAD")}
            st["pending"] = pending_summary() if not st["busy"] else None
            return self.json(st)
        return super().do_GET()

    def do_HEAD(self):
        if not self.allowed(): return self.deny()
        return super().do_HEAD()

    def do_POST(self):
        if not self.allowed(): return self.deny()
        origin = self.headers.get("Origin")
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json" or \
           (origin and urlparse(origin).netloc != self.headers.get("Host")):
            return self.json({"error": "bad request"}, 400)
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY: return self.json({"error": "Too much at once (pictures over 80 MB in total)"}, 413)
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self.json({"error": "bad json"}, 400)
        u = urlparse(self.path).path
        try:
            if u == "/api/prompt":
                text = str(body.get("text", "")).strip()
                imgs = body.get("images") or []
                if not text and not imgs: return self.json({"error": "empty prompt"}, 400)
                if len(imgs) > MAX_IMGS: return self.json({"error": f"Up to {MAX_IMGS} pictures per message"}, 400)
                with LOCK:
                    if S["busy"]: return self.json({"error": "The agent is still working"}, 409)
                    S["busy"] = True
                try: names = save_images(imgs)
                except Exception as e:
                    with LOCK: S["busy"] = False
                    return self.json({"error": str(e)}, 400)
                text = text or "Here's a picture."
                emit("user", text=text[:4000], images=names)
                threading.Thread(target=run_agent, args=(text[:4000], names), daemon=True).start()
                return self.json({"ok": True})
            with LOCK:
                if S["busy"] and u != "/api/stop": return self.json({"error": "The agent is still working"}, 409)
            if u == "/api/keep": keep(str(body.get("message") or last_prompt())); return self.json({"ok": True})
            if u == "/api/undo": undo(); return self.json({"ok": True})
            if u == "/api/revert": revert(str(body.get("sha", ""))); return self.json({"ok": True})
            if u == "/api/stop":
                with LOCK: p = S["proc"]
                if p:
                    os.killpg(p.pid, signal.SIGTERM); emit("status", text="Stopped")
                return self.json({"ok": True})
            if u == "/api/new":
                with LOCK: S["session"] = None
                emit("status", text="New conversation (the agent forgets the earlier prompts)"); return self.json({"ok": True})
        except Exception as e:
            traceback.print_exc(); emit("error", text=str(e)); return self.json({"error": str(e)}, 409)
        return self.json({"error": "not found"}, 404)


def last_prompt():
    with LOCK:
        start = max([e["seq"] for e in S["events"] if e["kind"] in ("kept", "undone")] or [0])
        ps = [e["text"] for e in S["events"] if e["kind"] == "user" and e["seq"] > start]
    return " / ".join(ps) if ps else "Studio change"


def main():
    load(); ensure_stage()
    for port, H in ((CFG.get("live_port", 4510), Live), (CFG.get("studio_port", 4512), Studio)):
        # Tailscale serve opens many backend connections at once for one page load (~26 modules); the default
        # listen backlog of 5 overflowed and the proxy answered 502 for the dropped ones, so the page never booted
        Srv = type("Srv", (ThreadingHTTPServer,), {"request_queue_size": 256, "daemon_threads": True})
        srv = Srv(("127.0.0.1", port), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        log("listening", port, H.__name__)
    while True: time.sleep(3600)


if __name__ == "__main__":
    main()
