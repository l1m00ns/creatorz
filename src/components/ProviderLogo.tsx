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

const ring = "shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-6px_12px_rgba(0,0,0,0.22),0_0_0_1px_rgba(255,255,255,0.07),0_2px_6px_rgba(0,0,0,0.35)]";

/** Provider logo tile: monochrome SVGs are drawn with a CSS mask (crisp, theme-colored), raster logos on a light plate. */
export function ProviderLogo({ p, size = 32, className, plain }: { p?: CatalogProvider | null; size?: number; className?: string; plain?: boolean }) {
  const radius = Math.round(size * 0.3);
  const style = { width: size, height: size, borderRadius: radius };
  if (!p)
    return (
      <div style={style} className={cn("grid shrink-0 place-items-center bg-white/[0.06] text-fg-3", ring, className)}>
        <Cpu style={{ width: size * 0.5, height: size * 0.5 }} />
      </div>
    );
  const url = logoUrl(p);
  if (p.id.startsWith("custom"))
    return (
      <div style={style} className={cn("grid shrink-0 place-items-center bg-gradient-to-br from-[#3a3a40] via-[#2a2a2f] to-[#17171a] text-white", ring, className)}>
        <Code2 style={{ width: size * 0.5, height: size * 0.5 }} />
      </div>
    );
  if (url && p.logoMono)
    return (
      <div
        style={style}
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden",
          plain ? "" : "bg-[radial-gradient(120%_120%_at_28%_12%,#34343b,#1b1b1f_58%,#121214)]",
          !plain && ring,
          className,
        )}
      >
        {!plain && <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/[0.09] to-transparent" />}
        <span
          aria-label={p.name}
          role="img"
          style={{
            width: size * 0.58,
            height: size * 0.58,
            backgroundColor: "#fafafa",
            maskImage: `url(${url})`,
            WebkitMaskImage: `url(${url})`,
            maskSize: "contain",
            WebkitMaskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskPosition: "center",
            WebkitMaskPosition: "center",
          }}
          className="relative"
        />
      </div>
    );
  if (url)
    return (
      <div style={style} className={cn("grid shrink-0 place-items-center overflow-hidden bg-[#f7f7f8]", ring, className)}>
        <img src={url} alt={p.name} draggable={false} style={{ width: size * 0.7, height: size * 0.7, objectFit: "contain" }} />
      </div>
    );
  const h = hash(p.id) % 360;
  return (
    <div
      style={{ ...style, background: `radial-gradient(120% 120% at 25% 10%, hsl(${h} 72% 62%), hsl(${(h + 45) % 360} 78% 38%))`, fontSize: size * 0.37 }}
      className={cn("grid shrink-0 place-items-center font-semibold tracking-[-0.03em] text-white", ring, className)}
    >
      {initials(p.name)}
    </div>
  );
}

/** Logo for an agent choice (Claude Code / Codex use the Anthropic / OpenAI marks). */
export function AgentLogo({ agent, size = 28, className }: { agent: AgentChoice; size?: number; className?: string }) {
  useCatalog((s) => s.status);
  if (agent.kind === "api") return <ProviderLogo p={getProvider(agent.provider)} size={size} className={className} />;
  const p = getProvider(agent.kind === "claude" ? "anthropic" : agent.kind === "codex" ? "openai" : "opencode");
  if (p) return <ProviderLogo p={p} size={size} className={className} />;
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.28 }} className={cn("grid place-items-center bg-white/[0.06]", className)}>
      <Terminal style={{ width: size * 0.5, height: size * 0.5 }} />
    </div>
  );
}
