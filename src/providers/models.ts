import type { CatalogModel } from "./catalog";
import type { LocalModel, LocalModels } from "../lib/ipc";

export type LocalAgent = "claude" | "codex" | "opencode";

export function uniqueModelIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

/** A successful discovery is authoritative; custom choices survive refreshes. */
export function mergeModels(catalog: CatalogModel[], discovered?: string[], custom: string[] = []): CatalogModel[] {
  const known = new Map(catalog.map((model) => [model.id, model]));
  const ids = uniqueModelIds([...custom, ...(discovered ?? catalog.map((model) => model.id))]);
  return ids.map((id) => known.get(id) ?? {
    id, name: id, tools: false, vision: false, reasoning: false, openWeights: false, capabilitiesKnown: false,
  });
}

/** Suggestions are labels, not a claim that the CLI account grants model access. */
export function localModelSuggestions(agent: LocalAgent, catalog: CatalogModel[], current = ""): string[] {
  if (agent === "opencode") return uniqueModelIds([current]);
  const aliases = agent === "claude" ? ["opus", "sonnet", "haiku", "fable"] : [];
  const candidates = catalog.filter((model) => model.tools && (agent === "claude" ? model.id.startsWith("claude-") : /^(gpt-[\d]|o[134](?:-|$))/.test(model.id)));
  return uniqueModelIds([current, ...aliases, ...candidates.map((model) => model.id)]);
}

// ------------------------------------------------------------------ Claude Code lineup
// Effort levels and defaults as documented for Claude Code (code.claude.com/docs/en/model-config).
const E5 = ["low", "medium", "high", "xhigh", "max"];
const E46 = ["low", "medium", "high", "max"];
const E45 = ["low", "medium", "high"];

interface ClaudeInfo {
  label: string;
  description: string;
  efforts: string[];
  effort?: string;
  legacy?: boolean;
}

export const CLAUDE_MODELS: Record<string, ClaudeInfo> = {
  "claude-fable-5-1": { label: "Fable 5.1", description: "Most capable · demanding reasoning and long-horizon agentic work", efforts: E5, effort: "high" },
  "claude-opus-5-5": { label: "Opus 5.5", description: "Long-running agentic coding and knowledge work", efforts: E5, effort: "medium" },
  "claude-sonnet-5-5": { label: "Sonnet 5.5", description: "Best combination of speed and intelligence", efforts: E5, effort: "medium" },
  "claude-haiku-5-5": { label: "Haiku 5.5", description: "Fastest · high-volume, latency-sensitive tasks", efforts: E5, effort: "medium" },
  "claude-fable-5": { label: "Fable 5", description: "Previous Fable", efforts: E5, effort: "high", legacy: true },
  "claude-opus-5": { label: "Opus 5", description: "Previous Opus", efforts: E5, effort: "high", legacy: true },
  "claude-sonnet-5": { label: "Sonnet 5", description: "Previous Sonnet", efforts: E5, effort: "high", legacy: true },
  "claude-opus-4-8": { label: "Opus 4.8", description: "Legacy Opus", efforts: E5, effort: "high", legacy: true },
  "claude-opus-4-7": { label: "Opus 4.7", description: "Legacy Opus", efforts: E5, effort: "xhigh", legacy: true },
  "claude-opus-4-6": { label: "Opus 4.6", description: "Legacy Opus · 1M with [1m]", efforts: E46, effort: "high", legacy: true },
  "claude-sonnet-4-6": { label: "Sonnet 4.6", description: "Legacy Sonnet · 1M with [1m]", efforts: E46, effort: "high", legacy: true },
  "claude-opus-4-5": { label: "Opus 4.5", description: "Legacy Opus", efforts: E45, effort: "high", legacy: true },
  "claude-sonnet-4-5": { label: "Sonnet 4.5", description: "Legacy Sonnet", efforts: [], legacy: true },
  "claude-haiku-4-5": { label: "Haiku 4.5", description: "Legacy Haiku", efforts: [], legacy: true },
};

/** Claude Code aliases always point at the newest model of their line. */
const CLAUDE_ALIASES: { id: string; line: string; label: string; hint: string }[] = [
  { id: "opus", line: "opus", label: "Opus", hint: "recommended for most work" },
  { id: "fable", line: "fable", label: "Fable", hint: "most capable, when your plan includes it" },
  { id: "sonnet", line: "sonnet", label: "Sonnet", hint: "fast and capable" },
  { id: "haiku", line: "haiku", label: "Haiku", hint: "fastest" },
  { id: "best", line: "fable", label: "Best available", hint: "Fable when your plan has it, otherwise Opus" },
];

const DATED = /-\d{8}$/;
const baseId = (id: string) => id.replace(/\[1m\]$/i, "");

/** Readable label for a Claude model ID that is not in the table (a model newer than this build). */
function claudeLabel(id: string, catalogName?: string) {
  if (catalogName && catalogName !== id) return catalogName.replace(/^Claude\s+/i, "");
  const m = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
}

function claudeEntry(id: string, catalog?: CatalogModel, group?: string, extra?: Partial<LocalModel>): LocalModel {
  const info = CLAUDE_MODELS[baseId(id)];
  const oneM = /\[1m\]$/i.test(id);
  return {
    id,
    label: (info?.label ?? claudeLabel(baseId(id), catalog?.name)) + (oneM ? " · 1M" : ""),
    description: info?.description ?? catalog?.description ?? "",
    efforts: info?.efforts ?? catalog?.efforts ?? E5,
    default_effort: info?.effort ?? null,
    context_window: oneM ? 1_000_000 : catalog?.context ?? null,
    group: group ?? null,
    ...extra,
  };
}

function claudeList(local: LocalModels | null, catalog: CatalogModel[]): LocalModel[] {
  const versions = new Map<string, CatalogModel | undefined>();
  for (const m of catalog) if (/^claude-/.test(m.id) && !DATED.test(m.id) && !/mythos/.test(m.id)) versions.set(m.id, m);
  for (const id of Object.keys(CLAUDE_MODELS)) if (!versions.has(id)) versions.set(id, undefined);
  const byRelease = [...versions.entries()].sort((a, b) => String(b[1]?.released ?? "").localeCompare(String(a[1]?.released ?? "")));
  const latestOf = (line: string) => byRelease.find(([id]) => id.startsWith(`claude-${line}-`) && !CLAUDE_MODELS[id]?.legacy)?.[0] ?? byRelease.find(([id]) => id.startsWith(`claude-${line}-`))?.[0];

  const out: LocalModel[] = [];
  const add = (m: LocalModel) => {
    if (!out.some((x) => x.id === m.id)) out.push(m);
  };
  for (const a of CLAUDE_ALIASES) {
    const target = latestOf(a.line);
    const t = target ? claudeEntry(target, versions.get(target)) : undefined;
    add({ id: a.id, label: a.label, description: `${t ? `${t.label} · ` : ""}${a.hint}`, efforts: t?.efforts ?? E5, default_effort: t?.default_effort ?? null, context_window: t?.context_window ?? null, group: "Aliases · always the latest" });
  }
  for (const m of local?.claude ?? []) add(claudeEntry(m.id, versions.get(baseId(m.id)), "From your Claude Code", { label: m.label !== m.id ? m.label : claudeEntry(m.id, versions.get(baseId(m.id))).label, description: m.description || claudeEntry(m.id).description }));
  const tier = (id: string) => {
    const i = ["fable", "opus", "sonnet", "haiku"].findIndex((line) => id.startsWith(`claude-${line}-`));
    return i < 0 ? 9 : i;
  };
  const latest = byRelease.filter(([id]) => !CLAUDE_MODELS[id]?.legacy).sort((a, b) => tier(a[0]) - tier(b[0]));
  for (const [id, m] of latest) add(claudeEntry(id, m, "Latest models"));
  for (const [id, m] of byRelease) if (CLAUDE_MODELS[id]?.legacy) add(claudeEntry(id, m, "Previous models"));
  return out;
}

function codexList(local: LocalModels | null, catalog: CatalogModel[]): LocalModel[] {
  if (local?.codex.length) return local.codex;
  // no Codex catalog on this machine: OpenAI's tool-capable reasoning models from the live catalog
  return catalog
    .filter((m) => m.reasoning && /^(gpt-[5-9]|o\d|codex)/.test(m.id) && !/(realtime|audio|image|search|nano)/.test(m.id))
    .slice(0, 16)
    .map((m) => ({ id: m.id, label: m.name, description: m.description ?? "", efforts: m.efforts ?? ["low", "medium", "high"], default_effort: null, context_window: m.context ?? null, group: "OpenAI catalog" }));
}

/** Everything a local agent can run: the CLI's own catalog merged with the live provider catalog. */
export function localModelList(agent: LocalAgent, local: LocalModels | null, catalog: CatalogModel[]): LocalModel[] {
  if (agent === "opencode") return local?.opencode ?? [];
  return agent === "claude" ? claudeList(local, catalog) : codexList(local, catalog);
}
