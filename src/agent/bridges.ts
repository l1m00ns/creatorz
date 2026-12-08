import { ipc } from "../lib/ipc";

/**
 * MCP-capable tools Creatorz can connect to.
 *
 * Each entry mirrors the client's own documentation (verified December 2026). The `apply` field
 * decides how the bridge is installed: Claude Code and Codex already have a first-class installer
 * in Rust, everything else is a JSON merge at the documented path.
 */

export type BridgeApply = "claude" | "codex" | "generic";

export interface BridgeDef {
  id: string;
  name: string;
  vendor: string;
  kind: "cli" | "desktop" | "ide" | "both";
  docs: string;
  summary: string;
  /** What the user gets once connected */
  gain: string;
  /** How the file is found, in words (the exact path is reported by the app) */
  configHint: string;
  apply: BridgeApply;
  /** Value written under the client's server key */
  entry: (exe: string) => unknown;
  /** Top-level object for "copy the whole file" */
  wrapper: (exe: string) => unknown;
  steps: string[];
  /** Known caveat worth showing before connecting */
  caveat?: string;
}

const stdio = (exe: string) => ({ command: exe, args: ["--mcp"], env: {} as Record<string, string> });

export const BRIDGES: BridgeDef[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    vendor: "Anthropic",
    kind: "cli",
    docs: "https://docs.anthropic.com/en/docs/claude-code/mcp",
    summary: "Anthropic's terminal agent. Creatorz installs the MCP server and its skills into the workspace it runs in.",
    gain: "The agent gets every Creatorz tool and builds assets in the open project.",
    configHint: "Managed with `claude mcp add` (user scope)",
    apply: "claude",
    entry: (exe) => stdio(exe),
    wrapper: (exe) => ({ mcpServers: { creatorz: stdio(exe) } }),
    steps: ["Detect the Claude Code executable", "Register creatorz as a user-scope MCP server", "Skills are copied into each generation's workspace"],
  },
  {
    id: "codex",
    name: "Codex",
    vendor: "OpenAI",
    kind: "cli",
    docs: "https://developers.openai.com/codex/mcp",
    summary: "OpenAI's terminal agent. Connected through its own config file, with the skills read from the workspace.",
    gain: "Codex can drive the voxel and mesh tools, render views and export assets.",
    configHint: "~/.codex/config.toml · [mcp_servers.creatorz]",
    apply: "codex",
    entry: (exe) => stdio(exe),
    wrapper: (exe) => ({ mcp_servers: { creatorz: { command: exe, args: ["--mcp"] } } }),
    steps: ["Detect the Codex executable", "Merge [mcp_servers.creatorz] into config.toml", "Restart Codex to see the tools"],
  },
  {
    id: "opencode",
    name: "OpenCode",
    vendor: "SST",
    kind: "both",
    docs: "https://opencode.ai/v2/docs/mcp-servers/",
    summary: "Open-source terminal and desktop coding agent. Its v2 config nests local servers under mcp.servers.",
    gain: "OpenCode lists creatorz_* tools next to its own file and shell tools.",
    configHint: "~/.config/opencode/opencode.json(c) · mcp.servers.creatorz",
    apply: "generic",
    entry: (exe) => ({ type: "local", command: [exe, "--mcp"], enabled: true }),
    wrapper: (exe) => ({ $schema: "opencode.ai/config.json", mcp: { servers: { creatorz: { type: "local", command: [exe, "--mcp"], enabled: true } } } }),
    steps: ["Merge mcp.servers.creatorz into the global config", "Start `opencode` (or the desktop app)", "Ask it to build an asset in Creatorz"],
    caveat: "OpenCode reads mcp.servers.creatorz with type local, command [exe, --mcp] and enabled true; the installed 1.x CLI confirmed it with `opencode mcp list` showing creatorz connected. Restart OpenCode after connecting so it reloads the file.",
  },
  {
    id: "freebuff",
    name: "Freebuff",
    vendor: "Codebuff",
    kind: "both",
    docs: "https://docs.freebuff.page/mcp-servers",
    summary: "The free coding agent, CLI and desktop. Reads .agents/mcp.json from the project, its parent, then your home folder.",
    gain: "Freebuff's agent searches and calls Creatorz tools through its MCP search_mcp_tools/call_mcp_tool pair.",
    configHint: "~/.agents/mcp.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"], env: {} }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"], env: {} } } }),
    steps: ["Write ~/.agents/mcp.json (global scope)", "Freebuff CLI picks it up on the next run", "In Desktop: Settings → MCP → approve the server once"],
    caveat: "Freebuff Desktop asks for approval before launching a new server: open Settings → MCP and approve “creatorz”. The CLI needs no approval.",
  },
  {
    id: "antigravity",
    name: "Google Antigravity",
    vendor: "Google",
    kind: "both",
    docs: "https://antigravity.google/docs/mcp",
    summary: "Antigravity App, IDE and CLI share one global MCP file and the same mcpServers schema.",
    gain: "Antigravity lists Creatorz tools next to its own agent tools, in the app and in the CLI.",
    configHint: "~/.gemini/config/mcp_config.json (Windows: %USERPROFILE%\\.gemini\\config) · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => stdio(exe),
    wrapper: (exe) => ({ mcpServers: { creatorz: stdio(exe) } }),
    steps: ["Merge mcpServers.creatorz into the global config", "Restart Antigravity or run /mcp in the CLI", "Check Settings → Customizations → MCP Servers"],
    caveat: "The App and the IDE read the file at startup: restart them after connecting. A workspace .agents/mcp_config.json overrides the global list, so add the entry there too if the project has one.",
  },
  {
    id: "devin",
    name: "Devin",
    vendor: "Cognition",
    kind: "both",
    docs: "https://docs.devin.ai/cli/extensibility/mcp/configuration",
    summary: "Devin CLI, Devin Desktop (formerly Windsurf) and Devin Local all read the same mcp_config.json shape.",
    gain: "Devin's local agent gets the Creatorz build, render and Studio tools.",
    configHint: "~/.config/devin/mcp_config.json (%APPDATA%\\devin on Windows) · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"], env: {} }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"], env: {} } } }),
    steps: ["Write the user-scope mcp_config.json", "Reload Devin (or run `devin mcp list`)", "Approve creatorz tools when Devin asks"],
    caveat: "Devin Cloud runs on Cognition's machines and cannot reach a local Creatorz instance. Only Devin CLI and Devin Desktop/Local can connect.",
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    vendor: "GitHub / Microsoft",
    kind: "ide",
    docs: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration",
    summary: "Copilot agent sessions in VS Code read the portable config at ~/.copilot/mcp-config.json.",
    gain: "Agent mode can create and inspect the open Creatorz asset while you stay in the editor.",
    configHint: "~/.copilot/mcp-config.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ type: "stdio", command: exe, args: ["--mcp"], env: {} }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { type: "stdio", command: exe, args: ["--mcp"], env: {} } } }),
    steps: ["Write the Copilot Global config", "Reload VS Code", "Enable the server in the Copilot tools picker"],
    caveat: "The portable file is read by the Copilot harness. Workspace teams can also commit a .mcp.json at the repo root with the same mcpServers shape.",
  },
  {
    id: "vscode",
    name: "VS Code (MCP)",
    vendor: "Microsoft",
    kind: "ide",
    docs: "https://code.visualstudio.com/docs/copilot/reference/mcp-configuration",
    summary: "VS Code's own MCP configuration, used by extensions and the Local harness.",
    gain: "Any VS Code chat extension that speaks MCP sees the Creatorz tools.",
    configHint: "mcp.json in the VS Code user profile · servers.creatorz",
    apply: "generic",
    entry: (exe) => ({ type: "stdio", command: exe, args: ["--mcp"] }),
    wrapper: (exe) => ({ servers: { creatorz: { type: "stdio", command: exe, args: ["--mcp"] } } }),
    steps: ["Merge into the user-profile mcp.json", "Reload the window", "Check the MCP servers list"],
    caveat: "VS Code's Local harness is deprecated for Copilot sessions (removal announced for February 2027). Use the GitHub Copilot bridge for agent mode.",
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    vendor: "Anthropic",
    kind: "desktop",
    docs: "https://modelcontextprotocol.io/docs/develop/connect-local-servers",
    summary: "The Claude desktop app, with local MCP servers declared in its config file.",
    gain: "You can ask Claude for a Creatorz asset from its own window.",
    configHint: "claude_desktop_config.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"] }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"] } } }),
    steps: ["Merge mcpServers.creatorz", "Quit Claude Desktop completely", "Reopen: creatorz appears in the tools menu"],
  },
  {
    id: "cursor",
    name: "Cursor",
    vendor: "Anysphere",
    kind: "ide",
    docs: "https://docs.cursor.com/context/mcp",
    summary: "Cursor's global MCP file. Tools show up in Agent mode.",
    gain: "Cursor's agent can build with Creatorz tools next to your repository.",
    configHint: "~/.cursor/mcp.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"] }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"] } } }),
    steps: ["Merge ~/.cursor/mcp.json", "Open Cursor Settings → MCP", "Enable creatorz"],
  },
  {
    id: "cline",
    name: "Cline",
    vendor: "Cline",
    kind: "ide",
    docs: "https://docs.cline.bot/mcp/configuring-mcp-servers",
    summary: "The VS Code extension keeps its servers in the extension's global storage.",
    gain: "Cline can call Creatorz tools while working in the editor.",
    configHint: "cline_mcp_settings.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"], disabled: false, autoApprove: [] }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"], disabled: false, autoApprove: [] } } }),
    steps: ["Merge into cline_mcp_settings.json", "Open the Cline MCP panel", "Approve the server"],
  },
  {
    id: "zed",
    name: "Zed",
    vendor: "Zed Industries",
    kind: "ide",
    docs: "https://zed.dev/docs/ai/mcp",
    summary: "Zed reads context servers from its settings file, with a nested command object.",
    gain: "The agent panel can build and inspect Creatorz assets.",
    configHint: "Zed settings.json · context_servers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: { path: exe, args: ["--mcp"], env: {} }, settings: {} }),
    wrapper: (exe) => ({ context_servers: { creatorz: { command: { path: exe, args: ["--mcp"], env: {} }, settings: {} } } }),
    steps: ["Merge context_servers.creatorz", "Reload Zed", "Enable creatorz in the agent panel"],
  },
  {
    id: "windsurf",
    name: "Windsurf",
    vendor: "Cognition",
    kind: "ide",
    docs: "https://docs.windsurf.com/windsurf/cascade/mcp",
    summary: "Cascade's MCP config. Kept separately for older Windsurf installs that predate the Devin Desktop merge.",
    gain: "Cascade can use Creatorz tools.",
    configHint: "~/.codeium/windsurf/mcp_config.json · mcpServers.creatorz",
    apply: "generic",
    entry: (exe) => ({ command: exe, args: ["--mcp"] }),
    wrapper: (exe) => ({ mcpServers: { creatorz: { command: exe, args: ["--mcp"] } } }),
    steps: ["Merge mcp_config.json", "Open Cascade → MCP", "Refresh the server list"],
    caveat: "Current Windsurf builds are Devin Desktop: the Devin bridge is the right one there.",
  },
];

export const bridgeById = (id: string) => BRIDGES.find((b) => b.id === id);

export interface BridgeStatus {
  id: string;
  path: string;
  exists: boolean;
  parentExists: boolean;
  configured: boolean;
  executable: string | null;
}

export interface BridgesReport {
  targets: BridgeStatus[];
  platform: string;
}

/** Status of every bridge on this machine (empty in a browser preview). */
export async function loadBridges(): Promise<Record<string, BridgeStatus>> {
  try {
    const report = await ipc.bridgesStatus();
    return Object.fromEntries(report.targets.map((t) => [t.id, t]));
  } catch {
    return {};
  }
}

export interface ApplyResult {
  ok: boolean;
  message: string;
  path?: string;
  backup?: string | null;
}

/** Install or update one bridge. */
export async function applyBridge(def: BridgeDef, exe: string): Promise<ApplyResult> {
  if (def.apply === "claude" || def.apply === "codex") {
    try {
      const message = await ipc.installMcp(def.apply, exe);
      return { ok: true, message };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
  }
  try {
    const res = await ipc.bridgeApply(def.id, def.entry(exe));
    return { ok: true, message: `Connected ${def.name}`, path: res.path, backup: res.backup };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function removeBridge(def: BridgeDef): Promise<ApplyResult> {
  try {
    await ipc.bridgeRemove(def.id);
    return { ok: true, message: `${def.name} disconnected` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** The complete config file the user can paste by hand. */
export function bridgeFile(def: BridgeDef, exe: string): string {
  return JSON.stringify(def.wrapper(exe), null, 2);
}

/** Generic snippet for any other MCP client. */
export function genericSnippet(exe: string): string {
  return JSON.stringify({ mcpServers: { creatorz: { command: exe, args: ["--mcp"], env: {} } } }, null, 2);
}
