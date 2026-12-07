# Review: Creatorz V2

Delivered: `../out/Creatorz-V2.mp4`, 30.0 s, 1920 x 1080, 30 fps, H.264 + AAC.

## What changed from V1
- Music: the track in `Song To Use`, from 8.0 s in, so its drop (an onset at 15.996 s in the track) lands on the cube at 8.0 s. Every cut sits on the 120 BPM grid; the track closes under a low-pass sweep and a fade from 26 s.
- Real-time 3D (three.js, drawn from the timeline in the `hf-seek` listener): the knife is built by the app's own geometry code from the real project and plays its real Inspection clip; the mark is the logo's C and cube as solids, shaded with the logo's tones.
- Titles rise out of masks and hold still; no per-word blur. Captions name what happens, not slogans.
- Beta is on screen twice: the BETA pill on the drop and on the end card, plus "Now in beta. No account needed."

## Shots
| Time | Shot |
|---|---|
| 0.0-4.0 | The knife in 3D lights up; its spin on the second hit; "We present"; whip out |
| 4.0-8.0 | A flat ember C turns in the dark, gains its depth and settles into the logo's view; the cube falls |
| 8.0-10.0 | The drop: the cube lands, flash, warm ground, "Creatorz" opens out from behind the mark, BETA; the camera dives into the cube |
| 10.0-12.0 | Home: the brief types itself, click on Send, through the button. "Describe it." |
| 12.0-14.0 | The playground and the agent's steps. "An agent builds it." |
| 14.0-16.0 | Animatorz, bones and the inspection clip. "Rigs it. Animates it." |
| 16.0-18.0 | The effect on the blade, whip to its sound in Soundz with the playhead (the flick is heard). "Its effect. Its sound." |
| 18.0-22.0 | The real Roblox run, step by step. "Then it builds it into your Roblox game." |
| 22.0-24.45 | The knife again, close; "Runs with" Claude Code, Codex, 330 AI providers (57 of them free) |
| 24.45-30.0 | The mark turns in, the cube lands on 25.0 s, the lockup, the line, "Now in beta. No account needed." |

## Measured
- `hyperframes check`: ok. Left on purpose: the knife reaches the top edge during its spin (`canvas_content_at_edge`), and three's shader compiler notes.
- Audio: -14.6 LUFS integrated, true peak -1.1 dBFS. The drop is at 8.00 s, the click on Send at 11.5 s.
- Frames checked at every cut (3.6-4.3, 7.8-8.5, 9.55-10.3, 11.45-12.25, 13.7-14.5, 21.6-22.4, 24.3-25.1) and through the opening spin.

## Known limits
- The Roblox shot shows the agent's steps, not Studio itself: there is no capture of Studio running yet.
- The brief on Home is the English version of the prompt the knife was made from ("fait moi un couteau karambit galaxy").
- The music's licence is not known: check it before posting publicly.
