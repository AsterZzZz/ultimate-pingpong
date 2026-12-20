# Ultimate Pingpong — Architecture

Companion to `docs/SPEC_AND_LAYOUT.md` (the product Single Source of Truth).

## Module Registry

| Module | Status | Added | Last Updated | Last Task |
|---|---|---|---|---|
| Docs & Process (`AGENTS.md`, `ROADMAP.md`, `docs/`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| App Shell & Tooling (`src/app/`, build config) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Simulation Engine (`src/game/engine.ts`, `physics.ts`, `rules.ts`, `tuning.ts`, `types.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Racket & Hit Model (`src/game/racket.ts`, `prediction.ts`, `timing.ts`, `shot.ts`, `aim.ts`, `playerController.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-003 |
| Session Orchestration (`src/game/matchSession.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Rival AI — baseline (`src/game/ai.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Adaptive AI — metrics + difficulty scalar | Planned | 2026-12-20 | 2026-12-20 | TASK-009 |
| Live Input & Debug Loop (`src/app/MatchInput.tsx`, `MatchSimulation.tsx`, `MatchScene.tsx`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Toon Scene (`src/render/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-005 |
| Impact Director & FX (`src/render/ImpactLayer.tsx`, `src/app/timeController.ts`) | Planned | 2026-12-20 | 2026-12-20 | TASK-006 |
| Dynamic Camera (`src/render/CameraRig.tsx`) | Planned | 2026-12-20 | 2026-12-20 | TASK-007 |
| Audio Manager (`src/audio/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-008 |
| HUD & Screens (`src/ui/`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Persistence & Records (`src/persistence/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-010 |
| Tests & QA (`src/**/*.test.ts`, smoke checks) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |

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
- `src/app/PlaceholderScene.tsx` — animated placeholder table/rackets/ball (`B-01`–`B-04`); removed in TASK-004 when `MatchScene.tsx` took over live placeholder rendering.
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
- Tests added: `rng.test.ts` (3), `loop.test.ts` (4), `ballistics.test.ts` (2), `physics.test.ts` (12), `rules.test.ts` (10), `engine.test.ts` (8).
- Purity check: `src/game/` has no React, Three.js, Zustand, DOM, or wall-clock imports.

### TASK-003 — Racket & Hit Model

- `src/game/aim.ts` — `clampAimTarget` and pure `raycastAimTarget` (world ray → reticle plane → legal opponent zone).
- `src/game/timing.ts` — `gradeTiming`, `smashPowerFromCharge`, tick/ms conversions, `VALID_WINDOW_TICKS`.
- `src/game/racket.ts` — `RacketState` creation, reach-clamped intercept targets, bounded spring-damper auto-position (speed/acceleration caps, idle return).
- `src/game/prediction.ts` — `predictIntercept`: exact forward-simulation of ball physics to the receiver's strike plane after one valid bounce.
- `src/game/shot.ts` — `solveShot`: arcade target clamping, seeded EARLY/LATE error, weak-return penalty, net-clearance arc raising, smash/perfect-return/counter speed, power, and spin.
- `src/game/playerController.ts` — `PlayerHitController`: tick-stamped command queue, aim clamping, auto-position target, ideal contact tick/intercept accessors, smash charge tracking, one swing attempt per incoming ball, timing resolution, and `engine.applyHit` submission; manages racket swing state (`idle/windup/strike/followThrough`).
- `src/game/engine.ts` — `applyHit` now uses `solveShot`, auto-resolves impact tiers via `resolveImpactTier`, rejects `MISS`, and converts weak Smash releases to weak RETURN.
- `src/game/rules.ts` — `resolveImpactTier` mapping for player/rival, perfect, smash, and counter tiers.
- `src/game/tuning.ts` — added `RACKET`, shot/error/net-clearance constants, and extended `missLineZ` to `3.5`.
- `src/game/types.ts` — added `RacketSwing`, `RacketState`, `PlayerCommand`.
- `src/game/index.ts` — barrel exports updated.
- Tests: `timing.test.ts` (6), `aim.test.ts` (5), `racket.test.ts` (4), `prediction.test.ts` (3), `shot.test.ts` (9), `playerController.test.ts` (15), plus 3 `resolveImpactTier` cases in `rules.test.ts` and 1 weak-smash/MISS case in `engine.test.ts`. Project total: **88 tests across 14 files**.
- Wired into the live debug loop in `TASK-004` via `MatchSession`, `MatchInput`, `MatchSimulation`, and `MatchScene`.

### TASK-004 — Baseline Rival AI & Debug Loop

- `src/game/ai.ts` — `createAiProfile(skill)` and `AiController`: reaction delay, exact intercept prediction, bounded rival racket auto-position, seeded plan (miss / weak early-late / good / perfect / smash), and `engine.applyHit` submission. Fixed baseline skill `0.5`; adaptive difficulty is `TASK-009`.
- `src/game/matchSession.ts` — pure orchestration owning `MatchEngine`, `PlayerHitController`, `AiController`, and `FixedStepAccumulator`; `advance(frameDeltaMs)` returns `{ steps, alpha, events, playerHit, rivalHit }`; `queuePlayerCommand`, `nextTick`, and `reset(seed)`.
- `src/game/tuning.ts` — added `AI` baseline ranges/constants; `src/game/timing.ts` — added `PERFECT_WINDOW_TICKS`, `GOOD_WINDOW_TICKS`; `src/game/types.ts` — added `AiProfile`; barrel exports updated.
- `src/app/MatchSimulation.tsx` — runs `session.advance(delta * 1000)` in R3F `useFrame`, resets per `matchId` with a fresh seed, pushes event-driven HUD snapshots (serve/hit/point/matchEnd) into Zustand, pauses on the store flag, and stops advancing at `matchEnd`.
- `src/app/MatchInput.tsx` — live canvas mouse raycast aim (`raycastAimTarget` via Three.js `Raycaster` + camera), tick-stamped LMB/Space swing, RMB/Shift smash hold/release, Esc/P pause toggle, context-menu suppression, and blur release.
- `src/app/MatchScene.tsx` — live placeholder arena/table/net, ball + table shadow, player/rival rackets with swing/charge poses (`B-01`–`B-04`), and placeholder aim reticle (`B-08`), all updated from session state in `useFrame`.
- `src/app/store.ts` — UI state now holds event-driven match snapshot (`phase`, scores, rally, server, AI intensity, longest rally, winner, last point), `matchId`, `paused`, `syncMatchSnapshot`, `togglePause`.
- `src/ui/MatchOverlay.tsx` — composes live `B-07`/`B-10`/`B-14` HUD with provisional minimal `B-11` pause and `B-13` result modals (Resume/Restart/Quit, Rematch/Main Menu).
- `src/app/debugBridge.ts` — DEV-only `window.__ultimatePingpong.session` hook for the debug loop and browser smoke tests.
- `src/app/App.tsx` — now hosts `MatchSession`, `MatchSimulation`, `MatchScene`, `MatchInput`, and switches between `MainMenu` and `MatchOverlay`.
- `src/ui/MainMenu.tsx` — menu note updated; `src/index.css` — added match spacer, action row, and modal/result styles. `src/app/PlaceholderScene.tsx` removed.
- Tests added: `ai.test.ts` (8), `matchSession.test.ts` (5); `store.test.ts` expanded to 4 tests. Project total: **103 tests across 16 files**.
- Browser playtest passed: Start Match -> live serve/AI -> HUD score progression -> mouse aim reticle move -> Esc pause/resume -> match end result overlay -> Rematch reset -> timed Space return (rally reached 4 hits).
- Deferred: toon scene (`TASK-005`), timing ring + impact frames (`TASK-006`), dynamic camera (`TASK-007`), audio (`TASK-008`), adaptive AI (`TASK-009`), full menu/settings/pause/result UX (`TASK-010`).

## System Shape

- **Deterministic core:** Pure TypeScript `MatchEngine` stepped at 120 Hz by `FixedStepAccumulator`. It owns all simulation state, consumes no wall clock, uses a seeded PRNG (`rngState`), and queues typed `GameEvent`s drained via `drainEvents()`. No React, Three.js, or DOM imports in `src/game/`.
- **Match loop (`TASK-002`):** `ready` counts down, auto-serves, then `rally` runs swept ball/table/net/strike-zone physics and rulings. Points enter `point` for a short pause, then either the next `ready` or `matchEnd`.
- **Racket & hit model (`TASK-003`):** `PlayerHitController` runs once per fixed tick after `engine.step()`. It owns the player `RacketState`, queues `PlayerCommand`s by tick, predicts the intercept/contact tick from the current ball, moves the racket with bounded auto-position, tracks smash charge, enforces one attempt per incoming ball, grades timing, and submits shots to `MatchEngine.applyHit`. `solveShot` and `resolveImpactTier` own shot arcs, seeded timing error, and tier mapping.
- **Session orchestration & rival AI (`TASK-004`):** `MatchSession` owns engine + player controller + `AiController` + accumulator. `advance(frameDeltaMs)` steps all actors deterministically and returns ordered events. `AiController` uses a fixed baseline skill profile (`0.5`) with reaction delay, exact intercept prediction, bounded racket movement, and seeded miss/weak/perfect/smash planning; adaptive difficulty is `TASK-009`.
- **Input adapter & debug loop (`TASK-004`):** `MatchInput` converts canvas mouse rays through the Three.js camera into `raycastAimTarget` and stamps swing/smash commands with `session.nextTick`. `MatchSimulation` drives `session.advance` in R3F `useFrame` and syncs HUD snapshots only on serve/hit/point/matchEnd events. `MatchScene` renders live placeholder actors from session state. `window.__ultimatePingpong.session` exists only in DEV builds.
- **Presentation (current / planned):** current HUD + placeholder scene + provisional pause/result modals; Impact Director/TimeController (`TASK-006`), Camera Director (`TASK-007`), Audio Manager (`TASK-008`), and toon scene (`TASK-005`) subscribe to session/engine state and events.
- **State split:** `MatchSession` owns simulation state and racket states; Zustand holds only the event-driven UI snapshot (`phase`, scores, rally, server, AI intensity, winner, paused, screen); R3F components read the session directly in `useFrame` and never cause per-frame React state updates.
- **Timing:** `freezeMs` (monochrome freeze) -> color burst -> `hitStopMs` resume; Perfect Counter adds 140 ms at 0.25×. Durations live in one tuning module.

Full diagrams and data types: see `docs/SPEC_AND_LAYOUT.md` §2–§3.

## Planned Folder Map

```text
src/
  game/         pure TS: types, tuning, engine, physics, rules, racket, shot, prediction, timing, aim, playerController, ai, matchSession, loop, rng
  app/          App, MatchSimulation, MatchScene, MatchInput, debugBridge, store, time controller
  render/       Arena, Racket, Ball, ToonMaterial, CameraRig, ImpactLayer, Reticle, FX (TASK-005+)
  ui/           ScoreHud, AiIntensityMeter, MainMenu, MatchOverlay, ControlsHint, (PausePanel/MatchResult/ImpactCallout TASK-006/010)
  audio/        AudioManager, synth recipes
  persistence/  settings + records
docs/           SPEC_AND_LAYOUT, ARCHITECTURE, CHANGELOG, plans/, modules/
locks/          local-only ACTIVE.lock (.gitkeep committed)
```

## Block ID Registry

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Arena, table, net, lights, sky, floor pattern | `src/app/MatchScene.tsx` placeholder; `src/render/Arena.tsx` in TASK-005 |
| `B-02` | 3D | Ball, trail, shadow | `src/app/MatchScene.tsx` placeholder ball + shadow; `src/render/Ball.tsx` in TASK-005 |
| `B-03` | 3D | Player racket and swing animation | `src/app/MatchScene.tsx` placeholder; `src/render/PlayerRacket.tsx` in TASK-005 |
| `B-04` | 3D | Rival racket and swing animation | `src/app/MatchScene.tsx` placeholder; `src/render/RivalRacket.tsx` in TASK-005 |
| `B-05` | 3D | Camera rig and shot director | static Canvas camera in TASK-004; `src/render/CameraRig.tsx` in TASK-007 |
| `B-06` | 3D/Post | Impact FX, monochrome frame, shards, speed lines | `src/render/ImpactLayer.tsx` (TASK-006) |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator | `src/ui/ScoreHud.tsx` |
| `B-08` | 3D/DOM | Aim reticle on rival half + timing ring | placeholder reticle in `src/app/MatchScene.tsx` + model in `src/game/aim.ts`, `playerController.ts`; full files in TASK-006 |
| `B-09` | DOM HUD | Impact callout banner | `src/ui/ImpactCallout.tsx` (TASK-006) |
| `B-10` | DOM HUD | AI intensity meter | `src/ui/AiIntensityMeter.tsx` (fixed baseline 50% until TASK-009) |
| `B-11` | DOM Overlay | Pause and settings panel | provisional modal in `src/ui/MatchOverlay.tsx`; `src/ui/PausePanel.tsx` in TASK-010 |
| `B-12` | DOM Screen | Main menu | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result | provisional modal in `src/ui/MatchOverlay.tsx`; `src/ui/MatchResult.tsx` in TASK-010 |
| `B-14` | DOM Overlay | Controls hint, serve hint, how-to-play | `src/ui/ControlsHint.tsx` |

## Architectural Invariants

1. Presentation never writes to simulation state directly; it sends commands through the input adapter or engine command API.
2. Impact presentation is driven by typed hit events and cannot change rally outcomes.
3. The simulation is deterministic for a given seed, command stream, and fixed-step count.
4. The ball must stay inside the camera safe rectangle; cuts are masked by impact frames or point/match transitions.
5. No secrets, no backend, and no runtime network dependencies in the MVP.
