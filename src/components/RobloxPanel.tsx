import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useApp } from "../store/app";
import { getDoc, useDocs } from "../store/doc";
import { useStudioLink } from "../store/studioLink";
import { ipc, isTauri } from "../lib/ipc";
import { assetEmpty } from "../core/project";
import { copyText, cn } from "../lib/utils";
import { sendAsset, sendEffect, sendSound } from "../engine/studioSend";
import { Button, Field, Input, Modal, Segmented } from "./ui";

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={cn("mt-px grid size-5 shrink-0 place-items-center rounded-full text-[11px]", done ? "bg-ok/15 text-ok" : "bg-white/[0.07] text-fg-2")}>{done ? <Check className="size-3" /> : n}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-fg">{title}</div>
        <div className="mt-1.5">{children}</div>
      </div>
    </div>
  );
}

export function SendRow({ label, detail, onSend, disabled }: { label: string; detail?: string; onSend: () => Promise<string>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] text-fg">{label}</div>
        {detail && <div className="truncate text-[11px] text-fg-4">{detail}</div>}
      </div>
      <Button
        size="sm"
        loading={busy}
        disabled={disabled}
        onClick={() => {
          setBusy(true);
          void onSend()
            .then((m) => toast.success("Sent to Roblox Studio", { description: m }))
            .catch((e) => toast.error("Could not send", { description: e instanceof Error ? e.message : String(e) }))
            .finally(() => setBusy(false));
        }}
      >
        Send
      </Button>
    </div>
  );
}

export function RobloxPanel() {
  const open = useApp((s) => s.robloxOpen);
  const roblox = useApp((s) => s.settings.roblox);
  const update = useApp((s) => s.updateSettings);
  const activeTab = useApp((s) => s.activeTab);
  useDocs((s) => s.ticks[activeTab ?? ""]);
  const doc = activeTab ? getDoc(activeTab) : undefined;
  const status = useStudioLink((s) => s.status);
  const refresh = useStudioLink((s) => s.refresh);
  const newCode = useStudioLink((s) => s.newCode);
  const disconnect = useStudioLink((s) => s.disconnect);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!open) return;
    void refresh().then(() => {
      const st = useStudioLink.getState().status;
      if (!st.connected && !st.code) void newCode();
    });
  }, [open, refresh, newCode]);

  const install = async () => {
    setInstalling(true);
    try {
      const r = await ipc.studioInstallPlugin();
      toast.success("Plugin installed", { description: r.iconFolders ? "Restart Roblox Studio to load it." : "Restart Roblox Studio to load it. The toolbar icon could not be installed because no Studio version was found." });
      await refresh();
    } catch (e) {
      toast.error("Could not install the plugin", { description: String(e) });
    } finally {
      setInstalling(false);
    }
  };

  const setRoblox = (patch: Partial<typeof roblox>) => update((s) => ({ roblox: { ...s.roblox, ...patch } }));
  const hasKey = !!(roblox.apiKey && roblox.creatorId);

  return (
    <Modal open={open} onOpenChange={(v) => useApp.setState({ robloxOpen: v })} title="Roblox Studio" description={status.connected ? `Connected${status.place ? ` to ${status.place}` : ""}` : "Build, script and test in your place from Creatorz"} className="w-[560px]">
      <div className="flex flex-col gap-5">
        {!isTauri && <div className="rounded-md border border-line px-3 py-2 text-[12px] text-fg-3">The connection needs the desktop app.</div>}
        <Step n={1} title="Install the plugin" done={status.pluginInstalled}>
          <div className="flex items-center gap-2">
            <Button size="sm" variant={status.pluginInstalled ? "subtle" : "white"} loading={installing} disabled={!isTauri} onClick={() => void install()}>
              {status.pluginInstalled ? "Reinstall" : "Install"}
            </Button>
            <span className="text-[11.5px] text-fg-4">{status.pluginInstalled ? "Installed. Restart Studio if it does not show." : "Then restart Roblox Studio."}</span>
          </div>
        </Step>
        <Step n={2} title={status.connected ? "Connected" : "Enter this code in the plugin"} done={status.connected}>
          {status.connected ? (
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-2">{status.place ?? "Roblox Studio"}</span>
              <Button size="sm" variant="ghost" onClick={() => void disconnect()}>
                Disconnect
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="rounded-md bg-white/[0.05] px-4 py-2 font-mono text-[22px] tracking-[0.18em] text-fg selectable">{status.code ?? "------"}</div>
                <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} disabled={!status.code} onClick={() => status.code && void copyText(status.code)}>
                  Copy
                </Button>
                <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3.5" />} disabled={!isTauri} onClick={() => void newCode()}>
                  New code
                </Button>
              </div>
              <div className="mt-1.5 text-[11.5px] leading-relaxed text-fg-4">In Studio: Plugins tab, then Creatorz. Studio asks once to allow requests to this computer: allow it. Creatorz has to stay open while they are connected.</div>
            </>
          )}
        </Step>
        {doc && (
          <Step n={3} title={`Send from ${doc.project.meta.name}`}>
            <div className="rounded-md border border-line px-3 py-0.5">
              <SendRow
                label="Asset"
                detail={`${doc.project.parts.length} parts, ${doc.project.animations.length} animations${doc.project.model ? (hasKey ? ", uploaded as a model" : ", rebuilt per bone") : ""}`}
                disabled={!status.connected || assetEmpty(doc.project)}
                onSend={() => sendAsset(doc.project)}
              />
              {(doc.project.effects ?? []).map((e) => (
                <SendRow key={e.id} label={e.name} detail="Effect: particle emitters and a Play module" disabled={!status.connected} onSend={() => sendEffect(doc.project, e)} />
              ))}
              {(doc.project.sounds ?? []).map((s) => (
                <SendRow key={s.id} label={s.name} detail={hasKey ? "Sound: uploaded with your key" : "Sound: needs an Open Cloud key"} disabled={!status.connected || !hasKey} onSend={() => sendSound(s)} />
              ))}
            </div>
          </Step>
        )}
        <details className="group border-t border-line pt-3">
          <summary className="cursor-default text-[12.5px] text-fg-2 hover:text-fg">Open Cloud key, for sounds and imported models</summary>
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-[11.5px] leading-relaxed text-fg-3">
              Roblox only accepts audio uploaded to an account, and a key is the only way to keep skin weights and textures on an imported model. Create one on Creator Hub with the permissions you want the agent to have. It stays on this computer, and the same key lets the agent act on your account through Open Cloud: publish a place, read or write data stores, change experiences and places, manage assets. The key's scopes are the limit: it can do exactly what you granted there.
            </p>
            <Field label="API key">
              <Input type="password" value={roblox.apiKey} onChange={(e) => setRoblox({ apiKey: e.target.value })} className="font-mono text-[12px]" autoComplete="off" />
            </Field>
            <div className="grid grid-cols-[auto_1fr] items-end gap-3">
              <Field label="Owner">
                <Segmented size="sm" value={roblox.creatorType} onChange={(creatorType) => setRoblox({ creatorType })} options={[{ value: "user", label: "User" }, { value: "group", label: "Group" }]} />
              </Field>
              <Field label={roblox.creatorType === "user" ? "User id" : "Group id"}>
                <Input value={roblox.creatorId} onChange={(e) => setRoblox({ creatorId: e.target.value.replace(/\D/g, "") })} className="font-mono text-[12px]" />
              </Field>
            </div>
          </div>
        </details>
      </div>
    </Modal>
  );
}
