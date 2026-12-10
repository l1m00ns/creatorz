import type { ProjectDoc } from "../store/doc";

/** Parsing of Claude Code (`--output-format stream-json`) and Codex (`exec --json`) event streams. */

export interface CliRunState {
  runId: string;
  docId: string;
  provider: "claude" | "codex" | "opencode";
  stderr: string[];
  finished: boolean;
  resultSeen: boolean;
  lastError?: string;
  items: Map<string, string>; // external item id -> activity id
  /** Set when a fallback model may take over if this run fails */
  retry?: () => Promise<void>;
  /** Show reasoning summaries (Settings → Streaming) */
  thoughts?: boolean;
}

const isCreatorzTool = (name: string) => /^mcp__creatorz__/.test(name) || /^creatorz[.:/]/.test(name);

function shortJson(v: unknown, max = 140) {
  try {
    const s = typeof v === "string" ? v : JSON.stringify(v);
    return s.length > max ? s.slice(0, max) + "…" : s;
  } catch {
    return "";
  }
}

function friendlyToolName(name: string) {
  if (name.startsWith("mcp__")) {
    const [, server, tool] = name.split("__");
    return `${server}.${tool}`;
  }
  return name;
}

export function handleClaudeEvent(doc: ProjectDoc, st: CliRunState, ev: any) {
  switch (ev?.type) {
    case "system": {
      if (ev.subtype === "init") {
        if (ev.session_id) doc.sessions.claude = ev.session_id;
        const servers: { name: string; status: string }[] = ev.mcp_servers ?? [];
        const cz = servers.find((s) => s.name === "creatorz");
        doc.log({
          kind: "system",
          level: cz && cz.status !== "connected" ? "error" : "info",
          text: `Claude Code session started${ev.model ? ` · ${ev.model}` : ""} · MCP creatorz: ${cz?.status ?? "not listed"}${servers.filter((s) => s.name !== "creatorz").map((s) => ` · ${s.name}: ${s.status}`).join("")}`,
        });
      } else if (ev.subtype === "api_retry" || ev.subtype === "error") {
        doc.log({ kind: "system", level: "warn", text: ev.message ?? `Claude: ${ev.subtype}` });
      }
      break;
    }
    case "assistant": {
      if (ev.session_id) doc.sessions.claude = ev.session_id;
      for (const block of ev.message?.content ?? []) {
        if (block.type === "text" && block.text?.trim()) doc.log({ kind: "assistant", text: block.text.trim() });
        else if (block.type === "thinking" && block.thinking?.trim() && st.thoughts !== false) doc.log({ kind: "thought", text: block.thinking.trim() });
        else if (block.type === "tool_use" && !isCreatorzTool(block.name)) {
          const label = block.name === "Skill" ? `Skill · ${block.input?.skill ?? block.input?.name ?? ""}` : friendlyToolName(block.name);
          const item = doc.log({
            kind: "tool",
            tool: block.name,
            title: label,
            summary: block.name === "Read" ? String(block.input?.file_path ?? "").split(/[\\/]/).slice(-2).join("/") : block.name === "TodoWrite" ? "plan updated" : shortJson(block.input),
            args: block.input,
            status: "running",
            source: "agent",
          });
          st.items.set(block.id, item.id);
        }
      }
      break;
    }
    case "user": {
      for (const block of ev.message?.content ?? []) {
        if (block.type !== "tool_result") continue;
        const aid = st.items.get(block.tool_use_id);
        if (!aid) continue;
        const text = Array.isArray(block.content) ? block.content.map((c: any) => c.text ?? "").join(" ") : String(block.content ?? "");
        doc.updateActivity(aid, { status: block.is_error ? "error" : "ok", result: text.slice(0, 600) } as any);
      }
      break;
    }
    case "result": {
      st.resultSeen = true;
      if (ev.session_id) doc.sessions.claude = ev.session_id;
      const ok = !ev.is_error && ev.subtype === "success";
      doc.gen.costUsd = ev.total_cost_usd;
      doc.log({
        kind: "result",
        ok,
        text: ok ? String(ev.result ?? "Done.") : `Generation ended: ${ev.subtype}${ev.result ? " — " + ev.result : ""}${ev.errors ? " — " + shortJson(ev.errors, 400) : ""}`,
        costUsd: ev.total_cost_usd,
        durationMs: ev.duration_ms,
        turns: ev.num_turns,
      });
      if (!ok) st.lastError = ev.subtype;
      break;
    }
  }
}

/** `opencode run --format json` emits one JSON object per line. */
export function handleOpencodeEvent(doc: ProjectDoc, st: CliRunState, ev: any) {
  if (!ev || typeof ev !== "object") return;
  if (typeof ev.sessionID === "string") doc.sessions.opencode = ev.sessionID;
  const part = ev.part ?? {};
  switch (ev.type) {
    case "text": {
      if (typeof part.text === "string" && part.text.trim()) {
        st.resultSeen = true;
        doc.log({ kind: "assistant", text: part.text.trim() });
      }
      break;
    }
    case "reasoning": {
      const text = typeof part.text === "string" ? part.text : "";
      if (text.trim() && st.thoughts !== false) doc.log({ kind: "thought", text: text.trim() });
      break;
    }
    case "tool_use": {
      st.resultSeen = true;
      const key = String(part.id ?? part.partID ?? "");
      const name = String(part.tool ?? "tool");
      const state = part.state ?? {};
      const failed = state.status === "error";
      const done = failed || state.status === "completed";
      const title = typeof state.title === "string" && state.title ? state.title : name;
      const summary = shortJson(state.input, 140);
      const existing = st.items.get(key);
      if (!existing) {
        const item = doc.log({
          kind: "tool",
          tool: name,
          title,
          summary,
          args: state.input,
          status: done ? (failed ? "error" : "ok") : "running",
          result: done ? String(failed ? state.error ?? "" : state.output ?? "").slice(0, 600) : undefined,
          source: "agent",
        });
        st.items.set(key, item.id);
      } else if (done) {
        doc.updateActivity(existing, {
          status: failed ? "error" : "ok",
          result: String(failed ? state.error ?? "" : state.output ?? "").slice(0, 600),
        } as any);
      }
      break;
    }
    case "step_finish": {
      st.resultSeen = true;
      const tokens = part.tokens ?? {};
      doc.gen.tokensIn = (doc.gen.tokensIn ?? 0) + Number(tokens.input ?? 0);
      doc.gen.tokensOut = (doc.gen.tokensOut ?? 0) + Number(tokens.output ?? 0);
      if (typeof part.cost === "number" && part.cost > 0) doc.gen.costUsd = (doc.gen.costUsd ?? 0) + part.cost;
      break;
    }
    case "error": {
      const message = typeof ev.error === "string" ? ev.error : ev.message ?? "OpenCode error";
      st.lastError = String(message);
      doc.log({ kind: "system", level: "error", text: `OpenCode: ${String(message)}` });
      break;
    }
  }
}

export function handleCodexEvent(doc: ProjectDoc, st: CliRunState, ev: any) {
  const type: string = ev?.type ?? ev?.msg?.type ?? "";
  if (type === "thread.started") {
    if (ev.thread_id) doc.sessions.codex = ev.thread_id;
    doc.log({ kind: "system", level: "info", text: `Codex session started · thread ${String(ev.thread_id ?? "").slice(0, 8)}` });
    return;
  }
  if (type === "turn.failed") {
    st.lastError = ev.error?.message ?? "turn failed";
    doc.log({ kind: "system", level: "error", text: `Codex: ${st.lastError}` });
    return;
  }
  if (type === "error") {
    st.lastError = ev.message ?? "error";
    doc.log({ kind: "system", level: "error", text: `Codex: ${st.lastError}` });
    return;
  }
  // Claude reports usage on assistant messages; Codex reports the cumulative turn usage at the end.
  const usage = ev.usage ?? ev.message?.usage;
  if (usage) {
    const tin = Number(usage.input_tokens ?? 0);
    const tout = Number(usage.output_tokens ?? 0);
    if (type === "turn.completed" || type === "result") doc.gen = { ...doc.gen, tokensIn: tin, tokensOut: tout };
    else doc.gen = { ...doc.gen, tokensIn: (doc.gen.tokensIn ?? 0) + tin, tokensOut: (doc.gen.tokensOut ?? 0) + tout };
  }
  if (type === "turn.completed") {
    st.resultSeen = true;
    const u = ev.usage;
    if (u) doc.log({ kind: "system", level: "info", text: `Tokens — in ${u.input_tokens ?? "?"} (cached ${u.cached_input_tokens ?? 0}) · out ${u.output_tokens ?? "?"}` });
    return;
  }
  if (!type.startsWith("item.")) return;
  const item = ev.item ?? {};
  const kind: string = item.type ?? item.item_type ?? "";
  const completed = type === "item.completed";
  switch (kind) {
    case "agent_message":
    case "assistant_message":
      if (completed && item.text?.trim()) doc.log({ kind: "assistant", text: item.text.trim() });
      break;
    case "reasoning":
      if (completed && item.text?.trim() && st.thoughts !== false) doc.log({ kind: "thought", text: item.text.trim() });
      break;
    case "todo_list":
      if (completed || type === "item.updated") {
        const todos = (item.items ?? []).map((t: any) => `${t.completed ? "✓" : "○"} ${t.text}`).join("\n");
        if (todos) {
          const prev = st.items.get("todo");
          if (prev) doc.updateActivity(prev, { text: todos } as any);
          else st.items.set("todo", doc.log({ kind: "thought", text: todos }).id);
        }
      }
      break;
    case "command_execution": {
      const existing = st.items.get(item.id);
      if (!existing) {
        const a = doc.log({ kind: "tool", tool: "shell", title: "Shell", summary: shortJson(item.command, 120), status: completed ? (item.exit_code === 0 ? "ok" : "error") : "running", source: "agent" });
        st.items.set(item.id, a.id);
      } else if (completed) doc.updateActivity(existing, { status: item.exit_code === 0 || item.status === "completed" ? "ok" : "error", result: String(item.aggregated_output ?? "").slice(0, 400) } as any);
      break;
    }
    case "mcp_tool_call": {
      if (item.server === "creatorz") break; // shown by the bridge with richer info
      const existing = st.items.get(item.id);
      if (!existing) {
        const a = doc.log({ kind: "tool", tool: `${item.server}.${item.tool}`, title: `${item.server}.${item.tool}`, summary: shortJson(item.arguments), status: completed ? (item.error ? "error" : "ok") : "running", source: "agent" });
        st.items.set(item.id, a.id);
      } else if (completed) doc.updateActivity(existing, { status: item.error ? "error" : "ok", result: item.error ? shortJson(item.error, 300) : undefined } as any);
      break;
    }
    case "web_search":
      if (completed) doc.log({ kind: "tool", tool: "web_search", title: "Web search", summary: item.query ?? "", status: "ok", source: "agent" });
      break;
    case "error":
      if (completed) doc.log({ kind: "system", level: "warn", text: item.message ?? "Codex item error" });
      break;
  }
}
