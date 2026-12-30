# Wickwater: build plan 0.0.0 to 1.0.0

Wickwater is a settlement-building game for the browser. It plays close to Settlers II, with its own
look, maps and stories. Players lead one of four peoples, build roads, keep goods moving, hold land
with soldiers, and reach the old beacons that show the way on.

The rules are in `docs/game-design.md` and the stories are in `docs/campaigns.md`. Tasks point to them
instead of repeating them.

Current version: **0.2.0**

## How to use this file

1. Take the first unchecked task. Do only that task.
2. A task is finished when its "Done when" line is true and has been checked by running it.
3. Tick the box and commit.
4. When every task in a milestone is ticked, set the version to that milestone and tag it.
5. In the same commit as a ticked task, update that milestone's count in the roadmap in `README.md`,
   and tick the milestone there when it is complete.
6. When a task changes what a player can see, add or retake images with `node docs/capture.mjs` and
   move the feature to "What works today" in `README.md`.
7. Replace sample images with real game images as soon as the game can show the same thing.

## Decisions

| Area         | Decision                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name         | Wickwater, chosen 2026-12-29 after a basic search of stores, web and addresses. Not a trademark check; see 1.0.5.                                              |
| Originality  | The rules stay close to Settlers II. Name, stories, maps, art, interface, text, music and code are our own. Nothing is copied or traced from an existing game. |
| Server       | Laravel, current stable version, with MySQL and Redis                                                                                                          |
| Frontend     | React and TypeScript through Inertia; three.js for the 3D scenes                                                                                               |
| Accounts     | Laravel's own authentication from the React starter kit                                                                                                        |
| Realtime     | Laravel Reverb on the server, Laravel Echo in the browser                                                                                                      |
| Simulation   | One TypeScript engine, no rendering code inside it, run in a Web Worker                                                                                        |
| Determinism  | Integer math, seeded random numbers, fixed ticks. Same seed and commands always give the same game.                                                            |
| Online model | Browsers send commands to Laravel. The server gathers them into numbered turns and broadcasts each turn. Every browser simulates the same turns.               |
| Opponents    | Humans online, with computer players filling empty seats. The campaign uses computer players.                                                                  |
| Progress     | Stored on the server per account, never only in the browser                                                                                                    |
| Rules        | 31 buildings plus the headquarters, 12 tools and 5 soldier ranks, as in `docs/game-design.md`. Costs, land ranges and hit points are starting values.          |
| Borders      | Military buildings with soldiers in them hold the land.                                                                                                        |
| Peoples      | Romans, Vikings, Japanese and Nubians. They look different and follow exactly the same rules.                                                                  |
| Campaigns    | Four, as in `docs/campaigns.md`. The Roman one has 10 chapters and teaches the game. The others have 12 each, start with every building and get harder.        |
| Map sizes    | Medium 128x128, large 192x192, huge 256x256 nodes                                                                                                              |
| Models       | Realistic. Shapes built in code, with CC0 surface scans and skies from Poly Haven, served from our own site. See `docs/art-direction.md`                       |

### What makes it its own game

- **Old beacons are the goal.** In a campaign chapter you settle until your land reaches an old
  beacon. Lighting it shows the way to the next chapter.
- **Our own realistic look.** The game looks like a photograph of a real place, and each people has
  its own buildings and clothes.
- **Three new campaigns.** The Viking, Japanese and Nubian stories are written for this game, and so
  is all text in the Roman one.
- **Your coast is your profile.** The logged-in page is a living 3D coast with one route for each
  campaign. Each chapter you win becomes a lit beacon. There are no charts or dashboard cards.

### The four peoples

| People   | Campaign               | Leader   | Buildings                                |
| -------- | ---------------------- | -------- | ---------------------------------------- |
| Romans   | The Long Way Home      | Octavius | Plastered brick, red tile roofs, arches  |
| Vikings  | The Winter Fleet       | Erik     | Low timber halls, turf and shingle roofs |
| Japanese | The Broken Signal      | Yamauchi | Raised timber frames, deep curved eaves  |
| Nubians  | The River That Stopped | Shaka    | Thick mud brick, rounded vaults          |

---

## 0.1.0 Foundation

- [x] **0.1.1** Create the git repository and install Laravel with the React starter kit.
      Done when: the start page loads locally and the included tests pass.
- [x] **0.1.2** Set up MySQL, Redis and an example environment file.
      Done when: migrations run on an empty database.
- [x] **0.1.3** Install Reverb and Echo.
      Done when: a test event sent by Laravel appears in an open browser.
- [x] **0.1.4** Set up tests and formatting: Pest, Vitest, Playwright, Pint, ESLint and TypeScript checks.
      Done when: one command runs everything and passes.
- [x] **0.1.5** Add continuous integration that runs the same command.
      Done when: a deliberately broken test makes it fail.
- [x] **0.1.6** Pick the final game name and check that it is free to use.
      Done when: the name is in this file and in the app settings.
- [x] **0.1.7** Write the art direction: palette, type, light, building shapes and interface materials.
      Done when: `docs/art-direction.md` exists and you have approved it.

## 0.2.0 A world on screen

- [x] **0.2.1** Create the simulation engine: fixed ticks, seeded random numbers, command queue and state hash.
      Done when: two runs with the same seed and commands give the same hash after 10,000 ticks.
- [x] **0.2.2** Add the map model: node grid, height, terrain type, water and resources.
      Done when: a map can be saved, loaded and compared as identical.
- [x] **0.2.3** Run the engine in a Web Worker and pass its state to the page.
      Done when: the page stays responsive while the engine runs at top speed.
- [x] **0.2.4** Render terrain in three.js with scanned ground, slopes and shorelines, and serve the scans from our own site.
      Done when: a hand-made test map matches the approved art direction.
- [x] **0.2.5** Render the river with visible flow direction.
      Done when: upstream and downstream can be told apart at a glance.
- [x] **0.2.6** Add the camera: pan, zoom, rotate, edge limits and touch support.
      Done when: it works with mouse, trackpad and touch.
- [x] **0.2.7** Add node picking with a hover marker.
      Done when: the correct node is picked on steep slopes and at every zoom level.
- [x] **0.2.8** Draw realistic trees, rocks and reeds with instancing, map squares and simpler far shapes.
      Done when: a huge map holds 60 frames per second on your computer.

## 0.3.0 Roads and carriers

- [x] **0.3.1** Rewrite the art direction for the four peoples and the coast page, and make new samples of each people.
      Done when: `docs/art-direction.md` and the sample show all four, nothing in them relies on the old plan, and you have approved them.
- [x] **0.3.2** Extend the map model with gold, granite, ground water, wild animals, mountain, desert, wasteland, lava, islands and harbor places.
      Add new numbers at the end, raise the file version, and draw the new ground on a sample map of its own.
      Done when: the sample map is identical after saving and loading, and every new kind of ground can be told apart at a glance.
- [x] **0.3.3** Place and remove flags, the stops where roads meet.
      Done when: tests cover every placement rule.
- [ ] **0.3.4** Build roads between flags with a live preview, slope limits and clear refusal reasons.
      Done when: valid roads can be built and invalid ones explain why not.
- [ ] **0.3.5** Add the headquarters with starting goods, settlers, donkeys and soldiers.
      Done when: a new game starts with a working headquarters, and its starting stock is written in `docs/game-design.md`.
- [ ] **0.3.6** Assign one carrier to each road section and hand goods over at flags.
      Done when: goods travel across several sections to the right place.
- [ ] **0.3.7** Route goods by travel cost and reroute when a road is removed.
      Done when: no goods are lost or stuck in a 50,000-tick random road test.
- [ ] **0.3.8** Show congestion and add a donkey to busy roads as a second carrier.
      Done when: a crowded road visibly speeds up after it gets its donkey.
- [ ] **0.3.9** Animate walking, carrying and waiting settlers.
      Done when: 1,000 moving settlers stay smooth on your computer.
- [ ] **0.3.10** Prove online play early: two browsers, one shared map, turns sent through Reverb.
      Done when: both browsers have equal state hashes after 30 minutes of road building.

## 0.4.0 A working economy

The rules for every task here are in `docs/game-design.md`.

- [ ] **0.4.1** Show building places by size: small, medium, large, mine and harbor.
      Done when: tests cover slopes, water, roads and neighbouring buildings for every size.
- [ ] **0.4.2** Add building sites: planers, material delivery, builders and visible construction stages.
      Done when: a building goes from plan to finished using delivered goods.
- [ ] **0.4.3** Move all 31 buildings, the goods and the jobs into data files with validation.
      Done when: a test compares them with `docs/game-design.md`, and a new building can be added without changing engine code.
- [ ] **0.4.4** Add wood and stone: felling, replanting, sawing and quarrying.
      Done when: a settlement can supply its own building materials.
- [ ] **0.4.5** Add fish and game: fisheries, hunters and wild animals.
      Done when: both give food, and stop when the fish or animals run out.
- [ ] **0.4.6** Add grain, water and bread: farms, wells, mills and bakeries.
      Done when: the chain produces food from nothing but land, ground water and workers.
- [ ] **0.4.7** Add pigs: pig farms and slaughterhouses.
      Done when: grain and water become food.
- [ ] **0.4.8** Add geologists and the four mines: granite, coal, iron and gold.
      Done when: geologists mark what they find, and mines stop without food and run out when deposits do.
- [ ] **0.4.9** Add iron smelting, the 12 tools and training of specialists by tool.
      Done when: a missing specialist can be trained by making the tool, for all 12 tools.
- [ ] **0.4.10** Add beer and weapons: breweries and armories.
      Done when: an armory makes swords and shields in turn, and beer reaches the headquarters.
- [ ] **0.4.11** Add coins: gold and coal to the mint.
      Done when: coins are made and stored, and the mint stops when gold or coal is missing.
- [ ] **0.4.12** Add storehouses and donkey breeding.
      Done when: a new storehouse takes in goods and sends them out, and a bred donkey starts work on a busy road.
- [ ] **0.4.13** Add distribution of food, grain, iron, coal, boards and water, and production pause.
      Done when: changing a share visibly changes where goods go, and a paused building takes no more.
- [ ] **0.4.14** Add the transport order, with the order in `docs/game-design.md` at the start.
      Done when: a test checks the starting order, and moving a kind of goods up makes it leave a crowded flag first.
- [ ] **0.4.15** Add shipyards and boats on short water routes.
      Done when: goods cross water by boat and continue by road on the other side, and people never travel by boat.
- [ ] **0.4.16** Build the in-game windows: build menu, building window, goods overview, distribution, transport order, map, messages and speed.
      Done when: every action so far can be done without developer tools.
- [ ] **0.4.17** Add the keyboard shortcuts in `docs/game-design.md`, each with its button. Load and save follow in 0.6.3.
      Done when: a test presses every other key in the table and gets the same result as from its button, and options open with O.

## 0.5.0 Borders and conflict

The rules for every task here are in `docs/game-design.md`.

- [ ] **0.5.1** Add barracks, guardhouses, watchtowers and fortresses that claim land, with visible borders.
      Done when: one soldier from the headquarters is enough to claim land, each building has its own range and never holds more soldiers than its limit, and borders update when one is occupied or removed.
- [ ] **0.5.2** Add fog over unexplored land, scouts and lookout towers.
      Done when: players see only what they have discovered, and a lookout tower shows more.
- [ ] **0.5.3** Add recruiting from a sword, a shield and a beer.
      Done when: each new soldier uses exactly one of each, and none appears when one is missing.
- [ ] **0.5.4** Add coins and the five ranks.
      Done when: a test gives the coin table in `docs/game-design.md`, and every building works without coins.
- [ ] **0.5.5** Add attacks on enemy military buildings, duels and capture.
      Done when: a captured building changes owner and redraws the border.
- [ ] **0.5.6** Add the military settings.
      Done when: each setting can be changed in its window, and a test shows what it changes.
- [ ] **0.5.7** Add catapults that throw stone at enemy military buildings.
      Done when: a catapult hits only enemy military buildings in range, and each shot uses stone.
- [ ] **0.5.8** Handle the loss of a headquarters.
      Done when: its goods are gone, and its people reach a nearby storehouse or die.
- [ ] **0.5.9** Handle buildings and roads on lost land.
      Done when: no goods or settlers are left in a broken state after capture.
- [ ] **0.5.10** Add victory and defeat rules with an end screen. Losing the headquarters and every storehouse, harbor and military building always loses.
      Done when: a match can be won, lost and left cleanly, and a test covers that rule.

## 0.6.0 First polished slice

One people, one chapter, accounts, saved progress and both themed pages.

- [ ] **0.6.1** Add account creation, login, logout, email verification and password reset, styled in the game's world.
      Done when: all flows are tested and no default starter page is visible.
- [ ] **0.6.2** Create tables for campaign progress, chapter results, saved games and lifetime totals.
      Progress and saves name their campaign from the start.
      Done when: progress in two campaigns stays separate, and one player can never read or change another player's data.
- [ ] **0.6.3** Save and load a running game on the server, with autosave, version checks and the F1 and F2 keys.
      Done when: a game started in one browser continues in another, and both keys do the same as their buttons.
- [ ] **0.6.4** Add chapter goals, scripted events and short story messages. The four goals are to hold a place, own an
      amount of something, last for a time and defeat an opponent. A chapter can also name what loses it.
      Done when: a chapter can be described completely in one data file, and tests on small maps cover every
      goal, a race for a beacon, a timed defense, and three beacons that must be held at the same time.
- [ ] **0.6.5** Build Roman chapter 1 from `docs/campaigns.md`, which also teaches roads, building and borders.
      Done when: someone who has never seen the game finishes it without help, using only the starting soldiers.
- [ ] **0.6.6** Unlock the next chapter on a win, with Continue and Restart Campaign.
      Done when: a return visit offers the right chapter, and restarting asks for confirmation.
- [ ] **0.6.7** Build the landing page: a living 3D river valley from dawn to night, with beacons lighting as you scroll.
      Done when: it matches the art direction and shows its first content within 2.5 seconds.
- [ ] **0.6.8** Build the logged-in coast page: four routes, one for each campaign, with a lit beacon for each chapter won.
      Done when: Continue, Restart, Random Map and Account are all reachable from the scene.
- [ ] **0.6.9** Show all progress as objects on the coast: a chronicle book for results, a storehouse for goods made, a hall for soldiers, and banners for matches.
      Done when: every stored progress value can be found there.
- [ ] **0.6.10** Add plain versions of both pages for keyboard, screen reader, reduced motion and weak graphics.
      Done when: every action works without the 3D scene.
- [ ] **0.6.11** Playtest the slice, and fix what is not fun. Check that the starting costs, ranges and hit points feel right.
      Done when: three people have played it, their problems are fixed or added here, and changed numbers are in `docs/game-design.md`.

## 0.7.0 Computer players and random maps

- [ ] **0.7.1** Build the map generator: river, hills, forests, ore and coast from a seed.
      Done when: the same seed always gives the same map.
- [ ] **0.7.2** Add fair starting places for 2 to 4 players.
      Done when: 1,000 generated maps all pass checks for space, resources and access.
- [ ] **0.7.3** Tune medium, large and huge maps.
      Done when: a late game with 4 players on each size meets the frame rate target.
- [ ] **0.7.4** Computer player, part one: roads, basic goods and expansion.
      Done when: it runs a stable settlement for 2 hours of game time.
- [ ] **0.7.5** Computer player, part two: full production, soldiers, defense and attack.
      Done when: it can defeat an idle player and another computer player.
- [ ] **0.7.6** Add easy, normal and hard levels that never cheat with hidden goods.
      Done when: hard beats easy in at least 9 of 10 automated matches.
- [ ] **0.7.7** Add the random map setup screen: size, seed, seats, people and difficulty.
      Done when: a solo match against 1 to 3 computer players starts from it.
- [ ] **0.7.8** Build a level editor for our own use. It can start from a generated map.
      Done when: Roman chapter 1 can be rebuilt in it from nothing, and a generated map can be opened, changed and played.

## 0.8.0 Four civilizations and the sea

- [ ] **0.8.1** Finish the Romans.
      Done when: all their buildings and settlers are in the game and match the approved art direction.
- [ ] **0.8.2** Finish the Vikings.
      Done when: the same checks pass as for the Romans.
- [ ] **0.8.3** Finish the Japanese.
      Done when: the same checks pass as for the Romans.
- [ ] **0.8.4** Finish the Nubians.
      Done when: the same checks pass as for the Romans.
- [ ] **0.8.5** Test that all four peoples follow the same rules.
      Done when: the same seed and commands give the same result for every people, apart from its name and looks.
- [ ] **0.8.6** Add harbors on harbor places.
      Done when: a harbor can be built only there, stores goods like a storehouse, and counts in the losing rule from 0.5.10.
- [ ] **0.8.7** Add ships that carry goods, settlers and soldiers between harbors.
      Done when: goods wanted on another island arrive there without further orders.
- [ ] **0.8.8** Add expeditions.
      Done when: a player with no land on the far island founds a harbor there, brings soldiers over, builds a first military building and brings the island's iron home.
- [ ] **0.8.9** Teach the computer player to use harbors, ships and expeditions.
      Done when: it settles a second island without help, as every people.
- [ ] **0.8.10** Add islands to the random map generator.
      Done when: 1,000 generated island maps all pass checks for space, resources and harbor places.

## 0.9.0 Online matches

- [ ] **0.9.1** Create matches with a lobby, invite link, seats, peoples, map size and ready state.
      Done when: 4 accounts can gather in one lobby and see changes at once.
- [ ] **0.9.2** Build the server turn clock that gathers commands and broadcasts numbered turns.
      Done when: 20 matches run together without late or missing turns.
- [ ] **0.9.3** Check every command on the server for player, match, turn, shape and rate.
      Done when: forged, repeated and flooding commands are rejected in tests.
- [ ] **0.9.4** Compare state hashes during play and recover when a browser differs.
      Done when: a deliberately altered browser is detected and restored.
- [ ] **0.9.5** Add reconnecting and catching up.
      Done when: a browser closed for 5 minutes rejoins and reaches the current turn.
- [ ] **0.9.6** Hand a leaving player's seat to a computer player.
      Done when: the match continues for everyone else.
- [ ] **0.9.7** Add match chat, map pings, mute and report.
      Done when: muted players cannot be seen or heard by the player who muted them.
- [ ] **0.9.8** Add shared pause and speed voting.
      Done when: one player cannot freeze a match forever.
- [ ] **0.9.9** Save match results to the coast page.
      Done when: all players see the same result.
- [ ] **0.9.10** Test 4 people on 4 computers on a huge map.
      Done when: a full match ends with equal state hashes everywhere.

## 0.10.0 Four campaigns

Four stories with 46 chapters in all: 10 Roman and 12 for each of the others. Each chapter's goal, map and
opponents are in `docs/campaigns.md`.

- [ ] **0.10.1** Add choosing a campaign, with separate progress for each.
      Done when: restarting one campaign leaves the save and unlocked chapters of another unchanged.
- [ ] **0.10.2** Build Roman chapters 1 to 5. Move the chapter from 0.6.5 here and adapt it. Measure how long each takes to make.
      Done when: all five can be won, 1 to 3 with only the starting soldiers, chapter 1 still teaches a new player,
      and the measured time and a new estimate for the other 41 chapters are written here.
- [ ] **0.10.3** Build Roman chapters 6 to 10.
      Done when: all five can be won, every building is unlocked by chapter 7, and chapter 10 ends the story.
- [ ] **0.10.4** Build Viking chapters 1 to 6.
      Done when: all six can be won, each with a different main challenge.
- [ ] **0.10.5** Build Viking chapters 7 to 12.
      Done when: all six can be won, and chapter 12 ends the story.
- [ ] **0.10.6** Build Japanese chapters 1 to 6.
      Done when: all six can be won, and chapter 6 is lost if the opponent holds the beacon first.
- [ ] **0.10.7** Build Japanese chapters 7 to 12.
      Done when: all six can be won, the beacon in chapter 9 can be lit only after the set time, and chapter 12 ends the story.
- [ ] **0.10.8** Build Nubian chapters 1 to 6.
      Done when: all six can be won, each with a different main challenge.
- [ ] **0.10.9** Build Nubian chapters 7 to 12.
      Done when: all six can be won, chapter 10 needs all three beacons at the same time, and chapter 12 ends the story.
- [ ] **0.10.10** Measure the difficulty curve of all four campaigns and adjust it.
      Done when: the measurements are written down and rise through each campaign, a person has beaten every late chapter,
      and an automated player that stands still does not win the last chapters.
- [ ] **0.10.11** Give each chapter its own beacon on the coast page.
      Done when: finishing all four campaigns lights the whole coast.
- [ ] **0.10.12** Play all four campaigns from a new account.
      Done when: all 46 chapters are won in order without developer tools.

## 0.11.0 Polish and safety

- [ ] **0.11.1** Add original music that changes with calm, growth and conflict.
      Done when: every track is our own work and its source is recorded.
- [ ] **0.11.2** Add sound effects and separate volume controls.
      Done when: every important event can be heard and also seen.
- [ ] **0.11.3** Add day and night, weather, smoke, wildlife and lit windows.
      Done when: effects can be lowered without changing the simulation.
- [ ] **0.11.4** Add settings for graphics, controls, text size and color-blind borders.
      Done when: settings follow the account to another computer.
- [ ] **0.11.5** Improve speed, memory use and download size.
      Done when: a 3-hour huge match shows no steady memory growth.
- [ ] **0.11.6** Test current Chrome, Firefox, Safari and Edge.
      Done when: cross-browser matches keep equal state hashes.
- [ ] **0.11.7** Review security: login, permissions, saves, realtime channels and request limits.
      Done when: every serious finding is fixed and tested.
- [ ] **0.11.8** Add account data export, account deletion and a privacy page.
      Done when: deletion removes personal data and shared match results stay readable.

## 1.0.0 Release

- [ ] **1.0.1** Choose hosting and set up the server, database, Redis, queues, Reverb and turn clock.
      Done when: a test site runs with encrypted connections.
- [ ] **1.0.2** Add backups, error reports and health checks.
      Done when: a backup has been restored successfully.
- [ ] **1.0.3** Load-test the expected number of players.
      Done when: the measured limit is written down and is above the expected number.
- [ ] **1.0.4** Run a closed test with invited players.
      Done when: no known bug loses progress or blocks a chapter.
- [ ] **1.0.5** Check originality and licenses for the name, the twelve leader names, art, text, maps, sound and code packages,
      and how close the game is to Settlers II.
      Done when: every item has a recorded source, and every leader name is cleared or replaced.
- [ ] **1.0.6** Release 1.0.0.
      Done when: a new visitor can register, win Roman chapter 1, return later and join an online match on the live site.

## After 1.0.0

Not planned: phone apps, player-made maps and campaigns, ranked play, payments, more than 4 players.
