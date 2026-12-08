//! Bridges to MCP-capable AI tools installed on this machine.
//!
//! Creatorz already exposes an MCP server (`creatorz --mcp`). Every client below launches that
//! command and reads a config file of its own; this module resolves those paths per platform,
//! reports what is installed, and writes the `creatorz` entry with a backup of the previous file.
//!
//! Formats are the ones documented by each client:
//! - Claude Desktop, Freebuff, Devin, Copilot, Cursor, Cline, Windsurf: `mcpServers`
//! - VS Code (Local harness): `servers`
//! - Zed: `context_servers`
//! - OpenCode v2: `mcp.servers.<name>` with a `local` transport

use serde_json::{json, Map, Value};
use std::path::PathBuf;

struct Target {
    id: &'static str,
    path: PathBuf,
    key: &'static [&'static str],
}

fn home() -> Option<PathBuf> {
    dirs::home_dir()
}

fn appdata() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(PathBuf::from)
}

fn is_windows() -> bool {
    cfg!(windows)
}

/// Resolve the clients we can write to on this platform.
fn targets() -> Vec<Target> {
    let mut out = Vec::new();
    let Some(home) = home() else { return out };
    let appdata = appdata();

    if let Some(config) = dirs::config_dir() {
        out.push(Target {
            id: "zed",
            path: config.join("zed").join("settings.json"),
            key: &["context_servers", "creatorz"],
        });
    }
    if is_windows() {
        if let Some(a) = &appdata {
            out.push(Target {
                id: "zed",
                path: a.join("Zed").join("settings.json"),
                key: &["context_servers", "creatorz"],
            });
            out.push(Target {
                id: "claude-desktop",
                path: a.join("Claude").join("claude_desktop_config.json"),
                key: &["mcpServers", "creatorz"],
            });
            out.push(Target {
                id: "vscode",
                path: a.join("Code").join("User").join("mcp.json"),
                key: &["servers", "creatorz"],
            });
            out.push(Target {
                id: "cline",
                path: a.join("Code").join("User").join("globalStorage").join("saoudrizwan.claude-dev").join("settings").join("cline_mcp_settings.json"),
                key: &["mcpServers", "creatorz"],
            });
            out.push(Target {
                id: "devin",
                path: a.join("devin").join("mcp_config.json"),
                key: &["mcpServers", "creatorz"],
            });
        }
    } else if cfg!(target_os = "macos") {
        out.push(Target {
            id: "claude-desktop",
            path: home.join("Library").join("Application Support").join("Claude").join("claude_desktop_config.json"),
            key: &["mcpServers", "creatorz"],
        });
        out.push(Target {
            id: "vscode",
            path: home.join("Library").join("Application Support").join("Code").join("User").join("mcp.json"),
            key: &["servers", "creatorz"],
        });
        out.push(Target {
            id: "devin",
            path: home.join(".config").join("devin").join("mcp_config.json"),
            key: &["mcpServers", "creatorz"],
        });
    } else {
        out.push(Target {
            id: "claude-desktop",
            path: home.join(".config").join("Claude").join("claude_desktop_config.json"),
            key: &["mcpServers", "creatorz"],
        });
        out.push(Target {
            id: "vscode",
            path: home.join(".config").join("Code").join("User").join("mcp.json"),
            key: &["servers", "creatorz"],
        });
        out.push(Target {
            id: "devin",
            path: home.join(".config").join("devin").join("mcp_config.json"),
            key: &["mcpServers", "creatorz"],
        });
    }

    // OpenCode v2 reads opencode.json(c); keep an existing file's extension instead of
    // creating a second config next to it.
    let opencode_dir = home.join(".config").join("opencode");
    let opencode_file = if opencode_dir.join("opencode.json").exists() {
        "opencode.json"
    } else if opencode_dir.join("opencode.jsonc").exists() {
        "opencode.jsonc"
    } else {
        "opencode.json"
    };
    out.push(Target {
        id: "opencode",
        path: opencode_dir.join(opencode_file),
        key: &["mcp", "servers", "creatorz"],
    });
    out.push(Target {
        id: "freebuff",
        path: home.join(".agents").join("mcp.json"),
        key: &["mcpServers", "creatorz"],
    });
    out.push(Target {
        id: "antigravity",
        path: home.join(".gemini").join("config").join("mcp_config.json"),
        key: &["mcpServers", "creatorz"],
    });
    out.push(Target {
        id: "copilot",
        path: home.join(".copilot").join("mcp-config.json"),
        key: &["mcpServers", "creatorz"],
    });
    out.push(Target {
        id: "cursor",
        path: home.join(".cursor").join("mcp.json"),
        key: &["mcpServers", "creatorz"],
    });
    out.push(Target {
        id: "windsurf",
        path: home.join(".codeium").join("windsurf").join("mcp_config.json"),
        key: &["mcpServers", "creatorz"],
    });
    out
}

const BINARIES: &[(&str, &[&str])] = &[
    ("claude", &["claude"]),
    ("codex", &["codex"]),
    ("opencode", &["opencode"]),
    ("freebuff", &["freebuff"]),
    ("devin", &["devin"]),
    ("copilot", &["copilot", "gh"]),
    ("cursor", &["cursor"]),
    ("vscode", &["code", "code-insiders"]),
    ("zed", &["zed"]),
    ("windsurf", &["windsurf"]),
];

/// Strip `//` and `/* */` comments so JSONC files (OpenCode, Zed) can be merged, keeping strings intact.
fn strip_jsonc(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    let mut in_string = false;
    let mut escaped = false;
    while i < bytes.len() {
        let c = bytes[i] as char;
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            i += 1;
            continue;
        }
        if c == '"' {
            in_string = true;
            out.push(c);
            i += 1;
        } else if c == '/' && i + 1 < bytes.len() && bytes[i + 1] == b'/' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
        } else if c == '/' && i + 1 < bytes.len() && bytes[i + 1] == b'*' {
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
        } else {
            out.push(c);
            i += 1;
        }
    }
    out
}

/// Remove commas that only precede a closing brace/bracket, outside strings.
fn strip_trailing_commas(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut in_string = false;
    let mut escaped = false;
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i] as char;
        if in_string {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_string = false;
            }
            i += 1;
            continue;
        }
        if c == '"' {
            in_string = true;
            out.push(c);
            i += 1;
        } else if c == ',' {
            let mut j = i + 1;
            while j < bytes.len() && (bytes[j] as char).is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && (bytes[j] == b'}' || bytes[j] == b']') {
                i += 1; // drop the comma, keep the whitespace
            } else {
                out.push(c);
                i += 1;
            }
        } else {
            out.push(c);
            i += 1;
        }
    }
    out
}

fn read_object(path: &PathBuf) -> Result<Map<String, Value>, String> {
    if !path.exists() {
        return Ok(Map::new());
    }
    let raw = std::fs::read_to_string(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    if raw.trim().is_empty() {
        return Ok(Map::new());
    }
    let cleaned = strip_jsonc(&raw);
    // A trailing comma is tolerated by JSONC but not by serde.
    let cleaned = strip_trailing_commas(&cleaned);
    match serde_json::from_str::<Value>(&cleaned) {
        Ok(Value::Object(map)) => Ok(map),
        Ok(_) => Err(format!("{} does not contain a JSON object", path.display())),
        Err(e) => Err(format!("{} is not valid JSON ({e}); left untouched, fix it by hand then retry", path.display())),
    }
}

fn deep_set(root: &mut Map<String, Value>, key: &[&str], value: Value) {
    let Some((first, rest)) = key.split_first() else { return };
    if rest.is_empty() {
        root.insert((*first).to_string(), value);
        return;
    }
    let entry = root.entry((*first).to_string()).or_insert_with(|| json!({}));
    if !entry.is_object() {
        *entry = json!({});
    }
    if let Value::Object(map) = entry {
        deep_set(map, rest, value);
    }
}

fn deep_has(root: &Map<String, Value>, key: &[&str]) -> bool {
    let Some((first, rest)) = key.split_first() else { return false };
    match root.get(*first) {
        Some(Value::Object(map)) => {
            if rest.is_empty() {
                true
            } else {
                deep_has(map, rest)
            }
        }
        _ => false,
    }
}

fn find(id: &str) -> Result<Target, String> {
    targets().into_iter().find(|t| t.id == id).ok_or_else(|| format!("No configuration path for \"{id}\" on this system"))
}

/// OpenCode is often installed outside PATH: the Git Bash installer uses ~/.opencode/bin, the
/// Windows desktop app bundles its CLI under %APPDATA% or %LOCALAPPDATA%, and package managers
/// add wrappers elsewhere. Check PATH first, then the documented install locations.
fn find_opencode() -> Option<String> {
    let exe = if cfg!(windows) { "opencode.exe" } else { "opencode" };
    if let Ok(path) = which::which("opencode") {
        return Some(path.to_string_lossy().to_string());
    }
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(home) = home() {
        for dir in [".opencode/bin", ".bun/bin", ".local/bin", "scoop/shims"] {
            candidates.push(home.join(dir).join(exe));
        }
    }
    if let Some(a) = appdata() {
        candidates.push(a.join("npm").join("opencode.cmd"));
        candidates.push(a.join("ai.opencode.desktop").join("bin").join(exe));
        // The desktop app stages each version's bundled CLI in its own folder.
        if let Ok(entries) = std::fs::read_dir(a.join("ai.opencode.desktop").join("cli")) {
            for entry in entries.flatten() {
                candidates.push(entry.path().join("opencode.exe"));
                candidates.push(entry.path().join("opencode-cli.exe"));
            }
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        // Do not fall back to the Electron shell: it opens the GUI, not an MCP stdio server.
        candidates.push(local.join("Programs").join("OpenCode").join("opencode.exe"));
        candidates.push(local.join("Programs").join("opencode").join("opencode.exe"));
    }
    #[cfg(target_os = "macos")]
    candidates.push(PathBuf::from("/Applications/OpenCode.app/Contents/Resources/opencode-cli"));
    candidates.into_iter().find(|path| path.is_file()).map(|path| path.to_string_lossy().to_string())
}

fn detect_executable(id: &str) -> Option<String> {
    if id == "opencode" {
        if let Some(path) = find_opencode() {
            return Some(path);
        }
    }
    BINARIES
        .iter()
        .find(|(bin, _)| *bin == id)
        .and_then(|(_, names)| names.iter().find_map(|name| which::which(name).ok().map(|p| p.to_string_lossy().to_string())))
}

/// Status of every known client: path, whether the file and its folder exist, whether `creatorz`
/// is already configured, and whether the CLI/app was found in PATH.
#[tauri::command]
pub fn bridges_status() -> Value {
    // Zed is listed twice on Windows (config dir and %APPDATA%); keep the path that exists first.
    let mut all = targets();
    all.sort_by_key(|t| !t.path.exists());
    let mut seen = std::collections::HashSet::new();
    let list: Vec<Value> = all
        .into_iter()
        .filter(|t| seen.insert(t.id.to_string()))
        .map(|t| {
            let configured = read_object(&t.path).map(|o| deep_has(&o, t.key)).unwrap_or(false);
            let exe = detect_executable(t.id);
            json!({
                "id": t.id,
                "path": t.path.to_string_lossy(),
                "exists": t.path.exists(),
                "parentExists": t.path.parent().map(|p| p.exists()).unwrap_or(false),
                "configured": configured,
                "executable": exe,
            })
        })
        .collect();
    json!({ "targets": list, "platform": std::env::consts::OS })
}

/// Write the `creatorz` MCP entry for one client. The previous file is copied to `<path>.creatorz.bak`.
#[tauri::command]
pub fn bridge_apply(id: String, entry: Value) -> Result<Value, String> {
    let target = find(&id)?;
    if !entry.is_object() {
        return Err("The MCP entry must be a JSON object".into());
    }
    let mut root = read_object(&target.path)?;
    let backup = if target.path.exists() {
        let bak = target.path.with_extension(format!(
            "{}creatorz.bak",
            target.path.extension().and_then(|e| e.to_str()).map(|e| format!("{e}.")).unwrap_or_default()
        ));
        std::fs::copy(&target.path, &bak).map_err(|e| format!("cannot back up {}: {e}", target.path.display()))?;
        Some(bak.to_string_lossy().to_string())
    } else {
        None
    };
    deep_set(&mut root, target.key, entry);
    if let Some(parent) = target.path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
    }
    let text = serde_json::to_string_pretty(&Value::Object(root)).map_err(|e| e.to_string())?;
    std::fs::write(&target.path, format!("{text}\n")).map_err(|e| format!("cannot write {}: {e}", target.path.display()))?;
    Ok(json!({ "path": target.path.to_string_lossy(), "backup": backup, "bytes": text.len() }))
}

/// Remove the `creatorz` entry, leaving everything else in the file alone.
#[tauri::command]
pub fn bridge_remove(id: String) -> Result<Value, String> {
    let target = find(&id)?;
    let mut root = read_object(&target.path)?;
    let Some((first, rest)) = target.key.split_first() else { return Err("invalid key".into()) };
    fn remove(map: &mut Map<String, Value>, key: &[&str]) {
        if key.len() == 1 {
            map.remove(key[0]);
            return;
        }
        if let Some(Value::Object(child)) = map.get_mut(key[0]) {
            remove(child, &key[1..]);
        }
    }
    if rest.is_empty() {
        root.remove(*first);
    } else if let Some(Value::Object(parent)) = root.get_mut(*first) {
        remove(parent, rest);
    }
    let text = serde_json::to_string_pretty(&Value::Object(root)).map_err(|e| e.to_string())?;
    std::fs::write(&target.path, format!("{text}\n")).map_err(|e| format!("cannot write {}: {e}", target.path.display()))?;
    Ok(json!({ "path": target.path.to_string_lossy() }))
}

/// Open a bridge config file in the user's editor / explorer.
#[tauri::command]
pub fn bridge_reveal(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let target = find(&id)?;
    if target.path.exists() {
        app.opener().reveal_item_in_dir(target.path).map_err(|e| e.to_string())
    } else if let Some(parent) = target.path.parent() {
        let _ = std::fs::create_dir_all(parent);
        app.opener().open_path(parent.to_string_lossy().to_string(), None::<&str>).map_err(|e| e.to_string())
    } else {
        Err("No folder for this client".into())
    }
}

use tauri_plugin_opener::OpenerExt;

/// Opens a documentation page in the system browser (the webview cannot open a new window).
#[tauri::command]
pub fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http(s) links can be opened".into());
    }
    app.opener().open_url(&url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jsonc_comments_are_stripped_outside_strings() {
        let src = "{\n  // a comment\n  \"url\": \"http://x//y\", /* inline */\n  \"n\": 1\n}";
        let cleaned = strip_jsonc(src);
        let v: Value = serde_json::from_str(&cleaned).unwrap();
        assert_eq!(v["url"], "http://x//y");
        assert_eq!(v["n"], 1);
    }

    #[test]
    fn jsonc_trailing_commas_are_removed_outside_strings() {
        let src = "{\n  \"a\": [1, 2,],\n  \"b\": {\"text\": \"keep,}\",},\n}";
        let cleaned = strip_trailing_commas(src);
        let v: Value = serde_json::from_str(&cleaned).unwrap();
        assert_eq!(v["a"][1], 2);
        assert_eq!(v["b"]["text"], "keep,}");
    }

    #[test]
    fn nested_keys_are_created_and_detected() {
        let mut root = Map::new();
        deep_set(&mut root, &["mcp", "servers", "creatorz"], json!({ "type": "local" }));
        assert!(deep_has(&root, &["mcp", "servers", "creatorz"]));
        assert_eq!(root["mcp"]["servers"]["creatorz"]["type"], "local");
    }
}
