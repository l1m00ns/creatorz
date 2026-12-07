// Opens the Creatorz web build in a headless browser, seeded with the user's real projects and
// conversations (API keys removed), so the film shows the real interface with real work in it.
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const APP = "http://localhost:1420/";
export const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../film/assets/capture");
const DATA = path.join(process.env.APPDATA, "com.creatorz.app");
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

export const VIEW = { width: 1440, height: 810 };

const read = (p) => fs.readFileSync(path.join(DATA, p), "utf8");

/** localStorage entries that make the web build open with these projects and their chats. */
export function seed({ projects, active }) {
  const settings = JSON.parse(read("settings.json"));
  settings.connections = {};
  settings.roblox = { ...settings.roblox, apiKey: "", creatorId: "" };
  settings.appearance = { ...settings.appearance, accent: "ember", autoCollapse: true };
  settings.onboarded = true;
  settings.openTabs = projects;
  settings.activeTab = active;
  settings.sidebarCollapsed = true;
  const out = { "creatorz.settings": JSON.stringify(settings), "creatorz.aiWidth": "380" };
  const summaries = [];
  for (const id of projects) {
    const meta = JSON.parse(read(`projects/${id}.meta.json`));
    out[`creatorz.project.${id}`] = read(`projects/${id}.json`);
    if (meta.thumbnail) out[`creatorz.thumb.${id}`] = meta.thumbnail;
    summaries.push({ ...meta, thumbnail: undefined });
  }
  out["creatorz.projects"] = JSON.stringify(summaries);
  const convs = [];
  for (const f of fs.readdirSync(path.join(DATA, "conversations")).filter((f) => f.endsWith(".meta.json"))) {
    const meta = JSON.parse(read(`conversations/${f}`));
    if (!projects.includes(meta.projectId)) continue;
    out[`creatorz.conversation.${meta.id}`] = read(`conversations/${meta.id}.json`);
    convs.push(meta);
  }
  out["creatorz.conversations"] = JSON.stringify(convs.sort((a, b) => b.updatedAt - a.updatedAt));
  return out;
}

export async function open({ projects, active, scale = 2.5 }) {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--hide-scrollbars", "--mute-audio", "--no-first-run"],
    defaultViewport: { ...VIEW, deviceScaleFactor: scale },
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 200)));
  await page.goto(APP, { waitUntil: "domcontentloaded" });
  await page.evaluate((entries) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, seed({ projects, active }));
  await page.goto(APP, { waitUntil: "networkidle0" });
  await sleep(2500);
  return { browser, page };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs code against the app's own modules inside the page. */
export const app = (page, fn, arg) => page.evaluate(fn, arg);

export async function shot(page, name, clip) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, clip, type: name.endsWith(".jpg") ? "jpeg" : "png", ...(name.endsWith(".jpg") ? { quality: 92 } : {}) });
  return file;
}
