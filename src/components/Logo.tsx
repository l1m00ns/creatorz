import { cn } from "../lib/utils";

/** A solid C in isometric view holding a small white cube in its opening. Paths from scripts/build-logo.mjs. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" className={cn("size-7", className)} aria-hidden>
      <path d="M526.78 750.93L844.55 567.47L622.85 439.47L305.08 622.93Z" fill="#E9693C" />
      <path d="M659.80 674.13L659.80 541.01L544.52 474.45L544.52 607.57Z" fill="#F3EDEA" />
      <path d="M659.80 674.13L775.09 607.57L775.09 474.45L659.80 541.01Z" fill="#D2C7C2" />
      <path d="M659.80 541.01L775.09 474.45L659.80 407.89L544.52 474.45Z" fill="#FFFFFF" />
      <path d="M401.15 960.00L401.15 448.00L179.45 320.00L179.45 832.00Z" fill="#E2502A" />
      <path d="M401.15 960.00L844.55 704.00L844.55 567.47L526.78 750.93L526.78 512.00L844.55 328.53L844.55 192.00L401.15 448.00Z" fill="#B8391A" />
      <path d="M401.15 448.00L844.55 192.00L622.85 64.00L179.45 320.00Z" fill="#FF8A57" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("text-[14px] font-semibold tracking-[-0.022em] text-fg", className)}>Creatorz</span>;
}
