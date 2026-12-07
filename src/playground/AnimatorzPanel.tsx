import { useState } from "react";
import { toast } from "sonner";
import { Bone, Eye, EyeOff, LoaderCircle, Pause, Play, Plus, Trash2 } from "lucide-react";
import type { ProjectDoc } from "../store/doc";
import { useEditor } from "../store/editor";
import { useApp } from "../store/app";
import { executeTool } from "../engine/exec";
import { startGeneration } from "../agent/runner";
import { modelTriangles } from "../core/modelData";
import { fmtInt, cn } from "../lib/utils";
import { IconButton, Tip } from "../components/ui";
import { PanelSection } from "../components/Fields";
import { PartRow } from "./LeftPanel";

const TEMPLATES = [
  { id: "humanoid", label: "Humanoid", hint: "Two arms, two legs. R15 bone names." },
  { id: "quadruped", label: "Four legs", hint: "Spine, neck, tail and four legs." },
  { id: "chain", label: "Chain", hint: "Snakes, tails, tentacles, ropes." },
] as const;

const MOTIONS = ["Idle", "Walk", "Run", "Jump", "Attack", "Hit reaction", "Death", "Dance"];

export function AnimatorzPanel({ doc }: { doc: ProjectDoc }) {
  const p = doc.project;
  const showSkeleton = useEditor((s) => s.showSkeleton);
  const set = useEditor((s) => s.set);
  const [busy, setBusy] = useState<string | null>(null);
  const roots = p.parts.filter((x) => !x.parentId || !p.parts.some((o) => o.id === x.parentId));
  const rigged = p.parts.length > 1;
  const running = doc.gen.status === "running";
  const pb = doc.playback;

  const rig = async (template: string) => {
    setBusy(template);
    // let the button state paint before the solver takes the main thread
    await new Promise((r) => setTimeout(r, 30));
    const r = await executeTool(doc, "auto_rig", { template }, "user");
    setBusy(null);
    if (r.isError) toast.error("Could not fit the skeleton", { description: r.text });
    else toast.success("Skeleton fitted", { description: "Check the joints, then ask for motion." });
  };

  const animate = (what: string) => {
    if (running) return;
    const g = useApp.getState().settings.generation;
    void startGeneration(doc, { prompt: `${what} animation`, mode: "edit", review: g.autoReview, askQuestions: false }).catch(() => undefined);
    set({ rightPanel: true });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {p.model && (
          <div className="border-b border-line px-3 py-2.5">
            <div className="truncate text-[12px] text-fg-2">{p.model.source}</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-fg-4">{fmtInt(modelTriangles(p.model))} triangles</div>
          </div>
        )}
        {!rigged && (
          <PanelSection title="Fit a skeleton">
            <div className="flex flex-col gap-1">
              {TEMPLATES.map((t) => (
                <button key={t.id} disabled={!!busy} onClick={() => void rig(t.id)} className="flex items-center gap-2.5 rounded-md border border-line px-2.5 py-2 text-left transition-colors hover:border-line-3 disabled:opacity-50">
                  {busy === t.id ? <LoaderCircle className="size-3.5 shrink-0 animate-spin text-fg-3" /> : <Bone className="size-3.5 shrink-0 text-fg-3" />}
                  <span className="min-w-0">
                    <span className="block text-[12px] text-fg">{t.label}</span>
                    <span className="block text-[10.5px] leading-snug text-fg-4">{t.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-2 text-[11px] leading-relaxed text-fg-4">Unusual shape? Describe it in the AI panel and it will place the joints by hand.</div>
          </PanelSection>
        )}
        <PanelSection
          title={rigged ? `Skeleton · ${p.parts.length} bones` : "Parts"}
          right={
            <Tip content={showSkeleton ? "Hide bones in the viewport" : "Show bones in the viewport"}>
              <button onClick={() => set({ showSkeleton: !showSkeleton })} className={cn("grid size-5 place-items-center rounded", showSkeleton ? "text-fg-2" : "text-fg-4")} aria-label="Toggle skeleton">
                {showSkeleton ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
              </button>
            </Tip>
          }
        >
          <div className="-mx-1.5 max-h-[260px] overflow-y-auto">
            {roots.map((part) => (
              <PartRow key={part.id} doc={doc} part={part} depth={0} />
            ))}
          </div>
        </PanelSection>
        <PanelSection
          title="Animations"
          right={
            <Tip content="New animation">
              <button
                onClick={() =>
                  void executeTool(doc, "create_animation", { name: `Anim${p.animations.length + 1}`, duration: 1.5, loop: true, priority: "action" }, "user").then(() => {
                    pb.clipId = p.animations[p.animations.length - 1]?.id ?? null;
                    doc.touch(false);
                  })
                }
                className="grid size-5 place-items-center rounded text-fg-3 hover:text-fg"
                aria-label="New animation"
              >
                <Plus className="size-3.5" />
              </button>
            </Tip>
          }
        >
          {p.animations.length === 0 && <div className="text-[11.5px] leading-relaxed text-fg-4">None yet.</div>}
          <div className="-mx-1.5 flex flex-col">
            {p.animations.map((c) => {
              const on = pb.clipId === c.id;
              const playing = on && pb.playing;
              return (
                <div key={c.id} className={cn("group flex h-7 items-center gap-1.5 rounded-md pl-1 pr-1", on ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}>
                  <IconButton
                    size="xs"
                    label={playing ? "Pause" : "Play"}
                    onClick={() => {
                      if (!on) {
                        pb.clipId = c.id;
                        pb.time = 0;
                        pb.playing = true;
                      } else pb.playing = !pb.playing;
                      doc.touch(false);
                    }}
                  >
                    {playing ? <Pause className="size-3" /> : <Play className="size-3" />}
                  </IconButton>
                  <button
                    onClick={() => {
                      pb.clipId = c.id;
                      pb.time = 0;
                      doc.touch(false);
                    }}
                    className={cn("min-w-0 flex-1 truncate text-left text-[12px]", on ? "text-fg" : "text-fg-2")}
                  >
                    {c.name}
                  </button>
                  <span className="font-mono text-[10px] text-fg-4 group-hover:hidden">{c.duration.toFixed(2)}</span>
                  <IconButton size="xs" label="Delete" className="hidden group-hover:inline-flex" onClick={() => void executeTool(doc, "delete_animation", { animation: c.id }, "user")}>
                    <Trash2 className="size-3" />
                  </IconButton>
                </div>
              );
            })}
          </div>
        </PanelSection>
        <PanelSection title="Ask the AI for">
          <div className="flex flex-wrap gap-1">
            {MOTIONS.map((m) => (
              <button key={m} disabled={running} onClick={() => animate(m)} className="h-6 rounded-md border border-line px-2 text-[11.5px] text-fg-2 transition-colors hover:border-line-3 hover:text-fg disabled:opacity-40">
                {m}
              </button>
            ))}
          </div>
        </PanelSection>
      </div>
    </div>
  );
}
