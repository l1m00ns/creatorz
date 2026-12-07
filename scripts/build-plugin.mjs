// Packs plugin/src/*.lua into the .rbxmx Roblox Studio loads from its Plugins folder.
// Main.server.lua is the Script; every other file becomes a ModuleScript child named after the file.
// plugin/kit becomes a Kit folder the plugin copies into places: the CreatorzUI module with Lucide inside.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "plugin", "src");
const kitDir = join(root, "plugin", "kit");
const outFile = join(root, "src-tauri", "resources", "Creatorz.rbxmx");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// a CDATA section cannot contain its own terminator
const cdata = (s) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;

let n = 0;
const ref = () => `RBX${(++n).toString(16).toUpperCase().padStart(8, "0")}`;

const item = (cls, name, source, children = "") =>
  `<Item class="${cls}" referent="${ref()}"><Properties><string name="Name">${esc(name)}</string><ProtectedString name="Source">${cdata(source)}</ProtectedString></Properties>${children}</Item>`;

const files = readdirSync(srcDir).filter((f) => f.endsWith(".lua"));
const main = files.find((f) => f.endsWith(".server.lua"));
if (!main) throw new Error("plugin/src needs a *.server.lua file");

const modules = files
  .filter((f) => f !== main)
  .sort()
  .map((f) => item("ModuleScript", f.replace(/\.lua$/, ""), readFileSync(join(srcDir, f), "utf8")))
  .join("");

const stringValue = (name, value) =>
  `<Item class="StringValue" referent="${ref()}"><Properties><string name="Name">${esc(name)}</string><string name="Value">${esc(value)}</string></Properties></Item>`;
const folder = (name, children) => `<Item class="Folder" referent="${ref()}"><Properties><string name="Name">${esc(name)}</string></Properties>${children}</Item>`;
const kitFile = (f) => readFileSync(join(kitDir, f), "utf8");
const kit = folder(
  "Kit",
  item("ModuleScript", "CreatorzUI", kitFile("CreatorzUI.lua"), item("ModuleScript", "Lucide", kitFile("Lucide.luau"), stringValue("LICENSE", kitFile("LICENSE-lucide.txt")))),
);

const xml =
  `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">` +
  `<External>null</External><External>nil</External>` +
  item("Script", "Creatorz", readFileSync(join(srcDir, main), "utf8"), modules + kit) +
  `</roblox>`;

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, xml);
console.log(`plugin: ${files.length} files, ${(xml.length / 1024).toFixed(1)} KB -> ${outFile}`);
