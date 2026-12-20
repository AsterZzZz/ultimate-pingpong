# Ultimate Pingpong

Anime-impact 3D arcade ping pong built with React Three Fiber, Three.js, TypeScript, and Vite.

The racket auto-positions; the player owns timing, aim, and smash decisions. Strong hits become mini cutscenes with hit-stop, monochrome impact frames, dynamic camera cuts, and synthesized audio.

## Status

**TASK-004 — Playable debug loop.** The game is playable end-to-end in the browser with a baseline rival AI, first-to-7 matches, auto-serve, tick-stamped player timing, smash charge, mouse-raycast aim, pause, match result, and rematch. Visuals are still placeholder geometry; toon shading, impact frames, dynamic cameras, audio, adaptive difficulty, and full menu/settings polish arrive in TASK-005–TASK-010. Backed by **103 unit tests across 16 files**.

## How to Play (Debug Loop)

| Input | Action |
|---|---|
| Move mouse | Aim the cyan reticle on the rival half |
| Left click / Space | Swing (tap). Timing grades: PERFECT ±50 ms, GOOD ±130 ms, EARLY/LATE ±230 ms |
| Hold right click / Shift | Charge a Smash; release at contact. Hold ≥120 ms for a valid Smash |
| Esc / P | Pause / resume (Resume, Restart Match, Quit to Menu) |

- First to 7 points wins. Serves alternate every 2 points.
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
