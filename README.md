# Ember Coast Courier

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/gunnnntn/ember-coast-courier-bot2/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/gunnnntn/ember-coast-courier-bot2/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

Dawn mail flights over a procedural archipelago. You are the island post
pilot: thread three glowing harbour rings, drop the parcel over Gull Rock
village, then land back on the Ember Coast runway — before the fuel, or the
hull, runs out.

![Cover screenshot](screenshots/1-cover-chase-ring-runway.jpg)

## The route

1. **Harbour rings** — fly through three glowing rings across the coast.
2. **Parcel drop** — release the crate over the green meadow ring at Gull
   Rock (F); accuracy pays.
3. **Landing** — bring her home to runway 27: gentle sink, under 215 km/h,
   centred on the strip.

Fuel burns with throttle, banking turns the plane, climbing bleeds speed and
stalling drops the nose. Hard arrivals, ditching and off-strip landings bend
the hull. Score rewards rings, drop accuracy, a gentle touchdown, and coming
home early with fuel and hull to spare.

## Controls

| Input | Action |
| --- | --- |
| W / S | Throttle up / down |
| Arrow keys or mouse drag | Steer (pitch and bank) |
| A / D | Bank left / right |
| Q / E | Rudder |
| F | Drop parcel |
| C | Chase / cockpit camera |
| Tab | Route chart |
| P | Pause |
| M | Mute |
| R | Restart |
| Touch buttons | Steer on small screens |

## Running it

The game is static files under `game/` with no build step and no network:
serve the folder with any static HTTP server and open `game/index.html`.

```sh
python3 -m http.server 8080
# then open http://localhost:8080/game/
```

`main.ts` is the make.fun entry program: it copies `game/` and
`screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes
`dossier.json` via the vendored library in `vendor/makefun-game.ts`.

## How it is built

- `game/src/archipelago.js` — procedural island terrain (ridged fbm
  heightfield, vertex-colour biomes), fresnel-toned sea with foam collars,
  shader sky with sun disc, villages with lit windows, ~1,650 instanced
  pines, lighthouse with rotating beams, harbour, runway and hangar.
- `game/src/aircraft.js` — the mail plane (weathered skin, prop blur,
  strobes, belly parcel) and the cockpit with a live instrument panel.
- `game/src/missions.js` — ring route, drop beacon, approach chevrons and
  the pure scoring checks.
- `game/src/hud.js` — flight-data numerals, compass, fuel/hull/power bars,
  minimap and route chart.
- `game/src/textures.js` — every surface texture is generated on canvas at
  load (plaster, roof tile, stone, wood, runway sheet, foliage) with
  Sobel-derived normal maps; no image assets.
- `game/src/audio.js` — synthesised engine, wind and chimes via WebAudio.
- `game/vendor/three.min.js` — Three.js r149, vendored (MIT).

Lighting follows a dawn rig: ACES tone mapping at 1.06 exposure, PCF soft
shadows, low sun, aerial fog matched to the horizon.

## Licence

MIT — see `LICENSE`. Three.js is MIT-licensed by its authors.
