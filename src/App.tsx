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
import { startStudioLink } from "./store/studioLink";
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

export default function App() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.view);
  const init = useApp((s) => s.init);
  const motionOn = useApp((s) => s.settings.appearance.motion);
  // no flash of the boot screen on fast machines
  const [minBoot, setMinBoot] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setMinBoot(false), 400);
    return () => clearTimeout(t);
  }, []);
  const booting = !ready || minBoot;

  useEffect(() => {
    void initBridge();
    void initAgentEvents();
    void init().then(() => startHistoryAutosave());
    startStudioLink();
  }, [init]);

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
      <div className="relative flex h-full flex-col bg-bg">
        <TitleBar />
        <AnimatePresence>{booting && <BootScreen key="boot" />}</AnimatePresence>
        {!booting && (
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
                  {view === "playground" ? <Playground /> : view === "animatorz" ? <AnimatorzLanding /> : view === "home" ? <Home /> : view === "library" ? <Library /> : view === "providers" ? <Providers /> : view === "skills" ? <SkillsPage /> : <Settings />}
                </motion.div>
              </AnimatePresence>
            </motion.main>
          </motion.div>
        )}
      </div>
      <CommandPalette />
      {!booting && <Onboarding />}
      <RobloxPanel />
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
