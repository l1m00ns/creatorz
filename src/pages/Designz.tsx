import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Circle, Copy, Download, Eye, EyeOff, Frame, Layers, MousePointerClick,
  PanelTop, Plus, Send, Square, Trash2, Type, Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { CANVAS, useDesignz, type DesignNode, type NodeType } from "../store/designz";
import { designzJson, designzLua, designzSvg } from "../engine/designzExport";
import { useApp } from "../store/app";
import { getDoc } from "../store/doc";
import { Button, Field, Input, Tip } from "../components/ui";
import { cn } from "../lib/utils";

const PRESETS = [
  { id: "hud", label: "Game HUD" },
  { id: "menu", label: "Main menu" },
  { id: "shop", label: "Item shop" },
  { id: "quest", label: "Quest tracker" },
];

const ADD: { type: NodeType; label: string; icon: typeof Square }[] = [
  { type: "panel", label: "Panel", icon: PanelTop },
  { type: "rect", label: "Rectangle", icon: Square },
  { type: "text", label: "Text", icon: Type },
  { type: "button", label: "Button", icon: MousePointerClick },
  { type: "circle", label: "Circle", icon: Circle },
];

function hex6(hex: string) {
  const h = hex.replace("#", "");
  return `#${(h.length === 3 ? h.split("").map((c) => c + c).join("") : h).slice(0, 6).padEnd(6, "0")}`;
}

function isTransparent(hex: string) {
  return hex.replace("#", "").length >= 8 && hex.slice(-2).toLowerCase() === "00";
}

function Num({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
      <span className="shrink-0 text-[9.5px] uppercase tracking-wide text-fg-4">{label}</span>
      <input
        type="number"
        value={Number.isFinite(value) ? Math.round(value) : 0}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1 bg-transparent text-right font-mono text-[11px] text-fg outline-none"
      />
    </label>
  );
}

export function Designz() {
  const nodes = useDesignz((s) => s.nodes);
  const selectedId = useDesignz((s) => s.selectedId);
  const preset = useDesignz((s) => s.preset);
  const add = useDesignz((s) => s.add);
  const update = useDesignz((s) => s.update);
  const remove = useDesignz((s) => s.remove);
  const duplicate = useDesignz((s) => s.duplicate);
  const reorder = useDesignz((s) => s.reorder);
  const select = useDesignz((s) => s.select);
  const loadPreset = useDesignz((s) => s.loadPreset);
  const load = useDesignz((s) => s.load);
  const setView = useApp((s) => s.setView);

  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const drag = useRef<{ id: string; mode: "move" | "resize"; px: number; py: number; x: number; y: number; w: number; h: number } | null>(null);
  const [handoff, setHandoff] = useState("");

  useEffect(() => {
    load();
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, Math.max(0.2, el.clientWidth / CANVAS.w))));
    ro.observe(el);
    ro.disconnect();
    ro.observe(el);
    return () => ro.disconnect();
  }, [load]);

  const selected = nodes.find((n) => n.id === selectedId) ?? null;
  const top = [...nodes].reverse();

  const startDrag = (e: React.PointerEvent, n: DesignNode, mode: "move" | "resize") => {
    e.stopPropagation();
    e.preventDefault();
    select(n.id);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: n.id, mode, px: e.clientX, py: e.clientY, x: n.x, y: n.y, w: n.w, h: n.h };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) / scale;
    const dy = (e.clientY - d.py) / scale;
    if (e.shiftKey) {
      const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis === "x") update(d.id, { x: Math.round(d.x + dx), y: d.y });
      else update(d.id, { x: d.x, y: Math.round(d.y + dy) });
      return;
    }
    if (d.mode === "move") update(d.id, { x: Math.round(d.x + dx), y: Math.round(d.y + dy) });
    else update(d.id, { w: Math.max(8, Math.round(d.w + dx)), h: Math.max(8, Math.round(d.h + dy)) });
  };

  const endDrag = () => {
    drag.current = null;
  };

  const copy = (what: "lua" | "json" | "svg") => {
    const text = what === "lua" ? designzLua(nodes) : what === "json" ? designzJson(nodes) : designzSvg(nodes);
    void navigator.clipboard.writeText(text).then(() => toast.success(`${what === "lua" ? "Luau" : what.toUpperCase()} copied`));
  };

  const download = (what: "lua" | "svg") => {
    const text = what === "lua" ? designzLua(nodes) : designzSvg(nodes);
    const blob = new Blob([text], { type: what === "lua" ? "text/plain" : "image/svg+xml" });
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
    useApp.setState({
      pendingPrompt: {
        docId: doc.id,
        prompt: `@designz Rebuild this interface in the place with CreatorzUI. Keep the layout, colours and sizes.\n\n${handoff.trim()}\n\nDesign nodes (1280×720):\n\`\`\`json\n${designzJson(nodes).slice(0, 9000)}\n\`\`\`\n\nOpen the LocalScript beside the player. Use a constant scale so it fits every screen, then play test and screenshot.`,
      },
    });
    setView("playground");
  };

  return (
    <div className="flex h-full min-h-0">
      {/* layers */}
      <div className="flex w-[236px] shrink-0 flex-col border-r border-line">
        <div className="px-4 pb-3 pt-10">
          <div className="cz-display text-[24px] leading-tight tracking-[-0.02em] text-fg">Designz</div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-fg-3">Frames, layers, export to ScreenGui. Built to be handed to the agent.</p>
        </div>
        <div className="px-3">
          <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">
            <Plus className="size-3" /> Add
          </div>
          <div className="grid grid-cols-5 gap-1">
            {ADD.map((a) => (
              <Tip key={a.type} content={a.label}>
                <button onClick={() => add(a.type)} className="grid h-9 w-full place-items-center rounded-lg bg-white/[0.04] text-fg-3 transition-colors hover:bg-white/[0.08] hover:text-fg" aria-label={a.label}>
                  <a.icon className="size-3.5" />
                </button>
              </Tip>
            ))}
          </div>
        </div>
        <div className="mt-4 px-4">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">Preset</div>
          <div className="grid grid-cols-2 gap-1">
            {PRESETS.map((p) => (
              <button key={p.id} onClick={() => loadPreset(p.id)} className={cn("rounded-lg px-2 py-1.5 text-[11px] transition-colors", preset === p.id ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg")}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 flex min-h-0 flex-1 flex-col px-3">
          <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">
            <Layers className="size-3" /> Layers <span className="ml-auto font-mono text-[9.5px]">{nodes.length}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-3">
            <AnimatePresence initial={false}>
              {top.map((n) => (
                <motion.div key={n.id} layout initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6, height: 0 }} className={cn("group mb-0.5 flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors", selectedId === n.id ? "bg-white/[0.08]" : "hover:bg-white/[0.04]")}>
                  <button onClick={() => select(n.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                    {n.type === "text" ? <Type className="size-3 shrink-0 text-fg-4" /> : n.type === "circle" ? <Circle className="size-3 shrink-0 text-fg-4" /> : n.type === "button" ? <MousePointerClick className="size-3 shrink-0 text-fg-4" /> : <Square className="size-3 shrink-0 text-fg-4" />}
                    <span className={cn("truncate text-[11.5px]", n.visible ? "text-fg-2" : "text-fg-4 line-through")}>{n.name}</span>
                  </button>
                  <button onClick={() => update(n.id, { visible: !n.visible })} className="grid size-4 shrink-0 place-items-center rounded text-fg-4 opacity-0 hover:text-fg group-hover:opacity-100" aria-label="Toggle visibility">
                    {n.visible ? <Eye className="size-2.5" /> : <EyeOff className="size-2.5" />}
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
        <div className="border-t border-line p-2.5">
          <div className="grid grid-cols-2 gap-1">
            <Button size="xs" variant="ghost" icon={<ArrowUp className="size-3" />} disabled={!selected} onClick={() => selected && reorder(selected.id, 1)}>Raise</Button>
            <Button size="xs" variant="ghost" icon={<ArrowDown className="size-3" />} disabled={!selected} onClick={() => selected && reorder(selected.id, -1)}>Lower</Button>
            <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} disabled={!selected} onClick={() => selected && duplicate(selected.id)}>Copy</Button>
            <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} disabled={!selected} onClick={() => selected && remove(selected.id)}>Delete</Button>
          </div>
        </div>
      </div>

      {/* canvas */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
          <Frame className="size-3.5 text-fg-3" />
          <span className="text-[12.5px] font-medium text-fg">Screen · {CANVAS.w}×{CANVAS.h}</span>
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9.5px] text-fg-4">{Math.round(scale * 100)}%</span>
          <div className="flex-1" />
          <Tip content="Copy the Roblox LocalScript"><Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => copy("lua")}>Lua</Button></Tip>
          <Tip content="Copy SVG"><Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => download("svg")}>SVG</Button></Tip>
          <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={() => download("lua")}>Export .lua</Button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-[#08080c] p-8">
          <div ref={wrap} className="mx-auto w-full max-w-[1100px]">
            <div className="relative mx-auto" style={{ width: CANVAS.w * scale, height: CANVAS.h * scale }}>
              <div className="pointer-events-none absolute -inset-3 rounded-xl bg-[radial-gradient(60%_60%_at_50%_20%,color-mix(in_oklab,var(--cz-accent)_12%,transparent),transparent)]" />
              <div
                onPointerDown={() => select(null)}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-lg bg-[#0b0b10] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.09)]"
                style={{ width: CANVAS.w, height: CANVAS.h, transform: `scale(${scale})` }}
              >
                <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.5]" />
                {nodes.filter((n) => n.visible).map((n) => {
                  const on = n.id === selectedId;
                  const transparent = isTransparent(n.fill);
                  return (
                    <div
                      key={n.id}
                      onPointerDown={(e) => startDrag(e, n, "move")}
                      className={cn("absolute select-none", n.type === "button" ? "cursor-pointer" : "cursor-move")}
                      style={{
                        left: n.x,
                        top: n.y,
                        width: n.w,
                        height: n.h,
                        background: transparent ? "transparent" : n.fill,
                        borderRadius: n.type === "circle" ? "50%" : n.radius,
                        opacity: n.opacity,
                        border: n.stroke && n.strokeWidth ? `${n.strokeWidth}px solid ${n.stroke}` : undefined,
                        zIndex: nodes.indexOf(n) + 1,
                        display: n.type === "text" || n.type === "button" ? "grid" : undefined,
                        placeItems: n.type === "text" || n.type === "button" ? "center" : undefined,
                      }}
                    >
                      {(n.type === "text" || n.type === "button") && (
                        <span
                          className="pointer-events-none w-full px-2 leading-tight"
                          style={{
                            color: n.color,
                            fontSize: n.fontSize,
                            fontWeight: n.fontWeight === "bold" ? 700 : n.fontWeight === "medium" ? 500 : 400,
                            textAlign: n.align,
                            fontFamily: "var(--font-sans)",
                          }}
                        >
                          {n.text}
                        </span>
                      )}
                      {on && (
                        <>
                          <span className="pointer-events-none absolute -inset-px rounded-[inherit] shadow-[0_0_0_1.5px_var(--cz-accent)]" />
                          <span
                            onPointerDown={(e) => startDrag(e, n, "resize")}
                            className="absolute -bottom-1.5 -right-1.5 size-3 cursor-nwse-resize rounded-[3px] border border-[var(--cz-accent)] bg-bg"
                          />
                          <span className="pointer-events-none absolute -top-5 left-0 whitespace-nowrap rounded bg-accent px-1 py-px font-mono text-[9px] text-white">{n.name}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* inspector */}
      <div className="flex w-[272px] shrink-0 flex-col border-l border-line">
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-10">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-4">Inspector</div>
          {!selected && (
            <div className="mt-3 rounded-xl bg-white/[0.025] p-3 text-[11.5px] leading-relaxed text-fg-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
              Select a layer to edit it. Drag on the canvas to move, the corner handle to resize, Shift to lock an axis.
            </div>
          )}
          {selected && (
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Name">
                <Input value={selected.name} onChange={(e) => update(selected.id, { name: e.target.value })} className="h-8 text-[12px]" />
              </Field>
              <div className="flex gap-1.5">
                <Num label="X" value={selected.x} onChange={(v) => update(selected.id, { x: v })} />
                <Num label="Y" value={selected.y} onChange={(v) => update(selected.id, { y: v })} />
              </div>
              <div className="flex gap-1.5">
                <Num label="W" value={selected.w} onChange={(v) => update(selected.id, { w: Math.max(4, v) })} />
                <Num label="H" value={selected.h} onChange={(v) => update(selected.id, { h: Math.max(4, v) })} />
              </div>
              <div className="flex gap-1.5">
                <Num label="R" value={selected.radius} onChange={(v) => update(selected.id, { radius: Math.max(0, v) })} />
                <label className="flex flex-1 items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                  <span className="text-[9.5px] uppercase tracking-wide text-fg-4">α</span>
                  <input type="range" min={0} max={1} step={0.05} value={selected.opacity} onChange={(e) => update(selected.id, { opacity: Number(e.target.value) })} className="min-w-0 flex-1 accent-[var(--cz-accent)]" />
                </label>
              </div>
              <Field label="Fill">
                <div className="flex gap-1.5">
                  <input type="color" value={hex6(selected.fill)} onChange={(e) => update(selected.id, { fill: `${e.target.value}${isTransparent(selected.fill) ? "00" : "ff"}` })} className="h-8 w-10 rounded-md bg-transparent" />
                  <Input value={selected.fill} onChange={(e) => update(selected.id, { fill: e.target.value })} className="h-8 font-mono text-[11px]" />
                </div>
              </Field>
              {(selected.type === "text" || selected.type === "button") && (
                <>
                  <Field label="Text">
                    <Input value={selected.text ?? ""} onChange={(e) => update(selected.id, { text: e.target.value })} className="h-8 text-[12px]" />
                  </Field>
                  <div className="flex gap-1.5">
                    <Num label="Size" value={selected.fontSize ?? 20} onChange={(v) => update(selected.id, { fontSize: Math.max(6, v) })} />
                    <select value={selected.fontWeight ?? "medium"} onChange={(e) => update(selected.id, { fontWeight: e.target.value as DesignNode["fontWeight"] })} className="h-8 flex-1 rounded-md bg-white/[0.04] px-1.5 text-[11px] text-fg outline-none [&>option]:bg-panel-2">
                      <option value="regular">Regular</option>
                      <option value="medium">Medium</option>
                      <option value="bold">Bold</option>
                    </select>
                  </div>
                  <Field label="Text colour">
                    <div className="flex gap-1.5">
                      <input type="color" value={hex6(selected.color ?? "#ffffff")} onChange={(e) => update(selected.id, { color: e.target.value })} className="h-8 w-10 rounded-md bg-transparent" />
                      <Input value={selected.color ?? "#ffffff"} onChange={(e) => update(selected.id, { color: e.target.value })} className="h-8 font-mono text-[11px]" />
                    </div>
                  </Field>
                  <div className="flex gap-1">
                    {(["left", "center", "right"] as const).map((a) => (
                      <button key={a} onClick={() => update(selected.id, { align: a })} className={cn("grid h-8 flex-1 place-items-center rounded-md transition-colors", selected.align === a ? "bg-white/[0.1] text-fg" : "bg-white/[0.035] text-fg-4 hover:text-fg")} aria-label={a}>
                        {a === "left" ? <AlignLeft className="size-3.5" /> : a === "center" ? <AlignCenter className="size-3.5" /> : <AlignRight className="size-3.5" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <Field label="Stroke">
                <div className="flex gap-1.5">
                  <input type="color" value={hex6(selected.stroke ?? "#ffffff")} onChange={(e) => update(selected.id, { stroke: e.target.value, strokeWidth: selected.strokeWidth || 1 })} className="h-8 w-10 rounded-md bg-transparent" />
                  <Num label="px" value={selected.strokeWidth ?? 0} onChange={(v) => update(selected.id, { strokeWidth: Math.max(0, v), stroke: v > 0 ? selected.stroke ?? "#ffffff" : undefined })} />
                </div>
              </Field>
            </div>
          )}
        </div>

        <div className="border-t border-line p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-fg-2"><Wand2 className="size-3 text-accent" /> Hand to the Roblox agent</div>
          <textarea
            value={handoff}
            onChange={(e) => setHandoff(e.target.value)}
            rows={2}
            placeholder="Make the shop open with E, rarity colours, close on escape…"
            className="selectable w-full resize-none rounded-lg bg-white/[0.035] p-2 text-[11.5px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_var(--cz-accent)]"
          />
          <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} className="mt-2 w-full" onClick={buildInStudio}>
            Build in Studio
          </Button>
          <div className="mt-2 text-[10px] leading-snug text-fg-4">Sends @designz with every layer, colour and size.</div>
        </div>
      </div>
    </div>
  );
}
