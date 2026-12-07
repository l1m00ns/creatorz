import { Bone, Brush, Eraser, FlipHorizontal2, Focus, Grid3x3, MousePointer2, Pipette, Plus, Redo2, Undo2, Download, Eye, Square, LoaderCircle, RotateCcw, Clapperboard, BoxSelect, PaintBucket, Circle, Move3d, Rotate3d, Scale3d, Shapes, Copy, Trash2, Magnet } from "lucide-react";
import { modeOf, projectBounds as projectBoundsOf, studioOf } from "../core/project";
import { modelTriangles } from "../core/modelData";
import { PRIMITIVES, addPrimitive, deleteSelected, duplicateSelected } from "./meshEdit";
import type { ProjectDoc } from "../store/doc";
import { useEditor, BRUSH_SIZES, type EditTool } from "../store/editor";
import { IconButton, Menu, MenuContent, MenuItem, MenuTrigger, Button, Popover, PopoverContent, PopoverTrigger, Kbd } from "../components/ui";
import { cn } from "../lib/utils";
import { cancelGeneration, revertGeneration } from "../agent/runner";
import { fmtDuration, fmtInt } from "../lib/utils";
import { voxelCount } from "../core/project";
import { useEffect, useState } from "react";

const TOOLS: { id: EditTool; label: string; icon: typeof Brush; key: string }[] = [
  { id: "orbit", label: "Orbit / select", icon: MousePointer2, key: "V" },
  { id: "place", label: "Add voxels", icon: Plus, key: "B" },
  { id: "erase", label: "Erase voxels", icon: Eraser, key: "E" },
  { id: "paint", label: "Paint voxels", icon: Brush, key: "P" },
  { id: "box", label: "Box: drag to fill a block · Alt erases · Shift paints", icon: BoxSelect, key: "R" },
  { id: "fill", label: "Fill: recolor connected voxels of the same color", icon: PaintBucket, key: "L" },
  { id: "pick", label: "Pick color", icon: Pipette, key: "I" },
];

const MESH_TOOLS: { id: EditTool; label: string; icon: typeof Brush; key: string }[] = [
  { id: "orbit", label: "Select / orbit", icon: MousePointer2, key: "V" },
  { id: "move", label: "Move the selected shape", icon: Move3d, key: "G" },
  { id: "rotate", label: "Rotate the selected shape", icon: Rotate3d, key: "R" },
  { id: "scale", label: "Scale the selected shape", icon: Scale3d, key: "S" },
  { id: "paint", label: "Paint: click a shape to give it the current color", icon: Brush, key: "P" },
  { id: "pick", label: "Pick a shape's color", icon: Pipette, key: "I" },
];

const POSE_TOOLS: { id: EditTool; label: string; icon: typeof Brush; key: string }[] = [
  { id: "orbit", label: "Select / orbit", icon: MousePointer2, key: "V" },
  { id: "rotate", label: "Rotate the selected bone, keys it at the playhead", icon: Rotate3d, key: "R" },
  { id: "move", label: "Move the selected bone, keys it at the playhead", icon: Move3d, key: "G" },
];

/** Add primitives, duplicate, delete and snapping for mesh shapes. */
function MeshActions({ doc }: { doc: ProjectDoc }) {
  const sel = useEditor((s) => s.selectedShape);
  const snap = useEditor((s) => s.snap);
  const set = useEditor((s) => s.set);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button className="flex h-8 items-center gap-1.5 rounded-[9px] px-2 text-[11.5px] font-medium text-fg-2 transition-colors hover:bg-white/[0.07] hover:text-fg" aria-label="Add a shape">
            <Shapes className="size-4" /> Add
          </button>
        </MenuTrigger>
        <MenuContent align="center" className="min-w-[160px]">
          {PRIMITIVES.map((p) => (
            <MenuItem key={p.kind} onSelect={() => addPrimitive(doc, p.kind)}>
              {p.label}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <IconButton label="Duplicate shape" shortcut="Ctrl+D" side="bottom" disabled={!sel} onClick={() => duplicateSelected(doc)}>
        <Copy className="size-4" />
      </IconButton>
      <IconButton label="Delete shape" shortcut="Del" side="bottom" disabled={!sel} onClick={() => deleteSelected(doc)}>
        <Trash2 className="size-4" />
      </IconButton>
      <IconButton label={snap ? "Snapping on (0.5 · 15° · 0.1)" : "Snapping off"} side="bottom" active={snap} onClick={() => set({ snap: !snap })}>
        <Magnet className="size-4" />
      </IconButton>
    </>
  );
}

/** Brush size and shape for place / erase / paint ([ and ] change the size). */
function BrushPicker() {
  const tool = useEditor((s) => s.tool);
  const size = useEditor((s) => s.brushSize);
  const shape = useEditor((s) => s.brushShape);
  const set = useEditor((s) => s.set);
  if (tool !== "place" && tool !== "erase" && tool !== "paint") return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="flex h-8 items-center gap-1.5 rounded-[9px] px-2 text-[11.5px] font-medium text-fg-2 transition-colors hover:bg-white/[0.07] hover:text-fg" aria-label="Brush size">
          {shape === "sphere" ? <Circle className="size-3.5" /> : <Square className="size-3.5" />}
          <span className="font-mono tabular-nums">{size}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="center" className="w-[220px] p-3">
        <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-fg-3">
          Brush size
          <span className="flex items-center gap-1">
            <Kbd>[</Kbd>
            <Kbd>]</Kbd>
          </span>
        </div>
        <div className="flex gap-1">
          {BRUSH_SIZES.map((n) => (
            <button key={n} onClick={() => set({ brushSize: n })} className={cn("h-8 flex-1 rounded-lg font-mono text-[12px] transition-colors", size === n ? "bg-white text-black" : "bg-white/[0.05] text-fg-2 hover:bg-white/[0.1]")}>
              {n}
            </button>
          ))}
        </div>
        <div className="mb-2 mt-3 text-[11px] font-medium text-fg-3">Shape</div>
        <div className="flex gap-1">
          {(["cube", "sphere"] as const).map((sh) => (
            <button key={sh} onClick={() => set({ brushShape: sh })} className={cn("flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[12px] capitalize transition-colors", shape === sh ? "bg-white text-black" : "bg-white/[0.05] text-fg-2 hover:bg-white/[0.1]")}>
              {sh === "cube" ? <Square className="size-3.5" /> : <Circle className="size-3.5" />}
              {sh}
            </button>
          ))}
        </div>
        <div className="mt-3 text-[10.5px] leading-snug text-fg-4">With a brush bigger than 1, erase and paint reach every unlocked part.</div>
      </PopoverContent>
    </Popover>
  );
}

export function Toolbar({ doc }: { doc: ProjectDoc }) {
  const tool = useEditor((s) => s.tool);
  const mirrorX = useEditor((s) => s.mirrorX);
  const showGrid = useEditor((s) => s.showGrid);
  const timelineOpen = useEditor((s) => s.timelineOpen);
  const set = useEditor((s) => s.set);
  const color = useEditor((s) => s.color);
  const showSkeleton = useEditor((s) => s.showSkeleton);
  const meshMode = modeOf(doc.project) !== "pixel";
  const posing = studioOf(doc.project) === "animatorz";
  return (
    <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-lg border border-line-2 p-1">
      {(posing ? POSE_TOOLS : meshMode ? MESH_TOOLS : TOOLS).map((t) => (
        <IconButton key={t.id} label={t.label} shortcut={t.key} side="bottom" active={tool === t.id} onClick={() => set({ tool: t.id })}>
          <t.icon className="size-4" />
        </IconButton>
      ))}
      {posing ? (
        <IconButton label="Show bones" shortcut="B" side="bottom" active={showSkeleton} onClick={() => set({ showSkeleton: !showSkeleton })}>
          <Bone className="size-4" />
        </IconButton>
      ) : (
        <>
          {meshMode ? (
            <>
              <div className="mx-1 h-5 w-px bg-line-2" />
              <MeshActions doc={doc} />
            </>
          ) : (
            <BrushPicker />
          )}
          <div className="mx-1 h-5 w-px bg-line-2" />
          <div className="mx-0.5 size-5 rounded-md border border-white/20" style={{ background: "#" + color.toString(16).padStart(6, "0") }} title="Current color" />
          {!meshMode && (
            <IconButton label="Mirror X editing" shortcut="M" side="bottom" active={mirrorX} onClick={() => set({ mirrorX: !mirrorX })}>
              <FlipHorizontal2 className="size-4" />
            </IconButton>
          )}
        </>
      )}
      <div className="mx-1 h-5 w-px bg-line-2" />
      <IconButton label="Undo" shortcut="Ctrl+Z" side="bottom" disabled={!doc.canUndo} onClick={() => doc.undo()}>
        <Undo2 className="size-4" />
      </IconButton>
      <IconButton label="Redo" shortcut="Ctrl+Y" side="bottom" disabled={!doc.canRedo} onClick={() => doc.redo()}>
        <Redo2 className="size-4" />
      </IconButton>
      <div className="mx-1 h-5 w-px bg-line-2" />
      <Menu>
        <MenuTrigger asChild>
          <button className="grid size-8 place-items-center rounded-lg text-fg-2 hover:bg-white/[0.07] hover:text-fg" aria-label="Views">
            <Eye className="size-4" />
          </button>
        </MenuTrigger>
        <MenuContent align="center" className="min-w-[170px]">
          {[
            ["iso", "Isometric"],
            ["front", "Front"],
            ["back", "Back"],
            ["left", "Left"],
            ["right", "Right"],
            ["top", "Top"],
          ].map(([v, l]) => (
            <MenuItem key={v} onSelect={() => doc.requestCamera({ view: v, frame: true })}>
              {l}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <IconButton label="Frame asset" shortcut="F" side="bottom" onClick={() => doc.requestCamera({ frame: true })}>
        <Focus className="size-4" />
      </IconButton>
      <IconButton label="Grid" side="bottom" active={showGrid} onClick={() => set({ showGrid: !showGrid })}>
        <Grid3x3 className="size-4" />
      </IconButton>
      {!posing && (
        <IconButton label="Timeline" side="bottom" active={timelineOpen} onClick={() => set({ timelineOpen: !timelineOpen, timelinePinned: !timelineOpen })}>
          <Clapperboard className="size-4" />
        </IconButton>
      )}
      <div className="mx-1 h-5 w-px bg-line-2" />
      <Button size="sm" variant="white" icon={<Download className="size-3.5" />} onClick={() => set({ exportOpen: true })} className="ml-0.5">
        Export
      </Button>
    </div>
  );
}

export function GenerationStatus({ doc }: { doc: ProjectDoc }) {
  const [, force] = useState(0);
  const g = doc.gen;
  const running = g.status === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!running) return null;
  const elapsed = Date.now() - (g.startedAt ?? Date.now());
  return (
    <div className="glass pointer-events-auto w-[340px] overflow-hidden rounded-lg border border-line-2">
      <div className="flex items-center gap-2.5 px-3 py-2">
        <LoaderCircle className="size-4 shrink-0 animate-spin text-fg-3" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12px] font-medium text-fg">
            <span className="capitalize">{g.phase ?? "working"}</span>
            <span className="text-[11px] font-normal text-fg-3">· {g.toolCalls} actions · {fmtDuration(elapsed)}</span>
          </div>
          <div className="truncate text-[11.5px] text-fg-2">{g.message ?? "Working"}</div>
        </div>
        <IconButton label="Stop generation" size="sm" onClick={() => void cancelGeneration(doc)}>
          <Square className="size-3.5 fill-current" />
        </IconButton>
      </div>
      <div className="h-px w-full bg-white/[0.05]">
        <div className="h-full bg-fg-2 transition-[width] duration-700" style={{ width: `${Math.max(4, g.progress ?? 4)}%` }} />
      </div>
    </div>
  );
}

export function RevertChip({ doc }: { doc: ProjectDoc }) {
  const g = doc.gen;
  if (g.status !== "done" || g.checkpoint === undefined || doc.undoStack.length <= g.checkpoint) return null;
  if (Date.now() - (g.endedAt ?? 0) > 120_000) return null;
  return (
    <button
      onClick={() => revertGeneration(doc)}
      className="glass pointer-events-auto inline-flex h-7 items-center gap-1.5 rounded-lg border border-line-2 px-2.5 text-[11.5px] text-fg-2 transition-colors hover:text-fg"
    >
      <RotateCcw className="size-3" /> Revert generation
    </button>
  );
}

export function StatsBar({ doc }: { doc: ProjectDoc }) {
  const hover = useEditor((s) => s.hover);
  const tool = useEditor((s) => s.tool);
  const b = projectBoundsOf(doc.project);
  const size = b ? `${b.max[0] - b.min[0] + 1}×${b.max[1] - b.min[1] + 1}×${b.max[2] - b.min[2] + 1}` : "—";
  const meshMode = modeOf(doc.project) !== "pixel";
  const shapes = doc.project.parts.reduce((n, p) => n + (p.shapes?.length ?? 0), 0);
  return (
    <div className="glass pointer-events-auto flex items-center gap-3 rounded-lg border border-line px-2.5 py-1 font-mono text-[11px] text-fg-3">
      <span>
        {doc.project.model ? (
          <>
            <span className="text-fg-2">{fmtInt(modelTriangles(doc.project.model))}</span> tris
          </>
        ) : meshMode ? (
          <>
            <span className="text-fg-2">{fmtInt(shapes)}</span> shapes
          </>
        ) : (
          <>
            <span className="text-fg-2">{fmtInt(voxelCount(doc.project))}</span> voxels
          </>
        )}
      </span>
      <span>
        <span className="text-fg-2">{doc.project.parts.length}</span> parts
      </span>
      <span>
        <span className="text-fg-2">{size}</span>
      </span>
      {tool !== "orbit" && hover && (
        <span className="text-accent-2">
          {hover[0]}, {hover[1]}, {hover[2]}
        </span>
      )}
    </div>
  );
}
