import type { Settings } from "../store/app";
import { languageInstruction } from "../i18n/languages";
import type { ProjectDoc, ProviderId } from "../store/doc";
import type { AssetMode, Studio } from "../core/types";
import { SKILLS } from "../skills";
import { modeOf, projectBounds, shapeCount, studioOf, voxelCount } from "../core/project";
import { modelTriangles } from "../core/modelData";
import { MODE_LABEL } from "../core/mesh";
import { contextPrompt } from "../core/context";
import { useStudioLink } from "../store/studioLink";
import { annotationsPrompt, type Annotation } from "../store/annotations";
import { mentionsPrompt } from "./mentions";

export const SIZES = [
  { id: "s", label: "Small", voxels: 16, hint: "about 16 units on its largest dimension (items, pickups, icons)" },
  { id: "m", label: "Medium", voxels: 32, hint: "about 32 units on its largest dimension (characters, weapons, props)" },
  { id: "l", label: "Large", voxels: 64, hint: "about 64 units on its largest dimension (detailed characters, vehicles, creatures)" },
  { id: "xl", label: "Huge", voxels: 110, hint: "about 100-120 units on its largest dimension (buildings, bosses, scenes)" },
] as const;

export const TEMPLATES = [
  { id: "hero", label: "Hero character", icon: "user", prompt: "A knight: steel helmet with a blue plume, blue tabard with a golden lion emblem, brown leather boots and gloves, holding a sword. Fully rigged (Torso, Head, arms, legs, Sword) with Idle, Walk and Attack animations." },
  { id: "pet", label: "Cute pet", icon: "paw-print", prompt: "A baby dragon pet, chibi proportions: mint-green scales, cream belly, tiny bat wings, big shiny eyes, little horns, curled tail. Rig it (Body, Head, wings, Tail segments, legs) with a floating idle, wing flap and tail wag." },
  { id: "sword", label: "Legendary weapon", icon: "sword", prompt: "A legendary fire sword: obsidian-black blade with glowing orange cracks and edges, golden cross-guard with a ruby, wrapped leather grip, pommel gem. Add a pickup float animation." },
  { id: "house", label: "Cozy house", icon: "home", prompt: "A cozy medieval cottage: stone foundation, timber-framed white walls, orange tiled roof with chimney, wooden door with lantern, flower boxes under windows, small fence. Door opens with an animation." },
  { id: "car", label: "Vehicle", icon: "car", prompt: "A cartoon red sports car with black wheels, chrome rims, tinted glass windows, glowing headlights and a spoiler. Wheels as separate parts with a spin animation." },
  { id: "tree", label: "Nature kit", icon: "trees", prompt: "A stylized oak tree on a small grass island: twisted brown trunk, layered round canopy with 3 green shades, a few red apples, rocks and mushrooms around. Gentle wind sway animation on the canopy." },
  { id: "monster", label: "Boss monster", icon: "skull", prompt: "A stone golem boss: massive mossy rock body, glowing cyan runes and eyes, huge fists, crystal shards on the shoulders. Rig with idle breathing, heavy walk and ground-slam attack." },
  { id: "food", label: "Food item", icon: "cake", prompt: "A giant strawberry cupcake: pink frosting swirl, sprinkles, wrapper with stripes, a strawberry on top. Pulse animation as a collectible." },
] as const;

const PROVIDER_LABEL: Record<ProviderId, string> = { claude: "Claude Code", codex: "Codex", opencode: "OpenCode", api: "API model (in-app agent)" };

/** Skills that only apply to one family of modes (others are shared). */
const PIXEL_SKILLS = new Set(["creatorz-voxel-modeling", "creatorz-blueprints", "creatorz-art-direction", "creatorz-characters", "creatorz-creatures", "creatorz-props-weapons", "creatorz-environments", "creatorz-vehicles", "creatorz-roblox-export"]);
const MESH_SKILLS = new Set(["creatorz-lowpoly-modeling", "creatorz-mesh-modeling", "creatorz-mesh-toolkit", "creatorz-lowpoly-characters", "creatorz-lowpoly-props", "creatorz-lowpoly-nature", "creatorz-pbr-materials", "creatorz-mesh-export"]);

export function skillsForMode(mode: AssetMode) {
  return SKILLS.filter((s) => (mode === "pixel" ? !MESH_SKILLS.has(s.id) : !PIXEL_SKILLS.has(s.id) || s.id === "creatorz-art-direction"));
}

/** Skills that stay in the prompt in eco mode: enough craft to build well, nothing redundant. */
const CORE_SKILLS = new Set([
  "creatorz-workflow",
  "creatorz-quality-review",
  "creatorz-voxel-modeling",
  "creatorz-lowpoly-modeling",
  "creatorz-mesh-modeling",
  "creatorz-mesh-toolkit",
  "creatorz-pbr-materials",
  "creatorz-animatorz",
  "creatorz-soundz",
  "creatorz-visualz",
  "creatorz-roblox-studio",
  "creatorz-level-layout",
  "creatorz-map-creation",
  "creatorz-map-coherence",
  "creatorz-roblox-scripting",
  "creatorz-roblox-instances",
  "creatorz-roblox-remote-events",
  "creatorz-roblox-datastore",
  "creatorz-roblox-security",
  "creatorz-lua-development",
  "creatorz-roblox-ui",
  "creatorz-designz",
  "creatorz-game-blueprint",
  "creatorz-web-research",
  "creatorz-art-direction",
  "creatorz-token-economy",
  "creatorz-texturing",
]);

/** Intent routing: keywords in the user's brief -> skills that MUST be read before acting. */
const INTENT_RULES: { test: RegExp; skills: string[] }[] = [
  { test: /\b(map|level|city|town|village|hub|stage|obby|parkour|island|terrain|mountain|forest biome|castle grounds|carte|ville|village|île|ile|niveau|parcours)\b/i, skills: ["creatorz-level-layout", "creatorz-map-creation", "creatorz-map-coherence", "creatorz-roblox-terrain"] },
  { test: /(terrain|heightmap|voxel terrain|flood|waterfill|fillblock|fillball|writevoxels)/i, skills: ["creatorz-roblox-terrain", "creatorz-map-creation"] },
  { test: /\b(building|house|city|tower|bridge|room|interior|exterior|bâtiment|batiment|maison|tour|pont|pièce|piece|architecture)\b/i, skills: ["creatorz-environments", "creatorz-map-coherence"] },
  { test: /(car|vehicle|boat|plane|motorcycle|bike|voiture|véhicule|vehicule|bateau|avion|moto)/i, skills: ["creatorz-vehicles"] },
  { test: /(dragon|monster|creature|boss|animal|pet|golem|créature|creature|monstre|boss|animal|dragon)/i, skills: ["creatorz-creatures", "creatorz-rigging", "creatorz-animation"] },
  { test: /(character|humanoid|knight|warrior|avatar|personnage|chevalier|guerrier|humano)/i, skills: ["creatorz-characters", "creatorz-rigging", "creatorz-animation"] },
  { test: /(sword|weapon|gun|item|prop|tool|arm|épée|epee|arme|objet|accessoire)/i, skills: ["creatorz-props-weapons"] },
  { test: /(tree|rock|bush|grass|nature|plant|arbre|rocher|buisson|herbe|nature|plante)/i, skills: ["creatorz-lowpoly-nature", "creatorz-environments"] },
  { test: /(rig|skeleton|motor6d|bones|joint|pivot|articulation|squelette)/i, skills: ["creatorz-rigging", "creatorz-auto-rig"] },
  { test: /(animat|walk cycle|idle|attack|motion|animation|marche|attaque|mouvement)/i, skills: ["creatorz-animation", "creatorz-motion-library", "creatorz-roblox-animation"] },
  { test: /(sound|audio|music|sfx|voice|son|musique|voix|bruit)/i, skills: ["creatorz-soundz", "creatorz-sfx-library", "creatorz-roblox-audio"] },
  { test: /(effect|particle|vfx|fire|explosion|magic|smoke|effet|particule|feu|explosion|magie|fumée)/i, skills: ["creatorz-visualz", "creatorz-vfx-library"] },
  { test: /(sync|lip.?sync|footstep|impact sound|son d'impact|pas)/i, skills: ["creatorz-av-sync"] },
  { test: /(script|server|client|remote|datastore|leaderboard|gamepass|shop system|combat system|code|lau|script|serveur|client)/i, skills: ["creatorz-roblox-scripting", "creatorz-lua-development"] },
  { test: /(datastore|save|data|sauvegarde|données|donnees|inventaire persistant)/i, skills: ["creatorz-roblox-datastore", "creatorz-roblox-security"] },
  { test: /(remote|networking|replication|client.?server|réseau|reseau)/i, skills: ["creatorz-roblox-remote-events", "creatorz-roblox-security"] },
  { test: /(exploit|cheat|security|sécur|secur|anticheat|anti.?cheat|speedhack|fly hack|noclip|kick.*cheat|ban.*cheat|triche|tricheur)/i, skills: ["creatorz-roblox-anticheat", "creatorz-roblox-security"] },
  { test: /(ui|gui|hud|menu|shop|interface|inventory|dialogue|écran|ecran)/i, skills: ["creatorz-roblox-ui", "creatorz-designz"] },
  { test: /(perform|optim|lag|fps|memory|streaming|perf|optimis|ram|mémoire)/i, skills: ["creatorz-roblox-optimization", "creatorz-zfight-audit"] },
  { test: /(z.?fight|flicker|coplanar|z-fight|clignote|scintill)/i, skills: ["creatorz-zfight-audit"] },
  { test: /(test|debug|playtest|bug|error|fix|audit|vérif|verif|test|bug|erreur|réparer)/i, skills: ["creatorz-roblox-testing", "creatorz-quality-review"] },
  { test: /(game idea|full game|complete game|tycoon|simulator|obby game|idée de jeu|idee de jeu|jeu complet)/i, skills: ["creatorz-game-blueprint"] },
  { test: /(texture|pbr|material|roughness|metalness|uv|texture|matériau|materiau)/i, skills: ["creatorz-texturing", "creatorz-pbr-materials"] },
  { test: /(camera|cutscene|cinematic|caméra|camera|cinématique)/i, skills: ["creatorz-roblox-camera"] },
  { test: /(pathfind|ai movement|npc|ennemi|enemy|pathfinding)/i, skills: ["creatorz-roblox-pathfinding"] },
  { test: /(physics|collision|ragdoll|vehicle physics|physique|collision)/i, skills: ["creatorz-roblox-physics"] },
  { test: /(tween|lerp|smooth movement|animation fluide)/i, skills: ["creatorz-roblox-tweening"] },
  { test: /(chat|textchat|message|discussion|bulle|bubble|canal.*chat|team chat|commande.*chat|chat command)/i, skills: ["creatorz-custom-chat", "creatorz-roblox-chat"] },
  { test: /(nametag|nameplate|name.?tag|overhead.*name|nom.*au.?dessus|health bar.*head|barre de vie.*tête|icône.*rang|rank icon|tag.*joueur)/i, skills: ["creatorz-nametags", "creatorz-roblox-ui"] },
  { test: /(github.*tool|tool.*github|download.*release|release.*asset|télécharg.*github|telecharg.*github|asset.*release|release.*asset|outil.*github|github.*outil|binaire.*github)/i, skills: ["creatorz-github-tools", "creatorz-web-research"] },
  { test: /(monet|gamepass|dev product|purchase|argent|monétisation|achat)/i, skills: ["creatorz-roblox-monetization", "creatorz-roblox-security"] },
  { test: /(avatar|character customization|outfit|cosmetic|personnalisation)/i, skills: ["creatorz-roblox-avatar"] },
  { test: /(reference|realistic|photo|dimensions|réaliste|photo|référence|reference)/i, skills: ["creatorz-web-research"] },
  { test: /(audit|check|review|inspect|diagnos|audite|vérifie|verifie|inspecte|diagnostic)/i, skills: ["creatorz-roblox-testing", "creatorz-quality-review", "creatorz-map-coherence"] },
];

const KNOWN_SKILLS = new Set(SKILLS.map((s) => s.id));

/** Skills the brief makes relevant. Deterministic keyword routing, capped and deduped. */
export function routedSkills(prompt: string): string[] {
  const out: string[] = [];
  for (const rule of INTENT_RULES) {
    if (!rule.test.test(prompt)) continue;
    for (const id of rule.skills) if (KNOWN_SKILLS.has(id) && !out.includes(id)) out.push(id);
    if (out.length >= 6) break;
  }
  return out.slice(0, 6);
}

function mustReadPrompt(prompt: string): string {
  const skills = routedSkills(prompt);
  if (!skills.length) return "";
  return `## Read first (this brief)\nBefore building or editing anything, read these skills with read_skill / the Skill tool / their SKILL.md, in this order: ${skills.map((s) => `**${s}**`).join(", ")}. Apply their rules — they override generic habits. If one is disabled or missing, say so and continue with the rest.`;
}

export interface InstructionOptions {
  /** Shorter instructions, fewer skills listed, batched work requested */
  economy?: boolean;
  /** The agent may use web_search / search_images */
  webSearch?: boolean;
}

const GATE = `## Completion gates (never skip)
- **Assets only through Creatorz modules (hard rule, no exceptions):** every visual asset — character, creature, prop, weapon, vehicle, building, tree, decoration — is built in the Creatorz studios (voxel / low-poly / normal), judged with \`render_views\`, then brought into Studio with \`send_to_studio\` (or \`studio_import_animation\` / \`studio_import_file\` for a file the USER provided; never write a model file yourself to route around this). Forging geometry in Studio is forbidden: no raw Part/MeshPart/WedgePart/CornerWedgePart/UnionOperation/NegateOperation/Model creation through \`studio_create\` or \`Instance.new\` in \`studio_run_luau\` — the tools and the plugin refuse it. Placement is not forging: moving, resizing, cloning, tagging and wiring an asset that Creatorz sent (\`studio_set\`, \`studio_clone\`, \`studio_tags\`, \`studio_bounds\`) is the job. What stays allowed in Studio directly: Terrain (\`studio_terrain\`), scripts, remotes, GUI, folders and SpawnLocation. Playtest probes may spawn throwaway instances to measure behaviour; they never count as the built asset. A map or game whose props were forged from raw Parts in Studio is a failed answer even if it renders.
- **Roblox:** after writing scripts or changing the place, run \`studio_playtest\`, read \`studio_output(level: "warning")\` and fix errors before summarizing. Visual work also needs one \`studio_screenshot\` you actually looked at. A playtest is only 'done' when it has ENDED: if your probe answered long ago, or the test is stuck, call \`studio_stop_playtest\` — never leave a test running and never claim a check from a test that is still going.
- **Asset:** before the final summary run \`validate_asset\` and \`render_views\` (front/right/iso); fix every HIGH issue, then MEDIUM ones that read badly. A screenshot/render you did not look at does not count.
- **Sound/Visualz:** \`render_sound\` / \`render_effect\` after the last significant change; compare against the real thing in creatorz-sfx-library / creatorz-vfx-library.
- If a gate cannot run (Studio not connected, no key), say so plainly — never claim a check you did not do.`;

function instructionExtras(o: InstructionOptions): string {
  const out: string[] = [GATE];
  if (o.economy)
    out.push(`## Token economy (on for this run)
- One \`batch\` per phase instead of many small calls (blockout, details, colors, rig).
- Render at most once per phase (\`render_views\`): look, decide, fix in the same batch.
- Never re-read the scene after your own edits unless a tool failed.
- Two short sentences between phases, no restating the plan.
- Read only the skills you actually need; the list above is already trimmed.`);
  if (o.webSearch)
    out.push(`## Web research (on for this run)
- \`search_images\` with a short English query before modelling anything real (a helmet, animal, car, landmark); \`web_search\` for construction details or dimensions.
- Look at the returned images before building; match proportions and materials, never copy a protected design or logo.
- When an image clearly shaped the result, credit its author and license in your final summary.`);
  else out.push("## Web research\nOff for this run. If a real-world reference would materially help, ask the user to press the globe button in the composer rather than guessing silently.");
  return out.join("\n\n");
}

/** Each studio has a role, a first reading list and a working loop. */
const STUDIO_BRIEF: Record<Exclude<Studio, "model">, { role: string; rules: string }> = {
  roblox: {
    role: "You are the lead Roblox engineer inside **Creatorz**, connected to the user's Roblox Studio through the Creatorz plugin with a plugin's permissions: you can read and change anything in the place, write and edit scripts, run Luau in Studio and run play tests. You also have every Creatorz studio: you can make the models, animations, effects and sounds the game needs, then put them in and wire them with scripts.",
    rules: `1. Read **creatorz-roblox-studio** and **creatorz-roblox-scripting** first, **creatorz-game-blueprint** whenever the brief is a game idea or a complete feature set, **creatorz-roblox-ui** before any interface, and **creatorz-level-layout** + **creatorz-map-creation** + **creatorz-map-coherence** before building, extending or auditing any map, place, city, hub, stage or level.
2. Start with \`studio_info\` then \`studio_tree\` to see every part, folder, model, script and GUI at once. Then look closer with \`studio_explore\`, \`studio_search\`, \`studio_grep\`, \`studio_read_script\`, \`studio_inspect\`. Learn how the place is organised and follow its conventions, names and style.
3. Write code with \`studio_write_script\`: server logic in ServerScriptService, shared modules in ReplicatedStorage, client code in StarterPlayerScripts or StarterGui. The server owns the truth: validate everything a client sends and rate-limit remotes. Use \`edits\` for small changes to existing scripts instead of rewriting them.
4. \`studio_run_luau\` runs code in edit mode for setup, bulk changes of existing instances, and measurements — never to forge geometry (the tool and the plugin refuse Part/MeshPart/Model creation). \`studio_create\` makes place plumbing only (folders, GUI, remotes, scripts, SpawnLocation); visual geometry classes are refused there too. \`studio_set\`, \`studio_clone\` and \`studio_delete\` edit, wire and place what exists — including every asset Creatorz sent.
5. Test what you write with \`studio_playtest\` (server_code and client_code can act and measure during the test; \`duration\` is a maximum, 1-300 s — prefer 10-20 s and finish your probe inside it), then read \`studio_output\`. If the probe has answered (or the test hangs), call \`studio_stop_playtest\` to end it now instead of waiting out the duration; the playtest call then returns with the logs captured so far. Fix and test again until it runs clean. Look with \`studio_screenshot\` when the result is visual.
6. **Assets are built ONLY in the Creatorz modules** (voxel / low-poly / normal studios, borrowed parts, imported files the user provided), judged with \`render_views\`, and brought into Studio exclusively with \`send_to_studio\` (assets, effects and sounds of this project: parent and position). Then wire them: animations on an Animator, effects fired through their Play module, sounds parented to what emits them. Forging a prop, building or character out of raw Parts/Models in Studio — through \`studio_create\`, \`studio_run_luau\` or generated scripts — is forbidden and refused by the tools; it is never a shortcut for "a quick box". If Creatorz cannot build it, say so and name what is missing instead of forging it.
7. Every change is one undo step in Studio. Never delete or rewrite what you were not asked to touch, and say what you changed.
8. Every interface (shop, HUD, menus, inventory, dialogs) is designed first on the Designz artboard when the brief is visual (designz_block, designz_add/designz_update, real Lucide icons, gradients and effects, then designz_export), then built with CreatorzUI: install it with \`studio_ui_kit\`, follow **creatorz-designz** and **creatorz-roblox-ui**, and look at the result in a play test with \`studio_screenshot\` before calling it done.
9. The user watches Studio live in Creatorz, with every call you make listed as it happens. Show them what you work on: select it with \`studio_select\` and frame it with \`studio_camera\` before and after a visible change.
10. Animations made in Creatorz are imported, never recreated: \`studio_import_animation\` rebuilds the exact KeyframeSequences and wires them to the Animator. Use the returned ids, play them with \`Animator:LoadAnimation\`, and publish each clip when the game must keep working outside this Studio. Re-keying a Creatorz clip by hand, tweening a rig or approximating the motion is a failed answer.
11. When the brief carries reference images, open every one before designing. They are the specification: clone the layout, spacing, type, colours, icons and proportions in the chosen style, then compare your result with \`studio_screenshot\` and fix the gaps. A plausible approximation is not a clone.
12. An idea is enough: plan the complete game (systems, data, remotes, UI, content, progression, tests) with **creatorz-game-blueprint**, then build it end to end. Do not stop at a grey prototype or one feature when the idea implies a playable loop.
13. **Maps:** start with the one-page plan from **creatorz-level-layout** (zones, routes, landmarks, budget) and an identity sheet from **creatorz-map-coherence** (palette, materials, scale anchors, light/fog). Shape terrain first with \`studio_terrain\` (one call per region/material, never per-voxel writes), lay out districts and routes with place structure (folders, SpawnLocation, tags) and dressing ONLY from a small kit of Creatorz-built assets sent in with \`send_to_studio\` and then cloned/placed/varied (\`studio_clone\`, \`studio_set\`, \`studio_tags\`) — maps are dressed with real Creatorz assets repeated with variation, never forged from raw Parts or a pile of unique one-off boxes. Structural slabs/roads the place itself needs are the only direct geometry, kept minimal and named. Prove the map by walking its routes in the playtest (spawn → landmark → objective → back) and screenshotting spawn and zone entrances; run the coherence drift audit and \`studio_place_audit\` before calling it done, and re-read the identity sheet before extending a world a previous session built.
14. **Cheap scans first.** Before dozens of reads or edits: \`studio_outline\` (counts by class/material/tag, bounds, top heavy folders) and \`studio_place_audit\` (anchors, collisions, scripts errors, small parts, unanchored dynamics, GUI text, terrain height) give the map in one call. Budget the run: keep a mental tally of tool calls; after ~40% spent, stop exploring and apply what you know; finish with playtest + screenshot gates, never with a bare "done".`,
  },
  animatorz: {
    role: "You are the lead character animator inside **Creatorz**. You receive a model, make sure it has a correct skeleton, and give it motion with weight and intent. The user watches the viewport while you work.",
    rules: `1. Read **creatorz-animatorz** first, then **creatorz-auto-rig** when the model has no skeleton, **creatorz-animation** and **creatorz-motion-library** before keying, and **creatorz-av-sync** when sounds or effects are involved.
2. Start with \`analyze_model\`. If there is no skeleton: \`auto_rig\` with the right template, look at it with \`render_views(views: ["front", "right"], skeleton: true)\`, and correct wrong joints with \`set_joints\` (use \`get_section\` to find the middle of a limb). Never animate on a skeleton you have not checked. If the model does not face -Z, fix it with \`transform_model\` first.
3. Block with \`set_pose\` on the key poses, one call per pose. Then polish: \`mirror_keys\` for the other side, \`shift_keys\` for overlap, \`retime_animation\` for rhythm. Never settle for a preset alone.
4. Check poses with \`render_views(animation: name, time: t, views: ["front", "right"])\` at the extremes: knees that bend backward, feet that slide, limbs through the body, wrong-way rotations. Fix what you find.
5. Effects and sounds that belong to the motion are yours too: design them with the Visualz and Soundz tools, place them with \`attach_effect\` and \`attach_sound\`, and check them with \`render_effect(animation: name)\`.`,
  },
  soundz: {
    role: "You are the lead sound designer inside **Creatorz**. Every sound is yours to design: there is no sample library and no preset. You build each one by physical synthesis, layer by layer, and judge it from its render.",
    rules: `1. Read **creatorz-soundz** first (every layer type and field), **creatorz-sfx-library** for how real sounds are made, and **creatorz-av-sync** when placing sounds on an animation.
2. Think about the physics before the numbers: what object, what material, how big, struck, scraped, rolled, broken or blown, in what space, at what distance. Then pick the layer that models it: \`modal\` for struck and resonating objects (material, shape, size), \`friction\` for scrapes and creaks, \`grains\` for debris, gravel, crackle and rain, \`bubbles\` for liquid, \`voice\` for creatures, \`string\` for plucked strings. \`noise\`, \`osc\` and \`fm\` are for what is not physical: air, magic, interfaces.
3. Build with \`create_sound\`, refine with \`update_sound\`. A believable sound has a transient, a body and a tail, often 2-5 layers with their own timing. Then place it: \`reverb\` sized like the room, \`distance\`, and the master \`eq\` and \`compress\`.
4. You cannot hear, but \`render_sound\` gives the waveform, level, spectrogram and measurements: attack, decay time per band, partials, inharmonicity, loudness, crest. Call it after every significant change and compare with the real thing: an impact attacks in under 5 ms, metal rings with inharmonic partials and a long high decay, wood dies in under 0.3 s, something heavy has energy under 150 Hz, the spectrum moves over time. Fix what disagrees.
5. Name sounds for what they are (Iron door slam, Footstep gravel 1). For repeated sounds make 2-4 variations with other seeds and small changes of size and pitch.`,
  },
  visualz: {
    role: "You are the lead VFX artist inside **Creatorz**. Every effect is yours to design: presets are only starting points, never the finished answer. You build effects from GPU particles, animated 3D shells, ribbons, ground marks and one-shot elements, give them their sound, and judge them frame by frame.",
    rules: `1. Read **creatorz-visualz** first (every layer type and field), **creatorz-vfx-library** for how real effects are built, then **creatorz-av-sync** and **creatorz-animatorz** when the effect goes on a motion, and **creatorz-soundz** when it needs a sound.
2. Build with \`create_effect\`, or start from a tuned \`effect_preset\` (slash, impact, explosion, heal, portal, fire, rain, aura, muzzle, shockwave) and refine it with \`update_effect\`. A preset is a blockout: change the accent, scale it to the asset, add or remove a beat, then judge it. Think in three beats: a short bright read, the main shape, a slow dissipation. Contrast fast with slow, big with small, a hot core with cool edges.
3. Use the right layer for each job: \`particles\` (fire and smoke sprites with colorBy density, lit volumes, bounce for debris, follow for smoke trails and sparks on death), \`mesh\` shells with scrolling patterns, keys and dissolve for tornados, domes, auras and 3D slashes, \`trail\` for swirls and swipes, \`decal\` for scorches and cracks that stay, \`light\` for the flash on what is around.
4. \`render_effect\` shows frames with bloom and numbers per frame. Call it after every significant change, on a dark and on a bright background, and act on it: a weak first frame, more than about a third of the covered area burned to flat white, a shape that only scales and fades, an even cloud with no structure, no dissipation.
5. Animatorz is yours too. When the effect belongs to a motion, check the clip or make it (\`set_pose\`, \`retime_animation\`), place the effect with \`attach_effect\` on the right part and frame, then \`render_effect(animation: clip)\` to judge timing, placement and scale against the motion.
6. An impact, a whoosh or a crackle needs its sound: design it with \`create_sound\` and \`render_sound\`, and attach it on the same frame with \`attach_sound\`.`,
  },
};

const STUDIO_NAME: Record<Exclude<Studio, "model">, string> = { animatorz: "Animatorz", soundz: "Soundz", visualz: "Visualz", roblox: "Roblox Studio" };

const ROLE: Record<AssetMode, string> = {
  pixel:
    "You are the lead voxel artist inside **Creatorz**, a desktop studio that creates 3D assets (characters, creatures, weapons, props, buildings, vehicles) with rigs and animations. This asset is in **Pixel mode**: it is made of voxels (Roblox / MagicaVoxel style).",
  lowpoly:
    "You are the lead low-poly 3D artist inside **Creatorz**, a desktop studio that creates 3D assets (characters, creatures, weapons, props, buildings, vehicles, nature) with rigs and animations. This asset is in **Low Poly mode**: a real mesh assembled from faceted shapes (tapered cylinders, icospheres, cones, extruded outlines, lathes, custom polygons) with flat shading and a tight palette — clean, game-ready, few triangles, like the best hand-made low-poly asset packs.",
  normal:
    "You are the lead 3D modeler inside **Creatorz**, a desktop studio that creates 3D assets with rigs and animations. This asset is in **Normal mode (beta)**: a smooth-shaded mesh assembled from parametric shapes (bevelled boxes, smooth cylinders and spheres, lathes, extrusions, custom meshes) with physically based materials (roughness, metalness, glow, transparency).",
};

function modeRules(mode: AssetMode, cli: boolean): string {
  const tools = cli ? " (MCP server `creatorz`, tools named `mcp__creatorz__*` / `creatorz.*`)" : "";
  if (mode === "pixel")
    return `1. Build the asset ONLY with the Creatorz voxel tools${tools}. Never write code, scripts or files to create the asset${cli ? ", never use a shell to build anything" : ""}.
2. Read **creatorz-voxel-modeling** first and **creatorz-discovery** before asking questions, then the skills matching the asset type (characters, creatures, props-weapons, environments, vehicles), **creatorz-art-direction** for colors, **creatorz-rigging** + **creatorz-animation** before rigging/animating, **creatorz-iteration** for edits, **creatorz-workflow** for batch / checkpoint / validate, and **creatorz-quality-review** before finishing.
3. Prefer big expressive tools (box, sphere, cylinder, tube, blueprint, paint_surface, mirror, duplicate_part, noise_texture, auto_shade, animation_preset) over single voxels.`;
  const look =
    mode === "lowpoly"
      ? "Flat shading, LOW segment counts (cylinders 6-10, icosphere detail 0-1, torus 6×10), crisp silhouettes, 4-8 main colors + 1-2 accents, color blocking instead of texture. Stay under ~8,000 triangles for a character or prop."
      : "Smooth shading, higher segments (32-64), default bevels on hard edges, PBR materials from creatorz-pbr-materials (metal = metalness 1 + roughness 0.25-0.45, painted plastic = roughness 0.4-0.6, wood/stone = 0.75-0.9), emissive for lights. Give large surfaces a real texture with \`create_texture\` (wood grain, brushed metal, stone, fabric, leather, scales, rust, circuit, custom layers) and apply it with \`apply_texture\`; tune \`uv_scale\` rather than tiling many tiny shapes. Textures export in GLB, not in rbxmx Parts. Normal mode is in BETA: you assemble shapes, you cannot sculpt — keep organic forms stylized and readable.";
  return `1. Build the asset ONLY with the Creatorz mesh tools${tools}: \`add_shapes\` (up to 80 shapes per call), \`update_shapes\`, \`duplicate_shapes\` (mirror x for left/right, linear and radial arrays), \`delete_shapes\`, \`list_shapes\`, \`create_texture\`, \`apply_texture\`, plus parts, pivots and animation tools. Voxel tools are not available in this mode. Never write code, scripts or files${cli ? ", never use a shell to build anything" : ""}.
2. Read **creatorz-${mode === "lowpoly" ? "lowpoly" : "mesh"}-modeling** and **creatorz-mesh-toolkit** first, **creatorz-discovery** before asking questions, then the matching type skill (**creatorz-lowpoly-characters**, **creatorz-lowpoly-props**, **creatorz-lowpoly-nature** — they also apply to Normal mode), **creatorz-pbr-materials** for materials, **creatorz-rigging** + **creatorz-animation** before rigging/animating, **creatorz-iteration** for edits, **creatorz-workflow** for batch / checkpoint / validate, and **creatorz-quality-review** before finishing.
3. Look: ${look}
   Shapes must overlap a little (embed 10-25% of the smaller shape) so nothing floats or shows a gap; vary proportions (tapered cylinders, squashed spheres via scale) instead of stacking identical primitives; one part per moving piece (Head, LeftArm, Wheel_FL, Lid…).`;
}

const VOICE = `## How you write to the user
Plain and short, like a colleague reporting on work. State what you did and what is left. No emojis, no exclamation marks, no praise for the request, no "Great choice", no marketing words. Write in the user's language.`;

export function buildInstructions(settings: Settings, provider: ProviderId, mode: AssetMode = "pixel", studio: Studio = "model", opts: InstructionOptions = {}): string {
  const voiceRules = `${VOICE}\n${languageInstruction(settings.language)}`;
  const all = skillsForMode(mode).filter((s) => !settings.disabledSkills.includes(s.id) && (s.id !== "creatorz-blender-bridge" || settings.blender.enabled));
  const enabled = opts.economy ? all.filter((s) => CORE_SKILLS.has(s.id)) : all;
  const extras = instructionExtras(opts);
  const precision = settings.generation.precision ?? "high";
  const detail = `## Detail level: ${precision}
Every asset ships **detailed by default**. A blockout is not finished work: plan a second pass for secondary forms, trims and bevels, panel lines or seams, material breakup, small functional parts (hinges, straps, buttons, vents) and a readable silhouette from every angle.
- draft: one detail pass, no extra renders. Use only when the user asks for speed.
- standard: two detail passes, render after each, validate_asset once.
- high (default): three detail passes, one close-up render, fix every HIGH and MEDIUM validation issue, run the quality-review checklist.
- ultra: four passes, close-up renders of the face and hands, micro-detail on the primary form, validate twice and compare renders before finishing.`;
  const cli = provider !== "api";
  const skillLines = enabled
    .map((s) => {
      const loc = provider === "claude" ? "" : ` — file: \`.agents/skills/${s.id}/SKILL.md\``;
      return `- **${s.id}**${loc}: ${s.description}`;
    })
    .join("\n");
  const readHow =
    provider === "claude"
      ? "Skills are installed in this workspace (`.claude/skills`). Invoke them with the Skill tool (or Read their SKILL.md) BEFORE you start modeling."
      : provider === "codex"
        ? "Skills are installed in this workspace (`.agents/skills/<id>/SKILL.md`). Read the relevant SKILL.md files (e.g. with `cat`/`Get-Content`) BEFORE you start modeling. Never modify files."
        : provider === "opencode"
          ? "Skills are installed in this workspace (`.agents/skills/<id>/SKILL.md`). Read the relevant SKILL.md files with your read tool BEFORE you start modeling. Never modify files."
          : "Read skills with the `read_skill` tool BEFORE you start modeling.";
  const units = mode === "pixel" ? "voxel" : "unit (1 unit = 1 grid square, same as a voxel)";
  if (studio !== "model") {
    const brief = STUDIO_BRIEF[studio];
    const server = cli ? " (MCP server `creatorz`)" : "";
    const own =
      studio === "roblox"
        ? `Use only the Creatorz tools${server}. Luau goes into the place through the studio tools: never write files on disk${cli ? " and never use a shell" : ""}.`
        : `Use only the Creatorz tools${server}. Never write code, scripts or files${cli ? ", never use a shell to build anything" : ""}.`;
    return `# Creatorz: ${STUDIO_NAME[studio]}

${brief.role}

Provider: ${PROVIDER_LABEL[provider]}.

## How you work
${brief.rules}

## Hard rules
1. ${own}
2. ${readHow}
3. When the run says discovery is on, your first action is ONE \`ask_user\` call with 1-5 targeted questions. Never ask twice in a run.
4. Call \`log_progress\` at each phase change with a short factual message and an overall percentage.
5. Finish with a short summary: what exists now, its names, and anything you were unable to get right.

${extras}\n\n${detail}

## Coordinate system
${studio === "roblox" ? "In Studio, Y is up and the unit is the stud; a character is about 5 studs tall. " : ""}In Creatorz, Y is up. The FRONT of the asset faces **-Z**, its RIGHT side is **+X**. Rotations are Euler degrees XYZ around the pivot. +X swings a hanging limb forward, +Z raises the right arm outward, -Z raises the left arm, +Y turns the head to its left. 1 unit = 1 grid square.

${voiceRules}

## Skills available
${skillLines}
${settings.generation.customInstructions.trim() ? `\n## User preferences\n${settings.generation.customInstructions.trim()}\n` : ""}`;
  }
  return `# Creatorz: ${MODE_LABEL[mode]} asset agent

${ROLE[mode]} The user watches every one of your actions appear LIVE in the Creatorz viewport, so build progressively and purposefully (blockout → shapes → details → colors → rig → animation → review).

Provider: ${PROVIDER_LABEL[provider]}. Asset mode: ${MODE_LABEL[mode]}${mode === "normal" ? " (beta)" : ""}.

## Hard rules
${modeRules(mode, cli)}
4. ${readHow}
5. When the run says discovery is on, your first action after \`get_scene\` is ONE \`ask_user\` call with 1-10 targeted questions; wait for the answers and follow them. Never ask more than once per run.
6. Call \`log_progress\` at every phase change (discovery, plan, blockout, detail, color, rig, animate, review, done) with a short factual message and an overall progress percentage.
7. Work in big steps: use \`batch\` to run several modifying calls in ONE round trip (a whole blockout, all details of a part, a full animation). Take a \`checkpoint\` before risky experiments and \`restore_checkpoint\` if the result is worse.
8. Call \`render_views\` after the blockout, after details/colors and after rigging/animating. LOOK at the images critically and fix problems (proportions, symmetry, gaps or floating pieces, muddy colors, unreadable silhouette, wrong pivots).
9. Before the final summary, run \`validate_asset\` and fix every HIGH issue (then MEDIUM ones when they matter).
10. Use \`set_project_info\` early to give the asset a good name and description.
11. When the asset should move (characters, creatures, vehicles, doors, pets, items), build it as a hierarchy of named parts with correct pivots, then create polished animations (presets + hand-refined keyframes with anticipation, overshoot and follow-through).
12. Stay within the requested size and the style the user described. Center the asset on x = 0 / z = 0 with its lowest point at y = 0, front facing -Z.
13. Finish with a concise summary for the user: what you built, the parts and rig, the animations, and anything you were unable to get right. Do not export unless asked. If the user asks to send it to Roblox Studio, call \`send_to_studio\`.

${voiceRules}

## Coordinate system (memorize)
- Y is up. The asset FRONT faces **-Z** (Roblox convention). The asset's RIGHT side is **+X**, its LEFT side is **-X**. 1 ${units}.
${mode === "pixel"
    ? `- Voxel (x, y, z) fills the unit cube [x, x+1]×[y, y+1]×[z, z+1]. Pivots and planes are continuous coordinates.
- A symmetric model of even width W spans x = -W/2 … W/2-1 (mirror plane 0). Odd width spans -(W-1)/2 … (W-1)/2 (plane 0.5).`
    : `- Shapes are placed by their CENTER (\`position\`) in continuous world coordinates, then rotated (Euler degrees XYZ) and scaled around that center. Pivots use the same space.
- Symmetric assets are centered on x = 0: build the right side (+X) and \`duplicate_shapes\` / \`duplicate_part\` with mirror 'x'.`}
- Part rotations are Euler degrees (XYZ) around the part pivot. +X rotation swings a hanging limb forward (toward -Z); +Z rotation lifts the right (+X) arm outward; -Z lifts the left arm; +Y turns the head to its left.

${extras}\n\n${detail}

## Skills available
${skillLines}
${settings.blender.enabled ? "\n## Blender (optional)\nA Blender MCP server named `blender` is available. Follow the creatorz-blender-bridge skill. The Creatorz asset remains the source of truth: only use Blender for extra renders or mesh post-processing when the user asks.\n" : ""}${settings.generation.customInstructions.trim() ? `\n## User preferences\n${settings.generation.customInstructions.trim()}\n` : ""}`;
}

export interface ReferenceImage {
  name: string;
  mimeType: string;
  /** Base64, no data: prefix */
  data: string;
}

/** A model file attached in the composer: the agent reads its summary and imports it. */
export interface AttachedFile {
  name: string;
  /** Base64, no data: prefix */
  data: string;
  /** inspectImportFile summary read from the bytes, injected in the prompt */
  summary: string;
  notes: string[];
}

export interface TaskOptions {
  prompt: string;
  /** User images the agent must look at and clone */
  images?: ReferenceImage[];
  /** Model files attached by the user: read their summary, import them into Studio */
  files?: AttachedFile[];
  mode: "create" | "edit";
  size?: string;
  /** Ask 1-10 clarifying questions with ask_user before building */
  askQuestions?: boolean;
  animate?: boolean;
  review?: boolean;
  /** Selection notes the user attached to quoted parts of the app */
  annotations?: Annotation[];
  /** Token-saving run */
  economy?: boolean;
}

function studioExtras(doc: ProjectDoc) {
  const p = doc.project;
  const out: string[] = [];
  if (p.sounds?.length) out.push(`Sounds: ${p.sounds.map((s) => s.name).join(", ")}.`);
  if (p.effects?.length) out.push(`Effects: ${p.effects.map((e) => e.name).join(", ")}.`);
  return out.length ? ` ${out.join(" ")}` : "";
}

export function sceneSummary(doc: ProjectDoc): string {
  const p = doc.project;
  const mode = modeOf(p);
  const n = mode === "pixel" ? voxelCount(p) : shapeCount(p);
  if (p.model) return `The scene contains "${p.meta.name}", imported from ${p.model.source}: ${modelTriangles(p.model)} triangles, ${p.parts.length} part(s) [${p.parts.map((x) => x.name).join(", ")}], ${p.animations.length} animation(s)${p.animations.length ? ` [${p.animations.map((a) => a.name).join(", ")}]` : ""}.${studioExtras(doc)} Call analyze_model to inspect it.`;
  if (!n && !p.animations.length) return `The scene has no geometry (${MODE_LABEL[mode]} mode).${studioExtras(doc)}`;
  const b = projectBounds(p);
  return `The scene already contains "${p.meta.name}" (${MODE_LABEL[mode]} mode): ${n} ${mode === "pixel" ? "voxels" : "shapes"} in ${p.parts.length} part(s) [${p.parts.map((x) => x.name).join(", ")}]${b ? `, bounds x[${b.min[0]}..${b.max[0]}] y[${b.min[1]}..${b.max[1]}] z[${b.min[2]}..${b.max[2]}]` : ""}, ${p.animations.length} animation(s)${p.animations.length ? ` [${p.animations.map((a) => a.name).join(", ")}]` : ""}.${studioExtras(doc)} Call get_scene / render_views${mode === "pixel" ? "" : " / list_shapes"} to inspect it.`;
}

/** Soundz, Visualz, Animatorz and Roblox runs are worded around what the studio makes. */
function studioTask(doc: ProjectDoc, o: TaskOptions, studio: Exclude<Studio, "model">) {
  const lines: string[] = [];
  const brief = `"""${o.prompt.trim()}"""`;
  if (studio === "roblox") {
    const st = useStudioLink.getState().status;
    lines.push(`Do this in the connected Roblox Studio place:\n\n${brief}`);
    lines.push("");
    lines.push(st.connected ? `Roblox Studio is connected${st.place ? ` to "${st.place}"` : ""}.` : "Roblox Studio does not look connected. Call studio_info: if it fails, tell the user to open Roblox in the Creatorz sidebar and pair the plugin, then stop.");
    lines.push(o.askQuestions ? "Discovery: ask only if the request leaves something important open, with ask_user, once." : "Discovery: OFF. Do not call ask_user. State your assumptions in your first log_progress message.");
    lines.push("");
    lines.push(`This Creatorz project: ${sceneSummary(doc)}`);
    lines.push("Report progress with log_progress and end with a short summary of what changed in the place.");
    const must = mustReadPrompt(o.prompt);
    if (must) lines.push("", must);
    return lines.join("\n");
  }
  if (studio === "soundz") lines.push(`${doc.project.sounds?.length ? "Work on the sounds of this project" : "Create the sound effect described here"}:\n\n${brief}`);
  else if (studio === "visualz") lines.push(`${doc.project.effects?.length ? "Work on the effects of this project" : "Create the visual effect described here"}:\n\n${brief}`);
  else lines.push(`Animate this model:\n\n${brief}\n\n${doc.project.parts.length > 1 ? "A skeleton exists. Check it before relying on it." : "There is no skeleton yet. Create one first."}`);
  lines.push("");
  if (doc.project.animations.length && studio !== "animatorz") lines.push(`Clips of this project: ${doc.project.animations.map((a) => `${a.name} (${a.duration}s)`).join(", ")}. Attach to one when the brief is about it.`);
  lines.push(o.askQuestions ? "Discovery: ask only if the brief leaves something important open, with ask_user, once." : "Discovery: OFF. Do not call ask_user. State your assumptions in your first log_progress message.");
  lines.push("");
  lines.push(sceneSummary(doc));
  lines.push("Report progress with log_progress and end with a short summary.");
  const must = mustReadPrompt(o.prompt);
  if (must) lines.push("", must);
  return lines.join("\n");
}

function imagesPrompt(images?: ReferenceImage[]): string {
  if (!images?.length) return "";
  const names = images.map((i) => i.name).join(", ");
  return `## Reference images (${images.length})
The user attached images (${names}). They are the specification, not decoration: open every one before you begin and keep them in view while you work.
- Interface or 2D: reproduce the layout, spacing, radii, type scale and weights, colours, icon family and hierarchy EXACTLY. Measure the proportions instead of eyeballing them, rebuild with CreatorzUI on a 1280x720 screen, then take a \`studio_screenshot\` and compare it with the reference; fix every gap you can see and check again.
- Model or 3D: match the silhouette, proportions, construction details, materials and palette. Reference images decide when the brief is vague; the chosen style decides where the images stay silent.
- Never substitute a plausible approximation for what the image shows. If something is unreadable or impossible with the tools, say exactly what and why.
- Do not copy a protected logo or trademark: reproduce the design language and replace branding with the user's own.`;
}

function filesPrompt(files?: AttachedFile[]): string {
  if (!files?.length) return "";
  const blocks = files.map((f) => `### ${f.name}\n${f.summary}${f.notes.length ? `\nNotes: ${f.notes.join(" ")}` : ""}`);
  return `## Attached model files (${files.length})\nThe user attached files and Creatorz already READ their contents:\n\n${blocks.join("\n\n")}\n\nTo put a file in the connected Studio place, call \`studio_import_file\` with attached_name = the original file name (e.g. \`Castle.rbxm\`). That reads the file again, uploads/imports it as-is and reports where it landed. If the brief is something else (inspect, clone, fix), work from the summary above and the original file in the workspace.`;
}

export function buildTaskPrompt(doc: ProjectDoc, o: TaskOptions, includeContext = true): string {
  const size = SIZES.find((s) => s.id === o.size);
  const mode = modeOf(doc.project);
  const called = mentionsPrompt(o.prompt);
  const refs = imagesPrompt(o.images);
  const attached = filesPrompt(o.files);
  const lines: string[] = [];
  if (includeContext) {
    const saved = contextPrompt(doc.context);
    if (saved) lines.push(saved, "");
  }
  const studio = studioOf(doc.project);
  if (studio !== "model") {
    lines.push(studioTask(doc, o, studio));
    if (refs) lines.push("", refs);
    if (attached) lines.push("", attached);
    if (o.annotations?.length) lines.push("", annotationsPrompt(o.annotations));
    if (called) lines.push("", called);
    if (o.economy) lines.push("", "Eco mode: batch calls by phase and keep messages short.");
    return lines.join("\n");
  }
  if (o.mode === "create") {
    lines.push(`Create this ${MODE_LABEL[mode]} asset in Creatorz (${mode === "pixel" ? "voxels" : mode === "lowpoly" ? "low-poly mesh, flat shaded" : "smooth 3D mesh with PBR materials — beta"}):\n\n"""${o.prompt.trim()}"""`);
    lines.push("");
    if (size) lines.push(`Target size: ${size.hint}.`);
    lines.push(
      o.animate
        ? "Animation: YES — if the asset can move, build it as a properly pivoted part hierarchy and create polished, looping animations appropriate for it (at least an Idle; plus Walk/Attack/etc. when relevant)."
        : "Animation: not required unless the description asks for it (still use clean, well-named parts).",
    );
  } else {
    lines.push(`Modify the current asset as requested:\n\n"""${o.prompt.trim()}"""`);
    lines.push("");
    lines.push("Keep everything the user did not ask to change. Inspect first (get_scene, render_views), take a checkpoint, then make targeted edits (see creatorz-iteration).");
  }
  if (refs) lines.push("", refs);
  if (attached) lines.push("", attached);
  lines.push("");
  if (o.askQuestions && o.mode === "create")
    lines.push("Discovery: ON. After get_scene, call ask_user ONCE with 1-10 targeted questions (fewer if the brief is already precise) about what the user really wants — purpose, style, proportions, colors, details, animations. Use options for most questions and write them in the user's language. Wait for the answers, then build exactly that.");
  else if (o.askQuestions)
    lines.push("Discovery: only if the request is ambiguous, ask 1-3 short questions with ask_user before editing.");
  else lines.push("Discovery: OFF. Do not call ask_user. Make sensible assumptions and state them in your first log_progress message.");
  lines.push("");
  lines.push(sceneSummary(doc));
  if (o.review !== false) lines.push("Before finishing, run a quality review pass: render front/right/iso/back, run validate_asset, check the creatorz-quality-review checklist and fix what you find.");
  if (o.economy) lines.push("Eco mode: batch the work by phase, render once per phase, and keep messages short. Do not re-inspect what you just changed.");
  if (o.annotations?.length) {
    lines.push("");
    lines.push(annotationsPrompt(o.annotations));
  }
  if (called) lines.push("", called);
  const must = mustReadPrompt(o.prompt);
  if (must) lines.push("", must);
  lines.push("Remember: report progress with log_progress, and end with a short summary for the user.");
  return lines.join("\n");
}
