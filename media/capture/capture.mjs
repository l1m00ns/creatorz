// Captures every piece of the film from the real app: stills, frame sequences of the knife's
// inspection with its effect, the typed brief, the agent's steps, and the sounds made in Soundz.
import fs from "node:fs";
import path from "node:path";
import { OUT, open, shot, sleep } from "./lib.mjs";

const KNIFE = "prj_g8pwv6frxrml";
const SHOP = "prj_qh0nym6xr2tk";
const BRIEF = "Make me a galaxy karambit for my Roblox game";
const only = process.argv[2]; // run one part: stills | seq | type | sfx
const want = (k) => !only || only === k;

const SFX = path.resolve(OUT, "..", "sfx");
fs.mkdirSync(SFX, { recursive: true });

const { browser, page } = await open({ projects: [KNIFE, SHOP], active: KNIFE, scale: 2.5 });
const go = (fn, arg) => page.evaluate(fn, arg);

/** The knife's effect and sound, made with the engines and placed on the inspection. */
await go(async (id) => {
  const { useApp } = await import("/src/store/app.ts");
  const { getDoc } = await import("/src/store/doc.ts");
  const { executeTool } = await import("/src/engine/exec.ts");
  useApp.getState().activateTab(id);
  const doc = getDoc(id);
  const STAR = [[0, "#ffffff"], [0.4, "#c9b8ff"], [1, "#5b3fd6"]];
  await executeTool(doc, "create_effect", {
    name: "Galaxy flourish", duration: 1.4, seed: 7,
    layers: [
      { type: "flash", name: "Glint", length: 0.12, radius: [[0, 0.6], [1, 2.4]], color: [[0, "#ffffff"], [1, "#b7a4ff"]], intensity: 2.2 },
      { type: "particles", name: "Stars", sprite: "star", burst: 26, shape: "sphere", radius: 0.6, speed: [3, 9], drag: 2.6, gravity: -0.6, turbulence: 1.4, life: [0.5, 1.2], size: [[0, 0.9], [1, 0.1]], sizeVar: 0.5, spin: [-200, 200], color: STAR, intensity: 2 },
      { type: "particles", name: "Dust", sprite: "soft", burst: 40, shape: "sphere", radius: 1, speed: [1, 4], drag: 2, turbulence: 2, life: [0.6, 1.3], size: [[0, 0.5], [0.4, 1.4], [1, 0.2]], color: [[0, "#e6dcff"], [0.5, "#7b5cff"], [1, "#2a1b6e"]], opacity: [[0, 0], [0.15, 0.8], [1, 0]], intensity: 1.2 },
      { type: "shockwave", name: "Ring", length: 0.35, radius: [[0, 0.5], [1, 5]], thickness: 0.12, edge: 0.3, color: [[0, "#ffffff"], [1, "#8f74ff"]], intensity: 1.5 },
    ],
  }, "user");
  await executeTool(doc, "create_sound", {
    name: "Karambit flick", duration: 1.2,
    layers: [
      { type: "noise", name: "Air", noise: "pink", length: 0.32, filters: [{ type: "bandpass", cutoff: [[0, 500], [0.55, 2600], [1, 900]], q: 2.2 }], gain: [[0, 0], [0.55, 0.9], [1, 0]] },
      { type: "click", name: "Catch", start: 0.3, length: 0.003, filters: [{ type: "highpass", cutoff: 2500 }], gain: 0.6 },
      { type: "modal", name: "Blade", start: 0.3, material: "steel", shape: "bar", freq: 1350, contact: 0.12, ringTime: 0.7, gain: 0.55 },
    ],
    reverb: { mix: 0.12, decay: 0.7, size: 6 },
  }, "user");
  const clip = doc.project.animations.find((a) => a.name === "Inspection");
  await executeTool(doc, "attach_effect", { animation: clip.id, effect: "Galaxy flourish", time: 1.85, part: "Blade", offset: [5, -15.5, 0], scale: 2.4 }, "user");
  await executeTool(doc, "attach_sound", { animation: clip.id, sound: "Karambit flick", time: 1.55 }, "user");
}, KNIFE);

const studio = (s) => go(async (name) => (await import("/src/store/app.ts")).useApp.getState().openStudio(name), s);
const editor = (patch) => go(async (p) => (await import("/src/store/editor.ts")).useEditor.getState().set(p), patch);
const knife = (fn, arg) => go(fn, arg);
const atTime = (t) =>
  knife(async (time) => {
    const { useApp } = await import("/src/store/app.ts");
    const { getDoc } = await import("/src/store/doc.ts");
    const doc = getDoc(useApp.getState().activeTab);
    const clip = doc.project.animations.find((a) => a.name === "Inspection");
    doc.playback.clipId = clip.id;
    doc.playback.playing = false;
    doc.playback.time = time;
    doc.touch(false);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, t);

// ------------------------------------------------------------------ stills
if (want("stills")) {
  await studio("model");
  await sleep(1500);
  await page.click('[aria-label="Toggle steps"]');
  await sleep(600);
  // the agent's steps from its first batch of shapes, with the render it checked its work on
  await go(() => {
    const row = [...document.querySelectorAll("span,div")].find((e) => e.childElementCount === 0 && e.textContent?.trim() === "add_shapes ×2");
    row?.closest("div.group, li, div")?.scrollIntoView({ block: "start" });
  });
  await sleep(500);
  await atTime(0);
  await sleep(800);
  await shot(page, "model.png");

  await editor({ rightPanel: false });
  await studio("visualz");
  await go(async () => {
    const { useApp } = await import("/src/store/app.ts");
    const { getDoc } = await import("/src/store/doc.ts");
    const doc = getDoc(useApp.getState().activeTab);
    doc.fx.playing = false;
    doc.fx.time = 0.3;
    doc.fx.layer = 1;
    doc.touch(false);
  });
  await sleep(1800);
  await shot(page, "visualz.png");

  await studio("soundz");
  await sleep(2500);
  await shot(page, "soundz.png");

  await editor({ rightPanel: true });
  await go(async (id) => (await import("/src/store/app.ts")).useApp.getState().activateTab(id), SHOP);
  await sleep(2000);
  await page.click('[aria-label="Toggle steps"]');
  await sleep(600);
  await go(() => {
    const row = [...document.querySelectorAll("span,div")].find((e) => e.childElementCount === 0 && e.textContent?.trim() === "Studio status");
    row?.closest("div.group, li, div")?.scrollIntoView({ block: "start" });
  });
  await sleep(600);
  await shot(page, "roblox.png");
  await go(async (id) => (await import("/src/store/app.ts")).useApp.getState().activateTab(id), KNIFE);
  await sleep(1000);
}

// ------------------------------------------------------------------ frame sequences
async function sequence(name, from, to, fps = 30) {
  const dir = path.join(OUT, name);
  fs.mkdirSync(dir, { recursive: true });
  const n = Math.round((to - from) * fps);
  for (let i = 0; i < n; i++) {
    await atTime(from + i / fps);
    await page.screenshot({ path: path.join(dir, `f${String(i).padStart(4, "0")}.jpg`), type: "jpeg", quality: 90 });
  }
  console.log(name, n, "frames");
}

const frameKnife = () =>
  knife(async () => {
    const { useApp } = await import("/src/store/app.ts");
    const { getDoc } = await import("/src/store/doc.ts");
    const doc = getDoc(useApp.getState().activeTab);
    doc.activePartId = null;
    doc.requestCamera({ frame: true, view: "iso" });
  });

if (want("seq")) {
  await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 2560 / 1440 });
  // the hook: the stars burst, then the knife turns to show its back
  await studio("model");
  await editor({ focus: true, selectedShape: null });
  await atTime(0);
  await frameKnife();
  await sleep(1500);
  await sequence("seq-hook", 1.95, 4.35);

  // the effect firing on the blade as the spin lands, with its marker on the timeline
  await editor({ focus: false, rightPanel: false });
  await studio("model");
  await atTime(0);
  await frameKnife();
  await sleep(1500);
  await sequence("seq-fx", 1.78, 3.38);

  // Animatorz: the whole spin with the bones; zoomed out as a user would, so the blade stays in frame
  await studio("animatorz");
  await editor({ showSkeleton: true, rightPanel: false });
  await atTime(0);
  await frameKnife();
  await sleep(1500);
  await page.mouse.move(1440 * 0.42, 810 * 0.4);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel({ deltaY: 120 });
    await sleep(120);
  }
  await sleep(1200);
  await sequence("seq-animatorz", 0.3, 3.3);
  await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 2.5 });
}

// ------------------------------------------------------------------ typing the brief on Home
if (want("type")) {
  await go(async () => {
    const { useApp } = await import("/src/store/app.ts");
    useApp.setState({ view: "home" });
  });
  await sleep(1200);
  const normal = await page.$$("button");
  for (const b of normal) if ((await b.evaluate((e) => e.textContent?.trim())) === "NormalBeta") await b.click();
  await sleep(400);
  await shot(page, "home.png");
  const box = await page.$("textarea");
  // the browser's spellchecker would underline English words in red
  await box.evaluate((e) => (e.spellcheck = false));
  await box.click();
  const dir = path.join(OUT, "type");
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i <= BRIEF.length; i++) {
    if (i > 0) await page.keyboard.type(BRIEF[i - 1]);
    await sleep(40);
    await page.screenshot({ path: path.join(dir, `t${String(i).padStart(3, "0")}.png`), clip: { x: 300, y: 104, width: 910, height: 172 } });
  }
  await shot(page, "home-typed.png");
}

// ------------------------------------------------------------------ sounds for the film, made in Soundz
if (want("sfx")) {
  const sounds = {
    "whoosh-a": { duration: 0.6, layers: [{ type: "noise", noise: "pink", length: 0.45, filters: [{ type: "bandpass", cutoff: [[0, 300], [0.6, 2200], [1, 700]], q: 1.6 }], gain: [[0, 0], [0.6, 1], [1, 0]] }], reverb: { mix: 0.1, decay: 0.5, size: 8 } },
    "whoosh-b": { duration: 0.5, seed: 2, layers: [{ type: "noise", noise: "pink", length: 0.36, filters: [{ type: "bandpass", cutoff: [[0, 450], [0.55, 3000], [1, 1100]], q: 2 }], gain: [[0, 0], [0.55, 1], [1, 0]] }, { type: "noise", noise: "white", length: 0.3, filters: [{ type: "highpass", cutoff: 5000 }], gain: [[0, 0], [0.6, 0.25], [1, 0]] }] },
    "whoosh-c": { duration: 0.7, seed: 3, layers: [{ type: "noise", noise: "brown", length: 0.55, filters: [{ type: "bandpass", cutoff: [[0, 180], [0.5, 1200], [1, 400]], q: 1.2 }], gain: [[0, 0], [0.5, 1], [1, 0]] }] },
    click: { duration: 0.25, layers: [{ type: "click", length: 0.002, filters: [{ type: "highpass", cutoff: 2000 }], gain: 0.7 }, { type: "modal", material: "plastic", shape: "plate", freq: 1900, contact: 0.3, ringTime: 0.5, gain: 0.6 }] },
    "key-a": { duration: 0.12, layers: [{ type: "modal", material: "plastic", shape: "box", freq: 2400, contact: 0.4, ringTime: 0.35, gain: 0.5 }, { type: "click", length: 0.0015, filters: [{ type: "highpass", cutoff: 3500 }], gain: 0.35 }] },
    "key-b": { duration: 0.12, seed: 5, layers: [{ type: "modal", material: "plastic", shape: "box", freq: 2150, contact: 0.45, ringTime: 0.35, gain: 0.5 }, { type: "click", length: 0.0015, filters: [{ type: "highpass", cutoff: 3200 }], gain: 0.35 }] },
    riser: { duration: 1.3, layers: [{ type: "noise", noise: "pink", length: 1.2, filters: [{ type: "bandpass", cutoff: [[0, 200], [1, 5200]], q: [[0, 0.8], [1, 3]] }], gain: [[0, 0], [0.85, 0.8], [1, 1]] }] },
    "cube-drop": { duration: 0.9, layers: [{ type: "modal", material: "wood", shape: "box", freq: 420, contact: 0.7, gain: 0.9 }, { type: "modal", material: "softwood", shape: "plate", freq: 160, contact: 1.4, gain: 0.7 }, { type: "click", length: 0.002, filters: [{ type: "lowpass", cutoff: 5000 }], gain: 0.4 }], reverb: { mix: 0.12, decay: 0.6, size: 6 } },
    impact: { duration: 1.6, layers: [{ type: "modal", material: "dirt", shape: "lump", freq: 55, contact: 9, gain: 1 }, { type: "osc", wave: "sine", freq: [[0, 120], [0.25, 46], [1, 38]], length: 0.6, decay: 0.5, gain: 0.7 }, { type: "noise", noise: "brown", length: 1.2, filters: [{ type: "lowpass", cutoff: [[0, 1200], [1, 200]] }], gain: [[0, 0.6], [1, 0]] }], reverb: { mix: 0.18, decay: 1.4, size: 18 } },
  };
  const flick = await go(async () => {
    const { useApp } = await import("/src/store/app.ts");
    const { getDoc } = await import("/src/store/doc.ts");
    return getDoc(useApp.getState().activeTab).project.sounds.find((s) => s.name === "Karambit flick");
  });
  sounds["karambit-flick"] = flick;
  for (const [name, def] of Object.entries(sounds)) {
    const b64 = await go(async ([n, d]) => {
      const A = await import("/src/engine/audio.ts");
      const wav = A.encodeWav(await A.renderSound({ id: `film-${n}`, name: n, ...d }));
      let s = "";
      for (let i = 0; i < wav.length; i += 0x8000) s += String.fromCharCode(...wav.subarray(i, i + 0x8000));
      return btoa(s);
    }, [name, def]);
    fs.writeFileSync(path.join(SFX, `${name}.wav`), Buffer.from(b64, "base64"));
  }
  console.log("sfx", Object.keys(sounds).join(" "));
}

await browser.close();
console.log("done");
