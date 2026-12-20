# Ultimate Pingpong

Anime-impact 3D arcade ping pong built with React Three Fiber, Three.js, TypeScript, and Vite.

The racket auto-positions; the player owns timing, aim, and smash decisions. Strong hits become mini cutscenes with hit-stop, monochrome impact frames, dynamic camera cuts, and synthesized audio.

## Status

**TASK-005 — Toon scene & hero props.** The playable loop now renders a stylized grassland arena with a traditional green ping-pong table (white border/center lines), white net, handleless floating toon rackets, a white toon ball with trail and shadow, and an ink-backed aim reticle and timing ring from a side-isometric camera. Gameplay includes baseline rival AI, first-to-7 matches, opposite aim steering, racket hitbox collision + mistimed shanks, tick-stamped timing, smash charge, pause, match result, and rematch. Impact frames/audio/dynamic camera/adaptive AI/full UX arrive in TASK-006–TASK-010. Backed by **112 unit tests across 16 files**.

## How to Play (Debug Loop)

| Input | Action |
|---|---|
| Move mouse | Aim the cyan reticle on the rival half. The racket shifts opposite your aim — extreme aim pulls it off the ball |
| Left click / Space | Swing (tap). Press as the timing ring closes; gold flash = PERFECT. Timing grades: PERFECT ±50 ms, GOOD ±130 ms, EARLY/LATE ±230 ms |
| Hold right click / Shift | Charge a Smash; release as the timing ring closes. Hold ≥120 ms for a valid Smash |
| Esc / P | Pause / resume (Resume, Restart Match, Quit to Menu) |

- First to 7 points wins. Serves alternate every 2 points.
- If the ball meets your racket hitbox with bad or no timing, it shanks weakly into the net or your own half. If your aim has pulled the racket out of reach, the ball passes untouched — a true miss.
- A PERFECT Return against an incoming RIVAL SMASH is a PERFECT COUNTER.
- After a match ends, choose **Rematch** or **Main Menu**.
- In development builds only, `window.__ultimatePingpong.session` exposes the live `MatchSession` for debugging and smoke tests.

See `ROADMAP.md` for the full plan and `docs/SPEC_AND_LAYOUT.md` for the approved specification.

## Requirements

- Node.js >= 22.12.0
- npm

## Commands

| Purpose | Command |
|---|---|
| Run dev server (`http://127.0.0.1:5173`) | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Unit tests | `npm test` |
| Production build | `npm run build` |
| Preview production build (`http://127.0.0.1:4173`) | `npm run preview` |

## Project Docs

- `AGENTS.md` — operating rules, DoD, and verified commands
- `ROADMAP.md` — phased task checklist and backlog
- `docs/SPEC_AND_LAYOUT.md` — approved spec, diagrams, data blueprint, Block IDs, wireframes
- `docs/ARCHITECTURE.md` — module registry, invariants, and Block ID registry
- `docs/CHANGELOG.md` — task-level history
