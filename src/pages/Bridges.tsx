import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Check, Copy, FolderOpen, Info, Link2, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, Terminal, Unplug } from "lucide-react";
import { BRIDGES, applyBridge, bridgeFile, genericSnippet, loadBridges, removeBridge, type BridgeDef, type BridgeStatus } from "../agent/bridges";
import { useApp } from "../store/app";
import { useCatalog } from "../providers/catalog";
import { ipc, isTauri } from "../lib/ipc";
import { Badge, Button, Modal, Segmented, Tip } from "../components/ui";
import { useContextMenu } from "../components/ContextMenu";
import { cn } from "../lib/utils";
import { logger } from "../lib/logger";

const KIND_LABEL: Record<BridgeDef["kind"], string> = { cli: "CLI", desktop: "Desktop", ide: "IDE", both: "CLI + Desktop" };

export function Bridges() {
  const exe = useApp((s) => s.bridge?.exe ?? "");
  const total = useCatalog((s) => s.modelCount);
  const [statuses, setStatuses] = useState<Record<string, BridgeStatus>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | BridgeDef["kind"]>("all");
  const [detail, setDetail] = useState<BridgeDef | null>(null);
  const menu = useContextMenu();

  const refresh = useCallback(async () => {
    setLoading(true);
    const next = await loadBridges();
    setStatuses(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connected = BRIDGES.filter((b) => {
    const s = statuses[b.id];
    return b.apply === "claude" || b.apply === "codex" ? false : !!s?.configured;
  }).length;

  const list = useMemo(() => (filter === "all" ? BRIDGES : BRIDGES.filter((b) => b.kind === filter || (filter === "ide" && b.kind === "both") || (filter === "cli" && b.kind === "both"))), [filter]);

  const run = async (def: BridgeDef) => {
    if (!exe) {
      toast.error("Creatorz executable unknown", { description: "Install the desktop build; the bridge needs its path." });
      return;
    }
    setBusy(def.id);
    const res = await applyBridge(def, exe);
    setBusy(null);
    if (res.ok) {
      toast.success(res.message, { description: res.path ? `${res.path}${res.backup ? " · previous file backed up" : ""}` : undefined });
      logger.info("bridge", `Connected ${def.name}`, { path: res.path });
      await refresh();
    } else toast.error(`Could not connect ${def.name}`, { description: res.message });
  };

  const disconnect = async (def: BridgeDef) => {
    setBusy(def.id);
    const res = await removeBridge(def);
    setBusy(null);
    if (res.ok) {
      toast.success(res.message);
      await refresh();
    } else toast.error(res.message);
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Clipboard unavailable");
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1040px] px-8 pb-28 pt-10">
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-fg-2">
            <Link2 className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-[24px] font-semibold tracking-[-0.03em] text-fg">Bridges</h1>
            <p className="mt-1 max-w-[620px] text-[13px] leading-relaxed text-fg-3">
              Connect the agents already installed on this machine to Creatorz through MCP. Each client keeps its own config; Creatorz writes the entry, backs up the previous file and leaves every other
              server untouched.
            </p>
          </div>
          <Button variant="secondary" size="sm" icon={<RefreshCw className={cn("size-3.5", loading && "animate-spin")} />} onClick={() => void refresh()}>
            Refresh
          </Button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          <Stat label="Connected" value={`${connected}`} hint={`of ${BRIDGES.filter((b) => b.apply === "generic").length} config-file bridges`} />
          <Stat label="Creatorz tools" value={String(total ? "90+" : "—")} hint="exposed over MCP" />
          <Stat label="Transport" value="stdio" hint={isTauri ? "127.0.0.1 only" : "desktop required"} />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            value={filter}
            onChange={(v) => setFilter(v as typeof filter)}
            options={[
              { value: "all", label: "All" },
              { value: "cli", label: "CLI" },
              { value: "ide", label: "IDE" },
              { value: "desktop", label: "Desktop" },
            ]}
          />
          <div className="ml-auto flex items-center gap-2 text-[11px] text-fg-4">
            <ShieldCheck className="size-3.5" />
            Every call is local. Nothing leaves the machine except the model request itself.
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {list.map((def) => {
            const s = statuses[def.id];
            const native = def.apply !== "generic";
            const isConnected = native ? false : !!s?.configured;
            return (
              <div
                key={def.id}
                onContextMenu={(e) =>
                  menu(e, [
                    { id: "connect", label: "Connect", icon: <Link2 className="size-3.5" />, onSelect: () => void run(def), disabled: isConnected },
                    { id: "disconnect", label: "Disconnect", icon: <Unplug className="size-3.5" />, onSelect: () => void disconnect(def), disabled: !isConnected },
                    { separator: true },
                    { id: "copy", label: "Copy config file", icon: <Copy className="size-3.5" />, onSelect: () => void copy(bridgeFile(def, exe || "creatorz"), "Config") },
                    { id: "reveal", label: "Show config folder", icon: <FolderOpen className="size-3.5" />, onSelect: () => void ipc.bridgeReveal(def.id), disabled: !s },
                  ])}
                className="surface group flex flex-col gap-3 rounded-xl p-4 transition-colors hover:bg-panel-2"
              >
                <div className="flex items-start gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-fg">{def.name}</span>
                      <Badge tone="default">{KIND_LABEL[def.kind]}</Badge>
                      {isConnected && (
                        <Badge tone="ok">
                          <Check className="size-2.5" /> connected
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-fg-4">{def.vendor}</div>
                  </div>
                  <Status s={s} loading={loading} native={native} />
                </div>
                <p className="line-clamp-2 min-h-[32px] text-[12px] leading-relaxed text-fg-3">{def.summary}</p>
                <div className="rounded-lg bg-black/25 px-2.5 py-1.5 font-mono text-[10.5px] leading-relaxed text-fg-4">{s?.path ?? def.configHint}</div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={isConnected ? "subtle" : "white"}
                    loading={busy === def.id}
                    icon={isConnected ? <Unplug className="size-3" /> : <Link2 className="size-3" />}
                    onClick={() => (isConnected ? void disconnect(def) : void run(def))}
                  >
                    {isConnected ? "Disconnect" : "Connect"}
                  </Button>
                  <Button size="xs" variant="ghost" icon={<Copy className="size-3" />} onClick={() => void copy(bridgeFile(def, exe || "creatorz"), `${def.name} config`)}>
                    Config
                  </Button>
                  <div className="flex-1" />
                  <Tip content="Client documentation">
                    <button onClick={() => void ipc.openUrl(def.docs)} className="grid size-6 place-items-center rounded text-fg-4 transition-colors hover:bg-white/[0.06] hover:text-fg" aria-label="Documentation">
                      <ArrowUpRight className="size-3.5" />
                    </button>
                  </Tip>
                  <button onClick={() => setDetail(def)} className="grid size-6 place-items-center rounded text-fg-4 transition-colors hover:bg-white/[0.06] hover:text-fg" aria-label="Details">
                    <Info className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <section className="mt-10">
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-fg">Any other client</h2>
          <p className="mt-1 max-w-[620px] text-[12.5px] leading-relaxed text-fg-3">
            Anything that can launch a local stdio MCP server works. Point it at the Creatorz executable with <code className="text-fg-2">--mcp</code> and pass <code className="text-fg-2">CREATORZ_TAB</code> when the
            agent should work on one specific project.
          </p>
          <div className="mt-3 overflow-hidden rounded-xl bg-black/35 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-[11px] text-fg-4">
              <Terminal className="size-3" /> mcp.json
              <div className="flex-1" />
              <button onClick={() => void copy(genericSnippet(exe || "creatorz"), "Snippet")} className="flex items-center gap-1 rounded px-1.5 py-0.5 text-fg-3 hover:bg-white/[0.06] hover:text-fg">
                <Copy className="size-3" /> Copy
              </button>
            </div>
            <pre className="selectable overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-fg-2">{genericSnippet(exe || "C:\\Path\\to\\creatorz.exe")}</pre>
          </div>
        </section>

        <section className="mt-8 rounded-xl bg-white/[0.02] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-fg">
            <Sparkles className="size-3.5 text-accent" /> Try it once connected
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-fg-3">
            In the connected client, ask for a low-poly treasure chest with an open animation. The agent should call <code className="text-fg-2">get_scene</code>, batch the blockout, then{" "}
            <code className="text-fg-2">render_views</code> and correct proportions before answering. The work appears live in Creatorz.
          </p>
        </section>
      </div>

      <Modal
        open={!!detail}
        onOpenChange={(v) => !v && setDetail(null)}
        title={detail?.name ?? ""}
        description={detail ? `${detail.vendor} · ${KIND_LABEL[detail.kind]}` : undefined}
        footer={
          detail && (
            <>
              <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
                Close
              </Button>
              <Button variant="white" size="sm" icon={<Link2 className="size-3.5" />} onClick={() => void run(detail)}>
                Connect
              </Button>
            </>
          )
        }
      >
        {detail && (
          <div className="flex flex-col gap-4 pb-2">
            <p className="text-[12.5px] leading-relaxed text-fg-3">{detail.summary}</p>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-4">What you get</div>
              <p className="mt-1 text-[12px] leading-relaxed text-fg-2">{detail.gain}</p>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-4">How it is installed</div>
              <ol className="mt-1.5 flex flex-col gap-1.5">
                {detail.steps.map((s, i) => (
                  <li key={s} className="flex gap-2 text-[12px] leading-relaxed text-fg-2">
                    <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-white/[0.07] font-mono text-[9.5px] text-fg-3">{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-4">Config file</div>
              <div className="mt-1 rounded-lg bg-black/30 px-2.5 py-1.5 font-mono text-[10.5px] text-fg-3">{statuses[detail.id]?.path ?? detail.configHint}</div>
            </div>
            {detail.caveat && (
              <div className="rounded-lg bg-warn/10 px-3 py-2 text-[11.5px] leading-relaxed text-warn">{detail.caveat}</div>
            )}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-4">File to paste</div>
                <button onClick={() => void copy(bridgeFile(detail, exe || "creatorz"), "Config")} className="flex items-center gap-1 text-[11px] text-fg-3 hover:text-fg">
                  <Copy className="size-3" /> Copy
                </button>
              </div>
              <pre className="selectable max-h-[220px] overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[10.5px] leading-relaxed text-fg-2">{bridgeFile(detail, exe || "C:\\Path\\to\\creatorz.exe")}</pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Status({ s, loading, native }: { s?: BridgeStatus; loading: boolean; native: boolean }) {
  if (native) return <Badge tone="violet">built in</Badge>;
  if (loading) return <LoaderCircle className="size-3.5 animate-spin text-fg-4" />;
  if (!s) return <Badge tone="default">unknown</Badge>;
  if (s.configured) return <Badge tone="ok">configured</Badge>;
  if (s.executable) return <Badge tone="warn">detected</Badge>;
  if (s.exists) return <Badge tone="default">config found</Badge>;
  return <Badge tone="default">not installed</Badge>;
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="surface rounded-xl px-3.5 py-3">
      <div className="text-[10.5px] uppercase tracking-[0.06em] text-fg-4">{label}</div>
      <div className="mt-0.5 font-mono text-[17px] text-fg">{value}</div>
      <div className="text-[10.5px] text-fg-4">{hint}</div>
    </div>
  );
}
