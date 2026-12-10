//! Spawns Claude Code (`claude -p --output-format stream-json`) or Codex (`codex exec --json`) in a
//! per-project workspace containing the Creatorz skills, instructions and MCP configuration, and
//! streams their JSONL output to the webview as `agent://event`.

use base64::Engine as _;
use serde::Deserialize;
use serde_json::json;
use std::{collections::HashMap, path::PathBuf, process::Stdio, sync::Arc, sync::Mutex};
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

use crate::bridge::{current_exe_string, Bridge};
use crate::{providers, storage};

#[derive(Default)]
pub struct AgentState {
    pub runs: Mutex<HashMap<String, u32>>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BlenderCfg {
    pub enabled: bool,
    pub command: String,
    pub args: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReferenceImage {
    pub name: String,
    pub mime_type: String,
    pub data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStartRequest {
    pub run_id: String,
    pub provider: String,
    pub project_id: String,
    pub prompt: String,
    pub model: Option<String>,
    pub effort: Option<String>,
    #[serde(default)]
    pub permission_mode: Option<String>,
    pub resume_session: Option<String>,
    pub instructions: String,
    #[serde(default)]
    pub images: Vec<ReferenceImage>,
    #[serde(default)]
    pub files: Vec<ReferenceImage>,
    pub executable: Option<String>,
    #[serde(default)]
    pub disabled_skills: Vec<String>,
    pub blender: Option<BlenderCfg>,
}

fn emit(app: &AppHandle, run_id: &str, stream: &str, line: Option<String>, code: Option<i32>) {
    let _ = app.emit(
        "agent://event",
        json!({ "runId": run_id, "stream": stream, "line": line, "code": code }),
    );
}

fn toml_str(s: &str) -> String {
    // JSON strings use the same escapes as TOML basic strings, including control characters.
    serde_json::to_string(s).expect("serializing a string cannot fail")
}

fn validate_id(id: &str) -> Result<&str, String> {
    if id.is_empty() || id.len() > 100 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("Invalid project or run id".into());
    }
    Ok(id)
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[tauri::command]
pub async fn agent_start(
    app: AppHandle,
    state: State<'_, AgentState>,
    bridge: State<'_, Arc<Bridge>>,
    req: AgentStartRequest,
) -> Result<(), String> {
    if !matches!(req.provider.as_str(), "claude" | "codex" | "opencode") {
        return Err(format!("Unknown CLI provider {}", req.provider));
    }
    validate_id(&req.run_id)?;
    validate_id(&req.project_id)?;
    if req.prompt.trim().is_empty() {
        return Err("The prompt must not be empty".into());
    }
    if state.runs.lock().map_err(|_| "Agent state is unavailable")?.contains_key(&req.run_id) {
        return Err("This generation is already running".into());
    }
    let workspace = storage::workspaces_dir(&app)?.join(&req.project_id);
    std::fs::create_dir_all(&workspace).map_err(|e| e.to_string())?;

    // Reference images: the CLIs can only see files, so write them into the workspace and
    // point the prompt at them. Oversized or invalid images are skipped, never silently wrong.
    let mut prompt = req.prompt.clone();
    if !req.images.is_empty() {
        let dir = workspace.join("references");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut files: Vec<PathBuf> = vec![];
        for (i, img) in req.images.iter().enumerate() {
            let ext = match img.mime_type.as_str() {
                "image/png" => "png",
                "image/webp" => "webp",
                "image/gif" => "gif",
                _ => "jpg",
            };
            let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(img.data.as_bytes()) else { continue };
            if bytes.is_empty() || bytes.len() > 8 * 1024 * 1024 {
                continue;
            }
            let safe: String = img
                .name
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
                .take(64)
                .collect();
            let name = if safe.is_empty() { format!("reference.{ext}") } else { safe };
            let file = dir.join(format!("{}-{name}", i + 1));
            if std::fs::write(&file, &bytes).is_ok() {
                files.push(file);
            }
        }
        if !files.is_empty() {
            prompt.push_str("\n\n## Attached reference images\nThe user attached images: they are the specification, not decoration. Open every file before you act and keep it in view while you work.\n");
            for f in &files {
                prompt.push_str(&format!("- {}\n", f.display()));
            }
            prompt.push_str("Clone them faithfully: layout, spacing, type, colour, icons and proportions. Compare your result with them before finishing; when the brief is vague, the images decide.\n");
        }
    }
    // Attached model files: written into the workspace so a CLI agent can read/parse them
    // directly (rbxmx is XML) or import them into Studio with studio_import_file.
    if !req.files.is_empty() {
        let dir = workspace.join("imports");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut files: Vec<PathBuf> = vec![];
        for (i, f) in req.files.iter().enumerate() {
            let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(f.data.as_bytes()) else { continue };
            if bytes.is_empty() || bytes.len() > 20 * 1024 * 1024 {
                continue;
            }
            let safe: String = f.name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_').take(96).collect();
            let name = if safe.is_empty() { format!("import-{}", i + 1) } else { safe };
            let file = dir.join(format!("{}-{name}", i + 1));
            if std::fs::write(&file, &bytes).is_ok() {
                files.push(file);
            }
        }
        if !files.is_empty() {
            prompt.push_str("\n\n## Attached files\nThe user attached model files. Read them and import them into Roblox Studio with studio_import_file (attached_name = the original file name) when the brief is to import/use them; otherwise inspect their contents and act as asked.\n");
            for f in &files {
                prompt.push_str(&format!("- {}\n", f.display()));
            }
        }
    }

    // skills + instructions
    let mut disabled = req.disabled_skills.clone();
    let blender_on = req.blender.as_ref().map(|b| b.enabled).unwrap_or(false);
    if !blender_on {
        disabled.push("creatorz-blender-bridge".into());
    }
    let vault_skills = crate::library::vault_skills_dir(&app);
    let custom_skills = crate::library::custom_skills_dir(&app).ok();
    storage::install_skills(&workspace, &disabled, vault_skills.as_deref(), custom_skills.as_deref())?;
    std::fs::write(workspace.join("CLAUDE.md"), &req.instructions).map_err(|e| e.to_string())?;
    std::fs::write(workspace.join("AGENTS.md"), &req.instructions).map_err(|e| e.to_string())?;

    // MCP configuration
    let exe = current_exe_string();
    let env = json!({
        "CREATORZ_BRIDGE_URL": bridge.url(),
        "CREATORZ_TAB": req.project_id,
    });
    let mut servers = json!({
        "creatorz": { "type": "stdio", "command": exe, "args": ["--mcp"], "env": env }
    });
    if let Some(b) = req.blender.as_ref().filter(|b| b.enabled) {
        servers["blender"] = json!({ "type": "stdio", "command": b.command, "args": b.args });
    }
    let cfg_dir = workspace.join(".creatorz");
    std::fs::create_dir_all(&cfg_dir).map_err(|e| e.to_string())?;
    let mcp_path = cfg_dir.join("mcp.json");
    std::fs::write(
        &mcp_path,
        serde_json::to_vec_pretty(&json!({ "mcpServers": servers })).unwrap_or_default(),
    )
    .map_err(|e| e.to_string())?;

    // OpenCode reads a project-level opencode.json. Its v2 shape nests local
    // servers under mcp.servers and passes secrets through `environment`.
    if req.provider == "opencode" {
        let opencode_cfg = json!({
            "$schema": "https://opencode.ai/config.json",
            "mcp": {
                "servers": {
                    "creatorz": {
                        "type": "local",
                        "command": [exe, "--mcp"],
                        "enabled": true,
                        "environment": {
                            "CREATORZ_BRIDGE_URL": bridge.url(),
                            "CREATORZ_TOKEN": bridge.token,
                            "CREATORZ_TAB": req.project_id,
                        }
                    }
                }
            }
        });
        std::fs::write(
            workspace.join("opencode.json"),
            serde_json::to_vec_pretty(&opencode_cfg).unwrap_or_default(),
        )
        .map_err(|e| e.to_string())?;
    }

    // executable
    let program: PathBuf = match req.executable.as_ref().filter(|s| !s.trim().is_empty()) {
        Some(p) => PathBuf::from(p.trim()),
        None => {
            if req.provider == "opencode" {
                providers::opencode_launch_path()
            } else {
                providers::find_exe(&req.provider)
            }
            .ok_or_else(|| format!("{} was not found on this computer. Install it or set its path in Settings.", req.provider))?
        }
    };
    // OpenCode: a wrong-version binary (v1 CLI next to a v2, or the Electron
    // desktop app) rejects Creatorz's flags with a help dump + exit 1. When no
    // explicit path is configured, prefer the probed v2 (see providers.rs).
    let prefer_v2 = req.provider == "opencode" && !matches!(req.executable.as_ref(), Some(p) if !p.trim().is_empty());
    let program: PathBuf = if prefer_v2 {
        providers::opencode_launch_path().unwrap_or(program)
    } else {
        program
    };
    // The user's stored `opencode.json` may be stale; `agent_name` pins the Creatorz bridge.
    let _ = &program;

    let mut args: Vec<String> = vec![];
    match req.provider.as_str() {
        "claude" => {
            args.extend(
                [
                    "-p",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--allowedTools",
                    "mcp__creatorz__*",
                    "Skill",
                    "Read",
                    "Glob",
                    "Grep",
                    "TodoWrite",
                    "--permission-mode",
                    match req.permission_mode.as_deref().unwrap_or("auto") {
                        "default" => "default",
                        "acceptEdits" => "acceptEdits",
                        "plan" => "plan",
                        "bypassPermissions" => "bypassPermissions",
                        // "auto" and anything unknown: Creatorz's non-interactive MCP flow must not block.
                        _ => "dontAsk",
                    },
                    "--strict-mcp-config",
                    "--mcp-config",
                ]
                .iter()
                .map(|s| s.to_string()),
            );
            args.push(mcp_path.to_string_lossy().to_string());
            if blender_on {
                args.extend(["--allowedTools".into(), "mcp__blender__*".into()]);
            }
            if let Some(m) = req.model.as_ref().filter(|s| !s.trim().is_empty()) {
                args.push("--model".into());
                args.push(m.trim().into());
            }
            if let Some(e) = req.effort.as_ref().filter(|s| !s.trim().is_empty()) {
                args.push("--effort".into());
                args.push(e.trim().into());
            }
            if let Some(s) = req.resume_session.as_ref().filter(|s| !s.trim().is_empty()) {
                args.push("--resume".into());
                args.push(s.trim().into());
            }
        }
        "codex" => {
            args.extend(
                ["exec", "--json", "--skip-git-repo-check", "-s", "read-only", "-C"]
                    .iter()
                    .map(|s| s.to_string()),
            );
            args.push(workspace.to_string_lossy().to_string());
            let mut cfg = vec![
                "approval_policy=never".to_string(),
                format!("mcp_servers.creatorz.command={}", toml_str(&exe)),
                "mcp_servers.creatorz.args=['--mcp']".to_string(),
                // Only this app's scene server is pre-approved; shell and other servers retain their policy.
                "mcp_servers.creatorz.default_tools_approval_mode='approve'".to_string(),
                "mcp_servers.creatorz.required=true".to_string(),
                "mcp_servers.creatorz.enabled=true".to_string(),
                "mcp_servers.creatorz.env_vars=['CREATORZ_BRIDGE_URL','CREATORZ_TOKEN','CREATORZ_TAB']".to_string(),
                "mcp_servers.creatorz.startup_timeout_sec=60".to_string(),
                "mcp_servers.creatorz.tool_timeout_sec=3700".to_string(),
            ];
            if let Some(b) = req.blender.as_ref().filter(|b| b.enabled) {
                cfg.push(format!("mcp_servers.blender.command={}", toml_str(&b.command)));
                cfg.push(format!(
                    "mcp_servers.blender.args=[{}]",
                    b.args.iter().map(|a| toml_str(a)).collect::<Vec<_>>().join(",")
                ));
                // The user enabled Blender explicitly for this run: without this, Codex rejects every
                // non-read-only Blender tool under approval_policy=never.
                cfg.push("mcp_servers.blender.default_tools_approval_mode='approve'".to_string());
            }
            for c in cfg {
                args.push("-c".into());
                args.push(c);
            }
            if let Some(m) = req.model.as_ref().filter(|s| !s.trim().is_empty()) {
                args.push("-m".into());
                args.push(m.trim().into());
            }
            if let Some(e) = req.effort.as_ref().filter(|s| !s.trim().is_empty()) {
                args.extend(["-c".into(), format!("model_reasoning_effort={}", toml_str(e.trim()))]);
            }
            // Detailed reasoning summaries feed the "thinking" steps of the AI panel.
            args.extend(["-c".into(), "model_reasoning_summary='detailed'".into()]);
            if let Some(session) = req.resume_session.as_ref().filter(|s| !s.trim().is_empty()) {
                args.push("resume".into());
                args.push(session.trim().into());
            }
            args.push("-".into());
        }
        "opencode" => {
            // `run` is OpenCode's headless mode; prompt goes through stdin.
            args.extend(["run", "--format", "json"].iter().map(|s| s.to_string()));
            // v2 accepts `--auto`; v1 rejects it (help + exit 1). Only send it
            // when the binary is known v2. Creatorz pins approvals off anyway.
            let is_v2 = if prefer_v2 {
                true
            } else {
                providers::opencode_is_v2(&program)
            };
            if is_v2 {
                args.push("--auto".into());
            }
            if let Some(m) = req.model.as_ref().filter(|s| !s.trim().is_empty()) {
                // v1 also rejects a bare model; pass through only provider/model.
                if !m.contains('/') && is_v2 {
                    // skip invalid model refs; let OpenCode use its default
                    args.extend(["--model".into(), format!("opencode/{}", m.trim())]);
                } else {
                    args.extend(["--model".into(), m.trim().into()]);
                }
            }
            if let Some(session) = req.resume_session.as_ref().filter(|s| !s.trim().is_empty()) {
                args.extend(["--session".into(), session.trim().into()]);
            }
        }
        other => return Err(format!("Unknown CLI provider {other}")),
    }

    // npm .cmd shims are resolved to `node script.js` / the native binary to avoid cmd.exe quoting issues
    let (launch, prefix) = providers::resolve_launch(&program);
    let mut cmd = tokio::process::Command::new(&launch);
    cmd.args(&prefix)
        .args(&args)
        .current_dir(&workspace)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PATH", providers::augmented_path(&program))
        .env("NO_COLOR", "1")
        // Claude Code: let ask_user wait up to an hour for the questionnaire
        .env("MCP_TOOL_TIMEOUT", "3700000")
        .env("CREATORZ_BRIDGE_URL", bridge.url())
        .env("CREATORZ_TOKEN", &bridge.token)
        .env("CREATORZ_TAB", &req.project_id)
        .kill_on_drop(false);
    if req.provider == "opencode" {
        // OpenCode only discovers a project opencode.json at a git root, and
        // Creatorz workspaces are not repos. This loads the workspace file
        // explicitly while still merging the user's global config.
        cmd.env("OPENCODE_CONFIG", workspace.join("opencode.json"));
    }
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(unix)]
    {
        cmd.process_group(0);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start {}: {e}", program.display()))?;
    let pid = child.id().unwrap_or(0);
    if let Ok(mut runs) = state.runs.lock() {
        runs.insert(req.run_id.clone(), pid);
    }

    if let Some(mut stdin) = child.stdin.take() {
        tauri::async_runtime::spawn(async move {
            let _ = stdin.write_all(prompt.as_bytes()).await;
            let _ = stdin.flush().await;
            drop(stdin);
        });
    }
    if let Some(out) = child.stdout.take() {
        let app2 = app.clone();
        let rid = req.run_id.clone();
        tauri::async_runtime::spawn(async move {
            let mut lines = BufReader::new(out).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                emit(&app2, &rid, "stdout", Some(line), None);
            }
        });
    }
    if let Some(err) = child.stderr.take() {
        let app2 = app.clone();
        let rid = req.run_id.clone();
        tauri::async_runtime::spawn(async move {
            let mut lines = BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                emit(&app2, &rid, "stderr", Some(line), None);
            }
        });
    }
    let app2 = app.clone();
    let rid = req.run_id.clone();
    tauri::async_runtime::spawn(async move {
        let status = child.wait().await;
        // let the stdout reader flush its last lines first
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        match status {
            Ok(s) => emit(&app2, &rid, "exit", None, s.code()),
            Err(e) => emit(&app2, &rid, "error", Some(e.to_string()), None),
        }
        use tauri::Manager;
        if let Some(st) = app2.try_state::<AgentState>() {
            if let Ok(mut runs) = st.runs.lock() {
                runs.remove(&rid);
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub fn agent_cancel(state: State<'_, AgentState>, run_id: String) -> Result<(), String> {
    let pid = state.runs.lock().ok().and_then(|mut r| r.remove(&run_id));
    let Some(pid) = pid else { return Ok(()) };
    if pid == 0 {
        return Ok(());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    #[cfg(unix)]
    {
        let _ = std::process::Command::new("kill")
            .args(["-TERM", "--", &format!("-{pid}")])
            .output();
        let _ = std::process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output();
    }
    Ok(())
}
