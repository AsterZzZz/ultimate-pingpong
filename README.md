# Ultimate Pingpong

Anime-impact 3D arcade ping pong built with React Three Fiber, Three.js, TypeScript, and Vite.

The racket auto-positions; the player owns timing, aim, and smash decisions. Strong hits become mini cutscenes with hit-stop, monochrome impact frames, dynamic camera cuts, and synthesized audio.

## Status

**TASK-003 — Racket and hit model.** The deterministic 120 Hz simulation core and the pure racket/hit model live in `src/game/`: ball physics, scoring, seeded RNG, intercept prediction, bounded racket auto-position, tick-stamped input, aim raycast math, timing grades, arcade shot solver, impact-tier resolver, and the `PlayerHitController` orchestration model, backed by **88 unit tests across 14 files**. The live DOM/input adapter, baseline AI, toon scene, impact director, and camera systems arrive in later roadmap tasks.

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
