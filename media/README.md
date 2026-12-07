# Creatorz media

The films and the brand images of Creatorz, made with [HyperFrames](https://github.com/heygen-com/hyperframes) and three.js.

| Path | What it is |
|---|---|
| `out/Creatorz-V2.mp4` | The launch film, 30 s, 1080p, cut to the music; the knife and the mark are real-time 3D |
| `film2/` | Its HyperFrames project: `index.html` draws the 3D from the timeline, `compositions/` holds the scenes (`scenes.py` writes the UI ones), `REVIEW.md` the review |
| `out/Creatorz-presentation.mp4` | The first film (V1), 28 s, no music |
| `film/` | The HyperFrames project: `index.html` mounts one scene per file in `compositions/` |
| `film/SPEC.md`, `film/STORYLINES.md`, `film/REVIEW.md` | The brief, the storylines considered, and the review of the render |
| `three/` | The 3D: `scene3d.ts` builds the knife with the app's own geometry code and the mark as solids; `node three/build.mjs` bundles it into `film2/lib` and `brand/lib` |
| `brand/` | Profile photos and banners: `node brand/build.mjs` renders `banner.html` into `brand/out/` |
| `SOCIAL.md` | The description for every network, in English and French, and the launch posts |
| `capture/` | Scripts that open the Creatorz web build with real projects and capture its screens and sounds |
| `.agents/skills` | Skills for Claude Code: HyperFrames (9), Remotion (14), GSAP (8) |

Opening Claude Code in this folder loads those skills.

## Commands

Needs Node 22+ and FFmpeg on the PATH.

```bash
npm install
```

```bash
cd film && npx hyperframes preview
```

```bash
cd film2 && npx hyperframes render -q delivery --video-frame-format png -o ../out/Creatorz-V2.mp4
```

The music is `Song To Use/Musique.mp3`, cut and closed for the film in `film2/assets/music-v2.wav` (from 8.0 s into the track, so its drop lands on the cube; a low-pass and a fade from 26 s).

New captures of the app: start `npm run dev` in the Creatorz folder, then `node capture/capture.mjs` (or one part: `stills`, `seq`, `type`, `sfx`). The script reads the projects and conversations from the app's data folder and leaves API keys out.
