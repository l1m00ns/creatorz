import { ApiHistory, assertNotAborted, parseToolArguments, usesOpenAIResponses } from "./api-history";

export interface ApiToolResult {
  text: string;
  images?: { mimeType: string; data: string }[];
  isError?: boolean;
}

interface RuntimeTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface OpenAIRuntimeOptions {
  baseUrl: string;
  model: string;
  system: string;
  prompt: string;
  /** User reference images, sent before the brief */
  images?: { mimeType: string; data: string }[];
  headers: Record<string, string>;
  signal: AbortSignal;
  tools: RuntimeTool[];
  route?: string;
  contextWindow?: number;
  maxTurns?: number;
  /** Extra top-level fields sent with every request (Freebuff's codebuff_metadata). */
  extraBody?: Record<string, unknown>;
}

export interface ApiRuntimeEffects {
  fetch: typeof fetch;
  execute: (name: string, args: Record<string, unknown>) => Promise<ApiToolResult>;
  text: (text: string, kind: "assistant" | "thought") => void;
  usage: (input: number, output: number) => void;
  scene: () => string;
}

type Item = Record<string, unknown>;
type ToolCall = { id: string; name: string; arguments: string };

function record(value: unknown): Item {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid object returned by the API provider.");
  return value as Item;
}

async function request(url: string, body: Item, o: OpenAIRuntimeOptions, effects: ApiRuntimeEffects): Promise<Item> {
  assertNotAborted(o.signal);
  const response = await effects.fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...o.headers }, body: JSON.stringify(body), signal: o.signal });
  const raw = await response.text();
  assertNotAborted(o.signal);
  if (!response.ok) throw new Error(`${response.status}: ${raw.slice(0, 600)}`);
  let result: Item;
  try { result = record(JSON.parse(raw)); }
  catch { throw new Error(`Invalid JSON response from provider: ${raw.slice(0, 200)}`); }
  if (result.error) throw new Error(String(record(result.error).message ?? "Provider error"));
  return result;
}

function toolCall(id: unknown, name: unknown, args: unknown): ToolCall {
  if (typeof id !== "string" || !id || typeof name !== "string" || !name || typeof args !== "string") {
    throw new Error("The provider returned a malformed tool call (missing id, name or JSON arguments).");
  }
  return { id, name, arguments: args };
}

async function execute(call: ToolCall, o: OpenAIRuntimeOptions, effects: ApiRuntimeEffects): Promise<ApiToolResult> {
  assertNotAborted(o.signal);
  let args: Record<string, unknown>;
  try { args = parseToolArguments(call.arguments); }
  catch { return { text: "Invalid tool arguments: provide one JSON object and retry.", isError: true }; }
  if (!o.tools.some((tool) => tool.name === call.name)) return { text: `Unknown tool: ${call.name}`, isError: true };
  const out = await effects.execute(call.name, args);
  assertNotAborted(o.signal);
  return out;
}

function outputText(out: ApiToolResult): string { return (out.isError ? "ERROR: " : "") + (out.text || "ok"); }

const dataUrl = (img: { mimeType: string; data: string }) => `data:${img.mimeType};base64,${img.data}`;

/** The first user turn: reference images first, then the brief. */
function responsesInput(o: OpenAIRuntimeOptions): Item {
  if (!o.images?.length) return { role: "user", content: o.prompt };
  return {
    role: "user",
    content: [
      ...o.images.map((img) => ({ type: "input_image", image_url: dataUrl(img), detail: "high" })),
      { type: "input_text", text: o.prompt },
    ],
  };
}

function chatInput(o: OpenAIRuntimeOptions): Item {
  if (!o.images?.length) return { role: "user", content: o.prompt };
  return {
    role: "user",
    content: [
      ...o.images.map((img) => ({ type: "image_url", image_url: { url: dataUrl(img) } })),
      { type: "text", text: o.prompt },
    ],
  };
}

export async function runOpenAIProtocol(o: OpenAIRuntimeOptions, effects: ApiRuntimeEffects): Promise<void> {
  if (!o.model.trim()) throw new Error("Choose a model before generating.");
  return usesOpenAIResponses(o.baseUrl) ? runResponses(o, effects) : runChat(o, effects);
}

async function runResponses(o: OpenAIRuntimeOptions, effects: ApiRuntimeEffects) {
  const history = new ApiHistory<Item>(o.contextWindow);
  // Existing tools use optional fields with defaults: opting out avoids changing their semantics.
  const tools = o.tools.map((tool) => ({ type: "function", ...tool, strict: false }));
  const maxTurns = o.maxTurns ?? 90;
  // Reasoning models can return readable summaries of their thinking, shown as thoughts in the chat.
  let summaries = /^(gpt-5|o\d|codex)/i.test(o.model);
  for (let turn = 0; turn < maxTurns; turn++) {
    const memory = history.memory(effects.scene());
    const input: Item[] = [responsesInput(o), ...(memory ? [{ role: "user", content: memory }] : []), ...history.items()];
    const body = (withSummary: boolean): Item => ({
      model: o.model, instructions: o.system, input, tools, tool_choice: "auto", parallel_tool_calls: false,
      store: false, include: ["reasoning.encrypted_content"],
      ...(withSummary ? { reasoning: { summary: "auto" } } : {}),
      ...o.extraBody,
    });
    let response: Item;
    try {
      response = await request(`${o.baseUrl.replace(/\/+$/, "")}/responses`, body(summaries), o, effects);
    } catch (err) {
      // Some organizations or models cannot receive reasoning summaries: retry without them.
      if (!summaries || o.signal.aborted || !/summar|reasoning|verif/i.test(String(err))) throw err;
      summaries = false;
      response = await request(`${o.baseUrl.replace(/\/+$/, "")}/responses`, body(false), o, effects);
    }
    if (response.status !== "completed") {
      const reason = response.incomplete_details ? record(response.incomplete_details).reason : response.status;
      throw new Error(`Model response did not complete (${String(reason ?? "missing status")}). No tools from this response were executed.`);
    }
    if (!Array.isArray(response.output)) throw new Error("Empty output from the model.");
    const output = response.output.map(record);
    const calls: ToolCall[] = [];
    const recap: string[] = [];
    for (const item of output) {
      if (item.type === "reasoning" && Array.isArray(item.summary)) {
        const text = item.summary.map((part) => (typeof record(part).text === "string" ? String(record(part).text) : "")).filter(Boolean).join("\n\n");
        if (text.trim()) effects.text(text.trim(), "thought");
      }
      if (item.type === "function_call") {
        if (item.status && item.status !== "completed") throw new Error("Incomplete function call returned by the model.");
        calls.push(toolCall(item.call_id, item.name, item.arguments));
      }
      if (item.type === "message" && Array.isArray(item.content)) {
        for (const block of item.content.map(record)) {
          if (block.type === "refusal") throw new Error(String(block.refusal ?? "The model declined this request."));
          if (block.type === "output_text" && typeof block.text === "string" && block.text.trim()) {
            effects.text(block.text.trim(), "assistant");
            recap.push(`Assistant: ${block.text.slice(0, 1_200)}`);
          }
        }
      }
    }
    if (response.usage) {
      const usage = record(response.usage);
      effects.usage(Number(usage.input_tokens ?? 0), Number(usage.output_tokens ?? 0));
    }
    if (!calls.length) {
      if (!recap.length) throw new Error("The model completed without a response or tool call.");
      return;
    }
    if (new Set(calls.map((call) => call.id)).size !== calls.length) throw new Error("Duplicate tool call identifiers returned by the model.");
    // Retain all output items, including encrypted reasoning, when replaying stateless Responses.
    const completed = [...output];
    const images: { mimeType: string; data: string }[] = [];
    for (const call of calls) {
      const out = await execute(call, o, effects);
      completed.push({ type: "function_call_output", call_id: call.id, output: outputText(out) });
      recap.push(`${call.name}: ${outputText(out).slice(0, 500)}`);
      images.push(...(out.images ?? []));
    }
    if (images.length) completed.push({ role: "user", content: [
      { type: "input_text", text: "Rendered views from tools:" },
      ...images.map((img) => ({ type: "input_image", image_url: `data:${img.mimeType};base64,${img.data}`, detail: "auto" })),
    ] });
    history.append(completed, recap.join("\n"));
  }
  throw new Error(`Generation reached the ${maxTurns}-turn limit. The current scene is preserved; continue with another prompt.`);
}

async function runChat(o: OpenAIRuntimeOptions, effects: ApiRuntimeEffects) {
  const history = new ApiHistory<Item>(o.contextWindow);
  const tools = o.tools.map((tool) => ({ type: "function", function: tool }));
  const maxTurns = o.maxTurns ?? 90;
  for (let turn = 0; turn < maxTurns; turn++) {
    const memory = history.memory(effects.scene());
    const messages = [{ role: "system", content: o.system }, chatInput(o), ...(memory ? [{ role: "user", content: memory }] : []), ...history.items()];
    const response = await request(`${o.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      model: o.model, messages, tools, tool_choice: "auto",
      ...(o.route ? { provider: { only: [o.route], allow_fallbacks: false } } : {}),
      ...o.extraBody,
    }, o, effects);
    if (!Array.isArray(response.choices) || !response.choices.length) throw new Error("Empty response from the model.");
    const choice = record(response.choices[0]);
    if (choice.finish_reason === "length" || choice.finish_reason === "content_filter") {
      throw new Error(`Model response stopped (${choice.finish_reason}). No tools from this response were executed.`);
    }
    const message = record(choice.message);
    if (message.refusal) throw new Error(String(message.refusal));
    const reasoning = message.reasoning_content ?? message.reasoning;
    if (typeof reasoning === "string" && reasoning.trim()) effects.text(reasoning.trim(), "thought");
    const text = typeof message.content === "string" ? message.content : "";
    if (text.trim()) effects.text(text.trim(), "assistant");
    if (response.usage) {
      const usage = record(response.usage);
      effects.usage(Number(usage.prompt_tokens ?? 0), Number(usage.completion_tokens ?? 0));
    }
    const rawCalls = message.tool_calls ?? [];
    if (!Array.isArray(rawCalls)) throw new Error("Invalid tool calls from provider.");
    const calls = rawCalls.map((value) => {
      const call = record(value);
      const fn = record(call.function);
      return toolCall(call.id, fn.name, fn.arguments);
    });
    if (!calls.length) {
      if (choice.finish_reason === "tool_calls" || !text.trim()) throw new Error("The model completed without a response or a valid tool call.");
      return;
    }
    if (new Set(calls.map((call) => call.id)).size !== calls.length) throw new Error("Duplicate tool call identifiers returned by the model.");
    const completed: Item[] = [{ role: "assistant", content: text || null, tool_calls: rawCalls,
      ...(typeof message.reasoning_content === "string" ? { reasoning_content: message.reasoning_content } : {}),
      ...(typeof message.reasoning === "string" ? { reasoning: message.reasoning } : {}),
    }];
    const recap = [text ? `Assistant: ${text.slice(0, 1_200)}` : ""];
    const images: { mimeType: string; data: string }[] = [];
    for (const call of calls) {
      const out = await execute(call, o, effects);
      completed.push({ role: "tool", tool_call_id: call.id, content: outputText(out) });
      recap.push(`${call.name}: ${outputText(out).slice(0, 500)}`);
      images.push(...(out.images ?? []));
    }
    if (images.length) completed.push({ role: "user", content: [
      { type: "text", text: "Rendered views from tools:" },
      ...images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.data}` } })),
    ] });
    history.append(completed, recap.join("\n"));
  }
  throw new Error(`Generation reached the ${maxTurns}-turn limit. The current scene is preserved; continue with another prompt.`);
}
