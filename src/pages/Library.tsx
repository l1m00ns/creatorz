import { useMemo, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { AudioWaveform, Box, Copy, Flame, FolderOpen, MoreHorizontal, Plus, Search, Trash2, Upload, Film, Layers } from "lucide-react";
import { useApp } from "../store/app";
import { ipc, isTauri } from "../lib/ipc";
import { Button, Empty, Input, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Modal, Segmented } from "../components/ui";
import { fmtInt, timeAgo } from "../lib/utils";

export function Library() {
  const library = useApp((s) => s.library);
  const openProject = useApp((s) => s.openProject);
  const deleteProject = useApp((s) => s.deleteProject);
  const duplicateProject = useApp((s) => s.duplicateProject);
  const importProjectJson = useApp((s) => s.importProjectJson);
  const newProject = useApp((s) => s.newProject);
  const newModel = useApp((s) => s.newModel);
  const paths = useApp((s) => s.paths);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "size">("recent");
  const [confirm, setConfirm] = useState<string | null>(null);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const l = library.filter((p) => !ql || p.name.toLowerCase().includes(ql) || p.description?.toLowerCase().includes(ql));
    if (sort === "name") l.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "size") l.sort((a, b) => b.voxels - a.voxels);
    else l.sort((a, b) => b.updatedAt - a.updatedAt);
    return l;
  }, [library, q, sort]);

  const importFile = async () => {
    try {
      if (isTauri) {
        const path = await openDialog({ multiple: false, filters: [{ name: "Creatorz project", extensions: ["crz", "creatorz", "json"] }] });
        if (!path || Array.isArray(path)) return;
        const b64 = await ipc.readFileBase64(path);
        const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        await importProjectJson(json);
      } else {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".crz,.creatorz,.json";
        input.onchange = async () => {
          const f = input.files?.[0];
          if (f) await importProjectJson(await f.text());
        };
        input.click();
      }
      toast.success("Project imported");
    } catch (e) {
      toast.error("Import failed", { description: String(e) });
    }
  };

  // Models of one multi-model project: the first one owns the collection id.
  const collections = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of library) {
      const id = p.collectionId ?? p.id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [library]);

  const target = library.find((p) => p.id === confirm);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1320px] flex-col gap-7 px-10 pb-20 pt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-fg">Library</h1>
            <p className="text-[12.5px] text-fg-3">{library.length} assets</p>
          </div>
          <div className="flex items-center gap-2">
            {isTauri && paths && (
              <Button variant="ghost" icon={<FolderOpen className="size-3.5" />} onClick={() => void ipc.openPath(paths.projects)}>
                Folder
              </Button>
            )}
            <Button variant="secondary" icon={<Upload className="size-3.5" />} onClick={() => void importFile()}>
              Import
            </Button>
            <Button variant="white" icon={<Plus className="size-4" />} onClick={() => newProject()}>
              New asset
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="pl-8" />
          </div>
          <Segmented
            value={sort}
            onChange={setSort}
            options={[
              { value: "recent", label: "Recent" },
              { value: "name", label: "Name" },
              { value: "size", label: "Size" },
            ]}
          />
        </div>
        {list.length === 0 ? (
          <Empty icon={<Box className="size-5" />} title={library.length ? "No match" : "No assets yet"} action={!library.length && <Button variant="white" onClick={() => newProject()}>New asset</Button>}>
            {library.length ? "Try another search." : "Assets are saved here as you work."}
          </Empty>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
            {list.map((p) => (
              <div
                key={p.id}
                className="group relative flex flex-col overflow-hidden rounded-lg border border-line transition-colors hover:border-line-3"
              >
                <button onClick={() => void openProject(p.id)} className="relative aspect-[4/3] bg-[#101012]">
                  {p.thumbnail ? (
                    <img src={p.thumbnail} alt="" className="absolute inset-0 size-full object-contain p-3" />
                  ) : (
                    <Box className="absolute inset-0 m-auto size-10 text-fg-4" />
                  )}
                </button>
                <div className="flex items-start gap-2 px-3.5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold text-fg">{p.name}</span>
                      {(collections.get(p.id) ?? 0) > 1 && (
                        <span className="shrink-0 rounded bg-accent/12 px-1.5 py-px text-[9.5px] font-medium text-accent">{collections.get(p.id)} models</span>
                      )}
                      {p.collectionId && (
                        <span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-px text-[9.5px] text-fg-4">model</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2.5 text-[11px] text-fg-4">
                      <span>{timeAgo(p.updatedAt)}</span>
                      <span className="flex items-center gap-1">
                        <Layers className="size-3" />
                        {p.parts}
                      </span>
                      {p.animations > 0 && (
                        <span className="flex items-center gap-1">
                          <Film className="size-3" />
                          {p.animations}
                        </span>
                      )}
                      {(p.sounds ?? 0) > 0 && (
                        <span className="flex items-center gap-1">
                          <AudioWaveform className="size-3" />
                          {p.sounds}
                        </span>
                      )}
                      {(p.effects ?? 0) > 0 && (
                        <span className="flex items-center gap-1">
                          <Flame className="size-3" />
                          {p.effects}
                        </span>
                      )}
                      <span className="font-mono">{p.triangles ? `${fmtInt(p.triangles)} tris` : p.voxels ? fmtInt(p.voxels) : p.shapes ? `${fmtInt(p.shapes)} shapes` : ""}</span>
                    </div>
                  </div>
                  <Menu>
                    <MenuTrigger asChild>
                      <button className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-white/[0.07] hover:text-fg">
                        <MoreHorizontal className="size-4" />
                      </button>
                    </MenuTrigger>
                    <MenuContent align="end">
                      <MenuItem icon={<Box className="size-3.5" />} onSelect={() => void openProject(p.id)}>
                        Open
                      </MenuItem>
                      <MenuItem icon={<Copy className="size-3.5" />} onSelect={() => void duplicateProject(p.id).then(() => toast.success("Duplicated"))}>
                        Duplicate
                      </MenuItem>
                      {!p.collectionId && (
                        <MenuItem icon={<Layers className="size-3.5" />} onSelect={() => void openProject(p.id).then((d) => d && newModel(d))}>
                          New model in this project
                        </MenuItem>
                      )}
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 className="size-3.5" />} danger onSelect={() => setConfirm(p.id)}>
                        Delete
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Modal
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete asset?"
        description={target ? `“${target.name}” will be permanently deleted from your library.` : ""}
        icon={<Trash2 className="size-4" />}
        className="w-[440px]"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm) void deleteProject(confirm).then(() => toast.success("Deleted"));
                setConfirm(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <div className="text-[12.5px] text-fg-3">This cannot be undone. Exported files are not affected.</div>
      </Modal>
    </div>
  );
}
