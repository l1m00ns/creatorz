import { toast } from "sonner";
import { getDoc, type ProjectDoc } from "../store/doc";
import { useApp, isConnected, resolveBaseUrl, resolveKey, type AgentChoice } from "../store/app";
import { getProvider } from "../providers/catalog";
import { localModelList } from "../providers/models";
import { modeOf, studioOf, uid } from "../core/project";
import { ipc, onAgentEvent, isTauri } from "../lib/ipc";
import { buildInstructions, buildTaskPrompt, routedSkills, type TaskOptions } from "./prompts";
import { handleClaudeEvent, handleCodexEvent, handleOpencodeEvent, type CliRunState } from "./cli";
import { runApiAgent } from "./api";
import { useHistory } from "../store/history";
import { useQuota } from "../store/quota";
import { useAnnotations, type Annotation } from "../store/annotations";
import { logger } from "../lib/logger";

const cliRuns = new Map<string, CliRunState>();
const apiRuns = new Map<string, AbortController>();

export const CLI_NAMES = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode" } as const;

export function agentLabel(a: AgentChoice): { title: string; subtitle: string } {
  if (a.kind !== "api") {
    const { settings, localModels } = useApp.getState();
    const model = settings[a.kind].model;
    const catalog = getProvider(a.kind === "claude" ? "anthropic" : a.kind === "codex" ? "openai" : "opencode")?.models ?? [];
    const known = model ? localModelList(a.kind, localModels, catalog).find((m) => m.id === model) : undefined;
    return { title: CLI_NAMES[a.kind], subtitle: model ? known?.label ?? model : "Default model" };
  }
  const p = getProvider(a.provider);
  const m = p?.models.find((x) => x.id === a.model) ?? getProvider("openrouter")?.models.find((x) => x.id === a.model);
  return { title: m?.name ?? a.model, subtitle: p?.name ?? a.provider };
}

export function providerReady(a: AgentChoice): { ok: boolean; reason?: string } {
  const { providers, settings } = useApp.getState();
  if (a.kind !== "api") {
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

const sameAgent = (a: AgentChoice, b: AgentChoice) => JSON.stringify(a) === JSON.stringify(b);

/** True when a different, ready fallback is configured. */
function fallbackFor(agent: AgentChoice): AgentChoice | null {
  const fb = useApp.getState().settings.fallback;
  if (!fb || sameAgent(fb, agent)) return null;
  return providerReady(fb).ok ? fb : null;
}

/** One short, read-only pass over the current asset: verdict, flaws, fixes. */
export async function analyzeAsset(doc: ProjectDoc) {
  if (doc.gen.status === "running") return;
  await startGeneration(doc, {
    prompt:
      "Analyze the current asset as a reviewer, without modifying anything. " +
      "Use at most 8 read-only tool calls (inspect, validate, render a view if useful) and never call a tool that changes the asset. " +
      "Reply with: a one-line verdict, the 3 strongest qualities, the 3 biggest problems with evidence, and the 3 highest-impact fixes in priority order. " +
      "Keep it under 250 words and answer in the user's language.",
    mode: "edit",
    askQuestions: false,
    review: false,
    // Pending selection notes belong to the user's next real request.
    annotations: [],
  });
}

export async function startGeneration(doc: ProjectDoc, req: GenerateRequest) {
  if (doc.gen.status === "running") throw new Error("A generation is already running in this tab");
  const { settings } = useApp.getState();
  const agent = req.agent ?? settings.agent;
  await begin(doc, req, agent, 0);
}

async function begin(doc: ProjectDoc, req: GenerateRequest, agent: AgentChoice, depth: number, carry?: Annotation[]) {
  const { settings } = useApp.getState();
  const ready = providerReady(agent);
  if (!ready.ok) {
    const fb = fallbackFor(agent);
    if (depth === 0 && fb) {
      doc.log({ kind: "system", level: "warn", text: `${agentLabel(agent).title} is unavailable (${ready.reason}). Falling back to ${agentLabel(fb).title}.` });
      logger.warn("agent", `primary unavailable, using fallback ${agentLabel(fb).title}`);
      // Notes stay attached to the run even when the primary never started.
      const notes = req.annotations ?? carry ?? (depth === 0 ? useAnnotations.getState().consume() : []);
      return begin(doc, { ...req, annotations: notes }, fb, 1, notes);
    }
    toast.error("Model unavailable", { description: ready.reason, action: { label: "Providers", onClick: () => useApp.getState().setView("providers") } });
    throw new Error(ready.reason);
  }

  // Selection notes belong to exactly one run: consumed here, then carried through fallbacks.
  const annotations = req.annotations ?? carry ?? (depth === 0 ? useAnnotations.getState().consume() : []);
  const request: GenerateRequest = { ...req, annotations };
  const runId = uid("run_");
  const label = agentLabel(agent);
  const kind = agent.kind === "api" ? "api" : agent.kind;
  const economy = settings.economy.enabled;
  doc.rememberContext = settings.generation.contextSaver || economy;
  const task = buildTaskPrompt(
    doc,
    { ...request, askQuestions: request.askQuestions ?? settings.generation.askQuestions, economy },
    settings.generation.contextSaver,
  );
  doc.gen = { status: "running", provider: kind, label: `${label.subtitle} · ${label.title}`, runId, startedAt: Date.now(), toolCalls: 0, tokensIn: 0, tokensOut: 0, checkpoint: doc.undoStack.length, phase: "plan", progress: 2, message: "Starting" };
  if (depth === 0) {
    doc.log({ kind: "user", text: req.prompt });
    if (req.images?.length) doc.log({ kind: "system", level: "info", text: `${req.images.length} reference image${req.images.length === 1 ? "" : "s"} attached.` });
  }
  const instructions = buildInstructions(settings, kind, modeOf(doc.project), studioOf(doc.project), { economy, webSearch: settings.webSearch.enabled });
  const routed = routedSkills(req.prompt);
  doc.gen.skillsRead = [];
  if (routed.length) doc.gen.skillsRead = [...routed];
  if (doc.rememberContext) doc.context.lastRun = { status: "interrupted", label: doc.gen.label ?? kind, at: Date.now(), skills: routed.length ? [...routed] : undefined };
  doc.touch(false);
  logger.info("agent", `Run ${runId} · ${label.title}${label.subtitle ? ` / ${label.subtitle}` : ""}${depth ? " (fallback)" : ""}${economy ? " · eco" : ""}`, { prompt: req.prompt.slice(0, 200), annotations: annotations.length, instructions: instructions.length });

  if (agent.kind !== "api") {
    const provider = agent.kind;
    const fb = fallbackFor(agent);
    const st: CliRunState = { runId, docId: doc.id, provider, stderr: [], finished: false, resultSeen: false, items: new Map(), thoughts: settings.streaming.thoughts };
    if (depth === 0 && fb) {
      st.retry = async () => {
        doc.log({ kind: "system", level: "warn", text: `${CLI_NAMES[provider]} stopped with an error. Retrying with ${agentLabel(fb).title}.` });
        await begin(doc, request, fb, depth + 1, annotations);
      };
    }
    cliRuns.set(runId, st);
    const s = settings[provider];
    const resumeSession = settings.generation.contextSaver && request.mode === "edit" && doc.context.sessionModels[provider] === s.model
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
        effort: (provider === "claude" ? settings.claude.effort : provider === "codex" ? settings.codex.effort : settings.opencode.effort) || null,
        permissionMode: provider === "claude" ? settings.claude.permissionMode ?? "auto" : null,
        resumeSession,
        instructions,
        images: req.images,
        files: req.files?.map((f) => ({ name: f.name, mimeType: "application/octet-stream", data: f.data })),
        executable: s.path || null,
        disabledSkills: settings.disabledSkills,
        blender: settings.blender.enabled ? { enabled: true, command: settings.blender.command, args: settings.blender.args.split(/\s+/).filter(Boolean) } : null,
      });
      doc.log({ kind: "system", level: "info", text: `${CLI_NAMES[provider]} started${s.model ? ` (${s.model})` : ""}${economy ? " · eco mode" : ""}.` });
    } catch (e) {
      cliRuns.delete(runId);
      if (st.retry) {
        const retry = st.retry;
        st.retry = undefined;
        await retry().catch(() => undefined);
      } else finish(doc, "error", `Could not start ${CLI_NAMES[provider]}: ${e}`);
    }
    return;
  }

  const p = getProvider(agent.provider)!;
  const ctrl = new AbortController();
  apiRuns.set(runId, ctrl);
  doc.log({ kind: "system", level: "info", text: `${p.name} · ${agent.model} started${economy ? " · eco mode" : ""}.` });
  const price = p.models.find((model) => model.id === agent.model)?.cost;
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
    {
      system: instructions,
      prompt: task,
      images: req.images,
      signal: ctrl.signal,
      disabledSkills: settings.disabledSkills,
      thoughts: settings.streaming.thoughts,
      showUsage: settings.streaming.usage,
      onUsage: (input, output) => {
        doc.gen = { ...doc.gen, tokensIn: (doc.gen.tokensIn ?? 0) + input, tokensOut: (doc.gen.tokensOut ?? 0) + output };
        useQuota.getState().record({
          provider: p.id,
          model: agent.model,
          input,
          output,
          cost: price ? (input / 1_000_000) * price[0] + (output / 1_000_000) * price[1] : 0,
        });
      },
    },
  );
  run
    .then(() => finish(doc, "done"))
    .catch(async (e) => {
      if (ctrl.signal.aborted) return finish(doc, "cancelled");
      const fb = depth === 0 ? fallbackFor(agent) : null;
      if (fb) {
        doc.log({ kind: "system", level: "warn", text: `${p.name} · ${agent.model} failed: ${e instanceof Error ? e.message : String(e)}. Retrying with ${agentLabel(fb).title}.` });
        logger.warn("agent", `run failed, retrying with fallback ${agentLabel(fb).title}`);
        await begin(doc, request, fb, depth + 1, annotations).catch(() => undefined);
        return;
      }
      finish(doc, "error", e instanceof Error ? e.message : String(e));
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
  const startedAt = doc.gen.startedAt ?? Date.now();
  const endedAt = Date.now();
  const durationMs = Math.max(0, endedAt - startedAt);
  const skills = [...new Set(doc.gen.skillsRead ?? [])].slice(0, 8);
  logger.info("agent", `Run ${doc.gen.runId ?? "?"} finished: ${status}`, { calls: doc.gen.toolCalls, phase: doc.gen.phase, skills, durationMs, error: error?.slice(0, 300) });
  doc.cancelQuestions();
  doc.gen = { ...doc.gen, status, endedAt, progress: status === "done" ? 100 : doc.gen.progress, phase: status === "done" ? "done" : doc.gen.phase };
  if (doc.rememberContext) {
    doc.context.lastRun = {
      status,
      label: doc.gen.label ?? "",
      at: endedAt,
      toolCalls: doc.gen.toolCalls,
      durationMs,
      ...(error ? { error: error.slice(0, 300) } : {}),
      ...(skills.length ? { skills } : {}),
    };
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
        else if (st.provider === "codex") handleCodexEvent(doc, st, obj);
        else handleOpencodeEvent(doc, st, obj);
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
        if (st.retry) {
          const retry = st.retry;
          st.retry = undefined;
          void retry().catch(() => finish(doc, "error", ev.line ?? "Agent process error"));
        } else finish(doc, "error", ev.line ?? "Agent process error");
      }
    } else if (ev.stream === "exit") {
      if (st.finished) {
        cliRuns.delete(ev.runId);
        return;
      }
      st.finished = true;
      cliRuns.delete(ev.runId);
      const tail = st.stderr.filter((l) => l.trim()).slice(-6).join("\n");
      const looks_like_usage_help = /^(\.\.|--|opencode \[|Usage:|Options:)/.test(st.stderr.filter((l) => l.trim())[0] ?? "") ||
        st.stderr.some((l) => /^--(help|version|wizard|completions|log-level|print-logs)/.test(l.trim()));
      const hint = looks_like_usage_help
        ? "\n\nThe OpenCode binary rejected the run flags — that usually means an old v1 CLI (or the desktop app) was launched instead of OpenCode v2. Creatorz picks the v2 install automatically now; if it persists, set the OpenCode path in Settings to the npm v2 binary (`%APPDATA%\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe`)."
        : "";
      if (ev.code === 0 && !st.lastError && st.resultSeen) finish(doc, "done");
      else if (st.retry) {
        const retry = st.retry;
        st.retry = undefined;
        const reason = `${CLI_NAMES[st.provider]} exited with code ${ev.code ?? "?"}${st.lastError ? ` (${st.lastError})` : ""}${tail ? `\n${tail}` : ""}${hint}`;
        void retry().catch(() => finish(doc, "error", reason));
      } else finish(doc, "error", `${CLI_NAMES[st.provider]} exited with code ${ev.code ?? "?"}${st.lastError ? ` (${st.lastError})` : ""}${tail ? `\n${tail}` : ""}${hint}`);
    }
  });
}
