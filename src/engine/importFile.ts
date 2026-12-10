import type { TreeNode } from "../core/export/robloxTree";

/**
 * Reads a model file the user wants in Roblox Studio: detects its format, extracts a
 * human/agent-readable summary of what is inside, and (for .rbxmx) converts it to the
 * Creatorz plugin tree so it can be rebuilt in Studio even without an Open Cloud key.
 *
 * .rbxm is the binary format: we parse its header + META/CLSS/PROP chunks (inflating
 * zlib chunks when needed) to list classes, instance counts and property names, plus the
 * readable strings (names, script sources). The binary itself is uploaded to Open Cloud
 * and inserted with LoadAsset, so nothing is lost in that path.
 */

export type ImportFormat = "rbxm" | "rbxmx" | "glb" | "gltf" | "fbx" | "obj" | "stl" | "ply" | "unknown";

/** Formats Open Cloud accepts directly for a Model asset. */
export const CLOUD_MIME: Partial<Record<ImportFormat, string>> = {
  rbxm: "model/x-rbxm",
  rbxmx: "model/x-rbxm",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  fbx: "model/fbx",
};

export const IMPORT_FILE_EXTENSIONS = ["rbxm", "rbxmx", "glb", "gltf", "fbx", "obj", "stl", "ply"];
export const IMPORT_FILE_ACCEPT = IMPORT_FILE_EXTENSIONS.map((e) => `.${e}`).join(",");

export interface ImportedFileInfo {
  format: ImportFormat;
  /** Short readable summary of the contents (classes, names, scripts...). */
  summary: string;
  /** Creatorz plugin tree, when the format can be rebuilt locally (.rbxmx only). */
  tree?: TreeNode;
  notes: string[];
}

const MAX_TREE_NODES = 4000;

/**
 * Model files attached in the composer, kept in memory by name so agent tools can
 * import them (attached_name) without the model having to echo megabytes of base64.
 */
const attachments = new Map<string, string>();
export function registerAttachment(name: string, base64: string) {
  attachments.set(name, base64);
}
export function getAttachment(name: string): string | undefined {
  return attachments.get(name);
}
export function attachmentsList(): string[] {
  return [...attachments.keys()];
}

export function fileExtension(name: string): string {
  return name.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
}

export function detectFormat(name: string, bytes: Uint8Array): ImportFormat {
  const head = bytes.length >= 8 ? String.fromCharCode(...bytes.slice(0, 8)) : "";
  if (head === "<roblox!") return "rbxm";
  if (head === "glTF") return "glb";
  const ext = fileExtension(name);
  if (trimmedStart(bytes).startsWith("<roblox")) return "rbxmx";
  return (IMPORT_FILE_EXTENSIONS.includes(ext) ? ext : "unknown") as ImportFormat;
}

function trimmedStart(bytes: Uint8Array): string {
  const n = Math.min(bytes.length, 2048);
  let s = "";
  for (let i = 0; i < n; i++) {
    const c = bytes[i];
    if (c === 0x3c || s.length > 0) s += String.fromCharCode(c);
    if (s.length >= 8) break;
  }
  return s;
}

async function inflate(bytes: Uint8Array<ArrayBufferLike>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function readableStrings(bytes: Uint8Array, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let run = "";
  const flush = () => {
    const s = run.trim();
    run = "";
    if (s.length >= 4 && /[A-Za-z]{2}/.test(s) && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  };
  for (const b of bytes) {
    if (b >= 32 && b < 127) run += String.fromCharCode(b);
    else flush();
    if (out.length >= limit) break;
  }
  flush();
  return out.slice(0, limit);
}

/** Parses the binary .rbxm container: classes, counts and property names per class. */
export async function summarizeRbxm(bytes: Uint8Array): Promise<{ summary: string; notes: string[] }> {
  const notes: string[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const instances = bytes.length >= 16 ? view.getUint32(12, true) : 0;
  const classes: { id: number; name: string; count: number }[] = [];
  const props = new Map<number, string[]>();
  let off = 17; // magic(8) + version(2) + classCount(2) + instanceCount(4) + reserved(1)
  const chunks: string[] = [];
  while (off + 12 <= bytes.length) {
    const type = String.fromCharCode(...bytes.slice(off, off + 4));
    const compLen = view.getUint32(off + 4, true);
    const rawLen = view.getUint32(off + 8, true);
    off += 12;
    if (type === "\0END" || type.includes("END")) break;
    let payload = bytes.slice(off, off + compLen);
    off += compLen;
    if (compLen !== rawLen) {
      try {
        payload = await inflate(payload);
      } catch {
        notes.push(`Chunk ${type} could not be inflated; the summary may be incomplete.`);
        continue;
      }
    }
    chunks.push(type);
    const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    if (type === "CLSS") {
      let p = 0;
      while (p + 4 <= payload.length) {
        const id = dv.getUint16(p, true);
        const nameLen = dv.getUint16(p + 2, true);
        p += 4;
        const name = new TextDecoder().decode(payload.slice(p, p + nameLen));
        p += nameLen;
        const count = p + 4 <= payload.length ? dv.getUint32(p, true) : 0;
        p += 4;
        classes.push({ id, name, count });
      }
    } else if (type === "PROP") {
      if (payload.length >= 3) {
        const id = dv.getUint16(0, true);
        const nameLen = dv.getUint16(2, true);
        const name = new TextDecoder().decode(payload.slice(4, 4 + nameLen));
        const list = props.get(id) ?? [];
        if (!list.includes(name)) list.push(name);
        props.set(id, list);
      }
    }
  }
  const lines: string[] = [`Binary Roblox model (.rbxm) — ${instances} instance(s), ${classes.length} class(es):`];
  for (const c of classes) {
    const p = props.get(c.id);
    lines.push(`- ${c.name} ×${c.count}${p?.length ? ` [${p.join(", ")}]` : ""}`);
  }
  const strings = readableStrings(bytes, 120).filter((s) => !classes.some((c) => c.name === s));
  if (strings.length) lines.push(`Readable names/strings inside: ${strings.slice(0, 60).join(", ")}`);
  lines.push("Chunks: " + [...new Set(chunks)].join(", "));
  notes.push("Insert this file as-is (uploaded to Open Cloud, then LoadAsset in Studio) so meshes, scripts and references survive exactly.");
  return { summary: lines.join("\n"), notes };
}

// --------------------------------------------------------------- rbxmx (XML)

const num = (el: Element, tag: string) => {
  const v = el.getElementsByTagName(tag)[0]?.textContent;
  const n = v === null || v === undefined ? NaN : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const childNum = (el: Element, tag: string) => {
  for (const c of Array.from(el.children)) if (c.tagName === tag) return parseFloat(c.textContent ?? "") || 0;
  return 0;
};

interface ParseCtx {
  count: number;
  skipped: string[];
  notes: string[];
  nameToId: Map<string, string>;
}

/** Converts one rbxmx property element to the plugin's JSON value shapes. */
function xmlValue(el: Element, ctx: ParseCtx): unknown {
  const tag = el.tagName;
  const text = el.textContent?.trim() ?? "";
  switch (tag) {
    case "bool":
      return text === "true";
    case "int":
    case "float":
    case "double":
      return parseFloat(text);
    case "token": // enum stored as a number: Values.decode accepts plain numbers for enums
      return parseInt(text, 10);
    case "string":
      return el.textContent ?? "";
    case "Vector3":
      return { t: "Vector3", v: [childNum(el, "X"), childNum(el, "Y"), childNum(el, "Z")] };
    case "Vector2":
      return { t: "Vector2", v: [childNum(el, "X"), childNum(el, "Y")] };
    case "CFrame":
      return {
        t: "CFrame",
        v: [
          childNum(el, "X"), childNum(el, "Y"), childNum(el, "Z"),
          childNum(el, "R00"), childNum(el, "R01"), childNum(el, "R02"),
          childNum(el, "R10"), childNum(el, "R11"), childNum(el, "R12"),
          childNum(el, "R20"), childNum(el, "R21"), childNum(el, "R22"),
        ],
      };
    case "Color3": {
      const f = (k: string) => Math.round(Math.min(1, Math.max(0, childNum(el, k))) * 255);
      return { t: "Color3", v: [f("R"), f("G"), f("B")] };
    }
    case "Color3uint8": {
      const n = parseInt(text, 10) || 0;
      return { t: "Color3", v: [(n >> 16) & 255, (n >> 8) & 255, n & 255] };
    }
    case "UDim":
      return { t: "UDim", v: [childNum(el, "XS"), childNum(el, "XO")] };
    case "UDim2":
      return { t: "UDim2", v: [childNum(el, "XS"), childNum(el, "XO"), childNum(el, "YS"), childNum(el, "YO")] };
    case "Rect":
      return { t: "Rect", v: [childNum(el, "MinX"), childNum(el, "MinY"), childNum(el, "MaxX"), childNum(el, "MaxY")] };
    case "NumberRange":
      return { t: "NumberRange", v: [childNum(el, "Min"), childNum(el, "Max")] };
    case "NumberSequence":
      return undefined;
    case "BrickColor": {
      const n = parseInt(text, 10);
      return Number.isFinite(n) ? { t: "BrickColor", v: n } : undefined;
    }
    case "Ref": {
      const id = ctx.nameToId.get(text);
      return id ? { t: "Ref", id } : undefined; // external/nil reference: dropped, noted by caller
    }
    case "Content":
      return text || undefined;
    default:
      ctx.skipped.push(tag);
      return undefined;
  }
}

/** Properties a MeshPart carries as content ids (kept as strings/known props). */
const CONTENT_PROPS = new Set(["MeshId", "TextureID", "CollisionMeshId"]);

function itemToNode(item: Element, ctx: ParseCtx): TreeNode {
  ctx.count++;
  const className = item.getAttribute("class") ?? "Folder";
  const referent = item.getAttribute("referent") ?? undefined;
  const node: TreeNode = { ClassName: className };
  if (referent) node.id = referent;
  const props: Record<string, unknown> = {};
  let name: string | undefined;
  let source: string | undefined;
  const attributes: Record<string, number | string | boolean> = {};
  const tags: string[] = [];
  for (const child of Array.from(item.children)) {
    if (child.tagName === "Properties") {
      for (const p of Array.from(child.children)) {
        const propName = p.getAttribute("name");
        if (!propName) continue;
        if (CONTENT_PROPS.has(propName)) {
          const v = p.textContent?.trim();
          if (v) props[propName] = v;
          continue;
        }
        const v = xmlValue(p, ctx);
        if (v === undefined) continue;
        if (propName === "Name" && typeof v === "string") name = v;
        else if (propName === "Source" && typeof v === "string") source = v;
        else if (propName === "Tags" && typeof v === "string") tags.push(...v.split(";").map((t) => t.trim()).filter(Boolean));
        else props[propName] = v;
      }
    } else if (child.tagName === "Attributes") {
      for (const a of Array.from(child.children)) {
        const an = a.getAttribute("name");
        if (!an) continue;
        const v = xmlValue(a, ctx);
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") attributes[an] = v;
      }
    }
  }
  if (name) node.Name = name;
  if (Object.keys(props).length) node.Properties = props;
  if (source) node.Source = source;
  if (Object.keys(attributes).length) node.Attributes = attributes;
  if (tags.length) (node as TreeNode & { Tags?: string[] }).Tags = tags;
  const kids: TreeNode[] = [];
  for (const c of Array.from(item.children)) {
    if (c.tagName === "Item" && ctx.count < MAX_TREE_NODES) kids.push(itemToNode(c, ctx));
  }
  if (kids.length) node.Children = kids;
  return node;
}

function collectReferents(root: Element, ctx: ParseCtx) {
  for (const el of Array.from(root.getElementsByTagName("Item"))) {
    const ref = el.getAttribute("referent");
    if (ref) ctx.nameToId.set(ref, ref);
  }
}

function outline(node: TreeNode, depth: number, lines: string[], budget: { n: number }) {
  if (budget.n-- <= 0) return;
  lines.push(`${"  ".repeat(depth)}${node.ClassName} "${node.Name ?? ""}"${node.Source ? " [script]" : ""}`);
  for (const c of node.Children ?? []) outline(c, depth + 1, lines, budget);
}

export function parseRbxmx(text: string): { tree: TreeNode; summary: string; notes: string[] } {
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const roblox = doc.querySelector("roblox");
  if (!roblox) throw new Error("This .rbxmx file has no <roblox> root: it may not be a Roblox model.");
  const ctx: ParseCtx = { count: 0, skipped: [], notes: [], nameToId: new Map() };
  collectReferents(roblox, ctx);
  const tops = Array.from(roblox.children).filter((c) => c.tagName === "Item");
  const nodes = tops.map((t) => itemToNode(t, ctx));
  const tree: TreeNode =
    nodes.length === 1
      ? nodes[0]
      : { ClassName: "Folder", Name: "ImportedModel", Children: nodes };
  const byClass = new Map<string, number>();
  const walk = (n: TreeNode) => {
    byClass.set(n.ClassName, (byClass.get(n.ClassName) ?? 0) + 1);
    n.Children?.forEach(walk);
  };
  walk(tree);
  let scripts = 0;
  const countScripts = (n: TreeNode) => {
    if (n.Source) scripts++;
    n.Children?.forEach(countScripts);
  };
  countScripts(tree);
  const lines = outlineLines(tree);
  const classes = [...byClass.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ×${n}`).join(", ");
  const summary = [
    `XML Roblox model (.rbxmx) — ${ctx.count} instance(s)${scripts ? `, ${scripts} script(s)` : ""}.`,
    `Classes: ${classes}`,
    lines,
  ].join("\n");
  const notes: string[] = [];
  if (ctx.count >= MAX_TREE_NODES) notes.push(`Tree conversion stopped at ${MAX_TREE_NODES} instances; upload the file itself for the full model.`);
  if (ctx.skipped.length) notes.push(`Property types not carried by the tree fallback: ${[...new Set(ctx.skipped)].join(", ")} (uploaded files keep everything; external Refs are dropped).`);
  notes.push("Without an Open Cloud key this file is rebuilt in Studio from the parsed tree: plain properties, scripts and internal references survive; MeshPart geometry stays a MeshPart only when it has a MeshId content id.");
  return { tree, summary, notes };
}

function outlineLines(tree: TreeNode): string {
  const lines: string[] = [];
  outline(tree, 0, lines, { n: 120 });
  return lines.join("\n");
}

/** Full inspection of an imported file: format, readable summary, optional tree. */
export async function inspectImportFile(fileName: string, bytes: Uint8Array): Promise<ImportedFileInfo> {
  const format = detectFormat(fileName, bytes);
  const kb = (bytes.length / 1024).toFixed(0);
  if (format === "rbxm") {
    const { summary, notes } = await summarizeRbxm(bytes);
    return { format, summary: `${fileName} (${kb} KB)\n${summary}`, notes };
  }
  if (format === "rbxmx") {
    const text = new TextDecoder().decode(bytes);
    const { tree, summary, notes } = parseRbxmx(text);
    return { format, summary: `${fileName} (${kb} KB)\n${summary}`, tree, notes };
  }
  if (format === "unknown") {
    const strings = readableStrings(bytes, 40);
    return {
      format,
      summary: `${fileName} (${kb} KB) — unrecognized format.\nFirst readable strings: ${strings.slice(0, 25).join(", ")}`,
      notes: ["Supported files: .rbxm, .rbxmx, .glb, .gltf, .fbx, .obj, .stl, .ply."],
    };
  }
  const strings = readableStrings(bytes, 60);
  return {
    format,
    summary: `${fileName} (${kb} KB) — ${format.toUpperCase()} 3D model file.\nReadable strings: ${strings.slice(0, 35).join(", ")}`,
    notes: [],
  };
}
