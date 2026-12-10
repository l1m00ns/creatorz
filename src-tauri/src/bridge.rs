//! Local HTTP bridge: the `creatorz --mcp` stdio server (spawned by Claude Code / Codex / any MCP client)
//! POSTs tool calls here; they are forwarded to the webview (which owns the scene) and the answer is
//! sent back synchronously.

use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::Read,
    path::Path,
    sync::{mpsc, Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};

const MAX_REQUEST_BYTES: u64 = 8 * 1024 * 1024;
const MAX_PENDING_REQUESTS: usize = 32;

fn validate_rpc(parsed: &Value) -> Result<(&str, Value, Value), String> {
    if !parsed.is_object() {
        return Err("RPC request must be an object".into());
    }
    let tool = parsed.get("tool").and_then(Value::as_str).ok_or("Missing tool name")?;
    if tool.is_empty() || tool.len() > 128 || !tool.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_') {
        return Err("Invalid tool name".into());
    }
    let tab = parsed.get("tab").cloned().unwrap_or(Value::Null);
    if !tab.is_null() && !tab.as_str().is_some_and(|s| !s.is_empty() && s.len() <= 100 && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')) {
        return Err("Invalid project id".into());
    }
    let args = parsed.get("args").cloned().unwrap_or(json!({}));
    if !args.is_object() {
        return Err("Tool arguments must be an object".into());
    }
    Ok((tool, tab, args))
}

/// How long the bridge waits for the webview to answer one tool call before giving up.
///
/// This MUST outlast every timeout in the webview itself: the TS side waits up to 5 min for a Studio
/// result (`RESULT_TIMEOUT`), 400 s for a play test, 600 s for ForgeGUI / vault work and 290 s for
/// `studio_run_luau`. The bridge used to answer 504 at 120 s while the job was still running happily
/// in the webview — the MCP client then retried, re-executing changes mid-run (the infamous "bridge
/// cuts in the middle of the run"). Every entry here is the TS budget plus a healthy margin, and the
/// default is generous on purpose: a slow answer is recoverable, a premature 504 is not.
pub fn tool_timeout(tool: &str) -> Duration {
    Duration::from_secs(match tool {
        "__list_tools" | "__status" => 30,
        "render_views" | "export_asset" | "batch" | "auto_rig" | "set_joints" | "bind_skin" => 600,
        // Studio jobs: TS waits RESULT_TIMEOUT (300 s) for the result, run_luau up to 290 s
        "send_to_studio" | "studio_run_luau" | "studio_create" | "studio_insert_asset" | "studio_import_animation" | "studio_import_file" => 600,
        // ForgeGUI generations and skill-pack imports poll for minutes
        "picturz_forgegui" | "skills_import_pack" | "github_tool_download" => 900,
        // the vault download streams progress in the app while it runs
        "vault_status" => 4200,
        // a play test lasts as long as the agent asked (max 300 s in Studio) + stop overhead
        "studio_playtest" => 600,
        // waits for the user to answer the questionnaire in the app
        "ask_user" => 3600,
        _ => 600,
    })
}

pub struct Bridge {
    pub port: u16,
    pub token: String,
    pending: Mutex<HashMap<String, mpsc::Sender<Value>>>,
}

impl Bridge {
    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }
}

pub fn current_exe_string() -> String {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub fn start(app: AppHandle, data_dir: &Path) -> Result<Arc<Bridge>, String> {
    let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server
        .server_addr()
        .to_ip()
        .map(|a| a.port())
        .ok_or_else(|| "bridge: no TCP address".to_string())?;
    let token = uuid::Uuid::new_v4().simple().to_string();
    let bridge = Arc::new(Bridge {
        port,
        token,
        pending: Mutex::new(HashMap::new()),
    });

    let info = json!({
        "port": port,
        "token": bridge.token,
        "url": bridge.url(),
        "pid": std::process::id(),
        "exe": current_exe_string(),
    });
    std::fs::write(
        data_dir.join("bridge.json"),
        serde_json::to_vec_pretty(&info).unwrap_or_default(),
    )
    .map_err(|e| format!("cannot write bridge.json: {e}"))?;

    let server = Arc::new(server);
    let b = bridge.clone();
    thread::spawn(move || {
        for req in server.incoming_requests() {
            let b = b.clone();
            let app = app.clone();
            thread::spawn(move || handle(req, b, app));
        }
    });
    Ok(bridge)
}

fn respond(req: tiny_http::Request, code: u16, v: Value) {
    let data = serde_json::to_vec(&v).unwrap_or_default();
    let mut resp = tiny_http::Response::from_data(data).with_status_code(code);
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]) {
        resp = resp.with_header(h);
    }
    let _ = req.respond(resp);
}

fn handle(mut req: tiny_http::Request, b: Arc<Bridge>, app: AppHandle) {
    let url = req.url().to_string();
    let method = req.method().clone();
    if method == tiny_http::Method::Get && url == "/health" {
        respond(req, 200, json!({ "ok": true, "app": "creatorz", "version": env!("CARGO_PKG_VERSION") }));
        return;
    }
    let expected = format!("Bearer {}", b.token);
    let authorized = req
        .headers()
        .iter()
        .any(|h| h.field.equiv("Authorization") && h.value.as_str() == expected);
    if !authorized {
        respond(req, 401, json!({ "error": "unauthorized" }));
        return;
    }
    if method != tiny_http::Method::Post || url != "/rpc" {
        respond(req, 404, json!({ "error": "not found" }));
        return;
    }
    if req.body_length().is_some_and(|size| size as u64 > MAX_REQUEST_BYTES) {
        respond(req, 413, json!({ "error": "RPC request exceeds 8 MiB" }));
        return;
    }
    let mut body = String::new();
    if let Err(e) = req.as_reader().take(MAX_REQUEST_BYTES + 1).read_to_string(&mut body) {
        respond(req, 400, json!({ "error": format!("bad body: {e}") }));
        return;
    }
    if body.len() as u64 > MAX_REQUEST_BYTES {
        respond(req, 413, json!({ "error": "RPC request exceeds 8 MiB" }));
        return;
    }
    let parsed: Value = match serde_json::from_str(&body) {
        Ok(value) => value,
        Err(_) => {
            respond(req, 400, json!({ "error": "Invalid JSON request" }));
            return;
        }
    };
    let (tool, tab, args) = match validate_rpc(&parsed) {
        Ok(value) => value,
        Err(error) => {
            respond(req, 400, json!({ "error": error }));
            return;
        }
    };
    let id = uuid::Uuid::new_v4().simple().to_string();
    let (tx, rx) = mpsc::channel::<Value>();
    match b.pending.lock() {
        Ok(mut pending) if pending.len() < MAX_PENDING_REQUESTS => {
            pending.insert(id.clone(), tx);
        }
        Ok(_) => {
            respond(req, 429, json!({ "error": "Too many pending tool calls; wait for existing calls to complete" }));
            return;
        }
        Err(_) => {
            respond(req, 503, json!({ "error": "Bridge state is unavailable" }));
            return;
        }
    }
    let payload = json!({
        "id": id,
        "tab": tab,
        "tool": tool,
        "args": args,
    });
    if let Err(e) = app.emit("bridge://request", payload) {
        if let Ok(mut p) = b.pending.lock() {
            p.remove(&id);
        }
        respond(req, 500, json!({ "error": format!("emit failed: {e}") }));
        return;
    }
    let result = rx.recv_timeout(tool_timeout(tool));
    if let Ok(mut p) = b.pending.lock() {
        p.remove(&id);
    }
    match result {
        Ok(v) => respond(req, 200, v),
        Err(_) => respond(
            req,
            504,
            json!({ "error": "The Creatorz window did not answer in time. The call may still have executed; inspect the scene before retrying a change." }),
        ),
    }
}

#[tauri::command]
pub fn bridge_info(bridge: State<'_, Arc<Bridge>>, app: AppHandle) -> Value {
    let data_dir = crate::storage::data_dir(&app)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    json!({
        "port": bridge.port,
        "token": bridge.token,
        "url": bridge.url(),
        "exe": current_exe_string(),
        "dataDir": data_dir,
    })
}

#[tauri::command]
pub fn bridge_respond(bridge: State<'_, Arc<Bridge>>, id: String, result: Value) {
    let tx = bridge.pending.lock().ok().and_then(|mut p| p.remove(&id));
    if let Some(tx) = tx {
        let _ = tx.send(result);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_rpc_before_dispatch() {
        for request in [Value::Null, json!([]), json!({"tool": ""}), json!({"tool": "get_scene", "args": []}), json!({"tool": "get_scene", "tab": "../other"})] {
            assert!(validate_rpc(&request).is_err(), "{request}");
        }
    }

    #[test]
    fn preserves_explicit_tab_and_defaults_empty_arguments() {
        let request = json!({"tool": "get_scene", "tab": "project_123"});
        let (tool, tab, args) = validate_rpc(&request).unwrap();
        assert_eq!(tool, "get_scene");
        assert_eq!(tab, "project_123");
        assert_eq!(args, json!({}));
    }
}
