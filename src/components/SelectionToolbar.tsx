import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquarePlus, X } from "lucide-react";
import { toast } from "sonner";
import { useAnnotations } from "../store/annotations";
import { useApp } from "../store/app";
import { Button, Textarea } from "./ui";

/**
 * Select text → "Comment" appears next to it → the note joins the next prompt.
 * Only textual, user-visible areas opt in (`.prose-cz`, `[data-cz-selectable]`, `.selectable`)
 * so dragging inside inputs or the viewport never triggers it.
 */
const SELECTABLE = ".prose-cz, [data-cz-selectable], .selectable, [data-cz-source]";

export function SelectionToolbar() {
  const enabled = useApp((s) => s.settings.annotations.enabled);
  const draft = useAnnotations((s) => s.draft);
  const setDraft = useAnnotations((s) => s.setDraft);
  const add = useAnnotations((s) => s.add);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const read = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (open) return;
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          if (!open) setDraft(null);
          return;
        }
        const text = sel.toString().replace(/\s+/g, " ").trim();
        if (text.length < 4) {
          if (!open) setDraft(null);
          return;
        }
        const node = sel.anchorNode;
        const el = node instanceof Element ? node : node?.parentElement;
        // Chat messages are selectable for copy/paste, but a comment on a message is noise: the
        // user writes notes in the composer instead.
        if (el?.closest("[data-cz-chat]")) {
          if (!open) setDraft(null);
          return;
        }
        const host = el?.closest(SELECTABLE) as HTMLElement | null;
        if (!host) {
          if (!open) setDraft(null);
          return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        setDraft({
          quote: text.slice(0, 1200),
          rect: { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width },
          source: host.dataset.czSource || "this page",
        });
      }, 140);
    };
    document.addEventListener("selectionchange", read);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", read);
    };
  }, [enabled, open, setDraft]);

  useEffect(() => {
    if (!draft) {
      setOpen(false);
      setNote("");
    }
  }, [draft]);

  useEffect(() => {
    if (open) setTimeout(() => area.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setDraft(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, setDraft]);

  if (!draft || !enabled) return null;

  const left = Math.max(12, Math.min(draft.rect.left + draft.rect.width / 2 - 58, window.innerWidth - 280));
  const below = draft.rect.bottom + 8;
  const top = below > window.innerHeight - 220 ? Math.max(12, draft.rect.top - 200) : below;

  const save = () => {
    if (!note.trim()) return;
    add({ quote: draft.quote, note: note.trim(), source: draft.source });
    toast.success("Note added to your next prompt", { description: "It will be sent with the next message in this tab." });
    setNote("");
    setOpen(false);
    window.getSelection()?.removeAllRanges();
  };

  return createPortal(
    <div style={{ left, top }} className="fixed z-[190] w-[264px]" onMouseDown={(e) => e.stopPropagation()}>
      {!open ? (
        <button
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }}
          className="flex h-7 items-center gap-1.5 rounded-lg bg-panel-4 px-2.5 text-[11.5px] font-medium text-fg shadow-[var(--shadow-pop)] transition-colors hover:bg-white/[0.14]"
        >
          <MessageSquarePlus className="size-3.5" /> Comment
        </button>
      ) : (
        <div ref={box} className="rounded-xl bg-panel-3 p-3 shadow-[var(--shadow-pop)]">
          <div className="mb-2 flex items-start gap-2">
            <div className="line-clamp-2 min-w-0 flex-1 border-l-2 border-accent/60 pl-2 text-[11px] leading-snug text-fg-3">“{draft.quote}”</div>
            <button onClick={() => setDraft(null)} className="grid size-5 shrink-0 place-items-center rounded text-fg-4 hover:bg-white/10 hover:text-fg" aria-label="Cancel">
              <X className="size-3" />
            </button>
          </div>
          <Textarea
            ref={area}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
              if (e.key === "Escape") setDraft(null);
            }}
            rows={3}
            placeholder="What should change here?"
            className="text-[12px]"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <Button size="xs" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="xs" variant="white" disabled={!note.trim()} onClick={save}>
              Add note
            </Button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
