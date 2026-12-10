import { create } from "zustand";
import { ipc, isTauri, onStudioChange, onStudioEvent, onStudioLog, type StudioLogEntry, type StudioNode, type StudioStatus } from "../lib/ipc";

/** One job sent to Studio, as the activity feed shows it. */
export interface StudioActivity {
  id: number;
  at: number;
  kind: "read" | "change" | "script" | "run" | "test" | "send";
  label: string;
  detail?: string;
  /** Instance it is about, when there is one */
  path?: string;
  state: "run" | "ok" | "err";
  ms?: number;
  message?: string;
}

/** Connection state of the Roblox Studio plugin, what Studio prints, what was sent to it, and what changes in it. */
interface StudioLinkState {
  status: StudioStatus;
  logs: StudioLogEntry[];
  activity: StudioActivity[];
  /** Studio's own selection, live */
  selection: StudioNode[];
  /** When the children of a container last changed, by path */
  changed: Record<string, number>;
  /** When the plugin last asked for everything to reload */
  changedAll: number;
  /** The plugin reports changes itself (newer plugins) */
  watching: boolean;
  refresh: () => Promise<void>;
  newCode: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** Ask the running play test to end now instead of waiting out its duration. */
  stopTest: () => Promise<void>;
  clearLogs: () => void;
  clearActivity: () => void;
}

const IDLE: StudioStatus = { connected: false, code: null, place: null, port: 0, lastSeen: null, pluginInstalled: false, pluginPath: null };
const MAX_LOGS = 2000;
const MAX_ACTIVITY = 300;

export const useStudioLink = create<StudioLinkState>((set) => ({
  status: IDLE,
  logs: [],
  activity: [],
  selection: [],
  changed: {},
  changedAll: 0,
  watching: false,
  refresh: async () => {
    if (!isTauri) return;
    set({ status: await ipc.studioStatus() });
  },
  newCode: async () => {
    if (!isTauri) return;
    set({ status: await ipc.studioNewCode() });
  },
  disconnect: async () => {
    if (!isTauri) return;
    set({ status: await ipc.studioDisconnect() });
  },
  stopTest: async () => {
    if (!isTauri) return;
    await ipc.studioStopTest();
    await useStudioLink.getState().refresh();
  },
  clearLogs: () => set({ logs: [] }),
  clearActivity: () => set((s) => ({ activity: s.activity.filter((a) => a.state === "run") })),
}));

let nextActivity = 1;

/** Adds a running job to the feed; the returned function closes it. */
export function trackActivity(entry: Omit<StudioActivity, "id" | "at" | "state">) {
  const id = nextActivity++;
  const at = Date.now();
  useStudioLink.setState((s) => ({ activity: [...s.activity, { ...entry, id, at, state: "run" as const }].slice(-MAX_ACTIVITY) }));
  return (ok: boolean, message?: string) =>
    useStudioLink.setState((s) => ({ activity: s.activity.map((a) => (a.id === id ? { ...a, state: ok ? "ok" : "err", ms: Date.now() - at, message } : a)) }));
}

let started = false;
export function startStudioLink() {
  if (started || !isTauri) return;
  started = true;
  void useStudioLink.getState().refresh();
  void onStudioEvent((status) => useStudioLink.setState({ status }));
  void onStudioLog((entries) => useStudioLink.setState((s) => ({ logs: [...s.logs, ...entries].slice(-MAX_LOGS) })));
  void onStudioChange((events) => {
    const now = Date.now();
    useStudioLink.setState((s) => {
      const next: Partial<StudioLinkState> = { watching: true };
      for (const e of events) {
        if (e.kind === "selection") next.selection = e.items ?? [];
        else if (e.all) next.changedAll = now;
        else {
          // old marks are only kept long enough for open views to see them
          const changed: Record<string, number> = {};
          for (const [p, t] of Object.entries(next.changed ?? s.changed)) if (now - t < 30_000) changed[p] = t;
          for (const p of e.paths ?? []) changed[p] = now;
          next.changed = changed;
        }
      }
      return next;
    });
  });
}
