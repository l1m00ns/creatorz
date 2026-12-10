import { Command } from "cmdk";
import { AudioWaveform, Bone, Box, Bug, CircleHelp, Download, Flame, Focus, Globe, House, Leaf, Library, Link2, Network, Newspaper, Palette, Plug, Plus, Puzzle, ScanSearch, Search, Settings, PanelBottom, PanelRight, CornerDownLeft, MessageSquare, SquarePen, Maximize2, FolderHeart, ImagePlay } from "lucide-react";
import { useDevTools } from "./DevTools";
import type { ReactNode } from "react";
import { useApp, ACCENTS, type AccentId, type AgentChoice } from "../store/app";
import { getDoc } from "../store/doc";
import { useEditor } from "../store/editor";
import { useHistory } from "../store/history";
import { timeAgo } from "../lib/utils";
import { modelsOf } from "../providers/catalog";
import { useConnectedProviders } from "./ModelPicker";
import { AgentLogo, ProviderLogo } from "./ProviderLogo";
import { Kbd } from "./ui";

function Item({ icon, children, onSelect, hint, value }: { icon: ReactNode; children: ReactNode; onSelect: () => void; hint?: ReactNode; value: string }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg transition-colors duration-100">
      <span className="grid size-5 place-items-center text-fg-3">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {hint}
    </Command.Item>
  );
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const library = useApp((s) => s.library);
  const view = useApp((s) => s.view);
  const connected = useConnectedProviders();
  const chats = useHistory((s) => s.list);
  const eco = useApp((s) => s.settings.economy.enabled);
  const web = useApp((s) => s.settings.webSearch.enabled);
  const set = (paletteOpen: boolean) => useApp.setState({ paletteOpen });
  const run = (fn: () => void) => () => {
    set(false);
    setTimeout(fn, 0);
  };
  const app = useApp.getState;
  const doc = getDoc(app().activeTab);
  const useAgent = (a: AgentChoice) => app().updateSettings({ agent: a });

  return (
    <Command.Dialog
      open={open}
      onOpenChange={set}
      label="Command palette"
      loop
      overlayClassName="overlay fixed inset-0 z-[100] bg-black/55 backdrop-blur-[3px]"
      contentClassName="dialog fixed left-1/2 top-[14vh] z-[101] w-[640px] max-w-[92vw] -translate-x-1/2 overflow-hidden rounded-2xl bg-panel-2 shadow-[var(--shadow-pop)] outline-none"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 text-fg-4" />
        <Command.Input autoFocus placeholder="Search commands, assets, models…" className="h-[52px] flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-fg-4" />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(460px,60vh)] overflow-y-auto p-2">
        <Command.Empty className="py-10 text-center text-[12.5px] text-fg-4">Nothing found.</Command.Empty>
        <Command.Group heading="Actions">
          <Item value="new asset create" icon={<Plus className="size-4" />} onSelect={run(() => app().newProject())} hint={<Kbd>Ctrl T</Kbd>}>
            New asset
          </Item>
          {doc && view === "playground" && (
            <>
              <Item value="export asset" icon={<Download className="size-4" />} onSelect={run(() => useEditor.getState().set({ exportOpen: true }))} hint={<Kbd>Ctrl E</Kbd>}>
                Export “{doc.project.meta.name}”
              </Item>
              <Item value="frame camera focus" icon={<Focus className="size-4" />} onSelect={run(() => doc.requestCamera({ frame: true }))} hint={<Kbd>F</Kbd>}>
                Frame asset
              </Item>
              <Item value="toggle timeline" icon={<PanelBottom className="size-4" />} onSelect={run(() => useEditor.getState().set({ timelineOpen: !useEditor.getState().timelineOpen }))}>
                Toggle timeline
              </Item>
              <Item value="toggle ai panel" icon={<PanelRight className="size-4" />} onSelect={run(() => useEditor.getState().set({ rightPanel: !useEditor.getState().rightPanel }))}>
                Toggle AI panel
              </Item>
              <Item value="focus mode fullscreen canvas" icon={<Maximize2 className="size-4" />} onSelect={run(() => useEditor.getState().set({ focus: !useEditor.getState().focus }))} hint={<Kbd>Shift F</Kbd>}>
                Toggle focus mode
              </Item>
              <Item value="new chat conversation thread" icon={<SquarePen className="size-4" />} onSelect={run(() => void useHistory.getState().newChat(doc))}>
                New chat on “{doc.project.meta.name}”
              </Item>
            </>
          )}
          <Item value="get started tour onboarding welcome" icon={<CircleHelp className="size-4" />} onSelect={run(() => useApp.setState({ onboardingOpen: true }))}>
            Get started tour
          </Item>
          <Item value="scan keys detect providers" icon={<ScanSearch className="size-4" />} onSelect={run(() => void Promise.all([app().scanEnvKeys(), app().detectProviders()]))}>
            Re-detect agents & API keys
          </Item>
        </Command.Group>
        <Command.Group heading="Workspace">
          <Item value="designz ui figma design interface artboard" icon={<Palette className="size-4" />} onSelect={run(() => app().setView("designz"))}>
            Designz · UI studio
          </Item>
          <Item value="bridges mcp opencode freebuff devin copilot cursor zed" icon={<Network className="size-4" />} onSelect={run(() => app().setView("bridges"))}>
            Bridges
          </Item>
          <Item value="what's new patch notes release changelog" icon={<Newspaper className="size-4" />} onSelect={run(() => app().setView("patchNotes"))}>
            What's new
          </Item>
          <Item value="devtools debug steps logs network" icon={<Bug className="size-4" />} onSelect={run(() => useDevTools.getState().setOpen(true))} hint={<Kbd>F12</Kbd>}>
            Open DevTools
          </Item>
          <Item
            value="eco mode tokens economy save quota"
            icon={<Leaf className="size-4" />}
            onSelect={run(() => {
              const s = app().settings;
              app().updateSettings({ economy: { ...s.economy, enabled: !s.economy.enabled } });
            })}
          >
            {eco ? "Disable" : "Enable"} eco mode
          </Item>
          <Item
            value="web research globe images references"
            icon={<Globe className="size-4" />}
            onSelect={run(() => {
              const s = app().settings;
              app().updateSettings({ webSearch: { ...s.webSearch, enabled: !s.webSearch.enabled } });
            })}
          >
            {web ? "Disable" : "Enable"} web research
          </Item>
        </Command.Group>
        <Command.Group heading="Go to">
          <Item value="home" icon={<House className="size-4" />} onSelect={run(() => app().setView("home"))}>
            Home
          </Item>
          <Item value="models model studio playground" icon={<Box className="size-4" />} onSelect={run(() => app().openStudio("model"))}>
            Models
          </Item>
          <Item value="animatorz rig skeleton animate import" icon={<Bone className="size-4" />} onSelect={run(() => app().openStudio("animatorz"))}>
            Animatorz
          </Item>
          <Item value="soundz sound sfx audio" icon={<AudioWaveform className="size-4" />} onSelect={run(() => app().openStudio("soundz"))}>
            Soundz
          </Item>
          <Item value="visualz vfx effects particles" icon={<Flame className="size-4" />} onSelect={run(() => app().openStudio("visualz"))}>
            Visualz
          </Item>
          <Item value="roblox studio plugin connect code" icon={<Link2 className="size-4" />} onSelect={run(() => useApp.setState({ robloxOpen: true }))}>
            Roblox Studio
          </Item>
          <Item value="library assets" icon={<Library className="size-4" />} onSelect={run(() => app().setView("library"))}>
            Library
          </Item>
          <Item value="my stuff notes packs projects conversations" icon={<FolderHeart className="size-4" />} onSelect={run(() => app().setView("mystuff"))}>
            My Stuff
          </Item>
          <Item value="picturz images forgegui generate picture code" icon={<ImagePlay className="size-4" />} onSelect={run(() => app().setView("picturz"))}>
            Picturz
          </Item>
          <Item value="providers models api keys" icon={<Plug className="size-4" />} onSelect={run(() => app().setView("providers"))}>
            Providers
          </Item>
          <Item value="skills mcp tools" icon={<Puzzle className="size-4" />} onSelect={run(() => app().setView("skills"))}>
            Skills & MCP
          </Item>
          <Item value="settings preferences" icon={<Settings className="size-4" />} onSelect={run(() => app().setView("settings"))} hint={<Kbd>Ctrl ,</Kbd>}>
            Settings
          </Item>
        </Command.Group>
        {library.length > 0 && (
          <Command.Group heading="Recent assets">
            {library.slice(0, 8).map((p) => (
              <Command.Item key={p.id} value={`asset ${p.name} ${p.id}`} onSelect={run(() => void app().openProject(p.id))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
                {p.thumbnail ? <img src={p.thumbnail} className="size-6 rounded-md object-contain" alt="" /> : <Box className="size-4 text-fg-3" />}
                <span className="flex-1 truncate">{p.name}</span>
                <CornerDownLeft className="size-3.5 text-fg-4" />
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {chats.length > 0 && (
          <Command.Group heading="Chats">
            {chats.slice(0, 30).map((c) => (
              <Command.Item key={c.id} value={`chat ${c.title} ${c.projectName} ${c.id}`} onSelect={run(() => void useHistory.getState().open(c))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
                <MessageSquare className="size-4 text-fg-3" />
                <span className="flex-1 truncate">{c.title}</span>
                <span className="max-w-[160px] truncate text-[11px] text-fg-4">
                  {c.projectName} · {timeAgo(c.updatedAt)}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Switch model">
          {(["claude", "codex", "opencode"] as const).map((k) => (
            <Command.Item key={k} value={`model agent ${k === "claude" ? "claude code" : k === "codex" ? "codex" : "opencode"}`} onSelect={run(() => useAgent({ kind: k }))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
              <AgentLogo agent={{ kind: k }} size={22} />
              <span className="flex-1">{k === "claude" ? "Claude Code" : k === "codex" ? "Codex" : "OpenCode"}</span>
              <span className="text-[11px] text-fg-4">Local agent</span>
            </Command.Item>
          ))}
          {!connected.some((p) => p.id === "freebuff") && (
            <Command.Item value="model freebuff sign in free account" onSelect={run(() => app().setView("providers"))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
              <Flame className="size-4 text-ok" />
              <span className="flex-1">Freebuff</span>
              <span className="text-[11px] text-fg-4">Free · sign in</span>
            </Command.Item>
          )}
          {connected.flatMap((p) =>
            modelsOf(p)
              .slice(0, 8)
              .map((m) => (
                <Command.Item key={`${p.id}-${m.id}`} value={`model ${p.name} ${m.name} ${m.id}`} onSelect={run(() => useAgent({ kind: "api", provider: p.id, model: m.id }))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
                  <ProviderLogo p={p} size={22} />
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className="text-[11px] text-fg-4">{p.name}</span>
                </Command.Item>
              )),
          )}
        </Command.Group>
        <Command.Group heading="Appearance">
          {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
            <Command.Item key={id} value={`accent theme color ${ACCENTS[id].label}`} onSelect={run(() => app().updateSettings({ appearance: { ...app().settings.appearance, accent: id } }))} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] text-fg">
              <span className="size-4 rounded-full" style={{ background: `linear-gradient(135deg, ${ACCENTS[id].a}, ${ACCENTS[id].b})` }} />
              <span className="flex-1">Accent · {ACCENTS[id].label}</span>
              <Palette className="size-3.5 text-fg-4" />
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
      <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-[11px] text-fg-4">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd> select
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          Creatorz
        </span>
      </div>
    </Command.Dialog>
  );
}
