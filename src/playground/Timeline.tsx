import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AudioWaveform, Diamond, Flame, Pause, Play, Plus, Repeat, SkipBack, Trash2, ChevronDown, Wand2, SlidersHorizontal, X } from "lucide-react";
import type { AnimationClip, ClipEvent, Keyframe } from "../core/types";
import { EASINGS } from "../core/types";
import { evalTrack, sortKeys, makeKey } from "../core/anim";
import { PRESETS } from "../core/presets";
import type { ProjectDoc } from "../store/doc";
import { executeTool } from "../engine/exec";
import { Button, Field, IconButton, Input, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Select, Tip } from "../components/ui";
import { cn } from "../lib/utils";
import { invalidate } from "@react-three/fiber";

/** Moves the playhead and time label straight in the DOM: playback must not re-render the timeline. */
function usePlayheadDom(doc: ProjectDoc, clip: AnimationClip | null, line: React.RefObject<HTMLDivElement | null>, label: React.RefObject<HTMLSpanElement | null>) {
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!clip) return;
      const time = clipTimeOf(clip, doc.playback.time);
      if (time === last) return;
      last = time;
      if (line.current) line.current.style.left = `${(time / clip.duration) * 100}%`;
      if (label.current) label.current.textContent = time.toFixed(2);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [doc, clip, line, label]);
}

function KeyInspector({ doc, clip, partId, time }: { doc: ProjectDoc; clip: AnimationClip; partId: string; time: number }) {
  const keys = clip.tracks[partId] ?? [];
  const key = keys.find((k) => Math.abs(k.time - time) < 1e-3);
  if (!key) return null;
  const part = doc.project.parts.find((p) => p.id === partId);
  const write = (patch: Partial<Keyframe>) => {
    doc.transact("Edit keyframe", () => {
      doc.markStruct();
      const k = clip.tracks[partId].find((x) => Math.abs(x.time - time) < 1e-3);
      if (!k) return;
      Object.assign(k, patch);
      sortKeys(clip.tracks[partId]);
      if (patch.time !== undefined && doc.selectedKey) doc.selectedKey = { ...doc.selectedKey, time: patch.time };
    });
  };
  const vecRow = (label: string, field: "position" | "rotation" | "scale", step: number) => (
    <div className="flex items-center gap-1.5">
      <span className="w-14 text-[11px] text-fg-3">{label}</span>
      {[0, 1, 2].map((i) => (
        <Input
          key={`${field}-${i}-${key[field][i]}-${time}`}
          type="number"
          step={step}
          defaultValue={key[field][i]}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (!Number.isFinite(v) || v === key[field][i]) return;
            const arr = [...key[field]] as [number, number, number];
            arr[i] = v;
            write({ [field]: arr } as Partial<Keyframe>);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className={cn("h-6 w-[62px] px-1.5 font-mono text-[11px]", i === 0 ? "text-[#ff8a96]" : i === 1 ? "text-[#7ee8a6]" : "text-[#8cc2ff]")}
        />
      ))}
    </div>
  );
  return (
    <div className="flex w-[290px] shrink-0 flex-col gap-1.5 border-l border-line bg-panel/60 p-2.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-fg">
          <Diamond className="size-3 fill-fg-2 text-fg-2" />
          {part?.name} @
          <Input
            key={`t-${time}`}
            type="number"
            step={0.05}
            defaultValue={key.time}
            onBlur={(e) => {
              const v = Math.max(0, Number(e.target.value));
              if (Number.isFinite(v) && v !== key.time) write({ time: v });
            }}
            className="h-6 w-16 px-1.5 font-mono text-[11px]"
          />
          s
        </span>
        <IconButton
          size="xs"
          label="Delete keyframe"
          onClick={() => {
            doc.transact("Delete keyframe", () => {
              doc.markStruct();
              clip.tracks[partId] = clip.tracks[partId].filter((x) => Math.abs(x.time - time) > 1e-3);
            });
            doc.selectedKey = null;
          }}
        >
          <Trash2 className="size-3.5" />
        </IconButton>
      </div>
      {vecRow("Position", "position", 0.25)}
      {vecRow("Rotation°", "rotation", 5)}
      {vecRow("Scale", "scale", 0.05)}
      <div className="flex items-center gap-1.5">
        <span className="w-14 text-[11px] text-fg-3">Easing</span>
        <Select value={key.easing} onChange={(e) => write({ easing: e.target.value as Keyframe["easing"] })} className="h-6 text-[11px]">
          {EASINGS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/** Sounds and effects on the clip's time axis. Drag to move, click to edit, right-click to remove. */
function EventsLane({ doc, clip, onSelect, selected }: { doc: ProjectDoc; clip: AnimationClip; onSelect: (id: string | null) => void; selected: string | null }) {
  const lane = useRef<HTMLDivElement>(null);
  const events = clip.events ?? [];
  const name = (e: ClipEvent) => (e.kind === "sound" ? doc.project.sounds : doc.project.effects)?.find((x) => x.id === e.ref)?.name ?? "missing";
  const drag = (e: ClipEvent, ev: React.PointerEvent) => {
    ev.stopPropagation();
    if (ev.button === 2) return;
    onSelect(e.id);
    const r = lane.current!.getBoundingClientRect();
    const start = e.time;
    let t = start;
    const move = (m: PointerEvent) => {
      t = +(Math.max(0, Math.min(1, (m.clientX - r.left) / r.width)) * clip.duration).toFixed(3);
      const el = lane.current?.querySelector<HTMLElement>(`[data-ev="${e.id}"]`);
      if (el) el.style.left = `${(t / clip.duration) * 100}%`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (t !== start)
        doc.transact("Move event", () => {
          doc.markStruct();
          e.time = t;
          clip.events!.sort((a, b) => a.time - b.time);
        });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div ref={lane} className="relative h-6 border-b border-line">
      {events.map((e) => (
        <Tip key={e.id} content={`${name(e)} · ${e.time}s`}>
          <button
            data-ev={e.id}
            data-key="1"
            onPointerDown={(ev) => drag(e, ev)}
            onContextMenu={(ev) => {
              ev.preventDefault();
              doc.transact("Remove event", () => {
                doc.markStruct();
                clip.events = clip.events!.filter((x) => x !== e);
              });
              onSelect(null);
            }}
            className={cn("absolute top-1/2 grid size-[18px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[4px]", e.id === selected ? "bg-fg text-bg" : e.kind === "sound" ? "bg-[#23303a] text-[#8fc4ea]" : "bg-[#3a2a20] text-[#f0a878]")}
            style={{ left: `${(e.time / clip.duration) * 100}%` }}
          >
            {e.kind === "sound" ? <AudioWaveform className="size-3" /> : <Flame className="size-3" />}
          </button>
        </Tip>
      ))}
    </div>
  );
}

function EventInspector({ doc, clip, event, onClose }: { doc: ProjectDoc; clip: AnimationClip; event: ClipEvent; onClose: () => void }) {
  const write = (patch: Partial<ClipEvent>) =>
    doc.transact("Edit event", () => {
      doc.markStruct();
      Object.assign(event, patch);
      clip.events!.sort((a, b) => a.time - b.time);
    });
  const row = (label: string, value: number | undefined, fallback: number, step: number, key: "time" | "volume" | "pitch" | "scale") => (
    <div className="flex items-center gap-1.5">
      <span className="w-14 text-[11px] text-fg-3">{label}</span>
      <Input
        key={`${event.id}-${key}-${value}`}
        type="number"
        step={step}
        defaultValue={value ?? fallback}
        onBlur={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n !== (value ?? fallback)) write({ [key]: n });
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-6 w-20 px-1.5 font-mono text-[11px]"
      />
    </div>
  );
  const ref = (event.kind === "sound" ? doc.project.sounds : doc.project.effects)?.find((x) => x.id === event.ref);
  return (
    <div className="flex w-[260px] shrink-0 flex-col gap-1.5 border-l border-line bg-panel/60 p-2.5">
      <div className="flex items-center justify-between">
        <span className="truncate text-[11.5px] font-medium text-fg">{ref?.name ?? "Missing"}</span>
        <IconButton size="xs" label="Close" onClick={onClose}>
          <X className="size-3.5" />
        </IconButton>
      </div>
      {row("Time", event.time, 0, 0.01, "time")}
      {event.kind === "sound" ? (
        <>
          {row("Volume", event.volume, 1, 0.05, "volume")}
          {row("Pitch", event.pitch, 1, 0.01, "pitch")}
        </>
      ) : (
        row("Size", event.scale, 1, 0.05, "scale")
      )}
      <div className="flex items-center gap-1.5">
        <span className="w-14 text-[11px] text-fg-3">Follows</span>
        <Select value={event.partId ?? ""} onChange={(e) => write({ partId: e.target.value || undefined })} className="h-6 text-[11px]">
          <option value="">Root</option>
          {doc.project.parts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

export function Timeline({ doc }: { doc: ProjectDoc }) {
  const clips = doc.project.animations;
  const clip = clips.find((c) => c.id === doc.playback.clipId) ?? null;
  const lane = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const timeLabel = useRef<HTMLSpanElement>(null);
  usePlayheadDom(doc, clip, playhead, timeLabel);
  const [scrubbing, setScrubbing] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null);
  const pb = doc.playback;
  const sounds = doc.project.sounds ?? [];
  const effects = doc.project.effects ?? [];
  const event = clip?.events?.find((e) => e.id === selectedEvent) ?? null;
  const addEvent = (kind: ClipEvent["kind"], ref: string) => {
    if (!clip) return;
    void executeTool(doc, kind === "sound" ? "attach_sound" : "attach_effect", { animation: clip.id, [kind]: ref, time: +clipTimeOf(clip, pb.time).toFixed(3), ...(kind === "effect" && doc.activePart && doc.project.parts.length > 1 ? { part: doc.activePart.id } : {}) }, "user").then((r) => {
      if (r.isError) toast.error(r.text);
    });
  };

  useEffect(() => {
    if (!doc.playback.clipId && clips.length) {
      doc.playback.clipId = clips[0].id;
      doc.touch(false);
    }
  }, [clips.length, doc]);

  const setTime = (clientX: number) => {
    const el = lane.current;
    if (!el || !clip) return;
    const r = el.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    pb.time = +(f * clip.duration).toFixed(3);
    invalidate();
    pb.playing = false;
  };

  const newClip = () => {
    const name = `Anim${clips.length + 1}`;
    void executeTool(doc, "create_animation", { name, duration: 1.5, loop: true, priority: "action" }, "user");
  };

  const addKey = (partId: string) => {
    if (!clip) return;
    doc.transact("Add keyframe", () => {
      doc.markStruct();
      const keys = (clip.tracks[partId] ??= []);
      const time = +clipTimeOf(clip, pb.time).toFixed(3);
      const cur = evalTrack(keys, time);
      const i = keys.findIndex((k) => Math.abs(k.time - time) < 1e-3);
      const k = makeKey(time, cur, i >= 0 ? keys[i].easing : "sineInOut");
      if (i >= 0) keys[i] = k;
      else keys.push(k);
      sortKeys(keys);
      doc.selectedKey = { clipId: clip.id, partId, time };
    });
  };

  const tracked = clip ? doc.project.parts.filter((p) => clip.tracks[p.id]?.length || p.id === doc.activePartId) : [];
  const sel = doc.selectedKey && clip && doc.selectedKey.clipId === clip.id ? doc.selectedKey : null;

  return (
    <div className="flex h-[200px] shrink-0 flex-col border-t border-line bg-bg-2">
      <div className="flex h-10 shrink-0 items-center gap-1 overflow-hidden border-b border-line px-2.5">
        <Menu>
          <MenuTrigger asChild>
            <button className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-[12px] text-fg hover:border-line-2">
              {clip ? clip.name : "No animation"}
              <ChevronDown className="size-3 text-fg-3" />
            </button>
          </MenuTrigger>
          <MenuContent>
            <MenuLabel>Animations</MenuLabel>
            {clips.map((c) => (
              <MenuItem
                key={c.id}
                onSelect={() => {
                  pb.clipId = c.id;
                  pb.time = 0;
                  doc.touch(false);
                }}
                right={<span className="font-mono text-[10.5px] text-fg-4">{c.duration}s</span>}
              >
                {c.name}
              </MenuItem>
            ))}
            {clips.length > 0 && <MenuSeparator />}
            <MenuItem icon={<Plus className="size-3.5" />} onSelect={newClip}>
              New animation
            </MenuItem>
            {clip && (
              <MenuItem icon={<Trash2 className="size-3.5" />} danger onSelect={() => void executeTool(doc, "delete_animation", { animation: clip.id }, "user")}>
                Delete “{clip.name}”
              </MenuItem>
            )}
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild>
            <Button size="sm" variant="ghost" icon={<Wand2 className="size-3.5" />}>
              Presets
            </Button>
          </MenuTrigger>
          <MenuContent className="max-h-[360px] w-[300px] overflow-y-auto">
            <MenuLabel>Apply preset to {clip ? `“${clip.name}”` : "a new clip"}</MenuLabel>
            {PRESETS.map((p) => (
              <MenuItem
                key={p.id}
                onSelect={() =>
                  void executeTool(doc, "animation_preset", { animation: clip?.name ?? p.label.split(" ")[0], preset: p.id }, "user").then((r) => {
                    if (r.isError) toast.error(r.text);
                    else toast.success(r.text.split(".")[0]);
                  })
                }
              >
                <div className="flex flex-col py-0.5">
                  <span>{p.label}</span>
                  <span className="text-[10.5px] leading-snug text-fg-3">{p.description}</span>
                </div>
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
        <div className="mx-1 h-5 w-px bg-line-2" />
        <IconButton
          size="sm"
          label="Back to start"
          onClick={() => {
            pb.time = 0;
            pb.playing = false;
            doc.touch(false);
          }}
        >
          <SkipBack className="size-3.5" />
        </IconButton>
        <IconButton
          size="sm"
          label={pb.playing ? "Pause" : "Play"}
          shortcut="Space"
          active={pb.playing}
          tone="accent"
          disabled={!clip}
          onClick={() => {
            if (clip && !clip.loop && pb.time >= clip.duration) pb.time = 0;
            pb.playing = !pb.playing;
            doc.touch(false);
          }}
        >
          {pb.playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </IconButton>
        {clip && (
          <Tip content="Loop">
            <button
              onClick={() =>
                doc.transact("Toggle loop", () => {
                  doc.markStruct();
                  clip.loop = !clip.loop;
                })
              }
              className={cn("grid size-7 place-items-center rounded-md", clip.loop ? "text-accent" : "text-fg-3 hover:text-fg")}
            >
              <Repeat className="size-3.5" />
            </button>
          </Tip>
        )}
        <span className="ml-1 whitespace-nowrap font-mono text-[11.5px] tabular-nums text-fg-2">
          <span ref={timeLabel}>0.00</span>
          <span className="text-fg-4"> / {clip ? clip.duration.toFixed(2) : "0.00"}s</span>
        </span>
        <div className="min-w-2 flex-1" />
        {clip && (
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} className="shrink-0">
                Event
              </Button>
            </MenuTrigger>
            <MenuContent align="end" className="max-h-[320px] w-[220px] overflow-y-auto">
              <MenuLabel>Sound at the playhead</MenuLabel>
              {sounds.length === 0 && <MenuItem disabled>No sounds yet</MenuItem>}
              {sounds.map((s) => (
                <MenuItem key={s.id} icon={<AudioWaveform className="size-3.5" />} onSelect={() => addEvent("sound", s.id)}>
                  {s.name}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuLabel>Effect at the playhead</MenuLabel>
              {effects.length === 0 && <MenuItem disabled>No effects yet</MenuItem>}
              {effects.map((s) => (
                <MenuItem key={s.id} icon={<Flame className="size-3.5" />} onSelect={() => addEvent("effect", s.id)}>
                  {s.name}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        )}
        {clip && (
          <Popover>
            <PopoverTrigger asChild>
              <button className="grid size-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-white/[0.07] hover:text-fg" aria-label="Clip settings">
                <SlidersHorizontal className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-[240px] p-3.5">
              <div className="mb-3 text-[12px] font-medium text-fg">“{clip.name}” settings</div>
              <div className="flex flex-col gap-3">
                <Field label="Duration (s)" inline>
                  <Input
                    key={`d-${clip.id}-${clip.duration}`}
                    type="number"
                    step={0.1}
                    min={0.1}
                    defaultValue={clip.duration}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      if (v > 0 && v !== clip.duration)
                        doc.transact("Clip duration", () => {
                          doc.markStruct();
                          clip.duration = v;
                        });
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    className="h-7 w-20 font-mono text-[11.5px]"
                  />
                </Field>
                <Field label="Roblox priority" inline>
                  <Select
                    value={clip.priority}
                    onChange={(e) =>
                      doc.transact("Clip priority", () => {
                        doc.markStruct();
                        clip.priority = e.target.value as AnimationClip["priority"];
                      })
                    }
                    className="h-7 w-[104px] text-[11.5px]"
                  >
                    {["idle", "movement", "action", "core"].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </PopoverContent>
          </Popover>
        )}
        {doc.activePart && clip && (
          <Tip content={`Add a keyframe for “${doc.activePart.name}” at the playhead`}>
            <Button size="sm" variant="subtle" icon={<Diamond className="size-3" />} onClick={() => addKey(doc.activePart!.id)} className="max-w-[150px] shrink-0">
              <span className="truncate">Key {doc.activePart.name}</span>
            </Button>
          </Tip>
        )}
      </div>

      {!clip ? (
        <div className="flex flex-1 items-center justify-center gap-3 text-[12px] text-fg-3">
          No animation yet.
          <Button size="sm" variant="outline" icon={<Plus className="size-3.5" />} onClick={newClip}>
            Create one
          </Button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 flex-1 overflow-y-auto">
            <div className="w-[150px] shrink-0 border-r border-line">
              <div className="h-6 border-b border-line" />
              <div className="flex h-6 items-center border-b border-line px-2.5 text-[11px] text-fg-3">Events</div>
              {tracked.map((p) => (
                <div
                  key={p.id}
                  onClick={() => {
                    doc.activePartId = p.id;
                    doc.touch(false);
                  }}
                  className={cn("flex h-7 items-center truncate border-b border-line/60 px-2.5 text-[11.5px]", p.id === doc.activePartId ? "bg-white/[0.06] text-fg" : "text-fg-2")}
                >
                  {p.name}
                </div>
              ))}
            </div>
            <div
              ref={lane}
              className="relative min-w-0 flex-1"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).dataset.key) return;
                setScrubbing(true);
                setTime(e.clientX);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => scrubbing && setTime(e.clientX)}
              onPointerUp={() => setScrubbing(false)}
            >
              <div className="relative h-6 border-b border-line">
                {Array.from({ length: Math.floor(clip.duration / 0.25) + 1 }).map((_, i) => {
                  const tt = i * 0.25;
                  const major = Math.abs(tt - Math.round(tt)) < 1e-6;
                  return (
                    <div key={i} className="absolute top-0 h-full" style={{ left: `${(tt / clip.duration) * 100}%` }}>
                      <div className={cn("w-px", major ? "h-3 bg-line-3" : "h-1.5 bg-line-2")} />
                      {major && <span className="absolute left-1 top-0.5 font-mono text-[9.5px] text-fg-4">{tt}s</span>}
                    </div>
                  );
                })}
              </div>
              <EventsLane doc={doc} clip={clip} selected={selectedEvent} onSelect={setSelectedEvent} />
              {tracked.map((p) => (
                <div key={p.id} className={cn("relative h-7 border-b border-line/60", p.id === doc.activePartId && "bg-white/[0.03]")}>
                  {(clip.tracks[p.id] ?? []).map((k) => {
                    const selected = sel && sel.partId === p.id && Math.abs(sel.time - k.time) < 1e-3;
                    return (
                      <button
                        key={k.time}
                        data-key="1"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          doc.selectedKey = { clipId: clip.id, partId: p.id, time: k.time };
                          doc.activePartId = p.id;
                          pb.time = k.time;
                          invalidate();
                          pb.playing = false;
                          doc.touch(false);
                        }}
                        title={`${k.time}s · ${k.easing}`}
                        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                        style={{ left: `${(k.time / clip.duration) * 100}%` }}
                      >
                        <Diamond className={cn("size-3", selected ? "fill-fg text-fg" : "fill-fg-3 text-fg-3 hover:fill-fg-2")} />
                      </button>
                    );
                  })}
                </div>
              ))}
              <div ref={playhead} className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: 0 }} />
            </div>
          </div>
          {event ? <EventInspector doc={doc} clip={clip} event={event} onClose={() => setSelectedEvent(null)} /> : sel && <KeyInspector doc={doc} clip={clip} partId={sel.partId} time={sel.time} />}
        </div>
      )}
    </div>
  );
}

function clipTimeOf(clip: AnimationClip, t: number) {
  if (clip.duration <= 0) return 0;
  return clip.loop ? ((t % clip.duration) + clip.duration) % clip.duration : Math.min(clip.duration, Math.max(0, t));
}
