import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { LANGUAGES, flagUrl, languageFor } from "../i18n/languages";
import { useT } from "../i18n";
import { cn } from "../lib/utils";

/** A small flag image over the emoji fallback, so Windows still shows a real flag online. */
export function Flag({ code, className }: { code: string; className?: string }) {
  const url = flagUrl(code);
  return (
    <span className={cn("relative inline-flex h-[13px] w-[18px] shrink-0 items-center justify-center overflow-hidden rounded-[2px] text-[15px] leading-none", className)} aria-hidden>
      {languageFor(code).flag}
      {url && (
        <img
          src={url}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
    </span>
  );
}

/** Searchable language list with flags; used by onboarding and Settings. */
export function LanguagePicker({ value, onChange, compact = false }: { value: string; onChange: (code: string) => void; compact?: boolean }) {
  const t = useT();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    return query ? LANGUAGES.filter((l) => `${l.name} ${l.native} ${l.code}`.toLowerCase().includes(query)) : LANGUAGES;
  }, [q]);
  const current = languageFor(value);
  return (
    <div className={cn("flex flex-col gap-2", compact ? "" : "rounded-xl border border-line bg-bg-2/60 p-3")}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`${current.native} · ${t("settings.languageSearch", { count: LANGUAGES.length })}`}
          className="h-9 w-full rounded-lg bg-white/[0.04] pl-8 pr-3 text-[12.5px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)]"
        />
      </div>
      <div className={cn("overflow-y-auto", compact ? "max-h-[190px]" : "max-h-[260px]")}>
        <div className="grid grid-cols-2 gap-1">
          {list.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => onChange(l.code)}
              className={cn(
                "flex h-8 items-center gap-2 rounded-lg px-2 text-left text-[12px] transition-colors",
                value === l.code ? "bg-white/[0.09] text-fg" : "text-fg-3 hover:bg-white/[0.04] hover:text-fg",
              )}
            >
              <Flag code={l.code} />
              <span className="min-w-0 flex-1 truncate">{l.native}</span>
              {value === l.code && <Check className="size-3 shrink-0" />}
            </button>
          ))}
        </div>
        {!list.length && <div className="px-2 py-3 text-[11.5px] text-fg-4">{t("settings.noLanguageMatch", { q })}</div>}
      </div>
    </div>
  );
}
