# Ultimate Pingpong — Agent Operating Rules (DocLock Universal)

## Project Identity
- **Archetype:** Browser-based 3D arcade sports duel (single-player, real-time, score-chase).
- **Core Value:** Anime-impact ping pong — auto-positioned racket, player-owned timing and aim, cel-shaded geometry, hit-stop, monochrome impact frames, dynamic cameras, and crisp synthesized audio.
- **Stack:** React Three Fiber + Three.js + TypeScript + Vite + Zustand; custom fixed-step arcade physics; Web Audio; Vitest.
- **Source of truth:** `docs/SPEC_AND_LAYOUT.md` (spec, diagrams, Block IDs), `docs/ARCHITECTURE.md` (modules and status), `ROADMAP.md` (tasks).

## Permanent Core Rules

### 1. Communication & Project Standards
- Always address the user as **"Master"** and communicate clearly and concisely in English.
- **Single Source of Truth:** Any architecture, UI/layout, or spec change must be reflected in `docs/SPEC_AND_LAYOUT.md` and `docs/ARCHITECTURE.md`.
- **Block ID Traceability:** Annotate major UI/HUD/scene components in code with their Block ID (e.g. `// [B-07] Score HUD`). Registry lives in `docs/SPEC_AND_LAYOUT.md` and `docs/ARCHITECTURE.md`.
- **Domain standards:** Pure deterministic simulation at 120 Hz; presentation layers never mutate physics; UI updates are event-driven (no per-frame React state); impact freeze/hit-stop timelines use real milliseconds; procedural/local assets preferred, with free third-party assets allowed per the external asset policy; no runtime network calls; audio unlocks on user gesture; Reduced Motion is supported; `src/game/` must not import Three.js, React, or DOM APIs.
- **External assets (Master policy, 2026-12-20):** Free, openly licensed third-party models, textures, fonts, shaders, libraries, or other assets may be pulled from the internet only when they clearly improve quality and stay minimal. **Never pay for anything** — no paid assets, subscriptions, trials, or services. Log every third-party asset (name, source URL, license, author, purpose) in `docs/ASSETS.md`, bundle it locally in the repo, and keep builds/runtime free of network fetches/CDNs.

### 2. Continuity & Autonomous Loop
- **Start-of-Session Handshake:** Before touching code, report to Master:
  1. Lock status (`locks/ACTIVE.lock` is free, or which task holds it)
  2. Next target (`TASK-xxx` and branch name)
  3. Relevant files or Block IDs
- **Bounded Autonomous Execution:** When Master says "Continue per Roadmap" and the spec is unambiguous: create branch -> implement -> run verification/tests -> commit & push -> merge to `main` -> update docs -> release lock -> report summary.
- **Circuit Breaker:** If the same bug/test failure persists 3 consecutive times, or business/design ambiguity arises, stop immediately, summarize root cause and options, and ask Master.

### 3. Context & Token Hygiene
- Never read long logs or all of `docs/CHANGELOG.md`; inspect only the last 30 lines or search for what is needed.
- Navigate via `docs/ARCHITECTURE.md` and Block IDs before opening source files.
- After 1–2 major tasks or when context grows large, persist state to docs and recommend Master start a fresh session.

### 4. Task Lock, Git Workflow & Definition of Done
- `locks/ACTIVE.lock` is local-only and git-ignored. Before editing code, confirm it is free and create it with `task:`, `branch:`, `module:`, `started:`.
- **Branching:** 1 Task = 1 Branch (`feat/...`, `fix/...`, `refactor/...`, `chore/...`); Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`).
- **Definition of Done (all required):**
  1. `lint`, `typecheck`, `test`, and `build` pass.
  2. Runtime smoke check: app launches and runs without critical runtime or console errors.
  3. Update `ROADMAP.md`, `docs/ARCHITECTURE.md`, and `docs/CHANGELOG.md`.
  4. Commit + push, merge into `main`, delete the finished branch. (Skip push only if no remote exists; record that in the report.)
  5. Remove `locks/ACTIVE.lock`.

## Project Archetype Rules (3D Arcade Web Game)
- **Simulation:** Fixed 120 Hz accumulator, max 5 steps per frame, render interpolation, tick-stamped input. Timing windows: PERFECT ±50 ms, GOOD ±130 ms, EARLY/LATE ±230 ms.
- **Hit model:** `PlayerHitController` owns tick-stamped input, one swing attempt per incoming ball, bounded racket auto-position, timing grades, and smash charge; valid shots resolve through `MatchEngine.applyHit` (`solveShot` + `resolveImpactTier`), mistimed hits through `MatchEngine.applyMishit` (`solveMishit`). Keep DOM/camera wiring outside `src/game/`.
- **Hitbox & timing (TASK-005A / 008A / 008B):** grade against `idealSwingTick = contactTick − RULES.swingLeadTicks`; racket target = intercept shifted opposite aim by `RACKET.aimCounterSteer`; contact requires hitbox reach (`RACKET.contactRadius`). Bad/no timing with contact → shank (net/own half); out of reach → ball passes. When no ball is incoming the player racket idles with the same counter-steer (`target.x = −aim.x × aimCounterSteer`), so it always follows the cursor. The small gold preferred-aim diamond (`AIM`, `PreferredAimMarker.tsx`) relocates deterministically to a random spot on the rival half each player turn (`getPreferredMarkerTarget(seed, turn)`, spawn `x ±0.58` so the counter-steered racket still reaches the ball; animated with an eased hop/spin/scale pop and landing ripple); the reticle turns gold only while on the current marker. Player hits capture `aimPrecision` (`getPreferredAimPrecision(aim, preferredMarker)`: 1 dead-center → 0 at the marker edge) into `HitInput`/`HitEvent`/`BallState`, and `AiController` raises its miss chance by 5–10 absolute percentage points (`AI.preferredMissBonusMin/Max`, graded by precision) for the next return. Default camera is side-isometric.
- **Timing flash, facing & pull-back (TASK-005B):** the timing cue is a golden HDR vertical+horizontal flare from the ball at `idealSwingTick` (with selective bloom in `Effects.tsx`), not rings. Racket blades face the opponent (±Z) with slight camera yaw; Smash charge pulls the racket back and holds through windup; `smashChargeMs` clears only once the swing settles to idle.
- **Match rules:** First to 7 points, auto-serve alternating every 2 points, one bounce on receiver side before return.
- **Hit-stop (TASK-006):** `ImpactDirector` (`src/app/timeController.ts`) owns the real-ms timeline (`idle | freeze | burst | slomo`); `MatchSimulation` gates the session delta (0 during freeze/burst, `slomoScale` during slomo), render loop and FX continue, input stays buffered via tick-stamped commands, and pause toggles are deferred until the sequence ends.
- **Impact frames (TASK-006):** fullscreen postprocessing pass inside the existing `EffectComposer` applies posterized monochrome/duotone, ink edges, and radial speed lines during `freezeMs`, then restores color with an accent burst flash; simulation resumes at `hitStopMs`; Perfect Counter adds 140 ms slow-motion at 0.25×. Pooled 3D shatter/shockwave/speed-line FX fire on burst; tier callouts come from `IMPACT` via `B-09`; durations/callout text live in one tuning module.
- **Camera (TASK-007):** `CameraDirector` (`src/render/cameraDirector.ts`) owns shot selection/smoothing/shake from `CAMERA` tuning: `SIDE_ISO` default, `MENU_SHOWCASE` orbit, `POINT_ORBIT` after a point (continues behind the result screen), `PERFECT_PUNCH`/`RIVAL_PUNCH` uncut punch-ins, and `IMPACT_CLOSE` hard cut under the freeze for `SMASH`/`PERFECT_COUNTER`. `CameraRig.tsx` applies the pose and blends toward `SIDE_ISO` when the live ball nears the safe NDC rectangle; aim raycasts are ignored during impact cutaways/non-rally phases; Reduced Motion keeps `SIDE_ISO` and disables shake/cutaways/punches.
- **Rival AI:** `AiController` uses a profile mapped from the adaptive difficulty scalar `D` (`createAdaptiveAiProfile`, or fixed `createAiProfile(skill)` when a session passes explicit `aiSkill`): reaction delay, seeded miss/weak/perfect/smash planning, corner/deep aim bias from `cornerAggression`, perceived-intercept targeting with seeded `predictionNoise` (hitbox contact always checks the true intercept), `maxSpeed`-capped racket movement, and `engine.applyHit`; deterministic per seed. Effective miss chance uses `getEffectiveAiMissChance(profile.missChance, ball.aimPrecision)`: +5% to +10% absolute when the player's last hit was on the preferred marker (`TASK-008B`). A planned Smash exposes `smashTelegraph`/`smashTelegraphProgress` from plan selection until contact, rendered as a pulsing red aura around the rival racket (`RivalRacket.tsx`, `B-04`); the monochrome telegraph + `RIVAL SMASH!` callout still fire at contact.
- **Adaptive AI (TASK-009):** `AdaptiveDifficultyTracker` (`src/game/adaptiveAi.ts`) consumes engine events, computes `PerformanceMetrics` (pointPressure 35% recent-win-rate/score-margin blend, returnRate 20%, rallyLength 15% vs 8-hit target, powerRate 20%, timingAccuracy 10%), and updates only on `point` events: weighted `P` with ±0.05 deadband around 0.5, `D' = clamp(D + 0.06 × clamp((P − 0.5) / 0.5, −1, 1), 0.15, 0.95)`, starting at 0.45. Parameter mapping (D 0.15 → 0.95): reaction 340→90 ms, max speed 2.0→4.5, prediction noise 0.35→0.03, error rate 0.28→0.04, smash 5%→55%, corner aggression 0.15→0.85. `MatchSession` remaps the rival profile at point end; `B-10` shows the live scalar and the result overlay shows the final AI level. Never reads player input or alters physics; delayed/noisy perception only.
- **Onboarding & readability (TASK-011 / 011B):** `MatchSimulation` syncs the store on engine phase transitions so the DOM `READY` cue (`ReadyCue.tsx`, `B-14`) appears before every serve (hidden while paused/ended) with `YOUR/RIVAL SERVE · AUTO-SERVE` and an animated sweep bar. First-rally coach hints are pure and event-driven (`src/app/onboarding.ts`: `timing` → `marker` → `smash`; retire per demonstrated skill or after 3 points; `CoachHint.tsx`, hidden during impact/pause/non-rally or when the persisted `coachHints` setting is off). The aim reticle defaults to the clean `minimal` style (pre-TASK-011 ring/ticks; cyan → gold + 1.06× scale when aligned); the optional `bold` style adds ink backing/ticks, 1.09× scale, and an outer gold lock ring for contrast; players configure reticle style and size (60%–160%) in Settings (persisted). The golden timing flash has ink-backed bars for contrast. Accessibility: SR live score summary in `ScoreHud`, SR instructions in `MatchOverlay`, modal focus on open, `:focus-visible` outlines, `sr-only`, `prefers-contrast: more`, and Reduced Motion overrides for all new animations. Readability/onboarding changes are presentation-only and never alter simulation or timing windows.
- **Debug bridge:** `window.__ultimatePingpong` is DEV-only (`import.meta.env.DEV`; exposes `session`, `director`, `cameraDirector`, and `audio`); never expose game state in production builds.
- **Rendering:** Procedural assets preferred (free third-party assets allowed only if license-logged in `docs/ASSETS.md`, never paid, bundled locally), 4-step toon ramp, outlines on hero objects only, DPR cap 2, pooled particles, zero per-frame allocations in the hot loop. Graphics polish (`TASK-018` surface textures, `TASK-019` wind & ambient motion, planned `TASK-020` god rays + post polish) is render-only, quality-tiered, keeps selective bloom/impact-frame behavior intact, and respects Reduced Motion.
- **Wind & ambient motion (TASK-019):** `src/render/wind.ts` + `WindAmbient.tsx` (mounted in `MatchScene`, `B-01`) drive instanced grass/foliage vertex-shader sway, subtle net/tape flutter, two toon pennant flags, and seeded drifting leaves/dust motes from one shared wind clock (`uWindTime`/`uWindStrength`). Pose sampling is deterministic per elapsed presentation time and seeds (never wall clock or physics), zero per-frame allocations (preallocated typed arrays/scratch), quality-tiered particle counts, and Reduced Motion sets wind strength to 0 and hides drifting particles.
- **Audio (TASK-008):** procedural Web Audio synthesis only (`src/audio/synth.ts` recipes rendered to cached `AudioBuffer`s), `AudioManager` graph: master headroom → limiter `DynamicsCompressor` → destination with SFX/UI/music buses, pooled voice slots + stereo panners, `AUDIO` tuning in `src/game/tuning.ts`. `AudioDomSync` (`src/app/AudioController.tsx`) unlocks the context on the first pointer/keyboard gesture, plays UI click SFX, and syncs store volumes/pause; inner `AudioController` feeds impact phase/sequence + Smash charge ratio per frame. Freeze ducks SFX/music, freeze-end burst plays sub boom + shatter (+ counter chime), pause suspends/resumes the context; respect `masterVolume`/`sfxVolume` from the store.

## Verified Commands
Verified in TASK-001 on 2026-12-20 (Node 24.24.0, npm 11.11.1).
- `run`: `npm run dev` — serves `http://127.0.0.1:5173`
- `lint`: `npm run lint`
- `typecheck`: `npm run typecheck`
- `test`: `npm test`
- `build`: `npm run build`
- `preview`: `npm run preview` — serves `http://127.0.0.1:4173`
