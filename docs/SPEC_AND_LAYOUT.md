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
| Match | First to 7 points, single game, one arena, automatic serve alternating every 2 points (defaults; `TASK-014` optional variants: first to 5/7/11, best-of-3 series, starting AI intensity, alternate arena palette) |
| Assets | Procedural geometry/shaders/SFX preferred; free (never paid), openly licensed third-party assets allowed when minimal, license-logged in `docs/ASSETS.md`, and bundled locally; no backend or runtime network calls in single-player |

**Act 2 locked decisions (Master, 2026-12-25 — `TASK-025`–`TASK-031` implemented 2026-12-25):**
- **Platform:** stay on Web + TypeScript (R3F + Three.js + Vite + Zustand); no Unity migration. The pure deterministic `src/game/` simulation is reused on a Node room server.
- **Racket HP:** both sides have 100 HP rackets; every non-PERFECT hit drains HP and every PERFECT hit heals; at 0 HP the racket shatters, the opponent wins the point, and a fresh 100 HP racket starts the next point. A vertical liquid-blood HP bar (`B-17`) tracks beside each racket.
- **Multiplayer:** private room-code 1v1 first (6-character code, no accounts); public server listing ranked/deferred.
- **Hosting:** self-hosted on Master's PC — XAMPP Apache serves the built client (`dist/`), Node runs the WebSocket room server. No paid services/CDNs; single-player stays fully offline.

## 2. Gameplay Specification

### Core Loop
1. `Menu -> Ready -> Rally -> Point -> Ready / Match End`.
2. First to 7 points wins (default; Settings can select first to 5/7/11 and a best-of-3 series, `TASK-014`). One arena per match.
3. Serve is automatic and alternates every 2 points. The server's racket launches the ball; the receiver's first swing starts the interaction.
4. Rally rule: the ball must bounce once on the receiver's half, then be returned before the second bounce. Out, net, floor, second bounce, or a whiff awards the point.

### Controls

| Input | Action |
|---|---|
| Mouse movement | Moves the aim reticle on the rival half; the racket counter-steers opposite the reticle |
| Left click / Space | Swing — timing judged on press; the ball cross flash is an early cue (press a beat after it appears) |
| Hold + release right click / Shift | Smash — racket pulls back while charging (>= 120 ms); release a beat after the early golden/red ball flash; charge scales power |
| Esc / P | Pause |
| F3 (or Backquote) | Toggle debug free-fly camera — detached map survey (`TASK-023`): `WASD` move, mouse look, `Space`/`E` up, `C`/`Q` down, `Shift` boost, `Esc`/`F3` exit |

### Timing & Hit Grades

Ideal swing time is `tSwing = contactTick − 250 ms` (the tick the player should press; physical racket contact happens 250 ms later at `contactTick`). The vertical + horizontal ball flash is an **anticipatory cue** (`TASK-020C`): it peaks `RULES.timingFlashLeadMs = 200 ms` before `tSwing` (i.e. `contactTick − 450 ms`) and fades out 50 ms before `tSwing`, so the player reads the flash and strikes a beat later. The flash is gold normally and turns red when the incoming ball is a rival Smash (`ball.isSmash && lastHitter === 'rival'`).

| Grade | Window around `tSwing` | Result |
|---|---|---|
| PERFECT | ±45 ms | Maximum accuracy/power; qualifies for Perfect Return or Perfect Counter |
| GOOD | ±95 ms | Clean return; valid Smash window |
| EARLY / LATE | ±200 ms | Weak return with seeded aim error |
| MISS | Beyond ±200 ms, or no swing | Racket hitbox contact → weak shank (net or own half); racket out of reach → ball passes |

One swing attempt per incoming ball prevents mashing. A Smash released outside GOOD/PERFECT becomes a weak return. A mistimed contact is still a physical hit — it shanks into the net or the hitter's own half. The ball only passes untouched when the racket hitbox is out of position.

**Resolved hit model (`TASK-003`, revised in `TASK-005A`):**
- Ideal contact tick is when the ball crosses the receiver's strike plane after one valid bounce; `predictIntercept` matches the simulation tick and intercept exactly. Timing is graded against `idealSwingTick = contactTick − RULES.swingLeadTicks` (30 ticks = 250 ms), so valid LATE presses still arrive before physical contact.
- Racket auto-position target = intercept with `x` shifted opposite the aim reticle: `intercept.x − aim.x × RACKET.aimCounterSteer` (0.62). With `RACKET.contactRadius` = 0.40, extreme aim can pull the racket off the ball and cause a true miss.
- At `contactTick`: racket hitbox overlaps the intercept → physical contact; valid timing returns via `applyHit`, bad/no timing shanks via `applyMishit`. Hitbox does not overlap → ball passes untouched. One swing attempt per ball.
- Smash requires ≥120 ms charge and a GOOD/PERFECT release; charge maps to power 0.6–1.0. Under-charged or EARLY/LATE Smash releases become a weak RETURN with `NORMAL` tier.
- Aim is clamped to `x ±0.72`, depth `0.4–1.25` on the opponent half. GOOD/PERFECT shots are clamped and arc-assisted to clear the net. EARLY/LATE shots take seeded placement error (wider bounds allowing out) and lose power.
- Impact-tier mapping: player PERFECT Return vs non-Smash → `PERFECT_RETURN`; player PERFECT Return vs incoming Smash → `PERFECT_COUNTER`; player Smash → `SMASH`; rival Smash → `RIVAL_SMASH`; otherwise `NORMAL`.
- **Mishit (`applyMishit`):** emits a `hit` event with `grade: 'MISS'`, `tier: 'NORMAL'`, `power: 0.1`; the ball is struck softly into the net (`kind: 'net'`) or back onto the hitter's own half (`kind: 'own_half'`), so the opponent wins the point. Deterministic via the engine RNG. `TASK-016`: the net-target height is `TABLE.topY + TABLE.netHeight × 0.62` so drag cannot drop the ball onto the table edge right before the net — net mishits now cross the net plane inside the net span and are ruled `net` faults (verified end-to-end in `regression.test.ts`).
- **Feel tuning (`TASK-012`):** timing windows, swing lead, racket hitbox, aim counter-steer, impact-tier freeze/hit-stop/slomo timelines, and the preferred-marker reward were reviewed and retained as specified then; `TASK-020B` later tightened the timing windows to 35/95/200 ms (see Playtest revisions below). EARLY/LATE seeded error maxima narrowed slightly to lateral `0.20` / depth `0.27` (still able to push a corner-aimed shot out, just less punishing); racket follow-through settles in 10 ticks (was 14) so the swing returns to idle and `smashChargeMs` clears sooner.

**Playtest revisions (`TASK-005B`):**
- **Racket facing:** both racket heads face the ball/opponent — player blade normal toward −Z, rival toward +Z — with a 0.25 rad yaw toward the side camera so the hitting face stays readable. Blade thickness increased to 0.075 for a stronger edge silhouette.
- **Smash pull-back:** the racket charge ring is removed. While holding Smash the racket pulls back up to 0.48 units along its away-from-table axis (+Z for player), tilts back, and lunges 0.12 toward the table at the strike. Achieved `smashChargeMs` is retained through windup/follow-through so the pull-back holds until contact, then clears when the swing settles.
- **Golden timing flash:** the contracting rings are removed. Instead a camera-facing vertical + horizontal golden flare radiates from the ball around `idealSwingTick` (four bars with a 0.18 centre gap so the ball stays visible). A faint ramp starts 14 ticks early, full brightness holds for ±2 ticks at the ideal tick, then fades out by tick −18 (before contact at −30). HDR core color + additive glow layers feed selective bloom via `EffectComposer` + `Bloom` (`luminanceThreshold 1.05`, `mipmapBlur`, `intensity 1.15`, `radius 0.72`). `TASK-011` adds ink backing bars behind the flare for contrast over bright sky/grass and strengthens the pre-ramp (0.46 intensity, 0.62 length factor) without changing the timing windows; `TASK-020B` supersedes the ink bars with soft additive shader beams + a central halo and stronger bloom (see below).

**Playtest revisions (`TASK-020B`):**
- **Tighter timing windows:** PERFECT ±45 ms (5 ticks), GOOD ±95 ms (11 ticks), EARLY/LATE ±200 ms (24 ticks), MISS beyond ±200 ms; swing lead stays 250 ms (`RULES.perfectWindowMs/goodWindowMs/validWindowMs`). AI plans sample the same tick windows deterministically. (`TASK-020F` widened PERFECT from ±35 ms to ±45 ms.)
- **Dramatic golden timing flash:** ink backing is removed. Three shared draw calls draw a soft additive tapered HDR core (RGB `5.2, 3.65, 1.3`) over a warm low-energy glow (RGB `1.75, 0.78, 0.14`, luminance under the 1.05 bloom cut) plus a central amber-gold halo around the ball (`TIMING_FLASH` in `src/render/timingFlashStyle.ts`). Beams span 3.3 units horizontally / 2.3 units vertically with a 0.14 centre gap; 14-tick quadratic pre-ramp, full ±2-tick hold, fade by tick −18. Selective bloom rises to `intensity 1.4`, `radius 0.82`, `luminanceSmoothing 0.16`.
- **Golden hit sparks:** perfect hits fire pooled HDR gold diamond sparks on burst (`PERFECT_RETURN` 22, `PERFECT_COUNTER` 38, pool max 40) in outward arcs with gravity, drag, and per-spark twinkle; hidden under Reduced Motion; no per-frame allocations.
- **Metallic perfect-hit SFX:** `perfectClash` (0.8 s) and `counterClash` (1.1 s) replace the bell-like chimes with dense inharmonic metal modes (425–7944 Hz), detuned beating shimmer, a crisp high-passed noise transient, and a short low body thump. Perfect-hit volumes are lowered (`paddlePop` 0.5, `perfectClash` 0.46, `counterClash` 0.54, `smashCrack` 0.58; `hitThump` 0.24/0.34; burst `boom` 0.38/0.72, `shatter` 0.24/0.6, counter chime layer 0.2). The reference audio was used only for spectral inspiration; no external audio is bundled. (`TASK-020F`/`TASK-020G` supersede these synthesized clashes with the bundled Master-provided perfect samples — see below; the synth recipes remain decode-race fallbacks.)

**Playtest revisions (`TASK-020C`):**
- **Anticipatory timing flash:** the visual flash is offset earlier than the press timing. `RULES.timingFlashLeadMs = 200` (`timingFlashLeadTicks = 24` at 120 Hz); `getTimingFlashTicksLeft(idealSwingTick, currentTick, leadTicks)` puts the flash peak at `idealSwingTick − 24` ticks. The 14-tick pre-ramp starts ~317 ms before the press, the ±2-tick full flash peaks 200 ms before, and the 18-tick fade ends 6 ticks (50 ms) before `idealSwingTick`. Level press grading still resolves against `idealSwingTick`; Coach Hints and How to Play tell the player to press/release a beat after the flash.
- **Red smash flash:** when `ball.isSmash && ball.lastHitter === 'rival'`, `TimingFlash` swaps to the red palette (`TIMING_FLASH_PALETTES.red`: core `5.4/1.55/1.05`, halo `4.8/1.05/0.62`, glow `1.75/0.3/0.16` under the bloom cut) so an incoming Rival Smash is unmistakable.
- **Comet trail (`B-02`):** any `ball.isSmash` ball (player/rival Smash and Perfect Counter) hides the small puff trail and renders a billboarded procedural comet plume (`src/render/cometTrailStyle.ts` + `CometTrail.tsx`, 2 draw calls): white-hot head → orange → magenta → violet fringe with noise filaments, bright comet flecks, and a glowing additive head. Length scales 0.85→1.95 units with speed (≥ 0.6 visible, full at 9.5), width 0.58, head glow 0.82; HDR colors feed selective bloom. Reduced Motion freezes the flame time; zero per-frame allocations.
- **Fiery rival aura (`B-04`, superseded by `TASK-020D` below):** `TASK-020C` replaced the hex rings with a billboarded flame shader; `TASK-020D` restored the hex-ring style with added bloom glow per Master's playtest notes.

**Playtest revisions (`TASK-020D`):**
- **Rival aura restored + extra flare (superseded for the aura by `TASK-020E` below):** back to the readable hex-ring style — normal-blended saturated red core glow (`#ff2f1e`, radius 0.47) + counter-rotating inner/outer hex rings (`#ff1b12` 0.48–0.6, `#d10f0c` 0.7–0.76) + ink backing (`0.455–0.62`, opacity 0.35) — boosted with HDR red glow duplicates, a soft radial bloom halo, and a slightly stronger scale/pulse ramp. `TASK-020E` removes those extra bloom layers and restores the exact pre-TASK-020 aura.
- **Flowing, dimmer comet trail (`B-02`):** the rigid velocity-aligned quad is replaced by a history-sampled ribbon (`cometTrailStyle.ts` + `CometTrail.tsx`): a 48-sample ring buffer records recent ball positions every 12 ms while the ball moves; each frame a 14-point camera-facing tapered ribbon is rebuilt along the recorded path (sampled backwards by age over `getCometTrailDuration(length, speed) = clamp(length / speed, 0.1, 0.32)` s) with two neighbor-smoothing passes, so bounces and direction changes curve and flow instead of tilting/flipping instantly. History time advances only while the ball moves, so the trail holds its shape during hit-stop freezes. Palette is much dimmer: only the head core (`[1.7,1.1,0.62]`, luminance ~1.19) crosses the bloom cut; halo (`[1.15,0.36,0.08]`), orange (`[1.35,0.36,0.07]`), magenta (`[0.82,0.14,0.52]`), and violet (`[0.2,0.24,0.82]`) stay below it; intensity 0.55–0.72, head intensity 0.55, head size 0.68. Zero per-frame allocations; Reduced Motion freezes flame time/flicker.

**Playtest revisions (`TASK-020E`):**
- **Rival aura reverted to pre-TASK-020 original:** removed the `rivalAuraStyle.ts` HDR glow duplicates/radial halo and restored `RivalRacket.tsx` to its original TASK-008A implementation — normal-blended saturated red core glow (`#ff2f1e`, radius 0.47, opacity `(0.18 + 0.16 × pulse) × rage`), counter-rotating inner hex ring (`#ff1b12`, 0.48–0.6, opacity `(0.72 + 0.26 × pulse) × rage`), outer hex ring (`#d10f0c`, 0.7–0.76, opacity `(0.3 + 0.3 × (1 − pulse)) × rage`), ink backing ring (`0.455–0.62`, opacity 0.35), `rage = 0.65 + 0.35 × progress`, `pulse = 0.5 + 0.5 × sin(elapsed × (13 + 12 × progress))`, scale `0.94 + 0.14 × progress + 0.1 × pulse`, ring rotation speeds `1.4 + 2.2 × progress` / `−1.1`. No flame shader, no HDR glow layers, no halo, no `rivalAuraStyle` module. Timing flash (early/red), comet trail, timing windows, audio, and all other TASK-020 work are unchanged.

**Playtest revisions (`TASK-020F`):**
- **Wider PERFECT window:** `RULES.perfectWindowMs` widened `35 → 45` ms (PERFECT now ±5 ticks instead of ±4); GOOD (±95 ms), EARLY/LATE (±200 ms), and swing lead stay unchanged, and the AI plans sample the same windows.
- **Bottom timing gauge (`B-07`):** a horizontal gold→cyan gradient bar (`TimingGauge.tsx`, `src/app/timingGauge.ts`) appears at the bottom of the HUD exactly when the golden flash sequence starts (same `idealSwingTick − RULES.timingFlashLeadTicks − TIMING_FLASH.preTicks` approach), and stays until the player swings or the incoming ball resolves. A slider sweeps left→right driven per frame by requestAnimationFrame with direct DOM writes (no per-frame React state); it turns gold at the centre — the ideal press — where the PERFECT window maps to the gold centre band. Only shown for the golden cue (hidden for rival-Smash red flashes, while paused/impacted, or when the Timing Flash setting is off); `aria-hidden` (the visual flash is likewise not announced). Reduced Motion keeps the gauge functional (the slider follows simulation time; only the opacity fade is disabled by the global motion-reduction CSS).
- **Exact parry audio on perfect hits:** `AudioManager` gains `registerSample`/`loadSample`/`playSample` (decode + cache a bundled local buffer, same-origin import, no runtime network/CDN fetch) and `playHit` plays the bundled `melee_parry_success.mp3` for `PERFECT_RETURN`/`PERFECT_COUNTER`, falling back to the synthesized `perfectClash`/`counterClash` only until the sample finishes decoding. Logged in `docs/ASSETS.md` (Master-provided; license unverified). (Superseded by `TASK-020G` below, which gives perfect return and Perfect Counter their own Master-provided MP3s.)

**Playtest revisions (`TASK-020G`):**
- **Master-provided event samples:** three bundled local MP3s now own the signature hit sounds — `smash.mp3` (from `Smash.mp3`) plays for both the player's `SMASH` and the rival's `RIVAL_SMASH`; `perfect.mp3` plays for a normal `PERFECT_RETURN`; `perfect_counter.mp3` (from `Perfect counter.mp3`, byte-identical to the previous parry MP3) plays for `PERFECT_COUNTER`. `PERFECT_RETURN`/`PERFECT_COUNTER`/`SMASH`/`RIVAL_SMASH` no longer stack the old `paddlePop`/`smashCrack`/`rivalSmash` effects on top of the provided samples; the low `paddleThump` body layer remains under every valid hit. Optional per-tier volumes: Smash 0.62 (rival 0.56), Perfect Return 0.72 (fallback clash 0.46), Perfect Counter 0.42 (fallback counter 0.54).
- **General SFX upgrade (CC0 Freesound recordings):** replaces the synthetic palette for tactile/core sounds with free CC0 recordings (logged in `docs/ASSETS.md`): paddle hit for `paddlePop` + `serve` (269718, 4.9★), table bounce `tableBounce` (414461, 5.0★), tiled-floor bounce `floorBounce` (529788, 5.0★), net impact `netHit` (788265, 4.7★), weak mishit `shank` (418556, 4.7★, played at ×0.84 rate), UI click/back `uiClick`/`uiBack` (671105 5.0★, 418231 4.8★), real metal bell for `scorePlayer`/`scoreRival` (549897, 5.0★; rival pitched at 0.78×), descending real-bell `matchLose`, recorded fanfare `matchWin` (677859, 4.8★), and real glass smash for `shatterBurst` (848312, 5.0★). `AudioManager.loadSample` registers each file under its `SfxId` (or special sample id), `play` prefers the decoded recording and falls back to the synthesized recipe until decode completes or if decoding fails; shared URLs (serve/paddle, score player/rival) decode once. `AudioDomSync` loads all bundled samples after the first gesture. No runtime network/CDN fetches.

### Optional Variants (`TASK-014`, confirmed by Master 2026-12-25)

All variants are persisted settings in the shared `B-11` Settings panel; defaults preserve the classic first-to-7 single game at 45% adaptive AI with the original Nordic palette. Timing windows, hit model, physics, and rules are otherwise unchanged.

- **Starting AI intensity selector (`startingAi`):** Rookie 25% / **Balanced 45% (default)** / Veteran 70% / Legend 90% (`AI.startingLevels`). On every round start `MatchSimulation` calls `session.setInitialDifficulty(...)`, which sets the adaptive tracker's starting scalar `D` for the reset (and the rival profile via `createAdaptiveAiProfile(D)`); adaptive point-end updates continue from there. `B-10` displays the live scalar starting at the selected level.
- **Match-stat variants — match length (`matchLength`):** Rapid · First to 5 / **Standard · First to 7 (default)** / Marathon · First to 11 (`RULES.matchLengths`). On round start `MatchSimulation` calls `session.setPointsToWin(...)` so the `MatchEngine` uses the selected target score; `B-07` pips and the SR score summary follow `pointsToWin`, and the snapshot syncs the live engine target.
- **Best-of-3 hook (`matchFormat`):** **Single Match (default)** / Best of 3 (`RULES.seriesWinsNeeded = 2`). Each round is a full match with the selected length/AI. After a non-deciding round the store increments `seriesRoundsPlayer`/`seriesRoundsRival` without touching local records; `B-13` shows `BEST OF 3 · ROUND N`, `ROUND WON!`/`ROUND LOST`, the round score, `ROUNDS · p — r`, the round stats, and **Next Round** (`startNextRound` — new `matchId`, simulation reset, series score and settings preserved) plus Main Menu. When a side reaches 2 round wins the series is decided: `B-13` shows `SERIES COMPLETE · BEST OF 3`, `VICTORY!`/`RIVAL WINS`, `SERIES WON/LOST · p — r`, the deciding round's stats, the streak, and **Rematch** (`startMatch` starts a new series) / Main Menu; only then do `matchesPlayed`/`wins`/`winStreak`/`bestStreak` update and persist. Settings apply at the next round start.
- **Alternate arena palette (`arenaPalette`):** Nordic Classic (default, identity) / Violet Dusk / Ember Dawn. Pure render-only tint tables `ARENA_PALETTES` in `src/render/dayNight.ts` are applied inside `computeDayNightInto` after the base day-night colors: `sky` tints fog, zenith, clouds, and hemisphere sky; `sun` tints sun light and disc; `water` tints lake water and smoke (clamped to `[0, 1]`). Ambient, hemisphere ground, and moon are never tinted, so firelit nights stay warm and playable and `classic` is byte-identical to the original look. The setting applies live (`NordicWorld` passes it each frame; `GodRays`/`Arena` read the shared snapshot).

### Racket HP / Durability (`TASK-025`–`TASK-027`, Act 2 — `TASK-025`, `TASK-026`, and `TASK-027` implemented 2026-12-25, Master-approved 2026-12-25)

Both the player and the rival wield a racket with **100 HP** (`RACKET_HP.maxHp = 100`). Racket HP is pure simulation state in `src/game/` (deterministic, tick-stamped, event-driven); presentation only reads snapshots and events. The mechanic applies identically to player and rival, in single-player and online 1v1.

| Outcome of the side's swing/attempt | HP change |
|---|---|
| PERFECT contact | **+8** (clamped at 100) |
| GOOD contact | **−4** |
| EARLY / LATE contact | **−8** |
| Shank (mistimed contact) or failed/no-contact return (ball passes on that side) | **−12** |
| Smash contact (any valid Smash tier) | **−6 extra**, stacked on the grade change (PERFECT Smash = +8 − 6 = **+2** net) |

- **Break rule:** when a side's HP reaches **0** (≤ 0 after applying the change), the racket shatters immediately: a `racketBreak` event fires, the **opponent wins the point immediately** (the rally ends even if the ball was still in play) with point reason **`racket_break`**, and a fresh **100 HP** racket starts for the broken side on the next point. If both sides somehow reach 0, hit resolution order decides (only the acting side's racket changes on a contact).
- **Application order (`TASK-025`):** each event's `delta` is the actual clamped change (`newHp − oldHp`); the primary grade change is applied first (`[0, 100]`), then the `smash_cost` −6 event is applied separately. Thus a PERFECT Smash below the cap nets **+2** (two `racketHp` events: `perfect`, `smash_cost`), while at 100 HP the heal clamps to 0 and the Smash still costs 6 (94 HP). If the grade change already reaches 0, the racket breaks immediately and no `smash_cost` event is emitted. Contact events order as `hit` → `racketHp` → (`racketBreak`) → `point`; failed-return events order as `racketHp` → (`racketBreak`) → `point`.
- **Missed return:** `whiff`, `floor` (valid bounce), and `second_bounce` award the point to the last hitter and apply `missed_return` −12 to the receiver (the loser). A point lost on the hitter's own fault (`net`, `out`, `own_half`, or a shank) takes only that hit's drain — no extra failure penalty.
- **Persistence:** HP carries across points within a round/series (heals bank, misses accumulate). Both rackets reset to 100 at the start of every round/series (`MatchEngine.reset` / `MatchSession.reset`), emitting `round_reset` for both sides (queued and delivered on the next advance for sessions); a break resets only the broken side's racket at the next point via `break_reset` (+100). Auto-serve is not a graded hit and never changes HP. A point already lost via EARLY/LATE out/net or a shank takes only the hit's drain (no extra failure penalty). If a break ends the match, no next-point reset fires (the result screen shows the shattered 0 HP bar; a new round resets both to 100).
- **Events:** typed `racketHp` events carry `{ side, hp, delta, cause, tick }` (causes: `perfect`, `good`, `early_late`, `shank`, `missed_return`, `smash_cost`, `break_reset`, `round_reset`) and `racketBreak` carries `{ side, tick, cause }`; presentation, audio, and `B-17` consume them. `MatchState.racketHp` exposes both current values.
- **Determinism:** the HP economy consumes no randomness of its own; the golden full-match digest was deliberately updated in `TASK-025` (`bea7f254` → `55fa51a3`, now hashing `racketHp`/`racketBreak` events; recorded in `docs/CHANGELOG.md`). Tuning lives in `RACKET_HP` in `src/game/tuning.ts` (`maxHp 100`, `perfectHeal 8`, `goodCost 4`, `earlyLateCost 8`, `shankCost 12`, `missedReturnCost 12`, `smashCost 6`).
- **AI:** the rival follows the same HP rules and events; no HP-targeted AI decision changes are required in `TASK-025` (optional HP-aware risk/reward AI remains an unscheduled follow-up and was not requested for `TASK-031`).
- **Online:** in room-code 1v1 both sides are human players; the server applies the same HP rules, and the local `B-10` AI intensity meter is replaced by connection status (`B-18`).

**Racket HP feedback (`TASK-027`, implemented 2026-12-25):**
- **Callouts & HP cue strip (`B-09`):** a racket break shows `RACKET BROKE!` in the main callout banner with the `danger` tone (overrides any hit callout); low HP never overwrites impact callouts. A compact HP cue strip sits below the HUD aligned to the affected side: `+N HP` (heal, mint), `+N HP` (refill/reset, gold), `−N HP` (drain, coral), and `RACKET LOW! −N HP` (warning, crimson) when a damage event crosses from above 30 HP to ≤ 30 HP and > 0. Cues auto-clear after `HP_CUE_DURATION_MS = 1100` ms and are `aria-hidden` (SR gets dedicated announcements). Clamped PERFECT at full HP (delta 0) emits no cue/announcement; zero-delta resets are silent.
- **Shatter debris/splash FX (`B-06`):** `RacketHpFeedbackLayer` watches the store's per-side break counters and fires a pooled burst at the broken vial: expanding ring (normal blending, reduced 1.02 scale), instanced glass/ink/gold/crimson shards + crimson/light blood droplets with gravity/drag/tumble. Deterministic per burst sequence, zero per-frame allocations; high quality 18 shards + 14 droplets, low quality 9 + 7; 640 ms lifetime. Reduced Motion shows only the ring (debris hidden). Hidden on menu/debug-fly/result and synced across match changes.
- **Audio (`TASK-027`):** new `SfxId`s `hpHeal` (warm rising chime), `hpDrain` (downward thunk), and `racketShatter` (wood snap + glass shard synth recipe). `AudioController` aliases `racketShatter` to the bundled CC0 `glass_smash.mp3` recording (shared URL decode with `shatterBurst`; synth fallback until decoded/offline). `AudioManager.handleGameEvent` cues `hpHeal` for PERFECT heals (softer at full HP) and positive resets, `hpDrain` for damage (softer for Smash cost), and `racketShatter` for breaks, panned by side; layered under hit sounds.
- **Onboarding (`B-14`):** first-rally coach hints now run `timing → marker → smash → hp`; `COACH_HINTS.hp` explains 100 HP, +8 PERFECT heals, drains, and the 0-HP break. The HP hint retires once the player lands a PERFECT heal or their racket breaks (`OnboardingState.hpLearned`). The How-to-Play modal adds a **Racket HP** row with the full HP economy and break rule.
- **Screen reader:** `ScoreHud` keeps persistent live regions — polite for score summary, heal/damage/reset/low warnings (`Your racket healed 8 HP (92 HP).`, `Your racket took 12 damage (76 HP).`, `Rival racket restored to 100 HP.`, `Your racket is low: 28 HP.`), and assertive for breaks (`Your racket broke! Rival wins the point.` / `Rival racket broke! You win the point.`). Color-independent: fill height, four tick marks, cracks, explicit +/− cue text, and numeric SR values all carry state; ink-backed cues stay contrast-safe under high-contrast and Reduced Motion (animations disabled).

### Special Hits
- **Perfect Return:** PERFECT-timed Return against a non-Smash ball. Slight speed and accuracy boost; short impact frame.
- **Smash:** valid charged Smash. Faster, flatter trajectory, strong downward arc, reduced aim assist.
- **Perfect Counter:** PERFECT-timed Return against an incoming rival Smash. Highest return speed, strongest aim assist, cinematic impact frame.
- **Rival Smash:** AI Smash gets a red windup aura around the rival racket before contact (TASK-008A: pulsing red hex rings + core glow from plan selection until contact, driven by `AiController.smashTelegraph`/`smashTelegraphProgress`), plus a short monochrome telegraph frame and "RIVAL SMASH!" callout at contact. No extended side cutaway, so the incoming ball stays readable.

### Racket Auto-Positioning
- The racket predicts the ball's intercept point in the player's strike zone after the first bounce, then counter-steers opposite the aim reticle.
- It moves toward that point with capped speed and acceleration — no teleporting — and returns to an idle hover when no ball is incoming.
- **Idle counter-steer tracking (`TASK-008A`):** when no ball is incoming the player racket's idle target keeps the same counter-steer mapping (`x = −aim.x × RACKET.aimCounterSteer`) instead of freezing at center, so the racket keeps following the mouse side-to-side during ready, outgoing rallies, and point pauses. Targets are a pure function of aim (no cumulative drift).
- **Preferred mouse position (`TASK-008A`–`008C`, `TASK-011`, `B-08`):** a compact gold diamond marker (`AIM`: `markerInnerRadius 0.075`, `markerOuterRadius 0.105`, `markerCoreSize 0.045`) relocates deterministically to a random spot on the rival half each player turn (`getPreferredMarkerTarget(seed, turn)`; spawn `x ∈ [-0.58, 0.58]`, depth `0.48–1.18`). The lateral bound keeps the counter-steered racket offset ≤ 0.36 < `RACKET.contactRadius`, so aiming at the marker stays physically reachable. When the turn changes, the marker hops in an eased arc (`moveDurationMs 360`, `moveHopHeight 0.28`), spins once, pops in scale, and leaves a gold landing ripple at the destination. The reticle turns gold only while its aim point is inside the current marker radius (`isAimAligned(aim, marker)`, 2D distance), `TASK-011` adds an optional `bold` reticle style (outer gold lock ring + 1.09× scale-up + stronger ink backing/ink-backed ticks so alignment reads by shape + scale + color), while `TASK-011B` keeps the default reticle `minimal` (the clean pre-TASK-011 ring, slim ticks, no ink backing/lock ring, gold + 1.06× scale-up when aligned) and lets the player configure reticle style (`minimal`/`bold`) and size (60%–160%) in Settings; the marker itself gets a wider ink diamond backing and ink-backed core. Mouse aim updates in ready/point/rally except during active impact cutaways or `matchEnd`.
- **Preferred-marker reward (`TASK-008B`/`008C`):** the player hit captures `aimPrecision = getPreferredAimPrecision(aim, preferredMarker)` (1 dead-center, falling to 0 at the marker edge, 0 outside) into `HitInput`/`HitEvent`/`BallState.aimPrecision`. The next rival return uses `getEffectiveAiMissChance(profile.missChance, precision)`: pinning the reticle on the current marker raises the AI's miss chance by an absolute 5–10 percentage points (`AI.preferredMissBonusMin 0.05`, `preferredMissBonusMax 0.10`), graded from +5% at the marker edge to +10% dead-center. Serves and mishits reset precision to 0; the bonus applies only to the immediately following rival return and stays deterministic per seed + inputs. Marker placement is also deterministic per seed + turn and does not consume the physics RNG.
- The player never steers the racket directly; the player owns timing and aim. Aiming far to one side pulls the racket to the other, trading placement for contact safety.
- Collision: a ball inside the racket hitbox at `contactTick` always makes physical contact (valid return or shank); outside the hitbox it passes, creating a true missed-ball fail.
- Racket visual: floating handleless head whose blade faces the opponent (player −Z, rival +Z, slight camera yaw). Animation: hover, charge pull-back along the away axis, wind-up, forward lunge/strike, follow-through, squash/stretch, recoil; handles may return later as extra detail.
- **Rival Smash warning (`TASK-008A`, original look restored `TASK-020E`, `B-04`):** when the AI's plan is a Smash, a pulsing red hexagonal aura (core glow + two rotating rings + ink backing, normal-blended saturated red) flashes around the rival racket from plan selection until contact, with pulse/scale/intensity ramping via `smashTelegraphProgress` (`RivalRacket.tsx`). The timing flash turns red and the incoming ball trails a comet when the smash launches.
- **Timing flash (`B-08`, replaces the rings in TASK-005B; redesigned TASK-020B; early cue + red variant TASK-020C):** a billboarded vertical + horizontal soft additive HDR flare (tapered core + warm glow + central halo, no ink backing) emits from the ball with a clear 0.14 centre gap. The flash is an early cue: it peaks 200 ms before `idealSwingTick` (`RULES.timingFlashLeadTicks = 24`), with a 14-tick quadratic pre-ramp and 18-tick fade ending 50 ms before the ideal press; selective bloom (`intensity 1.4`, `radius 0.82`) makes it flare dramatically. Gold normally, **red** when the incoming ball is a rival Smash (`TIMING_FLASH_PALETTES.red`). Hidden when the player swings, contact resolves, the game is paused, or an impact sequence is active.
- **Smash charge cue:** holding Smash visibly pulls the racket back (up to 0.48 units) and tilts it; release winds up and snaps forward at contact. No circular charge ring is shown.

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

**Implemented (`TASK-006`):** `ImpactDirector` (`src/app/timeController.ts`) runs the real-ms timeline from `IMPACT.tiers` in `src/game/tuning.ts`. `MatchSimulation` holds the session delta at 0 during freeze/burst and applies `slomoScale = 0.25` during the Perfect Counter beat; tick-stamped input queued during hit-stop resolves on resume. `Pause` toggles during an active sequence are deferred and applied when it ends. Freeze/burst visuals come from a fullscreen `ImpactFrameEffect` inside the existing `EffectComposer` buffer (posterized ink/paper duotone, ink edges, radial speed lines from the projected contact, white snap, accent burst flash) plus pooled 3D shards, a shockwave ring, and 3D speed lines fired on burst (`IMPACT.burstFxMs = 420`). Callouts come from the `IMPACT` tuning table via `B-09` (visible `IMPACT.calloutMs = 900`, auto-cleared; `NORMAL` has none). Restricted Motion removes speed lines and softens the burst flash; callouts stay visible without animation. Mistimed shanks use a muted ink accent with no callout. **FX density polish (`TASK-012`):** `NORMAL` and shank hits fire no speed lines (clean readable contact), `PERFECT_RETURN` 8 shards / 5 lines, `SMASH` 16 / 8, `RIVAL_SMASH` 9 / 4, `PERFECT_COUNTER` 20 / 11 (pool max 24 / 12); flash strengths and shard scales keep Perfect Counter strongest. **Golden sparks (`TASK-020B`):** perfect hits also fire pooled HDR gold diamond sparks (`PERFECT_RETURN` 22, `PERFECT_COUNTER` 38, pool max 40) at burst with outward arcs, gravity, drag, and twinkle; hidden under Reduced Motion.

### Online 1v1 & Self-Hosting (Act 2, `TASK-028`–`TASK-031` implemented 2026-12-25)

- **Topology:** a self-hosted **Node room server** (`server/`, TypeScript + `ws`, MIT-licensed dependency, free) runs authoritative 120 Hz matches by importing the pure `src/game/` simulation directly (no Three.js/React/DOM on the server). The static web client (served by XAMPP Apache from Master's PC) connects only when the player enters online play; **single-player remains 100% offline with zero network calls**.
- **Room flow:** Main Menu → Play Online (`B-18`) → Create Room (server allocates a 6-character uppercase code from an unambiguous alphabet) or Join Room (enter code or open `?room=CODE`). Two players max; host/guest roles; both ready → server starts the match with a server-owned seed and the standard first-to-7 single rules plus `RACKET_HP`. No accounts, no database, no paid services.
- **Protocol (`src/net/` + `server/` shared types):** versioned JSON (or compact binary later) over WebSocket. Client → server: tick-stamped inputs (`aim` vector clamped to the aim bounds, `swing`, `smashDown`, `smashUp`, `pauseRequest`, `ready`, `rematch`, `leave`) validated and rate-limited server-side. Server → client: compact match snapshots (~20–30 Hz by default: tick, phase, score, rally, server, ball, both rackets, both HP values) + ordered event stream (hits with grades/tiers, `racketHp`, `racketBreak`, `point`, `ready`, `matchEnd`), plus room/lobby/ping/heartbeat messages. Client renders snapshots with interpolation and local own-racket/aim prediction; the server is the only authority for physics, timing grades, rules, HP, and score.
- **Disconnects & housekeeping:** heartbeat + timeouts, reconnect grace (e.g., 20–30 s) with the match paused or forfeited on expiry (final policy in `TASK-028`/`029`), room TTL and cleanup, and host/guest leave handling. Input validation prevents malformed or out-of-bounds commands.
- **Hosting:** XAMPP Apache serves the built `dist/` over LAN (e.g., `http://<lan-ip>/ultimate-pingpong/`); the Node server listens on a separate port (default `8787`, path `/ws`, plus `/health`). The client resolves the room server as runtime `?ws=` override → build-time `VITE_ROOM_SERVER_URL` → derived `ws://<page-host>:8787/ws` (`wss` on HTTPS); `buildJoinLink` preserves `?ws=`. Apache `mod_proxy_wstunnel` can reverse-proxy `/ws` for single-port setups. Windows launcher scripts, LAN IP helper, firewall notes, and TLS/WSS guidance for any non-LAN exposure live in `docs/SELF_HOSTING.md` (`TASK-030`, implemented). GitHub Pages keeps hosting the static single-player build.

**Implemented (`TASK-028`, 2026-12-25):**
- **Shared protocol (`src/net/protocol.ts`):** `PROTOCOL_VERSION = 1`, `WS_PATH = '/ws'`, `HEALTH_PATH = '/health'`, `DEFAULT_SERVER_PORT = 8787`, `SNAPSHOT_HZ = 30` (`SNAPSHOT_INTERVAL_TICKS = 4`), `MAX_FUTURE_INPUT_TICKS = 240`, `MATCH_POINTS_TO_WIN = 7`, room code length 6 over the 32-char alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `0/O/1/I`; unbiased byte modulo), reconnect grace 25 s, room TTL 10 min, heartbeat 15 s / timeout 35 s. Every message is a JSON object with `v: 1` and `t`. Client→server: `create`, `join { code, token? }`, `ready { ready }`, `aim { x, z, atTick?, seq? }`, `swing|smashDown|smashUp { atTick, seq? }`, `pauseRequest { seq? }`, `rematch { seq? }`, `leave`, `ping { id, clientTime? }`. Server→client: `welcome`, `joined { code, playerId, token, side, host }`, `room { room: RoomState }`, `matchStart { seed, pointsToWin, sides, startedAtTick }`, `events { events: [{ seq, event }] }` (ordered engine `GameEvent`s plus `forfeit`), `snapshot` (seq, tick, phase, score, rallyCount, server, pointsToWin, winner, paused, eventSeq, compact ball, both rackets, both racketHp), `pong`, `error { code, message }`, `opponentLeft { side, forfeit }`, `roomClosed { code, reason }`. `parseClientMessage` validates JSON/object/bytes input, version, type, finite aims, non-negative integer `atTick`/`seq`, room codes, booleans, and token length; `parseServerMessage` guards version/type for the client; `createSnapshotPayload` rounds floats (3 decimals positions, 2 velocities/charge ms) and `ballStateFromSnapshot` restores a `BallState` for client prediction.
- **Authoritative room manager (`server/roomManager.ts`):** pure Node logic with injectable clock/ID/token/code/seed generators and rate limits; create allocates a unique 6-char code (host = `player`, side `player`), join assigns `rival`/guest or reconnects a disconnected seat via secret `token`, both `ready` in lobby auto-start, `rematch` on both sides after `matchEnd` starts a fresh match with a new seed; rules fixed to first-to-7 single game + `RACKET_HP`. Each match owns `MatchEngine` (120 Hz fixed steps) + two side-aware `PlayerHitController`s (`side: 'player' | 'rival'`, added in `src/game/playerController.ts`; rival aim/marker mirrored to the player half). Input handling validates ownership, clamps aim through the controller, clamps every tick-stamped action to `[currentTick + 1, currentTick + 240]` and monotonic per-seat scheduled ticks (prevents backdated timing cheats), drops stale/duplicate `seq`, and rate-limits aim (90/s refill, 180 burst), actions (12/s, 24 burst), and lobby ops (4/s, 8 burst). `pauseRequest` toggles an authoritative shared pause (explicit pause flag; snapshots/room report `paused`); pause freezes stepping and resume resets the accumulator. Steps engine → both human updates → drains engine events into ordered envelopes; flushes events before snapshots every 4 ticks (~30 Hz), plus initial and match-end flushes; `eventSeq` on snapshots matches the last streamed event.
- **Disconnects & housekeeping:** socket close marks the seat disconnected, starts the 25 s reconnect deadline, pauses an active match (`disconnectPaused`), broadcasts `room` + snapshot with `paused: true`; reconnecting with the seat token resumes same side/playerId and unpauses once both are connected. Grace expiry during a match emits `forfeit` then `matchEnd` (opponent wins), removes the seat, sends `opponentLeft`, and leaves the survivor in an ended room (rematch disabled); explicit `leave` does the same immediately. Lobby leave removes the guest or closes the room (`host_left`) if the host leaves; room TTL (10 min, refreshed on lobby activity and active-match snapshots) closes lobby/ended rooms with `roomClosed { reason: 'room_expired' }`; heartbeat timeout disconnects idle connections (`1001 heartbeat_timeout`).
- **WS/HTTP adapter (`server/wsServer.ts`, `server/index.ts`, `scripts/build-server.mjs`):** `GET /health` JSON (`ok`, service, protocolVersion, rooms, connections, snapshotHz, uptimeSeconds, CORS `*`), `WS /ws` versioned JSON, `welcome`/app ping-pong, WS ping/pong liveness termination, optional simulation loop (default 8 ms) + housekeeping loop (1 s), graceful `close()`. `ws` (MIT) is the only runtime server dependency; `npm run build:server` bundles `server/index.ts` → `dist-server/index.js` via Vite SSR build (external `ws` + node builtins); `npm run server` builds + runs on `PORT`/`HOST` (default `0.0.0.0:8787`), `npm run server:start` runs the existing bundle. Tests use manual `manager.tick(fakeNow)` with real WebSockets so the two-client scripted match is deterministic and headless.
- **Tests (`TASK-028`):** `src/net/protocol.test.ts` (8: constants/room codes, all client messages/invalid cases, server parsing, snapshot rounding/roundtrip); `server/roomManager.test.ts` (14: lobby lifecycle/errors, 30 Hz snapshots + ordered events, aim clamping, backdated-tick authority, duplicate seq/rate limits, ping/state errors, full two-client scripted first-to-7 match, pause + rematch with new seed, reconnect/pause/resume, grace-expiry forfeit, explicit-leave forfeit, lobby/TTL cleanup, heartbeat timeout, stale reconnect); `server/wsServer.test.ts` (2: `/health` + full two-client scripted match over real WebSockets + post-match room creation, malformed payload errors); `playerController.test.ts` (+1 rival-side human controller test).

**Implemented — Web online client & `B-18` (`TASK-029`, 2026-12-25):**
- **Transport (`src/net/roomClient.ts`):** browser WebSocket client with `resolveRoomServerUrl` (env `VITE_ROOM_SERVER_URL` override, else `ws://<page-host>:8787/ws` / `wss` on https), `buildJoinLink` (`<origin><path>?room=CODE`), `readRoomCodeFromSearch`, connect timeout → `server_offline`, create/join/ready/ping/pause/rematch/leave helpers, 2 s RTT ping + server-clock offset, ordered pending snapshot/event queues for the match controller, subscription store via `useSyncExternalStore` (notified on lobby/status/ping changes — never per snapshot), intentional leave with flushed leave frame, and automatic token reconnect inside the 25 s grace (retries every 500 ms, fatal errors/expiry → `disconnected` + `server_offline`). Seat token is kept in memory only; no accounts/database.
- **Online match view/prediction (`src/net/onlineMatchSession.ts` + shared `src/game/matchView.ts`):** presentation components (`MatchScene`, rackets, ball, comet trail, HP bars, aim reticle/marker, camera, timing flash/gauge, audio controller) now accept the structural `MatchViewSession` satisfied by both local `MatchSession` and `OnlineMatchSession`. Physical server sides stay fixed for rackets/HP bars (`player` +Z cyan, `rival` −Z orange). Each client controls its own server side (`joined.side`): aim is clamped for that side, preferred marker relocates deterministically on the opponent half (mirrored for `rival`), `state.ball.lastHitter` is mapped to local perspective for the red rival-Smash flash, incoming intercepts/ideal swing ticks are predicted with `predictIntercept`, ball + opponent racket interpolate between the last two 30 Hz snapshots, and the own racket is stepped locally with the pure racket spring/counter-steer model. Outbound `aim` updates are throttled (≥16 ms) with monotonic `seq`; `swing`/`smashDown`/`smashUp` are stamped with the RTT-adjusted estimated server tick, one local attempt per incoming ball, with local windup/strike/follow-through and Smash charge pull-back visuals; paused/disconnected frames freeze prediction updates.
- **Online match controller/input (`src/app/OnlineMatchController.tsx`, `OnlineMatchInput.tsx`, `onlinePresentation.ts`):** drains events then snapshots each frame; maps hit side/tier into local perspective (`resolveImpactTier` on local side, so rival-side humans get PERFECT_RETURN/PERFECT_COUNTER/SMASH and opponent Smash uses RIVAL_SMASH), feeds `ImpactDirector`/callouts/stats/`AudioManager` (win/lose/serve/point mapped locally), records physical HP/FX events for `B-17` + HP cue strip, plans HP/break announcements in online wording (`Your racket` / `Opponent racket`, forfeit/score/winner), syncs Zustand HUD only when phase/score/rally/server/winner/HP/stats/longest-rally/paused change (scores mapped to own perspective, HP kept physical for the 3D bars; never per-frame React state), and calls `enterOnlineMatch()` on every `matchStart` (new seed / rematch). Pause mirrors authoritative `snapshot.paused`; `OnlineMatchInput` sends aim/swing/smash/pauseRequest over the client and disables gameplay while paused/reconnecting. Local single-player `MatchSimulation`/`MatchInput` are unmounted online; single-player never opens a socket.
- **UI (`B-18` OnlineLobby, `OnlineStatusChip`, `OnlineConnectionOverlay`, online PausePanel/MatchResult, MainMenu):** Main Menu adds **Play Online**; `OnlineLobby` (modal dialog, focus trap, Escape/Back, `role=alert`, Reduced Motion) offers Create Room (code + copyable `?room=CODE` link) and Join Room (auto-uppercase 6-char code, `?room=CODE` prefill), shows both players with host/guest/side/READY state, connected/ping line, server URL, waiting/starting status, and friendly errors (room not found/full/closed/in progress/invalid code/version mismatch/rate limited/server offline). Both ready → server starts the match; `OnlineMatchController` switches the app to the online match. In match, `B-10` is replaced by the `OnlineStatusChip` (`ONLINE · N ms`, `PAUSED`, reconnect states); `B-07` shows `YOU` / `OPPONENT` and maps HP for the SR summary; `B-11` pause (server pauseRequest) shows Resume + Leave Match (Forfeit) (no Restart) + Settings; `B-13` online result shows ONLINE MATCH / ONLINE MATCH · FORFEIT, `YOU x — y OPPONENT`, VICTORY!/DEFEAT, Perfect Counters/Smashes/Longest Rally, Rematch (disabled while waiting for opponent/after opponent left), Leave; reconnect states show countdown overlays (`RECONNECTING n s`, `OPPONENT DISCONNECTED n s`, or DISCONNECTED + Leave Match).
- **Tests & smoke (`TASK-029`):** new `src/net/onlineMatchSession.test.ts` (10: per-side setup/aim/markers, snapshot interpolation, perspective mapping, intercept prediction + counter-steer + cues, rival-side symmetry, aim throttling, RTT-stamped inputs, one-attempt/smash flow, reset/matchEnd), `src/net/roomClient.test.ts` (7 against a real local room server: URL/invite helpers, lobby/create/join/ready/ping/errors/pause/forfeit, token auto-reconnect, grace failure, host-left close, offline server), `src/net/onlineUi.test.ts` (4), `src/ui/OnlineLobby.test.tsx` (4), `src/ui/OnlineStatusChip.test.tsx` (4), `src/ui/MatchOverlayOnline.test.tsx` (5), plus `onlinePresentation.test.ts` (3), `hpFeedback.test.ts` +1, `MainMenu.test.tsx` +1, `store.test.ts` +1. `scripts/smoke-online.mjs` (`npm run smoke:online`) builds client + server, starts the built room server (port 8787) + preview (port 4174), and drives two Chromium browsers through the full flow (create room → `?room=` invite → ready → online HUD/no AI meter → ping chip → shared Escape pause/Resume → leave forfeit result → menu) with zero console/page/request errors.

**Implemented — Self-hosting (`TASK-030`, 2026-12-25):**
- **Client URL resolution (`src/net/roomClient.ts`):** runtime `?ws=` query override (`readRoomServerOverride`, accepts only `ws://`/`wss://`) takes precedence over `VITE_ROOM_SERVER_URL` and the derived `ws://<page-host>:8787/ws` (`wss` on HTTPS); `buildJoinLink` preserves the `ws` query parameter so invite links keep the same room server; tests cover override precedence, invalid-value rejection, and join-link preservation.
- **Host tooling:** `scripts/lan-ip.mjs` (`npm run lan:ip`) prints LAN IPv4 addresses + client/WebSocket/health/proxy URLs (`WEB_PORT`, `ROOM_PORT`, `XAMPP_SUBPATH` overrides); `scripts/prepare-xampp.mjs` + `npm run host:prepare` runs `build:all` and mirrors `dist/` into `C:/xampp/htdocs/ultimate-pingpong` (`XAMPP_HOME`, `XAMPP_HTDOCS`, `XAMPP_SUBPATH`, `XAMPP_TARGET` overrides); Windows launchers `scripts/start-host.cmd` (build + copy + run room server), `scripts/prepare-xampp.cmd`, `scripts/start-room-server.cmd`; optional Apache Alias + `mod_proxy_wstunnel` `/ws`/`/health` snippet in `scripts/apache-ultimate-pingpong.conf.example`.
- **Docs & smoke:** `docs/SELF_HOSTING.md` covers topology, quick start, one-click scripts, manual deployment, server env/endpoints, URL resolution, Windows firewall rules, single-port Apache proxy, TLS/WSS non-LAN guidance, verification checklist, troubleshooting, and files/commands. `scripts/smoke-online.mjs` supports `SMOKE_ONLINE_URL` to run the same two-browser checks against an existing XAMPP + Node deployment without spawning local servers.
- **Verified deployment:** real XAMPP Apache (port 80) + built Node room server (`:8787`) served `http://192.168.1.38/ultimate-pingpong/` (HTTP 200), `/health` returned protocol v1/30 Hz, and the two-browser XAMPP smoke passed 7/7 with zero errors; single-player production smoke passed 9/9 with the room server stopped; package remains `1.0.1` and tag `v1.0.1` stays at `TASK-025` per Master's instruction.

**Implemented — Act 2 QA, balance & release (`TASK-031`, 2026-12-25):**
- **Balance sweep:** `src/game/balance.test.ts` runs a deterministic 15-match sweep (pro / balanced / rookie scripted timing, miss, aim, and Smash profiles × 5 seeds) against the adaptive rival and asserts complete matches, HP within 0–100, ~1.2–1.5 breaks per match (allowed 0.5–2.5), ~13–19% break-point share (allowed 5–35%), both sides able to break, active heals/drains/all timing grades, and deterministic replay. No `RACKET_HP` tuning change; golden digest stays `55fa51a3`.
- **Online hardening:** scene/HUD components read the current `session` prop directly in `useFrame` / re-subscribe the timing-gauge rAF loop on `[session]` instead of freezing it in `useRef(session)` (fixes the online 3D scene staying bound to the stale local session after local→online switch; guarded by `src/render/sessionBinding.test.ts`). `pauseRequest` accepts optional `paused?: boolean` (protocol v1 compatible); client `requestPause(paused)` / desired-state `requestPauseToggle()` and server `handlePauseRequest` apply explicit states idempotently (simultaneous pause/resume requests cannot cancel; legacy toggle still accepted). `RoomManager` tracks `forfeitSide`: token reconnect to an ended room after an offline opponent forfeit replays `opponentLeft { side, forfeit: true }` and flushes a `matchEnd` snapshot with the winner (`OnlineMatchController` also freezes `OnlineMatchSession.update`/`flushAim` while disconnected or room not playing). `PausePanel`/`MatchOverlay`/`OnlineMatchInput` send explicit desired pause states.
- **Accessibility & Reduced Motion audit:** `OnlineConnectionOverlay` uses the focus trap and focuses Leave Match (self-disconnected) or the dialog otherwise; `OnlineStatusChip` and the `OnlineLobby` server line keep 2 s ping refreshes out of SR live regions (only connection/pause changes announce); online UI has no animations, so Reduced Motion/high-contrast rules remain intact.
- **Performance & QA:** 30 Hz snapshots queue for the match controller without notifying React subscribers (`roomClient.test.ts`); `B-17` remains two draw calls with zero per-frame allocations; `scripts/smoke.mjs` resize check polls `canvas.clientWidth` instead of a fixed sleep. Verified `npm run smoke` 9/9, `npm run smoke:online` 7/7, two-browser online visual check (live 3D scene, HP vials 88 → 76 HP, timing flash, HUD), and static Pages deploy re-verified after merge. Release: package stays `1.0.1` and tag `v1.0.1` stays at `TASK-025` per Master's explicit instruction (no `v2.0.0` bump/tag).

## 4. Data, State & Asset Strategy

### State Ownership
- **Pure simulation engine:** owns score, phase, ball, rackets, AI, metrics, and all deterministic physics.
- **Zustand store:** only UI-facing snapshots — screen, score, rally, server, points-to-win target, difficulty meter, impact active/tier, deferred pause request, callout, match stats (`perfectCounters`, `smashes`), settings (`masterVolume`, `sfxVolume`, `reducedMotion`, `timingFlash`, `quality`, reticle style/size, `coachHints`, `fogDistance`, and `TASK-014` variants `startingAi`, `arenaPalette`, `matchLength`, `matchFormat`), best-of-3 series state (`seriesRoundsPlayer`, `seriesRoundsRival`, `seriesWinner`), local records (`winStreak`, `bestStreak`, `matchesPlayed`, `wins`, `newBestStreak`), match result. No per-frame React state.
- **R3F scene:** reads a read-only simulation snapshot and interpolates between fixed ticks for rendering.
- **Impact Director (`TASK-006`):** `src/app/timeController.ts` owns the real-ms presentation timeline (`idle | freeze | burst | slomo`), freeze/burst/slomo progress, contact, tier/callout cues, shank flag, and a `requestsCutaway` hint (camera shot selection implemented in `TASK-007` via `CameraDirector`; audio duck/burst cues implemented in `TASK-008` via `AudioManager.updateFrame`).
- **Camera Director (`TASK-007`):** `src/render/cameraDirector.ts` owns shot selection, pose smoothing, orbit timing, shake, and safe-rect math; `src/render/CameraRig.tsx` applies the camera pose each frame before scene/FX rendering.
- **Debug Free-Fly Camera (`TASK-023`):** pure `FreeFlyCamera` (`src/render/freeFlyCamera.ts`, tuning in `CAMERA.debugFly`) owns detached position/yaw/pitch, held keys, boost, and survey bounds; `CameraRig` applies its pose while store `debugFly` is true (bypassing the shot director, ball-safety, and clearance), and `DebugFlyInput` owns the F3/Backquote toggle, pointer lock + drag fallback, Escape/pointer-lock-loss exit, and key/mouse capture. Store `debugFly` pauses an active match and remembers `debugFlyResumePaused`/`debugFlyResumePauseRequested` for exact restore on exit.
- **Audio Manager (`TASK-008`, layering `TASK-012`):** `src/audio/AudioManager.ts` owns the lazy Web Audio graph (master headroom → limiter → destination; SFX/UI/music buses), pooled voices with cached synthesized buffers, freeze ducking/burst layer, Smash charge riser, pause suspend/resume, clamped volume settings, and the per-tier `paddleThump` body layer under valid hits; `src/audio/synth.ts` renders the procedural recipes. `src/app/AudioController.tsx` provides DOM gesture/UI-click/store sync (`AudioDomSync`) and per-frame impact/charge wiring (`AudioController`).
- **Adaptive AI (`TASK-009`):** `src/game/adaptiveAi.ts` owns the pure `AdaptiveDifficultyTracker` (performance metrics + bounded difficulty scalar D), the point-end update rule, and `createAdaptiveAiProfile(D)` parameter mapping; `MatchSession` feeds engine events to it and remaps the rival profile only on `point` events. No DOM/React/Three.js dependencies.
- **Persistence (`TASK-010`, extended `TASK-014`):** `src/persistence/storage.ts` provides versioned (`version: 1`) `localStorage` for settings (`ultimate-pingpong.settings`: master/sfx volumes, `reducedMotion`, `timingFlash`, `quality`, reticle style/size, `coachHints`, `fogDistance`, `startingAi`, `arenaPalette`, `matchLength`, `matchFormat`) and records (`ultimate-pingpong.records`: `winStreak`, `bestStreak`, `matchesPlayed`, `wins`), wrapped in schema validation, clamping, and try/catch fallbacks to defaults for corrupt JSON, unknown versions, invalid fields, or unavailable storage.

### Core Types (implemented in `src/game/types.ts`)

`TASK-002` implemented the simulation shape; `TASK-003` added racket state and tick-stamped player commands; `TASK-004` added the baseline `AiProfile`, `MatchSession` orchestration (engine + player controller + rival AI + accumulator), and the live input/debug loop. `TASK-009` extended `AiProfile` with adaptive perception/movement fields (`predictionNoise`, `maxSpeed`, `cornerAggression`) and added `PerformanceMetrics`/`AdaptivePointUpdate` in `src/game/adaptiveAi.ts`.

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
  /** Adaptive difficulty scalar D (0.15–0.95) or fixed baseline skill (0–1). */
  skill: number;
  reactionDelayTicks: number;
  missChance: number;
  weakChance: number;
  perfectChance: number;
  smashChance: number;
  /** Max perceived-intercept offset on the strike plane (0 = exact). */
  predictionNoise: number;
  /** Racket movement speed cap in units/s. */
  maxSpeed: number;
  /** 0..1 bias toward corner/deep aim targets. */
  cornerAggression: number;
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
  | 'whiff'
  | 'racket_break';

export type RacketHpCause =
  | 'perfect'
  | 'good'
  | 'early_late'
  | 'shank'
  | 'missed_return'
  | 'smash_cost'
  | 'break_reset'
  | 'round_reset';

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
  racketHp: Record<Side, number>; // 0..100; 0 = shattered until next point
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
  | { type: 'matchEnd'; winner: Side; score: Record<Side, number>; tick: number }
  | {
      type: 'racketHp';
      side: Side;
      hp: number;
      delta: number;
      cause: RacketHpCause;
      tick: number;
    }
  | { type: 'racketBreak'; side: Side; tick: number; cause: RacketHpCause };
```

**Engine, hit-model & session contract (`TASK-002`–`TASK-005A`):**
- `FixedStepAccumulator.advance(frameDeltaMs, step)` runs fixed 120 Hz steps (max 5 per frame, 250 ms frame-delta clamp) and returns `{ steps, alpha }` for render interpolation.
- `MatchEngine.step()` advances exactly one fixed tick. `MatchEngine.drainEvents()` returns and clears queued `GameEvent`s.
- `MatchEngine.applyHit(input)` validates ownership/bounce state, rejects `MISS`, converts weak Smash releases to weak RETURN, calls `solveShot` for aim clamping, seeded EARLY/LATE error, net-clearance arcs, speed/power/spin, and resolves `tier` via `resolveImpactTier` when not supplied.
- `MatchEngine.applyMishit(side)` handles physical contact with bad/no timing: validates ownership/bounce state, calls `solveMishit` (net or own-half weak deflection), emits a `hit` event with `grade: 'MISS'`, `tier: 'NORMAL'`, `power: 0.1`.
- `PlayerHitController.update(engine)` runs once per fixed tick after `engine.step()`. It owns the model side of `B-08`: tick-stamped command queue, aim clamping, predicted intercept/contact tick and `idealSwingTick` (`contactTick − 250 ms`), opposite aim counter-steer on the racket target (and the same mapping on the idle target via `setRacketIdleTarget`/`AIM` so the racket follows the cursor between incoming balls), per-turn deterministic preferred marker (`preferredMarker` seeded by match seed, relocated on every new incoming turn via `getPreferredMarkerTarget(seed, turn)`), hitbox check at contact, smash charge (retained through windup/follow-through so the racket stays pulled back until the strike), one swing attempt per incoming ball, timing resolution, and `applyHit` / `applyMishit` submission (passing `aimPrecision = getPreferredAimPrecision(aim, preferredMarker)` into `applyHit`). Exposes `idealSwingTick`, `interceptPoint`, `awaitingContact`, and `timingCueVisible` for the timing flash; `TimingFlash` derives the earlier cue tick as `idealSwingTick − RULES.timingFlashLeadTicks` (`TASK-020C`).
- `MatchSession` (pure TS) owns `MatchEngine`, `PlayerHitController`, `AiController`, and `FixedStepAccumulator`. `advance(frameDeltaMs)` steps engine → player → rival → drains events; `queuePlayerCommand`, `nextTick`, and `reset(seed)` serve the app layer.
- `AiController.update(engine)` waits for its reaction delay, predicts the intercept, auto-positions the rival racket, and executes a seeded plan (`miss` / weak early-late / good / perfect / smash) at `idealSwingTick = contactTick − swingLeadTicks`; at contact it requires hitbox reach, calls `applyHit` for valid timing, and `applyMishit` for a missed plan. `createPlan` computes the miss chance via `getEffectiveAiMissChance(profile.missChance, state.ball.aimPrecision)` (5–10% absolute bonus when the player hit from the preferred marker). A planned Smash exposes `smashTelegraph`/`smashTelegraphProgress` from plan selection to contact (false for normal/weak/miss plans) for the red rival racket aura.
- `predictIntercept(ball, side)` forward-simulates the exact ball physics and matches the engine's `strikeZone` tick/intercept.
- `raycastAimTarget(origin, direction, side)` intersects a world-space mouse ray with the reticle plane and clamps to the opponent's legal target zone.
- The same seed plus the same input stream produces identical state and events; all randomness comes from `rngState` via Mulberry32.

**Debug-loop wiring (`TASK-004`–`TASK-008`):**
- `src/app/MatchSimulation.tsx` drives `director.update(delta * 1000)` then `session.advance` with the director-gated delta inside R3F `useFrame`, resets the session + director per `matchId`, forwards every drained engine event to `audio.handleGameEvent`, triggers the Impact Director and callouts on `hit` events, calls `endImpact` when a sequence finishes, and pushes event-driven HUD snapshots (`serve`, `hit`, `point`, `matchEnd`) into Zustand — never per-frame React state. `TASK-010` also accumulates player match stats (`src/app/matchStats.ts`: `PERFECT_COUNTER` and `SMASH` tiers) into the snapshots and calls `recordMatchResult(...)` once on `matchEnd` to update streaks/records and persist them.
- `src/app/MatchInput.tsx` attaches live listeners: canvas pointermove → Three.js camera ray → `raycastAimTarget` (allowed during ready/point/rally so the idle racket keeps following the cursor; skipped only during active impact cutaways or `matchEnd`); LMB/Space → tick-stamped `swingDown`; RMB/Shift → `smashDown`/`smashUp`; Esc/P → pause toggle; window blur / hidden tab releases a held smash and auto-pauses (deferred during impact). Commands queued during hit-stop carry tick stamps and resolve when simulation resumes. `TASK-023`: all gameplay input is suppressed while `debugFly` is active, entering it queues a tick-stamped `smashUp` so no Smash charge sticks across modes, and focus-loss auto-pause is skipped while flying.
- `src/app/timeController.ts` — pure `ImpactDirector` real-ms timeline (`idle | freeze | burst | slomo`) with `trigger`, `update`, `getSimulationDelta`, progress getters, `shank`, `requestsCutaway`, and `reset`; ignores triggers while active.
- `src/render/cameraDirector.ts` — pure `CameraDirector` (`B-05`): shot selection (`SIDE_ISO | MENU_SHOWCASE | POINT_ORBIT | PERFECT_PUNCH | RIVAL_PUNCH | IMPACT_CLOSE`), per-shot smoothing (hard cut only into `IMPACT_CLOSE` under the freeze), orbit angle continuing through `matchEnd`, capped decaying shake per impact sequence, `getBallSafetyBlend`, and `pullPoseTowardBase`; all constants in `CAMERA` (`src/game/tuning.ts`).
- `src/render/freeFlyCamera.ts` — pure `FreeFlyCamera` (`B-05`, `TASK-023`): yaw/pitch first-person flight (`look` in pixel deltas, pitch clamped to `CAMERA.debugFly.maxPitchRad`, forward along the full view vector, horizontal strafe, world-Y up/down, Shift boost, normalized diagonal, dt clamp 0.1 s, survey bounds radius 48 / y −2.35..40), `FLY_KEY_BINDINGS` (WASD, Space/E, C/Q, Shift; Ctrl deliberately unused because Ctrl+W closes the tab), `enter/exit/setKey/releaseAll/getForward/getRight`; no Three.js/React/DOM imports.
- `src/app/DebugFlyInput.tsx` — `B-05` DOM input adapter (`TASK-023`): F3 or Backquote toggles, requests pointer lock on the canvas (drag-to-look fallback when lock is denied/unavailable), Esc or pointer-lock loss exits, WASD/Space/E/C/Q/Shift feed `FreeFlyCamera`, window blur/visibility release held keys, gameplay listeners are bypassed via `debugFly`.
- `src/render/CameraRig.tsx` — R3F rig applying `CameraDirector` position/lookAt/fov each frame before scene/FX; projects the live rally ball to NDC and blends back toward `SIDE_ISO` across the comfort→safe band; holds pose while paused; effective Reduced Motion (OS preference OR persisted setting via `useEffectiveReducedMotion` in `src/app/useReducedMotion.ts`) forces `SIDE_ISO`, no shake/cutaways/punches. `TASK-023`: while `debugFly` is active it bypasses the director, ball-safety, and clearance, captures the current camera pose into `FreeFlyCamera` on entry, applies fly position/yaw/pitch + fov 55 with preallocated `Euler`/`Vector3` scratch, and resumes the untouched director on exit.
- `src/ui/DebugFlyOverlay.tsx` (`B-15`, `TASK-023`) — replaces the menu/HUD while flying: `DEBUG FLY · FREE CAMERA` badge, pointer-lock status (`useSyncExternalStore` on `pointerlockchange`), centre crosshair, key legend (WASD/Mouse/Space+E/C+Q/Shift), F3/Esc hint, and an Exit Fly button; styles in `src/index.css` (reduced-motion + high-contrast variants).
- `src/app/store.ts` — snapshot adds `impactActive`, `impactTier`, `pauseRequested`, `callout` (`{ id, text, tier, side }`), `masterVolume`/`sfxVolume` with clamped setters preserved across match restarts/menus; `togglePause` defers while impact is active and `endImpact` applies the pending pause. `TASK-010` adds persisted settings (`reducedMotion`, `timingFlash`, `quality`) and setters, match stats (`perfectCounters`, `smashes`), local records (`winStreak`, `bestStreak`, `matchesPlayed`, `wins`, `newBestStreak`) with `recordMatchResult`, hydrated initial state from `src/persistence/storage.ts`, and keeps settings/records across start/restart/menu. `TASK-023` adds `debugFly`, `debugFlyResumePaused`, `debugFlyResumePauseRequested`, `setDebugFly`, and `toggleDebugFly`: entering pauses a match while saving the exact pause/deferred-pause state, pause toggles are ignored while flying, and exiting restores the saved state; start/return reset debug mode.
- `src/app/MatchScene.tsx` composes the `TASK-005` toon scene: `Arena` (`B-01`), `GodRays` (`B-01`, `TASK-020`), `WindAmbient` (`B-01`, `TASK-019`), `Ball` (`B-02`), `CometTrail` (`B-02`, `TASK-020C`: fiery smash comet trail), `PlayerRacket` (`B-03`), `RivalRacket` (`B-04`, incl. fiery Smash windup aura), `PreferredAimMarker` (`B-08`, gold preferred diamond), `AimReticle` (`B-08`, cyan → gold when aligned), plus `ImpactLayer` (`B-06`). Actor components read session/director state directly in `useFrame` (no per-frame React state). `TASK-018` adds procedural surface textures to `Arena`/`Ball`/rackets; `TASK-019` adds wind-patched grass/flower/net materials in `Arena` and shared wind uniforms, pennant flags, and drifting leaves/dust motes in `WindAmbient`; `TASK-020` mounts `GodRays` (additive, noise-scrolled sun-shaft cards; six on auto/high, three on low; billboarded outside the camera orbit; hidden under Reduced Motion; no extra render target).
- `src/render/ImpactLayer.tsx` (`B-06`) — pooled `InstancedMesh` shatter shards (max 24), camera-facing shockwave ring, 3D radial speed lines (max 12), and HDR golden sparks (max 40, `TASK-020B`, perfect tiers only, hidden under Reduced Motion), seeded per impact sequence from `director.contact` and tier style (`impactStyle.ts`, muted shank palette); stays alive for `IMPACT.burstFxMs` after burst. No per-frame allocations.
- `src/app/TimingFlash.tsx` + `src/render/timingFlashStyle.ts` implement the `B-08` timing flash (`TASK-020B` redesign, `TASK-020C` early cue + red palette): billboarded soft additive tapered HDR core + warm glow beams (3.3 horizontal / 2.3 vertical, 0.14 centre gap) and a central halo, three draw calls total; pure `getTimingFlashTicksLeft(idealSwingTick, currentTick, leadTicks)` + `getTimingFlashState` place the peak at `idealSwingTick − RULES.timingFlashLeadTicks` (200 ms early), ±2-tick hold, 14-tick pre-ramp, 18-tick fade ending 50 ms before the press; the shader uniforms switch between `TIMING_FLASH_PALETTES.gold` and `.red` per frame when `ball.isSmash && lastHitter === 'rival'`; hidden when the player swings, contact resolves, the game is paused, or an impact sequence is active. Ink backing from `TASK-011` is removed.
- `src/app/timingGauge.ts` + `src/ui/TimingGauge.tsx` implement the `B-07` bottom timing gauge (`TASK-020F`): pure `getTimingGaugeState(idealSwingTick, currentTick, timingCueVisible, golden)` maps the golden flash's approach window (`RULES.timingFlashLeadTicks + TIMING_FLASH.preTicks`) to a 0..1 slider position centred on `idealSwingTick` and flags the `PERFECT_WINDOW_TICKS` gold band; the component renders a fixed gold→cyan gradient bar and drives the slider with requestAnimationFrame + direct DOM writes (no per-frame React state), hidden for red rival-Smash flashes, while paused/impacted, or when the Timing Flash setting is off.
- `src/app/Effects.tsx` mounts `EffectComposer` (multisampling 4, `0` at `quality: low`) + `PostFX` (`src/render/PostFX.tsx` / `postFxEffect.ts`, `TASK-020`) + selective `Bloom` (`luminanceThreshold 1.05`, `luminanceSmoothing 0.16`, `mipmapBlur`, `intensity 1.4`, `radius 0.82`; raised `TASK-020B`) + `ImpactFrameEffect` (`src/render/impactFrameEffect.ts`): `PostFX` runs **first** and applies subtle grading (saturation 1.05, contrast 1.04, warm tint), soft edge vignette, edge-weighted chromatic aberration, and contact-focused radial blur during freeze/burst/slomo (`freeze 0.055`, `burst 0.034` quadratic decay, `slomo 0.014`; high 6 / low 3 taps, low displacement ×0.72, low CA ×0.6) via one composite pass with no extra render targets; its extra taps sample the un-bloomed scene buffer and its allocation-free `syncFromDirector` mirrors the Impact Director phase/progress + projected contact UV; it is a shader early-return no-op under Reduced Motion (OS or persisted setting) and its god-ray colors/intensity stay below the bloom threshold. `ImpactFrameEffect`: monochrome posterized ink/paper duotone, 4-tap ink edges, radial speed lines from projected contact, freeze white snap, and accent color-burst flash; inert outside freeze/burst; effective Reduced Motion cuts speed lines and softens flash.
- `src/audio/synth.ts` — 19 deterministic procedural recipes (`paddlePop`, `paddleThump`, `smashCrack`, `subBoom`, `shatterBurst`, `perfectClash`, `counterClash`, `rivalSmash`, `tableBounce`, `netHit`, `floorBounce`, `shank`, `scorePlayer`, `scoreRival`, `matchWin`, `matchLose`, `uiClick`, `uiBack`, `serve`) rendered to mono Float32Arrays with fades/peak normalization; `TASK-020B` replaces the bell-like chimes with metallic parry clashes (`perfectClash` 0.8 s, `counterClash` 1.1 s: inharmonic 425–7944 Hz modes, detuned beating shimmer, crisp transient, low body). `TASK-020G` keeps these recipes as decode-race/offline fallbacks while bundled CC0 recordings (`src/assets/audio/*.mp3`) override most `SfxId`s. `AUDIO` tuning lives in `src/game/tuning.ts` (buses, limiter, duck, voices, charge riser, per-tier burst mixes, and per-tier `hitThump` layering). `TASK-012` layers `paddleThump` (low paddle-body thud) under every valid hit, before the signature tier sound, with side pan and rate scaling; `TASK-020B` lowers the perfect-hit signature/burst volumes.
- `src/audio/AudioManager.ts` — Web Audio graph (master headroom → `DynamicsCompressor` limiter → destination; SFX/UI/music buses), pooled one-shot voices with cached buffers + stereo panners, `handleGameEvent` palette mapping, freeze ducking + burst layer via `updateFrame`, continuous Smash charge riser, clamped `setVolumes`, `setPaused` suspend/resume, `getDebugState`; silent no-op when Web Audio is unavailable. `TASK-020F` adds `registerSample`/`loadSample`/`playSample` (decode + cache a bundled local buffer via `fetch` + `decodeAudioData` on the same-origin build asset). `TASK-020G` lets decoded samples override any `SfxId` (checked before the synth cache in `getBuffer`), shares one fetch/decode per URL across aliases (`serve`+`paddlePop`, `scorePlayer`+`scoreRival`), adds special-sample routing for `smash`/`perfectHit`/`perfectCounter` (`playSmash`, `playPerfectSample`), and keeps the synthesized recipes as decode-race fallbacks.
- `src/app/AudioController.tsx` — `AudioDomSync` (outside Canvas) unlocks on the first pointer/keyboard gesture, plays `uiClick` for button clicks, loads all bundled local recordings after unlock (`BUNDLED_SAMPLES`, `TASK-020G`), and syncs store volumes/pause to the manager; inner-Canvas `AudioController` feeds impact phase/sequence + `getSmashChargeRatio(racket)` to `audio.updateFrame` each frame.
- `src/render/PlayerRacket.tsx` / `RivalRacket.tsx` face the ball/opponent (player −Z, rival +Z with 0.25 rad camera yaw); Smash charge pulls the player racket back up to 0.48 along +Z and lunges 0.12 toward the table on strike; no charge ring is rendered. `RivalRacket.tsx` also renders the pulsing red Smash telegraph aura (core glow + counter-rotating hex rings + ink backing) while `rival.smashTelegraph` is true. `src/render/racketPose.ts` owns pull-back/lunge/scale helpers. Idle player racket counter-steer and the `AIM`/`isAimAligned` preferred-spot model live in `src/game/racket.ts`, `playerController.ts`, `aim.ts`, and `tuning.ts`.
- `src/app/App.tsx` creates the `ImpactDirector` + `CameraDirector` + `FreeFlyCamera` + `AudioManager` alongside the `MatchSession`, mounts `AudioDomSync` at the DOM level, `AudioController` after `MatchSimulation`, `CameraRig` before scene/timing/effects, mounts `TimingFlash`, `ImpactLayer`, and `Effects`, mounts `DebugFlyInput` inside the Canvas, and swaps the menu/HUD for `DebugFlyOverlay` (`B-15`) while `debugFly` is active. `TASK-010` adds the `app-shell--reduced-motion` class when effective Reduced Motion is active and caps Canvas DPR at 1 for `quality: low`. `src/index.css` uses a lighter vignette plus HUD impact-dimming, `B-09` callout styles, settings/pause/result/menu-record/serve-hint styles (`TASK-010`), and CSS motion reduction for OS or in-game Reduced Motion. `MainMenu` has no eyebrow/tagline/debug-note copy.
- `src/ui/MatchOverlay.tsx` composes live `B-07`/`B-10`/`B-14`, `ImpactCallout` (`B-09`), dims score/AI/footer while `impactActive`, mounts `ReadyCue` (`B-14`, ready/serve cue every ready phase), `CoachHint` (`B-14`, first-rally hints from `src/app/onboarding.ts`), and the `B-07` `TimingGauge` (`TASK-020F`), and mounts `PausePanel` (`B-11`, with the shared `SettingsPanel`) and `MatchResult` (`B-13`). `MainMenu` (`B-12`) includes How to Play, Settings (modal `SettingsPanel`), and local best-streak records; `ControlsHint` (`B-14`) includes Serve, focus-loss, and coach-hint guidance. `src/ui/ImpactCallout.tsx` auto-clears after `IMPACT.calloutMs`.
- A DEV-only bridge exposes `window.__ultimatePingpong` (`{ session, director, cameraDirector, flyCamera, setDebugFly, audio }`) for the debug loop and browser smoke tests; it is never attached in production builds.
- Deferred: adaptive AI (`TASK-009` completed), full menu/settings/pause/result UX + volume persistence (`TASK-010` completed), feel tuning and polish pass (`TASK-012` completed: assist/follow-through tuning, camera shot smoothing/framing, `paddleThump` hit layering, FX density, UI motion), camera-scenery clipping/occlusion checks (`TASK-013` completed: floor/table/net clearance guard), postprocess/perf tuning and deeper quality presets (`TASK-013` completed: unified presets, adaptive DPR, impact-time DPR scaling, instancing/pooling, zero-GC hot loop, vendor chunk split), graphics polish (`TASK-018` completed: procedural surface textures; `TASK-019` completed: wind & ambient motion; `TASK-020` completed: procedural additive god rays + composite post FX with tiered taps and Reduced Motion no-op).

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
- Strike plane: `z = ±1.95`; miss line: `z = ±3.5` (resolves balls that pass untouched; floor contact may resolve a missed return first). A valid return requires exactly one bounce on the receiver's half; a `strikeZone` event fires when the ball crosses the receiver's strike plane after a valid bounce.
- Swing timing (`TASK-005A`): `RULES.swingLeadMs = 250` (`swingLeadTicks = 30`); timing grades use `idealSwingTick = contactTick − 30`; swing/contact resolution happens at `contactTick`.
- Racket hitbox (`TASK-005A`): `RACKET.contactRadius = 0.40`; opposite aim steering `RACKET.aimCounterSteer = 0.62`; racket movement `maxSpeed 10.5`, `acceleration 75`, `spring 140`, `damping 24`, `followThroughTicks 10` (`TASK-012`).
- Point reasons: `out`, `net`, `floor`, `second_bounce`, `own_half`, `whiff`. Floor contact after a valid bounce is a missed return (`floor`); crossing the miss line without a return is `whiff`; failing to land on the table is `out`; a mistimed racket contact resolves as `net` or `own_half`.
- Serves auto-launch after an 800 ms ready countdown (96 ticks), alternate every 2 points, and count as rally hit 1. Point pauses last 600 ms (72 ticks).
- Deterministic serve variation comes from the seeded RNG; the fixed-step engine has no wall-clock dependency.
- All numbers live in `src/game/tuning.ts` (`SIMULATION`, `TABLE`, `PHYSICS`, `RULES`, `RACKET`, `AI`).

### Adaptive AI

**Fixed-skill baseline (`TASK-004`/`TASK-005A`, retained via explicit `aiSkill`):** `AiController` uses a fixed skill profile (default `AI.baseSkill = 0.5`): reaction delay ~20 ticks (~167 ms), seeded miss/weak/perfect/smash probabilities derived linearly from `skill` (timed against `idealSwingTick`), exact intercept prediction, bounded racket auto-position, and a hitbox check at contact. Valid plans use `engine.applyHit`; a `miss` plan that still meets the racket hitbox uses `engine.applyMishit`; if the racket is out of reach the ball passes untouched. It never reads player input or alters physics.

The adaptive AI perceives through delay and noise; it never reads player input or changes ball physics directly.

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

**Implemented (`TASK-009`):** `src/game/adaptiveAi.ts` provides `AdaptiveDifficultyTracker`, `computeAdaptivePerformance`, `updateAdaptiveDifficulty`, and `createAdaptiveAiProfile(D)`. The tracker consumes engine events: `strikeZone` (side `player`) counts return opportunities; valid `hit` events (grade ≠ `MISS`) count successful player returns, power hits (`PERFECT_RETURN`, `SMASH`, `PERFECT_COUNTER`), and `GOOD`/`PERFECT` timing; `serve` (1) plus each `hit` gives the rally length; `point` events close the point and update D only then. Recent point-win rate uses the last `AI.adaptive.pointWindow = 6` points blended `0.6/0.4` with normalized score margin (`0.5 + 0.5 × (player − rival) / total`); rally length normalizes average hits against 8. `D` starts at `0.45` (`AI.adaptive.startDifficulty`), clamps to `0.15–0.95`, and updates with step `0.06` and ±`0.05` deadband. The mapped profile covers all table parameters linearly between the endpoints, plus weak/perfect timing rates (`0.28→0.08`, `0.08→0.45`). `AiController` targets a seeded noisy intercept (each axis ±`predictionNoise` world units), caps racket speed at `maxSpeed`, biases lateral/depth aim rolls toward corners with `cornerAggression`, and still resolves contact against the true intercept — so noise can cause fair misses but never teleports a hit. `MatchSession` starts adaptive by default with a fresh tracker per match/reset and remaps the rival profile at point end (explicit `aiSkill` keeps a fixed non-adaptive profile). `B-10` displays the live scalar (initial 45%) and the `B-13` result screen shows the final AI level.

### Asset Strategy

**TASK-005 art direction (grassland toon arena):**
- **Setting:** bright stylized grassland (`#5aa95f` field with lighter patches, low-poly tufts/flowers via instancing, soft green hills and white clouds, sky/fog `#a6d8ee`); `TASK-018` applies a procedural grass mottling/speckle map to the field and patch circles (base tints brightened slightly to compensate for the multiplier map); `TASK-019` adds subtle wind sway to the instanced grass/flowers, gentle net/tape flutter, two toon pennant flags on dark-blue poles, and seeded drifting leaves/dust motes (Reduced Motion freezes/removes motion); `TASK-020` adds six/three billboarded additive sun-shaft cards with scrolling procedural noise (plus a composite grading/vignette/CA/impact-radial-blur post pass; Reduced Motion hides god rays and makes post FX inert). `TASK-021` replaces this grassland with the **Nordic "giants' world"**: the arena becomes a carved stone plateau (procedural `stoneField` blotches/cracks) with mossy grass patches and alpine tufts/flowers, surrounded by a toy-scale Nordic diorama — a snow-capped rocky fjord mountain ring (cel-shaded, per-instance snow lines), a cel-water lake with a moored longship (wind-fluttered sail), a viking village (great hall + longhouses + huts with warm glowing windows at night, palisade, dock, chimney smoke), a pine forest, boulders, drifting clouds tinted by the cycle, and four corner stone braziers with cel flames. A deterministic 300 s sun/moon day-night cycle (`dayNight.ts`) drives sun/moon directional lights, warm firelight nights (amber ambient + hemisphere, brazier point lights — never white, never too dark to play), cycle-tinted fog (near 12 / far 42), sky gradient, stars, and a wind-scrolled aurora at night; god rays follow the sun (intensity gated, dusk-warm). `TASK-021B` (Master playtest feedback) reworks the setting: the flat grey floor becomes an **elevated biome terrain** — flat only under the table, rolling grass lowlands with forest groves and rock outcrops, snow-blended high country, sand shores, and a lake basin pressed below the water (water-colored bed, so the surface can never clip); the mountains become **huge stepped snow-capped massifs** that close the horizon; the net's unlit white strips/rails/lines dim at night (no glow) and the additive brazier glow planes are removed; the village is upgraded with gabled longhouses, a pointed-log palisade, a dirt path, a detailed longship (shields, dragon head), and carved stone torch towers. `TASK-022C` (Master playtest feedback) widens every mountain base (front 5.5–8.0 wide, backdrop 8.0–11.5, hero 8.5) and lets peaks overlap each other for a continuous rugged range while keeping hard clearance from the arena orbit, torch towers, village, lake, and path (no clipping); the mountain palette now uses the exact terrain grass colors (shared `NORDIC_PALETTE.grassA/B` + three-matched toon lighting with hemisphere and 1/π) blending to white snow on the upper slopes — no dark rock; wide skirts sink into the terrain.

`TASK-022B` (Master playtest feedback) rebuilds the mountains from Master's reference — sharp jagged pyramidal peaks with curved ridges/ravines, dark basalt/granite rock, vibrant green alpine moss on the lower slopes, a prominent hero peak on the left of the view and subtle frost only on the tallest backdrop peaks (replacing the stepped boxes; normals corrected for non-uniform instance scale); fixes the house roofs (inverted winding on the +Z slope and −X gable had made them half-invisible) and gives chimneys a stone masonry material; adds a persisted continuous **Fog Distance** slider in Settings (0.65–1.35× scaling the base near 11 / far 40 fog range live, hiding the world edge); and removes the red and blue pennant flags.

`TASK-022` (Master playtest feedback) re-frames the scene and densifies the ground: the whole world drops ~1.8 units (`TABLE.floorY -2.55`; the ball's floor-bounce level follows, rules unchanged) and the table **floats legless** above it, so the village reads fully below the table line and the sky opens up; the mountains are slimmed and gapped into a jagged skyline with trees/rocks/vegetation cleared of their footprints; and dense biome-aware ground clutter (wind-sway grass tufts, alpine flowers, bushes, small stones) fills the empty ground, terrain-sampled and quality-tiered. Everything stays on the shared 4-step toon ramp, shares the wind clock, respects quality tiers and Reduced Motion (motion frozen/hidden; the slow lighting cycle is kept), and stays below the selective-bloom threshold. All procedural — no external assets.

`TASK-024` (Master playtest feedback) fixes the diorama pieces and horizon: longhouse vertices carry explicit wall/roof/chimney/trim part tags so the taller chimney body + cap renders as coursed grey stone masonry (lighter blocks + dark mortar) with no stray stone paint on the roof slope, the ridge beam runs along the ridge (fixing a 90° rotation), eave beams and framed long-side doors are visible, and chimney smoke starts at each rotated/scaled chimney top; the lake longship is rebuilt as a slender open-top clinker hull with a dry interior above the waterline, raised gunwales, curved dragon-head prow + curled stern tail, ten painted shields, mast/yard/broadside wind-fluttered sail, and steering oar, moored broadside at a radially aligned three-plank dock; the dirt path samples the rendered terrain mesh +8 cm and uses a smooth shared-vertex ribbon (no longer buried under the coarse mesh), with trees/rocks/clutter kept out of its corridor; torch flames and lights sit fully above the bowl rims; and dry terrain is normal grass out to the horizon (the elevation/slope rock + high-country snow gradient is removed, keeping only subtle grass/forest variation, the lake sand ring, and the water-colored lakebed).
- **Table:** traditional green ping-pong table (`#1f8a55` top, `#146b43` apron; `TASK-018` base tints `#22965d`/`#167347` with a procedural felt-weave map on the body and wood/rubber grain on apron and legs) with crisp white border lines, white center line, dark-blue legs, and a white net (top tape, white posts, white grid strips). Lines and net stay untextured.
- **Hero props:** handleless floating geometric racket heads facing the side-isometric camera — player cyan/cream octagon, rival vermilion/indigo hexagon, each with ink outline and gold diamond core; `TASK-018` adds a procedural high-floor sheen map to the blade faces (base tints `#27e3d4`/`#ff6142`). White toon ball (`#ffffff` after `TASK-018` sheen map; formerly `#fff8e8`) with ink outline, speed trail (replaced by the `TASK-020D` dim flowing comet ribbon + glowing head on Smash/heavy balls), and table shadow.
- **Toon pipeline (`src/render/toon.ts`):** shared 4-step gradient ramp (`DataTexture`, NearestFilter); `MeshToonMaterial` for table/grass/rackets/ball; flat `meshBasicMaterial` ink outlines (inverted hull `BackSide`) on hero props only; white table lines/net strips stay unlit for crispness; DPR ceiling 2 capped to the display ratio with adaptive downscaling (`TASK-013`: `QUALITY_PRESETS` + `AdaptiveDpr`).
- **MVP assets (TASK-001–TASK-009):** all current geometry, textures, and synthesized SFX are procedural and local; no external 3D models or textures are bundled.
- **External asset policy (Master, 2026-12-20; `DOCS-001`):** free, openly licensed third-party models, textures, fonts, shaders, and libraries may be pulled from the internet when they clearly improve the game and stay minimal — **never paid** (no paid assets, subscriptions, trials, or services). Every external asset must be recorded in `docs/ASSETS.md` (name, source URL, license, author, purpose) and bundled locally at build time; no runtime network fetches or CDNs.
- **Graphics upgrade plan (TASK-018–TASK-020):** (1) `TASK-018` surface texture pass — **done 2026-12-20**: procedural only in `src/render/textures.ts` (felt weave, grass speckle/patches, wood/rubber grain, ball/racket sheen), generated once and cached per `quality` tier (`low` downscaled, `auto`/`high` full), UV-tiled with `RepeatWrapping`, texel luminance clamped by `SURFACE_CONTRAST_BOUNDS` so ball/rackets/marker/reticle keep contrast; no external files added; (2) `TASK-019` wind & ambient motion — **done 2026-12-20**: `src/render/wind.ts` + `WindAmbient.tsx` share one wind clock/uniforms (`uWindTime`, `uWindStrength`) driving vertex-shader instanced grass/foliage sway, subtle net strip/tape flutter, and two arena pennant flags, plus seeded deterministic instanced drifting leaves and dust motes animated from pure elapsed-time pose samplers with preallocated buffers (zero per-frame allocations); particle counts are quality-tiered (`high` 28 leaves / 40 motes, `low` 10 / 14) and Reduced Motion sets wind strength 0 and hides drifting particles; render-only, no external files; (3) `TASK-020` god rays & post FX — **done 2026-12-20**: `src/render/godRayField.ts` + `GodRays.tsx` render six deterministic camera-facing additive sun-shaft cards (three on low; outside the camera orbit; colors under the bloom threshold) with scrolling value-noise/fbm wisps, soft tapered ends, and a clamped presentation clock; no screen-space god-ray pass or extra render target is allocated. `src/render/postFxEffect.ts` + `PostFX.tsx` add one composite `EffectComposer` pass ordered before selective `Bloom` and `ImpactFrameEffect`: subtle grading (saturation 1.05, contrast 1.04, warm tint), soft edge vignette (0.18), edge-weighted chromatic aberration (0.0018 UV high / 0.6× low), and contact-focused radial blur in freeze/burst/slomo (0.055/0.034/0.014; high 6 / low 3 taps; low displacement ×0.72) with allocation-free director sync. Reduced Motion hides god rays and makes `PostFX` a full shader no-op; no external files. All three are presentation-only, quality-tiered, compatible with selective bloom and the impact-frame pass, and disabled or reduced under Reduced Motion.
- **Toon pipeline (general):** 4-step gradient ramp generated as a small `DataTexture`; rim light; inverted-hull outlines only on hero objects (rackets, ball); simplified blob shadows; DPR ceiling 2 capped to the display ratio (`TASK-013` adds adaptive DPR 0.75–2 auto / 1–2 high / 0.65–1 low, frame-time driven).
- **Timing flash & bloom (`TASK-005B`, redesigned `TASK-020B`, early cue/red variant `TASK-020C`):** billboarded shader beams — palette `gold`: core (RGB `5.2, 3.65, 1.3`) + glow (`1.75, 0.78, 0.14`) + halo (`4.6, 2.85, 0.72`); `red` (incoming rival Smash): core (`7.0, 0.15, 0.1`) + glow (`1.9, 0.08, 0.05`) + halo (`6.0, 0.2, 0.12`); additive, no ink backing. Flash peaks 200 ms before `idealSwingTick` and fades out 50 ms before it. Selective `EffectComposer` + `Bloom` in `src/app/Effects.tsx` (`luminanceThreshold 1.05`, `intensity 1.4`, `radius 0.82`); threshold above normal lit scene colors so only the flash, halo, comet trail head core, rival hex-aura glow, and HDR sparks bloom.
- **Smash comet trail (`TASK-020C`, reworked `TASK-020D`):** `src/render/cometTrailStyle.ts` + `CometTrail.tsx` rebuild a 14-point history-sampled camera-facing ribbon along the ball's recent positions for `ball.isSmash` (flowing bends through bounces/direction changes; dim palette with only the head core above the bloom cut; additive procedural shader; history frozen while stationary, Reduced Motion freezes flame time). The rival Smash telegraph aura is the original pre-TASK-020 hex-ring implementation in `RivalRacket.tsx` (`TASK-020E`). Procedural (no textures/ink), deterministic, zero per-frame allocations, and Reduced Motion friendly.
- **Impact frame (`TASK-006`, post layer `TASK-020`):** fullscreen `ImpactFrameEffect` running on the `EffectComposer` buffer: 4-step posterized ink/paper duotone, luminance ink edges, radial speed lines from the projected contact point, freeze white snap, and accent color-burst flash. `TASK-020` inserts `PostFX` before `Bloom` and `ImpactFrameEffect`, adding a subtle contact-focused radial blur during freeze/burst/slomo plus grading/vignette/chromatic aberration; `PostFX` is a no-op under Reduced Motion, while `ImpactFrameEffect` keeps its own Reduced Motion handling (no speed lines, softer flash). `TASK-013` adds impact-time resolution scaling: while an impact sequence is active, `AdaptiveDpr` briefly multiplies renderer DPR by 0.85 (auto/high) or 0.75 (low) with a 0.5 floor, lowering scene + composer/impact-pass resolution and restoring the adapted DPR when the sequence ends.
- **Particles/shatter:** pre-allocated pools and instanced meshes; no rigid-body debris simulation.
- **Audio (`TASK-008`, metallic clash `TASK-020B`, parry sample `TASK-020F`, recorded palette `TASK-020G`):** the procedural recipes in `src/audio/synth.ts` (paddle pop, paddle thump, charge riser, smash crack, rival smash sting, sub boom, shatter burst, metallic perfect clash, metallic counter clash, table bounce, net hit, floor bounce, shank, score chimes, match win/lose, serve, UI click/back) remain the deterministic fallback rendered into cached AudioBuffers on demand. `TASK-020G` bundles local CC0 recordings (`src/assets/audio/`, logged in `docs/ASSETS.md`) that override the synthesized palette once decoded after the first gesture: paddle hit (`paddlePop`/`serve`), table/floor/net bounces, shank, UI click/back, metal score bell (pitched 0.78× for rival), recorded lose/win stingers, and real glass smash (`shatterBurst`); the three Master-provided MP3s own `SMASH`/`RIVAL_SMASH` (`smash.mp3`), `PERFECT_RETURN` (`perfect.mp3`), and `PERFECT_COUNTER` (`perfect_counter.mp3`), with synthesized `smashCrack`/`rivalSmash`/`perfectClash`/`counterClash` as decode-race fallbacks. `AudioManager` builds master headroom → `DynamicsCompressor` limiter → destination with SFX/UI/music buses, pooled voices (24 SFX + 4 UI) and stereo panners; freeze ducks SFX/music (0.28 gain), burst plays the tier boom/shatter (+ counter clash accent), pause suspends/resumes the AudioContext, and volumes (`masterVolume`/`sfxVolume`, defaults 0.8/0.9) live in the store with sliders in the pause modal. `TASK-020B` lowers the perfect-hit signature/burst mix (clash 0.46/0.54, thump 0.24/0.34; burst boom 0.38/0.72, shatter 0.24/0.6, chime layer 0.2). `TASK-020F` added same-origin bundled-sample loading; `TASK-020G` extends it to all listed recordings (shared URL decode for aliases, no runtime network/CDN fetch; recordings replace pop/crack layers on the provided sample tiers while `paddleThump` stays layered under valid hits). Audio unlocks on the first pointer/keyboard gesture through `AudioDomSync`; UI button clicks play `uiClick`. Optional ambient music can be added later (music bus reserved at 0).
- **Fonts/UI:** bundle an open-licensed display font locally; no runtime CDN or remote requests.
- **Security/privacy:** no backend, no accounts, no secrets, no runtime network calls, no user-generated content. Only versioned settings/records in `localStorage`.

### Bottleneck & Risk Mitigations

| Risk | Mitigation |
|---|---|
| React re-render churn during gameplay | Event-driven Zustand slices; R3F reads refs/snapshots; zero per-frame `setState` |
| Frame-rate-dependent physics or hit timing | Fixed 120 Hz simulation; real-time ms timeline for presentation; tick-stamped input |
| Hit-stop corrupting trajectories | Simulation paused by TimeController; input buffered; render loop continues for FX only |
| Impact-frame GPU cost | Simple fullscreen shader, on-demand only, reduced-resolution scaling during impacts via renderer DPR (×0.85 auto/high, ×0.75 low, floor 0.5; `TASK-013`), quality fallback |
| Graphics FX GPU cost (textures/wind/god rays/post) | Render-only, cached procedural textures, instanced/vertex-shader wind, mesh-card god rays (no screen-space pass, 6/3 cards, under bloom threshold), single composite PostFX pass (6/3 radial taps, no extra render targets), quality tiers, Reduced Motion disables |
| Camera hiding the ball | Ball-safe screen rectangle check; hard cuts only under impact frame; Reduced Motion mode |
| GC stutter | Preallocated vectors, pools for particles/shards, reusable results/scratch and allocation-free swept-collision variants (`*Into`) in the simulation/controller/session/render handoff hot loop (`TASK-013`) |
| AI feeling unfair | Delayed/noisy perception, bounded parameters, no input peeking, point-end-only updates, visible meter |
| Audio autoplay/latency | Unlock on user gesture; pooled one-shots; schedule against `AudioContext.currentTime`; limiter |
| Corrupt local data | Schema validation, try/catch, fall back to defaults |

## 5. Screen & Scene Layout — Block IDs

Every major component gets a stable Block ID. Code files carry the matching header comment, e.g. `// [B-07] Score HUD`.

| Block ID | Layer | Responsibility | Planned file |
|---|---|---|---|
| `B-01` | 3D | Nordic "giants' world" arena (`TASK-021`, reworked `TASK-021B`, framed `TASK-022`, `TASK-022B`, `TASK-022C`, fixed `TASK-024`): elevated terrain with normal grass to the horizon (subtle grass/forest variation, lake sand ring, water-colored lakebed, flat only under the table; no rock/snow gradient) + floating green table (felt weave, timber apron, gold trim, timber posts with gold caps), white lines, white net (unlit parts dim at night), wind-sway grass/flowers/bushes, seeded drifting leaves/dust motes, subtle net flutter (pennant flags removed in TASK-022B); miniature Nordic diorama (wide-based sharp jagged pyramidal mountains closing the horizon (terrain-grass green lower slopes fading to white snow tops, a prominent hero peak on the left of the view; peaks may overlap each other but never trees/structures), cel lake basin + slender open-top longship (painted shields, dragon prow, curled stern, broadside sail) moored broadside to a radial plank dock, viking village — gabled longhouses with coursed stone chimneys/caps, dark timber ridge/eave/door trim, glowing windows, pointed-log palisade, smoke aligned to chimney tops, raised continuous terrain-following dirt path kept clear of trees/clutter, clustered pine forests, boulders, drifting clouds, carved stone torch towers with cel flames raised above the bowl rims, fireflies); sun/moon day-night cycle with warm firelight nights, stars/aurora, cycle-tinted fog with a persisted Fog Distance slider; additive noise-scrolled sun-shaft cards gated by the sun | `src/render/Arena.tsx`, `NordicWorld.tsx`, `dayNight.ts`, `nordicLayout.ts`, `nordicGeometry.ts`, `nordicShaders.ts`, `GodRays.tsx`, `godRayField.ts`, `WindAmbient.tsx`, `textures.ts`, `wind.ts` |
| `B-02` | 3D | Warm paper-white toon ball with sheen map and stronger ink outline (`TASK-021`), speed trail (replaced by the dim flowing history-ribbon comet trail + glowing head on Smash/heavy balls), table shadow | `src/render/Ball.tsx`, `CometTrail.tsx`, `cometTrailStyle.ts` |
| `B-03` | 3D | Handleless player racket (cyan/cream octagon), blade facing rival (−Z) with camera yaw, Smash pull-back + lunge; idle counter-steer tracking | `src/render/PlayerRacket.tsx`, `racketPose.ts`; `PlayerHitController`/`racket.ts` (`setRacketIdleTarget`) |
| `B-04` | 3D | Handleless rival racket (vermilion/indigo hexagon), blade facing player (+Z) with camera yaw; pulsing red hex-ring Smash windup aura telegraph (pre-TASK-020 original: red core glow + rotating hex rings + ink backing, no HDR halo layers) | `src/render/RivalRacket.tsx`, `racketPose.ts`; `AiController.smashTelegraph` |
| `B-05` | 3D | Camera rig and shot director: `SIDE_ISO`, `MENU_SHOWCASE`, `POINT_ORBIT`, `PERFECT_PUNCH`/`RIVAL_PUNCH`, `IMPACT_CLOSE`, ball-safe blend, capped shake, Reduced Motion; plus the `TASK-023` debug free-fly camera (`F3` toggle, WASD + mouse look, Space/E up, C/Q down, Shift boost, Esc exit) that bypasses the director while active | `src/render/CameraRig.tsx`, `src/render/cameraDirector.ts`, `src/render/freeFlyCamera.ts`, `src/app/DebugFlyInput.tsx`; tuning in `src/game/tuning.ts` (`CAMERA`) |
| `B-06` | 3D/Post | Composite post FX (subtle grading, vignette, edge chromatic aberration, contact radial blur in freeze/burst/slomo; tiered taps; no-op under Reduced Motion), impact FX, monochrome frame, shards, shockwave, speed lines, golden perfect-hit sparks, color burst; plus `TASK-027` racket shatter debris/splash FX (pooled shards + blood droplets + ring at the broken vial) | `src/render/PostFX.tsx`, `postFxEffect.ts`, `ImpactLayer.tsx`, `RacketHpFeedbackLayer.tsx`, `racketHpFeedbackStyle.ts`, `impactFrameEffect.ts`, `impactStyle.ts`; timeline in `src/app/timeController.ts`; composer in `src/app/Effects.tsx` |
| `B-07` | DOM HUD | Score, pips, rally count, serve indicator, polite SR live score summary; HP values in the SR summary + polite/assertive HP/break live regions (`TASK-026`/`TASK-027`); bottom gold→cyan timing gauge (`TASK-020F`); dims while impact is active | `src/ui/ScoreHud.tsx`, `MatchOverlay.tsx`, `TimingGauge.tsx`, `src/app/timingGauge.ts` |
| `B-08` | 3D/DOM | Aim reticle on rival half (default `minimal` clean ring; cyan → gold + scale-up when on the marker; optional `bold` style adds ink backing/ticks + outer gold lock ring; player-configurable style and size 60%–160%) + small gold preferred diamond prize that relocates randomly each turn with hop/spin/ripple animation (5–10% rival miss bonus; ink-backed) + soft additive HDR timing flare (tapered core/glow beams + central halo, no ink backing; **early cue** peaking 200 ms before the ideal press; gold normally, **red** for incoming rival Smash; hidden during impact/pause); shank uses muted ink burst | `src/render/AimReticle.tsx`, `PreferredAimMarker.tsx`, `timingFlashStyle.ts`; `src/app/TimingFlash.tsx` + bloom/impact pass via `src/app/Effects.tsx`; model in `src/game/aim.ts` (`getPreferredMarkerTarget`, `isAimAligned`, `getPreferredAimPrecision`), `playerController.ts`, `ai.ts` (`getEffectiveAiMissChance`), `AIM`/`AI`/`RULES` tuning |
| `B-09` | DOM HUD | Impact callout banner ("PERFECT!", "SMASH!", "PERFECT COUNTER!", "RIVAL SMASH!", plus `TASK-027` danger-toned "RACKET BROKE!") and compact HP cue strip (`TASK-027`: +HP / −HP / +HP reset / `RACKET LOW! −N HP`, auto-cleared 1100 ms) | `src/ui/ImpactCallout.tsx`; wording/planning in `src/app/hpFeedback.ts` |
| `B-10` | DOM HUD | AI intensity meter (live adaptive difficulty scalar, starts at the selected Starting AI level — default 45% — clamped 15–95%) | `src/ui/AiIntensityMeter.tsx`; scalar in `src/game/adaptiveAi.ts` (`AdaptiveDifficultyTracker`), synced from `session.rival.profile.skill` at point end |
| `B-11` | DOM Overlay | Pause and settings panel (Resume, Restart Match, Settings, Quit to Menu; settings include volumes, reticle size/style, Fog Distance, Coach Hints, Reduced Motion, Timing Flash, Quality, and `TASK-014` variants: Starting AI, Match Length, Match Format, Arena Palette) | `src/ui/PausePanel.tsx`, `src/ui/SettingsPanel.tsx` (shared with the menu); settings persisted in `src/persistence/storage.ts` |
| `B-12` | DOM Screen | Main menu (title + Start Match + Play Online + How to Play + Settings + local best-streak records; no eyebrow/tagline/debug note) | `src/ui/MainMenu.tsx` |
| `B-13` | DOM Screen | Match result (score, Perfect Counters/Smashes, Longest Rally, Final AI Level, new/best streak, Rematch/Main Menu; `TASK-014` best-of-3: between-round series score + Next Round, deciding-round `SERIES WON/LOST`) | `src/ui/MatchResult.tsx`; stats in `src/app/matchStats.ts`, `MatchSimulation.tsx`, `store.ts` |
| `B-14` | DOM Overlay | READY/serve cue (every ready phase), first-rally coach hint strip (`timing → marker → smash → hp`, toggleable in Settings; HP hint retires on a PERFECT heal or break), controls hint, how-to-play (includes `TASK-027` Racket HP row), SR match instructions | `src/ui/ReadyCue.tsx`, `src/ui/CoachHint.tsx`, `src/ui/ControlsHint.tsx`, `src/ui/MatchOverlay.tsx`; hints in `src/app/onboarding.ts` |
| `B-15` | DOM Overlay | Debug free-fly overlay (`TASK-023`): replaces menu/HUD while flying — `DEBUG FLY · FREE CAMERA` badge, pointer-lock/capture status, centre crosshair, control legend (WASD, Mouse, Space/E, C/Q, Shift), F3/Esc hint, Exit Fly button | `src/ui/DebugFlyOverlay.tsx`; styles in `src/index.css`; state in `src/app/store.ts` (`debugFly`) |
| `B-16` | DOM Screen/Overlay | Environment fallback (`TASK-015`): WebGL 2 unavailable screen (`GRAPHICS UNAVAILABLE` / `WEBGL 2 REQUIRED` + `Try Again`) replacing the app when the probe fails or the Canvas throws at startup; and the WebGL context-lost overlay (`RENDERING PAUSED` / `GRAPHICS INTERRUPTED` alertdialog + `Reload Page`) shown above all screens while rendering is lost | `src/app/WebGLSupport.tsx`, `src/app/WebGLContextGuard.tsx`, `src/app/webglCapability.ts`; styles in `src/index.css`; state in `src/app/store.ts` (`contextLost`) |
| `B-17` | 3D | Racket HP liquid bar (Act 2, `TASK-026`, implemented 2026-12-25): two billboarded procedural glass-vial meshes tracking beside the player and rival rackets; crimson blood fill = HP/100 with sloshing surface driven by racket lateral velocity/acceleration + impact impulses, meniscus, rising bubbles, glass sheen, ink outline, wood/gold cap, four 25/50/75/100 tick marks, low-HP cracks/pulse at ≤30 HP, heal ripple/glint, damage jolt, shard shatter + refill sweep; HP also in the SR live score summary (`B-07`); billboarded 3D scene objects, read-only from event-driven store snapshot, zero per-frame allocations (one shared shader material per bar, direct uniform writes), normal blending below the 1.05 bloom cut, contrast-safe ink backing day/night, low quality halves bubbles/softens cracks, Reduced Motion calms slosh and freezes bubbles | `src/render/RacketHealthBar.tsx`, `src/render/racketHealthBarStyle.ts` (+ tests); HP state/events from `src/game/` (`RACKET_HP`), store counters in `src/app/store.ts`, mount in `src/app/MatchScene.tsx` |
| `B-18` | DOM Screen/Overlay | Online 1v1 lobby & connection overlay (Act 2, `TASK-029`, implemented 2026-12-25): Main Menu "Play Online"; create room (6-char code + copy join link `?room=CODE`), join by code (auto-uppercase, `?room=` prefill), host/guest/side/READY states, ping/RTT + connection line, error states (not found/full/closed/in progress/invalid/version mismatch/rate limited/server offline), opponent-left/reconnect countdown overlays, online status chip replacing `B-10`, online pause/leave/rematch/forfeit result; modal focus trap, SR live regions, Reduced Motion support | `src/ui/OnlineLobby.tsx`, `src/ui/OnlineStatusChip.tsx`, `src/net/roomClient.ts`, `src/net/onlineMatchSession.ts`, `src/net/onlineUi.ts`, `src/app/OnlineMatchController.tsx`, `src/app/OnlineMatchInput.tsx`; styles in `src/index.css` |

### Main Menu — `B-12`

```text
+----------------------------------------------------------------------+
| [B-12 MAIN MENU]                        (background: [B-01] grassland)|
|                                                                      |
|                        ULTIMATE PINGPONG                             |
|                                                                      |
|                        [ START MATCH ]                               |
|                        [ HOW TO PLAY ]  -> B-14                      |
|                        [ SETTINGS ]     -> settings modal            |
|                                                                      |
|       BEST STREAK 4   ·   WINS 5 / 7   (local persistence, B-12)     |
+----------------------------------------------------------------------+
```

### Gameplay HUD — Default Side-Isometric View

```text
+----------------------------------------------------------------------+
| [B-07 SCORE HUD]                                                     |
|   YOU  ● ● ○ ○ ○ ○ ○       2 — 1       ● ○ ○ ○ ○ ○ ○  RIVAL          |
|                      RALLY 04          SERVE: YOU                    |
|                                          [B-10 AI INTENSITY ▮▮▮▯▯]   |
|                                                                      |
|   [B-04 RIVAL RACKET — left]   [B-01 GREEN TABLE + WHITE NET]        |
|                                [B-03 PLAYER RACKET — right]          |
|                   [B-08 AIM RETICLE on rival half]                   |
|                                                                      |
|                    [B-02 BALL + shadow]                              |
|       [B-08 CROSS FLASH from ball — early cue, red on rival Smash]   |
|                                                                      |
|            [B-07 TIMING GAUGE — slider hits gold centre]             |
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

### Debug Free-Fly — `B-15` (`TASK-023`)

```text
+----------------------------------------------------------------------+
| [B-15 DEBUG FLY | FREE CAMERA]   Mouse captured — Esc/F3 to exit    |
|                                                                      |
|                               +  (crosshair)                         |
|                                                                      |
| [W][A][S][D] Move  [Mouse] Look  [Space][E] Up  [C][Q] Down ...      |
|                                         [F3]/[Esc] exit  [ EXIT FLY ] |
+----------------------------------------------------------------------+
```

- **Toggle:** `F3` (or Backquote) at any time; `Esc`, `F3`, losing pointer lock, or **Exit Fly** leaves. Pointer lock is requested on enter/click; when unavailable, click-drag look works as a fallback.
- **Flight:** `W`/`S` move along the full view vector, `A`/`D` strafe horizontally, `Space`/`E` ascend, `C`/`Q` descend, `Shift` boosts (3×, base 7.5 u/s); view fov 55, pitch clamped ±1.45 rad, survey bounds radius 48 around the arena and y −2.35..40. All tuning lives in `CAMERA.debugFly`.
- **State:** while flying, the normal menu/HUD/modal is hidden and `DebugFlyOverlay` is shown. In a match the simulation pauses (tick frozen) and the exact prior pause/deferred-pause state is restored on exit; gameplay aim/swing/smash input is suppressed and a held Smash is released. Presentation/debug-only — never alters physics, scoring, or timing.

### Environment Fallback — `B-16` (`TASK-015`)

```text
+----------------------------------------------------------------------+
| [B-16 WEBGL 2 REQUIRED]                                              |
|                      WEBGL 2 REQUIRED                                |
|  Ultimate Pingpong renders its 3D arena with WebGL 2. Enable         |
|  hardware acceleration or open the game in a current version of      |
|  Chrome, Edge, or Firefox, then try again.                           |
|                       [ TRY AGAIN ]                                  |
+----------------------------------------------------------------------+

+----------------------------------------------------------------------+
| [B-16 GRAPHICS INTERRUPTED — over any screen/modal]                  |
|                GRAPHICS INTERRUPTED                                  |
|  The browser lost the WebGL rendering context. The match is paused   |
|  and resumes automatically as soon as rendering is restored.         |
|                       [ RELOAD PAGE ]                                |
+----------------------------------------------------------------------+
```

- **Probe & fallback:** Three.js 0.187 requires WebGL 2. `probeWebGL2Support()` creates and releases a throwaway `webgl2` context before the Canvas mounts; if it fails (or the Canvas throws at startup, caught by `SceneErrorBoundary`), the `B-16` fallback replaces the scene/menu. `Try Again` re-probes and mounts the app when support returns — no refresh required.
- **Context loss:** on `webglcontextlost` (`preventDefault` so restore is possible) store `contextLost` becomes true: `MatchSimulation` stops stepping, `MatchInput`/`DebugFlyInput`/audio are gated/suspended, a held Smash is released, and the alertdialog appears above all UI. On `webglcontextrestored` the overlay clears, Three.js re-initializes GL, and play resumes from the frozen tick; existing store pause state is preserved.
- **Resize & device DPR:** the Canvas CSS size and drawing buffer follow the viewport (including very small collapsed viewports; aim raycasts skip zero-size rects); `AdaptiveDpr` reseeds its bounds when `devicePixelRatio` changes on resize. Input edge cases: pause keys ignore auto-repeat/modifier chords, `pointercancel` and pause/context-loss/debug-fly releases clear a held Smash, and `Shift` keyup is honored while paused. Storage failures (throwing `localStorage` getter, quota writes, corrupt payloads) fall back to defaults and settings still apply in memory.
- **Accessibility:** the context-lost overlay is a modal `alertdialog` with `aria-labelledby`/`aria-describedby`; the fallback is a heading + explanatory copy + focused primary action; both use static styling under Reduced Motion and `prefers-contrast: more` borders/backgrounds.

### Racket HP Liquid Bar — `B-17` (Act 2, `TASK-026`, implemented 2026-12-25)

```text
Side-isometric match view: each racket carries a slim vertical glass vial billboarded beside it.

      ( beside player racket )                    ( beside rival racket )
        +--------+                                   +--------+
        |  ........  |  glass rim / cap             |  ........  |  ink outline + glass highlight
        |  |      |  |                              |  |      |  |
        |  | ~~~~ |  |  <- sloshing blood surface   |  | ~~~~ |  |  meniscus tilts with racket motion
        |  | #### |  |                              |  | #### |  |
        |  | #### |  |  red liquid fill = HP%       |  |      |  |  low HP: cracks + pulse
        |  | #### |  |  (7/8 full = 87 HP)          |  +--------+  empty = shattered
        +--------+
```

- **Placement:** a slim vertical 3D bar anchored beside each racket head (offset outward from the ball path: player `+Z 0.62`, rival `−Z 0.62`, plus slight vertical bob/Smash pull-back matching the racket visuals; camera-facing billboard, smoothed spring follow so it tracks the racket without jitter). Visible during `ready`/`rally`/`point` in single-player and online; hidden on the menu, while `B-15` debug-fly is active, and during the result screen. The two bars are single billboarded quads (one draw call each) shaded procedurally with no textures.
- **Look:** stylish dark-glass/ink-rimmed vial with a wood/gold cap matching the table trim, crimson blood liquid with darker inner shade and bright meniscus highlight, subtle rising bubbles and glass sheen, 4 small ink-backed tick marks (25/50/75/100). Fill height maps HP 0–100 (smoothed toward the target). At ≤ 30 HP hairline cracks appear (intensity 0.35 at 30 → 1 at 0) and the bar pulses gently; at 0 HP the vial shatters into shards, then refills with a sweep as a fresh vial receives `break_reset` on the next point. Heals show a rising gold-white ripple/glint; damage shows a quick liquid jolt + crimson rim flash; `round_reset` refills also glint.
- **Slosh:** liquid surface tilt/wave is a function of racket lateral velocity/acceleration and recent impact impulses plus deterministic presentation time; it is render-only and never reads or writes physics. No HDR values (all channels ≤ 1.0, normal blending, kept below the 1.05 bloom threshold); zero per-frame allocations (one shared shader material per bar, reused runtime/scratch, direct uniform writes); low quality reduces bubbles (5 → 2) and softens crack width; Reduced Motion damps slosh/impulses to a calm surface, freezes bubble time and pulse, and disables damage shake.
- **Readability & accessibility:** HP also appears in the SR live score summary (`ScoreHud`, e.g., "Your racket 84 HP, rival racket 100 HP") and updates from the event-driven store snapshot; TASK-027 adds break/heal announcements. Fill height + cracks + tick marks + numeric SR readout keep state readable without relying on red/green color alone; dark ink backing keeps contrast safe over day/night palettes and all arena tints.

### Online Lobby — `B-18` (Act 2, `TASK-029`, implemented 2026-12-25; hardened `TASK-031`)

```text
+----------------------------------------------------------------------+
| [B-18 PLAY ONLINE]                                                   |
|                         PLAY ONLINE                                  |
|   [ CREATE ROOM ]  ->  ROOM CODE  K7M2QX   [ COPY LINK ]             |
|                         waiting for opponent...   (ping 24 ms)       |
|   [ JOIN ROOM ]    ->  [ ENTER CODE   ]   [ JOIN ]                   |
|   status: READY / WAITING FOR HOST / ROOM NOT FOUND / SERVER OFFLINE |
|   [ BACK ]                                                           |
+----------------------------------------------------------------------+
```

- **Main menu (`B-12`):** adds **Play Online** alongside Start Match / How to Play / Settings (single-player stays one click away).
- **Lobby:** Create Room shows the 6-character code and a copyable join link (`?room=CODE` opens the lobby with the code prefilled); Join Room accepts a code (auto-uppercase, 6 chars). Lobby shows both players, ready state, RTT/ping, and clear errors (room not found, room full, server offline, version mismatch). Both ready → match starts; host can start after both ready; Leave/Back returns to the menu. `B-18` uses the same modal focus-trap, `:focus-visible`, `prefers-contrast: more`, and Reduced Motion rules as other overlays.
- **In match:** `B-10` AI intensity meter is replaced by a compact online status chip (ping + connection state); `B-07` shows player labels (`YOU` / opponent) and both `B-17` HP bars are visible; local pause/quit asks to leave (opponent gets a forfeit/leave notice); disconnect shows a reconnect countdown; opponent leaving/forfeit shows a result state with Rematch/Leave when both remain.

### Camera Shots & Safety
- **Default (`TASK-005A`, framed in `TASK-005`/`TASK-005B`):** `SIDE_ISO` — elevated side view from the −X side looking at the table center (camera `[-5.1, 3.25, 0.35]`, fov 40, lookAt `[0, 0.3, 0]`). The table length reads roughly horizontally, both handleless rackets (angled slightly toward camera) and the golden timing flash stay unobstructed, and mouse aim rays are cast from this camera.
- **Debug free-fly (`TASK-023`, `B-05`/`B-15`):** `F3`/Backquote detaches the camera into first-person survey flight from the current pose (fov 55) for inspecting the Nordic map. `CameraRig` bypasses shot selection, ball-safety, and scenery clearance only while `debugFly` is active; the shot director is not advanced and resumes from its prior state on exit. Not affected by Reduced Motion (user-driven inspection camera).
- **`IMPACT_CLOSE` (`TASK-007`):** hard cut under the monochrome freeze for player `SMASH` (contact + `[-2.3, 1.2, 0.75]`, fov 32) and `PERFECT_COUNTER` (contact + `[-2.0, 1.05, 0.65]`, fov 30); holds through freeze/burst/slomo and smoothly returns to `SIDE_ISO`.
- **`PERFECT_RETURN` / `RIVAL_SMASH` (`TASK-007`, tuned `TASK-012`):** fast uncut punch-ins (`PERFECT_PUNCH`: 15% dolly toward contact and 13% target weight, fov 37.8; `RIVAL_PUNCH`: behind-player quarter view `[-3.2, 2.95, 2.2]` → `[0, 0.35, -0.6]`, fov 37.5) with smooth returns; no side cutaway so the incoming ball stays readable.
- **`POINT_ORBIT` (`TASK-007`, tuned `TASK-012`):** short slow arc after a point (0.45 rad/s, radius 5.11 around the table center, starting from the `SIDE_ISO` angle) continuing at 0.15 rad/s behind the result screen; returns smoothly to `SIDE_ISO` for the next ready/serve.
- **Smoothing & shake (`TASK-012`):** exponential smoothing seconds `cutReturn 0.08`, `punchAttack 0.022`, `punchReturn 0.10`, `orbitActive 0.045`, `orbitReturn 0.14`, `defaultReturn 0.11`, `menu 0.35`; shake amplitudes `normal 0.012`, `perfectReturn 0.024`, `rivalSmash 0.04`, `smash 0.06`, `perfectCounter 0.082`, `shank 0.014` (still capped at 0.08 and 180 ms).
- **`MENU_SHOWCASE` (`TASK-007`):** slow drift orbit around the grassland table behind the menu (radius 5.55, height 3.05, 0.12 rad/s, fov 40).
- **Safety (`TASK-007`):** `CameraRig` projects the live rally ball to NDC each frame; when it exits the comfort rect (`|x| ≤ 0.6`, `y ∈ [-0.5, 0.54]`) the pose blends smoothly toward `SIDE_ISO`, reaching full base by the safe rect boundary (`|x| 0.78`, `y ∈ [-0.68, 0.72]`). Hard cuts happen only entering `IMPACT_CLOSE` under the focused monochrome frame; all other transitions use exponential pose smoothing. Shake is a deterministic decaying offset capped at 0.08 world units (180 ms). Reduced Motion forces `SIDE_ISO` and disables shake, punch-ins, cutaways, and orbit drift (and softens impact flash/speed lines). Paused holds the camera pose; aim raycasts pause while cutaways/orbits move the camera. The behind-paddle camera stays retired.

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
|             Reticle Size    ──────●──      |
|             Reticle Style   [MINIMAL v]    |
|             Coach Hints     [x]            |
|             Reduced Motion  [ ]            |
|             Timing Flash    [x]            |
|             Quality         [AUTO v]       |
|             Starting AI     [BALANCED v]   |
|             Match Length    [FIRST TO 7 v] |
|             Match Format    [SINGLE v]     |
|             Arena Palette   [CLASSIC v]    |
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

Between rounds (best-of-3 only):
+--------------------------------------------+
| [B-13 MATCH RESULT — BEST OF 3 · ROUND 1]  |
|              ROUND WON!                    |
|              7 — 4                         |
|            ROUNDS · 1 — 0                  |
|        [ NEXT ROUND ] [ MAIN MENU ]        |
+--------------------------------------------+
```

### Controls / How to Play — `B-14`

```text
[B-14 CONTROLS & SERVE HINT]
  READY cue ........... READY / YOUR SERVE · AUTO-SERVE (sweep bar) before every serve
  Coach hint .......... First-rally strip (toggle in Settings): TIMING -> AIM (gold diamond) -> SMASH -> HP, retires per skill / 3 points
  Move Mouse .......... Aim reticle on rival half (racket counter-steers opposite)
  Preferred spot ...... Small gold diamond jumps to a new table spot each turn; hit with reticle on it = rival 5–10% more likely to miss
  Click / Space ....... Swing (press timing sets grade)
  Hold RMB / Shift .... Charge Smash, release at contact
  Esc / P ............. Pause
  Timing flash ........ Early cue: watch the gold/red cross flash, then press/release a beat later = PERFECT
  Rival red aura ...... Rival is winding up a Smash — prepare a Perfect Counter (red flash + comet-trailed ball)
  Racket HP ........... Both rackets 100 HP: PERFECT +8 (cap 100), GOOD −4, EARLY/LATE −8, shank/missed return −12, Smash −6 extra (PERFECT Smash +2); 0 HP shatters and loses the point
  Serve ............... Automatic; alternates every 2 points
```

### Match UX & Flow — `TASK-010`

- **Main menu (`B-12`):** title + Start Match + How to Play + Settings (opens the shared settings panel in a modal; Escape/Close dismisses); local best-streak records (best consecutive match wins and wins/matches played) read from persisted records. No eyebrow/tagline/debug-note copy.
- **Pause & settings (`B-11`, `src/ui/PausePanel.tsx` + `SettingsPanel.tsx`):** Resume, Restart Match, Settings, Quit to Menu. Settings: Master Volume, SFX Volume (clamped 0–1, persisted); Reticle Size slider (60%–160%, default 100%, persisted; scales either reticle style — `TASK-011B`); Reticle Style select (`minimal` default clean ring / `bold` ink-backed + outer gold lock ring, persisted — `TASK-011B`); Coach Hints checkbox (hides the `B-14` first-rally coach hint strip when off, persisted — `TASK-011B`); Reduced Motion checkbox (effective Reduced Motion = OS preference OR setting; drives camera, effects, and CSS motion reduction); Timing Flash checkbox (hides the `B-08` gold/red timing cue when off); Quality select (`auto` / `low` / `high`; `TASK-013` unified presets — `low` uses the low-tier textures/wind/god rays/post FX, DPR 0.65–1, no composer MSAA, impact DPR ×0.75; `auto`/`high` use high-tier visuals, MSAA 4, DPR 0.75–2 / 1–2 capped to the display ratio, impact DPR ×0.85; all presets adapt DPR from smoothed frame time via `AdaptiveDpr`); `TASK-014` variant selects: Starting AI (Rookie 25% / Balanced 45% / Veteran 70% / Legend 90%), Match Length (Rapid first to 5 / Standard first to 7 / Marathon first to 11), Match Format (Single / Best of 3), Arena Palette (Nordic Classic / Violet Dusk / Ember Dawn). All persisted; match variants apply at the next round start, palette applies live.
- **Match result (`B-13`, `src/ui/MatchResult.tsx`):** winner heading (`VICTORY!` / `RIVAL WINS`), final score, Perfect Counters + Smashes (player `PERFECT_COUNTER` and `SMASH` tier hits), Longest Rally + Final AI Level, `NEW BEST STREAK: N` when a win beats the stored best (otherwise `BEST STREAK: N`), Rematch (`startMatch`) and Main Menu (`returnToMenu`). In `TASK-014` best-of-3, non-deciding rounds show `BEST OF 3 · ROUND N`, `ROUND WON!`/`ROUND LOST`, `ROUNDS · p — r`, the round stats, and **Next Round** (`startNextRound`); the deciding round shows `SERIES COMPLETE · BEST OF 3`, `SERIES WON/LOST · p — r`, and Rematch; records update only once the series is decided.
- **Local records:** a completed match increments `matchesPlayed`; player wins increment `wins` and `winStreak` (and `bestStreak` when exceeded); a loss resets `winStreak` to 0; `newBestStreak` is set only on the result screen for a new best win streak. Records and settings persist across restarts, rematches, menus, and reloads.
- **Controls / serve hint (`B-14`):** compact footer hint during play; full How-to-Play modal in the menu (including Serve, focus-loss, and coach-hint guidance); a centered `READY` cue (`ReadyCue.tsx`) with `YOUR SERVE · AUTO-SERVE` / `RIVAL SERVE · AUTO-SERVE`, a gold sweep bar (`RULES.readyDurationMs`, 800 ms), `role="status"` and an aria-label shows during every `ready` phase when not paused (the store phase syncs on the `point -> ready` engine transition). Hidden while paused or after the match ends.
- **First-rally coach hints (`TASK-011`, `TASK-020C`, `TASK-027`, `B-14`):** pure event-driven hints in `src/app/onboarding.ts` (`recordOnboardingEvent` counts valid player returns, marker hits (`aimPrecision > 0`), and `SMASH` tiers, and sets `hpLearned` on a player PERFECT heal or player `racketBreak`; `getCoachHint` returns `timing` until the first valid return, then `marker` until the first marker hit, then `smash` until the first Smash, then `hp` until `hpLearned`, then `null`). `TASK-020C` updates the timing/smash copy to say the cross flash is an early cue and to press/release a beat after it appears; `TASK-027` adds the HP hint (`100 HP`, PERFECT heals +8, 0 HP shatters/loses the point). Shown only during `rally`, hidden during impact/pause or when Coach Hints is disabled in Settings (`TASK-011B`), and retired after 3 total points.
- **Readability & accessibility (`TASK-011`):** `ScoreHud` includes a visually hidden `aria-live="polite"` score summary (`Score: you X, rival Y. Rally N. Your/Rival serve.`) and `role="img"` pips; `MatchOverlay` includes SR match instructions; modal primary/close actions auto-focus on open; `:focus-visible` outlines on buttons/sliders/checkboxes/selects; larger HUD/settings/controls/result type and brighter `--muted` (`#b8bdd6`); `prefers-contrast: more` overrides; Reduced Motion freezes the READY sweep and callout animations; `sr-only` utility added.
- **Focus-loss pause:** `MatchInput` releases a held Smash and toggles pause on window `blur` or `document.visibilitychange` → hidden while a match is running (deferred while an impact sequence is active; no-op when paused, in `matchEnd`, or on the menu).
- **Match stats:** `src/app/matchStats.ts` accumulates player `PERFECT_COUNTER` and `SMASH` hits from engine events; `MatchSimulation` includes them in HUD snapshots and records the result once on `matchEnd`.
- **Motion polish (`TASK-012`):** menu card rise-in, modal backdrop fade + panel pop, READY cue and coach-hint slide-in, score digit and filled-pip pops on change (keyed spans/pip animation), AI meter bar color transition, and button press scale. All new motion is CSS-only and disabled by OS `prefers-reduced-motion` and the in-game `.app-shell--reduced-motion` class.
- **QA hardening & accessibility audit (`TASK-016`):** `scripts/smoke.mjs` (`npm run smoke`) builds the production bundle, serves `dist` locally with `vite preview`, and drives a local Chrome/Edge/Chromium via `playwright-core` (no downloaded browsers, no network beyond localhost): menu + WebGL canvas, DEV bridge stripped, Settings variant controls + persistence, How-to-Play focus/Escape, match start + auto-serve scoring, pause modal focus trap + Escape resume, OS Reduced Motion class toggle, resize canvas buffers, and zero console/page/request errors. Modal dialogs (`ControlsHint`, menu `SettingsPanel`, `PausePanel`, `MatchResult`, `ContextLostOverlay`) trap Tab/Shift+Tab focus (`src/ui/useFocusTrap.ts`) and the menu returns focus to the opening button on close/Escape. A static CSS audit test (`src/app/accessibilityAudit.test.ts`) guards OS/in-game Reduced Motion shortcuts, `:focus-visible` outlines, `prefers-contrast: more`, and `.sr-only`. `src/game/regression.test.ts` fixes engine fault-path coverage (net/out/own-half/second-bounce), a scripted full-match golden digest, and adaptive difficulty invariants. `src/render/dayNight.ts` reuses a scratch array for the dusk color mix (zero per-frame allocation).

### Deployment & Release — `TASK-017`

- **Static hosting:** the production bundle (`dist/`) is fully static — no backend, server functions, or runtime network calls. Vite builds with relative asset URLs (`base: './'`) so the same build works at a local preview root and under a GitHub Pages project path (`/ultimate-pingpong/`).
- **GitHub Pages workflow (`.github/workflows/deploy-pages.yml`):** on push to `main` or manual `workflow_dispatch`, Ubuntu runs `npm ci` → `npm run lint` → `npm run typecheck` → `npm test` → `npm run build`, configures Pages (`actions/configure-pages@v5`, `enablement: true`), uploads `dist/` (`actions/upload-pages-artifact@v3`), and deploys (`actions/deploy-pages@v4`) to the `github-pages` environment. Required permissions: `contents: read`, `pages: write`, `id-token: write`; concurrency group `pages`.
- **Target URL:** `https://asterzzzz.github.io/ultimate-pingpong/`.
- **Live deployment (2026-12-25):** the repository was made public by Master; GitHub Pages is enabled for the repo with build type `workflow` (Source: GitHub Actions, HTTPS enforced). Workflow run `51787294579` completed **successfully** — install, lint, typecheck, all 376 tests, production build, configure, upload, and deploy. The site is live at `https://asterzzzz.github.io/ultimate-pingpong/`; every push to `main` redeploys automatically.
- **Verification:** `npm run smoke` locally (production preview, 9/9), the same smoke script against a temporary static server serving `dist/` at `/ultimate-pingpong/` (9/9), and the deployed runtime via `SMOKE_URL=https://asterzzzz.github.io/ultimate-pingpong/ node scripts/smoke.mjs` (**9/9**, zero console/page/request errors).
- **Release:** package version `1.0.1`; annotated tags `v1.0.0` (initial release) and `v1.0.1` (`TASK-025`, 2026-12-25) on `main` with release notes in `docs/CHANGELOG.md`; Act 2 tasks through `TASK-031` ship under the same `1.0.1` package version per Master's explicit instruction. `README.md` documents features, controls, settings, commands, architecture, live deployment, self-hosting, and asset licensing (the three Master-provided MP3s are now publicly hosted; their licensing remains flagged as unspecified in `docs/ASSETS.md`).

## 6. Roadmap

The full task checklist, statuses, dates, and backlog live in `ROADMAP.md` (TASK-001 through TASK-024 and TASK-013–TASK-017 in Phases 0–4; graphics upgrades TASK-018–TASK-020C sit in Phase 2). Vertical-slice milestone completes at the end of Phase 1. **Act 2 (`TASK-025`–`TASK-031` implemented 2026-12-25; Master-approved 2026-12-25):** `TASK-025`–`TASK-031` delivered racket HP/durability, the `B-17` liquid HP bar, break feedback, the Node authoritative room server, the `B-18` room-code online client, XAMPP + Node self-hosting, and balance/QA/performance hardening; see `ROADMAP.md` for scope and backlog. `v1.0.1` was tagged at `TASK-025` per Master's per-task tagging instruction; package version remains `1.0.1` through `TASK-031` (no `v2.0.0` bump/tag per Master's explicit instruction).

## 7. Assumptions Confirmed by Approval
1. Desktop mouse + keyboard only for the MVP; mobile/touch deferred.
2. Both sides are racket-only floating props — no avatars.
3. First to 7 points, single game, automatic serve.
4. Perfect Counter = PERFECT-timed Return against an incoming rival Smash.
5. Rival Smash gets a pre-contact pulsing red hex-ring windup aura on the rival racket (original pre-TASK-020 look) plus a short monochrome telegraph/callout at contact; the incoming comet-trailed ball shows a red timing flash; full cinematic side cutaways are reserved for player Smash and Perfect Counter.
