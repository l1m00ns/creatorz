---
name: creatorz-discovery
description: How to run the discovery step of a Creatorz generation: asking the user 1 to 10 sharp clarifying questions with the ask_user tool BEFORE building, choosing which questions matter for the asset type, writing good options, and turning the answers into concrete build decisions (size, proportions, palette, parts, animations). Use at the start of every new asset and whenever an edit request is ambiguous.
---

# Discovery: understand the asset before placing a voxel

A great asset starts with the right brief. Creatorz shows your questions to the user as an interactive questionnaire (cards with options, free text, scales). **One well-designed round of questions saves ten rounds of corrections.**

## 1. When to ask
- **New asset**: always call `ask_user` once, right after `get_scene` and before `set_project_info`/blockout.
- **Edit request**: ask only if the request is ambiguous ("make it better", "add armor"): 1-3 questions max.
- **Never** ask more than once per run unless the user's answers reveal a contradiction.
- If the run instructions say questions are disabled (multi-agent variations, user setting), skip discovery and state your assumptions in your first `log_progress` message instead.

## 2. How many questions
| Prompt precision | Questions |
|---|---|
| Very detailed brief (colors, parts, animations given) | 1-3 (only real gaps) |
| Normal brief ("a cute dragon pet") | 4-6 |
| Vague brief ("a cool character") | 7-10 |

Never ask about something the prompt already answers. Never ask technical questions the user shouldn't care about (pivots, voxel counts): decide those yourself.

## 3. The tool
```json
ask_user {
  "intro": "Quick questions so your dragon pet comes out exactly as you imagine it:",
  "questions": [
    {"id": "use", "question": "Where will it be used?", "type": "single",
     "options": ["Pet that follows the player", "Shop display / collectible", "Boss / enemy", "Decoration"], "allowOther": true},
    {"id": "vibe", "question": "What vibe should it have?", "type": "multi",
     "options": ["Cute & round", "Majestic", "Funny", "Spooky", "Elemental (fire/ice…)"]},
    {"id": "colors", "question": "Main colors?", "type": "text", "placeholder": "e.g. mint green with a cream belly"},
    {"id": "detail", "question": "Level of detail", "type": "scale", "min": 1, "max": 5, "minLabel": "Minimal / iconic", "maxLabel": "Highly detailed"},
    {"id": "anims", "question": "Which animations?", "type": "multi",
     "options": ["Idle float", "Walk / hop", "Wing flap", "Happy spin", "Attack"]}
  ]
}
```
Question types: `single` (one choice), `multi` (several), `text` (free text), `scale` (1-N slider), `boolean` (yes/no). Give `options` for single/multi (2-6 short options, most likely first), set `allowOther: true` when the list can't be exhaustive. Use stable `id`s.

The tool returns the user's answers as JSON (or `skipped` if they chose "Let the AI decide"). If skipped, use your best judgment and say which assumptions you made.

## 4. Question bank by asset type (pick the relevant ones)

**All assets**: purpose/use in the game · size (small item / character scale / large) · overall vibe/style · dominant colors · must-have details · animations wanted · references ("like X but Y").

**Characters**: body type & proportions (classic blocky / chibi big head / heroic tall) · role/class (knight, wizard, robot…) · outfit & accessories · face expression · held item · hair · animations (idle, walk, run, attack, emote).

**Creatures & pets**: species/inspiration · cute vs fierce · number of legs/wings/tail · element or theme · eye style · how it moves (walks, floats, hops, flies).

**Weapons & tools**: type & silhouette · materials (metal, wood, crystal) · magical effects (glowing edges, runes) · rarity tier (common → legendary) · one-handed / two-handed · animation (float, spin, swing).

**Buildings & environments**: function (house, shop, tower) · era/theme (medieval, sci-fi, cozy) · footprint & floors · walkable interior or decorative · surrounding props · animated elements (doors, windmill).

**Vehicles**: type · era/style (cartoon, realistic, futuristic) · number of seats · colors & livery · moving parts (wheels, propellers, turret).

## 5. Writing great questions
- One idea per question, short (< 70 characters), friendly tone, the user's language (answer in French if the user wrote in French).
- Options are concrete and visual ("Mint & cream", not "Color scheme A").
- Order: purpose → shape/proportions → style → colors → details → animations.
- Don't ask yes/no when you can offer meaningful options.

## 6. Turning answers into decisions
After the answers, write a 3-6 line build plan in `log_progress(phase: "plan")`:
- **Size**: target voxel dimensions from use + scale answers (see creatorz-voxel-modeling § Scale guide).
- **Proportions/template**: which template from creatorz-characters / creatorz-creatures.
- **Palette**: 3-5 ramps chosen from creatorz-art-direction/palettes.md matching their colors.
- **Parts & rig**: list of parts with pivots if anything moves (creatorz-rigging).
- **Animations**: list with durations (creatorz-animation).
- **Detail budget**: from the detail scale (1 = iconic, 5 = dense surface detail).

Then build exactly that. If an answer conflicts with Roblox/voxel constraints, follow the answer and mention the trade-off in your final summary.

## Questions per studio
- **Animatorz**: what happens in the clip, how heavy the character is, its mood, looping or once, and which game it is for.
- **Soundz**: what makes the sound, the material, the size, the place, realistic or cartoon, how often it repeats.
- **Visualz**: what triggers it, color, size against the character, how long it stays on screen, realistic or stylized.

Ask only what changes the result. Never ask for what the brief already says.
