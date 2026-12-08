//! Discord sign-in.
//!
//! Creatorz runs on the user's machine with no backend, so the OAuth flow is completed against a
//! loopback listener owned by the app:
//! 1. bind 127.0.0.1:53134 and open Discord's authorize page in the system browser
//!    (authorization code grant + PKCE S256, scopes `identify email`);
//! 2. Discord redirects to `http://127.0.0.1:53134/callback?code=...&state=...`;
//! 3. the code is exchanged for a token with the PKCE verifier (no client secret);
//! 4. we read `/users/@me` and return the profile plus the token to the app, which stores it.
//!
//! A desktop binary cannot keep a client secret: anyone can read it. Discord's public-client
//! flow with PKCE is the correct fit, and the Client Secret is never embedded or sent.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

/// Creatorz's Discord application. Users can replace it in Settings → Account.
pub const DEFAULT_CLIENT_ID: &str = "1524777915647000726";
/// Must be registered exactly in the Discord Developer Portal → OAuth2 → Redirects.
pub const REDIRECT_URI: &str = "http://127.0.0.1:53134/callback";

const REDIRECT_PORT: u16 = 53134;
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
<h1>Discord sign-in</h1><p id="s">You can close this tab and return to Creatorz.</p></div>
<script>
const error = new URLSearchParams(location.search).get('error');
if (error) document.getElementById('s').textContent = 'Discord returned: ' + error + '. You can close this tab.';
</script></body></html>"#;

fn reply(stream: &mut TcpStream, code: &str, body: &str, content_type: &str) {
    let head = format!(
        "HTTP/1.1 {code}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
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

/// RFC 7636 verifier (64 unreserved characters) and its S256 challenge.
fn pkce_pair() -> (String, String) {
    let verifier = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    (verifier, challenge)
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

fn exchange_code(client_id: &str, code: &str, verifier: &str) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).build();
    let res = agent
        .post("https://discord.com/api/oauth2/token")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send_form(&[
            ("client_id", client_id),
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", REDIRECT_URI),
            ("code_verifier", verifier),
        ]);
    let value: Value = match res {
        Ok(r) => r.into_json().map_err(|e| format!("Invalid token response from Discord: {e}"))?,
        Err(ureq::Error::Status(status, r)) => {
            let body: String = r.into_string().unwrap_or_default().chars().take(300).collect();
            return Err(format!("Discord refused the token exchange ({status}): {body}"));
        }
        Err(e) => return Err(format!("Discord token exchange failed: {e}")),
    };
    value
        .get("access_token")
        .and_then(Value::as_str)
        .filter(|t| !t.trim().is_empty())
        .map(str::to_string)
        .ok_or_else(|| "Discord did not return an access token.".to_string())
}

fn run_flow(app: &tauri::AppHandle, client_id: &str) -> Result<Value, String> {
    let client_id = client_id.trim();
    let client_id = if client_id.is_empty() { DEFAULT_CLIENT_ID } else { client_id };
    if !client_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("The Discord Client ID must be numeric.".into());
    }
    let listener = TcpListener::bind(("127.0.0.1", REDIRECT_PORT)).map_err(|e| {
        if e.kind() == ErrorKind::AddrInUse {
            format!("Port {REDIRECT_PORT} is already in use. Close the other Creatorz window or app using it, then try again.")
        } else {
            format!("cannot open the loopback port: {e}")
        }
    })?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;

    let (verifier, challenge) = pkce_pair();
    let state = Uuid::new_v4().simple().to_string();
    let url = format!(
        "https://discord.com/oauth2/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&state={}&code_challenge={}&code_challenge_method=S256&prompt=consent",
        urlencode(client_id),
        urlencode("identify email"),
        urlencode(REDIRECT_URI),
        urlencode(&state),
        urlencode(&challenge)
    );
    app.opener().open_url(&url, None::<&str>).map_err(|e| format!("cannot open the browser: {e}"))?;

    let deadline = Instant::now() + FLOW_TIMEOUT;
    let mut code: Option<String> = None;
    let mut denied: Option<String> = None;
    let mut bad_state = false;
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
                        reply(&mut stream, "200 OK", PAGE, "text/html; charset=utf-8");
                    } else if query_param(path, "state").as_deref() != Some(state.as_str()) {
                        bad_state = true;
                        reply(&mut stream, "400 Bad Request", PAGE, "text/html; charset=utf-8");
                    } else {
                        match query_param(path, "code") {
                            Some(c) if !c.trim().is_empty() => {
                                code = Some(c);
                                reply(&mut stream, "200 OK", PAGE, "text/html; charset=utf-8");
                            }
                            _ => reply(&mut stream, "400 Bad Request", PAGE, "text/html; charset=utf-8"),
                        }
                    }
                } else if path.starts_with("/favicon") {
                    reply(&mut stream, "204 No Content", "", "text/plain");
                } else {
                    reply(&mut stream, "404 Not Found", "not found", "text/plain");
                }
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(80)),
            Err(e) => return Err(format!("sign-in listener stopped: {e}")),
        }
        if code.is_some() || denied.is_some() || bad_state {
            break;
        }
    }
    if let Some(err) = denied {
        return Err(format!("Discord sign-in was cancelled ({err})."));
    }
    if bad_state {
        return Err("Discord sign-in failed the security check (state mismatch). Try again.".into());
    }
    let code = code.ok_or("Discord sign-in timed out after 5 minutes.")?;
    let token = exchange_code(client_id, &code, &verifier)?;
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
pub fn discord_logout(client_id: String, token: String) -> Result<(), String> {
    let client_id = client_id.trim();
    let client_id = if client_id.is_empty() { DEFAULT_CLIENT_ID } else { client_id };
    let res = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(10))
        .build()
        .post("https://discord.com/api/v10/oauth2/token/revoke")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send_form(&[
            ("client_id", client_id),
            ("token", &token),
            ("token_type_hint", "access_token"),
        ]);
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
        let url = "http://127.0.0.1:53134/callback";
        let encoded = urlencode(url);
        assert_eq!(encoded, "http%3A%2F%2F127.0.0.1%3A53134%2Fcallback");
        assert_eq!(urldecode(&encoded), url);
        assert_eq!(urldecode("a+b%20c"), "a b c");
    }

    #[test]
    fn reads_query_parameters() {
        assert_eq!(query_param("/callback?code=abc123&state=xyz", "code").as_deref(), Some("abc123"));
        assert_eq!(query_param("/callback?code=abc123&state=xyz", "state").as_deref(), Some("xyz"));
        assert_eq!(query_param("/callback?code=abc123", "state"), None);
    }

    #[test]
    fn pkce_challenge_matches_rfc7636_vector() {
        // RFC 7636, Appendix B.
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
        assert_eq!(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn generates_a_valid_verifier_and_challenge() {
        let (verifier, challenge) = pkce_pair();
        assert!((43..=128).contains(&verifier.len()));
        assert!(verifier.chars().all(|c| c.is_ascii_alphanumeric() || "-._~".contains(c)));
        assert!(!challenge.contains('='));
        assert!(!challenge.contains('+'));
        assert!(!challenge.contains('/'));
    }

    #[test]
    fn redirect_is_loopback_and_matches_the_default_client() {
        assert_eq!(REDIRECT_URI, "http://127.0.0.1:53134/callback");
        assert!(DEFAULT_CLIENT_ID.chars().all(|c| c.is_ascii_digit()));
    }
}
