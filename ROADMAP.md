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
| [x] | TASK-020G | Playtest feedback (Master-assigned): swap signature SFX to Master-provided MP3s (`Smash.mp3` for player/rival Smash, `perfect.mp3` for normal perfect hit, `Perfect counter.mp3` for Perfect Counter) and upgrade the general SFX palette with free high-rated CC0 Freesound recordings (paddle hit/serve, table/floor/net bounces, shank, UI click/back, score bell, win/lose, glass shatter), all bundled locally, logged in `docs/ASSETS.md`, with synthesized decode-race fallbacks; no paid or runtime network assets | 2026-12-21 |

## Phase 3 — Secondary Features & Optimization

| Status | Task | Scope | Date |
|---|---|---|---|
| [x] | TASK-013 | Performance and pooling: draw-call reduction (instanced arena/net/flags/ball trail), unified quality presets + adaptive DPR governor, impact-time resolution scaling, zero-GC simulation/render hot loop, camera scenery clearance guard, Vite vendor chunk split; 60 FPS target verified | 2026-12-21 |
| [x] | TASK-021 | Nordic "giants' world" background + day/night (`B-01`/`B-02`): carved stone plateau arena + miniature Nordic diorama (snow-capped fjord mountains, cel lake + longship, viking village with glowing windows/smoke/palisade/dock, pine forest, boulders, corner braziers, drifting clouds), deterministic 300 s sun/moon cycle with warm firelight nights (amber ambient + brazier lights, never white, playable luminance), stars + wind-scrolled aurora, cycle-tinted fog, sun-gated god rays, all on the shared 4-step cel ramp with wind/quality/Reduced Motion support; table + ball upgrades (timber apron, gold trim, carved stone legs, gold post caps, warm paper-white ball); fog-uniform fix for chunk-less ShaderMaterials (god rays/comet/timing flash `fog:false`) | 2026-12-21 |
| [x] | TASK-021B | Playtest feedback (Master-assigned): biome/elevation world, huge stepped mountains, night net glow removal, lakebed fix, village/ship/brazier model upgrades | 2026-12-21 |
| [x] | TASK-021C | Bugfix (Master-reported): terrain/mountains/village/torches were invisible — per-vertex data had `InstancedBufferAttribute` (per-instance divisor) instead of `BufferAttribute`; builders moved to `src/render/nordicGeometry.ts` with a regression test | 2026-12-21 |
| [x] | TASK-022 | Playtest feedback (Master-assigned): framing + clutter — the world drops ~1.8 units (`TABLE.floorY -2.55`, ball floor-bounce follows, rules unchanged) with the giant's table floating legless above it so the village reads fully in the frame; mountains slimmed and gapped into a jagged skyline instead of a wall, with trees/rocks cleared of their footprints; dense biome-aware ground clutter (wind-sway grass tufts, alpine flowers, bushes, small stones) fills the empty ground | 2026-12-21 |
| [x] | TASK-022B | Playtest feedback (Master-assigned): mountains rebuilt from the reference — sharp jagged pyramidal peaks with curved ridges/ravines, dark basalt/granite rock, vibrant green alpine moss on the lower slopes, a prominent hero peak on the left of the view, subtle frost only on the tallest backdrop peaks, non-uniform-scale-correct normals; house roofs fixed (inverted winding on the +Z slope and -X gable made them half-invisible) and chimneys given a stone material mask; continuous persisted **Fog Distance** slider in Settings (0.65–1.35× scaling the fog near/far live, base range tuned to 11–40); red/blue pennant flags deleted | 2026-12-21 |
| [x] | TASK-022C | Playtest feedback (Master-assigned): wider mountain bases (mountains may overlap each other but never structures — hard clearance from torch towers, village, lake, path, and arena orbit; wide skirts sunk into terrain); mountain palette now matches the terrain grass exactly (shared `NORDIC_PALETTE.grassA/B` + three-matched toon lighting with hemisphere + 1/PI) fading to white snow tops (no dark rock); mountain vertex normals still scale-correct | 2026-12-21 |
| [x] | TASK-023 | Debug free-fly camera (Master-assigned): `F3` (or Backquote) toggles a detached first-person survey camera — `WASD` move, mouse look (pointer lock with drag fallback), `Space`/`E` up, `C`/`Q` down, `Shift` boost, clamped survey bounds, `Esc`/`F3` exit; an active match auto-pauses and restores its prior pause state on exit; `B-15` overlay replaces the menu/HUD; DEV bridge exposes `flyCamera` + `setDebugFly` | 2026-12-21 |
| [x] | TASK-024 | Playtest feedback (Master-assigned): revisit village houses (explicit wall/roof/chimney/trim part tags, coursed stone chimney + cap, correct ridge/eave beams, framed doors, smoke aligned to chimneys); rebuild the lake longship (slender open dry hull with raised gunwales, curved dragon prow + stern tail, painted shields, broadside sail); raise the village path onto the rendered terrain mesh and clear trees/clutter from its corridor; lift torch flames fully above the bowls; make dry terrain grass to the horizon (remove rock/snow gradient) | 2026-12-22 |
| [x] | TASK-014 | Optional variants (confirmed by Master 2026-12-25): persisted Settings selects for Starting AI intensity (Rookie 25% / Balanced 45% / Veteran 70% / Legend 90%), Match Length first to 5/7/11, Best-of-3 series (round result + Next Round between rounds, series score, records recorded only when decided), and Arena Palette (Nordic Classic / Violet Dusk / Ember Dawn, render-only day-night tints); defaults preserve the classic first-to-7 single game | 2026-12-25 |
| [x] | TASK-015 | Robustness and compatibility: WebGL 2 support probe + `B-16` fallback/error boundary, WebGL context-loss guard (`contextLost` overlay freezes simulation/input/audio, auto-resumes on restore), resize + device-DPR handling, storage-failure fallbacks, input edge-case hardening (pause release, pointercancel, key repeat/modifiers, zero-size rect), Chrome 159 + Firefox 162 dev/production smoke checks | 2026-12-22 |

## Phase 4 — Hardening & Deployment

| Status | Task | Scope | Date |
|---|---|---|---|
| [x] | TASK-016 | QA hardening: deterministic simulation/AI regression tests (scripted full-match golden digest, adaptive bounds/profile consistency, engine fault-path integration for net/out/own-half/second-bounce), `npm run smoke` production browser smoke script (`scripts/smoke.mjs` + `playwright-core`, local Chrome/Edge), accessibility and Reduced Motion audit (modal focus traps, focus restoration, static CSS audit test, smoke Reduced Motion emulation), bug fixes (mishit net shots now cross the net before the table; zero-allocation day-night mixer) | 2026-12-25 |
| [~] | TASK-017 | Docs, production build, and static deployment: README rewritten; `v1.0.0` bump; Vite `base: './'`; GitHub Pages workflow added and CI build passed (install/lint/typecheck/376 tests/build); production preview smoke 9/9 and simulated `/ultimate-pingpong/` subpath smoke 9/9; release tag `v1.0.0`. **Deploy pending:** GitHub Pages cannot be enabled because the repo is private and the account plan does not support Pages for private repos (`422`); make the repo public (after confirming the Master-provided MP3 licensing) or use a free static host, then re-run the workflow and verify with `SMOKE_URL=https://asterzzzz.github.io/ultimate-pingpong/ node scripts/smoke.mjs` | 2026-12-25 |

## Backlog / Tech Debt

- Tech debt (TASK-001): resolved in TASK-013 — Vite/Rolldown `codeSplitting` groups split the app into three-core-vendor (383 kB), three-vendor (364 kB), postprocessing-vendor (305 kB), react-vendor (206 kB), and app (162 kB); no >500 kB chunk warning remains.
- Tech debt (TASK-002): resolved in TASK-016 — `src/game/regression.test.ts` covers the net, out, own-half, and second-bounce fault paths through `MatchEngine` (mishit seeds for net/own-half, arranged out miss-line + second-bounce scenarios) plus a golden scripted full-match digest and adaptive-AI invariants.
- Tech debt (TASK-004): the playable debug loop used placeholder geometry with no toon shading, impact presentation, dynamic camera, or audio (resolved in TASK-005–TASK-008); provisional pause/result overlays were replaced by the full `B-11`/`B-13` UX in TASK-010.
- Tech debt (TASK-005): resolved in TASK-013 — table lines (5→1), legs (4→1), posts (2→1), net strips (21→1), net rails (2→1), hills (6→1), cloud puffs (12→1), flags (6→3), and ball trail puffs (5→1) are instanced; adaptive DPR is handled by `src/render/performance.ts` + `src/app/AdaptiveDpr.tsx`; no shadow maps in the pipeline.
- Tech debt (TASK-005B): resolved in TASK-013 — unified `QUALITY_PRESETS` drive composer MSAA (4 high / 0 low), post-FX tier, textures, wind, god rays, and DPR ceilings; `postprocessing` is isolated in its own 305 kB vendor chunk.
- Tech debt (TASK-006): resolved in TASK-013 — while an impact sequence is active, `AdaptiveDpr` temporarily scales renderer DPR (×0.85 auto/high, ×0.75 low, floor 0.5), reducing scene + composer/impact-pass resolution and restoring the adapted DPR afterward; the impact shader still shares the composer buffer rather than a separate snapshot.
- Tech debt (TASK-007): resolved in TASK-013 — allocation-free `applySceneryClearance` in `cameraDirector.ts` (applied by `CameraRig`) keeps the camera above the floor and lifts it over the padded table/net volume; current shots already sit outside that volume, so no raycasts were added.
- Tech debt (TASK-008): music bus is reserved at volume 0 with no ambience bed (volumes and settings now persist locally via `src/persistence/storage.ts` in TASK-010; TASK-012 added a `paddleThump` body layer under valid hits).
- Tech debt (TASK-009): resolved in TASK-016 — adaptive parameter curves remain linear between the spec endpoints (reviewed in TASK-012); regression coverage now asserts per-frame adaptive bounds/step limits and profile consistency in `src/game/regression.test.ts`.
- Tech debt (TASK-020): resolved in TASK-013 — god rays remain six/three additive cards and PostFX one composite pass (6/3 taps, no extra render targets); adaptive DPR governor + presets were added and the in-app browser live-match smoke sample measured ~6.06 ms avg (≈165 FPS) at 1280×720 DPR 1 with zero overlay; profiling on other GPUs remains environment-dependent.
- Asset policy (DOCS-001): third-party assets are allowed only if free (never paid), openly licensed, minimal, logged in `docs/ASSETS.md`, and bundled locally; no runtime network fetches/CDNs. Graphics tasks TASK-018–TASK-020 follow this policy.
- AI geometric avatar and animation (deferred; MVP is racket-only both sides).
- Manual serve timing.
- Best-of-3 sets and boss/stage ladder.
- Touch/mobile layout and gamepad support.
- Online multiplayer, leaderboards, and backend services.
- Additional arenas, racket skins, and unlockables.
- Replay/ghost system and full soundtrack.
- Custom keybinds and PWA/offline support.
