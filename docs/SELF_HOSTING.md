# Ultimate Pingpong — Self-Hosting Guide (XAMPP + Node)

`TASK-030` — run the static web client with **XAMPP Apache** and the authoritative **Node room server** on one PC (the host) so friends on the same LAN can play private room-code 1v1. No paid services, no subscriptions, no CDNs, no accounts, and no database; everything needed is in this repository and Node's `ws` dependency.

---

## 1. Topology

```text
  Same Wi-Fi / LAN
  ┌────────────────────┐        HTTP (static files)        ┌──────────────────────────────┐
  │ Player A browser   │ ───────────────────────────────▶ │ XAMPP Apache (port 80/8080)  │
  │ http://<lan-ip>/   │                                  │ htdocs/ultimate-pingpong/    │
  │   ultimate-pingpong│                                  │  = built dist/ (index.html + │
  └─────────┬──────────┘                                  │    ./assets/...)             │
            │ ws://<lan-ip>:8787/ws                       └──────────────────────────────┘
            │ (or wss:// via reverse proxy)                              ▲
            ▼                                                            │ files copied by
  ┌──────────────────────────────────────────────────────────┐          │ npm run host:prepare
  │ Node room server (server/, built to dist-server/index.js)│──────────┘
  │  · /ws   authoritative 120 Hz rooms, 30 Hz snapshots     │
  │  · /health status JSON                                   │
  │  · port 8787 by default (HOST/PORT env)                  │
  └───────────────────────────▲──────────────────────────────┘
                              │ ws://<lan-ip>:8787/ws
  ┌───────────────────────────┴──────────────────────────────┐
  │ Player B browser (http://<lan-ip>/ultimate-pingpong/)     │
  └──────────────────────────────────────────────────────────┘
```

- The single-player game is a static bundle. Opening the menu and playing offline makes **zero** network requests; the browser opens a WebSocket only after **Play Online** is clicked.
- The room server imports the pure `src/game/` simulation and is the only authority for physics, timing grades, rules, racket HP, and score.
- Rooms live in memory only and expire after 10 minutes idle (lobby/ended) or after the reconnect grace window.

---

## 2. Requirements

- Windows PC with **XAMPP** installed (default `C:\xampp`) — Apache is the only XAMPP component used.
- **Node.js ≥ 22.12.0** and npm (verified with Node 24.24.0 / npm 11.11.1).
- Both players on the same LAN / Wi-Fi (or a VPN such as Tailscale/WireGuard).
- The host PC's firewall allows inbound TCP **80** (Apache; or 8080 if you changed XAMPP) and **8787** (room server) on **Private** networks only.
- Free/open-source only: `ws` (MIT) is the room server's only runtime dependency. No paid hosting, paid assets, subscriptions, or CDNs are used.

---

## 3. Quick Start (Windows, one PC hosts)

From the project root (`C:\Zcode_folder\Ultimate_Pingpong` or wherever you cloned it):

```powershell
npm install

# Build client + room server, copy dist/ to C:\xampp\htdocs\ultimate-pingpong
npm run host:prepare

# Find the URLs to share
npm run lan:ip
```

Then:

1. Open the **XAMPP Control Panel** and click **Start** next to **Apache** (leave MySQL/FileZilla/Mercury off).
2. Start the room server — either double-click `scripts\start-host.cmd` (builds + copies + runs the server) or, after `host:prepare`, double-click `scripts\start-room-server.cmd` (or run `npm run server` / `npm run server:start`).
3. Both players open the printed client URL, e.g. `http://<lan-ip>/ultimate-pingpong/` (use `:8080` if your XAMPP Apache listens on 8080).
4. Player A: **Play Online → Create Room** → share the 6-character code or **Copy Join Link** (`?room=CODE`).
5. Player B: open the link (code prefilled) or **Play Online → Join Room** → enter the code.
6. Both press **Ready** → the server starts the match. `Esc`/`P` asks the server to pause for both players; pause/result offer **Leave Match (Forfeit)** and **Rematch**.

### One-click helper scripts

| Script | What it does |
|---|---|
| `scripts\start-host.cmd` | Builds client + server (`npm run build:all`), copies `dist/` to XAMPP htdocs (`scripts\prepare-xampp.mjs`), then runs the room server in the same window. Start Apache in XAMPP Control Panel separately. |
| `scripts\prepare-xampp.cmd` | Builds client + server and copies `dist/` to XAMPP htdocs only. |
| `scripts\start-room-server.cmd` | Builds `dist-server/` if missing, then runs it on `PORT` (default 8787). |
| `npm run lan:ip` | Prints LAN IPv4 addresses, client URL, WebSocket URL, health URL, and proxy-override example link. |
| `npm run host:prepare` | `build:all` + copy `dist/` into `C:\xampp\htdocs\ultimate-pingpong`. |

Environment overrides for the copy script: `XAMPP_HOME` (default `C:/xampp`), `XAMPP_SUBPATH` (default `ultimate-pingpong`), `XAMPP_HTDOCS` (default `%XAMPP_HOME%/htdocs`), or `XAMPP_TARGET` (exact target directory). `XAMPP_SUBPATH`, `WEB_PORT`, and `ROOM_PORT` also affect the URLs printed by `lan-ip` / `prepare-xampp`.

---

## 4. Manual Deployment (without the scripts)

```powershell
npm install
npm run build:all               # dist/ (client) + dist-server/index.js (room server)
# copy the CONTENTS of dist/ into C:\xampp\htdocs\ultimate-pingpong\
Copy-Item -Recurse -Force .\dist\* C:\xampp\htdocs\ultimate-pingpong\
```

- Start Apache in the XAMPP Control Panel.
- Run the room server: `npm run server:start` (or `node dist-server/index.js`; set `PORT`/`HOST` env if needed).
- XAMPP's default `DocumentRoot "C:/xampp/htdocs"` already serves `http://<lan-ip>/ultimate-pingpong/`. No Apache config edit is required for the default sub-path setup.
- If you prefer serving from another folder or at the root, add an `Alias`/`VirtualHost` (see `scripts/apache-ultimate-pingpong.conf.example`). The Vite build uses `base: './'`, so relative assets work at the root or any sub-path.
- If Apache listens on a non-default port, set `WEB_PORT` for `npm run lan:ip` and use `http://<lan-ip>:<port>/ultimate-pingpong/`.

---

## 5. Room Server Configuration

`server/index.ts` reads:

| Env | Default | Meaning |
|---|---|---|
| `PORT` | `8787` | Room server HTTP + WebSocket port |
| `HOST` | `0.0.0.0` | Bind address (use `127.0.0.1` when fronted by a reverse proxy and not exposing 8787 directly) |

Endpoints:

- `GET /health` → JSON `{ ok, service, protocolVersion, rooms, connections, snapshotHz, uptimeSeconds }`
- `WS /ws` → protocol v1 room/match traffic
- Anything else → `404` JSON

Example health check from another device on the LAN:

```powershell
curl http://<lan-ip>:8787/health
```

---

## 6. Client WebSocket URL Resolution

The browser client (`src/net/roomClient.ts`) chooses the room-server URL in this order:

1. **Runtime `?ws=` query override** — e.g. `http://<lan-ip>/ultimate-pingpong/?ws=ws://<lan-ip>/ws` or `?ws=wss://pingpong.example.com/ws` (only `ws://` and `wss://` are accepted). The lobby's **Copy Join Link** preserves the `ws` parameter so guests open the same server.
2. **Build-time env `VITE_ROOM_SERVER_URL`** — e.g.:
   ```powershell
   $env:VITE_ROOM_SERVER_URL = "ws://192.168.1.38:8787/ws"
   npm run build
   # then copy dist/ to XAMPP again
   ```
3. **Derived default** — `ws://<page-host>:8787/ws` for HTTP pages, `wss://<page-host>:8787/ws` for HTTPS pages (port 8787, path `/ws`).

| Scenario | Page URL | Resulting WebSocket |
|---|---|---|
| Default XAMPP + Node (same PC) | `http://192.168.1.38/ultimate-pingpong/` | `ws://192.168.1.38:8787/ws` |
| Apache single-port proxy (`/ws` → 8787) | `http://192.168.1.38/ultimate-pingpong/?ws=ws%3A%2F%2F192.168.1.38%2Fws` | `ws://192.168.1.38/ws` → proxied to `127.0.0.1:8787` |
| HTTPS Apache/Caddy proxy | `https://pingpong.example.com/ultimate-pingpong/?ws=wss%3A%2F%2Fpingpong.example.com%2Fws` | `wss://pingpong.example.com/ws` → proxied to `127.0.0.1:8787` |
| Same-PC local test | `http://localhost/ultimate-pingpong/` | `ws://localhost:8787/ws` |

> HTTPS pages cannot open an insecure `ws://` socket (browsers block mixed content). Use `wss://` (via a TLS reverse proxy) or serve over HTTP on the LAN only.

---

## 7. Windows Firewall (LAN / Private networks)

Allow the room server port (and Apache if Windows prompted or blocks it). Run **PowerShell as Administrator**:

```powershell
# Room server (TCP 8787) — Private profile only
New-NetFirewallRule -DisplayName "Ultimate Pingpong Room Server" `
  -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8787 -Profile Private

# Apache HTTP (TCP 80) — usually allowed when XAMPP first starts; add if LAN clients time out
New-NetFirewallRule -DisplayName "XAMPP Apache (Ultimate Pingpong)" `
  -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80 -Profile Private
```

Checks:

```powershell
Get-NetConnectionProfile                 # confirm your Wi-Fi/Ethernet profile is Private
Get-NetFirewallProfile                   # confirm Private firewall state
Test-NetConnection <lan-ip> -Port 8787   # from the other PC (PowerShell)
```

- Make sure the network profile is **Private** (not Public); Windows blocks inbound connections on Public networks by default.
- If another device cannot reach the host, temporarily disable its VPN or allow local-subnet traffic, and check the router's "AP isolation / client isolation" setting.
- Only open these ports on your local network. Do **not** port-forward 8787 to the internet in plain `ws://` (see TLS section).

---

## 8. Optional Single-Port Apache Reverse Proxy (`mod_proxy_wstunnel`)

Use this when you want everything on Apache's port (80/443) instead of exposing 8787 separately.

1. In `C:\xampp\apache\conf\httpd.conf`, uncomment:
   ```apache
   LoadModule proxy_module modules/mod_proxy.so
   LoadModule proxy_http_module modules/mod_proxy_http.so
   LoadModule proxy_wstunnel_module modules/mod_proxy_wstunnel.so
   ```
2. Add to `httpd.conf` (or your vhost):
   ```apache
   ProxyPass        /ws     ws://127.0.0.1:8787/ws
   ProxyPassReverse /ws     ws://127.0.0.1:8787/ws
   ProxyPass        /health http://127.0.0.1:8787/health
   ProxyPassReverse /health http://127.0.0.1:8787/health
   ```
3. Restart Apache from the XAMPP Control Panel.
4. Run the room server (optionally bound to localhost: `HOST=127.0.0.1 PORT=8787 npm run server:start`) and open:
   `http://<lan-ip>/ultimate-pingpong/?ws=ws%3A%2F%2F<lan-ip>%2Fws`
   (or build with `VITE_ROOM_SERVER_URL=ws://<lan-ip>/ws`).
5. Verify `http://<lan-ip>/health` returns the room-server JSON through Apache.

An annotated snippet lives in `scripts/apache-ultimate-pingpong.conf.example`.

---

## 9. TLS / WSS for Non-LAN Exposure

LAN-only play over `ws://` is fine. If players connect across the internet, **terminate TLS** and use `wss://`:

- **Recommended:** keep the Node room server bound to `127.0.0.1:8787`, expose only an HTTPS/WSS reverse proxy (Apache with `mod_ssl` + `mod_proxy_wstunnel`, or a free/open-source proxy such as Caddy/nginx with a certificate from Let's Encrypt — free).
- Apache HTTPS example (after enabling `mod_ssl` and a certificate for your hostname):
  ```apache
  <VirtualHost *:443>
    SSLEngine on
    SSLCertificateFile    "C:/xampp/apache/conf/ssl.crt/server.crt"
    SSLCertificateKeyFile "C:/xampp/apache/conf/ssl.key/server.key"
    DocumentRoot "C:/xampp/htdocs"
    ProxyPass        /ws     ws://127.0.0.1:8787/ws
    ProxyPassReverse /ws     ws://127.0.0.1:8787/ws
    # ... serve /ultimate-pingpong from htdocs ...
  </VirtualHost>
  ```
  Open `https://<hostname>/ultimate-pingpong/?ws=wss%3A%2F%2F<hostname>%2Fws` (the TLS proxy accepts `ws://127.0.0.1:8787/ws` upstream and speaks `wss://` to browsers).
- Port-forward only the TLS port (443 / 80 redirect) on your router — **never** forward plain 8787 to the internet.
- A self-signed certificate triggers browser warnings and may fail `wss://` in some browsers; use a trusted certificate (Let's Encrypt free or your own trusted CA).
- Set `HOST=127.0.0.1` for the Node process when proxying so port 8787 is not reachable from outside the host PC.

**Security notes:** rooms are private by 6-character code, not by accounts or passwords. Anyone who guesses/shares a code while the room exists can join a free seat. The server validates and rate-limits inputs and is authoritative, but it is an in-memory LAN game server (no persistence, no moderation, no anti-cheat beyond server simulation). Keep it on trusted networks or behind your own TLS/auth proxy if exposing beyond friends.

---

## 10. Verification Checklist

1. **Single-player stays offline**
   - Stop the room server (or disconnect the network) and open the static client. Start Match works; the browser devtools Network tab shows no WebSocket and no external requests.
   - `npm run smoke` still passes 9/9 against the production build.
2. **GitHub Pages static build still works**
   - `npm run build` emits relative `./assets/...` URLs (`base: './'`). The Pages workflow (`.github/workflows/deploy-pages.yml`) still deploys `dist/` only; no backend is required for single-player.
   - After pushing to `main`, verify with `SMOKE_URL=https://asterzzzz.github.io/ultimate-pingpong/ node scripts/smoke.mjs`.
3. **Room server health**
   - Locally: `curl http://127.0.0.1:8787/health` → `{ ok: true, protocolVersion: 1, snapshotHz: 30, … }`.
   - From another LAN device: `curl http://<lan-ip>:8787/health`.
4. **Two-browser smoke**
   - Automated local check (Node room server + Vite preview): `npm run smoke:online` → 7/7 checks.
   - Automated check against the real XAMPP + Node deployment (with Apache and the room server running, after `npm run host:prepare`):
     ```powershell
     $env:SMOKE_ONLINE_URL = "http://<lan-ip>/ultimate-pingpong/"
     node scripts/smoke-online.mjs
     ```
     Drives the same two browsers against the Apache sub-path and the running room server (including `?room=CODE`, online HUD/status chip, shared pause/resume, and leave forfeit) without spawning local servers; expect 7/7 checks with zero errors. The smoke launches headless browsers on the host PC itself, so either the LAN IP or `127.0.0.1` works when Apache and port 8787 are reachable locally.
   - Manual XAMPP check: deploy with `npm run host:prepare`, start Apache + room server, open the XAMPP URL in two browsers (or one normal + one private window on the host, or two LAN devices), create/join a room, both Ready, verify the online HUD/status chip, Escape pause/resume, and leave forfeit.
5. **Assets & no external network**
   - `npm run build` output references only `./assets/...`; all audio/textures/fonts/JS are local. The only network connection in the app is the WebSocket opened after entering Play Online.

---

## 11. Troubleshooting

| Symptom | Fix |
|---|---|
| Lobby shows **“Room server offline”** | Start the room server (`scripts\start-room-server.cmd` / `npm run server`), confirm port 8787 is listening, and allow TCP 8787 on Windows Firewall (Private). On HTTPS pages use `?ws=wss://...` (mixed-content blocks `ws://`). |
| `http://<lan-ip>/ultimate-pingpong/` times out | Start Apache in the XAMPP Control Panel; allow `httpd.exe` on Private firewall; confirm the PC and player are on the same LAN and AP isolation is off. |
| Apache 404 / directory listing | Run `npm run host:prepare` again (or copy the **contents** of `dist/` into `C:\xampp\htdocs\ultimate-pingpong\`, keeping `index.html` at that folder's root). |
| Apache won't start / port 80 in use | Stop IIS/World Wide Web Publishing or another web server, or change XAMPP Apache to port 8080 and open `http://<lan-ip>:8080/ultimate-pingpong/`. |
| `version_mismatch` error | The client and room server came from different commits; rebuild both (`npm run build:all`) and restart the server. |
| `room_not_found` / `room_full` / `room_closed` | Codes are 6 uppercase characters (no `0/O/1/I`), single-use while a room is live, and rooms expire on TTL/forfeit; create a fresh room. |
| `rate_limited` | Inputs are rate-limited server-side; wait a moment and retry. |
| Opponent disconnects | Match pauses for 25 s; the disconnected player's browser auto-reconnects with its seat token and resumes. If grace expires, the remaining player wins by forfeit. |
| Player can connect on host but not from another PC | Use the LAN IP from `npm run lan:ip` (not `localhost`), allow firewall ports 80/8080 and 8787 on Private, avoid guest Wi-Fi client isolation, and make sure `HOST` is `0.0.0.0`. |
| Browser console: `Mixed Content` | Page is HTTPS but WebSocket is `ws://`. Use `wss://` via an HTTPS reverse proxy and `?ws=wss%3A%2F%2F...`. |
| XAMPP Apache proxy `/ws` returns 400/404 | Enable `mod_proxy`, `mod_proxy_http`, `mod_proxy_wstunnel`; ensure `ProxyPass /ws ws://127.0.0.1:8787/ws` is in the active vhost and restart Apache; check `http://<host>/health`. |
| `dist-server/index.js` missing | Run `npm run build:server` or `npm run server` (builds then runs). Node must be ≥ 22.12. |

---

## 12. Files & Commands

| Path | Purpose |
|---|---|
| `server/index.ts`, `wsServer.ts`, `roomManager.ts` | Authoritative room server source (bundled to `dist-server/index.js` by `scripts/build-server.mjs`) |
| `src/net/roomClient.ts` | Client transport, `?ws=` / env / derived URL resolution, invite links, reconnect |
| `scripts/lan-ip.mjs`, `npm run lan:ip` | Print LAN IPs and hosting URLs |
| `scripts/prepare-xampp.mjs`, `npm run host:prepare` | Build client + server and copy `dist/` to XAMPP htdocs |
| `scripts/start-host.cmd`, `prepare-xampp.cmd`, `start-room-server.cmd` | Windows launchers |
| `scripts/apache-ultimate-pingpong.conf.example` | Optional Alias + `mod_proxy_wstunnel` snippet |
| `scripts/smoke-online.mjs`, `npm run smoke:online` | Two-browser production online smoke (Node room server + preview), or an existing XAMPP/Node deployment via `SMOKE_ONLINE_URL` |
| `scripts/smoke.mjs`, `npm run smoke` | Single-player production smoke |

No paid services, subscriptions, trials, CDNs, or third-party trackers are used. Third-party assets (bundled local audio) remain logged in `docs/ASSETS.md`.
