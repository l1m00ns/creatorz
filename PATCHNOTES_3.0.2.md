# Creatorz 3.0.2 — My Stuff, Picturz & Library

Picturz becomes a real exact-image engine (a scene spec drawn natively on canvas, no SVG),
My Stuff is one searchable home for notes, packs, projects and renders, custom skill packs
import and install automatically, and the MCP toolset grows to cover all of it.

## New

- **Picturz, properly.** `picturz_generate` takes a declarative `spec` (background gradient /
  solid / image, eyebrow / title / subtitle with wrapping, shapes — rect, circle, triangle,
  polygon, star, line, text, image — with rotation, shadows, blur, seeded grain and vignette)
  and renders it on canvas, deterministically. Coordinates are pixels or 0–1 fractions, so one
  spec renders at any preset (`roblox-thumb`, `youtube-thumb`, `og`, `icon`, `gui-16x9`,
  `story-9x16`, `post-4x5`, `avatar`, `model-card`, `banner`, `square-1k`). Same spec, same
  pixels, every run. Legacy `svg` and `scene` inputs still render for compatibility.
- **Picturz page.** A Studio tab (spec JSON + live preview), a ForgeGUI tab, and a gallery
  with real format badges and downloads by true mime type. No SVG textarea anywhere.
- **My Stuff tab.** Notes (create / edit / delete, tags), imported packs (SFX and asset zips
  with counts and audio lists), projects, and Picturz renders — all searchable in one place.
  `@mystuff` digs through it: the agent pulls real items, reads them, and answers from what
  actually exists.
- **Custom skill packs.** Import a `.zip` or a folder of skills (one folder per skill, each
  with a `SKILL.md`) from Skills → Library → Custom skills, or with `skills_import_pack`.
  They install automatically, merge into every agent workspace (`.claude/skills` +
  `.agents/skills`) on the next run, and are readable via `skills_read` and as MCP resources
  (`creatorz://skill/custom/<id>`). Uninstall from the Library tab or `skills_import_pack`'s
  counterpart flow.
- **Lih Folt Vault V2.** The Library tab knows the vault: ~1.40 GB zip, live progress with
  speed and ETA, resumable download (Range), cancel, native extraction, and its 22 skills
  installed into every agent workspace and listed, searchable, right there.
- **MCP, everything.** New tools: `skills_import_pack`, `skills_list_custom`, `skills_read`,
  `vault_status`, `notes_manage`, `packs_manage`, `picturz_list`, `app_navigate`,
  `app_status`. Custom and vault skills are exposed as resources; the server instructions
  describe My Stuff, Picturz, skill packs and the vault; two new prompts (`exact-image`,
  `skill-pack`) guide the common jobs. Long operations (ForgeGUI generations, skill imports,
  the vault download) get proper bridge timeouts.
- **Model import, seriously.** `studio_import_file` always returns the file's contents first (classes, outline, scripts) — even on failure, so you can see what failed and why. Imports land under a clean name derived from the file (`cleanImportName`: spaces/punctuation → `_`, never a leading digit). The `.rbxmx` tree fallback now carries `Rect` and `NumberRange`, wraps multi-root files in a `Folder`, dedupes its notes, and `library_inspect_file` audits any model file read-only before you import it.
- **Naming & organization skill.** New bundled skill `creatorz-naming`: PascalCase Studio instances, kebab-case files, `_v2` versioning, where things live (Studio folders, My Stuff tags, Picturz slugs, export names) — the agent tidies by default instead of scattering `final2` everywhere.
- **Conversation rewind.** Every agent message carries a rewind button: history rolls back to
  that point — no voxel, part or Studio change is ever reverted.

## Improved

- **Boot screen, polished.** The staged boot gains life: the `Creatorz` wordmark assembles letter by letter with an accent rule under it, the mark is orbited by a counter-rotating ring and three floating voxels, the step list is numbered with the active step highlighted, the progress bar glows with the accent colour, and the screen is framed by corner brackets with a version/% footer. The real boot steps and progress are unchanged.
- **Picturz Studio visual editor.** Drag/resize shapes on canvas, layer stack (rename, reorder, hide), properties panel (colour, rotation, opacity, shadow, text), alignment, snap, undo/redo, templates, presets, Render & save / Download PNG. Same spec, 0–1 fraction coordinates.
- **Borrow from other owned models.** `borrow_list` inventories a Library model; `borrow_from_project` copies parts (voxels/shapes/children/pivots), voxel regions, animations (tracks remapped by name) or sounds into the current model. Source untouched. New `borrow-asset` MCP prompt + `creatorz-borrow` skill.
- **Pack audio plays for real.** `pack_use_audio` stores the actual samples of the pack file
  (`packAudio`) and Soundz renders them verbatim, so an imported SFX pack is hearable.
- **ForgeGUI saves the right file.** Non-image outputs (music, sfx, model_3d, animation)
  keep their true extension and type instead of being forced to `.png`; the gallery shows it.
- **Skills.** `creatorz-picturz` rewritten for the spec engine (kinds, coordinates, grain
  seeding, presets), the `@picturz` mention routes to specs, and
  `creatorz-forgegui` / `creatorz-picturz` stay in sync with the tools.

---

App, Tauri bundle and installer all report 3.0.2.
