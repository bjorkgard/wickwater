# Wickwater

Wickwater is a settlement-building game for the browser. It plays close to Settlers II, with its own
look, maps and stories. You lead one of four peoples, build roads, keep goods moving, hold land with
soldiers, and reach the old beacons that show the way on.

![A river valley in the game by day: two settlers and a donkey carry goods along a road to and from a Roman headquarters, between a forest and the river](docs/images/game-valley.jpg)

_The game as it looks today, when it opens: your headquarters in the valley._

> [!IMPORTANT]
> **The game cannot be played yet.** You can explore the valley, build roads and watch
> goods being carried, as described under [What works today](#what-works-today).

## How the game plays

This is the plan for 1.0.0. None of it can be played today. All rules are in the
[game design](docs/game-design.md).

- **Roads and carriers.** You place flags and build roads between them. A carrier works each road
  section and hands goods over at the flags. Busy roads get a donkey.
- **Goods and production.** Wood, stone, food, ore, metal and tools move through chains of 31
  buildings. Specialists are trained by making their tools.
- **Water.** Boats cross short stretches of water. Ships sail between harbors and carry expeditions to
  new islands.
- **Borders and soldiers.** Barracks, guardhouses, watchtowers and fortresses hold the land around
  them. Soldiers rise through five ranks, guard your buildings and capture enemy ones.
- **Campaigns.** Four stories with 46 chapters. The Roman one has 10 and teaches the game step by step.
  The Viking, Japanese and Nubian ones have 12 each, start with every building and get harder.
- **Old beacons.** In a campaign you settle until your land reaches an old beacon. Lighting it shows the
  way to the next chapter.
- **Random maps.** Medium, large and huge maps made from a seed, against computer players.
- **Online matches.** Up to 4 players, with computer players filling empty seats.

## The four peoples

All four follow exactly the same rules. Only their buildings and settlers look different.

| People   | Buildings                                               | Settlers                    | Campaign               |
| -------- | ------------------------------------------------------- | --------------------------- | ---------------------- |
| Romans   | Square plastered brick, red tile roofs, arches          | Short tunics, leather belts | The Long Way Home      |
| Vikings  | Low timber halls, turf and shingle roofs, carved gables | Wool, hoods, braided hair   | The Winter Fleet       |
| Japanese | Raised timber frames, white walls, deep curved eaves    | Wrapped jackets, straw hats | The Broken Signal      |
| Nubians  | Thick mud brick, rounded vaults, painted bands          | White linen, colored sashes | The River That Stopped |

| Romans                                                                                                                                                     | Vikings                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| ![A Roman headquarters in the game, with a square tower, white plaster, red tile roofs, three arches and a blue banner](docs/images/game-headquarters.jpg) | ![A long Viking hall with a turf roof and dragon heads, between snow and pines](docs/images/vikings.jpg)             |
| **Japanese**                                                                                                                                               | **Nubians**                                                                                                          |
| ![A Japanese headquarters at dusk, with two curved tile roofs and glowing paper doors](docs/images/japanese.jpg)                                           | ![A Nubian headquarters with three rounded mud brick vaults and painted bands, on dry sand](docs/images/nubians.jpg) |

_The Roman headquarters is from the game. The other three are from the art direction sample._

![A tall three-legged beacon with a fire burning in a glass cage, by a river at night](docs/images/old-beacon.jpg)

_An old beacon, lit. Reaching one and lighting it is the goal of most chapters. Also from the sample._

## What works today

- The 3D river valley in the picture above, at `/world`, open without an account. You can pan, zoom
  and rotate the camera, and click to mark a spot. Add `?size=large` or `?size=huge` for a larger map.
- Nine kinds of ground, shown on a sample map at `/world?map=grounds`: grass, marsh, rock, shore, snow,
  mountain, desert, wasteland and lava.
- Flags, the stops where roads meet. Pick a spot in the valley, by mouse or keyboard, and place or
  remove one. The page says why when a flag cannot stand there.
- Roads between flags. A row of dots shows the quickest road before you build it. Roads cannot climb
  steep slopes or cross water, and the page says what is in the way. Works by mouse, touch and keyboard.
- A Roman headquarters with its starting stock, which you can open as a table. You can only build on land
  that can be reached on foot from it.
- Carriers. Each road that leads to the headquarters gets a settler who carries goods between its two
  flags. Pick a flag, choose what to send, and follow it there.
- Routes. Goods take the quickest way, go round a road where many goods wait, and find another way when
  you remove a road.
- Donkeys. A road whose carrier has too much to do gets a donkey as well, which nearly doubles what it
  can carry. You see it on the road, which turns wide and worn.
- Movement. Settlers and donkeys walk with moving legs and arms, hold what they carry, and look around
  while they wait.
- A first online match. Two accounts build roads on one shared map, each in their own browser. In a
  test of 30 minutes both games stayed exactly equal. There is no lobby yet; a match is
  [started from the command line](#try-an-online-match).
- The simulation engine behind it, which runs in a Web Worker and gives the same result every time
  for the same seed and commands.
- Accounts from the Laravel React starter kit: registration, login, email verification, password
  reset, two-factor authentication, passkeys and settings pages.
- The realtime connection between Laravel Reverb and Laravel Echo.
- One command that runs all checks, and continuous integration that runs the same checks.
- An approved [art direction](docs/art-direction.md), and a moving 3D sample of the four peoples and an
  old beacon.

![A sample map from above: snow, mountain, rock and lava at the back, desert, marsh and wasteland in front, a river and the sea](docs/images/game-grounds.jpg)

_All nine kinds of ground on the sample map._

![A dark dirt road between two blue flags near the headquarters, and white dots that end in a white ring](docs/images/game-road.jpg)

_A finished road between two flags, and the preview of the next one._

![Two settlers in light tunics carry goods along dirt roads, with two more goods at the flag between them](docs/images/game-carriers.jpg)

_Two carriers at work. Each one walks his own road and hands goods over at the flag._

![A settler and a loaded donkey on a wide, rutted road with flat stones, beside a narrow dirt road with one settler, and goods waiting at the headquarters' flag](docs/images/game-busy-road.jpg)

_A busy road with its donkey, and an ordinary road behind it._

![Two pictures of the same valley side by side: a red and a blue headquarters, each with its own flags, roads and settlers, equal in both except for a white ring at a different headquarters](docs/images/game-online.jpg)

_One online match in two browsers at the same moment. The ring shows what each player has picked._

The start page and dashboard are still the default starter pages.

## Roadmap

A box is ticked when every task in that milestone is done. The single tasks are in
[TODO.md](TODO.md).

- [x] **0.1.0 Foundation** (7 of 7): project, accounts, realtime, checks, name and art direction.
- [x] **0.2.0 A world on screen** (8 of 8): the simulation engine, terrain, river and camera.
- [x] **0.3.0 Roads and carriers** (10 of 10): art direction, flags, roads, goods on the move and a first online test.
- [ ] **0.4.0 A working economy** (0 of 17): buildings, production chains, tools, boats and the in-game windows.
- [ ] **0.5.0 Borders and conflict** (0 of 10): military buildings, soldiers, attacks, catapults and winning.
- [ ] **0.6.0 First polished slice** (0 of 11): the first Roman chapter, saved progress and the themed pages.
- [ ] **0.7.0 Computer players and random maps** (0 of 8): map generator, computer opponents and a level editor.
- [ ] **0.8.0 Four civilizations and the sea** (0 of 10): all four peoples, harbors, ships and expeditions.
- [ ] **0.9.0 Online matches** (0 of 10): lobbies, shared turns and reconnecting for up to 4 players.
- [ ] **0.10.0 Four campaigns** (0 of 12): four stories with 46 chapters.
- [ ] **0.11.0 Polish and safety** (0 of 8): music, sound, settings, speed and security.
- [ ] **1.0.0 Release** (0 of 6): hosting, backups, testing and launch.

## How it is built

- **Engine:** one TypeScript simulation with no rendering code, run in a Web Worker.
- **Determinism:** integer math, seeded random numbers and fixed ticks, so the same seed
  and commands always give the same game.
- **Online model:** browsers send commands to Laravel, the server gathers them into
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
   random values.
5. Run `composer setup`. It installs packages, makes the app key, migrates the database and builds.
6. Run `composer dev`, then open http://localhost:8000. It starts the web server, queue worker, log
   viewer, Vite and Reverb.

Mail is written to the log (`storage/logs/`), so look there for verification and reset links.

### Try an online match

You need two verified accounts, and `composer dev` must be running. Make a match for them, which
prints its address:

```bash
php artisan match:start first@example.com second@example.com
```

Then keep the match going with the number at the end of that address:

```bash
php artisan match:run 1
```

Open the address in two browsers, one for each account. `npm run test:online` plays the 30-minute
test; run `npm run build` first.

### Run the checks

```bash
npx playwright install chromium   # once
composer ci:check
```

## See the art direction

```bash
php -S 127.0.0.1:8012 -t docs
```

Open http://127.0.0.1:8012/art-direction-sample.html. It shows the four peoples and an old
beacon at four times of day. It loads fonts, three.js, scans and skies from
the internet, so the first load takes a while.

## How this README is kept up to date

[TODO.md](TODO.md) is the source of truth for progress; its "How to use this file" section says when
to update this page. A test fails if the roadmap above and `TODO.md` disagree, or if an image or link
here is missing. The images are retaken with `node docs/capture.mjs` ([script](docs/capture.mjs)).
