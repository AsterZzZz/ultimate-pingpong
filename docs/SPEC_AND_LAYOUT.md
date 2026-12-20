# Ultimate Pingpong — Spec & Layout (Single Source of Truth)

- **Status:** Approved by Master on 2026-12-20 (`APPROVE STRUCTURE`)
- **Archetype:** Browser-based 3D arcade sports duel — single-player, real-time, score-chase
- **Core value:** Anime-impact ping pong. The racket auto-positions; the player owns timing, aim, and smash decisions. Strong hits become mini cutscenes: hit-stop, monochrome impact frame, color burst, camera punch-in, and crisp audio.

## 1. Locked Decisions

| Area | Decision |
|---|---|
| Controls | Timing + aim — racket auto-positions; player controls aim, swing timing, and smash |
| Camera | Dynamic multi-camera — behind-paddle rally cam, high three-quarter blend, impact close-up, point orbit |
| Platform (MVP) | Desktop browser, mouse + keyboard, 60 FPS target; mobile/touch deferred |
| Visuals | Racket-only both sides — stylized floating geometric rackets; no hands, arms, or avatars |
| AI | Performance + score adaptive, bounded and fair |
| Stack | React Three Fiber + Three.js + TypeScript + Vite + Zustand; custom fixed-step arcade physics; Web Audio; Vitest |
| Match | First to 7 points, single game, one arena, automatic serve alternating every 2 points |
| Assets | Procedural geometry, shaders, and synthesized SFX; no backend or runtime network calls |

## 2. Gameplay Specification

### Core Loop
1. `Menu -> Ready -> Rally -> Point -> Ready / Match End`.
2. First to 7 points wins. One arena per match.
3. Serve is automatic and alternates every 2 points. The server's racket launches the ball; the receiver's first swing starts the interaction.
4. Rally rule: the ball must bounce once on the receiver's half, then be returned before the second bounce. Out, net, floor, second bounce, or a whiff awards the point.

### Controls

| Input | Action |
|---|---|
| Mouse movement | Moves the aim reticle on the rival half, clamped to a legal target zone |
| Left click / Space | Swing — timing judged on press |
| Hold + release right click / Shift | Smash — charge >= 120 ms, release at contact; charge scales power |
| Esc / P | Pause |

### Timing & Hit Grades

Ideal contact time is `tHit`.

| Grade | Window around `tHit` | Result |
|---|---|---|
| PERFECT | ±50 ms | Maximum accuracy/power; qualifies for Perfect Return or Perfect Counter |
| GOOD | ±130 ms | Clean return; valid Smash window |
| EARLY / LATE | ±230 ms | Weak return with seeded aim error |
| MISS / WHIFF | Beyond ±230 ms, or no swing | Ball passes; point to rival |

One swing attempt per incoming ball prevents mashing. A Smash released outside GOOD/PERFECT becomes a weak return; outside the valid window it is a whiff.

**Resolved hit model (`TASK-003`):**
- Ideal contact tick is when the ball crosses the receiver's strike plane after one valid bounce; `predictIntercept` matches the simulation tick and intercept exactly.
- Taps and Smash releases are tick-stamped and queued. Early/Good/Perfect pre-swings wait for the ideal contact tick; late swings resolve at their input tick while the ball is still live. The miss line is at `z = ±3.5` so the full late window can complete before the point resolves (floor contact may still end it first).
- Smash requires ≥120 ms charge and a GOOD/PERFECT release; charge maps to power 0.6–1.0. Under-charged or EARLY/LATE Smash releases become a weak RETURN with `NORMAL` tier.
- Aim is clamped to `x ±0.72`, depth `0.4–1.25` on the opponent half. GOOD/PERFECT shots are clamped and arc-assisted to clear the net. EARLY/LATE shots take seeded placement error (wider bounds allowing out) and lose power.
- Impact-tier mapping: player PERFECT Return vs non-Smash → `PERFECT_RETURN`; player PERFECT Return vs incoming Smash → `PERFECT_COUNTER`; player Smash → `SMASH`; rival Smash → `RIVAL_SMASH`; otherwise `NORMAL`.

### Special Hits
- **Perfect Return:** PERFECT-timed Return against a non-Smash ball. Slight speed and accuracy boost; short impact frame.
- **Smash:** valid charged Smash. Faster, flatter trajectory, strong downward arc, reduced aim assist.
- **Perfect Counter:** PERFECT-timed Return against an incoming rival Smash. Highest return speed, strongest aim assist, cinematic impact frame.
- **Rival Smash:** AI Smash gets a short monochrome telegraph frame and "RIVAL SMASH!" callout to warn the player. No extended side cutaway, so the incoming ball stays readable.

### Racket Auto-Positioning
- The racket predicts the ball's intercept point in the player's strike zone after the first bounce.
- It moves toward that point with capped speed and acceleration — no teleporting — and returns to an idle hover when no ball is incoming.
- The player never steers the racket directly; the player owns timing and aim.
- Racket animation: anticipation lean, wind-up, snap at contact, squash/stretch, overshoot, recoil, and afterimage smear frames.

## 3. Architecture & Core Flow

### System Architecture

```mermaid
flowchart LR
  subgraph IN["Input"]
    KB["Mouse + Keyboard"] --> IA["Input Adapter<br/>raycast aim · tick-stamped commands"]
  end

  subgraph SIM["Deterministic Simulation · 120 Hz · pure TypeScript"]
    IA -->|"Commands"| ME["MatchEngine + rules"]
    LOOP["FixedStepAccumulator · 120 Hz"] --> ME
    AI["Adaptive AI Controller"] -->|"rival intent"| ME
    ME <--> PH["Arcade Physics + Collision"]
    ME -->|"delayed, noisy snapshot"| AI
    ME -->|"point results"| AI
    ME --> EV["Typed Game Events"]
  end

  subgraph PRES["Presentation & Game-Feel Layer"]
    EV --> ID["Impact Director + Time Controller"]
    EV --> CD["Camera Director"]
    EV --> AU["Audio Manager"]
    EV --> HB["HUD Bridge"]
    ID --> FX["Monochrome Frame + Burst FX"]
    HB --> UI["DOM HUD + Screens"]
  end

  subgraph REN["R3F Render World"]
    ID -->|"freeze / slomo"| SC["Toon Scene<br/>Arena · Rackets · Ball"]
    CD --> CAM["Camera Rig"]
    FX --> RP["Render + Impact Pass"]
    SC --> RP
    CAM --> RP
  end

  ME -->|"snapshot + interpolation alpha"| SC
```

**Key rule:** the simulation is the single source of truth. Presentation layers subscribe to events and never mutate physics outcomes.

### Match & Impact Flow

```mermaid
stateDiagram-v2
  [*] --> Menu
  Menu --> Ready: Start Match
  Ready --> Rally: auto-serve launched
  Rally --> HitResolve: racket contact or miss
  HitResolve --> Rally: NORMAL hit
  HitResolve --> Freeze: qualifying impact
  Freeze --> Burst: freezeMs elapsed
  Burst --> Slomo: PERFECT_COUNTER
  Burst --> Rally: other tiers
  Slomo --> Rally: slomoMs elapsed
  Rally --> Point: out / net / double bounce / miss
  Point --> Ready: match not over
  Point --> MatchEnd: score reaches 7
  MatchEnd --> Ready: Rematch
  MatchEnd --> Menu: Quit
```

Pause is allowed during `Ready`, `Rally`, and `Point`; it is deferred during an active impact sequence. Window blur auto-pauses.

### Impact Sequence

Contact -> monochrome freeze -> color burst -> resume.

```text
CONTACT
   |--- FREEZE (B&W, sim paused) ---|- BURST (color, sim paused) -|-- RESUME --|
   0                         freezeMs                       hitStopMs     + slomoMs
```

| Tier | Side | Trigger | Freeze (B&W) | Total hit-stop | Follow-up | Camera / Callout |
|---|---|---|---|---|---|---|
| `NORMAL` | Both | Valid non-qualifying hit | 0 | 20 ms | — | Subtle kick; no callout |
| `PERFECT_RETURN` | Player | PERFECT Return vs non-Smash | 40 ms | 70 ms | — | Quick punch-in; "PERFECT!" |
| `SMASH` | Player | Valid charged Smash | 75 ms | 120 ms | — | Cut to side impact shot under freeze, return to rally; "SMASH!" |
| `PERFECT_COUNTER` | Player | PERFECT Return vs incoming Smash | 130 ms | 180 ms | 140 ms at 0.25x speed | Side close-up + radial speed lines; "PERFECT COUNTER!" |
| `RIVAL_SMASH` | Rival | AI Smash | 35 ms | 55 ms | — | Behind-view punch-in, no cutaway; "RIVAL SMASH!" |

Freeze holds the simulation, racket pose, and ball at contact while the monochrome frame animates. Burst restores color, fires shatter pieces/shockwave/speed lines, and keeps simulation paused briefly. Resume releases the hit-stop; Perfect Counter additionally runs a short slow-motion beat. All durations live in one tuning module.

## 4. Data, State & Asset Strategy

### State Ownership
- **Pure simulation engine:** owns score, phase, ball, rackets, AI, metrics, and all deterministic physics.
- **Zustand store:** only UI-facing snapshots — screen, score, rally count, difficulty meter, callout, settings, match result. No per-frame React state.
- **R3F scene:** reads a read-only simulation snapshot and interpolates between fixed ticks for rendering.
- **Impact Director:** owns presentation timing (`idle | freeze | burst | slomo`), camera shot selection, FX cues, and audio cues.
- **Persistence:** versioned `localStorage` for settings and records, wrapped in safe parsing.

### Core Types (implemented in `src/game/types.ts`)

`TASK-002` implemented the simulation shape; `TASK-003` added racket state and tick-stamped player commands; `TASK-004` added the baseline `AiProfile`, `MatchSession` orchestration (engine + player controller + rival AI + accumulator), and the live input/debug loop. Adaptive metrics (`PerformanceMetrics`) and the changing difficulty scalar arrive in `TASK-009`.

```ts
export interface Vec2 { x: number; z: number; }
export interface Vec3 { x: number; y: number; z: number; }

export type Side = 'player' | 'rival';
export type MatchPhase = 'ready' | 'rally' | 'point' | 'matchEnd';
export type TimingGrade = 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS';
export type ShotType = 'RETURN' | 'SMASH';

export type RacketSwing = 'idle' | 'windup' | 'strike' | 'followThrough';

export interface RacketState {
  side: Side;
  pos: Vec3;
  vel: Vec3;
  target: Vec3;
  swing: RacketSwing;
  smashChargeMs: number;
}

export type PlayerCommand =
  | { type: 'aim'; target: Vec2 }
  | { type: 'swingDown'; atTick: number }
  | { type: 'smashDown'; atTick: number }
  | { type: 'smashUp'; atTick: number };

export interface AiProfile {
  skill: number;
  reactionDelayTicks: number;
  missChance: number;
  weakChance: number;
  perfectChance: number;
  smashChance: number;
}

export type ImpactTier =
  | 'NORMAL'
  | 'PERFECT_RETURN'
  | 'SMASH'
  | 'PERFECT_COUNTER'
  | 'RIVAL_SMASH';
export type BounceSurface = 'table' | 'net' | 'floor';
export type PointReason =
  | 'out'
  | 'net'
  | 'floor'
  | 'second_bounce'
  | 'own_half'
  | 'whiff';

export interface MatchState {
  phase: MatchPhase;
  tick: number;                   // 120 Hz simulation tick
  seed: number;                   // normalized 32-bit seed
  rngState: number;               // deterministic PRNG state
  score: Record<Side, number>;
  server: Side;
  initialServer: Side;
  pointsToWin: number;            // 7
  rallyCount: number;             // hits in current rally, serve = hit 1
  longestRally: number;
  phaseTimerTicks: number;        // ready countdown / point pause
  winner: Side | null;            // set once a side reaches pointsToWin
  lastPoint: PointResult | null;
  ball: BallState;
}

export interface BallState {
  pos: Vec3;
  vel: Vec3;
  spin: Vec3;
  live: boolean;
  lastHitter: Side | null;
  bouncesSinceHit: number;
  lastBounceSide: Side | null;
  isSmash: boolean;               // incoming power-shot flag
  strikeZonePassed: boolean;
  power: number;                  // 0..1
}

export interface PointResult {
  winner: Side;
  loser: Side;
  reason: PointReason;
  score: Record<Side, number>;
  rallyCount: number;
}

export interface HitEvent {
  tick: number;
  side: Side;
  shot: ShotType;
  grade: TimingGrade;
  tier: ImpactTier;
  power: number;                  // 0..1
  contact: Vec3;
  aimTarget: Vec3;
  incomingSmash: boolean;
}

export interface HitInput {
  side: Side;
  aimTarget: Vec2;                // target on opponent half
  shot: ShotType;
  grade?: TimingGrade;
  tier?: ImpactTier;
  power?: number;
}

export type GameEvent =
  | { type: 'serve'; server: Side; tick: number }
  | { type: 'strikeZone'; side: Side; tick: number; intercept: Vec3 }
  | {
      type: 'bounce';
      surface: BounceSurface;
      side: Side | null;
      pos: Vec3;
      tick: number;
    }
  | { type: 'hit'; hit: HitEvent }
  | { type: 'impactEnd'; tier: ImpactTier }
  | {
      type: 'point';
      winner: Side;
      reason: PointReason;
      score: Record<Side, number>;
      tick: number;
    }
  | { type: 'matchEnd'; winner: Side; score: Record<Side, number>; tick: number };
```

**Engine, hit-model & session contract (`TASK-002`–`TASK-004`):**
- `FixedStepAccumulator.advance(frameDeltaMs, step)` runs fixed 120 Hz steps (max 5 per frame, 250 ms frame-delta clamp) and returns `{ steps, alpha }` for render interpolation.
- `MatchEngine.step()` advances exactly one fixed tick. `MatchEngine.drainEvents()` returns and clears queued `GameEvent`s.
- `MatchEngine.applyHit(input)` validates ownership/bounce state, rejects `MISS`, converts weak Smash releases to weak RETURN, calls `solveShot` for aim clamping, seeded EARLY/LATE error, net-clearance arcs, speed/power/spin, and resolves `tier` via `resolveImpactTier` when not supplied.
- `PlayerHitController.update(engine)` runs once per fixed tick after `engine.step()`. It owns the model side of `B-08`: tick-stamped command queue, aim clamping, predicted intercept and contact tick, bounded racket auto-position, smash charge, one swing attempt per incoming ball, and timing resolution.
- `MatchSession` (pure TS) owns `MatchEngine`, `PlayerHitController`, `AiController`, and `FixedStepAccumulator`. `advance(frameDeltaMs)` steps engine → player → rival → drains events; `queuePlayerCommand`, `nextTick`, and `reset(seed)` serve the app layer.
- `AiController.update(engine)` waits for its reaction delay, predicts the intercept, auto-positions the rival racket, and executes a seeded plan (miss / weak early-late / good / perfect / smash) through `engine.applyHit`.
- `predictIntercept(ball, side)` forward-simulates the exact ball physics and matches the engine's `strikeZone` tick/intercept.
- `raycastAimTarget(origin, direction, side)` intersects a world-space mouse ray with the reticle plane and clamps to the opponent's legal target zone.
- The same seed plus the same input stream produces identical state and events; all randomness comes from `rngState` via Mulberry32.

**Debug-loop wiring (`TASK-004`):**
- `src/app/MatchSimulation.tsx` drives `session.advance(delta * 1000)` inside R3F `useFrame`, resets the session per `matchId`, and pushes event-driven HUD snapshots (`serve`, `hit`, `point`, `matchEnd`) into Zustand — never per-frame React state.
- `src/app/MatchInput.tsx` attaches live listeners: canvas pointermove → Three.js camera ray → `raycastAimTarget`; LMB/Space → tick-stamped `swingDown`; RMB/Shift → `smashDown`/`smashUp`; Esc/P → pause toggle; window blur releases a held smash.
- `src/app/MatchScene.tsx` renders live placeholder table, net, ball, table shadow, rackets (`B-01`–`B-04`), and a placeholder aim reticle (`B-08`) directly from session state in `useFrame`.
- `src/ui/MatchOverlay.tsx` composes live `B-07`/`B-10`/`B-14` plus provisional minimal `B-11` pause and `B-13` result overlays with Rematch/Menu actions.
- A DEV-only bridge exposes `window.__ultimatePingpong.session` for the debug loop and browser smoke tests; it is never attached in production builds.
- Deferred: toon arena/rackets (TASK-005), timing ring + impact frames (TASK-006), dynamic camera shots (TASK-007), audio (TASK-008), adaptive AI (TASK-009), full menu/settings/pause/result UX (TASK-010).

### Physics & Arcade Assist
- Fixed **120 Hz** simulation with an accumulator; render interpolation for smoothness; max 5 steps per frame.
- World: Y up; player at +Z, rival at -Z; table centered at origin with a net; strike zones exist on both ends.
- Ball integration: gravity, drag, optional Magnus spin curve; swept collision checks for table, net, floor, and strike-zone crossing.
- **Aim assist:** GOOD/PERFECT returns are solved to the reticle target with a forgiving arc clamp; if the shot would narrowly miss long or hit the net, it is corrected within limits.
- **Error model:** EARLY/LATE adds seeded lateral/target error and power loss. No assist can rescue a MISS.
- **Smash:** faster, flatter arc with stronger speed falloff for aim assist; power scales with charge.
- **Perfect Counter:** fastest legal return, minimal error, strong aim magnetism toward the reticle.
- All tunable values — table dimensions, gravity, timing windows, assists, impact durations, AI ranges, camera limits — live in one tuning module.

**Implemented world model (`TASK-002`):**
- Table: top surface `y = 0`, half-width `0.9`, half-length `1.5`, net height `0.18`, floor `y = -0.75`, ball radius `0.05`.
- Strike plane: `z = ±1.95`; miss line: `z = ±3.5` (extended in TASK-003 so the full 230 ms late window can complete before the ball leaves play; floor contact may still resolve a missed return first). A valid return requires exactly one bounce on the receiver's half; a `strikeZone` event fires when the ball crosses the receiver's strike plane after a valid bounce.
- Point reasons: `out`, `net`, `floor`, `second_bounce`, `own_half`, `whiff`. Floor contact after a valid bounce is a missed return (`floor`); crossing the miss line without a return is `whiff`; failing to land on the table is `out`.
- Serves auto-launch after an 800 ms ready countdown (96 ticks), alternate every 2 points, and count as rally hit 1. Point pauses last 600 ms (72 ticks).
- Deterministic serve variation comes from the seeded RNG; the fixed-step engine has no wall-clock dependency.
- All numbers live in `src/game/tuning.ts` (`SIMULATION`, `TABLE`, `PHYSICS`, `RULES`, `RACKET`, `AI`).

### Adaptive AI

**TASK-004 baseline:** `AiController` uses a fixed skill profile (default `AI.baseSkill = 0.5`): reaction delay ~20 ticks (~167 ms), seeded miss/weak/perfect/smash probabilities derived linearly from `skill`, exact intercept prediction, bounded racket auto-position, and regular `engine.applyHit` shots. It never reads player input or alters physics. Difficulty is not adaptive yet; the HUD shows the profile skill (50%). `TASK-009` adds the performance metrics and bounded adaptive scalar below.

The target adaptive AI perceives through delay and noise; it never reads player input or changes ball physics directly.

| Parameter | Low difficulty (0.15) | High difficulty (0.95) |
|---|---|---|
| Reaction delay | 340 ms | 90 ms |
| Max movement speed | 2.0 units/s | 4.5 units/s |
| Prediction noise | 0.35 | 0.03 |
| Error rate | 0.28 | 0.04 |
| Smash chance | 5% | 55% |
| Corner aggression | 0.15 | 0.85 |

Difficulty scalar `D` starts at **0.45**, stays within **0.15–0.95**, and updates **only at point end**:

- `pointPressure` (35%): player's recent point-win rate, blended with score margin.
- `returnRate` (20%): successful player returns / rallies requiring a return.
- `rallyLength` (15%): average rally hits normalized against an 8-hit target.
- `powerRate` (20%): Perfect Returns + Smashes + Perfect Counters per player hit.
- `timingAccuracy` (10%): GOOD + PERFECT rate.

```text
P = weighted average of metrics          // 0..1
D' = clamp(D + 0.06 * clamp((P - 0.5) / 0.5, -1, 1), 0.15, 0.95)
```

A ±0.05 deadband around `P = 0.5` prevents oscillation. The HUD shows the current intensity so adaptation is transparent, not hidden cheating.

### Asset Strategy
- **No external 3D models or textures in the MVP.** Arena, table, net, rackets, ball, trails, and effects are procedural geometry and shaders.
- **Toon pipeline:** 4-step gradient ramp generated as a small `DataTexture`; rim light; inverted-hull outlines only on hero objects (rackets, ball, table frame); simplified shadows; DPR capped at 2.
- **Impact frame:** scene rendered to an offscreen target, then a fullscreen shader applies luminance threshold, posterization, ink edges, and radial speed lines. Low-quality fallback uses a simpler flash/duotone overlay.
- **Particles/shatter:** pre-allocated pools and instanced meshes; no rigid-body debris simulation.
- **Audio:** synthesized Web Audio SFX — paddle pop, charge riser, smash crack, sub boom, shatter burst, perfect chime, table bounce, net hit, score chimes, UI clicks. Master limiter on the output bus. Audio unlocks on first pointer/keyboard gesture. Optional ambient music can be added later.
- **Fonts/UI:** bundle an open-licensed display font locally; no runtime CDN or remote requests.
- **Security/privacy:** no backend, no accounts, no secrets, no runtime network calls, no user-generated content. Only versioned settings/records in `localStorage`.

### Bottleneck & Risk Mitigations

| Risk | Mitigation |
|---|---|
| React re-render churn during gameplay | Event-driven Zustand slices; R3F reads refs/snapshots; zero per-frame `setState` |
| Frame-rate-dependent physics or hit timing | Fixed 120 Hz simulation; real-time ms timeline for presentation; tick-stamped input |
| Hit-stop corrupting trajectories | Simulation paused by TimeController; input buffered; render loop continues for FX only |
| Impact-frame GPU cost | Reduced-resolution snapshot, simple fullscreen shader, on-demand only, quality fallback |
| Camera hiding the ball | Ball-safe screen rectangle check; hard cuts only under impact frame; Reduced Motion mode |
| GC stutter | Preallocated vectors, pools for particles/shards, no per-frame allocations in the hot loop |
| AI feeling unfair | Delayed/noisy perception, bounded parameters, no input peeking, point-end-only updates, visible meter |
| Audio autoplay/latency | Unlock on user gesture; pooled one-shots; schedule against `AudioContext.currentTime`; limiter |
| Corrupt local data | Schema validation, try/catch, fall back to defaults |

## 5. Screen & Scene Layout — Block IDs

Every major component gets a stable Block ID. Code files carry the matching header comment, e.g. `// [B-07] Score HUD`.

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Arena, table, net, lights, sky, floor pattern | `src/app/MatchScene.tsx` (placeholder; toon `src/render/Arena.tsx` in TASK-005) |
| `B-02` | 3D | Ball, trail, shadow | `src/app/MatchScene.tsx` (placeholder ball + shadow; toon `src/render/Ball.tsx` in TASK-005) |
| `B-03` | 3D | Player racket and swing animation | `src/app/MatchScene.tsx` (placeholder; `src/render/PlayerRacket.tsx` in TASK-005) |
| `B-04` | 3D | Rival racket and swing animation | `src/app/MatchScene.tsx` (placeholder; `src/render/RivalRacket.tsx` in TASK-005) |
| `B-05` | 3D | Camera rig and shot director | static Canvas camera in TASK-004; dynamic `src/render/CameraRig.tsx` in TASK-007 |
| `B-06` | 3D/Post | Impact FX, monochrome frame, shards, speed lines | `src/render/ImpactLayer.tsx` (TASK-006) |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator | `src/ui/ScoreHud.tsx` |
| `B-08` | 3D/DOM | Aim reticle on rival half + timing ring at strike zone | placeholder reticle in `src/app/MatchScene.tsx`; model in `src/game/aim.ts`, `src/game/playerController.ts`; full `AimReticle.tsx`/`TimingRing.tsx` in TASK-006 |
| `B-09` | DOM HUD | Impact callout banner | `src/ui/ImpactCallout.tsx` (TASK-006) |
| `B-10` | DOM HUD | AI intensity meter | `src/ui/AiIntensityMeter.tsx` (shows fixed baseline skill 50% until TASK-009) |
| `B-11` | DOM Overlay | Pause and settings panel | provisional pause modal in `src/ui/MatchOverlay.tsx`; full `src/ui/PausePanel.tsx` in TASK-010 |
| `B-12` | DOM Screen | Main menu | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result | provisional result modal in `src/ui/MatchOverlay.tsx`; full `src/ui/MatchResult.tsx` in TASK-010 |
| `B-14` | DOM Overlay | Controls hint, serve hint, how-to-play | `src/ui/ControlsHint.tsx` |

### Main Menu — `B-12`

```text
+----------------------------------------------------------------------+
| [B-12 MAIN MENU]                        (background: [B-01] showcase) |
|                                                                      |
|                        ULTIMATE PINGPONG                             |
|                     "EVERY HIT IS A CUTSCENE"                        |
|                                                                      |
|                        [ START MATCH ]                               |
|                        [ HOW TO PLAY ]  -> B-14                      |
|                        [ SETTINGS ]     -> B-11                      |
|                                                                      |
|              BEST WIN STREAK: 3   ·   TOTAL WINS: 12                 |
+----------------------------------------------------------------------+
```

### Gameplay HUD — Default Behind-Paddle View

```text
+----------------------------------------------------------------------+
| [B-07 SCORE HUD]                                                     |
|   YOU  ● ● ○ ○ ○ ○ ○       2 — 1       ● ○ ○ ○ ○ ○ ○  RIVAL          |
|                      RALLY 04          SERVE: YOU                    |
|                                          [B-10 AI INTENSITY ▮▮▮▯▯]   |
|                                                                      |
|                    [B-01 ARENA + TABLE + NET]                        |
|                    [B-04 RIVAL RACKET — far end]                     |
|                                                                      |
|                   [B-08 AIM RETICLE on rival half]                   |
|                                                                      |
|                    [B-02 BALL + trail + shadow]                      |
|                   [B-08 TIMING RING at strike zone]                  |
|                 [B-03 PLAYER RACKET — auto-positioned]               |
|                                                                      |
| [B-14 HINT: MOUSE aim · CLICK/SPACE swing · HOLD RMB/SHIFT smash]    |
+----------------------------------------------------------------------+
```

### Impact Frame Moment — `B-06` / `B-09`

```text
+----------------------------------------------------------------------+
| [B-07 SCORE HUD — dimmed, pushed back]                               |
|                                                                      |
|                 [B-06 MONOCHROME IMPACT FRAME]                       |
|          posterized black-and-white scene + ink edges + lines        |
|                                                                      |
|              [B-03 RACKET]   ◉   [B-02 BALL]   (frozen at contact)   |
|                                                                      |
|                  [B-09 "PERFECT COUNTER!"]                           |
|                  [B-10 AI meter — dimmed]                            |
+----------------------------------------------------------------------+
```

### Camera Shots & Safety
- **Default:** `BEHIND_PLAY` — over-the-shoulder, slightly elevated, gentle lateral follow and breathing sway.
- **`HIGH_3Q`:** smooth blend when the ball is high/near the net, improving depth readability.
- **`IMPACT_SIDE`:** low side close-up at contact; entered only under the monochrome frame cover for Smash/Perfect Counter.
- **`POINT_ORBIT`:** short slow arc after a point; continues into the result screen.
- **`MENU_SHOWCASE`:** slow drift around the table behind the menu.
- **Safety:** the ball must stay inside a safe screen rectangle; shots violating it blend out or adjust aim early. Hard cuts happen only during impact-frame cover or point/match transitions. Reduced Motion disables shake and cutaways.

### Pause & Settings — `B-11`

```text
+--------------------------------------------+
| [B-11 PAUSE & SETTINGS]                    |
|                 PAUSED                     |
|           [ RESUME ]                       |
|           [ RESTART MATCH ]                |
|           [ SETTINGS ]                     |
|             Master Volume   ──────●──      |
|             SFX Volume      ────●────      |
|             Reduced Motion  [ ]            |
|             Timing Ring     [x]            |
|             Quality         [AUTO v]       |
|           [ QUIT TO MENU ]                 |
+--------------------------------------------+
```

### Match Result — `B-13`

```text
+--------------------------------------------+
| [B-13 MATCH RESULT]                        |
|              VICTORY!                      |
|              7 — 4                         |
|   Perfect Counters 3 · Smashes 8           |
|   Longest Rally 11 · Final AI Level 62%    |
|   NEW BEST STREAK: 4                       |
|        [ REMATCH ]   [ MAIN MENU ]         |
+--------------------------------------------+
```

### Controls / How to Play — `B-14`

```text
[B-14 CONTROLS & SERVE HINT]
  Move Mouse .......... Aim reticle on rival half
  Click / Space ....... Swing (press timing sets grade)
  Hold RMB / Shift .... Charge Smash, release at contact
  Esc / P ............. Pause
  Timing Ring ......... Press/release inside the white band = PERFECT
  Serve ............... Automatic; alternates every 2 points
```

## 6. Roadmap

The full task checklist, statuses, dates, and backlog live in `ROADMAP.md` (TASK-001 through TASK-017, Phases 0–4). Vertical-slice milestone completes at the end of Phase 1.

## 7. Assumptions Confirmed by Approval
1. Desktop mouse + keyboard only for the MVP; mobile/touch deferred.
2. Both sides are racket-only floating props — no avatars.
3. First to 7 points, single game, automatic serve.
4. Perfect Counter = PERFECT-timed Return against an incoming rival Smash.
5. Rival Smash gets a short monochrome telegraph; full cinematic side cutaways are reserved for player Smash and Perfect Counter.
