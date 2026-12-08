import { useMemo } from "react";
import { ChevronDown, LogOut, Settings2, ShieldCheck, UserRound } from "lucide-react";
import { avatarUrl, useAuth } from "../store/auth";
import { useApp } from "../store/app";
import { useQuota } from "../store/quota";
import { Popover, PopoverContent, PopoverTrigger } from "./ui";
import { cn } from "../lib/utils";

function fmtTokens(n: number) {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(n);
}

/** Account chip for the sidebar: avatar, name, email and today's usage. */
export function AccountButton({ collapsed }: { collapsed: boolean }) {
  const account = useAuth((s) => s.account);
  const guest = useAuth((s) => s.guest);
  const signOut = useAuth((s) => s.signOut);
  const setView = useApp((s) => s.setView);
  const entries = useQuota((s) => s.entries);
  const today = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const list = entries.filter((e) => e.t >= start.getTime());
    return { tokens: list.reduce((n, e) => n + e.input + e.output, 0), runs: list.length };
  }, [entries]);

  if (!account) {
    return (
      <button
        onClick={() => setView("settings")}
        className={cn(
          "flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[12px] text-fg-3 transition-colors hover:bg-white/[0.05] hover:text-fg",
          collapsed && "justify-center px-0",
        )}
        title="Not signed in"
      >
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white/[0.06] text-fg-4">
          <UserRound className="size-3" />
        </span>
        {!collapsed && <span className="flex-1 truncate text-left">{guest ? "Guest session" : "Sign in"}</span>}
      </button>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "group flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-[12px] text-fg-2 transition-colors hover:bg-white/[0.05] hover:text-fg",
            collapsed && "justify-center px-0",
          )}
          aria-label="Account"
        >
          <Avatar account={account} size={22} />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[12px] font-medium leading-tight text-fg">{account.displayName}</span>
                <span className="block truncate text-[10px] leading-tight text-fg-4">{account.email ?? `@${account.username}`}</span>
              </span>
              <ChevronDown className="size-3 shrink-0 text-fg-4 transition-transform group-data-[state=open]:rotate-180" />
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[268px] overflow-hidden p-0">
        <div className="flex items-center gap-3 px-4 py-3.5">
          <Avatar account={account} size={38} />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium text-fg">{account.displayName}</div>
            <div className="truncate text-[11.5px] text-fg-3">{account.email ?? `@${account.username}`}</div>
          </div>
        </div>
        <div className="mx-3 mb-2 grid grid-cols-2 gap-2 rounded-lg bg-white/[0.03] p-2.5 text-center">
          <div>
            <div className="font-mono text-[13px] text-fg">{fmtTokens(today.tokens)}</div>
            <div className="text-[10px] text-fg-4">tokens today</div>
          </div>
          <div>
            <div className="font-mono text-[13px] text-fg">{today.runs}</div>
            <div className="text-[10px] text-fg-4">runs today</div>
          </div>
        </div>
        <div className="flex flex-col p-1.5">
          <button
            onClick={() => setView("settings")}
            className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[12px] text-fg-2 transition-colors hover:bg-white/[0.05] hover:text-fg"
          >
            <Settings2 className="size-3.5" /> Account & settings
          </button>
          <div className="flex items-center gap-2.5 px-2.5 py-1.5 text-[11px] text-fg-4">
            <ShieldCheck className="size-3.5 shrink-0" />
            <span>Connected via Discord · {account.verified ? "email verified" : "email not verified"}</span>
          </div>
          <button
            onClick={() => void signOut()}
            className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[12px] text-fg-2 transition-colors hover:bg-err/10 hover:text-err"
          >
            <LogOut className="size-3.5" /> Sign out
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Avatar({ account, size = 22 }: { account: { id: string; avatar: string | null; displayName: string; username: string }; size?: number }) {
  return (
    <img
      src={avatarUrl(account)}
      alt={account.displayName}
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
      style={{ width: size, height: size }}
      onError={(e) => {
        const el = e.currentTarget;
        el.style.display = "none";
      }}
    />
  );
}
