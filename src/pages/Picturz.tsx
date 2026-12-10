import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Code2, Download, Eye, ImagePlay, LoaderCircle, RefreshCcw, Save, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useApp } from "../store/app";
import { ipc, isTauri, type PicturzRecord } from "../lib/ipc";
import { bytesToBase64 } from "../core/png";
import { PICTURZ_PRESETS, renderPicturzSpec, runForgeGeneration, sanitizePicturzName, type PicturzPreset, type PicturzSpec } from "../engine/picturz";
import { Badge, Button, Card, Empty, Input, PageHeader, Segmented, Select, Textarea } from "../components/ui";
import { cn, fmtBytes, timeAgo } from "../lib/utils";
import { PicturzStudio } from "./PicturzStudio";

type Tab = "studio" | "code" | "forge" | "gallery";

const STARTER_SPEC: PicturzSpec = {
  width: 768,
  height: 432,
  background: { type: "gradient", from: "#274b8f", to: "#e8862a", angle: 180 },
  eyebrow: "Galaxy update",
  title: "MY ADVENTURE",
  subtitle: "Galaxy update is live!",
  vignette: 0.35,
  grain: 0.12,
  shapes: [
    { kind: "circle", x: 0.79, y: 0.23, w: 0.18, fill: "#ffd166", shadow: { blur: 24, color: "rgba(255,209,102,0.7)" } },
    { kind: "polygon", points: [[0, 0.83], [0.21, 0.49], [0.42, 0.83]], fill: "#1d3557" },
    { kind: "polygon", points: [[0.31, 0.83], [0.55, 0.42], [0.78, 0.83]], fill: "#24406b" },
    { kind: "polygon", points: [[0.62, 0.83], [0.83, 0.53], [1, 0.83]], fill: "#1d3557" },
    { kind: "rect", x: 0, y: 0.83, w: 1, h: 0.17, fill: "#2f7d4f" },
  ],
};

export function Picturz() {
  const [tab, setTab] = useState<Tab>("studio");
  const [name, setName] = useState("my-thumbnail");
  const [preset, setPreset] = useState<PicturzPreset>("roblox-thumb");
  const [specText, setSpecText] = useState(() => JSON.stringify(STARTER_SPEC, null, 2));
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [gallery, setGallery] = useState<PicturzRecord[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [specError, setSpecError] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const setView = useApp((s) => s.setView);
  const forgeKey = useApp((s) => s.settings.forgegui?.apiKey?.trim() ?? "");
  const renderSeq = useRef(0);

  // ForgeGUI form
  const [forgeType, setForgeType] = useState("thumbnail");
  const [forgePrompt, setForgePrompt] = useState("");
  const [forgePlatform, setForgePlatform] = useState("roblox");
  const [forgeStyle, setForgeStyle] = useState("auto");

  const loadGallery = async () => {
    if (!isTauri) return;
    const list = await ipc.picturzList().catch(() => []);
    setGallery(list);
    setThumbs({});
  };
  useEffect(() => { void loadGallery(); }, []);

  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    void (async () => {
      for (const r of gallery.slice(0, 24)) {
        if (thumbs[r.id]) continue;
        try {
          const fmt = r.format ?? r.file.split(".").pop() ?? "png";
          if (["mp3", "wav", "ogg", "glb", "gltf", "mp4", "flac"].includes(fmt)) continue;
          const b64 = await ipc.readFileBase64(r.path);
          if (alive) setThumbs((t) => ({ ...t, [r.id]: `data:image/${fmt === "jpg" ? "jpeg" : fmt};base64,${b64}` }));
        } catch { /* ignore */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gallery]);

  const currentSpec = (): PicturzSpec | null => {
    const size = PICTURZ_PRESETS[preset];
    let parsed: PicturzSpec;
    try {
      parsed = JSON.parse(specText) as PicturzSpec;
    } catch (e) {
      setSpecError(`Invalid JSON: ${String(e).slice(0, 200)}`);
      return null;
    }
    setSpecError(null);
    return { ...parsed, width: parsed.width && parsed.width > 4 ? parsed.width : size.width, height: parsed.height && parsed.height > 4 ? parsed.height : size.height };
  };

  const renderFromSpec = async (save: boolean) => {
    const spec = currentSpec();
    if (!spec) return;
    const seq = ++renderSeq.current;
    setBusy(save);
    setBusyMsg(save ? "Rendering on canvas…" : "Previewing…");
    try {
      const { png, width, height } = await renderPicturzSpec(spec);
      if (seq !== renderSeq.current) return; // superseded by a newer edit
      const data = bytesToBase64(png);
      setPreview(`data:image/png;base64,${data}`);
      if (save) {
        if (!isTauri) { toast.info("Preview only (web mode)"); return; }
        const rec = await ipc.picturzSave({
          name: sanitizePicturzName(name),
          base64: data,
          meta: { source: "code", prompt: name, preset, width, height, engine: "canvas" },
        });
        await loadGallery();
        toast.success(`Saved “${rec.name}”`, { description: `${width}×${height} · ${fmtBytes(rec.bytes)} · My Stuff → Picturz` });
      }
    } catch (e) {
      if (seq === renderSeq.current) toast.error("Render failed", { description: String(e) });
    } finally {
      if (seq === renderSeq.current) { setBusy(false); setBusyMsg(null); }
    }
  };

  // Live preview while editing (debounced) when auto-preview is on.
  useEffect(() => {
    if (!auto || tab !== "studio") return;
    const t = setTimeout(() => void renderFromSpec(false), 420);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specText, preset, auto, tab]);

  const doForge = async () => {
    if (!forgeKey) {
      toast.info("No ForgeGUI key yet", { description: "Add one in Settings → ForgeGUI, or use code rendering (free, no key)." });
      setView("settings");
      return;
    }
    if (!forgePrompt.trim()) { toast.error("Write a prompt first"); return; }
    setBusy(true);
    setBusyMsg("Submitting to ForgeGUI…");
    try {
      const parameters: Record<string, unknown> = {};
      if (forgeType === "thumbnail") { parameters.platform = forgePlatform; parameters.style = forgeStyle; }
      const r = await runForgeGeneration({
        type: forgeType,
        prompt: forgePrompt.trim(),
        parameters,
        name: sanitizePicturzName(name || "forgegui"),
        timeoutMs: 600_000,
      });
      await loadGallery();
      setTab("gallery");
      toast.success(`ForgeGUI ${forgeType} done`, { description: r.note });
    } catch (e) {
      toast.error("ForgeGUI generation failed", { description: String(e) });
    } finally {
      setBusy(false);
      setBusyMsg(null);
    }
  };

  const deleteRecord = async (id: string) => {
    await ipc.picturzDelete(id).catch(() => undefined);
    setGallery((g) => g.filter((r) => r.id !== id));
    setThumbs((t) => { const n = { ...t }; delete n[id]; return n; });
  };

  const downloadRecord = async (r: PicturzRecord) => {
    try {
      const b64 = await ipc.readFileBase64(r.path);
      const fmt = (r.format ?? r.file.split(".").pop() ?? "png").toLowerCase();
      const mime = fmt === "jpg" || fmt === "jpeg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : fmt === "mp3" ? "audio/mpeg" : fmt === "wav" ? "audio/wav" : fmt === "ogg" ? "audio/ogg" : fmt === "glb" ? "model/gltf-binary" : fmt === "mp4" ? "video/mp4" : "image/png";
      const a = document.createElement("a");
      a.href = `data:${mime};base64,${b64}`;
      a.download = r.file;
      a.click();
    } catch (e) {
      toast.error("Download failed", { description: String(e) });
    }
  };

  const presetOptions = useMemo(
    () => Object.entries(PICTURZ_PRESETS).map(([value, p]) => ({ value, label: p.label })),
    [],
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8">
      <PageHeader
        title="Picturz"
        description="Exact images from a scene spec, rendered natively on canvas — thumbnails, icons, GUI mockups, model cards — with presets, gradients, vignette and grain. ForgeGUI adds AI generation when your workspace key is connected. Everything lands in My Stuff → Picturz with its real format."
        right={
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "studio", label: "Studio", icon: <Camera className="size-3.5" /> },
              { value: "code", label: "Code", icon: <Code2 className="size-3.5" /> },
              { value: "forge", label: "ForgeGUI", icon: <Sparkles className="size-3.5" /> },
              { value: "gallery", label: "Gallery", icon: <Eye className="size-3.5" />, count: gallery.length },
            ]}
          />
        }
      />

      {tab === "studio" && <PicturzStudio onSaved={() => void loadGallery()} />}

      {(tab === "code") && (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_420px]">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-56" />
              <Select value={preset} onChange={(e) => setPreset(e.target.value as PicturzPreset)} className="w-60">
                {presetOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <label className="ml-auto flex cursor-pointer items-center gap-2 text-[12px] text-fg-3">
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="accent-[var(--cz-accent)]" />
                Live preview
              </label>
            </div>
            <Textarea
              value={specText}
              onChange={(e) => setSpecText(e.target.value)}
              rows={20}
              spellCheck={false}
              className="font-mono text-[11.5px] leading-relaxed"
              placeholder={'{\n  "width": 768, "height": 432,\n  "background": {"type":"gradient","from":"#274b8f","to":"#e8862a"},\n  "title": "MY ADVENTURE",\n  "shapes": [{ "kind": "circle", "x": 0.8, "y": 0.2, "r": 0.1, "fill": "#ffd166" }]\n}'}
            />
            {specError && <div className="text-[11.5px] text-danger">{specError}</div>}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-fg-4">
              <span>Same spec → same pixels, every time.</span>
              <span>Coordinates: pixels, or 0–1 fractions of the canvas.</span>
              <span>Shapes: rect · circle · triangle · polygon · star · line · text · image.</span>
              <span>Max 4096×4096.</span>
            </div>
          </div>
          <Card className="flex flex-col gap-3 p-4">
            <div className="text-[12px] font-medium text-fg-2">Preview</div>
            <div className="grid min-h-[180px] place-items-center overflow-hidden rounded-xl bg-black/30">
              {preview ? <img src={preview} alt="Picturz preview" className="max-h-[380px] w-full object-contain" /> : <div className="flex flex-col items-center gap-2 text-fg-4"><ImagePlay className="size-8" /><span className="text-[12px]">Edit the spec to see it here</span></div>}
            </div>
            {busyMsg && <div className="flex items-center gap-2 text-[12px] text-fg-3"><LoaderCircle className="size-3.5 animate-spin" />{busyMsg}</div>}
            <div className="flex flex-col gap-2">
              <Button variant="primary" icon={busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} disabled={busy} onClick={() => void renderFromSpec(true)}>
                Render & save
              </Button>
              <Button variant="secondary" icon={<RefreshCcw className="size-3.5" />} disabled={busy} onClick={() => void renderFromSpec(false)}>
                Refresh preview
              </Button>
            </div>
            <div className="text-[11.5px] leading-relaxed text-fg-4">
              Tip: in chat, <span className="font-mono text-fg-3">@picturz</span> lets the agent write a scene spec and render it for you — thumbnails with real text, diagrams, screenshots of designs. Deterministic, unlimited, no key needed.
            </div>
          </Card>
        </div>
      )}

      {tab === "forge" && (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={forgeType} onChange={(e) => setForgeType(e.target.value)} className="w-44">
                {["thumbnail", "gui", "avatar", "icon", "clothing", "model_3d", "music", "sfx", "animation"].map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
              {forgeType === "thumbnail" && (
                <>
                  <Select value={forgePlatform} onChange={(e) => setForgePlatform(e.target.value)} className="w-36">
                    {["roblox", "minecraft", "fortnite", "unity"].map((t) => <option key={t} value={t}>{t}</option>)}
                  </Select>
                  <Select value={forgeStyle} onChange={(e) => setForgeStyle(e.target.value)} className="w-36">
                    {["auto", "default", "horror", "cartoony", "anime", "survival"].map((t) => <option key={t} value={t}>{t}</option>)}
                  </Select>
                </>
              )}
            </div>
            <Textarea value={forgePrompt} onChange={(e) => setForgePrompt(e.target.value)} rows={4} placeholder="A blocky avatar exploring a glowing cave, dramatic light…" />
            <div className="flex items-center gap-3">
              <Button variant="primary" icon={busy ? <LoaderCircle className="size-3.5 animate-spin" /> : undefined} disabled={busy} onClick={() => void doForge()}>
                {forgeKey ? "Generate with ForgeGUI" : "Connect ForgeGUI"}
              </Button>
              {busyMsg && <span className="flex items-center gap-2 text-[12px] text-fg-3"><LoaderCircle className="size-3.5 animate-spin" />{busyMsg} (polls every few seconds)</span>}
            </div>
            <div className="text-[11.5px] leading-relaxed text-fg-4">
              Uses your workspace credits (2 concurrent jobs, 10 writes/min). Outputs are downloaded authenticated and saved to My Stuff → Picturz with their real extension (.png, .jpg, .mp3, .glb…); nothing is mislabeled. No key? The canvas studio above is unlimited and exact.
            </div>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <div className="text-[12px] font-semibold text-fg">ForgeGUI connection</div>
            {forgeKey ? (
              <div className="text-[12px] leading-relaxed text-fg-3">Key connected (stored locally, sent only to forgegui.dev). Test it in <button className="text-accent hover:underline" onClick={() => setView("settings")}>Settings → ForgeGUI</button>.</div>
            ) : (
              <div className="text-[12px] leading-relaxed text-fg-3">No key yet. Create one at forgegui.dev → Dashboard → API Keys, then paste it in <button className="text-accent hover:underline" onClick={() => setView("settings")}>Settings → ForgeGUI</button>. Creatorz works fully without it.</div>
            )}
            <div className="flex gap-2">
              <Badge tone={forgeKey ? "ok" : "warn"}>{forgeKey ? "Connected" : "Not connected"}</Badge>
              <Badge>9 types</Badge>
              <Badge>credits apply</Badge>
            </div>
          </Card>
        </div>
      )}

      {tab === "gallery" && (
        <div className="mt-6">
          {gallery.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {gallery.map((r) => {
                const meta = (r.meta ?? {}) as Record<string, unknown>;
                const fmt = (r.format ?? r.file.split(".").pop() ?? "png").toLowerCase();
                const isImage = ["png", "jpg", "jpeg", "webp", "gif"].includes(fmt);
                return (
                  <Card key={r.id} className={cn("overflow-hidden")}>
                    {isImage && thumbs[r.id] ? <img src={thumbs[r.id]} alt={r.name} className="aspect-video w-full object-cover" /> : <div className="grid aspect-video place-items-center bg-white/[0.03] text-fg-4"><ImagePlay className="size-6" /><span className="ml-2 font-mono text-[11px] uppercase">{fmt}</span></div>}
                    <div className="p-3">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{r.name}</span>
                        <Badge>{String(meta.source ?? "code")}</Badge>
                        <Badge>{fmt}</Badge>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-fg-4">{fmtBytes(r.bytes)} · {timeAgo(r.at)}{meta.width ? ` · ${String(meta.width)}×${String(meta.height)}` : ""}</div>
                      <div className="mt-2 flex justify-end gap-1.5">
                        <Button size="xs" variant="ghost" icon={<Download className="size-3" />} onClick={() => void downloadRecord(r)}>Download</Button>
                        <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => void deleteRecord(r.id)}>Delete</Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Empty icon={<ImagePlay className="size-6" />} title="Gallery is empty" action={<Button size="sm" variant="primary" icon={<Save className="size-3.5" />} onClick={() => setTab("studio")}>Render your first image</Button>}>Render an image from a scene spec or generate one with ForgeGUI — it will show up here and in My Stuff.</Empty>
          )}
        </div>
      )}
    </div>
  );
}
