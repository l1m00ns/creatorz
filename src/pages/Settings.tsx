import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  ArrowRight, Blend, Box, Bug, Check, Coins, Download, Eye, FolderOpen, Gauge, GitBranch, Globe, Info, KeyRound, Link2, LogOut, Palette, Plug, Puzzle,
  Server, ShieldCheck, Sparkles, Trash2, UserRound, Wand2,
} from "lucide-react";
import { useApp, ACCENTS, THEMES, type AccentId, type AgentChoice, type Settings as S, type ThemeId } from "../store/app";
import { useCatalog, modelsOf } from "../providers/catalog";
import { useQuota } from "../store/quota";
import { useAuth, avatarUrl, DISCORD_REDIRECT_URI, DEFAULT_DISCORD_CLIENT_ID } from "../store/auth";
import { useDevTools } from "../components/DevTools";
import { ipc, isTauri } from "../lib/ipc";
import { GitHubTab } from "./GitHubTab";
import { SIZES } from "../agent/prompts";
import { agentLabel } from "../agent/runner";
import { AgentLogo } from "../components/ProviderLogo";
import { LocalModelField } from "../components/ModelPicker";
import { LanguagePicker } from "../components/LanguagePicker";
import { useT } from "../i18n";
import { Button, Field, Input, Select, Switch, Textarea } from "../components/ui";
import { LogoMark, Wordmark } from "../components/Logo";
import { cn } from "../lib/utils";
import { logger } from "../lib/logger";
import type { LogLevel } from "../lib/logger";

type TabId = "account" | "models" | "usage" | "appearance" | "generation" | "bridges" | "roblox" | "github" | "forgegui" | "developer" | "data";

const TABS: { id: TabId; label: string; icon: typeof Box }[] = [
  { id: "account", label: "Account", icon: UserRound },
  { id: "models", label: "Models", icon: Plug },
  { id: "usage", label: "Usage & eco", icon: Coins },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "generation", label: "Generation", icon: Box },
  { id: "bridges", label: "Bridges & MCP", icon: Link2 },
  { id: "roblox", label: "Roblox", icon: Server },
  { id: "github", label: "GitHub & updates", icon: GitBranch },
  { id: "forgegui", label: "ForgeGUI", icon: Sparkles },
  { id: "developer", label: "Developer", icon: Bug },
  { id: "data", label: "Data & about", icon: Info },
];

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-start gap-3">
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

function fmt(n: number) {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function ForgeGuiTab({ settings, sub }: { settings: S; sub: <K extends keyof S>(k: K, patch: Partial<S[K]>) => void }) {
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const key = settings.forgegui.apiKey.trim();
  const test = async () => {
    if (!key) { toast.error("Add your ForgeGUI API key first"); return; }
    if (!isTauri) { toast.error("ForgeGUI needs the desktop app"); return; }
    setBusy(true); setAccount(null);
    try {
      const r = await ipc.forgeguiRequest({ apiKey: key, method: "GET", path: "/api/v1/account" });
      const body = typeof r.body === "object" && r.body !== null ? (r.body as Record<string, unknown>) : {};
      const credits = (body.credits as Record<string, unknown> | undefined)?.available;
      const eligible = body.generation_eligible;
      setAccount(r.ok ? `Connected — ${credits !== undefined ? `${credits} credits available` : "key accepted"}${eligible === false ? " (workspace is not eligible to generate)" : ""}` : `ForgeGUI answered ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);
      if (r.ok) toast.success("ForgeGUI connected");
    } catch (e) {
      setAccount(`Could not reach ForgeGUI: ${String(e)}`);
    } finally { setBusy(false); }
  };
  return (
    <>
      <Section icon={<Sparkles className="size-4" />} title="ForgeGUI" description="Generate thumbnails, GUIs, icons, avatars, 3D models, music, SFX and animations from text — billed on your ForgeGUI workspace credits.">
        <Row label="ForgeGUI API key" hint="Created at forgegui.dev → Dashboard → API Keys. Stored locally only, sent only to forgegui.dev through the app's locked proxy. Leave empty to disable — Creatorz works normally without it." stack>
          <Input type="password" value={settings.forgegui.apiKey} onChange={(e) => sub("forgegui", { apiKey: e.target.value })} placeholder="Paste a ForgeGUI workspace API key" className="font-mono text-[12px]" />
        </Row>
        <Row label="Test connection" hint="Calls GET /api/v1/account with your key and shows your credit balance.">
          <Button size="sm" variant="white" icon={<Check className="size-3.5" />} loading={busy} onClick={() => void test()}>
            Test
          </Button>
        </Row>
        {account && <div className="px-5 py-3 text-[12px] text-fg-3">{account}</div>}
      </Section>
      <Section icon={<Info className="size-4" />} title="How it is used">
        <Row label="From the chat" hint="Type @picturz in a brief: the agent generates an image with code (Picturz) or, when a key is set, calls ForgeGUI generations — thumbnails, icons, GUIs, avatars, clothing, 3D models, music, SFX and R15 animations.">
          <span className="text-[11.5px] text-fg-4"> Picturz page · tools</span>
        </Row>
        <Row label="Results" hint="Every generated file lands in My Stuff → Picturz so you can reuse it in Designz, Soundz, Studio or as a reference image.">
          <span className="text-[11.5px] text-fg-4">automatic</span>
        </Row>
        <Row label="Limits (ForgeGUI)" hint="10 writes + 120 reads per minute, 2 active generations, Idempotency-Key required on POST. Errors are structured (401 bad key, 402 credits, 403 paid access) and shown as-is.">
          <span className="text-[11.5px] text-fg-4">forgegui.dev/api/v1</span>
        </Row>
      </Section>
    </>
  );
}

export function Settings() {
  const t = useT();
  const [tab, setTab] = useState<TabId>("account");
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const paths = useApp((s) => s.paths);
  const bridge = useApp((s) => s.bridge);
  const setView = useApp((s) => s.setView);
  const catalog = useCatalog((s) => s.providers);
  const sub = <K extends keyof S>(k: K, patch: Partial<S[K]>) => update({ [k]: { ...(settings[k] as object), ...patch } } as Partial<S>);
  const label = agentLabel(settings.agent);

  return (
    <div className="flex h-full min-h-0">
      <nav className="flex w-[224px] shrink-0 flex-col gap-0.5 px-4 pt-10">
        <div className="mb-4 px-2.5 text-[20px] font-semibold tracking-[-0.03em] text-fg">Settings</div>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-[9px] px-2.5 text-[12.5px] transition-colors",
              tab === t.id ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg",
            )}
          >
            <t.icon className="size-3.5 shrink-0" />
            {t.label}
          </button>
        ))}
        <div className="mt-auto mb-4 rounded-xl bg-white/[0.025] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <div className="text-[11px] font-medium text-fg-2">Eco mode</div>
          <div className="mt-0.5 text-[10.5px] leading-snug text-fg-4">Shorter prompts, batched calls, fewer renders.</div>
          <div className="mt-2">
            <Switch size="sm" checked={settings.economy.enabled} onChange={(v) => sub("economy", { enabled: v })} />
          </div>
        </div>
      </nav>

      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[780px] flex-col gap-10 px-8 pb-28 pt-10">
          {tab === "account" && <AccountTab />}

          {tab === "models" && (
            <>
              <Section icon={<Plug className="size-4" />} title="Active agent" description="What builds your assets right now.">
                <button onClick={() => setView("providers")} className="group flex items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.02]">
                  <AgentLogo agent={settings.agent} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-fg">{label.title}</div>
                    <div className="text-[12px] text-fg-3">{label.subtitle}</div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[12.5px] text-fg-2 group-hover:text-fg">
                    Manage {catalog.length} providers <ArrowRight className="size-3.5" />
                  </span>
                </button>
                {(["claude", "codex", "opencode"] as const).map((id) => (
                  <Row
                    key={id}
                    label={
                      <span className="flex items-center gap-2">
                        <AgentLogo agent={{ kind: id }} size={20} />
                        {id === "claude" ? "Claude Code" : id === "codex" ? "Codex" : "OpenCode"} model
                      </span>
                    }
                    hint={
                      id === "claude"
                        ? "Aliases, every current Claude version, and the models set in your Claude Code config."
                        : id === "codex"
                          ? "Your ChatGPT plan's models, fetched through `codex debug models`."
                          : "Every model \`opencode models\` lists: Zen free models and whatever you connected with `opencode auth login`."
                    }
                    stack
                  >
                    <LocalModelField agent={id} />
                  </Row>
                ))}
                <Row label="Claude Code permission mode" hint="Auto accepts Creatorz tool calls without prompting. Change it if you want Claude Code to ask, plan, or accept file edits instead.">
                  <Select
                    value={settings.claude.permissionMode ?? "auto"}
                    onChange={(e) => sub("claude", { permissionMode: e.target.value as S["claude"]["permissionMode"] })}
                    className="w-52"
                  >
                    <option value="auto">Auto · no prompts (default)</option>
                    <option value="default">Ask every time</option>
                    <option value="acceptEdits">Auto-accept edits</option>
                    <option value="plan">Plan only</option>
                    <option value="bypassPermissions">Bypass permissions</option>
                  </Select>
                </Row>
              </Section>

              <Section icon={<ShieldCheck className="size-4" />} title="Fallback model" description="Used once when the chosen model is unavailable or fails before finishing.">
                <Row label="Second choice" hint="It receives the same brief and the notes attached to it. The chat says when a fallback ran." stack>
                  <FallbackPicker />
                </Row>
                <Row label="Streaming" hint="What the chat shows while a run is in progress.">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-[12px] text-fg-2">
                      Thoughts <Switch size="sm" checked={settings.streaming.thoughts} onChange={(v) => sub("streaming", { thoughts: v })} />
                    </label>
                    <label className="flex items-center gap-2 text-[12px] text-fg-2">
                      Tokens <Switch size="sm" checked={settings.streaming.usage} onChange={(v) => sub("streaming", { usage: v })} />
                    </label>
                  </div>
                </Row>
              </Section>
            </>
          )}

          {tab === "usage" && <UsageTab />}

          {tab === "appearance" && (
            <>
              <Section icon={<Globe className="size-4" />} title={t("settings.language")} description={t("settings.languageHint")}>
                <div className="px-5 py-4">
                  <LanguagePicker value={settings.language} onChange={(language) => update({ language })} />
                </div>
              </Section>
              <Section icon={<Palette className="size-4" />} title={t("theme.title")} description="The whole surface scale, not just the accent.">
                <div className="grid grid-cols-2 gap-2 px-5 py-4">
                  {(Object.keys(THEMES) as ThemeId[]).map((id) => {
                    const on = settings.theme.id === id;
                    const t = THEMES[id];
                    return (
                      <button
                        key={id}
                        onClick={() =>
                          update({
                            theme: { ...settings.theme, id, radius: t.radius ?? settings.theme.radius },
                            appearance: t.accent ? { ...settings.appearance, accent: t.accent } : settings.appearance,
                          })
                        }
                        className={cn("group flex items-center gap-3 rounded-xl p-2.5 text-left transition-all", on ? "bg-white/[0.07] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]" : "hover:bg-white/[0.035]")}
                      >
                        <span className="relative grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg ring-1 ring-white/10" style={{ background: t.swatch[0] }}>
                          <span className="absolute inset-x-2 bottom-1.5 top-3 rounded-md" style={{ background: t.swatch[1] }} />
                          <span className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
                          <span className="absolute left-2 top-1.5 size-1.5 rounded-full" style={{ background: t.accent ? ACCENTS[t.accent].a : ACCENTS[settings.appearance.accent].a }} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-fg">
                            <span>{t.label}</span> {on && <Check className="size-3 text-ok" />}
                          </span>
                          <span className="line-clamp-2 text-[10.5px] leading-snug text-fg-4">{t.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <Row label="Density" hint="Compact trims the base size for smaller screens.">
                  <Select value={settings.theme.density} onChange={(e) => sub("theme", { density: e.target.value as "comfortable" | "compact" })} className="w-40">
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </Select>
                </Row>
                <Row label="Base font size" hint={`${settings.theme.fontSize}px`}>
                  <input
                    type="range"
                    min={12}
                    max={15}
                    step={0.5}
                    value={settings.theme.fontSize}
                    onChange={(e) => sub("theme", { fontSize: Number(e.target.value) })}
                    className="w-56 accent-[var(--cz-accent)]"
                  />
                </Row>
                <Row label={t("theme.cornerRadius")} hint={`${settings.theme.radius}px`}>
                  <input type="range" min={0} max={16} step={1} value={settings.theme.radius} onChange={(e) => sub("theme", { radius: Number(e.target.value) })} className="w-56 accent-[var(--cz-accent)]" />
                </Row>
                <Row label={t("theme.typography")} hint={t("theme.typographyHint")}>
                  <Switch checked={settings.theme.themedType} onChange={(v) => sub("theme", { themedType: v })} />
                </Row>
              </Section>

              <Section icon={<Sparkles className="size-4" />} title="Accent & motion">
                <Row label="Accent color" hint="Highlights, buttons and the brand gradient." stack>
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
            </>
          )}

          {tab === "generation" && <GenerationTab />}

          {tab === "bridges" && (
            <>
              <Section icon={<Link2 className="size-4" />} title="MCP bridge" description="The local server every connected agent talks to.">
                <Row label="Bridge address" hint={<span className="selectable font-mono text-[11px]">{bridge ? `${bridge.url} · port ${bridge.port}` : "Desktop app only"}</span>}>
                  <Button size="sm" variant="secondary" icon={<ArrowRight className="size-3.5" />} onClick={() => setView("bridges")}>
                    Open bridges
                  </Button>
                </Row>
                <Row label="Executable" hint={<span className="selectable break-all font-mono text-[11px]">{bridge?.exe || "—"}</span>}>
                  <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => bridge?.exe && void ipc.revealPath(bridge.exe)}>
                    Reveal
                  </Button>
                </Row>
                <Row label="Clients" hint="Claude Code, Codex, OpenCode, Antigravity, Devin, Copilot and more, each with its own config.">
                  <span className="text-[12px] text-fg-2">13 bridges</span>
                </Row>
              </Section>
              <Section icon={<Puzzle className="size-4" />} title="Skills" description="What agents can read while they build.">
                <button onClick={() => setView("skills")} className="group flex items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.02]">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-fg">Skills & tools</div>
                    <div className="text-[12px] text-fg-3">Enable, disable and read every bundled skill, plus the MCP tool list.</div>
                  </div>
                  <ArrowRight className="size-4 text-fg-4 group-hover:text-fg" />
                </button>
              </Section>
            </>
          )}

          {tab === "roblox" && (
            <>
              <Section icon={<Server className="size-4" />} title="Roblox Studio plugin" description="Installed locally; restart Studio after installing.">
                <Row label="Install or update the plugin" hint="Copies the plugin and its icon into every installed Studio version.">
                  <Button
                    size="sm"
                    variant="white"
                    icon={<Download className="size-3.5" />}
                    onClick={() =>
                      void ipc
                        .studioInstallPlugin()
                        .then((r) => toast.success("Plugin installed", { description: `${r.iconFolders} Studio version(s) updated` }))
                        .catch((e) => toast.error("Plugin install failed", { description: String(e) }))
                    }
                  >
                    Install
                  </Button>
                </Row>
                <Row label="Plugin status" hint="Pair from the Roblox panel in the sidebar; every agent change becomes one Studio undo step.">
                  <span className="text-[11.5px] text-fg-4">local only</span>
                </Row>
              </Section>
              <Section icon={<KeyRound className="size-4" />} title="Open Cloud" description="Your own key, used for uploading meshes and sounds from Studio.">
                <Row label="Roblox API key" hint="Stored locally. Never sent to Creatorz servers." stack>
                  <Input
                    type="password"
                    value={settings.roblox.apiKey}
                    onChange={(e) => sub("roblox", { apiKey: e.target.value })}
                    placeholder="Paste an Open Cloud API key"
                    className="font-mono text-[12px]"
                  />
                </Row>
                <div className="grid grid-cols-2 gap-3 px-5 py-4">
                  <Field label="Creator type">
                    <Select value={settings.roblox.creatorType} onChange={(e) => sub("roblox", { creatorType: e.target.value as "user" | "group" })}>
                      <option value="user">User</option>
                      <option value="group">Group</option>
                    </Select>
                  </Field>
                  <Field label="Creator ID">
                    <Input value={settings.roblox.creatorId} onChange={(e) => sub("roblox", { creatorId: e.target.value })} className="font-mono" />
                  </Field>
                </div>
              </Section>
            </>
          )}

          {tab === "forgegui" && <ForgeGuiTab settings={settings} sub={sub} />}
          {tab === "developer" && (
            <>
              <Section icon={<Bug className="size-4" />} title="DevTools" description="Steps, network, running agents, state and frame rate, styled like the app.">
                <Row label="Open DevTools" hint="Ctrl+Shift+I or F12 from anywhere.">
                  <Button size="sm" variant="secondary" icon={<Bug className="size-3.5" />} onClick={() => useDevTools.getState().setOpen(true)}>
                    Open
                  </Button>
                </Row>
                <Row label="Log level" hint="Debug records every step, including tool argument summaries.">
                  <Select value={settings.logging.level} onChange={(e) => sub("logging", { level: e.target.value as LogLevel })} className="w-36">
                    <option value="debug">Debug</option>
                    <option value="info">Info</option>
                    <option value="warn">Warnings</option>
                    <option value="error">Errors</option>
                  </Select>
                </Row>
                <Row label="Record HTTP requests" hint="Adds every provider call to the Network tab with status and duration.">
                  <Switch checked={settings.logging.http} onChange={(v) => sub("logging", { http: v })} />
                </Row>
                <Row label="Step buffer" hint="Kept in memory only; export from DevTools when reporting a bug.">
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(logger.export()).then(() => toast.success("Steps copied"))}>
                      Copy log
                    </Button>
                    <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => (logger.clear(), toast.success("Log cleared"))}>
                      Clear
                    </Button>
                  </div>
                </Row>
              </Section>
              <Section icon={<Globe className="size-4" />} title="Web research defaults">
                <Row label="Allow agents to search the web" hint="Off by default. The globe button in the composer overrides it per run.">
                  <Switch checked={settings.webSearch.enabled} onChange={(v) => sub("webSearch", { enabled: v })} />
                </Row>
                <Row label="Image source" hint="Auto prefers Google when configured, then Openverse's CC index, then Wikimedia Commons.">
                  <Select value={settings.webSearch.provider} onChange={(e) => sub("webSearch", { provider: e.target.value as S["webSearch"]["provider"] })} className="w-44">
                    <option value="auto">Auto</option>
                    <option value="google">Google Images</option>
                    <option value="openverse">Openverse</option>
                    <option value="wikimedia">Wikimedia Commons</option>
                  </Select>
                </Row>
              </Section>
            </>
          )}

          {tab === "github" && <GitHubTab />}

          {tab === "data" && <DataTab paths={paths} bridgePort={bridge?.port} setView={setView} />}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ tabs

function AccountTab() {
  const account = useAuth((s) => s.account);
  const guest = useAuth((s) => s.guest);
  const clientId = useAuth((s) => s.clientId);
  const setClientId = useAuth((s) => s.setClientId);
  const signIn = useAuth((s) => s.signIn);
  const signOut = useAuth((s) => s.signOut);
  const status = useAuth((s) => s.status);
  const error = useAuth((s) => s.error);

  if (!account) {
    return (
      <>
        <Section icon={<UserRound className="size-4" />} title="Account" description="No account is required; everything works without one.">
          <div className="flex flex-col gap-3 px-5 py-5">
            <div className="text-[13px] font-medium text-fg">{guest ? "You are using a guest session." : "You are signed out."}</div>
            <p className="text-[12px] leading-relaxed text-fg-3">
              Signing in with Discord keeps your settings, quotas and studio links across machines. Only <code className="text-fg-2">identify</code> and <code className="text-fg-2">email</code> are requested.
            </p>
            {error && <div className="rounded-lg bg-err/10 px-3 py-2 text-[11.5px] text-err">{error}</div>}
            <div className="flex items-end gap-2">
              <Field label="Discord Client ID (your application)" hint={clientId ? `Sign-in uses ${clientId === DEFAULT_DISCORD_CLIENT_ID ? "the official Creatorz app" : "your app " + clientId}. Clear it to use no ID (official fallback).` : "Empty = official Creatorz app fallback. Paste YOUR application's ID to sign in through your own."} className="flex-1">
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Your Discord application Client ID" className="font-mono text-[12px]" />
              </Field>
              <Button variant="primary" size="md" loading={status === "signing"} onClick={() => void signIn()}>
                Sign in
              </Button>
            </div>
            <button onClick={() => void ipc.openPath("https://discord.com/developers/applications")} className="self-start text-[11.5px] text-accent-2 hover:underline">
              Open the Discord Developer Portal
            </button>
          </div>
          <Row label="Redirect URI" hint="Register this exact URL in Discord → OAuth2 → Redirects, and enable Public Client. The Client Secret is never used." stack>
            <code className="selectable break-all rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-fg-2">{DISCORD_REDIRECT_URI}</code>
          </Row>
        </Section>
        <Section icon={<ShieldCheck className="size-4" />} title="Privacy">
          <div className="px-5 py-4 text-[12px] leading-relaxed text-fg-3">
            Projects, chats, usage and settings stay in this machine's app data folder. The Discord token is kept locally and revoked when you sign out. Nothing is uploaded to Creatorz.
          </div>
        </Section>
      </>
    );
  }

  return (
    <>
      <Section icon={<UserRound className="size-4" />} title="Account" description="Signed in with Discord.">
        <div className="flex items-center gap-4 px-5 py-5">
          <img src={avatarUrl(account)} alt="" className="size-14 rounded-full object-cover shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[15px] font-semibold text-fg">{account.displayName}</span>
              {account.verified && (
                <span className="flex items-center gap-1 rounded bg-ok/12 px-1.5 py-0.5 text-[10px] text-ok">
                  <ShieldCheck className="size-2.5" /> verified
                </span>
              )}
            </div>
            <div className="truncate text-[12px] text-fg-3">@{account.username}</div>
            <div className="mt-0.5 truncate text-[12px] text-fg-3">{account.email ?? "No email shared"}</div>
          </div>
          <Button variant="ghost" size="sm" icon={<LogOut className="size-3.5" />} onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
        <Row label="Discord ID" hint={<span className="selectable font-mono text-[11px]">{account.id}</span>}>
          <Button size="xs" variant="ghost" onClick={() => void navigator.clipboard.writeText(account.id).then(() => toast.success("ID copied"))}>
            Copy
          </Button>
        </Row>
        <Row label="Session" hint={`Signed in ${new Date(account.signedInAt).toLocaleString()} · token stored on this machine only`}>
          <span className="text-[11.5px] text-fg-4">persistent</span>
        </Row>
      </Section>
      <Section icon={<KeyRound className="size-4" />} title="Application">
        <Row label="Discord Client ID (your application)" hint="Your own app, or empty for the official Creatorz app fallback. Changing it does not sign you out of the current session." stack>
          <Input value={clientId} onChange={(e) => setClientId(e.target.value)} className="font-mono text-[12px]" />
        </Row>
        <Row label="Redirect URI" hint="Must match the Discord portal exactly." stack>
          <code className="selectable break-all rounded-lg bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-fg-2">{DISCORD_REDIRECT_URI}</code>
        </Row>
        <Row label="Client Secret" hint="Not needed and never embedded: the app uses a public client with PKCE.">
          <span className="text-[11.5px] text-fg-4">not stored</span>
        </Row>
      </Section>
    </>
  );
}

function FallbackPicker() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const providers = useCatalog((s) => s.providers);
  const connected = providers.filter((p) => p.id in settings.connections);
  const current = settings.fallback;
  const value = current ? (current.kind === "api" ? `${current.provider}::${current.model}` : current.kind) : "none";
  const pick = (v: string) => {
    if (v === "none") return update({ fallback: null });
    if (v === "claude" || v === "codex" || v === "opencode") return update({ fallback: { kind: v } });
    const [provider, model] = v.split("::");
    if (provider && model) update({ fallback: { kind: "api", provider, model } });
  };
  return (
    <div className="flex items-center gap-2">
      <Select value={value} onChange={(e) => pick(e.target.value)} className="w-full max-w-[420px]">
        <option value="none">None</option>
        <option value="claude">Claude Code (local)</option>
        <option value="codex">Codex (local)</option>
        <option value="opencode">OpenCode (local)</option>
        {connected.map((p) => (
          <optgroup key={p.id} label={p.name}>
            {modelsOf(p)
              .slice(0, 40)
              .map((m) => (
                <option key={`${p.id}::${m.id}`} value={`${p.id}::${m.id}`}>
                  {m.name}
                </option>
              ))}
          </optgroup>
        ))}
      </Select>
      {current && (
        <Button size="sm" variant="ghost" onClick={() => update({ fallback: null })}>
          Clear
        </Button>
      )}
    </div>
  );
}

function UsageTab() {
  const budget = useQuota((s) => s.budget);
  const setBudget = useQuota((s) => s.setBudget);
  const entries = useQuota((s) => s.entries);
  const clear = useQuota((s) => s.clear);
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const sub = <K extends keyof S>(k: K, patch: Partial<S[K]>) => update({ [k]: { ...(settings[k] as object), ...patch } } as Partial<S>);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const today = entries.filter((e) => e.t >= start.getTime());
  const monthStart = new Date(start.getFullYear(), start.getMonth(), 1).getTime();
  const month = entries.filter((e) => e.t >= monthStart);
  const sum = (list: typeof entries) => list.reduce((n, e) => n + e.input + e.output, 0);
  const cost = (list: typeof entries) => list.reduce((n, e) => n + e.cost, 0);
  const left = useQuota.getState().remaining();

  return (
    <>
      <Section icon={<Gauge className="size-4" />} title="This period" description="Estimates from provider usage reports and catalog prices, not billing.">
        <div className="grid grid-cols-3 gap-3 px-5 py-5">
          {[
            { label: "Today", tokens: sum(today), runs: today.length, cost: cost(today) },
            { label: "This month", tokens: sum(month), runs: month.length, cost: cost(month) },
            { label: "Left", tokens: left.tokens, runs: 0, cost: left.cost },
          ].map((c) => (
            <div key={c.label} className="rounded-xl bg-white/[0.03] p-3">
              <div className="text-[10.5px] uppercase tracking-[0.06em] text-fg-4">{c.label}</div>
              <div className="mt-1 font-mono text-[18px] text-fg">{c.tokens === null ? "—" : fmt(c.tokens)}</div>
              <div className="text-[10.5px] text-fg-4">
                {c.label === "Left" ? (c.cost !== null ? `~$${c.cost.toFixed(2)} left` : "no budget set") : `${c.runs} run(s)${c.cost ? ` · ~$${c.cost.toFixed(3)}` : ""}`}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section icon={<Coins className="size-4" />} title="Budget" description="Set either tokens or spend; leaving a field at 0 disables that limit.">
        <div className="grid grid-cols-2 gap-3 px-5 py-4">
          <Field label="Daily tokens">
            <Input type="number" min={0} step={1000} value={budget.dailyTokens} onChange={(e) => setBudget({ dailyTokens: Number(e.target.value) || 0 })} className="font-mono" />
          </Field>
          <Field label="Monthly tokens">
            <Input type="number" min={0} step={10000} value={budget.monthlyTokens} onChange={(e) => setBudget({ monthlyTokens: Number(e.target.value) || 0 })} className="font-mono" />
          </Field>
          <Field label="Daily spend (USD)">
            <Input type="number" min={0} step={0.5} value={budget.dailyCost} onChange={(e) => setBudget({ dailyCost: Number(e.target.value) || 0 })} className="font-mono" />
          </Field>
          <Field label="Monthly spend (USD)">
            <Input type="number" min={0} step={5} value={budget.monthlyCost} onChange={(e) => setBudget({ monthlyCost: Number(e.target.value) || 0 })} className="font-mono" />
          </Field>
        </div>
        <Row label="Clear usage history" hint="Removes the local ledger. Budgets are kept.">
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => (clear(), toast.success("Usage history cleared"))}>
            Clear
          </Button>
        </Row>
      </Section>

      <Section icon={<Wand2 className="size-4" />} title="Eco mode" description="The token-saving mode: shorter prompt, fewer skills listed, batched work.">
        <Row label="Enable eco mode" hint="Default for every run; the composer keeps a per-run switch.">
          <Switch checked={settings.economy.enabled} onChange={(v) => sub("economy", { enabled: v })} />
        </Row>
        <Row label="Reuse project context" hint="Eco mode also keeps the project context between generations.">
          <span className="text-[11.5px] text-fg-4">on</span>
        </Row>
        <Row label="Enhance prompts automatically" hint="Runs the local enhancer on every send; the text stays yours plus filled gaps.">
          <Switch checked={settings.prompt.autoEnhance} onChange={(v) => sub("prompt", { autoEnhance: v })} />
        </Row>
      </Section>
    </>
  );
}

function GenerationTab() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const bridge = useApp((s) => s.bridge);
  const sub = <K extends keyof S>(k: K, patch: Partial<S[K]>) => update({ [k]: { ...(settings[k] as object), ...patch } } as Partial<S>);
  const subGen = (patch: Partial<S["generation"]>) => sub("generation", patch);
  return (
    <>
      <Section icon={<Box className="size-4" />} title="Generation" description="Defaults for new assets.">
        <Row label="Ask questions before building" hint="The agent asks 1-10 short questions about goals, style and details before a new asset.">
          <Switch checked={settings.generation.askQuestions} onChange={(v) => subGen({ askQuestions: v })} />
        </Row>
        <Row label="Detail precision" hint="Every asset gets a detail pass by default. Higher levels add passes, close-up renders and stricter validation.">
          <Select value={settings.generation.precision} onChange={(e) => subGen({ precision: e.target.value as S["generation"]["precision"] })} className="w-40">
            <option value="draft">Draft</option>
            <option value="standard">Standard</option>
            <option value="high">High (default)</option>
            <option value="ultra">Ultra</option>
          </Select>
        </Row>
        <Row label="Default size">
          <Select value={settings.generation.size} onChange={(e) => subGen({ size: e.target.value })} className="w-56">
            {SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} (~{s.voxels} voxels)
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Rig & animate by default" hint="Characters, creatures and vehicles get parts, pivots and animations.">
          <Switch checked={settings.generation.animate} onChange={(v) => subGen({ animate: v })} />
        </Row>
        <Row label="Self-review pass" hint="The AI renders and critiques its own work before finishing.">
          <Switch checked={settings.generation.autoReview} onChange={(v) => subGen({ autoReview: v })} />
        </Row>
        <Row label="Context saver" hint="Keep project context between generations and when switching models.">
          <Switch checked={settings.generation.contextSaver} onChange={(v) => subGen({ contextSaver: v })} />
        </Row>
        <Row label="Selection comments" hint="Select text, write a note, and attach it to the next prompt.">
          <Switch checked={settings.annotations.enabled} onChange={(v) => sub("annotations", { enabled: v })} />
        </Row>
        <Row label="Custom instructions" hint="Added to every agent's instructions: art direction, language, constraints." stack>
          <Textarea rows={4} value={settings.generation.customInstructions} onChange={(e) => subGen({ customInstructions: e.target.value })} placeholder="e.g. Always use a warm, saturated palette and keep assets under 20k voxels. Answer in French." />
        </Row>
      </Section>

      <Section icon={<Globe className="size-4" />} title="Web research" description="Off by default. The globe button in the composer enables it per run.">
        <Row label="Enable by default" hint="Agents may call web_search and search_images to look up real references.">
          <Switch checked={settings.webSearch.enabled} onChange={(v) => sub("webSearch", { enabled: v })} />
        </Row>
        <Row label="Image source" hint="Auto uses Google when its key is set, then Openverse, then Wikimedia. Openverse and Wikimedia are CC-licensed; Google results need a rights check.">
          <Select value={settings.webSearch.provider} onChange={(e) => sub("webSearch", { provider: e.target.value as S["webSearch"]["provider"] })} className="w-44">
            <option value="auto">Auto</option>
            <option value="google">Google Images</option>
            <option value="openverse">Openverse</option>
            <option value="wikimedia">Wikimedia Commons</option>
          </Select>
        </Row>
        <Row label="Google API key" hint="Programmable Search JSON API key. Stored locally and used by web_search and search_images." stack>
          <Input type="password" value={settings.webSearch.googleKey} onChange={(e) => sub("webSearch", { googleKey: e.target.value })} placeholder="AIza…" className="font-mono text-[12px]" />
        </Row>
        <Row label="Google search engine ID (CX)" hint="Create a search engine at programmablesearchengine.google.com; paste its CX." stack>
          <Input value={settings.webSearch.googleCx} onChange={(e) => sub("webSearch", { googleCx: e.target.value })} placeholder="Enter the CX" className="font-mono text-[12px]" />
        </Row>
        <Row label="Images per search" hint="Passed to vision models, so cost grows with this number.">
          <Input type="number" min={1} max={8} value={settings.webSearch.maxImages} onChange={(e) => sub("webSearch", { maxImages: Math.min(8, Math.max(1, Number(e.target.value) || 4)) })} className="w-20 font-mono" />
        </Row>
        <Row label="Require attribution" hint="The agent must credit the author and licence in its summary.">
          <Switch checked={settings.webSearch.attribution} onChange={(v) => sub("webSearch", { attribution: v })} />
        </Row>
      </Section>

      <Section icon={<Eye className="size-4" />} title="Viewport">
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

      <Section icon={<Blend className="size-4" />} title="Export & Blender">
        <Row label="Roblox studs per voxel" hint="0.25 → a 32-voxel character is 8 studs tall">
          <Input type="number" step={0.05} value={settings.export.studsPerVoxel} onChange={(e) => sub("export", { studsPerVoxel: Number(e.target.value) || 0.25 })} className="w-24 font-mono" />
        </Row>
        <Row label="Mesh units per voxel" hint="glTF / OBJ / PLY (meters)">
          <Input type="number" step={0.05} value={settings.export.meshScale} onChange={(e) => sub("export", { meshScale: Number(e.target.value) || 0.1 })} className="w-24 font-mono" />
        </Row>
        <Row label="Enable Blender MCP" hint="Requires Blender with the blender-mcp add-on and uv.">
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
        <Row label="MCP bridge" hint={bridge ? `Listening on 127.0.0.1:${bridge.port}` : "Desktop app only"}>
          <span className="text-[11.5px] text-fg-4">{bridge ? "ready" : "—"}</span>
        </Row>
      </Section>
    </>
  );
}

function DataTab({ paths, bridgePort, setView }: { paths: { projects: string; exports: string; workspaces: string; data: string } | null; bridgePort?: number; setView: (v: "patchNotes" | "bridges") => void }) {
  return (
    <>
      <Section icon={<Info className="size-4" />} title="Storage">
        {paths ? (
          (
            [
              ["Projects", paths.projects],
              ["Exports", paths.exports],
              ["Agent workspaces", paths.workspaces],
              ["App data", paths.data],
            ] as [string, string][]
          ).map(([l, p]) => (
            <Row key={l} label={l} hint={<span className="selectable break-all font-mono text-[11px]">{p}</span>}>
              <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => void ipc.openPath(p)}>
                Open
              </Button>
            </Row>
          ))
        ) : (
          <Row label="Storage" hint="Browser preview: data is stored in localStorage.">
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
      </Section>

      <Section icon={<Sparkles className="size-4" />} title="Release notes">
        <button onClick={() => setView("patchNotes")} className="group flex items-center justify-between px-5 py-4 text-left transition-colors hover:bg-white/[0.02]">
          <div>
            <div className="text-[13px] font-medium text-fg">What's new in 1.4</div>
            <div className="text-[12px] text-fg-3">Themes, Designz, reference images, GitHub, updates and the full change log.</div>
          </div>
          <ArrowRight className="size-4 text-fg-4 group-hover:text-fg" />
        </button>
        <button onClick={() => setView("bridges")} className="group flex items-center justify-between px-5 py-4 text-left transition-colors hover:bg-white/[0.02]">
          <div>
            <div className="text-[13px] font-medium text-fg">Bridges</div>
            <div className="text-[12px] text-fg-3">Connect OpenCode, Devin, Copilot and the rest.</div>
          </div>
          <ArrowRight className="size-4 text-fg-4 group-hover:text-fg" />
        </button>
      </Section>

      <Section icon={<Info className="size-4" />} title="About">
        <div className="flex items-center gap-4 px-5 py-5">
          <LogoMark className="size-11" />
          <div className="flex-1">
            <Wordmark className="text-[16px]" />
            <div className="text-[12px] text-fg-3">Version 1.4.0 · AI studio for game assets{bridgePort ? ` · MCP bridge on port ${bridgePort}` : ""}</div>
          </div>
        </div>
      </Section>
    </>
  );
}
