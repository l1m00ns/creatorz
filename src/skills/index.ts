/** Bundled agent skills (the same files are embedded in the Rust binary and copied into agent workspaces). */
const RAW = import.meta.glob("/skills/**/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export interface SkillFile {
  path: string;
  name: string;
  content: string;
}

export interface SkillDoc {
  id: string;
  name: string;
  description: string;
  body: string;
  raw: string;
  files: SkillFile[];
}

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return { meta, body: m[2] };
}

function build(): SkillDoc[] {
  const byId = new Map<string, SkillDoc>();
  for (const [path, raw] of Object.entries(RAW)) {
    const m = path.match(/\/skills\/([^/]+)\/(.+)$/);
    if (!m) continue;
    const [, id, file] = m;
    let s = byId.get(id);
    if (!s) {
      s = { id, name: id, description: "", body: "", raw: "", files: [] };
      byId.set(id, s);
    }
    if (file === "SKILL.md") {
      const { meta, body } = parseFrontmatter(raw);
      s.name = meta.name || id;
      s.description = meta.description || "";
      s.body = body;
      s.raw = raw;
    } else s.files.push({ path: file, name: file.split("/").pop()!, content: raw });
  }
  const order = [
    "creatorz-workflow",
    "creatorz-token-economy",
    "creatorz-web-research",
    "creatorz-texturing",
    "creatorz-animatorz",
    "creatorz-auto-rig",
    "creatorz-motion-library",
    "creatorz-soundz",
    "creatorz-sfx-library",
    "creatorz-visualz",
    "creatorz-vfx-library",
    "creatorz-av-sync",
    "creatorz-roblox-studio",
    "creatorz-level-layout",
    "creatorz-map-creation",
    "creatorz-map-coherence",
    "creatorz-game-blueprint",
    "creatorz-lua-development",
    "creatorz-roblox-scripting",
    "creatorz-roblox-ui",
    "creatorz-designz",
    "creatorz-picturz",
    "creatorz-picturz-studio",
    "creatorz-borrow",
    "creatorz-zfight-audit",
    "creatorz-forgegui",
    "creatorz-game-development",
    "creatorz-roblox-instances",
    "creatorz-roblox-remote-events",
    "creatorz-roblox-datastore",
    "creatorz-roblox-security",
    "creatorz-roblox-anticheat",
    "creatorz-custom-chat",
    "creatorz-nametags",
    "creatorz-github-tools",
    "creatorz-roblox-physics",
    "creatorz-roblox-pathfinding",
    "creatorz-roblox-terrain",
    "creatorz-roblox-tweening",
    "creatorz-roblox-audio",
    "creatorz-roblox-camera",
    "creatorz-roblox-chat",
    "creatorz-roblox-monetization",
    "creatorz-roblox-optimization",
    "creatorz-roblox-testing",
    "creatorz-roblox-avatar",
    "creatorz-roblox-animation",
    "creatorz-voxel-modeling",
    "creatorz-lowpoly-modeling",
    "creatorz-mesh-modeling",
    "creatorz-mesh-toolkit",
    "creatorz-discovery",
    "creatorz-blueprints",
    "creatorz-art-direction",
    "creatorz-characters",
    "creatorz-creatures",
    "creatorz-props-weapons",
    "creatorz-environments",
    "creatorz-vehicles",
    "creatorz-lowpoly-characters",
    "creatorz-lowpoly-props",
    "creatorz-lowpoly-nature",
    "creatorz-pbr-materials",
    "creatorz-rigging",
    "creatorz-animation",
    "creatorz-roblox-export",
    "creatorz-mesh-export",
    "creatorz-iteration",
    "creatorz-quality-review",
    "creatorz-blender-bridge",
    "creatorz-naming",
  ];
  return [...byId.values()].sort((a, b) => {
    const ia = order.indexOf(a.id),
      ib = order.indexOf(b.id);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.id.localeCompare(b.id);
  });
}

export const SKILLS: SkillDoc[] = build();

export function readSkill(id: string, file?: string): string {
  const s = SKILLS.find((x) => x.id === id || x.name === id);
  if (!s) throw new Error(`Unknown skill "${id}". Available: ${SKILLS.map((x) => x.id).join(", ")}`);
  if (file) {
    const f = s.files.find((x) => x.path === file || x.name === file);
    if (!f) throw new Error(`Skill ${id} has no file "${file}". Files: ${s.files.map((x) => x.path).join(", ") || "none"}`);
    return f.content;
  }
  const extra = s.files.length ? `\n\n---\nAdditional reference files in this skill (read with read_skill + file): ${s.files.map((f) => f.path).join(", ")}` : "";
  return s.raw + extra;
}
