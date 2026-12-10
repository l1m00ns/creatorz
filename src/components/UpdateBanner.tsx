import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, ChevronDown, Download, Loader2, PackageOpen, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { updateAsset, useUpdates } from "../store/updates";
import { ipc } from "../lib/ipc";
import { CURRENT_VERSION } from "../data/patchNotes";
import { EASE } from "../lib/motion";
import { cn } from "../lib/utils";

/**
 * A quiet bar under the title bar when the GitHub release is newer than this build.
 * Downloading the asset runs in-app (progress on the bar); the installer replaces the app.
 * Expanding shows the release notes.
 */
export function UpdateBanner() {
  const release = useUpdates((s) => s.release);
  const dismissed = useUpdates((s) => s.dismissed);
  const dismiss = useUpdates((s) => s.dismiss);
  const progress = useUpdates((s) => s.progress);
  const installing = useUpdates((s) => s.installing);
  const installError = useUpdates((s) => s.installError);
  const install = useUpdates((s) => s.install);
  const [open, setOpen] = useState(false);
  const show = !!release && release.tag !== dismissed;
  const asset = release ? updateAsset(release) : null;
  const busy = installing || (progress !== null && progress < 1);

  return (
    <AnimatePresence initial={false}>
      {show && release && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
          className="relative z-20 shrink-0 overflow-hidden border-t border-line bg-[linear-gradient(90deg,color-mix(in_oklab,var(--cz-accent)_16%,transparent),transparent_60%)]"
        >
          <div className="flex h-9 items-center gap-2.5 px-4">
            {busy ? <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" /> : <Download className="size-3.5 shrink-0 text-accent" />}
            <span className="text-[12px] font-medium text-fg">Creatorz {release.tag.replace(/^v/i, "")} is available</span>
            <span className="truncate text-[11.5px] text-fg-3">
              · you are on {CURRENT_VERSION}
              {release.name && release.name !== release.tag ? ` · ${release.name}` : ""}
              {asset ? ` · ${asset.name}` : " · no installer asset in this release"}
            </span>
            <div className="flex-1" />
            {asset ? (
              <button
                onClick={() => void install()}
                disabled={busy}
                className="flex h-6 items-center gap-1 rounded-md bg-fg px-2 text-[11px] font-medium text-bg hover:bg-white disabled:opacity-60"
              >
                {busy
                  ? `Installing… ${progress !== null ? `${Math.round(progress * 100)}%` : ""}`
                  : `Install update · ${(asset.size / 1048576).toFixed(1)} MB`}
                <ArrowUpRight className="size-3" />
              </button>
            ) : (
              <button
                onClick={() => void ipc.openUrl(release.url)}
                className="flex h-6 items-center gap-1 rounded-md bg-fg px-2 text-[11px] font-medium text-bg hover:bg-white"
              >
                Open release <ArrowUpRight className="size-3" />
              </button>
            )}
            {release.body.trim() && (
              <button
                onClick={() => setOpen((v) => !v)}
                className="flex h-6 items-center gap-1 rounded-md px-2 text-[11px] text-fg-3 hover:bg-white/[0.06] hover:text-fg"
                aria-expanded={open}
              >
                <PackageOpen className="size-3.5" /> Notes
                <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
              </button>
            )}
            <button onClick={dismiss} className="grid size-6 place-items-center rounded-md text-fg-4 hover:bg-white/[0.06] hover:text-fg" aria-label="Dismiss update">
              <X className="size-3.5" />
            </button>
          </div>

          {progress !== null && (
            <div className="h-[3px] w-full bg-white/[0.06]">
              <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}
          {installError && <div className="px-4 pb-2 text-[11.5px] text-red-300">{installError}</div>}

          <AnimatePresence initial={false}>
            {open && release.body.trim() && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: EASE }}
                className="max-h-64 overflow-y-auto px-4 py-3"
              >
                <div className="prose prose-invert prose-sm max-w-none text-[12px] leading-relaxed text-fg-2 [&_h1]:text-[13px] [&_h2]:text-[12.5px] [&_h3]:text-[12px] [&_p]:my-1 [&_ul]:my-1 [&_li]:my-0.5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{release.body}</ReactMarkdown>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
