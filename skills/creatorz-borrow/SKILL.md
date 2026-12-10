---
name: creatorz-borrow
description: Borrowing elements between the user's own models — copy a whole part (voxels, shapes, children, pivots) from another Library model, a voxel region, an animation clip (tracks remapped), or a sound, with borrow_list + borrow_from_project. Use whenever the user says "prends l'épée de mon autre modèle", "réutilise l'aile de X", "tu as déjà fait ça dans Y", or any time a good part/clip already exists in another owned model instead of rebuilding it.
---

# Borrow between your own models

The user accumulates models in the Library. Before rebuilding something that probably already exists in
another of their assets, **borrow it**. `borrow_from_project` copies from a source project into the current
one — the source is never modified.

## The two tools

- **`borrow_list { project }`** — read-only inventory of a Library model: parts (name, voxels, shapes,
  parent), animation clips (name, duration, track count), sounds. Always run this first when you don't know
  the source's exact names.
- **`borrow_from_project { project, kind, ... }`** — the copy. `project` is a Library project **id** (from
  `app_status` / `mystuff_list`) or the exact name.

## Kinds

| kind | what | key params |
|------|------|-----------|
| `part` (default) | Whole part + descendants: voxels, shapes, pivot, tail — all remapped & translated | `part`, `offset`, `name`, `include_children` (default true) |
| `region` | Only the voxels inside a `{min,max}` box of a source part → a destination part | `part`, `region`, `to_part`, `offset` |
| `animation` | A clip; tracks remapped by part **name** to parts here | `animation`, `name` |
| `sound` | A `SoundDef` (layers + packAudio included) | `sound`, `name` |
| `list` | Same inventory as `borrow_list`, in the borrow call | — |

## Rules that matter

1. **Borrow the part before its animation.** Animation tracks map by part name onto parts that exist here;
   if the part isn't there yet, those tracks are dropped (and the tool says so). Order: part → animation.
2. **Names collide safely.** A borrowed `Sword` becomes `Sword2` if one exists; pass `name` to control it.
   Children keep their names (made unique the same way). Part ids are always remapped — clips and pivots
   reference the *new* ids.
3. **Pivots and shapes travel.** Pivots, tails and mesh shapes are translated by `offset` (default `[0,0,0]`,
   same spot as the source). Voxels are integers; shapes are normalized to the current asset mode.
4. **Material indices are preserved** (packed `matIdx*2^24 + rgb`). If the destination palette differs, colours
   still travel with the voxels.
5. **Caps:** 200k voxels per borrow call — borrow bigger things part by part.
6. **Source is sacred.** Borrowing never writes to the source project. If the user wants a *move*, say so —
   there is no move tool on purpose.

## Typical flows

- "Add my dragon's wing to this knight": `borrow_list` the dragon → `borrow_from_project {kind:"part", part:"RightWing", offset:[...]}` → then borrow its flap animation the same way.
- "Use the sword from the warrior model": borrow part `Sword`, then animation `Attack` (tracks land on the borrowed `Sword` by name).
- "Copy the cape voxels only": `kind:"region"` with the cape's bounds into a new `Cape` part.
- "That jump sound from the slime": `kind:"sound", sound:"Jump"`.

After borrowing, `render_views` to judge the result: borrowed parts can sit at odd offsets vs. the host model —
that's what `offset` (or `transform_voxels`) is for.
