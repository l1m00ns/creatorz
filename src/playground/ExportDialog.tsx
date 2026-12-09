import { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { Download, FolderOpen, Gamepad2, Box, Grid2x2, Image, Film, RectangleVertical, Square, Monitor } from "lucide-react";
import { FORMATS, safeFileName, type ExportFormat, type ExportOptions } from "../core/export";
import { MESH_FORMATS } from "../engine/meshExport";
import { modeOf, shapeCount } from "../core/project";
import { MODE_LABEL } from "../core/mesh";
import { greedyBoxes } from "../core/boxes";
import type { ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { useEditor } from "../store/editor";
import { buildExportFiles, joinPath, writeExport } from "../engine/exporter";
import { ipc, isTauri } from "../lib/ipc";
import { Badge, Button, Field, Input, Modal, Segmented, Switch } from "../components/ui";
import { cn, fmtInt } from "../lib/utils";

const GROUP_ICON = { Roblox: Gamepad2, "3D mesh": Box, Voxel: Grid2x2, Other: Image, Video: Film } as const;

const VIDEO_PRESETS = {
  landscape: { id: "landscape", label: "16:9 · 1080p", width: 1920, height: 1080, hint: "YouTube, trailers", icon: Monitor },
  hd: { id: "hd", label: "16:9 · 720p", width: 1280, height: 720, hint: "Discord, web, quick", icon: Monitor },
  square: { id: "square", label: "1:1 · 1080", width: 1080, height: 1080, hint: "Feed posts, thumbnails", icon: Square },
  vertical: { id: "vertical", label: "9:16 · 1080", width: 1080, height: 1920, hint: "TikTok, Shorts, Reels", icon: RectangleVertical },
} as const;
type VideoPresetId = keyof typeof VIDEO_PRESETS;

export function ExportDialog({ doc }: { doc: ProjectDoc }) {
  const open = useEditor((s) => s.exportOpen);
  const set = useEditor((s) => s.set);
  const settings = useApp((s) => s.settings);
  const paths = useApp((s) => s.paths);
  const meshMode = modeOf(doc.project) !== "pixel" || shapeCount(doc.project) > 0;
  const available = FORMATS.filter((f) => f.group !== "Video" && (!meshMode || MESH_FORMATS.has(f.id)));
  const [tab, setTab] = useState<"model" | "video">("model");
  const [format, setFormat] = useState<ExportFormat>(meshMode ? "glb" : doc.project.animations.length ? "rbxmx_rig" : "rbxmx");
  const [videoPreset, setVideoPreset] = useState<VideoPresetId>("landscape");
  const [opts, setOpts] = useState<Partial<ExportOptions>>({
    center: "bottom",
    includeAnimations: true,
    bakeAO: false,
    mergeParts: false,
    collisions: false,
    bakeAnimations: true,
    fps: 30,
    videoWidth: 1920,
    videoHeight: 1080,
    videoClipSeconds: 5,
    videoTitle: true,
    videoOutro: true,
  });
  const [scaleOverride, setScaleOverride] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState<string | null>(null);
  const video = VIDEO_PRESETS[videoPreset];
  const info = tab === "video" ? FORMATS.find((f) => f.id === "webm")! : FORMATS.find((f) => f.id === format)!;
  const activeFormat: ExportFormat = tab === "video" ? "webm" : format;
  const scale = scaleOverride ? Number(scaleOverride) : info.roblox ? doc.project.settings.studsPerVoxel || settings.export.studsPerVoxel : info.defaultScale === 1 ? 1 : settings.export.meshScale;

  const partCount = useMemo(() => {
    if (!open || tab !== "model" || !info.roblox) return 0;
    return doc.project.parts.reduce((n, p) => n + greedyBoxes(p.grid).length, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, info.roblox, doc.rev]);

  const groups = ["Roblox", "3D mesh", "Voxel", "Other"] as const;
  const clipSeconds = opts.videoClipSeconds ?? 5;
  const estimated =
    (opts.videoTitle !== false ? 1.8 : 0) +
    (doc.project.animations.length ? doc.project.animations.length * clipSeconds : 6) +
    (opts.videoOutro !== false ? 1.6 : 0);

  const run = async (quick: boolean) => {
    setBusy(true);
    try {
      setVideoProgress(null);
      const files = await buildExportFiles(
        doc.project,
        activeFormat,
        {
          ...opts,
          scale,
          videoWidth: video.width,
          videoHeight: video.height,
          videoClipSeconds: clipSeconds,
        },
        (fraction, label) => setVideoProgress(`${label} · ${Math.round(fraction * 100)}%`),
      );
      let written: string[];
      if (!isTauri) written = await writeExport(files, {});
      else if (quick) {
        const dir = joinPath(paths?.exports ?? ".", safeFileName(doc.project.meta.name));
        written = await writeExport(files, { dir });
      } else {
        const target = await save({
          defaultPath: joinPath(paths?.exports ?? "", files[0].name),
          filters: [{ name: info.label, extensions: [info.ext] }],
        });
        if (!target) return;
        written = await writeExport(files, { targetPath: target });
      }
      doc.log({ kind: "system", level: "info", text: `Exported ${info.label} → ${written[0]}${written.length > 1 ? ` (+${written.length - 1} files)` : ""}` });
      toast.success(`Exported ${info.label}`, {
        description: written[0],
        action: isTauri ? { label: "Show", onClick: () => void ipc.revealPath(written[0]) } : undefined,
      });
      set({ exportOpen: false });
    } catch (e) {
      toast.error("Export failed", { description: String(e instanceof Error ? e.message : e) });
    } finally {
      setBusy(false);
      setVideoProgress(null);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v && busy) return;
        set({ exportOpen: v });
      }}
      title={tab === "video" ? "Export presentation" : "Export asset"}
      description={
        tab === "video"
          ? `${doc.project.meta.name} · ${doc.project.animations.length} animation${doc.project.animations.length === 1 ? "" : "s"} · ${video.width}×${video.height}`
          : `${doc.project.meta.name} · ${doc.project.parts.length} parts · ${doc.project.animations.length} animations`
      }
      icon={tab === "video" ? <Film className="size-4" /> : <Download className="size-4" />}
      className="w-[860px]"
      footer={
        <>
          {isTauri && (
            <Button variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => paths && void ipc.openPath(paths.exports)}>
              Exports folder
            </Button>
          )}
          {tab === "model" && (
            <Button
              variant="ghost"
              icon={<Gamepad2 className="size-3.5" />}
              onClick={() => {
                set({ exportOpen: false });
                useApp.setState({ robloxOpen: true });
              }}
            >
              Send to Roblox Studio
            </Button>
          )}
          <div className="flex-1" />
          {isTauri && (
            <Button variant="secondary" onClick={() => void run(true)} loading={busy}>
              Quick export
            </Button>
          )}
          <Button variant="white" icon={tab === "video" ? <Film className="size-3.5" /> : <Download className="size-3.5" />} onClick={() => void run(false)} loading={busy}>
            {tab === "video" ? "Render video…" : `Export ${info.ext.toUpperCase()}…`}
          </Button>
        </>
      }
    >
      <div className="mb-4 inline-flex rounded-xl border border-line bg-bg-2/70 p-1">
        {(
          [
            { id: "model", label: "Model", icon: Box },
            { id: "video", label: "Video", icon: Film },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            disabled={busy}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-[12px] font-semibold transition-colors",
              tab === t.id ? "bg-white/[0.09] text-fg shadow-sm" : "text-fg-3 hover:text-fg",
            )}
          >
            <t.icon className="size-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_280px] gap-5">
        <div className="flex flex-col gap-4">
          {tab === "model" ? (
            <>
              {meshMode && (
                <div className="rounded-md border border-line px-3 py-2 text-[12px] leading-relaxed text-fg-3">
                  {MODE_LABEL[modeOf(doc.project)]} asset. For Roblox, send it with the plugin, or export a <span className="font-mono">.glb</span> for Studio's 3D Importer. Voxel-only formats are hidden.
                </div>
              )}
              {groups.map((g) => {
                const list = available.filter((f) => f.group === g);
                if (!list.length) return null;
                const Icon = GROUP_ICON[g];
                return (
                  <div key={g} className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">
                      <Icon className="size-3.5" /> {g}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {list.map((f) => (
                        <button
                          key={f.id}
                          onClick={() => {
                            setFormat(f.id);
                            setScaleOverride("");
                          }}
                          className={cn(
                            "flex flex-col gap-1 rounded-xl border p-3 text-left transition-all",
                            format === f.id ? "border-fg-2 bg-white/[0.05]" : "border-line hover:border-line-3",
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[12.5px] font-semibold text-fg">{f.label}</span>
                            <span className="ml-auto flex gap-1">
                              {f.animations && (
                                <Badge tone="violet">
                                  <Film className="size-2.5" />
                                  anim
                                </Badge>
                              )}
                              <Badge>.{f.ext}</Badge>
                            </span>
                          </div>
                          <span className="text-[11.5px] leading-snug text-fg-3">{f.description}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <>
              <div className="rounded-md border border-line px-3 py-2 text-[12px] leading-relaxed text-fg-3">
                One click records a finished presentation: title card, every animation with its sounds and effects, then an end card. No editing app, no timeline, no export settings to guess.
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(Object.values(VIDEO_PRESETS) as (typeof VIDEO_PRESETS)[VideoPresetId][]).map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        setVideoPreset(p.id);
                        setOpts({ ...opts, videoWidth: p.width, videoHeight: p.height });
                      }}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border p-3 text-left transition-all",
                        videoPreset === p.id ? "border-fg-2 bg-white/[0.05]" : "border-line hover:border-line-3",
                      )}
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-bg-2">
                        <Icon className="size-4 text-fg-2" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-semibold text-fg">{p.label}</span>
                        <span className="block text-[11.5px] text-fg-3">{p.hint}</span>
                      </span>
                      <span className="ml-auto font-mono text-[10.5px] text-fg-4">
                        {p.width}×{p.height}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="rounded-xl border border-line bg-bg-2/60 p-3 text-[11.5px] leading-relaxed text-fg-3">
                The recorder plays the whole presentation in real time. Keep Creatorz in front and avoid moving the window; the video is captured live at {video.width}×{video.height}, {opts.fps ?? 30} fps.
              </div>
              {videoProgress && (
                <div className="rounded-lg border border-accent/30 bg-accent/[0.06] px-3 py-2 text-[11.5px] text-fg-2">
                  Recording {videoProgress}
                  <div className="mt-1 text-[11px] text-fg-4">Estimated length ~{Math.round(estimated)}s. Keep Creatorz in front.</div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-line bg-bg-2/60 p-4">
          <div className="text-[12px] font-semibold text-fg">Options</div>
          {tab === "model" ? (
            <>
              {format !== "png" && format !== "creatorz" && (
                <Field label={info.roblox ? "Studs per voxel" : "Units per voxel"} hint={info.roblox ? "0.25 ≈ 32 voxels tall → 8 studs" : "glTF uses meters (0.1 = 10 cm per voxel)"}>
                  <Input type="number" step={0.05} min={0.01} value={scaleOverride || String(scale)} onChange={(e) => setScaleOverride(e.target.value)} className="font-mono" />
                </Field>
              )}
              {format !== "png" && format !== "creatorz" && (
                <Field label="Origin">
                  <Segmented
                    size="sm"
                    value={(opts.center ?? "bottom") as "bottom" | "center" | "none"}
                    onChange={(v) => setOpts({ ...opts, center: v })}
                    options={[
                      { value: "bottom", label: "Feet" },
                      { value: "center", label: "Center" },
                      { value: "none", label: "As is" },
                    ]}
                  />
                </Field>
              )}
              {info.animations && format !== "creatorz" && (
                <Field label="Include animations" inline>
                  <Switch checked={opts.includeAnimations !== false} onChange={(v) => setOpts({ ...opts, includeAnimations: v })} />
                </Field>
              )}
              {(format === "rbxmx_rig" || format === "lua") && (
                <Field label="Bake animations" hint="Exact sampled keyframes (recommended). Off = native Roblox easing styles." inline>
                  <Switch checked={opts.bakeAnimations !== false} onChange={(v) => setOpts({ ...opts, bakeAnimations: v })} />
                </Field>
              )}
              {info.roblox && (
                <Field label="Collisions" hint="CanCollide on generated parts" inline>
                  <Switch checked={!!opts.collisions} onChange={(v) => setOpts({ ...opts, collisions: v })} />
                </Field>
              )}
              {(format === "glb" || format === "gltf") && (
                <>
                  <Field label="Bake ambient occlusion" hint="Adds AO as vertex colors" inline>
                    <Switch checked={!!opts.bakeAO} onChange={(v) => setOpts({ ...opts, bakeAO: v })} />
                  </Field>
                  <Field label="Forward axis" hint="Roblox uses -Z, glTF convention is +Z">
                    <Segmented
                      size="sm"
                      value={(opts.forward ?? "-z") as "-z" | "+z"}
                      onChange={(v) => setOpts({ ...opts, forward: v })}
                      options={[
                        { value: "-z", label: "-Z (Roblox)" },
                        { value: "+z", label: "+Z (glTF)" },
                      ]}
                    />
                  </Field>
                </>
              )}
              {(format === "glb" || format === "gltf" || format === "obj") && (
                <Field label="Merge parts" hint="Single mesh (no rig/animations)" inline>
                  <Switch checked={!!opts.mergeParts} onChange={(v) => setOpts({ ...opts, mergeParts: v })} />
                </Field>
              )}
              {info.roblox && (
                <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[11.5px] text-fg-3">
                  <span className="font-mono text-fg">{fmtInt(partCount)}</span> Roblox parts after greedy merge
                  {partCount > 5000 && <div className="mt-1 text-warn">Heavy model. Consider a GLB import or hollowing it.</div>}
                </div>
              )}
              {info.roblox && (
                <div className="text-[11px] leading-relaxed text-fg-4">
                  Studio: right-click Workspace → <span className="text-fg-3">Insert from File…</span>
                  {format === "rbxmx_rig" ? " then Avatar → Animation Editor → select the rig → load from AnimSaves." : "."}
                </div>
              )}
            </>
          ) : (
            <>
              <Field label="Frame rate">
                <Segmented
                  size="sm"
                  value={String(opts.fps ?? 30)}
                  onChange={(v) => setOpts({ ...opts, fps: Number(v) })}
                  options={[
                    { value: "24", label: "24 fps" },
                    { value: "30", label: "30 fps" },
                    { value: "60", label: "60 fps" },
                  ]}
                />
              </Field>
              <Field label="Seconds per animation" hint="Each clip is shown once, even if it is shorter. Capped at 12.">
                <Input
                  type="number"
                  step={0.5}
                  min={1}
                  max={12}
                  value={String(opts.videoClipSeconds ?? 5)}
                  onChange={(e) => setOpts({ ...opts, videoClipSeconds: Math.max(1, Math.min(12, Number(e.target.value) || 5)) })}
                  className="font-mono"
                />
              </Field>
              <Field label="Title card" hint="Project name, part and animation counts" inline>
                <Switch checked={opts.videoTitle !== false} onChange={(v) => setOpts({ ...opts, videoTitle: v })} />
              </Field>
              <Field label="End card" hint="“Made with Creatorz”" inline>
                <Switch checked={opts.videoOutro !== false} onChange={(v) => setOpts({ ...opts, videoOutro: v })} />
              </Field>
              <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[11.5px] leading-relaxed text-fg-3">
                <span className="font-mono text-fg">{video.width}×{video.height}</span> · WebM VP9 · ~{Math.round(estimated)}s
                <div className="mt-1 text-fg-4">Bright effects are checked against the dark studio background; sounds are not recorded in the video.</div>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
