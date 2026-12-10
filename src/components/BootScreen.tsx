import { motion } from "motion/react";
import { Check, Sparkles } from "lucide-react";
import { useApp } from "../store/app";
import { LogoMark } from "./Logo";
import { CURRENT_VERSION } from "../data/patchNotes";
import { EASE } from "../lib/motion";
import { t as translateUi } from "../i18n";
import type { StringKey } from "../i18n/strings/en";

const STEP_KEYS: { at: number; key: StringKey }[] = [
  { at: 0.12, key: "boot.loadingSettings" },
  { at: 0.32, key: "boot.startingBridge" },
  { at: 0.55, key: "boot.openingLibrary" },
  { at: 0.78, key: "boot.restoringTabs" },
];

/** Small floating voxel squares orbiting the mark — a nod to the editor. */
const VOXELS = [
  { className: "absolute -left-20 top-8 size-2.5 rotate-12 bg-accent/80", delay: 0, dur: 3.1 },
  { className: "absolute -right-16 top-14 size-2 rotate-45 bg-white/40", delay: 0.5, dur: 2.6 },
  { className: "absolute -right-10 -top-3 size-1.5 -rotate-12 bg-accent/50", delay: 1, dur: 3.6 },
];

/** Corner brackets framing the boot stage. */
function Corner({ className }: { className: string }) {
  return <span aria-hidden className={`pointer-events-none absolute size-5 border-line-3 ${className}`} />;
}

export function BootScreen() {
  const step = useApp((s) => s.bootStep);
  const progress = useApp((s) => s.bootProgress);
  const language = useApp((s) => s.settings.language);
  void language; // re-render in the chosen language while settings load
  const dt = STEP_KEYS.find((s) => Math.abs(progress - s.at) < 0.05);
  const label = dt ? translateUi(dt.key) : step;
  const pct = Math.round(Math.min(1, Math.max(0.04, progress)) * 100);

  return (
    <motion.div
      exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: 0.28, ease: EASE } }}
      className="fixed inset-0 z-[60] grid place-items-center overflow-hidden bg-bg"
    >
      {/* backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_50%_0%,transparent,var(--color-bg)_78%)]" />
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.35]" />
      {/* accent wash from the top */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(60%_100%_at_50%_0%,var(--color-accent)_0%,transparent_70%)] opacity-[0.12]" />

      {/* frame corners */}
      <Corner className="left-5 top-5 border-l border-t" />
      <Corner className="right-5 top-5 border-r border-t" />
      <Corner className="bottom-5 left-5 border-b border-l" />
      <Corner className="bottom-5 right-5 border-b border-r" />

      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} className="relative flex w-[380px] max-w-[86vw] flex-col items-center">
        <div className="relative mb-7 grid place-items-center">
          <motion.span
            animate={{ scale: [0.9, 1.3, 0.9], opacity: [0.28, 0, 0.28] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute size-28 rounded-full bg-accent/25 blur-2xl"
          />
          <motion.span
            animate={{ scale: [1.15, 0.85, 1.15], opacity: [0, 0.12, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut", delay: 1.6 }}
            className="absolute size-36 rounded-full bg-accent/20 blur-3xl"
          />
          <motion.span
            animate={{ rotate: 360 }}
            transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
            className="absolute size-[86px] rounded-full border border-dashed border-line-3"
          />
          <motion.span
            animate={{ rotate: -360 }}
            transition={{ duration: 34, repeat: Infinity, ease: "linear" }}
            className="absolute size-[108px] rounded-full border border-white/[0.05]"
          />
          {VOXELS.map((v, i) => (
            <motion.span
              key={i}
              animate={{ y: [0, -9, 0], rotate: [0, 14, 0] }}
              transition={{ duration: v.dur, repeat: Infinity, ease: "easeInOut", delay: v.delay }}
              className={v.className}
            />
          ))}
          <motion.div initial={{ scale: 0.7, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }} className="relative">
            <LogoMark className="size-16 drop-shadow-[0_10px_30px_rgba(0,0,0,0.55)]" />
          </motion.div>
        </div>

        <div className="cz-display flex text-[30px] leading-none tracking-[-0.02em] text-fg" aria-label="Creatorz">
          {"Creatorz".split("").map((ch, i) => (
            <motion.span
              key={i}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18 + i * 0.045, duration: 0.45, ease: EASE }}
              className="inline-block"
            >
              {ch}
            </motion.span>
          ))}
        </div>
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 0.55, duration: 0.6, ease: EASE }}
          className="bg-gradient-accent mt-3 h-px w-24 origin-center rounded-full"
        />
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45, duration: 0.5, ease: EASE }}
          className="mt-3 flex items-center gap-2 text-[11px] text-fg-4"
        >
          <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono">v{CURRENT_VERSION}</span>
          <span>·</span>
          <span className="flex items-center gap-1">
            <Sparkles className="size-2.5 animate-pulse text-accent" /> Mission Control
          </span>
        </motion.div>

        <div className="mt-8 w-full">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="truncate text-[12px] text-fg-2">{label}</span>
            <span className="font-mono text-[10.5px] tabular-nums text-fg-4">{pct}%</span>
          </div>
          <div className="relative h-[3px] overflow-hidden rounded-full bg-white/[0.07]">
            <motion.div
              className="bg-gradient-accent absolute inset-y-0 left-0 rounded-full"
              style={{ boxShadow: "0 0 14px var(--color-accent)" }}
              animate={{ width: `${Math.max(4, pct)}%` }}
              transition={{ duration: 0.45, ease: EASE }}
            />
            <motion.div
              className="absolute inset-y-0 w-16 bg-white/20 blur-md"
              animate={{ x: ["-15%", "380%"] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>
        </div>

        <div className="mt-7 flex w-full flex-col gap-1">
          {STEP_KEYS.map((s, i) => {
            const nextAt = STEP_KEYS[i + 1]?.at ?? 1;
            const done = progress >= nextAt;
            const active = !done && progress >= s.at;
            return (
              <motion.div
                key={s.key}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: done || active ? 1 : 0.35, x: 0 }}
                transition={{ delay: 0.2 + i * 0.08, duration: 0.4, ease: EASE }}
                className={`flex items-center gap-2.5 rounded-md px-2 py-1 text-[11.5px] ${active ? "bg-white/[0.035]" : ""}`}
              >
                <span className="w-5 shrink-0 font-mono text-[9px] tabular-nums text-fg-4">{String(i + 1).padStart(2, "0")}</span>
                <span
                  className={
                    done
                      ? "grid size-4 shrink-0 place-items-center rounded-full bg-ok/15 text-ok"
                      : active
                        ? "grid size-4 shrink-0 place-items-center rounded-full bg-accent/15 text-accent"
                        : "grid size-4 shrink-0 place-items-center rounded-full bg-white/[0.05] text-fg-4"
                  }
                >
                  {done ? <Check className="size-2.5" /> : active ? <span className="size-1.5 animate-pulse rounded-full bg-accent" /> : <span className="size-1 rounded-full bg-fg-4" />}
                </span>
                <span className={done ? "text-fg-3" : active ? "text-fg" : "text-fg-4"}>{translateUi(s.key)}</span>
                {done && <span className="ml-auto font-mono text-[9.5px] text-fg-4">done</span>}
                {active && <span className="ml-auto font-mono text-[9.5px] text-accent">working</span>}
              </motion.div>
            );
          })}
        </div>
      </motion.div>

      {/* footer corners */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.7, duration: 0.6, ease: EASE }}
        className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-10 pb-7 text-[10.5px] text-fg-4"
      >
        <span>Local-first studio · your files never leave this machine</span>
        <span className="font-mono tabular-nums">
          v{CURRENT_VERSION} · {pct}%
        </span>
      </motion.div>
    </motion.div>
  );
}
