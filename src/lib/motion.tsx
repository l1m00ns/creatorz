import { AnimatePresence, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";

/** Shared motion language: quick, soft deceleration, springs for things that move in space. */
export const EASE = [0.22, 1, 0.36, 1] as const;
export const EASE_IN = [0.4, 0, 1, 1] as const;

export const spring: Transition = { type: "spring", stiffness: 520, damping: 38, mass: 0.7 };
export const softSpring: Transition = { type: "spring", stiffness: 300, damping: 30, mass: 0.9 };
export const bouncy: Transition = { type: "spring", stiffness: 520, damping: 22, mass: 0.6 };

/** Element entering a list or feed. */
export const enter = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE } },
  exit: { opacity: 0, y: -4, transition: { duration: 0.16, ease: EASE_IN } },
};

/** Parent that reveals its children one after another. */
export const stagger = (step = 0.05, delay = 0) => ({
  initial: "hidden",
  animate: "show",
  variants: { hidden: {}, show: { transition: { staggerChildren: step, delayChildren: delay } } },
});

export const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

export const pop = {
  hidden: { opacity: 0, scale: 0.94 },
  show: { opacity: 1, scale: 1, transition: bouncy },
};

/** Height-animated disclosure (content keeps its natural height). */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="c"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1, transition: { height: { duration: 0.32, ease: EASE }, opacity: { duration: 0.2, delay: 0.05 } } }}
          exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.24, ease: EASE }, opacity: { duration: 0.12 } } }}
          className={className}
          style={{ overflow: "hidden" }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Number that rolls to its new value. */
export function Ticker({ value, className }: { value: number | string; className?: string }) {
  return (
    <span className={className} style={{ display: "inline-grid", overflow: "hidden", verticalAlign: "bottom" }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={String(value)}
          initial={{ y: "70%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-70%", opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
          style={{ gridArea: "1 / 1" }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
