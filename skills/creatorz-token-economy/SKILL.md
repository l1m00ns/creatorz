---
name: creatorz-token-economy
description: Build the same asset with far fewer tokens — one batch per phase, one render per phase, no re-reading what you just changed, and how to tell when a run is about to get expensive.
---

# Token economy

A run costs what you send plus what you receive. The tools are cheap; **re-reading the scene and
re-rendering unchanged work is what actually burns a budget**. This skill is the working method for
Eco mode, and it is worth following even when Eco mode is off.

## The four rules

1. **One `batch` per phase.** Blockout in one call, details in one, colors in one, rig in one,
   animation in one. Every separate round trip re-sends the system prompt and the whole history.
2. **One render per phase, not per edit.** `render_views` returns images; images are the most
   expensive content in the conversation. Render after the blockout, after details/colors and
   after rigging — then act on what you see.
3. **Never re-read what you just changed.** You know the state: you wrote it. Call `get_scene`
   only at the start, when a tool failed, or when the user changed something outside your run.
4. **No narration between phases.** Two sentences max: what changed, what is next. The user
   watches the viewport and the step list; they do not need a paragraph per tool call.

## What to skip

- `get_slice` / `get_voxels` for regions you are about to overwrite.
- A second `validate_asset` when nothing changed since the last one.
- Reading a skill twice. Read it once, keep the rules in mind.
- Explaining the plan at length before starting. Ask (one `ask_user`) or build.
- Re-rendering "just to be sure". Look at the last render; if it was after the last edit, it is
  current.

## What is worth the tokens

- A **checkpoint** before a risky experiment: restoring is cheaper than rebuilding.
- The **first render after the blockout**: proportion errors found there cost 10x less to fix.
- A **single targeted render** of a detail you cannot verify from numbers (a face, a hand, a logo).
- `search_images` when the object is real and you are guessing: one image is cheaper than three
  rebuilds.

## Reading a cost estimate

The composer shows `≈ tokens · $cost · % of budget` for the run. If it warns above 50% of today's
budget:

1. Lower the target size (a 32³ asset costs a fraction of a 110³ one).
2. Turn on Eco if it is off.
3. Split the work: build the asset now, animate it in a second, smaller run.
4. Drop the reference images from the prompt when you already looked at them.

## When the user asks for the cheapest path

Say what the trade-off is, then do this: blockout + details + colors in three batches, one render
at the end, no animation, no reference images. That produces a usable asset for roughly a third of
an exploratory run. Do not silently lower quality: state the plan.
