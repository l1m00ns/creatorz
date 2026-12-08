import { create } from "zustand";

/**
 * Selection notes.
 *
 * Select text anywhere in the app (an assistant message, a skill, a Studio script), write a
 * comment, and the next prompt carries the quote + your instruction. The runner consumes the
 * pending notes once they have been sent.
 */

export interface Annotation {
  id: string;
  quote: string;
  note: string;
  source: string;
  at: number;
}

export interface SelectionDraft {
  quote: string;
  rect: { left: number; top: number; bottom: number; width: number };
  source: string;
}

interface AnnotationState {
  pending: Annotation[];
  draft: SelectionDraft | null;
  setDraft: (d: SelectionDraft | null) => void;
  add: (a: Omit<Annotation, "id" | "at">) => Annotation;
  remove: (id: string) => void;
  clear: () => void;
  /** Take every pending note (they are cleared) so it is applied to exactly one prompt. */
  consume: () => Annotation[];
}

let seq = 0;

export const useAnnotations = create<AnnotationState>((set, get) => ({
  pending: [],
  draft: null,
  setDraft: (draft) => set({ draft }),
  add: (a) => {
    const annotation: Annotation = { ...a, quote: a.quote.slice(0, 1200), note: a.note.trim(), id: `ann_${++seq}_${Date.now().toString(36)}`, at: Date.now() };
    set({ pending: [...get().pending, annotation], draft: null });
    return annotation;
  },
  remove: (id) => set({ pending: get().pending.filter((a) => a.id !== id) }),
  clear: () => set({ pending: [], draft: null }),
  consume: () => {
    const list = get().pending;
    if (list.length) set({ pending: [] });
    return list;
  },
}));

/** Human-readable block appended to the task prompt. */
export function annotationsPrompt(list: Annotation[], withQuote = true): string {
  if (!list.length) return "";
  const lines = list.map((a, i) => {
    const quote = withQuote ? `\n> ${a.quote.trim().replace(/\n+/g, "\n> ")}\n` : "";
    return `${i + 1}. ${a.note}${quote}${withQuote ? `\n_(from ${a.source})_` : ""}`;
  });
  return `## Notes on selected parts\nThese comments were attached by the user to a selection. Apply them precisely and keep everything else unchanged.\n\n${lines.join("\n\n")}`;
}
