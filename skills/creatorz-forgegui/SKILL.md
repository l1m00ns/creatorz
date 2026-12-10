---
name: creatorz-forgegui
description: The ForgeGUI API contract as used by Creatorz — REST generations (thumbnail, gui, avatar, icon, clothing, model_3d, music, sfx, animation), Bearer workspace key, mandatory Idempotency-Key on POST, poll 3-5s, authenticated file downloads, credit/rate limits and structured errors. Read before any picturz_forgegui call or when ForgeGUI settings/errors come up.
---

# ForgeGUI API (doc summary, forgegui.dev)

Base URL: `https://forgegui.dev/api/v1`. Auth: `Authorization: Bearer <workspace key>` — created
on `https://forgegui.dev/dashboard?tab=api-keys` (max 5 active, shown once at creation). In
Creatorz the key lives in Settings → ForgeGUI; every request goes through the Rust proxy
(`forgegui_request`) which locks the host to `forgegui.dev` and requires the path to start with
`/api/v1`. The key is never written into scripts, workspaces or exports.

## Generations

```
POST /api/v1/generations            (Idempotency-Key header REQUIRED, 1-128 chars)
{ "type": "thumbnail" | "gui" | "avatar" | "icon" | "clothing" | "model_3d" | "music" | "sfx" | "animation",
  "prompt": "…",
  "parameters": { …type-specific… },
  "reference_image_ids": ["upload_id", …],   // ≤ 16
  "max_credits": 0 }                          // optional cap
→ 202 { "id": "gen_…", "status": "queued" }

GET /api/v1/generations/{id}        poll every 3-5 s until status is
                                    succeeded | partially_succeeded | failed
→ outputs[].file.download_url is RELATIVE: GET /api/v1{download_url} with the same Bearer
```

Type parameters worth knowing:

- `thumbnail`: `platform` (`roblox` | `minecraft` | `fortnite` | `unity`), `style`
  (`auto` | `default` | `horror` | `cartoony` | `anime` | `survival`).
- `sfx`: `category` (`general` | `ui` | `movement` | `collectible` | `combat` | `ambient`),
  `duration` 0.5–22 s, `loop` boolean.
- `music`: returns 2 MP3 variants.
- `model_3d`: GLB + preview image. `animation`: R15 RBXMX, 1–12 s. `clothing`: 585×559 ×2.
- `POST /api/v1/uploads` (multipart `file=`, ≤ 10 MiB) → `upload_id` for references.
- `GET /api/v1/account` → workspace, `generation_eligible`, `credits.available`.
- `GET /api/v1/capabilities` → per-type costs and limits. `GET /api/v1/assets` → library.

## Limits and errors

10 writes + 120 reads per minute, **2 active generations** at once. Errors are structured:
`{ "error": { "code", "message", "retryable" }, "request_id" }` — 401 `INVALID_API_KEY`,
402 `INSUFFICIENT_CREDITS`, 403 `PAID_ACCESS_REQUIRED`, 409 `IDEMPOTENCY_CONFLICT`,
429 `RATE_LIMITED`. Quote the code and message to the user; retry only when `retryable` is true,
with a fresh idempotency key only for a genuinely new attempt (a retry with the same key returns
the same generation — that is the point of the key).

## Creatorz wiring

- Tool `picturz_forgegui` (and the Picturz page) call `ipc.forgeguiRequest` /
  `ipc.forgeguiDownload` — never fetch forgegui.dev from a script the user exports.
- Results are downloaded authenticated and saved into My Stuff → Picturz with full provenance
  (type, prompt, parameters, generation id). Audio lands as a playable file; `animation` RBXMX
  can be imported into Studio with `studio_import_file`.
- No key configured: every path degrades to code-rendered Picturz. Never block a brief on
  ForgeGUI.
