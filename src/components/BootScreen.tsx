import { motion } from "motion/react";
import { Check, Sparkles } from "lucide-react";
import { THEMES, useApp } from "../store/app";
import { LogoMark } from "./Logo";
import { CURRENT_VERSION } from "../data/patchNotes";
import { EASE } from "../lib/motion";

const STEPS = [
  { at: 0.12, label: "Loading your settings" },
  { at: 0.32, label: "Starting the MCP bridge" },
  { at: 0.55, label: "Opening your library" },
  { at: 0.78, label: "Restoring your tabs" },
];

export function BootScreen() {
  const step = useApp((s) => s.bootStep);
  const progress = useApp((s) => s.bootProgress);
  const theme = useApp((s) => s.settings.theme);
  const wallpaper = THEMES[theme.id]?.wallpaper;
  const pct = Math.round(Math.min(1, Math.max(0.04, progress)) * 100);

  return (
    <motion.div
      exit={{ opacity: 0, filter: "blur(6px)", transition: { duration: 0.28, ease: EASE } }}
      className="fixed inset-0 z-[60] grid place-items-center overflow-hidden bg-bg"
    >
      {/* backdrop */}
      {wallpaper && (
        <motion.img
          src={wallpaper}
          alt=""
          initial={{ scale: 1.08, opacity: 0 }}
          animate={{ scale: 1, opacity: 0.35 }}
          transition={{ duration: 1.6, ease: EASE }}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_50%_0%,transparent,var(--color-bg)_78%)]" />
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-[0.35]" />

      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} className="relative flex w-[380px] max-w-[86vw] flex-col items-center">
        <div className="relative mb-7 grid place-items-center">
          <motion.span
            animate={{ scale: [0.9, 1.25, 0.9], opacity: [0.28, 0, 0.28] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute size-28 rounded-full bg-accent/25 blur-2xl"
          />
          <motion.span
            animate={{ rotate: 360 }}
            transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
            className="absolute size-[86px] rounded-full border border-dashed border-line-3"
          />
          <motion.div initial={{ scale: 0.7, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }} className="relative">
            <LogoMark className="size-16 drop-shadow-[0_10px_30px_rgba(0,0,0,0.55)]" />
          </motion.div>
        </div>

        <div className="cz-display text-[30px] leading-none tracking-[-0.02em] text-fg">Creatorz</div>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-fg-4">
          <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono">v{CURRENT_VERSION}</span>
          <span>·</span>
          <span className="flex items-center gap-1">
            <Sparkles className="size-2.5 text-accent" /> Mission Control
          </span>
        </div>

        <div className="mt-8 w-full">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="truncate text-[12px] text-fg-2">{step}</span>
            <span className="font-mono text-[10.5px] tabular-nums text-fg-4">{pct}%</span>
          </div>
          <div className="relative h-[3px] overflow-hidden rounded-full bg-white/[0.07]">
            <motion.div
              className="bg-gradient-accent absolute inset-y-0 left-0 rounded-full"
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

        <div className="mt-7 flex w-full flex-col gap-2">
          {STEPS.map((s, i) => {
            const nextAt = STEPS[i + 1]?.at ?? 1;
            const done = progress >= nextAt;
            const active = !done && progress >= s.at;
            return (
              <motion.div
                key={s.label}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: done || active ? 1 : 0.35, x: 0 }}
                transition={{ delay: 0.2 + i * 0.08, duration: 0.4, ease: EASE }}
                className="flex items-center gap-2.5 text-[11.5px]"
              >
                <span
                  className={
                    done
                      ? "grid size-4 place-items-center rounded-full bg-ok/15 text-ok"
                      : active
                        ? "grid size-4 place-items-center rounded-full bg-accent/15 text-accent"
                        : "grid size-4 place-items-center rounded-full bg-white/[0.05] text-fg-4"
                  }
                >
                  {done ? <Check className="size-2.5" /> : active ? <span className="size-1.5 animate-pulse rounded-full bg-accent" /> : <span className="size-1 rounded-full bg-fg-4" />}
                </span>
                <span className={done ? "text-fg-3" : active ? "text-fg" : "text-fg-4"}>{s.label}</span>
                {done && <span className="ml-auto font-mono text-[9.5px] text-fg-4">done</span>}
                {active && <span className="ml-auto font-mono text-[9.5px] text-accent">working</span>}
              </motion.div>
            );
          })}
        </div>

        <div className="mt-10 text-center text-[10.5px] leading-relaxed text-fg-4">
          Local-first studio · your files never leave this machine
        </div>
      </motion.div>
    </motion.div>
  );
}
