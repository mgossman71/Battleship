# Iron Tide: Pacific Naval Command

A self-hosted, internet-multiplayer naval battle game with a 1943 Pacific theme. You hunt the enemy fleet from a 3D plotting room, and every shot plays as a short newsreel-style cinematic rendered live in the browser:
- a shell arcing in and hitting open ocean
- a hull struck, catching fire and pouring smoke
- a ship breaking in two and slipping under, leaving an oil slick and floating wreckage

![An Iowa-class battleship struck at sunset, fire breaking out forward](docs/screenshots/cine-battleship.jpg)

| The 3D plotting room | The wardroom (lobby) |
| --- | --- |
| ![Teak chart table under green lamps: your fleet as miniatures on a paper chart, the enemy on a radar scope](docs/screenshots/war-room.jpg) | ![Lobby over a live 3D ocean at dusk](docs/screenshots/lobby.jpg) |
| **Dazzle camouflage** | **Bow waves and wakes** |
| ![An Iowa-class battleship in Measure 32 dazzle camouflage, steaming astern of a Baltimore-class cruiser](docs/screenshots/cine-dazzle.jpg) | ![A Baltimore-class cruiser and an Iowa-class battleship steaming line-ahead, leaving foam wakes](docs/screenshots/cine-wakes.jpg) |
| **Sinking** | **"We're hit!" (the defender's view)** |
| ![A sinking battleship wreathed in smoke and steam](docs/screenshots/cine-sinking.jpg) | ![Your own Essex-class carrier burning forward after a hit](docs/screenshots/cine-defender-hit.jpg) |
| **Salvo montage** | **Guest invite: no account needed** |
| ![Several shells land at once: splashes and a hit](docs/screenshots/cine-salvo.jpg) | ![Join screen for a guest invite link](docs/screenshots/guest-join.jpg) |
| **A submarine on the surface, moments before the end** | **After the battle: result, fleet status and battle log** |
| ![A Gato-class submarine backlit by the setting sun](docs/screenshots/cine-submarine.jpg) | ![Result card with shots, hits, accuracy, rematch and replay](docs/screenshots/result.jpg) |

## Features

- **Battle cinematics, rendered live in three.js.** There are no video files. Each clip has an animated Gerstner-wave ocean with a golden-hour sky, procedurally built models of real WWII US Navy warship classes, and GPU particle fire, smoke and spray, finished with bloom, vignette and film grain.
  - **Miss:** a distant muzzle flash, a shell-cam ride down the arc, then a towering splash column with ripple rings.
  - **Hit:** the shell strikes a hull section, followed by sparks, a fireball and a fire that keeps burning on the ship. The shooter sees an **unidentified hull in the haze**, so a hit never gives away which ship it was. That's revealed only when it sinks.
  - **Sink:** the ship is revealed. A magazine explosion, ammunition cooking off and the ship listing are followed by the hull snapping in two (a submarine slides under stern-first), then steam, bubbles, an oil slick and wreckage.
  - **The defender's view:** when you are hit, you watch *your own ship* take it, with damage from earlier hits still burning.
  - **Other clips:** salvo and bombardment montages, a recon-plane flyover, sonar pings, a victory line-ahead with an air flyover, and a defeat sinking.
  - **Settings:** clips can be set to **Full / Short / Off**; click to skip one, or press Esc to skip all. Camera rigs and weather vary from clip to clip. To preview every clip without playing a battle, open `/lab`.
- **Ships built in code, modelled on real 1943–45 US Navy classes.** Each is drawn from public-domain Navy photographs and plans. Game lengths are fixed by the grid; beams, freeboards and the position of every fitting are scaled from the real ship.

  | Game ship | Class | What makes it recognisable |
  | --- | --- | --- |
  | Carrier | Essex (long-hull) | clipper bow, open hangar bays, port deck-edge elevator, starboard island with trunked stack, superfiring twin 5-inch pairs, SK radar, hull number on the flight deck |
  | Battleship | Iowa | long, high, fine bow with a bulbous forefoot, conning tower under a tall tower foremast, two stacks, three triple 16-inch turrets, ten twin 5-inch in two tiers, Kingfishers on fantail catapults |
  | Cruiser | Baltimore | flush deck, transom stern, three triple 8-inch, rounded tower bridge, two widely spaced stacks, twin cranes and catapults aft |
  | Destroyer | Fletcher | flush deck with a sweeping sheer, five single 5-inch, two raked stacks with sloping caps, quintuple torpedo mounts, Mk 37 director on the bridge, K-guns |
  | Submarine | Gato (1944 refit) | cut-down fairwater with gun decks fore and aft, periscope shears with SJ and SD radar, 4-inch deck gun, limber holes, flared bow |

  - **Hulls:** lofted with a flared bow, raked or clipper stem, sheer, bulbous forefoot, screws and rudders.
  - **Paint:** the camouflage Measures each class actually wore (21, 22, 31, 32 and 33 dazzle, and Measure 9 black on submarines), with port and starboard patterns that differ, as on the real ships. Also steel plate seams, rust streaks, a red anti-fouling bottom, and real hull numbers for each class.
  - **Armament:** turrets with sloped face plates, rangefinder hoods and blast bags; enclosed 5-inch mounts; quad and twin 40 mm in tubs; 20 mm with shields.
  - **Masts and fittings:** Mk 37 and Mk 38 directors with their radars, SK, SC and SG radar, open bridges with splinter shields, searchlight platforms, cranes and catapults, boats in davits, life rafts, railings, portholes and rigging.
  - **Movement:** ships push foam along the hull and, when under way, leave V-shaped bow waves and wakes and throw spray.
  - **Performance:** each ship draws in about 20 calls (lighter models are used for the war-room miniatures).
- **3D plotting room.**
  - Your waters are a paper nautical chart with painted fleet miniatures. Hit pins carry small burning fires and scorch marks.
  - The enemy's waters are a green phosphor radar repeater, drawn in a shader with a sweeping beam and afterglow.
  - Green-shaded lamps light the room, and a 24-hour wall clock shows real time. A red battle-stations lamp pulses on your turn.
  - **Flat charts** is a 2D view, used by default on phones and switchable anywhere from Settings.
- **Game modes.**
  - **Classic:** one shot per turn.
  - **Salvo:** one shot per ship you still have afloat.
  - **Power-ups:**
    - sinking a ship earns a recon plane, which counts ship squares in a 3×3 area;
    - three hits in a row earn a sonar ping, which reveals whether a row or column holds a ship;
    - your first sinking unlocks one plus-shaped bombardment.
- **Shot clock (optional, 30 s or 60 s).** When time runs out, a shot is fired at random for you; three timeouts forfeit the battle. The clock includes a grace period so the opponent's cinematic doesn't eat your time.
- **Computer admirals.**
  - **Ensign:** random shots.
  - **Lieutenant:** hunts methodically and finishes off wounded ships.
  - **Admiral:** maps the probability of every square, using checkerboard parity and its own recon and sonar results.

  All three play every mode.
- **Multiplayer.**
  - The lobby shows who's online; challenge them with your choice of mode, clock and rated/unrated.
  - **Guest invite links:** your friend picks a callsign and plays with no account (guest battles are unrated).
  - Also: rematch, resign, in-battle chat with quick taunts, and a lobby chat channel ("Wardroom radio").
- **Server-authoritative.** Fleets never leave the server until the battle ends, and every shot is resolved on the server. A test checks every socket payload for leaks.
- **Survives reconnects and restarts.** Battles are saved after every move. After a Wi-Fi drop or a container restart, clients reconnect and resync on their own, and shot clocks and computer turns pick up where they left off.
- **Stats and history.**
  - Elo ratings in two pools: *Classic* and *Tactical* (Salvo and Power-ups).
  - Leaderboard, and a service record: accuracy, ships sunk and lost, best hit streak, average shots to win, rating chart.
  - Nine commendations.
  - A logbook, and a **replay** for every finished battle: both fleets revealed, a step-through scrubber, a shot-order heat map, and a "Watch" button that replays any shot as a cinematic.
- **Accounts managed in the app**, using the same model as ChessGame:
  - a first-run setup screen creates the admin;
  - **Admin → Users** adds, promotes, resets, deactivates and deletes users;
  - invite codes for enlisting when open registration is off.
- **All sound is synthesized** with WebAudio: gunfire, shell whistle, splash, explosions, fire crackle, hull groan, bubbles, klaxon, sonar, aircraft and a bugle call. There are no audio files.
- **Original assets.** Ships, textures (chart, flight deck, teak, steel) and sounds are all generated in code. There are no third-party models, images or audio to license (reference photos were used only to get the ships right; none are shipped). Fonts load from Google Fonts.

## Quick start (Docker)

```bash
cp .env.example .env        # optional: every setting has a sensible default
docker compose up --build -d
```

Open **http://localhost:8080** (or `http://<server-ip>:8080`). The first visit shows the setup screen, where you create the admin account.

- `JWT_SECRET` can be left empty. The server then generates a strong secret on first boot and keeps it in the data volume, so sessions survive restarts.
- Data (SQLite plus that secret) lives in the named volume `irontide-data`.

### Updating

```bash
git pull
docker compose up -d --build
```

Battles in progress, accounts and stats are kept in the data volume across updates. Players who have the game open just reload the page.

### Behind your reverse proxy

The frontend container serves everything on **one port** (`HTTP_PORT`, default 8080). nginx inside it serves the app and forwards `/api` and `/socket.io` to the backend. Point your proxy at that port and:

1. **Pass WebSocket upgrades through** for `/socket.io/`. Most proxies do this automatically; for nginx, see the snippet below.
2. Set these in `.env` and restart with `docker compose up -d`:
   ```ini
   TRUST_PROXY=true
   COOKIE_SECURE=true                        # only when the site is served over HTTPS
   PUBLIC_BASE_URL=https://battle.example.com
   ```

nginx example:
```nginx
location / {
    proxy_pass http://<docker-host>:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 3600s;
}
```
Caddy: `battle.example.com { reverse_proxy <docker-host>:8080 }` (WebSockets work out of the box).

Nginx Proxy Manager: turn on **Websockets Support** for the proxy host. Cloudflare: WebSockets are on by default (Network settings).

**Troubleshooting:** live updates still work if your proxy blocks WebSocket upgrades: the client starts on HTTP long-polling and upgrades to WebSocket only when it can. Enabling WebSockets is still worth doing, since it gives lower latency and less traffic. To check, open the browser dev tools Network tab and filter on `socket.io`. A `101 Switching Protocols` request means WebSockets are working; a stream of repeated `polling` requests means the proxy is blocking the upgrade.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | auto-generated | Signs session cookies |
| `HTTP_PORT` | `8080` | Published port |
| `ALLOW_OPEN_REGISTRATION` | `false` | When false, enlisting needs an invite code (guest links always work) |
| `TRUST_PROXY` | `false` | Honour `X-Forwarded-*` headers from your proxy |
| `COOKIE_SECURE` | `false` | Send the session cookie over HTTPS only |
| `PUBLIC_BASE_URL` | empty | Public origin, used for CORS |
| `DB_PATH` | `/app/data/irontide.sqlite` | SQLite file inside the volume |
| `LOG_LEVEL` | `info` | Backend log level |

Battles that are never deployed within a day, or untouched for a week, are closed as abandoned. They have no winner and don't affect stats.

## How to play

1. **Deploy.** Click a ship in the roster, then click the chart to place it. Press `R`, Space or right-click to rotate. Click a placed ship to pick it up, or use **Random**.
2. **Fire.** Click a square on the enemy radar to aim, then click it again (or press Enter, or use **Fire**) to shoot. In Salvo mode, pick all your targets first.
3. **Power-ups.** Choose an ability from the bar, then aim it the same way. Sonar has a Row/Column toggle.
4. Sink all five ships (Carrier 5, Battleship 4, Cruiser 3, Submarine 3, Destroyer 2) to win.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React 18, Vite, TypeScript, Tailwind, three.js (+ `@react-three/fiber` for the war room), `postprocessing`, Zustand, socket.io-client |
| Backend | Node 22, Fastify, Socket.IO, better-sqlite3, zod, JWT cookie, bcrypt |
| Deploy | Docker Compose: nginx (SPA + reverse proxy, one port) and the Node API with a SQLite volume |

```
backend/src/game/      rules, match state machine, AI admirals, Elo, achievements (pure, unit-tested)
backend/src/services/  match lifecycle, persistence, shot clocks, stats
backend/src/realtime/  sockets: presence, challenges, battle events, chat
frontend/src/scene/    ocean shader (waves, wakes), GPU particles + effects, 3D war room
frontend/src/scene/ships/  procedural ships: hull loft, paint shaders, fittings library, one file per class
frontend/src/cinematics/  clip selection (incl. the hidden-information rules), engine, scripted shots, overlay
```

## Development

```bash
cd backend && npm install && npm run dev       # API on :8787
cd frontend && npm install && npm run dev      # app on :5173 (proxies /api and /socket.io)
cd backend && npm test                         # rules, AI strength, hidden-information and full end-to-end socket tests
```

Open `/lab` while signed in to play any cinematic on demand: each ship class hit or sunk, salvos, recon, sonar, victory and defeat. It's useful after changing ships or effects.
