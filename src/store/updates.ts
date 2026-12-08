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
 * Pick the installer for updates. Updates always use the MSI (never the custom setup):
 * Tauri names it Creatorz_<version>_x64_en-US.msi. Fall back to another Creatorz MSI, but never
 * to an .exe or a zip.
 */
export function updateAsset(release: GitHubRelease): GitHubReleaseAsset | null {
  const version = release.tag.replace(/^v/i, "");
  const assets = release.assets ?? [];
  const wanted = `creatorz_${version}_x64_en-us.msi`.toLowerCase();
  return (
    assets.find((a) => a.name.toLowerCase() === wanted) ??
    assets.find((a) => /^creatorz_.*_x64_en-us\.msi$/i.test(a.name)) ??
    assets.find((a) => /\.msi$/i.test(a.name) && !/custom|bundle/i.test(a.name)) ??
    null
  );
}

interface UpdatesState {
  checking: boolean;
  release: GitHubRelease | null;
  error: string | null;
  checkedAt: number | null;
  dismissed: string | null;
  check: (force?: boolean) => Promise<GitHubRelease | null>;
  dismiss: () => void;
}

export const useUpdates = create<UpdatesState>((set, get) => ({
  checking: false,
  release: null,
  error: null,
  checkedAt: null,
  dismissed: null,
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
}));
