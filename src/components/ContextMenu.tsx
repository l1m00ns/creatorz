import { create } from "zustand";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/utils";

/**
 * The app's own right-click menu. One host is mounted at the root; any component (or the
 * background) opens it with `useContextMenu()(event, items)`.
 *
 * Native context menus are replaced because the desktop shell shows Chromium's menu, which
 * cannot offer app actions (send to Studio, revert, open in library…).
 */

export type MenuEntry =
  | {
      id: string;
      label: string;
      icon?: ReactNode;
      hint?: string;
      shortcut?: string;
      danger?: boolean;
      disabled?: boolean;
      onSelect?: () => void;
    }
  | { separator: true };

interface MenuState {
  open: boolean;
  x: number;
  y: number;
  title?: string;
  items: MenuEntry[];
  show: (x: number, y: number, items: MenuEntry[], title?: string) => void;
  close: () => void;
}

const useMenu = create<MenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  items: [],
  show: (x, y, items, title) => set({ open: true, x, y, items, title }),
  close: () => set({ open: false }),
}));

/** Returns `openMenu(event, items, title?)` — call it from onContextMenu. */
export function useContextMenu() {
  const show = useMenu((s) => s.show);
  return (event: { preventDefault: () => void; clientX: number; clientY: number }, items: MenuEntry[], title?: string) => {
    event.preventDefault();
    if (!items.length) return;
    show(event.clientX, event.clientY, items, title);
  };
}

export function closeContextMenu() {
  useMenu.getState().close();
}

const WIDTH = 232;

export function ContextMenuHost() {
  const { open, x, y, items, close, title } = useMenu();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [active, setActive] = useState(-1);

  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    const height = el?.offsetHeight ?? 240;
    const left = Math.min(x, window.innerWidth - WIDTH - 8);
    const top = y + height > window.innerHeight - 8 ? Math.max(8, y - height) : y;
    setPos({ left: Math.max(8, left), top });
    setActive(items.findIndex((i) => !("separator" in i) && !i.disabled));
  }, [open, x, y, items]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((cur) => {
          for (let i = 1; i <= items.length; i++) {
            const next = (cur + step * i + items.length * 2) % items.length;
            const item = items[next];
            if (item && !("separator" in item) && !item.disabled) return next;
          }
          return cur;
        });
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const item = items[active];
        if (item && !("separator" in item) && !item.disabled) {
          item.onSelect?.();
          close();
        }
      }
    };
    const onScroll = () => close();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, items, active, close]);

  if (!open) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[200]"
        onMouseDown={() => close()}
        onContextMenu={(e) => {
          e.preventDefault();
          close();
        }}
      />
      <div
        ref={ref}
        role="menu"
        style={{ left: pos.left, top: pos.top, width: WIDTH }}
        className="pop fixed z-[201] overflow-hidden rounded-xl bg-panel-3 p-1 shadow-[var(--shadow-pop)]"
        onContextMenu={(e) => e.preventDefault()}
      >
        {title && <div className="truncate px-2 py-1 text-[10.5px] uppercase tracking-[0.06em] text-fg-4">{title}</div>}
        {items.map((item, i) =>
          "separator" in item ? (
            <div key={`sep-${i}`} className="mx-1 my-1 h-px bg-line" />
          ) : (
            <button
              key={item.id}
              role="menuitem"
              disabled={item.disabled}
              onMouseEnter={() => setActive(i)}
              onClick={() => {
                if (item.disabled) return;
                item.onSelect?.();
                close();
              }}
              className={cn(
                "flex h-7 w-full items-center gap-2.5 rounded-[6px] px-2 text-left text-[12px] transition-colors",
                item.disabled && "opacity-40",
                i === active && !item.disabled && (item.danger ? "bg-err/15 text-err" : "bg-white/[0.08] text-fg"),
                !(i === active) && (item.danger ? "text-err/90" : "text-fg-2"),
              )}
            >
              <span className="grid size-3.5 shrink-0 place-items-center opacity-80">{item.icon}</span>
              <span className="flex-1 truncate">{item.label}</span>
              {item.shortcut && <span className="font-mono text-[10px] text-fg-4">{item.shortcut}</span>}
              {item.hint && <span className="truncate text-[10px] text-fg-4">{item.hint}</span>}
            </button>
          ),
        )}
      </div>
    </>,
    document.body,
  );
}
