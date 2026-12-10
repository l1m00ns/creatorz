import Anthropic from "@anthropic-ai/sdk";
import type { ProjectDoc } from "../store/doc";
import { toolsForMode, type ToolOutput } from "../engine/tools";
import { modeOf } from "../core/project";
import { executeTool } from "../engine/exec";
import { readSkill, SKILLS } from "../skills";
import { proxyFetch } from "../lib/net";
import type { Protocol } from "../providers/catalog";
import { sceneSummary, type ReferenceImage } from "./prompts";
import { ApiHistory, assertNotAborted } from "./api-history";
import { runOpenAIProtocol } from "./api-runtime";

/**
 * In-app agent loops: Anthropic Messages, OpenAI Responses and compatible Chat Completions.
 * Requests go through the Rust proxy so no provider is blocked by CORS.
 */

const MAX_TURNS = 90;

export interface Endpoint {
  providerId: string;
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  auth: "bearer" | "x-api-key" | "api-key";
  model: string;
  contextWindow?: number;
  /** OpenRouter provider routing (for providers reached through OpenRouter) */
  route?: string;
}

function readSkillDef(disabled: string[]) {
  const ids = SKILLS.filter((s) => !disabled.includes(s.id)).map((s) => s.id);
  return {
    name: "read_skill",
    description:
      "Read a Creatorz skill (expert techniques, proportions, palettes, animation recipes, export rules). Read creatorz-voxel-modeling first, then the skills relevant to the asset. Optional `file` reads an extra reference file listed at the end of a skill.",
    schema: {
      type: "object",
      properties: { name: { type: "string", enum: ids, description: "Skill id" }, file: { type: "string", description: "Optional extra file inside the skill" } },
      required: ["name"],
      additionalProperties: false,
    },
  };
}

async function runAnyTool(doc: ProjectDoc, name: string, input: unknown, disabled: string[]): Promise<ToolOutput> {
  if (name === "read_skill") {
    const a = (input ?? {}) as { name?: string; file?: string };
    const item = doc.log({ kind: "tool", tool: "read_skill", title: "Skill", summary: `${a.name}${a.file ? " / " + a.file : ""}`, status: "running", source: "api" });
    try {
      if (a.name && disabled.includes(a.name)) throw new Error("This skill is disabled by the user");
      const text = readSkill(String(a.name), a.file);
      const skillId = String(a.name);
      doc.gen.skillsRead = [...new Set([...(doc.gen.skillsRead ?? []), skillId])];
      doc.updateActivity(item.id, { status: "ok" });
      return { text };
    } catch (e) {
      doc.updateActivity(item.id, { status: "error", result: String(e) });
      return { text: String(e), isError: true };
    }
  }
  return executeTool(doc, name, input, "api");
}

export interface ApiRunOptions {
  system: string;
  prompt: string;
  /** User reference images, sent as image blocks before the brief */
  images?: ReferenceImage[];
  signal: AbortSignal;
  disabledSkills: string[];
  /** Reported per provider turn, for the quota ledger */
  onUsage?: (input: number, output: number) => void;
  /** Show the model's reasoning summaries in the chat */
  thoughts?: boolean;
  /** Show token counts in the run header */
  showUsage?: boolean;
}

export function authHeaders(ep: Pick<Endpoint, "auth" | "apiKey" | "protocol">): Record<string, string> {
  if (!ep.apiKey) return {};
  if (ep.auth === "api-key") return { "api-key": ep.apiKey };
  if (ep.auth === "x-api-key" || ep.protocol === "anthropic") return { "x-api-key": ep.apiKey };
  return { Authorization: `Bearer ${ep.apiKey}` };
}

export function runApiAgent(doc: ProjectDoc, ep: Endpoint, o: ApiRunOptions) {
  if (!ep.model.trim()) return Promise.reject(new Error("Choose a model before generating."));
  return ep.protocol === "anthropic" ? runAnthropic(doc, ep, o) : runOpenAICompatible(doc, ep, o);
}

// ------------------------------------------------------------------------------------- Anthropic (official SDK)
const CURRENT_GEN = /(opus-5|sonnet-5|haiku-5|fable-5|mythos-5|opus-4-[678])/;

async function runAnthropic(doc: ProjectDoc, ep: Endpoint, o: ApiRunOptions) {
  const official = !ep.baseUrl || new URL(ep.baseUrl).hostname === "api.anthropic.com";
  const client = new Anthropic({
    apiKey: ep.apiKey || "not-needed",
    baseURL: official ? undefined : ep.baseUrl.replace(/\/v1\/?$/, ""),
    dangerouslyAllowBrowser: true,
    fetch: proxyFetch,
  });
  const model = ep.model;
  const skill = readSkillDef(o.disabledSkills);
  const tools = [...toolsForMode(modeOf(doc.project)).map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })), { name: skill.name, description: skill.description, input_schema: skill.schema }].map(
    (t) => ({ ...t, eager_input_streaming: true }) as unknown as Anthropic.Beta.BetaTool,
  );
  // Current models: adaptive thinking with readable summaries, and an append-only history
  // so their thinking blocks stay valid from turn to turn (preserved thinking).
  const current = official && CURRENT_GEN.test(model);
  const history = new ApiHistory<Anthropic.Beta.BetaMessageParam>(ep.contextWindow, 8, current);
  let jsonRetries = 0;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    assertNotAborted(o.signal);
    const memory = history.memory(sceneSummary(doc));
    const first: Anthropic.Beta.BetaMessageParam = o.images?.length
      ? {
          role: "user",
          content: [
            ...o.images.map((img) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: img.mimeType as "image/png", data: img.data },
            })),
            { type: "text" as const, text: o.prompt },
          ],
        }
      : { role: "user", content: o.prompt };
    const messages: Anthropic.Beta.BetaMessageParam[] = [first, ...(memory ? [{ role: "user" as const, content: memory }] : []), ...history.items()];
    const params: Record<string, unknown> = { model, max_tokens: current ? 64000 : /^claude-3-(opus|sonnet|haiku)-/.test(model) ? 4096 : 8192, system: o.system, tools, messages };
    if (current) {
      params.thinking = { type: "adaptive", display: "summarized" };
      params.output_config = { effort: "high" };
    }
    let message: Anthropic.Beta.BetaMessage;
    try {
      const stream = client.beta.messages.stream(params as unknown as Parameters<typeof client.beta.messages.stream>[0], { signal: o.signal });
      message = await stream.finalMessage();
      assertNotAborted(o.signal);
      jsonRetries = 0;
    } catch (err) {
      if (err instanceof Anthropic.APIError || o.signal.aborted || jsonRetries++ >= 2) throw err;
      doc.log({ kind: "system", level: "warn", text: "Tool input could not be parsed, retrying the turn…" });
      continue;
    }
    const usage = message.usage as unknown as { input_tokens?: number; output_tokens?: number };
    if (usage) {
      o.onUsage?.(usage.input_tokens ?? 0, usage.output_tokens ?? 0);
      if (o.showUsage !== false) { doc.gen.message = `${usage.input_tokens ?? 0} in / ${usage.output_tokens ?? 0} out tokens (last turn)`; doc.touch(false); }
    }
    for (const block of message.content) {
      if (block.type === "text" && block.text.trim()) doc.log({ kind: "assistant", text: block.text.trim() });
      else if (block.type === "thinking" && (block as { thinking?: string }).thinking?.trim() && o.thoughts !== false) doc.log({ kind: "thought", text: (block as { thinking: string }).thinking.trim() });
    }
    if (message.stop_reason === "refusal") throw new Error("The model declined this request (refusal).");
    if (message.stop_reason === "max_tokens") throw new Error("The model response was truncated (max_tokens reached). No tools from this response were executed.");
    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason === "pause_turn" && !toolUses.length) {
      history.append([{ role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] }], "Model paused its turn.");
      continue;
    }
    if (!toolUses.length) {
      if (message.stop_reason === "tool_use") throw new Error("The model returned no valid tool calls.");
      return;
    }
    if (new Set(toolUses.map((call) => call.id)).size !== toolUses.length) throw new Error("Duplicate tool call identifiers returned by the model.");
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    const recap: string[] = message.content.filter((block) => block.type === "text").map((block) => `Assistant: ${block.text.slice(0, 1200)}`);
    for (const tu of toolUses) {
      assertNotAborted(o.signal);
      if (!tu.input || typeof tu.input !== "object" || Array.isArray(tu.input)) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: JSON.stringify({ INVALID_JSON: String(tu.input) }) });
        continue;
      }
      const out = await runAnyTool(doc, tu.name, tu.input, o.disabledSkills);
      assertNotAborted(o.signal);
      recap.push(`${tu.name}: ${out.isError ? "ERROR: " : ""}${out.text.slice(0, 500)}`);
      const content: Anthropic.Beta.BetaToolResultBlockParam["content"] = [{ type: "text", text: out.text || "ok" }];
      for (const img of out.images ?? []) content.push({ type: "image", source: { type: "base64", media_type: img.mimeType as "image/png", data: img.data } });
      results.push({ type: "tool_result", tool_use_id: tu.id, content, is_error: out.isError || undefined });
    }
    history.append([
      { role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] },
      { role: "user", content: results },
    ], recap.join("\n"));
  }
  throw new Error(`Generation reached the ${MAX_TURNS}-turn limit. The current scene is preserved; continue with another prompt.`);
}

// ------------------------------------------------------------------------------------- OpenAI-compatible
async function runOpenAICompatible(doc: ProjectDoc, ep: Endpoint, o: ApiRunOptions) {
  const skill = readSkillDef(o.disabledSkills);
  const tools = [...toolsForMode(modeOf(doc.project)).map((t) => ({ name: t.name, description: t.description, parameters: t.schema })), { name: skill.name, description: skill.description, parameters: skill.schema }];
  return runOpenAIProtocol({
    ...o, baseUrl: ep.baseUrl, model: ep.model, route: ep.route, contextWindow: ep.contextWindow, tools,
    headers: { "HTTP-Referer": "https://creatorz.app", "X-Title": "Creatorz", ...authHeaders(ep) },
  }, {
    fetch: proxyFetch,
    execute: (name, args) => runAnyTool(doc, name, args, o.disabledSkills),
    text: (text, kind) => { doc.log({ kind, text }); },
    usage: (input, output) => {
      o.onUsage?.(input, output);
      if (o.showUsage !== false) { doc.gen.message = `${input} in / ${output} out tokens (last turn)`; doc.touch(false); }
    },
    scene: () => sceneSummary(doc),
  });
}

/** Lists the models an endpoint exposes (used by "Test connection"). */
export async function listModels(ep: Omit<Endpoint, "model">): Promise<string[]> {
  const base = ep.baseUrl.replace(/\/+$/, "");
  const url = ep.protocol === "anthropic" ? `${base.replace(/\/v1$/, "") || "https://api.anthropic.com"}/v1/models?limit=200` : `${base}/models`;
  const headers: Record<string, string> = { ...authHeaders(ep) };
  if (ep.protocol === "anthropic") headers["anthropic-version"] = "2023-06-01";
  const res = await proxyFetch(url, { headers });
  const raw = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${raw.slice(0, 300)}`);
  const data = JSON.parse(raw) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] };
  const list = data.data ?? data.models ?? [];
  return list.map((m) => ("id" in m && m.id ? m.id : (m as { name?: string }).name ?? "")).filter(Boolean);
}
