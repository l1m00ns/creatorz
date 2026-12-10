import { create } from "zustand";
import { toast } from "sonner";
import type { AssetMode, Studio } from "../core/types";
import type { ProjectSummary } from "../core/types";
import { assetEmpty, createProject, deserializeProject, modeOf, projectBlank, projectSummary, serializeProject } from "../core/project";
import { ipc, type BridgeInfo, type ProviderStatus, type AppPaths, type LocalModels } from "../lib/ipc";
import { ProjectDoc, getDoc, registerDoc, unregisterDoc } from "./doc";
import { renderThumbnail } from "../engine/render";
import { useCatalog } from "../providers/catalog";
import { readEnvKeys } from "../lib/net";
import { logger, type LogLevel } from "../lib/logger";
import { DEFAULT_LANGUAGE, LANGUAGES } from "../i18n/languages";
import { applyDocumentLanguage } from "../i18n";

export type View = "home" | "playground" | "animatorz" | "library" | "providers" | "skills" | "settings" | "bridges" | "patchNotes" | "designz" | "mystuff" | "picturz";

/** Which agent generates assets: a local CLI agent, or a catalog provider + model through its API. */
export type AgentChoice = { kind: "claude" } | { kind: "codex" } | { kind: "opencode" } | { kind: "api"; provider: string; model: string };

export interface Connection {
  apiKey: string;
  baseUrl: string;
  /** Account signed in on the provider's own site, shown in Providers */
  account?: string;
  /** model ids discovered with "Test connection" (GET /models) */
  models?: string[];
  customModels?: string[];
  addedAt: number;
  verifiedAt?: number;
}

export type AccentId = "ember" | "violet" | "azure" | "mint" | "rose" | "gold" | "mono";

export type ThemeId = "obsidian" | "midnight" | "aurora" | "nord" | "sand";

export interface ThemeMeta {
  label: string;
  hint: string;
  swatch: [string, string];
  /** Applied when the theme is picked: the theme owns its accent and geometry */
  accent?: AccentId;
  radius?: number;
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  obsidian: { label: "Obsidian", hint: "The neutral dark studio · true blacks, calm greys", swatch: ["#09090b", "#1c1c1f"] },
  midnight: { label: "Midnight Blue", hint: "Deep navy surfaces, cooler borders, less glare", swatch: ["#080b12", "#151d2b"] },
  aurora: { label: "Aurora", hint: "Desaturated forest-slate with a faint accent glow", swatch: ["#0a0f0d", "#16211c"] },
  nord: { label: "Nord", hint: "The arctic palette: blue-grey panels, soft contrast", swatch: ["#2e3440", "#3b4252"] },
  sand: { label: "Warm Stone", hint: "Espresso-brown panels for long evening sessions", swatch: ["#0f0d0b", "#221d18"] },
};

export interface ThemeSettings {
  id: ThemeId;
  density: "comfortable" | "compact";
  fontSize: number;
  radius: number;
  /** Display face for headings, boot screen and cards */
  themedType: boolean;
}

export const ACCENTS: Record<AccentId, { label: string; a: string; b: string }> = {
  ember: { label: "Ember", a: "#ff6a3d", b: "#ffb547" },
  violet: { label: "Violet", a: "#8b5cf6", b: "#d946ef" },
  azure: { label: "Azure", a: "#3b82f6", b: "#22d3ee" },
  mint: { label: "Mint", a: "#10b981", b: "#a3e635" },
  rose: { label: "Rose", a: "#f43f5e", b: "#fb923c" },
  gold: { label: "Gold", a: "#eab308", b: "#fde047" },
  mono: { label: "Graphite", a: "#e4e4e7", b: "#a1a1aa" },
};

export interface Settings {
  agent: AgentChoice;
  /** BCP-47 / ISO 639 code chosen at first start or in Settings */
  language: string;
  claude: { enabled: boolean; path: string; model: string; effort: string; permissionMode: "auto" | "default" | "acceptEdits" | "plan" | "bypassPermissions" };
  codex: { enabled: boolean; path: string; model: string; effort: string };
  opencode: { enabled: boolean; path: string; model: string; effort: string };
  connections: Record<string, Connection>;
  favoriteModels: string[];
  /** Agents launched together by the multi-agent mode */
  squad: AgentChoice[];
  blender: { enabled: boolean; command: string; args: string };
  /** The user's own Open Cloud key, for uploads to Roblox */
  roblox: { apiKey: string; creatorType: "user" | "group"; creatorId: string };
  /** GitHub device-flow session and the repository exports go to */
  github: { clientId: string; token: string; login: string; avatar: string; repo: string; branch: string };
  /** ForgeGUI workspace API key (forgegui.dev → Dashboard → API Keys). Empty = feature off, never blocks the app. */
  forgegui: { apiKey: string };
  /** GitHub repository that publishes releases, checked by the updater */
  updates: { repo: string; checkOnStart: boolean };
  viewport: { ao: boolean; shadows: boolean; bloom: boolean; grid: boolean; autoFocus: boolean; popEffect: boolean };
  generation: { size: string; animate: boolean; autoReview: boolean; customInstructions: string; contextSaver: boolean; askQuestions: boolean; mode: AssetMode; /** How far the detail pass goes on every asset */ precision: "draft" | "standard" | "high" | "ultra" };
  export: { meshScale: number; studsPerVoxel: number };
  appearance: { accent: AccentId; motion: boolean; autoCollapse: boolean };
  theme: ThemeSettings;
  /** Retried once when the chosen model fails before the run produced anything */
  fallback: AgentChoice | null;
  /** Token economy: shorter instructions, fewer skills, batched calls, fewer renders */
  economy: { enabled: boolean };
  streaming: { enabled: boolean; thoughts: boolean; usage: boolean; reconnect: boolean };
  webSearch: {
    enabled: boolean;
    provider: "auto" | "google" | "openverse" | "wikimedia";
    googleKey: string;
    googleCx: string;
    maxImages: number;
    attribution: boolean;
  };
  annotations: { enabled: boolean; quote: boolean };
  logging: { level: LogLevel; http: boolean; persist: boolean };
  prompt: { autoEnhance: boolean; style: "precise" | "creative" };
  disabledSkills: string[];
  openTabs: string[];
  activeTab: string | null;
  sidebarCollapsed: boolean;
  /** The Get started tour was completed or skipped */
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  agent: { kind: "claude" },
  language: DEFAULT_LANGUAGE,
  claude: { enabled: true, path: "", model: "", effort: "", permissionMode: "auto" },
  codex: { enabled: true, path: "", model: "", effort: "" },
  opencode: { enabled: true, path: "", model: "", effort: "" },
  connections: {},
  favoriteModels: [],
  squad: [{ kind: "claude" }, { kind: "codex" }],
  blender: { enabled: false, command: "uvx", args: "blender-mcp" },
  roblox: { apiKey: "", creatorType: "user", creatorId: "" },
  github: { clientId: "", token: "", login: "", avatar: "", repo: "", branch: "main" },
  forgegui: { apiKey: "" },
  updates: { repo: "l1m00ns/creatorz", checkOnStart: true },
  viewport: { ao: true, shadows: true, bloom: true, grid: true, autoFocus: true, popEffect: true },
  generation: { size: "m", animate: true, autoReview: true, customInstructions: "", contextSaver: true, askQuestions: true, mode: "pixel", precision: "high" },
  export: { meshScale: 0.1, studsPerVoxel: 0.25 },
  appearance: { accent: "ember", motion: true, autoCollapse: true },
  theme: { id: "obsidian", density: "comfortable", fontSize: 13, radius: 7, themedType: true },
  fallback: null,
  economy: { enabled: false },
  streaming: { enabled: true, thoughts: true, usage: true, reconnect: true },
  webSearch: { enabled: false, provider: "auto", googleKey: "", googleCx: "", maxImages: 6, attribution: true },
  annotations: { enabled: true, quote: true },
  logging: { level: "info", http: false, persist: false },
  prompt: { autoEnhance: false, style: "precise" },
  disabledSkills: [],
  openTabs: [],
  activeTab: null,
  sidebarCollapsed: false,
  onboarded: false,
};

type LegacySettings = Partial<Settings> & {
  defaultProvider?: string;
  anthropic?: { apiKey?: string; model?: string };
  openai?: { apiKey?: string; baseUrl?: string; model?: string };
};

function mergeSettings(raw: LegacySettings | null): Settings {
  const d = structuredClone(DEFAULT_SETTINGS);
  if (!raw) return d;
  const { defaultProvider, anthropic, openai, ...s } = raw;
  const out: Settings = {
    ...d,
    ...s,
    claude: { ...d.claude, ...(s.claude ?? {}) },
    codex: { ...d.codex, ...(s.codex ?? {}) },
    opencode: { ...d.opencode, ...(s.opencode ?? {}) },
    connections: { ...(s.connections ?? {}) },
    blender: { ...d.blender, ...(s.blender ?? {}) },
    roblox: { ...d.roblox, ...(s.roblox ?? {}) },
    github: { ...d.github, ...(s.github ?? {}) },
    forgegui: { ...d.forgegui, ...(s.forgegui ?? {}) },
    updates: { ...d.updates, ...(s.updates ?? {}) },
    viewport: { ...d.viewport, ...(s.viewport ?? {}) },
    generation: { ...d.generation, ...(s.generation ?? {}) },
    export: { ...d.export, ...(s.export ?? {}) },
    appearance: { ...d.appearance, ...(s.appearance ?? {}) },
    theme: { ...d.theme, ...(s.theme ?? {}) },
    economy: { ...d.economy, ...(s.economy ?? {}) },
    streaming: { ...d.streaming, ...(s.streaming ?? {}) },
    webSearch: { ...d.webSearch, ...(s.webSearch ?? {}) },
    annotations: { ...d.annotations, ...(s.annotations ?? {}) },
    logging: { ...d.logging, ...(s.logging ?? {}) },
    prompt: { ...d.prompt, ...(s.prompt ?? {}) },
  };
  const renamed: Record<string, string> = {
    "voxel-blueprints": "creatorz-blueprints", "voxel-art-direction": "creatorz-art-direction", "voxel-characters": "creatorz-characters",
    "voxel-creatures": "creatorz-creatures", "voxel-props-weapons": "creatorz-props-weapons", "voxel-environments": "creatorz-environments",
    "voxel-vehicles": "creatorz-vehicles", "voxel-animation": "creatorz-animation", "roblox-export": "creatorz-roblox-export",
    "asset-quality-review": "creatorz-quality-review", "blender-mcp-bridge": "creatorz-blender-bridge",
  };
  if (!out.updates.repo.trim() || out.updates.repo === "l1m00ns/creatorz-update") out.updates.repo = d.updates.repo;
  if (!(out.theme.id in THEMES)) out.theme.id = "obsidian";
  if (!(out.appearance.accent in ACCENTS)) out.appearance.accent = "ember";
  if (!LANGUAGES.some((l) => l.code === out.language)) out.language = DEFAULT_LANGUAGE;
  if (!["auto", "google", "openverse", "wikimedia"].includes(out.webSearch.provider)) out.webSearch.provider = "auto";
  out.disabledSkills = out.disabledSkills.map((id) => renamed[id] ?? id);
  delete (out.generation as Record<string, unknown>).style;
  // migrate the first-version provider settings
  if (anthropic?.apiKey && !out.connections.anthropic) out.connections.anthropic = { apiKey: anthropic.apiKey, baseUrl: "", addedAt: Date.now() };
  if (openai?.apiKey && openai.baseUrl) {
    const id = /openrouter/.test(openai.baseUrl) ? "openrouter" : /api\.openai\.com/.test(openai.baseUrl) ? "openai" : "custom-openai";
    if (!out.connections[id]) out.connections[id] = { apiKey: openai.apiKey, baseUrl: id === "custom-openai" ? openai.baseUrl : "", addedAt: Date.now() };
  }
  // Freebuff support was removed entirely: purge its connection and fall back to a default agent.
  delete out.connections.freebuff;
  if (out.agent?.kind === "api" && out.agent.provider === "freebuff") out.agent = { kind: "claude" };
  if (!s.agent && defaultProvider) {
    if (defaultProvider === "codex") out.agent = { kind: "codex" };
    else if (defaultProvider === "anthropic" && anthropic?.apiKey) out.agent = { kind: "api", provider: "anthropic", model: anthropic.model || "claude-opus-5-5" };
  }
  return out;
}

export function applyAppearance(a: Settings["appearance"], theme: Settings["theme"] = DEFAULT_SETTINGS.theme) {
  const acc = ACCENTS[a.accent] ?? ACCENTS.ember;
  const r = document.documentElement;
  r.style.setProperty("--cz-accent", acc.a);
  r.style.setProperty("--cz-accent-2", acc.b);
  r.dataset.motion = a.motion ? "on" : "off";
  r.dataset.theme = theme.id;
  r.dataset.density = theme.density;
  r.dataset.type = theme.themedType ? "themed" : "default";
  r.style.setProperty("--cz-font-size", `${theme.fontSize}px`);
  r.style.setProperty("--cz-radius", `${theme.radius}px`);
  r.style.setProperty("--radius-lg", `${theme.radius}px`);
  r.style.setProperty("--radius-xl", `${theme.radius + 1}px`);
  r.style.setProperty("--radius-2xl", `${theme.radius + 3}px`);
  r.style.setProperty("--radius-3xl", `${theme.radius + 5}px`);
}

interface AppState {
  ready: boolean;
  view: View;
  settings: Settings;
  tabs: string[];
  activeTab: string | null;
  providers: ProviderStatus[];
  detecting: boolean;
  bridge: BridgeInfo | null;
  paths: AppPaths | null;
  library: ProjectSummary[];
  pendingPrompt: { docId: string; prompt: string; agent?: AgentChoice; askQuestions?: boolean } | null;
  /** Models offered by the local Claude Code / Codex installs (read from their caches) */
  localModels: LocalModels | null;
  localModelsLoading: boolean;
  /** API keys found in environment variables (never persisted) */
  envKeys: Record<string, string>;
  paletteOpen: boolean;
  /** Boot screen status */
  bootStep: string;
  bootProgress: number;
  /** Get started tour shown on demand (first launch shows it automatically) */
  onboardingOpen: boolean;
  /** Sidebar temporarily expanded while the playground keeps it collapsed */
  sidebarPeek: boolean;
  providerSheet: string | null;
  /** Roblox Studio connection dialog */
  robloxOpen: boolean;

  init: () => Promise<void>;
  setView: (v: View) => void;
  updateSettings: (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => void;
  detectProviders: () => Promise<void>;
  scanEnvKeys: () => Promise<number>;
  /** Read the models of the local CLIs; `refresh` asks Codex for its live catalog. */
  loadLocalModels: (refresh?: boolean) => Promise<void>;
  connect: (providerId: string, conn: Partial<Connection>) => void;
  disconnect: (providerId: string) => void;
  refreshLibrary: () => Promise<void>;
  newProject: (name?: string, mode?: AssetMode) => ProjectDoc;
  /** Add a separate model to a multi-model project (a small project inside the project). */
  newModel: (source?: ProjectDoc) => ProjectDoc;
  openProject: (id: string) => Promise<ProjectDoc | undefined>;
  activateTab: (id: string) => void;
  closeTab: (id: string) => Promise<void>;
  saveDoc: (doc: ProjectDoc, withThumb?: boolean) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  importProjectJson: (json: string) => Promise<ProjectDoc>;
  /** Move to a studio on the open asset, or start what that studio needs. */
  openStudio: (studio: Studio) => void;
  /** Import a 3D file as a new asset in Animatorz. */
  importModel: (file: File) => Promise<ProjectDoc | undefined>;
}

/** API key for a provider: explicit key, else an environment variable, else the OpenRouter key for routed providers. */
export function resolveKey(providerId: string): string {
  const { settings, envKeys } = useApp.getState();
  const p = useCatalog.getState().byId.get(providerId);
  const own = settings.connections[providerId]?.apiKey;
  if (own) return own;
  for (const e of p?.env ?? []) if (envKeys[e]) return envKeys[e];
  if (p?.via === "openrouter") return resolveKey("openrouter");
  return "";
}

export function resolveBaseUrl(providerId: string): string {
  const p = useCatalog.getState().byId.get(providerId);
  const conn = useApp.getState().settings.connections[providerId];
  return (conn?.baseUrl || p?.baseUrl || "").replace(/\/+$/, "");
}

/** Where a provider's key comes from (for the UI). */
export function keySource(providerId: string): "manual" | "env" | "openrouter" | null {
  const { settings, envKeys } = useApp.getState();
  const p = useCatalog.getState().byId.get(providerId);
  if (settings.connections[providerId]?.apiKey) return "manual";
  if ((p?.env ?? []).some((e) => envKeys[e])) return "env";
  if (p?.via === "openrouter" && resolveKey("openrouter")) return "openrouter";
  return null;
}

/** A provider is usable when it has a key (or doesn't need one) and a base URL. */
export function isConnected(providerId: string): boolean {
  const { settings } = useApp.getState();
  const p = useCatalog.getState().byId.get(providerId);
  if (!p) return false;
  const conn = settings.connections[providerId];
  if (p.needsBaseUrl && !conn?.baseUrl) return false;
  if (!resolveBaseUrl(providerId)) return false;
  if (p.keyOptional) return !!conn;
  return !!resolveKey(providerId);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  view: "home",
  settings: DEFAULT_SETTINGS,
  tabs: [],
  activeTab: null,
  providers: [],
  detecting: false,
  bridge: null,
  paths: null,
  library: [],
  pendingPrompt: null,
  envKeys: {},
  localModels: null,
  localModelsLoading: false,
  paletteOpen: false,
  bootStep: "Starting",
  bootProgress: 0.05,
  onboardingOpen: false,
  sidebarPeek: false,
  providerSheet: null,
  robloxOpen: false,

  init: async () => {
    set({ bootStep: "Loading your settings", bootProgress: 0.12 });
    const raw = await ipc.loadSettings<Partial<Settings>>().catch(() => null);
    const settings = mergeSettings(raw as LegacySettings | null);
    set({ settings });
    applyAppearance(settings.appearance, settings.theme);
    applyDocumentLanguage(settings.language);
    logger.setLevel(settings.logging.level);
    logger.info("app", `Settings loaded · theme ${settings.theme.id} · ${settings.economy.enabled ? "eco" : "standard"} mode`);
    void useCatalog.getState().load().then(() => get().scanEnvKeys());
    set({ bootStep: "Starting the MCP bridge", bootProgress: 0.32 });
    const [bridge, paths] = await Promise.all([ipc.bridgeInfo().catch(() => null), ipc.appPaths().catch(() => null)]);
    set({ bridge, paths, bootStep: "Opening your library", bootProgress: 0.55 });
    await get().refreshLibrary();
    set({ bootStep: "Restoring your tabs", bootProgress: 0.78 });
    // restore tabs
    const tabs: string[] = [];
    for (const id of settings.openTabs) {
      try {
        const doc = await loadDoc(id);
        if (doc) tabs.push(doc.id);
      } catch {
        /* removed project */
      }
    }
    const active = settings.activeTab && tabs.includes(settings.activeTab) ? settings.activeTab : tabs[0] ?? null;
    set({ tabs, activeTab: active, ready: true, bootStep: "Ready", bootProgress: 1 });
    void get().detectProviders();
    startAutosave();
  },

  setView: (view) => set({ view }),

  updateSettings: (patch) => {
    const cur = get().settings;
    const p = typeof patch === "function" ? patch(cur) : patch;
    const settings = { ...cur, ...p };
    set({ settings });
    if (p.appearance || p.theme) applyAppearance(settings.appearance, settings.theme);
    if (p.language) applyDocumentLanguage(settings.language);
    if (p.logging?.level) logger.setLevel(p.logging.level);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void ipc.saveSettings(get().settings), 300);
  },

  detectProviders: async () => {
    set({ detecting: true });
    try {
      const providers = await ipc.detectProviders();
      set({ providers });
      void get().loadLocalModels();
      const a = get().settings.agent;
      const ok = (id: string) => providers.some((p) => p.id === id && p.installed);
      if ((a.kind === "claude" || a.kind === "codex" || a.kind === "opencode") && !ok(a.kind)) {
        if (ok("claude")) get().updateSettings({ agent: { kind: "claude" } });
        else if (ok("codex")) get().updateSettings({ agent: { kind: "codex" } });
        else if (ok("opencode")) get().updateSettings({ agent: { kind: "opencode" } });
      }
    } catch (e) {
      toast.error("Provider detection failed", { description: String(e) });
    } finally {
      set({ detecting: false });
    }
  },

  loadLocalModels: async (refresh = true) => {
    set({ localModelsLoading: true });
    // the cache answers instantly, then the live Codex catalog replaces it
    if (refresh && !get().localModels) {
      const cached = await ipc.localModels(false, get().settings.codex.path).catch(() => null);
      if (cached) set({ localModels: cached });
    }
    const localModels = await ipc.localModels(refresh, get().settings.codex.path).catch(() => null);
    set({ localModelsLoading: false, ...(localModels ? { localModels } : {}) });
  },

  scanEnvKeys: async () => {
    await useCatalog.getState().load();
    const names = [...new Set(useCatalog.getState().providers.flatMap((p) => p.env))];
    const envKeys = await readEnvKeys(names).catch(() => ({}) as Record<string, string>);
    set({ envKeys });
    return Object.keys(envKeys).length;
  },

  connect: (providerId, conn) => {
    const cur = get().settings.connections[providerId];
    const next: Connection = Object.assign({ apiKey: "", baseUrl: "", addedAt: Date.now() }, cur, conn);
    get().updateSettings({ connections: { ...get().settings.connections, [providerId]: next } });
  },

  disconnect: (providerId) => {
    const c = { ...get().settings.connections };
    delete c[providerId];
    const a = get().settings.agent;
    get().updateSettings({ connections: c, ...(a.kind === "api" && a.provider === providerId ? { agent: { kind: "claude" } as AgentChoice } : {}) });
  },

  refreshLibrary: async () => {
    const library = await ipc.listProjects().catch(() => []);
    library.sort((a, b) => b.updatedAt - a.updatedAt);
    set({ library });
  },

  newProject: (name, mode) => {
    const project = createProject(name ?? `Untitled ${get().library.length + get().tabs.length + 1}`, mode ?? get().settings.generation.mode);
    const doc = new ProjectDoc(project);
    doc.dirty = true;
    registerDoc(doc);
    const tabs = [...get().tabs, doc.id];
    set({ tabs, activeTab: doc.id, view: "playground" });
    persistTabs();
    return doc;
  },

  newModel: (source) => {
    const base = source ?? getDoc(get().activeTab ?? "");
    if (!base) return get().newProject();
    const meta = base.project.meta;
    if (!meta.collectionId) {
      meta.collectionId = meta.id;
      meta.collectionName = meta.name;
      base.touch();
    }
    const collectionId = meta.collectionId!;
    const collectionName = meta.collectionName ?? meta.name;
    const ids = new Set<string>([collectionId]);
    for (const p of get().library) if (p.id === collectionId || p.collectionId === collectionId) ids.add(p.id);
    for (const id of get().tabs) {
      const d = getDoc(id);
      if (d && (d.id === collectionId || d.project.meta.collectionId === collectionId)) ids.add(d.id);
    }
    const project = createProject(`${collectionName} · Model ${ids.size + 1}`, modeOf(base.project));
    project.meta.collectionId = collectionId;
    project.meta.collectionName = collectionName;
    project.settings.studio = base.project.settings.studio;
    project.settings.studsPerVoxel = base.project.settings.studsPerVoxel;
    const doc = new ProjectDoc(project);
    doc.dirty = true;
    registerDoc(doc);
    set({ tabs: [...get().tabs, doc.id], activeTab: doc.id, view: "playground" });
    persistTabs();
    // Keep the first model's collection fields on disk even if it is closed right after.
    if (base.dirty) void get().saveDoc(base).catch(() => undefined);
    return doc;
  },

  openProject: async (id) => {
    if (get().tabs.includes(id)) {
      get().activateTab(id);
      return getDoc(id);
    }
    try {
      const doc = getDoc(id) ?? (await loadDoc(id));
      if (!doc) return undefined;
      set({ tabs: [...get().tabs, doc.id], activeTab: doc.id, view: "playground" });
      persistTabs();
      return doc;
    } catch (e) {
      toast.error("Could not open project", { description: String(e) });
      return undefined;
    }
  },

  activateTab: (id) => {
    set({ activeTab: id, view: "playground" });
    persistTabs();
  },

  closeTab: async (id) => {
    const doc = getDoc(id);
    if (doc) {
      if (doc.gen.status === "running") {
        const { cancelGeneration } = await import("../agent/runner");
        await cancelGeneration(doc);
      }
      if (doc.dirty || doc.thumbRev !== doc.rev) await get().saveDoc(doc, true).catch(() => undefined);
      if (doc.conversationDirty) await (await import("./history")).useHistory.getState().save(doc);
      unregisterDoc(id);
    }
    const tabs = get().tabs.filter((t) => t !== id);
    let activeTab = get().activeTab;
    if (activeTab === id) activeTab = tabs[tabs.length - 1] ?? null;
    set({ tabs, activeTab, view: tabs.length || get().view !== "playground" ? get().view : "home" });
    persistTabs();
  },

  saveDoc: async (doc, withThumb = false) => {
    if (projectBlank(doc.project) && !doc.context.entries.length && !doc.context.notes && !get().library.some((l) => l.id === doc.id)) {
      doc.dirty = false;
      return;
    }
    // a project with only sounds or effects has nothing to picture
    if (withThumb && doc.thumbRev !== doc.rev && !assetEmpty(doc.project)) {
      try {
        doc.thumbnail = await renderThumbnail(doc.project, 320);
        doc.thumbRev = doc.rev;
      } catch {
        /* webgl unavailable */
      }
    }
    const savedRev = doc.rev;
    const summary = projectSummary(doc.project, doc.thumbnail);
    await ipc.saveProject(doc.id, JSON.stringify(serializeProject(doc.project, true)), summary);
    if (doc.rev === savedRev) doc.dirty = false;
    const lib = get().library.filter((p) => p.id !== doc.id);
    set({ library: [summary, ...lib].sort((a, b) => b.updatedAt - a.updatedAt) });
  },

  deleteProject: async (id) => {
    if (get().tabs.includes(id)) await get().closeTab(id);
    await ipc.deleteProject(id);
    // its conversations go with it
    const { useHistory } = await import("./history");
    for (const c of useHistory.getState().list.filter((c) => c.projectId === id)) await useHistory.getState().remove(c.id);
    set({ library: get().library.filter((p) => p.id !== id) });
  },

  duplicateProject: async (id) => {
    const { data, thumbnail } = await ipc.loadProject(id);
    const proj = deserializeProject(JSON.parse(data));
    const copy = createProject(proj.meta.name + " copy");
    copy.parts = proj.parts;
    copy.animations = proj.animations;
    copy.palette = proj.palette;
    copy.settings = proj.settings;
    copy.model = proj.model;
    copy.sounds = proj.sounds;
    copy.effects = proj.effects;
    copy.meta.description = proj.meta.description;
    copy.meta.tags = proj.meta.tags;
    await ipc.saveProject(copy.meta.id, JSON.stringify(serializeProject(copy)), projectSummary(copy, thumbnail ?? undefined));
    await get().refreshLibrary();
  },

  importProjectJson: async (json) => {
    const proj = deserializeProject(JSON.parse(json));
    if (proj.agentContext) {
      proj.agentContext.sessions = {};
      proj.agentContext.sessionModels = {};
    }
    if (getDoc(proj.meta.id) || get().library.some((l) => l.id === proj.meta.id)) proj.meta.id = createProject().meta.id;
    const doc = new ProjectDoc(proj);
    doc.dirty = true;
    registerDoc(doc);
    set({ tabs: [...get().tabs, doc.id], activeTab: doc.id, view: "playground" });
    persistTabs();
    await get().saveDoc(doc, true);
    return doc;
  },

  openStudio: (studio) => {
    const active = get().activeTab ? getDoc(get().activeTab!) : undefined;
    if (studio === "animatorz" && (!active || assetEmpty(active.project))) {
      set({ view: "animatorz" });
      return;
    }
    const names: Record<Studio, string> = { model: "", animatorz: "", soundz: "Sounds", visualz: "Effects", roblox: "Roblox" };
    const doc = active ?? get().newProject(names[studio] || undefined);
    if (doc.project.settings.studio !== studio) {
      doc.project.settings.studio = studio;
      doc.dirty = true;
      doc.touch(false);
    }
    set({ view: "playground" });
  },

  importModel: async (file) => {
    const toastId = toast.loading(`Importing ${file.name}`);
    try {
      const { importModelFile } = await import("../engine/importModel");
      const project = await importModelFile(file.name, await file.arrayBuffer());
      const doc = new ProjectDoc(project);
      doc.dirty = true;
      registerDoc(doc);
      set({ tabs: [...get().tabs, doc.id], activeTab: doc.id, view: "playground" });
      persistTabs();
      doc.requestCamera({ frame: true, view: "iso" });
      void get().saveDoc(doc, true).catch(() => undefined);
      toast.success(`${project.meta.name} imported`, { id: toastId, description: project.animations.length ? `${project.parts.length} bones, ${project.animations.length} animations` : project.parts.length > 1 ? `${project.parts.length} parts` : "No skeleton yet" });
      return doc;
    } catch (e) {
      toast.error("Import failed", { id: toastId, description: e instanceof Error ? e.message : String(e) });
      return undefined;
    }
  },
}));

async function loadDoc(id: string): Promise<ProjectDoc | undefined> {
  const existing = getDoc(id);
  if (existing) return existing;
  const { data, thumbnail } = await ipc.loadProject(id);
  const project = deserializeProject(JSON.parse(data));
  const doc = new ProjectDoc(project, thumbnail ?? undefined);
  doc.thumbRev = doc.rev;
  registerDoc(doc);
  void import("./history").then((m) => m.restoreLatestConversation(doc));
  return doc;
}

function persistTabs() {
  const { tabs, activeTab, updateSettings } = useApp.getState();
  updateSettings({ openTabs: tabs, activeTab });
}

let autosaveStarted = false;
function startAutosave() {
  if (autosaveStarted) return;
  autosaveStarted = true;
  let lastThumb = 0;
  setInterval(() => {
    const { tabs, saveDoc } = useApp.getState();
    for (const id of tabs) {
      const doc = getDoc(id);
      if (!doc || !doc.dirty) continue;
      const running = doc.gen.status === "running";
      const thumb = !running && Date.now() - lastThumb > 8000;
      if (thumb) lastThumb = Date.now();
      void saveDoc(doc, thumb).catch(() => undefined);
    }
  }, 2500);
}
