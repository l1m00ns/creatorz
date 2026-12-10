import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowUp, Box, Check, FileUp, Users } from "lucide-react";
import { useApp, type AgentChoice } from "../store/app";
import type { Studio } from "../core/types";
import { useCatalog } from "../providers/catalog";
import { SIZES, TEMPLATES } from "../agent/prompts";
import { agentLabel, launchSquad, providerReady } from "../agent/runner";
import { IMPORT_ACCEPT } from "../engine/importModel";
import { ModelPicker, useConnectedProviders } from "../components/ModelPicker";
import { ModePicker } from "../components/ModePicker";
import { AgentLogo } from "../components/ProviderLogo";
import { STUDIOS } from "../components/StudioSwitch";
import { Button, Popover, PopoverContent, PopoverTrigger, StatusDot, Switch, Textarea, Tip } from "../components/ui";
import { cn, fmtInt, timeAgo } from "../lib/utils";

function nameFromPrompt(p: string) {
  const words = p
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(the|and|with|une|des|les|avec|for|pour|that|this|style|roblox|voxel|very|tres|très|dans|sur)$/i.test(w))
    .slice(0, 3);
  const n = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return n || "New asset";
}

const sameAgent = (a: AgentChoice, b: AgentChoice) => a.kind === b.kind && (a.kind !== "api" || (b.kind === "api" && a.provider === b.provider && a.model === b.model));
const MAX_SQUAD = 6;

/** Multi-agent: pick several agents that build the same brief in parallel, each in its own tab. */
function SquadPicker() {
  const squad = useApp((s) => s.settings.squad);
  const agent = useApp((s) => s.settings.agent);
  const favorites = useApp((s) => s.settings.favoriteModels);
  const update = useApp((s) => s.updateSettings);
  useApp((s) => s.providers);
  useApp((s) => s.localModels);
  const connected = useConnectedProviders();
  const candidates = useMemo(() => {
    const list: AgentChoice[] = [{ kind: "claude" }, { kind: "codex" }, { kind: "opencode" }];
    const add = (a: AgentChoice) => {
      if (!list.some((x) => sameAgent(x, a))) list.push(a);
    };
    // Freebuff is a first-class agent: its account models join the squad beside the local CLIs.
    const freebuff = connected.find((p) => p.id === "freebuff");
    if (freebuff?.models.length) add({ kind: "api", provider: "freebuff", model: freebuff.models[0].id });
    if (agent.kind === "api") add(agent);
    for (const s of squad) add(s);
    for (const f of favorites) {
      const i = f.indexOf("::");
      const provider = f.slice(0, i);
      if (connected.some((p) => p.id === provider)) add({ kind: "api", provider, model: f.slice(i + 2) });
    }
    return list;
  }, [agent, squad, favorites, connected]);
  const on = (a: AgentChoice) => squad.some((x) => sameAgent(x, a));
  const toggle = (a: AgentChoice) => update({ squad: on(a) ? squad.filter((x) => !sameAgent(x, a)) : [...squad, a].slice(-MAX_SQUAD) });
  const active = squad.filter((a) => providerReady(a).ok);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="inline-flex h-7 items-center gap-2 rounded-md pl-1 pr-2 text-left transition-colors hover:bg-white/[0.06]">
          <span className="flex -space-x-1.5">
            {squad.slice(0, 4).map((a, i) => (
              <span key={i} className="rounded-[6px] ring-2 ring-[#111113]">
                <AgentLogo agent={a} size={20} />
              </span>
            ))}
          </span>
          <span className="text-[12px] text-fg">{squad.length} agents</span>
          {active.length < squad.length && <span className="text-[11px] text-warn">{squad.length - active.length} not ready</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] p-1.5">
        <div className="px-2.5 pb-1 pt-1.5 text-[12.5px] font-medium text-fg">Multi-agent</div>
        <div className="px-2.5 pb-2 text-[11.5px] leading-relaxed text-fg-3">Each agent builds the same brief at the same time, in its own tab. Keep the one you prefer.</div>
        <div className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto">
          {candidates.map((a, i) => {
            const l = agentLabel(a);
            const ready = providerReady(a);
            const sel = on(a);
            return (
              <button key={i} onClick={() => toggle(a)} className={cn("flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-white/[0.04]", sel && "bg-white/[0.05]")}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-[4px] border", sel ? "border-fg bg-fg text-bg" : "border-line-3")}>{sel && <Check className="size-3" />}</span>
                <AgentLogo agent={a} size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-fg">{l.title}</span>
                  <span className="block truncate text-[10.5px] text-fg-4">{ready.ok ? l.subtitle : ready.reason}</span>
                </span>
                <StatusDot tone={ready.ok ? "ok" : "idle"} />
              </button>
            );
          })}
        </div>
        <div className="border-t border-line px-2.5 pb-1 pt-2 text-[10.5px] text-fg-4">Up to {MAX_SQUAD} agents. Star models in the picker to add them here.</div>
      </PopoverContent>
    </Popover>
  );
}

const PLACEHOLDER: Record<Studio, string> = {
  model: "A baby dragon with mint scales, stubby wings and a curled tail",
  animatorz: "",
  soundz: "A heavy iron door slamming in a stone corridor",
  visualz: "A blue sword slash with sparks flying off the edge",
  roblox: "Add a shop GUI that sells the sword for 100 coins, with a server check",
};

const EXAMPLES: Record<Exclude<Studio, "animatorz">, { label: string; prompt: string }[]> = {
  roblox: [
    { label: "Wire my asset", prompt: "Send the asset to Studio, make it an NPC that plays its idle and walks between two points" },
    { label: "Find bugs", prompt: "Read the scripts of the place, find what can break and fix it" },
    { label: "Sword combat", prompt: "Make the sword a Tool: swing animation, slash effect, hit sound, damage on the server" },
    { label: "Leaderboard", prompt: "Add a leaderstats with coins saved in a DataStore" },
  ],
  model: TEMPLATES.map((t) => ({ label: t.label, prompt: t.prompt })),
  soundz: [
    { label: "Sword on shield", prompt: "A steel sword hitting a steel shield, with a short metallic ring" },
    { label: "Footsteps", prompt: "Three variations of a footstep on wet stone" },
    { label: "Coin pickup", prompt: "A bright, short coin pickup sound for a platformer" },
    { label: "Boss roar", prompt: "A huge monster roar in a cave, low and rough" },
    { label: "UI set", prompt: "A set of four UI sounds: click, hover, confirm and error, in the same family" },
    { label: "Explosion", prompt: "A big explosion with a long rumbling tail" },
  ],
  visualz: [
    { label: "Ground slam", prompt: "A heavy ground slam with a dust ring and flying rocks" },
    { label: "Fire aura", prompt: "A looping fire aura around a boss" },
    { label: "Healing", prompt: "Green healing rings rising from the floor with small sparkles" },
    { label: "Lightning", prompt: "A lightning strike with branches and a bright impact" },
    { label: "Sword slash", prompt: "A fast blue sword slash with sparks" },
    { label: "Level up", prompt: "A golden level up pillar with stars" },
  ],
};

export function Home() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const library = useApp((s) => s.library);
  const openProject = useApp((s) => s.openProject);
  const newProject = useApp((s) => s.newProject);
  const setView = useApp((s) => s.setView);
  const importModel = useApp((s) => s.importModel);
  const loadCatalog = useCatalog((s) => s.load);
  const [prompt, setPrompt] = useState("");
  const [multi, setMulti] = useState(false);
  const [studio, setStudio] = useState<Studio>("model");
  const file = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const gen = settings.generation;

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const generate = () => {
    const p = prompt.trim();
    if (!p) return;
    if (multi && studio === "model") {
      void launchSquad(p, settings.squad, { size: gen.size, animate: gen.animate, review: gen.autoReview }, nameFromPrompt(p)).then((docs) => docs.length && setPrompt(""));
      return;
    }
    const ready = providerReady(settings.agent);
    if (!ready.ok) {
      toast.error("Model unavailable", { description: ready.reason, action: { label: "Providers", onClick: () => setView("providers") } });
      return;
    }
    const doc = newProject(nameFromPrompt(p));
    if (studio !== "model") {
      doc.project.settings.studio = studio;
      doc.touch(false);
    }
    useApp.setState({ pendingPrompt: { docId: doc.id, prompt: p } });
    setPrompt("");
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[960px] flex-col gap-10 px-10 pb-16 pt-14">
        <section>
          <div className="mb-2 flex items-center gap-0.5">
            {STUDIOS.map((s) => (
              <button
                key={s.id}
                onClick={() => setStudio(s.id)}
                className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] transition-colors", studio === s.id ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2")}
              >
                <s.icon className="size-3.5" />
                {s.label}
              </button>
            ))}
          </div>
          {studio === "animatorz" ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) void importModel(f);
              }}
              className="flex items-center gap-4 rounded-lg border border-dashed border-line-3 bg-panel px-5 py-8"
            >
              <input
                ref={file}
                type="file"
                accept={IMPORT_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importModel(f);
                  e.target.value = "";
                }}
              />
              <FileUp className="size-5 shrink-0 text-fg-3" />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium text-fg">Drop a model to animate</div>
                <div className="mt-0.5 text-[12px] text-fg-3">GLB, glTF, FBX, OBJ, STL or PLY. No skeleton needed.</div>
              </div>
              <Button variant="secondary" onClick={() => setView("animatorz")}>
                From library
              </Button>
              <Button variant="white" onClick={() => file.current?.click()}>
                Choose a file
              </Button>
            </div>
          ) : (
            <div className="rounded-lg bg-panel shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09)] transition-shadow focus-within:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]">
              <Textarea
                ref={area}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
                    e.preventDefault();
                    generate();
                  }
                }}
                rows={3}
                autoFocus
                placeholder={PLACEHOLDER[studio]}
                className="bg-transparent px-3.5 pt-3 text-[14px] shadow-none hover:shadow-none focus:bg-transparent focus:shadow-none"
              />
              <div className="flex flex-wrap items-center gap-1.5 px-2 pb-2 pt-1">
                {studio === "model" && (
                  <>
                    <ModePicker value={gen.mode} onChange={(mode) => update({ generation: { ...gen, mode } })} />
                    <select
                      value={gen.size}
                      onChange={(e) => update({ generation: { ...gen, size: e.target.value } })}
                      className="h-7 rounded-md bg-transparent px-1.5 text-[12px] text-fg-2 outline-none hover:bg-white/[0.06] hover:text-fg [&>option]:bg-panel-2"
                      aria-label="Size"
                    >
                      {SIZES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <label className="flex h-7 items-center gap-2 rounded-md px-2 text-[12px] text-fg-2 hover:bg-white/[0.04]">
                      <Switch size="sm" checked={gen.animate} onChange={(v) => update({ generation: { ...gen, animate: v } })} />
                      Animate
                    </label>
                  </>
                )}
                <Tip content={multi && studio === "model" ? "Agents start right away in multi-agent mode" : "The AI asks about what is unclear before it starts"}>
                  <label className={cn("flex h-7 items-center gap-2 rounded-md px-2 text-[12px] text-fg-2 hover:bg-white/[0.04]", multi && studio === "model" && "opacity-50")}>
                    <Switch size="sm" checked={gen.askQuestions && !(multi && studio === "model")} onChange={(v) => update({ generation: { ...gen, askQuestions: v } })} />
                    Questions
                  </label>
                </Tip>
                <div className="mx-1 h-4 w-px bg-line-2" />
                {multi && studio === "model" ? <SquadPicker /> : <ModelPicker variant="ghost" />}
                {studio === "model" && (
                  <Tip content={multi ? "Back to one agent" : "Several AIs build the same brief in parallel"}>
                    <button onClick={() => setMulti(!multi)} className={cn("flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors", multi ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.06] hover:text-fg")}>
                      <Users className="size-3.5" />
                      Multi-agent
                    </button>
                  </Tip>
                )}
                <div className="flex-1" />
                <button onClick={generate} disabled={!prompt.trim()} className="grid size-8 place-items-center rounded-md bg-fg text-bg transition-colors hover:bg-white disabled:opacity-25" aria-label="Start">
                  <ArrowUp className="size-4" />
                </button>
              </div>
            </div>
          )}
          {studio !== "animatorz" && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1">
              {EXAMPLES[studio].map((t) => (
                <button
                  key={t.label}
                  onClick={() => {
                    setPrompt(t.prompt);
                    area.current?.focus();
                  }}
                  className="h-6 rounded-md px-2 text-[12px] text-fg-3 transition-colors hover:bg-white/[0.05] hover:text-fg"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-medium text-fg">Recent</h2>
            {library.length > 8 && (
              <button onClick={() => setView("library")} className="text-[12px] text-fg-3 hover:text-fg">
                All {library.length}
              </button>
            )}
          </div>
          {library.length === 0 ? (
            <div className="rounded-lg border border-line px-4 py-5 text-[12.5px] text-fg-3">Nothing yet. What you make is saved here.</div>
          ) : (
            <div className="grid grid-cols-4 gap-2.5">
              {library.slice(0, 8).map((p) => (
                <button key={p.id} onClick={() => void openProject(p.id)} className="flex flex-col overflow-hidden rounded-lg border border-line text-left transition-colors hover:border-line-3">
                  <div className="relative aspect-[4/3] bg-[#101012]">{p.thumbnail ? <img src={p.thumbnail} alt="" className="absolute inset-0 size-full object-contain p-2.5" /> : <Box className="absolute inset-0 m-auto size-6 text-fg-4" />}</div>
                  <div className="flex flex-col gap-0.5 border-t border-line px-2.5 py-2">
                    <span className="truncate text-[12.5px] text-fg">{p.name}</span>
                    <span className="flex items-center gap-2 overflow-hidden whitespace-nowrap text-[10.5px] text-fg-4">
                      <span>{timeAgo(p.updatedAt)}</span>
                      {(p.triangles ?? 0) > 0 && <span className="font-mono">{fmtInt(p.triangles!)} tris</span>}
                      {p.animations > 0 && <span>{p.animations} anim</span>}
                      {(p.sounds ?? 0) > 0 && <span>{p.sounds} snd</span>}
                      {(p.effects ?? 0) > 0 && <span>{p.effects} fx</span>}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
