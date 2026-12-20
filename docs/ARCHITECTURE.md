# Ultimate Pingpong — Architecture

Companion to `docs/SPEC_AND_LAYOUT.md` (the product Single Source of Truth).

## Module Registry

| Module | Status | Added | Last Updated | Last Task |
|---|---|---|---|---|
| Docs & Process (`AGENTS.md`, `ROADMAP.md`, `docs/`) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| App Shell & Tooling (`src/app/`, build config) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| Simulation Engine (`src/game/engine.ts`, `physics.ts`, `rules.ts`, `tuning.ts`, `types.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| Racket & Hit Model (`src/game/racket.ts`, `prediction.ts`, `timing.ts`, `shot.ts`, `aim.ts`, `playerController.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-005A |
| Session Orchestration (`src/game/matchSession.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-004 |
| Rival AI — baseline (`src/game/ai.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-005A |
| Adaptive AI — metrics + difficulty scalar | Planned | 2026-12-20 | 2026-12-20 | TASK-009 |
| Live Input & Debug Loop (`src/app/MatchInput.tsx`, `MatchSimulation.tsx`, `MatchScene.tsx`) | Active | 2026-12-20 | 2026-12-20 | TASK-005A |
| Timing Flash, Bloom & Side-Isometric Camera (`src/app/TimingFlash.tsx`, `Effects.tsx`, camera in `App.tsx`) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| Toon Scene & Hero Props (`src/render/Arena.tsx`, `Ball.tsx`, `PlayerRacket.tsx`, `RivalRacket.tsx`, `AimReticle.tsx`, `toon.ts`, `racketPose.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| Impact Director & FX (`src/render/ImpactLayer.tsx`, `src/app/timeController.ts`) | Planned | 2026-12-20 | 2026-12-20 | TASK-006 |
| Dynamic Camera (`src/render/CameraRig.tsx`) | Planned | 2026-12-20 | 2026-12-20 | TASK-007 |
| Audio Manager (`src/audio/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-008 |
| HUD & Screens (`src/ui/`) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |
| Persistence & Records (`src/persistence/`) | Planned | 2026-12-20 | 2026-12-20 | TASK-010 |
| Tests & QA (`src/**/*.test.ts`, smoke checks) | Active | 2026-12-20 | 2026-12-20 | TASK-005B |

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

### TASK-005A — Playtest Feel Fixes

- `src/game/tuning.ts` — added `RULES.swingLeadMs = 250` / `swingLeadTicks = 30`; `RACKET.contactRadius = 0.40`, `RACKET.aimCounterSteer = 0.62`; snappier racket movement (`maxSpeed 10.5`, `acceleration 75`, `spring 140`, `damping 24`).
- `src/game/racket.ts` — `isWithinRacketReach(racket, intercept)` hitbox check in the strike plane.
- `src/game/shot.ts` — `solveMishit`: deterministic weak deflections into the net (`kind: 'net'`) or back onto the hitter's own half (`kind: 'own_half'`).
- `src/game/engine.ts` — `applyMishit(side)` emits a `hit` event with `grade: 'MISS'`, `tier: 'NORMAL'`, `power: 0.1`, resets hit ownership/bounce state, and lets existing rules award the point to the opponent.
- `src/game/playerController.ts` — racket target = intercept shifted opposite the aim reticle (`intercept.x − aim.x × aimCounterSteer`); timing graded against `idealSwingTick = contactTick − swingLeadTicks`; contact resolved at `contactTick` only. Outcomes: `hit` (valid timing + hitbox reach), `mishit` (hitbox reach, bad/no timing → `applyMishit`), `missed_ball` (hitbox out of reach → ball passes untouched). New getters `idealSwingTick`, `awaitingContact`, `timingRingVisible`.
- `src/game/ai.ts` — timing plans now reference `idealSwingTick`; at contact, checks hitbox reach; miss plans shank via `applyMishit` if the racket is in reach, otherwise pass.
- `src/app/TimingRing.tsx` — `B-08` billboarded ring at the strike-plane intercept: outer ring contracts onto the inner ring at `idealSwingTick`; cyan → gold PERFECT flash → vermilion after; hidden on swing/contact resolution. Small gold Smash-charge ring follows the racket while charging.
- `src/app/App.tsx` — side-isometric default camera (`[-5.6, 3.6, 1.4]`, fov 40, lookAt `[0, 0.35, 0]`); mounts `TimingRing`.
- `src/ui/MainMenu.tsx` — removed eyebrow, tagline, and debug-note copy; title + Start Match + How to Play only.
- `src/ui/ControlsHint.tsx` — Smash/timing-ring copy updated to "release as the timing ring closes" and the gold-flash rule.
- Tests: `playerController.test.ts` expanded to 19 (hitbox shank, early-miss shank, extreme-aim true miss, aim counter-steer, timing-ring visibility), `engine.test.ts` 11 (mishit + validation), `shot.test.ts` 11 (`solveMishit` net/own-half), `racket.test.ts` 5 (hitbox reach), `ai.test.ts` updated (miss plan shanks). Project total: **112 tests across 16 files**.
- Browser playtest passed: clean menu, side-isometric live view, strike-zone timing ring visible with contracting outer ring, timed Space return via `idealSwingTick` (rally reached 3 hits), mouse raycast aim at far corner moved the racket target opposite by `-0.446` (`aim.x = 0.72`), clear no-error render.
- Deferred: impact frames + timing-ring polish (`TASK-006`), dynamic camera (`TASK-007`), audio (`TASK-008`), adaptive AI (`TASK-009`), full UX (`TASK-010`).

### TASK-005 — Toon Scene & Hero Props

- `src/render/toon.ts` — shared 4-step `DataTexture` toon ramp (`NearestFilter`) plus `INK`/`PAPER` constants.
- `src/render/Arena.tsx` (`B-01`) — grassland field with lighter patches, instanced grass tufts and flowers (deterministic seeded placement), low-poly hills, white clouds, bright sky/fog, hemisphere + directional lighting; traditional green table (`#1f8a55`) with white border/center lines, dark-blue legs, table shadow, white net (top tape, posts, grid strips).
- `src/render/Ball.tsx` (`B-02`) — white toon ball (`#fff8e8`) with inverted-hull ink outline, 5-segment velocity-aligned speed trail, table shadow; all updated from session state in `useFrame`.
- `src/render/PlayerRacket.tsx` (`B-03`) and `src/render/RivalRacket.tsx` (`B-04`) — handleless floating geometric racket heads (player cyan/cream octagon, rival vermilion/indigo hexagon, gold diamond cores, ink outlines) facing the side-isometric camera; swing and charge poses from `src/render/racketPose.ts`.
- `src/render/AimReticle.tsx` (`B-08`) — ink-backed cyan ring reticle with pulse, ticks, and paper center dot; tracks `player.aim` in `useFrame`.
- `src/render/racketPose.ts` — shared racket swing tilt and smash-charge scale helpers.
- `src/app/MatchScene.tsx` — now a thin composition of `Arena`, `Ball`, `PlayerRacket`, `RivalRacket`, `AimReticle`; placeholder geometry removed from the scene.
- `src/app/App.tsx` — camera reframed to `[-5.0, 3.25, 1.35]`, fov 40, lookAt `[0, 0.3, 0]` so the table fills more of the frame.
- `src/app/TimingRing.tsx` — added ink backing rings behind strike-zone inner/outer rings and Smash charge ring for legibility over sky/grass.
- `src/index.css` — lightened scene vignette for the bright grassland.
- Tests: no new unit tests (visual task); project total remains **112 tests across 16 files**.
- Browser verification: menu screenshot (grassland, green/white table, white net, handleless cyan/vermilion toon rackets, white ball); live match screenshot with rival hit, timing ring and ink-backed reticle; no Vite error overlay.
- Deferred: impact frames/callouts + timing-flash polish (`TASK-006`), dynamic camera shots (`TASK-007`), audio (`TASK-008`), adaptive AI (`TASK-009`), full UX (`TASK-010`), draw-call/pooling optimization (`TASK-013`).

### TASK-005B — Racket Facing, Smash Pull-Back & Golden Timing Flash (Master-assigned)

- Dependencies: added `@react-three/postprocessing@3.2.2` and `postprocessing@6.39.6` (compatible with React 19, R3F 9.8, Three 0.187).
- `src/render/PlayerRacket.tsx` (`B-03`) — blade face now points toward the rival (−Z) with a `+0.25` rad yaw toward the side camera so the hitting face reads; blade thickness 0.075; Smash charge visibly pulls the racket back up to 0.48 world units along +Z, lifts/tilts it, and lunges 0.12 toward the table at strike.
- `src/render/RivalRacket.tsx` (`B-04`) — blade face points toward the player (+Z) with a `-0.25` rad yaw toward the camera; blade thickness 0.075; no handle.
- `src/render/racketPose.ts` — added `getSmashChargeRatio`, `getSmashPullback`, `getSmashLunge`; `getRacketScale` no longer scales with charge (rings removed; pull-back carries the cue).
- `src/game/playerController.ts` — renamed `timingRingVisible` → `timingCueVisible`; achieved `smashChargeMs` is retained while `racket.swing` is `windup`/`followThrough` so the pull-back holds through windup and clears only when the swing returns to `idle`.
- `src/app/TimingFlash.tsx` (`B-08`) — replaces `TimingRing.tsx` (removed). Camera-facing four-bar golden flare from the ball (vertical + horizontal, 0.18 centre gap, HDR core RGB 2.8/2.0/0.45 + additive glow), 14-tick pre-ramp, full flash at `idealSwingTick` (±2 ticks), fade by tick −18; hidden when swung/resolved/paused.
- `src/app/Effects.tsx` — `EffectComposer` (multisampling 4) + selective `Bloom` (`mipmapBlur`, threshold 1.05, smoothing 0.12, intensity 1.15, radius 0.72).
- `src/app/App.tsx` — camera `[-5.1, 3.25, 0.35]`, fov 40, lookAt `[0, 0.3, 0]`; mounts `TimingFlash` and `Effects`.
- `src/ui/ControlsHint.tsx` — Smash copy now says the racket pulls back; timing cue copy references the vertical/horizontal golden flash from the ball.
- Tests: `playerController.test.ts` 20 (+1 smash-charge retention test). Project total: **113 tests across 16 files**.
- Browser verification: rackets visibly face the table/opponents; golden vertical+horizontal flare with bloom captured at `ticksLeft = 1` with ball visible through centre gap; Shift-hold capture at 500 ms charge showed no ring and the player racket pulled back; no Vite error overlay, no console-blocking render errors.
- Deferred: timing-flash polish/impact sync (`TASK-006`), dynamic camera (`TASK-007`), audio (`TASK-008`), adaptive AI (`TASK-009`), full UX (`TASK-010`), bloom/perf quality presets (`TASK-013`).

## System Shape

- **Deterministic core:** Pure TypeScript `MatchEngine` stepped at 120 Hz by `FixedStepAccumulator`. It owns all simulation state, consumes no wall clock, uses a seeded PRNG (`rngState`), and queues typed `GameEvent`s drained via `drainEvents()`. No React, Three.js, or DOM imports in `src/game/`.
- **Match loop (`TASK-002`):** `ready` counts down, auto-serves, then `rally` runs swept ball/table/net/strike-zone physics and rulings. Points enter `point` for a short pause, then either the next `ready` or `matchEnd`.
- **Racket & hit model (`TASK-003`, revised `TASK-005A`):** `PlayerHitController` runs once per fixed tick after `engine.step()`. It owns the player `RacketState`, queues `PlayerCommand`s by tick, predicts intercept/contact/`idealSwingTick`, steers the racket to intercept shifted opposite aim, enforces one attempt per ball, and resolves contact at `contactTick`: valid timing + hitbox reach → `applyHit`; bad/no timing + hitbox reach → `applyMishit`; hitbox miss → ball passes untouched. `solveShot`/`solveMishit`/`resolveImpactTier` own shot arcs, seeded timing error, mistimed deflections, and tier mapping.
- **Session orchestration & rival AI (`TASK-004`, updated `TASK-005A`):** `MatchSession` owns engine + player controller + `AiController` + accumulator. `advance(frameDeltaMs)` steps all actors deterministically and returns ordered events. `AiController` uses fixed skill `0.5`, reaction delay, exact intercept prediction, bounded racket movement, seeded miss/weak/perfect/smash plans timed against `idealSwingTick`, and hitbox-checked contact (valid hits via `applyHit`, miss plans shank via `applyMishit` when in reach). Adaptive difficulty is `TASK-009`.
- **Input adapter & debug loop (`TASK-004`–`TASK-005B`):** `MatchInput` converts canvas mouse rays through the side-isometric Three.js camera into `raycastAimTarget` and stamps swing/smash commands with `session.nextTick`. `MatchSimulation` drives `session.advance` in R3F `useFrame` and syncs HUD snapshots only on serve/hit/point/matchEnd events. `MatchScene` renders the toon arena/actors; `TimingFlash` renders the golden ball flare; `Effects` applies selective bloom. `window.__ultimatePingpong.session` exists only in DEV builds.
- **Presentation (current / planned):** side-isometric default camera, toon grassland arena/table/net, handleless rackets facing the ball with Smash pull-back, white ball, ink-backed reticle, golden timing flash + bloom, HUD, provisional pause/result modals; Impact Director/TimeController (`TASK-006`), Camera Director (`TASK-007`), and Audio Manager (`TASK-008`) subscribe to session/engine state and events.
- **State split:** `MatchSession` owns simulation state and racket states; Zustand holds only the event-driven UI snapshot (`phase`, scores, rally, server, AI intensity, winner, paused, screen); R3F components read the session directly in `useFrame` and never cause per-frame React state updates.
- **Timing:** `freezeMs` (monochrome freeze) -> color burst -> `hitStopMs` resume; Perfect Counter adds 140 ms at 0.25×. Durations live in one tuning module.

Full diagrams and data types: see `docs/SPEC_AND_LAYOUT.md` §2–§3.

## Planned Folder Map

```text
src/
  game/         pure TS: types, tuning, engine, physics, rules, racket, shot, prediction, timing, aim, playerController, ai, matchSession, loop, rng
  app/          App, Effects, TimingFlash, MatchSimulation, MatchScene, MatchInput, debugBridge, store, time controller
  render/       Arena, Ball, PlayerRacket, RivalRacket, AimReticle, toon, racketPose, CameraRig/ImpactLayer (TASK-005+ / TASK-006+)
  ui/           ScoreHud, AiIntensityMeter, MainMenu, MatchOverlay, ControlsHint, (PausePanel/MatchResult/ImpactCallout TASK-006/010)
  audio/        AudioManager, synth recipes
  persistence/  settings + records
docs/           SPEC_AND_LAYOUT, ARCHITECTURE, CHANGELOG, plans/, modules/
locks/          local-only ACTIVE.lock (.gitkeep committed)
```

## Block ID Registry

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Grassland arena, green table, white lines, white net, lights, sky, hills | `src/render/Arena.tsx` |
| `B-02` | 3D | White toon ball, trail, shadow, ink outline | `src/render/Ball.tsx` |
| `B-03` | 3D | Handleless player racket (cyan/cream octagon), face toward rival, Smash pull-back + lunge | `src/render/PlayerRacket.tsx`, `racketPose.ts` |
| `B-04` | 3D | Handleless rival racket (vermilion/indigo hexagon), face toward player | `src/render/RivalRacket.tsx`, `racketPose.ts` |
| `B-05` | 3D | Camera rig and shot director | static side-isometric camera in `src/app/App.tsx` (`[-5.1, 3.25, 0.35]`, lookAt `[0, 0.3, 0]`); `src/render/CameraRig.tsx` in TASK-007 |
| `B-06` | 3D/Post | Impact FX, monochrome frame, shards, speed lines | `src/render/ImpactLayer.tsx` (TASK-006) |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator | `src/ui/ScoreHud.tsx` |
| `B-08` | 3D/DOM | Aim reticle on rival half + golden timing flash from ball | `src/render/AimReticle.tsx`; `src/app/TimingFlash.tsx`; bloom in `src/app/Effects.tsx`; model in `src/game/aim.ts`, `playerController.ts` |
| `B-09` | DOM HUD | Impact callout banner | `src/ui/ImpactCallout.tsx` (TASK-006) |
| `B-10` | DOM HUD | AI intensity meter | `src/ui/AiIntensityMeter.tsx` (fixed baseline 50% until TASK-009) |
| `B-11` | DOM Overlay | Pause and settings panel | provisional modal in `src/ui/MatchOverlay.tsx`; `src/ui/PausePanel.tsx` in TASK-010 |
| `B-12` | DOM Screen | Main menu (title + Start Match + How to Play only) | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result | provisional modal in `src/ui/MatchOverlay.tsx`; `src/ui/MatchResult.tsx` in TASK-010 |
| `B-14` | DOM Overlay | Controls hint, serve hint, how-to-play | `src/ui/ControlsHint.tsx` |

## Architectural Invariants

1. Presentation never writes to simulation state directly; it sends commands through the input adapter or engine command API.
2. Impact presentation is driven by typed hit events and cannot change rally outcomes.
3. The simulation is deterministic for a given seed, command stream, and fixed-step count.
4. The ball must stay inside the camera safe rectangle; cuts are masked by impact frames or point/match transitions.
5. No secrets, no backend, and no runtime network dependencies in the MVP.
