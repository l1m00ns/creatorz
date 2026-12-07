import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, type SelectHTMLAttributes } from "react";
import { Tooltip, Dialog, Switch as RSwitch, DropdownMenu, Popover as RPopover } from "radix-ui";
import { LoaderCircle, X } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "../lib/utils";
import { spring } from "../lib/motion";

// ------------------------------------------------------------------ Button
type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "subtle" | "white";
type Size = "xs" | "sm" | "md" | "lg" | "xl";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-white hover:brightness-110 active:brightness-95 disabled:opacity-40",
  white: "bg-fg text-bg shadow-[inset_0_-1px_0_rgba(0,0,0,0.15)] hover:bg-white active:bg-zinc-200 disabled:opacity-40",
  secondary: "bg-white/[0.06] text-fg shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] hover:bg-white/[0.1] disabled:opacity-40",
  ghost: "text-fg-2 hover:text-fg hover:bg-white/[0.06] disabled:opacity-40",
  outline: "text-fg shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] hover:bg-white/[0.04] hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)] disabled:opacity-40",
  danger: "bg-err/12 text-err shadow-[inset_0_0_0_1px_rgba(251,113,133,0.25)] hover:bg-err/20 disabled:opacity-40",
  subtle: "bg-white/[0.035] text-fg-2 hover:text-fg hover:bg-white/[0.07] disabled:opacity-40",
};
const sizes: Record<Size, string> = {
  xs: "h-6 px-2 text-[11px] gap-1 rounded-md",
  sm: "h-7 px-2.5 text-[12px] gap-1.5 rounded-lg",
  md: "h-8 px-3 text-[12.5px] gap-2 rounded-[9px]",
  lg: "h-9 px-4 text-[13px] gap-2 rounded-[10px]",
  xl: "h-11 px-5 text-[14px] gap-2 rounded-xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconRight?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconRight, loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap font-medium tracking-[-0.01em] transition-all duration-150 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-3.5 animate-spin" /> : icon}
      {children}
      {iconRight}
    </button>
  );
});

// ------------------------------------------------------------------ Tooltip
export function Tip({ content, children, side = "top", shortcut }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right"; shortcut?: string }) {
  if (!content) return <>{children}</>;
  return (
    <Tooltip.Root delayDuration={300}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={6}
          className="pop z-[120] flex items-center gap-2 rounded-lg bg-panel-4 px-2 py-1 text-[11.5px] font-medium text-fg shadow-[var(--shadow-pop)]"
        >
          {content}
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const TooltipProvider = Tooltip.Provider;

// ------------------------------------------------------------------ IconButton
export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  shortcut?: string;
  side?: "top" | "bottom" | "left" | "right";
  tone?: "default" | "accent";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, active, size = "md", className, children, shortcut, side, tone = "default", ...rest },
  ref,
) {
  const s = { xs: "size-6 rounded-md", sm: "size-7 rounded-[7px]", md: "size-8 rounded-[9px]", lg: "size-10 rounded-xl" }[size];
  return (
    <Tip content={label} shortcut={shortcut} side={side}>
      <button
        ref={ref}
        aria-label={label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center transition-[color,background-color,box-shadow,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-30",
          s,
          active
            ? tone === "accent"
              ? "bg-white/[0.14] text-fg"
              : "bg-white/[0.1] text-fg"
            : "text-fg-2 hover:bg-white/[0.07] hover:text-fg",
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    </Tip>
  );
});

// ------------------------------------------------------------------ Inputs
const field =
  "w-full rounded-[9px] bg-white/[0.03] text-[13px] text-fg outline-none transition-all placeholder:text-fg-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.13)] focus:bg-white/[0.045] focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.3)] disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(field, "h-8 px-2.5", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(field, "resize-none px-2.5 py-2 leading-relaxed", className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        field,
        "h-8 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2371717a%22 stroke-width=%222.2%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:12px] bg-[right_9px_center] bg-no-repeat pl-2.5 pr-7 [&>option]:bg-panel-2",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className, inline }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string; inline?: boolean }) {
  return (
    <label className={cn(inline ? "flex items-center justify-between gap-6" : "flex flex-col gap-1.5", className)}>
      <span className="flex flex-col gap-0.5">
        <span className="text-[12.5px] font-medium text-fg">{label}</span>
        {hint && <span className="text-[11.5px] leading-snug text-fg-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

// ------------------------------------------------------------------ Switch
export function Switch({ checked, onChange, disabled, size = "md" }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; size?: "sm" | "md" }) {
  return (
    <RSwitch.Root
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      className={cn(
        "relative shrink-0 rounded-full transition-colors data-[state=checked]:bg-accent disabled:opacity-40",
        size === "sm" ? "h-[16px] w-[28px]" : "h-[20px] w-[34px]",
        !checked && "bg-white/[0.12]",
      )}
    >
      <RSwitch.Thumb
        className={cn(
          "block rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.4)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
          size === "sm" ? "size-3 translate-x-[2px] data-[state=checked]:translate-x-[14px]" : "size-4 translate-x-[2px] data-[state=checked]:translate-x-[16px]",
        )}
      />
    </RSwitch.Root>
  );
}

// ------------------------------------------------------------------ Badge / Kbd / Dot
export function Badge({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "accent" | "ok" | "warn" | "err" | "info" | "violet"; className?: string }) {
  const t = {
    default: "bg-white/[0.06] text-fg-2",
    accent: "bg-accent/14 text-accent",
    ok: "bg-ok/12 text-ok",
    warn: "bg-warn/12 text-warn",
    err: "bg-err/12 text-err",
    info: "bg-info/12 text-info",
    violet: "bg-violet/12 text-violet",
  }[tone];
  return <span className={cn("inline-flex h-[18px] shrink-0 items-center gap-1 rounded-[5px] px-1.5 text-[10.5px] font-medium", t, className)}>{children}</span>;
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] bg-white/[0.07] px-1 font-sans text-[10.5px] font-medium text-fg-3 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]", className)}>
      {children}
    </kbd>
  );
}

export function StatusDot({ tone, className }: { tone: "ok" | "warn" | "err" | "idle" | "busy"; className?: string }) {
  const c = { ok: "bg-ok shadow-[0_0_0_3px_rgba(52,211,153,0.14)]", warn: "bg-warn shadow-[0_0_0_3px_rgba(251,191,36,0.14)]", err: "bg-err", idle: "bg-fg-4", busy: "bg-accent animate-pulse-soft" }[tone];
  return <span className={cn("inline-block size-[7px] shrink-0 rounded-full", c, className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn("size-4 animate-spin text-fg-3", className)} />;
}

// ------------------------------------------------------------------ Segmented
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; icon?: ReactNode; title?: string; count?: number }[];
  size?: "sm" | "md";
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("inline-flex rounded-[10px] bg-white/[0.035] p-[3px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] font-medium transition-colors",
            size === "sm" ? "h-6 px-2 text-[11.5px]" : "h-7 px-3 text-[12px]",
            value === o.value ? "text-fg" : "text-fg-3 hover:text-fg",
          )}
        >
          {value === o.value && (
            <motion.span
              layoutId={`seg-${id}`}
              transition={spring}
              className="absolute inset-0 rounded-[7px] bg-panel-4 shadow-[0_1px_2px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.06)]"
            />
          )}
          <span className="relative inline-flex items-center gap-1.5">
            {o.icon}
            {o.label}
            {o.count !== undefined && <span className={cn("text-[10.5px] tabular-nums", value === o.value ? "text-fg-3" : "text-fg-4")}>{o.count}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Modal & Sheet
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  icon,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px]" />
        <Dialog.Content
          className={cn(
            "dialog fixed left-1/2 top-1/2 z-50 flex max-h-[86vh] w-[560px] max-w-[94vw] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-panel shadow-[var(--shadow-pop)] outline-none",
            className,
          )}
        >
          <div className="flex items-start gap-3 px-6 pb-4 pt-5">
            {icon && <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">{icon}</div>}
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[16px] font-semibold tracking-[-0.02em] text-fg">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-0.5 text-[12.5px] text-fg-3">{description}</Dialog.Description> : <Dialog.Description className="sr-only">dialog</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <button className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Close">
                <X className="size-4" />
              </button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-black/20 px-6 py-3.5">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Sheet({ open, onOpenChange, children, className, title }: { open: boolean; onOpenChange: (v: boolean) => void; children: ReactNode; className?: string; title: string }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content
          className={cn(
            "sheet fixed bottom-2 right-2 top-2 z-50 flex w-[560px] max-w-[96vw] flex-col overflow-hidden rounded-2xl bg-panel shadow-[var(--shadow-pop)] outline-none",
            className,
          )}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          {children}
          <Dialog.Close asChild>
            <button className="absolute right-4 top-4 grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.07] hover:text-fg" aria-label="Close">
              <X className="size-4" />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const Popover = RPopover.Root;
export const PopoverTrigger = RPopover.Trigger;
export function PopoverContent({ children, className, align = "start", side = "bottom", sideOffset = 8 }: { children: ReactNode; className?: string; align?: "start" | "center" | "end"; side?: "top" | "bottom" | "left" | "right"; sideOffset?: number }) {
  return (
    <RPopover.Portal>
      <RPopover.Content align={align} side={side} sideOffset={sideOffset} className={cn("pop z-[90] rounded-2xl bg-panel-2 shadow-[var(--shadow-pop)] outline-none", className)}>
        {children}
      </RPopover.Content>
    </RPopover.Portal>
  );
}

// ------------------------------------------------------------------ Menu
export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

export function MenuContent({ children, align = "start", className, side = "bottom" }: { children: ReactNode; align?: "start" | "end" | "center"; className?: string; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content align={align} side={side} sideOffset={6} className={cn("pop z-[90] min-w-[200px] rounded-xl bg-panel-3 p-1 shadow-[var(--shadow-pop)]", className)}>
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export function MenuItem({ children, onSelect, icon, danger, disabled, right }: { children: ReactNode; onSelect?: () => void; icon?: ReactNode; danger?: boolean; disabled?: boolean; right?: ReactNode }) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex min-h-8 cursor-default select-none items-center gap-2.5 rounded-lg px-2.5 py-1 text-[12.5px] outline-none transition-colors duration-100 data-[disabled]:opacity-40 data-[highlighted]:bg-white/[0.07]",
        danger ? "text-err" : "text-fg",
      )}
    >
      {icon && <span className="grid size-4 place-items-center text-fg-3">{icon}</span>}
      <span className="flex-1">{children}</span>
      {right}
    </DropdownMenu.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-fg-4">{children}</DropdownMenu.Label>;
}

export const MenuSeparator = () => <DropdownMenu.Separator className="my-1 h-px bg-line" />;

// ------------------------------------------------------------------ Layout bits
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("surface rounded-2xl", className)}>{children}</div>;
}

export function SectionTitle({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <h3 className="text-[11px] font-medium uppercase tracking-[0.07em] text-fg-3">{children}</h3>
      {right}
    </div>
  );
}

export function PageHeader({ title, description, right, eyebrow }: { title: ReactNode; description?: ReactNode; right?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="flex animate-fade-up items-end justify-between gap-6">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-[11.5px] font-medium text-accent">{eyebrow}</div>}
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.035em] text-fg">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-fg-3">{description}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="surface-2 mb-2 grid size-12 animate-float place-items-center rounded-2xl text-fg-3">{icon}</div>}
      <div className="text-[14.5px] font-semibold tracking-[-0.015em] text-fg">{title}</div>
      {children && <div className="max-w-sm text-[12.5px] leading-relaxed text-fg-3">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
