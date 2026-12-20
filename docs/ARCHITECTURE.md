# Ultimate Pingpong — Architecture

Companion to `docs/SPEC_AND_LAYOUT.md` (the product Single Source of Truth).

## Module Registry

| Module | Status | Added | Last Updated | Last Task |
|---|---|---|---|---|
| Docs & Process (`AGENTS.md`, `ROADMAP.md`, `docs/ASSETS.md`, `docs/`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| App Shell & Tooling (`src/app/`, build config) | Active | 2026-12-20 | 2026-12-20 | TASK-011B |
| Simulation Engine (`src/game/engine.ts`, `physics.ts`, `rules.ts`, `tuning.ts`, `types.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| Racket & Hit Model (`src/game/racket.ts`, `prediction.ts`, `timing.ts`, `shot.ts`, `aim.ts`, `playerController.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| Session Orchestration (`src/game/matchSession.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-009 |
| Rival AI (`src/game/ai.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-009 |
| Adaptive AI — metrics + difficulty scalar (`src/game/adaptiveAi.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-009 |
| Live Input & Debug Loop (`src/app/MatchInput.tsx`, `MatchSimulation.tsx`, `MatchScene.tsx`, `matchStats.ts`, `onboarding.ts`, `debugBridge.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-011B |
| Timing Flash, Bloom & Impact Frame (`src/app/TimingFlash.tsx`, `Effects.tsx`, `useReducedMotion.ts`, `src/render/impactFrameEffect.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-011 |
| Toon Scene & Hero Props (`src/render/Arena.tsx`, `Ball.tsx`, `PlayerRacket.tsx`, `RivalRacket.tsx`, `AimReticle.tsx`, `PreferredAimMarker.tsx`, `toon.ts`, `racketPose.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-011B |
| Graphics & Atmosphere — planned (`src/render/textures.ts`, `wind.ts`, `GodRays.tsx`, `PostFX.tsx`; render-only) | Planned | 2026-12-20 | 2026-12-20 | TASK-018–TASK-020 |
| Impact Director & FX (`src/app/timeController.ts`, `src/render/ImpactLayer.tsx`, `src/render/impactStyle.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| Dynamic Camera (`src/render/CameraRig.tsx`, `src/render/cameraDirector.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| Audio Manager (`src/audio/AudioManager.ts`, `src/audio/synth.ts`, `src/app/AudioController.tsx`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| HUD & Screens (`src/ui/`) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |
| Persistence & Records (`src/persistence/storage.ts`) | Active | 2026-12-20 | 2026-12-20 | TASK-011B |
| Tests & QA (`src/**/*.test.ts`, smoke checks) | Active | 2026-12-20 | 2026-12-20 | TASK-012 |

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

### TASK-006 — Impact Director, Monochrome Frame & Callouts

- `src/game/tuning.ts` — added `IMPACT` single tuning module: per-tier `freezeMs` / `hitStopMs` / `slomoMs` / `slomoScale` / `callout` (`NORMAL` 0/20/0/null; `PERFECT_RETURN` 40/70/0/"PERFECT!"; `SMASH` 75/120/0/"SMASH!"; `PERFECT_COUNTER` 130/180/140 ms @ 0.25×/"PERFECT COUNTER!"; `RIVAL_SMASH` 35/55/0/"RIVAL SMASH!"), plus `calloutMs = 900` and `burstFxMs = 420`.
- `src/app/timeController.ts` — pure `ImpactDirector` real-ms timeline (`idle | freeze | burst | slomo`): `trigger(hit)` (ignores while active, copies contact/tier/grade/side, increments `sequence`), `update(deltaMs)` returns `{ finished, finishedTier }`, `getSimulationDelta(frameDeltaMs)` (0 during freeze/burst, `slomoScale` during slomo), progress getters, `shank` (grade MISS), `requestsCutaway` (SMASH/PERFECT_COUNTER flag for TASK-007), `reset()`. No Three.js/React/DOM imports.
- `src/app/MatchSimulation.tsx` — drives `director.update(delta*1000)` before stepping the session; during freeze/burst no session advance (input stays buffered in tick-stamped command queue); slomo advances session at 0.25×; on `hit` events triggers director + store (`startImpact`, callout); on sequence end calls `endImpact` (flushes deferred pause) and skips stepping when paused; resets director with each new match/menu exit.
- `src/app/store.ts` — added `impactActive`, `impactTier`, `pauseRequested`, `callout: { id, text, tier, side }`, `calloutSeq`; actions `startImpact`, `endImpact`, `showImpactCallout`, `clearImpactCallout`; `togglePause` defers to `pauseRequested` while `impactActive` and `endImpact` applies it.
- `src/app/Effects.tsx` + `src/render/impactFrameEffect.ts` — custom `postprocessing` `Effect` (`ImpactFrameEffect`, `BlendFunction.SRC`) mounted after Bloom in the existing `EffectComposer`. Uniforms synced per frame from the director with contact projected to screen UV. Freeze shader: 4-step posterized ink/paper duotone, 4-tap luminance ink edges, radial speed-line spokes from contact, white snap at freeze start, vignette crush. Burst shader: restores scene color with decaying accent flash. Reduced Motion zeros speed lines and softens flash; inactive early-out outside freeze/burst.
- `src/render/impactStyle.ts` — per-tier presentation style (`accentHex`, shard/speed-line counts within `MAX_SHARDS = 24` / `MAX_SPEED_LINES = 12`, `freezeLines`, `flash`, `shardScale`) plus muted `SHANK_STYLE` (`#8b93a8`, 5 shards, no callout) and cached `Color` lookup.
- `src/render/ImpactLayer.tsx` (`B-06`) — pooled `InstancedMesh` shatter shards, camera-facing shockwave ring, and billboarded 3D radial speed lines, seeded deterministically per `director.sequence`; fires when freeze ends (burst) and animates for `IMPACT.burstFxMs` even after hit-stop resumes; no per-frame allocations.
- `src/ui/ImpactCallout.tsx` (`B-09`) — store-driven callout banner (`role="status"`, `aria-live="polite"`), tier/side classes, keyed pop/fade CSS animation, auto-clears after `IMPACT.calloutMs`. `src/ui/MatchOverlay.tsx` mounts it and adds `match-shell--impact` to dim/push back `B-07`/`B-10`/footer while impact is active. `src/index.css` adds dimming, callout styles, pop keyframes, and a Reduced Motion override that keeps callouts visible without animation.
- `src/app/TimingFlash.tsx` — hides the golden cue during active impact sequences/pause; mistimed shanks use the muted ink palette + subdued burst with no callout.
- `src/app/debugBridge.ts` — DEV-only bridge now exposes `{ session, director }` (still stripped in production).
- Tests added: `src/app/timeController.test.ts` (6 — per-tier timings, NORMAL burst/20 ms stop, PERFECT_COUNTER freeze→burst→slomo 0.25×, active-trigger guard, shank/cutaway flags, reset), `src/ui/ImpactCallout.test.tsx` (2 — tier/side classes + auto-clear timer), `src/render/impactStyle.test.ts` (3 — pool bounds, NORMAL/Perfect Counter density, shank style), `store.test.ts` expanded to 6 (+deferred pause, callout show/clear/reset). Project total: **126 tests across 19 files**.
- Browser smoke passed: timed Smash return produced the `SMASH!` callout (`impact-callout__banner--SMASH`) and `match-shell--impact` HUD dimming; held `PERFECT_COUNTER` freeze captured the monochrome posterized frame with radial speed lines; director returned to idle with color restored; no runtime errors or Vite error overlay.
- Deferred: camera cutaways/shot selection (`TASK-007`), audio cues (`TASK-008`), postprocess quality/resolution scaling (`TASK-013`); impact pass currently shares the existing composer buffer rather than a separate scaled snapshot.

### TASK-007 — Dynamic Camera Director & Rig (`B-05`)

- `src/game/tuning.ts` — added `CAMERA`: `sideIso` (`[-5.1, 3.25, 0.35]`, lookAt `[0, 0.3, 0]`, fov 40), `menuShowcase` (radius 5.55, height 3.05, 0.12 rad/s + 0.24 start yaw offset), `pointOrbit` (0.45 rad/s during point, 0.15 rad/s on result after `TASK-012`), `impactClose` (offset `[-2.3, 1.2, 0.75]` fov 32; counter offset `[-2.0, 1.05, 0.65]` fov 30), `perfectPunch` (15% position / 13% target weight, fov 37.8 after `TASK-012`), `rivalPunch` (`[-3.2, 2.95, 2.2]` → `[0, 0.35, -0.6]`, fov 37.5), smoothing-second constants (retuned in `TASK-012`), comfort/safe NDC rect (`comfortX 0.6`, `comfortMinY -0.5`, `comfortMaxY 0.54`, `safeX 0.78`, `safeMinY -0.68`, `safeMaxY 0.72`), and capped shake amplitudes/duration/frequency (max 0.08, 180 ms, 30 Hz; tier amplitudes retuned in `TASK-012`).
- `src/render/cameraDirector.ts` — pure `CameraDirector` (no Three/React/DOM): selects `SIDE_ISO | MENU_SHOWCASE | POINT_ORBIT | PERFECT_PUNCH | RIVAL_PUNCH | IMPACT_CLOSE` from screen/phase/impact state + Reduced Motion; per-shot smoothing with a hard cut only on entering `IMPACT_CLOSE` (covered by the freeze), smooth returns (`cutReturn` 80 ms, `punchReturn` 100 ms, `orbitReturn` 140 ms, default 110 ms after `TASK-012`); `POINT_ORBIT` angle resets on point entry and continues at a slower rate through `matchEnd`; pausing holds the pose; decaying deterministic shake per impact sequence; Reduced Motion forces `SIDE_ISO` and zero shake; exports `getBallSafetyBlend(ndcX, ndcY)` (smoothstep across comfort→safe rect) and `pullPoseTowardBase(pose, blend)`.
- `src/render/CameraRig.tsx` (`B-05`) — R3F `useFrame` rig: updates the director with live engine phase, store pause/screen, impact director state and contact; applies position/lookAt/fov; for live rally balls projects position to NDC and blends the pose back toward `SIDE_ISO` by `getBallSafetyBlend`, re-applying the camera. Mounted before scene/timing/effects so billboarded flashes and the impact shader use the current camera each frame.
- `src/app/useReducedMotion.ts` — shared `prefersReducedMotion()` + live `useReducedMotionPreference()` hook (matchMedia change listener); used by `CameraRig` and `Effects` (replacing Effects' local static check).
- `src/app/App.tsx` — creates the `CameraDirector` and mounts `CameraRig` between `MatchSimulation` and `MatchScene`; Canvas initial camera unchanged for first paint.
- `src/app/MatchInput.tsx` — pointer aim raycasts are skipped while `impactActive` or when the live engine phase is not `rally` (retains buffered swing/smash commands during hit-stop; keeps rotation from cutting the reticle during close-ups/orbits).
- `src/app/debugBridge.ts` — DEV-only bridge now exposes `{ session, director, cameraDirector }`.
- Tests added: `src/render/cameraDirector.test.ts` (13 — SIDE_ISO default, SMASH cut + smooth return, PERFECT_COUNTER lens, PERFECT_RETURN punch, RIVAL_SMASH uncut punch-in, NORMAL shake decay, Reduced Motion, point orbit + result continuation + return, menu showcase drift + return, pause hold, reset, safe-rect blend thresholds, proportional pose pull). Project total: **139 tests across 20 files**.
- Browser smoke passed: menu `MENU_SHOWCASE` orbit drift; Start Match settles on `SIDE_ISO`; timed Smash snapped to `IMPACT_CLOSE` (fov 32) and captured the monochrome close-up with `SMASH!` callout + dimmed HUD; returned toward `SIDE_ISO`; point phase entered `POINT_ORBIT` and continued orbiting behind the result screen (`matchEnd`); no runtime errors or Vite overlay.
- Deferred: camera-scenery clipping/occlusion checks and final shot timing polish (`TASK-012`/`TASK-013`); audio cues (`TASK-008`).

### TASK-008 — Audio Manager, Synth Palette & Sync

- `src/game/tuning.ts` — added `AUDIO`: defaults (`masterVolume 0.8`, `sfxVolume 0.9`, `musicVolume 0`), `masterHeadroom 0.85`, limiter (`threshold -6`, `knee 0`, `ratio 20`, `attack 0.002`, `release 0.12`), duck (`gain 0.28`, `smoothSeconds 0.012`), voice pools (`sfx 24`, `ui 4`), charge riser (`minFrequency 150`, `maxFrequency 520`, `minGain 0.035`, `maxGain 0.11`, `smoothSeconds 0.03`), per-tier burst mixes (`NORMAL` 0.16/0/0; `PERFECT_RETURN` 0.5/0.32/0; `SMASH` 0.9/0.72/0; `PERFECT_COUNTER` 1/0.85/0.35; `RIVAL_SMASH` 0.55/0.28/0) and `shankBurst` (0.12/0.08/0).
- `src/audio/synth.ts` — pure deterministic sample synthesis, no Web Audio/Node/DOM dependencies. `SFX_IDS` (19 after `TASK-012`): `paddlePop`, `paddleThump`, `smashCrack`, `subBoom`, `shatterBurst`, `perfectChime`, `counterChime`, `rivalSmash`, `tableBounce`, `netHit`, `floorBounce`, `shank`, `scorePlayer`, `scoreRival`, `matchWin`, `matchLose`, `uiClick`, `uiBack`, `serve`. `renderSfx(id, sampleRate)` fills a mono `Float32Array` with recipe-specific sine/noise sweeps and bell partials, fades the tail, and normalizes to a per-recipe peak ≤ 1.
- `src/audio/AudioManager.ts` — Web Audio manager: lazy AudioContext via injectable `contextFactory` (default browser `AudioContext`/`webkitAudioContext`), `unlock()` builds master → `DynamicsCompressor` limiter → destination with SFX/UI/music bus gains, fixed voice slots (gain + optional `StereoPanner`) per bus, cached rendered `AudioBuffer`s per `SfxId`, oldest-voice stealing, `play(id, { volume, rate, pan, bus, delaySeconds })` scheduling against `currentTime`, `handleGameEvent` mapping (serve; table/net/floor bounce; hit tiers/grade including shank; point score chimes; match win/lose), `updateFrame` tracking impact sequence/phase (freeze ducking on, burst un-duck + tier burst layer, slomo guard), continuous Smash charge riser oscillator/gain, `setVolumes` (clamped, duck-aware), `setDucked` smooth bus automation, `setPaused` suspends/resumes the context, `getDebugState`, `dispose`. Silent no-op when Web Audio is unavailable.
- `src/app/AudioController.tsx` — two bridges: `AudioDomSync` (mounted in `App` outside the Canvas) subscribes to store volumes/pause and attaches window capture listeners for first pointer/keyboard gesture unlock, button `click` → `uiClick` SFX; `AudioController` (inside the Canvas, after `MatchSimulation`) feeds `impact.active/phase/tier/shank/sequence` and `getSmashChargeRatio(racket)` to `audio.updateFrame` each frame.
- `src/app/MatchSimulation.tsx` — forwards every drained engine event to `audio.handleGameEvent(event)` before impact trigger/callout processing.
- `src/app/App.tsx` — creates `AudioManager` alongside session/directors, mounts `AudioDomSync` and `AudioController`, passes `audio` to debug bridge. `src/app/debugBridge.ts` — DEV-only bridge now exposes `{ session, director, cameraDirector, audio }`.
- `src/app/store.ts` — added `masterVolume`/`sfxVolume` (defaults from `AUDIO`) and clamped `setMasterVolume`/`setSfxVolume`; `startMatch`/`returnToMenu` preserve volumes instead of resetting them.
- `src/ui/MatchOverlay.tsx` + `src/index.css` — provisional pause modal adds Master Volume / SFX Volume range sliders with percent readouts and styling (full settings panel in TASK-010).
- Tests added: `src/audio/synth.test.ts` (4 — all 18 recipes finite/audible/normalized, sample-rate scaling, determinism/fade, duration ordering), `src/audio/AudioManager.test.ts` (9 — silent without context, limiter graph/volume defaults, pooled playback/buffer caching, event→SFX mapping, freeze duck + burst layer + NORMAL no-duck, charge riser modulation, pause suspend/resume, volume clamping with duck, dispose), `src/ui/MatchOverlay.test.tsx` (2 — Master/SFX sliders update store + readouts, hidden when not paused), `store.test.ts` expanded to 7 (+volume clamp/preserve). Project total: **155 tests across 23 files**.
- Browser smoke passed on a fresh dev server: locked pre-gesture; first `Start Match` click unlocked (`contextState: running`, UI click SFX); timed Smash drove charge riser to 0.95, froze with duck + `smashCrack`, burst un-ducked + `shatterBurst`; Pause suspended the context, sliders set 0.5/0.7 (50%/70%), Resume restored running; no runtime errors or Vite overlay.
- Notes: music bus reserved at volume 0 with no ambience bed; volumes not persisted until TASK-010. Long-running Vite 5173 server served a stale `App.tsx` transform during testing; smoke check used a temporary dev server on port 5174 (`--bypass-lock --port 5174`) stopped afterward.

### TASK-008A — Playtest Feedback: Racket Idle Tracking, Preferred Aim Marker & Rival Smash Aura (Master-assigned)

- Finding (`B-03`): `PlayerHitController` called `setRacketTarget(racket, null)` whenever no ball was incoming, resetting the target to `x = 0` regardless of aim. There was no numerical accumulation, but the racket visibly froze at center between rallies and jumped to `intercept.x − aim.x × 0.62` on the next incoming ball.
- `src/game/tuning.ts` — added `AIM`: `preferredX: 0`, `preferredDepth: 0.8`, `laneMinDepth: 0.45`, `laneMaxDepth: 1.2`, `laneHalfWidth: 0.018`, `markerInnerRadius: 0.155`, `markerOuterRadius: 0.2`, `alignToleranceX: 0.12`.
- `src/game/aim.ts` — added pure `isAimAligned(aim, toleranceX?)` for the preferred center band (any depth on the center line aligns the racket).
- `src/game/racket.ts` — added `setRacketIdleTarget(racket, idleX = 0)` (clamped to `RACKET.reachX`, idle Y, strike-plane Z); `setRacketTarget(null)` still centers idle for the rival.
- `src/game/playerController.ts` — idle auto-position now calls `setRacketIdleTarget(racket, -aim.x * RACKET.aimCounterSteer)`, keeping the same counter-steer mapping as incoming tracking minus the intercept offset. Targets remain a pure function of aim (no drift), so the racket follows the cursor side-to-side during ready/point/outgoing rallies.
- `src/app/MatchInput.tsx` — pointer aim is now allowed during `ready`, `point`, and `rally` (blocked only during active impact cutaways or `matchEnd`) so dragging the mouse updates aim and the idle racket in every non-impact state.
- `src/render/PreferredAimMarker.tsx` (`B-08`) — gold center lane (`x = AIM.preferredX`, depth 0.45–1.2) with ink backing and a gold diamond sweet-spot ring/core at `[0, topY, -0.8]`; pulses and brightens when `isAimAligned(aim)`.
- `src/render/AimReticle.tsx` (`B-08`) — reticle ring/ticks switch cyan → gold and scale up slightly while aligned; otherwise stays cyan.
- `src/game/ai.ts` — added `smashTelegraph` and `smashTelegraphProgress` getters (0..1). Plan selection sets the telegraph active when `plan.shot === 'SMASH' && !plan.miss`; progress advances from plan start to `contactTick`; resets on contact, new incoming ball, non-incoming, or miss plan. Normal/weak/miss plans never telegraph.
- `src/render/RivalRacket.tsx` (`B-04`) — added a camera-facing red aura group (visible only while `rival.smashTelegraph`): red core glow, two counter-rotating hexagonal rings, and ink backing, normal-blended with `toneMapped={false}` so it stays saturated red over the grass; pulse frequency/scale/opacity ramp with telegraph progress until contact.
- `src/ui/ControlsHint.tsx` — How to Play updated: counter-steer explanation, preferred gold spot row, red aura warning in Perfect Counter row.
- `src/app/MatchScene.tsx` — mounts `PreferredAimMarker` before `AimReticle`.
- Tests added/updated: `aim.test.ts` +2 (`isAimAligned` band/depth cases, now 7), `playerController.test.ts` +1 idle side-to-side tracking + updated idle expectation (now 21), `ai.test.ts` +1 telegraph window/progress/no-telegraph cases (now 10). Project total: **159 tests across 23 files**.
- Browser smoke passed on a fresh dev server: idle racket target/pos followed aim `+0.5 → -0.31` and `-0.5 → +0.31` during ready; gold diamond/lane marker captured with aligned gold reticle and off-center cyan reticle; forced rival Smash plan showed the red hexagonal aura before contact at progress 0.26; no runtime errors or Vite overlay.
- Notes: the existing monochrome `RIVAL_SMASH` telegraph and "RIVAL SMASH!" callout still fire at contact; the red aura is the pre-contact warning. Vite dev servers can serve stale transforms after rapid edits (the first aura reload referenced a removed import); a fresh server restart resolved it.

### TASK-008B — Playtest Feedback: Smaller Preferred Marker + Rival Miss Reward (Master-assigned)

- `src/game/tuning.ts` — `AIM` now describes only the compact sweet-spot diamond: `preferredX 0`, `preferredDepth 0.8`, `markerInnerRadius 0.075`, `markerOuterRadius 0.105`, `markerCoreSize 0.045` (removed lane/depth fields and x-band tolerance). `AI` adds `preferredMissBonusMin 0.05`, `preferredMissBonusMax 0.10`.
- `src/render/PreferredAimMarker.tsx` — reduced to the small gold diamond ring + core with ink backing at `[0, topY + 0.014, -0.8]`; removed the long gold lane (the table's white center line already marks `x = 0`); pulses and brightens while the reticle is on the marker.
- `src/game/aim.ts` — added `getPreferredAimDistance(aim)`; `isAimAligned(aim)` now checks 2D distance to the marker center `<= AIM.markerOuterRadius`; added `getPreferredAimPrecision(aim)` returning 1 at center → 0 at the edge → 0 outside.
- `src/game/types.ts` — `BallState` and `HitEvent` gained `aimPrecision: number`; `HitInput` gained optional `aimPrecision`.
- `src/game/engine.ts` — `normalizeAimPrecision` clamps 0..1; `applyHit` records precision into `HitEvent` and `BallState`; `applyMishit` and serves reset it to 0. `src/game/prediction.ts` copies the field in its probe ball.
- `src/game/playerController.ts` — player `applyHit` calls pass `aimPrecision: getPreferredAimPrecision(this.aim)` captured at contact.
- `src/game/ai.ts` — added `getEffectiveAiMissChance(baseMissChance, aimPrecision)`: precision > 0 adds `lerp(0.05, 0.10, precision)` absolute miss chance (5% at marker edge → 10% dead-center; 0 outside; clamped to 1). `createPlan(contactTick, state.ball.aimPrecision)` uses it for both the miss branch and weak threshold, so the immediate next rival return is more likely to miss when the player's hit was on the marker. Deterministic per seed + inputs.
- `src/render/AimReticle.tsx` — reticle turns gold only while on the small marker (uses the updated 2D `isAimAligned`).
- `src/ui/ControlsHint.tsx` — Preferred spot copy updated: small gold diamond, racket meets ball path, rival 5–10% more likely to miss (full 10% dead-center).
- Tests updated/added: `aim.test.ts` rewritten around marker alignment/precision (2 tests, 7 total), `playerController.test.ts` +1 precision propagation + mishit reset (22 total), `ai.test.ts` +2 `getEffectiveAiMissChance` grading + 80-seed deterministic miss-rate integration (11 total), plus `aimPrecision` fixture fields in engine/audio/timeController tests. Project total: **162 tests across 23 files**.
- Browser smoke passed on a fresh dev server: smaller gold diamond visibly on the center line with aligned gold reticle; timed hit from the marker recorded `ball.aimPrecision = 1`; no runtime errors or Vite overlay.
- Notes: bonus is absolute 5–10 percentage points of miss chance, applied only to the next rival return and deterministic. The marker stays at the counter-steer-neutral sweet spot (`aim.x = 0`, depth 0.8) because moving it horizontally would break racket intercept alignment; it is now a compact precision target carrying the reward.

### TASK-008C — Playtest Feedback: Random Per-Turn Marker & Move Animation (Master-assigned)

- `src/game/tuning.ts` — `AIM` removes fixed `preferredX`/`preferredDepth` and adds spawn bounds + move animation: `spawnMinX -0.58`, `spawnMaxX 0.58`, `spawnMinDepth 0.48`, `spawnMaxDepth 1.18`, `moveDurationMs 360`, `moveHopHeight 0.28`. Lateral bounds keep `|x| × aimCounterSteer ≤ 0.36 < RACKET.contactRadius 0.4`, so aiming at the marker never makes the ball unreachable.
- `src/game/aim.ts` — added deterministic `getPreferredMarkerTarget(seed, turn)` using a stateless hash (no engine RNG consumption; same seed + turn always yields the same rival-half target). Marker helpers now take the marker target: `getPreferredAimDistance(aim, marker)`, `isAimAligned(aim, marker)`, `getPreferredAimPrecision(aim, marker)`.
- `src/game/playerController.ts` — `PlayerHitControllerOptions` adds `seed?: number`; controller owns `readonly preferredMarker: Vec2`, initialized from `(seed, turn 0)`, and relocates it to `getPreferredMarkerTarget(seed, ++markerTurn)` every time a new incoming ball starts a player turn (`incomingKey !== state.rallyCount`). `applyHit` computes `aimPrecision` against the current marker.
- `src/game/matchSession.ts` — passes the match seed to `createPlayer(seed)` on construction and reset so marker placement is reproducible per match seed.
- `src/render/PreferredAimMarker.tsx` — reads `session.player.preferredMarker` and animates relocation: eased (`easeInOutCubic`) flight over `AIM.moveDurationMs`, parabolic hop of `AIM.moveHopHeight`, one full 360° spin, scale pop, plus a flat gold landing ripple ring at the destination (`duration × 1.35`), then settles into the normal pulse/brighten behaviour. Handles retargeting mid-flight by starting from the current displayed position.
- `src/render/AimReticle.tsx` — alignment color/pulse checks the current `player.preferredMarker`.
- `src/ui/ControlsHint.tsx` — Preferred spot row notes the gold diamond jumps to a new spot on the table each turn (5–10% higher rival miss chance, full 10% dead-center).
- Tests updated/added: `aim.test.ts` +1 deterministic per-turn target bounds/variation test + marker-relative alignment/precision tests (8 total), `playerController.test.ts` +1 marker relocation on new incoming turn + marker-relative precision test (23 total), existing fixtures/references updated. Project total: **164 tests across 23 files**.
- Browser smoke passed on a fresh dev server: marker moved from turn 0 to turn 1 (`Δ 0.277` world units), screenshot captured the hop mid-flight with destination ripple, no runtime errors or Vite overlay.
- Notes: placement is deterministic per seed + turn and independent of physics RNG; marker changes when the rival's return arrives (new player turn) and stays through that turn; the 5–10% precision reward applies to the current marker position. Vite dev server restart was again needed before smoke because of stale transforms.

### TASK-009 — Adaptive AI v1 (`B-10`)

- `src/game/tuning.ts` — extended `AI` with `adaptive`: `startDifficulty 0.45`, `minDifficulty 0.15`, `maxDifficulty 0.95`, `step 0.06`, `deadband 0.05`, `pointWindow 6`, `rallyLengthTargetHits 8`, metric weights (`pointPressure 0.35`, `returnRate 0.20`, `rallyLength 0.15`, `powerRate 0.20`, `timingAccuracy 0.10`), point-pressure blend (`recentWinRate 0.6`, `scoreMargin 0.4`), endpoint parameter curves (reaction 340→90 ms, maxSpeed 2.0→4.5, predictionNoise 0.35→0.03, errorRate 0.28→0.04, smashChance 5%→55%, cornerAggression 0.15→0.85), and weak/perfect rates (`0.28→0.08`, `0.08→0.45`).
- `src/game/types.ts` — `AiProfile` gains `predictionNoise`, `maxSpeed`, and `cornerAggression`.
- `src/game/adaptiveAi.ts` (new, pure) — `PerformanceMetrics` and `AdaptivePointUpdate` types; `createAdaptiveAiProfile(difficulty)` linear endpoint mapping and clamping; `computeAdaptivePerformance(metrics)` weighted P; `updateAdaptiveDifficulty(current, performance)` ±0.05 deadband and `D' = clamp(D + 0.06 × clamp((P − 0.5) / 0.5, −1, 1), 0.15, 0.95)`; `AdaptiveDifficultyTracker` consuming `serve`/`strikeZone`/`hit`/`point` events, accumulating return opportunities, valid returns, power hits, timing accuracy, and rally hits, returning point updates only at point end, with `reset`.
- `src/game/racket.ts` — `stepRacket(racket, dt, maxSpeed = RACKET.maxSpeed)` adds an optional speed cap for adaptive rival movement.
- `src/game/ai.ts` — `createAiProfile` fills the new fields with baseline values (`predictionNoise 0`, `maxSpeed RACKET.maxSpeed`, `cornerAggression 0`) so fixed-skill behavior is unchanged; `AiController.profile` is replaceable via `setProfile`; tracking uses a seeded noisy perceived intercept (`applyPredictionNoise` skips RNG when noise is 0), contact reach always checks the true intercept, `stepRacket` uses `profile.maxSpeed`, and plan aim targets bias toward corners/depth by `cornerAggression` using the same two seeded rolls.
- `src/game/matchSession.ts` — new options `adaptive` (default true unless explicit `aiSkill`), `initialDifficulty`; owns `adaptive: AdaptiveDifficultyTracker | null`; adaptive sessions create the rival from `createAdaptiveAiProfile(D)`; drained engine events feed the tracker and a point update remaps `rival.setProfile`; `reset` resets tracker and rival profile to D = 0.45; fixed-skill sessions keep `createAiProfile(aiSkill)`.
- `src/app/store.ts` — initial `aiIntensity` now `AI.adaptive.startDifficulty` (0.45); point-event HUD snapshots already sync `session.rival.profile.skill` so `B-10` updates at point end.
- `src/ui/MatchOverlay.tsx` — provisional result modal shows `Final AI level: NN%` alongside longest rally.
- `src/game/index.ts` — exports `adaptiveAi`.
- Tests added/updated: new `src/game/adaptiveAi.test.ts` (12 — endpoint mapping table + monotonic interpolation + clamping, weights, deadband, formula, bounds, tracker point-end-only updates, full event-stream metric math, deadband hold, 80-point upper/lower bound runs, determinism/reset); `ai.test.ts` +6 (adaptive reaction endpoints 340/90 ms, seeded prediction-noise targeting + untouched physics, maxSpeed cap, fair noisy-perception misses with zero planned miss chance, corner aggression aim bias, `setProfile`); `racket.test.ts` +1 (optional maxSpeed cap); `matchSession.test.ts` +5 (adaptive start 0.45, point-end updates/clamps, explicit `aiSkill` disables adaptive, reset restores 0.45, adaptive match determinism); `store.test.ts` updated initial intensity; `MatchOverlay.test.tsx` +1 (result final AI level). Project total: **189 tests across 24 files**.
- Browser smoke passed on a fresh dev server (port 5174, `--bypass-lock`): Start Match showed `AI INTENSITY 45%` with adaptive D = 0.45 and mapped rival profile (reaction 30 ticks, maxSpeed 2.9375, predictionNoise 0.23, cornerAggression 0.4125); after unreturned points D adapted to 0.2895 (meter 29%) then 24% with the rival profile remapped (reaction 36 ticks, noise 0.294 at D = 0.2895); Pause opened the modal; Restart Match reset D and the meter to 0.45 / 45%; no Vite error overlay.
- Notes: perception noise shifts only racket targeting (true intercept stays the hitbox check), so noisy AI can miss fairly without modifying physics; metric accumulators are cumulative across the match except recent point-win rate (last 6); adaptive curves are linear between spec endpoints and reviewed for feel in TASK-012.

### TASK-010 — Match UX & Flow (`B-07`, `B-11`–`B-14`)

- `src/persistence/storage.ts` — versioned (`STORAGE_VERSION = 1`) local persistence with schema validation/clamping and try/catch fallbacks. Keys `ultimate-pingpong.settings` (`masterVolume`, `sfxVolume`, `reducedMotion`, `timingFlash`, `quality`) and `ultimate-pingpong.records` (`winStreak`, `bestStreak`, `matchesPlayed`, `wins`). Defaults come from `AUDIO.defaults`; corrupt JSON, unknown versions, invalid fields, and throwing storage fall back safely.
- `src/app/store.ts` — adds `reducedMotion`, `timingFlash`, `quality` (`'auto' | 'low' | 'high'`), local records (`winStreak`, `bestStreak`, `matchesPlayed`, `wins`, `newBestStreak`), match stats (`perfectCounters`, `smashes`), `createHydratedUiState()`, settings setters that persist via `saveSettings`, and `recordMatchResult(result)` (win increments streak, loss resets `winStreak`, updates `bestStreak`/`matchesPlayed`/`wins`, sets `newBestStreak` only for a new best win, persists records). `startMatch`/`returnToMenu` preserve settings and records while resetting per-match values.
- `src/app/matchStats.ts` — pure `createMatchStats`/`recordPlayerHit` accumulating player `PERFECT_COUNTER` and `SMASH` tiers; `MatchSimulation` increments stats on `hit` events, includes them in snapshots, and calls `recordMatchResult` once on `matchEnd`.
- `src/app/useReducedMotion.ts` — `useEffectiveReducedMotion()` combines OS `prefers-reduced-motion` with the persisted `reducedMotion` setting; used by `CameraRig`, `Effects`, and `App` (adds `app-shell--reduced-motion`).
- `src/app/TimingFlash.tsx` — hides the golden cue when the `timingFlash` setting is off or when not in `match`.
- `src/app/App.tsx` — Canvas DPR `[1, 1]` for `quality: low` (else `[1, 2]`); `Effects` uses `multisampling 0` for `low` (else 4).
- `src/ui/SettingsPanel.tsx` — shared settings section (Master/SFX sliders with percent readouts, Reduced Motion + Timing Flash checkboxes, Quality select); modal variant used by the main menu.
- `src/ui/PausePanel.tsx` (`B-11`) — full pause overlay: Resume, Restart Match, inline SettingsPanel, Quit to Menu.
- `src/ui/MatchResult.tsx` (`B-13`) — victory/rival-win heading, final score, `Perfect Counters N · Smashes N`, `Longest Rally N · Final AI Level P%`, `NEW BEST STREAK: N` / `BEST STREAK: N`, Rematch and Main Menu buttons.
- `src/ui/MainMenu.tsx` (`B-12`) — adds Settings modal (Escape/Close) and local records (`Best Streak`, `Wins x / y`); keeps title/Start Match/How to Play and no eyebrow/tagline/debug copy.
- `src/ui/MatchOverlay.tsx` (`B-07`) — renders `PausePanel`/`MatchResult`, adds ready-phase serve hint (`YOUR SERVE`/`RIVAL SERVE` · `AUTO-SERVE`), and keeps the footer hint/actions.
- `src/ui/ControlsHint.tsx` (`B-14`) — adds Serve guidance and notes focus-loss auto-pause.
- `src/app/MatchInput.tsx` — window `blur` and `document.visibilitychange` (hidden) release a held Smash and toggle pause while in a running match (deferred during impact; skipped when paused/matchEnd/menu).
- `src/index.css` — menu records, serve hint, settings panel/toggles/select, pause panel, result stats/streak styles, and `.app-shell--reduced-motion` CSS motion override.
- Tests added/updated: `src/persistence/storage.test.ts` (4 — defaults, roundtrip/clamping, corrupt/wrong-version/invalid fallback, throwing storage), `src/ui/MainMenu.test.tsx` (3 — records + settings modal, Escape close, how-to-play with serve), `MatchOverlay.test.tsx` expanded to 8 (volume sliders, hidden when unpaused, settings toggles/quality, pause actions, serve hint, result stats + new best streak, loss display, rematch/menu), `store.test.ts` expanded to 9 (+settings persistence/rehydration, +streak/record/stat tracking), `src/app/matchStats.test.ts` (2). Project total: **205 tests across 27 files**.
- Browser smoke passed on a fresh dev server (`--bypass-lock --port 5175`, stopped afterward): main menu shows records + Settings; settings toggles persisted `{"version":1,"masterVolume":0.8,"sfxVolume":0.9,"reducedMotion":true,"timingFlash":false,"quality":"low"}` with `app-shell--reduced-motion`; How to Play opened; Start Match rendered HUD/AI meter/serve hint; `window.blur` auto-opened the pause panel with persisted settings; Resume, Restart Match, and Quit to Menu flows worked; no runtime errors captured. The match-result screen is covered by component/store tests.
- Notes: Quality currently maps to DPR/multisampling only — adaptive DPR/quality presets remain `TASK-013`; the Timing Flash label replaces legacy "Timing Ring" copy; best streak = consecutive match wins; no runtime network requests.

### TASK-011 — Readability & Onboarding (`B-07`, `B-08`, `B-14`)

- `src/app/MatchSimulation.tsx` — tracks `lastPhaseRef` and calls `syncMatchUi` whenever the engine phase changes (the `point -> ready` transition emits no engine event), so the HUD learns about every `ready` phase and shows the serve cue before each serve. Also feeds every drained event into `onboardingRef` via `recordOnboardingEvent` and includes `onboarding` in HUD snapshots; resets state on a new match.
- `src/app/onboarding.ts` (new, pure) — `OnboardingState` (`playerReturns`, `markerHits`, `smashes`), `createOnboardingState`, `recordOnboardingEvent` (valid player hits only; `aimPrecision > 0` counts a marker hit, `tier === 'SMASH'` counts a Smash; non-hit/rival/MISS events return the same state), `COACH_HINTS`, `ONBOARDING_MAX_POINTS = 3`, and `getCoachHint(state, { phase, playerScore, rivalScore })`: only during `rally`, retires after 3 total points, and walks `timing` (no valid return yet) → `marker` (no marker hit yet) → `smash` (no Smash yet) → `null`.
- `src/app/store.ts` — `MatchUiSnapshot`/`UiState` add `onboarding: OnboardingState`; `createInitialUiState` seeds it empty, so `startMatch`/`returnToMenu` reset progress automatically.
- `src/ui/ReadyCue.tsx` (new, `B-14`) — renders during `ready` when not paused and no winner: `READY` eyebrow, `YOUR SERVE · AUTO-SERVE` / `RIVAL SERVE · AUTO-SERVE`, `role="status"` + aria-label, and a gold sweep bar keyed per match/score/server with `RULES.readyDurationMs` (800 ms) animation duration; hidden while paused/ended.
- `src/ui/CoachHint.tsx` (new, `B-14`) — subscribes to `onboarding` + score/phase and renders the current `getCoachHint` as a non-blocking `role="status"` strip with a colored label chip; hidden while paused, during impact, or outside rally.
- `src/render/AimReticle.tsx` (`B-08`) — alignment reads by shape + scale + color: stronger/wider ink backing, ink-backed ticks, reticle scales 1.09×, and an outer ink-backed gold lock ring appears (pulsing opacity) while aligned; cyan otherwise.
- `src/app/TimingFlash.tsx` (`B-08`) — ink backing bars (renderOrder 29, opacity up to 0.6) sized behind the glow/core bars increase contrast over sky/grass; pre-ramp intensity 0.46 and length factor 0.62; timing windows unchanged.
- `src/render/PreferredAimMarker.tsx` (`B-08`) — wider ink diamond backing (opacity 0.68) and an ink-backed core for contrast; gold ring/core baseline opacity slightly raised.
- `src/ui/ScoreHud.tsx` (`B-07`) — visually hidden `aria-live="polite"` score summary ("Score: you X, rival Y. Rally N. Your/Rival serve."), `role="img"` pips, visible score/meta `aria-hidden` to avoid duplicate reading.
- `src/ui/MatchOverlay.tsx` — mounts `ReadyCue` and `CoachHint` (replacing the inline serve hint) and adds a visually hidden match-instructions paragraph.
- `src/ui/PausePanel.tsx` / `MatchResult.tsx` / `ControlsHint.tsx` / `SettingsPanel.tsx` — primary action (`Resume`/`Rematch`) or modal Close button receives `autoFocus`; How to Play note mentions the first-rally coach strip.
- `src/index.css` — `.sr-only`; brighter `--muted` (`#b8bdd6`); larger HUD/meter/controls/settings/result copy; READY cue + sweep + coach-hint styles; `:focus-visible` outlines for buttons/sliders/checkboxes/selects; larger Close target/checkbox/select/range hit areas; `.modal-backdrop` z-index 5 above the callout; `@media (prefers-contrast: more)` overrides; Reduced Motion (OS and `.app-shell--reduced-motion`) freezes the ready sweep and callout animation.
- Tests added/updated: new `src/app/onboarding.test.ts` (4 — empty state, event filtering/accumulation/purity, hint progression/retirement, phase/point gating); `MatchOverlay.test.tsx` +3 (ready cue structure/aria/sweep duration, coach hint progression, hint hiding during impact/pause/non-rally); `store.test.ts` +1 (onboarding reset on match/menu + snapshot field); `ScoreHud.test.tsx` +1 (live region + aria-hidden score). Project total: **214 tests across 28 files**.
- Browser smoke passed on a fresh dev server (`--bypass-lock --port 5176`): menu → Start Match showed READY cue (`YOUR SERVE · AUTO-SERVE`, aria-label `Ready. Your serve. Auto-serve.`, 800 ms sweep); serve launch hid READY and showed the `TIMING` coach hint; aligned gold reticle with outer lock ring and gold diamond captured; Escape opened the PAUSED dialog with focus on `Resume` and hid the ready cue; Resume restored it; no runtime or console errors captured. In-app browser rAF was heavily throttled/idle in this host (known from TASK-010), so deeper round progression is covered by component/store/onboarding tests.
- Notes: onboarding hints are presentation-only and never touch simulation/physics/timing windows; the hint strip retires per demonstrated skill or after 3 total points; Reduced Motion keeps the ready cue visible (static full bar); no third-party assets added.

### TASK-011B — Playtest Feedback: Configurable Reticle & Coach Hints Toggle (Master-assigned)

- `src/persistence/storage.ts` — `PersistedSettings` adds `reticleStyle: 'minimal' | 'bold'` (default `minimal`), `reticleSize` (clamped `RETICLE_SIZE_MIN` 0.6 – `RETICLE_SIZE_MAX` 1.6, default 1), and `coachHints` (default `true`); `sanitizeSettings` validates the style enum, clamps size, and tolerates old stored settings missing the new fields (same `version: 1` schema; missing/invalid values fall back to defaults).
- `src/app/store.ts` — `UiState` adds `reticleStyle`, `reticleSize`, `coachHints` with `setReticleStyle`, `setReticleSize` (clamps/NaN-safe), and `toggleCoachHints`; hydrated at startup, persisted on change, and preserved across `startMatch`/`returnToMenu` via `pickSettings`.
- `src/render/AimReticle.tsx` (`B-08`) — subscribes to `reticleStyle`/`reticleSize`; `RETICLE_SPECS` defines `minimal` (default, restored pre-TASK-011 clean ring/ticks/no lock ring, alignment gold + 1.06× scale) and `bold` (TASK-011 ink backing/ticks + outer pulsing gold lock ring, 1.09× scale); per-frame group scale multiplies pulse × align scale × reticle size; style switches remount the reticle geometry keyed by style.
- `src/ui/SettingsPanel.tsx` (`B-11`) — adds a Reticle Size slider (60%–160%, 5% steps, shows `%`), a Reticle Style select (`Minimal` default / `Bold`), and a Coach Hints checkbox; shared by the pause panel and menu settings modal.
- `src/ui/CoachHint.tsx` (`B-14`) — returns `null` while `coachHints` is false; onboarding progress still accumulates underneath so re-enabling later reflects learned skills.
- `src/ui/ControlsHint.tsx` — How to Play note mentions hiding coach hints and configuring reticle style/size in Settings.
- Tests added/updated: `storage.test.ts` round-trip/sanitization for the new fields; `store.test.ts` persistence across match/menu/rehydration plus reticle defaults/clamping; `MatchOverlay.test.tsx` settings controls + coach hint hidden when disabled. Project total: **216 tests across 28 files**.
- Browser smoke passed on a fresh dev server (`--bypass-lock --port 5177`, stopped afterward): menu → Settings modal showed Reticle Size (100%), Reticle Style (Minimal), Coach Hints (checked); changing to Bold / 125% / off persisted to `localStorage` and rehydrated after reload; Start Match rendered the READY cue and clean minimal reticle with no Vite error overlay or runtime errors.
- Notes: presentation/settings only; reticle size/style never affects aim hit-testing, marker alignment, or simulation; no changes to `src/game/`. Settings schema stays `version: 1` for backward compatibility with existing local settings.

### TASK-012 — Feel Tuning & Polish Pass

- `src/game/tuning.ts` — finalized feel pass: retained spec-pinned timing windows (`perfect 50 ms`, `good 130 ms`, `valid 230 ms`), swing lead (250 ms), racket hitbox/counter-steer, and impact-tier timelines unchanged; narrowed EARLY/LATE seeded error maxima (`errorMaxX 0.22 → 0.20`, `errorMaxDepth 0.30 → 0.27`); shortened racket follow-through settle (`followThroughTicks 14 → 10`); camera retune (`pointOrbit.resultAngularSpeed 0.18 → 0.15`, `perfectPunch` 0.15/0.13/fov 37.8, smoothing `cutReturn 0.08`, `punchAttack 0.022`, `punchReturn 0.10`, `orbitActive 0.045`, `orbitReturn 0.14`, `defaultReturn 0.11`, shake amplitudes `normal 0.012`, `perfectReturn 0.024`, `rivalSmash 0.04`, `smash 0.06`, `perfectCounter 0.082`); added `AUDIO.hitThump` per-tier thump mix (`NORMAL 0.24`, `PERFECT_RETURN 0.3`, `SMASH 0.4`, `PERFECT_COUNTER 0.44`, `RIVAL_SMASH 0.36`).
- `src/render/impactStyle.ts` — FX density polish for readability: `NORMAL` and `SHANK_STYLE` fire 0 speed lines (`NORMAL` flash 0.12, shank 4 shards / flash 0.12), `PERFECT_RETURN` 8 shards / 5 lines, `SMASH` 16 / 8 (scale 1.05, flash 0.85), `RIVAL_SMASH` 9 / 4 (flash 0.55), `PERFECT_COUNTER` 20 / 11 (scale 1.18) — all within the existing 24/12 pools.
- `src/audio/synth.ts` + `src/audio/AudioManager.ts` — added deterministic `paddleThump` recipe (0.11 s low sine thud + knock noise, peak 0.7) and layered it under every valid hit before the signature tier sound (side pan, 0.92× rate on SMASH/PERFECT_COUNTER); shanks still play only `shank`.
- `src/index.css` + `src/ui/ScoreHud.tsx` + `src/ui/CoachHint.tsx` — CSS-only UI motion: menu card rise-in (`ui-rise`), modal backdrop fade (`ui-fade`) + panel pop (`ui-pop`) for pause/result/how-to-play/settings, READY cue and coach-hint slide-in (`ui-rise-sm`, coach hint keyed by hint id so each new hint replays), score digits split into keyed `.score-hud__value` spans with `score-pop`, filled pips `pip-pop`, AI meter bar color transition, and button press scale. All motion is disabled by OS `prefers-reduced-motion` and `.app-shell--reduced-motion`.
- Tests added/updated: `AudioManager.test.ts` (+1 thump-layer test, updated valid-hit play counts to account for the extra layer), `impactStyle.test.ts` (+1 density/clean-burst test), `ScoreHud.test.tsx` (keyed score-value structure assertion). Project total: **218 tests across 28 files**.
- Notes: presentation/feel only; no physics outcome rules, AI behaviour, timing grades, or spec-pinned impact durations changed; adaptive AI curves were reviewed and intentionally left as-is; camera-scenery occlusion checks remain in `TASK-013`; no third-party assets added.

### DOCS-001 — Graphics Roadmap & External Asset Policy (Master-assigned)

- `ROADMAP.md` — Phase 2 adds `TASK-018` (surface textures), `TASK-019` (wind & ambient motion), and `TASK-020` (god rays & post FX); backlog notes the asset policy.
- `AGENTS.md` — external asset policy added (`External assets (Master policy, 2026-12-20)`) and rendering rule updated: free, openly licensed third-party assets allowed when minimal and logged in `docs/ASSETS.md`, never paid, bundled locally, no runtime network calls; graphics upgrades are render-only with quality tiers and Reduced Motion support.
- `docs/ASSETS.md` (new) — asset policy + registry table for third-party assets (name, type, source URL, license, author, usage, notes); currently no third-party assets are bundled.
- `docs/SPEC_AND_LAYOUT.md` — Locked Decisions `Assets` row, Asset Strategy (`MVP assets`, `External asset policy`, `Graphics upgrade plan`), GPU-cost risk mitigation, and roadmap range updated to TASK-020.
- Notes: documentation/policy only; no runtime code changed; no third-party assets have been pulled yet.

### Planned — Graphics & Atmosphere (`TASK-018`–`TASK-020`)

- `TASK-018` surface textures — cached procedural (or free CC0 bundled, license-logged) textures for table felt weave, grass speckle/patches, wood/rubber, and ball/racket sheen; UV tiling and contrast protection around ball/racket/marker; quality tiers.
- `TASK-019` wind & ambient motion — `wind.ts`: instanced grass/foliage vertex-shader sway, drifting leaves/dust motes, subtle net/flag flutter; render-only, zero per-frame allocations, disabled/reduced under Reduced Motion.
- `TASK-020` god rays & post FX — `GodRays.tsx` additive mesh sun-shaft cards with scrolling noise (optional screen-space god-ray pass) and `PostFX.tsx` subtle grading/vignette/chromatic aberration/impact radial blur inside the existing `EffectComposer`, compatible with selective bloom and the impact-frame pass, half-res/tiered cost.
- All three stay outside `src/game/` and respect `docs/ASSETS.md` (free only, never paid, license-logged, bundled locally, no runtime network calls).

## System Shape

- **Deterministic core:** Pure TypeScript `MatchEngine` stepped at 120 Hz by `FixedStepAccumulator`. It owns all simulation state, consumes no wall clock, uses a seeded PRNG (`rngState`), and queues typed `GameEvent`s drained via `drainEvents()`. No React, Three.js, or DOM imports in `src/game/`.
- **Match loop (`TASK-002`):** `ready` counts down, auto-serves, then `rally` runs swept ball/table/net/strike-zone physics and rulings. Points enter `point` for a short pause, then either the next `ready` or `matchEnd`.
- **Racket & hit model (`TASK-003`, revised `TASK-005A`, `TASK-008A`, tuned `TASK-012`):** `PlayerHitController` runs once per fixed tick after `engine.step()`. It owns the player `RacketState`, queues `PlayerCommand`s by tick, predicts intercept/contact/`idealSwingTick`, steers the racket to intercept shifted opposite aim, enforces one attempt per ball, and resolves contact at `contactTick`: valid timing + hitbox reach → `applyHit`; bad/no timing + hitbox reach → `applyMishit`; hitbox miss → ball passes untouched. When no ball is incoming the idle racket target keeps the same counter-steer mapping (`-aim.x × aimCounterSteer`) so it follows the cursor; landing the reticle on the small gold preferred diamond (which relocates deterministically to a random rival-half spot each player turn via `getPreferredMarkerTarget(seed, turn)`) stamps `aimPrecision` (`isAimAligned`/`getPreferredAimPrecision` relative to the current marker) onto the hit. `solveShot`/`solveMishit`/`resolveImpactTier` own shot arcs, seeded timing error (narrowed EARLY/LATE maxima in `TASK-012`), mistimed deflections, tier mapping, and the 10-tick racket follow-through settle.
- **Session orchestration & rival AI (`TASK-004`, updated `TASK-005A`/`TASK-008A`/`TASK-008B`/`TASK-009`):** `MatchSession` owns engine + player controller + `AiController` + `AdaptiveDifficultyTracker` + accumulator. `advance(frameDeltaMs)` steps all actors deterministically and returns ordered events; drained events feed the adaptive tracker, and a point update remaps the rival profile (`createAdaptiveAiProfile(D)`) only at point end. `AiController` uses reaction delay, noisy perceived-intercept targeting (seeded `predictionNoise`) with true-intercept hitbox checks, `maxSpeed`-capped racket movement, corner/deep aim bias (`cornerAggression`), seeded miss/weak/perfect/smash plans timed against `idealSwingTick`, and hitbox-checked contact (valid hits via `applyHit`, miss plans shank via `applyMishit` when in reach). `getEffectiveAiMissChance(profile.missChance, ball.aimPrecision)` adds a graded absolute 5–10% miss chance when the player's last hit was on the preferred marker. A planned Smash exposes `smashTelegraph`/`smashTelegraphProgress` during windup for the red rival racket aura. Explicit `aiSkill` keeps a fixed non-adaptive baseline profile; adaptive D starts at 0.45, is clamped 0.15–0.95, and is shown on `B-10`.
- **Input adapter & debug loop (`TASK-004`–`TASK-011`):** `MatchInput` converts canvas mouse rays through the current Three.js camera into `raycastAimTarget` (skipped while impact cutaways/non-rally phases move the camera) and stamps swing/smash commands with `session.nextTick` (commands queued during hit-stop are buffered by tick stamp). Window `blur` or a hidden tab releases a held Smash and auto-pauses (deferred during impact). `MatchSimulation` drives `director.update` then `session.advance` in R3F `useFrame`, holding the simulation during freeze/burst, applying 0.25× delta during Perfect Counter slomo, forwarding engine events to the AudioManager and `onboarding.ts`, syncing HUD snapshots on serve/hit/point/matchEnd events **and engine phase transitions** (so the READY cue appears before every serve), accumulating player match stats via `matchStats.ts`, and recording completed matches once on `matchEnd`. `CameraRig` applies the `CameraDirector` shot pose and safe-rect blend before scene/FX frames; `MatchScene` renders the toon arena/actors plus `ImpactLayer` burst pools; `TimingFlash` renders the ink-backed golden ball flare (hidden during active impact, pause, non-match screen, or when Timing Flash is off); `Effects` applies selective bloom + the `ImpactFrameEffect` monochrome/burst pass, respects the effective Reduced Motion hook and `quality` multisampling; `AudioDomSync` + `AudioController` unlock audio, play UI clicks, sync volumes/pause, and feed impact/charge cues; `SettingsPanel`/`PausePanel`/`MatchResult`/`MainMenu` implement the full UX and persist settings/records via `src/persistence/storage.ts`. `window.__ultimatePingpong` (`{ session, director, cameraDirector, audio }`) exists only in DEV builds.
- **Presentation (current / planned):** dynamic camera (`SIDE_ISO`, `IMPACT_CLOSE` cutaways, uncut punches, `POINT_ORBIT`, `MENU_SHOWCASE`, safe-rect blend, capped shake, Reduced Motion; shot smoothing/framing tuned `TASK-012`), toon grassland arena/table/net, handleless rackets facing the ball with Smash pull-back, idle player racket counter-steering with the cursor, small gold preferred-aim diamond marker (relocates randomly each turn with hop/spin/ripple animation) + cyan/gold reticle alignment cue (default `minimal` clean ring; optional `bold` style with outer gold lock ring and ink-backed ticks; player-configurable style and size — precision rewards 5–10% rival miss chance), red rival Smash windup aura, white ball, ink-backed golden timing flash + bloom, Impact Director real-ms timeline with monochrome freeze, color burst flash, pooled shards/shockwave/speed lines (tiered density tuned `TASK-012`), tier callouts, dimmed HUD during impact, deferred pause, synthesized Web Audio SFX with limiter/ducking/pause/volume buses plus `paddleThump` body layer under valid hits (`TASK-012`), CSS UI motion for menu/modals/ready cue/coach hint/score/pips/buttons (`TASK-012`), live adaptive AI intensity meter (`B-10`), full main menu with Settings + local best-streak records (`B-12`), pause/settings panel (`B-11`: volume, reticle size/style, Coach Hints, Reduced Motion, Timing Flash, Quality), match result with stats and new/best streak (`B-13`), READY/serve cue before every serve + first-rally coach hints + How to Play (`B-14`), SR live score summary and modal focus/contrast/reduced-motion accessibility pass (`TASK-011`), focus-loss auto-pause, and persisted settings/records (`src/persistence/storage.ts`).
- **State split:** `MatchSession` owns simulation state and racket states; `AdaptiveDifficultyTracker` owns performance metrics and the difficulty scalar (updated only at point end, remapped into the rival profile); `ImpactDirector` owns presentation timeline state (not simulation); `CameraDirector` owns camera shot/smoothing/shake state (not simulation); `AudioManager` owns Web Audio graph/voices/charge/duck state; `onboarding.ts` computes first-rally hint progress from engine hit events; Zustand holds only the event-driven UI snapshot (`phase`, scores, rally, server, AI intensity, winner, paused, impactActive/impactTier, pauseRequested, callout, match stats `perfectCounters`/`smashes`, `onboarding`, settings `masterVolume`/`sfxVolume`/`reducedMotion`/`timingFlash`/`quality`/`reticleStyle`/`reticleSize`/`coachHints`, local records `winStreak`/`bestStreak`/`matchesPlayed`/`wins`/`newBestStreak`, screen); R3F components read the session/directors/audio manager directly in `useFrame` and never cause per-frame React state updates.
- **Persistence (`TASK-010`, extended `TASK-011B`):** `src/persistence/storage.ts` stores versioned (`version: 1`) settings and records in `localStorage` with validation/clamping and safe fallbacks (settings include volumes, Reduced Motion, Timing Flash, Quality, reticle style/size, Coach Hints; older records missing new fields load defaults); the store hydrates at startup, setters persist settings, and `recordMatchResult` persists records. No network calls.
- **Audio (`TASK-008`, layering `TASK-012`):** everything is synthesized locally (`src/audio/synth.ts` recipes rendered into cached AudioBuffers); no fetched audio or network. Graph: master headroom → limiter compressor → destination; SFX/UI/music buses; pooled voices; every valid hit layers `paddleThump` beneath its signature sound; freeze ducks SFX/music and burst plays the tier boom/shatter layer; pause suspends the context; volumes come from the store.
- **Timing (`TASK-006`, reviewed `TASK-012`):** `ImpactDirector` timeline in real ms: freeze (monochrome, sim paused) -> burst (color + accent flash + FX, sim paused) -> slomo (PERFECT_COUNTER only, 140 ms at 0.25×) -> idle; total hit-stop = `hitStopMs`; all durations and callouts live in `IMPACT` (`src/game/tuning.ts`) and were retained unchanged in `TASK-012`. Pause toggles during an active impact are deferred until `endImpact`.
- **Graphics & atmosphere (`TASK-018`–`TASK-020`, planned):** render-only layer for procedural/free-CC0 surface textures, vertex-shader wind and ambient particles, mesh god rays, and subtle post polish; assets free/never paid and logged in `docs/ASSETS.md`; quality tiers + Reduced Motion toggles; never mutates simulation and preserves selective bloom/impact-frame behavior.

Full diagrams and data types: see `docs/SPEC_AND_LAYOUT.md` §2–§3.

## Planned Folder Map

```text
src/
  game/         pure TS: types, tuning, engine, physics, rules, racket, shot, prediction, timing, aim, playerController, ai, adaptiveAi, matchSession, loop, rng
  app/          App, Effects, TimingFlash, MatchSimulation, MatchScene, MatchInput, matchStats, onboarding, AudioController, debugBridge, store, timeController, useReducedMotion
  render/       Arena, Ball, PlayerRacket, RivalRacket, AimReticle, PreferredAimMarker, toon, racketPose, ImpactLayer, impactFrameEffect, impactStyle, CameraRig, cameraDirector, (textures, wind, GodRays, PostFX TASK-018–TASK-020)
  ui/           ScoreHud, AiIntensityMeter, MainMenu, MatchOverlay, ControlsHint, ImpactCallout, SettingsPanel, PausePanel, MatchResult, ReadyCue, CoachHint
  audio/        AudioManager, synth
  assets/       (bundled third-party textures/fonts logged in docs/ASSETS.md, TASK-018+)
  persistence/  storage (versioned settings + records)
docs/           SPEC_AND_LAYOUT, ARCHITECTURE, CHANGELOG, ASSETS, plans/, modules/
locks/          local-only ACTIVE.lock (.gitkeep committed)
```

## Block ID Registry

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Grassland arena, green table, white lines, white net, lights, sky, hills | `src/render/Arena.tsx` |
| `B-02` | 3D | White toon ball, trail, shadow, ink outline | `src/render/Ball.tsx` |
| `B-03` | 3D | Handleless player racket (cyan/cream octagon), face toward rival, Smash pull-back + lunge; idle counter-steer tracking | `src/render/PlayerRacket.tsx`, `racketPose.ts`; `PlayerHitController`/`racket.ts` (`setRacketIdleTarget`) |
| `B-04` | 3D | Handleless rival racket (vermilion/indigo hexagon), face toward player; red Smash windup aura telegraph | `src/render/RivalRacket.tsx`, `racketPose.ts`; `AiController.smashTelegraph` |
| `B-05` | 3D | Camera rig and shot director: `SIDE_ISO`, `MENU_SHOWCASE`, `POINT_ORBIT`, `PERFECT_PUNCH`/`RIVAL_PUNCH`, `IMPACT_CLOSE`, ball-safe blend, capped shake, Reduced Motion | `src/render/CameraRig.tsx`, `src/render/cameraDirector.ts`; tuning in `src/game/tuning.ts` (`CAMERA`) |
| `B-06` | 3D/Post | Impact FX, monochrome frame, shatter pools, shockwave, speed lines, color burst | `src/render/ImpactLayer.tsx`, `impactFrameEffect.ts`, `impactStyle.ts`; timeline in `src/app/timeController.ts`; composer in `src/app/Effects.tsx` |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator, polite SR live score summary; dims while impact active | `src/ui/ScoreHud.tsx`, `MatchOverlay.tsx` |
| `B-08` | 3D/DOM | Aim reticle on rival half (cyan, turns gold + outer lock ring + scale-up when on the marker; ink backing/ticks) + small gold preferred diamond prize that relocates randomly each turn with hop/spin/ripple animation (5–10% rival miss bonus; ink-backed) + ink-backed golden timing flash from ball (hidden during impact/pause); shank uses muted ink burst | `src/render/AimReticle.tsx`, `PreferredAimMarker.tsx`; `src/app/TimingFlash.tsx`; bloom + impact pass in `src/app/Effects.tsx`; model in `src/game/aim.ts` (`getPreferredMarkerTarget`, `isAimAligned`, `getPreferredAimPrecision`), `playerController.ts`, `ai.ts` (`getEffectiveAiMissChance`), `AIM`/`AI` tuning |
| `B-09` | DOM HUD | Impact callout banner ("PERFECT!", "SMASH!", "PERFECT COUNTER!", "RIVAL SMASH!") | `src/ui/ImpactCallout.tsx` |
| `B-10` | DOM HUD | AI intensity meter (live adaptive difficulty scalar D, starts 45%, clamped 15–95%; final AI level on result overlay) | `src/ui/AiIntensityMeter.tsx`, `MatchOverlay.tsx`; `src/game/adaptiveAi.ts`, `matchSession.ts`, `store.ts` |
| `B-11` | DOM Overlay | Pause and settings panel (Resume, Restart Match, Settings, Quit to Menu) | `src/ui/PausePanel.tsx`, `src/ui/SettingsPanel.tsx` (shared with the menu); settings persisted in `src/persistence/storage.ts` |
| `B-12` | DOM Screen | Main menu (title + Start Match + How to Play + Settings + local best-streak records; no eyebrow/tagline/debug note) | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result (score, Perfect Counters/Smashes, Longest Rally, Final AI Level, new/best streak, Rematch/Main Menu) | `src/ui/MatchResult.tsx`; stats in `src/app/matchStats.ts`, `MatchSimulation.tsx`, `store.ts` |
| `B-14` | DOM Overlay | READY/serve cue (every ready phase), first-rally coach hint strip, controls hint, how-to-play, SR match instructions | `src/ui/ReadyCue.tsx`, `src/ui/CoachHint.tsx`, `src/ui/ControlsHint.tsx`, `src/ui/MatchOverlay.tsx`; hints in `src/app/onboarding.ts` |

## Architectural Invariants

1. Presentation never writes to simulation state directly; it sends commands through the input adapter or engine command API.
2. Impact presentation is driven by typed hit events and cannot change rally outcomes.
3. The simulation is deterministic for a given seed, command stream, and fixed-step count.
4. The ball must stay inside the camera safe rectangle; cuts are masked by impact frames or point/match transitions.
5. No secrets, no backend, and no runtime network dependencies in the MVP; any third-party assets are free (never paid), license-logged in `docs/ASSETS.md`, and bundled locally.
