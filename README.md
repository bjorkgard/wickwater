# Wickwater

Wickwater is an original settlement-building game for the browser. You guide a tribe down a great
river, build roads, keep goods moving, and relight the old beacons that hold back the dark. A lit
beacon holds the land around it, and it stays lit only as long as you keep bringing it lamp oil.

![A Terrace Clans settlement at dusk around a lit beacon, with the title, a lamp oil panel and buttons for tribe and time of day](docs/images/valley-dusk.jpg)

> [!IMPORTANT]
> **The game cannot be played yet.** You can explore an empty valley, shown under
> [What works today](#what-works-today). Every other image on this page shows the
> [art direction sample](docs/art-direction-sample.html), a moving 3D picture of how the game is
> meant to look. It is not gameplay.

## How the game plays

This is the plan for 1.0.0. None of it can be played today.

- **Roads and carriers.** You place waystones and build roads between them. A carrier works each road
  section and hands goods over at the waystones. Busy roads can be upgraded.
- **Goods and production.** Wood, stone, food, ore, metal and tools move through chains of buildings.
  Specialists are trained by making their tools.
- **River and barges.** The river is a road of its own. Barges carry bulk goods downstream quickly
  and upstream slowly.
- **Beacons and lamp oil.** A lit beacon claims land. It burns lamp oil, so a badly supplied border
  goes dark and shrinks.

| Beacon lit                                                                               | Beacon dark                                                                                     |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![A Rimefolk settlement at night, warm under its lit beacon](docs/images/beacon-lit.jpg) | ![The same settlement at night with the beacon dark, cold and dim](docs/images/beacon-dark.jpg) |

- **Wardens and conflict.** Wardens guard your beacons and attack enemy ones. Capturing a beacon
  moves the border.
- **Campaign.** An original story in 12 levels, from the glacier to the sea. Each tribe leads three.
- **Random maps.** Medium, large and huge maps made from a seed, against computer players.
- **Online matches.** Up to 4 players, with computer players filling empty seats.

## The four tribes

The names are working names.

### Rimefolk

![Rimefolk stone houses with steep, forward-leaning roofs below a snowy slope at dawn](docs/images/rimefolk-dawn.jpg)

- **Home:** glacier
- **Strength:** mines and stonework
- **Weakness:** poor farms
- **Silhouette:** prow, leaning forward

### Reedkin

![Reedkin round houses on stilts with boat-shaped thatch roofs by day, beside a dark beacon](docs/images/reedkin-day.jpg)

- **Home:** marsh
- **Strength:** barges and fishing
- **Weakness:** weak stone buildings
- **Silhouette:** hull, round and raised

### Terrace Clans

![Terrace Clans stepped clay houses with lit windows on a terraced hillside at dusk](docs/images/terrace-clans-dusk.jpg)

- **Home:** hillsides
- **Strength:** farms and food
- **Weakness:** slow road building
- **Silhouette:** steps, flat and stacked

### Saltwake

![Saltwake pale tapering towers with canvas sails around a lit beacon at night](docs/images/saltwake-night.jpg)

- **Home:** river mouth
- **Strength:** trade and lamp oil
- **Weakness:** little timber
- **Silhouette:** sail, tall and thin

## What works today

![A river valley in the game by day, with forest, grass, reeds and hills](docs/images/game-valley.jpg)

- A 3D river valley at `/world`, open without an account. You can pan, zoom and rotate the camera,
  and click to mark a spot. Add `?size=large` or `?size=huge` for a larger map.
- The simulation engine behind it, which runs in a Web Worker and gives the same result every time
  for the same seed and commands.
- Accounts from the Laravel React starter kit: registration, login, email verification, password
  reset, two-factor authentication, passkeys and settings pages.
- The realtime connection between Laravel Reverb and Laravel Echo.
- One command that runs all checks, and continuous integration that runs it.
- An approved [art direction](docs/art-direction.md) and a moving 3D sample of it.

The start page and dashboard are still the default starter pages.

## Roadmap

A box is ticked when every task in that milestone is done. The single tasks are in
[TODO.md](TODO.md).

- [x] **0.1.0 Foundation** (7 of 7): project, accounts, realtime, checks, name and art direction.
- [x] **0.2.0 A world on screen** (8 of 8): the simulation engine, terrain, river and camera.
- [ ] **0.3.0 Roads and carriers** (0 of 8): roads, goods on the move and a first online test.
- [ ] **0.4.0 A working economy** (0 of 10): buildings, production chains, barges and the in-game interface.
- [ ] **0.5.0 Borders and conflict** (0 of 7): beacons, borders, wardens and winning.
- [ ] **0.6.0 First polished slice** (0 of 11): one tribe, one level, saved progress and the themed pages.
- [ ] **0.7.0 Computer players and random maps** (0 of 7): map generator and computer opponents.
- [ ] **0.8.0 All four tribes** (0 of 7): the four tribes, each with its own ability, balanced.
- [ ] **0.9.0 Online matches** (0 of 10): lobbies, shared turns and reconnecting for up to 4 players.
- [ ] **0.10.0 The full campaign** (0 of 8): the story in 12 levels.
- [ ] **0.11.0 Polish and safety** (0 of 8): music, sound, settings, speed and security.
- [ ] **1.0.0 Release** (0 of 6): hosting, backups, testing and launch.

## How it is built

- **Engine:** one TypeScript simulation with no rendering code, run in a Web Worker.
- **Determinism:** integer math, seeded random numbers and fixed ticks, so the same seed
  and commands always give the same game.
- **Online model (planned):** browsers send commands to Laravel, the server gathers them into
  numbered turns, and every browser simulates the same turns.
- **Stack:** Laravel with MySQL, Redis and Reverb; React and TypeScript through Inertia. three.js
  draws the 3D sample and the game.

## Run it locally

This runs the current app: accounts, starter pages and the valley at `/world`. There is no game to
play yet.

You need PHP 8.5 with the Redis extension, Composer, Node 22.18 or newer, MySQL and Redis.

1. Start MySQL and Redis, and create an empty database named `river_valley`.
2. Run `cp .env.example .env`.
3. In `.env`, set `DB_USERNAME` and `DB_PASSWORD` for your MySQL server, and `DB_DATABASE` if you
   named the database something else.
4. Also in `.env`, fill in `REVERB_APP_ID`, `REVERB_APP_KEY` and `REVERB_APP_SECRET` with your own
   random values. Do this before the next step, because the key is built into the frontend.
5. Run `composer setup`. It installs packages, makes the app key, migrates the database and builds.
6. Run `composer dev`, then open http://localhost:8000. It starts the web server, queue worker, log
   viewer, Vite and Reverb.

Mail is written to the log (`storage/logs/`), so look there for verification and reset links.

To run all checks:

```bash
npx playwright install chromium   # once
composer ci:check
```

## See the art direction

```bash
php -S 127.0.0.1:8012 -t docs
```

Open http://127.0.0.1:8012/art-direction-sample.html. It loads fonts, three.js, scans and skies from
the internet, so the first load takes a while.

## How this README is kept up to date

[TODO.md](TODO.md) is the source of truth for progress; its "How to use this file" section says when
to update this page. A test fails if the roadmap above and `TODO.md` disagree, or if an image or link
here is missing. The images are retaken with `node docs/capture.mjs` ([script](docs/capture.mjs)).
