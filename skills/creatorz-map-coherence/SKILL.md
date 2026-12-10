---
name: creatorz-map-coherence
description: "Hold the identity of a whole place: palette, materials, scale, lighting, fog, signage and style stay consistent across every asset, district and session. Use when building or extending a map, when assets from different sources meet, when a place drifts into a mix of styles, or before declaring any map done. The audit checklist at the end is the gate."
---

# Map coherence — one world, one identity

A coherent map is one where the player can tell, eyes closed from the
footsteps and the light, that every street, prop and building belongs to
the same world. Incoherence is never one bad asset: it is drift — a palette
that quietly gains a fifth colour, a door at the wrong height, a neon sign
in a medieval town, fog tuned for one frame and broken in another.

Companion skills: **creatorz-art-direction** (palette method),
**creatorz-map-creation** (the build pipeline), **creatorz-level-layout**
(the plan), **creatorz-naming** (asset names), **creatorz-zfight-audit**
(coplanar faces), **creatorz-quality-review** (per-asset review),
**creatorz-roblox-optimization** (budgets).

## The identity sheet (write it first, reuse it every session)

Before building or extending a place, write down — in the place itself as
attributes on the map folder, or in your working notes, and repeat it in
every summary:

- **Theme & era** in one line ("solarpunk coastal city, clean tech, golden hour").
- **Palette:** 3–5 base materials/colours + exactly 1 accent. Name the
  Roblox `Enum.Material` for each. Nothing outside the sheet without a
  reason you can state.
- **Silhouette language:** roofs (flat/pitched/domed), edges (sharp/rounded),
  ornament density (low/medium/high).
- **Scale anchors:** player ~5 studs, door ~7, window sill ~2.5, kerb
  ~0.5, street width, storey height. Every asset checks against these.
- **Light & air:** sun angle/time, fog colour and density, ambient,
  sky. One atmosphere per place (per district only if the brief says so).
- **Sound identity:** ambience family per district (birds/fountain/city),
  UI sounds, music mood. See creatorz-roblox-audio.

## Rules that keep a world together

### Palette & materials
- **Count the materials, not the colours.** A place with 8 materials and 40
  tints looks designed; a place with 40 materials looks like a parts bin.
- One accent colour, used for signage, interactive highlights and the few
  things the eye must find. Accents everywhere = no accent anywhere.
- Weathering is world-specific: one grime level per place. Pristine shop
  next to a rusted warehouse is a story or a mistake — decide which.

### Scale & proportions
- Check every new asset against the anchors before placing it: door height,
  handle height, chair/seat, lamp height, vehicle size. An asset at the
  wrong scale breaks coherence faster than a wrong colour.
- Storey heights repeat. Windows align on a floor grid across buildings
  that share a street wall.

### Style families
- Every prop family (lamps, benches, bins, signs, stalls) has **one design
  language** and 2–4 variants. Variants differ in size/tint/mirror — never
  in language.
- Borrowed and generated assets (Creatorz models, Marketplace, ForgeGUI)
  are **adapted, not dropped in**: retint to the palette, match the
  material family, rescale to the anchors, rename after the place's
  convention. An unadapted import is the most common coherence break.

### Signage & text
- Type, colour and mounting are one system per place. A sign the player
  must read is never decoration; a decorative sign never uses the
  interactive accent.
- Text in the world (SurfaceGui/Decals) follows the same palette and the
  accent is reserved for actions ("ENTER", prices, warnings).

### Lighting & fog (one atmosphere)
- One sun/time/fog setup per place; district variants modulate intensity,
  never hue by surprise.
- Point lights are punctuation: a door lamp, a shop window, a shrine.
  A district lit by 40 point lights has no focal point and a perf bill.
- Fog hides the far plane — use it deliberately to make the horizon feel
  larger, and dress what the fog reveals at the edges.

### Audio identity
- One ambience recordings family per district; soundmarks (water, market,
  birds) placed where they can be heard from the routes, not everywhere.
- UI and gameplay sounds share a material language with Soundz builds
  (same reverb family, same loudness discipline).

## Drift audit (the gate before "done")

Walk the place and answer honestly; fix every "no" before the summary:

1. Can I name the theme, palette and era from the identity sheet — and does
   every district still match it?
2. Material census: are there materials/colours in the place that are not
   on the sheet? (Search the tree; tint deviations are the usual hiding place.)
3. Scale pass: doors, lamps, seats, vehicles against the anchors — any
   asset visibly wrong-sized next to its neighbours?
4. Kit discipline: repeated props vary; unique props are unique for a reason.
5. Signage: one type system, accent reserved for interaction?
6. Light: one atmosphere; focal point lights only; fog dressing the horizon?
7. Audio: ambience families per district, soundmarks on the routes?
8. Foundations: anchored statics, no coplanar faces, collision intent
   visible (creatorz-zfight-audit, creatorz-roblox-optimization).
9. Walk test: spawn → landmark → objective route traversed in playtest,
   screenshots from spawn and landmarks compared with the identity sheet.

If an audit item cannot be fixed inside this session, say so in the summary
with the exact location — a silent incoherence is worse than a listed one.
