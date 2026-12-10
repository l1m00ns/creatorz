import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Box,
  Boxes,
  Check,
  ChevronRight,
  Code2,
  Crosshair,
  Eye,
  File,
  FileCode2,
  Folder,
  Lightbulb,
  Link2,
  Maximize2,
  Minimize2,
  MonitorPlay,
  MonitorX,
  Music,
  Pause,
  PencilLine,
  Play,
  Redo2,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Square,
  SquareTerminal,
  Trash2,
  Undo2,
  Upload,
  User,
  X,
} from "lucide-react";
import type { ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { useStudioLink, type StudioActivity } from "../store/studioLink";
import { ipc, isTauri, type LiveMessage, type StudioLogEntry, type StudioNode } from "../lib/ipc";
import { assetEmpty } from "../core/project";
import { sendAsset, sendEffect, sendSound, STUDIO_CHANGED, studioRpc } from "../engine/studioSend";
import { SendRow } from "../components/RobloxPanel";
import { Button, IconButton, Segmented, Spinner, StatusDot, Tip } from "../components/ui";
import { cn } from "../lib/utils";

interface Node extends StudioNode {
  children?: number;
  items?: Node[];
}

const SCRIPTS = new Set(["Script", "LocalScript", "ModuleScript"]);
const lastName = (path: string) => path.split(".").pop() ?? path;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function ClassIcon({ cls }: { cls: string }) {
  const c = "size-3.5 shrink-0";
  if (SCRIPTS.has(cls)) return <Code2 className={cn(c, cls === "LocalScript" ? "text-info" : cls === "ModuleScript" ? "text-violet" : "text-accent")} />;
  if (cls === "Folder" || cls.endsWith("Service") || cls === "Workspace" || cls === "Lighting" || cls === "Players" || cls.startsWith("Starter") || cls.startsWith("Replicated") || cls.startsWith("Server")) return <Folder className={cn(c, "text-fg-3")} />;
  if (cls === "Model") return <Boxes className={cn(c, "text-fg-3")} />;
  if (cls === "Part" || cls === "MeshPart" || cls === "UnionOperation" || cls === "WedgePart" || cls === "TrussPart") return <Box className={cn(c, "text-fg-3")} />;
  if (cls === "Sound" || cls === "SoundGroup") return <Music className={cn(c, "text-fg-3")} />;
  if (cls === "ParticleEmitter" || cls === "Beam" || cls === "Trail" || cls === "Attachment") return <Sparkles className={cn(c, "text-fg-3")} />;
  if (cls.endsWith("Light")) return <Lightbulb className={cn(c, "text-fg-3")} />;
  if (cls === "Humanoid" || cls === "Player") return <User className={cn(c, "text-fg-3")} />;
  return <File className={cn(c, "text-fg-4")} />;
}

/** Bumped when something may have changed and the plugin does not report changes itself. */
function useFallbackVersion() {
  const watching = useStudioLink((s) => s.watching);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (watching) return;
    let timer = 0;
    const on = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => setVersion((v) => v + 1), 500);
    };
    window.addEventListener(STUDIO_CHANGED, on);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(STUDIO_CHANGED, on);
    };
  }, [watching]);
  return version;
}

// ------------------------------------------------------------------ explorer
/** One instance of the place. Children load when opened and reload when Studio reports a change in them. */
function TreeRow({ node, depth, selected, onSelect, version }: { node: Node; depth: number; selected: string | null; onSelect: (n: Node) => void; version: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Node[] | null>(null);
  const [busy, setBusy] = useState(false);
  const changedAt = useStudioLink((s) => s.changed[node.path] ?? 0);
  const changedAll = useStudioLink((s) => s.changedAll);
  const row = useRef<HTMLDivElement>(null);
  const isSelected = selected === node.path;

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = (await studioRpc("explore", { path: node.path, depth: 1, max: 800 }, 30_000, true)) as { nodes: Node[] };
      setItems(r.nodes[0]?.items ?? []);
    } catch {
      setItems([]);
    } finally {
      setBusy(false);
    }
  }, [node.path]);

  useEffect(() => {
    if (open) void load();
  }, [open, load, changedAt, changedAll, version]);

  // follow the selection made in Studio or by the AI: open the way down to it
  useEffect(() => {
    if (selected?.startsWith(`${node.path}.`)) setOpen(true);
  }, [selected, node.path]);
  useEffect(() => {
    if (isSelected) row.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  const has = (node.children ?? 0) > 0 || (items?.length ?? 0) > 0;
  const fresh = changedAt > 0 && Date.now() - changedAt < 2000;
  return (
    <>
      <div
        ref={row}
        key={fresh ? changedAt : 0}
        onClick={() => onSelect(node)}
        onDoubleClick={() => has && setOpen((v) => !v)}
        className={cn("flex h-[26px] cursor-default items-center gap-1.5 pr-2 text-[12px]", isSelected ? "bg-white/[0.09] text-fg" : "text-fg-2 hover:bg-white/[0.04]", fresh && !isSelected && "animate-changed")}
        style={{ paddingLeft: 6 + depth * 14 }}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (has) setOpen((v) => !v);
          }}
          className={cn("grid size-4 shrink-0 place-items-center text-fg-4", !has && "invisible")}
        >
          {busy && !items ? <Spinner className="size-3" /> : <ChevronRight className={cn("size-3 transition-transform duration-150", open && "rotate-90")} />}
        </button>
        <ClassIcon cls={node.class} />
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        {has && !open && <span className="font-mono text-[10px] text-fg-4">{node.children}</span>}
      </div>
      {open && items?.map((n) => <TreeRow key={n.path} node={n} depth={depth + 1} selected={selected} onSelect={onSelect} version={version} />)}
    </>
  );
}

function Explorer({ doc, selected, onSelect }: { doc: ProjectDoc; selected: string | null; onSelect: (n: StudioNode) => void }) {
  const status = useStudioLink((s) => s.status);
  const changedAll = useStudioLink((s) => s.changedAll);
  const roblox = useApp((s) => s.settings.roblox);
  const version = useFallbackVersion();
  const [roots, setRoots] = useState<Node[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Node[] | null>(null);

  const reload = useCallback(async () => {
    if (!useStudioLink.getState().status.connected) return;
    setLoading(true);
    setProblem(null);
    try {
      const r = (await studioRpc("explore", { depth: 0 }, 30_000, true)) as { nodes: Node[] };
      setRoots(r.nodes);
    } catch (e) {
      setProblem(message(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status.connected) void reload();
    else setRoots(null);
  }, [status.connected, reload, changedAll, version]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !status.connected) {
      setFound(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void studioRpc("search", { name: q, max: 80 }, 30_000, true)
        .then((r) => live && setFound((r as { items: Node[] }).items))
        .catch(() => live && setFound([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, status.connected, version]);

  const hasKey = !!(roblox.apiKey && roblox.creatorId);
  const effects = doc.project.effects ?? [];
  const sounds = doc.project.sounds ?? [];

  return (
    <aside className="flex w-[268px] shrink-0 flex-col border-r border-line bg-[#0e0e10]">
      <div className="flex h-9 shrink-0 items-center gap-2 px-3">
        <h3 className="text-[11px] font-medium text-fg-3">Explorer</h3>
        <div className="flex-1" />
        <IconButton size="xs" label="Reload" disabled={!status.connected || loading} onClick={() => void reload()}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
        </IconButton>
      </div>
      {status.connected && (
        <div className="px-2 pb-1.5">
          <div className="flex h-7 items-center gap-1.5 rounded-md bg-white/[0.04] px-2 focus-within:bg-white/[0.06]">
            <Search className="size-3.5 shrink-0 text-fg-4" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find in the place" className="min-w-0 flex-1 bg-transparent text-[12px] text-fg outline-none placeholder:text-fg-4" />
            {query && (
              <button onClick={() => setQuery("")} className="text-fg-4 hover:text-fg">
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {!status.connected ? (
          <div className="flex flex-col items-start gap-2.5 px-3 pt-1">
            <p className="text-[11.5px] leading-relaxed text-fg-4">{isTauri ? "Connect the plugin to browse the place here and let the AI work in it." : "The connection to Roblox Studio needs the desktop app."}</p>
            {isTauri && (
              <Button size="sm" variant="white" icon={<Link2 className="size-3.5" />} onClick={() => useApp.setState({ robloxOpen: true })}>
                Connect
              </Button>
            )}
          </div>
        ) : problem ? (
          <div className="px-3 text-[11.5px] leading-relaxed text-err">{problem}</div>
        ) : found ? (
          found.length === 0 ? (
            <div className="px-3 text-[11.5px] text-fg-4">Nothing matches.</div>
          ) : (
            found.map((n) => (
              <div key={n.path} onClick={() => onSelect(n)} className={cn("flex cursor-default flex-col px-3 py-1", selected === n.path ? "bg-white/[0.09]" : "hover:bg-white/[0.04]")}>
                <span className="flex items-center gap-1.5 text-[12px] text-fg-2">
                  <ClassIcon cls={n.class} />
                  <span className="truncate">{n.name}</span>
                </span>
                <span className="truncate pl-5 font-mono text-[10.5px] text-fg-4">{n.path}</span>
              </div>
            ))
          )
        ) : !roots ? (
          <div className="grid h-20 place-items-center">
            <Spinner />
          </div>
        ) : (
          roots.map((n) => <TreeRow key={n.path} node={n} depth={0} selected={selected} onSelect={onSelect} version={version} />)
        )}
      </div>
      <details open className="group shrink-0 border-t border-line">
        <summary className="flex h-8 cursor-default list-none items-center gap-1.5 px-3 text-[11px] font-medium text-fg-3 hover:text-fg-2">
          <ChevronRight className="size-3 transition-transform duration-150 group-open:rotate-90" />
          From this project
          <span className="ml-auto font-mono text-[10px] text-fg-4">{1 + effects.length + sounds.length}</span>
        </summary>
        <div className="max-h-[200px] overflow-y-auto px-3 pb-2">
          <SendRow label="Asset" detail={`${doc.project.parts.length} parts, ${doc.project.animations.length} animations`} disabled={!status.connected || assetEmpty(doc.project)} onSend={() => sendAsset(doc.project)} />
          {effects.map((e) => (
            <SendRow key={e.id} label={e.name} detail="Effect" disabled={!status.connected} onSend={() => sendEffect(doc.project, e)} />
          ))}
          {sounds.map((s) => (
            <SendRow key={s.id} label={s.name} detail={hasKey ? "Sound" : "Sound: needs an Open Cloud key"} disabled={!status.connected || !hasKey} onSend={() => sendSound(s)} />
          ))}
        </div>
      </details>
    </aside>
  );
}

// ------------------------------------------------------------------ live view
type LiveState = "starting" | "live" | "closed" | "minimized" | "paused" | "desktop";

/** Elapsed seconds of something running, refreshed every second. */
function useElapsed(since: number | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  return since ? Math.max(0, Math.round((now - since) / 1000)) : 0;
}

function ToolButton({ label, onClick, disabled, active, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <Tip content={label}>
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className={cn("grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-fg-2 transition-colors hover:bg-white/[0.08] hover:text-fg disabled:pointer-events-none disabled:opacity-35", active && "bg-white/[0.1] text-fg")}
      >
        {children}
      </button>
    </Tip>
  );
}

const VIEWS = [
  { id: "front", label: "F", title: "Front" },
  { id: "right", label: "R", title: "Right side" },
  { id: "top", label: "T", title: "Top" },
  { id: "iso", label: "3D", title: "Three-quarter" },
] as const;

function LiveView({ selected, expanded, onExpand }: { selected: StudioNode | null; expanded: boolean; onExpand: () => void }) {
  const status = useStudioLink((s) => s.status);
  const studioSelection = useStudioLink((s) => s.selection);
  const testing = useStudioLink((s) => s.activity.find((a) => a.kind === "test" && a.state === "run"));
  const stopTest = useStudioLink((s) => s.stopTest);
  const elapsed = useElapsed(testing?.at);
  const img = useRef<HTMLImageElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<LiveState>(isTauri ? "starting" : "desktop");
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const [fps, setFps] = useState(0);
  const [width, setWidth] = useState(1280);

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // frames as wide as the view needs on this screen, in steps so resizing does not restart it constantly
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer = 0;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const px = el.clientWidth * (window.devicePixelRatio || 1);
        setWidth(Math.max(640, Math.min(1920, Math.ceil(px / 160) * 160)));
      }, 400);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!isTauri) return;
    if (paused || hidden) {
      void ipc.studioLiveStop();
      if (paused) setState("paused");
      return;
    }
    let alive = true;
    let url: string | null = null;
    let frames = 0;
    const tick = setInterval(() => {
      setFps(frames);
      frames = 0;
    }, 1000);
    setState((s) => (s === "live" ? s : "starting"));
    const onMessage = (m: LiveMessage | Uint8Array | number[]) => {
      if (!alive) return;
      if (m && typeof m === "object" && "status" in m) {
        setState(m.status);
        return;
      }
      const bytes = m instanceof ArrayBuffer ? new Uint8Array(m) : m instanceof Uint8Array ? m : Array.isArray(m) ? new Uint8Array(m) : null;
      if (!bytes || !img.current) return;
      const next = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/jpeg" }));
      const prev = url;
      url = next;
      img.current.src = next;
      // the previous frame stays on screen until the new one is decoded
      if (prev) setTimeout(() => URL.revokeObjectURL(prev), 1500);
      frames++;
    };
    ipc.studioLiveStart(onMessage as (m: LiveMessage) => void, 10, width).catch(() => alive && setState("closed"));
    return () => {
      alive = false;
      clearInterval(tick);
      void ipc.studioLiveStop();
      if (url) {
        const last = url;
        setTimeout(() => URL.revokeObjectURL(last), 1500);
      }
    };
  }, [paused, hidden, width]);

  const target = selected?.path ?? studioSelection[0]?.path;
  const camera = (view?: string) => {
    if (!target) return;
    void studioRpc("camera", { focus: target, view }, 20_000).catch((e) => toast.error("Could not move the camera", { description: message(e) }));
  };
  const test = (mode: "play" | "run") =>
    void studioRpc("playtest", { mode, duration: 20 }, 400_000).catch((e) => toast.error("The test did not finish", { description: message(e) }));
  const history = (method: "undo" | "redo") => void studioRpc(method, {}, 20_000).catch((e) => toast.error(message(e)));
  const connected = status.connected;
  const tone = state === "live" ? "ok" : state === "minimized" ? "warn" : state === "starting" ? "busy" : "idle";

  return (
    <div className="@container relative flex min-h-0 flex-1 flex-col bg-[#09090b]">
      <div className="flex h-10 shrink-0 items-center gap-1 overflow-hidden border-b border-line px-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden pl-1 pr-2">
          <StatusDot tone={tone} />
          <span className="shrink-0 text-[12px] font-medium text-fg">{state === "live" ? "Live" : state === "paused" ? "Paused" : "Studio"}</span>
          {state === "live" && <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-fg-4">{fps} fps</span>}
          <span className="hidden min-w-0 truncate text-[11.5px] text-fg-3 @[640px]:inline">{connected ? status.place ?? "" : "plugin not connected"}</span>
        </div>
        {testing && (
          <span className="flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-ok/12 px-2 text-[11px] font-medium text-ok">
            <span className="size-1.5 animate-pulse-soft rounded-full bg-ok" />
            <span className="hidden @[520px]:inline">{testing.label} ·</span> {elapsed}s
          </span>
        )}
        <ToolButton label={target ? `Frame ${lastName(target)}` : "Select something to frame it"} disabled={!connected || !target} onClick={() => camera()}>
          <Crosshair className="size-3.5" />
        </ToolButton>
        <div className="hidden shrink-0 items-center rounded-md bg-white/[0.03] @[560px]:flex">
          {VIEWS.map((v) => (
            <ToolButton key={v.id} label={target ? `${v.title} view of ${lastName(target)}` : "Select something first"} disabled={!connected || !target} onClick={() => camera(v.id)}>
              <span className="font-mono text-[10.5px]">{v.label}</span>
            </ToolButton>
          ))}
        </div>
        <div className="mx-1 h-4 w-px bg-line" />
        <ToolButton label="Play test, 20 seconds, with a character" disabled={!connected || !!testing} onClick={() => test("play")}>
          <Play className="size-3.5" />
        </ToolButton>
        <ToolButton label="Run test, 20 seconds, server only" disabled={!connected || !!testing} onClick={() => test("run")}>
          <Server className="size-3.5" />
        </ToolButton>
        {testing && (
          <ToolButton label="Stop the running test now" onClick={() => void stopTest()}>
            <Square className="size-3.5 text-err" />
          </ToolButton>
        )}
        <div className="hidden shrink-0 items-center @[460px]:flex">
          <ToolButton label="Undo in Studio" disabled={!connected} onClick={() => history("undo")}>
            <Undo2 className="size-3.5" />
          </ToolButton>
          <ToolButton label="Redo in Studio" disabled={!connected} onClick={() => history("redo")}>
            <Redo2 className="size-3.5" />
          </ToolButton>
        </div>
        <div className="mx-1 h-4 w-px bg-line" />
        <ToolButton label={paused ? "Resume the live view" : "Pause the live view"} disabled={!isTauri} active={paused} onClick={() => setPaused((v) => !v)}>
          {paused ? <MonitorPlay className="size-3.5" /> : <Pause className="size-3.5" />}
        </ToolButton>
        <ToolButton label={expanded ? "Show the panels" : "Live view only"} onClick={onExpand}>
          {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </ToolButton>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
        <img ref={img} alt="" draggable={false} className={cn("absolute inset-0 h-full w-full select-none object-contain transition-opacity duration-300", state === "live" ? "opacity-100" : state === "paused" ? "opacity-40" : "opacity-0")} />
        {state !== "live" && state !== "paused" && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex max-w-[380px] flex-col items-center gap-2 text-center">
              {state === "starting" ? <Spinner /> : <MonitorX className="size-5 text-fg-4" />}
              <div className="text-[13px] font-medium text-fg">
                {state === "starting" ? "Looking for Roblox Studio" : state === "minimized" ? "Roblox Studio is minimized" : state === "desktop" ? "Live view" : "Roblox Studio is not open"}
              </div>
              <div className="text-[12px] leading-relaxed text-fg-3">
                {state === "minimized"
                  ? "Restore its window: it can stay behind this one, the view keeps working."
                  : state === "desktop"
                    ? "The live view of Roblox Studio needs the desktop app."
                    : state === "closed"
                      ? "Open Roblox Studio and its window shows here live, even behind this one, while the AI works in it."
                      : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ inspector
type Encoded = { t?: string; v?: unknown; name?: string; path?: string; enum?: string } | string | number | boolean | null;

function Value({ v }: { v: Encoded }) {
  if (v === null || v === undefined) return <span className="text-fg-4">nil</span>;
  if (typeof v === "boolean") return <span className={v ? "text-ok" : "text-fg-3"}>{String(v)}</span>;
  if (typeof v === "number") return <span className="text-fg">{v}</span>;
  if (typeof v === "string") return <span className="text-fg">{v === "" ? <span className="text-fg-4">empty</span> : v}</span>;
  const arr = Array.isArray(v.v) ? (v.v as number[]) : [];
  switch (v.t) {
    case "Vector3":
    case "Vector2":
      return <span className="text-fg">{arr.join(", ")}</span>;
    case "CFrame":
      return <span className="text-fg">{arr.slice(0, 3).join(", ")}</span>;
    case "Color3":
      return (
        <span className="inline-flex items-center gap-1.5 text-fg">
          <span className="size-3 rounded-[3px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]" style={{ background: `rgb(${arr.join(",")})` }} />
          {arr.join(", ")}
        </span>
      );
    case "Enum":
      return <span className="text-fg">{v.name}</span>;
    case "Ref":
      return <span className="text-info">{v.path}</span>;
    case "BrickColor":
      return <span className="text-fg">{String(v.v)}</span>;
    case "NumberRange":
      return <span className="text-fg">{arr.join(" to ")}</span>;
    case "UDim2":
      return <span className="text-fg">{`{${arr[0]}, ${arr[1]}}, {${arr[2]}, ${arr[3]}}`}</span>;
    case "NumberSequence":
    case "ColorSequence":
      return <span className="text-fg-3">{arr.length} keys</span>;
    default:
      return <span className="truncate text-fg-3">{JSON.stringify(v)}</span>;
  }
}

/** Booleans toggle, numbers and text edit in place; the change goes to Studio as one undo step. */
function PropValue({ path, name, value, onSaved }: { path: string; name: string; value: Encoded; onSaved: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = (next: unknown) =>
    void studioRpc("set", { edits: [{ path, properties: { [name]: next } }] }, 20_000)
      .then((r) => {
        const problems = (r as { problems?: string[] } | undefined)?.problems;
        if (problems?.length) toast.error(`Could not set ${name}`, { description: problems[0] });
        onSaved();
      })
      .catch((e) => toast.error(`Could not set ${name}`, { description: message(e) }));
  if (typeof value === "boolean")
    return (
      <button onClick={() => save(!value)} className="flex items-center gap-1.5 text-left hover:opacity-80">
        <span className={cn("grid size-3.5 place-items-center rounded-[3px] border", value ? "border-ok/60 bg-ok/15 text-ok" : "border-line-3")}>{value && <Check className="size-2.5" />}</span>
        <Value v={value} />
      </button>
    );
  if (typeof value === "number" || typeof value === "string") {
    const text = String(value);
    return (
      <input
        value={draft ?? text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft !== text) save(typeof value === "number" ? Number(draft) : draft);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full min-w-0 rounded-[4px] bg-transparent px-1 -mx-1 text-fg outline-none hover:bg-white/[0.04] focus:bg-white/[0.07]"
      />
    );
  }
  return <Value v={value} />;
}

interface Inspected {
  path: string;
  class: string;
  properties: Record<string, Encoded>;
  attributes?: Record<string, Encoded>;
  tags?: string[];
}

function Inspector({ node }: { node: StudioNode | null }) {
  const connected = useStudioLink((s) => s.status.connected);
  const [data, setData] = useState<Inspected | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [rev, setRev] = useState(0);
  const cls = data?.class ?? node?.class ?? "";
  const script = SCRIPTS.has(cls);

  // the AI may change what is shown: reload with it
  useEffect(() => {
    let timer = 0;
    const on = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => setRev((r) => r + 1), 600);
    };
    window.addEventListener(STUDIO_CHANGED, on);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(STUDIO_CHANGED, on);
    };
  }, []);

  useEffect(() => {
    setData(null);
    setSource(null);
  }, [node?.path]);

  useEffect(() => {
    if (!node || !connected) return;
    let live = true;
    setError(null);
    const job = SCRIPTS.has(node.class) || SCRIPTS.has(cls)
      ? studioRpc("script_read", { path: node.path }, 30_000, true).then((r) => live && setSource((r as { source: string }).source))
      : studioRpc("inspect", { path: node.path }, 30_000, true).then((r) => live && setData(r as Inspected));
    job.catch((e) => live && setError(message(e)));
    return () => {
      live = false;
    };
  }, [node, cls, rev, connected]);

  const props = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return data ? Object.entries(data.properties).filter(([k]) => !q || k.toLowerCase().includes(q)).sort(([a], [b]) => a.localeCompare(b)) : [];
  }, [data, filter]);

  if (!node)
    return (
      <div className="grid flex-1 place-items-center px-6 text-center text-[12px] leading-relaxed text-fg-4">
        Pick something in the explorer, or select it in Studio: its properties and scripts show here.
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <ClassIcon cls={cls} />
        <span className="truncate text-[12.5px] text-fg">{node.name}</span>
        <span className="text-[11px] text-fg-4">{cls}</span>
        <span className="min-w-0 truncate font-mono text-[10.5px] text-fg-4">{node.path}</span>
        <div className="flex-1" />
        {!script && (
          <div className="flex h-6 w-40 items-center gap-1 rounded-md bg-white/[0.04] px-1.5">
            <Search className="size-3 shrink-0 text-fg-4" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Property" className="min-w-0 flex-1 bg-transparent text-[11.5px] text-fg outline-none placeholder:text-fg-4" />
          </div>
        )}
        {script && (
          <Button size="sm" variant="ghost" icon={<FileCode2 className="size-3.5" />} onClick={() => void studioRpc("open_script", { path: node.path }, 20_000, true).catch((e) => toast.error(message(e)))}>
            Open in Studio
          </Button>
        )}
        <IconButton size="xs" label="Select in Studio" onClick={() => void studioRpc("select", { paths: [node.path] }, 20_000, true).catch(() => undefined)}>
          <Crosshair className="size-3.5" />
        </IconButton>
      </div>
      {!connected ? (
        <div className="p-3 text-[12px] text-fg-4">Connect the plugin to read it from Studio.</div>
      ) : error ? (
        <div className="p-3 text-[12px] text-err">{error}</div>
      ) : script ? (
        source === null ? (
          <div className="grid flex-1 place-items-center">
            <Spinner />
          </div>
        ) : (
          <pre className="selectable min-h-0 flex-1 overflow-auto py-2 font-mono text-[11.5px] leading-[1.6] text-fg-2">
            {source.split("\n").map((line, i) => (
              <div key={i} className="flex hover:bg-white/[0.025]">
                <span className="w-11 shrink-0 select-none pr-3 text-right text-fg-4">{i + 1}</span>
                <span className="whitespace-pre pr-4">{line || " "}</span>
              </div>
            ))}
          </pre>
        )
      ) : !data ? (
        <div className="grid flex-1 place-items-center">
          <Spinner />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {props.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(120px,34%)_1fr] items-center gap-3 px-3 py-[3px] text-[11.5px] hover:bg-white/[0.025]">
              <span className="truncate text-fg-3">{k}</span>
              <span className="selectable min-w-0 truncate font-mono text-[11px]">
                <PropValue path={node.path} name={k} value={v} onSaved={() => setRev((r) => r + 1)} />
              </span>
            </div>
          ))}
          {data.attributes && Object.keys(data.attributes).length > 0 && (
            <>
              <div className="mt-2 px-3 py-1 text-[10.5px] font-medium uppercase tracking-wide text-fg-4">Attributes</div>
              {Object.entries(data.attributes).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[minmax(120px,34%)_1fr] gap-3 px-3 py-[3px] text-[11.5px]">
                  <span className="truncate text-fg-3">{k}</span>
                  <span className="min-w-0 truncate font-mono text-[11px]">
                    <Value v={v} />
                  </span>
                </div>
              ))}
            </>
          )}
          {!!data.tags?.length && <div className="px-3 pt-2 text-[11px] text-fg-3">Tags: {data.tags.join(", ")}</div>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ activity and output
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const KIND_ICON: Record<StudioActivity["kind"], typeof Eye> = { read: Eye, change: PencilLine, script: FileCode2, run: SquareTerminal, test: Play, send: Upload };

/** Keeps a list scrolled to its end while the user has not scrolled up. */
function useStickToBottom<T>(deps: T) {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [deps]);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };
  return { box, onScroll };
}

function ActivityPane({ onSelect }: { onSelect: (n: StudioNode) => void }) {
  const activity = useStudioLink((s) => s.activity);
  const clear = useStudioLink((s) => s.clearActivity);
  const [changesOnly, setChangesOnly] = useState(false);
  const shown = useMemo(() => (changesOnly ? activity.filter((a) => a.kind !== "read") : activity), [activity, changesOnly]);
  const { box, onScroll } = useStickToBottom(shown);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-2 px-3">
        <button onClick={() => setChangesOnly((v) => !v)} className={cn("h-6 rounded-md px-2 text-[11.5px] transition-colors", changesOnly ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:text-fg")}>
          Changes only
        </button>
        <div className="flex-1" />
        <IconButton size="xs" label="Clear" onClick={clear}>
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
      <div ref={box} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto pb-1">
        {shown.length === 0 && <div className="px-3 py-2 text-[12px] text-fg-4">Everything the AI and you do in Studio shows here as it happens: what it reads, the scripts it writes, its tests.</div>}
        {shown.map((a) => {
          const Icon = KIND_ICON[a.kind];
          return (
            <div
              key={a.id}
              onClick={() => a.path && onSelect({ path: a.path, name: lastName(a.path), class: "" })}
              className={cn("group flex gap-2.5 px-3 py-[3px] text-[12px]", a.path ? "cursor-default hover:bg-white/[0.035]" : "", a.kind === "read" && a.state !== "run" && "opacity-60")}
            >
              <span className="shrink-0 pt-px font-mono text-[11px] text-fg-4">{clock(a.at)}</span>
              <Icon className={cn("mt-[3px] size-3.5 shrink-0", a.kind === "script" ? "text-accent" : a.kind === "test" ? "text-ok" : a.kind === "change" || a.kind === "send" ? "text-info" : "text-fg-3")} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 text-fg">{a.label}</span>
                  {a.detail && <span className="truncate font-mono text-[11px] text-fg-3">{a.detail}</span>}
                </div>
                {a.state === "err" && a.message && <div className="whitespace-pre-wrap break-words text-[11.5px] text-err">{a.message}</div>}
              </div>
              <span className="flex shrink-0 items-center gap-1.5 pt-px">
                {a.ms !== undefined && <span className="font-mono text-[10.5px] text-fg-4">{a.ms < 1000 ? `${a.ms} ms` : `${(a.ms / 1000).toFixed(1)} s`}</span>}
                {a.state === "run" ? <Spinner className="size-3" /> : a.state === "ok" ? <Check className="size-3 text-ok" /> : <X className="size-3 text-err" />}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const LEVEL_CLASS: Record<StudioLogEntry["level"], string> = { output: "text-fg-2", info: "text-info", warning: "text-warn", error: "text-err" };
const logClock = (t: number) => clock(t * 1000);

function OutputPane() {
  const logs = useStudioLink((s) => s.logs);
  const clear = useStudioLink((s) => s.clearLogs);
  const [source, setSource] = useState<"all" | StudioLogEntry["source"]>("all");
  const [problemsOnly, setProblemsOnly] = useState(false);
  const shown = useMemo(() => logs.filter((l) => (source === "all" || l.source === source) && (!problemsOnly || l.level === "error" || l.level === "warning")), [logs, source, problemsOnly]);
  const { box, onScroll } = useStickToBottom(shown);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-2 px-3">
        <Segmented
          size="sm"
          value={source}
          onChange={setSource}
          options={[
            { value: "all", label: "All" },
            { value: "edit", label: "Edit" },
            { value: "server", label: "Server" },
            { value: "client", label: "Client" },
          ]}
        />
        <button onClick={() => setProblemsOnly((v) => !v)} className={cn("h-6 rounded-md px-2 text-[11.5px] transition-colors", problemsOnly ? "bg-err/12 text-err" : "text-fg-3 hover:text-fg")}>
          Problems only
        </button>
        <div className="flex-1" />
        <IconButton size="xs" label="Clear" onClick={clear}>
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
      <div ref={box} onScroll={onScroll} className="selectable min-h-0 flex-1 overflow-y-auto pb-1 font-mono text-[11.5px] leading-[1.55]">
        {shown.length === 0 && <div className="px-3 py-2 font-sans text-[12px] text-fg-4">What Studio prints shows here, from edit mode and from play tests.</div>}
        {shown.map((l, i) => (
          <div key={i} className="flex gap-3 px-3 hover:bg-white/[0.025]">
            <span className="shrink-0 text-fg-4">{logClock(l.t)}</span>
            {l.source !== "edit" && <span className="w-12 shrink-0 text-fg-4">{l.source}</span>}
            <span className={cn("min-w-0 whitespace-pre-wrap break-words", LEVEL_CLASS[l.level])}>{l.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

type DockTab = "activity" | "output" | "inspector";

function Dock({ tab, setTab, selected, onSelect }: { tab: DockTab; setTab: (t: DockTab) => void; selected: StudioNode | null; onSelect: (n: StudioNode) => void }) {
  const running = useStudioLink((s) => s.activity.filter((a) => a.state === "run").length);
  const errors = useStudioLink((s) => s.logs.filter((l) => l.level === "error").length);
  const [height, setHeight] = useState(() => {
    try {
      return Number(localStorage.getItem("creatorz.robloxDock")) || 280;
    } catch {
      return 280;
    }
  });
  const drag = useRef<{ y: number; h: number } | null>(null);
  const startDrag = (e: React.PointerEvent) => {
    drag.current = { y: e.clientY, h: height };
    const move = (ev: PointerEvent) => {
      if (!drag.current) return;
      setHeight(Math.round(Math.max(140, Math.min(window.innerHeight * 0.7, drag.current.h + drag.current.y - ev.clientY))));
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setHeight((h) => {
        try {
          localStorage.setItem("creatorz.robloxDock", String(h));
        } catch {
          /* ignore */
        }
        return h;
      });
    };
    document.body.style.cursor = "row-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="relative flex shrink-0 flex-col border-t border-line bg-[#0c0c0e]" style={{ height }}>
      <div onPointerDown={startDrag} className="absolute -top-1 left-0 right-0 z-10 h-2 cursor-row-resize" />
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-2">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "activity", label: "Activity", count: running || undefined },
            { value: "output", label: "Output", count: errors || undefined },
            { value: "inspector", label: selected ? selected.name : "Inspector" },
          ]}
        />
      </div>
      {tab === "activity" ? <ActivityPane onSelect={onSelect} /> : tab === "output" ? <OutputPane /> : <Inspector node={selected} />}
    </div>
  );
}

// ------------------------------------------------------------------ page
/** The connected Roblox Studio: its window live, the place's explorer, what the AI does in it, and its output. */
export function RobloxStudio({ doc }: { doc: ProjectDoc }) {
  const status = useStudioLink((s) => s.status);
  const studioSelection = useStudioLink((s) => s.selection);
  const [selected, setSelected] = useState<StudioNode | null>(null);
  const [tab, setTab] = useState<DockTab>("activity");
  const [expanded, setExpanded] = useState(false);

  // what is selected in Studio, by the user or the AI, is selected here too
  useEffect(() => {
    const first = studioSelection[0];
    if (first) setSelected((cur) => (cur?.path === first.path ? cur : first));
  }, [studioSelection]);

  const pick = useCallback(
    (n: StudioNode, from: "explorer" | "activity" = "explorer") => {
      setSelected(n);
      setTab("inspector");
      if (status.connected && from === "explorer") void studioRpc("select", { paths: [n.path] }, 20_000, true).catch(() => undefined);
    },
    [status.connected],
  );

  return (
    <div className="flex min-w-0 flex-1">
      {!expanded && <Explorer doc={doc} selected={selected?.path ?? null} onSelect={(n) => pick(n)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <LiveView selected={selected} expanded={expanded} onExpand={() => setExpanded((v) => !v)} />
        {!expanded && <Dock tab={tab} setTab={setTab} selected={selected} onSelect={(n) => pick(n, "activity")} />}
      </div>
    </div>
  );
}
