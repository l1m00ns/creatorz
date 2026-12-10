import { ChevronDown, Layers, Plus } from "lucide-react";
import { useApp } from "../store/app";
import { getDoc, useDoc, type ProjectDoc } from "../store/doc";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui";
import { cn } from "../lib/utils";

/**
 * A project can hold several separate models. The first one owns the
 * collection id; every other model points at it. This switcher lists them and
 * creates the next one, so each model keeps its own parts, animations and chat.
 */
export function ModelSwitcher({ doc }: { doc: ProjectDoc }) {
  const live = useDoc(doc.id) ?? doc;
  const library = useApp((s) => s.library);
  const tabs = useApp((s) => s.tabs);
  const openProject = useApp((s) => s.openProject);
  const newModel = useApp((s) => s.newModel);

  const collectionId = live.project.meta.collectionId;
  const title = live.project.meta.collectionName ?? live.project.meta.name;
  const ids = new Set<string>();
  if (collectionId) {
    ids.add(collectionId);
    for (const p of library) if (p.id === collectionId || p.collectionId === collectionId) ids.add(p.id);
    for (const id of tabs) {
      const d = getDoc(id);
      if (d && (d.id === collectionId || d.project.meta.collectionId === collectionId)) ids.add(d.id);
    }
  }
  const models = [...ids]
    .map((id) => {
      const d = getDoc(id);
      const summary = library.find((p) => p.id === id);
      return { id, name: d?.project.meta.name ?? summary?.name ?? id, open: !!d, current: id === live.id };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          className="flex h-7 max-w-[240px] items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium text-fg-2 transition-colors hover:bg-white/[0.06] hover:text-fg"
          aria-label="Models in this project"
          title="Models in this project"
        >
          <Layers className="size-3.5 shrink-0 text-fg-3" />
          <span className="min-w-0 truncate">{title}</span>
          <span className="shrink-0 rounded bg-white/[0.06] px-1 font-mono text-[9.5px] leading-4 text-fg-4">{models.length || 1}</span>
          <ChevronDown className="size-3 shrink-0 text-fg-4" />
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="min-w-[250px]">
        <div className="px-2 pb-1 pt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-fg-4">
          {models.length > 1 ? "Models in this project" : "This project"}
        </div>
        {models.map((m) => (
          <MenuItem
            key={m.id}
            onSelect={() => void openProject(m.id)}
            right={m.current ? <span className="text-[9.5px] font-medium uppercase tracking-wide text-accent">open</span> : undefined}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("size-1.5 shrink-0 rounded-full", m.current ? "bg-accent" : m.open ? "bg-ok/70" : "bg-white/20")} />
              <span className="truncate">{m.name}</span>
            </span>
          </MenuItem>
        ))}
        {models.length === 0 && <div className="px-2 pb-1 text-[11px] text-fg-4">Add a second model to keep variants side by side.</div>}
        <MenuSeparator />
        <MenuItem onSelect={() => newModel(live)} icon={<Plus className="size-3.5 text-accent" />}>
          New model in this project
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
