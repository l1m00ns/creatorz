import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import { AnimatePresence, motion } from "motion/react";
import remarkGfm from "remark-gfm";
import {
  AtSign,
  AudioWaveform,
  Blocks,
  Flame,
  Globe,
  ArrowUp,
  Bone,
  Box,
  Brain,
  Brush,
  Camera,
  Check,
  CircleAlert,
  CircleCheck,
  Clapperboard,
  LayoutTemplate,
  Download,
  Eye,
  Flag,
  Hexagon,
  History,
  ImagePlus,
  Info,
  ListChecks,
  LoaderCircle,
  MessageCircleQuestion,
  Puzzle,
  Shapes,
  ScanSearch,
  Square,
  SquarePen,
  Terminal,
  Wand2,
  Wrench,
  X,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Trash2,
  FolderHeart,
  History as RewindIcon,
  X as XIcon,
} from "lucide-react";
import type { ActivityItem, ProjectDoc, Question } from "../store/doc";
import { useApp } from "../store/app";
import { useEditor } from "../store/editor";
import { useHistory } from "../store/history";
import { analyzeAsset, startGeneration, cancelGeneration } from "../agent/runner";
import { enhancePrompt, missingDimensions } from "../agent/enhance";
import { useAnnotations } from "../store/annotations";
import { MENTIONS } from "../agent/mentions";
import type { AttachedFile, ReferenceImage } from "../agent/prompts";
import { IMPORT_FILE_ACCEPT, IMPORT_FILE_EXTENSIONS, fileExtension, inspectImportFile, registerAttachment } from "../engine/importFile";
import { bytesToBase64 } from "../core/png";
import { estimatePrompt } from "../store/quota";
import { getProvider } from "../providers/catalog";
import { toast } from "sonner";
import { TOOL_MAP } from "../engine/tools";
import { assetEmpty, modeOf, studioOf } from "../core/project";
import type { Studio } from "../core/types";
import { MODE_LABEL } from "../core/mesh";
import { ModePicker } from "../components/ModePicker";
import { LogoMark } from "../components/Logo";
import { SIZES } from "../agent/prompts";
import { ModelPicker } from "../components/ModelPicker";
import { Button, Popover, PopoverContent, PopoverTrigger, Textarea, Tip } from "../components/ui";
import { cn, fmtDuration, modKey, timeAgo } from "../lib/utils";
import { Collapse, EASE, Ticker, bouncy, rise, softSpring, spring, stagger } from "../lib/motion";

type ToolItem = Extract<ActivityItem, { kind: "tool" }>;
type QuestionsItem = Extract<ActivityItem, { kind: "questions" }>;

const CAT_ICON: Record<string, typeof Box> = {
  inspect: Eye,
  build: Shapes,
  mesh: Hexagon,
  audio: AudioWaveform,
  vfx: Flame,
  studio: Blocks,
  design: LayoutTemplate,
  paint: Brush,
  modify: Wand2,
  parts: Bone,
  animate: Clapperboard,
  project: Flag,
  library: FolderHeart,
  export: Download,
};

function toolIcon(tool: string) {
  if (tool === "render_views" || tool === "render_effect") return Camera;
  if (tool === "read_skill" || tool === "Skill") return Puzzle;
  if (tool === "shell" || tool === "Read" || tool === "Glob" || tool === "Grep") return Terminal;
  const def = TOOL_MAP.get(tool);
  return def ? CAT_ICON[def.category] ?? Wrench : Wrench;
}

const isAskTool = (it: ActivityItem) => it.kind === "tool" && (it.tool === "ask_user" || it.tool.endsWith("__ask_user"));
const isStep = (it: ActivityItem) => it.kind === "tool" || it.kind === "thought" || it.kind === "phase" || (it.kind === "system" && it.level === "info");

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

const ms = (d: number) => (d < 1000 ? `${d}ms` : fmtDuration(d));

// ------------------------------------------------------------------ steps
function ArgsView({ args }: { args: unknown }) {
  if (!args || typeof args !== "object" || Array.isArray(args))
    return <pre className="whitespace-pre-wrap break-all font-mono text-[10.5px] text-fg-3">{JSON.stringify(args, null, 1)?.slice(0, 3000)}</pre>;
  const entries = Object.entries(args as Record<string, unknown>);
  if (!entries.length) return <span className="font-mono text-[10.5px] text-fg-4">no arguments</span>;
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[10.5px] leading-relaxed">
      {entries.map(([k, v]) => {
        const s = typeof v === "string" ? v : JSON.stringify(v);
        return (
          <div key={k} className="contents">
            <span className="text-fg-4">{k}</span>
            <span className="whitespace-pre-wrap break-all text-fg-2">{s && s.length > 420 ? s.slice(0, 420) + "…" : s}</span>
          </div>
        );
      })}
    </div>
  );
}

function StepIcon({ children, tone = "idle" }: { children: ReactNode; tone?: "idle" | "live" | "error" | "accent" | "violet" }) {
  return (
    <span
      className={cn(
        "relative z-[1] mt-[3px] grid size-[22px] shrink-0 place-items-center rounded-full ring-1",
        tone === "live" && "bg-accent/15 text-accent ring-accent/30",
        tone === "error" && "bg-err/15 text-err ring-err/30",
        tone === "accent" && "bg-panel-2 text-accent ring-line-2",
        tone === "violet" && "bg-panel-2 text-violet ring-line-2",
        tone === "idle" && "bg-panel-2 text-fg-3 ring-line-2",
      )}
    >
      {tone === "live" && <span className="absolute inset-0 animate-ring rounded-full ring-1 ring-accent/60" />}
      {children}
    </span>
  );
}

/** A step sliding into the timeline. */
function StepIn({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: EASE }}>
      {children}
    </motion.div>
  );
}

const ToolStep = memo(function ToolStep({ item, onImage }: { item: ToolItem; onImage: (src: string) => void }) {
  const [open, setOpen] = useState(false);
  const Icon = toolIcon(item.tool);
  return (
    <div className="flex gap-2.5">
      <StepIcon tone={item.status === "running" ? "live" : item.status === "error" ? "error" : "idle"}>
        {item.status === "running" ? <LoaderCircle className="size-3 animate-spin" /> : <Icon className="size-3" />}
      </StepIcon>
      <div className="min-w-0 flex-1 pb-1">
        <button onClick={() => setOpen(!open)} className="group flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/[0.03]">
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-[12px] font-medium", item.status === "error" ? "text-err" : "text-fg")}>{item.title}</span>
            {item.summary && <span className="block truncate font-mono text-[10.5px] text-fg-4">{item.summary}</span>}
          </span>
          {item.durationMs !== undefined && <span className="shrink-0 font-mono text-[10px] text-fg-4">{ms(item.durationMs)}</span>}
          <ChevronRight className={cn("size-3 shrink-0 text-fg-4 opacity-0 transition-all group-hover:opacity-100", open && "rotate-90 opacity-100")} />
        </button>
        {item.image && (
          <motion.button
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={spring}
            whileHover={{ scale: 1.015 }}
            onClick={() => onImage(item.image!)}
            className="ml-1.5 mt-1 block overflow-hidden rounded-xl border border-line bg-black/30 transition-colors hover:border-line-3"
          >
            <img src={item.image} alt="render" className="max-h-40 w-full object-contain" />
          </motion.button>
        )}
        <Collapse open={open}>
          <div className="selectable ml-1.5 mt-1 flex flex-col gap-1.5 rounded-xl bg-black/25 p-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">{item.tool}</div>
            {item.args !== undefined && <ArgsView args={item.args} />}
            {item.result && (
              <>
                <div className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">Result</div>
                <pre className={cn("max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed", item.status === "error" ? "text-err" : "text-fg-2")}>{item.result}</pre>
              </>
            )}
          </div>
        </Collapse>
      </div>
    </div>
  );
});

function ThoughtStep({ text, live }: { text: string; live: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 3;
  return (
    <div className="flex gap-2.5">
      <StepIcon tone="violet">
        <Brain className="size-3" />
      </StepIcon>
      <button onClick={() => setOpen(!open)} disabled={!long} className="min-w-0 flex-1 rounded-lg px-1.5 py-1 text-left enabled:hover:bg-white/[0.03]">
        <span className="mb-0.5 flex items-center gap-1.5 text-[11px] font-medium text-violet/90">
          {live ? "Thinking" : "Thought"}
          {long && <ChevronRight className={cn("size-3 text-fg-4 transition-transform", open && "rotate-90")} />}
        </span>
        <span className={cn("selectable block whitespace-pre-wrap text-[11.5px] leading-relaxed text-fg-3", !open && "line-clamp-3")}>{text}</span>
      </button>
    </div>
  );
}

function PhaseStep({ item }: { item: Extract<ActivityItem, { kind: "phase" }> }) {
  return (
    <div className="flex gap-2.5">
      <StepIcon tone="accent">
        <Flag className="size-3" />
      </StepIcon>
      <div className="min-w-0 flex-1 px-1.5 py-1">
        <div className="flex items-center gap-2">
          {item.phase && <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-accent">{item.phase}</span>}
          {item.progress !== undefined && (
            <span className="h-1 w-14 overflow-hidden rounded-full bg-white/[0.06]">
              <span className="bg-gradient-accent block h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, item.progress))}%` }} />
            </span>
          )}
        </div>
        <div className="selectable mt-0.5 text-[12px] leading-snug text-fg-2">{item.text}</div>
      </div>
    </div>
  );
}

function InfoStep({ text }: { text: string }) {
  return (
    <div className="flex gap-2.5">
      <StepIcon>
        <Info className="size-3" />
      </StepIcon>
      <div className="selectable min-w-0 flex-1 px-1.5 py-1 text-[11.5px] leading-snug text-fg-3">{text}</div>
    </div>
  );
}

function StepGroup({ items, live, expandAll, onImage }: { items: ActivityItem[]; live: boolean; expandAll: boolean; onImage: (s: string) => void }) {
  const [manual, setManual] = useState<boolean | null>(null);
  const open = manual ?? (live || expandAll);
  const now = useNow(live);
  const tools = items.filter((i): i is ToolItem => i.kind === "tool");
  const thoughts = items.filter((i) => i.kind === "thought").length;
  const errors = tools.filter((t) => t.status === "error").length;
  const images = tools.filter((t) => t.image).map((t) => t.image!);
  const first = items[0];
  const last = items[items.length - 1];
  const end = live ? now : last.at + (last.kind === "tool" ? last.durationMs ?? 0 : 0);
  const duration = Math.max(0, end - first.at);
  const running = [...tools].reverse().find((t) => t.status === "running");
  const lastPhase = [...items].reverse().find((i) => i.kind === "phase") as Extract<ActivityItem, { kind: "phase" }> | undefined;

  let title: ReactNode;
  if (live) title = running ? running.title : last.kind === "thought" ? "Thinking…" : lastPhase?.text ?? "Working";
  else title = tools.length ? `${tools.length} action${tools.length > 1 ? "s" : ""}${thoughts ? ` · ${thoughts} thought${thoughts > 1 ? "s" : ""}` : ""}` : thoughts ? `Thought for ${fmtDuration(Math.max(1000, duration))}` : lastPhase?.text ?? "Steps";

  return (
    <div className={cn("rounded-2xl transition-colors", open ? "bg-white/[0.02] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]" : "")}>
      <button onClick={() => setManual(!open)} className="group flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left hover:bg-white/[0.03]">
        <span className={cn("relative grid size-6 shrink-0 place-items-center rounded-lg transition-colors duration-300", live ? "bg-accent/15 text-accent" : errors ? "bg-err/12 text-err" : "bg-white/[0.05] text-fg-3")}>
          {live && <span className="absolute inset-0 animate-glow-pulse rounded-lg" />}
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={live ? "live" : errors ? "err" : "done"} initial={{ scale: 0.4, opacity: 0, rotate: -40 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }} transition={bouncy} className="grid place-items-center">
              {live ? <LoaderCircle className="size-3.5 animate-spin" /> : errors ? <CircleAlert className="size-3.5" /> : <ListChecks className="size-3.5" />}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[12px] font-medium", live ? "text-fg" : "text-fg-2")}>{live ? <span className="text-shine">{title}</span> : title}</span>
          <span className="flex items-center gap-1.5 text-[10.5px] text-fg-4">
            <span className="font-mono tabular-nums">{fmtDuration(Math.max(1000, duration))}</span>
            {images.length > 0 && (
              <span className="inline-flex items-center gap-0.5">
                · <Camera className="size-2.5" /> {images.length}
              </span>
            )}
            {errors > 0 && <span className="text-err">· {errors} failed</span>}
            {live && lastPhase?.phase && <span className="uppercase tracking-wide text-accent">· {lastPhase.phase}</span>}
          </span>
        </span>
        <AnimatePresence initial={false}>
          {!open && images.length > 0 && (
            <motion.span initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.22, ease: EASE }} className="flex -space-x-2">
              {images.slice(-3).map((src, i) => (
                <motion.img
                  key={src.length + i}
                  initial={{ opacity: 0, scale: 0.6, rotate: -8 }}
                  animate={{ opacity: 1, scale: 1, rotate: (i - 1) * 4 }}
                  transition={{ ...bouncy, delay: i * 0.05 }}
                  src={src}
                  alt=""
                  className="size-7 rounded-md border border-line-2 bg-black/40 object-cover shadow-[0_4px_10px_rgba(0,0,0,0.5)]"
                />
              ))}
            </motion.span>
          )}
        </AnimatePresence>
        <ChevronRight className={cn("size-3.5 shrink-0 text-fg-4 transition-transform", open && "rotate-90")} />
      </button>
      <Collapse open={open}>
        <div className="relative px-2.5 pb-2">
          <motion.div
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.5, ease: EASE }}
            className="absolute bottom-4 left-[20.5px] top-1 w-px origin-top bg-gradient-to-b from-white/[0.1] via-white/[0.07] to-transparent"
          />
          <div className="flex flex-col gap-0.5">
            <AnimatePresence initial={false}>
              {items.map((it, i) => {
                const el =
                  it.kind === "tool" ? <ToolStep item={it} onImage={onImage} /> :
                  it.kind === "thought" ? <ThoughtStep text={it.text} live={live && i === items.length - 1} /> :
                  it.kind === "phase" ? <PhaseStep item={it} /> :
                  it.kind === "system" ? <InfoStep text={it.text} /> : null;
                return el && <StepIn key={it.id}>{el}</StepIn>;
              })}
            </AnimatePresence>
          </div>
        </div>
      </Collapse>
    </div>
  );
}

// ------------------------------------------------------------------ questionnaire
const OTHER = "\u0000other";
type Answer = string | string[] | number | boolean;

function formatAnswer(v: unknown): string {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return v === undefined || v === null || v === "" ? "—" : String(v);
}

function Chip({ on, children, onClick, multi }: { on: boolean; children: ReactNode; onClick: () => void; multi?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      whileHover={{ y: -1 }}
      transition={spring}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-left text-[12px] leading-snug transition-[background-color,color,box-shadow] duration-200",
        on ? "bg-accent/15 text-fg shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_55%,transparent)]" : "bg-white/[0.04] text-fg-2 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] hover:bg-white/[0.07] hover:text-fg",
      )}
    >
      {multi && (
        <span className={cn("grid size-3.5 shrink-0 place-items-center rounded-[4px] border transition-colors duration-200", on ? "border-accent bg-accent text-white" : "border-line-3")}>
          <AnimatePresence initial={false}>
            {on && (
              <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={bouncy}>
                <Check className="size-2.5" />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      )}
      {children}
    </motion.button>
  );
}

function QuestionInput({ q, value, other, onValue, onOther }: { q: Question; value: Answer | undefined; other: string; onValue: (v: Answer | undefined) => void; onOther: (s: string) => void }) {
  if (q.type === "boolean")
    return (
      <div className="flex gap-1.5">
        <Chip on={value === true} onClick={() => onValue(value === true ? undefined : true)}>
          Yes
        </Chip>
        <Chip on={value === false} onClick={() => onValue(value === false ? undefined : false)}>
          No
        </Chip>
      </div>
    );
  if (q.type === "scale") {
    const min = q.min ?? 1;
    const max = Math.max(min + 1, Math.min(min + 10, q.max ?? 5));
    const steps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    return (
      <div>
        <div className="flex gap-1">
          {steps.map((n, i) => (
            <motion.button
              key={n}
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={spring}
              onClick={() => onValue(value === n ? undefined : n)}
              style={{ transitionDelay: `${i * 30}ms` }}
              className={cn(
                "h-8 flex-1 rounded-lg text-[12px] font-medium tabular-nums transition-[background-color,color] duration-300",
                typeof value === "number" && n <= value ? "bg-gradient-accent text-white" : "bg-white/[0.05] text-fg-3 hover:bg-white/[0.09] hover:text-fg",
              )}
            >
              {n}
            </motion.button>
          ))}
        </div>
        {(q.minLabel || q.maxLabel) && (
          <div className="mt-1 flex justify-between text-[10.5px] text-fg-4">
            <span>{q.minLabel}</span>
            <span>{q.maxLabel}</span>
          </div>
        )}
      </div>
    );
  }
  if (q.type === "text" || !q.options?.length)
    return (
      <Textarea
        rows={2}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onValue(e.target.value)}
        placeholder={q.placeholder ?? "Your answer…"}
        className="min-h-0 bg-black/20 text-[12.5px]"
      />
    );
  const multi = q.type === "multi";
  const arr = Array.isArray(value) ? value : [];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {q.options.map((o) => {
          const on = multi ? arr.includes(o) : value === o;
          return (
            <Chip key={o} multi={multi} on={on} onClick={() => (multi ? onValue(on ? arr.filter((x) => x !== o) : [...arr, o]) : onValue(on ? undefined : o))}>
              {o}
            </Chip>
          );
        })}
        {q.allowOther && !multi && (
          <Chip on={value === OTHER} onClick={() => onValue(value === OTHER ? undefined : OTHER)}>
            Other…
          </Chip>
        )}
      </div>
      <AnimatePresence initial={false}>
      {q.allowOther && (multi || value === OTHER) && (
        <motion.input
          key="other"
          initial={{ opacity: 0, height: 0, marginTop: -8 }}
          animate={{ opacity: 1, height: 32, marginTop: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: -8 }}
          transition={{ duration: 0.25, ease: EASE }}
          value={other}
          onChange={(e) => onOther(e.target.value)}
          autoFocus={!multi}
          placeholder={multi ? "Something else? (optional)" : "Describe it…"}
          className="h-8 rounded-[10px] bg-black/20 px-3 text-[12px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_50%,transparent)]"
        />
      )}
      </AnimatePresence>
    </div>
  );
}

function QuestionsCard({ doc, item }: { doc: ProjectDoc; item: QuestionsItem }) {
  const [values, setValues] = useState<Record<string, Answer | undefined>>({});
  const [others, setOthers] = useState<Record<string, string>>({});
  const pending = item.status === "pending";
  const total = item.questions.length;

  const collect = () => {
    const out: Record<string, unknown> = {};
    for (const q of item.questions) {
      const v = values[q.id];
      const o = others[q.id]?.trim();
      if (q.type === "multi") {
        const arr = [...(Array.isArray(v) ? v : []), ...(o ? [o] : [])];
        if (arr.length) out[q.id] = arr;
      } else if (v === OTHER) {
        if (o) out[q.id] = o;
      } else if (typeof v === "string") {
        if (v.trim()) out[q.id] = v.trim();
      } else if (v !== undefined) out[q.id] = v;
    }
    return out;
  };
  const answered = Object.keys(collect()).length;

  if (!pending) {
    const a = item.answers ?? {};
    return (
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: EASE }}
        className="rounded-2xl bg-white/[0.025] px-3.5 py-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]"
      >
        <div className="mb-2 flex items-center gap-2 text-[11.5px] font-medium text-fg-2">
          <MessageCircleQuestion className="size-3.5 text-accent" />
          {item.status === "answered" ? "Your answers" : item.status === "skipped" ? "Questions skipped" : "These questions expired"}
        </div>
        {item.status === "answered" && (
          <motion.div {...stagger(0.05, 0.1)} className="flex flex-col gap-1.5">
            {item.questions.map((q) => (
              <motion.div key={q.id} variants={rise} className="grid grid-cols-[1fr_auto] gap-3 text-[11.5px]">
                <span className="text-fg-3">{q.question}</span>
                <span className={cn("max-w-[170px] text-right font-medium", a[q.id] === undefined ? "text-fg-4" : "text-fg")}>{a[q.id] === undefined ? "AI decides" : formatAnswer(a[q.id])}</span>
              </motion.div>
            ))}
          </motion.div>
        )}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className="relative overflow-hidden rounded-[18px] bg-panel-2 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--cz-accent)_30%,transparent),0_20px_50px_-30px_var(--cz-accent)]"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          doc.answerQuestions(item.id, collect());
        }
      }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="sweep-once size-full" />
      </div>
      <div className="relative flex items-start gap-3 px-4 pb-2 pt-4">
        <motion.span
          initial={{ scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ ...bouncy, delay: 0.12 }}
          className="bg-gradient-accent grid size-8 shrink-0 place-items-center rounded-[10px] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
        >
          <MessageCircleQuestion className="size-4" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold tracking-[-0.015em] text-fg">A few questions before I build</div>
          <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{item.intro || "Anything left blank is up to the AI."}</div>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] transition-colors duration-300", answered === total ? "bg-ok/15 text-ok" : "bg-white/[0.06] text-fg-3")}>
          <Ticker value={answered} />/{total}
        </span>
      </div>
      <div className="relative mx-4 h-[2px] overflow-hidden rounded-full bg-white/[0.05]">
        <motion.div className="bg-gradient-accent h-full rounded-full" animate={{ width: `${(answered / total) * 100}%` }} transition={softSpring} />
      </div>
      <motion.div {...stagger(0.06, 0.18)} className="relative flex flex-col gap-4 px-4 pb-4 pt-3">
        {item.questions.map((q, i) => (
          <motion.div key={q.id} variants={rise} className="flex flex-col gap-2">
            <div className="flex gap-2 text-[12.5px] font-medium leading-snug text-fg">
              <span className="font-mono text-[11px] text-accent">{String(i + 1).padStart(2, "0")}</span>
              <span>{q.question}</span>
            </div>
            <QuestionInput
              q={q}
              value={values[q.id]}
              other={others[q.id] ?? ""}
              onValue={(v) => setValues((s) => ({ ...s, [q.id]: v }))}
              onOther={(t) => setOthers((s) => ({ ...s, [q.id]: t }))}
            />
          </motion.div>
        ))}
      </motion.div>
      <div className="relative flex items-center gap-2 border-t border-line px-3 py-2.5">
        <Button size="sm" variant="ghost" onClick={() => doc.answerQuestions(item.id, null)}>
          Let the AI decide
        </Button>
        <div className="flex-1" />
        <span className="hidden text-[10.5px] text-fg-4 sm:inline">{modKey} ↵</span>
        <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => doc.answerQuestions(item.id, collect())}>
          {answered ? "Send answers" : "Start building"}
        </Button>
      </div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ messages
function RewindButton({ doc, item }: { doc: ProjectDoc; item: ActivityItem }) {
  const [confirming, setConfirming] = useState(false);
  const running = doc.gen.status === "running";
  if (confirming) {
    return (
      <div className="flex items-center gap-1.5 rounded-lg bg-err/10 px-2 py-1 text-[11px] text-err shadow-[inset_0_0_0_1px_rgba(251,113,133,0.3)]">
        <button
          className="font-medium hover:underline"
          onClick={() => {
            const n = doc.rewindTo(item.id);
            setConfirming(false);
            toast.success("Conversation rewound", { description: `${n} message(s) removed. The model, undo history and Studio were NOT touched.` });
            void useHistory.getState().save(doc);
          }}
        >
          Rewind here (chat only)
        </button>
        <button className="text-fg-3 hover:text-fg" onClick={() => setConfirming(false)} aria-label="Cancel rewind">
          <XIcon className="size-3" />
        </button>
      </div>
    );
  }
  return (
    <Tip content={running ? "Stop the generation to rewind" : "Rewind the conversation to this message (chat only — model & Studio untouched)"}>
      <button
        disabled={running}
        onClick={() => setConfirming(true)}
        className="grid size-6 place-items-center rounded-md text-fg-4 opacity-0 transition-opacity hover:bg-white/[0.07] hover:text-fg disabled:cursor-not-allowed group-hover/msg:opacity-100"
        aria-label="Rewind conversation to this message"
      >
        <RewindIcon className="size-3.5" />
      </button>
    </Tip>
  );
}

const Message = memo(function Message({ item, doc, canRewind }: { item: ActivityItem; doc: ProjectDoc; canRewind?: boolean }) {
  switch (item.kind) {
    case "user":
      return (
        <div className="group/msg ml-10 flex items-start justify-end gap-1.5">
          {canRewind && <RewindButton doc={doc} item={item} />}
          <div className="origin-bottom-right rounded-[18px] rounded-br-md bg-white/[0.075] px-3.5 py-2.5 text-[12.75px] leading-relaxed text-fg shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
            <span className="selectable whitespace-pre-wrap">{item.text}</span>
          </div>
        </div>
      );
    case "assistant":
      return (
        <div className="group/msg flex gap-2.5">
          <LogoMark className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="prose-cz compact selectable">
              <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
            </div>
            {canRewind && (
              <div className="mt-1 flex">
                <RewindButton doc={doc} item={item} />
              </div>
            )}
          </div>
        </div>
      );
    case "questions":
      return <QuestionsCard doc={doc} item={item} />;
    case "system":
      return (
        <div className={cn("flex items-start gap-2 rounded-xl px-3 py-2 text-[11.5px]", item.level === "error" ? "bg-err/10 text-err" : "bg-warn/10 text-warn")}>
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span className="selectable min-w-0 whitespace-pre-wrap break-words">{item.text}</span>
        </div>
      );
    case "result":
      return (
        <div className={cn("overflow-hidden rounded-2xl", item.ok ? "bg-ok/[0.045] shadow-[inset_0_0_0_1px_rgba(52,211,153,0.2)]" : "bg-err/[0.05] shadow-[inset_0_0_0_1px_rgba(251,113,133,0.22)]", item.ok && Date.now() - item.at < 8000 && "sweep-once")}>
          <div className={cn("flex items-center gap-2 px-3.5 pt-2.5 text-[11.5px] font-semibold", item.ok ? "text-ok" : "text-err")}>
            <motion.span initial={{ scale: 0, rotate: -120 }} animate={{ scale: 1, rotate: 0 }} transition={{ ...bouncy, delay: 0.1 }} className="grid place-items-center">
              {item.ok ? <CircleCheck className="size-3.5" /> : <CircleAlert className="size-3.5" />}
            </motion.span>
            {item.ok ? "Finished" : "Stopped"}
            <span className="ml-auto font-mono text-[10.5px] font-normal text-fg-4">
              {item.durationMs ? fmtDuration(item.durationMs) : ""}
              {item.turns ? ` · ${item.turns} turns` : ""}
              {item.costUsd ? ` · $${item.costUsd.toFixed(2)}` : ""}
            </span>
          </div>
          <div className="px-3.5 pb-3 pt-1.5">
            {item.ok ? (
              <div className="prose-cz compact selectable">
                <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
              </div>
            ) : (
              <div className="selectable whitespace-pre-wrap text-[11.5px] text-fg-2">{item.text}</div>
            )}
          </div>
          {item.ok && (
            <div className="flex gap-1.5 border-t border-white/[0.05] px-2.5 py-2">
              <Button size="xs" variant="secondary" icon={<Download className="size-3" />} onClick={() => useEditor.getState().set({ exportOpen: true })}>
                Export
              </Button>
              <Button size="xs" variant="ghost" icon={<Camera className="size-3" />} onClick={() => doc.requestCamera({ frame: true })}>
                Frame
              </Button>
            </div>
          )}
        </div>
      );
    default:
      return null;
  }
});

type Block = { type: "msg"; item: ActivityItem } | { type: "steps"; id: string; items: ActivityItem[] };

function buildBlocks(items: ActivityItem[]): Block[] {
  const out: Block[] = [];
  let cur: Extract<Block, { type: "steps" }> | null = null;
  for (const it of items) {
    if (isAskTool(it)) continue;
    if (isStep(it)) {
      if (!cur) out.push((cur = { type: "steps", id: it.id, items: [] }));
      cur.items.push(it);
    } else {
      cur = null;
      out.push({ type: "msg", item: it });
    }
  }
  return out;
}

// ------------------------------------------------------------------ threads
function ThreadMenu({ doc }: { doc: ProjectDoc }) {
  const list = useHistory((s) => s.list);
  const open = useHistory((s) => s.open);
  const remove = useHistory((s) => s.remove);
  const threads = useMemo(() => list.filter((c) => c.projectId === doc.id), [list, doc.id]);
  return (
    <Popover>
      <Tip content="Chats of this asset">
        <PopoverTrigger asChild>
          <button className="relative grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Chat history">
            <History className="size-4" />
            {threads.length > 1 && (
              <motion.span key={threads.length} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={bouncy} className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-accent px-1 text-[9px] font-semibold text-white">
                {threads.length}
              </motion.span>
            )}
          </button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="end" className="w-[320px] p-1.5">
        <div className="px-2.5 pb-1.5 pt-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-fg-4">Chats · {doc.project.meta.name}</div>
        <div className="flex max-h-[360px] flex-col gap-0.5 overflow-y-auto">
          {threads.length === 0 && <div className="px-2.5 py-4 text-center text-[12px] text-fg-4">No saved chat yet.</div>}
          {threads.map((c) => (
            <div key={c.id} className={cn("group flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-white/[0.04]", c.id === doc.conversationId && "bg-white/[0.06]")}>
              <button onClick={() => void open(c)} className="min-w-0 flex-1 text-left">
                <div className="truncate text-[12.5px] text-fg">{c.title}</div>
                <div className="truncate text-[10.5px] text-fg-4">
                  {timeAgo(c.updatedAt)} · {c.messages} messages{c.agent ? ` · ${c.agent}` : ""}
                </div>
              </button>
              {c.id !== doc.conversationId && (
                <button onClick={() => void remove(c.id)} className="grid size-6 place-items-center rounded-md text-fg-4 opacity-0 hover:bg-white/10 hover:text-err group-hover:opacity-100" aria-label="Delete chat">
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ------------------------------------------------------------------ panel
function studioEmpty(doc: ProjectDoc, studio: Studio) {
  if (studio === "roblox") return false;
  if (studio === "soundz") return !doc.project.sounds?.length;
  if (studio === "visualz") return !doc.project.effects?.length;
  return assetEmpty(doc.project);
}

const STUDIO_COPY: Record<Studio, { create: string; createHint: string; edit: string; editHint: string; createPlaceholder: string; editPlaceholder: string; createIdeas: string[]; editIdeas: string[] }> = {
  roblox: {
    create: "What should happen in Studio?",
    createHint: "The AI reads the place, writes scripts, sends assets and runs tests.",
    edit: "What should happen in Studio?",
    editHint: "The AI reads the place, writes scripts, sends assets and runs tests.",
    createPlaceholder: "Make the sword a Tool with its swing, slash effect and hit sound",
    editPlaceholder: "Make the sword a Tool with its swing, slash effect and hit sound",
    createIdeas: ["Send the asset and make it an NPC", "Read the scripts and fix what can break", "Add a coins leaderboard saved in a DataStore", "Make a round system with a lobby"],
    editIdeas: ["Send the asset and make it an NPC", "Read the scripts and fix what can break", "Add a coins leaderboard saved in a DataStore", "Make a round system with a lobby"],
  },
  model: {
    create: "Describe the asset",
    createHint: "A character, creature, weapon, prop or building.",
    edit: "What should change?",
    editHint: "Colors, details, proportions, a new part.",
    createPlaceholder: "A frog wizard with a crooked staff and a patched robe",
    editPlaceholder: "What should change?",
    createIdeas: ["Frog wizard with a staff", "Pirate ship cannon", "Treasure chest with a working lid", "Rusty sci-fi door"],
    editIdeas: ["Add a cape", "Push the colors further", "Make the head bigger", "Add glowing eyes"],
  },
  animatorz: {
    create: "Nothing to animate yet",
    createHint: "Import a model first.",
    edit: "What should it do?",
    editHint: "The AI fits a skeleton if there is none, then animates.",
    createPlaceholder: "Describe the motion",
    editPlaceholder: "A heavy two-handed overhead attack, slow wind-up and a hard landing",
    createIdeas: [],
    editIdeas: ["Rig it and add an idle", "Walk cycle, tired and heavy", "Quick sword combo", "Victory dance"],
  },
  soundz: {
    create: "Describe a sound",
    createHint: "The object, the material, the size, the mood.",
    edit: "What should change?",
    editHint: "The AI listens to its own render and adjusts.",
    createPlaceholder: "A heavy iron door slamming in a stone corridor",
    editPlaceholder: "More low end and a longer tail",
    createIdeas: ["Sword hit on a steel shield", "Footsteps on wet stone", "Coin pickup, bright and short", "Boss roar in a cave"],
    editIdeas: ["More weight", "Shorter tail", "Make it less synthetic", "Brighter attack"],
  },
  visualz: {
    create: "Describe an effect",
    createHint: "What it is, its color, its size, how fast it reads.",
    edit: "What should change?",
    editHint: "The AI looks at frames of its own render and adjusts.",
    createPlaceholder: "A blue sword slash with sparks flying off the edge",
    editPlaceholder: "Faster, with more debris",
    createIdeas: ["Ground slam with rocks and dust", "Fire aura for a boss", "Healing rings rising from the floor", "Lightning strike on impact"],
    editIdeas: ["Faster and punchier", "Add smoke at the end", "Less bright, more color", "More debris"],
  },
};

/** Downscales a reference to a sane size and returns it as base64 (no data: prefix). */
async function readReference(file: File): Promise<ReferenceImage | null> {
  if (!file.type.startsWith("image/")) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
    const data = canvas.toDataURL(mimeType, 0.9).split(",")[1] ?? "";
    return data ? { name: file.name || "reference.png", mimeType, data } : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AIPanel({ doc }: { doc: ProjectDoc }) {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const newChat = useHistory((s) => s.newChat);
  const [prompt, setPrompt] = useState("");
  const [refs, setRefs] = useState<ReferenceImage[]>([]);
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState(false);
  const [mentionAt, setMentionAt] = useState<{ start: number; q: string } | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const running = doc.gen.status === "running";
  const fmtTokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));
  const now = useNow(running);
  const studio = studioOf(doc.project);
  const empty = studioEmpty(doc, studio);
  const mode: "create" | "edit" = empty ? "create" : "edit";
  const copy = STUDIO_COPY[studio];
  const gen = settings.generation;
  const assetMode = modeOf(doc.project);
  const pendingNotes = useAnnotations((s) => s.pending);
  const removeNote = useAnnotations((s) => s.remove);
  const estimate = useMemo(() => {
    const notes = pendingNotes.length ? `\n${pendingNotes.map((n) => n.note).join("\n")}` : "";
    const agent = settings.agent;
    const price = agent.kind === "api" ? getProvider(agent.provider)?.models.find((m) => m.id === agent.model)?.cost : undefined;
    return estimatePrompt(prompt + notes, { skillCount: settings.economy.enabled ? 8 : 22, contextChars: 1200, price });
  }, [prompt, pendingNotes, settings.economy.enabled, settings.agent]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  const submit = () => {
    let p = prompt.trim();
    if ((!p && !refs.length && !files.length) || running) return;
    if (!p) p = files.length && !refs.length ? `Import the attached file${files.length > 1 ? "s" : ""} into Roblox Studio (${files.map((f) => f.name).join(", ")}).` : "Clone the attached reference images exactly, in the style chosen for this project.";
    if (settings.prompt.autoEnhance) p = enhancePrompt(p, { style: settings.prompt.style, mode: assetMode, studio, size: gen.size, animate: gen.animate }).text;
    const images = refs;
    const attachedFiles = files;
    setPrompt("");
    setRefs([]);
    setFiles([]);
    stick.current = true;
    void startGeneration(doc, { prompt: p, mode, size: gen.size, animate: gen.animate, review: gen.autoReview, askQuestions: gen.askQuestions, images, files: attachedFiles }).catch(() => undefined);
  };

  /** Model files (rbxm, glb…) become attachments: read now for the summary, importable later by name. */
  const addFiles = async (list: File[]) => {
    const room = Math.max(0, 3 - files.length);
    if (room === 0) return toast.error("3 file attachments maximum", { description: "Remove one to add another." });
    const next: AttachedFile[] = [];
    for (const f of list.slice(0, room)) {
      if (f.size > 20 * 1024 * 1024) {
        toast.error(`${f.name} is over 20 MB`);
        continue;
      }
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const data = bytesToBase64(bytes);
        registerAttachment(f.name, data);
        const info = await inspectImportFile(f.name, bytes);
        next.push({ name: f.name, data, summary: info.summary, notes: info.notes });
      } catch {
        toast.error(`Could not read ${f.name}`);
      }
    }
    if (next.length) {
      setFiles((prev) => [...prev, ...next].slice(0, 3));
      toast.success(`${next.length} file${next.length > 1 ? "s" : ""} read`, {
        description: next.map((f) => f.name).join(", ") + " — the agent sees their contents and can import them into Studio.",
      });
    }
  };

  const addRefs = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    const room = Math.max(0, 4 - refs.length);
    if (room === 0) return toast.error("4 reference images maximum", { description: "Remove one to add another." });
    if (list.length > room) toast.info(`Only ${room} image${room === 1 ? "" : "s"} added`, { description: "4 reference images maximum." });
    const next: ReferenceImage[] = [];
    for (const f of list.slice(0, room)) {
      if (f.size > 20 * 1024 * 1024) {
        toast.error(`${f.name} is over 20 MB`);
        continue;
      }
      try {
        const r = await readReference(f);
        if (r) next.push(r);
      } catch {
        toast.error(`Could not read ${f.name}`);
      }
    }
    if (next.length) setRefs((prev) => [...prev, ...next].slice(0, 4));
  };

  /** Split dropped/pasted/picked files: model files go to the agent (read + imported into Studio), images become references. */
  const addDropped = (list: FileList | File[] | null) => {
    const all = Array.from(list ?? []);
    if (!all.length) return;
    const model = all.filter((f) => IMPORT_FILE_EXTENSIONS.includes(fileExtension(f.name) as (typeof IMPORT_FILE_EXTENSIONS)[number]));
    const imgs = all.filter((f) => f.type.startsWith("image/"));
    if (model.length) void addFiles(model);
    if (imgs.length) void addRefs(imgs);
    if (!model.length && !imgs.length) toast.error("Unsupported file", { description: `Expected an image or one of: ${IMPORT_FILE_EXTENSIONS.join(", ")}` });
  };

  const mentionList = useMemo(
    () => MENTIONS.filter((m) => !mentionAt?.q || m.id.startsWith(mentionAt.q) || m.label.toLowerCase().startsWith(mentionAt.q)),
    [mentionAt?.q],
  );

  const onPromptChange = (value: string) => {
    setPrompt(value);
    const m = /(?:^|\s)@([a-zA-Z]*)$/.exec(value);
    setMentionAt(m ? { start: value.length - m[1].length - 1, q: m[1].toLowerCase() } : null);
    setMentionIdx(0);
  };

  const insertMention = (id: string) => {
    if (!mentionAt) return;
    const before = prompt.slice(0, mentionAt.start);
    const after = prompt.slice(mentionAt.start + 1 + mentionAt.q.length);
    setPrompt(`${before}@${id} ${after}`);
    setMentionAt(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const enhance = () => {
    const r = enhancePrompt(prompt, { style: settings.prompt.style, mode: assetMode, studio, size: gen.size, animate: gen.animate });
    if (!r.text) return;
    setPrompt(r.text);
    const gaps = missingDimensions(prompt, { studio, animate: gen.animate, mode: assetMode });
    toast.success(r.added.length ? "Brief enhanced" : "Nothing missing", {
      description: r.added.length ? `Filled: ${r.added.join(", ")} · ${r.before} → ${r.after} tokens` : `Already covers ${gaps.length ? gaps.join(", ") : "every dimension"}.`,
    });
  };

  const blocks = useMemo(() => buildBlocks(doc.activity), [doc.activity, doc.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstUser = doc.activity.find((a) => a.kind === "user");
  const title = firstUser && "text" in firstUser ? firstUser.text : "New chat";
  const actions = doc.activity.filter((a) => a.kind === "tool").length;
  const waiting = doc.activity.some((a) => a.kind === "questions" && a.status === "pending");

  return (
    <div data-cz-chat className="flex h-full min-h-0 flex-col">
      <div className="relative flex h-12 shrink-0 items-center gap-2 border-b border-line pl-3.5 pr-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold tracking-[-0.015em] text-fg">{title}</div>
          <div className="truncate text-[11px] text-fg-4">
            {running
              ? `${doc.gen.label ?? "Agent"} · ${fmtDuration(now - (doc.gen.startedAt ?? now))}`
              : actions
                ? `${actions} actions${doc.gen.label ? ` · ${doc.gen.label}` : ""}`
                : studio === "animatorz"
                  ? "Animatorz"
                  : studio === "soundz"
                    ? "Soundz"
                    : studio === "visualz"
                      ? "Visualz"
                      : `${MODE_LABEL[assetMode]} asset`}
          </div>
        </div>
        {!running && !empty && (
          <Tip content="Quick analysis: verdict, flaws and the 3 best fixes">
            <button onClick={() => void analyzeAsset(doc)} className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg" aria-label="Analyze asset">
              <ScanSearch className="size-4" />
            </button>
          </Tip>
        )}
        <Tip content={expandAll ? "Collapse finished steps" : "Expand every step"}>
          <button onClick={() => setExpandAll(!expandAll)} className={cn("grid size-7 place-items-center rounded-lg transition-colors", expandAll ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:bg-white/[0.06] hover:text-fg")} aria-label="Toggle steps">
            {expandAll ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
          </button>
        </Tip>
        <ThreadMenu doc={doc} />
        <Tip content="New chat">
          <button onClick={() => void newChat(doc)} disabled={running} className="grid size-7 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg disabled:opacity-40" aria-label="New chat">
            <SquarePen className="size-4" />
          </button>
        </Tip>
        {running && (
          <div className="absolute inset-x-0 -bottom-px h-[2px] overflow-hidden bg-white/[0.04]">
            <div className="bg-gradient-accent relative h-full transition-[width] duration-700" style={{ width: `${Math.max(4, doc.gen.progress ?? 4)}%` }}>
              <div className="shimmer-bar absolute inset-0" />
            </div>
          </div>
        )}
      </div>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-4"
      >
        {blocks.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
            <div className="text-[14px] font-medium text-fg">{empty ? copy.create : copy.edit}</div>
            <div className="max-w-[280px] text-[12px] leading-relaxed text-fg-3">{empty ? copy.createHint : copy.editHint}</div>
            <div className="mt-2 flex flex-col gap-1 self-stretch">
              {(empty ? copy.createIdeas : copy.editIdeas).map((s) => (
                <button key={s} onClick={() => setPrompt(s)} className="rounded-md px-3 py-1.5 text-left text-[12.5px] text-fg-2 transition-colors hover:bg-white/[0.05] hover:text-fg">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {blocks.map((b, i) => (
            <motion.div
              key={`${doc.conversationId}:${b.type === "steps" ? b.id : b.item.id}`}
              initial={b.type === "msg" && b.item.kind === "user" ? { opacity: 0, x: 14, scale: 0.96 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={b.type === "msg" && b.item.kind === "user" ? spring : { duration: 0.34, ease: EASE }}
              style={b.type === "msg" && b.item.kind === "user" ? { transformOrigin: "100% 100%" } : undefined}
            >
              {b.type === "steps" ? (
                <StepGroup items={b.items} live={running && i === blocks.length - 1} expandAll={expandAll} onImage={setLightbox} />
              ) : (
                <Message item={b.item} doc={doc} canRewind={doc.activity[doc.activity.length - 1]?.id !== b.item.id} />
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {running && !waiting && blocks[blocks.length - 1]?.type !== "steps" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-fg-3">
            <span className="flex gap-1">
              <span className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.3s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.15s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-accent" />
            </span>
            {doc.gen.message ?? "Working"}
          </motion.div>
        )}
      </div>

      <div className="p-3 pt-1">
        <Collapse open={running}>
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-[11.5px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
            {waiting ? <MessageCircleQuestion className="size-3.5 shrink-0 text-accent" /> : <LoaderCircle className="size-3.5 shrink-0 animate-spin text-accent" />}
            {doc.gen.phase && <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-accent">{doc.gen.phase}</span>}
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={waiting ? "waiting" : doc.gen.message ?? ""}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.2, ease: EASE }}
                className="min-w-0 flex-1 truncate text-fg-2"
              >
                {waiting ? "Waiting for your answers" : doc.gen.message ?? "Working"}
              </motion.span>
            </AnimatePresence>
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-fg-4">
              {(doc.gen.tokensIn || doc.gen.tokensOut) ? (
                <span title="Live tokens: input / output">↑{fmtTokens(doc.gen.tokensIn ?? 0)} ↓{fmtTokens(doc.gen.tokensOut ?? 0)} tok · </span>
              ) : null}
              <Ticker value={doc.gen.toolCalls} /> · {fmtDuration(now - (doc.gen.startedAt ?? now))}
            </span>
          </div>
        </Collapse>
        <div
          className="relative rounded-lg bg-white/[0.035] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] transition-shadow focus-within:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            addDropped(e.dataTransfer.files);
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept={`image/*,${IMPORT_FILE_ACCEPT}`}
            multiple
            className="hidden"
            onChange={(e) => {
              addDropped(e.target.files);
              e.target.value = "";
            }}
          />
          <AnimatePresence>
            {mentionAt && mentionList.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.985 }}
                transition={{ duration: 0.15, ease: EASE }}
                className="absolute bottom-[calc(100%+6px)] left-2 z-30 w-[300px] overflow-hidden rounded-xl bg-panel-2 p-1 shadow-pop"
              >
                <div className="px-2 pb-1 pt-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">Call a studio</div>
                {mentionList.map((m, i) => (
                  <button
                    key={m.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertMention(m.id)}
                    onMouseEnter={() => setMentionIdx(i)}
                    className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors", i === mentionIdx ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
                  >
                    <span className="mt-px font-mono text-[11px] text-accent">@{m.id}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] font-medium text-fg">{m.label}</span>
                      <span className="block truncate text-[10.5px] text-fg-4">{m.hint}</span>
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          {pendingNotes.length > 0 && (
            <div className="flex flex-wrap gap-1 px-2 pt-2">
              {pendingNotes.map((n) => (
                <span key={n.id} className="group flex max-w-full items-center gap-1 rounded-md bg-accent/12 py-0.5 pl-1.5 pr-1 text-[10.5px] text-accent">
                  <span className="max-w-[180px] truncate" title={`${n.note}\n\n“${n.quote}”`}>
                    {n.note}
                  </span>
                  <button onClick={() => removeNote(n.id)} className="grid size-3.5 place-items-center rounded hover:bg-white/10" aria-label="Remove note">
                    <X className="size-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2 pt-2">
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`} title={f.summary} className="group flex max-w-full items-center gap-1.5 rounded-md bg-accent/10 py-1 pl-2 pr-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
                  <Box className="size-3.5 shrink-0 text-accent" />
                  <span className="max-w-[220px] truncate text-[11px] font-medium text-fg" title={f.name}>{f.name}</span>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-wide text-fg-4">{fileExtension(f.name)}</span>
                  <button
                    onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                    className="grid size-4 shrink-0 place-items-center rounded text-fg-4 opacity-0 transition-opacity hover:bg-white/10 hover:text-err group-hover:opacity-100"
                    aria-label={`Remove ${f.name}`}
                  >
                    <X className="size-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {refs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2 pt-2">
              {refs.map((r, i) => (
                <div key={`${r.name}-${i}`} className="group relative size-12 overflow-hidden rounded-md shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]">
                  <img src={`data:${r.mimeType};base64,${r.data}`} alt={r.name} title={r.name} className="size-full object-cover" />
                  <button
                    onClick={() => setRefs((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute right-0 top-0 grid size-4 place-items-center rounded-bl bg-black/75 text-white opacity-0 transition-opacity group-hover:opacity-100"
                    aria-label={`Remove ${r.name}`}
                  >
                    <X className="size-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <Textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onBlur={() => setTimeout(() => setMentionAt(null), 120)}
            onPaste={(e) => {
              const picked = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/") || IMPORT_FILE_EXTENSIONS.includes(fileExtension(f.name) as (typeof IMPORT_FILE_EXTENSIONS)[number]));
              if (picked.length) {
                e.preventDefault();
                addDropped(picked);
              }
            }}
            onKeyDown={(e) => {
              if (mentionAt && mentionList.length) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIdx((i) => (i + (e.key === "ArrowDown" ? 1 : mentionList.length - 1)) % mentionList.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  insertMention(mentionList[Math.min(mentionIdx, mentionList.length - 1)].id);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionAt(null);
                  return;
                }
              }
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
                e.preventDefault();
                submit();
              }
            }}
            rows={3}
            placeholder={empty ? copy.createPlaceholder : copy.editPlaceholder}
            className="bg-transparent px-3 pt-2.5 shadow-none hover:shadow-none focus:bg-transparent focus:shadow-none"
          />
          <div className="flex items-center gap-1 px-1.5 pb-1.5">
            <Tip content="Attach images or model files (.rbxm, .rbxmx, .glb…) · the agent reads them and imports files into Studio">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={running}
                className={cn("grid size-7 place-items-center rounded-lg transition-colors disabled:opacity-40", refs.length || files.length ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg")}
                aria-label="Attach images or model files"
              >
                <ImagePlus className="size-3.5" />
              </button>
            </Tip>
            <Tip content="Call a studio · @visualz, @soundz, @roblox, @designz…">
              <button
                onClick={() => {
                  const base = prompt && !/\s$/.test(prompt) ? `${prompt} ` : prompt;
                  onPromptChange(`${base}@`);
                  textareaRef.current?.focus();
                }}
                className={cn("grid size-7 place-items-center rounded-lg transition-colors", mentionAt ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg")}
                aria-label="Call a studio"
              >
                <AtSign className="size-3.5" />
              </button>
            </Tip>
            {mode === "create" && studio === "model" && (
              <>
                <ModePicker
                  compact
                  value={assetMode}
                  onChange={(m) => {
                    doc.project.settings.mode = m;
                    doc.dirty = true;
                    doc.touch(false);
                    update({ generation: { ...gen, mode: m } });
                  }}
                />
                <select
                  value={gen.size}
                  onChange={(e) => update({ generation: { ...gen, size: e.target.value } })}
                  className="h-7 rounded-lg bg-transparent px-1.5 text-[11.5px] text-fg-3 outline-none hover:bg-white/[0.06] hover:text-fg [&>option]:bg-panel-2"
                  aria-label="Size"
                >
                  {SIZES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <Tip content={gen.animate ? "Rig & animate: on" : "Rig & animate: off"}>
                  <button
                    onClick={() => update({ generation: { ...gen, animate: !gen.animate } })}
                    className={cn("grid size-7 place-items-center rounded-lg transition-colors", gen.animate ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg")}
                    aria-label="Toggle animation"
                  >
                    <Clapperboard className="size-3.5" />
                  </button>
                </Tip>
              </>
            )}
            <Tip content={gen.askQuestions ? "Questions first: on" : "Questions first: off"}>
              <button
                onClick={() => update({ generation: { ...gen, askQuestions: !gen.askQuestions } })}
                className={cn("grid size-7 place-items-center rounded-lg transition-colors", gen.askQuestions ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg")}
                aria-label="Toggle clarifying questions"
              >
                <MessageCircleQuestion className="size-3.5" />
              </button>
            </Tip>
            <Tip content={settings.webSearch.enabled ? "Web research: on (agents can look up references)" : "Web research: off (click to let agents find reference images)"}>
              <button
                onClick={() => update({ webSearch: { ...settings.webSearch, enabled: !settings.webSearch.enabled } })}
                className={cn("grid size-7 place-items-center rounded-lg transition-colors", settings.webSearch.enabled ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg")}
                aria-label="Toggle web research"
              >
                <Globe className="size-3.5" />
              </button>
            </Tip>
            <Tip content={settings.prompt.autoEnhance ? "Enhance the brief · auto on" : "Enhance the brief (local, no tokens)"}>
              <button
                onClick={enhance}
                disabled={!prompt.trim() || running}
                className={cn(
                  "grid size-7 place-items-center rounded-lg transition-colors disabled:opacity-30",
                  settings.prompt.autoEnhance ? "bg-white/[0.09] text-fg" : "text-fg-4 hover:bg-white/[0.06] hover:text-fg",
                )}
                aria-label="Enhance prompt"
              >
                <Wand2 className="size-3.5" />
              </button>
            </Tip>
            <div className="flex-1" />
            <AnimatePresence mode="popLayout" initial={false}>
              {running ? (
                <motion.div key="stop" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={bouncy}>
                  <Button size="sm" variant="danger" icon={<Square className="size-3 fill-current" />} onClick={() => void cancelGeneration(doc)}>
                    Stop
                  </Button>
                </motion.div>
              ) : (
                <motion.div key="send" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={bouncy}>
                  <Tip content={mode === "create" ? "Generate" : "Apply changes"} shortcut="↵">
                    <motion.button
                      whileTap={{ scale: 0.88 }}
                      whileHover={{ scale: prompt.trim() || refs.length || files.length ? 1.06 : 1 }}
                      transition={spring}
                      onClick={submit}
                      disabled={!prompt.trim() && !refs.length && !files.length}
                      className="grid size-8 place-items-center rounded-md bg-fg text-bg transition-colors hover:bg-white disabled:opacity-25"
                      aria-label="Send"
                    >
                      <motion.span animate={{ y: prompt.trim() || refs.length || files.length ? 0 : 1 }} className="grid place-items-center">
                        <ArrowUp className="size-4" />
                      </motion.span>
                    </motion.button>
                  </Tip>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <ModelPicker side="top" variant="ghost" />
          <Tip content={estimate.advice.join(" ")}>
            <span className={cn("shrink-0 cursor-default font-mono text-[10px] tabular-nums", (estimate.shareOfDaily ?? 0) > 0.5 ? "text-warn" : "text-fg-4")}>
              ≈{estimate.total >= 1000 ? `${(estimate.total / 1000).toFixed(1)}k` : estimate.total} tok
              {estimate.cost > 0.0001 ? ` · $${estimate.cost.toFixed(3)}` : ""}
              {estimate.shareOfDaily !== null ? ` · ${Math.min(999, Math.round(estimate.shareOfDaily * 100))}%` : ""}
            </span>
          </Tip>
          <span className="shrink-0 text-[10.5px] text-fg-4"><span className="text-fg-3">@</span> studios · {modKey}+K</span>
        </div>
      </div>

      <AnimatePresence>
        {lightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[80] grid place-items-center bg-black/80 p-10 backdrop-blur-sm"
          >
            <motion.img initial={{ scale: 0.9, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0 }} transition={softSpring} src={lightbox} className="max-h-full max-w-full rounded-xl shadow-2xl" alt="render" />
            <button className="absolute right-5 top-14 grid size-9 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20" aria-label="Close">
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
