import { create } from "zustand";
import { mergeModels } from "./models";
import { decodeModel, fetchLive, loadSnapshot, saveSnapshot, type LiveSnapshot } from "./live";

/** AI provider catalog (built by scripts/build-catalog.mjs from models.dev, LiteLLM, OpenRouter + Creatorz additions). */

export type Protocol = "openai" | "anthropic";
export type Category = "cloud" | "gateway" | "local" | "china" | "enterprise" | "custom";

export interface CatalogModel {
  id: string;
  name: string;
  tools: boolean;
  vision: boolean;
  reasoning: boolean;
  openWeights: boolean;
  /** Listed at $0 by a provider with a genuine free offer */
  free?: boolean;
  /** False when an ID was discovered or entered without capability metadata. */
  capabilitiesKnown?: boolean;
  context?: number;
  cost?: [number, number];
  released?: string;
  /** Reasoning effort levels the model accepts (from models.dev) */
  efforts?: string[];
  description?: string;
}

export interface CatalogProvider {
  id: string;
  name: string;
  protocol: Protocol;
  baseUrl: string;
  needsBaseUrl: boolean;
  editBase?: boolean;
  auth: "bearer" | "x-api-key" | "api-key";
  env: string[];
  doc?: string;
  site?: string;
  note?: string;
  keyOptional?: boolean;
  local?: boolean;
  via?: "openrouter";
  route?: string;
  category: Category;
  popular?: number;
  /** What is free with this provider (free tier, free models, local…) */
  free?: string;
  freeModels?: number;
  logo: string | null;
  logoMono?: boolean;
  source: string;
  models: CatalogModel[];
}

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
interface RawProvider extends Omit<CatalogProvider, "models"> {
  models: RawModel[];
}

export const CATEGORY_META: Record<Category, { label: string; description: string }> = {
  cloud: { label: "Cloud", description: "Model labs and inference clouds" },
  gateway: { label: "Gateways", description: "Routers that expose many models behind one key" },
  enterprise: { label: "Enterprise", description: "Hyperscalers and enterprise platforms" },
  china: { label: "Asia", description: "Providers based in China and Asia" },
  local: { label: "Local", description: "Runtimes on your own machine, no key needed" },
  custom: { label: "Custom", description: "Any OpenAI- or Anthropic-compatible endpoint" },
};

const decode = decodeModel;

/** Refresh the live catalog when the newest data is older than this. */
const STALE_MS = 6 * 3600_000;

export interface RefreshResult {
  added: number;
  providers: number;
  sources: string[];
}

interface CatalogState {
  status: "idle" | "loading" | "ready" | "error";
  providers: CatalogProvider[];
  byId: Map<string, CatalogProvider>;
  modelCount: number;
  generatedAt?: string;
  /** When the model lists were last refreshed from the live sources */
  refreshedAt?: number;
  refreshSources?: string[];
  refreshing: boolean;
  refreshError?: string;
  load: () => Promise<void>;
  /** Pull the latest model lists (models.dev, OpenRouter, Anthropic Models API with a key). */
  refresh: (opts?: { anthropicKey?: string }) => Promise<RefreshResult | null>;
}

let loading: Promise<void> | null = null;
let refreshing: Promise<RefreshResult | null> | null = null;

/** Replace the model lists of known providers; providers missing from the snapshot keep theirs. */
function applySnapshot(providers: CatalogProvider[], snap: LiveSnapshot) {
  let added = 0;
  let touched = 0;
  const next = providers.map((p) => {
    const live = snap.models[p.id];
    if (!live?.length || p.via || p.local) return p;
    if (p.source !== "models.dev" && p.id !== "openrouter" && p.id !== "anthropic") return p;
    const before = new Set(p.models.map((m) => m.id));
    added += live.filter((m) => !before.has(m.id)).length;
    touched++;
    const freeModels = p.free ? live.filter((m) => m.free).length || undefined : p.freeModels;
    return { ...p, models: live, freeModels };
  });
  return { next, added, touched };
}

function indexed(providers: CatalogProvider[]) {
  return { providers, byId: new Map(providers.map((p) => [p.id, p])), modelCount: providers.reduce((n, p) => n + p.models.length, 0) };
}

export const useCatalog = create<CatalogState>((set, get) => ({
  status: "idle",
  providers: [],
  byId: new Map(),
  modelCount: 0,
  load: () => {
    if (get().status === "ready") return Promise.resolve();
    if (loading) return loading;
    set({ status: "loading" });
    loading = fetch("/catalog.json")
      .then((r) => {
        if (!r.ok) throw new Error(`catalog ${r.status}`);
        return r.json();
      })
      .then((raw: { generatedAt: string; providers: RawProvider[] }) => {
        let providers = raw.providers.map((p) => ({ ...p, models: p.models.map(decode) })) as CatalogProvider[];
        providers.sort((a, b) => (a.popular ?? 999) - (b.popular ?? 999) || a.name.localeCompare(b.name));
        // a previous live refresh newer than the bundled snapshot wins
        const snap = loadSnapshot();
        const bundledAt = Date.parse(raw.generatedAt) || 0;
        let refreshedAt: number | undefined;
        if (snap && snap.at > bundledAt) {
          providers = applySnapshot(providers, snap).next;
          refreshedAt = snap.at;
        }
        set({ status: "ready", ...indexed(providers), generatedAt: raw.generatedAt, refreshedAt, refreshSources: refreshedAt ? snap?.sources : undefined });
        if (Date.now() - Math.max(refreshedAt ?? 0, bundledAt) > STALE_MS) setTimeout(() => void get().refresh(), 1500);
      })
      .catch(() => set({ status: "error" }))
      .finally(() => {
        loading = null;
      });
    return loading;
  },

  refreshing: false,
  refresh: async (opts = {}) => {
    if (refreshing) return refreshing;
    if (get().status !== "ready") await get().load();
    set({ refreshing: true, refreshError: undefined });
    refreshing = (async () => {
      try {
        let anthropicKey = opts.anthropicKey;
        if (anthropicKey === undefined) {
          const app = await import("../store/app");
          anthropicKey = app.resolveKey("anthropic") || undefined;
        }
        const snap = await fetchLive({ anthropicKey });
        saveSnapshot(snap);
        const { next, added, touched } = applySnapshot(get().providers, snap);
        set({ ...indexed(next), refreshedAt: snap.at, refreshSources: snap.sources, refreshing: false });
        return { added, providers: touched, sources: snap.sources };
      } catch (e) {
        set({ refreshing: false, refreshError: e instanceof Error ? e.message : String(e) });
        return null;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  },
}));

export const getProvider = (id: string | undefined | null) => (id ? useCatalog.getState().byId.get(id) : undefined);

export function logoUrl(p: CatalogProvider) {
  return p.logo ? `/${p.logo}` : null;
}

export function fmtContext(n?: number) {
  if (!n) return "";
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  return `${Math.round(n / 1000)}k`;
}

export function fmtCost(c?: [number, number]) {
  if (!c) return "";
  const f = (v: number) => (v === 0 ? "0" : v < 0.1 ? v.toFixed(3) : v < 10 ? v.toFixed(2) : v.toFixed(0));
  return `$${f(c[0])} / $${f(c[1])}`;
}

/** Simple fuzzy-ish search on provider name/id/site. */
export function searchProviders(list: CatalogProvider[], q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter((p) => p.name.toLowerCase().includes(s) || p.id.includes(s) || (p.site ?? "").includes(s) || p.models.some((m) => m.id.toLowerCase().includes(s)));
}

/** Providers reachable through OpenRouter use OpenRouter's model list. */
export function modelsOf(p: CatalogProvider, discovered?: string[], custom: string[] = []): CatalogModel[] {
  const base = p.via === "openrouter" ? getProvider("openrouter")?.models ?? [] : p.models;
  return mergeModels(base, discovered, custom);
}
