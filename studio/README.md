# Studio

Prompt an AI agent to change Amy's 3D model page, check it in a preview, then Keep or Undo.

- Studio: https://aiberts-mac-mini.tail276d06.ts.net:4512/ (tailnet only; logins in `config.json` `allowed_logins`: Eric and Amy, `amyqxweng@gmail.com`, who reaches it through a Tailscale share of the Mac mini)
- Live site: https://aiberts-mac-mini.tail276d06.ts.net:4510/model/

## How it works
- `server.py` (Python stdlib) serves the live site on 127.0.0.1:4510 (`Cache-Control: no-cache`) and the
  studio on 127.0.0.1:4512; `tailscale serve` puts both on the tailnet with HTTPS.
- A prompt runs Claude Code headless (`claude -p`, your Claude login) in the staging worktree
  `~/projects/scroll-video-sites-studio` (branch `studio`, sparse: `site/` only), cwd `site/model/`.
  Tools: Read/Edit/Write/Glob/Grep only (no shell, no web). Instructions: `agent_prompt.md`.
- Pictures: attach (button), paste or drop them on the chat (max 6, 15 MB each; PNG/JPEG/GIF/WebP/HEIC,
  HEIC converted, longest side 2000 px). Saved in `uploads/` (gitignored); the agent reads them with --add-dir.
  A copy also goes into the page copy as `site/model/assets/img/`; copies no page file references are removed
  after the run, so only pictures you asked to show on the page can reach a Keep.
- Follow-up prompts continue the same Claude session until the change is kept or undone.
- Anything changed outside `site/model/` is thrown away before the preview is shown.
- Keep: one commit on `studio` (author Eric noreply), fast-forwarded into `main` (= live).
  Undo: staging reset to live. Revert: `git revert` of a kept studio commit on `main`.
- Access: `Tailscale-User-Login` must be in `config.json` `allowed_logins`; local tests use the token in
  `.token` (header `X-Studio-Token`, or `?token=` which sets a cookie). POSTs need same-origin JSON.

## Files
`config.json` (ports, scope, logins) · `agent_prompt.md` · `ui/index.html` · `test/e2e.mjs` ·
`install.sh` + `com.erictweng.amy-studio.plist` (LaunchAgent) · runtime: `.state.json`, `.token`, `server.log`.

## Test
`STEP=prompt TEXT="…" SHOT=1 node studio/test/e2e.mjs`, then `STEP=undo` (or `keep`, `revert SHA=…`).

## Handoff to Amy (public site)
- `config.json`: `"model": "opus"` pins the agent's Claude Code model; `"publish": true` runs `publish.sh` after every Keep and Revert;
  optional `"public_url"` is the link shown in the chat after publishing.
- `publish.sh` builds `studio/.publish/amy-weng-portfolio/` (not in git: `site/model` without tests, tools and raw height files, plus
  `site/live/vendor` and `site/live/assets/scene.json`, `/` redirects to `/model/`) and runs `vercel deploy --prod` under the login from
  `vercel login` on the Mac mini. Not logged in = the Keep still lands on the Tailscale site and the chat says it wasn't published.
- By hand: `bash studio/publish.sh` (or `bash studio/publish.sh build` to build without uploading).
