import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Box, Check, ExternalLink, LoaderCircle, LogIn, ShieldCheck, Sparkles, WifiOff } from "lucide-react";
import { useAuth, DISCORD_REDIRECT_URI, DEFAULT_DISCORD_CLIENT_ID } from "../store/auth";
import { CURRENT_VERSION } from "../data/patchNotes";
import { ipc, isTauri } from "../lib/ipc";
import { Button, Input, Tip } from "./ui";
import { LogoMark, Wordmark } from "./Logo";
import { cn } from "../lib/utils";
import { EASE } from "../lib/motion";

/**
 * First screen when no session exists. Discord is used for identity only: the app works fully
 * without an account, so "Continue without an account" is always one click away.
 */
export function LoginScreen() {
  const status = useAuth((s) => s.status);
  const error = useAuth((s) => s.error);
  const clientId = useAuth((s) => s.clientId);
  const setClientId = useAuth((s) => s.setClientId);
  const signIn = useAuth((s) => s.signIn);
  const guest = useAuth((s) => s.continueAsGuest);
  const [showSetup, setShowSetup] = useState(!clientId);
  const busy = status === "signing";

  return (
    <div className="relative flex h-full w-full overflow-hidden bg-bg">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.35]" />
      <div
        className="pointer-events-none absolute -left-40 top-1/2 size-[620px] -translate-y-1/2 rounded-full opacity-40 blur-[120px]"
        style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--cz-accent) 45%, transparent), transparent 70%)" }}
      />
      <div
        className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full opacity-25 blur-[120px]"
        style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--cz-accent-2) 55%, transparent), transparent 70%)" }}
      />

      <div className="relative z-10 grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="hidden min-h-0 flex-col justify-between p-12 lg:flex">
          <div className="flex items-center gap-2.5">
            <LogoMark className="size-6" />
            <Wordmark className="text-[15px]" />
          </div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="max-w-[440px]">
            <h1 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.035em] text-fg">
              Build the game,
              <br />
              <span className="text-fg-3">not just the assets.</span>
            </h1>
            <p className="mt-4 text-[13.5px] leading-relaxed text-fg-3">
              Creatorz connects your agents to models, sounds, effects and Roblox Studio. One brief, one live scene, every tool in reach.
            </p>
            <div className="mt-8 flex flex-col gap-3">
              {[
                { icon: Box, title: "Voxel, Low Poly and Normal in one scene", hint: "Rig, animate and export without leaving the studio." },
                { icon: Sparkles, title: "Any agent, any provider", hint: "Claude Code, Codex, OpenCode, Devin, Copilot, or a key of your own." },
                { icon: ShieldCheck, title: "Your files, your machine", hint: "Projects stay on disk. The bridge only listens on 127.0.0.1." },
              ].map((f) => (
                <div key={f.title} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-fg-2">
                    <f.icon className="size-3.5" />
                  </span>
                  <div>
                    <div className="text-[12.5px] font-medium text-fg">{f.title}</div>
                    <div className="text-[11.5px] leading-snug text-fg-4">{f.hint}</div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
          <div className="text-[11px] text-fg-4">Version {CURRENT_VERSION} · desktop · Windows, macOS, Linux</div>
        </div>

        <div className="flex min-h-0 items-center justify-center p-6 lg:p-12">
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: EASE }}
            className="w-full max-w-[400px] rounded-2xl bg-panel p-7 shadow-[var(--shadow-pop)]"
          >
            <div className="mb-6 flex items-center gap-2.5 lg:hidden">
              <LogoMark className="size-6" />
              <Wordmark className="text-[15px]" />
            </div>
            <h2 className="text-[19px] font-semibold tracking-[-0.025em] text-fg">Sign in</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-fg-3">
              Keep your settings, quotas and studio links on every machine. No password is ever stored: Discord handles the sign-in.
            </p>

            <button
              onClick={() => void signIn()}
              disabled={busy || !isTauri}
              className={cn(
                "mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-[10px] bg-[#5865F2] text-[13px] font-semibold text-white transition-all",
                "hover:bg-[#4752c4] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <DiscordGlyph className="size-[18px]" />}
              {busy ? "Waiting for Discord…" : "Continue with Discord"}
            </button>
            {!isTauri && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-warn/10 px-3 py-2 text-[11.5px] leading-snug text-warn">
                <WifiOff className="mt-0.5 size-3.5 shrink-0" />
                Sign-in needs the desktop app. In a browser preview, continue without an account.
              </div>
            )}
            {error && (
              <div className="mt-2 rounded-lg bg-err/10 px-3 py-2 text-[11.5px] leading-snug text-err">{error}</div>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-line" />
              <span className="text-[10.5px] uppercase tracking-[0.08em] text-fg-4">or</span>
              <div className="h-px flex-1 bg-line" />
            </div>

            <Button variant="secondary" size="lg" className="w-full" icon={<ArrowRight className="size-4" />} onClick={guest}>
              Continue without an account
            </Button>
            <p className="mt-2 text-center text-[11px] leading-snug text-fg-4">Everything works. Quotas, sync and team features need an account.</p>

            <button
              onClick={() => setShowSetup((v) => !v)}
              className="mt-6 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11.5px] text-fg-4 transition-colors hover:bg-white/[0.03] hover:text-fg-2"
            >
              <span className="flex items-center gap-1.5">
                <LogIn className="size-3" /> Discord application setup
              </span>
              <span>{showSetup ? "Hide" : "Show"}</span>
            </button>
            {showSetup && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="overflow-hidden">
                <div className="mt-2 rounded-xl bg-white/[0.025] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                  <label className="text-[11px] font-medium text-fg-2">Your Discord application Client ID</label>
                  <p className="mt-0.5 text-[10px] leading-snug text-fg-4">Your own ID is used by default. Leave it empty to sign in through the official Creatorz app.</p>
                  <Input
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Your Client ID (empty = Creatorz official app)"
                    inputMode="numeric"
                    className="mt-1.5 font-mono text-[12px]"
                  />
                  {clientId && (clientId !== DEFAULT_DISCORD_CLIENT_ID ? (
                    <p className="mt-1 text-[10px] leading-snug text-fg-3">Sign-in will use <code className="text-fg-2">{clientId}</code>. Clear the field to go back to none.</p>
                  ) : (
                    <p className="mt-1 text-[10px] leading-snug text-fg-3">This is the official Creatorz app ID. Clear the field and paste your own to use your application.</p>
                  ))}
                  <ol className="mt-2 flex flex-col gap-1 text-[10.5px] leading-relaxed text-fg-4">
                    <li>1. Create an application at discord.com/developers/applications.</li>
                    <li>2. OAuth2 → Redirects → add exactly <code className="selectable text-fg-2">{DISCORD_REDIRECT_URI}</code>.</li>
                    <li>3. OAuth2 → Public Client → turn it on. No Client Secret is needed or stored.</li>
                    <li>4. Paste YOUR Client ID above, then press Continue with Discord.</li>
                    <li>5. To use the official Creatorz app instead, clear the field and press Continue.</li>
                  </ol>
                  <button
                    onClick={() => void ipc.openUrl("https://discord.com/developers/applications")}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] text-accent-2 hover:underline"
                  >
                    Open Discord Developer Portal <ExternalLink className="size-3" />
                  </button>
                </div>
              </motion.div>
            )}

            <div className="mt-5 flex items-center justify-center gap-1.5 text-[10.5px] text-fg-4">
              <Check className="size-3 text-ok" /> Only <code className="text-fg-3">identify</code> and <code className="text-fg-3">email</code> scopes are requested
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function DiscordGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M20.317 4.369A19.79 19.79 0 0 0 15.432 3c-.21.375-.455.88-.623 1.283a18.27 18.27 0 0 0-5.617 0A12.6 12.6 0 0 0 8.56 3a19.74 19.74 0 0 0-4.886 1.37C.653 9.045-.226 13.58.214 18.057a19.9 19.9 0 0 0 6.06 3.055c.48-.66.91-1.36 1.28-2.094a12.9 12.9 0 0 1-2.016-.972c.169-.124.334-.253.494-.387a14.2 14.2 0 0 0 12.02 0c.162.134.327.263.495.387-.64.38-1.317.706-2.02.973.372.732.8 1.433 1.281 2.093a19.86 19.86 0 0 0 6.062-3.055c.52-5.177-.877-9.67-3.553-13.688ZM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.42 0-1.334.955-2.42 2.157-2.42 1.21 0 2.176 1.095 2.157 2.42 0 1.335-.955 2.42-2.157 2.42Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.42 0-1.334.955-2.42 2.157-2.42 1.21 0 2.176 1.095 2.157 2.42 0 1.335-.946 2.42-2.157 2.42Z" />
    </svg>
  );
}
