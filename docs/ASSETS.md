# Ultimate Pingpong — Asset Registry & Policy

Single registry for any third-party asset pulled into the project.

## Policy (Master, 2026-12-20)

- **Free only — never pay.** No paid assets, subscriptions, trials, or paid services. Do not enter payment details anywhere.
- **Minimal and justified.** Prefer procedural/local generation; pull an external asset only when it clearly improves visual or audio quality.
- **Openly licensed.** Acceptable licenses include CC0 / public domain, CC-BY, MIT, BSD, Apache-2.0, OFL (fonts), or equivalent. Avoid unclear, non-commercial, or share-alike licenses unless the project can comply.
- **Log everything here before merging.** Name, type, source URL, license, author, where it is used, and any required attribution.
- **Bundle locally.** External files are vendored into the repo (`src/assets/`, `public/`) and imported at build time; the game must make **no runtime network fetches or CDN requests**.
- **Keep the game's identity.** Third-party assets must fit the grassland toon, anime-impact art direction and must not reduce gameplay readability (ball, rackets, gold marker, reticle).
- **Audio uses synthesized fallbacks plus logged local recordings** (`src/audio/synth.ts` + `src/assets/audio/`); any external sound/font is treated like any other asset and logged below.

## Registered Third-Party Assets

| Asset | Type | Source URL | License | Author | Used in | Notes |
|---|---|---|---|---|---|---|
| `smash.mp3` | Sound effect (Smash) | — (Master-provided local file `Smash.mp3`) | Unspecified (Master-provided) | — | `TASK-020G` player Smash (`SMASH`) and rival Smash (`RIVAL_SMASH`) | Bundled verbatim at `src/assets/audio/smash.mp3`, imported at build time, decoded + cached at runtime (no runtime network/CDN fetch). Master explicitly required this exact file. License/attribution are unknown — flag for Master to confirm before any public distribution. |
| `perfect.mp3` | Sound effect (perfect return) | — (Master-provided local file `perfect.mp3`) | Unspecified (Master-provided) | — | `TASK-020G` normal perfect hit (`PERFECT_RETURN`) | Bundled verbatim at `src/assets/audio/perfect.mp3`, imported at build time, decoded + cached at runtime (no runtime network/CDN fetch). Master explicitly required this exact file. License/attribution are unknown — flag for Master to confirm before any public distribution. |
| `perfect_counter.mp3` | Sound effect (Perfect Counter) | — (Master-provided local file `Perfect counter.mp3`) | Unspecified (Master-provided) | — | `TASK-020G` Perfect Counter (`PERFECT_COUNTER`) | Bundled verbatim at `src/assets/audio/perfect_counter.mp3`, imported at build time, decoded + cached at runtime (no runtime network/CDN fetch). Byte-identical to the `TASK-020F` `melee_parry_success.mp3` (MD5 `e89076bc45b7a0ae6c59aacb62b10220`), which it replaces. Master explicitly required this exact file. License/attribution are unknown — flag for Master to confirm before any public distribution. |
| `paddle_hit.mp3` | Sound effect (ping-pong ball hit) | https://freesound.org/people/michorvath/sounds/269718/ | CC0 1.0 (public domain) | michorvath | `TASK-020G` `paddlePop` + `serve` | Freesound "Ping pong ball hit" (4.9★, 48 ratings), trimmed to 0.07–0.32 s, mono 44.1 kHz, peak-normalized, re-encoded locally at `src/assets/audio/paddle_hit.mp3`. |
| `table_bounce.mp3` | Sound effect (table bounce) | https://freesound.org/people/giddster/sounds/414461/ | CC0 1.0 (public domain) | giddster | `TASK-020G` `tableBounce` | Freesound "Dropping ping pong ball on table 2" (5.0★, 3 ratings), first bounce trimmed to 0.17–0.47 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/table_bounce.mp3`. |
| `floor_bounce.mp3` | Sound effect (floor bounce) | https://freesound.org/people/bruno.auzet/sounds/529788/ | CC0 1.0 (public domain) | bruno.auzet | `TASK-020G` `floorBounce` | Freesound "ping pong.wav" (5.0★, 3 ratings), single tiled-floor bounce extracted at ~10.65–10.91 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/floor_bounce.mp3`. |
| `net_hit.mp3` | Sound effect (net impact) | https://freesound.org/people/amsaenz03/sounds/788265/ | CC0 1.0 (public domain) | amsaenz03 | `TASK-020G` `netHit` | Freesound "Net Impact Tennis Ball Smacks Bounces" (4.7★, 3 ratings), net-impact event extracted at 0.63–0.87 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/net_hit.mp3`. |
| `shank.mp3` | Sound effect (mishit) | https://freesound.org/people/14FPanskaBubik_Lukas/sounds/418556/ | CC0 1.0 (public domain) | 14FPanskaBubik_Lukas | `TASK-020G` `shank` | Freesound "Ping pong hit.WAV" (4.7★, 16 ratings), single hit trimmed to 0.725–0.905 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/shank.mp3`; played at reduced rate as a weak mishit. |
| `ui_click.mp3` | Sound effect (UI click) | https://freesound.org/people/adh.dreaming/sounds/671105/ | CC0 1.0 (public domain) | adh.dreaming | `TASK-020G` `uiClick` | Freesound "Classic Click" (5.0★, 20 ratings), trimmed to 0.07 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/ui_click.mp3`. |
| `ui_back.mp3` | Sound effect (UI back) | https://freesound.org/people/KieranKeegan/sounds/418231/ | CC0 1.0 (public domain) | KieranKeegan | `TASK-020G` `uiBack` | Freesound "UI back sound" (4.8★, 26 ratings), trimmed to 0.295–0.475 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/ui_back.mp3`. |
| `bell_score.mp3` | Sound effect (score bell) | https://freesound.org/people/Tairblenn/sounds/549897/ | CC0 1.0 (public domain) | Tairblenn | `TASK-020G` `scorePlayer`, `scoreRival` (`scoreRival` played at 0.78× rate) | Freesound "bell2.wav" (5.0★, 11 ratings), small metal bell struck with a teaspoon, trimmed to 1.10 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/bell_score.mp3`. |
| `match_lose.mp3` | Sound effect (match lose) | https://freesound.org/people/Tairblenn/sounds/549897/ (derived) | CC0 1.0 (public domain) | Tairblenn | `TASK-020G` `matchLose` | Derived locally from the same CC0 `bell2.wav` recording: three descending pitched bell notes (0.78×/0.62×/0.52× rates, staggered 0/150/320 ms) mixed to 1.52 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/match_lose.mp3`. |
| `match_win.mp3` | Sound effect (match win) | https://freesound.org/people/el_boss/sounds/677859/ | CC0 1.0 (public domain) | el_boss | `TASK-020G` `matchWin` | Freesound "Game Success Fanfare" (4.8★, 24 ratings), trimmed to 0.15–2.57 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/match_win.mp3`. |
| `glass_smash.mp3` | Sound effect (impact burst shatter) | https://freesound.org/people/dwswords/sounds/848312/ | CC0 1.0 (public domain) | dwswords | `TASK-020G` `shatterBurst` | Freesound "Glass Smash" (5.0★, 13 ratings, Rode shotgun mic + Zoom H6 recording), crash trimmed to 0.38–1.38 s, mono 44.1 kHz, peak-normalized, at `src/assets/audio/glass_smash.mp3`. |

All other geometry, textures, shaders, fonts, and audio remain procedural/local (as of DOCS-001, 2026-12-20; TASK-018 surface textures, TASK-019 wind/ambient motion, TASK-020 god rays/post FX, TASK-020B timing flare/golden sparks/metallic clash SFX, and TASK-020C/D/E comet trail/red timing palette and original rival aura were implemented procedurally in `src/render/textures.ts`, `src/render/wind.ts`, `src/render/WindAmbient.tsx`, `src/render/godRayField.ts`, `src/render/GodRays.tsx`, `src/render/postFxEffect.ts`, `src/render/PostFX.tsx`, `src/render/timingFlashStyle.ts`, `src/app/TimingFlash.tsx`, `src/render/ImpactLayer.tsx`, `src/render/cometTrailStyle.ts`, `src/render/CometTrail.tsx`, `src/render/RivalRacket.tsx`, and the synthesized fallbacks in `src/audio/synth.ts`; the reference parry audio and fire/comet reference images were used for spectral/visual inspiration only and are not bundled). `TASK-020G` adds the three Master-provided MP3s and ten CC0 Freesound recordings (eleven bundled files including the derived `match_lose.mp3`); no paid assets, CDNs, or runtime network fetches are used.

## Templates

When adding an asset, replace the placeholder row above with entries like:

| Asset | Type | Source URL | License | Author | Used in | Notes |
|---|---|---|---|---|---|---|
| `felt_weave.png` | Texture | `https://example.org/...` | CC0 1.0 | Example Author | `TASK-018` table material | Bundled at `src/assets/textures/felt_weave.png` |
| `SomeFont-Regular.woff2` | Font | `https://example.org/...` | SIL OFL 1.1 | Example Foundry | UI headings | Local bundle; include `OFL.txt` copy |
