//! Settings, project library, exports and agent workspaces (all under the app data folder).

use base64::Engine;
use include_dir::{include_dir, Dir};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

static SKILLS: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../skills");

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

fn sub(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let d = data_dir(app)?.join(name);
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

pub fn projects_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "projects")
}

pub fn workspaces_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "workspaces")
}

pub fn exports_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // exports go to Documents/Creatorz when available (easy to find), else app data
    if let Some(docs) = dirs::document_dir() {
        let d = docs.join("Creatorz");
        if std::fs::create_dir_all(&d).is_ok() {
            return Ok(d);
        }
    }
    sub(app, "exports")
}

fn safe_id(id: &str) -> Result<String, String> {
    let s: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if s.is_empty() || s.len() > 80 {
        return Err("invalid id".into());
    }
    Ok(s)
}

fn write_dir(d: &Dir, base: &Path) -> std::io::Result<()> {
    for f in d.files() {
        let p = base.join(f.path());
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(p, f.contents())?;
    }
    for s in d.dirs() {
        write_dir(s, base)?;
    }
    Ok(())
}

/// Copy the embedded skills into `<workspace>/.claude/skills` (Claude Code) and `<workspace>/.agents/skills` (Codex).
/// When `vault_skills` points at an installed vault skills folder, those skills are copied too
/// (skipping the disabled list) — this is how the downloaded Lih Folt Vault V2 reaches the agents.
pub fn install_skills(workspace: &Path, disabled: &[String], vault_skills: Option<&Path>, custom_skills: Option<&Path>) -> Result<(), String> {
    for target in [workspace.join(".claude").join("skills"), workspace.join(".agents").join("skills")] {
        if target.exists() {
            let _ = std::fs::remove_dir_all(&target);
        }
        std::fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        for skill in SKILLS.dirs() {
            let name = skill
                .path()
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if disabled.iter().any(|d| d == &name) {
                continue;
            }
            write_dir(skill, &target).map_err(|e| e.to_string())?;
        }
        if let Some(vault_root) = vault_skills {
            copy_tree_skills(vault_root, &target, disabled);
        }
    }
    if let Some(custom_root) = custom_skills {
        if custom_root.is_dir() {
            for target in [workspace.join(".claude").join("skills"), workspace.join(".agents").join("skills")] {
                let _ = std::fs::create_dir_all(&target);
                copy_tree_skills(custom_root, &target, disabled);
            }
        }
    }
    Ok(())
}

/// Recursively copy every `<dir>/SKILL.md` folder of the vault into the workspace skills target.
fn copy_tree_skills(root: &Path, target: &Path, disabled: &[String]) {
    fn walk(dir: &Path, target: &Path, disabled: &[String]) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for e in entries.flatten() {
            let p = e.path();
            if !p.is_dir() {
                continue;
            }
            let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            if disabled.iter().any(|d| d == &name) {
                continue;
            }
            if p.join("SKILL.md").exists() {
                copy_dir_recursive(&p, &target.join(&name));
            } else {
                walk(&p, target, disabled);
            }
        }
    }
    walk(root, target, disabled);
}

pub(crate) fn copy_dir_recursive(src: &Path, dst: &Path) {
    let _ = std::fs::create_dir_all(dst);
    let Ok(entries) = std::fs::read_dir(src) else { return };
    for e in entries.flatten() {
        let p = e.path();
        let out = dst.join(e.file_name());
        if p.is_dir() {
            copy_dir_recursive(&p, &out);
        } else if let Ok(bytes) = std::fs::read(&p) {
            let _ = std::fs::write(&out, bytes);
        }
    }
}

#[tauri::command]
pub fn settings_load(app: AppHandle) -> Result<Option<Value>, String> {
    let p = data_dir(&app)?.join("settings.json");
    if !p.exists() {
        return Ok(None);
    }
    let raw = std::fs::read_to_string(p).map_err(|e| e.to_string())?;
    Ok(serde_json::from_str(&raw).ok())
}

#[tauri::command]
pub fn settings_save(app: AppHandle, value: Value) -> Result<(), String> {
    let p = data_dir(&app)?.join("settings.json");
    std::fs::write(p, serde_json::to_vec_pretty(&value).unwrap_or_default()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn projects_list(app: AppHandle) -> Result<Vec<Value>, String> {
    let dir = projects_dir(&app)?;
    let mut out = vec![];
    for e in std::fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
        let p = e.path();
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if !name.ends_with(".meta.json") {
            continue;
        }
        if let Ok(raw) = std::fs::read_to_string(&p) {
            if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                out.push(v);
            }
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn project_load(app: AppHandle, id: String) -> Result<Value, String> {
    let id = safe_id(&id)?;
    let dir = projects_dir(&app)?;
    let data = std::fs::read_to_string(dir.join(format!("{id}.json"))).map_err(|e| format!("project not found: {e}"))?;
    let thumb = std::fs::read_to_string(dir.join(format!("{id}.meta.json")))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.get("thumbnail").cloned())
        .unwrap_or(Value::Null);
    Ok(json!({ "data": data, "thumbnail": thumb }))
}

#[tauri::command]
pub fn project_save(app: AppHandle, id: String, data: String, summary: Value) -> Result<(), String> {
    let id = safe_id(&id)?;
    let dir = projects_dir(&app)?;
    let tmp = dir.join(format!("{id}.json.tmp"));
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
    std::fs::write(
        dir.join(format!("{id}.meta.json")),
        serde_json::to_vec(&summary).unwrap_or_default(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn project_delete(app: AppHandle, id: String) -> Result<(), String> {
    let id = safe_id(&id)?;
    let dir = projects_dir(&app)?;
    let _ = std::fs::remove_file(dir.join(format!("{id}.json")));
    let _ = std::fs::remove_file(dir.join(format!("{id}.meta.json")));
    if let Ok(ws) = workspaces_dir(&app) {
        let _ = std::fs::remove_dir_all(ws.join(id));
    }
    Ok(())
}

#[derive(Deserialize)]
pub struct FileB64 {
    name: String,
    base64: String,
}

#[tauri::command]
pub fn write_files(dir: String, files: Vec<FileB64>) -> Result<Vec<String>, String> {
    let base = PathBuf::from(&dir);
    std::fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    let mut out = vec![];
    for f in files {
        let name: String = f
            .name
            .chars()
            .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
            .collect();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(f.base64.as_bytes())
            .map_err(|e| e.to_string())?;
        let p = base.join(&name);
        std::fs::write(&p, bytes).map_err(|e| format!("{}: {e}", p.display()))?;
        out.push(p.to_string_lossy().to_string());
    }
    Ok(out)
}

#[tauri::command]
pub fn read_file_base64(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
pub fn app_paths(app: AppHandle) -> Result<Value, String> {
    Ok(json!({
        "data": data_dir(&app)?.to_string_lossy(),
        "projects": projects_dir(&app)?.to_string_lossy(),
        "exports": exports_dir(&app)?.to_string_lossy(),
        "workspaces": workspaces_dir(&app)?.to_string_lossy(),
    }))
}

#[tauri::command]
pub fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reveal_path(app: AppHandle, path: String) -> Result<(), String> {
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_workspaces(app: AppHandle) -> Result<(), String> {
    let ws = workspaces_dir(&app)?;
    let _ = std::fs::remove_dir_all(&ws);
    std::fs::create_dir_all(&ws).map_err(|e| e.to_string())
}

// ------------------------------------------------------------------ conversations (chat history)

fn conversations_dir(app: &AppHandle) -> Result<PathBuf, String> {
    sub(app, "conversations")
}

#[tauri::command]
pub fn conversations_list(app: AppHandle) -> Result<Vec<Value>, String> {
    let dir = conversations_dir(&app)?;
    let mut out = vec![];
    for e in std::fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
        let p = e.path();
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if !name.ends_with(".meta.json") {
            continue;
        }
        if let Ok(v) = std::fs::read_to_string(&p).map(|raw| serde_json::from_str::<Value>(&raw)) {
            if let Ok(v) = v {
                out.push(v);
            }
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn conversation_load(app: AppHandle, id: String) -> Result<String, String> {
    let id = safe_id(&id)?;
    std::fs::read_to_string(conversations_dir(&app)?.join(format!("{id}.json"))).map_err(|e| format!("conversation not found: {e}"))
}

#[tauri::command]
pub fn conversation_save(app: AppHandle, id: String, data: String, meta: Value) -> Result<(), String> {
    let id = safe_id(&id)?;
    let dir = conversations_dir(&app)?;
    let tmp = dir.join(format!("{id}.json.tmp"));
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
    std::fs::write(dir.join(format!("{id}.meta.json")), serde_json::to_vec(&meta).unwrap_or_default()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn conversation_delete(app: AppHandle, id: String) -> Result<(), String> {
    let id = safe_id(&id)?;
    let dir = conversations_dir(&app)?;
    let _ = std::fs::remove_file(dir.join(format!("{id}.json")));
    let _ = std::fs::remove_file(dir.join(format!("{id}.meta.json")));
    Ok(())
}
