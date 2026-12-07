import { Check, Info } from "lucide-react";
import type { AssetMode } from "../core/types";
import { cn } from "../lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./ui";

export interface ModeInfo {
  id: AssetMode;
  label: string;
  status: "" | "Beta";
  tagline: string;
  how: string;
  bestFor: string;
  exports: string;
  limits?: string;
}

export const MODES: ModeInfo[] = [
  {
    id: "pixel",
    label: "Pixel",
    status: "",
    tagline: "Voxel art, built block by block",
    how: "The AI places every voxel with shapes, blueprints and pixel-art layers, paints them, then rigs and animates the parts.",
    bestFor: "Roblox-style avatars, pets, items, buildings, MagicaVoxel art.",
    exports: "Roblox rig + animations (.rbxmx), Roblox Parts, Lua builder, GLB/glTF, OBJ, STL, PLY, MagicaVoxel .vox, PNG.",
  },
  {
    id: "lowpoly",
    label: "Low Poly",
    status: "",
    tagline: "Clean faceted meshes, few triangles",
    how: "The AI models real 3D meshes from tapered cylinders, icospheres, cones, extruded outlines, lathes and custom polygons, with flat shading and a tight palette.",
    bestFor: "Game-ready props, weapons, characters, creatures, nature and environment kits.",
    exports: "GLB / glTF with hierarchy and animations (Roblox 3D Importer, Blender, Unity, Godot), OBJ + MTL, STL, PLY, PNG.",
  },
  {
    id: "normal",
    label: "Normal",
    status: "Beta",
    tagline: "Smooth 3D with PBR materials",
    how: "Smooth-shaded meshes with high segment counts, bevels, lathes and extrusions, and physically based materials (roughness, metalness, glow, transparency).",
    bestFor: "Hard-surface props, weapons, vehicles, furniture, stylized characters.",
    exports: "GLB / glTF with hierarchy and animations, OBJ + MTL, STL, PLY, PNG.",
    limits: "Beta: the AI assembles parametric shapes, it does not sculpt. Organic detail (realistic faces, fur, cloth folds) stays simplified, and results vary more than in Pixel or Low Poly.",
  },
];

export const modeInfo = (m: AssetMode) => MODES.find((x) => x.id === m)!;

/** Small emblem of each mode: voxel tiles, a faceted gem, a sphere. */
export function ModeGlyph({ mode, size = 28 }: { mode: AssetMode; size?: number; animate?: boolean }) {
  if (mode === "pixel")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        {[0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => <rect key={`${x}${y}`} x={3 + x * 6.2} y={3 + y * 6.2} width={5.4} height={5.4} rx={0.8} opacity={(x + y) % 2 ? 0.55 : 1} />))}
      </svg>
    );
  if (mode === "lowpoly")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2 12 11 3 8.5Z" />
        <path d="M12 2 21 8.5 12 11Z" opacity=".75" />
        <path d="M3 8.5 12 11 6.5 20Z" opacity=".6" />
        <path d="M21 8.5 17.5 20 12 11Z" opacity=".4" />
        <path d="M6.5 20 12 11 17.5 20Z" opacity=".5" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}

export function StatusBadge({ status, className }: { status: ModeInfo["status"]; className?: string }) {
  if (!status) return null;
  return <span className={cn("inline-flex h-[17px] items-center rounded-[4px] bg-warn/14 px-1.5 text-[10px] font-medium text-warn", className)}>{status}</span>;
}

/** Everything about the three modes (opened from the info dot). */
export function ModeDetails({ current, onPick }: { current?: AssetMode; onPick?: (m: AssetMode) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          disabled={!onPick}
          onClick={() => onPick?.(m.id)}
          className={cn(
            "flex gap-3 rounded-xl p-3 text-left transition-colors",
            current === m.id ? "bg-white/[0.06]" : "enabled:hover:bg-white/[0.04]",
          )}
        >
          <span className="mt-0.5 shrink-0">
            <ModeGlyph mode={m.id} size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-fg">{m.label}</span>
              <StatusBadge status={m.status} />
              {current === m.id && <Check className="ml-auto size-3.5 text-fg" />}
            </span>
            <span className="mt-0.5 block text-[11.5px] font-medium text-fg-2">{m.tagline}</span>
            <span className="mt-1.5 block text-[11.5px] leading-relaxed text-fg-3">{m.how}</span>
            <span className="mt-1.5 block text-[11px] leading-relaxed text-fg-3">
              <span className="font-medium text-fg-2">Best for · </span>
              {m.bestFor}
            </span>
            <span className="mt-1 block text-[11px] leading-relaxed text-fg-3">
              <span className="font-medium text-fg-2">Exports · </span>
              {m.exports}
            </span>
            {m.limits && <span className="mt-1.5 block rounded-lg bg-warn/[0.08] px-2 py-1.5 text-[11px] leading-relaxed text-warn/90">{m.limits}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function ModeInfoDot({ current, onPick, side = "top" }: { current?: AssetMode; onPick?: (m: AssetMode) => void; side?: "top" | "bottom" }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="group relative grid size-6 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-white/[0.08] hover:text-fg" aria-label="About the modes">
          <Info className="relative size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} align="start" className="w-[420px] p-3">
        <div className="mb-2 px-1">
          <div className="text-[13px] font-medium text-fg">Build modes</div>
          <div className="text-[11.5px] text-fg-3">Set per asset when it is created. Rigging, animation and every studio work in all of them.</div>
        </div>
        <ModeDetails current={current} onPick={onPick} />
      </PopoverContent>
    </Popover>
  );
}

/** Pixel / Low Poly / Normal (Beta) switch with the info button. */
export function ModePicker({ value, onChange, compact }: { value: AssetMode; onChange: (m: AssetMode) => void; compact?: boolean }) {
  return (
    <div className="flex items-center gap-1">
      <div className="inline-flex items-center gap-0.5">
        {MODES.map((m) => (
          <button key={m.id} type="button" onClick={() => onChange(m.id)} title={m.label} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors", value === m.id ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:text-fg")}>
            <ModeGlyph mode={m.id} size={13} />
            {!compact && m.label}
            {m.status === "Beta" && !compact && <span className="text-[10px] text-warn">Beta</span>}
          </button>
        ))}
      </div>
      <ModeInfoDot current={value} onPick={onChange} />
    </div>
  );
}
