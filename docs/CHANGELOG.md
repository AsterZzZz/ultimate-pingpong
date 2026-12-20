# Changelog

All notable changes to Ultimate Pingpong are recorded here. Entries are newest first.
Format: `YYYY-MM-DD — TASK-xxx — <summary>. Verification: <checks>.`

## Unreleased

- 2026-12-20 — TASK-005B — Racket facing, Smash pull-back, and golden timing flash with bloom (Master-assigned).
  - Changes: player/rival racket blades now face the ball/opponent (player −Z, rival +Z) with a 0.25 rad yaw toward the side camera; Smash charge shows as a visible racket pull-back (0.48 max) + lift/tilt instead of a ring, with a forward lunge on strike and `smashChargeMs` retained through windup; `TimingRing.tsx` removed and replaced by `TimingFlash.tsx` (camera-facing vertical + horizontal HDR gold bars from the ball with 0.18 centre gap, 14-tick pre-ramp, flash at `idealSwingTick`, fade by −18 ticks) + `Effects.tsx` (`EffectComposer` + selective `Bloom`, new `@react-three/postprocessing` / `postprocessing` deps); camera `[-5.1, 3.25, 0.35]`; `timingRingVisible` renamed to `timingCueVisible`; ControlsHint updated.
  - Verification: `lint`, `typecheck`, `test` (**113 passed across 16 files; +1 smash-charge retention test**), `build`, browser checks (racket facing on menu, golden flare + bloom captured at `ticksLeft = 1` with ball visible through gap, Shift held to 500 ms showed racket pull-back and no ring; no Vite error overlay).
  - Notes: bloom adds a full-screen postprocess pass; performance/quality presets are deferred to TASK-013.
- 2026-12-20 — TASK-005 — Built the grassland toon scene and hero props.
  - Changes: new `src/render/` modules — `toon.ts` (4-step ramp + ink/paper palette), `Arena.tsx` (grassland field with instanced tufts/flowers, hills, clouds, sky; green table with white border/center lines and white net/posts/tape; legs/shadow/lighting), `Ball.tsx` (white toon ball + ink outline + speed trail + table shadow), `PlayerRacket.tsx` / `RivalRacket.tsx` (handleless floating geometric heads facing camera, cyan octagon vs vermilion hexagon, gold cores, ink outlines), `racketPose.ts`, `AimReticle.tsx`; `MatchScene.tsx` now composes these; camera reframed to `[-5.0, 3.25, 1.35]` / lookAt `[0, 0.3, 0]`; `TimingRing.tsx` ink backing rings; lighter scene vignette.
  - Verification: `lint`, `typecheck`, `test` (**112 passed across 16 files**), `build`, browser visual check (menu screenshot + live match screenshot with timing ring, reticle, handleless rackets, green/white table, white net, grassland; no Vite error overlay).
  - Notes: visual task, no new unit tests; net strips/scenery are individual meshes and draw-call/pooling optimization is deferred to TASK-013.
- 2026-12-20 — TASK-005A — Playtest feel fixes from Master's feedback.
  - Changes: racket target now counter-steers opposite the aim reticle (`RACKET.aimCounterSteer = 0.62`); physical racket hitbox (`RACKET.contactRadius = 0.40`) resolved at `contactTick`; new `applyMishit` + `solveMishit` make mistimed/no-timing contact shank into the net or own half instead of ghosting; swing timing now grades against `idealSwingTick = contactTick − 250 ms` so valid LATE presses still land before contact; new `src/app/TimingRing.tsx` strike-zone contracting ring + Smash charge ring; default camera moved to side-isometric; MainMenu copy stripped to title + buttons; ControlsHint updated.
  - Verification: `lint`, `typecheck`, `test` (**112 passed across 16 files; 9 new tests**), `build`, browser playtest (clean menu, side-isometric live view, timing ring visible and contracting, timed Space return via `idealSwingTick`, mouse-raycast aim at `x = 0.72` steered racket target opposite by `-0.446`; no Vite error overlay).
  - Notes: placeholder geometry still used; green table with white lines/net, grassland background, and handleless floating toon rackets arrive in TASK-005.
- 2026-12-20 — TASK-004 — Delivered baseline rival AI and the live debug loop.
  - Changes: `src/game/ai.ts` (`createAiProfile`, `AiController` reaction delay, intercept tracking, seeded miss/weak/perfect/smash plans, auto-positioned rival racket); `src/game/matchSession.ts` (pure engine + player + AI + accumulator orchestration); `src/app/MatchSimulation.tsx`, `MatchInput.tsx`, `MatchScene.tsx`, `debugBridge.ts`; `src/ui/MatchOverlay.tsx` live HUD plus provisional pause/result modals; store event-driven match snapshot, `matchId`, pause and AI intensity; `AI` tuning; live placeholder scene replaces `PlaceholderScene.tsx`.
  - Verification: `lint`, `typecheck`, `test` (**103 passed across 16 files; 15 new tests**), `build`, browser playtest (Start Match -> live serve/AI -> HUD scoring -> mouse aim reticle -> Esc pause/resume -> Rival Wins result -> Rematch reset -> timed Space return reaching a 4-hit rally; WebGL rendered, no Vite error overlay).
  - Notes: visuals are placeholder geometry; toon scene, impact frames, dynamic camera, audio, adaptive AI, and full UX follow in TASK-005–TASK-010. DEV-only `window.__ultimatePingpong.session` debug bridge is stripped from production.
- 2026-12-20 — TASK-003 — Implemented the racket and hit model.
  - Changes: `src/game/` intercept prediction (`prediction.ts`), bounded racket auto-position (`racket.ts`), tick-stamped input and timing orchestration (`playerController.ts`), timing grades (`timing.ts`), aim clamp and ray-plane raycast (`aim.ts`), arcade shot solver with seeded weak-timing error and net-clearance assists (`shot.ts`), `resolveImpactTier` in `rules.ts`, and `MatchEngine.applyHit` integration with `solveShot` and automatic tier resolution. `missLineZ` extended to 3.5; `RACKET` tuning added.
  - Verification: `lint`, `typecheck`, `test` (88 passed across 14 files; 46 new tests), `build`, purity check, browser runtime smoke (WebGL canvas rendered, no Vite error overlay).
  - Notes: DOM mouse/keyboard listeners and Three.js camera-ray wiring for the live loop arrive in TASK-004. Direct engine integration coverage for net/out/own-half/second-bounce paths remains in Backlog.
- 2026-12-20 — TASK-002 — Implemented the pure deterministic simulation core.
  - Changes: `src/game/` types, tuning, fixed 120 Hz accumulator, seeded Mulberry32 RNG, ballistic solver, swept ball/table/net/plane physics, rules/scoring, and `MatchEngine` with timed auto-serve, strike-zone events, queued typed events, deterministic seeds, and legal-return hook.
  - Verification: `lint`, `typecheck`, `test` (42 passed across 8 files; 39 new simulation tests), `build`, purity check, browser runtime smoke (WebGL canvas rendered, no Vite error overlay).
  - Notes: `applyHit()` is a simplified hook; timing windows, aim error, and impact-tier resolution follow in TASK-003. Net/out/own-half/second-bounce engine paths rely on pure rule/collision tests for now (logged in Backlog).
- 2026-12-20 — TASK-001 — Scaffolded the app shell and toolchain.
  - Changes: Vite 8 + React 19 + TypeScript 5.9 + R3F 9 + Zustand 5 + Vitest 5 + ESLint 10; placeholder R3F scene (`B-01`–`B-04`); menu shell (`B-12`), score HUD (`B-07`), AI intensity meter (`B-10`), controls/how-to-play (`B-14`); 3 unit tests.
  - Verification: `lint`, `typecheck`, `test` (3 passed), `build`, browser runtime smoke (menu -> how-to-play -> start match -> back to menu; WebGL canvas rendered; no Vite error overlay).
  - Notes: bundle-size warning deferred to TASK-013; no Git remote configured, so push was skipped.
- 2026-12-20 — Bootstrap — Initialized DocLock documentation (`AGENTS.md`, `ROADMAP.md`, `docs/`), directory structure, and Git repository.

## Entry Template

```md
- YYYY-MM-DD — TASK-xxx — <summary>.
  - Changes: <key files/modules>
  - Verification: lint, typecheck, test, build, runtime smoke
  - Notes: <deferred items or tech debt>
```
