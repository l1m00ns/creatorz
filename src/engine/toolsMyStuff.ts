import type { Schema, ToolDef } from "./tools";
import { ipc, isTauri } from "../lib/ipc";
import { useApp } from "../store/app";
import { useHistory } from "../store/history";
import { fmtBytes } from "../lib/utils";
import { renderPicturzSpec, renderSvgToPng, renderScenePng, sanitizePicturzName, runForgeGeneration, forgeKey, forgeError, PICTURZ_PRESETS, type PicturzPreset, type PicturzSpec } from "./picturz";

/**
 * My Stuff + Picturz + ForgeGUI agent tools. `@mystuff` / `@picturz` route here (see mentions.ts):
 * the agent reads the user's real library (projects, conversations, notes, packs, Picturz,
 * vault skills), renders exact images from code, or runs a ForgeGUI generation when a key exists.
 */

const num = (description: string, extra: Schema = {}): Schema => ({ type: "number", description, ...extra });
const int = (description: string, extra: Schema = {}): Schema => ({ type: "integer", description, ...extra });
const str = (description: string, extra: Schema = {}): Schema => ({ type: "string", description, ...extra });
const bool = (description: string): Schema => ({ type: "boolean", description });
const en = (values: readonly string[], description: string): Schema => ({ type: "string", enum: [...values], description });
const arr = (items: Schema, description: string, extra: Schema = {}): Schema => ({ type: "array", items, description, ...extra });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...(description ? { description } : {}),
});

const truncate = (v: unknown, n = 2000) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

const dateOf = (ms: number) => (ms ? new Date(ms).toISOString().slice(0, 16).replace("T", " ") : "—");
const match = (q: string, ...fields: (string | undefined)[]) => {
  if (!q) return true;
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

const SOURCES = ["projects", "conversations", "notes", "packs", "picturz", "vault_skills", "all"] as const;
type Source = (typeof SOURCES)[number];

async function collect(source: Source, query: string, limit: number) {
  const out: { source: string; title: string; detail: string; at?: number; id?: string }[] = [];
  const app = useApp.getState();
  const want = (s: Source) => source === "all" || source === s;

  if (want("projects")) {
    for (const p of app.library) {
      if (!match(query, p.name, p.description, p.mode)) continue;
      out.push({ source: "project", title: p.name, detail: `${p.mode ?? "model"} · ${p.voxels} voxels · ${p.parts} parts${p.animations ? ` · ${p.animations} clips` : ""}${p.sounds ? ` · ${p.sounds} sounds` : ""}${p.effects ? ` · ${p.effects} effects` : ""}`, at: p.updatedAt, id: p.id });
    }
  }
  if (want("conversations")) {
    for (const c of useHistory.getState().list) {
      if (!match(query, c.title, c.preview, c.projectName, c.agent)) continue;
      out.push({ source: "conversation", title: c.title, detail: `${c.projectName} · ${c.messages} messages${c.agent ? ` · ${c.agent}` : ""} · ${c.preview}`, at: c.updatedAt, id: c.id });
    }
  }
  if (isTauri && want("notes")) {
    for (const n of await ipc.notesList().catch(() => [])) {
      if (!match(query, n.title, n.body, n.tags.join(" "))) continue;
      out.push({ source: "note", title: n.title, detail: `${n.tags.length ? `[${n.tags.join(", ")}] ` : ""}${n.body.replace(/\s+/g, " ").slice(0, 180)}`, at: n.updatedAt, id: n.id });
    }
  }
  if (isTauri && want("packs")) {
    for (const p of await ipc.packsList().catch(() => [])) {
      if (!match(query, p.name, p.audio.join(" "))) continue;
      out.push({ source: "pack", title: p.name, detail: `${p.files.toLocaleString()} files · ${fmtBytes(p.bytes)} · ${p.audio.length} audio files${p.audio.length ? `: ${p.audio.slice(0, 8).join(", ")}${p.audio.length > 8 ? "…" : ""}` : ""}`, at: p.importedAt });
    }
  }
  if (isTauri && want("picturz")) {
    for (const r of await ipc.picturzList().catch(() => [])) {
      const meta = (r.meta ?? {}) as Record<string, unknown>;
      if (!match(query, r.name, String(meta.source ?? ""), String(meta.type ?? ""), String(meta.prompt ?? ""))) continue;
      out.push({ source: "picturz", title: r.name, detail: `${fmtBytes(r.bytes)} · ${String(meta.source ?? "code")}${meta.type ? ` · ${String(meta.type)}` : ""}${meta.prompt ? ` · “${String(meta.prompt).slice(0, 120)}”` : ""}`, at: r.at, id: r.id });
    }
  }
  if (isTauri && want("vault_skills")) {
    for (const s of await ipc.vaultSkills().catch(() => [])) {
      if (!match(query, s.id, s.name, s.description)) continue;
      out.push({ source: "vault skill", title: s.name, detail: `${s.id} — ${s.description}` });
    }
  }
  out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  return out.slice(0, Math.max(1, Math.min(200, limit)));
}

export const MYSTUFF_TOOLS: ToolDef[] = [
  {
    name: "mystuff_list",
    title: "List My Stuff",
    category: "library",
    mutates: false,
    description:
      "List the user's own Creatorz library: projects, conversations, notes, imported SFX/audio packs, Picturz images and installed Lih Folt Vault skills. Use when the user says @mystuff, asks what they already have, or wants something reused. `source` narrows to one kind (default all), `query` filters by words, `limit` caps the count. Results carry real names, counts and dates — quote them, never invent items.",
    schema: obj(
      {
        source: en(SOURCES, "What to list (default all)"),
        query: str("Filter words matched against names, tags and previews"),
        limit: int("Max items (default 40)"),
      },
      [],
    ),
    run: async (a) => {
      const items = await collect((a.source as Source) ?? "all", String(a.query ?? ""), Number(a.limit ?? 40));
      if (!items.length) return "My Stuff is empty for this filter. The user may need to create a project, write a note, import a pack or install the vault (Skills → Library).";
      const lines = items.map((i) => `- [${i.source}] ${i.title}${i.at ? ` (${dateOf(i.at)})` : ""} — ${i.detail}`);
      return `My Stuff (${items.length} item${items.length === 1 ? "" : "s"}):\n${lines.join("\n")}`;
    },
  },
  {
    name: "mystuff_search",
    title: "Search My Stuff",
    category: "library",
    mutates: false,
    description:
      "Full-text-ish search across everything the user owns in Creatorz (projects, conversations, notes, packs and their audio files, Picturz records, vault skills). Every word of `query` must appear somewhere in an item. Use for @mystuff lookups: what exists about X, find my note/pack/project about Y. Then read the best hits with mystuff_read or open them by name.",
    schema: obj({ query: str("Words to find"), limit: int("Max items (default 30)") }, ["query"]),
    run: async (a) => {
      const items = await collect("all", String(a.query ?? ""), Number(a.limit ?? 30));
      if (!items.length) return `Nothing in My Stuff matches “${a.query}”.`;
      return items.map((i) => `- [${i.source}] ${i.title} — ${i.detail}`).join("\n");
    },
  },
  {
    name: "mystuff_read",
    title: "Read a My Stuff item",
    category: "library",
    mutates: false,
    description:
      "Read one My Stuff item in full: a note's complete text, a pack's manifest and audio file list, or a Picturz record's metadata (source, prompt, generation id). `kind` selects the store; `id` is the note id, pack name or Picturz record id from mystuff_list/search.",
    schema: obj(
      {
        kind: en(["note", "pack", "picturz"], "Which store"),
        id: str("Note id, pack name or Picturz record id"),
      },
      ["kind", "id"],
    ),
    run: async (a) => {
      if (!isTauri) throw new Error("My Stuff needs the desktop app.");
      const id = String(a.id ?? "");
      if (a.kind === "note") {
        const note = (await ipc.notesList()).find((n) => n.id === id || n.title.toLowerCase() === id.toLowerCase());
        if (!note) throw new Error(`Note "${id}" not found.`);
        return `Note “${note.title}” (tags: ${note.tags.join(", ") || "none"}, updated ${dateOf(note.updatedAt)}):\n${note.body}`;
      }
      if (a.kind === "pack") {
        const pack = (await ipc.packsList()).find((p) => p.name.toLowerCase() === id.toLowerCase());
        if (!pack) throw new Error(`Pack "${id}" not found.`);
        return `Pack “${pack.name}”: ${pack.files.toLocaleString()} files, ${fmtBytes(pack.bytes)}, ${pack.audio.length} audio files.\n${pack.audio.map((f) => `- ${f}`).join("\n") || "(no audio files)"}`;
      }
      const rec = (await ipc.picturzList()).find((r) => r.id === id || r.name.toLowerCase() === id.toLowerCase());
      if (!rec) throw new Error(`Picturz record "${id}" not found.`);
      return `Picturz “${rec.name}” (${fmtBytes(rec.bytes)}, ${dateOf(rec.at)}, file ${rec.file}):\n${truncate(rec.meta, 1600)}`;
    },
  },
  {
    name: "pack_use_audio",
    title: "Use a pack audio file",
    category: "audio",
    mutates: true,
    description:
      "Bring an audio file from an imported pack (including the vault asset pack) into Soundz: reads the file and adds it to this project as a playable sound named after the file, so it can be mixed, previewed and sent to Studio. `pack` is the pack name, `file` is a path inside it (see mystuff_list). The sound plays back immediately.",
    schema: obj({ pack: str("Pack name"), file: str("Audio file inside the pack, e.g. ui/click.wav") }, ["pack", "file"]),
    run: async (a, { doc }) => {
      if (!isTauri) throw new Error("Pack audio needs the desktop app.");
      const path = await ipc.packAudioPath(String(a.pack), String(a.file));
      const { base64 } = await ipc.readAudioBase64(path);
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const ctx = new AudioContext();
      try {
        const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
        const name = String(a.file).split("/").pop()?.replace(/\.[^.]+$/, "") ?? "pack sound";
        const dur = Math.max(0.05, buffer.duration);
        doc.markStruct();
        doc.project.sounds ??= [];
        const layers: NonNullable<(typeof doc.project.sounds)[number]["layers"]> = [
          { name: "pack audio (silent placeholder — samples stored)", type: "noise", noise: "white", gain: 0, length: dur },
        ];
        // The samples are stored verbatim on the sound (packAudio): renderSound decodes and
        // plays them as-is; the zero-gain layer only gives the timeline the right length.
        const mime = path.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : path.toLowerCase().endsWith(".ogg") ? "audio/ogg" : path.toLowerCase().endsWith(".wav") ? "audio/wav" : undefined;
        const def = { id: `snd_${Math.random().toString(36).slice(2, 9)}`, name: name.slice(0, 60), duration: dur, layers, seed: 1, packAudio: { path, base64, mime } } as (typeof doc.project.sounds)[number];
        doc.project.sounds.push(def);
        doc.fx.soundId = def.id;
        return `Added “${def.name}” (${dur.toFixed(2)}s, from ${a.pack}/${a.file}) to Soundz with its real samples — press play in the Soundz panel to hear the exact pack file, and it exports/previews like any other sound.`;
      } finally {
        void ctx.close().catch(() => undefined);
      }
    },
  },
  {
    name: "picturz_generate",
    title: "Render an exact image (scene spec → PNG)",
    category: "library",
    mutates: true,
    description:
      "Render an EXACT image from a declarative scene spec and save it to My Stuff → Picturz. The spec is plain JSON drawn natively on canvas (no SVG): {background:{type:'gradient'|'solid'|'image',from,to,angle}, eyebrow, title, subtitle, vignette, grain, shapes:[{kind:'rect'|'circle'|'triangle'|'polygon'|'star'|'line'|'text'|'image', ...}]}. Coordinates are pixels or 0–1 fractions of the canvas, so one spec renders at any preset size (roblox-thumb 768×432, youtube-thumb 1280×720, icon 512×512, gui-16x9, avatar, model-card, banner…). Text wraps and is measured — titles are pixel-exact. The same spec always renders the same PNG: iterate on the spec until it is right, then look at the returned image. For back-compat you may still pass `svg` (a full SVG document, rasterized by the legacy path) or a legacy `scene` (title/subtitle/colors/shapes) — new work should use `spec`.",
    schema: obj(
      {
        name: str("File/record name in My Stuff"),
        spec: { type: "object", description: "Full Picturz scene spec (see description). Takes precedence over svg/scene.", additionalProperties: true },
        svg: str("Legacy: full SVG document (rasterized with the legacy renderer)"),
        scene: { type: "object", description: "Procedural scene: {title, subtitle, sky:[c1,c2], ground, shapes:[{kind:circle|rect|triangle,x,y,w,h,fill,opacity}]} (fractions 0-1 or pixels)" },
        preset: en(Object.keys(PICTURZ_PRESETS), "Canvas preset"),
        width: int("Custom width (≤4096)"),
        height: int("Custom height (≤4096)"),
        save: bool("Save to My Stuff → Picturz (default true)"),
      },
      ["name"],
    ),
    run: async (a) => {
      let png: Uint8Array;
      let width = Number(a.width ?? 0) || 0;
      let height = Number(a.height ?? 0) || 0;
      const preset = PICTURZ_PRESETS[a.preset as PicturzPreset];
      if (preset) { width = preset.width; height = preset.height; }
      const specInput = a.spec && typeof a.spec === "object" ? (a.spec as unknown as PicturzSpec) : null;
      if (specInput) {
        const rendered = await renderPicturzSpec({ ...specInput, width: width || specInput.width, height: height || specInput.height });
        png = rendered.png; width = rendered.width; height = rendered.height;
      } else if (typeof a.svg === "string" && a.svg.includes("<svg")) {
        const rendered = await renderSvgToPng(a.svg, width && height ? { width, height } : undefined);
        png = rendered.png;
        width = rendered.width; height = rendered.height;
      } else if (a.scene && typeof a.scene === "object") {
        const s = a.scene as Record<string, any>;
        const w = width || 1280, h = height || 720;
        const px = (v: unknown, base: number) => {
          const n = Number(v ?? 0);
          return n <= 1 ? n * base : n;
        };
        const shapes = (Array.isArray(s.shapes) ? s.shapes : []).map((sh: any) => ({
          kind: (["circle", "rect", "triangle"].includes(sh?.kind) ? sh.kind : "rect") as "circle" | "rect" | "triangle",
          x: px(sh?.x, w), y: px(sh?.y, h), w: px(sh?.w, w), h: px(sh?.h, h),
          fill: String(sh?.fill ?? "#ffffff"), opacity: sh?.opacity !== undefined ? Number(sh.opacity) : undefined,
        }));
        png = await renderScenePng({
          title: s.title ? String(s.title) : undefined,
          subtitle: s.subtitle ? String(s.subtitle) : undefined,
          width: w, height: h,
          sky: [String(s.sky?.[0] ?? "#274b8f"), String(s.sky?.[1] ?? "#e8a13c")],
          ground: String(s.ground ?? "#2f7d4f"),
          shapes,
        });
        width = w; height = h;
      } else {
        throw new Error("Give a `spec` object (preferred), a legacy `svg` string, or a legacy `scene` object.");
      }
      const name = sanitizePicturzName(String(a.name));
      let savedLine = "Not saved.";
      if (a.save !== false) {
        if (!isTauri) throw new Error("Saving to My Stuff needs the desktop app.");
        const { bytesToBase64 } = await import("../core/png");
        const rec = await ipc.picturzSave({
          name,
          base64: bytesToBase64(png),
          meta: { source: "code", prompt: name, preset: a.preset ?? "custom", width, height, engine: specInput ? "canvas" : "legacy" },
        });
        savedLine = `Saved to My Stuff → Picturz as “${rec.name}” (${rec.path}).`;
      }
      return {
        text: `Rendered “${name}” at ${width}×${height} (${fmtBytes(png.length)}). ${savedLine} Look at the image: if anything is off, fix the spec and render again — the same spec always gives the same pixels.`, 
        images: [{ data: (await import("../core/png")).bytesToBase64(png), mimeType: "image/png" }],
      };
    },
  },
  {
    name: "picturz_forgegui",
    title: "ForgeGUI generation",
    category: "library",
    mutates: true,
    description:
      "Generate with ForgeGUI (forgegui.dev) using the user's workspace key from Settings → ForgeGUI: thumbnail, gui, avatar, icon, clothing, model_3d, music, sfx or animation. Creates the generation (Idempotency-Key handled), polls every few seconds, downloads outputs authenticated and saves images to My Stuff → Picturz. This spends the workspace's credits — only call when the user asked for a ForgeGUI generation (or @picturz with a key connected). Without a key it fails with a clear message and you fall back to picturz_generate. `parameters` is type-specific JSON (thumbnail: {platform, style}; sfx: {category, duration, loop}…).",
    schema: obj(
      {
        type: en(["thumbnail", "gui", "avatar", "icon", "clothing", "model_3d", "music", "sfx", "animation"], "Generation type"),
        prompt: str("What to generate"),
        parameters: { type: "object", description: "Type-specific parameters", additionalProperties: true },
        reference_image_ids: arr(str("ForgeGUI upload id"), "Reference images (upload ids)"),
        max_credits: num("Optional credit cap for this generation"),
        name: str("Record name in My Stuff"),
        timeout_seconds: num("Poll timeout (default 600)"),
      },
      ["type", "prompt"],
    ),
    run: async (a) => {
      const r = await runForgeGeneration({
        type: String(a.type),
        prompt: String(a.prompt),
        parameters: (a.parameters as Record<string, unknown> | undefined) ?? undefined,
        referenceImageIds: (a.reference_image_ids as string[] | undefined) ?? undefined,
        maxCredits: a.max_credits !== undefined ? Number(a.max_credits) : undefined,
        name: a.name ? String(a.name) : undefined,
        timeoutMs: a.timeout_seconds !== undefined ? Number(a.timeout_seconds) * 1000 : undefined,
      });
      return `ForgeGUI ${a.type} generation ${r.generationId} (${r.status}). ${r.note}${r.saved.length ? `\n${r.saved.map((s) => `- ${s.name} — ${fmtBytes(s.bytes)} — ${s.path}`).join("\n")}` : ""}`;
    },
  },
  {
    name: "forgegui_account",
    title: "ForgeGUI account & capabilities",
    category: "library",
    mutates: false,
    description:
      "Read the connected ForgeGUI workspace: GET /api/v1/account (eligibility, credit balance) and, with `capabilities: true`, GET /api/v1/capabilities (per-type costs and limits). Use before picturz_forgegui when unsure the key works or credits suffice. Fails cleanly when no key is set.",
    schema: obj({ capabilities: bool("Also fetch capabilities/costs") }, []),
    run: async (a) => {
      if (!isTauri) throw new Error("ForgeGUI needs the desktop app.");
      const apiKey = forgeKey();
      if (!apiKey) throw new Error("No ForgeGUI API key. The user adds one in Settings → ForgeGUI.");
      const acc = await ipc.forgeguiRequest({ apiKey, method: "GET", path: "/api/v1/account" });
      if (!acc.ok) throw new Error(forgeError(acc.body, acc.status));
      let out = `ForgeGUI account: ${truncate(acc.body, 1200)}`;
      if (a.capabilities) {
        const cap = await ipc.forgeguiRequest({ apiKey, method: "GET", path: "/api/v1/capabilities" });
        out += cap.ok ? `\nCapabilities: ${truncate(cap.body, 1600)}` : `\nCapabilities failed: ${forgeError(cap.body, cap.status)}`;
      }
      return out;
    },
  },
  {
    name: "skills_import_pack",
    title: "Import a custom skill pack",
    category: "library",
    mutates: true,
    description:
      "Import a custom skills pack into Creatorz: a .zip holding one folder per skill (each with a SKILL.md), or a local folder path with the same layout. Imported skills are installed automatically — they appear in Skills → Library → Custom skills, merge into every agent workspace (.claude/skills + .agents/skills) on the next run, and are readable via `skills_read`. `zip_path` or `folder` (one of them). Returns the installed skill ids.",
    schema: obj(
      {
        zip_path: str("Path to a .zip skill pack"),
        folder: str("Local folder holding skill subfolders with SKILL.md"),
      },
      [],
    ),
    run: async (a) => {
      if (!isTauri) throw new Error("Importing skill packs needs the desktop app.");
      const zipPath = typeof a.zip_path === "string" ? a.zip_path : "";
      const folder = typeof a.folder === "string" ? a.folder : "";
      if (!zipPath && !folder) throw new Error("Give `zip_path` (a .zip pack) or `folder` (a local skills folder).");
      const r = zipPath ? await ipc.customSkillImportZip(zipPath) : await ipc.customSkillImportFolder(folder);
      return `Imported ${r.count} custom skill(s): ${r.skills.join(", ")}${r.files !== undefined ? ` (${r.files} files, ${fmtBytes(r.bytes ?? 0)})` : ""}. They are installed under Skills → Library → Custom skills and will be available to agents on the next run; read one with skills_read.`;
    },
  },
  {
    name: "skills_list_custom",
    title: "List custom (& vault) skills",
    category: "library",
    mutates: false,
    description:
      "List the skills the user imported as custom packs (Skills → Library → Custom skills) and, with `include_vault: true`, the installed Lih Folt Vault V2 skills. Each row gives the skill id, name and description from its SKILL.md frontmatter. Use before skills_read, or to answer 'what skills do I have installed'.",
    schema: obj({ include_vault: bool("Also list the vault skills"), query: str("Filter words") }, []),
    run: async (a) => {
      if (!isTauri) throw new Error("Custom skills need the desktop app.");
      const custom = await ipc.customSkillsList().catch(() => []);
      const vault = a.include_vault ? await ipc.vaultSkills().catch(() => []) : [];
      const q = String(a.query ?? "").toLowerCase();
      const keep = (id: string, name: string, d: string) => !q || `${id} ${name} ${d}`.toLowerCase().includes(q);
      const lines = [
        ...custom.filter((s) => keep(s.id, s.name, s.description)).map((s) => `- [custom] ${s.id} — ${s.name}: ${s.description}`),
        ...vault.filter((s) => keep(s.id, s.name, s.description)).map((s) => `- [vault] ${s.id} — ${s.name}: ${s.description}`),
      ];
      return lines.length ? `${lines.length} installed skill(s):\n${lines.join("\n")}` : "No custom skills installed yet. Import a pack with skills_import_pack, or open Skills → Library.";
    },
  },
  {
    name: "skills_read",
    title: "Read a custom or vault skill",
    category: "library",
    mutates: false,
    description:
      "Read the SKILL.md of an installed custom skill (or a vault skill) by id — the full instructions the agent workspace will load. Use after skills_list_custom to actually learn a pack's workflow before following it. Custom ids win over vault ids of the same name.",
    schema: obj({ id: str("Skill id, e.g. 'my-rigging-pack'") }, ["id"]),
    run: async (a) => {
      if (!isTauri) throw new Error("Custom skills need the desktop app.");
      const id = String(a.id ?? "");
      try {
        const text = await ipc.customSkillRead(id);
        return `Custom skill “${id}”:\n${text.slice(0, 24000)}`;
      } catch {
        const all = await ipc.vaultSkills().catch(() => []);
        const v = all.find((s) => s.id === id);
        if (v) return `Vault skill “${id}” is installed (listed in Skills → Library). Its full text is merged into agent workspaces on the next run; here is its catalog entry:\n${truncate(v, 2000)}`;
        throw new Error(`Skill "${id}" not found among custom or vault skills. List them with skills_list_custom.`);
      }
    },
  },
  {
    name: "vault_status",
    title: "Lih Folt Vault V2 status",
    category: "library",
    mutates: false,
    description:
      "Report the Lih Folt Vault V2 download state: total size (~1.40 GB), bytes already on disk, whether it is downloaded/extracted/installed, and how many skills it carries. `action: 'download'` starts (or resumes) the download with progress streamed to the user's Library tab; `action: 'remove'` deletes the vault. Use to answer 'is the vault installed?' or to kick off the download without opening the UI.",
    schema: obj({ action: en(["status", "download", "remove"], "What to do (default status)") }, []),
    run: async (a) => {
      if (!isTauri) throw new Error("The vault needs the desktop app.");
      const act = String(a.action ?? "status");
      if (act === "download") {
        const r = await ipc.vaultDownload(() => undefined);
        return `Vault download finished: ${r.files.toLocaleString()} files, ${fmtBytes(r.bytes)} extracted. Skills are installed — see skills_list_custom (include_vault) or Skills → Library.`;
      }
      if (act === "remove") {
        await ipc.vaultRemove();
        return "Lih Folt Vault V2 removed from disk (builtins and custom skills are untouched).";
      }
      const info = await ipc.vaultInfo();
      const lines = [
        `Total size: ${fmtBytes(info.remoteSize || 1403304263)} (zip, ~1.40 GB)`,
        `Downloaded so far: ${fmtBytes(info.downloadedBytes)}`,
        `State: ${info.installed ? "installed" : info.downloadedBytes > 0 ? "partly downloaded (resume available)" : "not downloaded"}`,
        `Skills in the vault: ${info.skills?.length ?? 0}`,
      ];
      return `Lih Folt Vault V2:\n${lines.join("\n")}`;
    },
  },
  {
    name: "github_tool_download",
    title: "Download a GitHub release tool",
    category: "library",
    mutates: true,
    description:
      "Download a tool/asset from a public GitHub release: `owner` + `repo` (+ optional `tag` ignored — always the latest release). Picks the right asset for this machine (Windows x64: .msi Creatorz exact → any Creatorz MSI → -setup.exe → any setup → .zip tools), downloads it streamed into the app-data updates folder with progress in the UI, and returns the absolute path + size. `asset_name` forces an exact asset by name; `install_skills: true` imports it as a skill pack when it is a .zip. Use for 'download X from GitHub' requests (see creatorz-github-tools skill). Never downloads private repos and never auto-runs anything.",
    schema: obj(
      {
        owner: str("Repository owner, e.g. 'lihfolk-cy'"),
        repo: str("Repository name, e.g. 'v2-vault'"),
        asset_name: str("Exact asset file name to take instead of auto-picking"),
        install_skills: bool("If the download is a .zip, import it as a custom skill pack"),
      },
      ["owner", "repo"],
    ),
    run: async (a) => {
      if (!isTauri) throw new Error("Downloading tools needs the desktop app.");
      const owner = String(a.owner ?? "").trim();
      const repo = String(a.repo ?? "").trim();
      if (!owner || !repo) throw new Error("Give `owner` and `repo`.");
      const rel = await ipc.githubLatestRelease(owner, repo).catch((e) => { throw new Error(`Could not read the latest release of ${owner}/${repo}: ${e instanceof Error ? e.message : String(e)}`); });
      if (!rel.assets?.length) throw new Error(`Release ${rel.tag} of ${owner}/${repo} has no assets to download.`);
      const forced = String(a.asset_name ?? "").trim();
      const pick = forced
        ? rel.assets.find((x) => x.name.toLowerCase() === forced.toLowerCase())
        : rel.assets.find((x) => /^creatorz_.*_x64_en-us\.msi$/i.test(x.name))
          ?? rel.assets.find((x) => /^creatorz_.*\.msi$/i.test(x.name))
          ?? rel.assets.find((x) => /-setup\.exe$/i.test(x.name))
          ?? rel.assets.find((x) => /setup\.exe$/i.test(x.name))
          ?? rel.assets.find((x) => /win.*\.(zip|exe)$/i.test(x.name))
          ?? rel.assets.find((x) => /windows.*\.(zip|exe)$/i.test(x.name))
          ?? rel.assets.find((x) => /x64.*\.zip$/i.test(x.name))
          ?? rel.assets.find((x) => /\.zip$/i.test(x.name));
      if (!pick) {
        const list = rel.assets.map((x) => `- ${x.name} (${fmtBytes(x.size)})`).join("\n");
        throw new Error(`No suitable Windows asset in ${owner}/${repo} ${rel.tag}. Available:\n${list}\nPass asset_name to force one.`);
      }
      const path = await ipc.githubDownloadAsset(pick.browser_download_url, pick.name);
      let extra = "";
      if (a.install_skills && /\.zip$/i.test(pick.name)) {
        const r = await ipc.customSkillImportZip(path);
        extra = ` Imported as skill pack: ${r.skills.join(", ")} (${fmtBytes(r.bytes ?? 0)}).`;
      }
      return `Downloaded ${pick.name} (${fmtBytes(pick.size)}) from ${owner}/${repo} ${rel.tag} → ${path}.${extra} Nothing was run automatically.`;
    },
  },
  {
    name: "notes_manage",
    title: "Manage My Stuff notes",
    category: "library",
    mutates: true,
    description:
      "Create, update or delete a note in My Stuff (the user's own notes store, searchable via @mystuff). `action:'save'` writes `title`+`body`+`tags` (new note, or updates the one with id/title); `action:'delete'` removes `id`; `action:'list'` returns note titles. Notes persist in the app data folder and survive restarts.",
    schema: obj(
      {
        action: en(["save", "delete", "list"], "What to do"),
        id: str("Note id (for update/delete)"),
        title: str("Note title (for save)"),
        body: str("Note text (for save)"),
        tags: arr(str("tag"), "Tags (for save)"),
      },
      ["action"],
    ),
    run: async (a) => {
      if (!isTauri) throw new Error("Notes need the desktop app.");
      const act = String(a.action);
      const notes = await ipc.notesList().catch(() => []);
      if (act === "list") return notes.length ? notes.map((n) => `- ${n.id} — “${n.title}”${n.tags.length ? ` [${n.tags.join(", ")}]` : ""} (${dateOf(n.updatedAt)})`).join("\n") : "No notes yet.";
      if (act === "delete") {
        const id = String(a.id ?? "");
        const next = notes.filter((n) => n.id !== id && n.title.toLowerCase() !== id.toLowerCase());
        if (next.length === notes.length) throw new Error(`Note "${id}" not found.`);
        await ipc.notesSave(next);
        return `Deleted note "${id}".`;
      }
      const title = String(a.title ?? "").trim();
      if (!title) throw new Error("`title` is required to save a note.");
      const body = String(a.body ?? "");
      const tags = (Array.isArray(a.tags) ? a.tags.map(String) : []).filter(Boolean);
      const idArg = String(a.id ?? "");
      const at = Date.now();
      const idx = notes.findIndex((n) => (idArg && n.id === idArg) || n.title.toLowerCase() === title.toLowerCase());
      const note = idx >= 0 ? { ...notes[idx], title, body, tags, updatedAt: at } : { id: `note_${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, body, tags, createdAt: at, updatedAt: at };
      const next = idx >= 0 ? notes.map((n, i) => (i === idx ? note : n)) : [note, ...notes];
      await ipc.notesSave(next);
      return `${idx >= 0 ? "Updated" : "Created"} note “${title}” (${note.id}). It is searchable with @mystuff.`;
    },
  },
  {
    name: "packs_manage",
    title: "Manage imported packs",
    category: "library",
    mutates: true,
    description:
      "List or delete imported asset packs (My Stuff packs, including the vault asset pack and SFX packs). `action:'list'` reports each pack's files, size and audio files; `action:'delete'` removes `name`. To import a new zip use the My Stuff page (or pack_use_audio for a file you already know).",
    schema: obj({ action: en(["list", "delete"], "What to do"), name: str("Pack name (for delete)") }, ["action"]),
    run: async (a) => {
      if (!isTauri) throw new Error("Packs need the desktop app.");
      if (String(a.action) === "delete") {
        const name = String(a.name ?? "");
        if (!name) throw new Error("`name` is required to delete a pack.");
        await ipc.packDelete(name);
        return `Deleted pack “${name}”.`;
      }
      const packs = await ipc.packsList().catch(() => []);
      if (!packs.length) return "No packs imported yet. Import one from My Stuff (SFX / asset pack zip).";
      return packs.map((p) => `- ${p.name}: ${p.files.toLocaleString()} files · ${fmtBytes(p.bytes)} · ${p.audio.length} audio (${p.audio.slice(0, 6).join(", ") || "none"})`).join("\n");
    },
  },
  {
    name: "picturz_list",
    title: "List Picturz renders",
    category: "library",
    mutates: false,
    description:
      "List the images/files saved in My Stuff → Picturz (code renders and ForgeGUI outputs) with source, format, size, date and prompt. `query` filters by words. Use before reusing a render — details pair with mystuff_read(kind:'picturz').",
    schema: obj({ query: str("Filter words"), limit: int("Max items (default 30)") }, []),
    run: async (a) => {
      if (!isTauri) throw new Error("Picturz needs the desktop app.");
      const q = String(a.query ?? "").toLowerCase();
      const all = await ipc.picturzList().catch(() => []);
      const items = all.filter((r) => { const m = (r.meta ?? {}) as Record<string, unknown>; return !q || `${r.name} ${r.format ?? ""} ${String(m.source ?? "")} ${String(m.type ?? "")} ${String(m.prompt ?? "")}`.toLowerCase().includes(q); }).slice(0, Math.max(1, Number(a.limit ?? 30)));
      if (!items.length) return "No Picturz renders yet. Create one with picturz_generate (exact, from code) or picturz_forgegui.";
      return items.map((r) => { const m = (r.meta ?? {}) as Record<string, unknown>; return `- ${r.name} · ${r.format ?? r.file.split(".").pop()} · ${fmtBytes(r.bytes)} · ${String(m.source ?? "code")}${m.width ? ` · ${String(m.width)}×${String(m.height)}` : ""}${m.prompt ? ` · “${String(m.prompt).slice(0, 100)}”` : ""} (${dateOf(r.at)})`; }).join("\n");
    },
  },
  {
    name: "library_inspect_file",
    title: "Inspect a model file",
    category: "library",
    mutates: false,
    description:
      "Read-only inspection of a model file on disk (rbxm, rbxmx, glb, gltf, fbx, obj, stl, ply): format, size, class counts, instance outline and script names for Roblox files, readable strings otherwise. Nothing is imported or uploaded. Use before studio_import_file or to audit a file the user mentions.",
    schema: obj({ path: str("Absolute path to the file"), name: str("Optional display name (default: file name from path)"), base64: str("Optional base64 bytes when the file is not on disk") }, ["path"]),
    run: async (a) => {
      if (!isTauri) throw new Error("File inspection needs the desktop app.");
      const path = String(a.path ?? "");
      const { inspectImportFile } = await import("./importFile");
      const { base64ToBytes } = await import("../core/png");
      const bytes = a.base64 ? base64ToBytes(String(a.base64)) : base64ToBytes(await ipc.readFileBase64(path));
      const fileName = String(a.name ?? path.split(/[\\/]/).pop() ?? path);
      const info = await inspectImportFile(fileName, bytes);
      const notes = info.notes.length ? `\nNotes: ${info.notes.join(" ")}` : "";
      return `${info.summary}${notes}`;
    },
  },
  {
    name: "app_navigate",
    title: "Open an app page",
    category: "library",
    mutates: false,
    description:
      "Bring the Creatorz window to a page: playground (the 3D editor), mystuff (notes/packs/projects), picturz (exact images + ForgeGUI), skills (Library tab holds vault + custom packs), library, designz, animatorz, settings, providers, bridges, patchNotes. Use when the user asks to open/show a section, or before asking them to act there.",
    schema: obj({ page: en(["playground", "mystuff", "picturz", "skills", "library", "designz", "animatorz", "settings", "providers", "bridges", "patchnotes", "home"], "Page to open") }, ["page"]),
    run: async (a) => {
      const page = String(a.page ?? "playground");
      useApp.getState().setView(page === "patchnotes" ? "patchNotes" : (page as never));
      return `Opened ${page} in Creatorz.`;
    },
  },
  {
    name: "app_status",
    title: "Creatorz app status",
    category: "library",
    mutates: false,
    description:
      "Snapshot of the running app for MCP clients: version, open tabs, active tab, every project in the local library (name, voxels, parts, clips), installed custom/vault skill counts, Picturz render count, note/pack counts, ForgeGUI key presence and Roblox Open Cloud key presence. Never returns secret values. Use to orient a session ('where am I, what exists').",
    schema: obj({}, []),
    run: async (a) => {
      void a;
      const app = useApp.getState();
      const parts: string[] = [`Creatorz 3.0.3 · tabs: ${app.tabs.length} open, active: ${app.activeTab ?? "none"}`];
      parts.push(`Library projects: ${app.library.length}`);
      for (const p of app.library.slice(0, 12)) parts.push(`  - ${p.name}: ${p.voxels} voxels, ${p.parts} parts${p.animations ? `, ${p.animations} clips` : ""}`);
      if (isTauri) {
        const [custom, vault, renders, notes] = await Promise.all([ipc.customSkillsList().catch(() => []), ipc.vaultSkills().catch(() => []), ipc.picturzList().catch(() => []), ipc.notesList().catch(() => [])]);
        parts.push(`Custom skills: ${custom.length} · Vault skills: ${vault.length} · Picturz renders: ${renders.length} · Notes: ${notes.length}`);
      }
      parts.push(`ForgeGUI key: ${forgeKey() ? "connected" : "not set"} · Roblox Open Cloud key: ${app.settings.roblox?.apiKey ? "connected" : "not set"}`);
      return parts.join("\n");
    },
  },
];
