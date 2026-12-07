import { create } from "zustand";
import { DEFAULT_PALETTE } from "../core/color";

export type EditTool = "orbit" | "place" | "erase" | "paint" | "box" | "fill" | "pick" | "move" | "rotate" | "scale";
export type BrushShape = "cube" | "sphere";
export const BRUSH_SIZES = [1, 2, 3, 5, 7] as const;

interface EditorState {
  tool: EditTool;
  color: number;
  material: number;
  mirrorX: boolean;
  /** Brush edge length in voxels (place / erase / paint) */
  brushSize: number;
  brushShape: BrushShape;
  /** Selected mesh shape (Low Poly / Normal modes) */
  selectedShape: { partId: string; shapeId: string } | null;
  /** Snap gizmo moves to 0.5, rotations to 15° and scale to 0.1 */
  snap: boolean;
  wireframe: boolean;
  /** Bones drawn over the model in Animatorz */
  showSkeleton: boolean;
  showGrid: boolean;
  timelineOpen: boolean;
  leftPanel: boolean;
  rightPanel: boolean;
  /** Hide every panel to give the whole window to the 3D canvas */
  focus: boolean;
  /** Show the full timeline even when the asset has no animation yet */
  timelinePinned: boolean;
  aiWidth: number;
  exportOpen: boolean;
  hover: [number, number, number] | null;
  recentColors: number[];
  set: (p: Partial<EditorState>) => void;
  pickColor: (c: number, mat?: number) => void;
}

function savedWidth() {
  try {
    const w = Number(localStorage.getItem("creatorz.aiWidth"));
    return w >= 320 && w <= 620 ? w : 372;
  } catch {
    return 372;
  }
}

export const useEditor = create<EditorState>((set, get) => ({
  tool: "orbit",
  color: DEFAULT_PALETTE[12],
  material: 0,
  mirrorX: false,
  brushSize: 1,
  brushShape: "cube",
  selectedShape: null,
  snap: true,
  wireframe: false,
  showSkeleton: true,
  showGrid: true,
  timelineOpen: true,
  leftPanel: true,
  rightPanel: true,
  focus: false,
  timelinePinned: false,
  aiWidth: savedWidth(),
  exportOpen: false,
  hover: null,
  recentColors: [],
  set: (p) => set(p),
  pickColor: (c, mat) => {
    const recent = [c, ...get().recentColors.filter((x) => x !== c)].slice(0, 10);
    set({ color: c, recentColors: recent, ...(mat !== undefined ? { material: mat } : {}) });
  },
}));
