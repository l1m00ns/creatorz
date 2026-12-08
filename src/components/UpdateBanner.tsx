import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Download, X } from "lucide-react";
import { updateAsset, useUpdates } from "../store/updates";
import { ipc } from "../lib/ipc";
import { CURRENT_VERSION } from "../data/patchNotes";
import { EASE } from "../lib/motion";

/** A quiet bar under the title bar when the GitHub release is newer than this build. */
export function UpdateBanner() {
  const release = useUpdates((s) => s.release);
  const dismissed = useUpdates((s) => s.dismissed);
  const dismiss = useUpdates((s) => s.dismiss);
  const show = !!release && release.tag !== dismissed;
  const asset = release ? updateAsset(release) : null;

  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 36, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
          className="relative z-20 shrink-0 overflow-hidden border-t border-line bg-[linear-gradient(90deg,color-mix(in_oklab,var(--cz-accent)_16%,transparent),transparent_60%)]"
        >
          <div className="flex h-9 items-center gap-2.5 px-4">
            <Download className="size-3.5 shrink-0 text-accent" />
            <span className="text-[12px] font-medium text-fg">Creatorz {release!.tag.replace(/^v/i, "")} is available</span>
            <span className="truncate text-[11.5px] text-fg-3">· you are on {CURRENT_VERSION}{release!.name && release!.name !== release!.tag ? ` · ${release!.name}` : ""}</span>
            <div className="flex-1" />
            <button
              onClick={() => void ipc.openUrl(asset?.browser_download_url ?? release!.url)}
              className="flex h-6 items-center gap-1 rounded-md bg-fg px-2 text-[11px] font-medium text-bg hover:bg-white"
            >
              {asset ? `Download MSI · ${(asset.size / 1048576).toFixed(1)} MB` : "Download"} <ArrowUpRight className="size-3" />
            </button>
            <button onClick={dismiss} className="grid size-6 place-items-center rounded-md text-fg-4 hover:bg-white/[0.06] hover:text-fg" aria-label="Dismiss update">
              <X className="size-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
