// Bundles scene3d.ts (with the app's geometry code and three) into one classic script for the film and the brand pages.
import { build } from "rolldown";
import fs from "node:fs";
const out = "../film/lib/scene3d.js";
await build({
  input: "scene3d.ts",
  cwd: process.cwd(),
  output: { file: out, format: "iife", minify: true },
  resolve: { tsconfigFilename: undefined },
  logLevel: "warn",
});
// The film renders frame by frame from the timeline: take the wall clock and unseeded randomness out of the
// bundle (three's uuids and clock, the app's id helper). Nothing drawn depends on them.
const src = fs.readFileSync(out, "utf8");
const seeded = "var __hfSeed=1;function __hfRand(){__hfSeed=__hfSeed*16807%2147483647;return(__hfSeed-1)/2147483646};";
fs.writeFileSync(out, seeded + src.replaceAll("Math.random()", "__hfRand()").replaceAll("performance.now()", "(0)").replaceAll("Date.now()", "(0)").replaceAll("requestAnimationFrame", "hfNoAnimationFrame"));
fs.mkdirSync("../brand/lib", { recursive: true });
fs.copyFileSync(out, "../brand/lib/scene3d.js");
fs.mkdirSync("../film2/lib", { recursive: true });
fs.copyFileSync(out, "../film2/lib/scene3d.js");
console.log("scene3d.js", (fs.statSync(out).size / 1024).toFixed(0), "KB");
