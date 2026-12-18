# Swarajya: Mavala te Sarsenapati (Godot 4 version)

The Godot 4 port of the HTML open-world Maratha game. Same map, same story, same Marathi voice acting.

## How to play it
1. Download **Godot 4.8** (standard version, not .NET) from https://godotengine.org/download (about 150 MB, no install, just unzip).
2. Open Godot → **Import** → pick this folder's `project.godot` → **Import & Edit**.
   The first import takes a minute or two (it converts the world and voice files).
3. Press **F5** (or the ▶ Play button at the top right).

## Controls
| Key | Action |
|---|---|
| WASD / arrows | move |
| Mouse | look |
| Shift | run |
| C | crouch (sneak) |
| Space | jump |
| F | roll / dodge |
| Left click | sword strike / shoot arrow |
| Right click | shield (sword) / aim (bow) |
| 1 / 2 / B | sword / bow / switch |
| E | talk, use, hold to turn the winch or raise the flag |
| G | squad: follow / hold |
| Esc | pause menu (sound, Marathi voice on/off) |

## What's in this first Godot release
- The full open world exported from the HTML game: Sahyadri terrain, all 5 forts, Maval village, roads, lakes, ~23,000 trees and bushes, 70 torches
- Day and night cycle, moonlit nights, torch light pool
- Player: walk/run/crouch/jump/roll, climbing steep slopes with stamina, sword combos, block and perfect parry, silent takedowns from behind
- Bow and arrows with aim assist, headshots, arrows you can pick up again
- Stealth guards: sight cones, detect meter (! over their heads), suspicious/search/chase, finding bodies, the alarm bell
- Your squad (Sakharam and Yesaji) and Raje's army
- Story: opening cutscene + the complete **Torna by Moonlight** mission, rank up to Naik
- Marathi voice for all story lines (Sarvam Bulbul), English subtitles
- HUD: rank, objective + hint, health/stamina/visibility, compass, rotating minimap with enemy pointers, saffron guide light
- Saving (rest at home)

## Coming next (porting from the HTML version)
The other 7 missions, horse riding, army call, rope climbing, vaghnakh, fire arrows, disguise, side adventures, touch controls for phones.

## Folder layout
- `scripts/` — all game code (GDScript)
- `models/world.glb`, `models/vegetation.glb` — the world, exported from the HTML version
- `data/` — heights, collision, level data, tree positions
- `voice/` — Marathi voice lines
- `audio/` — sound effects

Renderer: Compatibility (OpenGL 3) — runs well on integrated AMD/Intel graphics.
