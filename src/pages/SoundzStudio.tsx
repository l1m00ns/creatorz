import { useEffect, useMemo, useRef, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { AudioWaveform, ChevronRight, Dices, Download, Pause, Play, Trash2 } from "lucide-react";
import type { ModalMaterial, ModalShape, SoundDef, SoundLayer } from "../core/types";
import { safeFileName } from "../core/export";
import type { ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { analyzeSound, drawSound, encodeWav, playSound, renderSound, stopAllSounds, type SoundStats } from "../engine/audio";
import { MATERIALS } from "../engine/synth";
import { executeTool } from "../engine/exec";
import { joinPath, writeExport } from "../engine/exporter";
import { ipc, isTauri } from "../lib/ipc";
import { cn } from "../lib/utils";
import { Button, IconButton, Kbd } from "../components/ui";
import { CurveField, NumField, PanelSection, RangeField, SelectField } from "../components/Fields";

function edit(doc: ProjectDoc, def: SoundDef, fn: (d: SoundDef) => void) {
  doc.transact("Edit sound", () => {
    doc.markStruct();
    fn(def);
  });
}

function useSoundBuffer(def: SoundDef | undefined) {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [busy, setBusy] = useState(false);
  const key = def ? JSON.stringify({ ...def, id: 0, name: 0 }) : "";
  useEffect(() => {
    if (!def) return void setBuffer(null);
    let alive = true;
    setBusy(true);
    // short debounce: dragging a value renders once the hand settles
    const t = setTimeout(() => {
      void renderSound(def).then(
        (b) => alive && (setBuffer(b), setBusy(false)),
        (e) => {
          setBusy(false);
          toast.error("Could not render the sound", { description: String(e) });
        },
      );
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { buffer, busy };
}

function Scope({ buffer, startedAt, busy }: { buffer: AudioBuffer | null; startedAt: number | null; busy: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 300 });
  useEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (canvas.current && buffer && size.w > 10 && size.h > 10) drawSound(canvas.current, buffer, { width: size.w, height: size.h, labels: true });
  }, [buffer, size]);
  useEffect(() => {
    if (startedAt === null || !buffer) {
      if (head.current) head.current.style.opacity = "0";
      return;
    }
    let raf = 0;
    const loop = () => {
      const f = (performance.now() - startedAt) / 1000 / buffer.duration;
      if (head.current) {
        head.current.style.opacity = f <= 1 ? "1" : "0";
        head.current.style.left = `${Math.min(1, f) * 100}%`;
      }
      if (f <= 1) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [startedAt, buffer]);
  return (
    <div ref={wrap} className="relative min-h-0 flex-1 overflow-hidden rounded-md bg-[#0d0d10] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
      <canvas ref={canvas} className={cn("absolute inset-0 size-full transition-opacity", busy && "opacity-60")} />
      <div ref={head} className="pointer-events-none absolute inset-y-0 w-px bg-white opacity-0" />
    </div>
  );
}

function Readout({ stats }: { stats: SoundStats | null }) {
  if (!stats) return <div className="h-12" />;
  const cells: [string, string][] = [
    ["Length", `${stats.length.toFixed(2)} s`],
    ["Attack", `${stats.attackMs} ms`],
    ["Falls 60 dB", `${stats.t60.toFixed(2)} s`],
    ["Loudness", `${stats.lufs} LUFS`],
    ["Peak", `${stats.peakDb} dB`],
    ["Stereo", stats.stereoCorrelation > 0.95 ? "mono" : stats.stereoCorrelation > 0.5 ? "narrow" : "wide"],
  ];
  return (
    <div className="flex h-12 shrink-0 items-center gap-x-5 overflow-hidden">
      {cells.map(([k, v]) => (
        <div key={k} className="flex shrink-0 flex-col gap-0.5 whitespace-nowrap">
          <span className="text-[10.5px] text-fg-4">{k}</span>
          <span className="font-mono text-[12px] tabular-nums text-fg-2">{v}</span>
        </div>
      ))}
      <div className="ml-auto hidden h-full items-end gap-1.5 pb-0.5 @[760px]:flex">
        {Object.entries(stats.bands).map(([name, pct]) => (
          <div key={name} className="flex w-9 flex-col items-center gap-0.5">
            <div className="flex h-6 w-full items-end overflow-hidden rounded-[2px] bg-white/[0.04]">
              <div className="w-full bg-fg-2" style={{ height: `${Math.max(2, pct)}%` }} />
            </div>
            <span className="text-[9.5px] text-fg-4">{name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const TYPES: { value: SoundLayer["type"]; label: string }[] = [
  { value: "modal", label: "Struck object" },
  { value: "friction", label: "Friction" },
  { value: "grains", label: "Grains" },
  { value: "bubbles", label: "Bubbles" },
  { value: "voice", label: "Voice" },
  { value: "string", label: "String" },
  { value: "noise", label: "Noise" },
  { value: "click", label: "Click" },
  { value: "osc", label: "Oscillator" },
  { value: "fm", label: "FM" },
];
const SHAPES: ModalShape[] = ["lump", "bar", "plate", "box", "tube", "string", "membrane", "bell"];

function LayerEditor({ layer, onChange, onDelete }: { layer: SoundLayer; onChange: (p: Partial<SoundLayer>) => void; onDelete: () => void }) {
  const t = layer.type;
  const struck = t === "modal" || t === "friction";
  const pitched = t === "osc" || t === "fm" || t === "voice" || t === "string";
  const filter = layer.filter ?? layer.filters?.[0];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1 border-t border-line bg-black/20 p-2">
      <SelectField label="Type" value={t} options={TYPES} onChange={(type) => onChange({ type })} />
      {struck && <SelectField label="Material" value={layer.material ?? "steel"} options={Object.keys(MATERIALS) as ModalMaterial[]} onChange={(material) => onChange({ material })} />}
      {struck && <SelectField label="Shape" value={layer.shape ?? "lump"} options={SHAPES} onChange={(shape) => onChange({ shape })} />}
      {struck && <NumField label="Lowest" value={typeof layer.freq === "number" ? layer.freq : 440} step={1} min={10} max={16000} unit="Hz" onChange={(freq) => onChange({ freq })} />}
      {struck && <NumField label="Modes" value={layer.modeCount ?? 24} step={1} min={1} max={96} onChange={(modeCount) => onChange({ modeCount })} />}
      {struck && <NumField label="Ring" value={layer.ringTime ?? 1} step={0.05} min={0.05} max={10} unit="×" onChange={(ringTime) => onChange({ ringTime })} />}
      {struck && <NumField label="Dullness" value={layer.brightness ?? MATERIALS[layer.material ?? "steel"].bright} step={0.05} min={0} max={3} onChange={(brightness) => onChange({ brightness })} />}
      {(struck || t === "click") && <NumField label="Contact" value={layer.contact ?? MATERIALS[layer.material ?? "steel"].contact} step={0.05} min={0.05} max={20} unit="ms" onChange={(contact) => onChange({ contact })} />}
      {(t === "grains" || t === "bubbles" || t === "friction") && <CurveField label="Rate" value={layer.rate} fallback={60} step={1} min={0} max={4000} unit="/s" onChange={(rate) => onChange({ rate })} />}
      {t === "friction" && <CurveField label="Pressure" value={layer.pressure} fallback={1} step={0.01} min={0} max={2} onChange={(pressure) => onChange({ pressure })} />}
      {t === "friction" && <NumField label="Scrape" value={layer.scrape ?? 0} step={0.01} min={0} max={1} onChange={(scrape) => onChange({ scrape })} />}
      {t === "grains" && <RangeField label="Pitch" value={layer.freqRange ?? [800, 6000]} step={10} min={20} unit="Hz" onChange={(freqRange) => onChange({ freqRange })} />}
      {t === "grains" && <RangeField label="Decay" value={layer.grainDecay ?? [0.002, 0.02]} step={0.001} min={0.0005} unit="s" onChange={(grainDecay) => onChange({ grainDecay })} />}
      {t === "grains" && <NumField label="Noise" value={layer.grainNoise ?? 0} step={0.01} min={0} max={1} onChange={(grainNoise) => onChange({ grainNoise })} />}
      {t === "bubbles" && <RangeField label="Radius" value={layer.bubbleRadius ?? [0.4, 5]} step={0.1} min={0.05} unit="mm" onChange={(bubbleRadius) => onChange({ bubbleRadius })} />}
      {t === "bubbles" && <NumField label="Rise" value={layer.rise ?? 0.04} step={0.005} min={0} max={0.3} onChange={(rise) => onChange({ rise })} />}
      {pitched && <CurveField label={t === "voice" ? "Throat" : "Pitch"} value={layer.freq} fallback={t === "voice" ? 110 : 440} step={1} min={1} max={20000} unit="Hz" log onChange={(freq) => onChange({ freq })} />}
      {(t === "osc" || t === "fm") && <SelectField label="Wave" value={layer.wave ?? "sine"} options={["sine", "triangle", "sawtooth", "square", "pulse"] as const} onChange={(wave) => onChange({ wave })} />}
      {t === "osc" && <NumField label="Voices" value={layer.voices ?? 1} step={1} min={1} max={8} onChange={(voices) => onChange({ voices })} />}
      {t === "fm" && <NumField label="Ratio" value={layer.fmRatio ?? 2} step={0.01} min={0} onChange={(fmRatio) => onChange({ fmRatio })} />}
      {t === "fm" && <CurveField label="Depth" value={layer.fmIndex} fallback={200} step={1} min={0} max={8000} unit="Hz" onChange={(fmIndex) => onChange({ fmIndex })} />}
      {t === "voice" && <NumField label="Tract" value={layer.tract ?? 1} step={0.01} min={0.2} max={2.5} onChange={(tract) => onChange({ tract })} />}
      {t === "voice" && <CurveField label="Rough" value={layer.rough} fallback={0} step={0.01} min={0} max={1} onChange={(rough) => onChange({ rough })} />}
      {t === "voice" && <CurveField label="Breath" value={layer.breath} fallback={0.05} step={0.01} min={0} max={1} onChange={(breath) => onChange({ breath })} />}
      {t === "string" && <NumField label="Pluck" value={layer.pluck ?? 0.2} step={0.01} min={0.02} max={0.98} onChange={(pluck) => onChange({ pluck })} />}
      {(t === "noise" || t === "click") && <SelectField label="Color" value={layer.noise ?? "white"} options={["white", "pink", "brown", "blue"] as const} onChange={(noise) => onChange({ noise })} />}
      <CurveField label="Gain" value={layer.gain} fallback={0.7} step={0.01} min={0} max={2} onChange={(gain) => onChange({ gain })} />
      <CurveField label="Pan" value={layer.pan} fallback={0} step={0.01} min={-1} max={1} onChange={(pan) => onChange({ pan })} />
      <NumField label="Start" value={layer.start ?? 0} step={0.005} min={0} unit="s" onChange={(start) => onChange({ start })} />
      <NumField label="Length" value={layer.length} placeholder="rest" step={0.005} min={0.002} unit="s" onChange={(length) => onChange({ length })} />
      <NumField label="Attack" value={layer.attack} placeholder="0.001" step={0.001} min={0} unit="s" onChange={(attack) => onChange({ attack })} />
      <NumField label="Decay" value={layer.decay} placeholder="free" step={0.005} min={0} unit="s" onChange={(decay) => onChange({ decay })} />
      <SelectField label="Filter" value={filter?.type ?? "none"} options={["none", "lowpass", "highpass", "bandpass", "notch", "peak", "lowshelf", "highshelf"]} onChange={(type) => onChange({ filters: undefined, filter: type === "none" ? undefined : { cutoff: 2000, q: 0.8, ...filter, type: type as NonNullable<SoundLayer["filter"]>["type"] } })} />
      {filter && <CurveField label="Cutoff" value={filter.cutoff} fallback={2000} step={10} min={20} max={20000} unit="Hz" log onChange={(cutoff) => onChange({ filters: undefined, filter: { ...filter, cutoff } })} />}
      <NumField label="Drive" value={layer.drive ?? 0} step={0.01} min={0} max={1} onChange={(drive) => onChange({ drive: drive || undefined })} />
      <button onClick={onDelete} className="flex h-7 items-center justify-center gap-1.5 rounded-md text-[11px] text-fg-3 hover:bg-err/10 hover:text-err">
        <Trash2 className="size-3" /> Remove layer
      </button>
    </div>
  );
}

const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label])) as Record<SoundLayer["type"], string>;

function layerSummary(l: SoundLayer) {
  if (l.type === "modal" || l.type === "friction") return `${l.material ?? "steel"} ${l.shape ?? "lump"}`;
  if (l.type === "osc") return l.wave ?? "sine";
  if (l.type === "noise") return `${l.noise ?? "white"}${l.filter || l.filters?.length ? `, ${(l.filter ?? l.filters![0]).type}` : ""}`;
  return "";
}

/** Position of a layer on the sound's own time axis. */
function LayerBar({ layer, duration }: { layer: SoundLayer; duration: number }) {
  const s = layer.start ?? 0;
  const len = layer.length ?? duration - s;
  return (
    <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-[2px] bg-white/[0.05]">
      <div className="absolute inset-y-0 bg-fg-3" style={{ left: `${(s / duration) * 100}%`, width: `${Math.max(1, (len / duration) * 100)}%` }} />
    </div>
  );
}

function JsonEditor({ doc, def }: { doc: ProjectDoc; def: SoundDef }) {
  const [text, setText] = useState(() => JSON.stringify({ ...def, id: undefined }, null, 2));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify({ ...def, id: undefined }, null, 2)), [def]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="min-h-0 flex-1 resize-none rounded-md bg-black/30 p-2.5 font-mono text-[11.5px] leading-relaxed text-fg-2 outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)] selectable" />
      <div className="flex items-center gap-2">
        {error && <span className="min-w-0 flex-1 truncate text-[11.5px] text-err">{error}</span>}
        <div className="flex-1" />
        <Button
          size="sm"
          variant="white"
          onClick={() => {
            try {
              const next = JSON.parse(text) as SoundDef;
              if (!Array.isArray(next.layers) || !next.layers.length) throw new Error("layers must be a non-empty list");
              edit(doc, def, (d) => Object.assign(d, next, { id: def.id }));
              setError(null);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

function Detail({ doc, def }: { doc: ProjectDoc; def: SoundDef }) {
  const { buffer, busy } = useSoundBuffer(def);
  const stats = useMemo(() => (buffer ? analyzeSound(buffer) : null), [buffer]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [tab, setTab] = useState<"layers" | "master" | "json">("layers");
  const paths = useApp((s) => s.paths);
  const playing = useRef(false);

  const stop = () => {
    stopAllSounds();
    playing.current = false;
    setStartedAt(null);
  };
  const play = async () => {
    stop();
    playing.current = true;
    setStartedAt(performance.now());
    await playSound(def, {
      onEnded: () => {
        playing.current = false;
        setStartedAt(null);
      },
    });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " ") {
        e.preventDefault();
        if (playing.current) stop();
        else void play();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stopAllSounds();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def]);

  const exportWav = async () => {
    const b = await renderSound(def);
    const name = `${safeFileName(def.name)}.wav`;
    const files = [{ name, data: encodeWav(b), mime: "audio/wav" }];
    let written: string[];
    if (!isTauri) written = await writeExport(files, {});
    else {
      const target = await save({ defaultPath: joinPath(paths?.exports ?? "", name), filters: [{ name: "WAV audio", extensions: ["wav"] }] });
      if (!target) return;
      written = await writeExport(files, { targetPath: target });
    }
    toast.success(`Exported ${name}`, { action: isTauri ? { label: "Show", onClick: () => void ipc.revealPath(written[0]) } : undefined });
  };

  const patchLayer = (i: number, p: Partial<SoundLayer>) => edit(doc, def, (d) => (d.layers[i] = { ...d.layers[i], ...p }));

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <IconButton label={startedAt !== null ? "Stop" : "Play"} shortcut="Space" active={startedAt !== null} onClick={() => (startedAt !== null ? stop() : void play())}>
          {startedAt !== null ? <Pause className="size-4" /> : <Play className="size-4" />}
        </IconButton>
        <input
          key={def.id + def.name}
          defaultValue={def.name}
          onBlur={(e) => e.target.value.trim() && e.target.value !== def.name && edit(doc, def, (d) => (d.name = e.target.value.trim()))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-2 text-[14px] font-medium text-fg outline-none hover:bg-white/[0.04] focus:bg-white/[0.06]"
        />
        <NumField label="Duration" value={def.duration} step={0.01} min={0.01} max={30} unit="s" className="w-[132px]" onChange={(duration) => edit(doc, def, (d) => (d.duration = duration))} />
        <IconButton label="Another take: same design, other randomness" onClick={() => edit(doc, def, (d) => (d.seed = (d.seed ?? 1) + 1))}>
          <Dices className="size-4" />
        </IconButton>
        <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => void exportWav()}>
          WAV
        </Button>
      </div>

      <div className="@container flex min-h-0 flex-1 flex-col gap-2 p-3">
        <Scope buffer={buffer} startedAt={startedAt} busy={busy} />
        <Readout stats={stats} />
      </div>

      <div className="flex h-[46%] min-h-[200px] shrink-0 flex-col border-t border-line">
        <div className="flex h-8 shrink-0 items-center gap-3 border-b border-line px-3">
          {(["layers", "master", "json"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn("h-full border-b text-[11.5px] capitalize", tab === t ? "border-fg text-fg" : "border-transparent text-fg-3 hover:text-fg-2")}>
              {t === "json" ? "JSON" : t === "layers" ? `Layers · ${def.layers.length}` : "Space and master"}
            </button>
          ))}
        </div>
        {tab === "layers" && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {def.layers.map((l, i) => (
              <div key={i} className="border-b border-line">
                <button onClick={() => setOpen(open === i ? null : i)} className={cn("flex h-8 w-full items-center gap-2 px-3 text-left hover:bg-white/[0.03]", open === i && "bg-white/[0.03]")}>
                  <ChevronRight className={cn("size-3 shrink-0 text-fg-4 transition-transform", open === i && "rotate-90")} />
                  <span className="w-[120px] shrink-0 truncate text-[12px] text-fg">{l.name ?? `Layer ${i + 1}`}</span>
                  <span className="w-[100px] shrink-0 truncate text-[11px] text-fg-3">{TYPE_LABEL[l.type] ?? l.type}</span>
                  <span className="w-[110px] shrink-0 truncate text-[11px] text-fg-4">{layerSummary(l)}</span>
                  <LayerBar layer={l} duration={def.duration} />
                </button>
                {open === i && <LayerEditor layer={l} onChange={(p) => patchLayer(i, p)} onDelete={() => (def.layers.length > 1 ? edit(doc, def, (d) => d.layers.splice(i, 1)) : toast.error("A sound needs at least one layer."))} />}
              </div>
            ))}
          </div>
        )}
        {tab === "master" && (
          <div className="grid min-h-0 flex-1 grid-cols-2 overflow-y-auto">
            <PanelSection title="Room">
              <div className="flex flex-col gap-1">
                <NumField label="Mix" value={def.reverb?.mix ?? 0} step={0.01} min={0} max={1} onChange={(mix) => edit(doc, def, (d) => (d.reverb = mix ? { decay: 1, damping: 0.5, ...d.reverb, mix } : undefined))} />
                {def.reverb && (
                  <>
                    <NumField label="Decay" value={def.reverb.decay} step={0.05} min={0.05} max={10} unit="s" onChange={(decay) => edit(doc, def, (d) => (d.reverb = { ...d.reverb!, decay }))} />
                    <NumField label="Size" value={def.reverb.size} placeholder="auto" step={0.5} min={1} max={80} unit="m" onChange={(size) => edit(doc, def, (d) => (d.reverb = { ...d.reverb!, size }))} />
                    <NumField label="Damping" value={def.reverb.damping ?? 0.5} step={0.01} min={0} max={1} onChange={(damping) => edit(doc, def, (d) => (d.reverb = { ...d.reverb!, damping }))} />
                    <NumField label="Pre-delay" value={def.reverb.predelay ?? 0} step={0.005} min={0} max={0.3} unit="s" onChange={(predelay) => edit(doc, def, (d) => (d.reverb = { ...d.reverb!, predelay }))} />
                  </>
                )}
                <NumField label="Echo" value={def.delay?.mix ?? 0} step={0.01} min={0} max={1} onChange={(mix) => edit(doc, def, (d) => (d.delay = mix ? { time: 0.2, feedback: 0.3, ...d.delay, mix } : undefined))} />
                {def.delay && <NumField label="Time" value={def.delay.time} step={0.005} min={0.005} max={2} unit="s" onChange={(time) => edit(doc, def, (d) => (d.delay = { ...d.delay!, time }))} />}
              </div>
            </PanelSection>
            <PanelSection title="Master" className="border-l border-line">
              <div className="flex flex-col gap-1">
                <NumField label="Low cut" value={def.lowcut ?? 0} step={1} min={0} max={8000} unit="Hz" onChange={(lowcut) => edit(doc, def, (d) => (d.lowcut = lowcut || undefined))} />
                <NumField label="High cut" value={def.highcut ?? 0} step={10} min={0} max={20000} unit="Hz" onChange={(highcut) => edit(doc, def, (d) => (d.highcut = highcut || undefined))} />
                <NumField label="Distance" value={def.distance ?? 0} step={0.5} min={0} max={500} unit="m" onChange={(distance) => edit(doc, def, (d) => (d.distance = distance || undefined))} />
                <NumField label="Width" value={def.width ?? 1} step={0.05} min={0} max={2} onChange={(width) => edit(doc, def, (d) => (d.width = width === 1 ? undefined : width))} />
                <NumField label="Peak" value={def.peak ?? -1} step={0.5} min={-24} max={0} unit="dB" onChange={(peak) => edit(doc, def, (d) => (d.peak = peak))} />
              </div>
            </PanelSection>
          </div>
        )}
        {tab === "json" && <JsonEditor doc={doc} def={def} />}
      </div>
    </div>
  );
}

export function SoundzStudio({ doc }: { doc: ProjectDoc }) {
  const sounds = doc.project.sounds ?? [];
  const selected = sounds.find((s) => s.id === doc.fx.soundId) ?? sounds[0];
  return (
    <div className="flex min-w-0 flex-1">
      <aside className="flex w-[232px] shrink-0 flex-col border-r border-line bg-[#0e0e10]">
        <div className="flex h-9 shrink-0 items-center justify-between px-3">
          <h3 className="text-[11px] font-medium text-fg-3">Sounds</h3>
          <span className="font-mono text-[10.5px] text-fg-4">{sounds.length}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          {sounds.length === 0 && <div className="px-3 pb-2 text-[11.5px] leading-relaxed text-fg-4">The AI designs each sound from what really happens: material, size, place. Describe one in the panel on the right.</div>}
          {sounds.map((s) => (
            <div key={s.id} className={cn("group flex h-8 items-center gap-2 pl-3 pr-1.5", s.id === selected?.id ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}>
              <button
                onClick={() => {
                  doc.fx.soundId = s.id;
                  doc.touch(false);
                }}
                onDoubleClick={() => {
                  stopAllSounds();
                  void playSound(s);
                }}
                className={cn("min-w-0 flex-1 truncate text-left text-[12.5px]", s.id === selected?.id ? "text-fg" : "text-fg-2")}
              >
                {s.name}
              </button>
              <span className="font-mono text-[10px] text-fg-4 group-hover:hidden">{s.duration.toFixed(2)}</span>
              <IconButton size="xs" label="Delete" className="hidden group-hover:inline-flex" onClick={() => void executeTool(doc, "delete_sound", { sound: s.id }, "user")}>
                <Trash2 className="size-3" />
              </IconButton>
            </div>
          ))}
        </div>
      </aside>
      {selected ? (
        <Detail key={selected.id} doc={doc} def={selected} />
      ) : (
        <div className="grid min-w-0 flex-1 place-items-center">
          <div className="flex max-w-[360px] flex-col items-center gap-2 text-center">
            <AudioWaveform className="size-5 text-fg-4" />
            <div className="text-[13px] font-medium text-fg">No sound yet</div>
            <div className="text-[12px] leading-relaxed text-fg-3">
              Describe it to the AI: what makes the sound, the material, the size, the place. It builds it from physical models and listens to its own render. <Kbd>Space</Kbd> plays the current sound.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
