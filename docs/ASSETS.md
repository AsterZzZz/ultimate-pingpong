# Ultimate Pingpong — Asset Registry & Policy

Single registry for any third-party asset pulled into the project.

## Policy (Master, 2026-12-20)

- **Free only — never pay.** No paid assets, subscriptions, trials, or paid services. Do not enter payment details anywhere.
- **Minimal and justified.** Prefer procedural/local generation; pull an external asset only when it clearly improves visual or audio quality.
- **Openly licensed.** Acceptable licenses include CC0 / public domain, CC-BY, MIT, BSD, Apache-2.0, OFL (fonts), or equivalent. Avoid unclear, non-commercial, or share-alike licenses unless the project can comply.
- **Log everything here before merging.** Name, type, source URL, license, author, where it is used, and any required attribution.
- **Bundle locally.** External files are vendored into the repo (`src/assets/`, `public/`) and imported at build time; the game must make **no runtime network fetches or CDN requests**.
- **Keep the game's identity.** Third-party assets must fit the grassland toon, anime-impact art direction and must not reduce gameplay readability (ball, rackets, gold marker, reticle).
- **Audio stays synthesized by default** (`src/audio/synth.ts`); any external sound/font is treated like any other asset and logged below.

## Registered Third-Party Assets

| Asset | Type | Source URL | License | Author | Used in | Notes |
|---|---|---|---|---|---|---|
| `melee_parry_success.mp3` | Sound effect (parry success) | — (Master-provided local file `melee_parry_success_333ec.mp3`) | Unspecified (Master-provided) | — | `TASK-020F` perfect-hit parry (`PERFECT_RETURN` / `PERFECT_COUNTER`) | Bundled at `src/assets/audio/melee_parry_success.mp3`, imported at build time, decoded + cached at runtime on the audio context (no runtime network/CDN fetch). Master explicitly required this exact file. License/attribution are unknown — flag for Master to confirm before any public distribution. |

All other geometry, textures, shaders, fonts, and audio remain procedural/local (as of DOCS-001, 2026-12-20; TASK-018 surface textures, TASK-019 wind/ambient motion, TASK-020 god rays/post FX, TASK-020B timing flare/golden sparks/metallic clash SFX, and TASK-020C/D/E comet trail/red timing palette and original rival aura were implemented procedurally in `src/render/textures.ts`, `src/render/wind.ts`, `src/render/WindAmbient.tsx`, `src/render/godRayField.ts`, `src/render/GodRays.tsx`, `src/render/postFxEffect.ts`, `src/render/PostFX.tsx`, `src/render/timingFlashStyle.ts`, `src/app/TimingFlash.tsx`, `src/render/ImpactLayer.tsx`, `src/render/cometTrailStyle.ts`, `src/render/CometTrail.tsx`, `src/render/RivalRacket.tsx`, and `src/audio/synth.ts`, so no external files were added; the reference parry audio and fire/comet reference images were used for spectral/visual inspiration only and are not bundled). The single exception is the Master-provided parry MP3 above.

## Templates

When adding an asset, replace the placeholder row above with entries like:

| Asset | Type | Source URL | License | Author | Used in | Notes |
|---|---|---|---|---|---|---|
| `felt_weave.png` | Texture | `https://example.org/...` | CC0 1.0 | Example Author | `TASK-018` table material | Bundled at `src/assets/textures/felt_weave.png` |
| `SomeFont-Regular.woff2` | Font | `https://example.org/...` | SIL OFL 1.1 | Example Foundry | UI headings | Local bundle; include `OFL.txt` copy |
