import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Bone, Box, ChevronDown, ChevronRight, Copy, Eye, EyeOff, FlipHorizontal2, Lock, LockOpen, MoreHorizontal, Plus, Trash2, Pencil, Crosshair, Layers, Palette as PaletteIcon, Replace } from "lucide-react";
import type { Part } from "../core/types";
import { MATERIALS } from "../core/types";
import { voxColor, voxMat } from "../core/grid";
import { parseColor, toHex } from "../core/color";
import { modeOf, partBounds, uniqueName } from "../core/project";
import { deleteSelected } from "./meshEdit";
import type { ProjectDoc } from "../store/doc";
import { useEditor } from "../store/editor";
import { executeTool } from "../engine/exec";
import { cn, fmtInt } from "../lib/utils";
import { Button, IconButton, Input, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, SectionTitle, Segmented, Select, Tip } from "../components/ui";

const run = (doc: ProjectDoc, tool: string, args: Record<string, unknown>) =>
  executeTool(doc, tool, args, "user").then((r) => {
    if (r.isError) toast.error(r.text);
    return r;
  });

export function PartRow({ doc, part, depth }: { doc: ProjectDoc; part: Part; depth: number }) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(part.name);
  const children = doc.project.parts.filter((p) => p.parentId === part.id);
  const active = doc.activePartId === part.id;
  const animated = doc.project.animations.some((c) => c.tracks[part.id]?.length);
  const commitName = () => {
    setEditing(false);
    if (name.trim() && name !== part.name) void run(doc, "update_part", { part: part.id, name: name.trim() });
    else setName(part.name);
  };
  return (
    <>
      <div
        onClick={() => {
          doc.activePartId = part.id;
          doc.touch(false);
        }}
        onDoubleClick={() => {
          setName(part.name);
          setEditing(true);
        }}
        className={cn(
          "group flex h-8 items-center gap-1.5 rounded-lg pr-1 text-[12.5px] transition-colors",
          active ? "bg-white/[0.08] text-fg" : "text-fg-2 hover:bg-white/[0.04]",
        )}
        style={{ paddingLeft: 6 + depth * 14 }}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
          className={cn("grid size-4 place-items-center text-fg-4", !children.length && "invisible")}
        >
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </button>
        {part.parentId || children.length ? <Bone className={cn("size-3.5 shrink-0", active ? "text-fg" : "text-fg-3")} /> : <Box className={cn("size-3.5 shrink-0", active ? "text-fg" : "text-fg-3")} />}
        {editing ? (
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitName();
              if (e.key === "Escape") {
                setEditing(false);
                setName(part.name);
              }
            }}
            className="h-6 min-w-0 flex-1 rounded border border-accent/50 bg-bg px-1.5 text-[12px] text-fg outline-none"
          />
        ) : (
          <span className={cn("min-w-0 flex-1 truncate", !part.visible && "opacity-40")}>{part.name}</span>
        )}
        {animated && <span className="size-1.5 shrink-0 rounded-full bg-fg-3" title="Animated" />}
        <span className="shrink-0 font-mono text-[10.5px] text-fg-4 group-hover:hidden">{part.shapes?.length ? part.shapes.length : part.grid.size ? fmtInt(part.grid.size) : ""}</span>
        <div className="hidden items-center group-hover:flex">
          <IconButton
            size="xs"
            label={part.visible ? "Hide" : "Show"}
            onClick={(e) => {
              e.stopPropagation();
              void run(doc, "update_part", { part: part.id, visible: !part.visible });
            }}
          >
            {part.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
          </IconButton>
          <IconButton
            size="xs"
            label={part.locked ? "Unlock" : "Lock"}
            onClick={(e) => {
              e.stopPropagation();
              void run(doc, "update_part", { part: part.id, locked: !part.locked });
            }}
          >
            {part.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
          </IconButton>
          <Menu>
            <MenuTrigger asChild>
              <button onClick={(e) => e.stopPropagation()} className="grid size-6 place-items-center rounded-md text-fg-3 hover:bg-white/[0.07] hover:text-fg">
                <MoreHorizontal className="size-3.5" />
              </button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem icon={<Pencil className="size-3.5" />} onSelect={() => setEditing(true)}>
                Rename
              </MenuItem>
              <MenuItem icon={<Copy className="size-3.5" />} onSelect={() => void run(doc, "duplicate_part", { part: part.id, offset: [0, 0, 0] })}>
                Duplicate
              </MenuItem>
              <MenuItem icon={<FlipHorizontal2 className="size-3.5" />} onSelect={() => void run(doc, "duplicate_part", { part: part.id, mirror: "x" })}>
                Duplicate mirrored (X)
              </MenuItem>
              <MenuItem icon={<FlipHorizontal2 className="size-3.5" />} onSelect={() => void run(doc, "mirror", { part: part.id, axis: "x" })}>
                Symmetrize (+X → −X)
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Crosshair className="size-3.5" />} onSelect={() => void run(doc, "update_part", { part: part.id, pivot: "top" })}>
                Pivot → top
              </MenuItem>
              <MenuItem icon={<Crosshair className="size-3.5" />} onSelect={() => void run(doc, "update_part", { part: part.id, pivot: "center" })}>
                Pivot → center
              </MenuItem>
              <MenuItem icon={<Crosshair className="size-3.5" />} onSelect={() => void run(doc, "update_part", { part: part.id, pivot: "bottom" })}>
                Pivot → bottom
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 className="size-3.5" />} danger onSelect={() => void run(doc, "delete_part", { part: part.id })}>
                Delete part
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
      </div>
      {open && children.map((c) => <PartRow key={c.id} doc={doc} part={c} depth={depth + 1} />)}
    </>
  );
}

function Inspector({ doc }: { doc: ProjectDoc }) {
  const part = doc.activePart;
  if (!part) return null;
  const b = partBounds(part);
  const others = doc.project.parts.filter((p) => p.id !== part.id);
  const setPivot = (i: number, v: string) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return;
    const p = [...part.pivot];
    p[i] = n;
    void run(doc, "update_part", { part: part.id, pivot: p });
  };
  return (
    <div className="flex flex-col gap-3 border-t border-line p-3">
      <SectionTitle>Part · {part.name}</SectionTitle>
      <div className="grid grid-cols-[64px_1fr] items-center gap-x-2 gap-y-2 text-[12px]">
        <span className="text-fg-3">Parent</span>
        <Select value={part.parentId ?? ""} onChange={(e) => void run(doc, "update_part", { part: part.id, parent: e.target.value || null })} className="h-7 text-[12px]">
          <option value="">None (root)</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <span className="text-fg-3">Pivot</span>
        <div className="grid grid-cols-3 gap-1">
          {(["x", "y", "z"] as const).map((ax, i) => (
            <label key={ax} className="relative">
              <span className={cn("pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[10px]", i === 0 ? "text-[#ff5c6c]" : i === 1 ? "text-[#5ee08a]" : "text-[#5ba8ff]")}>{ax}</span>
              <Input key={`${part.id}-${part.pivot[i]}`} defaultValue={+part.pivot[i].toFixed(2)} onBlur={(e) => setPivot(i, e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="h-7 pl-5 pr-1 font-mono text-[11px]" />
            </label>
          ))}
        </div>
        <span className="text-fg-3">Bounds</span>
        <span className="font-mono text-[11px] text-fg-2">{b ? `${b.max[0] - b.min[0] + 1}×${b.max[1] - b.min[1] + 1}×${b.max[2] - b.min[2] + 1} · ${part.shapes?.length ? `${part.shapes.length} shapes` : `${fmtInt(part.grid.size)} vox`}` : "empty"}</span>
      </div>
    </div>
  );
}

function ScenePanel({ doc }: { doc: ProjectDoc }) {
  const roots = doc.project.parts.filter((p) => !p.parentId || !doc.project.parts.some((o) => o.id === p.parentId));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 pb-1.5 pt-3">
        <SectionTitle>Parts & rig</SectionTitle>
        <Tip content="New part">
          <button
            onClick={() => {
              const name = uniqueName(doc.project, "Part");
              void run(doc, "create_part", { name, parent: doc.activePart?.id }).then(() => doc.touch(false));
            }}
            className="grid size-6 place-items-center rounded-md text-fg-3 hover:bg-white/[0.07] hover:text-fg"
          >
            <Plus className="size-3.5" />
          </button>
        </Tip>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {roots.map((p) => (
          <PartRow key={p.id} doc={doc} part={p} depth={0} />
        ))}
      </div>
      {modeOf(doc.project) !== "pixel" && <ShapeList doc={doc} />}
      <Inspector doc={doc} />
    </div>
  );
}

/** Shapes of the active part (Low Poly / Normal): click to select and edit with the gizmo. */
function ShapeList({ doc }: { doc: ProjectDoc }) {
  const sel = useEditor((s) => s.selectedShape);
  const set = useEditor((s) => s.set);
  const part = doc.activePart;
  const shapes = part?.shapes ?? [];
  return (
    <div className="flex max-h-[38%] min-h-[96px] flex-col border-t border-line">
      <div className="flex items-center justify-between px-3 pb-1.5 pt-2.5">
        <SectionTitle>Shapes · {part?.name ?? "—"}</SectionTitle>
        <span className="font-mono text-[10.5px] text-fg-4">{shapes.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {shapes.length === 0 && <div className="px-2 py-2 text-[11.5px] leading-relaxed text-fg-4">No shape in this part. Ask the AI, or use Add in the toolbar.</div>}
        {shapes.map((sh) => {
          const on = sel?.shapeId === sh.id;
          return (
            <div key={sh.id} className={cn("group flex h-7 items-center gap-2 rounded-lg px-2 text-[12px] transition-colors", on ? "bg-white/[0.08] text-fg" : "text-fg-2 hover:bg-white/[0.04]")}>
              <button
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => {
                  set({ selectedShape: part ? { partId: part.id, shapeId: sh.id } : null, ...(useEditor.getState().tool === "orbit" ? { tool: "move" as const } : {}) });
                }}
              >
                <span className="size-3 shrink-0 rounded-[4px] border border-white/15" style={{ background: "#" + sh.mat.color.toString(16).padStart(6, "0") }} />
                <span className="min-w-0 flex-1 truncate">{sh.name ?? sh.kind}</span>
                <span className="shrink-0 font-mono text-[10px] text-fg-4">{sh.kind}</span>
              </button>
              <button
                onClick={() => {
                  set({ selectedShape: part ? { partId: part.id, shapeId: sh.id } : null });
                  deleteSelected(doc);
                }}
                className="grid size-5 place-items-center rounded text-fg-4 opacity-0 hover:text-err group-hover:opacity-100"
                aria-label="Delete shape"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Swatch({ c, active, onClick, title }: { c: number; active?: boolean; onClick: () => void; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title ?? toHex(c)}
      className={cn("aspect-square w-full rounded-md border transition-transform hover:scale-110", active ? "border-white ring-2 ring-accent/70" : "border-black/30")}
      style={{ background: toHex(c) }}
    />
  );
}

function PaintPanel({ doc }: { doc: ProjectDoc }) {
  const color = useEditor((s) => s.color);
  const material = useEditor((s) => s.material);
  const recent = useEditor((s) => s.recentColors);
  const pickColor = useEditor((s) => s.pickColor);
  const set = useEditor((s) => s.set);
  const [hex, setHex] = useState(toHex(color));
  const [replaceFrom, setReplaceFrom] = useState<number | null>(null);
  const sceneColors = useMemo(() => {
    const f = new Map<number, number>();
    for (const p of doc.project.parts) for (const v of p.grid.map.values()) f.set(voxColor(v), (f.get(voxColor(v)) ?? 0) + 1);
    return [...f.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.rev]);
  const usedMats = useMemo(() => {
    const s = new Set<number>();
    for (const p of doc.project.parts) for (const v of p.grid.map.values()) s.add(voxMat(v));
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.rev]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
      <div className="flex items-center gap-2.5">
        <label className="relative size-12 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-white/15 shadow-inner" style={{ background: toHex(color) }}>
          <input
            type="color"
            value={toHex(color)}
            onChange={(e) => {
              const c = parseColor(e.target.value);
              pickColor(c);
              setHex(toHex(c));
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            value={hex}
            onChange={(e) => setHex(e.target.value)}
            onBlur={() => {
              try {
                pickColor(parseColor(hex));
              } catch {
                setHex(toHex(color));
              }
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            className="h-7 font-mono text-[12px] uppercase"
          />
          <Select value={material} onChange={(e) => set({ material: Number(e.target.value) })} className="h-7 text-[12px]">
            {MATERIALS.map((m, i) => (
              <option key={m.id} value={i}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {recent.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <SectionTitle>Recent</SectionTitle>
          <div className="grid grid-cols-10 gap-1">
            {recent.map((c) => (
              <Swatch key={c} c={c} active={c === color} onClick={() => (pickColor(c), setHex(toHex(c)))} />
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <SectionTitle right={<span className="text-[10.5px] text-fg-4">{sceneColors.length} colors</span>}>In this asset</SectionTitle>
        {sceneColors.length ? (
          <div className="grid grid-cols-8 gap-1">
            {sceneColors.map(([c, n]) => (
              <Swatch key={c} c={c} active={replaceFrom === c} title={`${toHex(c)} · ${n} voxels. Click to pick and select for replace.`} onClick={() => (pickColor(c), setHex(toHex(c)), setReplaceFrom(c))} />
            ))}
          </div>
        ) : (
          <div className="text-[11.5px] text-fg-4">No voxels yet.</div>
        )}
        {replaceFrom !== null && replaceFrom !== color && (
          <Button
            size="xs"
            variant="subtle"
            icon={<Replace className="size-3" />}
            className="self-start"
            onClick={() => void run(doc, "recolor", { part: "*", from: toHex(replaceFrom), to: toHex(color), tolerance: 0 }).then(() => setReplaceFrom(color))}
          >
            Replace <span className="inline-block size-2.5 rounded-sm" style={{ background: toHex(replaceFrom) }} /> → <span className="inline-block size-2.5 rounded-sm" style={{ background: toHex(color) }} /> everywhere
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <SectionTitle>Palette</SectionTitle>
        <div className="grid grid-cols-10 gap-1">
          {doc.project.palette.map((c, i) => (
            <Swatch key={i + "-" + c} c={c} active={c === color} onClick={() => (pickColor(c), setHex(toHex(c)))} />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <SectionTitle>Materials</SectionTitle>
        <div className="grid grid-cols-2 gap-1">
          {MATERIALS.map((m, i) => (
            <button
              key={m.id}
              onClick={() => set({ material: i })}
              title={m.description}
              className={cn(
                "flex h-7 items-center gap-2 rounded-lg border px-2 text-[11.5px] transition-colors",
                material === i ? "border-accent/50 bg-accent/10 text-fg" : "border-line text-fg-2 hover:border-line-2",
              )}
            >
              <span
                className="size-3 rounded-sm"
                style={{
                  background: m.emissive ? "#ffb224" : m.metalness > 0.5 ? "linear-gradient(135deg,#eee,#777)" : m.opacity < 1 ? "rgba(140,200,255,0.4)" : "#8a8a93",
                  boxShadow: m.emissive ? "0 0 8px #ffb224" : undefined,
                }}
              />
              {m.label}
              {usedMats.has(i) && <span className="ml-auto size-1.5 rounded-full bg-fg-3" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LeftPanel({ doc }: { doc: ProjectDoc }) {
  const [tab, setTab] = useState<"scene" | "paint">("scene");
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-2.5">
        <Segmented
          className="w-full [&>button]:flex-1"
          value={tab}
          onChange={setTab}
          options={[
            { value: "scene", label: "Scene", icon: <Layers className="size-3.5" /> },
            { value: "paint", label: "Paint", icon: <PaletteIcon className="size-3.5" /> },
          ]}
        />
      </div>
      {tab === "scene" ? <ScenePanel doc={doc} /> : <PaintPanel doc={doc} />}
    </div>
  );
}
