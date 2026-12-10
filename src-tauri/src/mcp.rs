//! `creatorz --mcp`: a dependency-free stdio MCP server (JSON-RPC 2.0, newline delimited).
//! Tool definitions and execution live in the Creatorz app; this process only forwards calls
//! to the local bridge (discovered from env vars or `<app data>/bridge.json`), launching the app
//! when it is not running.

use serde_json::{json, Value};
use std::{
    io::{BufRead, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::Duration,
};

const INSTRUCTIONS: &str = "Creatorz Studio: a desktop 3D and Roblox studio the user is looking at right now. Everything you do here is visible live in the Creatorz window.\n\
\n## Assets (voxel, low-poly, normal)\n\
Coordinates: Y up, the asset FRONT faces -Z, its RIGHT side is +X; voxel (x,y,z) fills [x,x+1]x[y,y+1]x[z,z+1].\n\
Workflow: get_scene -> set_project_info -> log_progress -> blockout (box/sphere/cylinder/tube/blueprint or add_shapes) -> details (paint_surface/pixel_art/create_texture/apply_texture) -> \
colours (recolor/gradient/noise_texture/auto_shade) -> rig (create_part/duplicate_part mirror/update_part pivot) -> animate (animation_preset + set_keyframes) -> render_views to judge -> export_asset only when asked.\n\
\n## Roblox Studio\n\
The user's Studio is connected through the Creatorz plugin: studio_info, studio_tree, studio_read_script, studio_write_script, studio_set, studio_create, studio_run_luau, studio_playtest, studio_output, studio_screenshot. Cheap scans first: studio_outline (counts by class/material/tag, bounds, heavy folders) and studio_place_audit (spawns, misplaced scripts, unanchored parts, tiny parts, non-colliding ground slabs, empty GUI text, terrain variance) map a place in one call before dozens of reads. studio_terrain shapes/reads Terrain (fill_block/ball/cyl, clear, smooth, heights, material counts), studio_bounds measures one instance, studio_tags lists or bulk-edits CollectionService tags, studio_open_script opens code in the editor, studio_wire_animations registers AnimSaves clips onto a rig. Read before changing, test after writing, and use playtest/screenshot to judge the result.\n\
HARD RULE — assets only through Creatorz modules: every visual asset (character, creature, prop, weapon, vehicle, building, tree, decoration) is built in the Creatorz studios (voxel / low-poly / normal), judged with render_views, then brought into Studio with send_to_studio (or studio_import_animation / studio_import_file for a file the USER provided; never write a model file yourself to route around this). Forging geometry in Studio is forbidden: studio_create and studio_run_luau refuse Part, MeshPart, WedgePart, CornerWedgePart, UnionOperation, NegateOperation and Model creation, and the plugin refuses again. Placement is not forging: studio_set / studio_clone / studio_tags / studio_bounds move and wire what Creatorz sent. Terrain (studio_terrain), scripts, remotes, GUI, folders and SpawnLocation stay allowed. Playtest probes may spawn throwaway instances to measure behaviour; they never count as the built asset.\n\
Animations authored in Creatorz are imported with studio_import_animation (exact KeyframeSequences, never re-created with code). Assets and effects go in with send_to_studio. Interfaces are built with CreatorzUI (studio_ui_kit).\n\
\n## The user's Roblox account\n\
account_status, account_cloud, account_publish_place, account_upload_asset, account_datastore and account_asset_info act on the user's real account through Open Cloud with the key the user connected. Read first, use dry_run to show an exact destructive request, never invent ids, and report the status and what changed. The key's scopes are the limit.\n\
\n## Designz\n\
designz_list, designz_add, designz_update, designz_block, designz_fonts, designz_icons, designz_align, designz_export build a 1280x720 interface artboard with gradients, shadows, glows, 1,600+ Lucide icons and 30 interface blocks, then hand it to Studio with CreatorzUI.\n\
\n## Maps and coherence\n\
For any map, place, city, hub, stage or level: read creatorz://skill/creatorz-level-layout (the one-page plan: zones, ranked routes, landmarks, budget), creatorz://skill/creatorz-map-creation (terrain first, then blockout, kit dressing, lighting, walk-test) and creatorz://skill/creatorz-map-coherence (identity sheet: palette, materials, scale anchors, fog/light, signage, audio — plus the drift audit). Build from a small kit of Creatorz-built assets (sent in with send_to_studio, then cloned/placed/varied) of repeated variants, never unique one-off forged boxes; adapt every borrowed/generated asset to the identity sheet before placing it. Prove the map by walking its routes in studio_playtest and run the drift audit before calling it done.\n\
\n## Skills and protocol\n\
The Creatorz skills are MCP resources: read creatorz://skill/creatorz-workflow first, then the skill for the job (creatorz-roblox-ui, creatorz-roblox-scripting, creatorz-animation, creatorz-designz, creatorz-quality-review, creatorz-level-layout, creatorz-map-creation, creatorz-map-coherence...). Prompts are available for common jobs. Batch related tool calls, render once per phase, and keep two short sentences between phases.\n\
\n## My Stuff, Picturz, skills and the vault\n\
The user keeps notes, imported packs (SFX, asset packs), Picturz renders and custom skill packs in My Stuff. mystuff_list, mystuff_search and mystuff_read explore them (notes, packs, projects, picturz); notes_manage creates/updates/deletes notes; packs_manage lists or removes packs; pack_use_audio puts a real pack audio file into Soundz.\n\
Picturz renders EXACT images from a declarative JSON scene spec (canvas, no SVG): picturz_generate with a `spec` (+ preset) — iterate until pixel-right, the returned image shows the result. picturz_list shows past renders. picturz_forgegui and forgegui_account use the user's ForgeGUI key (Settings -> ForgeGUI) for AI generations; without a key use picturz_generate.\n\
Custom skill packs import with skills_import_pack (zip_path or folder): they install automatically and merge into every agent workspace on the next run. skills_list_custom lists custom (+ vault) skills, skills_read reads their SKILL.md; vault_status reports or downloads the Lih Folt Vault V2 (~1.40 GB, installed into Skills -> Library). app_navigate opens any app page; app_status snapshots the app (tabs, library, counts, key presence — never secrets).\n\
\n## Borrowing between your own models\n\
The user owns many models in the Library. borrow_list describes another model's parts/animations/sounds exactly; borrow_from_project copies a whole part (with children, voxels, shapes, pivots), a voxel region, an animation clip (tracks remapped to same-named parts — borrow the part first) or a sound into the current model. Source models are never modified. Prefer borrowing a good sword/arm/wing over rebuilding it.";

struct Conn {
    url: String,
    token: String,
}

fn send(out: &mut impl Write, v: &Value) {
    if let Ok(s) = serde_json::to_string(v) {
        let _ = writeln!(out, "{s}");
        let _ = out.flush();
    }
}

pub fn run_mcp_server() {
    let tab = std::env::var("CREATORZ_TAB").ok().filter(|s| !s.trim().is_empty());
    let mut conn: Option<Conn> = None;
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let msg: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(e) => {
                send(
                    &mut stdout,
                    &json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":format!("Parse error: {e}")}}),
                );
                continue;
            }
        };
        for out in handle(&msg, &mut conn, &tab) {
            send(&mut stdout, &out);
        }
    }
}

fn offline_tool(err: &str) -> Value {
    json!({
        "name": "creatorz_connect",
        "description": format!("The Creatorz app is not reachable ({err}). Ask the user to open Creatorz, then call this tool to connect and load the full Creatorz toolset."),
        "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
        "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
    })
}

fn rpc_error(id: Value, code: i64, message: &str) -> Vec<Value> {
    vec![json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})]
}

fn handle(m: &Value, conn: &mut Option<Conn>, tab: &Option<String>) -> Vec<Value> {
    if !m.is_object() || m.get("jsonrpc").and_then(Value::as_str) != Some("2.0") || m.get("method").and_then(Value::as_str).is_none() {
        return rpc_error(Value::Null, -32600, "Invalid JSON-RPC request (batch messages are not supported)");
    }
    let method = m.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let id = match m.get("id") {
        Some(id) if id.is_string() || id.is_i64() || id.is_u64() => id.clone(),
        Some(_) => return rpc_error(Value::Null, -32600, "Request id must be a string or integer"),
        None => return vec![], // notification (initialized, cancelled, ...)
    };
    if m.get("params").is_some_and(|params| !params.is_object()) {
        return rpc_error(id, -32602, "Request params must be an object");
    }
    let mut extra: Vec<Value> = vec![];
    let result: Result<Value, (i64, String)> = match method {
        "initialize" => {
            let Some(requested) = m["params"]["protocolVersion"].as_str() else {
                return rpc_error(id, -32602, "initialize requires protocolVersion");
            };
            let pv = match requested {
                "2024-11-05" | "2025-03-26" | "2025-06-18" => requested,
                _ => "2025-06-18",
            };
            Ok(json!({
                "protocolVersion": pv,
                "capabilities": {
                    "tools": { "listChanged": true },
                    "resources": { "subscribe": false, "listChanged": false },
                    "prompts": { "listChanged": false },
                    "logging": {}
                },
                "serverInfo": { "name": "creatorz", "title": "Creatorz Studio", "version": env!("CARGO_PKG_VERSION") },
                "instructions": INSTRUCTIONS
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => match call(conn, tab, "__list_tools", json!({})) {
            Ok(v) => Ok(json!({ "tools": filter_tools(v.get("tools").cloned().unwrap_or(json!([]))) })),
            Err(e) => Ok(json!({ "tools": [offline_tool(&e)] })),
        },
        "tools/call" => {
            let name = m["params"]["name"].as_str().unwrap_or("").to_string();
            let args = m["params"].get("arguments").cloned().unwrap_or(json!({}));
            if name.is_empty() || name.starts_with("__") || !args.is_object() {
                return rpc_error(id, -32602, "tools/call requires a public tool name and object arguments");
            }
            if name != "creatorz_connect" && !tool_enabled(&name) {
                return rpc_error(id, -32602, &format!("{name} is disabled by CREATORZ_TOOLS for this session"));
            }
            if name == "creatorz_connect" {
                *conn = None;
                match connect(true) {
                    Ok(c) => {
                        *conn = Some(c);
                        extra.push(json!({"jsonrpc":"2.0","method":"notifications/tools/list_changed"}));
                        Ok(json!({"content":[{"type":"text","text":"Connected to Creatorz. The full toolset is now available (refresh the tool list)."}]}))
                    }
                    Err(e) => Ok(json!({"content":[{"type":"text","text":e}],"isError":true})),
                }
            } else {
                match call(conn, tab, &name, args) {
                    Ok(v) => {
                        if v.get("content").is_some() {
                            Ok(v)
                        } else {
                            Ok(json!({"content":[{"type":"text","text": v.to_string()}]}))
                        }
                    }
                    Err(e) => Ok(json!({"content":[{"type":"text","text":e}],"isError":true})),
                }
            }
        }
        "resources/list" => match call(conn, tab, "__resources", json!({})) {
            Ok(v) => Ok(json!({ "resources": v.get("resources").cloned().unwrap_or(json!([])) })),
            Err(_) => Ok(json!({ "resources": [] })),
        },
        "resources/templates/list" => Ok(json!({ "resourceTemplates": [] })),
        "resources/read" => {
            let uri = m["params"]["uri"].as_str().unwrap_or("");
            if !uri.starts_with("creatorz://") {
                return rpc_error(id, -32602, "Unknown resource uri: use one from resources/list (creatorz://skill/<id>)");
            }
            match call(conn, tab, "__read_resource", json!({ "uri": uri })) {
                Ok(v) => Ok(v),
                Err(e) => Err((-32603, format!("Cannot read {uri}: {e}"))),
            }
        },
        "prompts/list" => Ok(json!({ "prompts": prompts() })),
        "prompts/get" => {
            let name = m["params"]["name"].as_str().unwrap_or("");
            let args = m["params"].get("arguments").cloned().unwrap_or(json!({}));
            match prompt_messages(name, &args) {
                Some((description, text)) => Ok(json!({
                    "description": description,
                    "messages": [{ "role": "user", "content": { "type": "text", "text": text } }]
                })),
                None => Err((-32602, format!("Unknown prompt: {name}"))),
            }
        },
        _ => Err((-32601, format!("Method not found: {method}"))),
    };
    let mut out = vec![match result {
        Ok(r) => json!({"jsonrpc":"2.0","id":id,"result":r}),
        Err((code, message)) => json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}}),
    }];
    out.extend(extra);
    out
}

/// `CREATORZ_TOOLS=studio_info,studio_tree,...` narrows the toolset for one session (a focused
/// sub-agent, a client with a small context). Unset means every tool.
fn enabled_names() -> Option<Vec<String>> {
    let raw = std::env::var("CREATORZ_TOOLS").ok()?;
    let list: Vec<String> = raw.split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    (!list.is_empty()).then_some(list)
}

fn tool_enabled(name: &str) -> bool {
    enabled_names().is_none_or(|list| list.iter().any(|n| n == name))
}

fn filter_tools(tools: Value) -> Value {
    let Some(list) = enabled_names() else { return tools };
    Value::Array(
        tools
            .as_array()
            .map(|a| a.iter().filter(|t| t.get("name").and_then(Value::as_str).is_some_and(|n| list.iter().any(|x| x == n))).cloned().collect())
            .unwrap_or_default(),
    )
}

fn prompts() -> Value {
    json!([
        {
            "name": "build-game",
            "title": "Build a Roblox game from an idea",
            "description": "Plan the complete game, then build systems, UI and content in the connected place.",
            "arguments": [{ "name": "idea", "description": "The game idea, in one or two sentences", "required": true }]
        },
        {
            "name": "design-ui",
            "title": "Design an interface and build it",
            "description": "Design the screen on the Designz artboard, then rebuild it in Studio with CreatorzUI.",
            "arguments": [{ "name": "brief", "description": "The screen, its purpose and its style", "required": true }]
        },
        {
            "name": "audit-place",
            "title": "Audit and fix the open place",
            "description": "Read the place, find what is broken, fix it and prove it with a play test.",
            "arguments": [{ "name": "focus", "description": "Optional area: combat, UI, data, performance…", "required": false }]
        },
        {
            "name": "asset-to-studio",
            "title": "Send an asset into the place",
            "description": "Make or pick an asset, send it to Studio, wire it and check it in a play test.",
            "arguments": [{ "name": "asset", "description": "What to build and where it goes", "required": true }]
        },
        {
            "name": "exact-image",
            "title": "Render an exact image from code",
            "description": "Build a Picturz scene spec (canvas, no SVG) and iterate until it is pixel-right.",
            "arguments": [{ "name": "brief", "description": "What the image must show (thumbnail, icon, GUI mockup…)", "required": true }]
        },
        {
            "name": "borrow-asset",
            "title": "Borrow parts from another owned model",
            "description": "Copy parts, regions, animations or sounds from another Library model into the current one.",
            "arguments": [{ "name": "target", "description": "What to take and from which model", "required": true }]
        },
        {
            "name": "skill-pack",
            "title": "Import a custom skill pack",
            "description": "Import a zip or folder of skills, list what landed, and read the new skills.",
            "arguments": [{ "name": "source", "description": "Path to the .zip pack or the skills folder", "required": true }]
        },
        {
            "name": "build-map",
            "title": "Build a complete, coherent map",
            "description": "Plan the layout (zones, routes, landmarks), build from a prop kit with one identity (palette, materials, scale, light), then prove it by walking the routes and running the coherence audit.",
            "arguments": [{ "name": "brief", "description": "What the map must be: theme/era, zones, size, must-have landmarks", "required": true }]
        },
        {
            "name": "account-task",
            "title": "Do something on the Roblox account",
            "description": "Publish, upload, read data or change an experience through Open Cloud, with the user approving every change.",
            "arguments": [{ "name": "task", "description": "The account task and the ids it involves", "required": true }]
        }
    ])
}

fn prompt_messages(name: &str, args: &Value) -> Option<(&'static str, String)> {
    let arg = |k: &str| args.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    match name {
        "build-game" => Some((
            "Build a complete Roblox game from an idea",
            format!(
                "Build this game in the place connected to Creatorz: {}\n\nRead creatorz://skill/creatorz-game-blueprint and creatorz://skill/creatorz-roblox-studio first. Start with studio_info and studio_tree, plan the systems, data, remotes, UI and progression, then build it end to end. Use CreatorzUI for every interface (studio_ui_kit), make the models, animations, effects and sounds it needs with the Creatorz tools, wire them in and test with studio_playtest and studio_screenshot. Do not stop at a grey prototype. Report what you built and what is left.",
                arg("idea")
            ),
        )),
        "design-ui" => Some((
            "Design an interface and build it",
            format!(
                "Design this interface on the Designz artboard: {}\n\nRead creatorz://skill/creatorz-designz and creatorz://skill/creatorz-roblox-ui. Use designz_list, designz_block, designz_add/designz_update, gradients, effects and real Lucide icons; keep it 1280x720 with a clear hierarchy. Then export it (designz_export) and rebuild it in Studio with CreatorzUI, wrapped in a UIScale. Play test and screenshot before calling it done.",
                arg("brief")
            ),
        )),
        "audit-place" => Some((
            "Audit and fix the open place",
            format!(
                "Audit the place connected to Creatorz{}, fix what is broken and prove the fixes.\n\nRead creatorz://skill/creatorz-quality-review and creatorz://skill/creatorz-roblox-scripting. Start with studio_outline and studio_place_audit for the cheap map, then read the tree, the relevant scripts and the output, list the real problems by severity, then fix them with the narrowest tool. Test with studio_playtest and look with studio_screenshot. Report each fix and its evidence.",
                if arg("focus").is_empty() { String::new() } else { format!(" (focus: {})", arg("focus")) }
            ),
        )),
        "asset-to-studio" => Some((
            "Send an asset into the place",
            format!(
                "Get this asset into the place connected to Creatorz: {}\n\nRead creatorz://skill/creatorz-workflow and creatorz://skill/creatorz-roblox-export. Make or select the asset, render_views to judge it, send it with send_to_studio (clips are imported with studio_import_animation, never recreated), wire it with studio_write_script and check it in a play test.",
                arg("asset")
            ),
        )),
        "borrow-asset" => Some((
            "Borrow elements from another owned model",
            format!(
                "Take elements from another model this user owns and put them in the current one: {}\n\nCall borrow_list on the source model first to see its parts/animations/sounds exactly, then borrow_from_project (kind part for a whole part with children, kind region for a voxel slice, kind animation for a clip, kind sound for a sound). Borrow the part BEFORE its animation so tracks map onto it. The source model is never modified. Report what landed and under what names.",
                arg("target")
            ),
        )),
        "exact-image" => Some((
            "Render an exact image from a Picturz spec",
            format!(
                "Render this image exactly with Picturz: {}\n\nRead creatorz://skill/creatorz-picturz first. Call picturz_generate with a `spec` (background gradient/solid, eyebrow/title/subtitle with wrapping, shapes rect/circle/triangle/polygon/star/line/text/image; coordinates pixels or 0-1 fractions) and a preset (roblox-thumb, youtube-thumb, icon…). Look at the returned image, fix the spec, render again until it is pixel-right, then report the saved file. Only use picturz_forgegui (if a key is connected) when the image needs AI generation rather than exact code.",
                arg("brief")
            ),
        )),
        "skill-pack" => Some((
            "Import a custom skill pack and read it",
            format!(
                "Import this skill pack into Creatorz: {}\n\nCall skills_import_pack with zip_path (a .zip) or folder (a local folder of skill subfolders with SKILL.md). Then skills_list_custom to see what installed, and skills_read on each new skill so you follow its workflow. Report the installed ids and anything that looked broken.",
                arg("source")
            ),
        )),
        "build-map" => Some((
            "Build a complete, coherent Roblox map from a brief",
            format!(
                "Build this map in the place connected to Creatorz: {}\n\nRead creatorz://skill/creatorz-level-layout, creatorz://skill/creatorz-map-creation and creatorz://skill/creatorz-map-coherence first, then start with studio_info and studio_tree. Write the one-page plan (zones, ranked routes, landmarks, budget) and the identity sheet (theme, palette of 3-5 materials + 1 accent, silhouette language, scale anchors, light/fog, sound identity) before placing geometry. Follow the place's existing folder/material conventions. Shape the terrain, block out the districts and routes, dress them from a small kit of 2-4 variants per prop family (clone and vary scale/tint/rotation/mirror — never unique one-offs in a row, never the same prop twice in a row at the same scale/rotation/tint). Adapt every Creatorz/Marketplace/generated asset to the identity sheet (retint, material family, rescale to the anchors, rename) before placing it. No coplanar faces between roads/pavements/bases (offset 0.02-0.05 studs); static geometry anchored; collision intent visible (fences/hedges/kerbs behind invisible walls). Finish with lighting/atmosphere and audio zones, then PROVE it: studio_playtest walking spawn -> landmark -> objective -> back on every ranked route, studio_screenshot from spawn and each zone entrance, and the creatorz-map-coherence drift audit (material census, scale pass, kit discipline, signage, one atmosphere, walk test). Fix every failed audit item or name its exact location in the report. Do not stop at a grey blockout.",
                arg("brief")
            ),
        )),
        "account-task" => Some((
            "Do something on the Roblox account",
            format!(
                "Task on the user's Roblox account: {}\n\nCall account_status first. Use account_cloud with dry_run to show the exact request for anything destructive, then make the real call with the key the user connected. Read before writing, never invent ids, and report the status code and what actually changed. Data store writes need the old value kept.",
                arg("task")
            ),
        )),
        _ => None,
    }
}

fn call(conn: &mut Option<Conn>, tab: &Option<String>, tool: &str, args: Value) -> Result<Value, String> {
    for attempt in 0..2 {
        if conn.is_none() {
            *conn = Some(connect(attempt > 0 || tool != "__list_tools")?);
        }
        let c = conn.as_ref().unwrap();
        let body = json!({ "tab": tab, "tool": tool, "args": args.clone() });
        let res = ureq::AgentBuilder::new().redirects(0).build().post(&format!("{}/rpc", c.url))
            .set("Authorization", &format!("Bearer {}", c.token))
            .timeout(crate::bridge::tool_timeout(tool) + Duration::from_secs(10))
            .send_json(body);
        match res {
            Ok(r) => return r.into_json::<Value>().map_err(|e| format!("Invalid bridge response: {e}")),
            Err(ureq::Error::Status(code, r)) => {
                let txt = r.into_string().unwrap_or_default();
                if code == 401 && attempt == 0 {
                    *conn = None;
                    continue;
                }
                return Err(format!("Creatorz bridge error {code}: {txt}"));
            }
            Err(e) => {
                *conn = None;
                // A timeout is NOT a lost call: the app may still be executing (bridge.rs gives each
                // tool a budget that outlasts the webview). Retrying would re-execute the change.
                if is_timeout(&e) {
                    return Err(format!("Creatorz tool timed out after {} s without answering. The call may still be running in the app; inspect get_scene before retrying anything.", crate::bridge::tool_timeout(tool).as_secs() + 10));
                }
                if attempt == 0 && retry_safe(tool) {
                    continue;
                }
                return Err(format!("Creatorz connection failed: {e}. A change may already have executed; inspect get_scene before retrying it."));
            }
        }
    }
    Err("Cannot reach the Creatorz app".into())
}

fn is_timeout(e: &ureq::Error) -> bool {
    // ureq has no dedicated timeout variant in this version: its Display says "timed out" (the
    // global timeout fires when the whole request exceeds the bridge budget).
    format!("{e}").to_lowercase().contains("timed out")
}

fn retry_safe(tool: &str) -> bool {
    matches!(tool, "__list_tools" | "__status" | "get_scene" | "get_slice" | "get_voxels" | "get_animation" | "render_views")
}

fn valid_connection(url: &str, token: &str) -> bool {
    !token.trim().is_empty() && url.strip_prefix("http://127.0.0.1:").and_then(|port| port.parse::<u16>().ok()).is_some_and(|port| port > 0)
}

fn discovery_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("com.creatorz.app").join("bridge.json"))
}

fn read_discovery() -> Option<Conn> {
    let raw = std::fs::read_to_string(discovery_path()?).ok()?;
    let v: Value = serde_json::from_str(&raw).ok()?;
    let url = v.get("url")?.as_str()?.to_string();
    let token = v.get("token")?.as_str()?.to_string();
    valid_connection(&url, &token).then_some(Conn { url, token })
}

fn healthy(url: &str) -> bool {
    ureq::AgentBuilder::new().redirects(0).build().get(&format!("{url}/health"))
        .timeout(Duration::from_millis(1500))
        .call()
        .ok().and_then(|r| r.into_json::<Value>().ok()).is_some_and(|v| v["ok"] == true && v["app"] == "creatorz")
}

fn connect(allow_launch: bool) -> Result<Conn, String> {
    let configured_url = std::env::var("CREATORZ_BRIDGE_URL").ok();
    let configured_token = std::env::var("CREATORZ_TOKEN").ok();
    if configured_url.is_some() || configured_token.is_some() {
        let (Some(url), Some(token)) = (configured_url, configured_token) else {
            return Err("Both CREATORZ_BRIDGE_URL and CREATORZ_TOKEN must be set".into());
        };
        if !valid_connection(&url, &token) {
            return Err("Invalid local Creatorz bridge configuration".into());
        }
        if healthy(&url) {
            return Ok(Conn { url, token });
        }
        // A project-bound agent must never reconnect to a different running app instance.
        return Err("The configured Creatorz instance is not reachable. Restart this generation from the intended project.".into());
    }
    if let Some(c) = read_discovery() {
        if healthy(&c.url) {
            return Ok(c);
        }
    }
    if !allow_launch {
        return Err("Creatorz is not running".into());
    }
    // Launch the desktop app (same binary without --mcp) and wait for its bridge.
    if let Ok(exe) = std::env::current_exe() {
        let _ = Command::new(exe)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        for _ in 0..60 {
            thread::sleep(Duration::from_millis(500));
            if let Some(c) = read_discovery() {
                if healthy(&c.url) {
                    // give the webview a moment to register its listeners
                    thread::sleep(Duration::from_millis(1500));
                    return Ok(c);
                }
            }
        }
    }
    Err("Creatorz is not running and could not be started. Open the Creatorz app and retry.".into())
}
