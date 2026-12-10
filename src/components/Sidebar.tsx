import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { House, Library, Puzzle, Settings, PanelLeft, Plus, Plug, MessageSquare, Search, Trash2, LoaderCircle, MessageCircleQuestion, X, Link2, Network, Newspaper, LayoutTemplate, FolderHeart, ImagePlay } from "lucide-react";
import { AccountButton } from "./AccountMenu";
import { STUDIOS } from "./StudioSwitch";
import { getDoc } from "../store/doc";
import { studioOf } from "../core/project";
import type { Studio } from "../core/types";
import { useStudioLink } from "../store/studioLink";
import { useApp, type View } from "../store/app";
import { useDocs } from "../store/doc";
import { useHistory } from "../store/history";
import { useCatalog } from "../providers/catalog";
import type { ConversationMeta } from "../lib/ipc";
import { cn } from "../lib/utils";
import { Collapse, EASE, bouncy, spring } from "../lib/motion";
import { Kbd, Tip } from "./ui";
import { ModelPicker, useConnectedProviders } from "./ModelPicker";

function NavItem({ icon, label, view, collapsed, badge, onClick }: { icon: ReactNode; label: string; view: View; collapsed: boolean; badge?: ReactNode; onClick?: () => void }) {
  const active = useApp((s) => s.view === view);
  const setView = useApp((s) => s.setView);
  const btn = (
    <button
      onClick={onClick ?? (() => setView(view))}
      className={cn(
        "flex h-8 w-full items-center gap-3 rounded-md px-2.5 text-[13px] transition-colors",
        active ? "bg-white/[0.08] text-fg" : "text-fg-2 hover:bg-white/[0.04] hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      <span className={cn("grid size-4 shrink-0 place-items-center", active ? "text-fg" : "text-fg-3")}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && badge}
    </button>
  );
  return collapsed ? (
    <Tip content={label} side="right">
      {btn}
    </Tip>
  ) : (
    btn
  );
}

function StudioItem({ id, label, icon: Icon, collapsed }: { id: Studio; label: string; icon: typeof House; collapsed: boolean }) {
  const openStudio = useApp((s) => s.openStudio);
  const active = useApp((s) => {
    if (id === "animatorz" && s.view === "animatorz") return true;
    if (s.view !== "playground" || !s.activeTab) return false;
    const doc = getDoc(s.activeTab);
    return !!doc && studioOf(doc.project) === id;
  });
  useDocs((s) => s.ticks[useApp.getState().activeTab ?? ""]);
  const btn = (
    <button
      onClick={() => openStudio(id)}
      className={cn("flex h-8 w-full items-center gap-3 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-white/[0.08] text-fg" : "text-fg-2 hover:bg-white/[0.04] hover:text-fg", collapsed && "justify-center px-0")}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-fg" : "text-fg-3")} />
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
    </button>
  );
  return collapsed ? (
    <Tip content={label} side="right">
      {btn}
    </Tip>
  ) : (
    btn
  );
}

function RobloxItem({ collapsed }: { collapsed: boolean }) {
  const connected = useStudioLink((s) => s.status.connected);
  const btn = (
    <button onClick={() => useApp.setState({ robloxOpen: true })} className={cn("flex h-8 w-full items-center gap-3 rounded-md px-2.5 text-[13px] text-fg-2 transition-colors hover:bg-white/[0.04] hover:text-fg", collapsed && "justify-center px-0")}>
      <Link2 className="size-4 shrink-0 text-fg-3" />
      {!collapsed && <span className="flex-1 truncate text-left">Roblox Studio</span>}
      {!collapsed && <span className={cn("size-1.5 rounded-full", connected ? "bg-ok" : "bg-fg-4")} />}
    </button>
  );
  return collapsed ? (
    <Tip content={connected ? "Roblox Studio connected" : "Roblox Studio"} side="right">
      {btn}
    </Tip>
  ) : (
    btn
  );
}

const count = (n: number | string) => <span className="text-[11px] tabular-nums text-fg-4">{n}</span>;

/** Agents currently generating, across every open tab. */
function RunningAgents({ collapsed }: { collapsed: boolean }) {
  const docs = useDocs((s) => s.docs);
  useDocs((s) => s.ticks);
  const activeTab = useApp((s) => s.activeTab);
  const view = useApp((s) => s.view);
  const activate = useApp((s) => s.activateTab);
  const running = Object.values(docs).filter((d) => d.gen.status === "running");
  if (collapsed)
    return (
      <div className="flex flex-col items-center gap-1 px-2.5 py-1">
        <AnimatePresence initial={false}>
          {running.map((d) => (
            <motion.div key={d.id} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={bouncy}>
              <Tip content={`${d.project.meta.name} · ${d.gen.message ?? "working"}`} side="right">
                <button onClick={() => activate(d.id)} className="grid size-8 place-items-center rounded-md bg-white/[0.05] text-fg-2">
                  <LoaderCircle className="size-4 animate-spin" />
                </button>
              </Tip>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    );
  return (
    <Collapse open={running.length > 0}>
    <div className="px-3 pb-1 pt-3">
      <div className="mb-1.5 px-2 text-[11px] text-fg-4">Running · {running.length}</div>
      <div className="flex flex-col gap-1">
        <AnimatePresence initial={false}>
        {running.map((d) => {
          const waiting = d.activity.some((a) => a.kind === "questions" && a.status === "pending");
          const on = view === "playground" && activeTab === d.id;
          return (
            <motion.button
              key={d.id}
              layout="position"
              initial={{ opacity: 0, x: -12, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }}
              transition={spring}
              onClick={() => activate(d.id)}
              className={cn("flex flex-col gap-1.5 rounded-md px-2.5 py-2 text-left transition-colors", on ? "bg-white/[0.07]" : "bg-white/[0.025] hover:bg-white/[0.05]")}
            >
              <span className="flex items-center gap-2">
                {waiting ? <MessageCircleQuestion className="size-3.5 shrink-0 text-fg-2" /> : <LoaderCircle className="size-3.5 shrink-0 animate-spin text-fg-3" />}
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-fg">{d.project.meta.name}</span>
                <span className="font-mono text-[10px] text-fg-4">{d.gen.toolCalls}</span>
              </span>
              <span className="truncate text-[10.5px] text-fg-4">{waiting ? "Waiting for your answers" : `${d.gen.label ?? ""}${d.gen.phase ? ` · ${d.gen.phase}` : ""}`}</span>
              <span className="h-[2px] overflow-hidden rounded-full bg-white/[0.06]">
                <span className="block h-full rounded-full bg-fg-2 transition-[width] duration-700" style={{ width: `${Math.max(4, d.gen.progress ?? 4)}%` }} />
              </span>
            </motion.button>
          );
        })}
        </AnimatePresence>
      </div>
    </div>
    </Collapse>
  );
}

function bucketOf(ts: number) {
  const d = new Date();
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (ts >= today) return "Today";
  if (ts >= today - 86400000) return "Yesterday";
  if (ts >= today - 7 * 86400000) return "Previous 7 days";
  if (ts >= today - 30 * 86400000) return "Previous 30 days";
  return "Older";
}

/** Every chat thread, newest first, grouped by day. */
function HistoryList() {
  const list = useHistory((s) => s.list);
  const open = useHistory((s) => s.open);
  const remove = useHistory((s) => s.remove);
  const docs = useDocs((s) => s.docs);
  useDocs((s) => s.ticks);
  const activeTab = useApp((s) => s.activeTab);
  const view = useApp((s) => s.view);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [limit, setLimit] = useState(40);
  const current = view === "playground" && activeTab ? docs[activeTab]?.conversationId : undefined;

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const filtered = s ? list.filter((c) => `${c.title} ${c.projectName} ${c.preview}`.toLowerCase().includes(s)) : list;
    const out: { label: string; items: ConversationMeta[] }[] = [];
    for (const c of filtered.slice(0, limit)) {
      const label = bucketOf(c.updatedAt);
      const g = out[out.length - 1];
      if (g?.label === label) g.items.push(c);
      else out.push({ label, items: [c] });
    }
    return { out, total: filtered.length };
  }, [list, q, limit]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-1 px-5 pt-3">
        {searching ? (
          <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, ease: EASE }} className="flex min-w-0 flex-1 items-center gap-1">
            <Search className="size-3 shrink-0 text-fg-4" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && (setQ(""), setSearching(false))} placeholder="Search chats" className="h-6 min-w-0 flex-1 bg-transparent text-[12px] text-fg outline-none placeholder:text-fg-4" />
            <button onClick={() => (setQ(""), setSearching(false))} className="grid size-5 place-items-center rounded text-fg-4 hover:text-fg" aria-label="Close search">
              <X className="size-3" />
            </button>
          </motion.div>
        ) : (
          <>
            <span className="flex-1 text-[11px] text-fg-4">History</span>
            {list.length > 0 && (
              <button onClick={() => setSearching(true)} className="grid size-6 place-items-center rounded-md text-fg-4 hover:bg-white/[0.05] hover:text-fg-2" aria-label="Search chats">
                <Search className="size-3.5" />
              </button>
            )}
          </>
        )}
      </div>
      <div className="mask-fade-b min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-1">
        {list.length === 0 && <div className="px-2 py-1 text-[11.5px] leading-relaxed text-fg-4">Conversations appear here.</div>}
        {groups.out.map((g) => (
          <div key={g.label} className="mb-2">
            <div className="px-2 pb-1 pt-1.5 text-[10.5px] text-fg-4">{g.label}</div>
            <AnimatePresence initial={false}>
            {g.items.map((c) => {
              const live = Object.values(docs).some((d) => d.conversationId === c.id && d.gen.status === "running");
              const on = c.id === current;
              return (
                <motion.div
                  key={c.id}
                  layout="position"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10, height: 0, transition: { duration: 0.2, ease: EASE } }}
                  transition={spring}
                  className={cn("group relative flex items-center overflow-hidden rounded-[9px] transition-colors", on ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
                >
                  <button onClick={() => void open(c)} className="flex min-w-0 flex-1 items-center gap-2 py-[7px] pl-2 pr-1 text-left">
                    {live ? <LoaderCircle className="size-3 shrink-0 animate-spin text-fg-3" /> : <MessageSquare className={cn("size-3 shrink-0", on ? "text-fg-2" : "text-fg-4")} />}
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[12.5px]", on ? "text-fg" : "text-fg-2 group-hover:text-fg")}>{c.title}</span>
                      <span className="block truncate text-[10.5px] text-fg-4">{c.projectName}</span>
                    </span>
                  </button>
                  {!live && (
                    <button onClick={() => void remove(c.id)} className="mr-1 grid size-6 shrink-0 place-items-center rounded-md text-fg-4 opacity-0 transition-opacity hover:bg-white/10 hover:text-err group-hover:opacity-100" aria-label="Delete chat">
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>
        ))}
        {groups.total > limit && (
          <button onClick={() => setLimit(limit + 60)} className="w-full rounded-lg px-2 py-1.5 text-left text-[11.5px] text-fg-3 hover:bg-white/[0.04] hover:text-fg">
            Show more · {groups.total - limit}
          </button>
        )}
        {q && groups.total === 0 && <div className="px-2 py-2 text-[11.5px] text-fg-4">No chat matches “{q}”.</div>}
      </div>
    </div>
  );
}

/** Whether the sidebar is drawn collapsed (pinned by the user, or automatically in the playground). */
export function useSidebarCollapsed() {
  const pinned = useApp((s) => s.settings.sidebarCollapsed);
  const auto = useApp((s) => s.settings.appearance.autoCollapse && s.view === "playground" && !s.sidebarPeek);
  return pinned || auto;
}

export function Sidebar() {
  const pinned = useApp((s) => s.settings.sidebarCollapsed);
  const autoCollapse = useApp((s) => s.settings.appearance.autoCollapse);
  const view = useApp((s) => s.view);
  const update = useApp((s) => s.updateSettings);
  const library = useApp((s) => s.library.length);
  const newProject = useApp((s) => s.newProject);
  const total = useCatalog((s) => s.providers.length);
  const connected = useConnectedProviders().length;
  const peek = useApp((s) => s.sidebarPeek);
  const setPeek = (sidebarPeek: boolean) => useApp.setState({ sidebarPeek });
  useEffect(() => useApp.setState({ sidebarPeek: false }), [view]);
  const auto = autoCollapse && view === "playground" && !peek;
  const collapsed = pinned || auto;

  const toggle = () => {
    if (pinned) update({ sidebarCollapsed: false });
    else if (auto) setPeek(true);
    else if (autoCollapse && view === "playground") setPeek(false);
    else update({ sidebarCollapsed: true });
  };

  return (
    <aside className={cn("flex shrink-0 flex-col bg-bg transition-[width] duration-200", collapsed ? "w-[64px]" : "w-[248px]")}>
      <div className={cn("px-3 pb-2 pt-1", collapsed && "px-2.5")}>
        {collapsed ? (
          <Tip content="New asset" side="right" shortcut="Ctrl T">
            <button onClick={() => newProject()} className="grid h-8 w-full place-items-center rounded-md bg-fg text-bg transition-colors hover:bg-white">
              <Plus className="size-4" />
            </button>
          </Tip>
        ) : (
          <button
            onClick={() => newProject()}
            className="flex h-8 w-full items-center gap-2 rounded-md bg-fg px-2.5 text-[13px] font-medium text-bg transition-colors hover:bg-white"
          >
            <Plus className="size-4" />
            <span className="flex-1 text-left">New asset</span>
            <Kbd className="bg-black/10 text-black/60 shadow-none">Ctrl T</Kbd>
          </button>
        )}
      </div>
      <nav className={cn("flex flex-col gap-0.5 px-3 py-2", collapsed && "px-2.5")}>
        <NavItem icon={<House className="size-4" />} label="Home" view="home" collapsed={collapsed} />
        <NavItem icon={<Library className="size-4" />} label="Library" view="library" collapsed={collapsed} badge={library ? count(library) : undefined} />
        {!collapsed && <div className="px-2.5 pb-1 pt-3 text-[11px] text-fg-4">Studios</div>}
        {collapsed && <div className="mx-2 my-1.5 h-px bg-line" />}
        {STUDIOS.map((s) => (
          <StudioItem key={s.id} id={s.id} label={s.id === "model" ? "Models" : s.label} icon={s.icon} collapsed={collapsed} />
        ))}
        {!collapsed && <div className="px-2.5 pb-1 pt-3 text-[11px] text-fg-4">Build</div>}
        {collapsed && <div className="mx-2 my-1.5 h-px bg-line" />}
        <NavItem icon={<LayoutTemplate className="size-4" />} label="Designz · UI" view="designz" collapsed={collapsed} />
        <NavItem icon={<FolderHeart className="size-4" />} label="My Stuff" view="mystuff" collapsed={collapsed} />
        <NavItem icon={<ImagePlay className="size-4" />} label="Picturz" view="picturz" collapsed={collapsed} />
      </nav>
      <RunningAgents collapsed={collapsed} />
      {collapsed ? <div className="flex-1" /> : <HistoryList />}
      <div className={cn("flex flex-col gap-0.5 border-t border-line p-3", collapsed && "border-transparent px-2.5")}>
        {!collapsed && (
          <div className="mb-1.5">
            <ModelPicker side="top" className="w-full max-w-none" />
          </div>
        )}
        <AccountButton collapsed={collapsed} />
        <RobloxItem collapsed={collapsed} />
        <NavItem
          icon={<Plug className="size-4" />}
          label="Providers"
          view="providers"
          collapsed={collapsed}
          badge={total && connected > 0 ? <span className="text-[11px] tabular-nums text-fg-4">{connected}</span> : undefined}
        />
        <NavItem icon={<Network className="size-4" />} label="Bridges" view="bridges" collapsed={collapsed} />
        <NavItem icon={<Puzzle className="size-4" />} label="Skills & MCP" view="skills" collapsed={collapsed} />
        <NavItem icon={<Newspaper className="size-4" />} label="What's new" view="patchNotes" collapsed={collapsed} />
        <NavItem icon={<Settings className="size-4" />} label="Settings" view="settings" collapsed={collapsed} />
        <Tip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right">
          <button onClick={toggle} className={cn("flex h-7 w-full items-center gap-3 rounded-md px-2.5 text-[12px] text-fg-4 hover:bg-white/[0.04] hover:text-fg-2", collapsed && "justify-center px-0")}>
            <PanelLeft className="size-4" />
            {!collapsed && "Collapse"}
          </button>
        </Tip>
      </div>
    </aside>
  );
}
