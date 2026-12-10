import { TOOL_MAP, modeMismatch, toolAllowed, type ToolOutput } from "./tools";
import { modeOf } from "../core/project";
import type { ProjectDoc } from "../store/doc";
import { validateArguments } from "./schema";

function summarizeArgs(args: any): string {
  if (!args || typeof args !== "object") return "";
  const bits: string[] = [];
  for (const [k, v] of Object.entries(args)) {
    if (["layers", "rows", "legend", "keyframes", "voxels", "points"].includes(k)) {
      bits.push(`${k}: ${Array.isArray(v) ? v.length : "…"}`);
      continue;
    }
    const s = typeof v === "string" ? v : JSON.stringify(v);
    bits.push(`${k}: ${s && s.length > 40 ? s.slice(0, 40) + "…" : s}`);
    if (bits.length > 4) break;
  }
  return bits.join(" · ");
}

/** Serialize tool calls per document so concurrent requests never interleave transactions. */
const queues = new Map<string, Promise<unknown>>();

export function executeTool(doc: ProjectDoc, name: string, args: unknown, source: "mcp" | "api" | "user"): Promise<ToolOutput> {
  const prev = queues.get(doc.id) ?? Promise.resolve();
  const next = prev.then(() => runTool(doc, name, args, source)).catch((e) => ({ text: String(e), isError: true }) as ToolOutput);
  queues.set(doc.id, next);
  void next.finally(() => { if (queues.get(doc.id) === next) queues.delete(doc.id); });
  return next;
}

async function runTool(doc: ProjectDoc, name: string, rawArgs: unknown, source: "mcp" | "api" | "user"): Promise<ToolOutput> {
  const tool = TOOL_MAP.get(name);
  const args = (rawArgs === undefined ? {} : rawArgs) as Record<string, unknown>;
  const started = performance.now();
  const quiet = source === "user";
  const item = quiet
    ? { id: "" }
    : doc.log({
        kind: "tool",
        tool: name,
        title: tool?.title ?? name,
        summary: tool?.summarize ? safe(() => tool.summarize!(args)) : summarizeArgs(args),
        args,
        status: "running",
        source,
      });
  if (doc.gen.status === "running" && !quiet) doc.gen.toolCalls++;
  // Budget guard: warn once when a run explodes, so the agent closes instead of looping.
  if (doc.gen.status === "running" && !quiet && !doc.gen.budgetWarned) {
    const limit = 120;
    if (doc.gen.toolCalls >= limit) {
      doc.gen.budgetWarned = true;
      doc.log({ kind: "system", level: "warn", text: `Budget: ${doc.gen.toolCalls} tool calls in this run. Wrap up: finish the current step, run the gates, and summarize. Do not start new exploration.` });
    }
  }
  if (!tool) {
    const text = `Unknown tool "${name}".`;
    doc.updateActivity(item.id, { status: "error", result: text } as any);
    return { text, isError: true };
  }
  if (!toolAllowed(name, modeOf(doc.project))) {
    const text = modeMismatch(name, modeOf(doc.project));
    doc.updateActivity(item.id, { status: "error", result: text } as any);
    return { text, isError: true };
  }
  try {
    validateArguments(tool.schema, args);
    let out: ToolOutput;
    if (tool.mutates) {
      doc.begin(tool.title);
      try {
        const r = await tool.run(args, { doc, source });
        out = typeof r === "string" ? { text: r } : r;
        if (out.isError) doc.rollback();
        else doc.commit();
      } catch (error) {
        doc.rollback();
        throw error;
      }
    } else {
      const r = await tool.run(args, { doc, source });
      out = typeof r === "string" ? { text: r } : r;
    }
    const img = out.images?.[0];
    doc.updateActivity(item.id, {
      status: out.isError ? "error" : "ok",
      result: out.text.slice(0, 1200),
      durationMs: Math.round(performance.now() - started),
      image: img ? `data:${img.mimeType};base64,${img.data}` : undefined,
    } as any);
    return out;
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    doc.updateActivity(item.id, { status: "error", result: text, durationMs: Math.round(performance.now() - started) } as any);
    return { text: `Error in ${name}: ${text}`, isError: true };
  }
}

function safe(fn: () => string) {
  try {
    return fn();
  } catch {
    return "";
  }
}

/** Convert a ToolOutput to an MCP tools/call result. */
export function toMcpResult(out: ToolOutput) {
  const content: unknown[] = [{ type: "text", text: out.text }];
  for (const img of out.images ?? []) content.push({ type: "image", data: img.data, mimeType: img.mimeType });
  return { content, isError: !!out.isError };
}
