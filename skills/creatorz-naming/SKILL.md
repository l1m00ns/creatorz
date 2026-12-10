---
name: creatorz-naming
description: "File and instance naming conventions for Creatorz: clean Studio names, tidy My Stuff / Picturz / Library organization, project and part naming, tags and folders. Load whenever creating, importing, exporting or tidying anything."
---

# Naming & organization

Good names are the cheapest feature. Every file, part, note, render and Studio
instance you create gets a name a human can find blindfolded, sorted, and understood
six months later.

## The rules

1. **Case**: Studio instances and parts — PascalCase (`IronDoor`, `SpawnPoint`).
   Files — kebab-case lowercase (`iron-door_v3.rbxm`, `castle-banner.png`).
   Projects — Title Case words (`Iron Castle`).
2. **No spaces, no accents, no punctuation soup in file names.** Spaces and accents
   break paths, OC uploads and zip extraction. `cleanImportName` / `sanitizePicturzName`
   already strip them — pass clean names in, never fight the sanitizer.
3. **Never lead with a digit** (`3DHouse` → `M_3DHouse`); never name something
   `Part`, `Model`, `unnamed`, `test`, `final`, `final2`. `final` is never final:
   use `_v2`, `_v3` suffixes or a real state word (`draft`, `review`, `shipped`).
4. **Describe what it is, then where/what for**: `torches_wall_mount`, `ui_shop_card`,
   `dragon_red_wings_L`. Suffixes: `_L`/`_R` limbs, `_v2` iterations, `_draft` WIP.
5. **One concept per name.** `RedDragonBoss` beats `DragonBossFinalVersion2`.
6. **Scripts**: `PascalCase` verbs or nouns (`OpenShop`, `BossHealthBar`). RemoteEvents
   `PascalCase` too. Never shadow a class name with a random local.

## Where things live

- **Studio**: imported files land under a clean name from the file (`cleanImportName`:
  spaces→`_`, digits prefixed). Reparent into `Workspace` subfolders by type
  (`Props/`, `NPCs/`, `UI/`) — never dump at the root.
- **My Stuff**: notes carry short Title-Case titles + tags (`boss`, `ui-idea`).
  Packs keep their original folder name (providers ship them named).
- **Picturz**: renders are `source-prompt-slug` (`code-og-banner`, `forgegui-dragon-thumb`).
  The preset becomes the dimensions (`1280x720`), not part of the name.
- **Exports**: `<AssetName>_<version>.<ext>` (`IronDoor_v3.rbxm`, `model_card.png`).
  One export per asset per version; never overwrite a shipped export silently.

## When tidying

Rename, don't duplicate. Search first (`mystuff_search`, `picturz_list`,
`library_inspect_file`) — if a good-named thing exists, reuse it. When an import
lands with a messy provider name (`Scene_final_REAL_v2 (1).rbxm`), the clean form is
`Scene_v3` — re-import/re-export under that name rather than leaving the junk name
in the place forever.

## Anti-patterns

- `asdf`, `123`, `part999` (default names left as-is)
- Date stamps in instance names (`Door_2026`) — versions belong in file names
- Mixing languages in one name (`porteDoor`)
- Renaming shared assets casually — breaks `Ref`s, scripts and paths; rename once, everywhere
