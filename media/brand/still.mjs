// Screenshots a local page once it sets window.done: node still.mjs page.html out.png width height [scale]
import puppeteer from "puppeteer-core";
import path from "node:path";
import { pathToFileURL } from "node:url";
const [page_, out, w, h, scale = "1"] = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
  args: ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--allow-file-access-from-files", "--hide-scrollbars"],
  defaultViewport: { width: +w, height: +h, deviceScaleFactor: +scale },
});
const page = await browser.newPage();
page.on("console", (m) => console.log("console:", m.text().slice(0, 300)));
page.on("pageerror", (e) => console.log("pageerror:", e.message));
const [file, query] = page_.split("?");
await page.goto(pathToFileURL(path.resolve(file)).href + (query ? "?" + query : ""));
await page.waitForFunction("window.done === true || document.title.startsWith('ERR')", { timeout: 60000 });
console.log("title:", await page.title());
await page.screenshot({ path: out, omitBackground: false });
await browser.close();
