import type { Schema, ToolDef } from "./tools";
import { assetEmpty } from "../core/project";
import { ipc, isTauri } from "../lib/ipc";
import { useStudioLink } from "../store/studioLink";
import { importClips, importFileToStudio, sendAsset, sendEffect, sendSound, studioRpc } from "./studioSend";
import { getAttachment } from "./importFile";
import { base64ToBytes } from "../core/png";
import { findEffect } from "./toolsVisualz";
import { findSound } from "./toolsSoundz";
import { arr, bool, en, int, num, obj, str } from "./toolkit";

const VALUE: Schema = { description: "JSON value. Plain forms work: [x, y, z] for Vector3, \"#ff0000\" for Color3, \"Neon\" for an Enum, a path for an Instance." };
const PROPS: Schema = { type: "object", description: "Property name to value", additionalProperties: VALUE };
const ATTRS: Schema = { type: "object", description: "Attribute name to value", additionalProperties: VALUE };

const PATH = "Dot path such as Workspace.Model.Part. Use [\"a.b\"] for a name with a dot and Name#2 for the second sibling of that name.";

async function needConnection() {
  await useStudioLink.getState().refresh();
  if (!useStudioLink.getState().status.connected) throw new Error("Roblox Studio is not connected. Ask the user to connect it from Roblox in the Creatorz sidebar: Plugins tab in Studio, then Creatorz, then the code.");
}

/** Hard policy: visual geometry is only ever built in the Creatorz modules, never forged as raw Parts/Models in Studio. Terrain, folders, GUI, remotes, scripts and SpawnLocation (place plumbing) stay allowed; props and models made of raw Parts do not. */
const GEO_CLASSES = new Set(["Part", "MeshPart", "WedgePart", "CornerWedgePart", "UnionOperation", "NegateOperation", "Model"]);
const GEO_POLICY = "Blocked by Creatorz policy: assets must be built with the Creatorz modules (voxel / low-poly / normal), never forged as raw Parts or Models in Studio. Build the asset in Creatorz, judge it with render_views, then bring it in with send_to_studio (or studio_import_animation / studio_import_file for a file the user provided). Terrain (studio_terrain), scripts, remotes, GUI, folders and SpawnLocation stay allowed; hand-made part models do not.";

function itemHasGeometry(item: { class?: string; children?: unknown[] }): string | null {
  if (item.class && GEO_CLASSES.has(item.class)) return item.class;
  for (const child of item.children ?? []) {
    const hit = itemHasGeometry(child as { class?: string; children?: unknown[] });
    if (hit) return hit;
  }
  return null;
}

const LUA_GEO_RE = /Instance\.new\(\s*["'](Part|MeshPart|WedgePart|CornerWedgePart|UnionOperation|NegateOperation|Model)["']/;

const pretty = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 1));

/** One tool that forwards to one plugin method. */
function rpcTool(name: string, title: string, description: string, method: string, schema: Schema, opts: { timeout?: number; summarize?: (a: any) => string } = {}): ToolDef {
  return {
    name,
    title,
    category: "studio",
    mutates: false,
    description,
    schema,
    run: async (a) => {
      await needConnection();
      return pretty(await studioRpc(method, a ?? {}, opts.timeout));
    },
    summarize: opts.summarize,
  };
}

const ITEM: Schema = {
  type: "object",
  description: "Instance to create",
  properties: {
    parent: str("Parent path (default Workspace). Top-level items only."),
    class: str("ClassName"),
    name: str("Name"),
    properties: PROPS,
    attributes: ATTRS,
    tags: arr(str("Tag"), "CollectionService tags"),
    source: str("Source, for scripts"),
    children: { type: "array", description: "Nested items, same shape", items: { type: "object" } },
  },
  required: ["class"],
};

export const STUDIO_TOOLS: ToolDef[] = [
  rpcTool("studio_info", "Studio status", "State of the connected Studio: place, edit or test mode, selection, camera. Call it first.", "info", obj({})),
  rpcTool(
    "studio_tree",
    "Full place tree",
    "The whole instance hierarchy in one call: every part, folder, model, script and GUI, with paths and classes. Start here to understand a place. Prefer depth 4-8 on huge places and raise `path` to drill down.",
    "explore",
    obj({ path: str(PATH), depth: int("Levels to open (default 6, max 12)", { minimum: 1, maximum: 12 }), class: str("Keep only this class, and containers"), max: int("Node limit (default 1200, max 3000)", { maximum: 3000 }) }),
    { summarize: (a: any) => a.path ?? "whole place" },
  ),
  rpcTool(
    "studio_explore",
    "Explore place",
    "The instance tree, as path, class and child count. Without a path, every main service. Raise depth carefully: a place can hold many thousands of instances.",
    "explore",
    obj({ path: str(PATH), depth: int("Levels to open (default 1)", { minimum: 0, maximum: 12 }), class: str("Keep only this class, and containers"), max: int("Node limit (default 400)", { maximum: 3000 }) }),
    { summarize: (a) => a.path ?? "place" },
  ),
  rpcTool(
    "studio_search",
    "Search place",
    "Find instances by name (part of it, any case), class (IsA), tag or attribute.",
    "search",
    obj({ name: str("Part of the name"), class: str("ClassName, with inheritance"), tag: str("CollectionService tag"), attribute: str("Has this attribute"), root: str(PATH), max: int("Limit (default 100)") }),
    { summarize: (a) => a.name ?? a.class ?? a.tag ?? "" },
  ),
  rpcTool(
    "studio_grep",
    "Search scripts",
    "Find text in every script of the place. Returns paths, line numbers and the matching lines. Use it before changing code, to find what depends on what.",
    "grep",
    obj({ pattern: str("Text, or a Lua pattern with regex: true"), regex: bool("Treat pattern as a Lua pattern"), ignore_case: bool("Ignore case (default true, plain text only)"), root: str(PATH), max: int("Limit (default 80)") }, ["pattern"]),
    { summarize: (a) => a.pattern },
  ),
  rpcTool(
    "studio_inspect",
    "Inspect instance",
    "Properties, attributes, tags and children of one instance. Without `properties`, every readable property.",
    "inspect",
    obj({ path: str(PATH), properties: arr(str("Name"), "Only these") }, ["path"]),
    { summarize: (a) => a.path },
  ),
  rpcTool(
    "studio_set",
    "Change instances",
    "Change properties, attributes, tags, name or parent of existing instances. One undo in Studio takes the whole call back. Problems on single properties are listed, the rest still applies.",
    "set",
    obj(
      {
        edits: arr(
          obj({ path: str(PATH), properties: PROPS, attributes: ATTRS, add_tags: arr(str("Tag"), "Tags to add"), remove_tags: arr(str("Tag"), "Tags to remove"), name: str("New name"), parent: str("New parent path") }, ["path"]),
          "Edits",
        ),
      },
      ["edits"],
    ),
    { summarize: (a) => `${a.edits?.length ?? 0} edit(s)` },
  ),
  {
    name: "studio_create",
    title: "Create instances",
    category: "studio",
    mutates: false,
    description: "Create instances with their properties and children, for example a folder of RemoteEvents or a whole GUI tree. NEVER for geometry: Part, MeshPart, WedgePart, CornerWedgePart, UnionOperation, NegateOperation and Model are refused (anywhere in the tree, children included) — assets are built in the Creatorz modules and arrive with send_to_studio. Folders, GUI, remotes, scripts, values, sounds and SpawnLocation stay allowed.",
    schema: obj({ items: arr(ITEM, "Instances") }, ["items"]),
    run: async (a) => {
      for (const item of a.items ?? []) {
        const hit = itemHasGeometry(item);
        if (hit) throw new Error(`${GEO_POLICY} Refused class: ${hit}.`);
      }
      await needConnection();
      return pretty(await studioRpc("create", a ?? {}));
    },
    summarize: (a: any) => a.items?.map((i: { name?: string; class: string }) => i.name ?? i.class).join(", "),
  },
  rpcTool("studio_delete", "Delete instances", "Delete instances. One undo in Studio brings them back.", "delete", obj({ paths: arr(str(PATH), "Paths") }, ["paths"]), { summarize: (a) => a.paths?.join(", ") }),
  rpcTool("studio_clone", "Clone instance", "Clone an instance, optionally elsewhere or several times.", "clone", obj({ path: str(PATH), parent: str("Parent of the copies"), count: int("Copies (default 1)"), name: str("Name of the copies") }, ["path"]), { summarize: (a) => a.path }),
  rpcTool(
    "studio_read_script",
    "Read script",
    "Read a script as the editor shows it, whole or a range of lines.",
    "script_read",
    obj({ path: str(PATH), from: int("First line"), to: int("Last line") }, ["path"]),
    { summarize: (a) => a.path },
  ),
  rpcTool(
    "studio_write_script",
    "Write script",
    "Create a Script, LocalScript or ModuleScript, or change one. Give `source` for the whole file, or `edits` for exact replacements, which keep the rest of the file. A missing script is created at the path. Scripts open in Studio's editor update too.",
    "script_write",
    obj(
      {
        path: str(PATH),
        source: str("Whole source"),
        edits: arr(obj({ find: str("Exact text"), replace: str("Replacement"), all: bool("Every occurrence") }, ["find", "replace"]), "Exact replacements"),
        class: en(["Script", "LocalScript", "ModuleScript"], "Class when creating (default Script)"),
        run_context: en(["Legacy", "Server", "Client", "Plugin"], "RunContext when creating a Script"),
      },
      ["path"],
    ),
    { summarize: (a) => a.path },
  ),
  {
    name: "studio_run_luau",
    title: "Run Luau in Studio",
    category: "studio",
    mutates: false,
    description: "Run Luau in Studio with a plugin's permissions: any service, any instance, `plugin` included. Returns what it printed, returned and raised. The whole run is one undo step. Use it for measurements, bulk edits of existing instances and place plumbing. FORGE IS REFUSED: code creating Part/MeshPart/WedgePart/CornerWedgePart/UnionOperation/NegateOperation/Model via Instance.new never reaches Studio — build assets in the Creatorz modules and send_to_studio. This code runs in the editor, not in the game: to test game code use studio_playtest.",
    schema: obj({ code: str("Luau source. `return` a value to read it back."), timeout: num("Seconds to wait for the result (default 30)"), undoable: bool("Wrap it in one undo step (default true)") }, ["code"]),
    run: async (a) => {
      if (LUA_GEO_RE.test(String(a.code ?? ""))) throw new Error(GEO_POLICY);
      await needConnection();
      return pretty(await studioRpc("run", a ?? {}, 290_000));
    },
    summarize: (a: any) => String(a.code ?? "").split("\n")[0].slice(0, 60),
  },
  {
    name: "studio_playtest",
    title: "Play test",
    category: "studio",
    mutates: true,
    description: "Run the game and wait for the end. mode play spawns a character, run is server only. `server_code` and `client_code` run inside the test, as a way to act and to measure: spawn things, fire remotes, read values, print results. `duration` is a MAXIMUM (1-300 s, default 10): the test ends by itself after that long unless you stop it early with studio_stop_playtest. Prefer short durations and end them with your probe; never ask for 300 s just in case. Returns server logs and the result of server_code; every log also lands in studio_output, with its source. Use it after every script you write.",
    schema: obj({ mode: en(["play", "run"], "Default play"), duration: num("Maximum seconds, 1-300 (default 10). Stop early with studio_stop_playtest."), server_code: str("Luau run on the server once the test starts"), client_code: str("Luau run on the client") }),
    run: async (a) => {
      await needConnection();
      const duration = Math.min(300, Math.max(1, Number(a.duration ?? 10) || 10));
      // Wait for the test plus the time to start/stop it; never less than the duration itself.
      return pretty(await studioRpc("playtest", { ...(a ?? {}), duration }, duration * 1000 + 120_000));
    },
    summarize: (a: any) => `${a.mode ?? "play"} ${a.duration ?? 10}s`,
  },
  {
    name: "studio_stop_playtest",
    title: "Stop play test",
    category: "studio",
    mutates: false,
    description: "End the running play test NOW instead of waiting out its duration. The test's server copy polls the flag and ends the test within a couple of seconds. Call this when the probe has answered, when the test is stuck, or when you asked for too long a duration. The playtest call then returns with whatever logs were captured.",
    schema: obj({}),
    run: async () => {
      if (!isTauri) throw new Error("Needs the desktop app.");
      return pretty(await ipc.studioStopTest());
    },
    summarize: () => "stop",
  },
  {
    name: "studio_output",
    title: "Studio output",
    category: "studio",
    mutates: false,
    description: "What appeared in Studio's Output window: editor, server and client. Errors of your scripts show up here. Filter with level and since.",
    schema: obj({ level: en(["all", "warning", "error"], "Minimum level (default all)"), source: en(["edit", "server", "client"], "Only this source"), last: int("Last entries (default 80)", { maximum: 500 }), contains: str("Only messages with this text"), clear: bool("Clear the list afterwards") }),
    run: async (a) => {
      await needConnection();
      const log = useStudioLink.getState();
      let list = log.logs;
      if (a.level === "warning") list = list.filter((e) => e.level === "warning" || e.level === "error");
      else if (a.level === "error") list = list.filter((e) => e.level === "error");
      if (a.source) list = list.filter((e) => e.source === a.source);
      if (a.contains) list = list.filter((e) => e.text.includes(a.contains));
      const shown = list.slice(-(a.last ?? 80));
      if (a.clear) log.clearLogs();
      return shown.length ? shown.map((e) => `[${e.source} ${e.level}] ${e.text}`).join("\n") : "Nothing.";
    },
  },
  rpcTool("studio_select", "Studio selection", "Read Studio's selection, or set it to show the user something.", "select", obj({ paths: arr(str(PATH), "New selection") })),
  rpcTool(
    "studio_camera",
    "Studio camera",
    "Move the editor camera: frame an instance from a side, or set an exact position.",
    "camera",
    obj({ focus: str(PATH), view: en(["front", "back", "left", "right", "top", "iso"], "Side to look from"), distance: num("Distance factor (default 1.3)"), position: arr(num("n"), "[x, y, z]"), look_at: arr(num("n"), "[x, y, z]") }),
    { summarize: (a) => a.focus ?? "" },
  ),
  {
    name: "studio_screenshot",
    title: "Look at Studio",
    category: "studio",
    mutates: false,
    description: "A picture of the Roblox Studio window, as it is on screen, in edit mode or during a test. Optionally frames an instance first. Use it to check what you built or fixed. The window must not be minimized.",
    schema: obj({ focus: str(PATH), view: en(["front", "back", "left", "right", "top", "iso"], "Side to look from when focusing"), distance: num("Distance factor") }),
    run: async (a) => {
      if (!isTauri) throw new Error("Needs the desktop app.");
      if (a.focus) {
        await needConnection();
        await studioRpc("camera", { focus: a.focus, view: a.view, distance: a.distance });
        await new Promise((r) => setTimeout(r, 400));
      }
      const shot = await ipc.studioCaptureWindow();
      return { text: `Roblox Studio window, ${shot.width}×${shot.height}.`, images: [{ data: shot.base64, mimeType: "image/png" }] };
    },
    summarize: (a) => a.focus ?? "",
  },
  rpcTool(
    "studio_ui_kit",
    "Install UI kit",
    "Install or update CreatorzUI in the place (ReplicatedStorage.CreatorzUI by default): themed, animated interface components (Screen, Window, Button, IconButton, Card, Tabs, Currency, Progress, Toggle, Badge, Toast, Modal, Grid, Stack, Scroll, Text, Icon) and 1,462 Lucide icons by name. Build every game interface with it from LocalScripts; read creatorz-roblox-ui first. Updating keeps modules the game added inside it.",
    "ui_kit",
    obj({ parent: str("Where to put it (default ReplicatedStorage)") }),
    { summarize: (a) => a.parent ?? "ReplicatedStorage" },
  ),
  rpcTool("studio_insert_asset", "Insert Roblox asset", "Insert an asset from its id.", "insert_asset", obj({ id: int("Asset id"), parent: str("Parent path (default Workspace)") }, ["id"]), { summarize: (a) => String(a.id) }),
  rpcTool(
    "studio_register_animation",
    "Animation for tests",
    "Give a KeyframeSequence a temporary animation id and create an Animation for it. It works for tests in this Studio, not in a published game.",
    "register_animation",
    obj({ path: str(PATH), parent: str("Parent of the Animation"), name: str("Name of the Animation") }, ["path"]),
    { summarize: (a) => a.path },
  ),
  rpcTool(
    "studio_publish_animation",
    "Publish animation",
    "Open Roblox's upload window for a KeyframeSequence. The user has to confirm it there; only then does a real animation id exist. Ask the user for the id once they have it.",
    "publish_animation",
    obj({ path: str(PATH) }, ["path"]),
    { summarize: (a) => a.path },
  ),
  rpcTool("studio_undo", "Undo in Studio", "Undo the last change in Studio.", "undo", obj({})),
  rpcTool("studio_redo", "Redo in Studio", "Redo in Studio.", "redo", obj({})),
  {
    name: "send_to_studio",
    title: "Send to Roblox Studio",
    category: "studio",
    mutates: false,
    description:
      "Insert work from this project into Studio. asset = the model with its rig and clips (KeyframeSequences in AnimSaves). effect = a part with ParticleEmitters and a Play module: textures are baked from the effect and uploaded with the user's account, and one-shot layers become flipbook particles. sound = uploaded with the user's Open Cloud key, then inserted as a Sound. An asset's clips are wired to its Animator with their exact keyframes and temporary ids; publish them for a published game. Returns where it landed. Then wire it up with studio_write_script.",
    schema: obj({
      what: en(["asset", "effect", "sound"], "What to send"),
      name: str("Effect or sound name (default: the selected one)"),
      parent: str("Parent path (default: Workspace for an asset and an effect, ReplicatedStorage.Creatorz for a sound)"),
      position: arr(num("n"), "[x, y, z] in Workspace (default: where the camera looks)"),
    }, ["what"]),
    run: async (a, { doc }) => {
      await needConnection();
      const p = doc.project;
      const place = { parent: a.parent, position: a.position };
      if (a.what === "asset") {
        if (assetEmpty(p)) throw new Error("The asset is empty.");
        return sendAsset(p, place);
      }
      if (a.what === "effect") {
        const def = a.name ? findEffect(doc, a.name) : p.effects?.find((e) => e.id === doc.fx.effectId) ?? p.effects?.[0];
        if (!def) throw new Error("This project has no effects.");
        return sendEffect(p, def, place);
      }
      const def = a.name ? findSound(doc, a.name) : p.sounds?.find((s) => s.id === doc.fx.soundId) ?? p.sounds?.[0];
      if (!def) throw new Error("This project has no sounds.");
      return sendSound(def, place);
    },
    summarize: (a) => a.name ?? a.what,
  },
  rpcTool(
    "studio_outline",
    "Place outline",
    "One cheap pass over a subtree (default Workspace): counts by class, material and tag, place bounds, unanchored count and the heaviest folders. Call this BEFORE dozens of reads on an unknown place.",
    "outline",
    obj({ path: str(PATH), max: int("Instances to scan (default 60000, max 200000)") }),
    { summarize: (a) => a.path ?? "Workspace" },
  ),
  rpcTool(
    "studio_place_audit",
    "Place audit",
    "Cheap health scan in one call: missing SpawnLocation, LocalScripts on the server, Scripts in StarterPlayer, unanchored loose parts, tiny parts, non-colliding ground slabs, empty visible GUI text, and terrain height variance over the spawn area. Issues come grouped with sample paths, worst first.",
    "place_audit",
    obj({ path: str(PATH), max: int("Instances to scan (default 60000)") }),
    { summarize: (a) => a.path ?? "Workspace" },
  ),
  rpcTool(
    "studio_bounds",
    "Instance bounds",
    "World bounds of one instance: center, size, lowest and highest part. For Models uses the bounding box plus a part scan.",
    "bounds",
    obj({ path: str(PATH) }, ["path"]),
    { summarize: (a) => a.path },
  ),
  rpcTool(
    "studio_terrain",
    "Terrain",
    "Shape and read Roblox Terrain in one call per region/material (never per-voxel writes). op read: material counts in a region. op heights: a grid of ground heights by raycast. op fill_block / fill_ball / fill_cyl: fill with a material (Grass, Ground, Mud, Sand, Rock, Snow, Ice, Water, WoodPlanks, LeafPlants, Glacier, Pavement, Brick, Metal, Fabric...). op clear: carve Air. op smooth: Terrain:SmoothRegions(). Writes are one Studio undo step.",
    "terrain",
    obj({
      op: en(["read", "heights", "fill_block", "fill_ball", "fill_cyl", "clear", "smooth"], "Default read"),
      center: arr(num("n"), "[x, y, z] center"),
      size: arr(num("n"), "[x, y, z] size (read/clear)"),
      material: str("Terrain material name"),
      radius: num("Ball radius"),
      height: num("Cylinder height"),
      rotation: arr(num("deg"), "[rx, ry, rz] degrees for fill_block"),
      nx: int("Heights grid columns (heights op)"),
      nz: int("Heights grid rows (heights op)"),
      from_y: num("Ray origin height (heights op, default 500)"),
    }),
    { timeout: 180_000, summarize: (a) => `${a.op ?? "read"}${a.material ? " " + a.material : ""}` },
  ),
  rpcTool(
    "studio_tags",
    "CollectionService tags",
    "Tags: op list (default) returns every tag with its count. op add/remove/set applies tags to all paths at once (set replaces all tags). Edits are one Studio undo step.",
    "tags",
    obj({ op: en(["list", "add", "remove", "set"], "Default list"), paths: arr(str(PATH), "Targets (add/remove/set)"), tags: arr(str("Tag"), "Tags") }),
    { summarize: (a) => `${a.op ?? "list"} ${(a.tags ?? []).join(", ")}` },
  ),
  rpcTool("studio_open_script", "Open script in editor", "Open a script in Studio's editor, optionally at a line. Use to show the user the code you changed.", "open_script", obj({ path: str(PATH), line: int("Line to jump to") }, ["path"]), { summarize: (a) => a.path }),
  rpcTool("studio_wire_animations", "Wire animations", "Register the KeyframeSequences inside a rig's AnimSaves and attach Animation objects to its Animator. Temporary ids, play-test only; publish to use in a published game.", "wire_animations", obj({ path: str(PATH), names: arr(str("Clip name"), "Only these clips") }, ["path"]), { summarize: (a) => a.path }),
  {
    name: "studio_import_animation",
    title: "Import Creatorz animation",
    category: "studio",
    mutates: true,
    description:
      "Import one or every animation clip of this Creatorz project into a rig in Studio, exactly as authored: the same poses, keyframe times, easing, markers, loop and priority, rebuilt as KeyframeSequences and wired to the rig's Animator. Use this whenever the user asks to import or use a Creatorz animation; never recreate it with Luau, TweenService or set_pose, which produces a worse copy. The rig needs Motor6D bones named like the Creatorz parts (a rig sent with send_to_studio already has them); for an R15 or custom rig, pass `mapping` to rename bones, and keep in mind that different bone lengths retarget the motion rather than copying it. Returns temporary animation ids for this Studio and the pose names that found no bone.",
    schema: obj(
      {
        target: str(PATH + " The rig Model to import into. Leave it out to use the selected rig, or the first rig in Workspace with an Animator."),
        clip: str("Clip name (default: every clip of the project)"),
        replace: bool("Replace a clip of the same name (default true)"),
        mapping: {
          type: "object",
          description: "Bone mapping when the rig uses other names: { CreatorzPartName: Motor6DName }, e.g. { \"RightArm\": \"RightUpperArm\" }.",
          additionalProperties: { type: "string" },
        },
      },
      [],
    ),
    run: async (a, { doc }) => {
      await needConnection();
      const r = await importClips(doc.project, a.target, a.clip, a.replace !== false, undefined, a.mapping);
      // (studio_import_file is defined below)
      const lines = r.clips.map((c) => `${c.name}: ${c.animationId} · ${c.keyframes} keyframes · ${c.path}`);
      const missing = r.missingBones?.length
        ? `\nWarning: no Motor6D named ${r.missingBones.join(", ")} under the rig: those poses will not move anything. Rename the bones or the Creatorz parts so they match.`
        : "";
      return `Imported exactly as authored into ${r.animator}:\n${lines.join("\n")}${missing}\n${r.note ?? ""}`;
    },
    summarize: (a) => a.clip ?? a.target ?? "every clip",
  },
  {
    name: "studio_import_file",
    title: "Import file into Studio",
    category: "studio",
    mutates: true,
    description:
      "Import a model file (rbxm, rbxmx, glb, gltf, fbx, obj, stl, ply) from disk into the connected Studio place and READ its contents first: the result always starts with a summary of what is inside (classes, instance counts, script names/sources) so you know what you are importing before it lands. Files attached by the user in the chat are imported by name with attached_name; otherwise pass an absolute path (read through read_file_base64). With an Open Cloud key (Roblox panel) the file is uploaded as-is and inserted with LoadAsset, so meshes, scripts and references survive exactly. Without a key, a .rbxmx is rebuilt from its parsed tree, and .obj/.stl/.ply are rebuilt as a Creatorz project and sent as EditableMeshes. Use this whenever the user asks to import a file; never recreate a model by hand when the file itself can be imported.",
    schema: obj(
      {
        attached_name: str("Name of a file attached in the chat (e.g. ‘Castle.rbxm’). Prefer this over path+data."),
        path: str("Absolute path on disk to the model file."),
        parent: str("Parent path in Studio (default Workspace)"),
        position: arr(num("n"), "[x, y, z] position in Workspace"),
      },
      [],
    ),
    run: async (a) => {
      await needConnection();
      let base64: string | undefined;
      let fileName = "";
      if (a.attached_name) {
        fileName = a.attached_name;
        base64 = getAttachment(fileName);
        if (!base64) throw new Error(`No attached file named ‘${fileName}’. Attached files: ${[...(await import("./importFile")).attachmentsList()].join(", ") || "(none)"}. Use a path instead.`);
      } else if (a.path) {
        fileName = a.path.split(/[\\/]/).pop() ?? a.path;
        base64 = await ipc.readFileBase64(a.path);
      }
      if (!base64) throw new Error("Pass attached_name (chat attachment) or an absolute path to the file.");
      try {
        const { info, message } = await importFileToStudio(fileName, base64ToBytes(base64), { parent: a.parent, position: a.position });
        const notes = info.notes.length ? `\nNotes: ${info.notes.join(" ")}` : "";
        return `${info.summary}\n\n${message}${notes}`;
      } catch (e) {
        const info = await (await import("./importFile")).inspectImportFile(fileName, base64ToBytes(base64)).catch(() => null);
        const summary = info ? `${info.summary}\nNote: ${info.notes.join(" ")}\n` : "";
        throw new Error(`${summary}Import failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    summarize: (a) => a.attached_name ?? a.path ?? "file",
  },
];
