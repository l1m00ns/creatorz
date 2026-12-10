import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  BringToFront, Camera, ChevronDown, ChevronUp, Circle, Copy, Download, Eye, EyeOff, Image as ImageIcon, ImagePlay, Layers,
  LoaderCircle, Lock, Minus, Plus, Redo2, RotateCcw, Save, SendToBack, Square, Star, Triangle, Trash2, Type, Undo2, Unlock, Wand2,
} from "lucide-react";
import { ipc, isTauri, type PicturzRecord } from "../lib/ipc";
import { bytesToBase64 } from "../core/png";
import {
  PICTURZ_PRESETS, renderPicturzSpec, sanitizePicturzName,
  type PicturzBackground, type PicturzPreset, type PicturzShape, type PicturzSpec,
} from "../engine/picturz";
import { Badge, Button, Card, Field, Input, SectionTitle, Select, Switch } from "../components/ui";
import { cn, fmtBytes, timeAgo } from "../lib/utils";

type Snap = { spec: PicturzSpec; name: string; preset: PicturzPreset };
type Sel = { idx: number } | null;

const PALETTE = ["#ffffff", "#0b2038", "#274b8f", "#e8862a", "#ffd166", "#2f7d4f", "#e2502a", "#8b5cf6", "#38bdf8", "#111827"];
const FONTS = ["Arial, Helvetica, sans-serif", "Georgia, serif", "Verdana, sans-serif", "\"Segoe UI\", sans-serif", "Impact, sans-serif"];

export const STUDIO_TEMPLATES: { id: string; label: string; spec: PicturzSpec }[] = [
  {
    id: "thumbnail", label: "Roblox thumbnail",
    spec: {
      width: 768, height: 432,
      background: { type: "gradient", from: "#274b8f", to: "#e8862a", angle: 180 },
      eyebrow: "Galaxy update", title: "MY ADVENTURE", subtitle: "Galaxy update is live!",
      vignette: 0.35, grain: 0.12,
      shapes: [
        { kind: "circle", name: "Sun glow", x: 0.79, y: 0.23, w: 0.18, fill: "#ffd166", shadow: { blur: 24, color: "rgba(255,209,102,0.7)" } },
        { kind: "polygon", name: "Mountains back", points: [[0, 0.83], [0.21, 0.49], [0.42, 0.83]], fill: "#1d3557" },
        { kind: "polygon", name: "Mountains mid", points: [[0.31, 0.83], [0.55, 0.42], [0.78, 0.83]], fill: "#24406b" },
        { kind: "polygon", name: "Mountains front", points: [[0.62, 0.83], [0.83, 0.53], [1, 0.83]], fill: "#1d3557" },
        { kind: "rect", name: "Ground", x: 0, y: 0.83, w: 1, h: 0.17, fill: "#2f7d4f" },
      ],
    },
  },
  {
    id: "icon", label: "App icon",
    spec: {
      width: 512, height: 512,
      background: { type: "gradient", from: "#111827", to: "#274b8f", angle: 135 },
      vignette: 0.25,
      shapes: [
        { kind: "star", name: "Star", cx: 0.5, cy: 0.44, points: 5, outer: 0.28, fill: "#ffd166", shadow: { blur: 18, color: "rgba(255,209,102,0.55)" } },
        { kind: "text", name: "Label", x: 0.5, y: 0.74, text: "STUDIO", size: 0.07, fill: "#ffffff", align: "center", letterSpacing: 6 },
      ],
    },
  },
  {
    id: "banner", label: "Channel banner",
    spec: {
      width: 1920, height: 1080,
      background: { type: "gradient", from: "#0b2038", to: "#8b5cf6", angle: 160 },
      eyebrow: "New series every Friday", title: "BUILD WORLDS", subtitle: "Creatorz · devlogs · live builds",
      vignette: 0.4, grain: 0.08,
      shapes: [
        { kind: "rect", name: "CTA pill", x: 0.42, y: 0.82, w: 0.16, h: 0.07, fill: "#e8862a", radius: 0.035 },
        { kind: "text", name: "CTA text", x: 0.5, y: 0.845, text: "SUBSCRIBE", size: 0.028, fill: "#ffffff", align: "center", weight: 800, letterSpacing: 3 },
      ],
    },
  },
  {
    id: "og", label: "Open Graph card",
    spec: {
      width: 1200, height: 630,
      background: { type: "solid", color: "#0b2038" },
      title: "Creatorz Studio", subtitle: "Build, rig, animate — export to Roblox.",
      shapes: [
        { kind: "rect", name: "Accent bar", x: 0.08, y: 0.18, w: 0.09, h: 0.05, fill: "#e8862a", radius: 0.01 },
        { kind: "rect", name: "Panel", x: 0.66, y: 0.2, w: 0.26, h: 0.6, fill: "#274b8f", radius: 0.03 },
        { kind: "circle", name: "Dot", x: 0.79, y: 0.42, r: 0.07, fill: "#ffd166" },
        { kind: "text", name: "Panel text", x: 0.79, y: 0.58, text: "3.0.2", size: 0.06, fill: "#ffffff", align: "center", weight: 800 },
      ],
    },
  },
];

const dimOf = (v: number | undefined, base: number, dflt: number) => (v === undefined ? dflt : v <= 1 && v >= 0 ? v * base : v);

export function shapeBox(s: PicturzShape, W: number, H: number): { x: number; y: number; w: number; h: number } {
  const cx = (s: PicturzShape) => (s.kind === "star" ? dimOf(s.cx, W, 0) : dimOf((s as any).x ?? 0, W, 0));
  switch (s.kind) {
    case "rect": case "triangle": case "image":
      return { x: dimOf(s.x, W, 0), y: dimOf(s.y, H, 0), w: Math.max(1, dimOf(s.w, W, 0.1)), h: Math.max(1, dimOf(s.h, H, 0.1)) };
    case "circle": {
      const r = s.r !== undefined ? dimOf(s.r, Math.min(W, H), 0.1) : Math.max(dimOf(s.w ?? 0.1, W, 0.1), dimOf(s.h ?? 0.1, H, 0.1)) / 2;
      const ew = s.w !== undefined ? dimOf(s.w, W, r * 2) : r * 2;
      const eh = s.h !== undefined ? dimOf(s.h, H, r * 2) : r * 2;
      return { x: cx(s) - ew / 2, y: dimOf(s.y, H, 0) - eh / 2, w: ew, h: eh };
    }
    case "star": {
      const o = dimOf(s.outer, Math.min(W, H), 0.15);
      return { x: cx(s) - o, y: dimOf(s.cy, H, 0) - o, w: o * 2, h: o * 2 };
    }
    case "text": {
      const size = s.size !== undefined && s.size > 2 ? s.size : H * (s.size ?? 0.09);
      const w = Math.max(30, s.text.length * size * 0.58 + (s.letterSpacing ?? 0) * s.text.length);
      return { x: dimOf(s.x, W, 0), y: dimOf(s.y, H, 0), w, h: size * 1.3 };
    }
    case "line": {
      const x0 = dimOf(s.x1, W, 0), x1 = dimOf(s.x2, W, 0), y0 = dimOf(s.y1, H, 0), y1 = dimOf(s.y2, H, 0);
      return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(2, Math.abs(x1 - x0)), h: Math.max(2, Math.abs(y1 - y0)) };
    }
    case "polygon": {
      const xs = s.points.map(([px]) => dimOf(px, W, 0)), ys = s.points.map(([, py]) => dimOf(py, H, 0));
      if (!xs.length) return { x: 0, y: 0, w: 10, h: 10 };
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(2, Math.max(...xs) - Math.min(...xs)), h: Math.max(2, Math.max(...ys) - Math.min(...ys)) };
    }
  }
}

function setShapePos(s: PicturzShape, x: number, y: number, W: number, H: number): PicturzShape {
  const c = structuredClone(s) as any;
  switch (c.kind) {
    case "rect": case "triangle": case "image": c.x = x / W; c.y = y / H; break;
    case "circle": c.x = (x + (c.w !== undefined ? dimOf(c.w, W, 0) : (c.r !== undefined ? dimOf(c.r, Math.min(W, H), 0) : 0)) / 2) / W; c.y = (y + (c.h !== undefined ? dimOf(c.h, H, 0) : (c.r !== undefined ? dimOf(c.r, Math.min(W, H), 0) : 0)) / 2) / H; break;
    case "star": c.cx = (x + dimOf(c.outer, Math.min(W, H), 0)) / W; c.cy = (y + dimOf(c.outer, Math.min(W, H), 0)) / H; break;
    case "text": c.x = x / W; c.y = y / H; break;
    case "line": { const dx = x - dimOf(c.x1, W, 0), dy = y - dimOf(c.y1, H, 0); c.x1 = (dimOf(c.x1, W, 0) + dx) / W; c.y1 = (dimOf(c.y1, H, 0) + dy) / H; c.x2 = (dimOf(c.x2, W, 0) + dx) / W; c.y2 = (dimOf(c.y2, H, 0) + dy) / H; break; }
    case "polygon": { const xs = c.points.map(([px]: [number, number]) => dimOf(px, W, 0)), ys = c.points.map(([, py]: [number, number]) => dimOf(py, H, 0)); const dx = xs.length ? x - Math.min(...xs) : 0, dy = ys.length ? y - Math.min(...ys) : 0; c.points = c.points.map(([px, py]: [number, number]) => [(dimOf(px, W, 0) + dx) / W, (dimOf(py, H, 0) + dy) / H]); break; }
  }
  return c as PicturzShape;
}

function setShapeSize(s: PicturzShape, w: number, h: number, W: number, H: number): PicturzShape {
  const c = structuredClone(s) as any;
  const min = Math.min(W, H);
  switch (c.kind) {
    case "rect": case "triangle": case "image": c.w = w / W; c.h = h / H; break;
    case "circle": if (c.r !== undefined) { c.r = Math.max(w, h) / 2 / min; } else { c.w = w / W; c.h = h / H; } break;
    case "star": c.outer = Math.max(w, h) / 2 / min; break;
    case "text": break; // size via font-size field
    case "line": { const b = shapeBox(s, W, H); const sx = b.w ? w / b.w : 1, sy = b.h ? h / b.h : 1; const x0 = dimOf(c.x1, W, 0), y0 = dimOf(c.y1, H, 0); c.x2 = (x0 + (dimOf(c.x2, W, 0) - x0) * sx) / W; c.y2 = (y0 + (dimOf(c.y2, H, 0) - y0) * sy) / H; break; }
    case "polygon": { const xs = c.points.map(([px]: [number, number]) => dimOf(px, W, 0)), ys = c.points.map(([, py]: [number, number]) => dimOf(py, H, 0)); if (xs.length) { const x0 = Math.min(...xs), y0 = Math.min(...ys); const sx = Math.max(...xs) - x0 ? w / (Math.max(...xs) - x0) : 1, sy = Math.max(...ys) - y0 ? h / (Math.max(...ys) - y0) : 1; c.points = c.points.map(([px, py]: [number, number]) => [(x0 + (dimOf(px, W, 0) - x0) * sx) / W, (y0 + (dimOf(py, H, 0) - y0) * sy) / H]); } break; }
  }
  return c as PicturzShape;
}

const KIND_ICON: Record<string, React.ReactNode> = {
  rect: <Square className="size-3.5" />, circle: <Circle className="size-3.5" />, triangle: <Triangle className="size-3.5" />,
  polygon: <Layers className="size-3.5" />, star: <Star className="size-3.5" />, line: <Minus className="size-3.5" />,
  text: <Type className="size-3.5" />, image: <ImageIcon className="size-3.5" />,
};

function layerLabel(s: PicturzShape, i: number): string {
  if (s.name) return s.name;
  if (s.kind === "text") return s.text.slice(0, 24) || `Text ${i + 1}`;
  if (s.kind === "image") return "Image";
  return `${s.kind} ${i + 1}`;
}

export function PicturzStudio({ onSaved }: { onSaved?: () => void }) {
  const [spec, setSpec] = useState<PicturzSpec>(() => structuredClone(STUDIO_TEMPLATES[0].spec));
  const [name, setName] = useState("my-thumbnail");
  const [preset, setPreset] = useState<PicturzPreset>("roblox-thumb");
  const [sel, setSel] = useState<Sel>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [zoomFit, setZoomFit] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);
  const renderSeq = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);

  const W = spec.width ?? 768;
  const H = spec.height ?? 432;
  const shapes = spec.shapes ?? [];
  const selShape = sel ? shapes[sel.idx] : undefined;

  const pushHist = useCallback((cur: Snap) => {
    setPast((p) => [...p.slice(-59), structuredClone(cur)]);
    setFuture([]);
  }, []);

  const apply = useCallback((next: PicturzSpec, record = true) => {
    if (record) pushHist({ spec, name, preset });
    setSpec(next);
  }, [spec, name, preset, pushHist]);

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setFuture((f) => [{ spec, name, preset }, ...f]);
    setPast((p) => p.slice(0, -1));
    setSpec(structuredClone(prev.spec)); setName(prev.name); setPreset(prev.preset);
    setSel(null);
  };
  const redo = () => {
    const nxt = future[0];
    if (!nxt) return;
    setPast((p) => [...p, { spec, name, preset }]);
    setFuture((f) => f.slice(1));
    setSpec(structuredClone(nxt.spec)); setName(nxt.name); setPreset(nxt.preset);
    setSel(null);
  };

  const commitShape = (idx: number, next: PicturzShape, record = true) => {
    const ns = shapes.map((s, i) => (i === idx ? next : s));
    apply({ ...spec, shapes: ns }, record);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /input|textarea|select/i.test(t.tagName) || (t && t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); deleteShape(sel.idx); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && sel) { e.preventDefault(); duplicateShape(sel.idx); }
      else if (e.key.startsWith("Arrow") && sel && selShape) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const b = shapeBox(selShape, W, H);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commitShape(sel.idx, setShapePos(selShape, b.x + dx, b.y + dy, W, H), false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [past, future, sel, spec, name, preset]);

  const render = useCallback(async (save: boolean) => {
    const seq = ++renderSeq.current;
    setBusy(save); setBusyMsg(save ? "Rendering on canvas…" : "Previewing…");
    try {
      const { png, width, height } = await renderPicturzSpec(spec);
      if (seq !== renderSeq.current) return;
      const data = bytesToBase64(png);
      setPreview(`data:image/png;base64,${data}`);
      if (save) {
        if (!isTauri) { toast.info("Preview only (web mode)"); return; }
        const rec = await ipc.picturzSave({ name: sanitizePicturzName(name), base64: data, meta: { source: "studio", prompt: name, preset, width, height, engine: "canvas" } });
        onSaved?.();
        toast.success(`Saved “${rec.name}”`, { description: `${width}×${height} · ${fmtBytes(rec.bytes)} · My Stuff → Picturz` });
      }
    } catch (e) {
      if (seq === renderSeq.current) toast.error("Render failed", { description: String(e) });
    } finally {
      if (seq === renderSeq.current) { setBusy(false); setBusyMsg(null); }
    }
  }, [spec, name, preset, onSaved]);

  useEffect(() => {
    const t = setTimeout(() => void render(false), 320);
    return () => clearTimeout(t);
  }, [spec]); // eslint-disable-line react-hooks/exhaustive-deps

  const stageSize = useCallback(() => {
    const el = stageRef.current;
    const r = el?.getBoundingClientRect();
    if (!r || !W || !H) return { w: 1, s: 1 };
    const s = Math.min(r.width / W, r.height / H) * zoomFit;
    return { w: W * s, s };
  }, [W, H, zoomFit]);

  const toCanvas = (e: React.PointerEvent) => {
    const el = stageRef.current!;
    const r = el.getBoundingClientRect();
    const { s } = stageSize();
    const ox = (r.width - W * s) / 2, oy = (r.height - H * s) / 2;
    return { x: (e.clientX - r.left - ox) / s, y: (e.clientY - r.top - oy) / s, s };
  };

  const startDrag = (e: React.PointerEvent, idx: number) => {
    e.stopPropagation();
    setSel({ idx });
    const s = shapes[idx];
    const b = shapeBox(s, W, H);
    const p = toCanvas(e);
    const grabX = p.x - b.x, grabY = p.y - b.y;
    pushHist({ spec, name, preset });
    const move = (ev: PointerEvent) => {
      const el = stageRef.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const { s: sc } = stageSize();
      const ox = (r.width - W * sc) / 2, oy = (r.height - H * sc) / 2;
      let x = (ev.clientX - r.left - ox) / sc - grabX;
      let y = (ev.clientY - r.top - oy) / sc - grabY;
      if (snap) { const g = 8; x = Math.round(x / g) * g; y = Math.round(y / g) * g; }
      setSpec((cur) => ({ ...cur, shapes: (cur.shapes ?? []).map((sh, i) => (i === idx ? setShapePos(sh, x, y, W, H) : sh)) }));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startResize = (e: React.PointerEvent, idx: number) => {
    e.stopPropagation();
    const s = shapes[idx];
    const b = shapeBox(s, W, H);
    const p0 = toCanvas(e);
    pushHist({ spec, name, preset });
    const move = (ev: PointerEvent) => {
      const el = stageRef.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const { s: sc } = stageSize();
      const ox = (r.width - W * sc) / 2, oy = (r.height - H * sc) / 2;
      const x = (ev.clientX - r.left - ox) / sc, y = (ev.clientY - r.top - oy) / sc;
      let w = Math.max(4, b.w + (x - p0.x)), h = Math.max(4, b.h + (y - p0.y));
      if (ev.shiftKey) { const k = Math.max(w / Math.max(1, b.w), h / Math.max(1, b.h)); w = b.w * k; h = b.h * k; }
      if (snap) { const g = 4; w = Math.round(w / g) * g; h = Math.round(h / g) * g; }
      setSpec((cur) => ({ ...cur, shapes: (cur.shapes ?? []).map((sh, i) => (i === idx ? setShapeSize(sh, w, h, W, H) : sh)) }));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const addShape = (kind: PicturzShape["kind"]) => {
    pushHist({ spec, name, preset });
    const base: any = { name: `${kind} ${shapes.length + 1}`, opacity: 1 };
    let s: PicturzShape;
    switch (kind) {
      case "rect": s = { ...base, kind, x: 0.3, y: 0.3, w: 0.4, h: 0.4, fill: "#274b8f", radius: 0.02 }; break;
      case "circle": s = { ...base, kind, x: 0.5, y: 0.5, r: 0.18, fill: "#ffd166", shadow: { blur: 16, color: "rgba(0,0,0,0.35)" } }; break;
      case "triangle": s = { ...base, kind, x: 0.35, y: 0.3, w: 0.3, h: 0.4, fill: "#2f7d4f" }; break;
      case "polygon": s = { ...base, kind, points: [[0.3, 0.7], [0.5, 0.3], [0.7, 0.7]], fill: "#1d3557" }; break;
      case "star": s = { ...base, kind, cx: 0.5, cy: 0.5, points: 5, outer: 0.2, fill: "#e8862a" }; break;
      case "line": s = { ...base, kind, x1: 0.2, y1: 0.5, x2: 0.8, y2: 0.5, stroke: "#ffffff", width: 3 }; break;
      case "text": s = { ...base, kind, x: 0.5, y: 0.45, text: "New text", size: 0.08, fill: "#ffffff", align: "center", weight: 800 }; break;
      case "image": s = { ...base, kind, src: "https://picsum.photos/640/360", x: 0.25, y: 0.25, w: 0.5, h: 0.5, fit: "cover", radius: 0.02 }; break;
    }
    const ns = [...shapes, s!];
    setSpec({ ...spec, shapes: ns });
    setSel({ idx: ns.length - 1 });
  };

  const duplicateShape = (idx: number) => {
    const s = shapes[idx];
    const copy = setShapePos(structuredClone(s), shapeBox(s, W, H).x + 16, shapeBox(s, W, H).y + 16, W, H) as PicturzShape;
    (copy as any).name = `${layerLabel(s, idx)} copy`;
    const ns = [...shapes.slice(0, idx + 1), copy, ...shapes.slice(idx + 1)];
    apply({ ...spec, shapes: ns });
    setSel({ idx: idx + 1 });
  };

  const deleteShape = (idx: number) => {
    apply({ ...spec, shapes: shapes.filter((_, i) => i !== idx) });
    setSel(null);
  };

  const moveLayer = (idx: number, dir: 1 | -1) => {
    const j = idx + dir;
    if (j < 0 || j >= shapes.length) return;
    const ns = [...shapes];
    [ns[idx], ns[j]] = [ns[j], ns[idx]];
    apply({ ...spec, shapes: ns });
    setSel({ idx: j });
  };

  const align = (what: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => {
    if (!sel || !selShape) return;
    const b = shapeBox(selShape, W, H);
    let x = b.x, y = b.y;
    if (what === "left") x = 0; else if (what === "hcenter") x = (W - b.w) / 2; else if (what === "right") x = W - b.w;
    else if (what === "top") y = 0; else if (what === "vcenter") y = (H - b.h) / 2; else if (what === "bottom") y = H - b.h;
    commitShape(sel.idx, setShapePos(selShape, x, y, W, H));
  };

  const loadTemplate = (id: string) => {
    const t = STUDIO_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    pushHist({ spec, name, preset });
    setSpec(structuredClone(t.spec));
    setName(t.id === "thumbnail" ? "my-thumbnail" : t.id);
    setSel(null);
    toast.success(`Template “${t.label}” loaded`);
  };

  const applyPreset = (p: PicturzPreset) => {
    const sz = PICTURZ_PRESETS[p];
    pushHist({ spec, name, preset });
    setPreset(p);
    setSpec({ ...spec, width: sz.width, height: sz.height });
  };

  const loadSpecJson = () => {
    const txt = window.prompt("Paste a Picturz spec JSON:", JSON.stringify(spec, null, 2));
    if (txt === null) return;
    try {
      const parsed = JSON.parse(txt) as PicturzSpec;
      pushHist({ spec, name, preset });
      setSpec({ ...parsed, width: parsed.width && parsed.width > 4 ? parsed.width : W, height: parsed.height && parsed.height > 4 ? parsed.height : H });
      setSel(null);
      toast.success("Spec loaded");
    } catch (e) { toast.error("Invalid JSON", { description: String(e) }); }
  };

  const onStagePointer = (e: React.PointerEvent) => {
    if (sel) {
      const p = toCanvas(e);
      const hit = [...shapes].map((s, i) => ({ s, i })).reverse().find(({ s }) => { const b = shapeBox(s, W, H); return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; });
      if (!hit) setSel(null);
    }
  };

  const bg = spec.background ?? { type: "gradient" as const, from: "#274b8f", to: "#e8862a" };
  const selBox = selShape ? shapeBox(selShape, W, H) : null;
  const stage = stageSize();
  const dispW = stage.w, dispH = H * stage.s;

  const numField = (label: string, value: number, onChange: (v: number) => void, step = 1, min?: number) => (
    <Field label={label} inline>
      <Input type="number" value={value} step={step} min={min} className="w-20"
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); }} />
    </Field>
  );

  const setSelField = (patch: (s: any) => PicturzShape) => {
    if (!sel || !selShape) return;
    commitShape(sel.idx, patch(structuredClone(selShape) as any), false);
  };

  return (
    <div className="mt-6">
      {/* toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-52" />
        <Select value={preset} onChange={(e) => applyPreset(e.target.value as PicturzPreset)} className="w-56">
          {Object.entries(PICTURZ_PRESETS).map(([v, p]) => <option key={v} value={v}>{p.label}</option>)}
        </Select>
        <Select value="" onChange={(e) => { if (e.target.value) loadTemplate(e.target.value); }} className="w-44">
          <option value="">Template…</option>
          {STUDIO_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </Select>
        <span className="mx-1 h-5 w-px bg-line" />
        <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} disabled={!past.length} onClick={undo}>Undo</Button>
        <Button size="sm" variant="ghost" icon={<Redo2 className="size-3.5" />} disabled={!future.length} onClick={redo}>Redo</Button>
        <Button size="sm" variant="ghost" icon={<Camera className="size-3.5" />} onClick={() => setZoomFit((z) => (z > 1.2 ? 1 : z + 0.25))}>Zoom {Math.round(zoomFit * 100)}%</Button>
        <Button size="sm" variant="ghost" onClick={() => setShowGrid((v) => !v)}>{showGrid ? "Hide grid" : "Show grid"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSnap((v) => !v)}>{snap ? "Snap 8px" : "Snap off"}</Button>
        <Button size="sm" variant="ghost" onClick={loadSpecJson} title="Load a spec JSON">JSON</Button>
        <span className="ml-auto flex items-center gap-2">
          {busyMsg && <span className="flex items-center gap-1.5 text-[12px] text-fg-3"><LoaderCircle className="size-3.5 animate-spin" />{busyMsg}</span>}
          <Button size="sm" variant="primary" icon={busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} disabled={busy} onClick={() => void render(true)}>Render & save</Button>
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_300px_320px]">
        {/* ---- stage ---- */}
        <Card className="flex flex-col p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {([
              [<Square key="r" className="size-3.5" />, "rect"], [<Circle key="c" className="size-3.5" />, "circle"], [<Triangle key="t" className="size-3.5" />, "triangle"],
              [<Layers key="p" className="size-3.5" />, "polygon"], [<Star key="s" className="size-3.5" />, "star"], [<Minus key="l" className="size-3.5" />, "line"],
              [<Type key="tx" className="size-3.5" />, "text"], [<ImageIcon key="im" className="size-3.5" />, "image"],
            ] as const).map(([icon, kind]) => (
              <Button key={kind} size="xs" variant="secondary" icon={icon} onClick={() => addShape(kind as PicturzShape["kind"])}>{kind}</Button>
            ))}
            <span className="ml-2 text-[11px] text-fg-4">Drag to move · corner to resize · Shift = proportional · arrows nudge</span>
          </div>

          <div ref={stageRef} onPointerDown={onStagePointer} className="relative grid min-h-[340px] flex-1 cursor-default place-items-center overflow-hidden rounded-xl bg-black/40 bg-grid"
            style={{ backgroundSize: "24px 24px" }}>
            <div className="relative" style={{ width: dispW, height: dispH }}>
              {preview && <img src={preview} alt="Picturz canvas" draggable={false} className="absolute inset-0 size-full select-none rounded-[4px] shadow-2xl" />}
              {!preview && <div className="absolute inset-0 grid place-items-center rounded bg-white/[0.03] text-fg-4"><span className="flex items-center gap-2 text-[12px]"><ImagePlay className="size-4" /> Rendering…</span></div>}
              {showGrid && <div className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent calc(100%/12 - 1px), rgba(255,255,255,0.35) calc(100%/12 - 1px), rgba(255,255,255,0.35) calc(100%/12))" }} />}
              {selBox && selShape && (
                <>
                  <div className="pointer-events-none absolute rounded-[2px] border border-dashed border-accent" style={{ left: selBox.x * stage.s, top: selBox.y * stage.s, width: selBox.w * stage.s, height: selBox.h * stage.s }} />
                  <div onPointerDown={(e) => startResize(e, sel!.idx)} className="absolute z-10 size-3 cursor-nwse-resize rounded-[2px] border border-white bg-accent shadow"
                    style={{ left: (selBox.x + selBox.w) * stage.s - 6, top: (selBox.y + selBox.h) * stage.s - 6 }} />
                </>
              )}
              {shapes.map((s, i) => {
                if (s.hidden) return null;
                const b = shapeBox(s, W, H);
                return (
                  <div key={i} onPointerDown={(e) => startDrag(e, i)}
                    className={cn("absolute cursor-move rounded-[2px] hover:outline hover:outline-1 hover:outline-white/40", sel?.idx === i && "outline outline-1 outline-accent/70")}
                    style={{ left: b.x * stage.s, top: b.y * stage.s, width: b.w * stage.s, height: b.h * stage.s }} title={layerLabel(s, i)} />
                );
              })}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-fg-4">
            <span>{W}×{H}</span>
            <span>·</span>
            <span>{shapes.length} layers</span>
            {selShape && <><span>·</span><span className="text-fg-2">{layerLabel(selShape, sel!.idx)}</span></>}
            <span className="ml-auto">Coordinates are stored as 0–1 fractions (resize-safe).</span>
          </div>
        </Card>

        {/* ---- layers ---- */}
        <Card className="flex max-h-[560px] flex-col p-3">
          <SectionTitle right={<Badge>{shapes.length}</Badge>}>Layers</SectionTitle>
          <div className="mt-2 flex flex-1 flex-col gap-1 overflow-y-auto pr-1">
            {shapes.length === 0 && <div className="py-8 text-center text-[12px] text-fg-4">No shapes yet — add one above.</div>}
            {[...shapes].map((s, ri) => {
              const i = shapes.length - 1 - ri;
              const active = sel?.idx === i;
              return (
                <div key={i} onClick={() => setSel({ idx: i })}
                  className={cn("group flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[12px]", active ? "border-line-2 bg-white/[0.06] text-fg" : "border-transparent text-fg-3 hover:bg-white/[0.03]")}>
                  <span className={active ? "text-accent" : "text-fg-4"}>{KIND_ICON[s.kind]}</span>
                  <span className="min-w-0 flex-1 truncate">{layerLabel(s, i)}</span>
                  <button className="rounded p-0.5 hover:bg-white/10" title={s.hidden ? "Show" : "Hide"} onClick={(e) => { e.stopPropagation(); commitShape(i, { ...(s as any), hidden: !s.hidden }); }}>
                    {s.hidden ? <EyeOff className="size-3.5 text-fg-4" /> : <Eye className="size-3.5 text-fg-3" />}
                  </button>
                  <button className="rounded p-0.5 hover:bg-white/10" title="Bring forward" onClick={(e) => { e.stopPropagation(); moveLayer(i, 1); }}><ChevronUp className="size-3.5" /></button>
                  <button className="rounded p-0.5 hover:bg-white/10" title="Send backward" onClick={(e) => { e.stopPropagation(); moveLayer(i, -1); }}><ChevronDown className="size-3.5" /></button>
                  <button className="rounded p-0.5 hover:bg-white/10" title="Duplicate" onClick={(e) => { e.stopPropagation(); duplicateShape(i); }}><Plus className="size-3.5" /></button>
                  <button className="rounded p-0.5 text-danger hover:bg-white/10" title="Delete" onClick={(e) => { e.stopPropagation(); deleteShape(i); }}><Trash2 className="size-3.5" /></button>
                </div>
              );
            })}
          </div>
          <div className="mt-2 border-t border-line pt-2 text-[11px] text-fg-4">
            Top of the list renders last (on top). Eye hides the layer from the export too.
          </div>
        </Card>

        {/* ---- properties ---- */}
        <div className="flex max-h-[560px] flex-col gap-3 overflow-y-auto pr-1">
          <Card className="p-4">
            <SectionTitle>Canvas</SectionTitle>
            <div className="mt-3 flex flex-col gap-3">
              <div className="flex gap-2">
                {numField("W", W, (v) => apply({ ...spec, width: Math.max(16, Math.min(4096, Math.round(v))) }))}
                {numField("H", H, (v) => apply({ ...spec, height: Math.max(16, Math.min(4096, Math.round(v))) }))}
                {numField("Vignette", Math.round((spec.vignette ?? 0) * 100), (v) => apply({ ...spec, vignette: Math.max(0, Math.min(1, v / 100)) }))}
                {numField("Grain %", Math.round((spec.grain ?? 0) * 100), (v) => apply({ ...spec, grain: Math.max(0, Math.min(1, v / 100)) }))}
              </div>
              <Field label="Background">
                <Select value={bg.type} onChange={(e) => {
                  const t = e.target.value as PicturzBackground["type"];
                  const nb: PicturzBackground = t === "solid" ? { type: "solid", color: "#0b2038" } : t === "gradient" ? { type: "gradient", from: "#274b8f", to: "#e8862a", angle: 180 } : { type: "image", src: "https://picsum.photos/1280/720", fit: "cover", darken: 0.35 };
                  apply({ ...spec, background: nb });
                }} className="w-full">
                  <option value="solid">Solid</option>
                  <option value="gradient">Gradient</option>
                  <option value="image">Image</option>
                </Select>
              </Field>
              {bg.type === "solid" && (
                <Field label="Colour">
                  <div className="flex items-center gap-2">
                    <input type="color" value={bg.color} onChange={(e) => apply({ ...spec, background: { type: "solid", color: e.target.value } })} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
                    <Input value={bg.color} onChange={(e) => apply({ ...spec, background: { type: "solid", color: e.target.value } })} className="flex-1 font-mono text-[11.5px]" />
                  </div>
                </Field>
              )}
              {bg.type === "gradient" && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <input type="color" value={bg.from} onChange={(e) => apply({ ...spec, background: { ...bg, from: e.target.value } })} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
                    <input type="color" value={bg.to} onChange={(e) => apply({ ...spec, background: { ...bg, to: e.target.value } })} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
                    {numField("Angle°", bg.angle ?? 180, (v) => apply({ ...spec, background: { ...bg, angle: v } }))}
                  </div>
                  <div className="flex gap-1.5">
                    {PALETTE.slice(0, 8).map((c) => <button key={c} title={c} className="size-5 rounded border border-white/20" style={{ background: c }} onClick={() => apply({ ...spec, background: { ...bg, from: c } })} />)}
                  </div>
                </div>
              )}
              {bg.type === "image" && (
                <div className="flex flex-col gap-2">
                  <Field label="Image URL">
                    <Input value={bg.src} onChange={(e) => apply({ ...spec, background: { ...bg, src: e.target.value } })} className="font-mono text-[11px]" placeholder="https://… or data URL" />
                  </Field>
                  <div className="flex gap-2">
                    <Select value={bg.fit ?? "cover"} onChange={(e) => apply({ ...spec, background: { ...bg, fit: e.target.value as "cover" | "contain" | "stretch" } })} className="w-full">
                      <option value="cover">Cover</option><option value="contain">Contain</option><option value="stretch">Stretch</option>
                    </Select>
                    {numField("Darken %", Math.round((bg.darken ?? 0) * 100), (v) => apply({ ...spec, background: { ...bg, darken: Math.max(0, Math.min(1, v / 100)) } }))}
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-4">
            <SectionTitle>Headline block</SectionTitle>
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Eyebrow"><Input value={spec.eyebrow ?? ""} onChange={(e) => apply({ ...spec, eyebrow: e.target.value })} placeholder="Small line above (auto-uppercase)" /></Field>
              <Field label="Title"><Input value={spec.title ?? ""} onChange={(e) => apply({ ...spec, title: e.target.value })} placeholder="Big title" /></Field>
              <Field label="Subtitle"><Input value={spec.subtitle ?? ""} onChange={(e) => apply({ ...spec, subtitle: e.target.value })} placeholder="" /></Field>
              <div className="flex gap-2">
                <Field label="Font" inline>
                  <Select value={spec.font ?? FONTS[0]} onChange={(e) => apply({ ...spec, font: e.target.value })} className="w-40">
                    {FONTS.map((f) => <option key={f} value={f}>{f.split(",")[0]}</option>)}
                  </Select>
                </Field>
                {numField("Title px", spec.titleSize ?? Math.round(H * 0.13), (v) => apply({ ...spec, titleSize: Math.max(8, v) }))}
              </div>
            </div>
          </Card>

          {selShape && selBox ? (
            <Card className="p-4">
              <SectionTitle right={<Badge>{selShape.kind}</Badge>}>
                {layerLabel(selShape, sel!.idx)}
              </SectionTitle>
              <div className="mt-3 flex flex-col gap-3">
                <Field label="Layer name">
                  <Input value={(selShape as any).name ?? ""} onChange={(e) => setSelField((s) => { s.name = e.target.value; return s; })} placeholder={layerLabel(selShape, sel!.idx)} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {numField("X", Math.round(selBox.x), (v) => setSelField((s) => setShapePos(s, v, selBox.y, W, H)))}
                  {numField("Y", Math.round(selBox.y), (v) => setSelField((s) => setShapePos(s, selBox.x, v, W, H)))}
                  {numField("W", Math.round(selBox.w), (v) => setSelField((s) => setShapeSize(s, Math.max(2, v), selBox.h, W, H)))}
                  {numField("H", Math.round(selBox.h), (v) => setSelField((s) => setShapeSize(s, selBox.w, Math.max(2, v), W, H)))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="xs" variant="secondary" icon={<AlignStartHorizontal className="size-3" />} onClick={() => align("left")}>Left</Button>
                  <Button size="xs" variant="secondary" icon={<AlignCenterHorizontal className="size-3" />} onClick={() => align("hcenter")}>HCentre</Button>
                  <Button size="xs" variant="secondary" icon={<AlignEndHorizontal className="size-3" />} onClick={() => align("right")}>Right</Button>
                  <Button size="xs" variant="secondary" icon={<AlignStartVertical className="size-3" />} onClick={() => align("top")}>Top</Button>
                  <Button size="xs" variant="secondary" icon={<AlignCenterVertical className="size-3" />} onClick={() => align("vcenter")}>VCentre</Button>
                  <Button size="xs" variant="secondary" icon={<AlignEndVertical className="size-3" />} onClick={() => align("bottom")}>Bottom</Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="xs" variant="secondary" icon={<BringToFront className="size-3" />} onClick={() => { const ns = [...shapes.filter((_, i) => i !== sel!.idx), selShape]; apply({ ...spec, shapes: ns }); setSel({ idx: ns.length - 1 }); }}>Bring to front</Button>
                  <Button size="xs" variant="secondary" icon={<SendToBack className="size-3" />} onClick={() => { const ns = [selShape, ...shapes.filter((_, i) => i !== sel!.idx)]; apply({ ...spec, shapes: ns }); setSel({ idx: 0 }); }}>Send to back</Button>
                  <Button size="xs" variant="secondary" icon={<Copy className="size-3" />} onClick={() => duplicateShape(sel!.idx)}>Duplicate</Button>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  {numField("Rotation°", Math.round(selShape.rotation ?? 0), (v) => setSelField((s) => { s.rotation = v; return s; }))}
                  {numField("Opacity %", Math.round((selShape.opacity ?? 1) * 100), (v) => setSelField((s) => { s.opacity = Math.max(0, Math.min(1, v / 100)); return s; }))}
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={selShape.hidden !== true} onChange={(v) => setSelField((s) => { s.hidden = !v; return s; })} size="sm" />
                  <span className="text-[12px] text-fg-2">Visible in export</span>
                  <span className="ml-auto flex gap-1">
                    <Button size="xs" variant="ghost" icon={<Lock className="size-3" />} disabled title="Locking arrives with multi-select">Lock</Button>
                  </span>
                </div>

                {/* kind-specific */}
                {(selShape.kind === "rect" || selShape.kind === "circle" || selShape.kind === "triangle" || selShape.kind === "polygon" || selShape.kind === "star") && (
                  <>
                    <Field label="Fill">
                      <div className="flex items-center gap-2">
                        <input type="color" value={(selShape as any).fill ?? "#ffffff"} onChange={(e) => setSelField((s) => { s.fill = e.target.value; return s; })} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
                        <Input value={(selShape as any).fill ?? ""} onChange={(e) => setSelField((s) => { s.fill = e.target.value; return s; })} className="flex-1 font-mono text-[11.5px]" placeholder="#ffffff" />
                      </div>
                    </Field>
                    <div className="flex gap-1.5">{PALETTE.map((c) => <button key={c} title={c} className="size-5 rounded border border-white/20" style={{ background: c }} onClick={() => setSelField((s) => { s.fill = c; return s; })} />)}</div>
                    <div className="flex gap-2">
                      <Field label="Stroke" inline>
                        <div className="flex items-center gap-1.5">
                          <input type="color" value={(selShape as any).stroke ?? "#000000"} onChange={(e) => setSelField((s) => { s.stroke = e.target.value; return s; })} className="size-7 cursor-pointer rounded border border-line bg-transparent" />
                          <Input value={(selShape as any).stroke ?? ""} onChange={(e) => setSelField((s) => { s.stroke = e.target.value || undefined; return s; })} className="w-24 font-mono text-[11px]" placeholder="none" />
                        </div>
                      </Field>
                      {numField("Stroke px", (selShape as any).strokeWidth ?? 2, (v) => setSelField((s) => { s.strokeWidth = Math.max(0, v); return s; }))}
                    </div>
                  </>
                )}
                {selShape.kind === "rect" && numField("Corner radius px", Math.round(dimOf(selShape.radius ?? 0, Math.min(W, H), 0)), (v) => setSelField((s) => { s.radius = Math.max(0, v); return s; }))}
                {selShape.kind === "star" && (
                  <div className="flex gap-2">
                    {numField("Points", selShape.points ?? 5, (v) => setSelField((s) => { s.points = Math.max(3, Math.round(v)); return s; }))}
                    {numField("Inner ratio %", Math.round(((selShape.inner !== undefined ? dimOf(selShape.inner, Math.min(W, H), 0) : dimOf(selShape.outer, Math.min(W, H), 0) * 0.45) / Math.max(1, dimOf(selShape.outer, Math.min(W, H), 1))) * 100), (v) => setSelField((s) => { s.inner = Math.max(0.05, Math.min(0.95, v / 100)) * dimOf(s.outer, Math.min(W, H), 0.15); return s; }))}
                  </div>
                )}
                {selShape.kind === "circle" && numField("Radius px", Math.round(dimOf(selShape.r ?? 0, Math.min(W, H), selBox.w / 2)), (v) => setSelField((s) => { s.r = Math.max(2, v) / Math.min(W, H); delete s.w; delete s.h; return s; }))}
                {selShape.kind === "line" && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <input type="color" value={selShape.stroke} onChange={(e) => setSelField((s) => { s.stroke = e.target.value; return s; })} className="size-8 cursor-pointer rounded border border-line bg-transparent" />
                      <Input value={selShape.stroke} onChange={(e) => setSelField((s) => { s.stroke = e.target.value; return s; })} className="flex-1 font-mono text-[11.5px]" />
                    </div>
                    {numField("Width px", selShape.width ?? 3, (v) => setSelField((s) => { s.width = Math.max(1, v); return s; }))}
                  </div>
                )}
                {selShape.kind === "text" && (
                  <div className="flex flex-col gap-2">
                    <Field label="Text">
                      <Input value={selShape.text} onChange={(e) => setSelField((s) => { s.text = e.target.value; return s; })} />
                    </Field>
                    <div className="flex gap-2">
                      {numField("Size px", Math.round(selShape.size !== undefined && selShape.size > 2 ? selShape.size : H * (selShape.size ?? 0.09)), (v) => setSelField((s) => { s.size = Math.max(6, v); return s; }))}
                      {numField("Max width px", Math.round(selShape.maxWidth !== undefined ? dimOf(selShape.maxWidth, W, W * 0.9) : W * 0.9), (v) => setSelField((s) => { s.maxWidth = Math.max(20, v); return s; }))}
                      <Field label="Align" inline>
                        <Select value={selShape.align ?? "left"} onChange={(e) => setSelField((s) => { s.align = e.target.value; return s; })} className="w-24">
                          <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                        </Select>
                      </Field>
                    </div>
                    <div className="flex items-center gap-2">
                      <Field label="Colour" inline>
                        <div className="flex items-center gap-1.5">
                          <input type="color" value={selShape.fill ?? "#ffffff"} onChange={(e) => setSelField((s) => { s.fill = e.target.value; return s; })} className="size-7 cursor-pointer rounded border border-line bg-transparent" />
                          <Input value={selShape.fill ?? ""} onChange={(e) => setSelField((s) => { s.fill = e.target.value; return s; })} className="w-24 font-mono text-[11px]" />
                        </div>
                      </Field>
                      <Select value={String(selShape.weight ?? 700)} onChange={(e) => setSelField((s) => { s.weight = Number(e.target.value); return s; })} className="w-28">
                        {[400, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w}</option>)}
                      </Select>
                      <Select value={selShape.font ?? FONTS[0]} onChange={(e) => setSelField((s) => { s.font = e.target.value; return s; })} className="w-32">
                        {FONTS.map((f) => <option key={f} value={f}>{f.split(",")[0]}</option>)}
                      </Select>
                    </div>
                    <div className="flex gap-2">
                      {numField("Letterspacing", selShape.letterSpacing ?? 0, (v) => setSelField((s) => { s.letterSpacing = v; return s; }))}
                      {numField("Line height", Math.round((selShape.lineHeight ?? 1.18) * 100), (v) => setSelField((s) => { s.lineHeight = Math.max(50, v) / 100; return s; }))}
                    </div>
                  </div>
                )}
                {selShape.kind === "image" && (
                  <div className="flex flex-col gap-2">
                    <Field label="Image URL">
                      <Input value={selShape.src} onChange={(e) => setSelField((s) => { s.src = e.target.value; return s; })} className="font-mono text-[11px]" placeholder="https://… or data URL" />
                    </Field>
                    <div className="flex gap-2">
                      <Select value={selShape.fit ?? "cover"} onChange={(e) => setSelField((s) => { s.fit = e.target.value; return s; })} className="w-full">
                        <option value="cover">Cover</option><option value="contain">Contain</option><option value="stretch">Stretch</option>
                      </Select>
                      {numField("Radius px", Math.round(dimOf(selShape.radius ?? 0, Math.min(W, H), 0)), (v) => setSelField((s) => { s.radius = Math.max(0, v); return s; }))}
                    </div>
                  </div>
                )}

                <Field label="Shadow blur">
                  <div className="flex items-center gap-2">
                    {numField("", Math.round(selShape.shadow?.blur ?? 0), (v) => setSelField((s) => { s.shadow = { ...(s.shadow ?? {}), blur: Math.max(0, v) }; return s; }))}
                    <span className="text-[11px] text-fg-4">0 = none</span>
                    <Button size="xs" variant="ghost" onClick={() => setSelField((s) => { delete s.shadow; return s; })}>Clear</Button>
                  </div>
                </Field>
              </div>
            </Card>
          ) : (
            <Card className="p-4 text-[12px] leading-relaxed text-fg-3">
              <div className="mb-1 flex items-center gap-2 font-medium text-fg"><Layers className="size-4 text-accent" /> Nothing selected</div>
              Click a shape on the canvas or in the layer list to edit its position, size, colours, rotation and shadow. Drag directly on the canvas, use the corner handle to resize, arrows to nudge (Shift = ×10), <span className="font-mono">Ctrl+Z</span> undo, <span className="font-mono">Ctrl+D</span> duplicate, <span className="font-mono">Del</span> delete.
            </Card>
          )}

          <Card className="p-4">
            <SectionTitle>Export</SectionTitle>
            <div className="mt-3 flex flex-col gap-2">
              <Button variant="primary" icon={busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} disabled={busy} onClick={() => void render(true)}>
                Render & save to Picturz
              </Button>
              <Button variant="secondary" icon={<Download className="size-3.5" />} onClick={() => {
                if (!preview) return;
                const a = document.createElement("a");
                a.href = preview; a.download = `${sanitizePicturzName(name)}.png`; a.click();
              }}>
                Download PNG
              </Button>
              <div className="text-[11.5px] leading-relaxed text-fg-4">
                Deterministic: same spec → same pixels. Coordinates are 0–1 fractions, so the design rescales cleanly to any preset size. Max 4096×4096.
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export type { PicturzRecord };
