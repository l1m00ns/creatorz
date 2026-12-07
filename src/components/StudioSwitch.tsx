import { AudioWaveform, Blocks, Bone, Box, Flame } from "lucide-react";
import type { Studio } from "../core/types";
import { useApp } from "../store/app";
import { cn } from "../lib/utils";
import { Tip } from "./ui";

export const STUDIOS: { id: Studio; label: string; icon: typeof Box; tip: string }[] = [
  { id: "model", label: "Model", icon: Box, tip: "Build the asset" },
  { id: "animatorz", label: "Animatorz", icon: Bone, tip: "Rig and animate" },
  { id: "soundz", label: "Soundz", icon: AudioWaveform, tip: "Sound effects" },
  { id: "visualz", label: "Visualz", icon: Flame, tip: "Visual effects" },
  { id: "roblox", label: "Roblox", icon: Blocks, tip: "Work in the connected Roblox Studio" },
];

/** The four workspaces of one asset. */
export function StudioSwitch({ value }: { value: Studio }) {
  const openStudio = useApp((s) => s.openStudio);
  return (
    <div className="flex items-center gap-0.5">
      {STUDIOS.map((s) => (
        <Tip key={s.id} content={s.tip} side="bottom">
          <button
            onClick={() => openStudio(s.id)}
            className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] transition-colors", value === s.id ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg-2")}
          >
            <s.icon className="size-3.5" />
            {s.label}
          </button>
        </Tip>
      ))}
    </div>
  );
}
