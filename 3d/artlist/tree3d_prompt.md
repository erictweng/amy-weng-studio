Use only the artlist MCP tools plus curl. Image-to-3D for ONE tree.
Model: Hyper3D Rodin v2.5 Fast, modelGroupId 634, quality "medium". Input: the image from generationId GEN_ID (outputIndex 0). Prompt: "PROMPT".
Quote with get_generation_cost first; it must be <= 300 credits, else stop. Generate with confirmCost true, then poll get_generation_status until done (it can take minutes; keep polling). Then download_generation (and if the status lists per-format links, prefer GLB) and save with curl as ./NAME.glb in the current directory. Also save the preview image if one is given, as ./NAME_preview.<ext>.
Reply ONLY with JSON: {"name":"NAME","file":...,"credits":...,"formats":[...],"balance":...,"notes":...}
