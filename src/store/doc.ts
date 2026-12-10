import { create } from "zustand";
import type { AnimationClip, MeshSkin, ModelMesh, Part, Project, Vec3 } from "../core/types";
import { VoxelGrid, packKey, unpackKey } from "../core/grid";
import { createPart, deserializeProject, findPart, serializeProject, uid, voxelCount } from "../core/project";
import { emptyContext, remember } from "../core/context";

export type ProviderId = "claude" | "codex" | "opencode" | "api";

export type ActivityItem =
  | { id: string; at: number; kind: "user"; text: string }
  | { id: string; at: number; kind: "assistant"; text: string }
  | { id: string; at: number; kind: "thought"; text: string }
  | {
      id: string;
      at: number;
      kind: "tool";
      tool: string;
      title: string;
      summary: string;
      args?: unknown;
      status: "running" | "ok" | "error";
      result?: string;
      image?: string;
      durationMs?: number;
      source: "mcp" | "api" | "user" | "agent";
    }
  | { id: string; at: number; kind: "phase"; phase: string; text: string; progress?: number }
  | { id: string; at: number; kind: "system"; level: "info" | "warn" | "error"; text: string }
  | { id: string; at: number; kind: "result"; ok: boolean; text: string; costUsd?: number; durationMs?: number; turns?: number }
  | {
      id: string;
      at: number;
      kind: "questions";
      intro?: string;
      questions: Question[];
      status: "pending" | "answered" | "skipped" | "expired";
      answers?: Record<string, unknown>;
    };

/** A clarifying question asked by the agent with ask_user. */
export interface Question {
  id: string;
  question: string;
  type: "single" | "multi" | "text" | "scale" | "boolean";
  options?: string[];
  allowOther?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
}

export interface QuestionsResult {
  skipped: boolean;
  answers: Record<string, unknown>;
}

/** Resolvers of questionnaires waiting for the user (never serialized). */
const questionWaiters = new Map<string, (r: QuestionsResult) => void>();

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ActivityInput = DistOmit<ActivityItem, "id" | "at"> & { id?: string };

export interface GenState {
  status: "idle" | "running" | "done" | "error" | "cancelled";
  provider?: ProviderId;
  /** human label of the agent/model, e.g. "Claude Code" or "OpenRouter · gpt-5" */
  label?: string;
  runId?: string;
  startedAt?: number;
  endedAt?: number;
  phase?: string;
  progress?: number;
  message?: string;
  toolCalls: number;
  /** Live token counter for this run (input + output, as reported by the agent). */
  tokensIn?: number;
  tokensOut?: number;
  checkpoint?: number;
  costUsd?: number;
  /** Skills read during this run (read_skill), for the structured run summary */
  skillsRead?: string[];
  /** One-shot guards already fired this run */
  budgetWarned?: boolean;
}

export interface Flash {
  partId: string;
  keys: number[];
  at: number;
  kind: "add" | "remove" | "paint";
}

export interface CameraRequest {
  n: number;
  target?: Vec3;
  view?: string;
  partId?: string;
  frame?: boolean;
}

type VoxelDiff = Map<number, [number | undefined, number | undefined]>;

interface HistoryEntry {
  label: string;
  voxels: Map<string, VoxelDiff>;
  structBefore?: string;
  structAfter?: string;
}

interface Tx {
  label: string;
  depth: number;
  voxels: Map<string, VoxelDiff>;
  structBefore?: string;
  flashAdd: Map<string, number[]>;
  flashRemove: Map<string, number[]>;
}

const MAX_HISTORY = 200;
const FLASH_CAP = 3000;

export class ProjectDoc {
  project: Project;
  activePartId: string | null;
  activity: ActivityItem[] = [];
  gen: GenState = { status: "idle", toolCalls: 0 };
  playback = { clipId: null as string | null, playing: false, time: 0 };
  /** Soundz and Visualz selection and transport, kept for the session */
  fx = { soundId: null as string | null, effectId: null as string | null, layer: 0, playing: true, time: 0 };
  selectedKey: { clipId: string; partId: string; time: number } | null = null;
  flashes: Flash[] = [];
  camera: CameraRequest = { n: 0 };
  rememberContext = true;
  /** Chat thread currently shown in the AI panel (persisted in the history). */
  conversationId: string = uid("conv_");
  conversationCreatedAt = Date.now();
  conversationDirty = false;
  /** Named snapshots the AI (or the user) can come back to; kept for the session. */
  checkpoints: { name: string; at: number; voxels: number; data: string }[] = [];
  /** Previous skins kept for undo */
  private skinStore = new Map<string, MeshSkin>();
  undoStack: HistoryEntry[] = [];
  redoStack: HistoryEntry[] = [];
  rev = 0;
  dirty = false;
  thumbRev = -1;
  thumbnail?: string;
  private tx: Tx | null = null;

  constructor(project: Project, thumbnail?: string) {
    this.project = project;
    this.activePartId = project.parts[0]?.id ?? null;
    this.thumbnail = thumbnail;
  }

  get id() {
    return this.project.meta.id;
  }

  get context() {
    return this.project.agentContext ??= emptyContext();
  }

  get sessions() {
    return this.context.sessions;
  }

  /** Re-render subscribers. */
  touch(markDirty = true) {
    this.rev++;
    if (markDirty) {
      this.dirty = true;
      this.project.meta.updatedAt = Date.now();
    }
    notify(this.id);
  }

  // ---------------------------------------------------------------- transactions
  begin(label: string) {
    if (this.tx) {
      this.tx.depth++;
      return;
    }
    this.tx = { label, depth: 1, voxels: new Map(), flashAdd: new Map(), flashRemove: new Map() };
  }

  commit() {
    const tx = this.tx;
    if (!tx) return;
    tx.depth--;
    if (tx.depth > 0) return;
    this.tx = null;
    const hasVoxels = [...tx.voxels.values()].some((m) => m.size > 0);
    const structAfter = tx.structBefore ? this.snapshotStruct() : undefined;
    const structChanged = tx.structBefore !== undefined && structAfter !== tx.structBefore;
    if (hasVoxels || structChanged) {
      this.undoStack.push({ label: tx.label, voxels: tx.voxels, structBefore: structChanged ? tx.structBefore : undefined, structAfter: structChanged ? structAfter : undefined });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
    }
    const now = performance.now();
    for (const [partId, keys] of tx.flashAdd) this.flashes.push({ partId, keys, at: now, kind: "add" });
    for (const [partId, keys] of tx.flashRemove) this.flashes.push({ partId, keys, at: now, kind: "remove" });
    if (this.flashes.length > 24) this.flashes.splice(0, this.flashes.length - 24);
    this.touch();
  }

  /** Restore both structure and voxel edits when a tool fails partway through. */
  rollback() {
    const tx = this.tx;
    if (!tx) return;
    this.tx = null;
    if (tx.structBefore) this.restoreStruct(tx.structBefore);
    this.applyVoxels({ label: tx.label, voxels: tx.voxels }, 0);
    this.touch(false);
  }

  /** Run fn inside a transaction (one undo step). */
  transact<T>(label: string, fn: () => T): T {
    this.begin(label);
    try {
      return fn();
    } finally {
      this.commit();
    }
  }

  /** Call before any structural change (parts list, pivots, names, animations, palette, meta). */
  markStruct() {
    if (this.tx && this.tx.structBefore === undefined) this.tx.structBefore = this.snapshotStruct();
  }

  setVoxel(part: Part, x: number, y: number, z: number, v: number | undefined): boolean {
    const k = packKey(x, y, z);
    const before = part.grid.map.get(k);
    if (before === v) return false;
    if (v === undefined) part.grid.map.delete(k);
    else part.grid.map.set(k, v);
    part.rev++;
    if (this.tx) {
      let diff = this.tx.voxels.get(part.id);
      if (!diff) {
        diff = new Map();
        this.tx.voxels.set(part.id, diff);
      }
      const prev = diff.get(k);
      diff.set(k, [prev ? prev[0] : before, v]);
      const fl = before === undefined ? this.tx.flashAdd : v === undefined ? this.tx.flashRemove : null;
      if (fl) {
        let arr = fl.get(part.id);
        if (!arr) fl.set(part.id, (arr = []));
        if (arr.length < FLASH_CAP) arr.push(k);
      }
    }
    return true;
  }

  snapshotStruct(): string {
    const p = this.project;
    return JSON.stringify({
      parts: p.parts.map((pt) => ({ id: pt.id, name: pt.name, parentId: pt.parentId, pivot: pt.pivot, tail: pt.tail, visible: pt.visible, locked: pt.locked, shapes: pt.shapes })),
      animations: p.animations,
      palette: p.palette,
      settings: p.settings,
      meta: { name: p.meta.name, description: p.meta.description, tags: p.meta.tags },
      sounds: p.sounds,
      effects: p.effects,
      // geometry stays out of undo snapshots; skins are immutable and restored by id
      skins: p.model?.meshes.map((m) => m.skin?.id ?? null),
    });
  }

  /** Attach a new skin to a mesh; undo restores previous skins by id. */
  setSkin(mesh: ModelMesh, skin: MeshSkin | undefined) {
    this.markStruct();
    if (mesh.skin) this.skinStore.set(mesh.skin.id, mesh.skin);
    if (skin) this.skinStore.set(skin.id, skin);
    mesh.skin = skin;
    if (this.project.model) this.project.model.rev++;
  }

  private restoreStruct(json: string) {
    const s = JSON.parse(json);
    const existing = new Map(this.project.parts.map((p) => [p.id, p] as const));
    this.project.parts = s.parts.map((m: any) => {
      const ex = existing.get(m.id);
      const part: Part = ex ?? { ...createPart(m.name), id: m.id, grid: new VoxelGrid() };
      part.name = m.name;
      part.parentId = m.parentId;
      part.pivot = m.pivot;
      part.tail = m.tail;
      part.visible = m.visible;
      part.locked = m.locked;
      part.shapes = m.shapes;
      part.rev++;
      return part;
    });
    this.project.animations = s.animations;
    this.project.palette = s.palette;
    this.project.settings = s.settings;
    this.project.sounds = s.sounds;
    this.project.effects = s.effects;
    if (this.project.model && Array.isArray(s.skins)) {
      this.project.model.meshes.forEach((m, i) => {
        m.skin = s.skins[i] ? this.skinStore.get(s.skins[i]) : undefined;
      });
      this.project.model.rev++;
    }
    Object.assign(this.project.meta, s.meta);
    if (this.activePartId && !this.project.parts.some((p) => p.id === this.activePartId)) this.activePartId = this.project.parts[0]?.id ?? null;
    if (this.playback.clipId && !this.project.animations.some((a) => a.id === this.playback.clipId)) this.playback.clipId = null;
  }

  private applyVoxels(entry: HistoryEntry, which: 0 | 1) {
    for (const [partId, diff] of entry.voxels) {
      const part = this.project.parts.find((p) => p.id === partId);
      if (!part) continue;
      for (const [k, pair] of diff) {
        const v = pair[which];
        if (v === undefined) part.grid.map.delete(k);
        else part.grid.map.set(k, v);
      }
      part.rev++;
    }
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  undo(steps = 1) {
    let done = 0;
    for (let i = 0; i < steps; i++) {
      const e = this.undoStack.pop();
      if (!e) break;
      if (e.structBefore) this.restoreStruct(e.structBefore);
      this.applyVoxels(e, 0);
      this.redoStack.push(e);
      done++;
    }
    if (done) this.touch();
    return done;
  }

  redo(steps = 1) {
    let done = 0;
    for (let i = 0; i < steps; i++) {
      const e = this.redoStack.pop();
      if (!e) break;
      if (e.structAfter) this.restoreStruct(e.structAfter);
      this.applyVoxels(e, 1);
      this.undoStack.push(e);
      done++;
    }
    if (done) this.touch();
    return done;
  }

  /** Undo everything back to a history length (used to revert an AI generation). */
  revertTo(length: number) {
    const n = this.undoStack.length - length;
    if (n > 0) this.undo(n);
  }

  // ---------------------------------------------------------------- helpers
  part(ref: string | null | undefined) {
    return findPart(this.project, ref);
  }

  get activePart(): Part | undefined {
    return this.project.parts.find((p) => p.id === this.activePartId) ?? this.project.parts[0];
  }

  addPart(name: string, parentId: string | null = null, pivot: Vec3 = [0, 0, 0]): Part {
    this.markStruct();
    const p = createPart(name, parentId, pivot);
    this.project.parts.push(p);
    return p;
  }

  removePart(part: Part, keepChildren = true) {
    this.markStruct();
    for (const [k] of [...part.grid.map]) {
      const [x, y, z] = unpackKey(k);
      this.setVoxel(part, x, y, z, undefined);
    }
    for (const c of this.project.parts.filter((p) => p.parentId === part.id)) {
      if (keepChildren) c.parentId = part.parentId;
      else this.removePart(c, false);
    }
    this.project.parts = this.project.parts.filter((p) => p.id !== part.id);
    for (const clip of this.project.animations) delete clip.tracks[part.id];
    if (this.activePartId === part.id) this.activePartId = this.project.parts[0]?.id ?? null;
  }

  clip(ref: string | null | undefined): AnimationClip | undefined {
    if (!ref) return undefined;
    const low = ref.toLowerCase();
    return this.project.animations.find((a) => a.id === ref) ?? this.project.animations.find((a) => a.name.toLowerCase() === low);
  }

  log(item: ActivityInput) {
    const full = { id: item.id ?? uid("act_"), at: Date.now(), ...item } as ActivityItem;
    this.activity.push(full);
    this.conversationDirty = true;
    if (this.rememberContext && (item.kind === "user" || item.kind === "assistant" || (item.kind === "result" && item.ok))) {
      remember(this.context, item.kind === "user" ? "user" : "assistant", item.text, full.at);
      this.dirty = true;
    }
    if (this.activity.length > 600) this.activity.splice(0, this.activity.length - 600);
    this.touch(false);
    return full;
  }

  updateActivity(id: string, patch: Partial<ActivityItem>) {
    const i = this.activity.findIndex((a) => a.id === id);
    if (i >= 0) {
      this.activity[i] = { ...this.activity[i], ...patch } as ActivityItem;
      this.conversationDirty = true;
    }
    this.touch(false);
  }

  /**
   * Rewind the conversation to a message: drops that message and everything after it from
   * the thread AND from the saved agent context, WITHOUT reverting voxels, undo history or
   * anything already sent to Studio. The model built so far is untouched — only the chat
   * is rewound. Returns how many messages were removed.
   */
  rewindTo(activityId: string): number {
    const i = this.activity.findIndex((a) => a.id === activityId);
    if (i < 0) return 0;
    const removed = this.activity.slice(i);
    const cutoff = removed[0]?.at ?? 0;
    this.cancelQuestions();
    this.activity = this.activity.slice(0, i);
    const ctx = this.context;
    ctx.entries = ctx.entries.filter((e) => e.at < cutoff);
    ctx.updatedAt = Date.now();
    this.conversationDirty = true;
    this.touch(false);
    return removed.length;
  }

  /** Start a fresh chat thread on this asset (the previous one stays in the history). */
  newConversation() {
    this.cancelQuestions();
    this.activity = [];
    this.conversationId = uid("conv_");
    this.conversationCreatedAt = Date.now();
    this.conversationDirty = false;
    this.touch(false);
  }

  /** Show a saved thread; questionnaires that were never answered can no longer be answered. */
  loadConversation(id: string, items: ActivityItem[], createdAt: number) {
    this.cancelQuestions();
    this.conversationId = id;
    this.conversationCreatedAt = createdAt;
    this.activity = items.map((a) => (a.kind === "questions" && a.status === "pending" ? { ...a, status: "expired" as const } : a));
    this.conversationDirty = false;
    this.touch(false);
  }

  /** Shows a questionnaire in the AI panel and resolves with the user's answers. */
  askUser(intro: string | undefined, questions: Question[]): Promise<QuestionsResult> {
    const item = this.log({ kind: "questions", intro, questions, status: "pending" });
    if (this.gen.status === "running") {
      this.gen.phase = "discovery";
      this.gen.message = "Waiting for your answers…";
    }
    this.touch(false);
    return new Promise((resolve) => questionWaiters.set(item.id, resolve));
  }

  answerQuestions(itemId: string, answers: Record<string, unknown> | null) {
    const resolve = questionWaiters.get(itemId);
    questionWaiters.delete(itemId);
    this.updateActivity(itemId, answers ? { status: "answered", answers } : { status: "skipped" });
    if (this.gen.status === "running") this.gen.message = answers ? "Answers received — planning the build" : "Questions skipped — using best judgment";
    resolve?.({ skipped: !answers, answers: answers ?? {} });
  }

  /** Release questionnaires still waiting (run cancelled, thread switched). */
  cancelQuestions() {
    for (const a of this.activity) if (a.kind === "questions" && a.status === "pending" && questionWaiters.has(a.id)) this.answerQuestions(a.id, null);
  }

  saveCheckpoint(name: string) {
    const data = JSON.stringify(serializeProject(this.project));
    const cp = { name, at: Date.now(), voxels: voxelCount(this.project), data };
    this.checkpoints = [...this.checkpoints.filter((c) => c.name !== name), cp].slice(-10);
    return cp;
  }

  /** Bring the asset back to a checkpoint. Run inside a transaction: it is one undoable step. */
  restoreCheckpoint(name: string) {
    const cp = this.checkpoints.find((c) => c.name === name) ?? this.checkpoints.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!cp) throw new Error(`No checkpoint "${name}". Available: ${this.checkpoints.map((c) => c.name).join(", ") || "none"}`);
    const snap = deserializeProject(JSON.parse(cp.data));
    this.markStruct();
    const target = new Map(snap.parts.map((p) => [p.id, p] as const));
    for (const part of this.project.parts) {
      const keep = target.get(part.id)?.grid.map;
      for (const [k] of [...part.grid.map]) {
        if (keep?.has(k)) continue;
        const [x, y, z] = unpackKey(k);
        this.setVoxel(part, x, y, z, undefined);
      }
    }
    const existing = new Map(this.project.parts.map((p) => [p.id, p] as const));
    this.project.parts = snap.parts.map((sp) => {
      const part: Part = existing.get(sp.id) ?? { ...createPart(sp.name), id: sp.id, grid: new VoxelGrid() };
      part.name = sp.name;
      part.parentId = sp.parentId;
      part.pivot = [...sp.pivot] as Vec3;
      part.tail = sp.tail;
      part.visible = sp.visible;
      part.locked = sp.locked;
      part.shapes = sp.shapes;
      for (const [k, v] of sp.grid.map) {
        const [x, y, z] = unpackKey(k);
        this.setVoxel(part, x, y, z, v);
      }
      part.rev++;
      return part;
    });
    this.project.animations = snap.animations;
    this.project.palette = snap.palette;
    this.project.settings = snap.settings;
    this.project.sounds = snap.sounds;
    this.project.effects = snap.effects;
    if (snap.model) {
      for (const m of this.project.model?.meshes ?? []) if (m.skin) this.skinStore.set(m.skin.id, m.skin);
      this.project.model = snap.model;
      this.project.model.rev++;
    }
    Object.assign(this.project.meta, { name: snap.meta.name, description: snap.meta.description, tags: snap.meta.tags });
    if (!this.project.parts.some((p) => p.id === this.activePartId)) this.activePartId = this.project.parts[0]?.id ?? null;
    if (this.playback.clipId && !this.project.animations.some((a) => a.id === this.playback.clipId)) this.playback.clipId = null;
    return cp;
  }

  requestCamera(req: Omit<CameraRequest, "n">) {
    this.camera = { ...req, n: this.camera.n + 1 };
    this.touch(false);
  }
}

// ------------------------------------------------------------------ global registry
interface DocsState {
  docs: Record<string, ProjectDoc>;
  ticks: Record<string, number>;
}

export const useDocs = create<DocsState>(() => ({ docs: {}, ticks: {} }));

let pending = new Set<string>();
let scheduled = false;
export function notify(id: string) {
  pending.add(id);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const ids = pending;
    pending = new Set();
    useDocs.setState((s) => {
      const ticks = { ...s.ticks };
      for (const i of ids) ticks[i] = (ticks[i] ?? 0) + 1;
      return { ticks };
    });
  });
}

export function registerDoc(doc: ProjectDoc) {
  useDocs.setState((s) => ({ docs: { ...s.docs, [doc.id]: doc }, ticks: { ...s.ticks, [doc.id]: 0 } }));
}

export function unregisterDoc(id: string) {
  useDocs.setState((s) => {
    const docs = { ...s.docs };
    delete docs[id];
    return { docs };
  });
}

export const getDoc = (id: string | null | undefined) => (id ? useDocs.getState().docs[id] : undefined);

/** Subscribe to a doc and re-render whenever it changes. */
export function useDoc(id: string | null | undefined): ProjectDoc | undefined {
  useDocs((s) => (id ? s.ticks[id] : 0));
  return useDocs((s) => (id ? s.docs[id] : undefined));
}
