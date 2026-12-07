import { toast } from "sonner";
import { getDoc, type ProjectDoc } from "../store/doc";
import { useApp, isConnected, resolveBaseUrl, resolveKey, type AgentChoice } from "../store/app";
import { getProvider } from "../providers/catalog";
import { localModelList } from "../providers/models";
import { modeOf, studioOf, uid } from "../core/project";
import { ipc, onAgentEvent, isTauri } from "../lib/ipc";
import { buildInstructions, buildTaskPrompt, type TaskOptions } from "./prompts";
import { handleClaudeEvent, handleCodexEvent, type CliRunState } from "./cli";
import { runApiAgent } from "./api";
import { useHistory } from "../store/history";

const cliRuns = new Map<string, CliRunState>();
const apiRuns = new Map<string, AbortController>();

export const CLI_NAMES = { claude: "Claude Code", codex: "Codex" } as const;

export function agentLabel(a: AgentChoice): { title: string; subtitle: string } {
  if (a.kind === "claude" || a.kind === "codex") {
    const { settings, localModels } = useApp.getState();
    const model = settings[a.kind].model;
    const catalog = getProvider(a.kind === "claude" ? "anthropic" : "openai")?.models ?? [];
    const known = model ? localModelList(a.kind, localModels, catalog).find((m) => m.id === model) : undefined;
    return { title: CLI_NAMES[a.kind], subtitle: model ? known?.label ?? model : "Default model" };
  }
  const p = getProvider(a.provider);
  const m = p?.models.find((x) => x.id === a.model) ?? getProvider("openrouter")?.models.find((x) => x.id === a.model);
  return { title: m?.name ?? a.model, subtitle: p?.name ?? a.provider };
}

export function providerReady(a: AgentChoice): { ok: boolean; reason?: string } {
  const { providers, settings } = useApp.getState();
  if (a.kind === "claude" || a.kind === "codex") {
    if (!isTauri) return { ok: false, reason: "Local agents need the desktop app" };
    const p = providers.find((x) => x.id === a.kind);
    if (!p?.installed && !settings[a.kind].path) return { ok: false, reason: `${CLI_NAMES[a.kind]} is not installed` };
    return { ok: true };
  }
  const p = getProvider(a.provider);
  if (!p) return { ok: false, reason: "Unknown provider" };
  if (!isConnected(a.provider)) return { ok: false, reason: `Connect ${p.name} first` };
  if (!a.model) return { ok: false, reason: "Pick a model" };
  return { ok: true };
}

export interface GenerateRequest extends TaskOptions {
  agent?: AgentChoice;
}

export async function startGeneration(doc: ProjectDoc, req: GenerateRequest) {
  if (doc.gen.status === "running") throw new Error("A generation is already running in this tab");
  const { settings } = useApp.getState();
  const agent = req.agent ?? settings.agent;
  const ready = providerReady(agent);
  if (!ready.ok) {
    toast.error("Model unavailable", { description: ready.reason, action: { label: "Providers", onClick: () => useApp.getState().setView("providers") } });
    throw new Error(ready.reason);
  }
  const runId = uid("run_");
  const label = agentLabel(agent);
  const kind = agent.kind === "api" ? "api" : agent.kind;
  doc.rememberContext = settings.generation.contextSaver;
  const task = buildTaskPrompt(doc, { ...req, askQuestions: req.askQuestions ?? settings.generation.askQuestions }, settings.generation.contextSaver);
  doc.gen = { status: "running", provider: kind, label: `${label.subtitle} · ${label.title}`, runId, startedAt: Date.now(), toolCalls: 0, checkpoint: doc.undoStack.length, phase: "plan", progress: 2, message: "Starting" };
  doc.log({ kind: "user", text: req.prompt });
  const instructions = buildInstructions(settings, kind, modeOf(doc.project), studioOf(doc.project));
  if (doc.rememberContext) doc.context.lastRun = { status: "interrupted", label: doc.gen.label ?? kind, at: Date.now() };
  doc.touch(false);

  if (agent.kind === "claude" || agent.kind === "codex") {
    const provider = agent.kind;
    const st: CliRunState = { runId, docId: doc.id, provider, stderr: [], finished: false, resultSeen: false, items: new Map() };
    cliRuns.set(runId, st);
    const s = settings[provider];
    const resumeSession = settings.generation.contextSaver && req.mode === "edit" && doc.context.sessionModels[provider] === s.model
      ? doc.sessions[provider] ?? null : null;
    if (!resumeSession) delete doc.sessions[provider];
    doc.context.sessionModels[provider] = s.model;
    try {
      await ipc.agentStart({
        runId,
        provider,
        projectId: doc.id,
        prompt: task,
        model: s.model || null,
        effort: (provider === "claude" ? settings.claude.effort : settings.codex.effort) || null,
        resumeSession,
        instructions,
        executable: s.path || null,
        disabledSkills: settings.disabledSkills,
        blender: settings.blender.enabled ? { enabled: true, command: settings.blender.command, args: settings.blender.args.split(/\s+/).filter(Boolean) } : null,
      });
      doc.log({ kind: "system", level: "info", text: `${CLI_NAMES[provider]} started${s.model ? ` (${s.model})` : ""}.` });
    } catch (e) {
      cliRuns.delete(runId);
      finish(doc, "error", `Could not start ${CLI_NAMES[provider]}: ${e}`);
    }
    return;
  }

  const p = getProvider(agent.provider)!;
  const ctrl = new AbortController();
  apiRuns.set(runId, ctrl);
  doc.log({ kind: "system", level: "info", text: `${p.name} · ${agent.model} started.` });
  const run = runApiAgent(
    doc,
    {
      providerId: p.id,
      protocol: p.protocol,
      baseUrl: resolveBaseUrl(p.id),
      apiKey: resolveKey(p.id),
      auth: p.auth,
      model: agent.model,
      contextWindow: p.models.find((model) => model.id === agent.model)?.context,
      route: p.via === "openrouter" ? p.route : undefined,
    },
    { system: instructions, prompt: task, signal: ctrl.signal, disabledSkills: settings.disabledSkills },
  );
  run
    .then(() => finish(doc, "done"))
    .catch((e) => {
      if (ctrl.signal.aborted) finish(doc, "cancelled");
      else finish(doc, "error", e instanceof Error ? e.message : String(e));
    })
    .finally(() => apiRuns.delete(runId));
}

export async function cancelGeneration(doc: ProjectDoc) {
  const runId = doc.gen.runId;
  if (!runId || doc.gen.status !== "running") return;
  doc.cancelQuestions();
  const api = apiRuns.get(runId);
  if (api) api.abort();
  if (cliRuns.has(runId)) {
    const st = cliRuns.get(runId)!;
    st.finished = true;
    await ipc.agentCancel(runId).catch(() => undefined);
    finish(doc, "cancelled");
  }
}

/** Undo everything the last generation did. */
export function revertGeneration(doc: ProjectDoc) {
  if (doc.gen.checkpoint === undefined) return;
  doc.revertTo(doc.gen.checkpoint);
  doc.log({ kind: "system", level: "info", text: "Reverted the last generation." });
}

function finish(doc: ProjectDoc, status: "done" | "error" | "cancelled", error?: string) {
  if (doc.gen.status !== "running") return;
  doc.cancelQuestions();
  doc.gen = { ...doc.gen, status, endedAt: Date.now(), progress: status === "done" ? 100 : doc.gen.progress, phase: status === "done" ? "done" : doc.gen.phase };
  if (doc.rememberContext) {
    doc.context.lastRun = { status, label: doc.gen.label ?? "", at: Date.now() };
    doc.context.updatedAt = Date.now();
  }
  if (status === "error") {
    doc.log({ kind: "system", level: "error", text: error ?? "Generation failed" });
    toast.error("Generation failed", { description: error?.slice(0, 240) });
  } else if (status === "cancelled") doc.log({ kind: "system", level: "warn", text: "Generation cancelled." });
  else {
    const secs = Math.round(((doc.gen.endedAt ?? Date.now()) - (doc.gen.startedAt ?? Date.now())) / 1000);
    toast.success(`${doc.project.meta.name} is ready`, { description: `${doc.gen.toolCalls} actions in ${secs}s` });
  }
  doc.dirty = true;
  doc.touch(false);
  void useApp.getState().saveDoc(doc, true).catch(() => undefined);
  void useHistory.getState().save(doc);
}

/**
 * Multi-agent: launch the same brief with several agents at once, each building its own
 * variation in a new tab. Agents skip the questionnaire so they can all start immediately.
 */
export async function launchSquad(prompt: string, agents: AgentChoice[], opts: Omit<GenerateRequest, "prompt" | "mode" | "agent"> = {}, name?: string) {
  const app = useApp.getState();
  const ready = agents.filter((a) => providerReady(a).ok);
  if (!ready.length) {
    toast.error("None of the selected agents is ready");
    return [];
  }
  const base = name || prompt.trim().split(/\s+/).slice(0, 3).join(" ") || "Variation";
  const docs: ProjectDoc[] = [];
  for (const agent of ready) {
    const l = agentLabel(agent);
    const doc = app.newProject(`${base} · ${agent.kind === "api" ? l.title : CLI_NAMES[agent.kind]}`);
    docs.push(doc);
    void startGeneration(doc, { prompt, mode: "create", agent, askQuestions: false, ...opts }).catch(() => undefined);
  }
  if (ready.length < agents.length) toast.warning(`${agents.length - ready.length} agent(s) skipped (not ready)`);
  else toast.success(`${ready.length} agents are building in parallel`);
  return docs;
}

let listening = false;
export async function initAgentEvents() {
  if (listening) return;
  listening = true;
  await onAgentEvent((ev) => {
    const st = cliRuns.get(ev.runId);
    if (!st) return;
    const doc = getDoc(st.docId);
    if (!doc) return;
    if (ev.stream === "stdout" && ev.line) {
      const line = ev.line.trim();
      if (!line) return;
      let obj: unknown;
      try {
        obj = JSON.parse(line);
      } catch {
        if (line.length < 400) st.stderr.push(line);
        return;
      }
      try {
        if (st.provider === "claude") handleClaudeEvent(doc, st, obj);
        else handleCodexEvent(doc, st, obj);
      } catch (e) {
        console.warn("agent event parse error", e);
      }
    } else if (ev.stream === "stderr" && ev.line) {
      st.stderr.push(ev.line);
      if (st.stderr.length > 60) st.stderr.shift();
    } else if (ev.stream === "error") {
      st.stderr.push(ev.line ?? "error");
      if (!st.finished) {
        st.finished = true;
        cliRuns.delete(ev.runId);
        finish(doc, "error", ev.line ?? "Agent process error");
      }
    } else if (ev.stream === "exit") {
      if (st.finished) {
        cliRuns.delete(ev.runId);
        return;
      }
      st.finished = true;
      cliRuns.delete(ev.runId);
      const tail = st.stderr.filter((l) => l.trim()).slice(-6).join("\n");
      if (ev.code === 0 && !st.lastError && st.resultSeen) finish(doc, "done");
      else finish(doc, "error", `${CLI_NAMES[st.provider]} exited with code ${ev.code ?? "?"}${st.lastError ? ` (${st.lastError})` : ""}${tail ? `\n${tail}` : ""}`);
    }
  });
}
