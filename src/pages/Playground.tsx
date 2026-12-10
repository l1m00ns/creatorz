import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Maximize2, Minimize2, PanelLeft, PanelRight, Plus } from "lucide-react";
import { useApp } from "../store/app";
import { useDoc, type ProjectDoc } from "../store/doc";
import { useEditor, BRUSH_SIZES } from "../store/editor";
import { Viewport } from "../playground/Viewport";
import { Toolbar, GenerationStatus, StatsBar, RevertChip } from "../playground/Toolbar";
import { LeftPanel } from "../playground/LeftPanel";
import { AnimatorzPanel } from "../playground/AnimatorzPanel";
import { AIPanel } from "../playground/AIPanel";
import { Timeline } from "../playground/Timeline";
import { ExportDialog } from "../playground/ExportDialog";
import { SoundzStudio } from "./SoundzStudio";
import { RobloxStudio } from "./RobloxStudio";
import { EffectTimeline, VisualzPanel } from "./VisualzStudio";
import { StudioSwitch } from "../components/StudioSwitch";
import { ModelSwitcher } from "../components/ModelSwitcher";
import { Button, Empty, IconButton } from "../components/ui";
import { startGeneration } from "../agent/runner";
import { cn } from "../lib/utils";
import { assetEmpty, modeOf, studioOf } from "../core/project";
import { deleteSelected, duplicateSelected } from "../playground/meshEdit";
import { softSpring } from "../lib/motion";

function togglePlayback(doc: ProjectDoc) {
  const pb = doc.playback;
  if (!pb.clipId && doc.project.animations[0]) pb.clipId = doc.project.animations[0].id;
  pb.playing = !pb.playing;
  doc.touch(false);
}

function useShortcuts(doc: ProjectDoc | undefined) {
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const ed = useEditor.getState();
      const studio = studioOf(doc.project);
      const mesh = modeOf(doc.project) !== "pixel";
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z" && !e.shiftKey) {
        e.preventDefault();
        doc.undo();
      } else if (mod && (k === "y" || (k === "z" && e.shiftKey))) {
        e.preventDefault();
        doc.redo();
      } else if (mod && k === "e") {
        e.preventDefault();
        ed.set({ exportOpen: true });
      } else if (studio === "model" && mesh && mod && k === "d") {
        e.preventDefault();
        duplicateSelected(doc);
      } else if (mod) return;
      else if (studio === "soundz" || studio === "roblox") return; // they handle their own keys
      else if (studio === "visualz") {
        if (k === " ") {
          e.preventDefault();
          doc.fx.playing = !doc.fx.playing;
          doc.touch(false);
        } else if (k === "f") doc.requestCamera({ frame: true });
      } else if (studio === "animatorz") {
        if (k === "v" || k === "escape") ed.set({ tool: "orbit" });
        else if (k === "r") ed.set({ tool: "rotate" });
        else if (k === "g") ed.set({ tool: "move" });
        else if (k === "b") ed.set({ showSkeleton: !ed.showSkeleton });
        else if (k === "f" && e.shiftKey) ed.set({ focus: !ed.focus });
        else if (k === "f") doc.requestCamera({ frame: true });
        else if (k === " ") {
          e.preventDefault();
          togglePlayback(doc);
        }
      } else if (k === "escape") ed.set({ tool: "orbit", ...(mesh ? { selectedShape: null } : {}) });
      else if (k === "v") ed.set({ tool: "orbit" });
      else if (mesh) {
        // Low Poly / Normal: Blender-like keys for the shape gizmo
        if (k === "g") ed.set({ tool: "move" });
        else if (k === "r") ed.set({ tool: "rotate" });
        else if (k === "s") ed.set({ tool: "scale" });
        else if (k === "p") ed.set({ tool: "paint" });
        else if (k === "i") ed.set({ tool: "pick" });
        else if (k === "delete" || k === "backspace") deleteSelected(doc);
        else if (k === "f" && e.shiftKey) ed.set({ focus: !ed.focus });
        else if (k === "f") doc.requestCamera({ frame: true });
        else if (k === " ") {
          e.preventDefault();
          togglePlayback(doc);
        }
      } else if (k === "b") ed.set({ tool: "place" });
      else if (k === "e") ed.set({ tool: "erase" });
      else if (k === "p") ed.set({ tool: "paint" });
      else if (k === "i") ed.set({ tool: "pick" });
      else if (k === "r") ed.set({ tool: "box" });
      else if (k === "l") ed.set({ tool: "fill" });
      else if (e.key === "[" || e.key === "]") {
        const sizes = BRUSH_SIZES as readonly number[];
        const i = Math.max(0, sizes.indexOf(ed.brushSize));
        ed.set({ brushSize: sizes[Math.min(sizes.length - 1, Math.max(0, i + (e.key === "]" ? 1 : -1)))] });
      } else if (k === "m") ed.set({ mirrorX: !ed.mirrorX });
      else if (k === "f" && e.shiftKey) ed.set({ focus: !ed.focus });
      else if (k === "f") doc.requestCamera({ frame: true });
      else if (k === "g") ed.set({ showGrid: !ed.showGrid });
      else if (k === " ") {
        e.preventDefault();
        togglePlayback(doc);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc]);
}

const LEFT_WIDTH = 252;

export function Playground() {
  const activeTab = useApp((s) => s.activeTab);
  const newProject = useApp((s) => s.newProject);
  const doc = useDoc(activeTab);
  const leftPanel = useEditor((s) => s.leftPanel);
  const rightPanel = useEditor((s) => s.rightPanel);
  const timelineOpen = useEditor((s) => s.timelineOpen);
  const focus = useEditor((s) => s.focus);
  const aiWidth = useEditor((s) => s.aiWidth);
  const set = useEditor((s) => s.set);
  const timelinePinned = useEditor((s) => s.timelinePinned);
  const resizing = useRef<{ x: number; w: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const pending = useApp((s) => s.pendingPrompt);
  useShortcuts(doc);
  const studio = doc ? studioOf(doc.project) : "model";

  // tools belong to a studio: leaving one puts the cursor back in plain orbit
  useEffect(() => {
    set({ tool: "orbit", selectedShape: null });
  }, [studio, activeTab, set]);

  // prompt handed over from Home: start the generation as soon as the new tab is mounted
  useEffect(() => {
    if (!doc || !pending || pending.docId !== doc.id) return;
    useApp.setState({ pendingPrompt: null });
    const g = useApp.getState().settings.generation;
    void startGeneration(doc, { prompt: pending.prompt, mode: "create", agent: pending.agent, size: g.size, animate: g.animate, review: g.autoReview, askQuestions: pending.askQuestions ?? g.askQuestions }).catch(() => undefined);
  }, [doc, pending]);

  if (!doc)
    return (
      <div className="grid h-full place-items-center">
        <Empty
          title="No asset open"
          action={
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => newProject()}>
              New asset
            </Button>
          }
        >
          Create a new asset or open one from your library.
        </Empty>
      </div>
    );

  const empty = assetEmpty(doc.project) && doc.gen.status !== "running";
  const showLeft = leftPanel && !focus;
  const showRight = rightPanel && !focus;
  const hasClips = doc.project.animations.length > 0;
  const fullTimeline = studio === "animatorz" ? !focus : timelineOpen && !focus && (hasClips || timelinePinned);

  const startResize = (e: React.PointerEvent) => {
    resizing.current = { x: e.clientX, w: aiWidth };
    setDragging(true);
    const move = (ev: PointerEvent) => {
      if (!resizing.current) return;
      set({ aiWidth: Math.round(Math.min(620, Math.max(320, resizing.current.w + resizing.current.x - ev.clientX))) });
    };
    const up = () => {
      resizing.current = null;
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      try {
        localStorage.setItem("creatorz.aiWidth", String(useEditor.getState().aiWidth));
      } catch {
        /* ignore */
      }
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const focusButton = (
    <IconButton size="sm" label={focus ? "Exit focus mode" : "Focus mode"} shortcut="Shift F" onClick={() => set({ focus: !focus })}>
      {focus ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
    </IconButton>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!focus && (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-2">
          {studio !== "soundz" && studio !== "roblox" && (
            <IconButton size="sm" label={leftPanel ? "Hide left panel" : "Show left panel"} onClick={() => set({ leftPanel: !leftPanel })}>
              <PanelLeft className="size-3.5" />
            </IconButton>
          )}
          <StudioSwitch value={studio} />
          <div className="h-4 w-px bg-line-2" />
          <ModelSwitcher doc={doc} />
          <div className="flex-1" />
          {studio !== "soundz" && studio !== "roblox" && focusButton}
          <IconButton size="sm" label={rightPanel ? "Hide AI panel" : "Show AI panel"} onClick={() => set({ rightPanel: !rightPanel })}>
            <PanelRight className="size-3.5" />
          </IconButton>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {studio === "soundz" ? (
          <SoundzStudio doc={doc} />
        ) : studio === "roblox" ? (
          <RobloxStudio doc={doc} />
        ) : (
          <>
            <AnimatePresence initial={false}>
              {showLeft && (
                <motion.aside
                  key="left"
                  initial={{ width: 0 }}
                  animate={{ width: LEFT_WIDTH }}
                  exit={{ width: 0 }}
                  transition={softSpring}
                  className="shrink-0 overflow-hidden border-r border-line bg-[#0e0e10]"
                >
                  <div className="h-full" style={{ width: LEFT_WIDTH }}>
                    {studio === "animatorz" ? <AnimatorzPanel doc={doc} /> : studio === "visualz" ? <VisualzPanel doc={doc} /> : <LeftPanel doc={doc} />}
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <Viewport key={doc.id} doc={doc} />
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-center gap-2 p-3">
                  <div className="flex flex-col items-center gap-2">
                    {studio !== "visualz" && <Toolbar doc={doc} />}
                    {doc.gen.status === "running" && <GenerationStatus doc={doc} />}
                    <RevertChip doc={doc} />
                  </div>
                </div>
                {focus && <div className="glass absolute right-3 top-3 rounded-lg border border-line">{focusButton}</div>}
                {empty && studio === "model" && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center">
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      <div className="text-[14px] font-medium text-fg-2">Empty canvas</div>
                      <div className="max-w-xs text-[12px] leading-relaxed text-fg-4">
                        {modeOf(doc.project) === "pixel" ? (
                          <>
                            Describe the asset in the AI panel, or press <span className="font-mono text-fg-3">B</span> and click the grid to place voxels.
                          </>
                        ) : (
                          <>Describe the asset in the AI panel, or use Add in the toolbar to place shapes.</>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {studio !== "visualz" && (
                  <div className="pointer-events-none absolute bottom-3 left-3">
                    <StatsBar doc={doc} />
                  </div>
                )}
                {studio === "model" && !fullTimeline && !focus && timelineOpen && (
                  <button onClick={() => set({ timelinePinned: true })} className="glass absolute bottom-3 right-20 flex h-7 items-center rounded-lg border border-line px-2.5 text-[11.5px] text-fg-3 transition-colors hover:text-fg">
                    Timeline
                  </button>
                )}
              </div>
              {studio === "visualz" ? !focus && <EffectTimeline doc={doc} /> : fullTimeline && <Timeline doc={doc} />}
            </div>
          </>
        )}
        <AnimatePresence initial={false}>
          {showRight && (
            <motion.aside
              key="ai"
              initial={{ width: 0 }}
              animate={{ width: aiWidth }}
              exit={{ width: 0 }}
              transition={dragging ? { duration: 0 } : softSpring}
              className="relative shrink-0 border-l border-line bg-[#0e0e10]"
            >
              <div onPointerDown={startResize} className="group absolute -left-1 bottom-0 top-0 z-10 w-2 cursor-col-resize" title="Drag to resize">
                <div className={cn("mx-auto h-full w-px transition-colors duration-200 group-hover:bg-line-3", dragging ? "bg-line-3" : "bg-transparent")} />
              </div>
              <div className="h-full overflow-hidden">
                <div className="h-full" style={{ width: aiWidth }}>
                  <AIPanel doc={doc} />
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
      <ExportDialog doc={doc} />
    </div>
  );
}
