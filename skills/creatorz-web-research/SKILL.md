---
name: creatorz-web-research
description: Find and use real reference images and facts with web_search and search_images — good queries, licence and attribution rules, and how to translate a photo into original game geometry without copying it.
---

# Web research

Web research is **off by default**. It is on for a run when the user pressed the globe in the
composer or enabled it in Settings → Generation → Web research. If you call the tools while it is
off they return an explanation instead of results — relay that to the user, do not work around it.

## When it is worth a call

- A real object the user named: fire hydrant, tennis racket, AK-style rifle silhouette, gothic
  window, vintage car, a specific animal's anatomy. Proportions and construction details are what
  you usually get wrong from memory.
- Material behaviour: how rusted iron, weathered wood, wet stone or worn leather actually look.
- Architecture and landmarks: roof shapes, arch proportions, brick bonding, trim.
- Historical or cultural clothing, tools and weapons — to avoid obvious mistakes, not to copy
  an ornamental pattern.

Skip it for imaginative designs ("a candy sword", "a mushroom wizard") where a reference adds
nothing, and for anything the user already described precisely.

## Search images

```
search_images(query: "medieval oak door iron hinges", count: 4)
```

Rules that make the results usable:

1. **English, 3-6 concrete nouns.** "oak door hinges" beats "a door that looks old and medieval".
2. Name the material or the type when it matters: "brass diving helmet", not "helmet".
3. Ask for 3-5, look, then refine once. Repeated near-identical queries waste quota.
4. `preview` is on by default and returns the top 2 images to look at. Actually look at them:
   silhouette, ratio, where the mass sits, which parts are separate.
5. Wikimedia is the fallback when Openverse is down or returns nothing useful.

## Reading a reference

Write down, before building:

- **Proportions**: total height : width, head : body, wheel : chassis.
- **Structure**: which pieces are separate objects (a lantern's cage, glass, handle, cap).
- **Silhouette**: the one feature recognisable at 20% size — keep it, exaggerate it slightly.
- **Palette**: 3-5 colours, and which one is the accent.
- **Surface story**: 2-3 marks of use (chipped paint, soot, rust at the joints, worn grip).
- **What to drop**: everything below the target triangle/voxel budget. A reference has 100k
  details; your asset has 40 shapes or a 32³ voxel grid.

## Translating it into an original asset

Never reproduce a protected design, logo, character or ornamental pattern. Use the reference for
physics and proportion, then make your own version:

- Change the palette and one structural element (different roof pitch, different guard shape).
- Stylise to the project's mode: chunky voxel masses in Pixel, faceted planes in Low Poly.
- Keep the readable silhouette; simplify the rest.
- Do not trace a photographed ornament pixel by pixel.

## Web search

```
web_search(query: "typical fire hydrant height and nozzle count")
```

Use it for facts (dimensions, how a mechanism works, a bird's wing structure) rather than for
opinions. Prefer one precise question per call. If the answer is thin, reformulate once, then
build from what you know and say what is uncertain.

## Attribution

When an image clearly shaped the result, credit it in your final summary:

```
Reference: "Medieval oak door" — J. Smith, CC BY-SA 4.0 — commons.wikimedia.org/…
```

The tool returns author, licence and page URL; use them as given. Do not present a reference
image as your own work and do not ship it inside the asset.
