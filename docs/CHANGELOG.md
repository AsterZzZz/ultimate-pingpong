# Changelog

All notable changes to Ultimate Pingpong are recorded here. Entries are newest first.
Format: `YYYY-MM-DD — TASK-xxx — <summary>. Verification: <checks>.`

## Unreleased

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
