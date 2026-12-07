import { useEffect, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { Dices, Download, Pause, Play, Plus, Repeat, SkipBack, Trash2, X } from "lucide-react";
import { invalidate } from "@react-three/fiber";
import type { EffectDef, EffectLayer, MeshFxLayer, ParticleLayer, Sprite, Vec3, VfxPattern } from "../core/types";
import { safeFileName } from "../core/export";
import { uid } from "../core/project";
import type { ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { executeTool } from "../engine/exec";
import { joinPath, writeExport } from "../engine/exporter";
import { SPRITES, effectEnd, effectParticleTotal, renderSpritesheet } from "../engine/vfx";
import { base64ToBytes } from "../core/png";
import { ipc, isTauri } from "../lib/ipc";
import { cn } from "../lib/utils";
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, Tip } from "../components/ui";
import { CurveField, NumField, PanelSection, RampField, RangeField, SelectField } from "../components/Fields";


function edit(doc: ProjectDoc, def: EffectDef, fn: (d: EffectDef) => void) {
  doc.transact("Edit effect", () => {
    doc.markStruct();
    fn(def);
  });
}

function Vec({ label, value, onChange, step = 0.1 }: { label: string; value: Vec3 | undefined; onChange: (v: Vec3) => void; step?: number }) {
  const v = value ?? [0, 0, 0];
  return (
    <div className="flex items-center gap-1">
      <span className="w-[52px] shrink-0 text-[11px] text-fg-3">{label}</span>
      {[0, 1, 2].map((i) => (
        <NumField key={i} value={v[i]} step={step} className="flex-1" onChange={(n) => onChange(v.map((x, k) => (k === i ? n : x)) as Vec3)} />
      ))}
    </div>
  );
}

function ParticleInspector({ l, set }: { l: ParticleLayer; set: (p: Partial<ParticleLayer>) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <SelectField label="Sprite" value={l.sprite ?? "soft"} options={SPRITES} onChange={(sprite: Sprite) => set({ sprite })} />
      <SelectField label="Blend" value={l.blend ?? "add"} options={[{ value: "add", label: "Light (add)" }, { value: "alpha", label: "Solid (alpha)" }]} onChange={(blend) => set({ blend: blend as "add" | "alpha" })} />
      <RampField label="Color" value={l.color} onChange={(color) => set({ color })} />
      <CurveField label="Size" value={l.size} fallback={1} step={0.05} min={0} onChange={(size) => set({ size })} />
      <CurveField label="Opacity" value={l.opacity} fallback={1} step={0.01} min={0} max={1} onChange={(opacity) => set({ opacity })} />
      <NumField label="Glow" value={l.intensity ?? 1} step={0.05} min={0} max={10} onChange={(intensity) => set({ intensity })} />
      <SelectField label="Color by" value={l.colorBy ?? (l.sprite === "fire" ? "density" : "life")} options={[{ value: "life", label: "Age" }, { value: "density", label: "Thickness" }]} onChange={(colorBy) => set({ colorBy: colorBy as "life" | "density" })} />
      <div className="grid grid-cols-2 gap-1">
        <NumField label="Dissolve" value={l.dissolve ?? 0} step={0.01} min={0} max={1} onChange={(dissolve) => set({ dissolve })} />
        <NumField label="Lit" value={l.lit ?? 0} step={0.01} min={0} max={1} onChange={(lit) => set({ lit })} />
        <NumField label="Size var" value={l.sizeVar ?? 0} step={0.01} min={0} max={1} onChange={(sizeVar) => set({ sizeVar })} />
        <NumField label="Bounce" value={l.bounce} placeholder="off" step={0.01} min={0} max={1} onChange={(bounce) => set({ bounce })} />
      </div>
      <div className="my-1 h-px bg-line" />
      <div className="grid grid-cols-2 gap-1">
        <NumField label="Burst" value={l.burst ?? 0} step={1} min={0} max={4000} onChange={(burst) => set({ burst })} />
        <NumField label="Rate" value={l.rate ?? 0} step={1} min={0} max={4000} unit="/s" onChange={(rate) => set({ rate })} />
        <NumField label="Start" value={l.start ?? 0} step={0.01} min={0} unit="s" onChange={(start) => set({ start })} />
        <NumField label="Emit" value={l.emit} placeholder="all" step={0.01} min={0} unit="s" onChange={(emit) => set({ emit })} />
      </div>
      <RangeField label="Life" value={l.life ?? [0.6, 1.2]} step={0.01} min={0.01} unit="s" onChange={(life) => set({ life })} />
      <div className="my-1 h-px bg-line" />
      <SelectField label="Emitter" value={l.shape ?? "point"} options={["point", "sphere", "ring", "disc", "box", "cone"] as const} onChange={(shape) => set({ shape })} />
      {(l.shape ?? "point") !== "point" && <NumField label="Radius" value={typeof l.radius === "number" ? l.radius : 0} step={0.05} min={0} onChange={(radius) => set({ radius })} />}
      <RangeField label="Speed" value={l.speed ?? [1, 3]} step={0.1} min={0} onChange={(speed) => set({ speed })} />
      <Vec label="Direction" value={l.direction} onChange={(direction) => set({ direction })} />
      <NumField label="Spread" value={l.spread ?? (l.direction ? 25 : 180)} step={1} min={0} max={180} unit="°" onChange={(spread) => set({ spread })} />
      <div className="grid grid-cols-2 gap-1">
        <NumField label="Gravity" value={l.gravity ?? 0} step={0.1} onChange={(gravity) => set({ gravity })} />
        <NumField label="Drag" value={l.drag ?? 0} step={0.05} min={0} onChange={(drag) => set({ drag })} />
        <NumField label="Swirl" value={l.turbulence ?? 0} step={0.05} min={0} onChange={(turbulence) => set({ turbulence })} />
        <NumField label="Stretch" value={l.stretch ?? 0} step={0.05} min={0} onChange={(stretch) => set({ stretch })} />
      </div>
      <RangeField label="Spin" value={l.spin ?? [0, 0]} step={5} unit="°/s" onChange={(spin) => set({ spin })} />
    </div>
  );
}

type AnyLayer = Exclude<EffectLayer, ParticleLayer>;

function SurfaceFields({ l, set }: { l: AnyLayer; set: (p: Record<string, unknown>) => void }) {
  return (
    <>
      <SelectField label="Pattern" value={l.pattern ?? "solid"} options={["solid", "noise", "streaks", "flame", "energy", "cells", "rings", "swirl"] as VfxPattern[]} onChange={(pattern) => set({ pattern })} />
      <div className="grid grid-cols-2 gap-1">
        <NumField label="Tile u" value={l.tile?.[0] ?? 3} step={0.1} min={0} onChange={(u) => set({ tile: [u, l.tile?.[1] ?? 2] })} />
        <NumField label="Tile v" value={l.tile?.[1] ?? 2} step={0.1} min={0} onChange={(v) => set({ tile: [l.tile?.[0] ?? 3, v] })} />
        <NumField label="Scroll u" value={l.scroll?.[0] ?? 0} step={0.05} onChange={(u) => set({ scroll: [u, l.scroll?.[1] ?? 0] })} />
        <NumField label="Scroll v" value={l.scroll?.[1] ?? 0} step={0.05} onChange={(v) => set({ scroll: [l.scroll?.[0] ?? 0, v] })} />
        <NumField label="Fresnel" value={l.fresnel ?? 0} step={0.1} min={-6} max={6} onChange={(fresnel) => set({ fresnel })} />
        <NumField label="Edge" value={l.edge ?? 0} step={0.01} min={0} max={1} onChange={(edge) => set({ edge })} />
      </div>
      <CurveField label="Dissolve" value={l.dissolve} fallback={0} step={0.01} min={0} max={1} onChange={(dissolve) => set({ dissolve })} />
    </>
  );
}

function MeshInspector({ l, set }: { l: AnyLayer; set: (p: Record<string, unknown>) => void }) {
  const t = l.type;
  const any = l as Record<string, any>;
  return (
    <div className="flex flex-col gap-1">
      <RampField label="Color" value={l.color} onChange={(color) => set({ color })} />
      <div className="grid grid-cols-2 gap-1">
        <NumField label="Start" value={l.start ?? 0} step={0.01} min={0} unit="s" onChange={(start) => set({ start })} />
        <NumField label="Length" value={l.length} placeholder="all" step={0.01} min={0.01} unit="s" onChange={(length) => set({ length })} />
      </div>
      <NumField label="Glow" value={l.intensity ?? 1.5} step={0.05} min={0} max={10} onChange={(intensity) => set({ intensity })} />
      <CurveField label="Opacity" value={l.opacity} fallback={1} step={0.01} min={0} max={1} onChange={(opacity) => set({ opacity })} />
      <SelectField label="Blend" value={l.blend ?? "add"} options={[{ value: "add", label: "Light (add)" }, { value: "alpha", label: "Solid (alpha)" }]} onChange={(blend) => set({ blend })} />
      {t === "mesh" && <SelectField label="Shape" value={any.shape ?? "tube"} options={["ring", "tube", "cone", "dome", "sphere", "tornado", "disc", "spike", "crown", "lathe", "custom"]} onChange={(shape) => set({ shape })} />}
      {(t === "mesh" || t === "decal") && <NumField label="Radius" value={typeof any.radius === "number" ? any.radius : 4} step={0.1} min={0.05} onChange={(radius) => set({ radius })} />}
      {t === "mesh" && (
        <div className="grid grid-cols-2 gap-1">
          <NumField label="Height" value={any.height ?? 8} step={0.1} min={0} onChange={(height) => set({ height })} />
          <NumField label="Twist" value={any.twist ?? 0} step={0.05} onChange={(twist) => set({ twist })} />
          <NumField label="Wobble" value={any.wobble ?? 0} step={0.05} min={0} onChange={(wobble) => set({ wobble })} />
          <NumField label="Soft ends" value={any.softEnds ?? 0} step={0.01} min={0} max={0.5} onChange={(softEnds) => set({ softEnds })} />
        </div>
      )}
      {t === "trail" && (
        <div className="grid grid-cols-2 gap-1">
          <NumField label="Tail" value={any.tail ?? 0.45} step={0.01} min={0.02} max={1} onChange={(tail) => set({ tail })} />
          <NumField label="Copies" value={any.count ?? 1} step={1} min={1} max={12} onChange={(count) => set({ count })} />
        </div>
      )}
      {t === "trail" && <CurveField label="Width" value={any.width} fallback={1} step={0.05} min={0} onChange={(width) => set({ width })} />}
      {t === "decal" && <SelectField label="Mark" value={any.mark ?? "scorch"} options={["scorch", "crack", "splat", "rune", "ring"]} onChange={(mark) => set({ mark })} />}
      {(t === "shockwave" || t === "flash" || t === "slash") && <CurveField label="Radius" value={any.radius} fallback={6} step={0.1} min={0} onChange={(radius) => set({ radius })} />}
      {t === "slash" && <NumField label="Arc" value={any.arc ?? 150} step={1} min={5} max={360} unit="°" onChange={(arc) => set({ arc })} />}
      {(t === "shockwave" || t === "slash" || t === "beam" || t === "lightning") && <NumField label="Width" value={any.thickness} placeholder="auto" step={0.01} min={0.01} onChange={(thickness) => set({ thickness })} />}
      {(t === "shockwave" || t === "slash") && <Vec label="Rotation" value={any.rotation} step={1} onChange={(rotation) => set({ rotation })} />}
      {(t === "beam" || t === "lightning") && <Vec label="End" value={any.to} onChange={(to) => set({ to })} />}
      {t === "lightning" && (
        <div className="grid grid-cols-2 gap-1">
          <NumField label="Jagged" value={any.jitter ?? 0.5} step={0.01} min={0} max={2} onChange={(jitter) => set({ jitter })} />
          <NumField label="Branches" value={any.branches ?? 2} step={1} min={0} max={8} onChange={(branches) => set({ branches })} />
        </div>
      )}
      {(t === "mesh" || t === "trail" || t === "decal") && (
        <>
          <div className="my-1 h-px bg-line" />
          <SurfaceFields l={l} set={set} />
        </>
      )}
      {(t === "mesh" || t === "trail") && <div className="mt-1 text-[10.5px] leading-snug text-fg-4">Keys, paths and custom shapes: ask the AI, or edit them in JSON.</div>}
    </div>
  );
}

const LAYER_NEW: Record<string, () => EffectLayer> = {
  Particles: () => ({ type: "particles", name: "Particles", sprite: "soft", burst: 24, life: [0.4, 0.9], shape: "sphere", radius: 0.3, speed: [2, 6], drag: 1, size: [[0, 0.8], [1, 0.1]], color: [[0, "#ffffff"], [1, "#ff8a3d"]], opacity: [[0, 1], [1, 0]], intensity: 2 }),
  Shockwave: () => ({ type: "shockwave", name: "Shockwave", length: 0.45, color: [[0, "#ffffff"], [1, "#ff8a3d"]], radius: [[0, 0.3], [1, 8]], thickness: 0.14, intensity: 2 }),
  Flash: () => ({ type: "flash", name: "Flash", length: 0.18, color: [[0, "#ffffff"], [1, "#ffb347"]], radius: [[0, 2], [1, 4]], intensity: 2 }),
  Slash: () => ({ type: "slash", name: "Slash", length: 0.3, color: [[0, "#ffffff"], [1, "#7fb3ff"]], radius: 6, arc: 150, thickness: 0.45, intensity: 2.2 }),
  Beam: () => ({ type: "beam", name: "Beam", length: 0.7, to: [0, 0, -30], thickness: 1.4, color: [[0, "#ffffff"], [1, "#7fb3ff"]], intensity: 2.2 }),
  Lightning: () => ({ type: "lightning", name: "Lightning", length: 0.3, to: [0, 22, 0], jitter: 0.55, branches: 2, thickness: 0.3, color: [[0, "#ffffff"], [1, "#8fa8ff"]], intensity: 3 }),
  Light: () => ({ type: "light", name: "Light", length: 0.4, color: [[0, "#ffffff"], [1, "#ffb347"]], intensity: 2 }),
  Mesh: () => ({ type: "mesh", name: "Mesh", shape: "tornado", radius: 4, height: 10, twist: 1.5, length: 1, pattern: "streaks", scroll: [0.6, -0.8], softEnds: 0.2, fresnel: -1.5, color: [[0, "#ffffff"], [1, "#7fb3ff"]], intensity: 1.5 }),
  Trail: () => ({ type: "trail", name: "Trail", helix: { radius: 3, turns: 2, height: 10 }, count: 3, length: 0.8, tail: 0.4, pattern: "streaks", color: [[0, "#ffffff"], [1, "#ffb347"]], intensity: 1.8 }),
  Decal: () => ({ type: "decal", name: "Mark", mark: "scorch", radius: 5, length: 2, color: [[0, "#1a1410"], [1, "#1a1410"]], blend: "alpha" }),
};

/** Left panel of Visualz: effects of the project and the inspector of the selected layer. */
export function VisualzPanel({ doc }: { doc: ProjectDoc }) {
  const effects = doc.project.effects ?? [];
  const selected = effects.find((e) => e.id === doc.fx.effectId) ?? effects[0];
  const layer = selected?.layers[doc.fx.layer] ?? selected?.layers[0];
  const [json, setJson] = useState<string | null>(null);
  useEffect(() => {
    if (selected && doc.fx.effectId !== selected.id) doc.fx.effectId = selected.id;
  }, [selected, doc]);

  const patchLayer = (p: Record<string, unknown>) => {
    if (!selected || !layer) return;
    const i = selected.layers.indexOf(layer);
    edit(doc, selected, (d) => (d.layers[i] = { ...d.layers[i], ...p } as EffectLayer));
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between px-3">
        <h3 className="text-[11px] font-medium text-fg-3">Effects</h3>
        <span className="font-mono text-[10.5px] text-fg-4">{effects.length}</span>
      </div>
      <div className="max-h-[32%] min-h-[44px] shrink-0 overflow-y-auto pb-1.5">
        {effects.length === 0 && <div className="px-3 pb-2 text-[11.5px] leading-relaxed text-fg-4">The AI builds each effect from layers and checks it frame by frame. Describe one in the panel on the right.</div>}
        {effects.map((e) => (
          <div key={e.id} className={cn("group flex h-8 items-center gap-2 pl-3 pr-1.5", e.id === selected?.id ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}>
            <button
              onClick={() => {
                doc.fx.effectId = e.id;
                doc.fx.layer = 0;
                doc.fx.time = 0;
                doc.fx.playing = true;
                doc.touch(false);
              }}
              className={cn("min-w-0 flex-1 truncate text-left text-[12.5px]", e.id === selected?.id ? "text-fg" : "text-fg-2")}
            >
              {e.name}
            </button>
            <span className="font-mono text-[10px] text-fg-4 group-hover:hidden">{e.layers.length}</span>
            <IconButton size="xs" label="Delete" className="hidden group-hover:inline-flex" onClick={() => void executeTool(doc, "delete_effect", { effect: e.id }, "user")}>
              <Trash2 className="size-3" />
            </IconButton>
          </div>
        ))}
      </div>
      {layer && selected ? (
        <div className="flex min-h-0 flex-1 flex-col border-t border-line">
          <div className="flex h-9 shrink-0 items-center gap-2 px-3">
            <input
              key={`${selected.id}:${doc.fx.layer}:${layer.name}`}
              defaultValue={layer.name ?? layer.type}
              onBlur={(e) => e.target.value.trim() && patchLayer({ name: e.target.value.trim() })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1 text-[13px] font-medium text-fg outline-none hover:bg-white/[0.04] focus:bg-white/[0.06]"
            />
            <button onClick={() => setJson(json === null ? JSON.stringify(layer, null, 2) : null)} className={cn("h-6 rounded px-1.5 text-[11px]", json !== null ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:text-fg")}>
              JSON
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {json !== null ? (
              <div className="flex h-full flex-col gap-2">
                <textarea value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} className="min-h-[240px] flex-1 resize-none rounded-md bg-black/30 p-2 font-mono text-[11px] leading-relaxed text-fg-2 outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] selectable" />
                <Button
                  size="sm"
                  variant="white"
                  onClick={() => {
                    try {
                      const next = JSON.parse(json) as EffectLayer;
                      const i = selected.layers.indexOf(layer);
                      edit(doc, selected, (d) => (d.layers[i] = next));
                      setJson(null);
                    } catch (e) {
                      toast.error("Invalid JSON", { description: e instanceof Error ? e.message : String(e) });
                    }
                  }}
                >
                  Apply
                </Button>
              </div>
            ) : layer.type === "particles" ? (
              <ParticleInspector l={layer} set={patchLayer as (p: Partial<ParticleLayer>) => void} />
            ) : (
              <MeshInspector l={layer} set={patchLayer} />
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 border-t border-line" />
      )}
    </div>
  );
}

function layerSpan(l: EffectLayer, def: EffectDef): [number, number] {
  const start = l.start ?? 0;
  if (l.type === "particles") return [start, start + (l.emit ?? (l.rate ? def.duration - start : 0)) + (l.life?.[1] ?? 1.2)];
  return [start, start + (l.length ?? def.duration - start)];
}

/** Bottom strip of Visualz: transport, and one bar per layer on the effect's time axis. */
export function EffectTimeline({ doc }: { doc: ProjectDoc }) {
  const effects = doc.project.effects ?? [];
  const def = effects.find((e) => e.id === doc.fx.effectId) ?? effects[0];
  const paths = useApp((s) => s.paths);
  const lane = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const end = def ? Math.max(0.05, effectEnd(def)) : 1;
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!def) return;
      const span = def.loop ? def.duration : end;
      const t = doc.fx.time % span;
      if (head.current) head.current.style.left = `${(t / span) * 100}%`;
      if (label.current) label.current.textContent = t.toFixed(2);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [doc, def, end]);
  if (!def) return <div className="flex h-[132px] shrink-0 items-center justify-center border-t border-line bg-bg-2 text-[12px] text-fg-4">Describe an effect to the AI to see it here.</div>;
  const span = def.loop ? def.duration : end;
  const scrub = (x: number) => {
    const r = lane.current!.getBoundingClientRect();
    doc.fx.time = Math.max(0, Math.min(1, (x - r.left) / r.width)) * span;
    doc.fx.playing = false;
    invalidate();
    doc.touch(false);
  };
  const exportFile = async (kind: "sheet" | "json") => {
    const stem = safeFileName(def.name);
    let files;
    if (kind === "sheet") {
      const sheet = renderSpritesheet(def);
      files = [{ name: `${stem}_${sheet.cols}x${sheet.rows}_${sheet.fps}fps.png`, data: base64ToBytes(sheet.dataUrl.slice(sheet.dataUrl.indexOf(",") + 1)), mime: "image/png" }];
    } else files = [{ name: `${stem}.czfx`, data: JSON.stringify(def, null, 2), mime: "application/json" }];
    let written: string[];
    if (!isTauri) written = await writeExport(files, {});
    else {
      const ext = kind === "sheet" ? "png" : "czfx";
      const target = await save({ defaultPath: joinPath(paths?.exports ?? "", files[0].name), filters: [{ name: kind === "sheet" ? "Spritesheet" : "Creatorz effect", extensions: [ext] }] });
      if (!target) return;
      written = await writeExport(files, { targetPath: target });
    }
    toast.success(`Exported ${files[0].name}`, { action: isTauri ? { label: "Show", onClick: () => void ipc.revealPath(written[0]) } : undefined });
  };
  return (
    <div className="flex h-[168px] shrink-0 flex-col border-t border-line bg-bg-2">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-2.5">
        <IconButton
          size="sm"
          label="Back to start"
          onClick={() => {
            doc.fx.time = 0;
            invalidate();
          }}
        >
          <SkipBack className="size-3.5" />
        </IconButton>
        <IconButton
          size="sm"
          label={doc.fx.playing ? "Pause" : "Play"}
          shortcut="Space"
          active={doc.fx.playing}
          onClick={() => {
            doc.fx.playing = !doc.fx.playing;
            invalidate();
            doc.touch(false);
          }}
        >
          {doc.fx.playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </IconButton>
        <Tip content={def.loop ? "Loops" : "Plays once"}>
          <button onClick={() => edit(doc, def, (d) => (d.loop = !d.loop))} className={cn("grid size-7 place-items-center rounded-md", def.loop ? "text-accent" : "text-fg-3 hover:text-fg")} aria-label="Loop">
            <Repeat className="size-3.5" />
          </button>
        </Tip>
        <span className="ml-1 whitespace-nowrap font-mono text-[11.5px] tabular-nums text-fg-2">
          <span ref={label}>0.00</span>
          <span className="text-fg-4"> / {span.toFixed(2)}s</span>
        </span>
        <span className="ml-3 hidden font-mono text-[11px] text-fg-4 xl:inline">{effectParticleTotal(def).toLocaleString()} particles</span>
        <div className="flex-1" />
        <NumField label="Duration" value={def.duration} step={0.01} min={0.05} max={30} unit="s" className="w-[128px]" onChange={(duration) => edit(doc, def, (d) => (d.duration = duration))} />
        <IconButton size="sm" label="New take: same design, other randomness" onClick={() => edit(doc, def, (d) => (d.seed = (d.seed ?? 1) + 1))}>
          <Dices className="size-3.5" />
        </IconButton>
        <Menu>
          <MenuTrigger asChild>
            <Button size="sm" variant="subtle" icon={<Plus className="size-3.5" />}>
              Layer
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            {Object.entries(LAYER_NEW).map(([name, make]) => (
              <MenuItem
                key={name}
                onSelect={() =>
                  edit(doc, def, (d) => {
                    if (d.layers.length >= 16) return void toast.error("16 layers at most.");
                    d.layers.push(make());
                    doc.fx.layer = d.layers.length - 1;
                  })
                }
              >
                {name}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild>
            <Button size="sm" variant="subtle" icon={<Download className="size-3.5" />}>
              Export
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem onSelect={() => void exportFile("sheet")}>Spritesheet (PNG)</MenuItem>
            <MenuItem onSelect={() => void exportFile("json")}>Effect file (.czfx)</MenuItem>
            <MenuItem onSelect={() => useApp.setState({ robloxOpen: true })}>Send to Roblox Studio</MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <div className="flex min-h-0 flex-1 overflow-y-auto">
        <div className="w-[150px] shrink-0 border-r border-line">
          {def.layers.map((l, i) => (
            <div
              key={i}
              onClick={() => {
                doc.fx.layer = i;
                doc.touch(false);
              }}
              className={cn("group flex h-6 items-center gap-1 border-b border-line/60 pl-2.5 pr-1 text-[11.5px]", i === doc.fx.layer ? "bg-white/[0.06] text-fg" : "text-fg-2 hover:bg-white/[0.03]")}
            >
              <span className="min-w-0 flex-1 truncate">{l.name ?? l.type}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (def.layers.length > 1) edit(doc, def, (d) => d.layers.splice(i, 1));
                  else toast.error("An effect needs at least one layer.");
                }}
                className="grid size-4 place-items-center text-fg-4 opacity-0 hover:text-err group-hover:opacity-100"
                aria-label="Remove layer"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
        <div
          ref={lane}
          className="relative min-w-0 flex-1"
          onPointerDown={(e) => {
            scrub(e.clientX);
            const move = (ev: PointerEvent) => scrub(ev.clientX);
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
        >
          {def.layers.map((l, i) => {
            const [a, b] = layerSpan(l, def);
            return (
              <div key={i} className={cn("relative h-6 border-b border-line/60", i === doc.fx.layer && "bg-white/[0.03]")}>
                <div className={cn("absolute inset-y-[6px] rounded-[2px]", i === doc.fx.layer ? "bg-fg-2" : "bg-fg-4")} style={{ left: `${(a / span) * 100}%`, width: `${Math.max(0.5, ((Math.min(b, span) - a) / span) * 100)}%` }} />
              </div>
            );
          })}
          <div ref={head} className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: 0 }} />
        </div>
      </div>
    </div>
  );
}
