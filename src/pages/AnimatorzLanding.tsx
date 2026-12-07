import { useRef, useState } from "react";
import { Bone, Box, FileUp, Search } from "lucide-react";
import { useApp } from "../store/app";
import { IMPORT_ACCEPT, IMPORT_EXTENSIONS } from "../engine/importModel";
import { timeAgo, cn, fmtInt } from "../lib/utils";
import { Button, Input } from "../components/ui";

/** Starting point of Animatorz: pick something to animate, from the library or from a file. */
export function AnimatorzLanding() {
  const library = useApp((s) => s.library);
  const openProject = useApp((s) => s.openProject);
  const importModel = useApp((s) => s.importModel);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [q, setQ] = useState("");
  const list = library.filter((p) => (p.voxels > 0 || (p.shapes ?? 0) > 0 || (p.triangles ?? 0) > 0) && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase())));

  const open = async (id: string) => {
    const doc = await openProject(id);
    if (!doc) return;
    doc.project.settings.studio = "animatorz";
    doc.dirty = true;
    doc.touch(false);
  };
  const take = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void importModel(f);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1080px] flex-col gap-8 px-10 pb-16 pt-10">
        <header>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-fg">Animatorz</h1>
          <p className="mt-1 max-w-[560px] text-[13px] leading-relaxed text-fg-3">Bring in a model. If it has no skeleton, the AI fits one and binds the mesh, then animates it to your brief.</p>
        </header>

        <input ref={input} type="file" accept={IMPORT_ACCEPT} className="hidden" onChange={(e) => (take(e.target.files), (e.target.value = ""))} />
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            take(e.dataTransfer.files);
          }}
          className={cn("flex items-center gap-5 rounded-lg border border-dashed px-6 py-7 transition-colors", over ? "border-accent bg-accent/[0.05]" : "border-line-3")}
        >
          <FileUp className="size-5 shrink-0 text-fg-3" />
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium text-fg">Drop a 3D file here</div>
            <div className="mt-0.5 font-mono text-[11px] text-fg-4">{IMPORT_EXTENSIONS.map((e) => e.toUpperCase()).join("  ")}</div>
          </div>
          <Button variant="secondary" onClick={() => input.current?.click()}>
            Choose a file
          </Button>
        </div>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[13px] font-medium text-fg">From your library</h2>
            {library.length > 6 && (
              <div className="relative w-[220px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-7 pl-8 text-[12px]" />
              </div>
            )}
          </div>
          {list.length === 0 ? (
            <div className="rounded-lg border border-line px-4 py-5 text-[12.5px] text-fg-3">{library.length ? "Nothing matches." : "Assets you build in Creatorz appear here."}</div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5">
              {list.map((p) => (
                <button key={p.id} onClick={() => void open(p.id)} className="group flex flex-col overflow-hidden rounded-lg border border-line text-left transition-colors hover:border-line-3">
                  <div className="relative aspect-[4/3] bg-[#101012]">{p.thumbnail ? <img src={p.thumbnail} alt="" className="absolute inset-0 size-full object-contain p-2" /> : <Box className="absolute inset-0 m-auto size-6 text-fg-4" />}</div>
                  <div className="flex flex-col gap-0.5 border-t border-line px-2.5 py-2">
                    <span className="truncate text-[12.5px] text-fg">{p.name}</span>
                    <span className="flex items-center gap-2 text-[10.5px] text-fg-4">
                      <span>{timeAgo(p.updatedAt)}</span>
                      {p.parts > 1 && (
                        <span className="flex items-center gap-0.5">
                          <Bone className="size-2.5" />
                          {p.parts}
                        </span>
                      )}
                      {(p.triangles ?? 0) > 0 && <span className="font-mono">{fmtInt(p.triangles!)} tris</span>}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
