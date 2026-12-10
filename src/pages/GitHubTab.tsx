import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, Copy, GitBranch, LoaderCircle, RefreshCw, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../store/app";
import { getDoc } from "../store/doc";
import { serializeProject } from "../core/project";
import { useDesignz } from "../store/designz";
import { designzJson } from "../engine/designzExport";
import { ipc, type GitHubDeviceStart, type GitHubRepo, type GitHubUser } from "../lib/ipc";
import { CURRENT_VERSION } from "../data/patchNotes";
import { isNewer, updateAsset, useUpdates } from "../store/updates";
import { Button, Field, Input, Switch } from "../components/ui";

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-start gap-3">
        <span className="mt-0.5 grid size-8 place-items-center rounded-[10px] bg-white/[0.05] text-fg-2">{icon}</span>
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-[12.5px] text-fg-3">{description}</p>}
        </div>
      </div>
      <div className="surface flex flex-col divide-y divide-line overflow-hidden rounded-2xl">{children}</div>
    </section>
  );
}

function Row({ label, hint, children, stack }: { label: ReactNode; hint?: ReactNode; children: ReactNode; stack?: boolean }) {
  return (
    <div className={stack ? "flex flex-col gap-2.5 px-5 py-4" : "flex items-center justify-between gap-6 px-5 py-4"}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-fg">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] leading-snug text-fg-3">{hint}</div>}
      </div>
      <div className={stack ? "" : "shrink-0"}>{children}</div>
    </div>
  );
}

export function GitHubTab() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const g = settings.github;
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [device, setDevice] = useState<GitHubDeviceStart | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const deviceRef = useRef<GitHubDeviceStart | null>(null);
  deviceRef.current = device;

  const setG = (patch: Partial<typeof g>) => update({ github: { ...g, ...patch } });

  useEffect(() => {
    if (!g.token) return;
    setLoadingRepos(true);
    ipc
      .githubRepos(g.token)
      .then(setRepos)
      .catch((e) => setError(String(e)))
      .finally(() => setLoadingRepos(false));
  }, [g.token]);

  // Device flow: poll GitHub at the interval it asked for until the code is approved.
  useEffect(() => {
    if (!device || !g.clientId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await ipc.githubDevicePoll(g.clientId, device.device_code);
        if (cancelled) return;
        if (r.status === "authorized" && r.token) {
          const user: GitHubUser = await ipc.githubUser(r.token);
          update({ github: { ...useApp.getState().settings.github, token: r.token, login: user.login, avatar: user.avatar_url ?? "" } });
          setDevice(null);
          setWaiting(false);
          toast.success(`Connected as ${user.login}`);
        } else if (r.status === "error") {
          setDevice(null);
          setWaiting(false);
          setError(r.error ?? "GitHub refused the code");
        }
      } catch (e) {
        if (!cancelled) {
          setDevice(null);
          setWaiting(false);
          setError(String(e));
        }
      }
    };
    const timer = setInterval(tick, Math.max(5, device.interval) * 1000);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [device, g.clientId, update]);

  const connect = async () => {
    setError(null);
    setWaiting(true);
    try {
      const d = await ipc.githubDeviceStart(g.clientId);
      setDevice(d);
      void ipc.openUrl(d.verification_uri);
    } catch (e) {
      setError(String(e));
      setWaiting(false);
    }
  };

  const disconnect = () => {
    setG({ token: "", login: "", avatar: "" });
    setRepos([]);
    toast.success("GitHub disconnected");
  };

  const push = async () => {
    if (!g.token || !g.repo) {
      toast.error("Connect GitHub and pick a repository first");
      return;
    }
    const [owner, repo] = g.repo.split("/");
    const app = useApp.getState();
    const doc = app.activeTab ? getDoc(app.activeTab) : undefined;
    if (!doc) {
      toast.error("Open an asset first", { description: "The GitHub export pushes the asset in the active tab." });
      return;
    }
    const slug = doc.project.meta.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "asset";
    const date = new Date().toISOString().slice(0, 10);
    const design = useDesignz.getState().nodes;
    const files = [
      {
        path: `creatorz/${slug}.crz`,
        content: JSON.stringify(serializeProject(doc.project)),
      },
      {
        path: `creatorz/${slug}.md`,
        content: `# ${doc.project.meta.name}\n\nExported from Creatorz ${CURRENT_VERSION} on ${date}.\n\n- Studio: ${doc.project.settings.studio ?? "model"}\n- Parts: ${doc.project.parts.length}\n- Animations: ${doc.project.animations.length}\n- Format: Creatorz project (.crz, reopen it in Creatorz, or inspect it as JSON)\n`,
      },
    ];
    if (design.length) files.push({ path: `creatorz/designz-${slug}.json`, content: designzJson(design) });
    setPushing(true);
    try {
      const r = await ipc.githubPushFiles({
        token: g.token,
        owner,
        repo,
        branch: g.branch || "main",
        message: `Creatorz: export ${doc.project.meta.name} (${date})`,
        files,
      });
      if (r.failed.length) toast.warning(`${r.pushed} file(s) pushed, ${r.failed.length} failed`, { description: r.failed[0] });
      else toast.success(`${r.pushed} file(s) pushed to ${g.repo}`, { description: r.commit_url ? "Commit created" : undefined });
    } catch (e) {
      toast.error("Push failed", { description: String(e) });
    } finally {
      setPushing(false);
    }
  };

  const updates = useUpdates();

  return (
    <>
      <Section icon={<GitBranch className="size-4" />} title="GitHub account" description="OAuth device flow: no client secret, no password, the token stays on this machine.">
        {g.token ? (
          <>
            <div className="flex items-center gap-4 px-5 py-5">
              {g.avatar ? <img src={g.avatar} alt="" className="size-12 rounded-full object-cover ring-1 ring-white/15" /> : <span className="grid size-12 place-items-center rounded-full bg-white/[0.06]"><GitBranch className="size-6" /></span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-fg">
                  @{g.login}
                  <span className="flex items-center gap-1 rounded bg-ok/12 px-1.5 py-0.5 text-[9.5px] text-ok"><Check className="size-2.5" /> connected</span>
                </div>
                <div className="text-[11.5px] text-fg-3">Repo scope · token stored locally</div>
              </div>
              <Button size="sm" variant="ghost" onClick={disconnect}>Disconnect</Button>
            </div>
            <Row label="Repository" hint={loadingRepos ? "Loading your repositories…" : `${repos.length} repositories available`} stack>
              <div className="flex gap-2">
                <Input list="github-repos" value={g.repo} onChange={(e) => setG({ repo: e.target.value })} placeholder="owner/repository" className="font-mono text-[12px]" />
                <datalist id="github-repos">
                  {repos.map((r) => <option key={r.full_name} value={r.full_name} />)}
                </datalist>
                <Button size="sm" variant="ghost" icon={<RefreshCw className={`size-3.5 ${loadingRepos ? "animate-spin" : ""}`} />} onClick={() => {
                  setLoadingRepos(true);
                  ipc.githubRepos(g.token).then(setRepos).catch((e) => toast.error("Could not list repos", { description: String(e) })).finally(() => setLoadingRepos(false));
                }}>
                  Refresh
                </Button>
              </div>
            </Row>
            <Row label="Branch" hint="Exports are committed here; existing files are updated.">
              <Input value={g.branch} onChange={(e) => setG({ branch: e.target.value })} className="w-32 font-mono text-[12px]" />
            </Row>
            <Row label="Export the active asset" hint="Project JSON, a Markdown summary, and the Designz artboard when there is one.">
              <Button size="sm" variant="primary" icon={<Upload className="size-3.5" />} loading={pushing} onClick={() => void push()}>Push to GitHub</Button>
            </Row>
          </>
        ) : (
          <div className="flex flex-col gap-3 px-5 py-5">
            <p className="text-[12px] leading-relaxed text-fg-3">
              Create an OAuth App in GitHub → Developer settings, enable <span className="font-mono text-fg-2">Device flow</span>, and paste its Client ID here. No secret is needed.
            </p>
            {error && <div className="rounded-lg bg-err/10 px-3 py-2 text-[11.5px] text-err">{error}</div>}
            <div className="flex items-end gap-2">
              <Field label="OAuth App Client ID" className="flex-1">
                <Input value={g.clientId} onChange={(e) => setG({ clientId: e.target.value.trim() })} placeholder="Iv1.0123456789abcdef" className="font-mono text-[12px]" />
              </Field>
              <Button variant="primary" size="md" loading={waiting} disabled={!g.clientId} onClick={() => void connect()}>
                Connect GitHub
              </Button>
            </div>
            <button onClick={() => void ipc.openUrl("https://github.com/settings/developers")} className="self-start text-[11.5px] text-accent-2 hover:underline">
              Open GitHub Developer settings
            </button>
          </div>
        )}
      </Section>

      {device && (
        <Section icon={<LoaderCircle className="size-4 animate-spin" />} title="Waiting for approval" description="A browser tab opened on GitHub. Enter this code there.">
          <div className="flex items-center gap-3 px-5 py-5">
            <span className="selectable rounded-lg bg-white/[0.06] px-4 py-2 font-mono text-[24px] tracking-[0.18em] text-fg">{device.user_code}</span>
            <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => void navigator.clipboard.writeText(device.user_code).then(() => toast.success("Code copied"))}>Copy</Button>
            <Button size="sm" variant="secondary" icon={<ArrowUpRight className="size-3.5" />} onClick={() => void ipc.openUrl(device.verification_uri)}>Open GitHub</Button>
            <div className="flex-1" />
            <button onClick={() => { setDevice(null); setWaiting(false); }} className="grid size-7 place-items-center rounded-md text-fg-4 hover:bg-white/[0.06] hover:text-fg" aria-label="Cancel"><X className="size-4" /></button>
          </div>
        </Section>
      )}

      <Section icon={<RefreshCw className="size-4" />} title="Updates" description={`This build is ${CURRENT_VERSION}. The updater reads the latest GitHub release from l1m00ns/creatorz and installs its MSI (or NSIS setup, if no MSI is published).`} >
        <Row label="Release repository" hint="owner/repository — public or private releases" stack>
          <Input value={settings.updates.repo} onChange={(e) => update({ updates: { ...settings.updates, repo: e.target.value.trim() } })} placeholder="l1m00ns/creatorz" className="font-mono text-[12px]" />
        </Row>
        <Row label="Check on start" hint="One request per launch, at most once every six hours.">
          <Switch checked={settings.updates.checkOnStart} onChange={(v) => update({ updates: { ...settings.updates, checkOnStart: v } })} />
        </Row>
        <Row label="Latest release" hint={updates.error ?? (updates.release ? `${updates.release.tag} is available` : "No newer release found")}>
          <div className="flex items-center gap-2">
            {updates.release && updateAsset(updates.release) && (
              <Button
                size="sm"
                variant="secondary"
                icon={<ArrowUpRight className="size-3.5" />}
                loading={updates.installing}
                onClick={() => void updates.install()}
              >
                {updates.progress !== null ? `Installing… ${Math.round(updates.progress * 100)}%` : `Install ${updates.release.tag} (${(updateAsset(updates.release)!.size / 1048576).toFixed(1)} MB)`}
              </Button>
            )}
            {updates.release && !updateAsset(updates.release) && (
              <Button size="sm" variant="secondary" icon={<ArrowUpRight className="size-3.5" />} onClick={() => void ipc.openUrl(updates.release!.url)}>Open release</Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<RefreshCw className={`size-3.5 ${updates.checking ? "animate-spin" : ""}`} />}
              loading={updates.checking}
              onClick={() => void updates.check(true).then((r) => toast[r && isNewer(r.tag) ? "success" : "message"](r ? `Update ${r.tag} available` : "You are up to date"))}
            >
              Check now
            </Button>
          </div>
        </Row>
      </Section>
    </>
  );
}
