import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Folder, FileAudio, FileText, Image as ImageIcon, MessageSquare, NotebookPen, PackageOpen, Play, Plus, Search,
  Sparkles, Trash2, Upload, FolderHeart, Braces, X,
} from "lucide-react";
import { useApp } from "../store/app";
import { useHistory } from "../store/history";
import { ipc, isTauri, type PicturzRecord, type StoredNote, type StoredPack, type VaultSkill } from "../lib/ipc";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Badge, Button, Card, Empty, Input, Modal, PageHeader, Segmented, Textarea } from "../components/ui";
import { cn, fmtBytes, timeAgo } from "../lib/utils";

type Section = "projects" | "chats" | "notes" | "packs" | "picturz" | "vault";

export function MyStuff() {
  const [section, setSection] = useState<Section>("projects");
  const [query, setQuery] = useState("");
  const library = useApp((s) => s.library);
  const refreshLibrary = useApp((s) => s.refreshLibrary);
  const setView = useApp((s) => s.setView);
  const conversations = useHistory((s) => s.list);
  const openConversation = useHistory((s) => s.open);
  const removeConversation = useHistory((s) => s.remove);

  const [notes, setNotes] = useState<StoredNote[]>([]);
  const [packs, setPacks] = useState<StoredPack[]>([]);
  const [picturz, setPicturz] = useState<PicturzRecord[]>([]);
  const [vaultSkills, setVaultSkills] = useState<VaultSkill[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<StoredNote | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  const reload = async () => {
    if (!isTauri) { setLoading(false); return; }
    const [n, p, z, v] = await Promise.all([
      ipc.notesList().catch(() => []),
      ipc.packsList().catch(() => []),
      ipc.picturzList().catch(() => []),
      ipc.vaultSkills().catch(() => []),
    ]);
    setNotes(n); setPacks(p); setPicturz(z); setVaultSkills(v);
    await refreshLibrary().catch(() => undefined);
    setLoading(false);
  };

  useEffect(() => { void reload(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // Picturz thumbnails (data URLs from disk, small previews only).
  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    void (async () => {
      for (const r of picturz.slice(0, 24)) {
        if (thumbs[r.id]) continue;
        try {
          const b64 = await ipc.readFileBase64(r.path);
          if (alive) setThumbs((t) => ({ ...t, [r.id]: `data:image/png;base64,${b64}` }));
        } catch { /* preview unavailable */ }
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picturz]);

  const q = query.trim().toLowerCase();
  const hit = (...fields: (string | undefined)[]) => !q || fields.filter(Boolean).join(" ").toLowerCase().includes(q);

  const filteredProjects = useMemo(() => library.filter((p) => hit(p.name, p.description, p.mode)), [library, q]);
  const filteredChats = useMemo(() => conversations.filter((c) => hit(c.title, c.preview, c.projectName, c.agent)), [conversations, q]);
  const filteredNotes = useMemo(() => notes.filter((n) => hit(n.title, n.body, n.tags.join(" "))), [notes, q]);
  const filteredPacks = useMemo(() => packs.filter((p) => hit(p.name, p.audio.join(" "))), [packs, q]);
  const filteredPicturz = useMemo(() => picturz.filter((r) => hit(r.name, String((r.meta as any)?.prompt ?? ""), String((r.meta as any)?.type ?? ""))), [picturz, q]);
  const filteredVault = useMemo(() => vaultSkills.filter((s) => hit(s.id, s.name, s.description)), [vaultSkills, q]);

  const saveNote = async (note: StoredNote) => {
    const next = notes.some((n) => n.id === note.id) ? notes.map((n) => (n.id === note.id ? note : n)) : [note, ...notes];
    setNotes(next);
    await ipc.notesSave(next).catch((e) => toast.error("Note not saved", { description: String(e) }));
    setEditing(null);
    toast.success("Note saved");
  };

  const deleteNote = async (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    await ipc.notesSave(next).catch(() => undefined);
    toast.success("Note deleted");
  };

  const importPack = async () => {
    if (!isTauri) return toast.error("The desktop app is required");
    const paths = await openDialog({ filters: [{ name: "Audio / asset pack (zip)", extensions: ["zip"] }], multiple: false });
    const zipPath = typeof paths === "string" ? paths : paths?.[0];
    if (!zipPath) return;
    const name = zipPath.split(/[\\/]/).pop()?.replace(/\.zip$/i, "") ?? "pack";
    toast.info("Importing pack…", { description: name });
    try {
      const manifest = await ipc.packImport(name, zipPath);
      await reload();
      toast.success(`Pack “${manifest.name}” imported`, { description: `${manifest.files.toLocaleString()} files · ${fmtBytes(manifest.bytes)} · ${manifest.audio.length} audio files` });
    } catch (e) {
      toast.error("Pack import failed", { description: String(e) });
    }
  };

  const deletePack = async (name: string) => {
    await ipc.packDelete(name).catch(() => undefined);
    await reload();
    toast.success(`Pack “${name}” removed`);
  };

  const playPackAudio = async (pack: string, file: string) => {
    const key = `${pack}/${file}`;
    try {
      if (playingKey === key) {
        sourceRef.current?.stop();
        sourceRef.current = null;
        setPlayingKey(null);
        return;
      }
      sourceRef.current?.stop();
      const path = await ipc.packAudioPath(pack, file);
      const { base64 } = await ipc.readAudioBase64(path);
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      audioCtxRef.current ??= new AudioContext();
      const ctx = audioCtxRef.current;
      const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = () => setPlayingKey(null);
      src.start();
      sourceRef.current = src;
      setPlayingKey(key);
    } catch (e) {
      toast.error("Could not play audio", { description: String(e) });
    }
  };

  const deletePicturz = async (id: string) => {
    await ipc.picturzDelete(id).catch(() => undefined);
    setPicturz((l) => l.filter((r) => r.id !== id));
    toast.success("Image removed from My Stuff");
  };

  const counts = { projects: library.length, chats: conversations.length, notes: notes.length, packs: packs.length, picturz: picturz.length, vault: vaultSkills.length };

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8">
      <PageHeader
        title="My Stuff"
        description="Everything you own in Creatorz — projects, chats, notes, imported packs, Picturz images and installed vault skills. `@mystuff` in chat lets the agent dig here and use it."
        right={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" icon={<Upload className="size-3.5" />} onClick={() => void importPack()}>
              Import pack (.zip)
            </Button>
            <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => setEditing({ id: "", title: "", body: "", tags: [], updatedAt: Date.now() })}>
              New note
            </Button>
          </div>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Segmented<Section>
          value={section}
          onChange={setSection}
          options={[
            { value: "projects", label: "Projects", icon: <Folder className="size-3.5" />, count: counts.projects },
            { value: "chats", label: "Chats", icon: <MessageSquare className="size-3.5" />, count: counts.chats },
            { value: "notes", label: "Notes", icon: <NotebookPen className="size-3.5" />, count: counts.notes },
            { value: "packs", label: "Packs & SFX", icon: <FileAudio className="size-3.5" />, count: counts.packs },
            { value: "picturz", label: "Picturz", icon: <ImageIcon className="size-3.5" />, count: counts.picturz },
            { value: "vault", label: "Vault skills", icon: <Sparkles className="size-3.5" />, count: counts.vault },
          ]}
        />
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-4" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search My Stuff…" className="pl-8" />
        </div>
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="py-16 text-center text-[13px] text-fg-3">Loading your stuff…</div>
        ) : section === "projects" ? (
          filteredProjects.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((p) => (
                <Card key={p.id} className="group p-4">
                  <div className="flex items-start gap-3">
                    {p.thumbnail ? <img src={p.thumbnail} alt="" className="size-11 shrink-0 rounded-lg object-cover" /> : <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-fg-3"><Folder className="size-5" /></div>}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium text-fg">{p.name}</div>
                      <div className="mt-0.5 truncate text-[11.5px] text-fg-4">{p.description || `${p.mode ?? "model"} · updated ${timeAgo(p.updatedAt)}`}</div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge>{p.voxels.toLocaleString()} voxels</Badge>
                        <Badge>{p.parts} parts</Badge>
                        {!!p.animations && <Badge>{p.animations} clips</Badge>}
                        {!!p.sounds && <Badge>{p.sounds} sounds</Badge>}
                        {!!p.effects && <Badge>{p.effects} effects</Badge>}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<FolderHeart className="size-6" />} title="No projects yet" children="Create one from the playground, and it will live here." />
          )
        ) : section === "chats" ? (
          filteredChats.length ? (
            <div className="flex flex-col gap-1.5">
              {filteredChats.map((c) => (
                <Card key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <MessageSquare className="size-4 shrink-0 text-fg-4" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => { void openConversation(c); setView("playground"); }}>
                    <div className="truncate text-[13px] font-medium text-fg">{c.title}</div>
                    <div className="truncate text-[11.5px] text-fg-4">{c.preview} · {timeAgo(c.updatedAt)}</div>
                  </button>
                  <Badge>{c.messages} msg</Badge>
                  <button className="grid size-7 place-items-center rounded-lg text-fg-4 hover:bg-white/[0.06] hover:text-err" title="Delete chat" onClick={() => void removeConversation(c.id)}>
                    <Trash2 className="size-3.5" />
                  </button>
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<MessageSquare className="size-6" />} title="No conversations" children="Chats you saved with projects appear here." />
          )
        ) : section === "notes" ? (
          filteredNotes.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredNotes.map((n) => (
                <Card key={n.id} className="group p-4">
                  <button className="block w-full text-left" onClick={() => setEditing(n)}>
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-fg">{n.title || "Untitled note"}</span>
                      <span className="text-[10.5px] text-fg-4">{timeAgo(n.updatedAt)}</span>
                    </div>
                    <div className="mt-1.5 line-clamp-4 whitespace-pre-wrap text-[12px] leading-relaxed text-fg-3">{n.body}</div>
                    {!!n.tags.length && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {n.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
                      </div>
                    )}
                  </button>
                  <div className="mt-3 flex justify-end">
                    <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => void deleteNote(n.id)}>Delete</Button>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<NotebookPen className="size-6" />} title="No notes yet" children="Write ideas, prompts and references here — @mystuff lets the agent read them back." action={<Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing({ id: "", title: "", body: "", tags: [], updatedAt: Date.now() })}>New note</Button>} />
          )
        ) : section === "packs" ? (
          filteredPacks.length ? (
            <div className="flex flex-col gap-3">
              {filteredPacks.map((p) => (
                <Card key={p.name} className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <PackageOpen className="size-4 text-fg-3" />
                    <span className="text-[13.5px] font-medium text-fg">{p.name}</span>
                    <Badge>{p.files.toLocaleString()} files</Badge>
                    <Badge>{fmtBytes(p.bytes)}</Badge>
                    <Badge>{p.audio.length} audio</Badge>
                    <span className="ml-auto flex items-center gap-1.5">
                      <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => void deletePack(p.name)}>Remove</Button>
                    </span>
                  </div>
                  {p.audio.length > 0 && (
                    <div className="mt-3 flex flex-col gap-1">
                      {p.audio.slice(0, 40).map((f) => {
                        const key = `${p.name}/${f}`;
                        const playing = playingKey === key;
                        return (
                          <div key={f} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px]", playing ? "bg-accent/10 text-fg" : "hover:bg-white/[0.04] text-fg-3")}>
                            <button className="grid size-6 shrink-0 place-items-center rounded-md bg-white/[0.06] text-fg hover:bg-white/[0.1]" title={playing ? "Stop" : "Play"} onClick={() => void playPackAudio(p.name, f)}>
                              {playing ? <X className="size-3" /> : <Play className="size-3" />}
                            </button>
                            <FileAudio className="size-3.5 shrink-0 text-fg-4" />
                            <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{f}</span>
                          </div>
                        );
                      })}
                      {p.audio.length > 40 && <div className="px-2 pt-1 text-[11px] text-fg-4">+{p.audio.length - 40} more files — ask the agent with @mystuff</div>}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          ) : (
            <Empty icon={<PackageOpen className="size-6" />} title="No packs imported" children="Import a .zip of SFX/audio (or any asset pack). Audio plays inline and the agent can pull files from it with @mystuff." action={<Button size="sm" variant="primary" icon={<Upload className="size-3.5" />} onClick={() => void importPack()}>Import a pack</Button>} />
          )
        ) : section === "picturz" ? (
          filteredPicturz.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPicturz.map((r) => {
                const meta = (r.meta ?? {}) as Record<string, unknown>;
                return (
                  <Card key={r.id} className="overflow-hidden">
                    {thumbs[r.id] ? (
                      <img src={thumbs[r.id]} alt={r.name} className="aspect-video w-full object-cover" />
                    ) : (
                      <div className="grid aspect-video place-items-center bg-white/[0.03] text-fg-4"><ImageIcon className="size-6" /></div>
                    )}
                    <div className="p-3">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">{r.name}</span>
                        <Badge>{String(meta.source ?? "code")}</Badge>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-fg-4">
                        {fmtBytes(r.bytes)} · {timeAgo(r.at)}{meta.prompt ? ` · “${String(meta.prompt)}”` : ""}
                      </div>
                      <div className="mt-2 flex justify-end gap-1.5">
                        <Button size="xs" variant="ghost" icon={<Trash2 className="size-3" />} onClick={() => void deletePicturz(r.id)}>Delete</Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Empty icon={<ImageIcon className="size-6" />} title="No Picturz images yet" children="Generate exact images from code (or ForgeGUI) in the Picturz module — they land here." />
          )
        ) : filteredVault.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {filteredVault.map((s) => (
              <Card key={s.id} className="p-4">
                <div className="flex items-center gap-2">
                  <Braces className="size-4 text-fg-3" />
                  <span className="truncate text-[13px] font-medium text-fg">{s.name}</span>
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-fg-4">{s.id}</div>
                <p className="mt-1.5 line-clamp-3 text-[12px] leading-relaxed text-fg-3">{s.description}</p>
              </Card>
            ))}
          </div>
        ) : (
          <Empty icon={<Sparkles className="size-6" />} title="Vault not installed" children="Install the Lih Folt Vault V2 from Skills → Library to unlock its skills and asset pack." />
        )}
      </div>

      <NoteEditor note={editing} onClose={() => setEditing(null)} onSave={saveNote} />
    </div>
  );
}

function NoteEditor({ note, onClose, onSave }: { note: StoredNote | null; onClose: () => void; onSave: (n: StoredNote) => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  useEffect(() => {
    if (note) {
      setTitle(note.title);
      setBody(note.body);
      setTags(note.tags.join(", "));
    }
  }, [note]);
  return (
    <Modal
      open={!!note}
      onOpenChange={(v) => !v && onClose()}
      title={note?.id ? "Edit note" : "New note"}
      description="Notes are searchable by you and readable by the agent with @mystuff."
      icon={<NotebookPen className="size-4" />}
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              onSave({
                id: note?.id || `note_${Date.now().toString(36)}`,
                title: title.trim() || "Untitled note",
                body,
                tags: tags.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean),
                updatedAt: Date.now(),
              })
            }
          >
            Save note
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write it down — ideas, prompts, references…" rows={10} />
        <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags, comma separated (roblox, sfx, idea)" />
      </div>
    </Modal>
  );
}
