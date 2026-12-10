import { create } from "zustand";
import { BLOCKS, type BlockLayer } from "../data/designz";

export type NodeKind = "panel" | "rect" | "circle" | "text" | "button" | "icon" | "line";
/** Kept for older imports; a node kind and a node type are the same thing. */
export type NodeType = NodeKind;

export interface Shadow {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
}

export interface Glow {
  color: string;
  blur: number;
}

export interface DesignNode {
  id: string;
  kind: NodeKind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  /** Second stop; a gradient is drawn when it is set */
  fill2?: string;
  angle?: number;
  radius: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
  rotate?: number;
  blur?: number;
  shadow?: Shadow;
  glow?: Glow;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: "regular" | "medium" | "bold";
  italic?: boolean;
  letterSpacing?: number;
  lineHeight?: number;
  color?: string;
  align?: "left" | "center" | "right";
  stroke?: string;
  strokeWidth?: number;
  /** Lucide icon name, for kind === "icon" */
  icon?: string;
}

export const CANVAS = { w: 1280, h: 720 };

let seq = 1;
const uid = () => `n${Date.now().toString(36)}${seq++}`;

const NAMES: Record<NodeKind, string> = {
  panel: "Panel",
  rect: "Rectangle",
  circle: "Circle",
  text: "Label",
  button: "Button",
  icon: "Icon",
  line: "Line",
};

export function makeNode(kind: NodeKind, patch: Partial<DesignNode> = {}): DesignNode {
  const base: DesignNode = {
    id: uid(),
    kind,
    name: NAMES[kind],
    x: 80,
    y: 80,
    w: kind === "text" ? 240 : kind === "line" ? 240 : kind === "icon" ? 48 : 160,
    h: kind === "text" ? 34 : kind === "line" ? 4 : kind === "icon" ? 48 : 56,
    fill: kind === "text" ? "#00000000" : kind === "line" ? "#ffffff" : kind === "button" ? "#ef2b3f" : kind === "icon" ? "#00000000" : "#1c1c22",
    radius: kind === "circle" ? 999 : kind === "button" ? 10 : 10,
    opacity: 1,
    visible: true,
    locked: false,
    text: kind === "button" ? "Play" : kind === "text" ? "Text" : undefined,
    fontSize: 20,
    fontFamily: "Inter",
    fontWeight: "medium",
    letterSpacing: 0,
    lineHeight: 1.3,
    color: "#ffffff",
    align: "center",
    stroke: kind === "icon" ? "#ffffff" : undefined,
    strokeWidth: kind === "icon" ? 2 : undefined,
    icon: kind === "icon" ? "Sparkles" : undefined,
    ...patch,
  };
  if (kind === "text" || kind === "icon") base.fill = base.fill ?? "#00000000";
  return base;
}

const layersToNodes = (layers: BlockLayer[], x: number, y: number): DesignNode[] =>
  layers.map((layer) => {
    const { kind, ...patch } = layer;
    return makeNode(kind, { ...patch, x: x + (patch.x ?? 0), y: y + (patch.y ?? 0) });
  });

function hudPreset() {
  const nodes: DesignNode[] = [];
  const block = (id: string, x: number, y: number) => {
    const b = BLOCKS.find((v) => v.id === id);
    if (b) nodes.push(...layersToNodes(b.build(), x, y));
  };
  block("health-bar", 40, 640);
  block("currency-bar", 40, 30);
  block("quest-card", 860, 120);
  block("hotbar", 40, 560);
  return nodes.map((n, i) => ({ ...n, id: `p${i}`, name: n.name }));
}

const PRESETS: Record<string, () => DesignNode[]> = {
  hud: hudPreset,
  menu: () => {
    const b = BLOCKS.find((v) => v.id === "main-menu")!;
    return layersToNodes(b.build(), 410, 130);
  },
  shop: () => {
    const b = BLOCKS.find((v) => v.id === "shop-grid")!;
    return layersToNodes(b.build(), 140, 80);
  },
  quest: () => {
    const b = BLOCKS.find((v) => v.id === "quest-card")!;
    const side = BLOCKS.find((v) => v.id === "minimap")!;
    return [...layersToNodes(b.build(), 40, 100), ...layersToNodes(side.build(), 1050, 100)];
  },
  social: () => {
    const lb = BLOCKS.find((v) => v.id === "leaderboard")!;
    const card = BLOCKS.find((v) => v.id === "profile")!;
    const chat = BLOCKS.find((v) => v.id === "chat")!;
    return [...layersToNodes(lb.build(), 60, 80), ...layersToNodes(card.build(), 460, 80), ...layersToNodes(chat.build(), 460, 260)];
  },
};

const KEY = "creatorz.designz.v2";
const OLD_KEY = "creatorz.designz.v1";

interface HistoryEntry {
  nodes: DesignNode[];
  selected: string[];
}

export interface DesignzState {
  nodes: DesignNode[];
  selected: string[];
  preset: string;
  zoom: number;
  pan: { x: number; y: number };
  grid: boolean;
  snap: boolean;
  preview: boolean;
  past: HistoryEntry[];
  future: HistoryEntry[];

  add: (kind: NodeKind, patch?: Partial<DesignNode>) => string;
  addBlock: (id: string, at?: { x: number; y: number }) => void;
  update: (id: string, patch: Partial<DesignNode>, coalesce?: string) => void;
  updateMany: (ids: string[], patch: Partial<DesignNode>, coalesce?: string) => void;
  remove: (ids?: string[]) => void;
  duplicate: (ids?: string[]) => void;
  reorder: (id: string, dir: -1 | 1) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  select: (ids: string[], additive?: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;
  align: (mode: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => void;
  distribute: (axis: "h" | "v") => void;
  nudge: (dx: number, dy: number) => void;
  setZoom: (z: number) => void;
  setPan: (p: { x: number; y: number }) => void;
  toggle: (key: "grid" | "snap" | "preview") => void;
  loadPreset: (id: string) => void;
  load: () => void;
  reset: () => void;
  clear: () => void;
  undo: () => void;
  redo: () => void;
}

const clone = (nodes: DesignNode[]) => nodes.map((n) => ({ ...n, shadow: n.shadow ? { ...n.shadow } : undefined, glow: n.glow ? { ...n.glow } : undefined }));

let lastPush = { tag: "", at: 0 };

export const useDesignz = create<DesignzState>((set, get) => {
  const snapshot = (tag?: string) => {
    const now = Date.now();
    if (tag && tag === lastPush.tag && now - lastPush.at < 700) {
      lastPush.at = now;
      return;
    }
    lastPush = { tag: tag ?? "", at: now };
    set((s) => ({ past: [...s.past.slice(-79), { nodes: clone(s.nodes), selected: s.selected }], future: [] }));
  };

  const change = (fn: (nodes: DesignNode[]) => DesignNode[], tag?: string) => {
    snapshot(tag);
    set((s) => ({ nodes: fn(s.nodes) }));
    save();
  };

  const selectedSet = () => new Set(get().selected);

  return {
    nodes: hudPreset(),
    selected: [],
    preset: "hud",
    zoom: 0.72,
    pan: { x: 0, y: 0 },
    grid: true,
    snap: true,
    preview: false,
    past: [],
    future: [],

    add: (kind, patch = {}) => {
      const count = get().nodes.length;
      const node = makeNode(kind, {
        x: 160 + (count % 5) * 28,
        y: 140 + (count % 5) * 28,
        ...patch,
      });
      change((nodes) => [...nodes, node]);
      set({ selected: [node.id], preset: "" });
      return node.id;
    },

    addBlock: (id, at) => {
      const block = BLOCKS.find((b) => b.id === id);
      if (!block) return;
      const nodes = layersToNodes(block.build(), at?.x ?? Math.round((CANVAS.w - block.w) / 2), at?.y ?? Math.round((CANVAS.h - block.h) / 2));
      change((list) => [...list, ...nodes]);
      set({ selected: nodes.map((n) => n.id), preset: "" });
    },

    update: (id, patch, coalesce) => {
      change((nodes) => nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)), coalesce ? `${coalesce}:${id}` : undefined);
    },

    updateMany: (ids, patch, coalesce) => {
      const set_ = new Set(ids);
      change((nodes) => nodes.map((n) => (set_.has(n.id) ? { ...n, ...patch } : n)), coalesce ? `${coalesce}:${ids.join(",")}` : undefined);
    },

    remove: (ids) => {
      const kill = new Set(ids ?? get().selected);
      if (!kill.size) return;
      change((nodes) => nodes.filter((n) => !kill.has(n.id)));
      set((s) => ({ selected: s.selected.filter((id) => !kill.has(id)) }));
    },

    duplicate: (ids) => {
      const set_ = new Set(ids ?? get().selected);
      const copies: DesignNode[] = [];
      change((nodes) => {
        for (const n of nodes) {
          if (!set_.has(n.id)) continue;
          copies.push({ ...n, id: uid(), name: `${n.name} copy`, x: n.x + 16, y: n.y + 16 });
        }
        return [...nodes, ...copies];
      });
      if (copies.length) set({ selected: copies.map((c) => c.id) });
    },

    reorder: (id, dir) => {
      change((nodes) => {
        const list = [...nodes];
        const i = list.findIndex((n) => n.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= list.length) return nodes;
        [list[i], list[j]] = [list[j], list[i]];
        return list;
      });
    },

    bringToFront: (id) => {
      change((nodes) => {
        const node = nodes.find((n) => n.id === id);
        if (!node) return nodes;
        return [...nodes.filter((n) => n.id !== id), node];
      });
    },

    sendToBack: (id) => {
      change((nodes) => {
        const node = nodes.find((n) => n.id === id);
        if (!node) return nodes;
        return [node, ...nodes.filter((n) => n.id !== id)];
      });
    },

    select: (ids, additive) => {
      const current = get().selected;
      const next = additive ? [...new Set([...current, ...ids])] : ids;
      set({ selected: next });
    },

    selectAll: () => set({ selected: get().nodes.filter((n) => !n.locked).map((n) => n.id) }),
    clearSelection: () => set({ selected: [] }),

    align: (mode) => {
      const ids = selectedSet();
      if (!ids.size) return;
      const chosen = get().nodes.filter((n) => ids.has(n.id));
      const minX = Math.min(...chosen.map((n) => n.x));
      const maxX = Math.max(...chosen.map((n) => n.x + n.w));
      const minY = Math.min(...chosen.map((n) => n.y));
      const maxY = Math.max(...chosen.map((n) => n.y + n.h));
      change((nodes) =>
        nodes.map((n) => {
          if (!ids.has(n.id)) return n;
          if (mode === "left") return { ...n, x: minX };
          if (mode === "right") return { ...n, x: maxX - n.w };
          if (mode === "hcenter") return { ...n, x: Math.round((minX + maxX) / 2 - n.w / 2) };
          if (mode === "top") return { ...n, y: minY };
          if (mode === "bottom") return { ...n, y: maxY - n.h };
          return { ...n, y: Math.round((minY + maxY) / 2 - n.h / 2) };
        }),
      );
    },

    distribute: (axis) => {
      const ids = selectedSet();
      if (ids.size < 3) return;
      const chosen = get().nodes.filter((n) => ids.has(n.id)).sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));
      const first = chosen[0];
      const last = chosen[chosen.length - 1];
      const span = axis === "h" ? last.x + last.w - first.x : last.y + last.h - first.y;
      const total = chosen.reduce((sum, n) => sum + (axis === "h" ? n.w : n.h), 0);
      const gap = (span - total) / (chosen.length - 1);
      let cursor = axis === "h" ? first.x : first.y;
      const pos = new Map<string, number>();
      for (const n of chosen) {
        pos.set(n.id, Math.round(cursor));
        cursor += (axis === "h" ? n.w : n.h) + gap;
      }
      change((nodes) => nodes.map((n) => (pos.has(n.id) ? { ...n, [axis === "h" ? "x" : "y"]: pos.get(n.id)! } : n)));
    },

    nudge: (dx, dy) => {
      const ids = selectedSet();
      if (!ids.size) return;
      change((nodes) => nodes.map((n) => (ids.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)), "nudge");
    },

    setZoom: (z) => set({ zoom: Math.min(4, Math.max(0.1, Number(z.toFixed(2)))) }),
    setPan: (pan) => set({ pan }),
    toggle: (key) => {
      if (key === "grid") set((s) => ({ grid: !s.grid }));
      else if (key === "snap") set((s) => ({ snap: !s.snap }));
      else set((s) => ({ preview: !s.preview }));
    },

    loadPreset: (id) => {
      const make = PRESETS[id];
      if (!make) return;
      snapshot();
      set({ nodes: make(), selected: [], preset: id });
      save();
    },

    load: () => {
      try {
        const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
        if (!raw) return;
        const data = JSON.parse(raw) as { nodes?: unknown; preset?: string };
        if (!Array.isArray(data.nodes)) return;
        const nodes = (data.nodes as Partial<DesignNode>[]).map((n) => {
          const kind = (n.kind ?? (n as { type?: NodeKind }).type ?? "rect") as NodeKind;
          return makeNode(kind, { ...n, kind, name: n.name ?? NAMES[kind], locked: n.locked ?? false });
        });
        set({ nodes, preset: data.preset ?? "" });
      } catch {
        /* corrupt local design, keep the sample */
      }
    },

    reset: () => {
      snapshot();
      set({ nodes: hudPreset(), selected: [], preset: "hud" });
      save();
    },

    clear: () => {
      snapshot();
      set({ nodes: [], selected: [], preset: "" });
      save();
    },

    undo: () => {
      const { past } = get();
      const entry = past[past.length - 1];
      if (!entry) return;
      set((s) => ({
        nodes: entry.nodes,
        selected: entry.selected.filter((id) => entry.nodes.some((n) => n.id === id)),
        past: s.past.slice(0, -1),
        future: [{ nodes: clone(s.nodes), selected: s.selected }, ...s.future].slice(0, 80),
      }));
      save();
    },

    redo: () => {
      const { future } = get();
      const entry = future[0];
      if (!entry) return;
      set((s) => ({
        nodes: entry.nodes,
        selected: entry.selected,
        future: s.future.slice(1),
        past: [...s.past, { nodes: clone(s.nodes), selected: s.selected }].slice(-80),
      }));
      save();
    },
  };
});

let timer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      const s = useDesignz.getState();
      localStorage.setItem(KEY, JSON.stringify({ nodes: s.nodes, preset: s.preset }));
    } catch {
      /* quota */
    }
  }, 250);
}

export const DESIGN_PRESETS = Object.keys(PRESETS);
