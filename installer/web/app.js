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
  footer: $("rail-state"),
  titlebarState: $("titlebar-state"),
  warning: $("url-warning"),
  updateBanner: $("update-banner"),
  updateTitle: $("update-title"),
  updateText: $("update-text"),
  installedPill: $("installed-pill"),
  dataNote: $("data-note"),
  railData: $("rail-data"),
  folderState: $("folder-state"),
  installHint: $("install-hint"),
  progressTitle: $("progress-title"),
  progressLead: $("progress-lead"),
  doneTitle: $("done-title"),
  doneLead: $("done-lead"),
};

let installedPath = "";
const PHASES = ["download", "verify", "install", "shortcuts"];

const VIEW_RAIL = { options: "options", progress: "progress", done: "done", error: "progress" };

function show(which) {
  for (const key of ["options", "progress", "done", "error"]) els[key].hidden = key !== which;
  const active = VIEW_RAIL[which];
  const railState = active === "done" ? "done" : active === "progress" ? "progress" : "options";
  const order = ["options", "progress", "done"];
  const index = order.indexOf(railState);
  for (const el of document.querySelectorAll(".rail-step")) {
    const i = order.indexOf(el.dataset.rail);
    el.classList.toggle("active", i === index);
    el.classList.toggle("done", i < index);
  }
  els.titlebarState.textContent =
    which === "options" ? "Ready to install" : which === "progress" ? "Installing" : which === "done" ? "Installed" : "Install failed";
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
      { download: "Downloading", verify: "Verifying", install: "Replacing files", shortcuts: "Finishing", done: "Installed" }[phase] ?? phase;
  }
  if (detail) {
    els.footer.textContent = detail;
    log(detail);
  }
}

function updateFolderState() {
  if (!els.folderState) return;
  const custom = els.dir.value.trim().toLowerCase() !== (els.dir.dataset.default ?? "").toLowerCase();
  els.folderState.textContent = custom ? "Custom" : "Default";
  els.folderState.style.color = custom ? "var(--accent-2)" : "";
}

async function boot() {
  if (!invoke) {
    els.install.disabled = true;
    els.warning.hidden = false;
    els.warning.textContent = "Open this window through the installer app (cargo run in installer/src-tauri). The browser preview cannot install anything.";
    show("options");
    return;
  }
  try {
    const cfg = await invoke("setup_config");
    $("version-title").textContent = cfg.version;
    $("msi-name").textContent = cfg.msi;
    $("hash-label").textContent = cfg.hash_required ? "SHA-256 verified" : "No checksum set";
    els.dir.value = cfg.default_dir;
    els.dir.dataset.default = cfg.default_dir;
    updateFolderState();

    if (cfg.user_data_dir) {
      els.dataNote.textContent = `Stored in ${cfg.user_data_dir} — outside the install folder.`;
      els.railData.textContent = cfg.user_data_dir;
    }
    if (cfg.installed_version) {
      const installed = String(cfg.installed_version).replace(/^v/i, "");
      if (cfg.is_newer) {
        els.updateBanner.hidden = false;
        els.updateTitle.textContent = `Update ${installed} → ${cfg.version}`;
        els.updateText.textContent = "The app files are replaced in place. Projects, settings and progress are kept.";
        els.installedPill.textContent = `Installed ${installed}`;
        els.installedPill.style.color = "var(--violet)";
        els.install.textContent = `Update to ${cfg.version}`;
        els.installHint.textContent = "In-place update · MSI · your data is untouched";
        els.progressTitle.textContent = "Updating Creatorz";
        els.progressLead.textContent = "Downloading the new package and replacing the app files in place.";
        els.doneTitle.textContent = "Updated";
        els.doneLead.textContent = "Creatorz is up to date. Your projects, settings and progress were kept exactly as they were.";
      } else if (cfg.update_available) {
        els.updateBanner.hidden = false;
        els.updateTitle.textContent = `Installed build ${installed}`;
        els.updateText.textContent = `This setup contains ${cfg.version}. You can still reinstall it over the installed build.`;
        els.installedPill.textContent = `Installed ${installed}`;
        els.install.textContent = "Reinstall Creatorz";
        els.installHint.textContent = "Same version · replaces files · projects kept";
      } else {
        els.updateBanner.hidden = false;
        els.updateTitle.textContent = `Creatorz ${installed} is already installed`;
        els.updateText.textContent = "Reinstall to repair the files. Your projects and settings are not removed.";
        els.installedPill.textContent = "Up to date";
        els.installedPill.style.color = "var(--ok)";
        els.install.textContent = "Reinstall Creatorz";
        els.installHint.textContent = "Repair install · replaces app files · projects kept";
      }
    } else {
      els.updateTitle.textContent = "Fresh install";
      if (cfg.user_data_exists) {
        els.updateBanner.hidden = false;
        els.updateText.textContent = "Existing Creatorz data was found in your user profile. It will be picked up automatically.";
        els.installedPill.textContent = "Data found";
        els.installedPill.style.color = "var(--ok)";
      }
    }
    if (!cfg.url_configured) els.warning.hidden = false;
    show("options");
  } catch (e) {
    show("options");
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

els.dir?.addEventListener("input", updateFolderState);

els.browse?.addEventListener("click", async () => {
  try {
    const dir = await invoke("pick_dir", { current: els.dir.value });
    if (dir) {
      els.dir.value = dir;
      updateFolderState();
    }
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
  if (!invoke) return;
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
    await invoke("launch", { path: installedPath });
  } catch (e) {
    log(String(e));
  }
});

$("close")?.addEventListener("click", () => invoke("close_window"));
$("close-btn")?.addEventListener("click", () => invoke("close_window"));
$("close-btn-2")?.addEventListener("click", () => invoke("close_window"));
$("minimize")?.addEventListener("click", () => invoke("minimize_window"));
$("release-link")?.addEventListener("click", () => invoke("open_release"));

boot();
