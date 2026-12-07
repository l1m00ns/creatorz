import { motion } from "motion/react";
import { useApp } from "../store/app";
import { LogoMark } from "./Logo";

export function BootScreen() {
  const step = useApp((s) => s.bootStep);
  const progress = useApp((s) => s.bootProgress);
  return (
    <motion.div exit={{ opacity: 0, transition: { duration: 0.15 } }} className="absolute inset-0 z-40 grid place-items-center bg-bg">
      <div className="flex w-[220px] flex-col items-center gap-5">
        <LogoMark className="size-14" />
        <div className="h-px w-full overflow-hidden bg-white/[0.08]">
          <div className="h-full bg-fg-2 transition-[width] duration-200" style={{ width: `${Math.max(6, progress * 100)}%` }} />
        </div>
        <div className="h-4 text-[11.5px] text-fg-4">{step}</div>
      </div>
    </motion.div>
  );
}
