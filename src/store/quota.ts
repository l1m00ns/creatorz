import { create } from "zustand";
import { logger } from "../lib/logger";

/**
 * Token & spend accounting.
 *
 * Every provider turn reports its usage; we keep a rolling ledger so the user can see what is
 * left in their plan, what a prompt is about to cost, and when a budget is nearly spent.
 * Budgets are configured per day / per month and are estimates, not billing.
 */

export interface UsageEntry {
  id: string;
  t: number;
  provider: string;
  model: string;
  input: number;
  output: number;
  /** Estimated USD for this turn, when the catalog knows the price */
  cost: number;
}

export interface Budget {
  dailyTokens: number;
  monthlyTokens: number;
  dailyCost: number;
  monthlyCost: number;
}

export const DEFAULT_BUDGET: Budget = {
  dailyTokens: 0,
  monthlyTokens: 0,
  dailyCost: 0,
  monthlyCost: 0,
};

const KEY = "creatorz.usage.v1";
const BUDGET_KEY = "creatorz.usage.budget.v1";
const MAX_ENTRIES = 400;

function readBudget(): Budget {
  try {
    const raw = localStorage.getItem(BUDGET_KEY);
    return raw ? { ...DEFAULT_BUDGET, ...(JSON.parse(raw) as Partial<Budget>) } : DEFAULT_BUDGET;
  } catch {
    return DEFAULT_BUDGET;
  }
}

function dayStart(t = Date.now()) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
function monthStart(t = Date.now()) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function read(): UsageEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UsageEntry[];
    return Array.isArray(parsed) ? parsed.filter((e) => typeof e?.t === "number") : [];
  } catch {
    return [];
  }
}

function persist(entries: UsageEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    /* quota */
  }
}

/** ~4 characters per token is the usual English/code approximation; French runs slightly higher. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const chars = text.length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return Math.max(Math.ceil(chars / 3.7), Math.ceil(words * 1.4));
}

export interface PromptEstimate {
  prompt: number;
  system: number;
  skills: number;
  context: number;
  reply: number;
  total: number;
  /** 0..1 against the budget left today; null when no budget is configured */
  shareOfDaily: number | null;
  cost: number;
  advice: string[];
}

/**
 * Estimate a run before it starts. `systemChars` / `contextChars` come from the instructions
 * the runner is about to send, so the number reflects the real request, not just the prompt.
 */
export function estimatePrompt(prompt: string, opts: { systemChars?: number; contextChars?: number; skillCount?: number; replyRatio?: number; price?: [number, number] } = {}): PromptEstimate {
  const p = estimateTokens(prompt);
  const system = Math.ceil((opts.systemChars ?? 6000) / 3.9);
  const skills = (opts.skillCount ?? 0) * 90;
  const context = Math.ceil((opts.contextChars ?? 0) / 3.9);
  // A building run answers with roughly 1.5x its input in tool calls and narration.
  const reply = Math.round((p + system + skills + context) * (opts.replyRatio ?? 1.1));
  const total = p + system + skills + context + reply;
  const price = opts.price;
  const cost = price ? (total / 1_000_000) * ((price[0] + price[1]) / 2) : 0;
  const remaining = useQuota.getState().remaining();
  const shareOfDaily = remaining.tokens === null ? null : total / Math.max(1, remaining.tokens);
  const advice: string[] = [];
  if (shareOfDaily !== null && shareOfDaily > 0.5) advice.push("This run could use more than half of today's budget: lower the size or turn on Eco mode.");
  if (p > 1200) advice.push("The brief is long: the Enhance button can compress it into a tighter prompt.");
  if ((opts.skillCount ?? 0) > 20) advice.push("Many skills are enabled: Eco mode only sends the essential ones.");
  if (!advice.length) advice.push("Within budget. Estimated, based on the instructions this run will send.");
  return { prompt: p, system, skills, context, reply, total, shareOfDaily, cost, advice };
}

interface QuotaState {
  entries: UsageEntry[];
  budget: Budget;
  /** Called by the runner after each provider turn */
  record: (e: Omit<UsageEntry, "id" | "t" | "cost"> & { cost?: number }) => void;
  setBudget: (b: Partial<Budget>) => void;
  clear: () => void;
  remaining: () => { tokens: number | null; cost: number | null; source: "day" | "month" | "none" };
  totals: (since?: number) => { input: number; output: number; tokens: number; cost: number; runs: number };
}

export const useQuota = create<QuotaState>((set, get) => ({
  entries: read(),
  budget: readBudget(),

  record: (e) => {
    const input = Math.max(0, Math.round(e.input || 0));
    const output = Math.max(0, Math.round(e.output || 0));
    if (!input && !output) return;
    const entry: UsageEntry = {
      id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      t: Date.now(),
      provider: e.provider,
      model: e.model,
      input,
      output,
      cost: e.cost ?? 0,
    };
    const entries = [...get().entries, entry].slice(-MAX_ENTRIES);
    persist(entries);
    set({ entries });
    logger.debug("quota", `${e.provider}/${e.model}: ${input} in, ${output} out`);
  },

  setBudget: (b) => {
    const budget = { ...get().budget, ...b };
    try {
      localStorage.setItem(BUDGET_KEY, JSON.stringify(budget));
    } catch {
      /* ignore */
    }
    set({ budget });
  },

  clear: () => {
    persist([]);
    set({ entries: [] });
    logger.info("quota", "Usage ledger cleared");
  },

  remaining: () => {
    const { entries, budget } = get();
    const now = Date.now();
    const today = entries.filter((e) => e.t >= dayStart(now));
    const month = entries.filter((e) => e.t >= monthStart(now));
    const usedToday = today.reduce((n, e) => n + e.input + e.output, 0);
    const usedMonth = month.reduce((n, e) => n + e.input + e.output, 0);
    const costToday = today.reduce((n, e) => n + e.cost, 0);
    const costMonth = month.reduce((n, e) => n + e.cost, 0);
    if (budget.dailyTokens > 0) return { tokens: Math.max(0, budget.dailyTokens - usedToday), cost: budget.dailyCost > 0 ? Math.max(0, budget.dailyCost - costToday) : null, source: "day" };
    if (budget.monthlyTokens > 0) return { tokens: Math.max(0, budget.monthlyTokens - usedMonth), cost: budget.monthlyCost > 0 ? Math.max(0, budget.monthlyCost - costMonth) : null, source: "month" };
    if (budget.monthlyCost > 0) return { tokens: null, cost: Math.max(0, budget.monthlyCost - costMonth), source: "month" };
    if (budget.dailyCost > 0) return { tokens: null, cost: Math.max(0, budget.dailyCost - costToday), source: "day" };
    return { tokens: null, cost: null, source: "none" };
  },

  totals: (since = 0) => {
    const list = get().entries.filter((e) => e.t >= since);
    return {
      input: list.reduce((n, e) => n + e.input, 0),
      output: list.reduce((n, e) => n + e.output, 0),
      tokens: list.reduce((n, e) => n + e.input + e.output, 0),
      cost: list.reduce((n, e) => n + e.cost, 0),
      runs: list.length,
    };
  },
}));

export const quotaDayStart = dayStart;
export const quotaMonthStart = monthStart;
