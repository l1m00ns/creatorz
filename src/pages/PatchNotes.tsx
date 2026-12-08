import { useMemo, useState } from "react";
import { ArrowUpRight, Check, Filter, Sparkles } from "lucide-react";
import { CURRENT_VERSION, RELEASES, TAG_META, type ChangeTag } from "../data/patchNotes";
import { Badge, Button, Segmented } from "../components/ui";
import { cn } from "../lib/utils";
import { useApp } from "../store/app";

/** Release notes, one card per version, with tags that filter the whole timeline. */
export function PatchNotes() {
  const [tag, setTag] = useState<"all" | ChangeTag>("all");
  const [query, setQuery] = useState("");
  const setView = useApp((s) => s.setView);

  const releases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return RELEASES.map((r) => ({
      ...r,
      sections: r.sections
        .map((s) => ({
          ...s,
          items: s.items.filter((i) => (tag === "all" || i.tag === tag) && (!q || `${i.title} ${i.detail}`.toLowerCase().includes(q))),
        }))
        .filter((s) => s.items.length),
    })).filter((r) => r.sections.length);
  }, [tag, query]);

  const total = RELEASES.reduce((n, r) => n + r.sections.reduce((m, s) => m + s.items.length, 0), 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[860px] px-8 pb-28 pt-10">
        <div className="flex items-start gap-4">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
            <Sparkles className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="text-[24px] font-semibold tracking-[-0.03em] text-fg">What's new</h1>
              <Badge tone="accent">v{CURRENT_VERSION}</Badge>
            </div>
            <p className="mt-1 max-w-[560px] text-[13px] leading-relaxed text-fg-3">
              Every change ships with its reasoning. {total} entries across {RELEASES.length} releases.
            </p>
          </div>
          <Button variant="ghost" size="sm" icon={<ArrowUpRight className="size-3.5" />} onClick={() => setView("bridges")}>
            Bridges
          </Button>
        </div>

        <div className="sticky top-0 z-10 -mx-2 mt-6 flex flex-wrap items-center gap-2 bg-bg/90 px-2 py-2 backdrop-blur">
          <Segmented
            size="sm"
            value={tag}
            onChange={(v) => setTag(v as typeof tag)}
            options={[
              { value: "all", label: "All" },
              ...(Object.keys(TAG_META) as ChangeTag[]).filter((t) => t !== "breaking").map((t) => ({ value: t, label: TAG_META[t].label })),
            ]}
          />
          <div className="relative ml-auto w-[220px]">
            <Filter className="pointer-events-none absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-fg-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter changes"
              className="h-7 w-full rounded-lg bg-white/[0.04] pl-7 pr-2 text-[12px] text-fg outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] placeholder:text-fg-4 focus:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-10">
          {releases.map((r) => (
            <section key={r.version}>
              <div className="flex items-baseline gap-3">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-fg">
                  {r.name} <span className="ml-1 font-mono text-[12px] font-normal text-fg-4">v{r.version}</span>
                </h2>
                <span className="text-[11.5px] text-fg-4">{new Date(r.date).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</span>
                {r.version === CURRENT_VERSION && <Badge tone="ok">installed</Badge>}
              </div>
              <p className="mt-1 max-w-[640px] text-[12.5px] leading-relaxed text-fg-3">{r.summary}</p>
              <div className="mt-4 flex flex-col gap-5">
                {r.sections.map((s) => (
                  <div key={s.title}>
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-fg-4">{s.title}</div>
                    <div className="surface overflow-hidden rounded-xl">
                      {s.items.map((i, idx) => (
                        <div key={`${s.title}-${i.title}`} className={cn("flex gap-3 px-4 py-3", idx > 0 && "border-t border-line")}>
                          <Badge tone={TAG_META[i.tag].tone} className="mt-0.5 shrink-0">
                            {TAG_META[i.tag].label}
                          </Badge>
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium text-fg">{i.title}</div>
                            <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{i.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {!releases.length && (
            <div className="flex flex-col items-center gap-2 py-16 text-center">
              <Check className="size-5 text-fg-4" />
              <div className="text-[13px] text-fg-2">Nothing matches that filter.</div>
              <button onClick={() => (setTag("all"), setQuery(""))} className="text-[12px] text-accent-2 hover:underline">
                Clear filters
              </button>
            </div>
          )}
        </div>

        <div className="mt-12 rounded-xl bg-white/[0.02] p-4 text-[11.5px] leading-relaxed text-fg-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]">
          <strong className="font-medium text-fg-3">Known limits in this release.</strong> Token streaming is still buffered at the provider boundary; the step log and run events stream, but text arrives per turn. Roblox
          Studio still gets the same plugin UI as 1.2 — its dashboard redesign is queued for 1.3.1. The “x10” asset-quality passes ship as incremental skill and preset improvements, not a rewrite of the mesher.
        </div>
      </div>
    </div>
  );
}
