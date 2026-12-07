import { create } from "zustand";
import { toast } from "sonner";
import { ipc, type ConversationMeta } from "../lib/ipc";
import { getDoc, useDocs, type ActivityItem, type ProjectDoc } from "./doc";
import { useApp } from "./app";

/** Chat history: every thread of every asset is saved and listed in the sidebar. */

interface SavedConversation {
  version: 1;
  items: ActivityItem[];
}

const MAX_IMAGES = 6;

function titleOf(items: ActivityItem[]) {
  const first = items.find((a) => a.kind === "user");
  const t = first && "text" in first ? first.text.replace(/\s+/g, " ").trim() : "";
  return t ? (t.length > 64 ? t.slice(0, 62) + "…" : t) : "New chat";
}

function previewOf(items: ActivityItem[]) {
  for (let i = items.length - 1; i >= 0; i--) {
    const a = items[i];
    if ((a.kind === "assistant" || a.kind === "result") && a.text.trim()) return a.text.replace(/[#*`>_]/g, "").replace(/\s+/g, " ").slice(0, 140);
  }
  return "";
}

/** Keep only the latest renders inline so threads stay small on disk. */
function compact(items: ActivityItem[]): ActivityItem[] {
  let images = 0;
  const out: ActivityItem[] = [];
  for (let i = items.length - 1; i >= 0; i--) {
    const a = items[i];
    if (a.kind === "tool" && a.image) {
      images++;
      out.push(images > MAX_IMAGES ? { ...a, image: undefined } : a);
    } else out.push(a);
  }
  return out.reverse().slice(-800);
}

interface HistoryState {
  list: ConversationMeta[];
  loaded: boolean;
  refresh: () => Promise<void>;
  save: (doc: ProjectDoc) => Promise<void>;
  open: (meta: ConversationMeta) => Promise<void>;
  newChat: (doc: ProjectDoc) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export const useHistory = create<HistoryState>((set, get) => ({
  list: [],
  loaded: false,

  refresh: async () => {
    const list = await ipc.listConversations().catch(() => [] as ConversationMeta[]);
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    set({ list, loaded: true });
  },

  save: async (doc) => {
    const items = doc.activity;
    if (!items.some((a) => a.kind === "user" || a.kind === "assistant")) {
      doc.conversationDirty = false;
      return;
    }
    doc.conversationDirty = false;
    const meta: ConversationMeta = {
      id: doc.conversationId,
      projectId: doc.id,
      projectName: doc.project.meta.name,
      title: titleOf(items),
      preview: previewOf(items),
      agent: doc.gen.label,
      createdAt: doc.conversationCreatedAt,
      updatedAt: Date.now(),
      messages: items.filter((a) => a.kind === "user" || a.kind === "assistant").length,
      status: doc.gen.status,
    };
    const data: SavedConversation = { version: 1, items: compact(items) };
    try {
      await ipc.saveConversation(meta.id, JSON.stringify(data), meta);
      set({ list: [meta, ...get().list.filter((c) => c.id !== meta.id)] });
    } catch {
      doc.conversationDirty = true;
    }
  },

  open: async (meta) => {
    const app = useApp.getState();
    const doc = getDoc(meta.projectId) ?? (await app.openProject(meta.projectId));
    if (!doc) {
      toast.error("The asset of this conversation no longer exists");
      return;
    }
    app.activateTab(doc.id);
    if (doc.conversationId === meta.id) return;
    if (doc.gen.status === "running") {
      toast.warning("A generation is running in this asset", { description: "Stop it or wait before switching conversations." });
      return;
    }
    if (doc.conversationDirty) await get().save(doc);
    try {
      const raw = JSON.parse(await ipc.loadConversation(meta.id)) as SavedConversation;
      doc.loadConversation(meta.id, Array.isArray(raw.items) ? raw.items : [], meta.createdAt);
    } catch (e) {
      toast.error("Could not open the conversation", { description: String(e) });
    }
  },

  newChat: async (doc) => {
    if (doc.gen.status === "running") {
      toast.warning("Wait for the current generation to finish");
      return;
    }
    if (doc.conversationDirty) await get().save(doc);
    doc.newConversation();
  },

  remove: async (id) => {
    await ipc.deleteConversation(id).catch(() => undefined);
    for (const doc of Object.values(useDocs.getState().docs)) if (doc.conversationId === id && doc.gen.status !== "running") doc.newConversation();
    set({ list: get().list.filter((c) => c.id !== id) });
  },
}));

/** When an asset opens, show its most recent conversation. */
export async function restoreLatestConversation(doc: ProjectDoc) {
  const h = useHistory.getState();
  if (!h.loaded) await h.refresh();
  const latest = useHistory.getState().list.find((c) => c.projectId === doc.id);
  if (!latest || doc.activity.length) return;
  try {
    const raw = JSON.parse(await ipc.loadConversation(latest.id)) as SavedConversation;
    doc.loadConversation(latest.id, Array.isArray(raw.items) ? raw.items : [], latest.createdAt);
  } catch {
    /* missing file: start fresh */
  }
}

let started = false;
export function startHistoryAutosave() {
  if (started) return;
  started = true;
  void useHistory.getState().refresh();
  setInterval(() => {
    for (const doc of Object.values(useDocs.getState().docs)) if (doc.conversationDirty) void useHistory.getState().save(doc);
  }, 2500);
}
