# Pebble & Iron

An original, offline top-down curling game built with plain static ES modules and zero external dependencies.

## Features

- Pebbled-ice physics with fixed-timestep collision resolution and late-breaking asymmetric curl
- Active sweeping with articulated brooms, frost spray, dynamic drag/curl modification, and persistent brush trails
- Tactical Club / Varsity / Skip AI opponent that simulates candidate draws, guards, freezes, and takeouts
- Full club rules: Hammer tracking, 4- or 8-end matches, Free Guard Zone protection, hog/backline removal, and end-by-end scoreboard
- 2-player local pass-and-play mode and house-zoom camera toggle (`V`)
- Procedural Web Audio granite slide, broom swoosh, velocity-scaled stone clacks, and end chimes

## Controls

- **Mouse**: Move across the sheet to aim; click (or press `Enter` / `Space`) to throw
- **Weight**: Scroll wheel, `W`/`S`, `↑`/`↓`, or the weight slider
- **Curl**: `Q` (counter-clockwise) / `E` (clockwise), or the `CCW` / `CW` toggle
- **Hack position**: Move cursor near the hack or press `A`/`D`
- **Sweep**: Hold `Space`, hold left mouse button, or hold the `Sweep` button while sliding
- **Camera**: `V` toggles between Full Sheet and House View
- **Audio / Match**: `M` toggles mute, `R` restarts

## Run locally

```sh
node serve.ts
```

Then open `http://localhost:8080`.

## Build dossier (make.fun `program/v1`)

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Outputs `out/game/`, `out/screenshots/`, and `out/dossier.json`.

## License

MIT — see `LICENSE`.
