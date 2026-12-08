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
    installed_version: Option<String>,
    installed_dir: Option<String>,
    /// true when a Creatorz install was found and its version differs from this setup
    update_available: bool,
    /// true when this setup is newer than the installed build
    is_newer: bool,
    user_data_dir: String,
    user_data_exists: bool,
}

#[derive(Deserialize, Serialize)]
struct InstalledApp {
    version: String,
    dir: Option<String>,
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

fn user_data_dir() -> String {
    std::env::var("APPDATA")
        .map(|p| format!("{p}\\com.creatorz.app"))
        .unwrap_or_else(|_| "%APPDATA%\\com.creatorz.app".into())
}

fn version_tuple(v: &str) -> Vec<u64> {
    v.trim_start_matches(['v', 'V'])
        .split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse().ok())
        .collect()
}

fn is_newer(current: &str, installed: &str) -> bool {
    let a = version_tuple(current);
    let b = version_tuple(installed);
    for i in 0..a.len().max(b.len()) {
        match a.get(i).unwrap_or(&0).cmp(b.get(i).unwrap_or(&0)) {
            std::cmp::Ordering::Greater => return true,
            std::cmp::Ordering::Less => return false,
            std::cmp::Ordering::Equal => {}
        }
    }
    false
}

fn versions_equal(a: &str, b: &str) -> bool {
    let x = version_tuple(a);
    let y = version_tuple(b);
    (0..3).all(|i| x.get(i).unwrap_or(&0) == y.get(i).unwrap_or(&0))
}

/// Reads the installed version from the MSI uninstall registration (DisplayVersion), then falls
/// back to the Creatorz.exe version metadata. This is the version Windows itself reports.
fn detect_installed() -> Option<InstalledApp> {
    let script = r#"$paths = @(
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$app = Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like 'Creatorz*' -and $_.DisplayName -notlike '*Setup*' } |
  Sort-Object DisplayVersion -Descending | Select-Object -First 1
if ($app) {
  $dir = [string]$app.InstallLocation
  if (-not $dir -and $app.DisplayIcon) {
    $icon = ([string]$app.DisplayIcon) -replace '"','' -replace ',\d+$',''
    if ($icon) { $dir = Split-Path -Parent $icon }
  }
  [pscustomobject]@{ version = [string]$app.DisplayVersion; dir = $dir } | ConvertTo-Json -Compress
}"#;
    if let Ok(text) = ps(script) {
        if !text.is_empty() {
            if let Ok(mut app) = serde_json::from_str::<InstalledApp>(&text) {
                if !app.version.trim().is_empty() {
                    if app.dir.as_deref().unwrap_or("").trim().is_empty() {
                        app.dir = None;
                    }
                    return Some(app);
                }
            }
        }
    }

    let local = std::env::var("LOCALAPPDATA").ok();
    let program_files = std::env::var("PROGRAMFILES").ok();
    let mut candidates: Vec<PathBuf> = vec![PathBuf::from(default_dir())];
    if let Some(p) = local {
        candidates.push(PathBuf::from(&p).join("Programs").join(config::APP_NAME));
        candidates.push(PathBuf::from(p).join(config::APP_NAME));
    }
    if let Some(p) = program_files {
        candidates.push(PathBuf::from(p).join(config::APP_NAME));
    }
    for dir in candidates {
        let exe = dir.join(config::APP_EXE);
        if !exe.exists() {
            continue;
        }
        let script = format!(
            "if (Test-Path -LiteralPath '{}') {{ (Get-Item -LiteralPath '{}').VersionInfo.ProductVersion }}",
            exe.display().to_string().replace('\'', "''"),
            exe.display().to_string().replace('\'', "''")
        );
        if let Ok(version) = ps(&script) {
            let version = version.trim().trim_start_matches(['v', 'V']).to_string();
            if !version.is_empty() {
                return Some(InstalledApp { version, dir: Some(dir.display().to_string()) });
            }
        }
    }
    None
}

fn creatorz_running() -> bool {
    let out = Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq Creatorz.exe", "/NH"])
        .output();
    out.map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains("creatorz.exe"))
        .unwrap_or(false)
}

#[tauri::command]
fn setup_config() -> Config {
    let installed = detect_installed();
    let dir = installed
        .as_ref()
        .and_then(|a| a.dir.clone())
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(default_dir);
    let data_dir = user_data_dir();
    Config {
        name: config::APP_NAME,
        version: config::APP_VERSION,
        msi: config::MSI_FILE,
        url_configured: !config::RELEASE_URL.contains("OWNER/REPOSITORY"),
        hash_required: !config::SHA256.is_empty(),
        default_dir: dir,
        update_available: installed.as_ref().map(|a| !versions_equal(&a.version, config::APP_VERSION)).unwrap_or(false),
        is_newer: installed.as_ref().map(|a| is_newer(config::APP_VERSION, &a.version)).unwrap_or(false),
        installed_version: installed.as_ref().map(|a| a.version.clone()),
        installed_dir: installed.and_then(|a| a.dir),
        user_data_exists: Path::new(&data_dir).exists(),
        user_data_dir: data_dir,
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
    let quote = |p: &Path| p.display().to_string().replace('\'', "''");
    let script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $sc = $ws.CreateShortcut('{}'); \
         $sc.TargetPath = '{}'; \
         $sc.WorkingDirectory = '{}'; \
         $sc.IconLocation = '{}'; \
         $sc.Description = 'Creatorz · AI studio for game assets'; \
         $sc.Save()",
        quote(link),
        quote(exe),
        quote(exe.parent().unwrap_or(Path::new("."))),
        quote(exe)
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
        if creatorz_running() {
            return Err("Creatorz is still open. Close it, then run the update again — this replaces the app files without touching your projects.".into());
        }
        let data_dir = user_data_dir();
        if Path::new(&data_dir).exists() {
            emit(&app, "download", 1.5, format!("Your projects and settings in {data_dir} will be kept"));
        }
        let previous = detect_installed();
        if let Some(old) = &previous {
            if let Some(old_dir) = &old.dir {
                if !old_dir.trim().is_empty() && Path::new(old_dir) != dir.as_path() {
                    emit(&app, "download", 2.0, format!("Creatorz {} is in {}; installing to a new folder keeps the old copy", old.version, old_dir));
                }
            }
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
        // Confirm the files on disk are the new build, not a leftover from the previous install.
        let check = format!(
            "(Get-Item -LiteralPath '{}').VersionInfo.ProductVersion",
            exe.display().to_string().replace('\'', "''")
        );
        if let Ok(got) = ps(&check) {
            let got = got.trim().trim_start_matches(['v', 'V']).to_string();
            if !got.is_empty() && !versions_equal(&got, config::APP_VERSION) {
                return Err(format!(
                    "Windows Installer finished but {} still reports version {got} (this setup is {}). Close any running Creatorz and try again.",
                    exe.display(),
                    config::APP_VERSION
                ));
            }
            if !got.is_empty() {
                emit(&app, "install", 95.0, format!("Creatorz {got} is in place"));
            }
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

        emit(&app, "done", 100.0, if previous.is_some() { "Creatorz is up to date — your projects and settings are untouched" } else { "Creatorz is installed" });
        if opts.launch {
            let _ = Command::new(&exe).spawn();
        }
        Ok(exe.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn launch(path: String) -> Result<(), String> {
    // install returns the exe path; older callers passed the install folder.
    let given = PathBuf::from(path);
    let exe = if given.extension().is_some() { given } else { given.join(config::APP_EXE) };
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

#[tauri::command]
fn minimize_window(window: tauri::Window) {
    let _ = window.minimize();
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            setup_config,
            pick_dir,
            install,
            launch,
            open_release,
            close_window,
            minimize_window
        ])
        .run(tauri::generate_context!())
        .expect("Creatorz Setup failed to start");
}
