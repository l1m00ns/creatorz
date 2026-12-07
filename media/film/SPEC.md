# SPEC

GOAL:    a stranger understands that Creatorz is a desktop app where an AI agent makes a game asset, animates it, gives it effects and sound, and builds it into Roblox Studio, and remembers the mark.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps, MP4.
TIME:    28.4 s x 30 = 852 frames (the reveal grew by 0.4 s so its line can be read). No music bed; effects only, made in Soundz. Final timings: REVIEW.md.

LOOK:
- Product world: the real Creatorz UI, captured at 1440 x 810 CSS px and 2.5x pixel ratio, shown full-bleed or pushed in 1.5-2x. Ground #0B0B0D comes from the product, never as an empty void: the UI always fills the frame.
- Brand world: ground #F3EFEC (warm light, flat, 0% grain), ink #0B0B0D, accent ember #E2502A on one word per title at most. The mark keeps its own colours.
- Type: Geist 600 (the app's face, from @fontsource), titles 96 px (8.9% of height), tracking -0.03em; captions on the product 44 px Geist 600 in #FAFAFA over a 0.55 black band only where the UI behind is busy.
- Depth: product plates carry a 0 40px 120px rgba(0,0,0,0.45) shadow only when they float over the brand ground.

OBJECTS:
- The Galaxy Karambit (prj_g8pwv6frxrml, Normal mode, 168 shapes, Idle and Inspection clips), made by Codex in Creatorz.
- The agent's step list of that run, and of the "Add a Robux Shop" run with Claude Code in Roblox Studio (real conversations).
- A trail effect and a flick sound for the knife, made with the Visualz and Soundz engines.
- A cursor: macOS-style arrow, 64 px tall (5.9% of height), black with a white 3 px outline.

MOTION:
- Arrivals expo.out 0.5-0.7 s; camera moves power2.inOut 0.6 s with 12 px blur at peak; exits power3.in 0.3 s.
- Titles: per word blur(8px) to 0 and opacity 0 to 1, 0.14 s each, 0.08 s apart, no translate; hold dead still.
- Cuts: zoom through the send button (0.35 s, ease-in, button to 250%), colour flood (0.4 s power2.inOut), whip (0.25 s horizontal blur 20 px), carry across (the knife plate scales 1 to 0.6 into the next screen).

SHOTS:
1. 0.0-2.4  The knife plays its inspection in the real viewport (captured frames), full-bleed. "We present" lands per word at 0.3 s.
2. 2.4-5.0  Colour flood to #F3EFEC. The C of the mark slides up into place, the cube drops into its opening on a hit at 3.1 s, the wordmark wipes in, then "Game assets, made with AI on your computer" at 3.9 s.
3. 5.0-8.4  Home screen, pushed in 1.7x on the prompt box. The brief types itself: "Make me a galaxy karambit for my Roblox game". The cursor enters, clicks send at 7.9 s. Caption: "Describe it".
4. 8.4-12.4 Zoom through the button into the playground: knife in the viewport, the agent's steps appearing one by one on the right. Caption: "An agent builds it, live".
5. 12.4-15.4 Animatorz: skeleton visible, the knife plays its inspection, timeline keys under it. Caption: "Rigs it and animates it".
6. 15.4-19.6 Visualz: the trail on the knife; whip to Soundz: the knife's flick sound, its waveform and spectrogram, playhead moving with the real sound. Caption: "Effects and sound, made for it".
7. 19.6-24.4 Roblox: the agent's real steps in Studio, rows appearing: ShopConfig, ShopServer, ShopGui, ShopClient, play test. Caption: "Then it builds it into your game".
8. 24.4-28.0 Flood back to #F3EFEC. The mark again, the cube drops in on the riser's impact at 25.0 s, wordmark, then "No account. Runs on your computer." held to the end.

BANNED: dark void with small floating UI; glow, bloom, particles as decoration; purple or blue gradients; glass cards; everything fading and sliding up; titles drifting after they land; corner labels and HUD; three cards in a row; the logo docked in a corner; a mockup of the product; typing into a prompt as the opening shot.

QA: frame 0 shows the knife and the UI, not black; 3.1 s the cube lands; 7.9 s click; 9.0 s steps readable; 13.5 s bones visible; 17.0 s trail visible; 18.5 s waveform readable; 22.0 s script names readable; 26.5 s end card complete; every caption at least 44 px and held 0.5 s + 0.3 s a word.
