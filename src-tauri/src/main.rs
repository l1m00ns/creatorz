// Prevents an additional console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `creatorz --mcp` turns the binary into a stdio MCP server that forwards tool calls
    // to the running Creatorz app (used by Claude Code, Codex, Claude Desktop, Cursor...).
    if std::env::args().any(|a| a == "--mcp") {
        creatorz_lib::run_mcp_server();
        return;
    }
    creatorz_lib::run();
}
