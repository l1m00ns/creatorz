import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, PointerLockControls, Sky, Stars } from "@react-three/drei";
import * as THREE from "three";
import {
  Boxes, CloudRain, Copy, Download, Layers, Map, Mountain, Play, RefreshCw, Send, Sparkles, Square, Sun, TreePine, Waves,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../store/app";
import { useStudioLink } from "../store/studioLink";
import { studioRpc } from "../engine/studioSend";
import { getDoc } from "../store/doc";
import {
  generateHeightmap, generateProps, mapzColor, mapzFluid, mapzFoliageColor, mapzLua, mapzOptions, mapzRockColor,
  mapzStats, mapzWaterColor, mapzWaterLevel, sample, MAPZ_BLOCK, MAPZ_HEIGHT_SCALE, MAPZ_PRESETS,
  type MapzBiome, type MapzOptions, type MapzProp, type MapzWeather,
} from "../engine/mapz";
import { Button, Input, Tip } from "../components/ui";
import { cn } from "../lib/utils";

const BIOMES: { id: MapzBiome; label: string }[] = [
  { id: "grassland", label: "Grass" },
  { id: "desert", label: "Desert" },
  { id: "snow", label: "Snow" },
  { id: "volcanic", label: "Ash" },
  { id: "swamp", label: "Swamp" },
];

const WEATHERS: { id: MapzWeather; label: string; icon: typeof Sun }[] = [
  { id: "clear", label: "Clear", icon: Sun },
  { id: "fog", label: "Fog", icon: Layers },
  { id: "rain", label: "Rain", icon: CloudRain },
  { id: "snow", label: "Snow", icon: Mountain },
  { id: "ash", label: "Ash", icon: Boxes },
];

const PANELS = [
  { id: "terrain" as const, label: "Terrain", icon: Mountain },
  { id: "detail" as const, label: "Details", icon: TreePine },
  { id: "game" as const, label: "Gameplay", icon: Map },
  { id: "sky" as const, label: "Sky", icon: Sun },
  { id: "export" as const, label: "Export", icon: Download },
];

const fmtKb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const half = (n: number) => n / 2;

export function Mapz() {
  const connected = useStudioLink((s) => s.status.connected);
  const setView = useApp((s) => s.setView);
  const [opts, setOpts] = useState<MapzOptions>(() => mapzOptions());
  const [panel, setPanel] = useState<(typeof PANELS)[number]["id"]>("terrain");
  const [playing, setPlaying] = useState(false);
  const [running, setRunning] = useState(false);
  const [brief, setBrief] = useState("");

  // Terrain only changes with the shape options; lighting, props and weather must not rebuild it.
  const map = useMemo(
    () => generateHeightmap(opts),
    [opts.seed, opts.size, opts.biome, opts.hills, opts.roughness, opts.terraces, opts.water, opts.island, opts.river, opts.arena],
  );
  const props = useMemo(
    () => generateProps(opts, map),
    [map, opts.seed, opts.biome, opts.hills, opts.roughness, opts.terraces, opts.water, opts.waterType, opts.island, opts.river, opts.arena, opts.props, opts.trees, opts.rocks, opts.ruins, opts.spawns],
  );
  // The Luau source is large at 512 blocks; defer it so sliders stay responsive.
  const deferred = useDeferredValue(opts);
  const code = useMemo(() => mapzLua(deferred, map, props), [deferred, map, props]);
  const stats = useMemo(() => mapzStats(opts, map, props, code), [opts, map, props, code]);
  const freshCode = () => mapzLua(opts, map, props);

  const set = (patch: Partial<MapzOptions>) => setOpts((o) => ({ ...o, ...patch }));

  const run = async () => {
    setRunning(true);
    try {
      const r = await studioRpc("run", { code: freshCode(), undoable: true, timeout: 180 });
      toast.success("Map built in Studio", { description: typeof r === "string" ? r.slice(0, 180) : "Terrain and props written" });
    } catch (e) {
      toast.error("Map build failed", { description: String(e) });
    } finally {
      setRunning(false);
    }
  };

  const download = () => {
    const blob = new Blob([freshCode()], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Mapz_${opts.biome}_${opts.size}_${opts.seed}.lua`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const askAgent = () => {
    const app = useApp.getState();
    const doc = getDoc(app.activeTab ?? "") ?? app.newProject("Mapz map");
    doc.project.settings.studio = "roblox";
    doc.dirty = true;
    doc.touch(false);
    const source = freshCode();
    const summary = [
      `${opts.size}×${opts.size} blocks (${opts.size * MAPZ_BLOCK} studs)`,
      `biome ${opts.biome}`,
      `hills ${opts.hills} · roughness ${opts.roughness} · terraces ${opts.terraces}`,
      `water ${opts.water} (${opts.waterType}) · props ${opts.props} · trees ${opts.trees} · rocks ${opts.rocks} · ruins ${opts.ruins}`,
      `island ${opts.island} · river ${opts.river} · arena ${opts.arena}`,
      `spawns ${opts.spawns} · boundary ${opts.boundary}`,
      `time ${opts.timeOfDay}:00 · weather ${opts.weather} · seed ${opts.seed}`,
    ].join("\n");
    useApp.setState({
      pendingPrompt: {
        docId: doc.id,
        prompt: `@mapz @roblox Build and polish this complete map in the place.

${summary}

${brief.trim()}

A matching Mapz builder follows. Run it, then add the gameplay layer the brief needs, check spawns and boundaries, and play test. Use mapz_build to rebuild the terrain directly, or mapz_generate when you need the source.

\`\`\`lua
${source.slice(0, 24000)}
\`\`\``,
      },
    });
    setView("playground");
  };

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-[312px] shrink-0 flex-col border-r border-line">
        <div className="shrink-0 px-5 pb-3 pt-9">
          <div className="flex items-center gap-2">
            <div className="cz-display text-[24px] leading-tight tracking-[-0.02em] text-fg">Mapz</div>
            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-accent">3D</span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-fg-3">A complete 3D map: terrain, water or lava, forests, ruins, spawns, weather and a walkable simulator.</p>
        </div>

        <div className="grid shrink-0 grid-cols-3 gap-1 px-3">
          {PANELS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPanel(p.id)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] transition-colors",
                panel === p.id ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg",
              )}
            >
              <p.icon className="size-3.5" />
              {p.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
          {panel === "terrain" && (
            <div className="flex flex-col gap-4">
              <Section title="Presets">
                <div className="grid grid-cols-2 gap-1.5">
                  {MAPZ_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setOpts(mapzOptions({ ...opts, ...p.opts, seed: opts.seed }))}
                      className="rounded-lg bg-white/[0.03] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <span className="block text-[10.5px] font-medium text-fg-2">{p.label}</span>
                    </button>
                  ))}
                </div>
              </Section>

              <Section title="Biome">
                <div className="grid grid-cols-5 gap-1">
                  {BIOMES.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => set({ biome: b.id })}
                      className={cn("rounded-md px-1 py-1.5 text-[10px] transition-colors", opts.biome === b.id ? "bg-white/[0.1] text-fg" : "text-fg-3 hover:bg-white/[0.04]")}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </Section>

              <Section title="Scale">
                <Slider label="Blocks per side" value={opts.size} min={64} max={512} step={16} display={`${opts.size} · ${opts.size * MAPZ_BLOCK} studs`} onChange={(v) => set({ size: v })} />
                <div className="mt-2 flex items-end gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="mb-1 block text-[10px] uppercase tracking-wide text-fg-4">Seed</span>
                    <Input type="number" value={opts.seed} onChange={(e) => set({ seed: Number(e.target.value) || 1 })} className="h-8 font-mono text-[11.5px]" />
                  </label>
                  <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => set({ seed: Math.floor(Math.random() * 999999) })}>New</Button>
                </div>
              </Section>

              <Section title="Relief">
                <Slider label="Hills" value={opts.hills} onChange={(v) => set({ hills: v })} />
                <Slider label="Roughness" value={opts.roughness} onChange={(v) => set({ roughness: v })} />
                <Slider label="Terraces" value={opts.terraces} onChange={(v) => set({ terraces: v })} />
                <Toggle label="Island falloff" checked={opts.island} onChange={(v) => set({ island: v })} />
                <Toggle label="Carve a river" checked={opts.river} onChange={(v) => set({ river: v })} />
              </Section>
            </div>
          )}

          {panel === "detail" && (
            <div className="flex flex-col gap-4">
              <Section title="Density">
                <Slider label="All props" value={opts.props} onChange={(v) => set({ props: v })} />
                <Slider label="Trees" value={opts.trees} onChange={(v) => set({ trees: v })} />
                <Slider label="Rocks" value={opts.rocks} onChange={(v) => set({ rocks: v })} />
                <Slider label="Ruins" value={opts.ruins} onChange={(v) => set({ ruins: v })} />
              </Section>
              <Section title="Water">
                <Slider label="Water level" value={opts.water} onChange={(v) => set({ water: v })} />
                <div className="mt-2 grid grid-cols-4 gap-1">
                  {(["auto", "water", "lava", "none"] as const).map((w) => (
                    <button key={w} onClick={() => set({ waterType: w })} className={cn("rounded-md py-1.5 text-[10px] capitalize transition-colors", opts.waterType === w ? "bg-white/[0.1] text-fg" : "text-fg-3 hover:bg-white/[0.04]")}>{w}</button>
                  ))}
                </div>
              </Section>
              <Section title="Build">
                <Toggle label="Solid terrain columns" hint="Fill from the ground instead of a 4-stud shell." checked={opts.solid} onChange={(v) => set({ solid: v })} />
                <Toggle label="Invisible boundary" hint="Four collision walls at the playable edge." checked={opts.boundary} onChange={(v) => set({ boundary: v })} />
              </Section>
            </div>
          )}

          {panel === "game" && (
            <div className="flex flex-col gap-4">
              <Section title="Layout">
                <Toggle label="Arena mode" hint="Flat disc, raised rim, void, no vegetation." checked={opts.arena} onChange={(v) => set({ arena: v })} />
                <Slider label="Spawns" value={opts.spawns} min={0} max={8} step={1} display={String(opts.spawns)} onChange={(v) => set({ spawns: v })} />
              </Section>
              <Section title="Simulator">
                <p className="text-[11px] leading-relaxed text-fg-4">Walk the map before building it: WASD, Shift to sprint, mouse to look, Esc to release. The camera follows the terrain height.</p>
                <Button size="sm" variant={playing ? "white" : "secondary"} icon={playing ? <Square className="size-3.5" /> : <Play className="size-3.5" />} onClick={() => setPlaying((p) => !p)} className="mt-2 w-full">
                  {playing ? "Stop simulation" : "Walk the map"}
                </Button>
              </Section>
              <Section title="Gameplay totals">
                <Stat label="Spawns" value={String(opts.spawns)} />
                <Stat label="Props" value={String(stats.props)} />
                <Stat label="Estimated parts" value={String(stats.estimatedParts)} />
                <Stat label="Boundary" value={opts.boundary ? "on" : "off"} />
              </Section>
            </div>
          )}

          {panel === "sky" && (
            <div className="flex flex-col gap-4">
              <Section title="Time">
                <Slider label="Hour" value={opts.timeOfDay} min={0} max={24} step={0.5} display={`${String(Math.floor(opts.timeOfDay)).padStart(2, "0")}:${opts.timeOfDay % 1 ? "30" : "00"}`} onChange={(v) => set({ timeOfDay: v })} />
              </Section>
              <Section title="Weather">
                <div className="grid grid-cols-2 gap-1.5">
                  {WEATHERS.map((w) => (
                    <button key={w.id} onClick={() => set({ weather: w.id })} className={cn("flex items-center gap-2 rounded-lg px-2 py-2 text-[10.5px] transition-colors", opts.weather === w.id ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.04]")}>
                      <w.icon className="size-3.5" /> {w.label}
                    </button>
                  ))}
                </div>
              </Section>
              <Section title="Mood">
                <p className="text-[11px] leading-relaxed text-fg-4">The export sets Lighting, Atmosphere, fog, water colour and shadows to match the simulator.</p>
              </Section>
            </div>
          )}

          {panel === "export" && (
            <div className="flex flex-col gap-4">
              <Section title="Export">
                <Stat label="Code size" value={fmtKb(stats.codeBytes)} />
                <Stat label="Triangles (preview)" value={stats.triangles.toLocaleString()} />
                <Stat label="Vertices" value={stats.vertices.toLocaleString()} />
                <Stat label="Trees / rocks" value={`${stats.trees} / ${stats.rocks}`} />
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => void navigator.clipboard.writeText(freshCode()).then(() => toast.success("Luau copied"))}>Copy</Button>
                  <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={download}>.lua</Button>
                </div>
                <Button size="sm" variant="secondary" icon={<Play className="size-3.5" />} disabled={!connected} loading={running} onClick={() => void run()} className="mt-2 w-full">Build in Studio</Button>
                {!connected && <p className="mt-1 text-[10px] text-fg-4">Connect Roblox Studio in the sidebar to build directly.</p>}
              </Section>
              <Section title="Hand to the agent">
                <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} placeholder="Add 6 spawn pads, a central tower, two side lanes and a shop area…" className="w-full resize-none rounded-lg bg-white/[0.035] p-2 text-[11.5px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] placeholder:text-fg-4" />
                <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} onClick={askAgent} className="mt-2 w-full">Build and polish it</Button>
              </Section>
              <Section title="Reset">
                <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} onClick={() => setOpts(mapzOptions())} className="w-full">Reset all options</Button>
              </Section>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
          <Map className="size-3.5 text-fg-3" />
          <span className="min-w-0 truncate text-[12.5px] font-medium text-fg">{opts.size}×{opts.size} · {opts.biome}{opts.arena ? " · arena" : ""}</span>
          <span className="hidden shrink-0 font-mono text-[10px] text-fg-4 md:block">seed {opts.seed}</span>
          <div className="flex-1" />
          <span className="hidden shrink-0 text-[10.5px] text-fg-4 lg:block">{stats.props} props · {fmtKb(stats.codeBytes)}</span>
          <Tip content={playing ? "Stop the walkable simulator" : "Walk the map with WASD"}>
            <Button size="sm" variant={playing ? "white" : "ghost"} icon={playing ? <Square className="size-3.5" /> : <Play className="size-3.5" />} onClick={() => setPlaying((p) => !p)}>{playing ? "Stop" : "Simulate"}</Button>
          </Tip>
          <Tip content={connected ? "Build this map in the connected Studio" : "Connect Studio in the sidebar first"}>
            <Button size="sm" variant="secondary" icon={<Play className="size-3.5" />} disabled={!connected} loading={running} onClick={() => void run()}>Build</Button>
          </Tip>
        </div>

        <div className="relative min-h-0 flex-1">
          <MapScene opts={opts} map={map} props={props} playing={playing} onStop={() => setPlaying(false)} />
          {playing && (
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
              <div className="rounded-full bg-black/60 px-3 py-1.5 text-[11px] text-white/85 backdrop-blur">
                Click the map to capture the mouse · WASD move · Shift sprint · Esc release
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg bg-black/45 px-3 py-2 text-[10px] text-white/65 backdrop-blur">
            <span className="flex items-center gap-1"><Mountain className="size-3" /> {Math.round((map.max - map.min) * MAPZ_HEIGHT_SCALE)} studs relief</span>
            <span className="flex items-center gap-1"><Waves className="size-3" /> {opts.waterType === "none" ? "no fluid" : mapzFluid(opts) ?? "no fluid"}</span>
            <span className="flex items-center gap-1"><TreePine className="size-3" /> {stats.trees} trees</span>
            <span className="flex items-center gap-1"><Boxes className="size-3" /> {stats.props} props</span>
          </div>
          {playing && <div className="pointer-events-none absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow-[0_0_0_4px_rgba(0,0,0,0.35)]" />}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-4">{title}</div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function Slider({ label, value, min = 0, max = 1, step = 0.05, display, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; display?: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[10.5px] text-fg-3">
        {label} <span className="font-mono text-fg-4">{display ?? `${Math.round(value * 100)}%`}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--cz-accent)]" />
    </label>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-white/[0.03] px-2.5 py-2">
      <span className="min-w-0">
        <span className="block text-[11.5px] text-fg-2">{label}</span>
        {hint && <span className="block text-[10px] leading-snug text-fg-4">{hint}</span>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="shrink-0 accent-[var(--cz-accent)]" />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-md bg-white/[0.025] px-2.5 py-1.5 text-[11px]">
      <span className="text-fg-4">{label}</span>
      <span className="font-mono text-fg-2">{value}</span>
    </div>
  );
}

// ------------------------------------------------------------------ 3D scene

function MapScene({ opts, map, props, playing, onStop }: { opts: MapzOptions; map: ReturnType<typeof generateHeightmap>; props: MapzProp[]; playing: boolean; onStop: () => void }) {
  const span = map.size * MAPZ_BLOCK;
  const water = mapzWaterLevel(opts, map);
  const fluid = mapzFluid(opts);
  const night = opts.timeOfDay < 6.2 || opts.timeOfDay > 19.2;
  const sunAngle = ((opts.timeOfDay - 6) / 24) * Math.PI * 2;
  const sun: [number, number, number] = [Math.cos(sunAngle) * 200, Math.max(night ? -30 : 8, Math.sin(sunAngle) * 200), 80];
  const weatherFog: Record<MapzWeather, { color: string; far: number; near: number; light: number }> = {
    clear: { color: "#9fb6c9", far: span * 3.2, near: span * 0.45, light: 2.2 },
    fog: { color: "#aeb8bf", far: span * 1.15, near: span * 0.2, light: 1.6 },
    rain: { color: "#7d8c99", far: span * 1.5, near: span * 0.3, light: 1.35 },
    snow: { color: "#dbe6ee", far: span * 1.6, near: span * 0.3, light: 2.0 },
    ash: { color: "#6d6260", far: span * 1.25, near: span * 0.2, light: 1.15 },
  };
  const w = weatherFog[opts.weather];

  return (
    <Canvas
      shadows
      dpr={[1, 1.6]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{ position: [span * 0.42, span * 0.38, span * 0.62], fov: 46, near: 0.5, far: span * 8 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1;
      }}
      className="size-full"
    >
      <color attach="background" args={[night ? "#070a12" : w.color]} />
      <fog attach="fog" args={[w.color, w.near, w.far]} />
      <ambientLight intensity={night ? 0.22 : 0.42} color={night ? "#7d8dbe" : "#dbe4ef"} />
      <hemisphereLight args={[night ? "#26324a" : "#c7d9ec", "#2b2a20", night ? 0.35 : 0.55]} />
      <directionalLight
        position={sun}
        intensity={night ? 0.25 : w.light}
        color={night ? "#8ea6d9" : opts.weather === "ash" ? "#ffb27a" : "#fff0d2"}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-span * 0.7}
        shadow-camera-right={span * 0.7}
        shadow-camera-top={span * 0.7}
        shadow-camera-bottom={-span * 0.7}
        shadow-bias={-0.0004}
      />
      {!night && <Sky distance={450000} sunPosition={sun} turbidity={opts.weather === "ash" ? 12 : 5} rayleigh={opts.weather === "fog" ? 4 : 2} mieCoefficient={0.006} mieDirectionalG={0.8} />}
      {night && <Stars radius={span} depth={80} count={1800} factor={4} saturation={0} fade speed={0.35} />}

      <CameraFit span={span} playing={playing} />
      <TerrainMesh opts={opts} map={map} water={water} fluid={fluid} />
      <PropsLayer opts={opts} map={map} props={props} />
      {fluid && <Fluid opts={opts} map={map} water={water} fluid={fluid} />}
      {!playing && <OrbitControls makeDefault target={[0, 4, 0]} enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.03} minDistance={span * 0.12} maxDistance={span * 2.2} />}
      {playing && <Player opts={opts} map={map} onStop={onStop} />}
      {opts.weather !== "clear" && <Weather kind={opts.weather} span={span} />}
    </Canvas>
  );
}

function CameraFit({ span, playing }: { span: number; playing: boolean }) {
  const { camera } = useThree();
  useEffect(() => {
    if (playing) return;
    camera.position.set(span * 0.42, span * 0.38, span * 0.62);
    camera.lookAt(0, 4, 0);
  }, [span, playing, camera]);
  return null;
}

function TerrainMesh({ opts, map, water, fluid }: { opts: MapzOptions; map: ReturnType<typeof generateHeightmap>; water: number; fluid: "water" | "lava" | null }) {
  const geometry = useMemo(() => {
    const n = map.size;
    const block = MAPZ_BLOCK;
    const hs = MAPZ_HEIGHT_SCALE;
    const positions = new Float32Array(n * n * 3);
    const colors = new Float32Array(n * n * 3);
    const indices = new Uint32Array((n - 1) * (n - 1) * 6);
    const arenaRadius = n * block * 0.42;
    const c = new THREE.Color();
    let vi = 0;
    let ci = 0;
    let ii = 0;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const v = sample(map, x, z);
        positions[vi++] = (x - half(n)) * block;
        positions[vi++] = v * hs;
        positions[vi++] = (z - half(n)) * block;
        c.set(mapzColor(opts, map, v));
        if (v < water && fluid) c.lerp(new THREE.Color(fluid === "lava" ? "#8a2a0a" : "#2b4a5f"), 0.28);
        colors[ci++] = c.r;
        colors[ci++] = c.g;
        colors[ci++] = c.b;
      }
    }
    for (let z = 0; z < n - 1; z++) {
      for (let x = 0; x < n - 1; x++) {
        if (opts.arena && Math.hypot((x + 0.5) - half(n), (z + 0.5) - half(n)) * block > arenaRadius) continue;
        const a = z * n + x;
        const b = a + 1;
        const cIdx = a + n;
        const d = cIdx + 1;
        indices[ii++] = a; indices[ii++] = cIdx; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = cIdx; indices[ii++] = d;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setIndex(new THREE.BufferAttribute(indices.slice(0, ii), 1));
    g.computeVertexNormals();
    return g;
  }, [map, opts.biome, opts.water, opts.waterType, opts.arena, opts.island, opts.river, water, fluid]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow castShadow>
      <meshStandardMaterial vertexColors roughness={0.96} metalness={0} />
    </mesh>
  );
}

function Fluid({ opts, map, water, fluid }: { opts: MapzOptions; map: ReturnType<typeof generateHeightmap>; water: number; fluid: "water" | "lava" }) {
  const n = map.size * MAPZ_BLOCK;
  const lava = fluid === "lava";
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, water * MAPZ_HEIGHT_SCALE, 0]} receiveShadow>
      <planeGeometry args={[n, n, 1, 1]} />
      <meshPhysicalMaterial
        color={lava ? "#c2410c" : mapzWaterColor(opts)}
        transparent
        opacity={lava ? 0.92 : 0.74}
        roughness={lava ? 0.65 : 0.12}
        metalness={0.05}
        emissive={lava ? "#c2410c" : "#000000"}
        emissiveIntensity={lava ? 1.4 : 0}
        depthWrite={lava}
      />
    </mesh>
  );
}

function PropsLayer({ opts, map, props }: { opts: MapzOptions; map: ReturnType<typeof generateHeightmap>; props: MapzProp[] }) {
  const meshes = useMemo(() => {
    const n = map.size;
    const block = MAPZ_BLOCK;
    const hs = MAPZ_HEIGHT_SCALE;
    const out: THREE.InstancedMesh[] = [];
    const dummy = new THREE.Object3D();
    const wood = new THREE.MeshStandardMaterial({ color: "#6b4d33", roughness: 0.95 });
    const foliage = new THREE.MeshStandardMaterial({ color: mapzFoliageColor(opts), roughness: 0.9 });
    const rock = new THREE.MeshStandardMaterial({ color: mapzRockColor(opts), roughness: 1, flatShading: true });
    const stone = new THREE.MeshStandardMaterial({ color: "#77736b", roughness: 0.95 });
    const crystal = new THREE.MeshStandardMaterial({ color: "#66dcff", emissive: "#2aa8c9", emissiveIntensity: 1.4, roughness: 0.25 });
    const neon = new THREE.MeshStandardMaterial({ color: "#50c8ff", emissive: "#2a9ed6", emissiveIntensity: 1.6, roughness: 0.3 });

    const px = (bx: number) => (bx - half(n)) * block;
    const pz = (bz: number) => (bz - half(n)) * block;
    const py = (y: number) => y * hs;
    const add = (geom: THREE.BufferGeometry, mat: THREE.Material, count: number, place: (i: number) => void, shadows = true) => {
      if (count <= 0) return;
      const mesh = new THREE.InstancedMesh(geom, mat, count);
      for (let i = 0; i < count; i++) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        place(i);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      out.push(mesh);
    };

    const trunks = props.filter((p) => p.kind === "tree" || p.kind === "pine" || p.kind === "palm" || p.kind === "deadTree");
    add(new THREE.CylinderGeometry(0.55, 0.75, 1, 6), wood, trunks.length, (i) => {
      const p = trunks[i];
      dummy.position.set(px(p.bx), py(p.y) + 3.5 * p.scale, pz(p.bz));
      dummy.scale.set(p.scale * 1.2, p.scale * 7, p.scale * 1.2);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    });

    const trees = props.filter((p) => p.kind === "tree");
    add(new THREE.IcosahedronGeometry(1, 1), foliage, trees.length * 3, (i) => {
      const p = trees[Math.floor(i / 3)];
      const layer = i % 3;
      dummy.position.set(px(p.bx), py(p.y) + (7 + layer * 2.2) * p.scale, pz(p.bz));
      const s = (7 - layer * 1.5) * p.scale;
      dummy.scale.set(s, (5 - layer) * p.scale, s);
      dummy.rotation.y = (p.rot * Math.PI) / 180 + layer;
    }, false);

    const pines = props.filter((p) => p.kind === "pine");
    add(new THREE.ConeGeometry(1, 1, 7), foliage, pines.length * 3, (i) => {
      const p = pines[Math.floor(i / 3)];
      const layer = i % 3;
      dummy.position.set(px(p.bx), py(p.y) + (7 + layer * 2.4) * p.scale, pz(p.bz));
      const s = (6 - layer * 1.4) * p.scale;
      dummy.scale.set(s, (4 - layer * 0.7) * p.scale, s);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    }, false);

    const palms = props.filter((p) => p.kind === "palm");
    add(new THREE.BoxGeometry(1, 1, 1), foliage, palms.length * 5, (i) => {
      const p = palms[Math.floor(i / 5)];
      const a = ((i % 5) / 5) * Math.PI * 2;
      dummy.position.set(px(p.bx) + Math.cos(a) * 3 * p.scale, py(p.y) + 9 * p.scale, pz(p.bz) + Math.sin(a) * 3 * p.scale);
      dummy.scale.set(7 * p.scale, 0.35 * p.scale, 1.6 * p.scale);
      dummy.rotation.set(0, -a, Math.PI / 9);
    }, false);

    const cacti = props.filter((p) => p.kind === "cactus");
    add(new THREE.BoxGeometry(1, 1, 1), foliage, cacti.length, (i) => {
      const p = cacti[i];
      dummy.position.set(px(p.bx), py(p.y) + 2.5 * p.scale, pz(p.bz));
      dummy.scale.set(2 * p.scale, 5 * p.scale, 2 * p.scale);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    });

    const rocks = props.filter((p) => p.kind === "rock");
    add(new THREE.DodecahedronGeometry(1, 0), rock, rocks.length, (i) => {
      const p = rocks[i];
      dummy.position.set(px(p.bx), py(p.y) + 0.9 * p.scale, pz(p.bz));
      dummy.scale.set(3.4 * p.scale, 2.2 * p.scale, 3 * p.scale);
      dummy.rotation.set(0.2, (p.rot * Math.PI) / 180, 0.1);
    });

    const dead = props.filter((p) => p.kind === "deadTree");
    add(new THREE.BoxGeometry(1, 1, 1), wood, dead.length * 2, (i) => {
      const p = dead[Math.floor(i / 2)];
      const side = i % 2 ? 1 : -1;
      dummy.position.set(px(p.bx) + side * 1.2 * p.scale, py(p.y) + (side > 0 ? 5 : 6) * p.scale, pz(p.bz));
      dummy.scale.set((side > 0 ? 3 : 2.4) * p.scale, 0.45 * p.scale, 0.45 * p.scale);
      dummy.rotation.z = side * 0.5;
    }, false);

    const crystals = props.filter((p) => p.kind === "crystal");
    add(new THREE.OctahedronGeometry(1, 0), crystal, crystals.length, (i) => {
      const p = crystals[i];
      dummy.position.set(px(p.bx), py(p.y) + 1.6 * p.scale, pz(p.bz));
      dummy.scale.set(1.8 * p.scale, 4 * p.scale, 1.8 * p.scale);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    });

    const ruins = props.filter((p) => p.kind === "ruin");
    add(new THREE.BoxGeometry(1, 1, 1), stone, ruins.length, (i) => {
      const p = ruins[i];
      dummy.position.set(px(p.bx), py(p.y) + 4 * p.scale, pz(p.bz));
      dummy.scale.set(3 * p.scale, 8 * p.scale, 3 * p.scale);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    });
    add(new THREE.BoxGeometry(1, 1, 1), stone, ruins.length, (i) => {
      const p = ruins[i];
      dummy.position.set(px(p.bx), py(p.y) + 8.3 * p.scale, pz(p.bz));
      dummy.scale.set(4 * p.scale, 0.7 * p.scale, 4 * p.scale);
      dummy.rotation.y = (p.rot * Math.PI) / 180;
    });

    const spawns = props.filter((p) => p.kind === "spawn");
    add(new THREE.CylinderGeometry(6, 6, 0.6, 24), neon, spawns.length, (i) => {
      const p = spawns[i];
      dummy.position.set(px(p.bx), py(p.y) + 0.4, pz(p.bz));
    });
    return out;
  }, [map, props, opts.biome]);

  useEffect(() => () => {
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }, [meshes]);

  return (
    <>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

function Player({ opts, map, onStop }: { opts: MapzOptions; map: ReturnType<typeof generateHeightmap>; onStop: () => void }) {
  const { camera } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const spawned = useRef(false);
  const span = map.size * MAPZ_BLOCK;
  const block = MAPZ_BLOCK;

  useEffect(() => {
    const spawn = generateProps(opts, map).find((p) => p.kind === "spawn");
    const bx = spawn?.bx ?? map.size / 2;
    const bz = spawn?.bz ?? map.size / 2;
    camera.position.set((bx - half(map.size)) * block, (spawn?.y ?? sample(map, bx, bz)) * MAPZ_HEIGHT_SCALE + 2.4, (bz - half(map.size)) * block + 6);
    camera.lookAt(0, camera.position.y, 0);
    spawned.current = true;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") onStop();
      keys.current[e.key.toLowerCase()] = true;
      if (["w", "a", "s", "d", " "].includes(e.key.toLowerCase())) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => (keys.current[e.key.toLowerCase()] = false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [camera, map, opts, onStop]);

  useFrame((_, dt) => {
    if (!spawned.current) return;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    if (keys.current.w) move.add(forward);
    if (keys.current.s) move.sub(forward);
    if (keys.current.d) move.add(right);
    if (keys.current.a) move.sub(right);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar((keys.current.shift ? 22 : 11) * Math.min(dt, 0.05));
      camera.position.x += move.x;
      camera.position.z += move.z;
      if (opts.arena) {
        const r = Math.hypot(camera.position.x, camera.position.z);
        const limit = span * 0.42 - 2;
        if (r > limit) {
          camera.position.x *= limit / r;
          camera.position.z *= limit / r;
        }
      } else {
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -span / 2 + 2, span / 2 - 2);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -span / 2 + 2, span / 2 - 2);
      }
    }
    const bx = camera.position.x / block + half(map.size);
    const bz = camera.position.z / block + half(map.size);
    const ground = sample(map, bx, bz) * MAPZ_HEIGHT_SCALE;
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, ground + 2.4, 0.28);
  });

  return <PointerLockControls />;
}

function Weather({ kind, span }: { kind: Exclude<MapzWeather, "clear">; span: number }) {
  const ref = useRef<THREE.Points>(null);
  const count = 1400;
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      a[i * 3] = (Math.random() - 0.5) * span;
      a[i * 3 + 1] = Math.random() * span * 0.45 + 20;
      a[i * 3 + 2] = (Math.random() - 0.5) * span;
    }
    return a;
  }, [span]);
  const speed = kind === "rain" ? 65 : kind === "snow" ? 7 : 5;
  useFrame((_, dt) => {
    const attr = ref.current?.geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!attr) return;
    for (let i = 0; i < count; i++) {
      let y = attr.getY(i) - speed * Math.min(dt, 0.05);
      if (y < -5) y = span * 0.45 + 20;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={kind === "rain" ? "#9fc6e8" : kind === "ash" ? "#b9a79d" : "#ffffff"} size={kind === "rain" ? 0.45 : 0.8} transparent opacity={kind === "rain" ? 0.55 : 0.75} depthWrite={false} sizeAttenuation />
    </points>
  );
}
