import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useApp } from "./store/app";
import { TitleBar } from "./components/TitleBar";
import { Sidebar } from "./components/Sidebar";
import { CommandPalette } from "./components/CommandPalette";
import { TooltipProvider } from "./components/ui";
import { BootScreen } from "./components/BootScreen";
import { Onboarding } from "./components/Onboarding";
import { RobloxPanel } from "./components/RobloxPanel";
import { LoginScreen } from "./components/LoginScreen";
import { ContextMenuHost, useContextMenu } from "./components/ContextMenu";
import { SelectionToolbar } from "./components/SelectionToolbar";
import { DevTools } from "./components/DevTools";
import { useAuth } from "./store/auth";
import { toast } from "sonner";
import { CURRENT_VERSION, CURRENT_VERSION_KEY, RELEASES } from "./data/patchNotes";
import { startStudioLink } from "./store/studioLink";
import { Bridges } from "./pages/Bridges";
import { PatchNotes } from "./pages/PatchNotes";
import { UpdateBanner } from "./components/UpdateBanner";
import { useUpdates } from "./store/updates";
import { Designz } from "./pages/Designz";
import { MyStuff } from "./pages/MyStuff";
import { Picturz } from "./pages/Picturz";
import { Home } from "./pages/Home";
import { Playground } from "./pages/Playground";
import { AnimatorzLanding } from "./pages/AnimatorzLanding";
import { Library } from "./pages/Library";
import { Providers } from "./pages/Providers";
import { SkillsPage } from "./pages/SkillsPage";
import { Settings } from "./pages/Settings";
import { initBridge } from "./engine/bridge";
import { initAgentEvents } from "./agent/runner";
import { startHistoryAutosave } from "./store/history";
import { EASE } from "./lib/motion";
import { Box, Bug, Command, Leaf, Network, Plus, Settings as SettingsIcon } from "lucide-react";
import { useDevTools } from "./components/DevTools";

export default function App() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.view);
  const init = useApp((s) => s.init);
  const motionOn = useApp((s) => s.settings.appearance.motion);
  const account = useAuth((s) => s.account);
  const guest = useAuth((s) => s.guest);
  const hydrated = useAuth((s) => s.hydrated);
  // no flash of the boot screen on fast machines
  const [minBoot, setMinBoot] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setMinBoot(false), 400);
    return () => clearTimeout(t);
  }, []);
  const booting = !ready || minBoot;
  const openMenu = useContextMenu();

  useEffect(() => {
    const { updates } = useApp.getState().settings;
    if (updates.checkOnStart) setTimeout(() => void useUpdates.getState().check(), 4000);
  }, [ready]);

  useEffect(() => {
    useAuth.getState().hydrate();
    void initBridge();
    void initAgentEvents();
    void init().then(() => startHistoryAutosave());
    startStudioLink();
  }, [init]);

  // A session exists or the user chose to continue without one.
  const signedOut = hydrated && !account && !guest;

  // One notification per released version, with a link to the notes.
  useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(CURRENT_VERSION_KEY) === CURRENT_VERSION) return;
      localStorage.setItem(CURRENT_VERSION_KEY, CURRENT_VERSION);
    } catch {
      return;
    }
    const latest = RELEASES[0];
    const count = latest.sections.reduce((n, s) => n + s.items.length, 0);
    const t = setTimeout(
      () =>
        toast(`Creatorz ${CURRENT_VERSION} · ${latest.name}`, {
          description: `${count} changes: Roblox skills, Designz, reference images, @mentions, GitHub and updates.`,
          duration: 9000,
          action: { label: "What's new", onClick: () => useApp.getState().setView("patchNotes") },
        }),
      1400,
    );
    return () => clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "k") {
        e.preventDefault();
        useApp.setState({ paletteOpen: !useApp.getState().paletteOpen });
      } else if (mod && k === "t") {
        e.preventDefault();
        useApp.getState().newProject();
      } else if (mod && k === "w") {
        const { activeTab, closeTab, view } = useApp.getState();
        if (activeTab && view === "playground") {
          e.preventDefault();
          void closeTab(activeTab);
        }
      } else if (mod && e.key === ",") {
        e.preventDefault();
        useApp.getState().setView("settings");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <MotionConfig reducedMotion={motionOn ? "user" : "always"} transition={{ duration: 0.25, ease: EASE }}>
    <TooltipProvider delayDuration={300}>
      <div
        className="relative flex h-full flex-col bg-bg"
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest("input, textarea, [contenteditable], [data-native-menu]")) return;
          const app = useApp.getState();
          openMenu(
            e,
            [
              { id: "new", label: "New asset", icon: <Plus className="size-3.5" />, shortcut: "Ctrl T", onSelect: () => app.newProject() },
              { id: "palette", label: "Command palette", icon: <Command className="size-3.5" />, shortcut: "Ctrl K", onSelect: () => useApp.setState({ paletteOpen: true }) },
              { separator: true },
              { id: "library", label: "Library", icon: <Box className="size-3.5" />, onSelect: () => app.setView("library") },
              { id: "bridges", label: "Bridges", icon: <Network className="size-3.5" />, onSelect: () => app.setView("bridges") },
              {
                id: "eco",
                label: app.settings.economy.enabled ? "Turn eco mode off" : "Turn eco mode on",
                icon: <Leaf className="size-3.5" />,
                onSelect: () => app.updateSettings({ economy: { ...app.settings.economy, enabled: !app.settings.economy.enabled } }),
              },
              { separator: true },
              { id: "devtools", label: "DevTools", icon: <Bug className="size-3.5" />, shortcut: "F12", onSelect: () => useDevTools.getState().setOpen(true) },
              { id: "settings", label: "Settings", icon: <SettingsIcon className="size-3.5" />, shortcut: "Ctrl ,", onSelect: () => app.setView("settings") },
            ],
            "Creatorz",
          );
        }}
      >
        <TitleBar />
        <UpdateBanner />
        <AnimatePresence>{booting && <BootScreen key="boot" />}</AnimatePresence>
        {!booting && signedOut && <LoginScreen />}
        {!booting && !signedOut && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="flex min-h-0 flex-1">
            <Sidebar />
            <motion.main
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15 }}
              className="relative min-w-0 flex-1 overflow-hidden border-l border-t border-line bg-bg-2"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={view === "playground" ? "playground" : view}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { duration: 0.12, ease: EASE } }}
                  exit={{ opacity: 0, transition: { duration: 0.06 } }}
                  className="h-full"
                >
                  {view === "playground" ? <Playground /> : view === "animatorz" ? <AnimatorzLanding /> : view === "home" ? <Home /> : view === "library" ? <Library /> : view === "providers" ? <Providers /> : view === "skills" ? <SkillsPage /> : view === "bridges" ? <Bridges /> : view === "patchNotes" ? <PatchNotes /> : view === "designz" ? <Designz /> : view === "mystuff" ? <MyStuff /> : view === "picturz" ? <Picturz /> : <Settings />}
                </motion.div>
              </AnimatePresence>
            </motion.main>
          </motion.div>
        )}
      </div>
      <CommandPalette />
      {!booting && !signedOut && <Onboarding />}
      {!booting && !signedOut && <RobloxPanel />}
      <ContextMenuHost />
      <SelectionToolbar />
      <DevTools />
      <Toaster
        theme="dark"
        position="bottom-right"
        gap={8}
        toastOptions={{
          style: { background: "#1c1c1f", border: "none", boxShadow: "var(--shadow-pop)", color: "#fafafa", fontSize: 12.5, borderRadius: 8, fontFamily: "var(--font-sans)" },
        }}
      />
    </TooltipProvider>
    </MotionConfig>
  );
}
