import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Plus, Square, X, Copy, Box, Search, PanelsTopLeft, Trash2 } from "lucide-react";
import { useContextMenu } from "./ContextMenu";
import { useApp } from "../store/app";
import { useDocs } from "../store/doc";
import { isTauri } from "../lib/ipc";
import { cn } from "../lib/utils";
import { LogoMark, Wordmark } from "./Logo";
import { Kbd, Tip } from "./ui";
import { useSidebarCollapsed } from "./Sidebar";
import { EASE, spring } from "../lib/motion";

function WindowControls() {
  const [max, setMax] = useState(false);
  useEffect(() => {
    if (!isTauri) return;
    const w = getCurrentWindow();
    void w.isMaximized().then(setMax);
    const un = w.onResized(() => void w.isMaximized().then(setMax));
    return () => {
      void un.then((f) => f());
    };
  }, []);
  if (!isTauri) return null;
  const w = getCurrentWindow();
  const btn = "grid h-full w-[46px] place-items-center text-fg-3 transition-colors hover:bg-white/[0.06] hover:text-fg";
  return (
    <div className="flex h-full items-stretch">
      <button className={btn} onClick={() => void w.minimize()} aria-label="Minimize">
        <Minus className="size-[15px]" strokeWidth={1.6} />
      </button>
      <button className={btn} onClick={() => void w.toggleMaximize()} aria-label="Maximize">
        {max ? <Copy className="size-[13px] -scale-x-100" strokeWidth={1.6} /> : <Square className="size-[12px]" strokeWidth={1.6} />}
      </button>
      <button className={cn(btn, "hover:bg-[#e5484d] hover:text-white")} onClick={() => void w.close()} aria-label="Close">
        <X className="size-[16px]" strokeWidth={1.6} />
      </button>
    </div>
  );
}

function TabItem({ id }: { id: string }) {
  const doc = useDocs((s) => s.docs[id]);
  useDocs((s) => s.ticks[id]);
  const active = useApp((s) => s.activeTab === id && s.view === "playground");
  const activateTab = useApp((s) => s.activateTab);
  const closeTab = useApp((s) => s.closeTab);
  const menu = useContextMenu();
  if (!doc) return null;
  const running = doc.gen.status === "running";
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
      transition={spring}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          void closeTab(id);
        }
      }}
      onContextMenu={(e) =>
        menu(e, [
          { id: "close", label: "Close", icon: <X className="size-3.5" />, shortcut: "Ctrl W", onSelect: () => void closeTab(id) },
          {
            id: "others",
            label: "Close the others",
            icon: <PanelsTopLeft className="size-3.5" />,
            disabled: useApp.getState().tabs.length < 2,
            onSelect: () => {
              const { tabs, closeTab: close } = useApp.getState();
              for (const t of tabs) if (t !== id) void close(t);
            },
          },
          { separator: true },
          { id: "copy", label: "Copy project id", icon: <Copy className="size-3.5" />, onSelect: () => void navigator.clipboard.writeText(id) },
          { id: "reveal", label: "Open in Library", icon: <Box className="size-3.5" />, onSelect: () => useApp.getState().setView("library") },
          { separator: true },
          { id: "delete", label: "Delete project", icon: <Trash2 className="size-3.5" />, danger: true, onSelect: () => void useApp.getState().deleteProject(id) },
        ], doc.project.meta.name)}
      onClick={() => activateTab(id)}
      className={cn(
        "group relative flex h-[28px] min-w-[112px] max-w-[210px] shrink-0 items-center gap-2 rounded-[8px] pl-2 pr-1 text-[12px] transition-colors",
        active ? "text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2",
      )}
    >
      {active && <span className="absolute inset-0 rounded-md bg-white/[0.08]" />}
      <span className="relative grid size-4 shrink-0 place-items-center">
        {doc.thumbnail ? <img src={doc.thumbnail} className="size-4 rounded-[3px] object-contain" alt="" /> : <Box className="size-3.5 text-fg-4" />}
        {running && <span className="absolute -right-0.5 -top-0.5 size-[7px] rounded-full bg-fg ring-2 ring-bg" />}
      </span>
      <span className="relative flex-1 truncate">{doc.project.meta.name}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          void closeTab(id);
        }}
        className={cn("relative grid size-5 shrink-0 place-items-center rounded-[5px] text-fg-4 transition-[opacity,color,background-color] hover:bg-white/10 hover:text-fg", active ? "opacity-100" : "opacity-0 group-hover:opacity-100")}
        aria-label="Close tab"
      >
        <X className="size-3" />
      </button>
    </motion.div>
  );
}

export function TitleBar() {
  const tabs = useApp((s) => s.tabs);
  const newProject = useApp((s) => s.newProject);
  const collapsed = useSidebarCollapsed();
  return (
    <header data-tauri-drag-region className="relative z-30 flex h-11 shrink-0 items-center bg-bg">
      <div data-tauri-drag-region className={cn("flex h-full shrink-0 items-center gap-2.5 pl-4 transition-[width] duration-200", collapsed ? "w-[64px]" : "w-[248px]")}>
        <LogoMark className="size-[20px] shrink-0" />
        <AnimatePresence initial={false}>
          {!collapsed && (
            <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={{ duration: 0.2, ease: EASE }}>
              <Wordmark />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div data-tauri-drag-region className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto pl-1 [scrollbar-width:none]">
        <AnimatePresence initial={false}>
          {tabs.map((id) => (
            <TabItem key={id} id={id} />
          ))}
        </AnimatePresence>
        <Tip content="New asset" shortcut="Ctrl T">
          <motion.button layout="position" transition={spring} onClick={() => newProject()} className="grid size-7 shrink-0 place-items-center rounded-md text-fg-4 transition-colors hover:bg-white/[0.06] hover:text-fg" aria-label="New tab">
            <Plus className="size-4" />
          </motion.button>
        </Tip>
        <div data-tauri-drag-region className="h-full min-w-6 flex-1" />
      </div>
      <button
        onClick={() => useApp.setState({ paletteOpen: true })}
        className="mx-3 flex h-[28px] w-[260px] shrink-0 items-center gap-2 rounded-[9px] bg-white/[0.04] px-2.5 text-[12px] text-fg-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] transition-colors hover:bg-white/[0.06] hover:text-fg-3"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-left">Search or run a command</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <WindowControls />
    </header>
  );
}
