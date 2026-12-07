import { type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowRight, Blend, Box, Check, Download, Eye, FolderOpen, Info, Paintbrush, Plug, Trash2 } from "lucide-react";
import { useApp, ACCENTS, type AccentId, type Settings as S } from "../store/app";
import { useCatalog } from "../providers/catalog";
import { ipc, isTauri } from "../lib/ipc";
import { SIZES } from "../agent/prompts";
import { agentLabel } from "../agent/runner";
import { AgentLogo } from "../components/ProviderLogo";
import { LocalModelField } from "../components/ModelPicker";
import { Button, Field, Input, Select, Switch, Textarea } from "../components/ui";
import { LogoMark, Wordmark } from "../components/Logo";
import { cn } from "../lib/utils";

function Section({ id, icon, title, description, children }: { id: string; icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 grid size-8 place-items-center rounded-[10px] bg-white/[0.05] text-fg-2">{icon}</span>
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-[12.5px] text-fg-3">{description}</p>}
        </div>
      </div>
      <div className="surface flex flex-col divide-y divide-line overflow-hidden rounded-2xl">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, stack }: { label: ReactNode; hint?: ReactNode; children: ReactNode; stack?: boolean }) {
  return (
    <div className={cn("flex gap-6 px-5 py-4", stack ? "flex-col gap-2.5" : "items-center justify-between")}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-fg">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-snug text-fg-3">{hint}</div>}
      </div>
      <div className={cn(stack ? "" : "shrink-0")}>{children}</div>
    </div>
  );
}

export function Settings() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const paths = useApp((s) => s.paths);
  const bridge = useApp((s) => s.bridge);
  const setView = useApp((s) => s.setView);
  const total = useCatalog((s) => s.providers.length);
  const sub = <K extends keyof S>(k: K, patch: Partial<S[K]>) => update({ [k]: { ...(settings[k] as object), ...patch } } as Partial<S>);
  const label = agentLabel(settings.agent);
  const nav: [string, string][] = [
    ["ai", "AI & providers"],
    ["appearance", "Appearance"],
    ["generation", "Generation"],
    ["viewport", "Viewport"],
    ["export", "Export"],
    ["blender", "Blender"],
    ["data", "Data & about"],
  ];

  return (
    <div className="flex h-full min-h-0">
      <nav className="w-[220px] shrink-0 px-5 pt-10">
        <div className="mb-4 px-2.5 text-[20px] font-semibold tracking-[-0.03em] text-fg">Settings</div>
        {nav.map(([id, l]) => (
          <a key={id} href={`#${id}`} className="block rounded-[9px] px-2.5 py-[7px] text-[13px] text-fg-3 transition-colors hover:bg-white/[0.04] hover:text-fg">
            {l}
          </a>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-12 px-8 pb-28 pt-10">
          <Section id="ai" icon={<Plug className="size-4" />} title="AI & providers" description="Choose which agent builds your assets.">
            <button onClick={() => setView("providers")} className="group flex items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.02]">
              <AgentLogo agent={settings.agent} size={40} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-fg">{label.title}</div>
                <div className="text-[12px] text-fg-3">{label.subtitle}</div>
              </div>
              <span className="flex items-center gap-1.5 text-[12.5px] text-fg-2 group-hover:text-fg">
                Manage {total || ""} providers <ArrowRight className="size-3.5" />
              </span>
            </button>
            {(["claude", "codex"] as const).map((id) => (
              <Row key={id} label={<span className="flex items-center gap-2"><AgentLogo agent={{ kind: id }} size={20} />{id === "claude" ? "Claude Code" : "Codex"} model</span>} hint={id === "claude" ? "Claude Code aliases, every current Claude version (refreshed from the live catalog) and the models set in your Claude Code config." : "Your ChatGPT plan's models, fetched live through `codex debug models`."} stack>
                <LocalModelField agent={id} />
              </Row>
            ))}
          </Section>

          <Section id="appearance" icon={<Paintbrush className="size-4" />} title="Appearance">
            <Row label="Accent color" hint="Used for highlights, buttons and the brand gradient." stack>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(ACCENTS) as AccentId[]).map((id) => {
                  const on = settings.appearance.accent === id;
                  return (
                    <button
                      key={id}
                      onClick={() => sub("appearance", { accent: id })}
                      className={cn("flex items-center gap-2 rounded-xl py-1.5 pl-1.5 pr-3 text-[12.5px] transition-all", on ? "bg-white/[0.08] text-fg shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg")}
                    >
                      <span className="grid size-6 place-items-center rounded-lg" style={{ background: `linear-gradient(135deg, ${ACCENTS[id].a}, ${ACCENTS[id].b})` }}>
                        {on && <Check className="size-3.5 text-white mix-blend-difference" />}
                      </span>
                      {ACCENTS[id].label}
                    </button>
                  );
                })}
              </div>
            </Row>
            <Row label="Animations" hint="Interface transitions, marquee and hover motion.">
              <Switch checked={settings.appearance.motion} onChange={(v) => sub("appearance", { motion: v })} />
            </Row>
            <Row label="Compact sidebar">
              <Switch checked={settings.sidebarCollapsed} onChange={(v) => update({ sidebarCollapsed: v })} />
            </Row>
            <Row label="More room in the studios" hint="The sidebar collapses while you work in a studio.">
              <Switch checked={settings.appearance.autoCollapse} onChange={(v) => sub("appearance", { autoCollapse: v })} />
            </Row>
          </Section>

          <Section id="generation" icon={<Box className="size-4" />} title="Generation" description="Defaults for new assets.">
            <Row label="Ask questions before building" hint="The agent asks 1 to 10 short questions about your goals, style and details before it starts a new asset.">
              <Switch checked={settings.generation.askQuestions} onChange={(v) => sub("generation", { askQuestions: v })} />
            </Row>
            <Row label="Default size">
              <Select value={settings.generation.size} onChange={(e) => sub("generation", { size: e.target.value })} className="w-56">
                {SIZES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} (~{s.voxels} voxels)
                  </option>
                ))}
              </Select>
            </Row>
            <Row label="Rig & animate by default" hint="Characters, creatures and vehicles get parts, pivots and animations.">
              <Switch checked={settings.generation.animate} onChange={(v) => sub("generation", { animate: v })} />
            </Row>
            <Row label="Self-review pass" hint="The AI renders and critiques its own work before finishing.">
              <Switch checked={settings.generation.autoReview} onChange={(v) => sub("generation", { autoReview: v })} />
            </Row>
            <Row label="Context saver" hint="Keep project context between generations and when switching models.">
              <Switch checked={settings.generation.contextSaver} onChange={(v) => sub("generation", { contextSaver: v })} />
            </Row>
            <Row label="Custom instructions" hint="Added to every agent's instructions: art direction, language, constraints." stack>
              <Textarea rows={4} value={settings.generation.customInstructions} onChange={(e) => sub("generation", { customInstructions: e.target.value })} placeholder="e.g. Always use a warm, saturated palette and keep assets under 20k voxels. Answer in French." />
            </Row>
          </Section>

          <Section id="viewport" icon={<Eye className="size-4" />} title="Viewport">
            {(
              [
                ["ao", "Ambient occlusion", "Per-vertex voxel AO for depth"],
                ["shadows", "Shadows", "Soft directional shadows on the ground"],
                ["bloom", "Bloom & tone mapping", "Glow for neon materials"],
                ["grid", "Ground grid", "Infinite voxel grid"],
                ["autoFocus", "Follow the AI", "Re-frame the camera while the asset grows"],
                ["popEffect", "Build effect", "Flash newly placed voxels"],
              ] as [keyof S["viewport"], string, string][]
            ).map(([k, l, hint]) => (
              <Row key={k} label={l} hint={hint}>
                <Switch checked={settings.viewport[k]} onChange={(v) => sub("viewport", { [k]: v } as Partial<S["viewport"]>)} />
              </Row>
            ))}
          </Section>

          <Section id="export" icon={<Download className="size-4" />} title="Export">
            <Row label="Roblox studs per voxel" hint="0.25 → a 32-voxel character is 8 studs tall">
              <Input type="number" step={0.05} value={settings.export.studsPerVoxel} onChange={(e) => sub("export", { studsPerVoxel: Number(e.target.value) || 0.25 })} className="w-28 font-mono" />
            </Row>
            <Row label="Mesh units per voxel" hint="glTF / OBJ / PLY (meters)">
              <Input type="number" step={0.05} value={settings.export.meshScale} onChange={(e) => sub("export", { meshScale: Number(e.target.value) || 0.1 })} className="w-28 font-mono" />
            </Row>
          </Section>

          <Section id="blender" icon={<Blend className="size-4" />} title="Blender MCP" description="Optional. Lets agents also drive Blender for renders or remeshing.">
            <Row label="Enable Blender MCP for agents" hint="Requires Blender with the blender-mcp add-on (github.com/ahujasid/blender-mcp) and uv.">
              <Switch checked={settings.blender.enabled} onChange={(v) => sub("blender", { enabled: v })} />
            </Row>
            {settings.blender.enabled && (
              <div className="grid grid-cols-2 gap-3 px-5 py-4">
                <Field label="Command">
                  <Input value={settings.blender.command} onChange={(e) => sub("blender", { command: e.target.value })} className="font-mono text-[12px]" />
                </Field>
                <Field label="Arguments">
                  <Input value={settings.blender.args} onChange={(e) => sub("blender", { args: e.target.value })} className="font-mono text-[12px]" />
                </Field>
              </div>
            )}
          </Section>

          <Section id="data" icon={<Info className="size-4" />} title="Data & about">
            {paths ? (
              (
                [
                  ["Projects", paths.projects],
                  ["Exports", paths.exports],
                  ["Agent workspaces", paths.workspaces],
                  ["App data", paths.data],
                ] as [string, string][]
              ).map(([l, p]) => (
                <Row key={l} label={l} hint={<span className="selectable font-mono text-[11px]">{p}</span>}>
                  <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => void ipc.openPath(p)}>
                    Open
                  </Button>
                </Row>
              ))
            ) : (
              <Row label="Storage" hint="Running in a browser preview: data is stored in localStorage.">
                <span />
              </Row>
            )}
            {isTauri && (
              <Row label="Agent workspaces" hint="Temporary folders where Claude Code / Codex run with the skills.">
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void ipc.clearWorkspaces().then(() => toast.success("Agent workspaces cleared"))}>
                  Clear
                </Button>
              </Row>
            )}
            <div className="flex items-center gap-4 px-5 py-5">
              <LogoMark className="size-11" />
              <div className="flex-1">
                <Wordmark className="text-[16px]" />
                <div className="text-[12px] text-fg-3">Version 1.1.0 · AI voxel asset studio{bridge ? ` · MCP bridge on port ${bridge.port}` : ""}</div>
              </div>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
