# Ultimate Pingpong — Roadmap

Vertical-slice first. Status legend: `[ ]` Todo · `[~]` In Progress · `[x]` Done. Dates are `YYYY-MM-DD`.

## Phase 0 — Foundation

| Status | Task | Scope | Date |
|---|---|---|---|
| [x] | TASK-001 | Scaffold and toolchain: Vite + React + TS + R3F + Zustand + Vitest + ESLint; Canvas/HUD shell; verify run/lint/typecheck/test/build and record commands in `AGENTS.md` | 2026-12-20 |
| [x] | TASK-002 | Pure simulation core: types, tuning, 120 Hz loop, ball/table/net/strike-zone physics, rules/scoring, deterministic seed, typed events, unit tests | 2026-12-20 |
| [x] | TASK-003 | Racket and hit model: auto-position predictor, tick-stamped input, mouse aim raycast, timing grades, shot solver, assists, impact-tier resolver, tests | 2026-12-20 |
| [x] | TASK-004 | Baseline rival AI + debug loop: AI intercept/move/return, placeholder scene, minimal HUD, full first-to-7 match playable | 2026-12-20 |

## Phase 1 — Core MVP (Vertical Slice)

| Status | Task | Scope | Date |
|---|---|---|---|
| [x] | TASK-005A | Playtest feel fixes: opposite aim counter-steer, racket hitbox collision + mistimed shanks, swing lead, strike-zone timing ring, side-isometric default camera, menu text cleanup | 2026-12-20 |
| [x] | TASK-005 | Toon scene and hero props (`B-01`–`B-04`): green table with white border/center lines, white net with posts, grassland background, handleless floating toon rackets/ball, toon ramp, outlines, lighting, palette | 2026-12-20 |
| [x] | TASK-005B | Playtest polish (Master-assigned): rackets face the ball/opponents (+ camera yaw), replace Smash charge ring with a visible racket pull-back, replace timing rings with a vertical+horizontal golden HDR flash from the ball + selective bloom | 2026-12-20 |
| [x] | TASK-006 | Impact Director and monochrome frame (`B-06`, `B-08`, `B-09`): TimeController, offscreen pass, burst/shatter pools, speed lines, callouts, timing-flash/shank feedback polish | 2026-12-20 |
| [x] | TASK-007 | Dynamic camera director (`B-05`): soft side-isometric base cam, impact close-ups, point orbit, menu showcase, safe-rect constraint, covered cuts, shake caps, Reduced Motion | 2026-12-20 |
| [x] | TASK-008 | Audio and sync: Web Audio buses, synthesized SFX palette, freeze ducking, burst boom, limiter, volumes/pause, gesture unlock | 2026-12-20 |
| [x] | TASK-008A | Playtest feedback (Master-assigned): racket idle counter-steer tracking, gold preferred mouse-position marker + aligned reticle, rival red Smash windup aura telegraph | 2026-12-20 |
| [x] | TASK-008B | Playtest feedback (Master-assigned): shrink preferred marker, award 5–10% rival miss bonus when player hits with reticle on the marker (precision-graded, deterministic) | 2026-12-20 |
| [x] | TASK-008C | Playtest feedback (Master-assigned): relocate preferred marker deterministically to a random table spot each turn with hop/spin/ripple move animation | 2026-12-20 |
| [x] | TASK-009 | Adaptive AI v1 (`B-10`): performance metrics, bounded difficulty updates, parameter mapping, intensity meter, fairness tests | 2026-12-20 |
| [x] | TASK-010 | Match UX and flow (`B-07`, `B-11`–`B-14`): menu, how-to-play, pause/settings, result, rematch, quit, local best, focus-loss pause | 2026-12-20 |

**Vertical-slice milestone:** menu -> match -> adaptive rival -> impact moments -> result -> rematch, with all Block IDs wired. Completed with `TASK-010` (2026-12-20).

## Phase 2 — UX / Visual / Audio Polish

| Status | Task | Scope | Date |
|---|---|---|---|
| [x] | TASK-011 | Readability and onboarding: READY/serve cues, reticle and timing-ring clarity, first-rally hints, contrast and accessibility pass | 2026-12-20 |
| [x] | TASK-011B | Playtest feedback (Master-assigned): player-configurable aim reticle (minimal default restored from pre-TASK-011 + optional bold contrast style, size slider 60%–160%) and Coach Hints on/off toggle; both persisted in settings | 2026-12-20 |
| [x] | TASK-012 | Feel tuning and polish pass: timing windows, assists, hit-stop/freeze/slomo durations, camera shots, SFX layering, FX density, UI motion | 2026-12-20 |
| [x] | TASK-018 | Graphics polish — surface textures: procedural and/or free CC0 bundled texture pass (table felt weave, grass speckle/patches, wood/rubber, ball/racket sheen); generate/cache once, UV tiling, contrast protection for ball/racket/marker readability, quality tiers; log any external files in `docs/ASSETS.md` (free only, never paid) | 2026-12-20 |
| [x] | TASK-019 | Graphics polish — wind & ambient motion: instanced grass/foliage vertex-shader wind field, drifting leaves/dust motes, subtle net/flag flutter; render-only, deterministic visual timing, zero per-frame allocations; Reduced Motion disables/reduces motion | 2026-12-20 |
| [x] | TASK-020 | Graphics polish — god rays & post FX: additive sun-shaft cards with noise (optional screen-space god-ray pass), color grading/vignette/subtle chromatic aberration/impact radial blur; keep selective bloom + impact-frame pass compatible, half-res/tiered cost, browser perf check, Reduced Motion disables | 2026-12-20 |
| [x] | TASK-020B | Playtest feedback (Master-assigned): dramatic soft-additive golden timing flare (ink bars removed, tapered HDR beams + central halo, stronger bloom), pooled golden sparks on perfect hits, metallic crisp perfect-hit SFX (`perfectClash`/`counterClash`) with lowered volumes, tighter timing windows (`PERFECT ±35 ms`, `GOOD ±95 ms`, `EARLY/LATE ±200 ms`) | 2026-12-20 |
| [x] | TASK-020C | Playtest feedback (Master-assigned): anticipatory timing flash peaking 200 ms before the ideal press, red flash for incoming rival Smash, fiery procedural comet trail on Smash/heavy balls, glowing fire-shader rival Smash telegraph aura (no hex rings/ink), updated coach/controls copy | 2026-12-20 |
| [x] | TASK-020D | Playtest feedback (Master-assigned): restore rival Smash hex-ring aura style with extra HDR additive glow layers + radial bloom halo, rework comet trail into a dimmer history-sampled ribbon that flows/bends through direction changes | 2026-12-20 |
| [x] | TASK-020E | Playtest feedback (Master-assigned): revert only the rival red Smash aura to its exact pre-TASK-020 original (red core + counter-rotating hex rings + ink backing, no added glow layers/halo); keep flash, comet trail, audio, timing, and other TASK-020 work unchanged | 2026-12-21 |
| [x] | TASK-020F | Playtest feedback (Master-assigned): widen the PERFECT timing window (35→45 ms), add a bottom gold→cyan timing gauge that appears with the golden flash and requires the hit when the slider reaches the gold centre, and play the exact Master-provided parry MP3 on perfect hits (bundled locally, no new synthesized sound) | 2026-12-21 |

## Phase 3 — Secondary Features & Optimization

| Status | Task | Scope | Date |
|---|---|---|---|
| [ ] | TASK-013 | Performance and pooling: draw-call reduction, adaptive DPR, impact-pass resolution scaling, zero-GC hot loop, quality presets; verify 60 FPS target | — |
| [ ] | TASK-014 | Optional variants (confirm with Master first): starting AI intensity selector, alternate arena palette, match-stat variants, best-of-3 hook | — |
| [ ] | TASK-015 | Robustness and compatibility: resize, WebGL fallback/context loss, storage failures, visibility/input edge cases, Chrome/Firefox smoke checks | — |

## Phase 4 — Hardening & Deployment

| Status | Task | Scope | Date |
|---|---|---|---|
| [ ] | TASK-016 | QA hardening: deterministic simulation/AI regression tests, browser smoke script, accessibility and Reduced Motion audit, bug fixes | — |
| [ ] | TASK-017 | Docs, production build, and static deployment: finalize docs, deploy, verify deployed runtime, tag release | — |

## Backlog / Tech Debt

- Tech debt (TASK-001): production build warns about a >500 kB chunk (Three.js; ~1.14 MB raw / 312 KB gzip). Address with manual chunks or lazy loading in TASK-013.
- Tech debt (TASK-002): engine integration tests cover serve/bounce/strike-zone/returns/serve-alternation/match-end/determinism; net, out, own-half, and second-bounce engine paths still rely on pure rule/collision tests. Direct engine coverage remains open for TASK-016.
- Tech debt (TASK-004): the playable debug loop used placeholder geometry with no toon shading, impact presentation, dynamic camera, or audio (resolved in TASK-005–TASK-008); provisional pause/result overlays were replaced by the full `B-11`/`B-13` UX in TASK-010.
- Tech debt (TASK-005): net strips and some scenery are individual meshes rather than instanced; review draw calls, shadow strategy, and adaptive DPR in TASK-013.
- Tech debt (TASK-005B): `EffectComposer` + `Bloom` adds a full-screen postprocess pass; review GPU cost and quality/reduced-motion presets in TASK-013, and verify bundle impact (`postprocessing` added to the vendor chunk).
- Tech debt (TASK-006): the impact-frame pass runs inside the existing `EffectComposer` buffer (not a separate scaled snapshot yet); quality/resolution scaling stays in TASK-013.
- Tech debt (TASK-007): camera shot poses are smoothed/blended per frame without scenery raycast collision; shot smoothing, punch framing, and orbit timing were tuned in TASK-012, while scenery clipping/occlusion checks remain in TASK-013.
- Tech debt (TASK-008): music bus is reserved at volume 0 with no ambience bed (volumes and settings now persist locally via `src/persistence/storage.ts` in TASK-010; TASK-012 added a `paddleThump` body layer under valid hits).
- Tech debt (TASK-009): adaptive parameter curves use linear interpolation between the spec endpoints; curves and pacing were reviewed in TASK-012 and retained as-is (full match stats now show on the `B-13` result screen via TASK-010); regression coverage stays in TASK-016.
- Tech debt (TASK-020): god rays are six camera-facing additive cards (three on low) with no screen-space pass; PostFX is a single composite pass with 6/3 radial-blur taps and no extra render targets. Full FPS/frame-pacing measurement stays in TASK-013 (in-app browser smoke hit idle rAF throttling; GPU context/GL-error checks passed).
- Asset policy (DOCS-001): third-party assets are allowed only if free (never paid), openly licensed, minimal, logged in `docs/ASSETS.md`, and bundled locally; no runtime network fetches/CDNs. Graphics tasks TASK-018–TASK-020 follow this policy.
- AI geometric avatar and animation (deferred; MVP is racket-only both sides).
- Manual serve timing.
- Best-of-3 sets and boss/stage ladder.
- Touch/mobile layout and gamepad support.
- Online multiplayer, leaderboards, and backend services.
- Additional arenas, racket skins, and unlockables.
- Replay/ghost system and full soundtrack.
- Custom keybinds and PWA/offline support.
