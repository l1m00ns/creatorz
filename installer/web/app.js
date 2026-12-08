const $ = (id) => document.getElementById(id);
const tauri = window.__TAURI__;
const invoke = tauri?.core?.invoke;
const listen = tauri?.event?.listen;

const els = {
  options: $("step-options"),
  progress: $("step-progress"),
  done: $("step-done"),
  error: $("step-error"),
  dir: $("dir"),
  browse: $("browse"),
  desktop: $("desktop"),
  startmenu: $("startmenu"),
  launch: $("launch"),
  install: $("install-btn"),
  bar: $("bar-fill"),
  phase: $("phase-label"),
  percent: $("percent"),
  log: $("log"),
  steps: $("steps"),
  errorText: $("error-text"),
  donePath: $("done-path"),
  footer: $("footer-state"),
  warning: $("url-warning"),
};

let installedPath = "";
const PHASES = ["download", "verify", "install", "shortcuts"];

function show(which) {
  for (const key of ["options", "progress", "done", "error"]) els[key].hidden = key !== which;
}

function log(line) {
  els.log.textContent += `${els.log.textContent ? "\n" : ""}${line}`;
  els.log.scrollTop = els.log.scrollHeight;
}

function setPhase(phase) {
  const index = PHASES.indexOf(phase);
  for (const li of els.steps.querySelectorAll("li")) {
    const i = PHASES.indexOf(li.dataset.phase);
    li.classList.toggle("done", index >= 0 && i < index);
    li.classList.toggle("active", i === index);
  }
}

function setProgress(percent, phase, detail) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  els.bar.style.width = `${pct}%`;
  els.percent.textContent = `${Math.round(pct)}%`;
  if (phase) {
    setPhase(phase);
    els.phase.textContent =
      { download: "Downloading", verify: "Verifying", install: "Installing", shortcuts: "Finishing", done: "Installed" }[phase] ?? phase;
  }
  if (detail) {
    els.footer.textContent = detail;
    log(detail);
  }
}

async function boot() {
  if (!invoke) {
    els.install.disabled = true;
    els.warning.hidden = false;
    els.warning.textContent = "Open this window through the installer app (cargo run in installer/src-tauri). The browser preview cannot install anything.";
    return;
  }
  try {
    const cfg = await invoke("setup_config");
    $("version-pill").textContent = `v${cfg.version}`;
    $("version-title").textContent = cfg.version;
    $("msi-name").textContent = cfg.msi;
    $("hash-label").textContent = cfg.hash_required ? "SHA-256 verified" : "No checksum set";
    els.dir.value = cfg.default_dir;
    if (!cfg.url_configured) els.warning.hidden = false;
  } catch (e) {
    els.warning.hidden = false;
    els.warning.textContent = String(e);
  }

  if (listen) {
    await listen("setup://progress", (event) => {
      const p = event.payload;
      setProgress(p.percent, p.phase, p.detail);
      if (p.phase === "done") show("done");
    });
  }
}

els.browse?.addEventListener("click", async () => {
  try {
    const dir = await invoke("pick_dir", { current: els.dir.value });
    if (dir) els.dir.value = dir;
  } catch (e) {
    log(String(e));
  }
});

els.install?.addEventListener("click", async () => {
  const dir = els.dir.value.trim();
  if (!dir) {
    els.dir.focus();
    return;
  }
  if (!els.warning.hidden) {
    // Let the user install even with no checksum, but never without a URL.
    if (!invoke) return;
  }
  els.install.disabled = true;
  els.log.textContent = "";
  show("progress");
  setProgress(0, "download", "Starting…");
  try {
    installedPath = await invoke("install", {
      opts: {
        dir,
        desktop_shortcut: els.desktop.checked,
        start_menu: els.startmenu.checked,
        launch: els.launch.checked,
      },
    });
    els.donePath.textContent = installedPath;
    setProgress(100, "done", "Creatorz is installed");
    els.footer.textContent = "Installed";
    show("done");
  } catch (e) {
    els.errorText.textContent = typeof e === "string" ? e : JSON.stringify(e);
    els.install.disabled = false;
    els.footer.textContent = "Install failed";
    show("error");
  }
});

$("retry-btn")?.addEventListener("click", () => {
  show("options");
  els.install.disabled = false;
});

$("launch-btn")?.addEventListener("click", async () => {
  if (!installedPath) return;
  try {
    await invoke("launch", { dir: installedPath });
  } catch (e) {
    log(String(e));
  }
});

$("close-btn")?.addEventListener("click", () => invoke("close_window"));
$("close-btn-2")?.addEventListener("click", () => invoke("close_window"));
$("release-link")?.addEventListener("click", () => invoke("open_release"));

boot();
