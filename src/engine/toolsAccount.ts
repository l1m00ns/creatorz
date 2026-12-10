import type { ToolDef } from "./tools";
import { ipc, isTauri } from "../lib/ipc";
import { useApp } from "../store/app";
import { bool, en, obj, str } from "./toolkit";

/**
 * Actions on the user's Roblox account through the Open Cloud API.
 *
 * The app is a locked-down transport: fixed host, no redirects, path validated in Rust. Calls run
 * immediately once the user has connected their own Open Cloud key.
 */

const key = () => useApp.getState().settings.roblox;

function cloudKey(): { apiKey: string; creatorType: "user" | "group"; creatorId: string } {
  const r = key();
  if (!r.apiKey.trim()) throw new Error("No Open Cloud key. The user adds one in Creatorz → Roblox Studio → Open Cloud key (Creator Hub → Credentials, with the scopes the action needs).");
  const creatorId = r.creatorId.trim();
  if (!creatorId) throw new Error("No owner id. The user sets their user (or group) id beside the Open Cloud key in Creatorz → Roblox Studio.");
  return { apiKey: r.apiKey.trim(), creatorType: r.creatorType, creatorId };
}

const truncate = (v: unknown, n = 1600) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

export const ACCOUNT_TOOLS: ToolDef[] = [
  {
    name: "account_cloud",
    title: "Call the Roblox Open Cloud API",
    category: "studio",
    mutates: true,
    description:
      "Make one call to the Roblox Open Cloud API on the user's account with their own key. The host is always apis.roblox.com and the path cannot leave it. Use GET to read (experiences, places, data stores, assets, groups), POST/PATCH/PUT to change, DELETE to remove. Real endpoints you can use: GET /cloud/v2/users/{userId}; GET /cloud/v2/universes/{universeId}; PATCH /cloud/v2/universes/{universeId}; GET /cloud/v2/universes/{universeId}/places/{placeId}; PATCH /cloud/v2/universes/{universeId}/places/{placeId}; GET/POST/PATCH/DELETE /cloud/v2/universes/{universeId}/data-stores/{store}/entries/{key}; POST /cloud/v2/universes/{universeId}/data-stores/{store}/entries:increment; GET /cloud/v2/universes/{universeId}/user-restrictions; GET /cloud/v2/groups/{groupId}/memberships; POST /assets/v1/assets is covered by account_upload_asset; publishing a place file is covered by account_publish_place. Pass `dry_run` first for a destructive call to see the exact request without sending it. Respect the scopes of the user's key (the error says which scope is missing), never guess ids (read them first), and report exactly what changed.",
    schema: obj(
      {
        method: en(["GET", "POST", "PATCH", "PUT", "DELETE"], "HTTP method"),
        path: str("Path on apis.roblox.com, starting with /, e.g. /cloud/v2/universes/123456"),
        body: { description: "JSON body for POST, PATCH and PUT", type: "object" },
        file_path: str("Absolute path of a file to send as multipart/form-data (place publishing)"),
        file_field: str("Multipart field name (default file; place versions use file)"),
        file_name: str("File name in the multipart part"),
        mime: str("MIME type, e.g. application/octet-stream or application/xml"),
        dry_run: bool("Show the exact request and return without sending it"),
      },
      ["method", "path"],
    ),
    run: async (a) => {
      const method = String(a.method ?? "GET").toUpperCase();
      const path = String(a.path ?? "").trim();
      if (!path.startsWith("/")) throw new Error("path must start with / and be relative to apis.roblox.com.");
      if (!isTauri) throw new Error("Open Cloud calls need the desktop app.");
      if (a.dry_run) {
        return `Dry run, nothing sent.\n${method} https://apis.roblox.com${path}\n${a.body ? `Body: ${truncate(a.body, 2000)}` : "No body."}${a.file_path ? `\nFile: ${a.file_path} (field ${a.file_field ?? "file"})` : ""}`;
      }
      const k = cloudKey();
      const r = await ipc.robloxCloud({
        apiKey: k.apiKey,
        method,
        path,
        body: a.body,
        filePath: a.file_path,
        fileField: a.file_field,
        fileName: a.file_name,
        mime: a.mime,
      });
      return `${method} ${path} → ${r.status}${r.ok ? "" : " (error)"}\n${truncate(r.body, 6000)}`;
    },
    summarize: (a) => `${String(a.method ?? "GET").toUpperCase()} ${a.path ?? ""}`,
  },
  {
    name: "account_status",
    title: "Check the Roblox account connection",
    category: "studio",
    mutates: false,
    description:
      "Check that the user's Open Cloud key works, and read the account behind it: the user (or group) it belongs to and the experiences they own. Read-only. Call it first when a task involves the Roblox account rather than the open Studio place.",
    schema: obj({}),
    run: async () => {
      const k = cloudKey();
      const owner = k.creatorType === "group" ? `/cloud/v2/groups/${k.creatorId}` : `/cloud/v2/users/${k.creatorId}`;
      const me = await ipc.robloxCloud({ apiKey: k.apiKey, method: "GET", path: owner });
      const lines = [`Open Cloud key for ${k.creatorType} ${k.creatorId}: ${me.status}${me.ok ? " (key works)" : " (check the id and the key's scopes)"}`, truncate(me.body, 1200)];
      const universes = await ipc.robloxCloud({
        apiKey: k.apiKey,
        method: "GET",
        path: k.creatorType === "group" ? `/cloud/v2/groups/${k.creatorId}/universes?maxPageSize=10` : `/cloud/v2/users/${k.creatorId}/universes?maxPageSize=10`,
      });
      lines.push(`Experiences: ${universes.status}`);
      lines.push(truncate(universes.body, 2400));
      return lines.join("\n");
    },
  },
  {
    name: "account_publish_place",
    title: "Publish a place to the account",
    category: "studio",
    mutates: true,
    description:
      "Publish a local .rbxl/.rbxlx file as a new version of a place on the user's account (POST /universes/v1/{universeId}/places/{placeId}/versions?versionType=Published). Needs an Open Cloud key with the Universe places write scope. Wants a file exported from this project or from Studio. Returns the version number.",
    schema: obj(
      {
        universe_id: str("Universe (experience) id"),
        place_id: str("Place id"),
        file_path: str("Absolute path of the .rbxl or .rbxlx file"),
        version_type: en(["Published", "Saved"], "Published by default"),
      },
      ["universe_id", "place_id", "file_path"],
    ),
    run: async (a) => {
      const k = cloudKey();
      const r = await ipc.robloxCloud({
        apiKey: k.apiKey,
        method: "POST",
        path: `/universes/v1/${encodeURIComponent(a.universe_id)}/places/${encodeURIComponent(a.place_id)}/versions?versionType=${a.version_type ?? "Published"}`,
        filePath: a.file_path,
        fileField: "file",
        mime: "application/octet-stream",
      });
      return r.ok ? `Published. Roblox answered ${r.status}: ${truncate(r.body, 1200)}` : `Publish failed (${r.status}): ${truncate(r.body, 2000)}`;
    },
    summarize: (a) => `place ${a.place_id}`,
  },
  {
    name: "account_upload_asset",
    title: "Upload an asset to the account",
    category: "studio",
    mutates: true,
    description:
      "Upload a file from disk as an asset on the user's account (model, decal or audio), then wait for the real asset id. Uses the Open Cloud asset upload API with the key's Assets write scope and the owner set beside the key (user or group). Use it for models, textures and audio that must exist outside Studio; `send_to_studio` already does this for the open place.",
    schema: obj(
      {
        file_path: str("Absolute path of the file"),
        asset_type: en(["Model", "Decal", "Audio"], "Asset type"),
        display_name: str("Name shown on Roblox (50 characters max)"),
        description: str("Description"),
      },
      ["file_path", "asset_type", "display_name"],
    ),
    run: async (a) => {
      const k = cloudKey();
      const base64 = await ipc.readFileBase64(a.file_path);
      const mime = a.asset_type === "Audio" ? "audio/ogg" : a.asset_type === "Decal" ? "image/png" : "model/gltf-binary";
      const r = await ipc.robloxUploadAsset({
        apiKey: k.apiKey,
        assetType: a.asset_type,
        displayName: String(a.display_name).slice(0, 50),
        description: String(a.description ?? "Created with Creatorz").slice(0, 1000),
        creatorType: k.creatorType,
        creatorId: k.creatorId,
        fileName: a.file_path.split(/[\\/]/).pop() || "asset.bin",
        mime,
        base64,
      });
      return `Uploaded. Asset id ${r.assetId}. Use rbxassetid://${r.assetId} in Studio.`;
    },
    summarize: (a) => a.display_name,
  },
  {
    name: "account_datastore",
    title: "Read or write a player's data",
    category: "studio",
    mutates: true,
    description:
      "Read, write or list entries of a data store on the user's account through Open Cloud, without opening Studio. Read the entry before a write and keep its old value: a wrong key can lose progress. The store name and scope must match what the game uses (the default scope is global). Use `op: list` to see keys, `get` to read one entry, `set` to write one, `delete` to remove one, `increment` to atomically add to a numeric entry. Body values are JSON and follow Roblox's data store entry format.",
    schema: obj(
      {
        universe_id: str("Universe (experience) id"),
        store: str("Data store name, e.g. PlayerData"),
        scope: str("Scope (default global)"),
        op: en(["get", "set", "delete", "list", "increment"], "Operation"),
        entry_key: str("Entry key, for get/set/delete/increment"),
        value: { description: "JSON value for set, or the delta object for increment", type: "object" },
        prefix: str("Only list keys starting with this"),
      },
      ["universe_id", "store", "op"],
    ),
    run: async (a) => {
      const k = cloudKey();
      const base = `/cloud/v2/universes/${encodeURIComponent(a.universe_id)}/data-stores/${encodeURIComponent(a.store)}`;
      const q = a.scope && a.scope !== "global" ? `?scope=${encodeURIComponent(a.scope)}` : "";
      const entry = () => (q ? `${q}&` : "?") + `entryKey=${encodeURIComponent(a.entry_key ?? "")}`;
      let method = "GET";
      let path = `${base}/entries${entry()}`;
      let body: unknown;
      if (a.op === "set") {
        method = "PATCH";
        body = { value: a.value ?? null };
      } else if (a.op === "delete") {
        method = "DELETE";
      } else if (a.op === "list") {
        path = `${base}/entries${q ? `${q}&` : "?"}maxPageSize=50${a.prefix ? `&filter=startsWith("${a.prefix}")` : ""}`;
      } else if (a.op === "increment") {
        method = "POST";
        path = `${base}/entries:increment${entry()}`;
        body = { amount: Number((a.value as { amount?: number } | undefined)?.amount ?? 1) };
      }
      const r = await ipc.robloxCloud({ apiKey: k.apiKey, method, path, body });
      return `${a.op} ${a.store}${a.entry_key ? `/${a.entry_key}` : ""} → ${r.status}\n${truncate(r.body, 4000)}`;
    },
    summarize: (a) => `${a.op} ${a.store}`,
  },
  {
    name: "account_asset_info",
    title: "Read asset metadata",
    category: "studio",
    mutates: false,
    description:
      "Read an asset's metadata from the user's account (type, name, description, moderation state, creator, versions) with Open Cloud: GET /assets/v1/assets/{assetId}. Read-only. Use it to confirm an upload before wiring its id into a game.",
    schema: obj({ asset_id: str("Asset id") }, ["asset_id"]),
    run: async (a) => {
      const k = cloudKey();
      const r = await ipc.robloxCloud({ apiKey: k.apiKey, method: "GET", path: `/assets/v1/assets/${encodeURIComponent(a.asset_id)}` });
      return `Asset ${a.asset_id} → ${r.status}\n${truncate(r.body, 4000)}`;
    },
    summarize: (a) => a.asset_id,
  },
];
