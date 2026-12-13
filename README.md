# Velocity Rush — 3D Racing Game

A self-contained 3D arcade racing game built with [Three.js](https://threejs.org).
Race 3 laps around a closed circuit against 3 AI rivals.

## Features

- Procedural closed circuit (Catmull-Rom spline) with rumble strips, dashed center line, barriers, start/finish gantry and grandstand
- Arcade drift physics: throttle, braking, reverse, handbrake drifting, grip loss on grass, soft barriers
- 3 AI opponents with racing-line following, corner-speed judgment and light rubber-banding
- Lap timing (last / best lap), live position, 3-2-1-GO countdown, final standings
- Chase camera with speed-based FOV, minimap, procedural WebAudio engine sound
- Instanced scenery: trees and red/white barriers, dynamic sun shadows

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` | Handbrake (drift) |
| `R` | Reset car onto track (restart race after finish) |
| `M` | Mute sound |

## Run

Any static file server works (ES modules need http, not `file://`):

```bash
cd velocity-rush
python3 -m http.server 8080
# open http://localhost:8080
```

or `npx serve .`

No build step, no dependencies — Three.js is loaded from a CDN via import map.
