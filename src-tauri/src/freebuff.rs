//! Freebuff account sign-in, using the same auth-code flow as the official CLI
//! (`CodebuffAI/freebuff` → `cli/src/login/login-flow.ts`), and the free-session
//! admission route its chat uses.
//!
//! 1. `POST https://freebuff.com/api/auth/cli/code` with a stable fingerprint id
//!    returns a `loginUrl`, a `fingerprintHash` and an expiry.
//! 2. The browser opens that URL; the user signs in to freebuff.com.
//! 3. `GET https://freebuff.com/api/auth/cli/status?...` returns `{ user }` once
//!    the browser half is done. `user.authToken` is the account bearer token —
//!    no API key and no paid plan involved.
//! 4. API calls go to `https://www.codebuff.com/api/v1` with that bearer token.
//!
//! The token is returned to the app, which stores it in its local settings like
//! every other provider key. Nothing is sent anywhere else.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::State;
use tauri_plugin_opener::OpenerExt;

const LOGIN_BASE: &str = "https://freebuff.com";
const API_BASE: &str = "https://www.codebuff.com";
const API_V1: &str = "https://www.codebuff.com/api/v1";

#[derive(Default)]
pub struct FreebuffState {
    attempt: Mutex<Option<Attempt>>,
}

#[derive(Clone)]
struct Attempt {
    fingerprint_id: String,
    fingerprint_hash: String,
    expires_at: String,
    started: Instant,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginStart {
    login_url: String,
    fingerprint_hash: String,
    expires_at: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CodeResponse {
    login_url: String,
    fingerprint_hash: String,
    expires_at: Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginPoll {
    /// pending | success | expired
    status: String,
    token: Option<String>,
    id: Option<String>,
    name: Option<String>,
    email: Option<String>,
}

fn value_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(30))
        .build()
}

fn body_of(res: Result<ureq::Response, ureq::Error>) -> Result<(u16, String), String> {
    match res {
        Ok(r) => {
            let status = r.status();
            let text = r.into_string().map_err(|e| e.to_string())?;
            Ok((status, text))
        }
        Err(ureq::Error::Status(status, r)) => {
            let text = r.into_string().unwrap_or_default();
            Ok((status, text))
        }
        Err(e) => Err(e.to_string()),
    }
}

fn authed(method: &str, url: &str, token: &str, body: Option<&str>, extra: &[(&str, &str)]) -> Result<(u16, String), String> {
    let mut req = agent()
        .request(method, url)
        .set("Authorization", &format!("Bearer {token}"))
        .set("Accept", "application/json");
    for (k, v) in extra {
        req = req.set(k, v);
    }
    let res = match body {
        Some(b) => req.set("Content-Type", "application/json").send_string(b),
        None => req.call(),
    };
    body_of(res)
}

/// Start a sign-in: ask Freebuff for a CLI auth code, open it in the browser and
/// keep the attempt in memory for the poll.
#[tauri::command]
pub async fn freebuff_login_start(app: tauri::AppHandle, state: State<'_, FreebuffState>) -> Result<LoginStart, String> {
    let fingerprint_id = format!("creatorz-{}", uuid::Uuid::new_v4());
    let id_for_request = fingerprint_id.clone();
    let parsed = tauri::async_runtime::spawn_blocking(move || {
        let payload = json!({ "fingerprintId": id_for_request }).to_string();
        let (status, text) = body_of(
            agent()
                .post(&format!("{LOGIN_BASE}/api/auth/cli/code"))
                .set("Content-Type", "application/json")
                .send_string(&payload),
        )?;
        if !(200..300).contains(&status) {
            return Err(format!("Freebuff sign-in is unavailable ({status}): {}", text.chars().take(300).collect::<String>()));
        }
        serde_json::from_str::<CodeResponse>(&text).map_err(|e| format!("Unexpected sign-in response: {e}"))
    })
    .await
    .map_err(|e| e.to_string())??;

    let start = LoginStart {
        login_url: parsed.login_url.clone(),
        fingerprint_hash: parsed.fingerprint_hash.clone(),
        expires_at: value_string(&parsed.expires_at),
    };
    *state.attempt.lock().map_err(|_| "Sign-in state is unavailable")? = Some(Attempt {
        fingerprint_id,
        fingerprint_hash: parsed.fingerprint_hash,
        expires_at: value_string(&parsed.expires_at),
        started: Instant::now(),
    });
    app.opener()
        .open_url(&start.login_url, None::<&str>)
        .map_err(|e| format!("Could not open the browser: {e}"))?;
    Ok(start)
}

/// One poll of the browser sign-in. The frontend calls it every couple of seconds.
#[tauri::command]
pub async fn freebuff_login_poll(state: State<'_, FreebuffState>) -> Result<LoginPoll, String> {
    let attempt = state
        .attempt
        .lock()
        .map_err(|_| "Sign-in state is unavailable")?
        .clone()
        .ok_or("No Freebuff sign-in is waiting. Start again.")?;
    if attempt.started.elapsed() > Duration::from_secs(600) {
        *state.attempt.lock().map_err(|_| "Sign-in state is unavailable")? = None;
        return Ok(LoginPoll { status: "expired".into(), token: None, id: None, name: None, email: None });
    }
    let attempt_for_request = attempt.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let url = format!(
            "{LOGIN_BASE}/api/auth/cli/status?fingerprintId={}&fingerprintHash={}&expiresAt={}",
            urlencode(&attempt_for_request.fingerprint_id),
            urlencode(&attempt_for_request.fingerprint_hash),
            urlencode(&attempt_for_request.expires_at),
        );
        body_of(agent().get(&url).set("Accept", "application/json").call())
    })
    .await
    .map_err(|e| e.to_string())??;

    let (status, text) = result;
    if status == 401 || status == 404 {
        return Ok(LoginPoll { status: "pending".into(), token: None, id: None, name: None, email: None });
    }
    if !(200..300).contains(&status) {
        return Ok(LoginPoll { status: "pending".into(), token: None, id: None, name: None, email: None });
    }
    let value: Value = serde_json::from_str(&text).map_err(|e| format!("Unexpected sign-in status: {e}"))?;
    let user = value.get("user").cloned().unwrap_or(Value::Null);
    let token = user.get("authToken").and_then(|v| v.as_str()).unwrap_or_default().to_string();
    if token.is_empty() {
        return Ok(LoginPoll { status: "pending".into(), token: None, id: None, name: None, email: None });
    }
    let field = |k: &str| user.get(k).and_then(|v| v.as_str()).map(String::from);
    *state.attempt.lock().map_err(|_| "Sign-in state is unavailable")? = None;
    Ok(LoginPoll {
        status: "success".into(),
        token: Some(token),
        id: field("id"),
        name: field("name"),
        email: field("email"),
    })
}

fn urlencode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// The account behind a token (`/api/v1/me`). This is the sign-in check.
#[tauri::command]
pub async fn freebuff_me(token: String) -> Result<Value, String> {
    if token.trim().is_empty() {
        return Err("Sign in to Freebuff first".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (status, text) = authed("GET", &format!("{API_V1}/me?fields=id,email"), &token, None, &[])?;
        if status == 401 || status == 403 {
            return Err("This Freebuff token was rejected. Sign in again.".into());
        }
        if !(200..300).contains(&status) {
            return Err(format!("Freebuff account check failed ({status}): {}", text.chars().take(300).collect::<String>()));
        }
        let value: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        Ok(value.get("user").cloned().unwrap_or(value))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sign out on Freebuff's side, then the app drops the token. Best effort.
#[tauri::command]
pub async fn freebuff_logout(token: String) -> Result<(), String> {
    if token.trim().is_empty() {
        return Ok(());
    }
    let _ = tauri::async_runtime::spawn_blocking(move || {
        authed(
            "POST",
            &format!("{API_BASE}/api/auth/cli/logout"),
            &token,
            Some("{}"),
            &[("Content-Type", "application/json")],
        )
    })
    .await;
    Ok(())
}

/// Admit one free session for a model (same route the CLI calls). The returned
/// `instanceId` is what the completions request carries as
/// `codebuff_metadata.freebuff_instance_id`.
#[tauri::command]
pub async fn freebuff_session(token: String, model: String) -> Result<Value, String> {
    if token.trim().is_empty() {
        return Err("Sign in to Freebuff first".into());
    }
    let instance = format!("cli:{}", uuid::Uuid::new_v4());
    let instance_for_request = instance.clone();
    let instance_for_body = instance.clone();
    let attempt = uuid::Uuid::new_v4().to_string();
    let attempt_for_request = attempt.clone();
    let model = model.trim().to_string();
    let token_for_request = token.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let (status, text) = authed(
            "POST",
            &format!("{API_V1}/freebuff/session/admission"),
            &token_for_request,
            None,
            &[
                ("x-freebuff-model", &model),
                ("x-freebuff-instance-id", &instance_for_request),
                ("x-freebuff-wallet-spend-limit", "session"),
                ("x-freebuff-multi-session", "1"),
                ("x-freebuff-purchase-continuity", "1"),
                ("x-freebuff-desktop-attempt", &attempt_for_request),
            ],
        )?;
        Ok::<(u16, String), String>((status, text))
    })
    .await
    .map_err(|e| e.to_string())??;

    let (status, text) = result;
    if status == 401 || status == 403 {
        return Err("Freebuff refused this session. Sign in again with a free account.".into());
    }
    if !(200..300).contains(&status) {
        return Err(format!("Freebuff could not start a session ({status}): {}", text.chars().take(400).collect::<String>()));
    }
    let value: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let state = value.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if state != "active" {
        let message = value
            .get("message")
            .and_then(|v| v.as_str())
            .or_else(|| value.get("error").and_then(|v| v.as_str()))
            .unwrap_or("This model is not available right now.");
        return Err(format!("Freebuff session: {message}"));
    }
    // Keep the claim id: the app ends the session with it.
    let mut out = value.clone();
    if let Some(obj) = out.as_object_mut() {
        // The CLI sends its own claim id; the server normally echoes it as
        // instanceId. Keep it as a fallback so the chat metadata is never empty.
        if obj.get("instanceId").and_then(|v| v.as_str()).unwrap_or_default().is_empty() {
            obj.insert("instanceId".into(), json!(instance_for_body));
        }
        obj.insert("claimId".into(), json!(instance));
        obj.insert("attemptId".into(), json!(attempt));
    }
    Ok(out)
}

/// Release a session slot. Called when the user disconnects or switches model.
#[tauri::command]
pub async fn freebuff_session_end(token: String, instance_id: String) -> Result<(), String> {
    if token.trim().is_empty() || instance_id.trim().is_empty() {
        return Ok(());
    }
    let _ = tauri::async_runtime::spawn_blocking(move || {
        authed(
            "DELETE",
            &format!("{API_V1}/freebuff/session"),
            &token,
            None,
            &[("x-freebuff-instance-id", &instance_id), ("x-freebuff-multi-session", "1")],
        )
    })
    .await;
    Ok(())
}
