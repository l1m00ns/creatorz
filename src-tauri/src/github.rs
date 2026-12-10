//! GitHub: OAuth device flow (no client secret, right for a desktop app), repo export through the
//! Contents API, and release checks for the updater. Tokens stay on the machine.

use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::Duration;

const UA: &str = "Creatorz-App";
const API: &str = "https://api.github.com";

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(15))
        .timeout(Duration::from_secs(40))
        .build()
}

fn api(token: &str, method: &str, url: &str) -> ureq::Request {
    agent()
        .request(method, url)
        .set("User-Agent", UA)
        .set("Accept", "application/vnd.github+json")
        .set("X-GitHub-Api-Version", "2022-11-28")
        .set("Authorization", &format!("Bearer {token}"))
}

/// Reads a GitHub response, including the error body, which carries the useful message.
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
        Err(e) => Err(format!("GitHub request failed: {e}")),
    }
}

fn error_message(body: &str) -> String {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(str::to_string))
        .unwrap_or_else(|| body.chars().take(300).collect())
}

#[derive(Serialize)]
pub struct DeviceStart {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

/// Step 1 of the device flow: GitHub returns a code the user types on github.com/login/device.
#[tauri::command]
pub async fn github_device_start(client_id: String) -> Result<DeviceStart, String> {
    if client_id.trim().is_empty() {
        return Err("A GitHub OAuth App Client ID is required".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let res = agent()
            .post("https://github.com/login/device/code")
            .set("User-Agent", UA)
            .set("Accept", "application/json")
            .send_form(&[("client_id", client_id.trim()), ("scope", "repo read:user")]);
        let (status, body) = body_of(res)?;
        if status >= 400 {
            return Err(format!("GitHub refused the request: {}", error_message(&body)));
        }
        let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        Ok(DeviceStart {
            device_code: v["device_code"].as_str().unwrap_or_default().to_string(),
            user_code: v["user_code"].as_str().unwrap_or_default().to_string(),
            verification_uri: v["verification_uri"]
                .as_str()
                .unwrap_or("https://github.com/login/device")
                .to_string(),
            expires_in: v["expires_in"].as_u64().unwrap_or(900),
            interval: v["interval"].as_u64().unwrap_or(5),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct DevicePoll {
    /// pending | slow_down | authorized | error
    status: String,
    token: Option<String>,
    error: Option<String>,
}

/// Step 2: poll until the user approves (or the code expires). Never throws for pending states.
#[tauri::command]
pub async fn github_device_poll(client_id: String, device_code: String) -> Result<DevicePoll, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let res = agent()
            .post("https://github.com/login/oauth/access_token")
            .set("User-Agent", UA)
            .set("Accept", "application/json")
            .send_form(&[
                ("client_id", client_id.trim()),
                ("device_code", device_code.as_str()),
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ]);
        let (status, body) = body_of(res)?;
        if status >= 400 {
            return Err(format!("GitHub refused the request: {}", error_message(&body)));
        }
        let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        if let Some(token) = v["access_token"].as_str() {
            return Ok(DevicePoll { status: "authorized".into(), token: Some(token.to_string()), error: None });
        }
        let err = v["error"].as_str().unwrap_or("unknown").to_string();
        let status = match err.as_str() {
            "authorization_pending" => "pending",
            "slow_down" => "slow_down",
            _ => "error",
        };
        Ok(DevicePoll {
            status: status.into(),
            token: None,
            error: if status == "error" { Some(v["error_description"].as_str().unwrap_or(&err).to_string()) } else { None },
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct GitHubUser {
    login: String,
    name: Option<String>,
    avatar_url: Option<String>,
}

#[tauri::command]
pub async fn github_user(token: String) -> Result<GitHubUser, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (status, body) = body_of(api(&token, "GET", &format!("{API}/user")).call())?;
        if status >= 400 {
            return Err(format!("GitHub: {}", error_message(&body)));
        }
        let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        Ok(GitHubUser {
            login: v["login"].as_str().unwrap_or_default().to_string(),
            name: v["name"].as_str().map(str::to_string),
            avatar_url: v["avatar_url"].as_str().map(str::to_string),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct Repo {
    full_name: String,
    private: bool,
    default_branch: String,
    updated_at: Option<String>,
}

#[tauri::command]
pub async fn github_repos(token: String) -> Result<Vec<Repo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (status, body) = body_of(
            api(&token, "GET", &format!("{API}/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator"))
                .call(),
        )?;
        if status >= 400 {
            return Err(format!("GitHub: {}", error_message(&body)));
        }
        let v: Vec<serde_json::Value> = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        Ok(v.into_iter()
            .map(|r| Repo {
                full_name: r["full_name"].as_str().unwrap_or_default().to_string(),
                private: r["private"].as_bool().unwrap_or(false),
                default_branch: r["default_branch"].as_str().unwrap_or("main").to_string(),
                updated_at: r["updated_at"].as_str().map(str::to_string),
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
pub struct PushFile {
    path: String,
    /// UTF-8 text; binary exports are sent as base64 with `encoding = "base64"`.
    content: String,
    #[serde(default)]
    encoding: Option<String>,
}

#[derive(Serialize)]
pub struct PushReport {
    pushed: usize,
    failed: Vec<String>,
    commit_url: Option<String>,
}

fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() < 400
        && !path.starts_with('/')
        && !path.contains("..")
        && !path.contains('\\')
        && path.chars().all(|c| !c.is_control())
}

/// Writes files to a repo through the Contents API: one commit per file, keeping the branch intact.
/// Existing files are updated (their sha is read first), new ones created.
#[tauri::command]
pub async fn github_push_files(
    token: String,
    owner: String,
    repo: String,
    branch: String,
    message: String,
    files: Vec<PushFile>,
) -> Result<PushReport, String> {
    if files.is_empty() {
        return Err("Nothing to push".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let mut pushed = 0usize;
        let mut failed = Vec::new();
        let mut commit_url = None;
        for f in files {
            if !safe_path(&f.path) {
                failed.push(format!("{}: invalid path", f.path));
                continue;
            }
            let encoded = match f.encoding.as_deref() {
                Some("base64") => f.content,
                _ => base64::engine::general_purpose::STANDARD.encode(f.content.as_bytes()),
            };
            let url = format!("{API}/repos/{owner}/{repo}/contents/{}", f.path);
            let (get_status, get_body) = match body_of(
                api(&token, "GET", &format!("{url}?ref={branch}")).call(),
            ) {
                Ok(v) => v,
                Err(e) => {
                    failed.push(format!("{}: {e}", f.path));
                    continue;
                }
            };
            let sha = if get_status == 200 {
                serde_json::from_str::<serde_json::Value>(&get_body)
                    .ok()
                    .and_then(|v| v["sha"].as_str().map(str::to_string))
            } else {
                None
            };
            let mut payload = json!({
                "message": message,
                "content": encoded,
                "branch": branch,
            });
            if let Some(sha) = sha {
                payload["sha"] = json!(sha);
            }
            let (status, body) = match body_of(
                api(&token, "PUT", &url)
                    .set("Content-Type", "application/json")
                    .send_string(&payload.to_string()),
            ) {
                Ok(v) => v,
                Err(e) => {
                    failed.push(format!("{}: {e}", f.path));
                    continue;
                }
            };
            if status >= 400 {
                failed.push(format!("{}: {}", f.path, error_message(&body)));
            } else {
                pushed += 1;
                if commit_url.is_none() {
                    commit_url = serde_json::from_str::<serde_json::Value>(&body)
                        .ok()
                        .and_then(|v| v["commit"]["html_url"].as_str().map(str::to_string));
                }
            }
        }
        Ok(PushReport { pushed, failed, commit_url })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct ReleaseAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

#[derive(Serialize)]
pub struct ReleaseInfo {
    tag: String,
    name: String,
    url: String,
    body: String,
    published_at: Option<String>,
    prerelease: bool,
    assets: Vec<ReleaseAsset>,
}

/// Latest published release of a repo, for the update banner. Public endpoint, no token needed.
#[tauri::command]
pub async fn github_latest_release(owner: String, repo: String) -> Result<ReleaseInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("{API}/repos/{owner}/{repo}/releases/latest");
        let (status, body) = body_of(
            agent()
                .get(&url)
                .set("User-Agent", UA)
                .set("Accept", "application/vnd.github+json")
                .call(),
        )?;
        if status == 404 {
            return Err("No published release yet".into());
        }
        if status >= 400 {
            return Err(format!("GitHub: {}", error_message(&body)));
        }
        let v: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        let assets = v["assets"]
            .as_array()
            .map(|list| {
                list.iter()
                    .filter_map(|a| {
                        Some(ReleaseAsset {
                            name: a["name"].as_str()?.to_string(),
                            browser_download_url: a["browser_download_url"].as_str()?.to_string(),
                            size: a["size"].as_u64().unwrap_or(0),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok(ReleaseInfo {
            tag: v["tag_name"].as_str().unwrap_or_default().to_string(),
            name: v["name"].as_str().unwrap_or("Release").to_string(),
            url: v["html_url"].as_str().unwrap_or_default().to_string(),
            body: v["body"].as_str().unwrap_or_default().to_string(),
            published_at: v["published_at"].as_str().map(str::to_string),
            prerelease: v["prerelease"].as_bool().unwrap_or(false),
            assets,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Downloads a release asset (the MSI or NSIS setup) to a file next to it, streaming with
/// progress events on the `creatorz:update-download` channel. Returns the saved path.
/// The URL is a GitHub release asset (browser_download_url); interrupts leave a partial file
/// the next attempt overwrites.
#[tauri::command]
pub async fn github_download_asset(app: tauri::AppHandle, url: String, file_name: String) -> Result<String, String> {
    use std::io::Write;
    use tauri::{Emitter, Manager};
    let safe_name: String = file_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '_' })
        .collect();
    if safe_name.is_empty() || safe_name == ".." {
        return Err("Invalid asset file name".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("updates");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(&safe_name);
        let res = agent()
            .get(&url)
            .set("User-Agent", UA)
            .set("Accept", "application/octet-stream")
            .call();
        let res = match res {
            Ok(r) => r,
            Err(ureq::Error::Status(status, _)) => return Err(format!("Download failed (HTTP {status})")),
            Err(e) => return Err(format!("Download failed: {e}")),
        };
        let total: u64 = res.header("Content-Length").and_then(|s| s.parse().ok()).unwrap_or(0);
        let mut file = std::fs::File::create(&path).map_err(|e| e.to_string())?;
        let mut buf = [0u8; 64 * 1024];
        let stream = res.into_reader();
        let mut reader = std::io::BufReader::new(stream);
        let mut done: u64 = 0;
        loop {
            use std::io::Read as _;
            let n = reader.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            done += n as u64;
            let _ = app.emit(
                "creatorz:update-download",
                serde_json::json!({"file": safe_name, "downloaded": done, "total": total}),
            );
        }
        file.flush().map_err(|e| e.to_string())?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Launches a downloaded installer (MSI or NSIS setup) and asks the app to quit so the
/// installer can replace the running binary. Only paths inside the app-data updates folder
/// are accepted.
#[tauri::command]
pub async fn github_install_downloaded(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("updates");
    let p = std::path::PathBuf::from(&path);
    let canon_file = p.canonicalize().map_err(|e| format!("Installer not found: {e}"))?;
    let canon_dir = dir.canonicalize().map_err(|e| e.to_string())?;
    if !canon_file.starts_with(&canon_dir) {
        return Err("Refusing to run a file outside the updates folder".into());
    }
    let lower = canon_file.to_string_lossy().to_lowercase();
    if !(lower.ends_with(".msi") || lower.ends_with(".exe")) {
        return Err("Only .msi and setup .exe installers can be launched".into());
    }
    let mut cmd = std::process::Command::new("cmd");
    cmd.args(["/C", "start", "", &format!("\"{}\"", canon_file.to_string_lossy())]);
    cmd.spawn().map_err(|e| format!("Could not launch the installer: {e}"))?;
    // Give the installer a moment to start, then exit so it can replace the binary.
    std::thread::sleep(std::time::Duration::from_millis(600));
    app.exit(0);
    Ok(())
}
