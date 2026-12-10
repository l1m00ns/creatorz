import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter,
  AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowDown, ArrowUp, Boxes,
  Circle, Copy, Download, Eye, EyeOff, Grid2x2, Grid3x3, Layers, Lock, Maximize, Minus, MousePointerClick, Move,
  PanelTop, Plus, Redo2, Search, Send, Settings2, Sparkles, Square, Trash2, Type, Undo2, Unlock, Wand2, ZoomIn, ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { CANVAS, useDesignz, type DesignNode, type NodeKind } from "../store/designz";
import { BLOCKS, BLOCK_CATEGORIES, DESIGN_FONTS, EFFECTS, EFFECT_GROUPS, FONT_CATEGORIES, ICON_NAMES, PALETTES, fontById, iconNames, loadFont, IconGlyph } from "../data/designz";
import { designzJson, designzLua, designzSvg } from "../engine/designzExport";
import { useApp } from "../store/app";
import { getDoc } from "../store/doc";
import { Button, Field, Input, Tip } from "../components/ui";
import { cn } from "../lib/utils";

const PRESETS = [
  { id: "hud", label: "Game HUD" },
  { id: "menu", label: "Main menu" },
  { id: "shop", label: "Item shop" },
  { id: "quest", label: "Quest + map" },
  { id: "social", label: "Social" },
];

const ADD: { kind: NodeKind; label: string; icon: typeof Square }[] = [
  { kind: "panel", label: "Panel", icon: PanelTop },
  { kind: "rect", label: "Rectangle", icon: Square },
  { kind: "circle", label: "Circle", icon: Circle },
  { kind: "text", label: "Text", icon: Type },
  { kind: "button", label: "Button", icon: MousePointerClick },
  { kind: "icon", label: "Icon", icon: Sparkles },
  { kind: "line", label: "Line", icon: Minus },
];

type Tab = "layers" | "blocks" | "icons" | "effects" | "fonts";

const TABS: { id: Tab; label: string; icon: typeof Layers }[] = [
  { id: "layers", label: "Layers", icon: Layers },
  { id: "blocks", label: "Blocks", icon: Boxes },
  { id: "icons", label: "Icons", icon: Sparkles },
  { id: "effects", label: "Effects", icon: Wand2 },
  { id: "fonts", label: "Fonts", icon: Type },
];

function hex6(hex: string) {
  const h = hex.replace("#", "");
  return `#${(h.length === 3 ? h.split("").map((c) => c + c).join("") : h).slice(0, 6).padEnd(6, "0")}`;
}

function isTransparent(hex: string) {
  const h = hex.replace("#", "");
  return h.length >= 8 && h.slice(-2).toLowerCase() === "00";
}

const hasGradient = (n: DesignNode) => !!n.fill2 && n.fill2 !== n.fill;

function Num({ label, value, onChange, step = 1, min, max }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
      <span className="shrink-0 text-[9.5px] uppercase tracking-wide text-fg-4">{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : 0}
        step={step}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1 bg-transparent text-right font-mono text-[11px] text-fg outline-none"
      />
    </label>
  );
}

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="border-b border-line/70 px-3.5 py-3">
      <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.09em] text-fg-4">
        {title}
        {right && <span className="ml-auto">{right}</span>}
      </div>
      {children}
    </div>
  );
}

function ColorField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <Field label={label}>
      <div className="flex gap-1.5">
        <input type="color" value={hex6(value)} onChange={(e) => onChange(value.length >= 9 ? `${e.target.value}${value.slice(-2)}` : e.target.value)} className="h-8 w-10 shrink-0 rounded-md bg-transparent" />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-8 font-mono text-[11px]" />
      </div>
    </Field>
  );
}

export function Designz() {
  const nodes = useDesignz((s) => s.nodes);
  const selected = useDesignz((s) => s.selected);
  const preset = useDesignz((s) => s.preset);
  const zoom = useDesignz((s) => s.zoom);
  const pan = useDesignz((s) => s.pan);
  const grid = useDesignz((s) => s.grid);
  const snap = useDesignz((s) => s.snap);
  const preview = useDesignz((s) => s.preview);
  const past = useDesignz((s) => s.past);
  const future = useDesignz((s) => s.future);
  const store = useDesignz.getState;
  const setView = useApp((s) => s.setView);

  const wrap = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>("layers");
  const [q, setQ] = useState("");
  const [blockCat, setBlockCat] = useState<string>("HUD");
  const [fontCat, setFontCat] = useState<string>("UI");
  const [handoff, setHandoff] = useState("");
  const [fxGroup, setFxGroup] = useState<string>("Gradient");
  const [hover, setHover] = useState<string | null>(null);

  const drag = useRef<{
    mode: "move" | "resize";
    px: number;
    py: number;
    ids: string[];
    orig: Map<string, { x: number; y: number; w: number; h: number }>;
  } | null>(null);
  const panDrag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  useEffect(() => {
    store().load();
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const z = Math.min(1, Math.max(0.2, (el.clientWidth - 72) / CANVAS.w));
      if (useDesignz.getState().zoom !== z) useDesignz.setState({ zoom: Math.round(z * 100) / 100 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [store]);

  const sel = useMemo(() => new Set(selected), [selected]);
  const selectedNodes = useMemo(() => nodes.filter((n) => sel.has(n.id)), [nodes, sel]);
  const one = selectedNodes.length === 1 ? selectedNodes[0] : null;

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const s = useDesignz.getState();
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicate();
      } else if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        s.selectAll();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (!s.selected.length) return;
        e.preventDefault();
        s.remove();
      } else if (e.key === "Escape") {
        s.clearSelection();
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        s.nudge(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startDrag = (e: React.PointerEvent, n: DesignNode, mode: "move" | "resize") => {
    if (n.locked || preview) return;
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const ids = sel.has(n.id) ? selected : [n.id];
    if (!sel.has(n.id)) store().select([n.id], e.shiftKey);
    const orig = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const m of nodes) if (ids.includes(m.id)) orig.set(m.id, { x: m.x, y: m.y, w: m.w, h: m.h });
    drag.current = { mode, px: e.clientX, py: e.clientY, ids, orig };
  };

  const snapTo = (value: number) => (snap ? Math.round(value / 8) * 8 : Math.round(value));

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) / zoom;
    const dy = (e.clientY - d.py) / zoom;
    const s = useDesignz.getState();
    for (const id of d.ids) {
      const o = d.orig.get(id);
      if (!o) continue;
      if (d.mode === "move") {
        const axis = e.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? "x" : "y") : null;
        s.update(id, { x: axis === "y" ? o.x : snapTo(o.x + dx), y: axis === "x" ? o.y : snapTo(o.y + dy) }, "drag");
      } else {
        s.update(id, { w: Math.max(4, snapTo(o.w + dx)), h: Math.max(4, snapTo(o.h + dy)) }, "drag");
      }
    }
  };

  const endDrag = () => {
    drag.current = null;
  };

  const startPan = (e: React.PointerEvent) => {
    if (e.button !== 1 && !(e.button === 0 && e.altKey)) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    panDrag.current = { px: e.clientX, py: e.clientY, x: pan.x, y: pan.y };
  };

  const onPanMove = (e: React.PointerEvent) => {
    const p = panDrag.current;
    if (!p) return;
    store().setPan({ x: p.x + (e.clientX - p.px), y: p.y + (e.clientY - p.py) });
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const s = useDesignz.getState();
      s.setZoom(s.zoom * (e.deltaY > 0 ? 0.9 : 1.1));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const copy = (what: "lua" | "json" | "svg") => {
    const text = what === "lua" ? designzLua(nodes) : what === "json" ? designzJson(nodes) : designzSvg(nodes);
    void navigator.clipboard.writeText(text).then(() => toast.success(`${what === "lua" ? "Luau" : what.toUpperCase()} copied`));
  };

  const download = (what: "lua" | "svg" | "json") => {
    const text = what === "lua" ? designzLua(nodes) : what === "svg" ? designzSvg(nodes) : designzJson(nodes);
    const blob = new Blob([text], { type: what === "lua" ? "text/plain" : what === "svg" ? "image/svg+xml" : "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `CreatorzDesign.${what}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const buildInStudio = () => {
    const app = useApp.getState();
    const doc = getDoc(app.activeTab ?? "") ?? app.newProject("Designz UI");
    doc.project.settings.studio = "roblox";
    doc.dirty = true;
    doc.touch(false);
    const prompt = [
      "@designz Rebuild this interface in the place with CreatorzUI. Keep the layout, colours, gradients, radii and sizes.",
      "",
      handoff.trim(),
      "",
      "Design nodes (" + CANVAS.w + "×" + CANVAS.h + "):",
      "```json",
      designzJson(nodes).slice(0, 12000),
      "```",
      "",
      "Install the kit with studio_ui_kit, use its Icon component for icon layers (each icon node names its Lucide icon), wrap the ScreenGui in a UIScale so it fits every screen, then play test and screenshot.",
    ].join("\n");
    useApp.setState({
      pendingPrompt: {
        docId: doc.id,
        prompt,
      },
    });
    setView("playground");
  };

  const applyEffect = (id: string) => {
    const fx = EFFECTS.find((e) => e.id === id);
    if (!fx) return;
    const ids = store().selected;
    if (!ids.length) {
      toast("Select a layer first", { description: "Click a layer on the canvas or in the list." });
      return;
    }
    store().updateMany(ids, fx.patch, `fx:${id}`);
  };

  const applyColor = (color: string) => {
    const ids = store().selected;
    if (!ids.length) return;
    const target = nodes.filter((n) => ids.includes(n.id));
    const patch: Partial<DesignNode> = target.every((n) => n.kind === "text") ? { color } : { fill: color, fill2: undefined };
    store().updateMany(ids, patch, "palette");
  };

  const addIcon = (name: string) => {
    store().add("icon", { icon: name, name, x: 80 + (nodes.length % 4) * 40, y: 80 + (nodes.length % 4) * 40, stroke: "#ffffff" });
  };

  const applyFont = (id: string) => {
    loadFont(id);
    const textIds = selectedNodes.filter((n) => n.kind === "text" || n.kind === "button").map((n) => n.id);
    if (textIds.length) {
      store().updateMany(textIds, { fontFamily: id }, "font");
      toast.success(`Font ${fontById(id).name}`);
    } else {
      store().add("text", { fontFamily: id, text: "New text", fontSize: 28, fontWeight: "bold" });
    }
  };

  const iconList = useMemo(() => iconNames(q), [q]);
  const blockList = useMemo(() => BLOCKS.filter((b) => b.category === blockCat), [blockCat]);
  const fontList = useMemo(() => {
    const s = q.trim().toLowerCase();
    return DESIGN_FONTS.filter((f) => f.category === fontCat && (!s || f.name.toLowerCase().includes(s)));
  }, [q, fontCat]);

  const layerIcon = (n: DesignNode) =>
    n.kind === "text" ? Type : n.kind === "icon" ? Sparkles : n.kind === "circle" ? Circle : n.kind === "button" ? MousePointerClick : n.kind === "line" ? Minus : n.kind === "panel" ? PanelTop : Square;

  return (
    <div className="flex h-full min-h-0">
      {/* library rail */}
      <div className="flex w-[46px] shrink-0 flex-col items-center gap-0.5 border-r border-line bg-[#0a0a0e]/60 pt-9">
        {TABS.map((t) => (
          <Tip key={t.id} content={t.label} side="right">
            <button
              onClick={() => { setTab(t.id); setQ(""); }}
              className={cn("grid size-9 place-items-center rounded-lg transition-colors", tab === t.id ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.05] hover:text-fg-2")}
              aria-label={t.label}
            >
              <t.icon className="size-4" />
            </button>
          </Tip>
        ))}
        <div className="mt-auto flex flex-col items-center gap-0.5 pb-3">
          <Tip content="Undo (Ctrl Z)" side="right"><button disabled={!past.length} onClick={() => store().undo()} className="grid size-9 place-items-center rounded-lg text-fg-4 hover:bg-white/[0.05] hover:text-fg disabled:opacity-30" aria-label="Undo"><Undo2 className="size-4" /></button></Tip>
          <Tip content="Redo (Ctrl Shift Z)" side="right"><button disabled={!future.length} onClick={() => store().redo()} className="grid size-9 place-items-center rounded-lg text-fg-4 hover:bg-white/[0.05] hover:text-fg disabled:opacity-30" aria-label="Redo"><Redo2 className="size-4" /></button></Tip>
        </div>
      </div>

      {/* library panel */}
      <div className="flex w-[236px] shrink-0 flex-col border-r border-line">
        <div className="px-4 pb-3 pt-9">
          <div className="flex items-center gap-1.5">
            <div className="cz-display text-[22px] leading-tight tracking-[-0.02em] text-fg">Designz</div>
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-fg-4">Studio</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-fg-3">{nodes.length} layers · {ICON_NAMES.length.toLocaleString()} icons · {DESIGN_FONTS.length} fonts</p>
        </div>

        {tab !== "layers" && (
          <div className="px-3 pb-2">
            <div className="flex items-center gap-1.5 rounded-lg bg-white/[0.04] px-2 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
              <Search className="size-3.5 shrink-0 text-fg-4" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "icons" ? "Search 1,600+ icons…" : tab === "fonts" ? "Search fonts…" : "Search blocks…"} className="h-8 min-w-0 flex-1 bg-transparent text-[11.5px] text-fg outline-none placeholder:text-fg-4" />
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {tab === "layers" && (
            <>
              <div className="mb-2 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">
                <Plus className="size-3" /> Add
                <span className="ml-auto font-mono text-[9.5px] normal-case tracking-normal">{selected.length} selected</span>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {ADD.map((a) => (
                  <Tip key={a.kind} content={a.label}>
                    <button onClick={() => store().add(a.kind)} className="grid h-8 w-full place-items-center rounded-lg bg-white/[0.04] text-fg-3 transition-colors hover:bg-white/[0.09] hover:text-fg" aria-label={a.label}>
                      <a.icon className="size-3.5" />
                    </button>
                  </Tip>
                ))}
              </div>
              <div className="mb-2 mt-4 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">Sample screens</div>
              <div className="grid grid-cols-2 gap-1">
                {PRESETS.map((p) => (
                  <button key={p.id} onClick={() => store().loadPreset(p.id)} className={cn("rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors", preset === p.id ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.05] hover:text-fg")}>
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="mb-1.5 mt-4 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">
                <Layers className="size-3" /> Layers
              </div>
              <AnimatePresence initial={false}>
                {[...nodes].reverse().map((n) => {
                  const Icon = layerIcon(n);
                  return (
                    <motion.div
                      key={n.id}
                      layout
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -6, height: 0 }}
                      onMouseEnter={() => setHover(n.id)}
                      onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}
                      className={cn("group mb-0.5 flex items-center gap-1 rounded-md px-1.5 py-1.5 transition-colors", sel.has(n.id) ? "bg-accent/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_45%,transparent)]" : hover === n.id ? "bg-white/[0.05]" : "")}
                    >
                      <button onClick={(e) => store().select([n.id], e.shiftKey)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                        <Icon className="size-3 shrink-0 text-fg-4" />
                        <span className={cn("truncate text-[11px]", n.visible ? "text-fg-2" : "text-fg-4 line-through")}>{n.name}</span>
                      </button>
                      {n.locked && <Lock className="size-2.5 shrink-0 text-fg-4" />}
                      <button onClick={() => store().update(n.id, { visible: !n.visible })} className="grid size-4 shrink-0 place-items-center rounded text-fg-4 opacity-0 hover:text-fg group-hover:opacity-100" aria-label="Visibility">
                        {n.visible ? <Eye className="size-2.5" /> : <EyeOff className="size-2.5" />}
                      </button>
                      <button onClick={() => store().update(n.id, { locked: !n.locked })} className="grid size-4 shrink-0 place-items-center rounded text-fg-4 opacity-0 hover:text-fg group-hover:opacity-100" aria-label="Lock">
                        {n.locked ? <Unlock className="size-2.5" /> : <Lock className="size-2.5" />}
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              <div className="mt-3 grid grid-cols-2 gap-1">
                <Button size="xs" variant="ghost" icon={<ArrowUp className="size-3" />} disabled={!one} onClick={() => one && store().reorder(one.id, 1)}>Raise</Button>
                <Button size="xs" variant="ghost" icon={<ArrowDown className="size-3" />} disabled={!one} onClick={() => one && store().reorder(one.id, -1)}>Lower</Button>
                <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} disabled={!selected.length} onClick={() => store().duplicate()}>Copy</Button>
                <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} disabled={!selected.length} onClick={() => store().remove()}>Delete</Button>
              </div>
            </>
          )}

          {tab === "blocks" && (
            <>
              <div className="mb-2 flex flex-wrap gap-1">
                {BLOCK_CATEGORIES.map((c) => (
                  <button key={c} onClick={() => setBlockCat(c)} className={cn("rounded-md px-2 py-1 text-[10.5px] transition-colors", blockCat === c ? "bg-white/[0.1] text-fg" : "text-fg-4 hover:bg-white/[0.05] hover:text-fg-2")}>{c}</button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {blockList
                  .filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase()))
                  .map((b) => (
                    <button key={b.id} onClick={() => store().addBlock(b.id)} className="group flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5 text-left transition-colors hover:bg-white/[0.07] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                      <div className="grid h-10 w-14 shrink-0 place-items-center rounded-md bg-gradient-to-br from-white/[0.12] to-white/[0.03]">
                        <Boxes className="size-4 text-fg-3 transition-colors group-hover:text-accent-2" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] font-medium text-fg-2">{b.name}</div>
                        <div className="font-mono text-[9.5px] text-fg-4">{b.w}×{b.h}</div>
                      </div>
                      <Plus className="ml-auto size-3.5 shrink-0 text-fg-4 opacity-0 group-hover:opacity-100" />
                    </button>
                  ))}
              </div>
              <div className="mt-3 text-[10px] leading-relaxed text-fg-4">Blocks drop in centred, ready to edit layer by layer.</div>
            </>
          )}

          {tab === "icons" && (
            <>
              <div className="mb-1.5 font-mono text-[9.5px] text-fg-4">{iconList.length} shown · Lucide</div>
              <div className="grid grid-cols-6 gap-1">
                {iconList.map((name) => (
                  <Tip key={name} content={name}>
                    <button onClick={() => addIcon(name)} className="grid aspect-square w-full place-items-center rounded-md text-fg-3 transition-colors hover:bg-white/[0.09] hover:text-fg" aria-label={name}>
                      <IconGlyph name={name} size={16} />
                    </button>
                  </Tip>
                ))}
              </div>
            </>
          )}

          {tab === "effects" && (
            <>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">Palettes</div>
              <div className="mb-3 flex flex-col gap-1.5">
                {PALETTES.slice(0, 8).map((p) => (
                  <div key={p.id} className="flex items-center gap-1">
                    {p.colors.map((c) => (
                      <button key={c} onClick={() => applyColor(c)} style={{ background: c }} className="size-5 rounded-[4px] ring-1 ring-white/10 transition-transform hover:scale-110" aria-label={`${p.name} ${c}`} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {EFFECT_GROUPS.map((g) => (
                  <button key={g} onClick={() => setFxGroup(g)} className={cn("rounded-md px-2 py-1 text-[10.5px] transition-colors", fxGroup === g ? "bg-white/[0.1] text-fg" : "text-fg-4 hover:bg-white/[0.05] hover:text-fg-2")}>{g}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {EFFECTS.filter((e) => e.group === fxGroup).map((e) => (
                  <button key={e.id} onClick={() => applyEffect(e.id)} className="group overflow-hidden rounded-lg bg-white/[0.03] text-left shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] transition-colors hover:bg-white/[0.07]">
                    <div
                      className="grid h-12 place-items-center text-[10px] font-medium text-white/80"
                      style={{
                        background: e.patch.fill2 ? `linear-gradient(${(e.patch.angle ?? 160) - 90}deg, ${e.patch.fill}, ${e.patch.fill2})` : e.patch.shadow ? "#15151f" : e.patch.glow ? "#15151f" : "linear-gradient(135deg,#1b1b24,#0d0d13)",
                        boxShadow: e.patch.shadow ? `${e.patch.shadow.x}px ${e.patch.shadow.y}px ${e.patch.shadow.blur}px ${e.patch.shadow.color}` : e.patch.glow ? `0 0 ${e.patch.glow.blur}px ${e.patch.glow.color}` : undefined,
                      }}
                    >
                      <span className="drop-shadow">{e.patch.strokeWidth ? <span style={{ borderBottom: `2px solid ${e.patch.stroke}` }} className="block h-4 w-10" /> : null}</span>
                    </div>
                    <div className="px-1.5 py-1 text-[10.5px] text-fg-2">{e.name}</div>
                  </button>
                ))}
              </div>
              <div className="mt-3 text-[10px] leading-relaxed text-fg-4">Gradients fill the selection; shadows, glows and blurs layer on top. Roblox has no blur: exports approximate shadows with a coloured frame.</div>
            </>
          )}

          {tab === "fonts" && (
            <>
              <div className="mb-2 flex flex-wrap gap-1">
                {FONT_CATEGORIES.map((c) => (
                  <button key={c} onClick={() => setFontCat(c)} className={cn("rounded-md px-2 py-1 text-[10.5px] transition-colors", fontCat === c ? "bg-white/[0.1] text-fg" : "text-fg-4 hover:bg-white/[0.05] hover:text-fg-2")}>{c}</button>
                ))}
              </div>
              <div className="flex flex-col gap-1">
                {fontList.map((f) => (
                  <button key={f.id} onClick={() => applyFont(f.id)} className="flex items-baseline gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06]">
                    <span style={{ fontFamily: f.stack }} className="w-9 shrink-0 text-[17px] leading-none text-fg">Aa</span>
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-fg-2">{f.name}</span>
                    <span className="font-mono text-[9px] text-fg-4">{f.roblox}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 text-[10px] leading-relaxed text-fg-4">Fonts load on demand. Roblox maps each face to the closest built-in Font; CreatorzUI can render the exact web face with an ImageLabel if needed.</div>
            </>
          )}
        </div>
      </div>

      {/* canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
          <div className="flex items-center gap-1.5 text-[12px] text-fg-2">
            <Grid3x3 className="size-3.5 text-fg-4" />
            <span className="font-medium">Screen</span>
            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9.5px] text-fg-4">{CANVAS.w}×{CANVAS.h}</span>
          </div>
          <div className="mx-1 h-5 w-px bg-line" />
          <Tip content="Show the grid"><button onClick={() => store().toggle("grid")} className={cn("grid size-7 place-items-center rounded-md transition-colors", grid ? "bg-white/[0.08] text-fg" : "text-fg-4 hover:text-fg")} aria-label="Grid"><Grid2x2 className="size-3.5" /></button></Tip>
          <Tip content="Snap to 8 px"><button onClick={() => store().toggle("snap")} className={cn("grid size-7 place-items-center rounded-md transition-colors", snap ? "bg-white/[0.08] text-fg" : "text-fg-4 hover:text-fg")} aria-label="Snap"><Move className="size-3.5" /></button></Tip>
          <Tip content="Preview, without selection chrome"><button onClick={() => store().toggle("preview")} className={cn("grid size-7 place-items-center rounded-md transition-colors", preview ? "bg-white/[0.08] text-fg" : "text-fg-4 hover:text-fg")} aria-label="Preview"><Eye className="size-3.5" /></button></Tip>
          <div className="flex items-center gap-0.5 rounded-md bg-white/[0.04] p-0.5">
            <button onClick={() => store().setZoom(zoom - 0.1)} className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.08] hover:text-fg" aria-label="Zoom out"><ZoomOut className="size-3.5" /></button>
            <span className="w-10 text-center font-mono text-[10px] text-fg-3">{Math.round(zoom * 100)}%</span>
            <button onClick={() => store().setZoom(zoom + 0.1)} className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.08] hover:text-fg" aria-label="Zoom in"><ZoomIn className="size-3.5" /></button>
            <button onClick={() => { store().setZoom(1); store().setPan({ x: 0, y: 0 }); }} className="grid size-6 place-items-center rounded text-fg-3 hover:bg-white/[0.08] hover:text-fg" aria-label="Reset view"><Maximize className="size-3.5" /></button>
          </div>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy("lua")}>Lua</Button>
          <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => download("svg")}>SVG</Button>
          <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={() => download("lua")}>Export .lua</Button>
        </div>

        <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden bg-[#08080c]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklab,var(--cz-accent)_7%,transparent),transparent)]" />
          {/* rulers */}
          <div className="pointer-events-none absolute left-7 right-0 top-0 h-7 border-b border-line/60 bg-[#0a0a0e]/80 font-mono text-[8px] text-fg-4">
            {Array.from({ length: Math.ceil((CANVAS.w * zoom) / 100) + 1 }, (_, i) => (
              <span key={i} className="absolute top-1.5" style={{ left: i * 100 * zoom }}>{i * 100}</span>
            ))}
          </div>
          <div className="pointer-events-none absolute bottom-0 left-0 top-7 w-7 border-r border-line/60 bg-[#0a0a0e]/80 font-mono text-[8px] text-fg-4">
            {Array.from({ length: Math.ceil((CANVAS.h * zoom) / 100) + 1 }, (_, i) => (
              <span key={i} className="absolute left-1" style={{ top: i * 100 * zoom }}>{i * 100}</span>
            ))}
          </div>

          <div
            className="absolute inset-0 cursor-default overflow-auto pl-7 pt-7"
            onPointerDown={startPan}
            onPointerMove={(e) => { onPanMove(e); onPointerMove(e); }}
            onPointerUp={() => { endDrag(); panDrag.current = null; }}
            onPointerCancel={() => { endDrag(); panDrag.current = null; }}
          >
            <div className="mx-auto" style={{ width: CANVAS.w * zoom, height: CANVAS.h * zoom, padding: 16 }}>
              <div
                onPointerDown={() => store().clearSelection()}
                className="relative origin-top-left overflow-hidden rounded-lg bg-[#0b0b10] shadow-[0_40px_100px_-40px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.09)]"
                style={{ width: CANVAS.w, height: CANVAS.h, transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)` }}
              >
                {grid && <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.55]" />}
                {nodes.filter((n) => n.visible).map((n) => {
                  const on = sel.has(n.id);
                  const font = fontById(n.fontFamily);
                  const transparent = isTransparent(n.fill);
                  return (
                    <div
                      key={n.id}
                      onPointerDown={(e) => startDrag(e, n, "move")}
                      onMouseEnter={() => setHover(n.id)}
                      onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}
                      className={cn("absolute select-none", preview ? "cursor-default" : n.locked ? "cursor-not-allowed" : "cursor-move")}
                      style={{
                        left: n.x,
                        top: n.y,
                        width: n.w,
                        height: n.h,
                        background: hasGradient(n) ? `linear-gradient(${(n.angle ?? 160) - 90}deg, ${n.fill}, ${n.fill2})` : transparent || n.kind === "icon" ? "transparent" : n.fill,
                        borderRadius: n.kind === "circle" ? "50%" : n.radius,
                        opacity: n.opacity,
                        border: n.stroke && n.strokeWidth ? `${n.strokeWidth}px solid ${n.stroke}` : undefined,
                        zIndex: nodes.indexOf(n) + 1,
                        transform: n.rotate ? `rotate(${n.rotate}deg)` : undefined,
                        boxShadow: [n.shadow ? `${n.shadow.x}px ${n.shadow.y}px ${n.shadow.blur}px ${n.shadow.spread}px ${n.shadow.color}` : "", n.glow ? `0 0 ${n.glow.blur}px ${n.glow.color}` : ""].filter(Boolean).join(", ") || undefined,
                        filter: n.blur ? `blur(${n.blur}px)` : undefined,
                        display: n.kind === "text" || n.kind === "button" || n.kind === "icon" ? "grid" : undefined,
                        placeItems: n.kind === "text" || n.kind === "button" || n.kind === "icon" ? "center" : undefined,
                      }}
                    >
                      {(n.kind === "text" || n.kind === "button") && (
                        <span
                          className="pointer-events-none w-full px-1"
                          style={{
                            color: n.color,
                            fontSize: n.fontSize,
                            fontFamily: font.stack,
                            fontWeight: n.fontWeight === "bold" ? 700 : n.fontWeight === "regular" ? 400 : 500,
                            fontStyle: n.italic ? "italic" : "normal",
                            letterSpacing: n.letterSpacing ? `${n.letterSpacing}px` : undefined,
                            lineHeight: n.lineHeight ?? 1.3,
                            textAlign: n.align,
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          {n.text}
                        </span>
                      )}
                      {n.kind === "icon" && <IconGlyph name={n.icon ?? "Sparkles"} size={Math.min(n.w, n.h)} color={n.stroke ?? n.color ?? "#fff"} strokeWidth={n.strokeWidth ?? 2} />}
                      {on && !preview && (
                        <>
                          <span className="pointer-events-none absolute -inset-px rounded-[inherit] shadow-[0_0_0_1.5px_var(--cz-accent)]" />
                          <span
                            onPointerDown={(e) => startDrag(e, n, "resize")}
                            className="absolute -bottom-1.5 -right-1.5 size-3 cursor-nwse-resize rounded-[3px] border border-[var(--cz-accent)] bg-bg"
                          />
                          {selected.length === 1 && (
                            <span className="pointer-events-none absolute -top-5 left-0 whitespace-nowrap rounded bg-accent px-1 py-px font-mono text-[9px] text-white">
                              {n.w}×{n.h}
                            </span>
                          )}
                        </>
                      )}
                      {hover === n.id && !on && !preview && <span className="pointer-events-none absolute -inset-px rounded-[inherit] shadow-[0_0_0_1px_rgba(255,255,255,0.35)]" />}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* inspector */}
      <div className="flex w-[292px] shrink-0 flex-col border-l border-line">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3.5">
          <Settings2 className="size-3.5 text-fg-3" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">{one ? one.name : selectedNodes.length > 1 ? `${selectedNodes.length} layers` : "Document"}</span>
          <div className="flex-1" />
          {one && (
            <>
              <Tip content={one.visible ? "Hide" : "Show"}><button onClick={() => store().update(one.id, { visible: !one.visible })} className="grid size-6 place-items-center rounded text-fg-4 hover:text-fg" aria-label="Visibility">{one.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}</button></Tip>
              <Tip content={one.locked ? "Unlock" : "Lock"}><button onClick={() => store().update(one.id, { locked: !one.locked })} className="grid size-6 place-items-center rounded text-fg-4 hover:text-fg" aria-label="Lock">{one.locked ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />}</button></Tip>
            </>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!one && selectedNodes.length === 0 && (
            <>
              <Section title="Artboard">
                <div className="grid grid-cols-2 gap-1.5">
                  <Num label="W" value={CANVAS.w} onChange={() => undefined} />
                  <Num label="H" value={CANVAS.h} onChange={() => undefined} />
                </div>
                <div className="mt-2 flex gap-1">
                  <Button size="xs" variant="white" className="flex-1" onClick={() => store().addBlock("main-menu")}>Menu</Button>
                  <Button size="xs" variant="white" className="flex-1" onClick={() => store().addBlock("stat-card")}>HUD</Button>
                  <Button size="xs" variant="white" className="flex-1" onClick={() => store().addBlock("shop-card")}>Shop</Button>
                </div>
              </Section>
              <Section title="Getting around">
                <div className="space-y-1.5 text-[11px] leading-relaxed text-fg-3">
                  <p><span className="text-fg-2">Drag</span> a layer to move it, the corner to resize. <span className="text-fg-2">Shift</span> locks the axis.</p>
                  <p><span className="text-fg-2">Shift click</span> adds layers to the selection, then align and distribute below.</p>
                  <p><span className="text-fg-2">Alt drag</span> or middle mouse pans; <span className="text-fg-2">Ctrl wheel</span> zooms.</p>
                  <p><span className="text-fg-2">Ctrl Z/Y</span> undo, <span className="text-fg-2">Ctrl D</span> duplicates, arrows nudge.</p>
                </div>
              </Section>
              <Section title="Hand to the Roblox agent">
                <textarea
                  value={handoff}
                  onChange={(e) => setHandoff(e.target.value)}
                  rows={2}
                  placeholder="Make the shop open with E, rarity colours, close on escape…"
                  className="selectable w-full resize-none rounded-lg bg-white/[0.035] p-2 text-[11px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_var(--cz-accent)]"
                />
                <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} className="mt-2 w-full" onClick={buildInStudio}>Build in Studio</Button>
                <div className="mt-1.5 text-[10px] leading-snug text-fg-4">Sends @designz with every layer, gradient, effect and icon name.</div>
              </Section>
            </>
          )}

          {selectedNodes.length > 0 && (
            <>
              {one && (
                <Section title="Layer">
                  <Field label="Name"><Input value={one.name} onChange={(e) => store().update(one.id, { name: e.target.value }, "name")} className="h-8 text-[12px]" /></Field>
                  <div className="mt-2 flex gap-1.5">
                    <Num label="X" value={one.x} onChange={(v) => store().update(one.id, { x: v }, "x")} />
                    <Num label="Y" value={one.y} onChange={(v) => store().update(one.id, { y: v }, "y")} />
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <Num label="W" value={one.w} onChange={(v) => store().update(one.id, { w: Math.max(4, v) }, "w")} />
                    <Num label="H" value={one.h} onChange={(v) => store().update(one.id, { h: Math.max(4, v) }, "h")} />
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <Num label="R" value={one.radius} onChange={(v) => store().update(one.id, { radius: Math.max(0, v) }, "r")} />
                    <Num label="Rot" value={one.rotate ?? 0} onChange={(v) => store().update(one.id, { rotate: v }, "rot")} />
                  </div>
                </Section>
              )}

              {selectedNodes.length > 1 && (
                <Section title="Arrange">
                  <div className="grid grid-cols-6 gap-1">
                    {[
                      { mode: "left", icon: AlignStartVertical, label: "Align left" },
                      { mode: "hcenter", icon: AlignCenterVertical, label: "Align centre" },
                      { mode: "right", icon: AlignEndVertical, label: "Align right" },
                      { mode: "top", icon: AlignStartHorizontal, label: "Align top" },
                      { mode: "vcenter", icon: AlignCenterHorizontal, label: "Align middle" },
                      { mode: "bottom", icon: AlignEndHorizontal, label: "Align bottom" },
                    ].map((a) => (
                      <Tip key={a.mode} content={a.label}>
                        <button onClick={() => store().align(a.mode as "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom")} className="grid h-8 place-items-center rounded-md bg-white/[0.04] text-fg-3 hover:bg-white/[0.09] hover:text-fg" aria-label={a.label}>
                          <a.icon className="size-3.5" />
                        </button>
                      </Tip>
                    ))}
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    <Button size="xs" variant="ghost" icon={<AlignHorizontalDistributeCenter className="size-3" />} onClick={() => store().distribute("h")}>Distribute H</Button>
                    <Button size="xs" variant="ghost" icon={<AlignVerticalDistributeCenter className="size-3" />} onClick={() => store().distribute("v")}>Distribute V</Button>
                  </div>
                </Section>
              )}

              <Section title="Appearance">
                <ColorField label={selectedNodes.every((n) => n.kind === "text") ? "Text colour" : "Fill"} value={one?.kind === "text" ? one.color ?? "#ffffff" : one?.fill ?? "#1c1c22"} onChange={(v) => {
                  const ids = store().selected;
                  if (selectedNodes.every((n) => n.kind === "text")) store().updateMany(ids, { color: v }, "fill");
                  else store().updateMany(ids, { fill: v }, "fill");
                }} />
                <div className="mt-1.5 flex gap-1.5">
                  <Num label="α" value={one?.opacity ?? 1} onChange={(v) => store().updateMany(store().selected, { opacity: Math.min(1, Math.max(0, v)) }, "alpha")} step={0.05} />
                </div>
                <div className="mt-2 flex gap-1">
                  <Button size="xs" variant="ghost" className="flex-1" onClick={() => store().updateMany(store().selected, { fill2: undefined }, "grad")}>Solid</Button>
                  <Button size="xs" variant="ghost" className="flex-1" onClick={() => store().updateMany(store().selected, { fill2: "#8b5cf6", angle: 150 }, "grad")}>Gradient</Button>
                </div>
                {selectedNodes.some(hasGradient) && one && (
                  <>
                    <div className="mt-2"><ColorField label="Second stop" value={one.fill2 ?? "#8b5cf6"} onChange={(v) => store().update(one.id, { fill2: v }, "fill2")} /></div>
                    <div className="mt-1.5"><Num label="Angle" value={one.angle ?? 160} onChange={(v) => store().update(one.id, { angle: v }, "angle")} /></div>
                  </>
                )}
              </Section>

              {(one?.kind === "text" || one?.kind === "button") && (
                <Section title="Type">
                  <textarea
                    value={one.text ?? ""}
                    onChange={(e) => store().update(one.id, { text: e.target.value }, "text")}
                    rows={2}
                    className="w-full resize-none rounded-lg bg-white/[0.035] p-2 text-[12px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] focus:shadow-[inset_0_0_0_1px_var(--cz-accent)]"
                  />
                  <div className="mt-1.5 flex gap-1.5">
                    <Num label="Size" value={one.fontSize ?? 20} onChange={(v) => store().update(one.id, { fontSize: Math.max(6, v) }, "size")} />
                    <Num label="Track" value={one.letterSpacing ?? 0} onChange={(v) => store().update(one.id, { letterSpacing: v }, "track")} />
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <select value={one.fontWeight ?? "medium"} onChange={(e) => store().update(one.id, { fontWeight: e.target.value as DesignNode["fontWeight"] })} className="h-8 flex-1 rounded-md bg-white/[0.04] px-1.5 text-[11px] text-fg outline-none [&>option]:bg-panel-2">
                      <option value="regular">Regular</option>
                      <option value="medium">Medium</option>
                      <option value="bold">Bold</option>
                    </select>
                    <button onClick={() => store().update(one.id, { italic: !one.italic })} className={cn("h-8 w-9 rounded-md text-[12px] italic transition-colors", one.italic ? "bg-white/[0.12] text-fg" : "bg-white/[0.04] text-fg-4")} aria-label="Italic">I</button>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {(["left", "center", "right"] as const).map((a) => (
                      <button key={a} onClick={() => store().update(one.id, { align: a })} className={cn("h-8 rounded-md text-[10.5px] capitalize transition-colors", one.align === a ? "bg-white/[0.12] text-fg" : "bg-white/[0.04] text-fg-4 hover:text-fg")} aria-label={a}>{a}</button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <select value={one.fontFamily ?? "Inter"} onChange={(e) => { loadFont(e.target.value); store().update(one.id, { fontFamily: e.target.value }); }} className="h-8 min-w-0 flex-1 rounded-md bg-white/[0.04] px-1.5 text-[11px] text-fg outline-none [&>option]:bg-panel-2">
                      {DESIGN_FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                    <span className="font-mono text-[9px] text-fg-4">{fontById(one.fontFamily).roblox}</span>
                  </div>
                  <div className="mt-1.5"><ColorField label="Text colour" value={one.color ?? "#ffffff"} onChange={(v) => store().update(one.id, { color: v }, "color")} /></div>
                </Section>
              )}

              {one?.kind === "icon" && (
                <Section title="Icon">
                  <div className="flex items-center gap-2 rounded-lg bg-white/[0.04] p-2">
                    <IconGlyph name={one.icon ?? "Sparkles"} size={22} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-2">{one.icon}</span>
                  </div>
                  <div className="mt-1.5"><ColorField label="Stroke" value={one.stroke ?? "#ffffff"} onChange={(v) => store().update(one.id, { stroke: v }, "stroke")} /></div>
                  <div className="mt-1.5"><Num label="Width" value={one.strokeWidth ?? 2} onChange={(v) => store().update(one.id, { strokeWidth: Math.max(0.5, v) }, "sw")} /></div>
                </Section>
              )}

              <Section title="Border">
                <ColorField label="Stroke" value={one?.stroke ?? "#ffffff"} onChange={(v) => store().updateMany(store().selected, { stroke: v, strokeWidth: one?.strokeWidth || 1 }, "stroke")} />
                <div className="mt-1.5"><Num label="px" value={one?.strokeWidth ?? 0} onChange={(v) => store().updateMany(store().selected, { strokeWidth: Math.max(0, v) }, "sw")} /></div>
              </Section>

              <Section title="Effects">
                <div className="flex gap-1">
                  <Button size="xs" variant="ghost" className="flex-1" onClick={() => applyEffect("card")}>Shadow</Button>
                  <Button size="xs" variant="ghost" className="flex-1" onClick={() => applyEffect("cyan")}>Glow</Button>
                  <Button size="xs" variant="ghost" className="flex-1" onClick={() => applyEffect("frost")}>Blur</Button>
                </div>
                {one?.shadow && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <Num label="X" value={one.shadow.x} onChange={(v) => store().update(one.id, { shadow: { ...one.shadow!, x: v } }, "shx")} />
                    <Num label="Y" value={one.shadow.y} onChange={(v) => store().update(one.id, { shadow: { ...one.shadow!, y: v } }, "shy")} />
                    <Num label="Blur" value={one.shadow.blur} onChange={(v) => store().update(one.id, { shadow: { ...one.shadow!, blur: v } }, "shb")} />
                    <Num label="Spread" value={one.shadow.spread} onChange={(v) => store().update(one.id, { shadow: { ...one.shadow!, spread: v } }, "shs")} />
                  </div>
                )}
                {one?.shadow && <div className="mt-1.5"><ColorField label="Shadow colour" value={one.shadow.color} onChange={(v) => store().update(one.id, { shadow: { ...one.shadow!, color: v } }, "shc")} /></div>}
                {one?.glow && <div className="mt-1.5"><ColorField label="Glow colour" value={one.glow.color} onChange={(v) => store().update(one.id, { glow: { ...one.glow!, color: v } }, "glc")} /></div>}
                {(one?.shadow || one?.glow || (one?.blur ?? 0) > 0) && (
                  <button onClick={() => store().update(one!.id, { shadow: undefined, glow: undefined, blur: 0 })} className="mt-2 w-full rounded-md py-1 text-[10.5px] text-fg-4 hover:bg-white/[0.05] hover:text-fg">Clear effects</button>
                )}
              </Section>

              <Section title="Order">
                <div className="grid grid-cols-2 gap-1">
                  <Button size="xs" variant="ghost" disabled={!one} onClick={() => one && store().bringToFront(one.id)}>Bring to front</Button>
                  <Button size="xs" variant="ghost" disabled={!one} onClick={() => one && store().sendToBack(one.id)}>Send to back</Button>
                </div>
              </Section>
            </>
          )}
        </div>

        <div className="border-t border-line p-2.5">
          <div className="grid grid-cols-3 gap-1">
            <Button size="xs" variant="ghost" onClick={() => copy("json")}>JSON</Button>
            <Button size="xs" variant="ghost" onClick={() => copy("svg")}>SVG</Button>
            <Button size="xs" variant="ghost" icon={<Download className="size-3" />} onClick={() => download("lua")}>.lua</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
