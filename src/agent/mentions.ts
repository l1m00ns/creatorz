/**
 * `@studio` mentions: the user can address a studio directly in the brief.
 * The mention stays in the prompt (models read it), and buildTaskPrompt adds the
 * routing block below so the agent reaches for the right skills and tools itself.
 */

export type MentionId = "visualz" | "soundz" | "animatorz" | "modelz" | "roblox" | "codz" | "designz" | "mapz" | "web";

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
    route: "work inside the connected Roblox Studio place with the studio_* tools, read creatorz-roblox-studio and creatorz-roblox-scripting first.",
  },
  {
    id: "codz",
    label: "Codz",
    hint: "Luau architecture, modules, gameplay",
    skill: "creatorz-lua-development",
    route: "treat this as a Luau engineering task: read creatorz-lua-development, then write into the place with studio_write_script (never files), and test with studio_playtest before answering.",
  },
  {
    id: "designz",
    label: "Designz",
    hint: "Interfaces, HUDs, layouts",
    skill: "creatorz-roblox-ui",
    route: "treat this as an interface design task: read creatorz-roblox-ui, use designz_list / designz_add / designz_update / designz_export to place layers on the artboard, then build the result with the CreatorzUI kit and check it in a play test.",
  },
  {
    id: "mapz",
    label: "Mapz",
    hint: "Terrain, biomes, complete maps",
    skill: "creatorz-mapz",
    route: "generate the terrain with mapz_generate, run the returned Luau with studio_run_luau, then build the gameplay layer (spawns, boundaries, props, lighting) and play test the map.",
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
