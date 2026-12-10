//! Automatic detection of the Claude Code and Codex CLIs (path, version, login state) plus helpers
//! to open a login terminal and register the Creatorz MCP server in their global configuration.

use serde::Serialize;
use std::{
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc,
    time::{Duration, Instant},
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStatus {
    id: String,
    name: String,
    installed: bool,
    path: Option<String>,
    version: Option<String>,
    authenticated: bool,
    auth_hint: String,
}

fn home() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

fn candidates(name: &str) -> Vec<PathBuf> {
    let h = home();
    let mut v: Vec<PathBuf> = vec![];
    #[cfg(windows)]
    {
        let appdata = std::env::var("APPDATA").map(PathBuf::from).unwrap_or_else(|_| h.join("AppData").join("Roaming"));
        let local = std::env::var("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|_| h.join("AppData").join("Local"));
        v.push(h.join(".local").join("bin").join(format!("{name}.exe")));
        v.push(appdata.join("npm").join(format!("{name}.cmd")));
        v.push(local.join("Programs").join("OpenAI").join("Codex").join("bin").join(format!("{name}.exe")));
        v.push(local.join("Programs").join("claude").join(format!("{name}.exe")));
        v.push(local.join("Microsoft").join("WinGet").join("Links").join(format!("{name}.exe")));
        v.push(local.join("Volta").join("bin").join(format!("{name}.exe")));
        v.push(h.join(".bun").join("bin").join(format!("{name}.exe")));
        v.push(h.join(".opencode").join("bin").join(format!("{name}.exe")));
        v.push(local.join("Programs").join("OpenCode").join(format!("{name}.exe")));
        v.push(local.join("Programs").join("opencode").join(format!("{name}.exe")));
        v.push(h.join("scoop").join("shims").join(format!("{name}.exe")));
        v.push(h.join("scoop").join("shims").join(format!("{name}.cmd")));
        v.push(h.join(".claude").join("local").join(format!("{name}.exe")));
        v.push(local.join("pnpm").join(format!("{name}.cmd")));
    }
    #[cfg(not(windows))]
    {
        v.push(h.join(".local").join("bin").join(name));
        v.push(h.join(".claude").join("local").join(name));
        v.push(PathBuf::from("/opt/homebrew/bin").join(name));
        v.push(PathBuf::from("/usr/local/bin").join(name));
        v.push(h.join(".npm-global").join("bin").join(name));
        v.push(h.join(".bun").join("bin").join(name));
        v.push(h.join(".volta").join("bin").join(name));
        v.push(h.join(".local").join("share").join("pnpm").join(name));
        v.push(h.join("Library").join("pnpm").join(name));
        v.push(PathBuf::from("/usr/bin").join(name));
        v.push(PathBuf::from("/snap/bin").join(name));
        if let Ok(rd) = std::fs::read_dir(h.join(".nvm").join("versions").join("node")) {
            for e in rd.flatten() {
                v.push(e.path().join("bin").join(name));
            }
        }
    }
    v
}

/// On Windows prefer a sibling with a real executable extension over an extension-less shell script.
fn normalize(p: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        if p.extension().is_none() {
            for ext in ["exe", "cmd", "bat"] {
                let c = p.with_extension(ext);
                if c.exists() {
                    return c;
                }
            }
        }
    }
    p
}

/// True when `p` points at a real CLI/console binary. Rejects the OpenCode
/// desktop app binary picked up by PATH/candidate scans: it is an Electron
/// GUI (`OpenCode.exe`, no `run` subcommand) — used as a CLI it exits 1 with
/// a help/flag dump, which looked like a broken run.
fn usable(name: &str, p: &Path) -> bool {
    if name != "opencode" {
        return true;
    }
    let leaf = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    if leaf == "opencode.exe" && p.parent().map(|d| d.to_string_lossy().to_lowercase()).map(|d| d.contains("@opencodedesktop") || d.contains("ai.opencode.desktop")).unwrap_or(false) {
        return false;
    }
    true
}

pub fn find_exe(name: &str) -> Option<PathBuf> {
    if let Ok(p) = which::which(name) {
        let p = normalize(p);
        if usable(name, &p) {
            return Some(p);
        }
    }
    candidates(name).into_iter().find(|p| p.is_file() && usable(name, p)).map(normalize)
}

/// True when the OpenCode binary at `p` reports a v2 `--version` (e.g.
/// "opencode v2.2.5"), as opposed to v1's bare "1.19.4". Used by `agent.rs`
/// to decide whether `--auto` is a legal flag.
pub fn opencode_is_v2(p: &Path) -> bool {
    is_opencode_v2(p)
}

fn is_opencode_v2(p: &Path) -> bool {
    match run_capture(p, &["--version"], Duration::from_secs(12)) {
        Ok(out) => {
            let ver = out.trim();
            // v2.x prints like "opencode v2.2.5"; v1 prints a bare "1.19.4".
            let vpart = ver.rsplit(' ').next().unwrap_or(ver);
            vpart.starts_with("2.") || (vpart.starts_with('v') && vpart[1..].starts_with("2."))
        }
        Err(_) => false,
    }
}

/// Prefer a v2 OpenCode when several installs coexist. OpenCode v2 (npm
/// `@opencode/cli`) reads the prompt from stdin and understands
/// `run --format json --auto`; the older v1 CLI (`~/.opencode/bin`) takes a
/// positional message and rejects `--auto` with a help dump and code 1 —
/// feeding it Creatorz's v2 args looks exactly like the reported failure.
/// Proven at runtime (v2-stdin verified): v2 npm bin runs `run` from stdin
/// fine and rejects `--auto`-unknown args only in v1; the v1 binary on this
/// machine additionally crashes on the shared v2 database, so v2 is the
/// only safe target whenever it exists.
pub fn opencode_preferred() -> Option<PathBuf> {
    let h = home();
    let mut cand: Vec<PathBuf> = vec![];
    #[cfg(windows)]
    {
        cand.push(
            h.join("AppData")
                .join("Roaming")
                .join("npm")
                .join("node_modules")
                .join("@opencode")
                .join("cli")
                .join("bin")
                .join("opencode.exe"),
        );
        cand.push(h.join("AppData").join("Roaming").join("npm").join("opencode.cmd"));
    }
    #[cfg(not(windows))]
    {
        cand.push(h.join(".local").join("bin").join("opencode"));
        cand.push(h.join(".opencode").join("bin").join("opencode"));
    }
    cand.into_iter().find(|p| p.is_file() && usable("opencode", p) && opencode_is_v2_cached(p))
}

/// True when `p`'s `--version` output proves a v2 CLI. Result cached per path.
fn opencode_is_v2_cached(p: &Path) -> bool {
    static CACHE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<PathBuf, bool>>> =
        std::sync::OnceLock::new();
    let map = CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    if let Some(v) = map.lock().ok().and_then(|m| m.get(p).copied()) {
        return v;
    }
    let v = is_opencode_v2(p);
    if let Ok(mut m) = map.lock() {
        m.insert(p.to_path_buf(), v);
    }
    v
}


fn opencode_resolve() -> Option<PathBuf> {
    // Fast path: a known v2 install avoids the `--version` probe entirely.
    let h = home();
    #[cfg(windows)]
    let v2 = h
        .join("AppData")
        .join("Roaming")
        .join("npm")
        .join("node_modules")
        .join("@opencode")
        .join("cli")
        .join("bin")
        .join("opencode.exe");
    #[cfg(not(windows))]
    let v2 = h.join(".local").join("bin").join("opencode");
    if v2.is_file() && usable("opencode", &v2) {
        return Some(v2);
    }
    opencode_preferred().or_else(|| find_exe("opencode"))
}

/// Resolve the binary to launch for the agent runner. Public so `agent.rs`
/// asks for the same vetted-preference logic as the provider list.
pub fn opencode_launch_path() -> Option<PathBuf> {
    opencode_resolve()
}


/// Turn an npm `.cmd` shim into a direct launch (native exe, or node + script).
pub fn resolve_launch(program: &Path) -> (PathBuf, Vec<String>) {
    let ext = program
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if ext != "cmd" && ext != "bat" {
        return (program.to_path_buf(), vec![]);
    }
    let dir = program.parent().map(Path::to_path_buf).unwrap_or_default();
    if let Ok(content) = std::fs::read_to_string(program) {
        // look for "%dp0%\<relative target>" (npm / pnpm shims)
        for part in content.split('"') {
            let rel = if part.get(..6).map(|p| p.eq_ignore_ascii_case("%dp0%\\")).unwrap_or(false) {
                part.get(6..)
            } else if part.get(..6).map(|p| p.eq_ignore_ascii_case("%~dp0\\")).unwrap_or(false) {
                part.get(6..)
            } else {
                None
            };
            if let Some(rel) = rel {
                let target = dir.join(rel);
                let t_ext = target
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                if t_ext == "exe" && target.is_file() {
                    return (target, vec![]);
                }
                if (t_ext == "js" || t_ext == "mjs" || t_ext == "cjs") && target.is_file() {
                    let node = if dir.join("node.exe").is_file() {
                        dir.join("node.exe")
                    } else {
                        which::which("node").unwrap_or_else(|_| PathBuf::from("node"))
                    };
                    return (node, vec![target.to_string_lossy().to_string()]);
                }
            }
        }
    }
    (program.to_path_buf(), vec![])
}

/// PATH with the executable's folder and common Node/CLI locations prepended (GUI apps often get a minimal PATH).
pub fn augmented_path(program: &Path) -> String {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut parts: Vec<String> = vec![];
    if let Some(d) = program.parent() {
        parts.push(d.to_string_lossy().to_string());
    }
    let h = home();
    #[cfg(windows)]
    {
        if let Ok(a) = std::env::var("APPDATA") {
            parts.push(format!("{a}\\npm"));
        }
        parts.push("C:\\Program Files\\nodejs".into());
        parts.push(h.join(".local").join("bin").to_string_lossy().to_string());
    }
    #[cfg(not(windows))]
    {
        for p in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"] {
            parts.push(p.into());
        }
        parts.push(h.join(".local").join("bin").to_string_lossy().to_string());
        parts.push(h.join(".bun").join("bin").to_string_lossy().to_string());
        parts.push(h.join(".volta").join("bin").to_string_lossy().to_string());
    }
    if let Ok(p) = std::env::var("PATH") {
        parts.push(p);
    }
    parts.join(sep)
}

fn run_capture(program: &Path, args: &[&str], timeout: Duration) -> Result<String, String> {
    run_capture_limit(program, args, timeout, 1024 * 1024)
}

/// Like `run_capture`, keeping up to `max_bytes` of each output stream.
fn run_capture_limit(program: &Path, args: &[&str], timeout: Duration, max_bytes: usize) -> Result<String, String> {
    let (launch, prefix) = resolve_launch(program);
    let mut cmd = Command::new(&launch);
    cmd.args(&prefix)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("PATH", augmented_path(program));
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| format!("Cannot start {}: {e}", program.display()))?;
    // Drain both pipes while the child runs. Waiting first deadlocks once either pipe fills.
    let (tx, rx) = mpsc::channel();
    for (is_stdout, pipe) in [
        (true, child.stdout.take().map(|p| Box::new(p) as Box<dyn Read + Send>)),
        (false, child.stderr.take().map(|p| Box::new(p) as Box<dyn Read + Send>)),
    ] {
        let sender = tx.clone();
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            if let Some(mut pipe) = pipe {
                let mut chunk = [0; 8192];
                while let Ok(size) = pipe.read(&mut chunk) {
                    if size == 0 { break; }
                    let keep = size.min(max_bytes.saturating_sub(bytes.len()));
                    bytes.extend_from_slice(&chunk[..keep]);
                }
            }
            let _ = sender.send((is_stdout, String::from_utf8_lossy(&bytes).trim().to_string()));
        });
    }
    drop(tx);
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if start.elapsed() > timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("{} timed out after {} seconds", program.display(), timeout.as_secs()));
                }
                std::thread::sleep(Duration::from_millis(60));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(e.to_string());
            },
        }
    };
    let mut stdout = String::new();
    let mut stderr = String::new();
    for _ in 0..2 {
        match rx.recv_timeout(Duration::from_secs(2)) {
            Ok((true, text)) => stdout = text,
            Ok((false, text)) => stderr = text,
            Err(_) => return Err("CLI exited without closing its output streams".into()),
        }
    }
    if !status.success() {
        let detail = if stderr.is_empty() { stdout } else { stderr };
        return Err(format!("{} exited with {}: {}", program.display(), status, detail));
    }
    Ok(if stdout.is_empty() { stderr } else { stdout })
}

fn claude_auth() -> (bool, String) {
    if std::env::var("ANTHROPIC_API_KEY").map(|v| !v.is_empty()).unwrap_or(false) {
        return (true, "ANTHROPIC_API_KEY".into());
    }
    if std::env::var("CLAUDE_CODE_OAUTH_TOKEN").map(|v| !v.is_empty()).unwrap_or(false) {
        return (true, "OAuth token (env)".into());
    }
    let h = home();
    let cfg_dir = std::env::var("CLAUDE_CONFIG_DIR").map(PathBuf::from).unwrap_or_else(|_| h.join(".claude"));
    if cfg_dir.join(".credentials.json").is_file() {
        return (true, "Signed in (Claude account)".into());
    }
    if let Ok(s) = std::fs::read_to_string(h.join(".claude.json")) {
        if s.contains("\"oauthAccount\"") {
            return (true, "Signed in (Claude account)".into());
        }
        if s.contains("\"primaryApiKey\"") {
            return (true, "API key".into());
        }
    }
    (false, "Not signed in — run `claude` once and use /login".into())
}

/// OpenCode keeps provider credentials in its own store, but its bundled Zen
/// models need no login at all, so an installed CLI is usable immediately.
fn opencode_auth() -> (bool, String) {
    let h = home();
    let auth = [
        h.join(".local").join("share").join("opencode").join("auth.json"),
        h.join(".config").join("opencode").join("auth.json"),
    ];
    if auth.iter().any(|p| p.is_file()) {
        return (true, "Signed in (OpenCode providers)".into());
    }
    (true, "Free Zen models · connect providers with `opencode auth login`".into())
}

fn codex_auth() -> (bool, String) {
    if std::env::var("OPENAI_API_KEY").map(|v| !v.is_empty()).unwrap_or(false) {
        return (true, "OPENAI_API_KEY".into());
    }
    let dir = std::env::var("CODEX_HOME").map(PathBuf::from).unwrap_or_else(|_| home().join(".codex"));
    if dir.join("auth.json").is_file() {
        return (true, "Signed in (ChatGPT / API key)".into());
    }
    (false, "Not signed in — run `codex login`".into())
}

fn status(id: &str, name: &str) -> ProviderStatus {
    let path = if id == "opencode" { opencode_resolve() } else { find_exe(id) };
    let version = path
        .as_ref()
        .and_then(|p| run_capture(p, &["--version"], Duration::from_secs(12)).ok())
        .map(|v| v.lines().next().unwrap_or("").trim().to_string())
        .filter(|v| !v.is_empty());
    let (authenticated, auth_hint) = match id {
        "claude" => claude_auth(),
        "codex" => codex_auth(),
        _ => opencode_auth(),
    };
    ProviderStatus {
        id: id.into(),
        name: name.into(),
        installed: path.is_some(),
        path: path.map(|p| p.to_string_lossy().to_string()),
        version,
        authenticated,
        auth_hint,
    }
}

#[tauri::command]
pub async fn detect_providers() -> Result<Vec<ProviderStatus>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let a = std::thread::spawn(|| status("claude", "Claude Code"));
        let b = std::thread::spawn(|| status("codex", "Codex"));
        let c = std::thread::spawn(|| status("opencode", "OpenCode"));
        vec![a.join().ok(), b.join().ok(), c.join().ok()].into_iter().flatten().collect()
    })
    .await
    .map_err(|e| e.to_string())
}

fn resolve(provider: &str, executable: Option<String>) -> Result<PathBuf, String> {
    if !matches!(provider, "claude" | "codex" | "opencode") {
        return Err(format!("Unknown CLI provider {provider}"));
    }
    match executable.filter(|s| !s.trim().is_empty()) {
        Some(p) => Ok(PathBuf::from(p.trim())),
        None => {
            if provider == "opencode" {
                opencode_resolve().ok_or_else(|| format!("{provider} is not installed"))
            } else {
                find_exe(provider).ok_or_else(|| format!("{provider} is not installed"))
            }
        }
    }
}

#[tauri::command]
pub fn open_login_terminal(provider: String, executable: Option<String>) -> Result<(), String> {
    let exe = resolve(&provider, executable)?;
    let sub = if provider == "codex" { " login" } else { "" };
    #[cfg(windows)]
    {
        let line = format!(
            "/C start \"Creatorz - {provider} login\" cmd /K \"\"{}\"{sub}\"",
            exe.display()
        );
        Command::new("cmd")
            .raw_arg(line)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        let script = format!(
            "tell application \"Terminal\"\nactivate\ndo script \"'{}'{sub}\"\nend tell",
            exe.display()
        );
        Command::new("osascript").args(["-e", &script]).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let cmdline = format!("'{}'{sub}; exec $SHELL", exe.display());
        let terms: [(&str, &[&str]); 4] = [
            ("x-terminal-emulator", &["-e", "sh", "-c"]),
            ("gnome-terminal", &["--", "sh", "-c"]),
            ("konsole", &["-e", "sh", "-c"]),
            ("xterm", &["-e", "sh", "-c"]),
        ];
        let mut ok = false;
        for (t, a) in terms {
            if Command::new(t).args(a).arg(&cmdline).spawn().is_ok() {
                ok = true;
                break;
            }
        }
        if !ok {
            return Err("No terminal emulator found".into());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn install_mcp(target: String, executable: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cli = resolve(&target, executable)?;
        let me = crate::bridge::current_exe_string();
        let t = Duration::from_secs(40);
        let out = if target == "claude" {
            let _ = run_capture(&cli, &["mcp", "remove", "--scope", "user", "creatorz"], t);
            run_capture(&cli, &["mcp", "add", "--scope", "user", "creatorz", "--", &me, "--mcp"], t)
        } else {
            let _ = run_capture(&cli, &["mcp", "remove", "creatorz"], t);
            let out = run_capture(&cli, &["mcp", "add", "creatorz", "--", &me, "--mcp"], t)?;
            // Codex rejects non-read-only MCP tools when its approval policy is "never" unless the
            // server is pre-approved; persist that for the Creatorz server only.
            approve_codex_server("creatorz")?;
            Ok(out)
        };
        out
    })
    .await
    .map_err(|e| e.to_string())?
}

fn codex_home() -> PathBuf {
    std::env::var("CODEX_HOME").map(PathBuf::from).unwrap_or_else(|_| home().join(".codex"))
}

/// Adds `default_tools_approval_mode = "approve"` (and a long tool timeout) to `[mcp_servers.<name>]`.
fn approve_codex_server(name: &str) -> Result<(), String> {
    let path = codex_home().join("config.toml");
    let text = std::fs::read_to_string(&path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let header = format!("[mcp_servers.{name}]");
    let mut lines: Vec<String> = text.lines().map(|l| l.to_string()).collect();
    let Some(start) = lines.iter().position(|l| l.trim() == header) else {
        return Err(format!("{header} not found in {}", path.display()));
    };
    let end = lines[start + 1..]
        .iter()
        .position(|l| l.trim_start().starts_with('['))
        .map(|i| start + 1 + i)
        .unwrap_or(lines.len());
    let has = |key: &str, lines: &[String]| lines[start + 1..end].iter().any(|l| l.trim_start().starts_with(key));
    let mut insert: Vec<String> = vec![];
    if !has("default_tools_approval_mode", &lines) {
        insert.push("default_tools_approval_mode = \"approve\"".into());
    }
    if !has("tool_timeout_sec", &lines) {
        insert.push("tool_timeout_sec = 900".into());
    }
    if insert.is_empty() {
        return Ok(());
    }
    for (i, l) in insert.into_iter().enumerate() {
        lines.insert(start + 1 + i, l);
    }
    let mut out = lines.join("\n");
    out.push('\n');
    std::fs::write(&path, out).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

#[derive(Serialize)]
pub struct LocalModel {
    id: String,
    label: String,
    description: String,
    efforts: Vec<String>,
    default_effort: Option<String>,
    context_window: Option<u64>,
    /// Section of the model list the entry belongs to
    group: Option<String>,
}

#[derive(Serialize)]
pub struct LocalModels {
    claude: Vec<LocalModel>,
    codex: Vec<LocalModel>,
    /// Model ids listed by `opencode models` (provider/model).
    opencode: Vec<LocalModel>,
    /// "live" (`codex debug models`), "cache" (`models_cache.json`) or "none"
    codex_source: String,
    /// Unix ms of the Codex catalog refresh (live) or of the cache file
    codex_fetched_at: Option<u64>,
    /// The `model` set in Claude Code's settings.json, if any
    claude_configured: Option<String>,
}

fn s(v: &serde_json::Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or_default().to_string()
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Parse a Codex model catalog (`{ "models": [...] }`, the format of both `codex debug models` and the cache).
fn codex_catalog(v: &serde_json::Value) -> Vec<LocalModel> {
    let mut list: Vec<&serde_json::Value> = v.get("models").and_then(|m| m.as_array()).map(|a| a.iter().collect()).unwrap_or_default();
    list.sort_by_key(|m| m.get("priority").and_then(|p| p.as_i64()).unwrap_or(999));
    let mut out = vec![];
    for m in list {
        let id = s(m, "slug");
        if id.is_empty() || s(m, "visibility") == "hide" {
            continue;
        }
        let efforts = m
            .get("supported_reasoning_levels")
            .and_then(|l| l.as_array())
            .map(|a| a.iter().filter_map(|x| x.get("effort").and_then(|e| e.as_str()).map(String::from)).collect())
            .unwrap_or_default();
        out.push(LocalModel {
            label: if s(m, "display_name").is_empty() { id.clone() } else { s(m, "display_name") },
            description: s(m, "description"),
            efforts,
            default_effort: m.get("default_reasoning_level").and_then(|x| x.as_str()).map(String::from),
            context_window: m.get("context_window").and_then(|x| x.as_u64()),
            group: Some("Your ChatGPT plan".into()),
            id,
        });
    }
    out
}

/// Fresh Codex catalog: `codex debug models` refreshes it from OpenAI (falls back to the bundled one
/// when offline). The on-disk cache is used when the CLI cannot run.
fn codex_models(refresh: bool, executable: Option<String>) -> (Vec<LocalModel>, String, Option<u64>) {
    if refresh {
        if let Ok(exe) = resolve("codex", executable) {
            if let Ok(out) = run_capture_limit(&exe, &["debug", "models"], Duration::from_secs(45), 32 * 1024 * 1024) {
                if let Some(start) = out.find('{') {
                    if let Ok(v) = serde_json::from_str::<serde_json::Value>(&out[start..]) {
                        let list = codex_catalog(&v);
                        if !list.is_empty() {
                            return (list, "live".into(), Some(now_ms()));
                        }
                    }
                }
            }
        }
    }
    let path = codex_home().join("models_cache.json");
    if let Ok(raw) = std::fs::read_to_string(&path) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            let list = codex_catalog(&v);
            if !list.is_empty() {
                let at = std::fs::metadata(&path).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64);
                return (list, "cache".into(), at);
            }
        }
    }
    (vec![], "none".into(), None)
}

/// Models that only this machine knows about: the extra options Claude Code caches for the account,
/// the model pinned in settings.json and the alias overrides (ANTHROPIC_DEFAULT_*_MODEL). The full
/// Claude lineup (aliases + every version) is merged in by the frontend from the live catalog.
fn claude_models() -> (Vec<LocalModel>, Option<String>) {
    let mut out: Vec<LocalModel> = vec![];
    let push = |out: &mut Vec<LocalModel>, id: String, label: String, description: String| {
        let id = id.trim().to_string();
        if !id.is_empty() && !out.iter().any(|m| m.id == id) {
            out.push(LocalModel { label: if label.is_empty() { id.clone() } else { label }, description, efforts: vec![], default_effort: None, context_window: None, group: Some("From your Claude Code".into()), id });
        }
    };
    let cfg_dir = std::env::var("CLAUDE_CONFIG_DIR").map(PathBuf::from).ok();
    let state = cfg_dir.as_ref().map(|d| d.join(".claude.json")).unwrap_or_else(|| home().join(".claude.json"));
    if let Ok(raw) = std::fs::read_to_string(state) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            for o in v.get("additionalModelOptionsCache").and_then(|x| x.as_array()).cloned().unwrap_or_default() {
                push(&mut out, s(&o, "value"), s(&o, "label"), s(&o, "description"));
            }
        }
    }
    let mut configured = None;
    let mut env_block = serde_json::Map::new();
    let settings = cfg_dir.unwrap_or_else(|| home().join(".claude")).join("settings.json");
    if let Ok(raw) = std::fs::read_to_string(settings) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            let m = s(&v, "model");
            if !m.is_empty() {
                configured = Some(m.clone());
                push(&mut out, m, String::new(), "Set as the model in your Claude Code settings".into());
            }
            if let Some(e) = v.get("env").and_then(|e| e.as_object()) {
                env_block = e.clone();
            }
        }
    }
    for (var, what) in [
        ("ANTHROPIC_MODEL", "ANTHROPIC_MODEL"),
        ("ANTHROPIC_DEFAULT_MODEL", "ANTHROPIC_DEFAULT_MODEL"),
        ("ANTHROPIC_DEFAULT_FABLE_MODEL", "what `fable` resolves to"),
        ("ANTHROPIC_DEFAULT_OPUS_MODEL", "what `opus` resolves to"),
        ("ANTHROPIC_DEFAULT_SONNET_MODEL", "what `sonnet` resolves to"),
        ("ANTHROPIC_DEFAULT_HAIKU_MODEL", "what `haiku` resolves to"),
    ] {
        let val = std::env::var(var).ok().filter(|x| !x.trim().is_empty()).or_else(|| env_block.get(var).and_then(|x| x.as_str()).map(String::from));
        if let Some(val) = val {
            push(&mut out, val, String::new(), format!("Pinned by {what}"));
        }
    }
    (out, configured)
}

/// Every model the installed OpenCode instance can run, in its own order.
fn opencode_models(executable: Option<String>) -> Vec<LocalModel> {
    let Ok(exe) = resolve("opencode", executable) else { return vec![] };
    let Ok(out) = run_capture_limit(&exe, &["models"], Duration::from_secs(25), 2 * 1024 * 1024) else { return vec![] };
    let mut seen = std::collections::HashSet::new();
    let mut list = Vec::new();
    for line in out.lines() {
        let id = line.trim();
        if id.is_empty() || id.contains(' ') || !id.contains('/') || !seen.insert(id.to_string()) {
            continue;
        }
        let provider = id.split('/').next().unwrap_or("OpenCode").to_string();
        list.push(LocalModel {
            id: id.to_string(),
            label: id.to_string(),
            description: String::new(),
            efforts: vec![],
            default_effort: None,
            context_window: None,
            group: Some(format!("OpenCode · {provider}")),
        });
    }
    list
}

/// Models of the local CLIs. With `refresh`, Codex's catalog is fetched again through the CLI.
#[tauri::command]
pub async fn local_models(refresh: Option<bool>, codex_executable: Option<String>) -> Result<LocalModels, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (codex, codex_source, codex_fetched_at) = codex_models(refresh.unwrap_or(true), codex_executable);
        let (claude, claude_configured) = claude_models();
        let opencode = opencode_models(None);
        LocalModels { claude, codex, opencode, codex_source, codex_fetched_at, claude_configured }
    })
    .await
    .map_err(|e| e.to_string())
}
