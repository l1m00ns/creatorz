import { proxyFetch } from "../lib/net";
import type { CatalogModel } from "./catalog";

/**
 * Live catalog refresh: the bundled catalog.json is a snapshot, so the app pulls the latest model
 * lists from models.dev (every lab, with prices, context and effort levels), OpenRouter's public
 * models API and, when an Anthropic key is available, the official Anthropic Models API.
 */

const MODELS_DEV = "https://models.dev/api.json";
const OPENROUTER = "https://openrouter.ai/api/v1/models";
const ANTHROPIC = "https://api.anthropic.com/v1/models?limit=1000";
const STORE = "creatorz.catalog.live.v1";

/** Providers whose descriptions are worth keeping (they feed the local agents' model pickers). */
const DESCRIBED = new Set(["anthropic", "openai"]);

interface MdModel {
  id: string;
  name?: string;
  description?: string;
  tool_call?: boolean;
  attachment?: boolean;
  reasoning?: boolean;
  open_weights?: boolean;
  modalities?: { input?: string[] };
  limit?: { context?: number };
  cost?: { input?: number; output?: number };
  release_date?: string;
  reasoning_options?: { type?: string; values?: string[] }[];
}

interface OrModel {
  id: string;
  name?: string;
  created?: number;
  context_length?: number;
  architecture?: { input_modalities?: string[] };
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
}

/** Compact form persisted between sessions (same keys as catalog.json). */
interface RawModel {
  i: string;
  n: string;
  f: number;
  c?: number;
  p?: [number, number];
  d?: string;
  e?: string[];
  s?: string;
}

export interface LiveSnapshot {
  at: number;
  sources: string[];
  models: Record<string, CatalogModel[]>;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function fromModelsDev(models: Record<string, MdModel> | undefined, providerId: string): CatalogModel[] {
  // cost 0 on subscription "plan" providers means "included in the plan", not free
  const canBeFree = !/plan|coding/.test(providerId);
  return Object.values(models ?? {})
    .filter((m) => m && m.tool_call)
    .sort((a, b) => String(b.release_date ?? "").localeCompare(String(a.release_date ?? "")))
    .map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      tools: true,
      vision: !!(m.attachment || m.modalities?.input?.includes("image")),
      reasoning: !!m.reasoning,
      openWeights: !!m.open_weights,
      free: canBeFree && !!m.cost && !(m.cost.input ?? 0) && !(m.cost.output ?? 0),
      context: m.limit?.context,
      cost: m.cost && (m.cost.input || m.cost.output) ? ([m.cost.input ?? 0, m.cost.output ?? 0] as [number, number]) : undefined,
      released: m.release_date,
      efforts: m.reasoning_options?.find((o) => o.type === "effort")?.values,
      description: DESCRIBED.has(providerId) ? m.description : undefined,
    }));
}

export function fromOpenRouter(data: OrModel[]): CatalogModel[] {
  return data
    .filter((m) => m.supported_parameters?.includes("tools") && !m.id.startsWith("~") && !m.id.endsWith(":batch"))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .map((m) => {
      const pin = Number(m.pricing?.prompt ?? 0) * 1e6;
      const pout = Number(m.pricing?.completion ?? 0) * 1e6;
      const priced = pin >= 0 && pout >= 0;
      return {
        id: m.id,
        name: m.name ?? m.id,
        tools: true,
        vision: !!m.architecture?.input_modalities?.includes("image"),
        reasoning: !!m.supported_parameters?.includes("reasoning"),
        openWeights: false,
        free: m.id.endsWith(":free") || (priced && pin === 0 && pout === 0),
        context: m.context_length,
        cost: priced && (pin || pout) ? ([round(pin), round(pout)] as [number, number]) : undefined,
        released: m.created ? new Date(m.created * 1000).toISOString().slice(0, 10) : undefined,
      };
    });
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await proxyFetch(url, { headers: { accept: "application/json", "user-agent": "creatorz", ...headers } });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return (await res.json()) as T;
}

/** The models an Anthropic key can use, with their official display names and context windows. */
async function anthropicModels(key: string): Promise<CatalogModel[]> {
  const j = await getJson<{ data?: { id: string; display_name?: string; created_at?: string; max_input_tokens?: number }[] }>(ANTHROPIC, {
    "x-api-key": key,
    "anthropic-version": "2023-06-01",
  });
  return (j.data ?? []).map((m) => ({
    id: m.id,
    name: m.display_name ?? m.id,
    tools: true,
    vision: true,
    reasoning: true,
    openWeights: false,
    context: m.max_input_tokens,
    released: m.created_at?.slice(0, 10),
  }));
}

/** Official list wins for which IDs exist; models.dev keeps prices, efforts and descriptions. */
function mergeOfficial(catalog: CatalogModel[] | undefined, official: CatalogModel[]): CatalogModel[] {
  const known = new Map((catalog ?? []).map((m) => [m.id, m]));
  const merged = official.map((m) => ({ ...m, ...known.get(m.id), name: known.get(m.id)?.name ?? m.name }));
  const extra = (catalog ?? []).filter((m) => !official.some((o) => o.id === m.id));
  return [...merged, ...extra];
}

export async function fetchLive(opts: { anthropicKey?: string } = {}): Promise<LiveSnapshot> {
  const [md, or, an] = await Promise.allSettled([
    getJson<Record<string, { models?: Record<string, MdModel> }>>(MODELS_DEV),
    getJson<{ data?: OrModel[] }>(OPENROUTER),
    opts.anthropicKey ? anthropicModels(opts.anthropicKey) : Promise.reject(new Error("no key")),
  ]);
  const models: Record<string, CatalogModel[]> = {};
  const sources: string[] = [];
  if (md.status === "fulfilled") {
    for (const [id, p] of Object.entries(md.value)) {
      const list = fromModelsDev(p?.models, id);
      if (list.length) models[id] = list;
    }
    sources.push("models.dev");
  }
  if (or.status === "fulfilled" && or.value.data?.length) {
    models.openrouter = fromOpenRouter(or.value.data);
    sources.push("OpenRouter");
  }
  if (an.status === "fulfilled" && an.value.length) {
    models.anthropic = mergeOfficial(models.anthropic, an.value);
    sources.push("Anthropic Models API");
  }
  if (!sources.length) throw new Error(md.status === "rejected" ? String(md.reason) : "No catalog source could be reached");
  return { at: Date.now(), sources, models };
}

// ------------------------------------------------------------------ persistence
function encode(m: CatalogModel): RawModel {
  const o: RawModel = { i: m.id, n: m.name, f: (m.tools ? 1 : 0) | (m.vision ? 2 : 0) | (m.reasoning ? 4 : 0) | (m.openWeights ? 8 : 0) | (m.free ? 16 : 0) };
  if (m.context) o.c = m.context;
  if (m.cost) o.p = m.cost;
  if (m.released) o.d = m.released;
  if (m.efforts?.length) o.e = m.efforts;
  if (m.description) o.s = m.description;
  return o;
}

export function decodeModel(m: RawModel): CatalogModel {
  return {
    id: m.i,
    name: m.n,
    tools: !!(m.f & 1),
    vision: !!(m.f & 2),
    reasoning: !!(m.f & 4),
    openWeights: !!(m.f & 8),
    free: !!(m.f & 16),
    context: m.c,
    cost: m.p,
    released: m.d,
    efforts: m.e,
    description: m.s,
  };
}

export function saveSnapshot(s: LiveSnapshot) {
  try {
    const models = Object.fromEntries(Object.entries(s.models).map(([k, v]) => [k, v.map(encode)]));
    localStorage.setItem(STORE, JSON.stringify({ at: s.at, sources: s.sources, models }));
  } catch {
    /* quota or storage disabled: the refresh still applies to this session */
  }
}

export function loadSnapshot(): LiveSnapshot | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const j = JSON.parse(raw) as { at: number; sources: string[]; models: Record<string, RawModel[]> };
    return { at: j.at, sources: j.sources ?? [], models: Object.fromEntries(Object.entries(j.models ?? {}).map(([k, v]) => [k, v.map(decodeModel)])) };
  } catch {
    return null;
  }
}
