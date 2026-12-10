import { create } from "zustand";
import { ipc, isTauri, type GitHubRelease, type GitHubReleaseAsset } from "../lib/ipc";
import { CURRENT_VERSION } from "../data/patchNotes";
import { useApp } from "./app";

function parts(v: string): number[] {
  const clean = v.replace(/^v/i, "").split(/[.+-]/).slice(0, 3);
  return [0, 1, 2].map((i) => Number(clean[i]) || 0);
}

/** True when `tag` is a release newer than the running build. */
export function isNewer(tag: string, current = CURRENT_VERSION): boolean {
  const a = parts(tag);
  const b = parts(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

/**
 * Pick the installer for updates. Releases ship the standard Tauri MSI and NSIS setup:
 * Creatorz_<version>_x64_en-US.msi / Creatorz_<version>_x64-setup.exe. Prefer the MSI for the
 * exact tag, then any Creatorz MSI, then the NSIS setup. Never a zip or an unrelated binary.
 */
export function updateAsset(release: GitHubRelease): GitHubReleaseAsset | null {
  const version = release.tag.replace(/^v/i, "");
  const assets = release.assets ?? [];
  const wantedMsi = `creatorz_${version}_x64_en-us.msi`;
  const wantedExe = `creatorz_${version}_x64-setup.exe`.toLowerCase();
  return (
    assets.find((a) => a.name.toLowerCase() === wantedMsi) ??
    assets.find((a) => /^creatorz_.*_x64_en-us\.msi$/i.test(a.name)) ??
    assets.find((a) => a.name.toLowerCase() === wantedExe) ??
    assets.find((a) => /^creatorz_.*_x64-setup\.exe$/i.test(a.name)) ??
    assets.find((a) => /\.msi$/i.test(a.name) && !/custom|bundle/i.test(a.name)) ??
    assets.find((a) => /setup\.exe$/i.test(a.name) && !/custom|bundle/i.test(a.name)) ??
    null
  );
}

interface UpdatesState {
  checking: boolean;
  release: GitHubRelease | null;
  error: string | null;
  checkedAt: number | null;
  dismissed: string | null;
  /** Download + install progress: 0..1 fraction, or null while idle. */
  progress: number | null;
  installing: boolean;
  installError: string | null;
  check: (force?: boolean) => Promise<GitHubRelease | null>;
  dismiss: () => void;
  /** Download the release asset into the updates folder, then launch it (app quits). */
  install: () => Promise<void>;
}

let unlistenProgress: (() => void) | null = null;

export const useUpdates = create<UpdatesState>((set, get) => ({
  checking: false,
  release: null,
  error: null,
  checkedAt: null,
  dismissed: null,
  progress: null,
  installing: false,
  installError: null,
  check: async (force = false) => {
    const { updates } = useApp.getState().settings;
    if (!isTauri || !updates.repo.trim()) return null;
    if (get().checking) return null;
    if (!force && get().checkedAt && Date.now() - get().checkedAt! < 6 * 3600_000) return get().release;
    const [owner, name] = updates.repo.split("/").map((s) => s.trim());
    if (!owner || !name) {
      set({ error: "Use owner/repository", checkedAt: Date.now() });
      return null;
    }
    set({ checking: true, error: null });
    try {
      const release = await ipc.githubLatestRelease(owner, name);
      const next = isNewer(release.tag) ? release : null;
      set({ release: next, checking: false, checkedAt: Date.now() });
      return next;
    } catch (e) {
      set({ checking: false, error: String(e), checkedAt: Date.now() });
      return null;
    }
  },
  dismiss: () => set({ dismissed: get().release?.tag ?? null }),
  install: async () => {
    const release = get().release;
    const asset = release ? updateAsset(release) : null;
    if (!release || !asset) {
      set({ installError: "This release has no Creatorz installer asset (.msi or -setup.exe)." });
      return;
    }
    if (get().installing) return;
    set({ installing: true, installError: null, progress: 0 });
    try {
      if (!unlistenProgress) {
        unlistenProgress = await ipc.onUpdateProgress((p) => {
          if (p.total > 0) set({ progress: Math.min(1, p.downloaded / p.total) });
        });
      }
      const path = await ipc.githubDownloadAsset(asset.browser_download_url, asset.name);
      set({ progress: 1 });
      await ipc.githubInstallDownloaded(path);
      // The app quits inside the command; reaching here means it is still running.
      set({ installing: false, progress: null });
    } catch (e) {
      set({ installing: false, progress: null, installError: String(e) });
    }
  },
}));
