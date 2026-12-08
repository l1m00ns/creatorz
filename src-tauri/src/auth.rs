//! Discord sign-in.
//!
//! Creatorz runs on the user's machine with no backend, so the OAuth flow is completed against a
//! loopback listener owned by the app:
//! 1. bind 127.0.0.1:0 and open Discord's authorize page in the system browser (implicit grant,
//!    scopes `identify email`);
//! 2. Discord redirects to `http://127.0.0.1:<port>/callback#access_token=...`;
//! 3. the served page posts the fragment to `/token` on the same origin;
//! 4. we read `/users/@me` and return the profile plus the token to the app, which stores it.
//!
//! The token never leaves the machine except for the Discord API call.

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};
use tauri_plugin_opener::OpenerExt;

const FLOW_TIMEOUT: Duration = Duration::from_secs(300);

const PAGE: &str = r#"<!doctype html><html><head><meta charset="utf-8"><title>Creatorz</title>
<style>
:root{color-scheme:dark}
body{margin:0;height:100vh;display:grid;place-items:center;background:#09090b;color:#fafafa;
font:14px/1.5 ui-sans-serif,system-ui,"Segoe UI",sans-serif}
.card{max-width:420px;padding:32px 36px;border:1px solid #26262b;border-radius:16px;background:#111113;text-align:center}
h1{font-size:18px;margin:0 0 6px;font-weight:600}
p{color:#a1a1aa;margin:0;font-size:13px}
.dot{width:34px;height:34px;margin:0 auto 16px;border-radius:10px;background:linear-gradient(135deg,#5865f2,#eb459e)}
</style></head><body><div class="card"><div class="dot"></div>
<h1>Signing you in</h1><p id="s">Reading your Discord profile…</p></div>
<script>
(async () => {
  const s = document.getElementById('s');
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const token = hash.get('access_token');
  const error = query.get('error') || hash.get('error');
  if (error) { s.textContent = 'Discord returned: ' + error + '. You can close this tab.'; return; }
  if (!token) { s.textContent = 'No token in the redirect. You can close this tab.'; return; }
  try {
    const r = await fetch('/token?access_token=' + encodeURIComponent(token), { method: 'POST' });
    s.textContent = r.ok ? 'Done. You can close this tab and return to Creatorz.' : 'Creatorz refused the token. Close this tab and try again.';
  } catch { s.textContent = 'Could not reach Creatorz. Close this tab and try again.'; }
})();
</script></body></html>"#;

fn reply(stream: &mut TcpStream, code: &str, body: &str, content_type: &str) {
    let head = format!(
        "HTTP/1.1 {code}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body.as_bytes());
    let _ = stream.flush();
}

fn query_param(path: &str, name: &str) -> Option<String> {
    let query = path.split_once('?')?.1;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == name {
                return Some(urldecode(v));
            }
        }
    }
    None
}

fn urldecode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(b) => {
                        out.push(b);
                        i += 3;
                    }
                    Err(_) => {
                        out.push(bytes[i]);
                        i += 1;
                    }
                }
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

fn fetch_profile(token: &str) -> Result<Value, String> {
    let res = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(15))
        .build()
        .get("https://discord.com/api/v10/users/@me")
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format!("Discord did not return a profile: {e}"))?;
    let profile: Value = res.into_json().map_err(|e| format!("Invalid profile from Discord: {e}"))?;
    Ok(profile)
}

fn run_flow(app: &tauri::AppHandle, client_id: &str) -> Result<Value, String> {
    let client_id = client_id.trim();
    if client_id.is_empty() {
        return Err("Add your Discord application Client ID in Settings → Account first.".into());
    }
    if !client_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("The Discord Client ID must be numeric.".into());
    }
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("cannot open a local port: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let redirect = format!("http://127.0.0.1:{port}/callback");
    let url = format!(
        "https://discord.com/oauth2/authorize?client_id={client_id}&response_type=token&scope={}&redirect_uri={}&prompt=consent",
        urlencode("identify email"),
        urlencode(&redirect)
    );
    app.opener().open_url(&url, None::<&str>).map_err(|e| format!("cannot open the browser: {e}"))?;

    let deadline = Instant::now() + FLOW_TIMEOUT;
    let mut token: Option<String> = None;
    let mut denied: Option<String> = None;
    while Instant::now() < deadline {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let mut buf = [0u8; 8192];
                let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                let n = stream.read(&mut buf).unwrap_or(0);
                let text = String::from_utf8_lossy(&buf[..n]).to_string();
                let path = text.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("/");
                if path.starts_with("/callback") {
                    if let Some(err) = query_param(path, "error") {
                        denied = Some(err);
                    }
                    reply(&mut stream, "200 OK", PAGE, "text/html; charset=utf-8");
                } else if path.starts_with("/token") {
                    match query_param(path, "access_token") {
                        Some(t) if !t.trim().is_empty() => {
                            token = Some(t);
                            reply(&mut stream, "200 OK", "{\"ok\":true}", "application/json");
                        }
                        _ => reply(&mut stream, "400 Bad Request", "{\"ok\":false}", "application/json"),
                    }
                } else if path.starts_with("/favicon") {
                    reply(&mut stream, "204 No Content", "", "text/plain");
                } else {
                    reply(&mut stream, "404 Not Found", "not found", "text/plain");
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(80)),
            Err(e) => return Err(format!("sign-in listener stopped: {e}")),
        }
        if token.is_some() || denied.is_some() {
            break;
        }
    }
    if let Some(err) = denied {
        return Err(format!("Discord sign-in was cancelled ({err})."));
    }
    let token = token.ok_or("Discord sign-in timed out after 5 minutes.")?;
    let profile = fetch_profile(&token)?;
    Ok(json!({
        "token": token,
        "id": profile.get("id").and_then(Value::as_str),
        "username": profile.get("username").and_then(Value::as_str),
        "globalName": profile.get("global_name").and_then(Value::as_str),
        "email": profile.get("email").and_then(Value::as_str),
        "avatar": profile.get("avatar").and_then(Value::as_str),
        "locale": profile.get("locale").and_then(Value::as_str),
        "verified": profile.get("verified").and_then(Value::as_bool),
    }))
}

#[tauri::command]
pub async fn discord_login(app: tauri::AppHandle, client_id: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run_flow(&app, &client_id))
        .await
        .map_err(|e| format!("sign-in task failed: {e}"))?
}

/// Revoke the token with Discord. Best effort: a network failure must not block signing out locally.
#[tauri::command]
pub fn discord_logout(token: String) -> Result<(), String> {
    let res = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(10))
        .build()
        .post("https://discord.com/api/v10/oauth2/token/revoke")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send_string(&format!("token={}&token_type_hint=access_token", urlencode(&token)));
    if let Err(e) = res {
        return Err(format!("Discord revoke failed (signed out locally anyway): {e}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_and_decodes_redirect_uris() {
        let url = "http://127.0.0.1:41234/callback";
        let encoded = urlencode(url);
        assert_eq!(encoded, "http%3A%2F%2F127.0.0.1%3A41234%2Fcallback");
        assert_eq!(urldecode(&encoded), url);
        assert_eq!(urldecode("a+b%20c"), "a b c");
    }

    #[test]
    fn reads_query_parameters() {
        assert_eq!(query_param("/token?access_token=abc123&x=1", "access_token").as_deref(), Some("abc123"));
        assert_eq!(query_param("/token?x=1", "access_token"), None);
    }
}
