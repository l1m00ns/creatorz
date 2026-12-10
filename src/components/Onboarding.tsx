import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Check, LogIn, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../store/app";
import type { AssetMode, Studio } from "../core/types";
import { ipc, isTauri } from "../lib/ipc";
import { cn } from "../lib/utils";
import { LogoMark } from "./Logo";
import { MODES, ModeGlyph, StatusBadge } from "./ModePicker";
import { AgentLogo } from "./ProviderLogo";
import { ModelPicker } from "./ModelPicker";
import { STUDIOS } from "./StudioSwitch";
import { Button, StatusDot, Switch } from "./ui";
import { Flag, LanguagePicker } from "./LanguagePicker";

const STEPS = ["Creatorz", "Build mode", "AI", "Preferences"] as const;

function StepTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5">
      <h2 className="text-[20px] font-semibold tracking-[-0.022em] text-fg">{title}</h2>
      {children && <p className="mt-1.5 max-w-[560px] text-[13px] leading-relaxed text-fg-3">{children}</p>}
    </div>
  );
}

const STUDIO_TEXT: Record<Studio, string> = {
  model: "Build props, characters and buildings as voxels or meshes.",
  animatorz: "Import a model, get a skeleton fitted to it, animate it.",
  soundz: "Design sounds from their physics, struck metal to creature roars, and export them as WAV.",
  visualz: "Build fire, smoke, magic and impact effects, on their own or on an animation.",
  roblox: "Watch Roblox Studio live while the AI builds, scripts and tests your place.",
};

function Welcome() {
  const language = useApp((s) => s.settings.language);
  const update = useApp((s) => s.updateSettings);
  return (
    <div>
      <LogoMark className="mb-4 size-11" />
      <StepTitle title="Game assets, made with AI on your computer">No account. Your AI agent works in the app with its own tools, and you see each change as it happens.</StepTitle>
      <div className="mb-5 rounded-xl border border-line p-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <div>
            <div className="text-[12.5px] font-medium text-fg">Your language</div>
            <div className="text-[11.5px] text-fg-3">The agent answers in it. Change it anytime in Settings.</div>
          </div>
          <Flag code={language} className="h-[15px] w-[21px]" />
        </div>
        <LanguagePicker compact value={language} onChange={(code) => update({ language: code })} />
      </div>
      <div className="divide-y divide-line rounded-lg border border-line">
        {STUDIOS.map((s) => (
          <div key={s.id} className="flex items-center gap-3 px-3.5 py-2.5">
            <s.icon className="size-4 shrink-0 text-fg-3" />
            <span className="w-[86px] shrink-0 text-[13px] text-fg">{s.label}</span>
            <span className="text-[12.5px] text-fg-3">{STUDIO_TEXT[s.id]}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-fg-4">Everything exports to standard formats, and the Creatorz plugin sends it straight to Roblox Studio.</p>
    </div>
  );
}

function ModeStep() {
  const mode = useApp((s) => s.settings.generation.mode);
  const update = useApp((s) => s.updateSettings);
  const pick = (m: AssetMode) => update((s) => ({ generation: { ...s.generation, mode: m } }));
  return (
    <div>
      <StepTitle title="How should new models be built?">This is only the default. You pick the mode for each asset.</StepTitle>
      <div className="grid grid-cols-3 gap-2.5">
        {MODES.map((m) => {
          const on = mode === m.id;
          return (
            <button key={m.id} onClick={() => pick(m.id)} className={cn("flex flex-col gap-2.5 rounded-lg border p-3.5 text-left transition-colors", on ? "border-fg-2 bg-white/[0.04]" : "border-line hover:border-line-3")}>
              <div className="flex items-center gap-2">
                <ModeGlyph mode={m.id} size={18} />
                <span className="text-[13.5px] font-medium text-fg">{m.label}</span>
                <StatusBadge status={m.status} />
                {on && <Check className="ml-auto size-3.5 text-fg" />}
              </div>
              <div className="text-[12px] leading-snug text-fg-2">{m.tagline}</div>
              <div className="text-[11.5px] leading-relaxed text-fg-3">{m.bestFor}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AIStep({ onClose }: { onClose: () => void }) {
  const providers = useApp((s) => s.providers);
  const detecting = useApp((s) => s.detecting);
  const detect = useApp((s) => s.detectProviders);
  const setView = useApp((s) => s.setView);
  return (
    <div>
      <StepTitle title="Which AI does the work?">Claude Code, Codex and OpenCode are detected on this computer and need no key. Freebuff works free with a freebuff.com account — sign in from Providers, no API key. Other cloud providers work with a key, and some are free.</StepTitle>
      <div className="grid grid-cols-3 gap-2.5">
        {(["claude", "codex", "opencode"] as const).map((id) => {
          const st = providers.find((p) => p.id === id);
          const tone = detecting ? "busy" : !st?.installed ? "idle" : st.authenticated ? "ok" : "warn";
          return (
            <div key={id} className="flex items-center gap-3 rounded-lg border border-line p-3">
              <AgentLogo agent={{ kind: id }} size={32} />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-fg">{id === "claude" ? "Claude Code" : id === "codex" ? "Codex" : "OpenCode"}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-fg-3">
                  <StatusDot tone={tone} />
                  {detecting ? "Detecting" : !st?.installed ? "Not installed" : st.authenticated ? "Ready" : "Sign-in needed"}
                </div>
              </div>
              {st?.installed && !st.authenticated && (
                <Button size="sm" variant="white" icon={<LogIn className="size-3.5" />} onClick={() => void ipc.openLoginTerminal(id).catch((e) => toast.error(String(e)))}>
                  Sign in
                </Button>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-[12px] text-fg-3">Use</span>
        <ModelPicker side="top" />
        <Button size="sm" variant="ghost" icon={<RefreshCw className={cn("size-3.5", detecting && "animate-spin")} />} onClick={() => void detect()} disabled={detecting || !isTauri}>
          Detect again
        </Button>
        <div className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onClose();
            setView("providers");
          }}
        >
          Cloud providers
        </Button>
      </div>
    </div>
  );
}

function PrefsStep() {
  const gen = useApp((s) => s.settings.generation);
  const appearance = useApp((s) => s.settings.appearance);
  const update = useApp((s) => s.updateSettings);
  const rows: { t: string; d: string; on: boolean; set: (v: boolean) => void }[] = [
    { t: "Questions first", d: "The AI asks about anything unclear before it starts.", on: gen.askQuestions, set: (v) => update({ generation: { ...gen, askQuestions: v } }) },
    { t: "Rig and animate by default", d: "Characters and creatures get parts, pivots and clips.", on: gen.animate, set: (v) => update({ generation: { ...gen, animate: v } }) },
    { t: "Self-review", d: "The AI renders and checks its work before it finishes.", on: gen.autoReview, set: (v) => update({ generation: { ...gen, autoReview: v } }) },
    { t: "More room in the studios", d: "The sidebar collapses while you work.", on: appearance.autoCollapse, set: (v) => update({ appearance: { ...appearance, autoCollapse: v } }) },
  ];
  return (
    <div>
      <StepTitle title="Preferences">You can change these in Settings at any time.</StepTitle>
      <div className="divide-y divide-line rounded-lg border border-line">
        {rows.map((r) => (
          <label key={r.t} className="flex cursor-default items-center gap-3 px-3.5 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-fg">{r.t}</span>
              <span className="block text-[12px] text-fg-3">{r.d}</span>
            </span>
            <Switch checked={r.on} onChange={r.set} />
          </label>
        ))}
      </div>
    </div>
  );
}

export function Onboarding() {
  const ready = useApp((s) => s.ready);
  const onboarded = useApp((s) => s.settings.onboarded);
  const manual = useApp((s) => s.onboardingOpen);
  const open = ready && (manual || !onboarded);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const finish = () => {
    useApp.setState({ onboardingOpen: false });
    useApp.getState().updateSettings({ onboarded: true });
  };
  const last = step === STEPS.length - 1;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "Enter" && !(e.target as HTMLElement).closest("textarea, input, button")) {
        if (last) finish();
        else setStep((s) => s + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, last]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/70 p-6">
      <div className="flex h-[min(520px,92vh)] w-[min(760px,96vw)] flex-col overflow-hidden rounded-xl border border-line-2 bg-panel">
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line pl-4 pr-2">
          {STEPS.map((s, i) => (
            <button key={s} onClick={() => setStep(i)} className={cn("h-7 rounded-md px-2 text-[12px] transition-colors", i === step ? "text-fg" : "text-fg-4 hover:text-fg-3")}>
              {s}
            </button>
          ))}
          <div className="flex-1" />
          <button onClick={finish} className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-white/[0.07] hover:text-fg" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-7 py-6">
          {step === 0 && <Welcome />}
          {step === 1 && <ModeStep />}
          {step === 2 && <AIStep onClose={finish} />}
          {step === 3 && <PrefsStep />}
        </div>
        <div className="flex h-14 shrink-0 items-center gap-2 border-t border-line px-4">
          <Button variant="ghost" onClick={finish}>
            Skip
          </Button>
          <div className="flex-1" />
          {step > 0 && (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          {last ? (
            <Button variant="white" onClick={finish}>
              Start
            </Button>
          ) : (
            <Button variant="white" iconRight={<ArrowRight className="size-3.5" />} onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
