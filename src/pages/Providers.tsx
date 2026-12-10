import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowUpRight,
  BookOpen,
  Brain,
  Check,
  CircleCheck,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Plug,
  RefreshCw,
  ScanSearch,
  Search,
  Settings2,
  Sparkles,
  Star,
  Unplug,
  Wrench,
  Route,
  Laptop,
  Info,
  Gift,
} from "lucide-react";
import { useApp, isConnected, keySource, resolveBaseUrl, resolveKey, type AgentChoice } from "../store/app";
import { CATEGORY_META, useCatalog, fmtContext, fmtCost, getProvider, modelsOf, searchProviders, type Category, type CatalogProvider } from "../providers/catalog";
import { checkFreebuff, endFreebuffSessions, listModels } from "../agent/api";
import { providerReady } from "../agent/runner";
import { ipc, isTauri, type ProviderStatus } from "../lib/ipc";
import { AgentLogo, ProviderLogo } from "../components/ProviderLogo";
import { LocalModelField, useConnectedProviders } from "../components/ModelPicker";
import { uniqueModelIds } from "../providers/models";
import { Badge, Button, Field, Input, PageHeader, Popover, PopoverContent, PopoverTrigger, Segmented, Select, Sheet, Spinner, StatusDot } from "../components/ui";
import { cn, fmtInt, timeAgo } from "../lib/utils";

const open = (url: string) => (isTauri ? void openUrl(url).catch(() => window.open(url)) : void window.open(url, "_blank"));

function sameAgent(a: AgentChoice, b: AgentChoice) {
  return a.kind === b.kind && (a.kind !== "api" || (b.kind === "api" && a.provider === b.provider && a.model === b.model));
}

// ------------------------------------------------------------------ local agents
function AgentCard({ id, st }: { id: "claude" | "codex" | "opencode"; st?: ProviderStatus }) {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const detecting = useApp((s) => s.detecting);
  const a: AgentChoice = { kind: id };
  const active = settings.agent.kind === id;
  const cfg = settings[id];
  const name = id === "claude" ? "Claude Code" : id === "codex" ? "Codex" : "OpenCode";
  const tone = detecting ? "busy" : !st?.installed ? "idle" : st.authenticated ? "ok" : "warn";
  return (
    <div className={cn("surface relative animate-card-in overflow-hidden rounded-2xl p-5 transition-shadow duration-500", active && "border-gradient")} style={{ animationDelay: id === "codex" ? "80ms" : "0ms" }}>
      <div className="relative flex items-start gap-4">
        <AgentLogo agent={a} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-fg">{name}</span>
            {active && <Badge tone="accent">Default</Badge>}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[12px] text-fg-3">
            <StatusDot tone={tone} />
            {detecting ? "Detecting" : !st?.installed ? "Not found on this computer" : st.authenticated ? "Detected & signed in" : "Detected, sign-in required"}
          </div>
          <div className="mt-2 truncate font-mono text-[11px] text-fg-4">{st?.installed ? `${st.version ?? ""} · ${st.path}` : id === "claude" ? "npm i -g @anthropic-ai/claude-code" : id === "codex" ? "npm i -g @openai/codex" : "npm i -g opencode-ai"}</div>
        </div>
      </div>
      <div className="relative mt-4 rounded-xl bg-white/[0.025] p-3">
        <LocalModelField agent={id} maxHeight={196} />
      </div>
      <div className="relative mt-4 flex items-center gap-2">
        <Button size="sm" variant={active ? "secondary" : "white"} icon={active ? <Check className="size-3.5" /> : undefined} disabled={!providerReady(a).ok} onClick={() => update({ agent: a })}>
          {active ? "In use" : "Use this agent"}
        </Button>
        {st?.installed && !st.authenticated && (
          <Button size="sm" variant="outline" icon={<LogIn className="size-3.5" />} onClick={() => void ipc.openLoginTerminal(id, cfg.path).catch((e) => toast.error(String(e)))}>
            Sign in
          </Button>
        )}
        <div className="flex-1" />
        <Popover>
          <PopoverTrigger asChild>
            <Button size="sm" variant="ghost" icon={<Settings2 className="size-3.5" />}>
              Configure
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[320px] p-4">
            <div className="flex flex-col gap-3">
              <Field label="Executable" hint="Auto-detected when empty">
                <Input value={cfg.path} onChange={(e) => update({ [id]: { ...cfg, path: e.target.value } } as never)} placeholder={st?.path ?? "auto"} className="font-mono text-[11.5px]" />
              </Field>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ provider card
function ProviderCard({ p, onOpen, index = 0 }: { p: CatalogProvider; onOpen: () => void; index?: number }) {
  const connected = isConnected(p.id);
  const src = keySource(p.id);
  const n = p.via ? 0 : p.models.length;
  return (
    <button
      onClick={onOpen}
      style={{ animationDelay: `${Math.min(index, 28) * 22}ms` }}
      className={cn(
        "group surface relative flex animate-card-in flex-col gap-3 rounded-2xl p-4 text-left transition-all duration-200 hover:-translate-y-1 hover:bg-panel-2 hover:shadow-[0_18px_40px_-24px_rgba(0,0,0,0.9)] active:scale-[0.985]",
        connected && "shadow-[inset_0_0_0_1px_rgba(52,211,153,0.25),inset_0_1px_0_rgba(255,255,255,0.04)]",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-rotate-3 group-hover:scale-110">
          <ProviderLogo p={p} size={40} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13.5px] font-medium tracking-[-0.015em] text-fg">{p.name}</span>
          </div>
          <div className="mt-0.5 truncate text-[11.5px] text-fg-4">{p.via ? "Routed via OpenRouter" : p.local ? "Runs locally" : p.site || "Custom endpoint"}</div>
          {p.free && <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-ok/80">{p.free}</div>}
        </div>
        {connected ? <CircleCheck className="size-4 shrink-0 text-ok" /> : <ArrowUpRight className="size-4 shrink-0 text-fg-4 opacity-0 transition-opacity group-hover:opacity-100" />}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge>{CATEGORY_META[p.category].label}</Badge>
        {n > 0 && <Badge>{n} models</Badge>}
        {p.free && <Badge tone="ok"><Gift className="size-3" /> Free{p.freeModels ? ` · ${p.freeModels}` : ""}</Badge>}
        {p.keyOptional && <Badge tone="info">No key</Badge>}
        {!connected && src === "env" && <Badge tone="info">Key detected</Badge>}
        {p.protocol === "anthropic" && <Badge tone="violet">Anthropic API</Badge>}
      </div>
    </button>
  );
}

// ------------------------------------------------------------------ freebuff account
/**
 * Freebuff signs in through its own site, like the official CLI: the app asks
 * for a CLI auth code, opens freebuff.com, polls until the browser half is
 * approved, and stores the account token. No API key and no paid plan.
 */
function FreebuffConnect({ p, conn, connected }: { p: CatalogProvider; conn?: { apiKey: string; account?: string; verifiedAt?: number }; connected: boolean }) {
  const connect = useApp((s) => s.connect);
  const disconnect = useApp((s) => s.disconnect);
  const settings = useApp((s) => s.settings);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [key, setKey] = useState(conn?.apiKey ?? "");
  const [base, setBase] = useState("");
  const [testing, setTesting] = useState(false);
  const run = useRef(0);

  useEffect(() => () => { run.current += 1; }, []);

  const chosenModel = () =>
    settings.agent.kind === "api" && settings.agent.provider === "freebuff"
      ? settings.agent.model
      : p.models.find((m) => m.free)?.id ?? p.models[0]?.id;

  const signIn = async () => {
    const id = ++run.current;
    setWaiting(true);
    setError(null);
    try {
      const start = await ipc.freebuffLoginStart();
      toast("Finish signing in on freebuff.com", { description: "This window continues on its own once you approve." });
      for (let i = 0; i < 150; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (run.current !== id) return;
        const poll = await ipc.freebuffLoginPoll();
        if (poll.status === "expired") throw new Error("The sign-in code expired. Start again.");
        if (poll.status === "success" && poll.token) {
          const account = poll.email || poll.name || poll.id || "Freebuff account";
          connect("freebuff", { apiKey: poll.token, baseUrl: "", account, addedAt: Date.now(), verifiedAt: Date.now() });
          toast.success(`Signed in to Freebuff${poll.email ? ` as ${poll.email}` : ""}`);
          return;
        }
      }
      throw new Error("Sign-in timed out. Start again.");
    } catch (e) {
      if (run.current === id) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (run.current === id) setWaiting(false);
    }
  };

  const test = async () => {
    const model = chosenModel();
    if (!model) { toast.error("No Freebuff model in the catalog"); return; }
    setTesting(true);
    try {
      await checkFreebuff({ providerId: p.id, protocol: p.protocol, baseUrl: resolveBaseUrl(p.id), apiKey: resolveKey(p.id), auth: p.auth }, model);
      connect("freebuff", { verifiedAt: Date.now() });
      toast.success("Freebuff account works", { description: `Session admitted on ${model}.` });
    } catch (e) {
      toast.error("Freebuff test failed", { description: String(e instanceof Error ? e.message : e).slice(0, 300) });
    } finally {
      setTesting(false);
    }
  };

  const signOut = async () => {
    run.current += 1;
    const token = resolveKey("freebuff");
    await endFreebuffSessions(token);
    await ipc.freebuffLogout(token);
    disconnect("freebuff");
    toast("Signed out of Freebuff");
  };

  const saveKey = () => {
    if (!key.trim()) { toast.error("Paste a Freebuff API key first"); return; }
    connect("freebuff", { apiKey: key.trim(), baseUrl: base.trim().replace(/\/+$/, ""), addedAt: Date.now() });
    toast.success("Freebuff key saved");
  };

  return (
    <div className="surface-2 flex flex-col gap-4 rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="text-[12.5px] leading-relaxed text-fg-2">
          <span className="font-medium text-fg">Free with a Freebuff account.</span> Sign in on freebuff.com and Creatorz uses the free models your account already has — no API key, no per-token bill.
        </div>
      </div>

      {connected ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 rounded-xl bg-ok/[0.07] px-3 py-2.5 text-[12px] text-ok shadow-[inset_0_0_0_1px_rgba(52,211,153,0.18)]">
            <CircleCheck className="size-4" />
            <span className="min-w-0 truncate">{conn?.account ? `Signed in as ${conn.account}` : "Freebuff account connected"}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="white" icon={<Plug className="size-3.5" />} onClick={saveKey}>
              Save key
            </Button>
            <Button variant="secondary" icon={testing ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />} onClick={() => void test()} disabled={testing}>
              Test account & model
            </Button>
            <div className="flex-1" />
            <Button variant="ghost" icon={<Unplug className="size-3.5" />} onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
          {conn?.verifiedAt && (
            <div className="flex items-center gap-1.5 text-[11.5px] text-ok">
              <CircleCheck className="size-3.5" /> Account verified · free session accepted
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button variant="white" className="self-start" icon={waiting ? <Spinner className="size-3.5" /> : <LogIn className="size-3.5" />} onClick={() => void signIn()} disabled={waiting}>
            {waiting ? "Waiting for freebuff.com…" : "Sign in with Freebuff"}
          </Button>
          {waiting && <div className="text-[11.5px] text-fg-3">A browser tab opened. Approve the sign-in there; this window finishes by itself.</div>}
          {error && <div className="text-[11.5px] text-err">{error}</div>}
        </div>
      )}

      <button onClick={() => setShowKey(!showKey)} className="self-start text-[11.5px] text-fg-4 underline-offset-2 hover:text-fg hover:underline">
        {showKey ? "Hide API key" : "Use a paid Freebuff API key instead"}
      </button>
      {showKey && (
        <div className="flex flex-col gap-2">
          <Field label="Freebuff API key" hint="For paid API keys created at freebuff.com/account/api">
            <div className="flex gap-2">
              <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" className="font-mono text-[12px]" />
              <Button variant="secondary" onClick={saveKey}>Use</Button>
            </div>
          </Field>
          <Field label="Base URL" hint="Leave empty for www.codebuff.com/api/v1">
            <Input value={base} onChange={(e) => setBase(e.target.value)} placeholder={p.baseUrl} className="font-mono text-[11.5px]" />
          </Field>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ connect sheet
function ConnectSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const p = id ? getProvider(id) : undefined;
  const settings = useApp((s) => s.settings);
  const envKeys = useApp((s) => s.envKeys);
  const connect = useApp((s) => s.connect);
  const disconnect = useApp((s) => s.disconnect);
  const update = useApp((s) => s.updateSettings);
  const setSheet = (v: string | null) => useApp.setState({ providerSheet: v });
  const conn = id ? settings.connections[id] : undefined;
  const [key, setKey] = useState("");
  const [base, setBase] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [q, setQ] = useState("");
  const [manualModel, setManualModel] = useState("");

  useEffect(() => {
    if (!p) return;
    setKey(conn?.apiKey ?? "");
    setBase(conn?.baseUrl || (p.needsBaseUrl || p.editBase ? p.baseUrl : ""));
    setQ("");
    setManualModel("");
    setShowKey(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!p) return <Sheet open={false} onOpenChange={() => onClose()} title="Provider"><div /></Sheet>;
  const connected = isConnected(p.id);
  const envName = p.env.find((e) => envKeys[e]);
  const showBase = p.needsBaseUrl || p.editBase || p.local || !!conn?.baseUrl;
  const selected = settings.agent.kind === "api" && settings.agent.provider === p.id ? [settings.agent.model] : [];
  const models = modelsOf(p, conn?.models, [...(conn?.customModels ?? []), ...selected]);
  const s = q.trim().toLowerCase();
  const matching = s ? models.filter((m) => m.name.toLowerCase().includes(s) || m.id.toLowerCase().includes(s)) : models;
  const shown = matching.slice(0, 300);
  const orConnected = isConnected("openrouter");

  const save = () => {
    if (p.needsBaseUrl && !base.trim()) { toast.error("A base URL is required for this provider"); return false; }
    const baseUrl = (base.trim() || p.baseUrl).replace(/\/+$/, "");
    try {
      const url = new URL(baseUrl);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("Invalid endpoint");
    } catch { toast.error("Enter an HTTP or HTTPS API base URL without credentials, query or fragment"); return false; }
    if (!p.keyOptional && !key.trim() && !envName) { toast.error(`An API key is required for ${p.name}`); return false; }
    const changed = key.trim() !== (conn?.apiKey ?? "") || baseUrl !== resolveBaseUrl(p.id);
    connect(p.id, { apiKey: key.trim(), baseUrl: baseUrl !== p.baseUrl || p.needsBaseUrl ? baseUrl : "", ...(changed ? { models: undefined, verifiedAt: undefined } : {}) });
    toast.success(`${p.name} connected`);
    return true;
  };
  const test = async () => {
    if (!save()) return;
    setTesting(true);
    try {
      if (p.id === "freebuff") {
        const model = models.find((m) => m.free)?.id ?? models[0]?.id;
        if (!model) { toast.error("No Freebuff model in the catalog"); return; }
        await checkFreebuff({ providerId: p.id, protocol: p.protocol, baseUrl: resolveBaseUrl(p.id), apiKey: resolveKey(p.id), auth: p.auth }, model);
        connect(p.id, { verifiedAt: Date.now() });
        toast.success("Freebuff key works", { description: "Signed in; a tiny ping was sent." });
        return;
      }
      const ids = await listModels({ providerId: p.id, protocol: p.protocol, baseUrl: resolveBaseUrl(p.id), apiKey: resolveKey(p.id), auth: p.auth });
      const current = useApp.getState().settings.connections[p.id];
      if (current?.apiKey !== key.trim() || resolveBaseUrl(p.id) !== (base.trim() || p.baseUrl).replace(/\/+$/, "")) return;
      connect(p.id, { models: uniqueModelIds(ids), verifiedAt: Date.now() });
      toast.success(`Connection works: ${ids.length} models`);
    } catch (e) {
      toast.error("Connection test failed", { description: String(e instanceof Error ? e.message : e).slice(0, 300) });
    } finally {
      setTesting(false);
    }
  };
  const use = (model: string) => {
    model = model.trim();
    if (!model) return;
    if (p.via === "openrouter" && !orConnected) { toast.error("Connect OpenRouter first"); return; }
    if (p.via !== "openrouter" && !save()) return;
    if (!models.some((entry) => entry.id === model)) connect(p.id, { customModels: uniqueModelIds([...(conn?.customModels ?? []), model]) });
    update({ agent: { kind: "api", provider: p.id, model } });
    toast.success(`Now generating with ${model}`, { description: p.name });
  };
  const fav = (mid: string) => {
    const k = `${p.id}::${mid}`;
    const f = settings.favoriteModels;
    update({ favoriteModels: f.includes(k) ? f.filter((x) => x !== k) : [k, ...f] });
  };

  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onClose()} title={`Connect ${p.name}`}>
      <div className="relative shrink-0 overflow-hidden px-7 pb-6 pt-7">
        <div className="relative flex items-center gap-4">
          <ProviderLogo p={p} size={60} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[21px] font-semibold tracking-[-0.03em] text-fg">{p.name}</h2>
              {connected && (
                <Badge tone="ok">
                  <Check className="size-3" /> Connected
                </Badge>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge>{CATEGORY_META[p.category].label}</Badge>
              <Badge tone={p.protocol === "anthropic" ? "violet" : "default"}>{p.protocol === "anthropic" ? "Anthropic Messages API" : "OpenAI-compatible"}</Badge>
              {p.site && (
                <button onClick={() => open(`https://${p.site}`)} className="inline-flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-fg">
                  {p.site} <ArrowUpRight className="size-3" />
                </button>
              )}
              {p.doc && (
                <button onClick={() => open(p.doc!)} className="inline-flex items-center gap-1 text-[11.5px] text-fg-3 hover:text-fg">
                  <BookOpen className="size-3" /> Docs
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-8">
        {p.free && (
          <div className="mb-4 flex items-start gap-3 rounded-2xl bg-ok/[0.07] px-4 py-3 shadow-[inset_0_0_0_1px_rgba(52,211,153,0.18)]">
            <Gift className="mt-0.5 size-4 shrink-0 text-ok" />
            <div className="text-[12.5px] leading-relaxed text-fg-2">
              <span className="font-medium text-ok">Free to use. </span>
              {p.free}
              {p.freeModels ? ` · ${p.freeModels} free model${p.freeModels > 1 ? "s" : ""} flagged below.` : ""}
            </div>
          </div>
        )}
        {p.id === "freebuff" ? (
          <FreebuffConnect p={p} conn={conn} connected={connected} />
        ) : p.via === "openrouter" ? (
          <div className="surface-2 flex flex-col gap-3 rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <Route className="mt-0.5 size-4 shrink-0 text-accent" />
              <div className="text-[12.5px] leading-relaxed text-fg-2">
                {p.name} is reached through <span className="font-medium text-fg">OpenRouter</span>. Requests use your OpenRouter key and are pinned to {p.name} with provider routing. No separate account is needed.
              </div>
            </div>
            {!orConnected && (
              <Button size="sm" variant="white" className="self-start" icon={<Plug className="size-3.5" />} onClick={() => setSheet("openrouter")}>
                Connect OpenRouter first
              </Button>
            )}
          </div>
        ) : (
          <div className="surface-2 flex flex-col gap-4 rounded-2xl p-4">
            <Field
              label={p.keyOptional ? "API key (optional)" : "API key"}
              hint={envName ? (
                <span className="inline-flex items-center gap-1 text-info">
                  <KeyRound className="size-3" /> Found ${envName} in your environment. Leave empty to use it.
                </span>
              ) : p.env.length ? (
                <>Or set the <span className="font-mono text-fg-2">{p.env[0]}</span> environment variable</>
              ) : undefined}
            >
              <div className="relative">
                <Input type={showKey ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} placeholder={envName ? "Using environment key" : p.keyOptional ? "Not required for local servers" : "Paste your key"} className="pr-9 font-mono text-[12px]" />
                <button onClick={() => setShowKey(!showKey)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-4 hover:text-fg" aria-label={showKey ? "Hide key" : "Show key"}>
                  {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </Field>
            {showBase && (
              <Field label="Base URL" hint={p.note}>
                <Input value={base} onChange={(e) => setBase(e.target.value)} placeholder={p.baseUrl || "https://…/v1"} className="font-mono text-[11.5px]" />
              </Field>
            )}
            {!showBase && p.baseUrl && <div className="font-mono text-[11px] text-fg-4">{p.baseUrl}</div>}
            <div className="flex items-center gap-2">
              <Button variant="white" icon={<Plug className="size-3.5" />} onClick={save}>
                {connected ? "Save" : "Connect"}
              </Button>
              <Button variant="secondary" icon={testing ? <Spinner className="size-3.5" /> : <RefreshCw className="size-3.5" />} onClick={() => void test()} disabled={testing}>
                {p.id === "freebuff" ? "Test key" : "Test & load models"}
              </Button>
              <div className="flex-1" />
              {conn && (
                <Button
                  variant="ghost"
                  icon={<Unplug className="size-3.5" />}
                  onClick={() => {
                    disconnect(p.id);
                    toast(`${p.name} disconnected`);
                  }}
                >
                  Disconnect
                </Button>
              )}
            </div>
            {conn?.verifiedAt && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-ok">
                <CircleCheck className="size-3.5" /> Model endpoint verified · {conn.models?.length ?? 0} model IDs returned
              </div>
            )}
          </div>
        )}

        <div className="mt-7 flex items-center justify-between gap-3">
          <div className="text-[13px] font-medium text-fg">
            Models <span className="text-fg-4">{fmtInt(models.length)}</span>
          </div>
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter models" className="h-7 pl-8 text-[12px]" />
          </div>
        </div>
          <div className="mt-3 rounded-2xl bg-white/[0.025] p-4 text-[12px] leading-relaxed text-fg-3">
            {conn?.models ? "Showing the model IDs returned by your endpoint, plus your saved choices." : "Catalog suggestions. Use Test & load models to check the IDs exposed by your endpoint."} You can also enter an exact model ID:
            <div className="mt-3 flex gap-2">
              <Input aria-label="Custom model ID" value={manualModel} onChange={(e) => setManualModel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); use(manualModel); } }} placeholder="Exact model ID" className="font-mono text-[12px]" />
              <Button variant="white" disabled={!manualModel.trim() || (p.via === "openrouter" && !orConnected)} onClick={() => use(manualModel.trim())}>
                Use
              </Button>
            </div>
          </div>
        <div className="mt-3 flex flex-col gap-0.5">
          {shown.map((m) => {
            const isCurrent = sameAgent(settings.agent, { kind: "api", provider: p.id, model: m.id });
            const isFav = settings.favoriteModels.includes(`${p.id}::${m.id}`);
            return (
              <div key={m.id} className={cn("group flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-white/[0.035]", isCurrent && "bg-accent/[0.07]")}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[12.5px] font-medium text-fg">{m.name}</span>
                    {m.vision && <Eye className="size-3 shrink-0 text-fg-4" />}
                    {m.reasoning && <Brain className="size-3 shrink-0 text-fg-4" />}
                    {m.tools && <Wrench className="size-3 shrink-0 text-fg-4" />}
                    {m.capabilitiesKnown === false && <Badge className="h-4 px-1 text-[9.5px]">capabilities unknown</Badge>}
                    {m.openWeights && <Badge className="h-4 px-1 text-[9.5px]">open</Badge>}
                    {m.free && (p.free || p.local) && <Badge tone="ok" className="h-4 px-1 text-[9.5px]">free</Badge>}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-fg-4">{m.id}</div>
                </div>
                <div className="shrink-0 text-right font-mono text-[10.5px] leading-tight text-fg-3">
                  {m.context ? <div>{fmtContext(m.context)} ctx</div> : null}
                  {m.cost ? <div className="text-fg-4">{fmtCost(m.cost)}</div> : null}
                </div>
                <button onClick={() => fav(m.id)} className={cn("grid size-7 place-items-center rounded-lg hover:bg-white/10", isFav ? "text-accent-2" : "text-fg-4 opacity-0 group-hover:opacity-100")} aria-label="Favorite">
                  <Star className={cn("size-3.5", isFav && "fill-current")} />
                </button>
                <Button size="xs" variant={isCurrent ? "primary" : "secondary"} onClick={() => use(m.id)} disabled={!isCurrent && p.via === "openrouter" && !orConnected}>
                  {isCurrent ? "In use" : "Use"}
                </Button>
              </div>
            );
          })}
          {matching.length > shown.length && <div className="px-3 py-2 text-[11.5px] text-fg-4">Showing {shown.length} of {matching.length} matches. Refine the filter.</div>}
          {matching.length === 0 && <div className="px-3 py-4 text-[12px] text-fg-4">{q ? `No model matches “${q}”.` : "No model IDs available. Enter one above to continue."}</div>}
        </div>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ page
type Filter = "all" | "popular" | "free" | "connected" | Category;

export function Providers() {
  const status = useCatalog((s) => s.status);
  const providers = useCatalog((s) => s.providers);
  const modelCount = useCatalog((s) => s.modelCount);
  const generatedAt = useCatalog((s) => s.generatedAt);
  const refreshedAt = useCatalog((s) => s.refreshedAt);
  const refreshSources = useCatalog((s) => s.refreshSources);
  const refreshing = useCatalog((s) => s.refreshing);
  const refreshError = useCatalog((s) => s.refreshError);
  const refreshCatalog = useCatalog((s) => s.refresh);
  const loadLocal = useApp((s) => s.loadLocalModels);
  const load = useCatalog((s) => s.load);
  const cli = useApp((s) => s.providers);
  const detect = useApp((s) => s.detectProviders);
  const scan = useApp((s) => s.scanEnvKeys);
  const sheet = useApp((s) => s.providerSheet);
  useApp((s) => s.settings.connections);
  useApp((s) => s.envKeys);
  const connected = useConnectedProviders();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: providers.length, popular: providers.filter((p) => p.popular).length, free: providers.filter((p) => p.free).length, connected: connected.length };
    for (const p of providers) c[p.category] = (c[p.category] ?? 0) + 1;
    return c;
  }, [providers, connected]);

  const list = useMemo(() => {
    let l = searchProviders(providers, q);
    if (filter === "popular") l = l.filter((p) => p.popular);
    else if (filter === "free")
      l = l
        .filter((p) => p.free)
        .sort((a, b) => Number(b.id === "freebuff") - Number(a.id === "freebuff") || Number(!!a.local) - Number(!!b.local) || Number(!!b.popular) - Number(!!a.popular) || Number(!!b.keyOptional) - Number(!!a.keyOptional) || (b.freeModels ?? 0) - (a.freeModels ?? 0));
    else if (filter === "connected") l = l.filter((p) => connected.includes(p));
    else if (filter !== "all") l = l.filter((p) => p.category === filter);
    return l;
  }, [providers, q, filter, connected]);

  const doScan = async () => {
    setScanning(true);
    const n = await scan();
    await detect();
    setScanning(false);
    toast.success(n ? `Found ${n} API key${n > 1 ? "s" : ""} in your environment` : "No API key found in environment variables", { description: "Claude Code and Codex were re-detected too." });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-9 px-10 pb-24 pt-10">
        <PageHeader
          eyebrow="Integrations"
          title="Providers"
          description={
            <>
              Generate with your local agents or any of <span className="text-fg">{providers.length || "320+"} AI providers</span> and <span className="text-fg">{fmtInt(modelCount)} tool-capable models</span>. Keys stay on this computer.
            </>
          }
          right={
            <>
              <Button
                variant="secondary"
                icon={<RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />}
                disabled={refreshing}
                onClick={() =>
                  void Promise.all([refreshCatalog(), loadLocal(true)]).then(([r]) => {
                    if (r) toast.success("Catalog updated", { description: `${r.sources.join(", ")} · ${r.providers} providers${r.added ? ` · ${r.added} new models` : " · already up to date"}` });
                    else toast.error("Could not update the catalog", { description: useCatalog.getState().refreshError });
                  })
                }
              >
                {refreshing ? "Updating…" : "Update models"}
              </Button>
              <Button variant="secondary" icon={scanning ? <Spinner className="size-3.5" /> : <ScanSearch className="size-3.5" />} onClick={() => void doScan()} disabled={scanning}>
                Scan for keys
              </Button>
            </>
          }
        />

        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-fg-2">
            <Laptop className="size-3.5 text-fg-3" /> Local agents <span className="text-fg-4">· detected automatically, no key needed</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <AgentCard id="claude" st={cli.find((c) => c.id === "claude")} />
            <AgentCard id="codex" st={cli.find((c) => c.id === "codex")} />
            <AgentCard id="opencode" st={cli.find((c) => c.id === "opencode")} />
          </div>
        </section>

        {connected.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-[12px] font-medium text-fg-2">
              <Plug className="size-3.5 text-fg-3" /> Connected <span className="text-fg-4">· {connected.length}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {connected.map((p) => (
                <button key={p.id} onClick={() => useApp.setState({ providerSheet: p.id })} className="surface-2 flex items-center gap-2.5 rounded-xl py-2 pl-2 pr-3.5 transition-colors hover:bg-panel-3">
                  <ProviderLogo p={p} size={28} />
                  <div className="text-left">
                    <div className="text-[12.5px] font-medium text-fg">{p.name}</div>
                    <div className="text-[10.5px] text-fg-4">{keySource(p.id) === "env" ? "Environment key" : keySource(p.id) === "openrouter" ? "Via OpenRouter" : p.keyOptional ? "Local" : "API key"}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-4">
          <div className="sticky top-0 z-10 -mx-3 flex flex-wrap items-center gap-3 bg-bg/85 px-3 py-3 backdrop-blur-xl">
            <div className="relative w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search providers or models…" className="h-9 pl-9" />
            </div>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={(["all", "popular", "free", "connected", "cloud", "gateway", "enterprise", "china", "local", "custom"] as Filter[]).map((f) => ({
                value: f,
                label: f === "all" ? "All" : f === "popular" ? "Popular" : f === "free" ? "Free" : f === "connected" ? "Connected" : CATEGORY_META[f as Category].label,
                icon: f === "free" ? <Gift className="size-3" /> : undefined,
                count: counts[f] ?? 0,
              }))}
            />
          </div>

          {status === "loading" && (
            <div className="flex items-center justify-center gap-2 py-20 text-fg-3">
              <Spinner /> Loading catalog…
            </div>
          )}
          {status === "error" && <div className="py-10 text-center text-err">The provider catalog could not be loaded.</div>}
          {filter === "free" && (
            <div className="-mt-1 flex items-center gap-1.5 text-[12px] text-fg-3">
              <Gift className="size-3.5 text-ok" /> Providers with a free tier, free models or no key at all. Local runtimes are free on your own GPU.
            </div>
          )}
          {filter !== "all" && filter !== "popular" && filter !== "free" && filter !== "connected" && (
            <div className="-mt-1 flex items-center gap-1.5 text-[12px] text-fg-3">
              <Info className="size-3.5" /> {CATEGORY_META[filter as Category].description}
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(236px,1fr))] gap-3">
            {list.map((p, i) => (
              <ProviderCard key={`${filter}:${p.id}`} p={p} index={i} onOpen={() => useApp.setState({ providerSheet: p.id })} />
            ))}
          </div>
          {status === "ready" && list.length === 0 && <div className="py-16 text-center text-[13px] text-fg-3">No provider matches “{q}”.</div>}
        </section>

        <div className="text-center text-[11.5px] text-fg-4">
          {refreshedAt
            ? `Models updated ${timeAgo(refreshedAt)} from ${(refreshSources ?? []).join(", ")}`
            : `Catalog compiled from models.dev, LiteLLM and OpenRouter${generatedAt ? ` · ${new Date(generatedAt).toLocaleDateString()}` : ""}`}
          {" "}· refreshed automatically every 6 hours
          {refreshError && <span className="text-warn"> · last update failed: {refreshError}</span>}
        </div>
      </div>
      <ConnectSheet id={sheet} onClose={() => useApp.setState({ providerSheet: null })} />
    </div>
  );
}
