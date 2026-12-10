//! Link with the Creatorz plugin for Roblox Studio.
//!
//! The plugin can only make outgoing HTTP requests, so the app runs a small server on 127.0.0.1 and the
//! plugin long-polls it. Pairing: the app shows a short code, the user types it in the plugin, the plugin
//! exchanges it for a token that every later request carries.

use base64::Engine as _;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    io::Read,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Condvar, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

/// The plugin tries these in order, so they cannot be random.
const PORTS: [u16; 4] = [34877, 34878, 34879, 34880];
const CHUNK_BYTES: usize = 512 * 1024;
/// Results can carry whole scripts or big listings.
const MAX_BODY: u64 = 32 * 1024 * 1024;
/// Jobs under this size travel with the job itself, which keeps agent calls fast.
const INLINE_PAYLOAD: usize = 48 * 1024;
const MAX_WINDOW_WIDTH: u32 = 1600;
const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_TTL: Duration = Duration::from_secs(600);
const MAX_ATTEMPTS: u32 = 8;
const POLL_WAIT: Duration = Duration::from_secs(20);
/// Idle for this long, the plugin is considered gone. It must comfortably outlast a long play test
/// (the editor copy is frozen while a test runs for up to 300 s) plus long jobs, and the poll loop
/// refreshes `last_seen` every ~20 s while idle — so 90 s declared a healthy plugin dead whenever a
/// long test or a heavy job froze the editor DataModel. 15 minutes of true silence is a real death.
const STALE_AFTER: Duration = Duration::from_secs(900);

const PLUGIN_RBXMX: &str = include_str!("../resources/Creatorz.rbxmx");
const PLUGIN_ICON: &[u8] = include_bytes!("../resources/creatorz-plugin-icon.png");

#[derive(Default)]
struct LinkState {
    code: Option<(String, Instant)>,
    attempts: u32,
    token: Option<String>,
    place: Option<String>,
    last_seen: Option<Instant>,
    /// A play test is running in Studio; the editor copy is frozen meanwhile, which is expected.
    testing: bool,
    /// Id of the playtest job in flight, so its result (message just "ok") clears `testing`.
    testing_job: Option<String>,
    /// Set by POST /studio/stop-test; the running test polls the flag and ends itself.
    stop_test: bool,
    jobs: VecDeque<Value>,
    payloads: HashMap<String, Vec<String>>,
    was_connected: bool,
    /// Where the pairing is remembered, so restarting the app does not need a new code
    store: Option<PathBuf>,
}

pub struct StudioLink {
    state: Mutex<LinkState>,
    wake: Condvar,
    port: Mutex<u16>,
}

impl StudioLink {
    fn new() -> Self {
        Self { state: Mutex::new(LinkState::default()), wake: Condvar::new(), port: Mutex::new(0) }
    }
}

fn is_connected(s: &LinkState) -> bool {
    s.token.is_some() && s.last_seen.is_some_and(|t| t.elapsed() < STALE_AFTER)
}

fn new_code() -> String {
    // uuid v4 bytes are random; map them onto an alphabet without look-alike characters
    let id = uuid::Uuid::new_v4();
    id.as_bytes()[..6].iter().map(|b| CODE_ALPHABET[*b as usize % CODE_ALPHABET.len()] as char).collect()
}

fn remember(s: &LinkState) {
    let Some(path) = &s.store else { return };
    let _ = match &s.token {
        Some(token) => std::fs::write(path, json!({ "token": token, "place": s.place }).to_string()),
        None => std::fs::remove_file(path),
    };
}

fn plugins_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        dirs::data_local_dir().map(|d| d.join("Roblox").join("Plugins"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::document_dir().map(|d| d.join("Roblox").join("Plugins"))
    }
}

/// Every installed Studio version keeps its own content folder.
fn content_dirs() -> Vec<PathBuf> {
    let mut out = vec![];
    #[cfg(target_os = "windows")]
    if let Some(base) = dirs::data_local_dir() {
        if let Ok(rd) = std::fs::read_dir(base.join("Roblox").join("Versions")) {
            for e in rd.flatten() {
                let c = e.path().join("content");
                if c.is_dir() {
                    out.push(c);
                }
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let c = PathBuf::from("/Applications/RobloxStudio.app/Contents/Resources/content");
        if c.is_dir() {
            out.push(c);
        }
    }
    out
}

fn plugin_path() -> Option<PathBuf> {
    plugins_dir().map(|d| d.join("Creatorz.rbxmx"))
}

fn plugin_installed() -> bool {
    plugin_path().is_some_and(|p| p.is_file())
}

fn status_of(link: &StudioLink) -> Value {
    let s = link.state.lock().unwrap();
    json!({
        "connected": is_connected(&s),
        "code": s.code.as_ref().filter(|(_, at)| at.elapsed() < CODE_TTL).map(|(c, _)| c.clone()),
        "place": s.place,
        "port": *link.port.lock().unwrap(),
        "lastSeen": s.last_seen.map(|t| t.elapsed().as_secs()),
        "testing": s.testing,
        "stopTest": s.stop_test,
        "pluginInstalled": plugin_installed(),
        "pluginPath": plugin_path().map(|p| p.to_string_lossy().to_string()),
    })
}

fn notify<R: Runtime>(app: &AppHandle<R>, link: &StudioLink) {
    let _ = app.emit("studio://status", status_of(link));
}

fn reply(req: tiny_http::Request, code: u16, v: Value) {
    let data = serde_json::to_vec(&v).unwrap_or_default();
    let mut resp = tiny_http::Response::from_data(data).with_status_code(code);
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]) {
        resp = resp.with_header(h);
    }
    let _ = req.respond(resp);
}

fn query_param(url: &str, name: &str) -> Option<String> {
    let q = url.split_once('?')?.1;
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == name).then(|| v.to_string())
    })
}

fn read_json(req: &mut tiny_http::Request) -> Option<Value> {
    let mut body = String::new();
    req.as_reader().take(MAX_BODY).read_to_string(&mut body).ok()?;
    serde_json::from_str(&body).ok()
}

fn token_ok(s: &LinkState, token: Option<&str>) -> bool {
    match (&s.token, token) {
        (Some(a), Some(b)) => a == b,
        _ => false,
    }
}

fn handle<R: Runtime>(mut req: tiny_http::Request, link: Arc<StudioLink>, app: AppHandle<R>) {
    // Browsers send an Origin header, plugins do not: websites must not reach this port.
    if req.headers().iter().any(|h| h.field.equiv("Origin")) {
        return reply(req, 403, json!({ "error": "forbidden" }));
    }
    let url = req.url().to_string();
    let path = url.split('?').next().unwrap_or("").to_string();
    let method = req.method().clone();
    match (&method, path.as_str()) {
        (tiny_http::Method::Get, "/studio/info") => {
            reply(req, 200, json!({ "app": "creatorz", "version": env!("CARGO_PKG_VERSION") }));
        }
        (tiny_http::Method::Post, "/studio/pair") => {
            let Some(body) = read_json(&mut req) else {
                return reply(req, 400, json!({ "error": "Bad request" }));
            };
            let code = body.get("code").and_then(Value::as_str).unwrap_or("").trim().to_uppercase();
            let place = body.get("place").and_then(Value::as_str).map(str::to_string);
            let mut s = link.state.lock().unwrap();
            let valid = s.code.as_ref().is_some_and(|(c, at)| *c == code && at.elapsed() < CODE_TTL);
            if !valid {
                s.attempts += 1;
                if s.attempts >= MAX_ATTEMPTS {
                    // stop guessing: the code shown in the app changes
                    s.code = Some((new_code(), Instant::now()));
                    s.attempts = 0;
                }
                drop(s);
                notify(&app, &link);
                return reply(req, 403, json!({ "error": "That code is not valid. Check the code shown in Creatorz." }));
            }
            let token = uuid::Uuid::new_v4().simple().to_string();
            s.token = Some(token.clone());
            s.place = place;
            s.code = None;
            s.attempts = 0;
            s.last_seen = Some(Instant::now());
            s.jobs.clear();
            s.payloads.clear();
            s.was_connected = true;
            remember(&s);
            drop(s);
            notify(&app, &link);
            reply(req, 200, json!({ "token": token }));
        }
        (tiny_http::Method::Get, "/studio/ping") => {
            let token = query_param(&url, "token");
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, token.as_deref()) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            s.was_connected = true;
            drop(s);
            notify(&app, &link);
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Get, "/studio/poll") => {
            let token = query_param(&url, "token");
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, token.as_deref()) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            if let Some(place) = query_param(&url, "place") {
                s.place = Some(place.replace("%20", " "));
            }
            let deadline = Instant::now() + POLL_WAIT;
            while s.jobs.is_empty() && token_ok(&s, token.as_deref()) {
                let left = deadline.saturating_duration_since(Instant::now());
                if left.is_zero() {
                    break;
                }
                s = link.wake.wait_timeout(s, left).unwrap().0;
            }
            if !token_ok(&s, token.as_deref()) {
                return reply(req, 401, json!({ "error": "Disconnected" }));
            }
            s.last_seen = Some(Instant::now());
            let job = s.jobs.pop_front();
            drop(s);
            reply(req, 200, json!({ "job": job }));
        }
        (tiny_http::Method::Get, "/studio/chunk") => {
            let token = query_param(&url, "token");
            let id = query_param(&url, "id").unwrap_or_default();
            let index: usize = query_param(&url, "i").and_then(|v| v.parse().ok()).unwrap_or(0);
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, token.as_deref()) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            let Some(chunks) = s.payloads.get(&id) else {
                return reply(req, 404, json!({ "error": "Unknown payload" }));
            };
            let total = chunks.len();
            let data = chunks.get(index).cloned();
            drop(s);
            match data {
                Some(d) => reply(req, 200, json!({ "data": d, "total": total })),
                None => reply(req, 404, json!({ "error": "Bad chunk" })),
            }
        }
        (tiny_http::Method::Post, "/studio/result") => {
            let Some(body) = read_json(&mut req) else {
                return reply(req, 400, json!({ "error": "Bad request" }));
            };
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, body.get("token").and_then(Value::as_str)) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            if let Some(id) = body.get("id").and_then(Value::as_str) {
                s.payloads.remove(id);
            }
            // The playtest job finished (however it ended): the test is over.
            if s.testing_job.is_some() && s.testing_job.as_deref() == body.get("id").and_then(Value::as_str) {
                s.testing = false;
                s.testing_job = None;
                s.stop_test = false;
            }
            drop(s);
            let _ = app.emit("studio://result", json!({ "id": body.get("id"), "ok": body.get("ok"), "message": body.get("message"), "data": body.get("data") }));
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Post, "/studio/log") => {
            let Some(body) = read_json(&mut req) else {
                return reply(req, 400, json!({ "error": "Bad request" }));
            };
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, body.get("token").and_then(Value::as_str)) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            drop(s);
            let _ = app.emit("studio://log", body.get("entries").cloned().unwrap_or(Value::Null));
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Post, "/studio/event") => {
            // what changed in the place and the selection, so the app's explorer follows Studio
            let Some(body) = read_json(&mut req) else {
                return reply(req, 400, json!({ "error": "Bad request" }));
            };
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, body.get("token").and_then(Value::as_str)) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            drop(s);
            let _ = app.emit("studio://change", body.get("events").cloned().unwrap_or(Value::Null));
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Post, "/studio/bye") => {
            let body = read_json(&mut req).unwrap_or(Value::Null);
            let mut s = link.state.lock().unwrap();
            if token_ok(&s, body.get("token").and_then(Value::as_str)) {
                s.token = None;
                s.place = None;
                s.was_connected = false;
                remember(&s);
                link.wake.notify_all();
            }
            drop(s);
            notify(&app, &link);
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Post, "/studio/stop-test") => {
            // Raised by the app (agent tool or UI button): the server copy of a running test polls
            // this flag and ends the test. Cleared when the next playtest starts.
            let body = read_json(&mut req).unwrap_or(Value::Null);
            let mut s = link.state.lock().unwrap();
            if token_ok(&s, body.get("token").and_then(Value::as_str)) {
                s.stop_test = true;
            }
            drop(s);
            notify(&app, &link);
            reply(req, 200, json!({ "ok": true }));
        }
        (tiny_http::Method::Get, "/studio/stop-flag") => {
            let token = query_param(&url, "token");
            let mut s = link.state.lock().unwrap();
            if !token_ok(&s, token.as_deref()) {
                return reply(req, 401, json!({ "error": "Not connected" }));
            }
            s.last_seen = Some(Instant::now());
            let stop = s.stop_test;
            drop(s);
            reply(req, 200, json!({ "stop": stop }));
        }
        _ => reply(req, 404, json!({ "error": "Not found" })),
    }
}

/// Starts the server and a watcher that reports the connection going stale.
pub fn start<R: Runtime>(app: AppHandle<R>) -> Arc<StudioLink> {
    let link = Arc::new(StudioLink::new());
    let server = PORTS.iter().find_map(|p| tiny_http::Server::http(("127.0.0.1", *p)).ok().map(|s| (*p, s)));
    if let Some((port, server)) = server {
        *link.port.lock().unwrap() = port;
        let server = Arc::new(server);
        let (l, a) = (link.clone(), app.clone());
        thread::spawn(move || {
            for req in server.incoming_requests() {
                let (l, a) = (l.clone(), a.clone());
                thread::spawn(move || handle(req, l, a));
            }
        });
    }
    let (l, a) = (link.clone(), app);
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(5));
        let mut s = l.state.lock().unwrap();
        let now = is_connected(&s);
        if now != s.was_connected {
            s.was_connected = now;
            drop(s);
            notify(&a, &l);
        }
    });
    link
}

// ------------------------------------------------------------------ commands
#[tauri::command]
pub fn studio_status(link: State<'_, Arc<StudioLink>>) -> Value {
    status_of(&link)
}

#[tauri::command]
pub fn studio_new_code(link: State<'_, Arc<StudioLink>>) -> Value {
    {
        let mut s = link.state.lock().unwrap();
        s.code = Some((new_code(), Instant::now()));
        s.attempts = 0;
    }
    status_of(&link)
}

#[tauri::command]
pub fn studio_disconnect(app: AppHandle, link: State<'_, Arc<StudioLink>>) -> Value {
    {
        let mut s = link.state.lock().unwrap();
        s.token = None;
        s.place = None;
        s.jobs.clear();
        s.payloads.clear();
        s.was_connected = false;
        remember(&s);
        link.wake.notify_all();
    }
    notify(&app, &link);
    status_of(&link)
}

/// Queues work for the plugin. Big payloads are fetched in chunks, so the job itself stays small.
#[tauri::command]
pub fn studio_send(link: State<'_, Arc<StudioLink>>, kind: String, name: String, payload: String) -> Result<String, String> {
    enqueue(&link, &kind, &name, &payload)
}

fn enqueue(link: &StudioLink, kind: &str, name: &str, payload: &str) -> Result<String, String> {
    let mut s = link.state.lock().unwrap();
    if !is_connected(&s) {
        return Err("Roblox Studio is not connected.".into());
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    if kind == "rpc" && name == "playtest" {
        // A fresh test starts unstopped; `testing` tells the UI a test is live.
        s.testing = true;
        s.testing_job = Some(id.clone());
        s.stop_test = false;
    }
    if payload.len() <= INLINE_PAYLOAD {
        s.jobs.push_back(json!({ "id": id, "kind": kind, "name": name, "payload": payload }));
        link.wake.notify_all();
        return Ok(id);
    }
    let chunks: Vec<String> = payload
        .as_bytes()
        .chunks(CHUNK_BYTES)
        .map(|c| String::from_utf8_lossy(c).to_string())
        .collect();
    // chunks must not split a UTF-8 sequence: the payload is ASCII because the sender escapes it
    let total = chunks.len();
    s.payloads.insert(id.clone(), chunks);
    s.jobs.push_back(json!({ "id": id, "kind": kind, "name": name, "chunks": total }));
    link.wake.notify_all();
    Ok(id)
}

/// Asks the running play test to end now. The test's server copy polls the flag this sets.
#[tauri::command]
pub fn studio_stop_test(app: AppHandle, link: State<'_, Arc<StudioLink>>) -> Result<Value, String> {
    {
        let mut s = link.state.lock().unwrap();
        if s.token.is_none() {
            return Err("Roblox Studio is not connected.".into());
        }
        s.stop_test = true;
        link.wake.notify_all();
    }
    notify(&app, &link);
    Ok(json!({ "stop": true }))
}

#[tauri::command]
pub fn studio_install_plugin(app: AppHandle, link: State<'_, Arc<StudioLink>>) -> Result<Value, String> {
    let dir = plugins_dir().ok_or("Could not find the Roblox Plugins folder on this system.")?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let file = dir.join("Creatorz.rbxmx");
    std::fs::write(&file, PLUGIN_RBXMX).map_err(|e| format!("{}: {e}", file.display()))?;
    let icons = install_icon();
    notify(&app, &link);
    Ok(json!({ "path": file.to_string_lossy(), "iconFolders": icons }))
}

/// The toolbar icon has to live in Studio's content folder, which each Studio update replaces.
pub fn install_icon() -> usize {
    let mut n = 0;
    for c in content_dirs() {
        let d = c.join("textures").join("Creatorz");
        if std::fs::create_dir_all(&d).is_ok() && std::fs::write(d.join("icon.png"), PLUGIN_ICON).is_ok() {
            n += 1;
        }
    }
    n
}

/// Keeps the plugin current and the icon present after a Studio update.
pub fn refresh_install() {
    if !plugin_installed() {
        return;
    }
    if let Some(p) = plugin_path() {
        let _ = std::fs::write(p, PLUGIN_RBXMX);
    }
    install_icon();
}

// ------------------------------------------------------------------ Open Cloud
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadRequest {
    api_key: String,
    asset_type: String,
    display_name: String,
    description: String,
    creator_type: String,
    creator_id: String,
    file_name: String,
    mime: String,
    base64: String,
}

/// Uploads a file with the user's own Open Cloud key and waits for the asset id.
#[tauri::command]
pub async fn roblox_upload_asset(req: UploadRequest) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || upload_blocking(req)).await.map_err(|e| e.to_string())?
}

fn upload_blocking(req: UploadRequest) -> Result<Value, String> {
    let data = base64::engine::general_purpose::STANDARD.decode(req.base64.as_bytes()).map_err(|e| e.to_string())?;
    let creator = if req.creator_type == "group" { json!({ "groupId": req.creator_id }) } else { json!({ "userId": req.creator_id }) };
    let meta = json!({
        "assetType": req.asset_type,
        "displayName": req.display_name,
        "description": req.description,
        "creationContext": { "creator": creator },
    });
    let boundary = format!("----creatorz{}", uuid::Uuid::new_v4().simple());
    let mut body: Vec<u8> = Vec::with_capacity(data.len() + 1024);
    body.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"request\"\r\nContent-Type: application/json\r\n\r\n{meta}\r\n").as_bytes());
    let safe_name = req.file_name.replace(['"', '\r', '\n'], "_");
    body.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"fileContent\"; filename=\"{safe_name}\"\r\nContent-Type: {}\r\n\r\n", req.mime).as_bytes());
    body.extend_from_slice(&data);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let resp = ureq::post("https://apis.roblox.com/assets/v1/assets")
        .set("x-api-key", &req.api_key)
        .set("Content-Type", &format!("multipart/form-data; boundary={boundary}"))
        .timeout(Duration::from_secs(180))
        .send_bytes(&body);
    let op: Value = match resp {
        Ok(r) => r.into_json().map_err(|e| e.to_string())?,
        Err(ureq::Error::Status(code, r)) => {
            let text = r.into_string().unwrap_or_default();
            return Err(format!("Roblox answered {code}: {}", text.chars().take(400).collect::<String>()));
        }
        Err(e) => return Err(e.to_string()),
    };
    let path = op.get("path").and_then(Value::as_str).ok_or("Roblox did not return an operation.")?.to_string();
    for _ in 0..40 {
        thread::sleep(Duration::from_millis(1500));
        let r = ureq::get(&format!("https://apis.roblox.com/assets/v1/{path}")).set("x-api-key", &req.api_key).timeout(Duration::from_secs(30)).call();
        let status: Value = match r {
            Ok(r) => r.into_json().map_err(|e| e.to_string())?,
            Err(ureq::Error::Status(code, r)) => {
                let text = r.into_string().unwrap_or_default();
                return Err(format!("Roblox answered {code}: {}", text.chars().take(400).collect::<String>()));
            }
            Err(e) => return Err(e.to_string()),
        };
        if status.get("done").and_then(Value::as_bool) == Some(true) {
            if let Some(err) = status.get("error") {
                return Err(format!("Roblox refused the asset: {err}"));
            }
            let asset_id = status.pointer("/response/assetId").and_then(Value::as_str).unwrap_or_default().to_string();
            return Ok(json!({ "assetId": asset_id }));
        }
    }
    Err("Roblox is still processing the asset. Check Creator Hub in a minute.".into())
}

/// What is on screen in Studio, so the agent can check its work with its own eyes.
#[tauri::command]
pub async fn studio_capture_window() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(capture_studio).await.map_err(|e| e.to_string())?
}

fn is_studio(w: &xcap::Window) -> bool {
    let app = w.app_name().unwrap_or_default().to_lowercase();
    let title = w.title().unwrap_or_default();
    (app.contains("robloxstudio") || title.contains("Roblox Studio")) && w.width().unwrap_or(0) > 200
}

/// The main Studio window. `Err(true)` when it is only minimized.
fn find_studio() -> Result<xcap::Window, bool> {
    let windows: Vec<_> = xcap::Window::all().map_err(|_| false)?.into_iter().filter(is_studio).collect();
    let open = windows.iter().position(|w| !w.is_minimized().unwrap_or(true));
    match open {
        Some(i) => Ok(windows.into_iter().nth(i).unwrap()),
        None => Err(!windows.is_empty()),
    }
}

fn capture_studio() -> Result<Value, String> {
    let window = find_studio().map_err(|minimized| {
        if minimized { "Roblox Studio is minimized. Restore its window first." } else { "Roblox Studio is not open." }.to_string()
    })?;
    let image = window.capture_image().map_err(|e| e.to_string())?;
    let image = scaled(image, MAX_WINDOW_WIDTH);
    let (w, h) = (image.width(), image.height());
    let mut png = Vec::new();
    image::DynamicImage::ImageRgba8(image).write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(json!({ "base64": base64::engine::general_purpose::STANDARD.encode(png), "width": w, "height": h }))
}

// ------------------------------------------------------------------ live view
/// Bumped by every start and stop: a stream runs only while it holds the current number.
static LIVE: AtomicU64 = AtomicU64::new(0);

fn scaled(image: image::RgbaImage, max_width: u32) -> image::RgbaImage {
    if image.width() <= max_width {
        return image;
    }
    let height = (image.height() * max_width / image.width()).max(1);
    image::imageops::resize(&image, max_width, height, image::imageops::FilterType::Triangle)
}

fn jpeg(image: image::RgbaImage, max_width: u32, quality: u8) -> Option<Vec<u8>> {
    let rgb = image::DynamicImage::ImageRgba8(scaled(image, max_width)).to_rgb8();
    let mut out = Vec::with_capacity(160 * 1024);
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality).encode_image(&rgb).ok()?;
    Some(out)
}

/// Streams the Studio window to the page as JPEG frames, until `studio_live_stop`, a newer stream,
/// or the page going away. State changes arrive as JSON: closed, minimized, live.
#[tauri::command]
pub fn studio_live_start(frames: tauri::ipc::Channel, fps: Option<f64>, width: Option<u32>) {
    let id = LIVE.fetch_add(1, Ordering::SeqCst) + 1;
    let interval = Duration::from_secs_f64(1.0 / fps.unwrap_or(8.0).clamp(1.0, 20.0));
    let max_width = width.unwrap_or(1280).clamp(320, 1920);
    thread::spawn(move || {
        let status = |state: &str| frames.send(tauri::ipc::InvokeResponseBody::Json(json!({ "status": state }).to_string())).is_ok();
        let mut window: Option<xcap::Window> = None;
        let mut last = String::new();
        while LIVE.load(Ordering::SeqCst) == id {
            let started = Instant::now();
            if window.is_none() {
                match find_studio() {
                    Ok(w) => window = Some(w),
                    Err(minimized) => {
                        let state = if minimized { "minimized" } else { "closed" };
                        if last != state && !status(state) {
                            return;
                        }
                        last = state.into();
                        thread::sleep(Duration::from_millis(800));
                        continue;
                    }
                }
            }
            let w = window.as_ref().unwrap();
            if w.is_minimized().unwrap_or(true) {
                window = None;
                continue;
            }
            match w.capture_image().ok().and_then(|img| jpeg(img, max_width, 74)) {
                Some(bytes) => {
                    if last != "live" && !status("live") {
                        return;
                    }
                    last = "live".into();
                    if frames.send(tauri::ipc::InvokeResponseBody::Raw(bytes)).is_err() {
                        return;
                    }
                }
                // the window closed or changed: look for it again
                None => window = None,
            }
            thread::sleep(interval.saturating_sub(started.elapsed()));
        }
    });
}

#[tauri::command]
pub fn studio_live_stop() {
    LIVE.fetch_add(1, Ordering::SeqCst);
}

/// Used by the setup hook.
pub fn manage(app: &AppHandle, data_dir: &std::path::Path) {
    let link = start(app.clone());
    {
        let mut s = link.state.lock().unwrap();
        let path = data_dir.join("studio_link.json");
        if let Some(saved) = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            s.token = saved.get("token").and_then(Value::as_str).map(str::to_string);
            s.place = saved.get("place").and_then(Value::as_str).map(str::to_string);
        }
        s.store = Some(path);
    }
    app.manage(link);
    thread::spawn(refresh_install);
}

// ------------------------------------------------------------------ Open Cloud account
/// One call to the Roblox Open Cloud API with the user's own key. The app is a thin,
/// locked-down transport: the host is fixed, the path cannot leave apis.roblox.com, and
/// and the scope of the user's own key is the permission boundary.
#[derive(Deserialize)]
pub struct CloudRequest {
    pub api_key: String,
    pub method: String,
    /// Path on apis.roblox.com, starting with a slash, e.g. `/cloud/v2/universes/123`.
    pub path: String,
    #[serde(default)]
    pub body: Option<Value>,
    /// Local file to send as multipart/form-data, for place publishing.
    #[serde(default)]
    pub file_path: Option<String>,
    #[serde(default)]
    pub file_field: Option<String>,
    #[serde(default)]
    pub file_name: Option<String>,
    #[serde(default)]
    pub mime: Option<String>,
}

const CLOUD_MAX_FILE: u64 = 64 * 1024 * 1024;
const CLOUD_MAX_BODY: u64 = 8 * 1024 * 1024;

#[tauri::command]
pub async fn roblox_cloud_request(req: CloudRequest) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || cloud_request_blocking(req)).await.map_err(|e| e.to_string())?
}

fn cloud_request_blocking(req: CloudRequest) -> Result<Value, String> {
    let method = req.method.trim().to_uppercase();
    if !matches!(method.as_str(), "GET" | "POST" | "PATCH" | "PUT" | "DELETE") {
        return Err(format!("Unsupported method {method}. Use GET, POST, PATCH, PUT or DELETE."));
    }
    let path = req.path.trim();
    if !path.starts_with('/') || path.len() > 512 || path.contains("..") || path.split('/').any(|s| s.contains([' ', '\n', '\r', '@', '\\'])) {
        return Err("Invalid Open Cloud path: it must start with / and stay on apis.roblox.com.".into());
    }
    if req.api_key.trim().is_empty() {
        return Err("No Open Cloud key. The user adds one in Roblox Studio → Open Cloud API key.".into());
    }
    let url = format!("https://apis.roblox.com{path}");
    let agent = ureq::AgentBuilder::new().redirects(0).build();
    let mut request = match method.as_str() {
        "GET" => agent.get(&url),
        "DELETE" => agent.delete(&url),
        "PATCH" => agent.request("PATCH", &url),
        "PUT" => agent.request("PUT", &url),
        _ => agent.post(&url),
    };
    request = request.set("x-api-key", req.api_key.trim()).timeout(Duration::from_secs(120));

    let response = if let Some(file_path) = req.file_path.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
        let meta = std::fs::metadata(file_path).map_err(|e| format!("Cannot read {file_path}: {e}"))?;
        if meta.len() > CLOUD_MAX_FILE {
            return Err(format!("The file is {} MB; the limit is 64 MB.", meta.len() / (1024 * 1024)));
        }
        let data = std::fs::read(file_path).map_err(|e| format!("Cannot read {file_path}: {e}"))?;
        let boundary = format!("----creatorz{}", uuid::Uuid::new_v4().simple());
        let field = req.file_field.as_deref().unwrap_or("file");
        let name = req.file_name.clone().unwrap_or_else(|| std::path::Path::new(file_path).file_name().and_then(|n| n.to_str()).unwrap_or("file.bin").to_string());
        let mime = req.mime.as_deref().unwrap_or("application/octet-stream");
        let mut body: Vec<u8> = Vec::with_capacity(data.len() + 512);
        body.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{}\"\r\nContent-Type: {mime}\r\n\r\n", name.replace(['"', '\r', '\n'], "_")).as_bytes());
        body.extend_from_slice(&data);
        body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
        request
            .set("Content-Type", &format!("multipart/form-data; boundary={boundary}"))
            .timeout(Duration::from_secs(300))
            .send_bytes(&body)
    } else if let Some(body) = req.body.clone() {
        request.set("Content-Type", "application/json").send_string(&body.to_string())
    } else {
        request.call()
    };

    let (status, text) = match response {
        Ok(r) => {
            let status = r.status();
            let text = r.into_string().unwrap_or_default();
            (status, text)
        }
        Err(ureq::Error::Status(code, r)) => (code, r.into_string().unwrap_or_default()),
        Err(e) => return Err(format!("Roblox did not answer: {e}")),
    };
    if text.len() as u64 > CLOUD_MAX_BODY {
        return Err("The response is over 8 MB. Narrow the request (a smaller page size).".into());
    }
    let body = serde_json::from_str::<Value>(&text).unwrap_or_else(|_| Value::String(text.chars().take(20_000).collect()));
    Ok(json!({ "status": status, "ok": (200..300).contains(&status), "body": body }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn get(url: &str) -> (u16, Value) {
        match ureq::get(url).call() {
            Ok(r) => (r.status(), r.into_json().unwrap_or(Value::Null)),
            Err(ureq::Error::Status(c, r)) => (c, r.into_json().unwrap_or(Value::Null)),
            Err(e) => panic!("{e}"),
        }
    }

    fn post(url: &str, body: Value) -> (u16, Value) {
        match ureq::post(url).send_json(body) {
            Ok(r) => (r.status(), r.into_json().unwrap_or(Value::Null)),
            Err(ureq::Error::Status(c, r)) => (c, r.into_json().unwrap_or(Value::Null)),
            Err(e) => panic!("{e}"),
        }
    }

    /// Plays the plugin's side of a whole session against the real server.
    #[test]
    fn pair_receive_report_disconnect() {
        let app = tauri::test::mock_app();
        let link = start(app.handle().clone());
        let port = *link.port.lock().unwrap();
        assert_ne!(port, 0, "no free port");
        let base = format!("http://127.0.0.1:{port}");

        link.state.lock().unwrap().code = Some(("ABC234".into(), Instant::now()));

        assert_eq!(get(&format!("{base}/studio/info")).1["app"], "creatorz");
        assert_eq!(post(&format!("{base}/studio/pair"), json!({ "code": "ZZZZZZ", "place": "Baseplate" })).0, 403);
        assert!(!is_connected(&link.state.lock().unwrap()));

        // a typed code is forgiven its case and spaces
        let (status, body) = post(&format!("{base}/studio/pair"), json!({ "code": " abc234 ", "place": "Baseplate" }));
        assert_eq!(status, 200);
        let token = body["token"].as_str().unwrap().to_string();
        assert!(is_connected(&link.state.lock().unwrap()));

        // the code is single use
        assert_eq!(post(&format!("{base}/studio/pair"), json!({ "code": "ABC234" })).0, 403);

        assert_eq!(get(&format!("{base}/studio/ping?token={token}")).0, 200);
        assert_eq!(get(&format!("{base}/studio/ping?token=wrong")).0, 401);

        // a poll waiting on the server wakes up as soon as a job arrives
        let poll_url = format!("{base}/studio/poll?token={token}");
        let waiting = thread::spawn(move || get(&poll_url));
        thread::sleep(Duration::from_millis(200));
        let payload = format!("{{\"ClassName\":\"Model\",\"pad\":\"{}\"}}", "x".repeat(CHUNK_BYTES + 100));
        let sent = Instant::now();
        let id = enqueue(&link, "tree", "Dragon", &payload).unwrap();
        let (status, polled) = waiting.join().unwrap();
        assert_eq!(status, 200);
        assert!(sent.elapsed() < Duration::from_secs(5), "the poll did not wake up");
        let job = &polled["job"];
        assert_eq!(job["id"], id.as_str());
        assert_eq!(job["kind"], "tree");
        assert_eq!(job["chunks"], 2);

        // the payload comes back whole, in order
        let mut joined = String::new();
        for i in 0..2 {
            let (status, chunk) = get(&format!("{base}/studio/chunk?token={token}&id={id}&i={i}"));
            assert_eq!(status, 200);
            joined.push_str(chunk["data"].as_str().unwrap());
        }
        assert_eq!(joined, payload);
        assert_eq!(get(&format!("{base}/studio/chunk?token=wrong&id={id}&i=0")).0, 401);

        assert_eq!(post(&format!("{base}/studio/result"), json!({ "token": token, "id": id, "ok": true, "message": "Dragon inserted." })).0, 200);
        assert_eq!(get(&format!("{base}/studio/chunk?token={token}&id={id}&i=0")).0, 404, "payload should be freed");

        // the plugin reports changes in the place
        let events = json!([{ "kind": "tree", "paths": ["Workspace"] }]);
        assert_eq!(post(&format!("{base}/studio/event"), json!({ "token": token, "events": events })).0, 200);
        assert_eq!(post(&format!("{base}/studio/event"), json!({ "token": "wrong", "events": events })).0, 401);

        assert_eq!(post(&format!("{base}/studio/bye"), json!({ "token": token })).0, 200);
        assert!(!is_connected(&link.state.lock().unwrap()));
        assert_eq!(get(&format!("{base}/studio/ping?token={token}")).0, 401);
        assert!(enqueue(&link, "tree", "Dragon", "{}").is_err());
    }

    /// The live view's work per frame, on the biggest window open. Run with --ignored on a desktop.
    #[test]
    #[ignore]
    fn live_frame_speed() {
        let window = xcap::Window::all()
            .unwrap()
            .into_iter()
            .filter(|w| !w.is_minimized().unwrap_or(true))
            .max_by_key(|w| w.width().unwrap_or(0) * w.height().unwrap_or(0))
            .expect("no window");
        for _ in 0..3 {
            let t = Instant::now();
            let image = window.capture_image().unwrap();
            let captured = t.elapsed();
            let (w, h) = (image.width(), image.height());
            let small = scaled(image.clone(), 1280);
            let resized = t.elapsed();
            let bytes = jpeg(image, 1280, 74).unwrap();
            println!("{w}x{h} -> {}x{}: captured {captured:?}, resize alone {:?}, whole encode {:?}, {} KB", small.width(), small.height(), resized - captured, t.elapsed() - resized, bytes.len() / 1024);
            assert_eq!(&bytes[..2], &[0xFF, 0xD8], "not a JPEG");
        }
    }

    #[test]
    fn codes_are_readable() {
        for _ in 0..200 {
            let c = new_code();
            assert_eq!(c.len(), 6);
            assert!(c.bytes().all(|b| CODE_ALPHABET.contains(&b)));
            assert!(!c.contains(['O', '0', 'I', '1']));
        }
    }
}
