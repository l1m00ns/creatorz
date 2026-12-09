---
name: creatorz-game-blueprint
description: Turn one idea into a complete, playable Roblox game: read the place, write the design in one page, then build the loop, the data, the remotes, the combat or economy, the interface, the content and the tests in a fixed order. Use when the user gives an idea, a genre or a reference and expects a game rather than a prototype.
---

# From one idea to a complete game

A one-line idea ("a pirate tycoon", "an anime battleground", "a horror elevator") is enough. What
separates a game from a grey prototype is a plan that names every part of the loop, then building
all of it in the right order. This skill is that plan.

## 1. Read the place first (5 minutes)

- `studio_info`, then `studio_tree` with enough depth to see services, folders, remotes and GUIs.
- `studio_grep` for `RemoteEvent`, `DataStore`, `Profile`, `ModuleScript`, the game's existing style.
- Never start a second framework. If the place already has services, remotes or a UI kit, extend them.
- If the place is empty, say so and create the structure in section 3.

## 2. Write the blueprint (one page, before any code)

Answer these in order; every answer becomes work:

1. **Fantasy**: what does the player do in the first 30 seconds? One sentence.
2. **Loop**: the repeated cycle, in 3-5 verbs (collect → sell → upgrade → unlock → repeat).
3. **Progression**: what grows (level, coins, pets, power), what gates the next step, what is the
   first meaningful goal (2-5 minutes) and the long one (hours).
4. **World**: spawn, play area, shops, quest givers, boundaries, lighting and mood.
5. **Systems**: list only what the loop needs. Typical: economy, inventory, upgrade, quest, round,
   combat, leaderboard, daily reward, save. Cross out everything else.
6. **Interfaces**: HUD, shop, inventory, upgrade panel, settings, reward popup. One focal point each.
7. **Content**: the first items, enemies, zones or quests, with real names, prices and numbers.
8. **Tests**: what a play test must prove (buy succeeds, balance drops, save survives rejoin, round
   ends, UI updates).
9. **Style**: three colours, one accent, one type scale, one icon family — from the brief, the
   reference images or the existing place.

Keep it short enough to fit in one `log_progress`-style message. If the user gave reference images,
they override guesses about layout and look; the blueprint still decides behaviour.

## 3. Structure before features

```
ServerScriptService/
  Boot.server.lua
  Services/Config.lua
  Services/DataService.lua
  Services/EconomyService.lua
  Services/<Loop>Service.lua
ReplicatedStorage/
  Shared/Net.lua
  Shared/Types.lua
  Shared/Catalogue.lua
StarterPlayer/StarterPlayerScripts/
  Controllers/HudController.lua
  Controllers/ShopController.lua
  Controllers/<Loop>Controller.lua
```

- `Net.lua` declares every remote once: `Net.event("Buy")`, `Net.func("GetProfile")`. Client and
  server require the same file, so names cannot drift.
- `Config.lua` holds prices, cooldowns, rewards, zone ids. No magic numbers in services.
- `DataService` owns the profile; every mutation goes through it and saves through one function.
- `Boot.server.lua` requires services in dependency order and exposes nothing global.

Create this skeleton with `studio_write_script` before writing gameplay. Empty modules that load are
better than one 600-line script.

## 4. Build in this order

1. **Data and economy** (server): profile shape, load/save, `addCoins`, `spend`, `grantItem`.
   Test with a play test that prints a profile before and after.
2. **The loop** (server): one service with explicit states, a `Heartbeat`-free design, and a
   `Changed` signal or attribute the UI can read. Test the transition, not the whole game.
3. **Remotes**: validate type, range, ownership and rate. The server decides every price and reward.
4. **HUD and one panel** (client): build with CreatorzUI, bind to server state, test at 1280x720 and
   phone landscape. A HUD that does not update is worse than no HUD.
5. **Content**: the first shop items, enemies or quests, with the numbers from the blueprint.
6. **Progression and retention**: upgrade costs, unlock gates, daily reward, leaderboard if the loop
   needs comparison.
7. **World and juice**: spawn, lighting, ambience, sounds, effects, small camera or UI motion.
8. **Polish pass**: empty states, error toasts, disabled buttons, loading, mobile touch targets,
   number formatting, no default grey frames.

After each step: `studio_playtest` with a probe that exercises exactly that step, read
`studio_output`, fix, then continue. Do not stack three untested systems.

## 5. Quality gates (all must pass before saying "done")

- [ ] The first 30 seconds work: spawn → see the goal → do the first action → get a reward.
- [ ] The loop can be repeated; the second action is faster or better than the first.
- [ ] The server owns currency, inventory, rewards and cooldowns; the client cannot grant itself
      anything.
- [ ] A rejoin restores progress; a DataStore failure is handled and logged.
- [ ] Every remote validates and is rate limited.
- [ ] HUD, shop and one panel open, close, update and fit a phone screen.
- [ ] Every interface uses CreatorzUI and Lucide icons, no default frames, no emoji icons.
- [ ] The place runs a full play test with no errors in `studio_output`.
- [ ] The summary lists what exists, what to try, and what is still missing.

## 6. When the user gives references

- Open every image before planning. Extract the palette (hex), the type scale, the corner radii,
  the spacing rhythm and the component shapes.
- Map each reference component to a CreatorzUI component; do not draw custom frames when a component
  already matches.
- Build the screen at 1280x720, compare with `studio_screenshot`, then fix alignment, padding,
  contrast and hierarchy. Repeat until it reads as the same design, not a cousin.
- If a reference is impossible (a font Roblox does not ship, a 3D illustration), say what you
  substituted and why.
