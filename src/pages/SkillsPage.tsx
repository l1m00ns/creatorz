import { useMemo, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { BookOpen, Check, Copy, FileText, LibraryBig, Plug, Puzzle, Search, Terminal, Cpu, Wrench } from "lucide-react";
import { SKILLS } from "../skills";
import { TOOLS, type ToolCategory } from "../engine/tools";
import { useApp } from "../store/app";
import { ipc, isTauri } from "../lib/ipc";
import { Badge, Button, Card, Input, Segmented, Switch } from "../components/ui";
import { cn, copyText } from "../lib/utils";
import { LibraryTab } from "./LibraryTab";

const CAT_LABEL: Record<ToolCategory, string> = {
  inspect: "Inspect",
  project: "Project",
  parts: "Parts & rig",
  build: "Build (Pixel)",
  mesh: "3D shapes (Low Poly / Normal)",
  paint: "Paint",
  modify: "Modify",
  animate: "Animate",
  audio: "Soundz",
  vfx: "Visualz",
  studio: "Roblox Studio",
  design: "Designz",
  export: "Export",
  research: "Web research",
  system: "System",
  library: "My Stuff · Picturz · ForgeGUI",
};

function SkillsTab() {
  const disabled = useApp((s) => s.settings.disabledSkills);
  const update = useApp((s) => s.updateSettings);
  const [sel, setSel] = useState(SKILLS[0]?.id ?? "");
  const [file, setFile] = useState<string | null>(null);
  const skill = SKILLS.find((s) => s.id === sel);
  const content = file ? skill?.files.find((f) => f.path === file)?.content ?? "" : skill?.body ?? "";
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[320px_1fr] gap-4">
      <div className="flex min-h-0 flex-col gap-1.5 overflow-y-auto pr-1">
        {SKILLS.map((s, i) => {
          const on = !disabled.includes(s.id);
          return (
            <div
              key={s.id}
              style={{ animationDelay: `${i * 30}ms` }}
              onClick={() => {
                setSel(s.id);
                setFile(null);
              }}
              className={cn(
                "flex animate-card-in cursor-default flex-col gap-1 rounded-xl p-3 transition-[background-color,box-shadow,transform] duration-200 hover:translate-x-0.5",
                sel === s.id ? "bg-accent/[0.07] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_40%,transparent)]" : "bg-white/[0.025] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] hover:bg-white/[0.04]",
              )}
            >
              <div className="flex items-center gap-2">
                <Puzzle className={cn("size-3.5", on ? "text-accent" : "text-fg-4")} />
                <span className={cn("flex-1 truncate font-mono text-[12px] font-semibold", on ? "text-fg" : "text-fg-3")}>{s.id}</span>
                <span onClick={(e) => e.stopPropagation()}>
                  <Switch
                    size="sm"
                    checked={on}
                    onChange={(v) => update({ disabledSkills: v ? disabled.filter((d) => d !== s.id) : [...disabled, s.id] })}
                  />
                </span>
              </div>
              <span className="line-clamp-3 text-[11.5px] leading-snug text-fg-3">{s.description}</span>
              <span className="text-[10.5px] text-fg-4">
                {Math.round(s.raw.length / 1000)}k chars{s.files.length ? ` · ${s.files.length} reference file${s.files.length > 1 ? "s" : ""}` : ""}
              </span>
            </div>
          );
        })}
      </div>
      <Card className="flex min-h-0 flex-col overflow-hidden">
        {skill && (
          <>
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <BookOpen className="size-4 text-accent" />
              <span className="font-mono text-[13px] font-semibold text-fg">{skill.id}</span>
              <div className="flex-1" />
              {skill.files.length > 0 && (
                <div className="flex gap-1">
                  <button onClick={() => setFile(null)} className={cn("rounded-md px-2 py-1 text-[11px]", !file ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:text-fg")}>
                    SKILL.md
                  </button>
                  {skill.files.map((f) => (
                    <button key={f.path} onClick={() => setFile(f.path)} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-[11px]", file === f.path ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:text-fg")}>
                      <FileText className="size-3" />
                      {f.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="prose-cz selectable min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function ToolsTab() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const groups = useMemo(() => {
    const ql = q.toLowerCase();
    const m = new Map<ToolCategory, typeof TOOLS>();
    for (const t of TOOLS) {
      if (ql && !t.name.includes(ql) && !t.description.toLowerCase().includes(ql)) continue;
      m.set(t.category, [...(m.get(t.category) ?? []), t]);
    }
    return [...m.entries()];
  }, [q]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${TOOLS.length} tools…`} className="pl-8" />
        </div>
        <span className="text-[12px] text-fg-3">Exposed by the <span className="font-mono text-fg-2">creatorz</span> MCP server and to API providers.</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="flex flex-col gap-5">
          {groups.map(([cat, tools]) => (
            <div key={cat} className="flex flex-col gap-2">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">{CAT_LABEL[cat]}</div>
              <div className="grid grid-cols-2 gap-2">
                {tools.map((t) => (
                  <button key={t.name} onClick={() => setOpen(open === t.name ? null : t.name)} className={cn("flex flex-col gap-1.5 rounded-xl p-3 text-left transition-colors", open === t.name ? "col-span-2 bg-panel-2 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_40%,transparent)]" : "bg-white/[0.025] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] hover:bg-white/[0.04]")}>
                    <div className="flex items-center gap-2">
                      <Wrench className="size-3.5 text-fg-3" />
                      <span className="font-mono text-[12px] font-semibold text-fg">{t.name}</span>
                      {t.mutates && <Badge tone="accent">writes</Badge>}
                    </div>
                    <span className={cn("text-[11.5px] leading-snug text-fg-3", open !== t.name && "line-clamp-2")}>{t.description}</span>
                    {open === t.name && <pre className="selectable mt-1 max-h-72 overflow-auto rounded-lg bg-black/30 p-3 font-mono text-[10.5px] leading-relaxed text-fg-2">{JSON.stringify(t.schema, null, 2)}</pre>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Snippet({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-fg">{title}</span>
        <button
          onClick={() =>
            void copyText(code).then((ok) => {
              setCopied(ok);
              setTimeout(() => setCopied(false), 1500);
            })
          }
          className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-fg-3 hover:bg-white/[0.06] hover:text-fg"
        >
          {copied ? <Check className="size-3 text-ok" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="selectable overflow-x-auto rounded-xl border border-line bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-fg-2">{code}</pre>
    </div>
  );
}

function ConnectTab() {
  const bridge = useApp((s) => s.bridge);
  const settings = useApp((s) => s.settings);
  const [busy, setBusy] = useState<string | null>(null);
  const exe = bridge?.exe || "C:\\Program Files\\Creatorz\\Creatorz.exe";
  const json = JSON.stringify({ mcpServers: { creatorz: { command: exe, args: ["--mcp"] } } }, null, 2);
  const install = async (target: "claude" | "codex") => {
    setBusy(target);
    try {
      const out = await ipc.installMcp(target, target === "claude" ? settings.claude.path : settings.codex.path);
      toast.success(`Creatorz MCP added to ${target === "claude" ? "Claude Code" : "Codex"}`, { description: out.slice(0, 200) });
    } catch (e) {
      toast.error("Install failed", { description: String(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr] gap-4 overflow-y-auto">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <Plug className="size-4 text-accent" />
          <span className="font-display text-[15px] font-semibold text-fg">Use Creatorz from any MCP client</span>
        </div>
        <p className="text-[12.5px] leading-relaxed text-fg-3">
          The Creatorz executable doubles as a stdio MCP server (<span className="font-mono text-fg-2">--mcp</span>). It forwards every tool call to this running app, so assets are built live in your active tab. If the app is closed, the server starts it.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<Terminal className="size-3.5" />} loading={busy === "claude"} disabled={!isTauri} onClick={() => void install("claude")}>
            Add to Claude Code
          </Button>
          <Button variant="secondary" icon={<Cpu className="size-3.5" />} loading={busy === "codex"} disabled={!isTauri} onClick={() => void install("codex")}>
            Add to Codex
          </Button>
        </div>
        <Snippet title="Claude Code (terminal)" code={`claude mcp add --scope user creatorz -- "${exe}" --mcp`} />
        <Snippet title="Codex (terminal)" code={`codex mcp add creatorz -- "${exe}" --mcp`} />
      </Card>
      <Card className="flex flex-col gap-4 p-5">
        <Snippet title="Claude Desktop / Cursor / Windsurf (mcpServers JSON)" code={json} />
        <Snippet title="Codex config.toml" code={`[mcp_servers.creatorz]\ncommand = '${exe}'\nargs = ["--mcp"]\ntool_timeout_sec = 900`} />
        {bridge && (
          <div className="rounded-xl border border-line bg-bg-2 p-3 text-[11.5px] text-fg-3">
            Bridge running on <span className="font-mono text-fg-2">{bridge.url}</span> · discovery file <span className="font-mono text-fg-2">bridge.json</span> in the app data folder.
          </div>
        )}
      </Card>
    </div>
  );
}

export function SkillsPage() {
  const [tab, setTab] = useState<"skills" | "tools" | "library" | "connect">("skills");
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1320px] flex-col gap-6 px-10 pb-8 pt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.035em] text-fg">Skills &amp; MCP</h1>
            <p className="text-[12.5px] text-fg-3">
              {SKILLS.length} expert skills are installed into every agent workspace (Claude Code <span className="font-mono">.claude/skills</span>, Codex <span className="font-mono">.agents/skills</span>) and {TOOLS.length} MCP tools let the AI model in 3D without Blender.
            </p>
          </div>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "skills", label: "Skills", icon: <Puzzle className="size-3.5" /> },
              { value: "tools", label: "MCP tools", icon: <Wrench className="size-3.5" /> },
              { value: "library", label: "Library", icon: <LibraryBig className="size-3.5" /> },
              { value: "connect", label: "Connect", icon: <Plug className="size-3.5" /> },
            ]}
          />
        </div>
        {tab === "skills" ? <SkillsTab /> : tab === "tools" ? <ToolsTab /> : tab === "library" ? <LibraryTab /> : <ConnectTab />}
      </div>
    </div>
  );
}
