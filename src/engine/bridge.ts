import { modeOf } from "../core/project";
import { ipc, onBridgeRequest } from "../lib/ipc";
import { getDoc, type ProjectDoc } from "../store/doc";
import { useApp } from "../store/app";
import { executeTool, toMcpResult } from "./exec";
import { mcpToolList } from "./tools";
import { SKILLS, readSkill } from "../skills";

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
      if (req.tool === "__resources") {
        const builtin = SKILLS.map((s) => ({
          uri: `creatorz://skill/${s.id}`,
          name: s.name,
          title: s.name.replace(/^creatorz-/, "Creatorz ").replace(/-/g, " "),
          description: s.description || `Creatorz skill ${s.id}`,
          mimeType: "text/markdown",
          annotations: { audience: ["assistant"], priority: s.id === "creatorz-workflow" ? 1 : 0.5 },
        }));
        const builtinIds = new Set(SKILLS.map((s) => s.id));
        let extra: { uri: string; name: string; title: string; description: string; mimeType: string }[] = [];
        try {
          const [customs, vault] = await Promise.all([ipc.customSkillsList().catch(() => []), ipc.vaultSkills().catch(() => [])]);
          const mk = (s: { id: string; name: string; description: string }, kind: "custom" | "vault") => ({
            uri: `creatorz://skill/${kind}/${s.id}`,
            name: s.name,
            title: s.name,
            description: s.description || `${kind} skill ${s.id}`,
            mimeType: "text/markdown",
          });
          extra = [...customs.filter((s) => !builtinIds.has(s.id)).map((s) => mk(s, "custom")), ...vault.filter((s) => !builtinIds.has(s.id)).map((s) => mk(s, "vault"))];
        } catch { /* resources stay builtin-only */ }
        await ipc.bridgeRespond(req.id, { resources: [...builtin, ...extra] });
        return;
      }
      if (req.tool === "__read_resource") {
        const uri = String((req.args as { uri?: string } | undefined)?.uri ?? "");
        const id = uri.replace(/^creatorz:\/\/skill\//, "").replace(/^creatorz:\/\//, "");
        if (!uri.startsWith("creatorz://skill/")) {
          await ipc.bridgeRespond(req.id, { contents: [] });
          return;
        }
        const seg = id.split("/");
        if (seg[0] === "custom" && seg[1]) {
          try {
            const text = await ipc.customSkillRead(seg[1]);
            await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/markdown", text }] });
          } catch (e) {
            await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/plain", text: `Custom skill "${seg[1]}" not found: ${e instanceof Error ? e.message : String(e)}` }] });
          }
          return;
        }
        if (seg[0] === "vault" && seg[1]) {
          try {
            const text = await ipc.vaultSkillRead(seg[1]!);
            await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/markdown", text }] });
          } catch (e) {
            await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/plain", text: `Vault skill "${seg[1]}" not found: ${e instanceof Error ? e.message : String(e)}` }] });
          }
          return;
        }
        try {
          await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/markdown", text: readSkill(id) }] });
        } catch (e) {
          await ipc.bridgeRespond(req.id, { contents: [{ uri, mimeType: "text/plain", text: e instanceof Error ? e.message : String(e) }] });
        }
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
