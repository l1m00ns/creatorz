import { useSyncExternalStore } from "react";

/**
 * Step logger: every meaningful step of the app (agent turns, tool calls, HTTP requests,
 * bridge traffic, studio jobs) is recorded in one ring buffer so it can be inspected in the
 * in-app DevTools, exported for a bug report, or filtered by scope.
 *
 * It has no dependencies on purpose: net.ts and the stores import it, so it must stay leaf.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  id: number;
  t: number;
  level: LogLevel;
  scope: string;
  message: string;
  data?: unknown;
  /** Duration in ms for steps that have an end */
  ms?: number;
}

const MAX_ENTRIES = 800;
const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let seq = 0;
let entries: LogEntry[] = [];
const listeners = new Set<() => void>();
let minLevel: LogLevel = "debug";
let paused = false;

function emit() {
  for (const fn of listeners) fn();
}

function push(level: LogLevel, scope: string, message: string, data?: unknown, ms?: number) {
  if (paused || LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minLevel]) return;
  const entry: LogEntry = { id: ++seq, t: Date.now(), level, scope, message, data, ms };
  entries = [...entries.slice(-(MAX_ENTRIES - 1)), entry];
  emit();
  // Keep the console useful too: the browser devtools of the shell are not normally opened.
  if (level === "error") console.error(`[${scope}] ${message}`, data ?? "");
  else if (level === "warn") console.warn(`[${scope}] ${message}`, data ?? "");
}

export const logger = {
  debug: (scope: string, message: string, data?: unknown, ms?: number) => push("debug", scope, message, data, ms),
  info: (scope: string, message: string, data?: unknown, ms?: number) => push("info", scope, message, data, ms),
  warn: (scope: string, message: string, data?: unknown, ms?: number) => push("warn", scope, message, data, ms),
  error: (scope: string, message: string, data?: unknown, ms?: number) => push("error", scope, message, data, ms),
  /** Logs the result of an async step with its duration; rethrows nothing. */
  async step<T>(scope: string, message: string, fn: () => Promise<T> | T, data?: unknown): Promise<T> {
    const started = performance.now();
    try {
      const out = await fn();
      push("info", scope, message, data, Math.round(performance.now() - started));
      return out;
    } catch (e) {
      push("error", scope, `${message} failed`, { error: e instanceof Error ? e.message : String(e), ...(data ? { data } : {}) }, Math.round(performance.now() - started));
      throw e;
    }
  },
  setLevel: (level: LogLevel) => {
    minLevel = level;
    logger.info("logger", `Level set to ${level}`);
  },
  pause: (v = true) => {
    paused = v;
  },
  clear: () => {
    entries = [];
    emit();
  },
  entries: () => entries,
  export: () =>
    JSON.stringify(
      {
        app: "creatorz",
        generatedAt: new Date().toISOString(),
        userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
        entries,
      },
      null,
      2,
    ),
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** React binding for the DevTools panel. */
export function useLogEntries(): LogEntry[] {
  return useSyncExternalStore(logger.subscribe, logger.entries, logger.entries);
}

/** Time a block and log it, for synchronous hot paths. */
export function timeit<T>(scope: string, message: string, fn: () => T): T {
  const started = performance.now();
  const out = fn();
  push("debug", scope, message, undefined, Math.round(performance.now() - started));
  return out;
}
