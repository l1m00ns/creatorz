import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { Bug, ChevronDown, Download, Gauge, Pause, Play, Trash2, X, Zap } from "lucide-react";
import { logger, useLogEntries, type LogLevel } from "../lib/logger";
import { useApp } from "../store/app";
import { useDocs } from "../store/doc";
import { useQuota } from "../store/quota";
import { useCatalog } from "../providers/catalog";
import { cn } from "../lib/utils";

/**
 * In-app DevTools, styled like the app (Ctrl+Shift+I or F12).
 * Nothing here is a replacement for the shell's devtools: it is the view a user can open while
 * reporting a bug, without a debug build or the keyboard shortcuts of a browser.
 */

type Tab = "steps" | "network" | "agents" | "state" | "perf";

interface DevToolsState {
  open: boolean;
  tab: Tab;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  setTab: (t: Tab) => void;
}

export const useDevTools = create<DevToolsState>((set, get) => ({
  open: false,
  tab: "steps",
  setOpen: (open) => set({ open }),
  toggle: () => set({ open: !get().open }),
  setTab: (tab) => set({ tab }),
}));

const LEVEL_STYLE: Record<LogLevel, string> = {
  debug: "text-fg-4",
  info: "text-fg-2",
  warn: "text-warn",
  error: "text-err",
};

function timeOf(t: number) {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}

function Steps({ networkOnly }: { networkOnly?: boolean }) {
  const entries = useLogEntries();
  const [q, setQ] = useState("");
  const [paused, setPaused] = useState(false);
  const frozen = useRef<typeof entries>([]);
  if (paused) frozen.current = entries;
  const list = (paused ? frozen.current : entries).filter((e) => {
    if (networkOnly && e.scope !== "http") return false;
    if (!q.trim()) return true;
    const needle = q.toLowerCase();
    return e.scope.toLowerCase().includes(needle) || e.message.toLowerCase().includes(needle);
  });

  const exportLog = () => {
    const blob = new Blob([logger.export()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `creatorz-steps-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={networkOnly ? "Filter requests" : "Filter steps"}
          className="h-6 min-w-0 flex-1 rounded-md bg-white/[0.04] px-2 text-[11.5px] text-fg outline-none placeholder:text-fg-4"
        />
        <span className="shrink-0 font-mono text-[10px] text-fg-4">{list.length}</span>
        <button
          onClick={() => {
            setPaused(!paused);
            logger.pause(!paused);
          }}
          className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg"
          aria-label={paused ? "Resume" : "Pause"}
        >
          {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
        </button>
        <button onClick={exportLog} className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Export log">
          <Download className="size-3" />
        </button>
        <button onClick={() => logger.clear()} className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Clear">
          <Trash2 className="size-3" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1 font-mono text-[11px] leading-[1.55]">
        {list.length === 0 && <div className="px-3 py-6 text-center text-[11px] text-fg-4">No steps yet.</div>}
        {[...list].reverse().map((e) => (
          <div key={e.id} className="group flex gap-2 px-2.5 py-[2px] hover:bg-white/[0.03]">
            <span className="shrink-0 text-fg-4/70">{timeOf(e.t)}</span>
            <span className="w-[86px] shrink-0 truncate text-fg-3" title={e.scope}>
              {e.scope}
            </span>
            <span className={cn("shrink-0 uppercase", LEVEL_STYLE[e.level])} style={{ width: 38 }}>
              {e.level === "info" ? "" : e.level}
            </span>
            <span className="min-w-0 flex-1 break-words text-fg-2">
              {e.message}
              {e.data !== undefined && <span className="ml-2 text-fg-4">{preview(e.data)}</span>}
            </span>
            {e.ms !== undefined && <span className="shrink-0 text-fg-4">{e.ms}ms</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function preview(data: unknown) {
  try {
    const s = typeof data === "string" ? data : JSON.stringify(data);
    return s.length > 180 ? `${s.slice(0, 180)}…` : s;
  } catch {
    return "";
  }
}

function Agents() {
  const docs = useDocs((s) => s.docs);
  useDocs((s) => s.ticks);
  const list = Object.values(docs);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      {list.length === 0 && <div className="py-6 text-center text-[11.5px] text-fg-4">No open project.</div>}
      <div className="flex flex-col gap-2">
        {list.map((d) => (
          <div key={d.id} className="rounded-lg bg-white/[0.03] p-2.5">
            <div className="flex items-center gap-2">
              <span className={cn("size-1.5 rounded-full", d.gen.status === "running" ? "bg-accent animate-pulse-soft" : d.gen.status === "error" ? "bg-err" : "bg-fg-4")} />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-fg">{d.project.meta.name}</span>
              <span className="font-mono text-[10px] text-fg-4">{d.gen.toolCalls} calls</span>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-[10.5px] text-fg-4">
              <span>status {d.gen.status}</span>
              <span>phase {d.gen.phase ?? "—"}</span>
              <span>progress {d.gen.progress ?? 0}%</span>
              <span>undo {d.undoStack.length}</span>
              <span className="col-span-2 truncate">run {d.gen.runId ?? "—"}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function State() {
  const app = useApp();
  const docs = useDocs((s) => s.docs);
  const catalog = useCatalog((s) => s.modelCount);
  const totals = useQuota((s) => s.totals)();
  const snapshot = useMemo(
    () => ({
      view: app.view,
      tabs: app.tabs.length,
      activeTab: app.activeTab,
      openDocs: Object.keys(docs).length,
      providers: app.providers,
      catalogModels: catalog,
      agent: app.settings.agent,
      fallback: app.settings.fallback,
      economy: app.settings.economy,
      theme: app.settings.theme,
      quotaToday: totals,
      bridge: app.bridge ? { port: app.bridge.port, url: app.bridge.url } : null,
    }),
    [app, docs, catalog, totals],
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <pre className="selectable whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-fg-2">{JSON.stringify(snapshot, null, 2)}</pre>
    </div>
  );
}

function Perf() {
  const [fps, setFps] = useState(0);
  const [heap, setHeap] = useState<{ used: number; total: number } | null>(null);
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames++;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
        if (mem) setHeap({ used: Math.round(mem.usedJSHeapSize / 1048576), total: Math.round(mem.totalJSHeapSize / 1048576) });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="FPS" value={String(fps)} tone={fps >= 55 ? "ok" : fps >= 30 ? "warn" : "err"} />
        <Stat label="Heap" value={heap ? `${heap.used} MB` : "—"} hint={heap ? `of ${heap.total} MB` : "not exposed"} />
        <Stat label="Viewport" value={`${window.innerWidth}×${window.innerHeight}`} hint={`dpr ${window.devicePixelRatio}`} />
      </div>
      <div className="text-[11px] leading-relaxed text-fg-4">
        Frame rate is measured over the whole window, so a spinning viewport drags it down. The 3D scene only renders while it is visible.
      </div>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" | "err" }) {
  return (
    <div className="rounded-lg bg-white/[0.03] p-2.5">
      <div className="text-[10px] uppercase tracking-[0.06em] text-fg-4">{label}</div>
      <div className={cn("mt-0.5 font-mono text-[15px]", tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "err" ? "text-err" : "text-fg")}>{value}</div>
      {hint && <div className="text-[10px] text-fg-4">{hint}</div>}
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: typeof Bug }[] = [
  { id: "steps", label: "Steps", icon: Zap },
  { id: "network", label: "Network", icon: Bug },
  { id: "agents", label: "Agents", icon: Play },
  { id: "state", label: "State", icon: ChevronDown },
  { id: "perf", label: "Perf", icon: Gauge },
];

export function DevTools() {
  const open = useDevTools((s) => s.open);
  const tab = useDevTools((s) => s.tab);
  const setTab = useDevTools((s) => s.setTab);
  const setOpen = useDevTools((s) => s.setOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "i")) {
        e.preventDefault();
        useDevTools.getState().toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!open) return null;
  return (
    <div className="fixed bottom-0 left-0 right-0 z-[170] flex h-[320px] flex-col border-t border-line-2 bg-bg-2 shadow-[0_-18px_40px_-20px_rgba(0,0,0,0.8)]">
      <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-line px-2">
        <span className="mr-2 flex items-center gap-1.5 text-[11px] font-medium text-fg-2">
          <Bug className="size-3.5" /> DevTools
        </span>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn("flex h-6 items-center gap-1.5 rounded-md px-2 text-[11.5px] transition-colors", tab === t.id ? "bg-white/[0.08] text-fg" : "text-fg-4 hover:bg-white/[0.04] hover:text-fg-2")}
          >
            <t.icon className="size-3" />
            {t.label}
          </button>
        ))}
        <div className="flex-1" />
        <button onClick={() => setOpen(false)} className="grid size-6 place-items-center rounded text-fg-4 hover:bg-white/[0.06] hover:text-fg" aria-label="Close DevTools">
          <X className="size-3.5" />
        </button>
      </div>
      {tab === "steps" && <Steps />}
      {tab === "network" && <Steps networkOnly />}
      {tab === "agents" && <Agents />}
      {tab === "state" && <State />}
      {tab === "perf" && <Perf />}
    </div>
  );
}
