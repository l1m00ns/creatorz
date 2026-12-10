/**
 * `@studio` mentions: the user can address a studio directly in the brief.
 * The mention stays in the prompt (models read it), and buildTaskPrompt adds the
 * routing block below so the agent reaches for the right skills and tools itself.
 */

export type MentionId = "visualz" | "soundz" | "animatorz" | "modelz" | "roblox" | "designz" | "game" | "web" | "mystuff" | "picturz" | "map";

export interface MentionDef {
  id: MentionId;
  label: string;
  hint: string;
  skill: string;
  /** What the agent should reach for, in plain words (tool names are checked by the agent). */
  route: string;
}

export const MENTIONS: MentionDef[] = [
  {
    id: "visualz",
    label: "Visualz",
    hint: "Effects, particles, layers and keyframes",
    skill: "creatorz-visualz",
    route: "build or edit the visual effect with the Visualz effect tools (emit, layers, keyframes, render_effect), read creatorz-visualz and creatorz-vfx-library first.",
  },
  {
    id: "soundz",
    label: "Soundz",
    hint: "Sound design, layering, mixing",
    skill: "creatorz-soundz",
    route: "build or edit the sound with the Soundz tools (synthesize, layer, mix, render), read creatorz-soundz and creatorz-sfx-library first.",
  },
  {
    id: "animatorz",
    label: "Animatorz",
    hint: "Rigging, clips, motion",
    skill: "creatorz-animatorz",
    route: "animate the model with the animation tools (animation_preset, keyframes, clips), read creatorz-animatorz and creatorz-motion-library first.",
  },
  {
    id: "modelz",
    label: "Models",
    hint: "Voxel and mesh modelling",
    skill: "creatorz-workflow",
    route: "build geometry with the modelling tools of this mode, read creatorz-workflow and the matching modelling skill first.",
  },
  {
    id: "roblox",
    label: "Roblox Studio",
    hint: "The connected place, scripts and tests",
    skill: "creatorz-roblox-studio",
    route: "work inside the connected Roblox Studio place with the studio_* tools; read creatorz-roblox-studio and creatorz-roblox-scripting first, then the matching creatorz-roblox-* skill for remotes, DataStore, physics, UI or testing.",
  },
  {
    id: "designz",
    label: "Designz",
    hint: "Interfaces, HUDs, layouts",
    skill: "creatorz-roblox-ui",
    route: "treat this as an interface design task: read creatorz-roblox-ui, use designz_list / designz_add / designz_update / designz_export to place layers on the artboard, then build the result with the CreatorzUI kit and check it in a play test. If images are attached, clone them exactly: measure the layout, spacing, type and colours instead of approximating.",
  },
  {
    id: "game",
    label: "Game",
    hint: "From one idea to a complete game",
    skill: "creatorz-game-blueprint",
    route: "read creatorz-game-blueprint, write the one-page blueprint, then build the complete playable game in order: data and economy, loop, remotes, HUD and panels, content, progression, world, polish, tests. Do not stop at a prototype.",
  },
  {
    id: "mystuff",
    label: "My Stuff",
    hint: "Search projects, conversations, notes, packs and Picturz, then analyze what you find",
    skill: "creatorz-workflow",
    route: "the user called @mystuff: dig through THEIR OWN Creatorz library and analyze it — call mystuff_list / mystuff_search to pull real projects, conversations, notes, imported SFX/audio packs, Picturz images and installed vault skills, then read the matching items (mystuff_read for a note's full text or a pack's manifest) and ground your answer in what actually exists. Quote names, counts and dates; never invent files. If the user wants something built from their stuff, open/use the real project or pack by name.",
  },
  {
    id: "picturz",
    label: "Picturz",
    hint: "Generate an exact image from code, or use ForgeGUI",
    skill: "creatorz-picturz",
    route: "the user called @picturz: generate an exact image — call picturz_generate with a scene `spec` (deterministic canvas rendering: gradients, measured wrapping text, shapes — no SVG) and/or picturz_forgegui when a ForgeGUI key is connected (thumbnail/gui/icon/avatar/sfx/model_3d generation with credits). Read creatorz-picturz first for sizes, presets and how to save results into My Stuff. Always look at the returned image and iterate on the spec if it is off.",
  },
  {
    id: "map",
    label: "Map",
    hint: "Create or fix a whole Roblox map: layout, terrain, dressing, coherence",
    skill: "creatorz-map-creation",
    route: "the user called @map: create or extend the connected place as a real map — read creatorz-level-layout, creatorz-map-creation and creatorz-map-coherence first; write the one-page plan (zones, ranked routes, landmarks, budget) and the identity sheet (palette, materials, scale anchors, light/fog) before placing geometry; shape terrain, block out districts and routes, dress them from a small kit of repeated variants, then prove it by walking the routes in studio_playtest and run the coherence drift audit. The place is the deliverable, not the boxes.",
  },
  {
    id: "web",
    label: "Web",
    hint: "Reference images and facts",
    skill: "creatorz-web-research",
    route: "use search_images / web_search for references before building, read creatorz-web-research, and credit what shaped the result.",
  },
];

export const MENTION_RE = /@([a-z][a-z0-9]*)/gi;

export function parseMentions(text: string): MentionDef[] {
  const seen = new Set<string>();
  const out: MentionDef[] = [];
  for (const m of text.matchAll(MENTION_RE)) {
    const id = m[1].toLowerCase();
    if (seen.has(id)) continue;
    const def = MENTIONS.find((x) => x.id === id);
    if (def) {
      seen.add(id);
      out.push(def);
    }
  }
  return out;
}

export function mentionsPrompt(text: string): string {
  const found = parseMentions(text);
  if (!found.length) return "";
  const lines = found.map((m, i) => `${i + 1}. **@${m.id}** — ${m.route}`);
  return `## Studios called in this brief\n${lines.join("\n")}\n\nThese calls are instructions, not decoration: use those tools in this run, in addition to whatever the project needs. If a called tool does not exist for this provider, do the same work with the closest available tool and say so.`;
}
