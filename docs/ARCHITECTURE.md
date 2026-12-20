# Ultimate Pingpong — Architecture

Companion to `docs/SPEC_AND_LAYOUT.md` (the product Single Source of Truth).

## Module Registry

| Module | Status | Added | Last Updated | Last Task |
|---|---|---|---|---|
| Docs & Process (`AGENTS.md`, `ROADMAP.md`, `docs/`) | Active | 2026-12-20 | 2026-12-20 | TASK-002 |
| App Shell & Tooling (`src/app/`, build config) | Active | 2026-12-20 | 2026-12-20 | TASK-001 |
| Simulation Engine (`src/game/`) | Active | 2026-12-20 | 2026-12-20 | TASK-002 |
| Racket & Input (`src/game/racket.ts`, `src/app/input/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Adaptive AI (`src/game/ai.ts`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Toon Scene (`src/render/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Impact Director & FX (`src/render/ImpactLayer.tsx`, `src/app/timeController.ts`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Dynamic Camera (`src/render/CameraRig.tsx`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Audio Manager (`src/audio/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| HUD & Screens (`src/ui/`) | Scaffold | 2026-12-20 | 2026-12-20 | TASK-001 |
| Persistence & Records (`src/persistence/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-001 |
| Tests & QA (`src/**/*.test.ts`, smoke checks) | Active | 2026-12-20 | 2026-12-20 | TASK-002 |

Status values: `Planned`, `Scaffold`, `In Progress`, `Active`, `Deferred`.

## Verified Commands

| Purpose | Command |
|---|---|
| Run dev server | `npm run dev` (`http://127.0.0.1:5173`) |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Test | `npm test` |
| Production build | `npm run build` |
| Preview build | `npm run preview` (`http://127.0.0.1:4173`) |

Verified on 2026-12-20 with Node 24.24.0 and npm 11.11.1.

## Current Implementation

### TASK-001 — App Shell

- `src/main.tsx` — React entry point.
- `src/app/App.tsx` — R3F `Canvas` + UI screen switch (menu/match shell).
- `src/app/store.ts` — Zustand UI store (screen, placeholder HUD values, controls overlay).
- `src/app/PlaceholderScene.tsx` — animated placeholder table/rackets/ball (`B-01`–`B-04`); replaced by the toon scene in TASK-005.
- `src/ui/MainMenu.tsx` (`B-12`), `src/ui/ControlsHint.tsx` (`B-14`), `src/ui/ScoreHud.tsx` (`B-07`), `src/ui/AiIntensityMeter.tsx` (`B-10`) — shell UI components.
- `src/index.css` — shell styling, palette variables, and reduced-motion rules.
- Tests: `src/app/store.test.ts` (2), `src/ui/ScoreHud.test.tsx` (1).

### TASK-002 — Simulation Core

- `src/game/types.ts` — Vec, side/phase, ball, hit, match-state, point-result, and typed game-event contracts.
- `src/game/tuning.ts` — `SIMULATION`, `TABLE`, `PHYSICS`, and `RULES` constants (single tuning module).
- `src/game/loop.ts` — `FixedStepAccumulator`: 120 Hz fixed steps, max 5 per frame, 250 ms clamp, render alpha.
- `src/game/rng.ts` — deterministic Mulberry32 seed normalization and step.
- `src/game/ballistics.ts` — gravity-only ballistic launch solver for serves and arcade shot arcs.
- `src/game/physics.ts` — ball integration (gravity, drag, Magnus, spin decay), swept table/net/plane crossing, table-bounce and stop helpers.
- `src/game/rules.ts` — serve alternation, match winner, table-bounce and terminal-fault rulings.
- `src/game/engine.ts` — `MatchEngine`: `ready -> rally -> point -> matchEnd` loop, timed auto-serve, strike-zone and miss-line detection, legal-return hook (`applyHit`), scoring, queued events (`drainEvents`).
- `src/game/index.ts` — barrel exports.
- Tests: `rng.test.ts` (3), `loop.test.ts` (4), `ballistics.test.ts` (2), `physics.test.ts` (12), `rules.test.ts` (10), `engine.test.ts` (8). Project total: 42 tests across 8 files.
- Purity check: `src/game/` has no React, Three.js, Zustand, DOM, or wall-clock imports.

## System Shape

- **Deterministic core:** Pure TypeScript `MatchEngine` stepped at 120 Hz by `FixedStepAccumulator`. It owns all simulation state, consumes no wall clock, uses a seeded PRNG (`rngState`), and queues typed `GameEvent`s drained via `drainEvents()`. No React, Three.js, or DOM imports in `src/game/`.
- **Match loop (`TASK-002`):** `ready` counts down, auto-serves, then `rally` runs swept ball/table/net/strike-zone physics and rulings. Points enter `point` for a short pause, then either the next `ready` or `matchEnd`. `applyHit(input)` is the legal-return hook consumed by the TASK-003 racket/input model.
- **Input adapter:** Converts mouse/keyboard into tick-stamped commands and a raycast aim target (TASK-003).
- **Presentation:** Impact Director/TimeController, Camera Director, Audio Manager, HUD Bridge, and R3F scene subscribe to engine events and read an interpolated snapshot.
- **State split:** Engine owns simulation state; Zustand owns UI-facing snapshots and settings; R3F reads mutable refs/snapshots in `useFrame`.
- **Timing:** `freezeMs` (monochrome freeze) -> color burst -> `hitStopMs` resume; Perfect Counter adds 140 ms at 0.25×. Durations live in one tuning module.

Full diagrams and data types: see `docs/SPEC_AND_LAYOUT.md` §2–§3.

## Planned Folder Map

```text
src/
  game/         pure TS: types, tuning, engine, physics, rules, racket, ai, events
  app/          App, Canvas, GameLoop, store, input adapter, HUD bridge, time controller
  render/       Arena, Racket, Ball, ToonMaterial, CameraRig, ImpactLayer, Reticle, FX
  ui/           ScoreHud, Callout, IntensityMeter, Menu, Pause, Result, ControlsHint
  audio/        AudioManager, synth recipes
  persistence/  settings + records
docs/           SPEC_AND_LAYOUT, ARCHITECTURE, CHANGELOG, plans/, modules/
locks/          local-only ACTIVE.lock (.gitkeep committed)
```

## Block ID Registry

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Arena, table, net, lights, sky, floor pattern | `src/render/Arena.tsx` |
| `B-02` | 3D | Ball, toon trail, shadow | `src/render/Ball.tsx` |
| `B-03` | 3D | Player racket and swing animation | `src/render/PlayerRacket.tsx` |
| `B-04` | 3D | Rival racket and swing animation | `src/render/RivalRacket.tsx` |
| `B-05` | 3D | Camera rig and shot director | `src/render/CameraRig.tsx` |
| `B-06` | 3D/Post | Impact FX, monochrome frame, shards, speed lines | `src/render/ImpactLayer.tsx` |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator | `src/ui/ScoreHud.tsx` |
| `B-08` | 3D/DOM | Aim reticle on rival half + timing ring | `src/render/AimReticle.tsx`, `src/ui/TimingRing.tsx` |
| `B-09` | DOM HUD | Impact callout banner | `src/ui/ImpactCallout.tsx` |
| `B-10` | DOM HUD | AI intensity meter | `src/ui/AiIntensityMeter.tsx` |
| `B-11` | DOM Overlay | Pause and settings panel | `src/ui/PausePanel.tsx` |
| `B-12` | DOM Screen | Main menu | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result | `src/ui/MatchResult.tsx` |
| `B-14` | DOM Overlay | Controls hint, serve hint, how-to-play | `src/ui/ControlsHint.tsx` |

## Architectural Invariants

1. Presentation never writes to simulation state directly; it sends commands through the input adapter or engine command API.
2. Impact presentation is driven by typed hit events and cannot change rally outcomes.
3. The simulation is deterministic for a given seed, command stream, and fixed-step count.
4. The ball must stay inside the camera safe rectangle; cuts are masked by impact frames or point/match transitions.
5. No secrets, no backend, and no runtime network dependencies in the MVP.
