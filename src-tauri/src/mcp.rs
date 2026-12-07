//! `creatorz --mcp`: a dependency-free stdio MCP server (JSON-RPC 2.0, newline delimited).
//! Tool definitions and execution live in the Creatorz app; this process only forwards calls
//! to the local bridge (discovered from env vars or `<app data>/bridge.json`), launching the app
//! when it is not running.

use serde_json::{json, Value};
use std::{
    io::{BufRead, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::Duration,
};

const INSTRUCTIONS: &str = "Creatorz voxel studio tools. Build voxel assets live in the Creatorz app. \
Coordinates: Y up, the asset FRONT faces -Z, its RIGHT side is +X; voxel (x,y,z) fills [x,x+1]x[y,y+1]x[z,z+1]. \
Workflow: get_scene -> set_project_info -> log_progress -> blockout with box/sphere/cylinder/tube/blueprint -> details with paint_surface/pixel_art -> \
colors with recolor/gradient/noise_texture/auto_shade -> rig with create_part/duplicate_part(mirror)/update_part(pivot) -> \
animate with animation_preset + set_keyframes -> render_views to check your work -> export_asset only when asked.";

struct Conn {
    url: String,
    token: String,
}

fn send(out: &mut impl Write, v: &Value) {
    if let Ok(s) = serde_json::to_string(v) {
        let _ = writeln!(out, "{s}");
        let _ = out.flush();
    }
}

pub fn run_mcp_server() {
    let tab = std::env::var("CREATORZ_TAB").ok().filter(|s| !s.trim().is_empty());
    let mut conn: Option<Conn> = None;
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let msg: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(e) => {
                send(
                    &mut stdout,
                    &json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":format!("Parse error: {e}")}}),
                );
                continue;
            }
        };
        for out in handle(&msg, &mut conn, &tab) {
            send(&mut stdout, &out);
        }
    }
}

fn offline_tool(err: &str) -> Value {
    json!({
        "name": "creatorz_connect",
        "description": format!("The Creatorz app is not reachable ({err}). Ask the user to open Creatorz, then call this tool to connect and load the full Creatorz toolset."),
        "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
        "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
    })
}

fn rpc_error(id: Value, code: i64, message: &str) -> Vec<Value> {
    vec![json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})]
}

fn handle(m: &Value, conn: &mut Option<Conn>, tab: &Option<String>) -> Vec<Value> {
    if !m.is_object() || m.get("jsonrpc").and_then(Value::as_str) != Some("2.0") || m.get("method").and_then(Value::as_str).is_none() {
        return rpc_error(Value::Null, -32600, "Invalid JSON-RPC request (batch messages are not supported)");
    }
    let method = m.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let id = match m.get("id") {
        Some(id) if id.is_string() || id.is_i64() || id.is_u64() => id.clone(),
        Some(_) => return rpc_error(Value::Null, -32600, "Request id must be a string or integer"),
        None => return vec![], // notification (initialized, cancelled, ...)
    };
    if m.get("params").is_some_and(|params| !params.is_object()) {
        return rpc_error(id, -32602, "Request params must be an object");
    }
    let mut extra: Vec<Value> = vec![];
    let result: Result<Value, (i64, String)> = match method {
        "initialize" => {
            let Some(requested) = m["params"]["protocolVersion"].as_str() else {
                return rpc_error(id, -32602, "initialize requires protocolVersion");
            };
            let pv = match requested {
                "2024-11-05" | "2025-03-26" | "2025-06-18" => requested,
                _ => "2025-06-18",
            };
            Ok(json!({
                "protocolVersion": pv,
                "capabilities": { "tools": { "listChanged": true } },
                "serverInfo": { "name": "creatorz", "title": "Creatorz voxel studio", "version": env!("CARGO_PKG_VERSION") },
                "instructions": INSTRUCTIONS
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => match call(conn, tab, "__list_tools", json!({})) {
            Ok(v) => Ok(json!({ "tools": v.get("tools").cloned().unwrap_or(json!([])) })),
            Err(e) => Ok(json!({ "tools": [offline_tool(&e)] })),
        },
        "tools/call" => {
            let name = m["params"]["name"].as_str().unwrap_or("").to_string();
            let args = m["params"].get("arguments").cloned().unwrap_or(json!({}));
            if name.is_empty() || name.starts_with("__") || !args.is_object() {
                return rpc_error(id, -32602, "tools/call requires a public tool name and object arguments");
            }
            if name == "creatorz_connect" {
                *conn = None;
                match connect(true) {
                    Ok(c) => {
                        *conn = Some(c);
                        extra.push(json!({"jsonrpc":"2.0","method":"notifications/tools/list_changed"}));
                        Ok(json!({"content":[{"type":"text","text":"Connected to Creatorz. The full toolset is now available (refresh the tool list)."}]}))
                    }
                    Err(e) => Ok(json!({"content":[{"type":"text","text":e}],"isError":true})),
                }
            } else {
                match call(conn, tab, &name, args) {
                    Ok(v) => {
                        if v.get("content").is_some() {
                            Ok(v)
                        } else {
                            Ok(json!({"content":[{"type":"text","text": v.to_string()}]}))
                        }
                    }
                    Err(e) => Ok(json!({"content":[{"type":"text","text":e}],"isError":true})),
                }
            }
        }
        "resources/list" => Ok(json!({ "resources": [] })),
        "resources/templates/list" => Ok(json!({ "resourceTemplates": [] })),
        "prompts/list" => Ok(json!({ "prompts": [] })),
        _ => Err((-32601, format!("Method not found: {method}"))),
    };
    let mut out = vec![match result {
        Ok(r) => json!({"jsonrpc":"2.0","id":id,"result":r}),
        Err((code, message)) => json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}}),
    }];
    out.extend(extra);
    out
}

fn call(conn: &mut Option<Conn>, tab: &Option<String>, tool: &str, args: Value) -> Result<Value, String> {
    for attempt in 0..2 {
        if conn.is_none() {
            *conn = Some(connect(attempt > 0 || tool != "__list_tools")?);
        }
        let c = conn.as_ref().unwrap();
        let body = json!({ "tab": tab, "tool": tool, "args": args.clone() });
        let res = ureq::AgentBuilder::new().redirects(0).build().post(&format!("{}/rpc", c.url))
            .set("Authorization", &format!("Bearer {}", c.token))
            .timeout(crate::bridge::tool_timeout(tool) + Duration::from_secs(10))
            .send_json(body);
        match res {
            Ok(r) => return r.into_json::<Value>().map_err(|e| format!("Invalid bridge response: {e}")),
            Err(ureq::Error::Status(code, r)) => {
                let txt = r.into_string().unwrap_or_default();
                if code == 401 && attempt == 0 {
                    *conn = None;
                    continue;
                }
                return Err(format!("Creatorz bridge error {code}: {txt}"));
            }
            Err(e) => {
                *conn = None;
                if attempt == 0 && retry_safe(tool) {
                    continue;
                }
                return Err(format!("Creatorz connection failed: {e}. A change may already have executed; inspect get_scene before retrying it."));
            }
        }
    }
    Err("Cannot reach the Creatorz app".into())
}

fn retry_safe(tool: &str) -> bool {
    matches!(tool, "__list_tools" | "__status" | "get_scene" | "get_slice" | "get_voxels" | "get_animation" | "render_views")
}

fn valid_connection(url: &str, token: &str) -> bool {
    !token.trim().is_empty() && url.strip_prefix("http://127.0.0.1:").and_then(|port| port.parse::<u16>().ok()).is_some_and(|port| port > 0)
}

fn discovery_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("com.creatorz.app").join("bridge.json"))
}

fn read_discovery() -> Option<Conn> {
    let raw = std::fs::read_to_string(discovery_path()?).ok()?;
    let v: Value = serde_json::from_str(&raw).ok()?;
    let url = v.get("url")?.as_str()?.to_string();
    let token = v.get("token")?.as_str()?.to_string();
    valid_connection(&url, &token).then_some(Conn { url, token })
}

fn healthy(url: &str) -> bool {
    ureq::AgentBuilder::new().redirects(0).build().get(&format!("{url}/health"))
        .timeout(Duration::from_millis(1500))
        .call()
        .ok().and_then(|r| r.into_json::<Value>().ok()).is_some_and(|v| v["ok"] == true && v["app"] == "creatorz")
}

fn connect(allow_launch: bool) -> Result<Conn, String> {
    let configured_url = std::env::var("CREATORZ_BRIDGE_URL").ok();
    let configured_token = std::env::var("CREATORZ_TOKEN").ok();
    if configured_url.is_some() || configured_token.is_some() {
        let (Some(url), Some(token)) = (configured_url, configured_token) else {
            return Err("Both CREATORZ_BRIDGE_URL and CREATORZ_TOKEN must be set".into());
        };
        if !valid_connection(&url, &token) {
            return Err("Invalid local Creatorz bridge configuration".into());
        }
        if healthy(&url) {
            return Ok(Conn { url, token });
        }
        // A project-bound agent must never reconnect to a different running app instance.
        return Err("The configured Creatorz instance is not reachable. Restart this generation from the intended project.".into());
    }
    if let Some(c) = read_discovery() {
        if healthy(&c.url) {
            return Ok(c);
        }
    }
    if !allow_launch {
        return Err("Creatorz is not running".into());
    }
    // Launch the desktop app (same binary without --mcp) and wait for its bridge.
    if let Ok(exe) = std::env::current_exe() {
        let _ = Command::new(exe)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        for _ in 0..60 {
            thread::sleep(Duration::from_millis(500));
            if let Some(c) = read_discovery() {
                if healthy(&c.url) {
                    // give the webview a moment to register its listeners
                    thread::sleep(Duration::from_millis(1500));
                    return Ok(c);
                }
            }
        }
    }
    Err("Creatorz is not running and could not be started. Open the Creatorz app and retry.".into())
}
