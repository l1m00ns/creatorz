# Writes the UI scenes of the V2 film (compositions/*.html). They share one caption style:
# words rise out of a mask, one after another, and hold still.
FONTS = '''    @font-face { font-family: "Geist"; src: url("assets/fonts/geist-latin-500-normal.woff2") format("woff2"); font-weight: 500; }
    @font-face { font-family: "Geist"; src: url("assets/fonts/geist-latin-700-normal.woff2") format("woff2"); font-weight: 700; }'''


def cap_css(p, bottom=112):
    return f'''    #{p}-band {{ position: absolute; inset: 0; background: radial-gradient(ellipse 1400px 620px at 0% 100%, rgba(8, 8, 10, 0.94), rgba(8, 8, 10, 0) 72%); pointer-events: none; }}
    #{p}-cap {{ position: absolute; left: 120px; bottom: {bottom}px; font-family: "Geist", sans-serif; font-weight: 700; font-size: 100px; line-height: 1.02; letter-spacing: -0.045em; color: #fafafa; white-space: nowrap; }}
    #{p}-cap .w {{ display: inline-block; overflow: hidden; padding: 0.08em 0.03em 0.16em; margin: -0.08em -0.03em -0.16em; vertical-align: bottom; }}
    #{p}-cap .w i {{ display: inline-block; font-style: normal; }}
    #{p}-cap .accent {{ color: #e2502a; }}'''


def words(text, accent=()):
    lines = []
    for line in text.split("\n"):
        spans = []
        for w in line.split(" "):
            cls = ' class="accent"' if w.strip(".,") in accent else ""
            spans.append(f'<span class="w" data-layout-allow-overflow><i{cls}>{w}</i></span>')
        lines.append(" ".join(spans))
    return "<br />".join(lines)


def cap_tl(p, at):
    return f'''    gsap.utils.toArray("#{p}-cap .w i").forEach((el, i) => {{
      tl.fromTo(el, {{ yPercent: 115 }}, {{ yPercent: 0, duration: 0.55, ease: "expo.out" }}, {at} + i * 0.045);
    }});'''


def whip_out(sel, at=1.8):
    return f'''    // whip out to the left as the next shot whips in
    tl.to("{sel}", {{ x: -1920, filter: "blur(22px)", duration: 0.25, ease: "power3.in" }}, {at});'''


def whip_in(sel):
    return f'''    tl.fromTo("{sel}", {{ x: 1920, filter: "blur(22px)" }}, {{ x: 0, filter: "blur(0px)", duration: 0.24, ease: "power3.out" }}, 0);'''


CURSOR = '''<svg id="de-cursor" viewBox="0 0 52 76" aria-hidden="true">
      <path d="M3 3 L3 61 L17.5 47.5 L28 71 L37.5 66.8 L27.2 43.8 L46 43.8 Z" fill="#0B0B0D" stroke="#FFFFFF" stroke-width="3.2" stroke-linejoin="round" />
    </svg>'''

files = {}

files["describe"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; background: #0b0b0d; }}
    #de-cam {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }}
    #de-home {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }}
    /* the prompt box as it was typed in the app, laid over the same box in the still */
    #de-type {{ position: absolute; left: 400px; top: 138.67px; width: 1213.87px; height: 229.33px; }}
    #de-cursor {{ position: absolute; left: 0; top: 0; width: 52px; height: 76px; transform-origin: 2px 2px; }}
    #de-button {{ position: absolute; left: 1792px; top: 512px; width: 52px; height: 52px; border-radius: 10px; background: #ffffff; transform-origin: 50% 50%; opacity: 0; }}
{cap_css("de")}
  </style>
  <div id="root" data-composition-id="describe" data-width="1920" data-height="1080">
    <div id="de-cam">
      <img id="de-home" src="assets/img/home.png" alt="" />
      <video id="de-type" class="clip" data-start="0" data-duration="2.05" data-track-index="0" src="assets/video/type-fast.mp4" muted playsinline></video>
    </div>
    <div id="de-band"></div>
    <h2 id="de-cap">{words("Describe it.", ("it",))}</h2>
    {CURSOR}
    <div id="de-button"></div>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    // already close on the prompt box, drifting in while the brief types
    tl.fromTo("#de-cam", {{ x: -470, y: 52, scale: 1.46 }}, {{ x: -544.5, y: 40.5, scale: 1.5, duration: 1.5, ease: "sine.out" }}, 0);
{cap_tl("de", 0.12)}
    // the cursor lands on Send, which the camera put at (1818, 538), and clicks on the beat
    tl.fromTo("#de-cursor", {{ x: 1600, y: 1160 }}, {{ x: 1816, y: 536, duration: 0.36, ease: "power3.out" }}, 1.1);
    tl.to("#de-cursor", {{ scale: 0.86, duration: 0.05, ease: "power2.in" }}, 1.45);
    tl.to("#de-cursor", {{ scale: 1, duration: 0.06, ease: "power2.out" }}, 1.5);
    tl.to("#de-cursor", {{ opacity: 0, duration: 0.05 }}, 1.55);
    // through the button: its white becomes the next shot
    tl.fromTo("#de-button", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.01 }}, 1.52);
    tl.to("#de-button", {{ scale: 76, borderRadius: "2px", duration: 0.4, ease: "power3.in" }}, 1.53);
    window.__timelines["describe"] = tl;
  </script>
</template>
'''

files["build"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    #bu-shot {{ position: absolute; inset: 0; background: #0b0b0d; }}
    #bu-model {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }}
    #bu-dim {{ position: absolute; inset: 0; background: #060607; opacity: 0; }}
    /* the agent's steps, lifted out of the panel at 1.8x: each row its own band of the same capture */
    #bu-panel {{ position: absolute; left: 950px; top: 81.7px; width: 860px; height: 916.7px; border-radius: 22px; background: #131315; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 30px 90px rgba(0, 0, 0, 0.6); overflow: hidden; }}
    .bu-row {{ position: absolute; left: 0; width: 860px; background-image: url("assets/img/steps-knife.png"); background-size: 860px 916.7px; background-repeat: no-repeat; }}
{cap_css("bu")}
  </style>
  <div id="root" data-composition-id="build" data-width="1920" data-height="1080">
    <div id="bu-shot">
      <img id="bu-model" src="assets/img/model.png" alt="" />
      <div id="bu-dim"></div>
      <div id="bu-panel">
        <div class="bu-row" id="bu-r1" style="top: 0px; height: 99.2px; background-position: 0 0px"></div>
        <div class="bu-row" id="bu-r2" style="top: 99.2px; height: 434.7px; background-position: 0 -99.2px"></div>
        <div class="bu-row" id="bu-r3" style="top: 533.9px; height: 61.5px; background-position: 0 -533.9px"></div>
        <div class="bu-row" id="bu-r4" style="top: 595.4px; height: 103.9px; background-position: 0 -595.4px"></div>
        <div class="bu-row" id="bu-r5" style="top: 699.3px; height: 108.7px; background-position: 0 -699.3px"></div>
        <div class="bu-row" id="bu-r6" style="top: 808px; height: 108.7px; background-position: 0 -808px"></div>
      </div>
      <div id="bu-band"></div>
      <h2 id="bu-cap">{words("An agent builds it.", ("builds",))}</h2>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    // out of the button's white: the playground, pushing in
    tl.fromTo("#bu-shot", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.18, ease: "power2.out" }}, 0.02);
    tl.fromTo("#bu-model", {{ scale: 1.12, x: -60, y: -40 }}, {{ scale: 1.2, x: -110, y: -60, duration: 2.05, ease: "none" }}, 0);
    tl.fromTo("#bu-dim", {{ opacity: 0 }}, {{ opacity: 0.6, duration: 0.35, ease: "power2.inOut" }}, 0.3);
    // the panel lifts out of its place in the app (485 px wide there) to 1.8x
    tl.fromTo("#bu-panel", {{ x: 479.3, y: 62.3, scale: 0.5643, transformOrigin: "0 0", opacity: 0 }}, {{ x: 0, y: 0, scale: 1, opacity: 1, duration: 0.45, ease: "power3.inOut" }}, 0.3);
    ["#bu-r1", "#bu-r2", "#bu-r3", "#bu-r4", "#bu-r5", "#bu-r6"].forEach((id, i) => {{
      tl.fromTo(id, {{ opacity: 0, y: 16 }}, {{ opacity: 1, y: 0, duration: 0.22, ease: "expo.out" }}, 0.5 + i * 0.22);
    }});
{cap_tl("bu", 0.15)}
{whip_out("#bu-shot", 1.8)}
    window.__timelines["build"] = tl;
  </script>
</template>
'''

files["animate"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    #an-shot {{ position: absolute; inset: 0; background: #0b0b0d; overflow: hidden; }}
    #an-cam {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 1180px 480px; }}
    #an-video, #an-last {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }}
{cap_css("an")}
  </style>
  <div id="root" data-composition-id="animate" data-width="1920" data-height="1080">
    <div id="an-shot">
      <div id="an-cam">
        <!-- Animatorz: the knife's skeleton through its inspection clip -->
        <img id="an-last" src="assets/img/animatorz-last.jpg" alt="" />
        <video id="an-video" class="clip" data-start="0" data-duration="1.8" data-media-start="1.2" data-track-index="0" src="assets/video/animatorz.mp4" muted playsinline></video>
      </div>
      <div id="an-band"></div>
      <h2 id="an-cap">{words("Rigs it. Animates it.", ("Animates",))}</h2>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
{whip_in("#an-shot")}
    tl.fromTo("#an-cam", {{ scale: 1.3 }}, {{ scale: 1.14, duration: 2.05, ease: "sine.inOut" }}, 0);
{cap_tl("an", 0.16)}
{whip_out("#an-shot", 1.8)}
    window.__timelines["animate"] = tl;
  </script>
</template>
'''

files["fxsound"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    .fs-shot {{ position: absolute; inset: 0; background: #0b0b0d; overflow: hidden; }}
    .fs-cam {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }}
    #fs-fx, #fs-soundz {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; }}
    #fs-playhead {{ position: absolute; left: 0; top: 104.5px; width: 2px; height: 448px; background: #ff6a3d; opacity: 0; }}
{cap_css("fs")}
  </style>
  <div id="root" data-composition-id="fxsound" data-width="1920" data-height="1080">
    <!-- the Galaxy flourish fires on the blade -->
    <div class="fs-shot" id="fs-a">
      <div class="fs-cam" id="fs-cam-a">
        <video id="fs-fx" class="clip" data-start="0" data-duration="1.25" data-track-index="0" src="assets/video/fx.mp4" muted playsinline></video>
      </div>
    </div>
    <!-- Soundz: the knife's flick, its waveform and spectrogram, playing -->
    <div class="fs-shot" id="fs-b">
      <div class="fs-cam" id="fs-cam-b">
        <img id="fs-soundz" src="assets/img/soundz.png" alt="" />
        <div id="fs-playhead"></div>
      </div>
    </div>
    <div id="fs-band"></div>
    <h2 id="fs-cap">{words("Its effect. Its sound.", ("sound.",))}</h2>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
{whip_in("#fs-a")}
    // close on the burst, then pull back to the clip it sits on
    tl.fromTo("#fs-cam-a", {{ x: -683, y: -353, scale: 1.45 }}, {{ x: -200, y: -110, scale: 1.14, duration: 0.85, ease: "power2.inOut" }}, 0.15);
    // whip to the sound on the beat
    tl.fromTo("#fs-b", {{ x: 1920, filter: "blur(22px)" }}, {{ x: 0, filter: "blur(0px)", duration: 0.22, ease: "power3.out" }}, 0.95);
    tl.fromTo("#fs-cam-b", {{ x: -493.4, y: -46.25, scale: 1.25 }}, {{ x: -560, y: -60, scale: 1.3, duration: 1.1, ease: "none" }}, 0.95);
    tl.fromTo("#fs-playhead", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.01 }}, 1.1);
    tl.fromTo("#fs-playhead", {{ x: 412.3 }}, {{ x: 1905.6, duration: 1.65, ease: "none" }}, 1.1);
{cap_tl("fs", 0.16)}
    tl.to("#fs-cap", {{ x: -1920, filter: "blur(22px)", duration: 0.25, ease: "power3.in" }}, 1.8);
{whip_out("#fs-b", 1.8)}
    window.__timelines["fxsound"] = tl;
  </script>
</template>
'''

files["roblox"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    #rb-shot {{ position: absolute; inset: 0; background: #0b0b0d; overflow: hidden; }}
    #rb-glow {{ position: absolute; inset: 0; background: radial-gradient(ellipse 900px 700px at 76% 50%, rgba(226, 80, 42, 0.16), rgba(226, 80, 42, 0) 70%); }}
    #rb-plate {{ position: absolute; left: 1050px; top: 33px; width: 748px; height: 1014px; border-radius: 24px; background: #111113; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07), 0 40px 120px rgba(0, 0, 0, 0.6); overflow: hidden; transform-origin: 50% 0; }}
    .rb-row {{ position: absolute; left: 24px; width: 700px; background-image: url("assets/img/steps-roblox.png"); background-size: 700px 966.3px; background-repeat: no-repeat; }}
    #rb-cap {{ position: absolute; left: 120px; top: 330px; font-family: "Geist", sans-serif; font-weight: 700; font-size: 104px; line-height: 1.02; letter-spacing: -0.045em; color: #fafafa; white-space: nowrap; }}
    #rb-cap .w {{ display: inline-block; overflow: hidden; padding: 0.08em 0.03em 0.16em; margin: -0.08em -0.03em -0.16em; vertical-align: bottom; }}
    #rb-cap .w i {{ display: inline-block; font-style: normal; }}
    #rb-cap .accent {{ color: #e2502a; }}
    #rb-sub {{ position: absolute; left: 124px; top: 700px; font-family: "Geist", sans-serif; font-weight: 500; font-size: 38px; line-height: 1.3; letter-spacing: -0.015em; color: #a1a1aa; white-space: nowrap; }}
  </style>
  <div id="root" data-composition-id="roblox" data-width="1920" data-height="1080">
    <div id="rb-shot">
      <div id="rb-glow"></div>
      <!-- the real run: Claude Code adding a Robux shop in Roblox Studio, step by step -->
      <div id="rb-plate">
        <div class="rb-row" id="rb-1" style="top: 24px; height: 123.2px; background-position: 0 0px"></div>
        <div class="rb-row" id="rb-2" style="top: 147.2px; height: 78.5px; background-position: 0 -123.2px"></div>
        <div class="rb-row" id="rb-3" style="top: 225.7px; height: 90.9px; background-position: 0 -201.7px"></div>
        <div class="rb-row" id="rb-4" style="top: 316.6px; height: 114px; background-position: 0 -292.6px"></div>
        <div class="rb-row" id="rb-5" style="top: 430.6px; height: 82.4px; background-position: 0 -406.6px"></div>
        <div class="rb-row" id="rb-6" style="top: 513px; height: 87px; background-position: 0 -489px"></div>
        <div class="rb-row" id="rb-7" style="top: 600px; height: 86.2px; background-position: 0 -576px"></div>
        <div class="rb-row" id="rb-8" style="top: 686.2px; height: 84.7px; background-position: 0 -662.2px"></div>
        <div class="rb-row" id="rb-9" style="top: 770.9px; height: 107.8px; background-position: 0 -746.9px"></div>
        <div class="rb-row" id="rb-10" style="top: 878.7px; height: 111.6px; background-position: 0 -854.7px"></div>
      </div>
      <h2 id="rb-cap">{words("Then it builds it" + chr(10) + "into your Roblox" + chr(10) + "game.", ("Roblox",))}</h2>
      <p id="rb-sub">Scripts, remotes and the interface, in Studio.</p>
    </div>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    tl.fromTo("#rb-shot", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.12, ease: "power2.out" }}, 0);
    // the plate rises in, then drifts up as each step of the run lands on an eighth note
    tl.fromTo("#rb-plate", {{ y: 180, scale: 1.06 }}, {{ y: 0, scale: 1, duration: 0.7, ease: "expo.out" }}, 0);
    tl.to("#rb-plate", {{ y: -40, duration: 3.0, ease: "none" }}, 0.7);
    for (let i = 1; i <= 10; i++) {{
      tl.fromTo("#rb-" + i, {{ opacity: 0, x: 24 }}, {{ opacity: 1, x: 0, duration: 0.24, ease: "expo.out" }}, 0.25 + (i - 1) * 0.25);
    }}
{cap_tl("rb", 0.1)}
    tl.fromTo("#rb-sub", {{ opacity: 0, y: 14 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }}, 1.0);
    // out: everything lifts away and the dark opens on the knife
    tl.to("#rb-shot", {{ y: -140, opacity: 0, duration: 0.3, ease: "power3.in" }}, 3.72);
    window.__timelines["roblox"] = tl;
  </script>
</template>
'''

files["agents"] = f'''<template>
  <style>
{FONTS}
    #root {{ position: absolute; inset: 0; overflow: hidden; }}
    #ag-label {{ position: absolute; left: 124px; top: 360px; font-family: "Geist", sans-serif; font-weight: 500; font-size: 44px; line-height: 1; letter-spacing: -0.015em; color: #a1a1aa; }}
    .ag-slot {{ position: absolute; left: 120px; top: 430px; height: 200px; width: 1300px; overflow: hidden; }}
    .ag-word {{ position: absolute; left: 0; top: 0; font-family: "Geist", sans-serif; font-weight: 700; font-size: 156px; line-height: 1.15; letter-spacing: -0.05em; color: #fafafa; white-space: nowrap; }}
    .ag-word .accent {{ color: #e2502a; }}
    #ag-free {{ position: absolute; left: 126px; top: 650px; font-family: "Geist", sans-serif; font-weight: 500; font-size: 48px; line-height: 1; letter-spacing: -0.02em; color: #a1a1aa; }}
  </style>
  <div id="root" data-composition-id="agents" data-width="1920" data-height="1080">
    <p id="ag-label">Runs with</p>
    <!-- the names take turns in one slot: only one is ever in view -->
    <div class="ag-slot" data-layout-allow-overlap>
      <div class="ag-word" id="ag-1">Claude Code</div>
      <div class="ag-word" id="ag-2">Codex</div>
      <div class="ag-word" id="ag-3"><span class="accent" id="ag-num">330</span> AI providers</div>
    </div>
    <p id="ag-free">57 of them free</p>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    tl.fromTo("#ag-label", {{ opacity: 0, y: 16 }}, {{ opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }}, 0.05);
    // a new name on each beat: the last one slides up and out as the next slides up in
    const names = ["#ag-1", "#ag-2", "#ag-3"];
    names.forEach((id, i) => {{
      tl.fromTo(id, {{ yPercent: 105 }}, {{ yPercent: 0, duration: 0.42, ease: "expo.out" }}, 0.05 + i * 0.5);
      if (i < names.length - 1) tl.to(id, {{ yPercent: -105, duration: 0.3, ease: "power3.in" }}, 0.05 + (i + 1) * 0.5 - 0.12);
    }});
    // the provider count runs up as it arrives
    const count = {{ v: 0 }};
    tl.fromTo(count, {{ v: 0 }}, {{ v: 330, duration: 0.45, ease: "power2.out", onUpdate: () => {{ document.getElementById("ag-num").textContent = Math.round(count.v); }} }}, 1.05);
    tl.fromTo("#ag-free", {{ opacity: 0, y: 18 }}, {{ opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }}, 1.12);
    window.__timelines["agents"] = tl;
  </script>
</template>
'''

files["end"] = f'''<template>
  <style>
{FONTS}
    @font-face {{ font-family: "Geist"; src: url("assets/fonts/geist-latin-600-normal.woff2") format("woff2"); font-weight: 600; }}
    #root {{ position: absolute; inset: 0; overflow: hidden; background: #f3efec; }}
    #en-row {{ position: absolute; left: 512px; top: 356px; display: flex; align-items: flex-start; }}
    #en-word {{ font-family: "Geist", sans-serif; font-weight: 600; font-size: 248px; line-height: 1; letter-spacing: -0.022em; color: #0b0b0d; white-space: nowrap; }}
    #en-beta {{ margin: 40px 0 0 24px; padding: 13px 20px 12px; border-radius: 999px; background: #e2502a; color: #0b0b0d; font-family: "Geist", sans-serif; font-weight: 700; font-size: 36px; line-height: 1; letter-spacing: 0.08em; }}
    .en-line {{ position: absolute; left: 520px; font-family: "Geist", sans-serif; font-weight: 500; font-size: 52px; line-height: 1.2; letter-spacing: -0.02em; white-space: nowrap; }}
    #en-tag {{ top: 650px; color: #3f3f46; }}
    #en-note {{ top: 728px; color: #71717a; font-size: 40px; }}
    .en-line .w {{ display: inline-block; overflow: hidden; padding: 0.08em 0.02em 0.14em; margin: -0.08em -0.02em -0.14em; vertical-align: bottom; }}
    .en-line .w i {{ display: inline-block; font-style: normal; }}
  </style>
  <div id="root" data-composition-id="end" data-width="1920" data-height="1080">
    <div id="en-row" data-layout-allow-overlap>
      <div id="en-word">Creatorz</div>
      <div id="en-beta">BETA</div>
    </div>
    <p class="en-line" id="en-tag">{words("Game assets made with AI, on your computer.")}</p>
    <p class="en-line" id="en-note">{words("Now in beta. No account needed.")}</p>
  </div>
  <script>
    const tl = gsap.timeline({{ paused: true }});
    // local time = film time - 24.45; the cube lands at 0.55
    tl.fromTo("#en-word", {{ clipPath: "inset(-10% 100% -20% 0%)", x: -90 }}, {{ clipPath: "inset(-10% 0% -20% 0%)", x: 0, duration: 0.75, ease: "expo.out" }}, 0.68);
    tl.fromTo("#en-beta", {{ scale: 0, rotation: -12 }}, {{ scale: 1, rotation: 0, duration: 0.45, ease: "back.out(2.2)" }}, 1.05);
    gsap.utils.toArray("#en-tag .w i").forEach((el, i) => {{
      tl.fromTo(el, {{ yPercent: 115 }}, {{ yPercent: 0, duration: 0.55, ease: "expo.out" }}, 1.4 + i * 0.035);
    }});
    gsap.utils.toArray("#en-note .w i").forEach((el, i) => {{
      tl.fromTo(el, {{ yPercent: 115 }}, {{ yPercent: 0, duration: 0.55, ease: "expo.out" }}, 2.05 + i * 0.035);
    }});
    window.__timelines["end"] = tl;
  </script>
</template>
'''

for name, html in files.items():
    with open(f"compositions/{name}.html", "w", encoding="utf8") as f:
        f.write(html)
print("written:", ", ".join(files))
