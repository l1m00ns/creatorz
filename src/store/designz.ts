import { create } from "zustand";

export type NodeType = "rect" | "text" | "button" | "circle" | "panel";

export interface DesignNode {
  id: string;
  type: NodeType;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  radius: number;
  opacity: number;
  visible: boolean;
  text?: string;
  fontSize?: number;
  fontWeight?: "regular" | "medium" | "bold";
  color?: string;
  align?: "left" | "center" | "right";
  stroke?: string;
  strokeWidth?: number;
}

export const CANVAS = { w: 1280, h: 720 };

let seq = 1;
const uid = () => `n${Date.now().toString(36)}${seq++}`;

function node(type: NodeType, patch: Partial<DesignNode> = {}): DesignNode {
  const base: DesignNode = {
    id: uid(),
    type,
    name: type === "button" ? "Button" : type === "text" ? "Label" : type === "circle" ? "Circle" : type === "panel" ? "Panel" : "Rectangle",
    x: 80,
    y: 80,
    w: type === "text" ? 240 : 160,
    h: type === "text" ? 32 : 56,
    fill: type === "text" ? "#00000000" : type === "button" ? "#ef2b3f" : "#1c1c22",
    radius: type === "circle" ? 999 : 10,
    opacity: 1,
    visible: true,
    text: type === "button" ? "Play" : type === "text" ? "Text" : undefined,
    fontSize: 20,
    fontWeight: "medium",
    color: "#ffffff",
    align: "center",
    ...patch,
  };
  if (type === "text") base.fill = "#00000000";
  return base;
}

const PRESETS: Record<string, () => DesignNode[]> = {
  hud: () => [
    node("panel", { name: "Top bar", x: 40, y: 32, w: 1200, h: 64, fill: "#101016", radius: 14, stroke: "#ffffff", strokeWidth: 1 }),
    node("text", { name: "Coins", x: 64, y: 50, w: 220, h: 28, text: "◇ 12,480", fontSize: 20, fontWeight: "bold", align: "left", color: "#ffd166" }),
    node("text", { name: "Level", x: 300, y: 50, w: 220, h: 28, text: "LV. 24", fontSize: 20, fontWeight: "bold", align: "left", color: "#e8e8f0" }),
    node("panel", { name: "Health track", x: 40, y: 660, w: 420, h: 22, fill: "#1a1a22", radius: 999 }),
    node("rect", { name: "Health fill", x: 40, y: 660, w: 300, h: 22, fill: "#34d399", radius: 999 }),
    node("text", { name: "Health label", x: 40, y: 620, w: 300, h: 26, text: "HP  300 / 420", fontSize: 16, fontWeight: "bold", align: "left", color: "#ffffff" }),
    node("button", { name: "Shop", x: 1020, y: 632, w: 220, h: 64, text: "SHOP", fontSize: 22, fontWeight: "bold", fill: "#ef2b3f", radius: 12 }),
  ],
  menu: () => [
    node("panel", { name: "Menu card", x: 390, y: 110, w: 500, h: 500, fill: "#0f0f15", radius: 24, stroke: "#ffffff", strokeWidth: 1 }),
    node("text", { name: "Title", x: 390, y: 150, w: 500, h: 64, text: "NEON HEIST", fontSize: 48, fontWeight: "bold", color: "#ffffff" }),
    node("text", { name: "Subtitle", x: 390, y: 214, w: 500, h: 28, text: "Season 4 · Night City", fontSize: 16, color: "#9aa0b4" }),
    node("button", { name: "Play", x: 470, y: 300, w: 340, h: 64, text: "PLAY", fontSize: 24, fontWeight: "bold", fill: "#ef2b3f", radius: 14 }),
    node("button", { name: "Shop", x: 470, y: 380, w: 340, h: 56, text: "SHOP", fontSize: 19, fontWeight: "bold", fill: "#1c1c26", radius: 14 }),
    node("button", { name: "Settings", x: 470, y: 452, w: 340, h: 56, text: "SETTINGS", fontSize: 19, fontWeight: "bold", fill: "#1c1c26", radius: 14 }),
    node("text", { name: "Version", x: 390, y: 560, w: 500, h: 24, text: "v1.4.0", fontSize: 13, color: "#666a7a" }),
  ],
  shop: () => [
    node("panel", { name: "Window", x: 140, y: 80, w: 1000, h: 560, fill: "#0d0d13", radius: 20, stroke: "#ffffff", strokeWidth: 1 }),
    node("text", { name: "Heading", x: 180, y: 112, w: 500, h: 44, text: "Item shop", fontSize: 30, fontWeight: "bold", align: "left", color: "#ffffff" }),
    node("text", { name: "Close", x: 1070, y: 116, w: 40, h: 36, text: "✕", fontSize: 24, color: "#9aa0b4" }),
    ...[0, 1, 2].flatMap((i) => [
      node("panel", { name: `Card ${i + 1}`, x: 180 + i * 310, y: 190, w: 280, h: 400, fill: "#15151d", radius: 16 }),
      node("rect", { name: `Art ${i + 1}`, x: 200 + i * 310, y: 210, w: 240, h: 190, fill: ["#2b3a67", "#5b2333", "#1f3b34"][i], radius: 12 }),
      node("text", { name: `Name ${i + 1}`, x: 200 + i * 310, y: 420, w: 240, h: 30, text: ["Void Blade", "Ember Coat", "Jade Mask"][i], fontSize: 20, fontWeight: "bold", align: "left", color: "#ffffff" }),
      node("text", { name: `Price ${i + 1}`, x: 200 + i * 310, y: 456, w: 240, h: 24, text: `${[1200, 2400, 800][i]} coins`, fontSize: 14, align: "left", color: "#ffd166" }),
      node("button", { name: `Buy ${i + 1}`, x: 200 + i * 310, y: 520, w: 240, h: 48, text: "BUY", fontSize: 16, fontWeight: "bold", fill: "#ef2b3f", radius: 10 }),
    ]),
  ],
  quest: () => [
    node("panel", { name: "Quest card", x: 40, y: 100, w: 380, h: 210, fill: "#0f0f15", radius: 16, stroke: "#ffffff", strokeWidth: 1 }),
    node("text", { name: "Header", x: 64, y: 120, w: 320, h: 26, text: "ACTIVE QUEST", fontSize: 13, fontWeight: "bold", align: "left", color: "#ef2b3f" }),
    node("text", { name: "Title", x: 64, y: 150, w: 330, h: 32, text: "The Broken Signal", fontSize: 22, fontWeight: "bold", align: "left", color: "#ffffff" }),
    node("text", { name: "Objective", x: 64, y: 188, w: 330, h: 44, text: "Reach the antenna on the east ridge", fontSize: 15, align: "left", color: "#aab0c4" }),
    node("panel", { name: "Track", x: 64, y: 252, w: 332, h: 8, fill: "#22222c", radius: 999 }),
    node("rect", { name: "Progress", x: 64, y: 252, w: 200, h: 8, fill: "#ef2b3f", radius: 999 }),
  ],
};

const KEY = "creatorz.designz.v1";

interface DesignzState {
  nodes: DesignNode[];
  selectedId: string | null;
  preset: string;
  add: (type: NodeType) => void;
  update: (id: string, patch: Partial<DesignNode>) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  reorder: (id: string, dir: -1 | 1) => void;
  select: (id: string | null) => void;
  loadPreset: (id: string) => void;
  load: () => void;
  reset: () => void;
}

export const useDesignz = create<DesignzState>((set, get) => ({
  nodes: PRESETS.hud(),
  selectedId: null,
  preset: "hud",
  add: (type) => {
    const n = node(type, { x: 160 + (get().nodes.length % 6) * 24, y: 160 + (get().nodes.length % 6) * 24 });
    set({ nodes: [...get().nodes, n], selectedId: n.id });
    save();
  },
  update: (id, patch) => {
    set({ nodes: get().nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
    save();
  },
  remove: (id) => {
    set({ nodes: get().nodes.filter((n) => n.id !== id), selectedId: get().selectedId === id ? null : get().selectedId });
    save();
  },
  duplicate: (id) => {
    const src = get().nodes.find((n) => n.id === id);
    if (!src) return;
    const copy = { ...src, id: uid(), x: src.x + 16, y: src.y + 16, name: `${src.name} copy` };
    set({ nodes: [...get().nodes, copy], selectedId: copy.id });
    save();
  },
  reorder: (id, dir) => {
    const nodes = [...get().nodes];
    const i = nodes.findIndex((n) => n.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= nodes.length) return;
    [nodes[i], nodes[j]] = [nodes[j], nodes[i]];
    set({ nodes });
    save();
  },
  select: (selectedId) => set({ selectedId }),
  loadPreset: (id) => {
    const make = PRESETS[id];
    if (!make) return;
    set({ nodes: make(), selectedId: null, preset: id });
    save();
  },
  load: () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as { nodes: DesignNode[]; preset?: string };
      if (Array.isArray(data.nodes)) set({ nodes: data.nodes, preset: data.preset ?? "hud" });
    } catch {
      /* corrupt local design, keep the sample */
    }
  },
  reset: () => {
    set({ nodes: PRESETS.hud(), selectedId: null, preset: "hud" });
    save();
  },
}));

let timer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ nodes: useDesignz.getState().nodes, preset: useDesignz.getState().preset }));
    } catch {
      /* quota */
    }
  }, 250);
}

export const DESIGN_PRESETS = Object.keys(PRESETS);
