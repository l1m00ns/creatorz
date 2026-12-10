import { useMemo, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { ArrowLeft, ArrowRight, Brain, Check, ChevronDown, Eye, Gauge, RefreshCw, Search, Star, Wrench } from "lucide-react";
import { toast } from "sonner";
import { useApp, isConnected, type AgentChoice } from "../store/app";
import { useCatalog, fmtContext, fmtCost, modelsOf, type CatalogModel, type CatalogProvider } from "../providers/catalog";
import { agentLabel, providerReady } from "../agent/runner";
import { AgentLogo, ProviderLogo } from "./ProviderLogo";
import { Popover, PopoverContent, PopoverTrigger, StatusDot } from "./ui";
import { cn, timeAgo } from "../lib/utils";
import { localModelList, type LocalAgent } from "../providers/models";
import { Button, Input } from "./ui";
import { isTauri, type LocalModel } from "../lib/ipc";

const settingsEffort = (e: string) => (e ? ` · ${e}` : "");

const keyOf = (a: AgentChoice) => (a.kind === "api" ? `${a.provider}::${a.model}` : a.kind);

function Caps({ m }: { m: CatalogModel }) {
  return (
    <span className="flex items-center gap-1 text-fg-4">
      {m.vision && <Eye className="size-3" aria-label="vision" />}
      {m.reasoning && <Brain className="size-3" aria-label="reasoning" />}
      {m.tools && <Wrench className="size-3" aria-label="tools" />}
    </span>
  );
}

const FALLBACK_EFFORTS = ["low", "medium", "high"];

/** Every model a local agent can run: the CLI's own catalog merged with the live provider catalog. */
export function useLocalModels(agent: LocalAgent): LocalModel[] {
  const local = useApp((s) => s.localModels);
  const catalog = useCatalog((s) => s.byId.get(agent === "claude" ? "anthropic" : agent === "codex" ? "openai" : "opencode")?.models);
  return useMemo(() => localModelList(agent, local, catalog ?? []), [agent, local, catalog]);
}

function SourceLine({ agent }: { agent: LocalAgent }) {
  const local = useApp((s) => s.localModels);
  const loading = useApp((s) => s.localModelsLoading);
  const loadLocal = useApp((s) => s.loadLocalModels);
  const refreshedAt = useCatalog((s) => s.refreshedAt);
  const generatedAt = useCatalog((s) => s.generatedAt);
  const catalogBusy = useCatalog((s) => s.refreshing);
  const refreshCatalog = useCatalog((s) => s.refresh);
  const busy = loading || catalogBusy;
  const catalogAt = refreshedAt ?? (generatedAt ? Date.parse(generatedAt) : undefined);
  const text =
    agent === "opencode"
      ? local?.opencode.length
        ? `${local.opencode.length} models from \`opencode models\` · here and now`
        : isTauri
          ? "OpenCode not found · install it with `npm i -g opencode-ai`"
          : "Desktop app needed to read OpenCode"
      : agent === "codex"
      ? local?.codex_source === "live"
        ? `Live from Codex (codex debug models) · ${timeAgo(local.codex_fetched_at ?? Date.now())}`
        : local?.codex_source === "cache"
          ? `From ~/.codex/models_cache.json · ${timeAgo(local.codex_fetched_at ?? Date.now())}`
          : isTauri
            ? "Codex not found · showing OpenAI's catalog"
            : "Desktop app needed to read Codex · showing OpenAI's catalog"
      : `Claude Code aliases + Claude lineup${refreshedAt ? " (live)" : ""}${catalogAt ? ` · ${timeAgo(catalogAt)}` : ""}${local?.claude.length ? " + your Claude Code config" : ""}`;
  return (
    <div className="flex items-center gap-2 text-[10.5px] text-fg-4">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          void Promise.all([loadLocal(true), refreshCatalog()]).then(([, r]) => {
            if (r) toast.success("Model lists updated", { description: `${r.sources.join(", ")}${r.added ? ` · ${r.added} new models` : ""}` });
          });
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-fg disabled:opacity-60"
      >
        <RefreshCw className={cn("size-3", busy && "animate-spin")} />
        {busy ? "Updating…" : "Refresh"}
      </button>
    </div>
  );
}

export function LocalModelField({ agent, maxHeight = 248 }: { agent: LocalAgent; maxHeight?: number }) {
  const cfg = useApp((s) => s.settings[agent]);
  const update = useApp((s) => s.updateSettings);
  const models = useLocalModels(agent);
  const [custom, setCustom] = useState("");
  const [q, setQ] = useState("");
  const set = (patch: Partial<typeof cfg>) => update((s) => ({ [agent]: { ...s[agent], ...patch } }) as Partial<typeof s>);
  const selected = models.find((m) => m.id === cfg.model);
  const efforts = selected?.efforts.length ? selected.efforts : cfg.model ? FALLBACK_EFFORTS : models[0]?.efforts ?? FALLBACK_EFFORTS;
  const pickModel = (id: string) => {
    const m = models.find((x) => x.id === id);
    set({ model: id, effort: m && cfg.effort && !m.efforts.includes(cfg.effort) ? "" : cfg.effort });
  };
  const isCustom = !!cfg.model && !selected;
  const needle = q.trim().toLowerCase();
  const shown = needle ? models.filter((m) => `${m.id} ${m.label} ${m.description}`.toLowerCase().includes(needle)) : models;
  const Option = ({ id, label, description, meta }: { id: string; label: string; description?: string; meta?: ReactNode }) => {
    const on = cfg.model === id;
    return (
      <button
        type="button"
        onClick={() => pickModel(id)}
        className={cn("flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors", on ? "bg-accent/[0.09] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_35%,transparent)]" : "hover:bg-white/[0.04]")}
      >
        <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border transition-colors", on ? "border-accent bg-accent" : "border-line-3")}>{on && <span className="size-1.5 rounded-full bg-white" />}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[12.5px] font-medium text-fg">{label}</span>
            {label !== id && id && <span className="truncate font-mono text-[10px] text-fg-4">{id}</span>}
          </span>
          {description && <span className="block truncate text-[11px] text-fg-4">{description}</span>}
        </span>
        {meta}
      </button>
    );
  };
  let lastGroup: string | null | undefined;
  return (
    <div className="flex flex-col gap-3">
      {models.length > 8 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${models.length} models…`} className="h-8 pl-8 text-[12px]" />
        </div>
      )}
      <div className="flex flex-col gap-0.5 overflow-y-auto pr-0.5" style={{ maxHeight }}>
        {!needle && <Option id="" label="CLI default" description="The model configured in your CLI account" />}
        {shown.map((m) => {
          const header = m.group && m.group !== lastGroup ? m.group : null;
          lastGroup = m.group;
          return (
            <div key={m.id}>
              {header && <div className="px-2.5 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-fg-4">{header}</div>}
              <Option
                id={m.id}
                label={m.label}
                description={m.description || undefined}
                meta={m.context_window ? <span className="shrink-0 font-mono text-[10.5px] text-fg-4">{fmtContext(m.context_window)}</span> : undefined}
              />
            </div>
          );
        })}
        {needle && shown.length === 0 && <div className="px-2.5 py-3 text-[11.5px] text-fg-4">No model matches “{q}”. Enter its exact ID below.</div>}
        {isCustom && <Option id={cfg.model} label={cfg.model} description="Custom model ID" />}
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-fg-3">
          <Gauge className="size-3.5" /> Reasoning effort
        </div>
        <div className="flex flex-wrap gap-1">
          {["", ...efforts].map((e) => (
            <button
              key={e || "default"}
              type="button"
              onClick={() => set({ effort: e })}
              className={cn("h-7 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors", cfg.effort === e ? "bg-white text-black" : "bg-white/[0.05] text-fg-3 hover:bg-white/[0.09] hover:text-fg")}
            >
              {e ? EFFORT_LABEL[e] ?? e : selected?.default_effort ? `Default · ${EFFORT_LABEL[selected.default_effort] ?? selected.default_effort}` : "Default"}
            </button>
          ))}
        </div>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom.trim()) set({ model: custom.trim() });
          setCustom("");
        }}
      >
        <Input aria-label="Exact model ID" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Other model ID…" className="h-8 font-mono text-[11.5px]" />
        <Button type="submit" size="sm" variant="secondary" disabled={!custom.trim()}>
          Use
        </Button>
      </form>
      <SourceLine agent={agent} />
    </div>
  );
}

const EFFORT_LABEL: Record<string, string> = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max", ultra: "Ultra" };

export function useConnectedProviders(): CatalogProvider[] {
  const providers = useCatalog((s) => s.providers);
  const connections = useApp((s) => s.settings.connections);
  const envKeys = useApp((s) => s.envKeys);
  return useMemo(
    () => providers.filter((p) => isConnected(p.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [providers, connections, envKeys],
  );
}

export function ModelPicker({ side = "bottom", align = "start", className, variant = "default" }: { side?: "top" | "bottom"; align?: "start" | "end"; className?: string; variant?: "default" | "ghost" }) {
  const agent = useApp((s) => s.settings.agent);
  const favorites = useApp((s) => s.settings.favoriteModels);
  const update = useApp((s) => s.updateSettings);
  const setView = useApp((s) => s.setView);
  const cli = useApp((s) => s.providers);
  const claude = useApp((s) => s.settings.claude);
  const codex = useApp((s) => s.settings.codex);
  const opencode = useApp((s) => s.settings.opencode);
  const catalogCount = useCatalog((s) => s.providers.length);
  const connected = useConnectedProviders();
  const conns = useApp((s) => s.settings.connections);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [editingCli, setEditingCli] = useState<LocalAgent | null>(null);
  const label = agentLabel(agent);
  const ready = providerReady(agent).ok;

  const pick = (a: AgentChoice) => {
    update({ agent: a });
    setOpen(false);
    setQ("");
  };
  const toggleFav = (k: string) => update({ favoriteModels: favorites.includes(k) ? favorites.filter((f) => f !== k) : [k, ...favorites] });

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    let budget = 220;
    return connected.map((p) => {
      const conn = conns[p.id];
      const selected = agent.kind === "api" && agent.provider === p.id ? [agent.model] : [];
      const all = modelsOf(p, conn?.models, [...(conn?.customModels ?? []), ...selected]);
      const match = s ? all.filter((m) => m.name.toLowerCase().includes(s) || m.id.toLowerCase().includes(s) || p.name.toLowerCase().includes(s)) : all;
      const take = Math.max(0, Math.min(budget, s ? 60 : 12));
      budget -= Math.min(take, match.length);
      return { p, models: match.slice(0, take), more: Math.max(0, match.length - take) };
    });
  }, [connected, q, conns, agent]);

  const favItems = useMemo(() => {
    return favorites
      .map((k) => {
        const separator = k.indexOf("::");
        const pid = k.slice(0, separator), mid = k.slice(separator + 2);
        const p = connected.find((x) => x.id === pid);
        const m = p ? modelsOf(p, conns[pid]?.models, conns[pid]?.customModels).find((x) => x.id === mid) : undefined;
        return p && m ? { p, m } : null;
      })
      .filter(Boolean) as { p: CatalogProvider; m: CatalogModel }[];
  }, [favorites, connected, conns]);

  const current = keyOf(agent);
  const freebuff = connected.find((p) => p.id === "freebuff");
  const freebuffModels = freebuff ? modelsOf(freebuff, conns.freebuff?.models, conns.freebuff?.customModels) : [];
  const pickFreebuff = () => {
    if (!freebuff) {
      setOpen(false);
      setView("providers");
      toast("Sign in to Freebuff", { description: "Use the free models of your freebuff.com account, no API key." });
      return;
    }
    const model = freebuffModels.find((m) => favorites.includes(`freebuff::${m.id}`)) ?? freebuffModels[0];
    if (!model) {
      toast.error("Freebuff has no model yet", { description: "Open Providers and load its models." });
      return;
    }
    pick({ kind: "api", provider: "freebuff", model: model.id });
  };

  const ModelRow = ({ p, m }: { p: CatalogProvider; m: CatalogModel }) => {
    const k = `${p.id}::${m.id}`;
    return (
      <Command.Item value={`m:${k}`} onSelect={() => pick({ kind: "api", provider: p.id, model: m.id })} className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5">
        <ProviderLogo p={p} size={22} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[12.5px] text-fg">{m.name}</span>
            <Caps m={m} />
          </div>
          <div className="truncate font-mono text-[10.5px] text-fg-4">{m.id}</div>
        </div>
        <span className="shrink-0 text-right font-mono text-[10.5px] text-fg-4">
          {fmtContext(m.context)}
          {m.cost && <span className="block">{fmtCost(m.cost)}</span>}
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleFav(k);
          }}
          className={cn("grid size-6 place-items-center rounded-md hover:bg-white/10", favorites.includes(k) ? "text-accent-2" : "text-fg-4 opacity-0 group-hover:opacity-100")}
          aria-label="Favorite"
        >
          <Star className={cn("size-3.5", favorites.includes(k) && "fill-current")} />
        </button>
        {current === k && <Check className="size-3.5 shrink-0 text-accent" />}
      </Command.Item>
    );
  };

  return (
    <Popover open={open} onOpenChange={(value) => { setOpen(value); if (!value) { setEditingCli(null); setQ(""); } }}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "group inline-flex h-8 max-w-[260px] items-center gap-2 rounded-[10px] pl-1.5 pr-2 text-left transition-colors",
            variant === "default" ? "bg-white/[0.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] hover:bg-white/[0.07]" : "hover:bg-white/[0.06]",
            className,
          )}
        >
          <AgentLogo agent={agent} size={22} />
          <span className="min-w-0 truncate text-[12px] font-medium text-fg">{label.title}</span>
          <span className="hidden min-w-0 truncate text-[11.5px] text-fg-4 sm:inline">
            {label.subtitle}
            {agent.kind !== "api" && settingsEffort(agent.kind === "claude" ? claude.effort : agent.kind === "codex" ? codex.effort : opencode.effort)}
          </span>
          <StatusDot tone={ready ? "ok" : "warn"} />
          <ChevronDown className="size-3.5 shrink-0 text-fg-4 transition-transform group-data-[state=open]:rotate-180" />
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} align={align} className="w-[460px] overflow-hidden p-0">
        {editingCli ? (
          <div className="flex flex-col gap-4 p-4">
            <div className="flex items-center gap-2.5">
              <button onClick={() => setEditingCli(null)} className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Back">
                <ArrowLeft className="size-4" />
              </button>
              <AgentLogo agent={{ kind: editingCli }} size={26} />
              <div className="text-[13px] font-medium text-fg">{editingCli === "claude" ? "Claude Code" : editingCli === "codex" ? "Codex" : "OpenCode"} model</div>
            </div>
            <LocalModelField agent={editingCli} maxHeight={300} />
            <div className="flex justify-end gap-2">
              <Button
                variant="white"
                onClick={() => {
                  update({ agent: { kind: editingCli } });
                  setEditingCli(null);
                  setOpen(false);
                  setQ("");
                }}
              >
                Use {editingCli === "claude" ? "Claude Code" : editingCli === "codex" ? "Codex" : "OpenCode"}
              </Button>
            </div>
          </div>
        ) : (
        <Command shouldFilter={false} loop className="flex max-h-[min(580px,70vh)] flex-col">
          <div className="flex items-center gap-2 border-b border-line px-3.5">
            <Search className="size-4 text-fg-4" />
            <Command.Input value={q} onValueChange={setQ} autoFocus placeholder="Search models and providers…" className="h-11 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-4" />
          </div>
          <Command.List className="min-h-0 flex-1 overflow-y-auto p-1.5">
            <Command.Group heading="Agents">
              {(!q || "freebuff free account sign in".includes(q.trim().toLowerCase())) && (
                <div className="mb-1">
                  <Command.Item value="a:freebuff" onSelect={pickFreebuff} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2">
                    {freebuff ? <ProviderLogo p={freebuff} size={26} /> : <AgentLogo agent={{ kind: "api", provider: "freebuff", model: "" }} size={26} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
                        Freebuff
                        <span className="rounded bg-ok/15 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-ok">Free</span>
                      </div>
                      <div className="truncate text-[11px] text-fg-4">
                        {freebuff ? `freebuff.com account${conns.freebuff?.account ? ` · ${conns.freebuff.account}` : ""} · ${freebuffModels.length} models` : "Sign in on freebuff.com, no API key · recommended"}
                      </div>
                    </div>
                    {agent.kind === "api" && agent.provider === "freebuff" && <Check className="size-3.5 shrink-0 text-accent" />}
                    {!freebuff && <ArrowRight className="size-3.5 shrink-0 text-fg-4" />}
                  </Command.Item>
                </div>
              )}
              {(["claude", "codex", "opencode"] as const)
                .filter((id) => {
                  const name = id === "claude" ? "Claude Code" : id === "codex" ? "Codex" : "OpenCode";
                  const model = id === "claude" ? claude.model : id === "codex" ? codex.model : opencode.model;
                  return !q || `${id} ${name} ${model}`.toLowerCase().includes(q.trim().toLowerCase());
                })
                .map((id) => {
                  const st = cli.find((c) => c.id === id);
                  const a: AgentChoice = { kind: id };
                  const ok = providerReady(a).ok;
                  const name = id === "claude" ? "Claude Code" : id === "codex" ? "Codex" : "OpenCode";
                  const effort = id === "claude" ? claude.effort : id === "codex" ? codex.effort : opencode.effort;
                  return (
                    <div key={id}>
                    <Command.Item value={`a:${id}`} onSelect={() => pick(a)} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2">
                      <AgentLogo agent={a} size={26} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium text-fg">{name}</div>
                        <div className="truncate text-[11px] text-fg-4">
                          {agentLabel(a).subtitle}
                          {settingsEffort(effort)} · {st?.installed ? (st.authenticated ? "signed in" : "login required") : "Not detected"}
                        </div>
                      </div>
                      <StatusDot tone={ok ? (st?.authenticated ? "ok" : "warn") : "idle"} />
                      {current === id && <Check className="size-3.5 text-accent" />}
                    </Command.Item>
                    <Command.Item value={`configure:${id}`} onSelect={() => setEditingCli(id)} className="mb-1 flex items-center gap-1.5 rounded-lg py-1 pl-11 pr-3 text-[11.5px] text-fg-3">
                      <Gauge className="size-3" /> Model & effort…
                    </Command.Item>
                    </div>
                  );
                })}
            </Command.Group>
            {favItems.length > 0 && !q && (
              <Command.Group heading="Favorites">
                {favItems.map(({ p, m }) => (
                  <ModelRow key={`fav-${p.id}-${m.id}`} p={p} m={m} />
                ))}
              </Command.Group>
            )}
            {groups.map(({ p, models, more }) =>
              models.length ? (
                <Command.Group key={p.id} heading={p.name}>
                  {models.map((m) => (
                    <ModelRow key={m.id} p={p} m={m} />
                  ))}
                  {more > 0 && <div className="px-2.5 pb-1.5 pt-0.5 text-[11px] text-fg-4">+{more} more. Refine your search.</div>}
                </Command.Group>
              ) : null,
            )}
            {connected.length === 0 && (
              <div className="m-1.5 rounded-xl bg-white/[0.03] p-4 text-center">
                <div className="text-[12.5px] font-medium text-fg">Connect cloud models</div>
                <div className="mt-1 text-[11.5px] text-fg-3">Add an API key for any of {catalogCount} providers, such as OpenRouter, Google, Groq, Mistral, DeepSeek or Ollama.</div>
              </div>
            )}
            <Command.Empty className="px-3 py-6 text-center text-[12px] text-fg-4">No model matches “{q}”.</Command.Empty>
          </Command.List>
          <button
            onClick={() => {
              setOpen(false);
              setView("providers");
            }}
            className="flex items-center justify-between border-t border-line px-3.5 py-2.5 text-[12px] text-fg-2 hover:bg-white/[0.03] hover:text-fg"
          >
            <span>
              Browse <span className="font-medium text-fg">{catalogCount}</span> providers
            </span>
            <ArrowRight className="size-3.5" />
          </button>
        </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}
