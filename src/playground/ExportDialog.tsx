import { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { Download, FolderOpen, Gamepad2, Box, Grid2x2, Image, FileJson, Film } from "lucide-react";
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

const GROUP_ICON = { Roblox: Gamepad2, "3D mesh": Box, Voxel: Grid2x2, Other: Image } as const;

export function ExportDialog({ doc }: { doc: ProjectDoc }) {
  const open = useEditor((s) => s.exportOpen);
  const set = useEditor((s) => s.set);
  const settings = useApp((s) => s.settings);
  const paths = useApp((s) => s.paths);
  const meshMode = modeOf(doc.project) !== "pixel" || shapeCount(doc.project) > 0;
  const available = FORMATS.filter((f) => !meshMode || MESH_FORMATS.has(f.id));
  const [format, setFormat] = useState<ExportFormat>(meshMode ? "glb" : doc.project.animations.length ? "rbxmx_rig" : "rbxmx");
  const info = FORMATS.find((f) => f.id === format)!;
  const [opts, setOpts] = useState<Partial<ExportOptions>>({ center: "bottom", includeAnimations: true, bakeAO: false, mergeParts: false, collisions: false, bakeAnimations: true, fps: 30 });
  const [scaleOverride, setScaleOverride] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [videoProgress, setVideoProgress] = useState<string | null>(null);
  const scale = scaleOverride ? Number(scaleOverride) : info.roblox ? doc.project.settings.studsPerVoxel || settings.export.studsPerVoxel : info.defaultScale === 1 ? 1 : settings.export.meshScale;

  const partCount = useMemo(() => {
    if (!open || !info.roblox) return 0;
    return doc.project.parts.reduce((n, p) => n + greedyBoxes(p.grid).length, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info.roblox, doc.rev]);

  const groups = ["Roblox", "3D mesh", "Voxel", "Other"] as const;

  const run = async (quick: boolean) => {
    setBusy(true);
    try {
      setVideoProgress(null);
      const files = await buildExportFiles(doc.project, format, { ...opts, scale }, (fraction, label) => setVideoProgress(`${label} · ${Math.round(fraction * 100)}%`));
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
      title="Export asset"
      description={`${doc.project.meta.name} · ${doc.project.parts.length} parts · ${doc.project.animations.length} animations`}
      icon={<Download className="size-4" />}
      className="w-[820px]"
      footer={
        <>
          {isTauri && (
            <Button variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => paths && void ipc.openPath(paths.exports)}>
              Exports folder
            </Button>
          )}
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
          <div className="flex-1" />
          {isTauri && (
            <Button variant="secondary" onClick={() => void run(true)} loading={busy}>
              Quick export
            </Button>
          )}
          <Button variant="white" icon={<Download className="size-3.5" />} onClick={() => void run(false)} loading={busy}>
            Export {info.ext.toUpperCase()}…
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-[1fr_270px] gap-5">
        <div className="flex flex-col gap-4">
          {meshMode && (
            <div className="rounded-md border border-line px-3 py-2 text-[12px] leading-relaxed text-fg-3">
              {MODE_LABEL[modeOf(doc.project)]} asset. For Roblox, send it with the plugin, or export a <span className="font-mono">.glb</span> for Studio's 3D Importer. Voxel-only formats are hidden.
            </div>
          )}
          {groups.filter((g) => available.some((f) => f.group === g)).map((g) => {
            const Icon = GROUP_ICON[g];
            return (
              <div key={g} className="flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">
                  <Icon className="size-3.5" /> {g}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {available.filter((f) => f.group === g).map((f) => (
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
        </div>
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-bg-2/60 p-4">
          <div className="text-[12px] font-semibold text-fg">Options</div>
          {format !== "png" && format !== "creatorz" && format !== "webm" && (
            <Field label={info.roblox ? "Studs per voxel" : "Units per voxel"} hint={info.roblox ? "0.25 ≈ 32 voxels tall → 8 studs" : "glTF uses meters (0.1 = 10 cm per voxel)"}>
              <Input type="number" step={0.05} min={0.01} value={scaleOverride || String(scale)} onChange={(e) => setScaleOverride(e.target.value)} className="font-mono" />
            </Field>
          )}
          {format !== "png" && format !== "creatorz" && format !== "webm" && (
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
          {format === "webm" && (
            <Field label="Frame rate" hint="The video plays at 1280×720. Every animation is shown for up to 5 seconds.">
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
          )}
          {info.animations && format !== "creatorz" && format !== "webm" && (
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
          {videoProgress && (
            <div className="rounded-lg border border-accent/30 bg-accent/[0.06] px-3 py-2 text-[11.5px] text-fg-2">
              Recording {videoProgress}
              <div className="mt-1 text-[11px] text-fg-4">Keep Creatorz in front; the video is captured in real time.</div>
            </div>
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
        </div>
      </div>
    </Modal>
  );
}
