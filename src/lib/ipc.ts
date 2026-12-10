import { Channel, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ProjectSummary } from "../core/types";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface BridgeInfo {
  port: number;
  token: string;
  url: string;
  exe: string;
  dataDir: string;
}

export interface ProviderStatus {
  id: "claude" | "codex" | "opencode";
  name: string;
  installed: boolean;
  path?: string | null;
  version?: string | null;
  authenticated: boolean;
  authHint: string;
}

export interface AppPaths {
  data: string;
  projects: string;
  exports: string;
  workspaces: string;
}

export interface AgentStartRequest {
  runId: string;
  provider: "claude" | "codex" | "opencode";
  projectId: string;
  prompt: string;
  model?: string | null;
  effort?: string | null;
  /** Claude Code only: auto (dontAsk), default, acceptEdits, plan, bypassPermissions */
  permissionMode?: string | null;
  resumeSession?: string | null;
  instructions: string;
  /** Reference images, decoded and written into the agent workspace by the backend */
  images?: { name: string; mimeType: string; data: string }[];
  /** Attached model files (base64), written into workspace imports/ by the backend */
  files?: { name: string; mimeType: string; data: string }[];
  executable?: string | null;
  disabledSkills: string[];
  blender?: { enabled: boolean; command: string; args: string[] } | null;
}

export interface AgentEvent {
  runId: string;
  stream: "stdout" | "stderr" | "exit" | "error";
  line?: string;
  code?: number | null;
}

export interface StudioStatus {
  connected: boolean;
  code: string | null;
  place: string | null;
  port: number;
  lastSeen: number | null;
  pluginInstalled: boolean;
  pluginPath: string | null;
}

export interface StudioResult {
  id: string;
  ok: boolean;
  message: string;
  data?: unknown;
}

export interface StudioLogEntry {
  t: number;
  level: "output" | "info" | "warning" | "error";
  text: string;
  source: "edit" | "server" | "client";
}

export interface StudioNode {
  path: string;
  name: string;
  class: string;
}

export interface FreebuffLoginStart {
  loginUrl: string;
  fingerprintHash: string;
  expiresAt: string;
}

export interface FreebuffLoginPoll {
  status: "pending" | "success" | "expired";
  token?: string | null;
  id?: string | null;
  name?: string | null;
  email?: string | null;
}

export interface FreebuffSessionInfo {
  status: string;
  instanceId?: string;
  model?: string;
  claimId?: string;
  attemptId?: string;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

export interface DiscordProfile {
  token: string;
  id: string | null;
  username: string | null;
  globalName: string | null;
  email: string | null;
  avatar: string | null;
  locale: string | null;
  verified: boolean | null;
}

export interface GitHubDeviceStart {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface GitHubDevicePoll {
  status: "pending" | "slow_down" | "authorized" | "error";
  token: string | null;
  error: string | null;
}

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string | null;
}

export interface GitHubRepo {
  full_name: string;
  private: boolean;
  default_branch: string;
  updated_at: string | null;
}

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface GitHubRelease {
  tag: string;
  name: string;
  url: string;
  body: string;
  published_at: string | null;
  prerelease: boolean;
  assets: GitHubReleaseAsset[];
}

export interface BridgeTargetStatus {
  id: string;
  path: string;
  exists: boolean;
  parentExists: boolean;
  configured: boolean;
  executable: string | null;
}

/** What the plugin reports about the place: containers whose children changed, and the selection. */
export type StudioChange = { kind: "tree"; all?: boolean; paths: string[] } | { kind: "selection"; items: StudioNode[] };

/** State of the live view, then JPEG frames. */
export type LiveMessage = { status: "live" | "closed" | "minimized" } | ArrayBuffer;

export interface BridgeRequest {
  id: string;
  tab?: string | null;
  tool: string;
  args: unknown;
}

const LS = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* quota */
    }
  },
  del: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export async function onStudioEvent(cb: (s: StudioStatus) => void): Promise<UnlistenFn> {
  if (!isTauri) return () => undefined;
  return listen<StudioStatus>("studio://status", (e) => cb(e.payload));
}

export async function onStudioResult(cb: (r: StudioResult) => void): Promise<UnlistenFn> {
  if (!isTauri) return () => undefined;
  return listen<StudioResult>("studio://result", (e) => cb(e.payload));
}

export async function onStudioChange(cb: (events: StudioChange[]) => void): Promise<UnlistenFn> {
  if (!isTauri) return () => undefined;
  return listen<StudioChange[]>("studio://change", (e) => {
    if (Array.isArray(e.payload)) cb(e.payload);
  });
}

export async function onStudioLog(cb: (entries: StudioLogEntry[]) => void): Promise<UnlistenFn> {
  if (!isTauri) return () => undefined;
  return listen<StudioLogEntry[]>("studio://log", (e) => {
    if (Array.isArray(e.payload)) cb(e.payload);
  });
}

export interface VaultInfo {
  url: string;
  remoteSize: number | null;
  downloadedBytes: number;
  installed: boolean;
  skills: VaultSkill[];
}

export interface VaultSkill {
  id: string;
  name: string;
  description: string;
}

export interface VaultProgress {
  phase: "download" | "extract" | "done";
  downloaded: number;
  total: number;
  speedBps?: number;
  etaSecs?: number | null;
  done?: boolean;
  files?: number;
  bytes?: number;
}

export interface StoredNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
  updatedAt: number;
}

export interface StoredPack {
  name: string;
  files: number;
  bytes: number;
  audio: string[];
  importedAt?: number;
}

export interface PicturzRecord {
  id: string;
  format?: string;
  name: string;
  file: string;
  path: string;
  bytes: number;
  at: number;
  meta?: unknown;
}


export interface CustomSkill { id: string; name: string; description: string }
export interface CustomSkillImport { skills: string[]; count: number; installed: CustomSkill[]; files?: number; bytes?: number }

export const ipc = {
  studioCaptureWindow: () => invoke<{ base64: string; width: number; height: number }>("studio_capture_window"),
  /** Streams the Studio window until studioLiveStop or another stream starts. */
  studioLiveStart: (onMessage: (m: LiveMessage) => void, fps = 8, width = 1280) => {
    const frames = new Channel<LiveMessage>();
    frames.onmessage = onMessage;
    return invoke<void>("studio_live_start", { frames, fps, width });
  },
  studioLiveStop: () => invoke<void>("studio_live_stop"),
  studioStatus: () => invoke<StudioStatus>("studio_status"),
  studioNewCode: () => invoke<StudioStatus>("studio_new_code"),
  studioDisconnect: () => invoke<StudioStatus>("studio_disconnect"),
  studioSend: (kind: string, name: string, payload: string) => invoke<string>("studio_send", { kind, name, payload }),
  studioInstallPlugin: () => invoke<{ path: string; iconFolders: number }>("studio_install_plugin"),
  robloxUploadAsset: (req: { apiKey: string; assetType: string; displayName: string; description: string; creatorType: string; creatorId: string; fileName: string; mime: string; base64: string }) => invoke<{ assetId: string }>("roblox_upload_asset", { req }),
  /** One call to the Roblox Open Cloud API with the user's own key. */
  robloxCloud: (req: { apiKey: string; method: string; path: string; body?: unknown; filePath?: string; fileField?: string; fileName?: string; mime?: string }) =>
    invoke<{ status: number; ok: boolean; body: unknown }>("roblox_cloud_request", { req }),
  /** One call to the ForgeGUI API (host locked in Rust). */
  forgeguiRequest: (req: { apiKey: string; method: string; path: string; body?: unknown; idempotencyKey?: string }) =>
    invoke<{ status: number; ok: boolean; body: unknown }>("forgegui_request", { req }),
  forgeguiDownload: (req: { apiKey: string; fileId: string; savePath?: string }) =>
    invoke<{ mime: string; bytes: number; base64?: string; path?: string }>("forgegui_download", { req }),
  vaultInfo: () => invoke<VaultInfo>("vault_info"),
  vaultSkills: () => invoke<VaultSkill[]>("vault_skills"),
  vaultExtract: () => invoke<{ files: number; bytes: number }>("vault_extract"),
  vaultRemove: () => invoke<void>("vault_remove"),
  vaultCancel: () => invoke<void>("vault_cancel"),
  vaultDownload: (onProgress: (p: VaultProgress) => void) => {
    const ch = new Channel<VaultProgress>();
    ch.onmessage = onProgress;
    return invoke<{ downloaded: number; total: number; files: number; bytes: number }>("vault_download", { onProgress: ch, req: { resume: true } });
  },
  notesList: () => invoke<StoredNote[]>("notes_list"),
  notesSave: (notes: StoredNote[]) => invoke<void>("notes_save", { notes }),
  packsList: () => invoke<StoredPack[]>("packs_list"),
  packImport: (name: string, zipPath: string) => invoke<StoredPack>("pack_import", { req: { name, zipPath } }),
  packDelete: (name: string) => invoke<void>("pack_delete", { name }),
  packAudioPath: (pack: string, file: string) => invoke<string>("pack_audio_path", { pack, file }),
  readAudioBase64: (path: string) => invoke<{ mime: string; base64: string; bytes: number }>("read_audio_base64", { path }),
  picturzSave: (req: { name: string; base64: string; format?: string; meta?: unknown }) => invoke<PicturzRecord>("picturz_save", { req }),
  customSkillsList: () => invoke<CustomSkill[]>("custom_skills_list"),
  customSkillImportZip: (zipPath: string) => invoke<CustomSkillImport>("custom_skill_import_zip", { zipPath }),
  customSkillImportFolder: (folder: string) => invoke<CustomSkillImport>("custom_skill_import_folder", { folder }),
  customSkillDelete: (id: string) => invoke<void>("custom_skill_delete", { id }),
  customSkillRead: (id: string) => invoke<string>("custom_skill_read", { id }),
  vaultSkillRead: (id: string) => invoke<string>("vault_skill_read", { id }),
  picturzList: () => invoke<PicturzRecord[]>("picturz_list"),
  picturzDelete: (id: string) => invoke<void>("picturz_delete", { id }),
  async bridgeInfo(): Promise<BridgeInfo | null> {
    if (!isTauri) return null;
    return invoke<BridgeInfo>("bridge_info");
  },
  async bridgeRespond(id: string, result: unknown) {
    if (!isTauri) return;
    await invoke("bridge_respond", { id, result });
  },
  async detectProviders(): Promise<ProviderStatus[]> {
    if (!isTauri)
      return [
        { id: "claude", name: "Claude Code", installed: false, authenticated: false, authHint: "Desktop app required" },
        { id: "codex", name: "Codex", installed: false, authenticated: false, authHint: "Desktop app required" },
        { id: "opencode", name: "OpenCode", installed: false, authenticated: false, authHint: "Desktop app required" },
      ];
    return invoke<ProviderStatus[]>("detect_providers");
  },
  async openLoginTerminal(provider: string, executable?: string | null) {
    return invoke<void>("open_login_terminal", { provider, executable: executable ?? null });
  },
  async freebuffLoginStart(): Promise<FreebuffLoginStart> {
    if (!isTauri) throw new Error("Freebuff sign-in needs the desktop app");
    return invoke<FreebuffLoginStart>("freebuff_login_start");
  },
  async freebuffLoginPoll(): Promise<FreebuffLoginPoll> {
    if (!isTauri) throw new Error("Freebuff sign-in needs the desktop app");
    return invoke<FreebuffLoginPoll>("freebuff_login_poll");
  },
  async freebuffMe(token: string): Promise<{ id?: string; email?: string; name?: string }> {
    return invoke<{ id?: string; email?: string; name?: string }>("freebuff_me", { token });
  },
  async freebuffLogout(token: string) {
    if (!isTauri) return;
    await invoke("freebuff_logout", { token }).catch(() => undefined);
  },
  async freebuffSession(token: string, model: string): Promise<FreebuffSessionInfo> {
    return invoke<FreebuffSessionInfo>("freebuff_session", { token, model });
  },
  async freebuffSessionEnd(token: string, instanceId: string) {
    if (!isTauri) return;
    await invoke("freebuff_session_end", { token, instanceId }).catch(() => undefined);
  },
  async installMcp(target: "claude" | "codex", executable?: string | null) {
    return invoke<string>("install_mcp", { target, executable: executable ?? null });
  },
  async discordLogin(clientId: string) {
    if (!isTauri) throw new Error("Discord sign-in needs the desktop app");
    return invoke<DiscordProfile>("discord_login", { clientId });
  },
  async discordLogout(token: string, clientId: string) {
    if (!isTauri) return;
    await invoke("discord_logout", { token, clientId }).catch(() => undefined);
  },
  async bridgesStatus(): Promise<{ targets: BridgeTargetStatus[]; platform: string }> {
    if (!isTauri) return { targets: [], platform: "web" };
    return invoke<{ targets: BridgeTargetStatus[]; platform: string }>("bridges_status");
  },
  async githubDeviceStart(clientId: string): Promise<GitHubDeviceStart> {
    if (!isTauri) throw new Error("GitHub sign-in needs the desktop app");
    return invoke<GitHubDeviceStart>("github_device_start", { clientId });
  },
  async githubDevicePoll(clientId: string, deviceCode: string): Promise<GitHubDevicePoll> {
    return invoke<GitHubDevicePoll>("github_device_poll", { clientId, deviceCode });
  },
  async githubUser(token: string): Promise<GitHubUser> {
    return invoke<GitHubUser>("github_user", { token });
  },
  async githubRepos(token: string): Promise<GitHubRepo[]> {
    return invoke<GitHubRepo[]>("github_repos", { token });
  },
  async githubPushFiles(req: { token: string; owner: string; repo: string; branch: string; message: string; files: { path: string; content: string; encoding?: string }[] }) {
    return invoke<{ pushed: number; failed: string[]; commit_url: string | null }>("github_push_files", req);
  },
  async githubLatestRelease(owner: string, repo: string): Promise<GitHubRelease> {
    if (!isTauri) throw new Error("Update checks need the desktop app");
    return invoke<GitHubRelease>("github_latest_release", { owner, repo });
  },
  /** Downloads a release asset (MSI/setup) to the app-data updates folder; progress arrives on `onUpdateProgress`. */
  async githubDownloadAsset(url: string, fileName: string): Promise<string> {
    if (!isTauri) throw new Error("Downloading updates needs the desktop app");
    return invoke<string>("github_download_asset", { url, fileName });
  },
  /** Launches a downloaded installer from the updates folder and quits the app so it can replace the binary. */
  async githubInstallDownloaded(path: string): Promise<void> {
    if (!isTauri) throw new Error("Installing updates needs the desktop app");
    await invoke("github_install_downloaded", { path });
  },
  onUpdateProgress(cb: (p: { file: string; downloaded: number; total: number }) => void): Promise<() => void> {
    return listen<{ file: string; downloaded: number; total: number }>("creatorz:update-download", (e) => cb(e.payload));
  },
  async bridgeApply(id: string, entry: unknown) {
    return invoke<{ path: string; backup: string | null; bytes: number }>("bridge_apply", { id, entry });
  },
  async bridgeRemove(id: string) {
    return invoke<{ path: string }>("bridge_remove", { id });
  },
  async bridgeReveal(id: string) {
    if (!isTauri) return;
    await invoke("bridge_reveal", { id }).catch(() => undefined);
  },
  async openUrl(url: string) {
    if (!isTauri) {
      window.open(url, "_blank", "noreferrer");
      return;
    }
    await invoke("open_external", { url });
  },
  async agentStart(req: AgentStartRequest) {
    return invoke<void>("agent_start", { req });
  },
  async agentCancel(runId: string) {
    if (!isTauri) return;
    return invoke<void>("agent_cancel", { runId });
  },
  async loadSettings<T>(): Promise<T | null> {
    if (!isTauri) {
      const s = LS.get("creatorz.settings");
      return s ? (JSON.parse(s) as T) : null;
    }
    return invoke<T | null>("settings_load");
  },
  async saveSettings(value: unknown) {
    if (!isTauri) return LS.set("creatorz.settings", JSON.stringify(value));
    await invoke("settings_save", { value });
  },
  async listProjects(): Promise<ProjectSummary[]> {
    if (!isTauri) {
      const idx = LS.get("creatorz.projects");
      return idx ? JSON.parse(idx) : [];
    }
    return invoke<ProjectSummary[]>("projects_list");
  },
  async loadProject(id: string): Promise<{ data: string; thumbnail?: string | null }> {
    if (!isTauri) {
      const data = LS.get(`creatorz.project.${id}`);
      if (!data) throw new Error("Project not found");
      return { data, thumbnail: LS.get(`creatorz.thumb.${id}`) };
    }
    return invoke("project_load", { id });
  },
  async saveProject(id: string, data: string, summary: ProjectSummary) {
    if (!isTauri) {
      LS.set(`creatorz.project.${id}`, data);
      if (summary.thumbnail) LS.set(`creatorz.thumb.${id}`, summary.thumbnail);
      const list: ProjectSummary[] = JSON.parse(LS.get("creatorz.projects") ?? "[]");
      const next = [{ ...summary, thumbnail: undefined }, ...list.filter((p) => p.id !== id)];
      LS.set("creatorz.projects", JSON.stringify(next));
      return;
    }
    await invoke("project_save", { id, data, summary });
  },
  async deleteProject(id: string) {
    if (!isTauri) {
      LS.del(`creatorz.project.${id}`);
      LS.del(`creatorz.thumb.${id}`);
      const list: ProjectSummary[] = JSON.parse(LS.get("creatorz.projects") ?? "[]");
      LS.set("creatorz.projects", JSON.stringify(list.filter((p) => p.id !== id)));
      return;
    }
    await invoke("project_delete", { id });
  },
  async writeFiles(dir: string, files: { name: string; base64: string }[]): Promise<string[]> {
    return invoke<string[]>("write_files", { dir, files });
  },
  async readFileBase64(path: string): Promise<string> {
    return invoke<string>("read_file_base64", { path });
  },
  async appPaths(): Promise<AppPaths | null> {
    if (!isTauri) return null;
    return invoke<AppPaths>("app_paths");
  },
  async openPath(path: string) {
    if (!isTauri) return;
    await invoke("open_path", { path });
  },
  async revealPath(path: string) {
    if (!isTauri) return;
    await invoke("reveal_path", { path });
  },
  async clearWorkspaces() {
    if (!isTauri) return;
    await invoke("clear_workspaces");
  },
  async localModels(refresh = true, codexExecutable?: string | null): Promise<LocalModels | null> {
    if (!isTauri) return null;
    return invoke<LocalModels>("local_models", { refresh, codexExecutable: codexExecutable || null });
  },
  async listConversations(): Promise<ConversationMeta[]> {
    if (!isTauri) return JSON.parse(LS.get("creatorz.conversations") ?? "[]");
    return invoke<ConversationMeta[]>("conversations_list");
  },
  async loadConversation(id: string): Promise<string> {
    if (!isTauri) {
      const d = LS.get(`creatorz.conversation.${id}`);
      if (!d) throw new Error("Conversation not found");
      return d;
    }
    return invoke<string>("conversation_load", { id });
  },
  async saveConversation(id: string, data: string, meta: ConversationMeta) {
    if (!isTauri) {
      LS.set(`creatorz.conversation.${id}`, data);
      const list: ConversationMeta[] = JSON.parse(LS.get("creatorz.conversations") ?? "[]");
      LS.set("creatorz.conversations", JSON.stringify([meta, ...list.filter((c) => c.id !== id)]));
      return;
    }
    await invoke("conversation_save", { id, data, meta });
  },
  async deleteConversation(id: string) {
    if (!isTauri) {
      LS.del(`creatorz.conversation.${id}`);
      const list: ConversationMeta[] = JSON.parse(LS.get("creatorz.conversations") ?? "[]");
      LS.set("creatorz.conversations", JSON.stringify(list.filter((c) => c.id !== id)));
      return;
    }
    await invoke("conversation_delete", { id });
  },
};

export interface LocalModel {
  id: string;
  label: string;
  description: string;
  efforts: string[];
  default_effort?: string | null;
  context_window?: number | null;
  /** Section of the picker the model is listed in */
  group?: string | null;
}

export interface LocalModels {
  claude: LocalModel[];
  codex: LocalModel[];
  opencode: LocalModel[];
  /** "live" = refreshed through `codex debug models`, "cache" = models_cache.json */
  codex_source?: "live" | "cache" | "none";
  codex_fetched_at?: number | null;
  claude_configured?: string | null;
}

/** Index entry of a saved chat thread (stored next to its JSON). */
export interface ConversationMeta {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  preview: string;
  agent?: string;
  createdAt: number;
  updatedAt: number;
  messages: number;
  status?: "running" | "done" | "error" | "cancelled" | "idle";
}

export function onBridgeRequest(fn: (req: BridgeRequest) => void): Promise<UnlistenFn> {
  if (!isTauri) return Promise.resolve(() => {});
  return listen<BridgeRequest>("bridge://request", (e) => fn(e.payload));
}

export function onAgentEvent(fn: (ev: AgentEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return Promise.resolve(() => {});
  return listen<AgentEvent>("agent://event", (e) => fn(e.payload));
}

/** Download fallback when not running inside Tauri. */
export function browserDownload(name: string, data: Uint8Array | string, mime = "application/octet-stream") {
  const blob = typeof data === "string" ? new Blob([data], { type: mime }) : new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
