#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;

use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone)]
pub struct Progress {
    phase: String,
    percent: f64,
    detail: String,
}

#[derive(Serialize)]
pub struct Config {
    name: &'static str,
    version: &'static str,
    msi: &'static str,
    url_configured: bool,
    hash_required: bool,
    default_dir: String,
}

#[derive(Deserialize)]
pub struct InstallOptions {
    dir: String,
    desktop_shortcut: bool,
    start_menu: bool,
    launch: bool,
}

fn emit(app: &AppHandle, phase: &str, percent: f64, detail: impl Into<String>) {
    let _ = app.emit(
        "setup://progress",
        Progress { phase: phase.into(), percent, detail: detail.into() },
    );
}

fn ps(script: &str) -> Result<String, String> {
    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script])
        .output()
        .map_err(|e| format!("PowerShell: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() { text } else { err });
    }
    Ok(text)
}

fn default_dir() -> String {
    std::env::var("LOCALAPPDATA")
        .map(|p| format!("{p}\\Programs\\Creatorz"))
        .unwrap_or_else(|_| "C:\\Program Files\\Creatorz".into())
}

#[tauri::command]
fn setup_config() -> Config {
    Config {
        name: config::APP_NAME,
        version: config::APP_VERSION,
        msi: config::MSI_FILE,
        url_configured: !config::RELEASE_URL.contains("OWNER/REPOSITORY"),
        hash_required: !config::SHA256.is_empty(),
        default_dir: default_dir(),
    }
}

#[tauri::command]
async fn pick_dir(current: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let start = if current.trim().is_empty() { default_dir() } else { current };
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; \
             $d.Description = 'Choose where Creatorz is installed'; $d.SelectedPath = '{}'; \
             if ($d.ShowDialog() -eq 'OK') {{ $d.SelectedPath }}",
            start.replace('\'', "''")
        );
        let out = ps(&script)?;
        Ok(if out.is_empty() { None } else { Some(out) })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn sha256_file(path: &Path) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn download(app: &AppHandle, dest: &Path) -> Result<(), String> {
    emit(app, "download", 1.0, "Contacting GitHub…");
    let res = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(20))
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .get(config::RELEASE_URL)
        .set("User-Agent", "Creatorz-Setup")
        .call()
        .map_err(|e| format!("Download failed: {e}"))?;
    let total = res
        .header("content-length")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0);
    if total > 0 && total > 2 * 1024 * 1024 * 1024 {
        return Err("The download is larger than 2 GB".into());
    }
    let mut reader = res.into_reader();
    let mut file = std::fs::File::create(dest).map_err(|e| format!("Cannot write the MSI: {e}"))?;
    let mut done: u64 = 0;
    let mut last_emit = 0u64;
    let mut buf = [0u8; 128 * 1024];
    loop {
        let n = reader.read(&mut buf).map_err(|e| format!("Download interrupted: {e}"))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        done += n as u64;
        if done - last_emit > 256 * 1024 {
            last_emit = done;
            let pct = if total > 0 { (done as f64 / total as f64) * 78.0 } else { 40.0 };
            let mb = done as f64 / (1024.0 * 1024.0);
            emit(app, "download", pct, if total > 0 {
                format!("{mb:.1} MB of {:.1} MB", total as f64 / (1024.0 * 1024.0))
            } else {
                format!("{mb:.1} MB downloaded")
            });
        }
    }
    emit(app, "download", 80.0, "Download complete");
    Ok(())
}

fn create_shortcut(exe: &Path, link: &Path) -> Result<(), String> {
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $sc = $ws.CreateShortcut('{}'); \
         $sc.TargetPath = '{}'; \
         $sc.WorkingDirectory = '{}'; \
         $sc.IconLocation = '{}'; \
         $sc.Description = 'Creatorz · AI studio for game assets'; \
         $sc.Save()",
        link.display(),
        exe.display(),
        exe.parent().unwrap_or(Path::new(".")).display(),
        exe.display()
    );
    ps(&script).map(|_| ())
}

/// Offline package: an MSI shipped next to the setup executable wins over the network.
fn local_msi() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    [
        dir.join(config::MSI_FILE),
        dir.join("resources").join(config::MSI_FILE),
        dir.join("..").join(config::MSI_FILE),
    ]
    .into_iter()
    .find(|p| p.exists())
}

fn install_msi(app: &AppHandle, msi: &Path, dir: &Path) -> Result<(), String> {
    emit(app, "install", 81.0, "Windows Installer is applying the package…");
    std::fs::create_dir_all(dir).map_err(|e| format!("Cannot create the install folder: {e}"))?;
    let mut cmd = Command::new("msiexec");
    cmd.arg("/i").arg(msi).arg("/qn").arg("/norestart").arg("/L*v");
    let log = std::env::temp_dir().join("creatorz-install.log");
    cmd.arg(&log);
    cmd.arg(format!("INSTALLDIR={}", dir.display()));
    cmd.arg("CREATEDESKTOPSHORTCUT=0");
    let mut child = cmd.spawn().map_err(|e| format!("Cannot start msiexec: {e}"))?;
    emit(app, "install", 86.0, "Copying files…");
    let status = child.wait().map_err(|e| e.to_string())?;
    let code = status.code().unwrap_or(-1);
    // 0 = success, 3010 = success, reboot required.
    if code != 0 && code != 3010 {
        return Err(format!(
            "Windows Installer returned {code}. The log is at {}",
            log.display()
        ));
    }
    emit(app, "install", 94.0, "Files installed");
    Ok(())
}

#[tauri::command]
async fn install(app: AppHandle, opts: InstallOptions) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !config::RELEASE_URL.starts_with("https://") {
            return Err("RELEASE_URL in src-tauri/src/config.rs must be an https:// URL".into());
        }
        let dir = PathBuf::from(opts.dir.trim());
        if opts.dir.trim().is_empty() {
            return Err("Choose an install folder".into());
        }
        if !dir.is_absolute() {
            return Err("The install folder must be an absolute path".into());
        }
        let bundled = local_msi();
        let msi = bundled
            .clone()
            .unwrap_or_else(|| std::env::temp_dir().join(config::MSI_FILE));
        if bundled.is_some() {
            emit(&app, "download", 80.0, "Using the offline package shipped with this setup");
        } else {
            download(&app, &msi)?;
        }

        if !config::SHA256.is_empty() {
            emit(&app, "verify", 79.0, "Verifying the signature…");
            let got = sha256_file(&msi)?;
            if !got.eq_ignore_ascii_case(config::SHA256.trim()) {
                let _ = std::fs::remove_file(&msi);
                return Err(format!("SHA-256 mismatch (got {got}). The download was discarded."));
            }
            emit(&app, "verify", 80.0, "Checksum verified");
        }

        install_msi(&app, &msi, &dir)?;
        if bundled.is_none() {
            let _ = std::fs::remove_file(&msi);
        }

        let exe = dir.join(config::APP_EXE);
        if !exe.exists() {
            return Err(format!(
                "The install finished but {} was not found. Check the install folder.",
                exe.display()
            ));
        }

        emit(&app, "shortcuts", 96.0, "Creating shortcuts…");
        if opts.desktop_shortcut {
            let desktop = std::env::var("USERPROFILE")
                .map(|p| PathBuf::from(p).join("Desktop"))
                .map_err(|_| "USERPROFILE is not set")?;
            let link = desktop.join(format!("{}.lnk", config::APP_NAME));
            if let Err(e) = create_shortcut(&exe, &link) {
                emit(&app, "shortcuts", 97.0, format!("Desktop shortcut skipped: {e}"));
            }
        }
        if !opts.start_menu {
            // The MSI creates it; remove the per-user and all-users copies when the option is off.
            let script = format!(
                "$paths = @(\"$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\{0}.lnk\", \
                 \"$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\{0}.lnk\"); \
                 foreach ($p in $paths) {{ if (Test-Path $p) {{ Remove-Item $p -Force }} }}",
                config::APP_NAME
            );
            let _ = ps(&script);
        }

        emit(&app, "done", 100.0, "Creatorz is installed");
        if opts.launch {
            let _ = Command::new(&exe).spawn();
        }
        Ok(exe.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn launch(dir: String) -> Result<(), String> {
    let exe = PathBuf::from(dir).join(config::APP_EXE);
    Command::new(&exe)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Cannot launch {}: {e}", exe.display()))
}

#[tauri::command]
fn open_release() {
    let _ = Command::new("cmd").args(["/C", "start", "", config::RELEASE_PAGE]).spawn();
}

#[tauri::command]
fn close_window(window: tauri::Window) {
    let _ = window.close();
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            setup_config,
            pick_dir,
            install,
            launch,
            open_release,
            close_window
        ])
        .run(tauri::generate_context!())
        .expect("Creatorz Setup failed to start");
}
