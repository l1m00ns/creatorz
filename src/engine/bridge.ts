import { modeOf } from "../core/project";
import { ipc, onBridgeRequest } from "../lib/ipc";
import { getDoc, type ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { executeTool, toMcpResult } from "./exec";
import { mcpToolList } from "./tools";

/** Serves MCP tool calls forwarded by the Rust bridge (from Claude Code, Codex or any MCP client). */

async function docFor(tab: string | null | undefined): Promise<ProjectDoc> {
  const app = useApp.getState();
  if (tab) {
    const d = getDoc(tab) ?? (await app.openProject(tab));
    if (d) return d;
    // the agent was started for a project that is not saved yet: open a fresh tab for it
    throw new Error(`Creatorz project ${tab} is not open anymore. Ask the user to reopen it.`);
  }
  const active = getDoc(app.activeTab);
  if (active) return active;
  return app.newProject("MCP asset");
}

let started = false;
export async function initBridge() {
  if (started) return;
  started = true;
  await onBridgeRequest(async (req) => {
    try {
      if (req.tool === "__list_tools") {
        // agents launched by Creatorz work on one tab: only list the tools of that asset's mode
        const target = req.tab ? getDoc(req.tab) : undefined;
        await ipc.bridgeRespond(req.id, { tools: mcpToolList(target ? modeOf(target.project) : undefined) });
        return;
      }
      if (req.tool === "__status") {
        const app = useApp.getState();
        await ipc.bridgeRespond(req.id, { ok: true, tabs: app.tabs, active: app.activeTab });
        return;
      }
      const doc = await docFor(req.tab);
      const app = useApp.getState();
      // external clients (no tab) show their work in the active tab
      if (!req.tab && app.view !== "playground") app.setView("playground");
      const out = await executeTool(doc, req.tool, req.args, "mcp");
      await ipc.bridgeRespond(req.id, toMcpResult(out));
    } catch (e) {
      await ipc.bridgeRespond(req.id, { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true }).catch(() => undefined);
    }
  });
}
