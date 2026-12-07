import { Code2, Cpu, Terminal } from "lucide-react";
import { getProvider, logoUrl, type CatalogProvider } from "../providers/catalog";
import { useCatalog } from "../providers/catalog";
import type { AgentChoice } from "../store/app";
import { cn } from "../lib/utils";

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(name: string) {
  const words = name.replace(/\(.*?\)/g, "").split(/[\s\-_.]+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2);
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Provider logo tile: monochrome SVGs are drawn with a CSS mask (crisp, theme-colored), raster logos on a light plate. */
export function ProviderLogo({ p, size = 32, className, plain }: { p?: CatalogProvider | null; size?: number; className?: string; plain?: boolean }) {
  const radius = Math.round(size * 0.28);
  const style = { width: size, height: size, borderRadius: radius };
  if (!p) return <div style={style} className={cn("grid shrink-0 place-items-center bg-white/[0.06] text-fg-3", className)}><Cpu style={{ width: size * 0.5, height: size * 0.5 }} /></div>;
  const url = logoUrl(p);
  if (p.id.startsWith("custom"))
    return (
      <div style={style} className={cn("grid shrink-0 place-items-center bg-gradient-to-br from-zinc-600 to-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]", className)}>
        <Code2 style={{ width: size * 0.5, height: size * 0.5 }} />
      </div>
    );
  if (url && p.logoMono)
    return (
      <div
        style={style}
        className={cn(
          "grid shrink-0 place-items-center",
          plain ? "" : "bg-gradient-to-b from-[#26262b] to-[#1a1a1e] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(255,255,255,0.06)]",
          className,
        )}
      >
        <span
          aria-label={p.name}
          style={{
            width: size * 0.56,
            height: size * 0.56,
            backgroundColor: "#f4f4f5",
            maskImage: `url(${url})`,
            WebkitMaskImage: `url(${url})`,
            maskSize: "contain",
            WebkitMaskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskPosition: "center",
            WebkitMaskPosition: "center",
          }}
        />
      </div>
    );
  if (url)
    return (
      <div style={style} className={cn("grid shrink-0 place-items-center overflow-hidden bg-white shadow-[0_0_0_1px_rgba(255,255,255,0.1)]", className)}>
        <img src={url} alt={p.name} draggable={false} style={{ width: size * 0.66, height: size * 0.66, objectFit: "contain" }} />
      </div>
    );
  const h = hash(p.id) % 360;
  return (
    <div
      style={{ ...style, background: `linear-gradient(135deg, hsl(${h} 70% 58%), hsl(${(h + 40) % 360} 75% 42%))`, fontSize: size * 0.36 }}
      className={cn("grid shrink-0 place-items-center font-semibold tracking-[-0.03em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]", className)}
    >
      {initials(p.name)}
    </div>
  );
}

/** Logo for an agent choice (Claude Code / Codex use the Anthropic / OpenAI marks). */
export function AgentLogo({ agent, size = 28, className }: { agent: AgentChoice; size?: number; className?: string }) {
  useCatalog((s) => s.status);
  if (agent.kind === "api") return <ProviderLogo p={getProvider(agent.provider)} size={size} className={className} />;
  const p = getProvider(agent.kind === "claude" ? "anthropic" : "openai");
  if (p) return <ProviderLogo p={p} size={size} className={className} />;
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.28 }} className={cn("grid place-items-center bg-white/[0.06]", className)}>
      <Terminal style={{ width: size * 0.5, height: size * 0.5 }} />
    </div>
  );
}
