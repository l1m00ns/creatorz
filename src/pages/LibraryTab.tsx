import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileArchive, FolderOpen, LibraryBig, LoaderCircle, Puzzle, Search, Sparkles, Trash2, X } from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ipc, isTauri, type CustomSkill, type VaultInfo, type VaultProgress, type VaultSkill } from "../lib/ipc";
import { Badge, Button, Card, Input } from "../components/ui";
import { cn, fmtBytes, fmtEta } from "../lib/utils";

const VAULT_KNOWN_BYTES = 1_403_304_263; // GitHub release asset size (HEAD), shown before any network check

export function LibraryTab() {
  const [info, setInfo] = useState<VaultInfo | null>(null);
  const [skills, setSkills] = useState<VaultSkill[]>([]);
  const [progress, setProgress] = useState<VaultProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const runningRef = useRef(false);
  const [customs, setCustoms] = useState<CustomSkill[]>([]);
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);

  const refresh = async () => {
    if (!isTauri) return;
    try {
      const [i, sk, cu] = await Promise.all([ipc.vaultInfo(), ipc.vaultSkills(), ipc.customSkillsList().catch(() => [])]);
      setInfo(i);
      setSkills(sk);
      setCustoms(cu);
    } catch { /* desktop absent */ }
  };
  useEffect(() => { void refresh(); }, []);

  const total = progress?.total || info?.remoteSize || VAULT_KNOWN_BYTES;
  const downloaded = progress?.downloaded ?? info?.downloadedBytes ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
  const phase = progress?.phase ?? (info?.installed ? "done" : "download");

  const start = async () => {
    if (!isTauri || runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setError(null);
    setProgress({ phase: "download", downloaded: info?.downloadedBytes ?? 0, total });
    try {
      const out = await ipc.vaultDownload((p) => setProgress(p));
      toast.success("Lih Folt Vault V2 installed", { description: `${out.files.toLocaleString()} files · ${fmtBytes(out.bytes)} extracted. Skills are installed into every agent workspace.` });
      setProgress({ phase: "done", downloaded: out.downloaded, total: out.total, files: out.files, bytes: out.bytes });
      await refresh();
    } catch (e) {
      const msg = String(e);
      if (/cancel/i.test(msg)) {
        setError("Download cancelled — partial file kept, press Add again to resume exactly where it stopped.");
        toast.info("Vault download cancelled (resumable)");
      } else {
        setError(msg);
        toast.error("Vault download failed", { description: msg });
      }
      await refresh().catch(() => undefined);
    } finally {
      runningRef.current = false;
      setBusy(false);
    }
  };

  const importCustom = async (kind: "zip" | "folder") => {
    if (!isTauri || customBusy) return;
    setCustomBusy(true);
    setCustomError(null);
    try {
      const picked = kind === "zip"
        ? await openDialog({ multiple: false, filters: [{ name: "Skill pack", extensions: ["zip"] }] })
        : await openDialog({ multiple: false, directory: true });
      if (!picked || typeof picked !== "string") return;
      const r = kind === "zip" ? await ipc.customSkillImportZip(picked) : await ipc.customSkillImportFolder(picked);
      setCustoms(r.installed);
      toast.success(`Imported ${r.count} custom skill${r.count === 1 ? "" : "s"}`, { description: `${r.skills.join(", ")} — installed into every agent workspace on the next run.` });
      await refresh();
    } catch (e) {
      const msg = String(e);
      setCustomError(msg);
      toast.error("Custom skill import failed", { description: msg });
    } finally {
      setCustomBusy(false);
    }
  };

  const removeCustom = async (id: string) => {
    try {
      await ipc.customSkillDelete(id);
      setCustoms((cs) => cs.filter((c) => c.id !== id));
      toast.success(`Removed custom skill “${id}”`);
    } catch (e) {
      toast.error("Could not remove the skill", { description: String(e) });
    }
  };

  const readCustom = async (id: string) => {
    if (reading === id) { setReading(null); return; }
    try {
      const text = await ipc.customSkillRead(id);
      setReading(text.slice(0, 6000));
    } catch (e) {
      toast.error("Could not read the skill", { description: String(e) });
    }
  };

  const cancel = async () => {
    try { await ipc.vaultCancel(); } catch { /* already stopped */ }
  };

  const remove = async () => {
    try {
      await ipc.vaultRemove();
      setProgress(null);
      setError(null);
      await refresh();
      toast.success("Vault removed", { description: "Extracted files and the downloaded zip were deleted." });
    } catch (e) {
      toast.error("Could not remove the vault", { description: String(e) });
    }
  };

  const shownSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? skills.filter((s) => `${s.id} ${s.name} ${s.description}`.toLowerCase().includes(q)) : skills;
  }, [skills, query]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto pr-1">
      <div className="flex flex-col gap-5">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-start gap-4 p-5">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent">
              <LibraryBig className="size-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-[16px] font-semibold text-fg">Lih Folt Vault V2</span>
                {info?.installed ? <Badge tone="ok">Installed</Badge> : downloaded > 0 ? <Badge tone="warn">Partial — resumable</Badge> : null}
                <span className="font-mono text-[11px] text-fg-4">v2.5.0 · GitHub Release</span>
              </div>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-fg-3">
                A mega-archive of expert skills + a full asset pack (animations, materials, models, skies, VFX) by Lih Folk.{" "}
                <span className="text-fg-2">Add</span> downloads it (~1,4 Go), extracts it, and installs every skill into your agent workspaces automatically. Free for your games, commercial included — please don't re-upload, resell or repackage it.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge>{fmtBytes(total)} zip</Badge>
                <Badge>10 465 files</Badge>
                <Badge>22 skills</Badge>
                <Badge>asset pack included</Badge>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              {!busy && !info?.installed && (
                <Button variant="primary" size="sm" icon={<Download className="size-3.5" />} disabled={!isTauri} onClick={() => void start()}>
                  {downloaded > 0 ? "Resume download" : "Add vault"}
                </Button>
              )}
              {busy && (
                <Button variant="secondary" size="sm" icon={<X className="size-3.5" />} onClick={() => void cancel()}>
                  Cancel
                </Button>
              )}
              {info?.installed && !busy && (
                <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => void remove()}>
                  Remove
                </Button>
              )}
            </div>
          </div>

          {(busy || downloaded > 0 || info?.installed) && (
            <div className="border-t border-line px-5 py-4">
              <div className="flex items-center gap-2 text-[12px] text-fg-3">
                {busy && <LoaderCircle className="size-3.5 animate-spin text-accent" />}
                <span className="font-medium text-fg-2">
                  {phase === "extract" ? "Extracting…" : phase === "done" ? "Installed" : "Downloading…"}
                </span>
                <span className="tabular-nums">{fmtBytes(downloaded)} / {fmtBytes(total)} · {pct}%</span>
                {progress?.speedBps ? <span>· {fmtBytes(progress.speedBps)}/s</span> : null}
                {progress?.etaSecs ? <span>· ~{fmtEta(progress.etaSecs)} left</span> : null}
                {info?.installed && progress?.files ? <span>· {progress.files.toLocaleString()} files extracted</span> : null}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                <div className={cn("h-full rounded-full transition-[width] duration-300", info?.installed && phase === "done" ? "bg-ok" : "bg-accent")} style={{ width: `${pct}%` }} />
              </div>
              {error && <div className="mt-2 text-[12px] text-err">{error}</div>}
            </div>
          )}
          {error && !(busy || downloaded > 0 || info?.installed) && (
            <div className="border-t border-line px-5 py-3 text-[12px] text-err">{error}</div>
          )}
          {!isTauri && <div className="border-t border-line px-5 py-3 text-[12px] text-fg-4">Desktop app required — open Creatorz to download the vault.</div>}
        </Card>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fg-3">
              Vault skills {skills.length ? `· ${skills.length}` : ""}
            </span>
            <div className="flex-1" />
            {skills.length > 0 && (
              <div className="relative w-60">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search vault skills…" className="pl-8" />
              </div>
            )}
          </div>
          {shownSkills.length ? (
            <div className="grid grid-cols-2 gap-2">
              {shownSkills.map((sk) => (
                <div key={sk.id} className="flex flex-col gap-1 rounded-xl bg-white/[0.025] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                  <div className="flex items-center gap-2">
                    <Puzzle className="size-3.5 text-accent" />
                    <span className="truncate font-mono text-[12px] font-semibold text-fg">{sk.id}</span>
                    <Badge tone="accent">vault</Badge>
                  </div>
                  <span className="line-clamp-2 text-[11.5px] leading-snug text-fg-3">{sk.description || sk.name}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-white/[0.02] p-5 text-center text-[12.5px] text-fg-4">
              {info?.installed ? "No vault skills matched your search." : "Not installed yet — press Add and the 22 skills will appear here, ready for the agent."}
            </div>
          )}
        </div>

        <Card className="p-5">
          <div className="flex flex-wrap items-start gap-4">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent">
              <Sparkles className="size-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-[16px] font-semibold text-fg">Custom skill packs</span>
                {customs.length ? <Badge tone="accent">{customs.length} installed</Badge> : null}
              </div>
              <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-fg-3">
                Import your own packs — a <span className="text-fg-2">.zip</span> holding one folder per skill (each with a <span className="font-mono text-fg-2">SKILL.md</span>), or a local folder with the same layout. They are installed automatically, merged into every agent workspace (<span className="font-mono text-fg-2">.claude/skills</span> + <span className="font-mono text-fg-2">.agents/skills</span>) on the next run, and readable by the agent. MCP clients can do the same with <span className="font-mono text-fg-2">skills_import_pack</span>.
              </p>
              {customError && <div className="mt-2 text-[12px] text-err">{customError}</div>}
              {!isTauri && <div className="mt-2 text-[12px] text-fg-4">Desktop app required.</div>}
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Button variant="primary" size="sm" icon={<FileArchive className="size-3.5" />} disabled={!isTauri || customBusy} onClick={() => void importCustom("zip")}>
                Import .zip pack
              </Button>
              <Button variant="secondary" size="sm" icon={<FolderOpen className="size-3.5" />} disabled={!isTauri || customBusy} onClick={() => void importCustom("folder")}>
                Import folder
              </Button>
            </div>
          </div>
          {customBusy && (
            <div className="mt-3 flex items-center gap-2 text-[12px] text-fg-3"><LoaderCircle className="size-3.5 animate-spin text-accent" /> Importing skills…</div>
          )}
          {customs.length > 0 && (
            <div className="mt-4 flex flex-col gap-2">
              {customs.map((c) => (
                <div key={c.id} className="rounded-xl bg-white/[0.025] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                  <div className="flex items-center gap-2">
                    <Puzzle className="size-3.5 shrink-0 text-accent" />
                    <span className="truncate font-mono text-[12px] font-semibold text-fg">{c.id}</span>
                    <span className="truncate text-[11.5px] text-fg-3">{c.name}</span>
                    <Badge tone="accent">custom</Badge>
                    <div className="flex-1" />
                    <Button variant="ghost" size="sm" onClick={() => void readCustom(c.id)}>{reading ? "Close" : "Read"}</Button>
                    <Button variant="ghost" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => void removeCustom(c.id)} aria-label={`Remove ${c.id}`} />
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11.5px] text-fg-3">{c.description}</div>
                  {reading && customs.find((x) => x.id === c.id) && (
                    <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-[11px] leading-relaxed text-fg-2">{reading}</pre>
                  )}
                </div>
              ))}
            </div>
          )}
          {customs.length === 0 && !customBusy && (
            <div className="mt-4 rounded-xl bg-white/[0.02] p-4 text-center text-[12.5px] text-fg-4">
              No custom skills yet — import a pack above and it will be installed and listed here automatically.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
