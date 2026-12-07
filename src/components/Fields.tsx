import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Curve } from "../core/types";
import { evalCurve } from "../engine/vfx";
import { cn } from "../lib/utils";
import { Popover, PopoverContent, PopoverTrigger, Tip } from "./ui";

const decimals = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3);

/** A number field whose label can be dragged left and right to scrub the value. */
export function NumField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
  max,
  unit,
  tip,
  className,
  placeholder,
}: {
  label?: string;
  value: number | undefined;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  tip?: string;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const shown = live ?? value;
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const round = (n: number) => +n.toFixed(decimals(step));
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    setDraft(null);
    if (draft.trim() !== "" && Number.isFinite(n)) onChange(clamp(n));
  };
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const start = value ?? 0;
    let cur = start;
    const move = (ev: PointerEvent) => {
      const px = ev.clientX - startX;
      const k = ev.shiftKey ? 0.1 : 1;
      // relative to the size of the value so frequencies and fractions both feel right
      const unitStep = Math.max(step, Math.abs(start) * 0.004);
      cur = clamp(round(start + px * unitStep * k));
      setLive(cur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setLive(null);
      if (cur !== start) onChange(cur);
    };
    document.body.style.cursor = "ew-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const input = (
    <label className={cn("flex h-7 min-w-0 items-center rounded-md bg-white/[0.035] pr-1.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] focus-within:shadow-[inset_0_0_0_1px_var(--cz-accent)]", className)}>
      {label && (
        <span onPointerDown={scrub} className="shrink-0 cursor-ew-resize select-none pl-2 pr-1.5 text-[11px] text-fg-3 hover:text-fg">
          {label}
        </span>
      )}
      <input
        value={draft ?? (shown === undefined ? "" : String(round(shown)))}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setDraft(null);
        }}
        className={cn("h-full w-full min-w-0 bg-transparent text-right font-mono text-[11px] tabular-nums text-fg outline-none placeholder:text-fg-4", !label && "pl-2")}
      />
      {unit && <span className="pl-1 text-[10px] text-fg-4">{unit}</span>}
    </label>
  );
  return tip ? <Tip content={tip}>{input}</Tip> : input;
}

export function RangeField({ label, value, onChange, step = 0.01, min, unit }: { label: string; value: [number, number] | undefined; onChange: (v: [number, number]) => void; step?: number; min?: number; unit?: string }) {
  const v = value ?? [0, 0];
  return (
    <div className="grid grid-cols-[1fr_1fr] gap-1">
      <NumField label={label} value={v[0]} step={step} min={min} onChange={(n) => onChange([n, Math.max(n, v[1])])} />
      <NumField label="to" value={v[1]} step={step} min={min} unit={unit} onChange={(n) => onChange([Math.min(n, v[0]), n])} />
    </div>
  );
}

export function SelectField<T extends string>({ label, value, options, onChange, className }: { label?: string; value: T; options: readonly (T | { value: T; label: string })[]; onChange: (v: T) => void; className?: string }) {
  return (
    <label className={cn("flex h-7 min-w-0 items-center rounded-md bg-white/[0.035] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]", className)}>
      {label && <span className="shrink-0 pl-2 pr-1 text-[11px] text-fg-3">{label}</span>}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-full w-full min-w-0 bg-transparent px-1.5 text-[11.5px] text-fg outline-none [&>option]:bg-panel-2">
        {options.map((o) => {
          const v = typeof o === "string" ? o : o.value;
          return (
            <option key={v} value={v}>
              {typeof o === "string" ? o : o.label}
            </option>
          );
        })}
      </select>
    </label>
  );
}

// ------------------------------------------------------------------ curves
function curveRange(points: [number, number][], min?: number, max?: number) {
  const vals = points.map((p) => p[1]);
  let lo = min ?? Math.min(0, ...vals);
  let hi = max ?? Math.max(...vals, lo + 0.001);
  if (hi - lo < 1e-6) hi = lo + 1;
  return [lo, hi] as const;
}

function CurvePath({ c, width, height, min, max, fallback }: { c: Curve | undefined; width: number; height: number; min?: number; max?: number; fallback: number }) {
  const pts: [number, number][] = Array.isArray(c) ? c : [[0, typeof c === "number" ? c : fallback], [1, typeof c === "number" ? c : fallback]];
  const [lo, hi] = curveRange(pts, min, max);
  const d = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const v = evalCurve(pts, t, fallback);
    return `${i ? "L" : "M"}${(t * width).toFixed(1)} ${(height - ((v - lo) / (hi - lo)) * height).toFixed(1)}`;
  }).join(" ");
  return <path d={d} fill="none" stroke="currentColor" strokeWidth={1.25} />;
}

function CurveEditor({ value, onChange, min, max, fallback, log }: { value: [number, number][]; onChange: (v: [number, number][]) => void; min?: number; max?: number; fallback: number; log?: boolean }) {
  const W = 268, H = 124;
  const svg = useRef<SVGSVGElement>(null);
  const [pts, setPts] = useState(value);
  useEffect(() => setPts(value), [value]);
  const [lo, hi] = curveRange(pts, min, max !== undefined ? Math.max(max, ...pts.map((p) => p[1])) : undefined);
  const logScale = !!log && lo > 0;
  const toY = (v: number) => {
    const f = logScale ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo);
    return H - f * H;
  };
  const fromY = (y: number) => {
    const f = Math.max(0, Math.min(1, 1 - y / H));
    return logScale ? lo * Math.pow(hi / lo, f) : lo + f * (hi - lo);
  };
  const clampV = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const at = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const v = clampV(fromY(((e.clientY - r.top) / r.height) * H));
    return [+t.toFixed(3), +v.toPrecision(4)] as [number, number];
  };
  const drag = (i: number, e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button === 2) {
      if (pts.length > 2) onChange(pts.filter((_, n) => n !== i));
      return;
    }
    let cur = pts;
    const move = (ev: PointerEvent) => {
      const [t, v] = at(ev);
      const prev = cur[i - 1]?.[0] ?? 0;
      const next = cur[i + 1]?.[0] ?? 1;
      cur = cur.map((p, n) => (n === i ? [i === 0 ? 0 : i === cur.length - 1 ? 1 : Math.max(prev + 0.005, Math.min(next - 0.005, t)), v] : p));
      setPts(cur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onChange(cur);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-none rounded-md bg-black/30 text-accent"
        onDoubleClick={(e) => {
          const p = at(e);
          onChange([...pts, p].sort((a, b) => a[0] - b[0]));
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f}>
            <line x1={f * W} x2={f * W} y1={0} y2={H} stroke="rgba(255,255,255,0.05)" />
            <line x1={0} x2={W} y1={f * H} y2={f * H} stroke="rgba(255,255,255,0.05)" />
          </g>
        ))}
        <polyline points={pts.map((p) => `${p[0] * W},${toY(p[1])}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} />
        {pts.map((p, i) => (
          <circle key={i} cx={p[0] * W} cy={toY(p[1])} r={4.5} fill="#fff" stroke="#000" strokeWidth={1} className="cursor-grab" onPointerDown={(e) => drag(i, e)} onContextMenu={(e) => e.preventDefault()} />
        ))}
      </svg>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-fg-4">
        <span>{+lo.toPrecision(3)}</span>
        <span>double-click adds · right-click removes</span>
        <span>{+hi.toPrecision(3)}</span>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        {pts.map((p, i) => (
          <div key={i} className="grid grid-cols-2 gap-1">
            <NumField label="t" value={p[0]} step={0.01} min={0} max={1} onChange={(t) => onChange(pts.map((x, n) => (n === i ? [t, x[1]] : x)).sort((a, b) => a[0] - b[0]) as [number, number][])} />
            <NumField label="v" value={p[1]} step={Math.max(0.01, (hi - lo) / 200)} min={min} max={max} onChange={(v) => onChange(pts.map((x, n) => (n === i ? [x[0], v] : x)) as [number, number][])} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A value that is either a constant or a curve over time. */
export function CurveField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
  max,
  fallback = 0,
  unit,
  log,
  tip,
}: {
  label: string;
  value: Curve | undefined;
  onChange: (v: Curve) => void;
  step?: number;
  min?: number;
  max?: number;
  fallback?: number;
  unit?: string;
  log?: boolean;
  tip?: string;
}) {
  const isCurve = Array.isArray(value);
  const constant = typeof value === "number" ? value : fallback;
  const points: [number, number][] = isCurve ? (value as [number, number][]) : [[0, constant], [1, constant]];
  return (
    <div className="flex min-w-0 items-center gap-1">
      {isCurve ? (
        <Popover>
          <PopoverTrigger asChild>
            <button className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-white/[0.035] pl-2 pr-1.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)] hover:bg-white/[0.06]">
              <span className="shrink-0 text-[11px] text-fg-3">{label}</span>
              <svg viewBox="0 0 60 16" className="h-4 min-w-0 flex-1 text-accent" preserveAspectRatio="none">
                <CurvePath c={value} width={60} height={16} min={min} max={max} fallback={fallback} />
              </svg>
            </button>
          </PopoverTrigger>
          <PopoverContent side="right" className="w-[300px] p-3">
            <div className="mb-2 flex items-center justify-between text-[11.5px] font-medium text-fg">
              {label}
              {unit && <span className="font-normal text-fg-4">{unit}</span>}
            </div>
            <CurveEditor value={points} onChange={onChange} min={min} max={max} fallback={fallback} log={log} />
          </PopoverContent>
        </Popover>
      ) : (
        <NumField label={label} value={typeof value === "number" ? value : undefined} placeholder={String(fallback)} step={step} min={min} max={max} unit={unit} tip={tip} className="flex-1" onChange={onChange} />
      )}
      <Tip content={isCurve ? "Make it constant" : "Change over time"}>
        <button
          onClick={() => onChange(isCurve ? points[0][1] : [[0, constant], [1, constant]])}
          className={cn("grid size-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-white/[0.07]", isCurve ? "text-accent" : "text-fg-4 hover:text-fg-2")}
          aria-label="Toggle curve"
        >
          <svg viewBox="0 0 14 14" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.4}>
            <path d="M1.5 11.5C5 11.5 5 2.5 12.5 2.5" />
          </svg>
        </button>
      </Tip>
    </div>
  );
}

/** Color over life: a gradient bar with draggable stops. */
export function RampField({ label, value, onChange }: { label?: string; value: [number, string][] | undefined; onChange: (v: [number, string][]) => void }) {
  const stops = value?.length ? value : ([[0, "#ffffff"], [1, "#ffffff"]] as [number, string][]);
  const bar = useRef<HTMLDivElement>(null);
  const gradient = `linear-gradient(90deg, ${stops.map(([t, c]) => `${c} ${t * 100}%`).join(", ")})`;
  const tAt = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return +Math.max(0, Math.min(1, (x - r.left) / r.width)).toFixed(3);
  };
  const drag = (i: number, e: React.PointerEvent) => {
    e.preventDefault();
    if (e.button === 2) {
      if (stops.length > 2) onChange(stops.filter((_, n) => n !== i));
      return;
    }
    const move = (ev: PointerEvent) => onChange(stops.map((s, n) => (n === i ? [tAt(ev.clientX), s[1]] : s)).sort((a, b) => (a[0] as number) - (b[0] as number)) as [number, string][]);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="flex items-center gap-2">
      {label && <span className="w-[38px] shrink-0 text-[11px] text-fg-3">{label}</span>}
      <div
        ref={bar}
        className="relative h-7 min-w-0 flex-1 rounded-md shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
        style={{ background: gradient }}
        onDoubleClick={(e) => onChange([...stops, [tAt(e.clientX), "#ffffff"] as [number, string]].sort((a, b) => a[0] - b[0]))}
        onContextMenu={(e) => e.preventDefault()}
      >
        {stops.map(([t, c], i) => (
          <label
            key={i}
            onPointerDown={(e) => drag(i, e)}
            onContextMenu={(e) => e.preventDefault()}
            className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 cursor-grab overflow-hidden rounded-[4px] border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
            style={{ left: `${t * 100}%`, background: c }}
          >
            <input type="color" value={c.length === 7 ? c : "#ffffff"} onChange={(e) => onChange(stops.map((s, n) => (n === i ? [s[0], e.target.value] : s)) as [number, string][])} className="absolute inset-0 opacity-0" />
          </label>
        ))}
      </div>
    </div>
  );
}

export function PanelSection({ title, right, children, className }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-t border-line px-3 pb-3 pt-2.5 first:border-t-0", className)}>
      <div className="mb-2 flex h-5 items-center justify-between">
        <h3 className="text-[11px] font-medium text-fg-3">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}
