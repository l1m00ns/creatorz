// Renders every brand image: node build.mjs (needs Edge; reads banner.html and lib/scene3d.js)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
const ff = fs.readFileSync("../capture/ffbin.txt", "utf8").trim().replace(/^\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`) + "/ffmpeg.exe";
const jobs = [
  ["avatar", 1024, 1024, "creatorz-avatar-1024.png"],
  ["avatar-light", 1024, 1024, "creatorz-avatar-light-1024.png"],
  ["avatar-ember", 1024, 1024, "creatorz-avatar-ember-1024.png"],
  ["youtube", 2560, 1440, "youtube-banner-2560x1440.png"],
  ["thumbnail", 1280, 720, "youtube-thumbnail-1280x720.png"],
  ["x", 1500, 500, "x-header-1500x500.png"],
  ["linkedin", 1584, 396, "linkedin-banner-1584x396.png"],
  ["discord", 960, 540, "discord-banner-960x540.png"],
  ["twitch", 1200, 480, "twitch-banner-1200x480.png"],
  ["og", 1200, 630, "og-image-1200x630.png"],
];
for (const f of fs.existsSync("out") ? fs.readdirSync("out") : []) fs.rmSync(`out/${f}`);
fs.mkdirSync("out", { recursive: true });
for (const [kind, w, h, name] of jobs) {
  execFileSync("node", ["still.mjs", `banner.html?kind=${kind}`, `out/${name}`, String(w), String(h), "1"], { stdio: "inherit" });
}
execFileSync(ff, ["-y", "-loglevel", "error", "-i", "out/creatorz-avatar-1024.png", "-vf", "scale=400:400:flags=lanczos", "out/creatorz-avatar-400.png"]);
console.log(fs.readdirSync("out").join("\n"));
