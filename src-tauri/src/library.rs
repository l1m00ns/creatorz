//! Library content: the Lih Folt Vault V2 download, user packs (SFX/audio), notes,
//! Picturz images and the ForgeGUI proxy (locked to forgegui.dev, like the
//! Roblox Open Cloud transport in studio.rs).

use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};

pub const VAULT_URL: &str = "https://github.com/lihfolk-cy/v2-vault/releases/download/v2.5.0/LIH.FOLK.VAULT.V2.FULL.zip";
const VAULT_ZIP_NAME: &str = "LIH.FOLK.VAULT.V2.FULL.zip";

pub struct LibraryState {
    pub vault_cancel: std::sync::Arc<AtomicBool>,
}

impl Default for LibraryState {
    fn default() -> Self { Self { vault_cancel: std::sync::Arc::new(AtomicBool::new(false)) } }
}

fn sub(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let d = crate::storage::data_dir(app)?.join(name);
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

pub fn vault_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "vault")
}

pub fn packs_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "packs")
}

pub fn picturz_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "picturz")
}

/// Directory holding the extracted vault skills, when the vault is installed.
/// The vault zip nests them under `LihFolk Vault V2/skills/<id>/SKILL.md`.
pub fn vault_skills_dir(app: &AppHandle) -> Option<PathBuf> {
    let root = vault_dir(app).ok()?.join("extracted");
    // shallow search: `<root>/<top>/skills` or `<root>/skills`
    let direct = root.join("skills");
    if direct.is_dir() {
        return Some(direct);
    }
    if let Ok(entries) = std::fs::read_dir(&root) {
        for e in entries.flatten() {
            let p = e.path().join("skills");
            if p.is_dir() {
                return Some(p);
            }
        }
    }
    None
}

fn safe_rel_name(name: &str) -> String {
    name.chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
        .collect::<String>()
        .trim()
        .to_string()
}

/// Extract a zip into `dest` with a zip-slip guard: every entry must stay inside dest.
fn extract_zip(zip_path: &Path, dest: &Path) -> Result<(u64, u64), String> {
    std::fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    let file = std::fs::File::open(zip_path).map_err(|e| format!("cannot open {}: {e}", zip_path.display()))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("invalid zip: {e}"))?;
    let dest_canon = dest.canonicalize().map_err(|e| e.to_string())?;
    let mut files: u64 = 0;
    let mut bytes: u64 = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue; // zip-slip attempt or absolute path: skip, never write outside
        };
        if rel.components().any(|c| matches!(c, Component::ParentDir)) {
            continue;
        }
        let out = dest.join(&rel);
        if entry.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let canon_parent = parent_or_dest(&out, &dest_canon);
        if !canon_parent.starts_with(&dest_canon) {
            continue;
        }
        let mut f = std::fs::File::create(&out).map_err(|e| format!("{}: {e}", out.display()))?;
        let n = std::io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
        files += 1;
        bytes += n;
    }
    Ok((files, bytes))
}

fn parent_or_dest(path: &Path, dest: &Path) -> PathBuf {
    if let Some(parent) = path.parent() {
        if let Ok(c) = parent.canonicalize() {
            return c;
        }
    }
    dest.to_path_buf()
}

fn parse_frontmatter(text: &str) -> (Option<String>, Option<String>) {
    let mut name = None;
    let mut desc = None;
    let mut in_fm = false;
    for (i, line) in text.lines().enumerate() {
        if i == 0 && line.trim() == "---" {
            in_fm = true;
            continue;
        }
        if in_fm && line.trim() == "---" {
            break;
        }
        if in_fm {
            if let Some(v) = line.strip_prefix("name:") {
                name = Some(v.trim().trim_matches('"').to_string());
            } else if let Some(v) = line.strip_prefix("description:") {
                desc = Some(v.trim().trim_matches('"').chars().take(300).collect());
            }
        }
        if i > 40 {
            break;
        }
    }
    (name, desc)
}

fn scan_skills(skills_root: &Path) -> Vec<Value> {
    let mut out = vec![];
    let Ok(entries) = std::fs::read_dir(skills_root) else { return out };
    let mut dirs: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    dirs.sort();
    for d in dirs {
        let id = d.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let skill_md = d.join("SKILL.md");
        let (name, description) = if skill_md.exists() {
            let text = std::fs::read_to_string(&skill_md).unwrap_or_default();
            parse_frontmatter(&text)
        } else {
            (None, None)
        };
        out.push(json!({
            "id": id,
            "name": name.unwrap_or_else(|| id.clone()),
            "description": description.unwrap_or_default(),
        }));
    }
    out
}

fn has_vault_content(root: &Path) -> bool {
    // extracted vault present when the skills dir exists and has at least one skill folder
    root.join("skills").is_dir() || std::fs::read_dir(root).map(|mut it| it.any(|e| e.is_ok_and(|e| e.path().join("skills").is_dir()))).unwrap_or(false)
}

// ------------------------------------------------------------------ vault

#[tauri::command]
pub async fn vault_info(app: AppHandle) -> Result<Value, String> {
    let dir = vault_dir(&app)?;
    let zip_path = dir.join(VAULT_ZIP_NAME);
    let downloaded = zip_path.metadata().map(|m| m.len()).unwrap_or(0);
    let extracted_root = dir.join("extracted");
    let installed = extracted_root.exists() && has_vault_content(&extracted_root);
    let skills = if installed {
        vault_skills_dir(&app).map(|p| scan_skills(&p)).unwrap_or_default()
    } else {
        vec![]
    };
    // Remote size: HEAD through the redirect chain (ureq follows GET redirects; use a HEAD via request)
    let remote: Result<Value, String> = tauri::async_runtime::spawn_blocking(|| {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(15))
            .timeout(Duration::from_secs(30))
            .build();
        // GitHub release redirects to a signed URL; follow it.
        let res = agent.request("HEAD", VAULT_URL).call();
        match res {
            Ok(r) => {
                let len = r.header("content-length").and_then(|v| v.trim().parse::<u64>().ok());
                Ok(json!({ "size": len }))
            }
            Err(ureq::Error::Status(_, r)) => {
                let len = r.header("content-length").and_then(|v| v.trim().parse::<u64>().ok());
                Ok(json!({ "size": len }))
            }
            Err(e) => Err(format!("remote check failed: {e}")),
        }
    })
    .await
    .map_err(|e| e.to_string())?;
    let remote_size = remote.ok().and_then(|v| v.get("size").and_then(|s| s.as_u64()));
    Ok(json!({
        "url": VAULT_URL,
        "remoteSize": remote_size,
        "downloadedBytes": downloaded,
        "installed": installed,
        "skills": skills,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultDownloadReq {
    #[serde(default)]
    pub resume: bool,
}

#[tauri::command]
pub async fn vault_download(
    app: AppHandle,
    state: State<'_, LibraryState>,
    on_progress: Channel<Value>,
    req: Option<VaultDownloadReq>,
) -> Result<Value, String> {
    let dir = vault_dir(&app)?;
    let zip_path = dir.join(VAULT_ZIP_NAME);
    let resume = req.map(|r| r.resume).unwrap_or(true);
    state.vault_cancel.store(false, Ordering::SeqCst);
    let cancel_flag: std::sync::Arc<AtomicBool> = state.vault_cancel.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(20))
            .timeout(Duration::from_secs(3600))
            .build();
        let existing = if resume { zip_path.metadata().map(|m| m.len()).unwrap_or(0) } else { 0 };
        let mut request = agent.get(VAULT_URL);
        if existing > 0 {
            request = request.set("Range", &format!("bytes={existing}-"));
        }
        let res = request.call().map_err(|e| format!("download failed: {e}"))?;
        let status = res.status();
        let total_header = res.header("content-length").and_then(|v| v.trim().parse::<u64>().ok());
        let (mut out, mut downloaded) = if status == 206 && existing > 0 {
            let f = std::fs::OpenOptions::new().append(true).open(&zip_path).map_err(|e| e.to_string())?;
            (f, existing)
        } else {
            (std::fs::File::create(&zip_path).map_err(|e| e.to_string())?, 0u64)
        };
        let total = total_header.map(|t| if status == 206 { downloaded + t } else { t }).unwrap_or(downloaded);
        let _ = on_progress.send(json!({ "phase": "download", "downloaded": downloaded, "total": total }));
        let mut reader = res.into_reader();
        let mut buf = [0u8; 262_144];
        let mut last_send = std::time::Instant::now();
        let mut window_bytes: u64 = 0;
        let mut window_start = std::time::Instant::now();
        loop {
            if cancel_flag.load(Ordering::SeqCst) {
                return Err("cancelled".into());
            }
            let n = reader.read(&mut buf).map_err(|e| format!("download read failed: {e}"))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            downloaded += n as u64;
            window_bytes += n as u64;
            if last_send.elapsed() >= Duration::from_millis(250) {
                let elapsed = window_start.elapsed().as_secs_f64().max(0.001);
                let speed = window_bytes as f64 / elapsed;
                let eta = if speed > 0.0 && total > downloaded { Some(((total - downloaded) as f64 / speed).round() as u64) } else { None };
                let _ = on_progress.send(json!({
                    "phase": "download",
                    "downloaded": downloaded,
                    "total": total,
                    "speedBps": speed.round() as u64,
                    "etaSecs": eta,
                }));
                last_send = std::time::Instant::now();
                window_bytes = 0;
                window_start = std::time::Instant::now();
            }
        }
        out.flush().ok();
        let _ = on_progress.send(json!({ "phase": "download", "downloaded": downloaded, "total": total, "done": true }));
        let _ = on_progress.send(json!({ "phase": "extract", "downloaded": downloaded, "total": total }));
        let dest = dir.join("extracted");
        if dest.exists() {
            let _ = std::fs::remove_dir_all(&dest);
        }
        let (files, bytes) = extract_zip(&zip_path, &dest)?;
        let _ = on_progress.send(json!({ "phase": "done", "downloaded": downloaded, "total": total, "files": files, "bytes": bytes }));
        Ok(json!({ "downloaded": downloaded, "total": total, "files": files, "bytes": bytes }))
    })
    .await
    .map_err(|e| e.to_string())?;
    result
}

#[tauri::command]
pub fn vault_cancel(state: State<'_, LibraryState>) -> Result<(), String> {
    state.vault_cancel.store(true, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub async fn vault_extract(app: AppHandle) -> Result<Value, String> {
    let dir = vault_dir(&app)?;
    let zip_path = dir.join(VAULT_ZIP_NAME);
    if !zip_path.exists() {
        return Err("The vault zip is not downloaded yet.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dest = dir.join("extracted");
        if dest.exists() {
            let _ = std::fs::remove_dir_all(&dest);
        }
        let (files, bytes) = extract_zip(&zip_path, &dest)?;
        Ok(json!({ "files": files, "bytes": bytes }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn vault_skills(app: AppHandle) -> Result<Vec<Value>, String> {
    Ok(vault_skills_dir(&app).map(|p| scan_skills(&p)).unwrap_or_default())
}

#[tauri::command]
pub fn vault_remove(app: AppHandle) -> Result<(), String> {
    let dir = vault_dir(&app)?;
    let _ = std::fs::remove_dir_all(dir.join("extracted"));
    let _ = std::fs::remove_file(dir.join(VAULT_ZIP_NAME));
    Ok(())
}

// ------------------------------------------------------------------ packs

fn audio_files(root: &Path) -> Vec<String> {
    let mut out = vec![];
    fn walk(p: &Path, base: &Path, out: &mut Vec<String>) {
        let Ok(entries) = std::fs::read_dir(p) else { return };
        for e in entries.flatten() {
            let path = e.path();
            if path.is_dir() {
                walk(&path, base, out);
            } else if let Some(ext) = path.extension().and_then(|x| x.to_str()) {
                let l = ext.to_lowercase();
                if matches!(l.as_str(), "mp3" | "wav" | "ogg" | "oga" | "flac" | "m4a" | "aac") {
                    if let Ok(rel) = path.strip_prefix(base) {
                        out.push(rel.to_string_lossy().replace('\\', "/"));
                    }
                }
            }
        }
    }
    walk(root, root, &mut out);
    out.sort();
    out
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackImportReq {
    pub name: String,
    pub zip_path: String,
}

#[tauri::command]
pub async fn pack_import(app: AppHandle, req: PackImportReq) -> Result<Value, String> {
    let base = packs_dir(&app)?;
    let name = {
        let n = safe_rel_name(&req.name);
        let n = if n.is_empty() { "pack".to_string() } else { n };
        n.chars().take(80).collect::<String>()
    };
    let zip_path = PathBuf::from(&req.zip_path);
    if !zip_path.exists() {
        return Err(format!("pack file not found: {}", zip_path.display()));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dest = base.join(&name);
        if dest.exists() {
            let _ = std::fs::remove_dir_all(&dest);
        }
        let (files, bytes) = extract_zip(&zip_path, &dest)?;
        let audio = audio_files(&dest);
        let manifest = json!({ "name": name, "files": files, "bytes": bytes, "audio": audio, "importedAt": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) });
        let _ = std::fs::write(dest.join(".creatorz-pack.json"), serde_json::to_vec_pretty(&manifest).unwrap_or_default());
        Ok(manifest)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn packs_list(app: AppHandle) -> Result<Vec<Value>, String> {
    let base = packs_dir(&app)?;
    let mut out = vec![];
    let Ok(entries) = std::fs::read_dir(&base) else { return Ok(out) };
    let mut dirs: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
    dirs.sort();
    for d in dirs {
        let manifest_path = d.join(".creatorz-pack.json");
        if let Ok(raw) = std::fs::read_to_string(&manifest_path) {
            if let Ok(mut v) = serde_json::from_str::<Value>(&raw) {
                if v.get("audio").is_none() {
                    v["audio"] = json!(audio_files(&d));
                }
                out.push(v);
                continue;
            }
        }
        let name = d.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        out.push(json!({ "name": name, "files": 0, "bytes": 0, "audio": audio_files(&d) }));
    }
    Ok(out)
}

#[tauri::command]
pub fn pack_delete(app: AppHandle, name: String) -> Result<(), String> {
    let n = safe_rel_name(&name);
    let dir = packs_dir(&app)?.join(&n);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn pack_audio_path(app: AppHandle, pack: String, file: String) -> Result<String, String> {
    let root = packs_dir(&app)?.join(safe_rel_name(&pack));
    let rel = PathBuf::from(file.replace('\\', "/"));
    if rel.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("invalid path".into());
    }
    let p = root.join(rel);
    if !p.exists() {
        return Err("audio file not found in pack".into());
    }
    Ok(p.to_string_lossy().to_string())
}

// ------------------------------------------------------------------ notes

fn notes_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(sub(app, "notes")?.join("notes.json"))
}

#[tauri::command]
pub fn notes_list(app: AppHandle) -> Result<Vec<Value>, String> {
    let p = notes_file(&app)?;
    if !p.exists() {
        return Ok(vec![]);
    }
    let raw = std::fs::read_to_string(&p).map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(&raw).unwrap_or(json!([]));
    Ok(v.as_array().cloned().unwrap_or_default())
}

#[tauri::command]
pub fn notes_save(app: AppHandle, notes: Vec<Value>) -> Result<(), String> {
    let p = notes_file(&app)?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(&notes).unwrap_or_default()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

// ------------------------------------------------------------------ Picturz storage

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PicturzSaveReq {
    pub name: String,
    pub base64: String,
    /// Real file format/extension ("png", "jpg", "mp3", "glb"...). Picturz 3.0.2
    /// stores ForgeGUI audio/model/video with their true extension, never ".png".
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub meta: Option<Value>,
}

#[tauri::command]
pub fn picturz_save(app: AppHandle, req: PicturzSaveReq) -> Result<Value, String> {
    use base64::Engine;
    let dir = picturz_dir(&app)?;
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let base_name = format!("{}-{stamp}", safe_rel_name(&req.name).replace(' ', "-"));
    let base_name = base_name.chars().take(100).collect::<String>();
    let fmt = req.format.as_deref().map(|f| f.trim().trim_start_matches('.').to_lowercase()).filter(|f| !f.is_empty() && f.chars().all(|c| c.is_ascii_alphanumeric()) && f.len() <= 8).unwrap_or_else(|| "png".to_string());
    let png_name = format!("{base_name}.{fmt}");
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(req.base64.as_bytes())
        .map_err(|e| format!("invalid image data: {e}"))?;
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("image is larger than 32 MB".into());
    }
    let path = dir.join(&png_name);
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    let meta = req.meta.unwrap_or(json!({}));
    let record = json!({
        "id": base_name,
        "name": req.name,
        "file": png_name,
        "path": path.to_string_lossy(),
        "bytes": bytes.len(),
        "at": stamp as u64,
        "format": fmt,
        "meta": meta,
    });
    let meta_path = dir.join(format!("{base_name}.json"));
    let _ = std::fs::write(&meta_path, serde_json::to_vec_pretty(&record).unwrap_or_default());
    Ok(record)
}

#[tauri::command]
pub fn picturz_list(app: AppHandle) -> Result<Vec<Value>, String> {
    let dir = picturz_dir(&app)?;
    let mut out = vec![];
    let Ok(entries) = std::fs::read_dir(&dir) else { return Ok(out) };
    for e in entries.flatten() {
        let p = e.path();
        if p.extension().map(|x| x == "json").unwrap_or(false) {
            if let Ok(raw) = std::fs::read_to_string(&p) {
                if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                    out.push(v);
                }
            }
        }
    }
    out.sort_by(|a, b| b.get("at").and_then(|v| v.as_u64()).unwrap_or(0).cmp(&a.get("at").and_then(|v| v.as_u64()).unwrap_or(0)));
    Ok(out)
}

#[tauri::command]
pub fn picturz_delete(app: AppHandle, id: String) -> Result<(), String> {
    let safe: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.').collect();
    let dir = picturz_dir(&app)?;
    for ext in ["png", "jpg", "jpeg", "webp", "gif", "mp3", "wav", "ogg", "flac", "glb", "gltf", "mp4", "json"] {
        let _ = std::fs::remove_file(dir.join(format!("{safe}.{ext}")));
    }
    Ok(())
}

#[tauri::command]
pub fn read_audio_base64(app: AppHandle, path: String) -> Result<Value, String> {
    use base64::Engine;
    let p = PathBuf::from(&path);
    let root = crate::storage::data_dir(&app)?;
    let canon = p.canonicalize().map_err(|_| format!("file not found: {path}"))?;
    let root_canon = root.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(&root_canon) {
        return Err("audio must live inside the Creatorz data folder (imported packs)".into());
    }
    let meta = std::fs::metadata(&canon).map_err(|e| e.to_string())?;
    if meta.len() > 32 * 1024 * 1024 {
        return Err("audio file is larger than 32 MB".into());
    }
    let bytes = std::fs::read(&canon).map_err(|e| e.to_string())?;
    let ext = canon.extension().and_then(|x| x.to_str()).unwrap_or("mp3").to_lowercase();
    let mime = match ext.as_str() {
        "wav" => "audio/wav",
        "ogg" | "oga" => "audio/ogg",
        "flac" => "audio/flac",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        _ => "audio/mpeg",
    };
    Ok(json!({ "mime": mime, "base64": base64::engine::general_purpose::STANDARD.encode(bytes), "bytes": meta.len() }))
}

// ------------------------------------------------------------------ ForgeGUI proxy (locked host)

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForgeReq {
    pub api_key: String,
    pub method: String,
    /// Path on forgegui.dev, starting with /api/v1, e.g. `/api/v1/account`.
    pub path: String,
    #[serde(default)]
    pub body: Option<Value>,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

const FORGE_MAX_BODY: u64 = 8 * 1024 * 1024;

#[tauri::command]
pub async fn forgegui_request(req: ForgeReq) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || forge_request_blocking(req)).await.map_err(|e| e.to_string())?
}

fn forge_request_blocking(req: ForgeReq) -> Result<Value, String> {
    let method = req.method.trim().to_uppercase();
    if !matches!(method.as_str(), "GET" | "POST" | "PATCH" | "PUT" | "DELETE") {
        return Err(format!("Unsupported method {method}."));
    }
    let path = req.path.trim();
    if !path.starts_with("/api/v1") || path.len() > 512 || path.contains("..") || path.split('/').any(|s| s.contains([' ', '\n', '\r', '@', '\\'])) {
        return Err("Invalid ForgeGUI path: it must start with /api/v1 and stay on forgegui.dev.".into());
    }
    if req.api_key.trim().is_empty() {
        return Err("No ForgeGUI API key. The user adds one in Settings → ForgeGUI.".into());
    }
    let url = format!("https://forgegui.dev{path}");
    let agent = ureq::AgentBuilder::new().redirects(0).timeout_connect(Duration::from_secs(15)).build();
    let mut request = match method.as_str() {
        "GET" => agent.get(&url),
        "DELETE" => agent.delete(&url),
        "PATCH" => agent.request("PATCH", &url),
        "PUT" => agent.request("PUT", &url),
        _ => agent.post(&url),
    };
    request = request
        .set("Authorization", &format!("Bearer {}", req.api_key.trim()))
        .set("Accept", "application/json")
        .timeout(Duration::from_secs(180));
    if let Some(key) = req.idempotency_key.as_deref().filter(|k| !k.trim().is_empty()) {
        request = request.set("Idempotency-Key", key.trim());
    }
    let response = if let Some(body) = req.body.clone() {
        request.set("Content-Type", "application/json").send_string(&body.to_string())
    } else {
        request.call()
    };
    let (status, text) = match response {
        Ok(r) => {
            let s = r.status();
            let t = r.into_string().unwrap_or_default();
            (s, t)
        }
        Err(ureq::Error::Status(code, r)) => (code, r.into_string().unwrap_or_default()),
        Err(e) => return Err(format!("ForgeGUI did not answer: {e}")),
    };
    if text.len() as u64 > FORGE_MAX_BODY {
        return Err("The ForgeGUI response is over 8 MB.".into());
    }
    let body = serde_json::from_str::<Value>(&text).unwrap_or_else(|_| Value::String(text.chars().take(20_000).collect()));
    Ok(json!({ "status": status, "ok": (200..300).contains(&status), "body": body }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForgeDownloadReq {
    pub api_key: String,
    /// File id (or relative download path under /api/v1/files/...).
    pub file_id: String,
    /// Where to save (absolute path); when empty, returns base64.
    #[serde(default)]
    pub save_path: Option<String>,
}

#[tauri::command]
pub async fn forgegui_download(req: ForgeDownloadReq) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let id = req.file_id.trim().trim_start_matches("/api/v1/files/").trim_start_matches("files/");
        if id.is_empty() || id.contains("..") || id.contains(['\n', '\r', ' ']) {
            return Err("invalid ForgeGUI file id".into());
        }
        if req.api_key.trim().is_empty() {
            return Err("No ForgeGUI API key.".into());
        }
        let url = format!("https://forgegui.dev/api/v1/files/{id}");
        let agent = ureq::AgentBuilder::new().redirects(0).timeout_connect(Duration::from_secs(15)).timeout(Duration::from_secs(300)).build();
        let res = agent
            .get(&url)
            .set("Authorization", &format!("Bearer {}", req.api_key.trim()))
            .call()
            .map_err(|e| format!("ForgeGUI download failed: {e}"))?;
        let mime = res.header("content-type").unwrap_or("application/octet-stream").split(';').next().unwrap_or("application/octet-stream").trim().to_string();
        let mut bytes = Vec::new();
        res.into_reader().take(64 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        if bytes.len() > 64 * 1024 * 1024 {
            return Err("ForgeGUI file is larger than 64 MB.".into());
        }
        if let Some(sp) = req.save_path.as_deref().filter(|s| !s.trim().is_empty()) {
            let p = PathBuf::from(sp);
            if let Some(parent) = p.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            std::fs::write(&p, &bytes).map_err(|e| format!("{}: {e}", p.display()))?;
            return Ok(json!({ "mime": mime, "bytes": bytes.len(), "path": p.to_string_lossy() }));
        }
        Ok(json!({ "mime": mime, "bytes": bytes.len(), "base64": base64::engine::general_purpose::STANDARD.encode(bytes) }))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ------------------------------------------------------------------ custom skills packs (3.0.2)

pub fn custom_skills_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(sub(app, "custom-skills")?)
}

/// Apply-button on a local folder: one skill per subfolder holding a SKILL.md
/// (root folder itself counts when it has a SKILL.md). Copies the tree in.
#[tauri::command]
pub async fn custom_skill_import_folder(app: AppHandle, folder: String) -> Result<Value, String> {
    let base = custom_skills_dir(&app)?;
    let src = PathBuf::from(folder);
    if !src.is_dir() {
        return Err(format!("folder not found: {}", src.display()));
    }
    tauri::async_runtime::spawn_blocking(move || {
        copy_skill_tree(&src, &base, None)
    }).await.map_err(|e| e.to_string())?
}

/// Import a .zip holding one or more skills (each skill = a folder with SKILL.md).
#[tauri::command]
pub async fn custom_skill_import_zip(app: AppHandle, zip_path: String) -> Result<Value, String> {
    let base = custom_skills_dir(&app)?;
    let zip_path = PathBuf::from(zip_path);
    if !zip_path.exists() {
        return Err(format!("zip not found: {}", zip_path.display()));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let stage = base.join(".incoming");
        let _ = std::fs::remove_dir_all(&stage);
        let (files, bytes) = extract_zip(&zip_path, &stage)?;
        let result = copy_skill_tree(&stage, &base, zip_path.file_stem().map(|s| s.to_string_lossy().to_string()));
        let _ = std::fs::remove_dir_all(&stage);
        result.map(|mut v| { v["files"] = json!(files); v["bytes"] = json!(bytes); v })
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn custom_skills_list(app: AppHandle) -> Result<Vec<Value>, String> {
    Ok(scan_skills(&custom_skills_dir(&app)?))
}

#[tauri::command]
pub fn custom_skill_delete(app: AppHandle, id: String) -> Result<(), String> {
    let dir = custom_skills_dir(&app)?.join(safe_rel_name(&id));
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn custom_skill_read(app: AppHandle, id: String) -> Result<String, String> {
    let p = custom_skills_dir(&app)?.join(safe_rel_name(&id)).join("SKILL.md");
    std::fs::read_to_string(&p).map_err(|e| format!("SKILL.md not found for {id}: {e}"))
}

#[tauri::command]
pub fn vault_skill_read(app: AppHandle, id: String) -> Result<String, String> {
    let dir = vault_skills_dir(&app).ok_or_else(|| "Lih Folt Vault V2 is not installed".to_string())?;
    let p = dir.join(safe_rel_name(&id)).join("SKILL.md");
    std::fs::read_to_string(&p).map_err(|e| format!("SKILL.md not found for vault skill {id}: {e}"))
}

/// Copy every skill found under `src` into `base` (installed skills are flat
/// folders, each holding its own SKILL.md).
fn copy_skill_tree(src: &Path, base: &Path, fallback_name: Option<String>) -> Result<Value, String> {
    std::fs::create_dir_all(base).map_err(|e| e.to_string())?;
    let mut skills: Vec<PathBuf> = vec![];
    if src.join("SKILL.md").is_file() {
        skills.push(src.to_path_buf());
    } else {
        fn walk(p: &Path, out: &mut Vec<PathBuf>, depth: usize) {
            if depth > 4 { return; }
            let Ok(entries) = std::fs::read_dir(p) else { return };
            for e in entries.flatten() {
                let path = e.path();
                if path.is_dir() {
                    if path.join("SKILL.md").is_file() { out.push(path); } else { walk(&path, out, depth + 1); }
                }
            }
        }
        walk(src, &mut skills, 0);
    }
    // dedupe + prefer shallowest dirs
    skills.sort();
    skills.dedup();
    if skills.is_empty() {
        let name = fallback_name.unwrap_or_else(|| src.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "pack".into()));
        return Err(format!("No SKILL.md found under {} ({name}) — a skill pack is one folder per skill, each with a SKILL.md.", src.display()));
    }
    let mut installed = vec![];
    for skill_dir in &skills {
        let id = skill_dir.file_name().map(|n| n.to_string_lossy().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "skill".into());
        let dest = base.join(&id);
        if dest.exists() { let _ = std::fs::remove_dir_all(&dest); }
        crate::storage::copy_dir_recursive(&skill_dir, &dest);
        installed.push(id);
    }
    let list = scan_skills(base);
    Ok(json!({ "skills": installed, "count": installed.len(), "installed": list }))
}
