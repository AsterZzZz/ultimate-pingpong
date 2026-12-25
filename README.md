# Ultimate Pingpong

**Anime-impact 3D arcade ping pong** — a browser-based single-player duel with private room-code online 1v1, built with React Three Fiber, Three.js, TypeScript, and Vite.

The racket auto-positions; you own timing, aim, and Smash decisions. Clean hits become mini cutscenes with hit-stop, monochrome impact frames, golden sparks, dynamic camera cuts, and crisp audio — all set in a miniature Nordic "giants' world" with a live sun/moon day-night cycle.

**Play online:** https://asterzzzz.github.io/ultimate-pingpong/ — deployed automatically from `main` via [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) and verified with the production smoke suite (9/9 checks, zero console/page/request errors).

## Features

- **Timing-first racket control** — the racket predicts the intercept and counter-steers opposite your aim. Press/release a beat after the early gold (or red vs rival Smash) ball flash; PERFECT ±45 ms, GOOD ±95 ms, EARLY/LATE ±200 ms. A bottom timing gauge sweeps to the gold centre at the ideal press.
- **Aim & preferred spot** — the reticle moves on the rival half; a small gold diamond relocates to a new spot each turn. Hitting with the reticle on it makes the rival 5–10% more likely to miss the next return.
- **Smash & Perfect Counter** — hold to pull the racket back and charge a Smash; returning an incoming rival Smash with PERFECT timing is a cinematic Perfect Counter. The rival telegraphs its Smash with a pulsing red hex aura and a comet-trailed ball.
- **Adaptive rival AI** — deterministic, seeded AI with reaction delay, noisy perception, corner aim bias, and bounded point-end difficulty adaptation (D 0.15–0.95) shown on the live intensity meter.
- **Racket HP durability** — both rackets have 100 HP: PERFECT contacts heal +8, GOOD −4, EARLY/LATE −8, shanks and missed returns −12, and Smash contact costs −6 extra. At 0 HP the racket shatters and the opponent wins the point; a fresh racket starts the next point. Two billboarded blood-vial bars (`B-17`) track beside the rackets with sloshing fill, bubbles, HP ticks, low-HP cracks, heal ripples, damage jolts, shard shatter, and refill sweeps; `RACKET BROKE!` / `+HP` / `−HP` / `RACKET LOW!` cues, pooled shatter debris/splash FX, dedicated heal/drain/shatter SFX, coach/How-to-Play HP guidance, and screen-reader HP/break announcements complete the loop.
- **Optional variants** — starting AI intensity (Rookie 25% / Balanced 45% / Veteran 70% / Legend 90%), match length (first to 5/7/11), best-of-3 series with round results and Next Round, and alternate arena palettes (Nordic Classic / Violet Dusk / Ember Dawn).
- **Nordic "giants' world"** — elevated grass terrain to the horizon, jagged grass-to-snow mountains, a cel lake with a detailed longship, a viking village with stone chimneys, torch towers, dirt path, pine forests, wind-sway clutter, drifting leaves/dust motes, god-ray shafts, and a deterministic 300 s sun/moon cycle with warm firelit nights, stars, and aurora.
- **Cinematic feedback** — real-millisecond Impact Director (freeze → burst → optional slow-motion), fullscreen monochrome impact frames with speed lines, pooled shards/shockwave/sparks, camera director (side-isometric base, impact close-ups, point orbit, menu showcase, ball-safe blending, capped shake), and a composite post-FX pass (grading, vignette, edge chromatic aberration, contact radial blur).
- **Audio** — Web Audio graph with limiter, buses, ducking, pooled voices, and Smash charge riser. Master-provided MP3s own Smash, Perfect Return, and Perfect Counter; CC0 Freesound recordings cover paddle/bounces/net/shank/UI/score/win/lose/shatter, with deterministic synthesized fallbacks.
- **Accessibility & comfort** — OS and in-game Reduced Motion, Timing Flash toggle, reticle style/size, Coach Hints toggle, Fog Distance, high-quality/low/auto presets with adaptive DPR, focus-trapped modals, visible focus rings, SR live score summary, and `prefers-contrast: more` overrides.
- **Online 1v1 (Act 2)** — Main Menu **Play Online**: create a private 6-character room (copyable `?room=CODE` join link) or join with a code (`?room=CODE` prefilled), see both players' ready state and ping, and play a server-authoritative 120 Hz duel with the full scene, camera, impact frames, audio, and `B-17` HP bars; snapshots render with 30 Hz interpolation + local own-racket/aim prediction, and rival-side players get the same perfect/counter/smash cinematics. In-match `B-10` is replaced by an online ping/status chip; Escape sends an explicit pause/resume request for both players (idempotent, so simultaneous requests cannot cancel each other), pause/result offer leave forfeit/rematch, disconnects pause the match with a token-reconnect countdown (forfeit on expiry; a returning player after an offline opponent forfeit gets the match-end result + forfeit notice). The self-hosted Node + `ws` room server (`server/`) provides 6-char codes, tick-stamped validated/rate-limited inputs, compact snapshots + ordered events, heartbeats, and room TTL. **Self-hosting (XAMPP + Node):** `npm run host:prepare` builds client + server and copies `dist/` to `C:/xampp/htdocs/ultimate-pingpong`; `npm run lan:ip` prints LAN URLs; start XAMPP Apache + the room server (`scripts\start-host.cmd` or `npm run server`) and open `http://<lan-ip>/ultimate-pingpong/`. The client resolves the room server as `?ws=` runtime override → `VITE_ROOM_SERVER_URL` → derived `ws://<page-host>:8787/ws` (join links preserve `?ws=`). See [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md) for quick start, scripts, firewall, optional single-port Apache proxy, and TLS/WSS guidance. Single-player remains fully offline (no socket opens until Play Online).
- **Robust & local-first** — WebGL 2 probe with a fallback screen, context-loss overlay + auto-resume, graceful storage/input failure handling, no backend for single-player, no runtime network calls, and all assets bundled locally.

## How to Play

| Input | Action |
|---|---|
| Move mouse | Aim the reticle on the rival half. The racket shifts opposite your aim — extreme aim pulls it off the ball |
| Left click / Space | Swing. Wait for the vertical + horizontal gold streaks to flash from the ball, then press a beat later. Gold timing gauge: press as the slider reaches the gold centre |
| Hold right click / Shift | Charge a Smash — the racket pulls back — then release a beat after the flash. Hold ≥120 ms for a valid Smash |
| Esc / P | Pause / resume (Resume, Restart Match, Settings, Quit to Menu); online: asks the server to pause/resume for both players |
| F3 or Backquote | Debug free-fly camera (development builds): WASD + mouse look, Space/E up, C/Q down, Shift boost, Esc/F3 exit |

- Default match: first to 7 points, automatic serve alternating every 2 points, one bounce on the receiver's side before returning.
- Both rackets have 100 HP: PERFECT contact heals +8 (capped at 100), GOOD −4, EARLY/LATE −8, a shank or missed return −12, and valid Smash contact costs −6 extra (a PERFECT Smash nets +2 below the cap). At 0 HP the racket shatters and the opponent immediately wins the point; HP carries between points and resets at a new round/match.
- If the ball meets your racket hitbox with bad or no timing, it shanks into the net or your own half. If your aim pulled the racket out of reach, the ball passes untouched.
- A PERFECT Return against an incoming rival Smash is a **Perfect Counter** (140 ms slow-motion).
- In a best-of-3 series, first to 2 round wins takes the series; local records update when the series is decided.
- **Online 1v1:** start the room server (`npm run server`), then choose **Play Online** on the menu. Create Room shares a 6-character code + join link; both players press Ready to start. `Esc`/`P` pauses the match for both players through the server; pause or the footer lets you Leave Match (forfeit). Dropping connection pauses the match for 25 s with a reconnect countdown; the opponent wins by forfeit if you do not return. Online matches use the standard first-to-7 rules + racket HP (no AI meter). For LAN play on your PC with XAMPP, run `npm run host:prepare` → start Apache in XAMPP → `scripts\start-host.cmd` (room server on port 8787) → share the `npm run lan:ip` client URL; see [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md).
- Settings are saved in `localStorage` (`ultimate-pingpong.settings`, `ultimate-pingpong.records`) and survive restarts/reloads; storage failures fall back to defaults.
- In development builds only, `window.__ultimatePingpong` exposes `{ session, director, cameraDirector, flyCamera, setDebugFly, audio }` for debugging. It is stripped from production builds.

## Settings

| Setting | Options / Range | Notes |
|---|---|---|
| Master Volume / SFX Volume | 0–100% | Persisted; limiter-protected Web Audio graph |
| Reticle Size / Style | 60–160% · Minimal / Bold | Minimal is the clean default; Bold adds ink backing, ticks, and a gold lock ring |
| Fog Distance | 65–135% | Scales the base near 11 / far 40 fog live |
| Coach Hints | On / Off | First-rally hints: timing → marker → Smash |
| Reduced Motion | On / Off (plus OS preference) | Freezes/hides motion, shake, cutaways, swirls, bar slosh/bubbles; keeps play cues functional |
| Timing Flash | On / Off | Hides the gold/red timing cue and timing gauge |
| Quality | Auto / Low / High | Unified presets (textures, wind, god rays, post-FX taps, MSAA, DPR bounds, adaptive DPR) |
| Starting AI | Rookie 25% / Balanced 45% / Veteran 70% / Legend 90% | Adaptive difficulty starts from the selected scalar (applies next round) |
| Match Length | Rapid (5) / Standard (7) / Marathon (11) | Points needed to win a round (applies next round) |
| Match Format | Single Match / Best of 3 | Series with Next Round + series score (applies next round) |
| Arena Palette | Nordic Classic / Violet Dusk / Ember Dawn | Render-only night-light-safe tint over the day-night cycle (applies live) |

## Getting Started

**Requirements:** Node.js ≥ 22.12.0 (verified with Node 24.24.0 / npm 11.11.1) and npm.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
```

Production preview:

```bash
npm run build
npm run preview  # http://127.0.0.1:4173
```

LAN online 1v1 self-hosting (Windows + XAMPP + Node):

```powershell
npm run host:prepare   # build client + server, copy dist/ to C:\xampp\htdocs\ultimate-pingpong
npm run lan:ip         # print client / WS / health URLs to share
# Start Apache in the XAMPP Control Panel, then:
npm run server         # room server on 0.0.0.0:8787 (/ws, /health)
# Verify the real deployment with two browsers:
$env:SMOKE_ONLINE_URL = "http://<lan-ip>/ultimate-pingpong/"
node scripts/smoke-online.mjs
```

Full guide: [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md).

## Commands

| Purpose | Command | Notes |
|---|---|---|
| Dev server (`http://127.0.0.1:5173`) | `npm run dev` | Vite dev server |
| Lint | `npm run lint` | ESLint 10 |
| Typecheck | `npm run typecheck` | TypeScript build check |
| Unit tests | `npm test` | Vitest, 497 tests across 64 files (client jsdom + server/node tests) |
| Production browser smoke | `npm run smoke` | Builds, serves `dist` on `127.0.0.1:4173`, drives a locally installed Chrome/Edge/Chromium via `playwright-core` (9 single-player checks). Set `CHROME_PATH` to choose a browser or `SMOKE_URL` to test an existing server/deployment. No browser download or network beyond localhost |
| Two-client online smoke | `npm run smoke:online` | Builds client + server, starts the built room server (`:8787`) + preview (`:4174`), and drives two local browsers through Play Online → create room → `?room=` join → ready → online HUD/ping → shared pause → leave forfeit → menu (7 checks, zero console/page/request errors). `SMOKE_ONLINE_URL=http://<lan-ip>/ultimate-pingpong/` targets an existing XAMPP + Node deployment without spawning servers; `CHROME_PATH` overrides browser discovery |
| Production build | `npm run build` | Emits `dist/` with relative asset URLs (`base: './'`) |
| Room server bundle | `npm run build:server` | Bundles `server/index.ts` → `dist-server/index.js` (Vite SSR build; `ws` external) |
| Build client + server | `npm run build:all` | `npm run build && npm run build:server` |
| Run room server | `npm run server` | Builds + runs Node room server on `HOST`/`PORT` (default `0.0.0.0:8787`; `ws://<host>:8787/ws`, `http://<host>:8787/health`); `npm run server:start` runs the existing bundle |
| Prepare XAMPP deployment | `npm run host:prepare` | `build:all`, then copies `dist/` to `C:/xampp/htdocs/ultimate-pingpong` (`XAMPP_HOME`/`XAMPP_HTDOCS`/`XAMPP_SUBPATH`/`XAMPP_TARGET` overrides); launchers in `scripts/*.cmd` |
| LAN IP / URL helper | `npm run lan:ip` | Prints LAN IPv4 addresses + client, WebSocket, health, and proxy-override URLs (`WEB_PORT`/`ROOM_PORT`/`XAMPP_SUBPATH` overrides) |
| Preview build (`http://127.0.0.1:4173`) | `npm run preview` | Vite preview server |

## Testing & Quality

- **Deterministic simulation/AI regression** (`src/game/regression.test.ts`): golden scripted full-match event digest for seed `20261225` (`55fa51a3`, including racket HP/break events), rerun determinism, seed divergence, per-frame adaptive bounds/step/profile consistency, finite-state invariants, and engine fault-path integration for `net`, `out`, `own_half`, and `second_bounce`. Update the golden digest only for deliberate simulation tuning changes.
- **Act 2 balance sweep** (`src/game/balance.test.ts`, `TASK-031`): deterministic 15-match sweep across pro / balanced / rookie scripted timing, miss, aim, and Smash profiles against the adaptive rival — asserts complete first-to-7 matches, HP within 0–100, ~1.2–1.5 breaks per match (allowed 0.5–2.5), ~13–19% break-point share (allowed 5–35%), both rackets can break, active heals/drains/all timing grades, and deterministic replay. No `RACKET_HP` tuning changes were needed; the golden digest remains `55fa51a3`.
- **Pure simulation** (`src/game/`): fixed 120 Hz accumulator, seeded Mulberry32 RNG, swept collisions, arcade shot/mishit solvers, racket hit model, racket HP durability/break rules (`racketHp.ts`), adaptive AI — no React, Three.js, DOM, or wall-clock imports.
- **Presentation tests**: camera director, timing flash/gauge, impact timeline, post-FX, day/night cycle + palettes, Nordic layout/geometry/shaders, wind, free-fly camera, racket HP bar layout/slosh helpers, HP feedback plans/shatter FX counts, audio manager/synth, storage, store, HUD/menu/result/overlay tests.
- **Multiplayer protocol/server tests** (`src/net/protocol.test.ts`, `server/roomManager.test.ts`, `server/wsServer.test.ts`): message validation and room-code generation, lobby lifecycle, 30 Hz snapshots + ordered events, aim/tick authority, sequence dedupe/rate limits, a deterministic two-client scripted first-to-7 match, pause/rematch, reconnect/grace-expiry forfeit, leave forfeit, heartbeat/TTL cleanup, and a second scripted match over real localhost WebSockets plus `/health`.
- **Online client tests** (`src/net/onlineMatchSession.test.ts`, `src/net/roomClient.test.ts`, `src/net/onlineUi.test.ts`, `src/ui/OnlineLobby.test.tsx`, `src/ui/OnlineStatusChip.test.tsx`, `src/ui/MatchOverlayOnline.test.tsx`, `src/app/onlinePresentation.test.ts`): interpolation + own-racket/aim prediction and outbound tick-stamped inputs, URL/invite-link helpers (including `?ws=` override precedence/rejection and join-link preservation), lobby/ready/ping/errors, token reconnect and grace expiry against a real local room server, online overlay/error copy, lobby focus/prefill/copy/join/close states, status chip/reconnect overlays, online pause/result/rematch/forfeit branches, explicit/idempotent pause states, snapshot cadence without React subscriber notifications, quiet SR ping live regions + connection-overlay focus, and local-perspective hit/audio mapping.
- **Session-binding regression** (`src/render/sessionBinding.test.ts`, `TASK-031`): statically guards that scene/HUD components read the current `session` prop in `useFrame`/rAF instead of freezing it in `useRef(session)`, so the 3D scene switches correctly between local and online sessions (verified in-browser: online ball/rackets/HP vials/timing flash follow server snapshots).
- **Accessibility audit**: focus-trapped modals (`src/ui/useFocusTrap.ts`, including the online reconnect overlay), focus restoration to menu triggers, static Reduced Motion/focus/contrast CSS audit (`src/app/accessibilityAudit.test.ts`).
- **Smoke checks** (`scripts/smoke.mjs`): menu + WebGL canvas, DEV bridge stripped, Settings variants/persistence/focus restore, How-to-Play Escape/focus, match start + auto-serve scoring, pause modal focus trap + Escape resume, OS Reduced Motion class toggle, resize canvas buffers (900×600 → 1400×820), and zero console/page/request errors. Verified 9/9 at the local production preview and 9/9 from a simulated `/ultimate-pingpong/` sub-path.
- **Online smoke** (`scripts/smoke-online.mjs`): two browsers over the built room server + preview — Play Online/create room code + invite link, `?room=CODE` prefill + join, both ready → online HUD (no AI meter), ping chip, shared Escape pause/Resume, leave forfeit result, return to menu, and zero console/page/request errors. Also verified 7/7 against a real XAMPP Apache (port 80) + built Node room server (`:8787`) deployment at `http://192.168.1.38/ultimate-pingpong/` via `SMOKE_ONLINE_URL`, while single-player production smoke passed 9/9 with the room server stopped (no socket opened).
- **CI (GitHub Actions):** the Pages workflow runs `npm ci`, lint, typecheck, all tests, and the production build on pushes to `main`, then deploys to GitHub Pages (verified live; see Deployment).

## Tech Stack & Architecture

React 19 · React Three Fiber 9 · Three.js 0.187 · `postprocessing` 6 · TypeScript 5.9 · Vite 8 · Zustand 5 · Web Audio · Vitest 5 · ESLint 10.

```text
src/
  game/         Pure deterministic simulation: engine, physics, rules, racket, racketHp, shot,
                prediction, timing, aim, playerController, ai, adaptiveAi, matchSession, loop, rng, tuning
  app/          App shell, MatchSimulation, MatchInput, MatchScene, OnlineMatchController, OnlineMatchInput,
                onlinePresentation, store, timeController (ImpactDirector), debugBridge, DebugFlyInput,
                onboarding, hpFeedback, matchStats, timingGauge, AudioController,
                WebGLSupport/WebGLContextGuard/webglCapability, AdaptiveDpr, Effects, TimingFlash
  render/       Arena, NordicWorld, dayNight, nordicLayout/nordicGeometry/nordicShaders, Ball, CometTrail,
                rackets, RacketHealthBar/racketHealthBarStyle, RacketHpFeedbackLayer/racketHpFeedbackStyle,
                AimReticle, PreferredAimMarker, WindAmbient, GodRays, PostFX, ImpactLayer,
                CameraRig/cameraDirector/freeFlyCamera, textures, toon, performance
  ui/           MainMenu, MatchOverlay, ScoreHud, AiIntensityMeter, TimingGauge, ReadyCue, CoachHint,
                ControlsHint, ImpactCallout, PausePanel, SettingsPanel, MatchResult, DebugFlyOverlay, useFocusTrap,
                OnlineLobby, OnlineStatusChip (+ OnlineConnectionOverlay)
  net/          protocol.ts — shared v1 protocol/validation/room codes/snapshots; roomClient.ts — WS client,
                reconnect, ping, invite links; onlineMatchSession.ts — interpolation + local prediction; onlineUi.ts
  audio/        AudioManager (Web Audio graph, samples, fallbacks), synth (procedural recipes)
  persistence/  Versioned localStorage settings + records with validation/fallbacks
  assets/       Bundled local audio recordings (logged in docs/ASSETS.md)
server/         Authoritative Node + ws room server at 120 Hz: roomManager.ts, wsServer.ts, index.ts + tests
scripts/        smoke.mjs — single-player production smoke; smoke-online.mjs — two-browser online smoke
                (local or SMOKE_ONLINE_URL); build-server.mjs — room-server bundle; lan-ip.mjs — LAN/URL
                helper; prepare-xampp.mjs — host:prepare copier; start-host.cmd / prepare-xampp.cmd /
                start-room-server.cmd — Windows launchers; apache-ultimate-pingpong.conf.example
docs/           SPEC_AND_LAYOUT, ARCHITECTURE, CHANGELOG, ASSETS, SELF_HOSTING (TASK-030)
```

- **Single source of truth:** [`docs/SPEC_AND_LAYOUT.md`](docs/SPEC_AND_LAYOUT.md) (spec, diagrams, Block IDs) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (modules, invariants, task history).
- **UI-facing state only in Zustand** — snapshots are event-driven; R3F components read the session/directors directly in `useFrame` (no per-frame React state).
- **Block IDs** (`B-01`–`B-18`) annotate major UI/HUD/scene components in code and are registered in the spec/architecture docs.

## Deployment & Release

- **GitHub Pages workflow:** `.github/workflows/deploy-pages.yml` runs on pushes to `main` and on manual `workflow_dispatch`: `npm ci`, lint, typecheck, tests, build, `actions/configure-pages@v5` (`enablement: true`), upload `dist/`, and `actions/deploy-pages@v4`. The production Vite config uses `base: './'`, so the same build works at the local preview root and under `/ultimate-pingpong/`.
- **Live deployment (2026-12-25):** the repository is public and GitHub Pages is enabled with **Source: GitHub Actions** (`build_type: workflow`). Workflow run `51787294579` completed successfully (install, lint, typecheck, all 376 tests, production build, configure/upload/deploy). Deployed runtime verified at `https://asterzzzz.github.io/ultimate-pingpong/` with `SMOKE_URL=... node scripts/smoke.mjs`: **9/9 checks passed**, zero console/page/request errors. Every push to `main` redeploys automatically; manual runs use `workflow_dispatch`.
- **Local production check:** `npm run build && npm run preview` → `http://127.0.0.1:4173`; verify with `npm run smoke` (9/9 checks). The same build was also verified (9/9) from a temporary static server mounted at `/ultimate-pingpong/` to simulate the Pages sub-path.
- **Self-hosting (LAN online 1v1):** XAMPP Apache serves the built `dist/` (via `npm run host:prepare` → `C:/xampp/htdocs/ultimate-pingpong`) while the Node room server runs alongside on port 8787 (`/ws`, `/health`). Verified 2026-12-25 on a real XAMPP + Node setup: `http://192.168.1.38/ultimate-pingpong/` served HTTP 200, `/health` reported protocol v1 / 30 Hz, and `SMOKE_ONLINE_URL=http://192.168.1.38/ultimate-pingpong/ node scripts/smoke-online.mjs` passed **7/7** with zero console/page/request errors; single-player remained offline. Step-by-step instructions, firewall, optional Apache `/ws` proxy, and TLS/WSS guidance: [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md). GitHub Pages keeps hosting the static single-player build only.
- **Deployed runtime check:** `SMOKE_URL=https://asterzzzz.github.io/ultimate-pingpong/ node scripts/smoke.mjs` (expects 9/9 and zero console/page/request errors).
- **Act 2 Pages re-verification (`TASK-031`, 2026-12-25):** after the Act 2 QA merge to `main`, the Pages workflow redeployed the static single-player build and the deployed smoke passed **9/9** with zero console/page/request errors; the online room server stays LAN/self-hosted only.
- **Note:** the repository is now public, so the three Master-provided MP3s are publicly hosted; `docs/ASSETS.md` still records their licensing as unspecified for Master confirmation. No paid services are used.
- **Release:** package version `1.0.1`; tags `v1.0.0` (initial release) and `v1.0.1` (Act 2 `TASK-025` racket HP core, 2026-12-25; Act 2 tasks `TASK-026`–`TASK-031` shipped on `main` under the same `1.0.1` package version per Master's explicit instruction — no `v2.0.0` bump/tag) (release notes in `docs/CHANGELOG.md`).

## Assets & Licensing

- Geometry, textures, shaders, fonts, particles, and fallback sounds are procedural/local. Third-party audio recordings are free (CC0 Freesound or Master-provided local MP3s), bundled locally, and registered with source/license/author/purpose in [`docs/ASSETS.md`](docs/ASSETS.md). No paid assets, subscriptions, CDNs, or runtime network fetches are used.
- The three Master-provided MP3s (`smash.mp3`, `perfect.mp3`, `perfect_counter.mp3`) have unspecified licensing and are flagged in `docs/ASSETS.md` for confirmation before public distribution.
- `playwright-core` (Apache-2.0) is a dev-only dependency for the local smoke script; no browsers are downloaded by this project.

## Project Docs

- [`AGENTS.md`](AGENTS.md) — operating rules, conventions, verified commands
- [`ROADMAP.md`](ROADMAP.md) — phased task checklist and deferred backlog
- [`docs/SPEC_AND_LAYOUT.md`](docs/SPEC_AND_LAYOUT.md) — approved spec, diagrams, data blueprint, Block IDs, wireframes
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module registry, invariants, task-by-task implementation notes
- [`docs/CHANGELOG.md`](docs/CHANGELOG.md) — task-level history
- [`docs/ASSETS.md`](docs/ASSETS.md) — asset registry and policy
