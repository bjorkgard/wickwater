# Wickwater: build plan 0.0.0 to 1.0.0

Wickwater is an original settlement-building game for the browser. Players guide a tribe down a great
river, build roads, keep goods moving, and relight the old beacons that hold back the dark.

Current version: **0.0.0** (0.1.0 in progress)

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

| Area         | Decision                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Name         | Wickwater, chosen 2026-12-29 after a basic search of stores, web and addresses. Not a trademark check; see 1.0.5.                                |
| Originality  | Own name, tribes, story, maps, art, interface, text and music. Nothing copied or traced from an existing game.                                   |
| Server       | Laravel, current stable version, with MySQL and Redis                                                                                            |
| Frontend     | React and TypeScript through Inertia; three.js for the 3D scenes                                                                                 |
| Accounts     | Laravel's own authentication from the React starter kit                                                                                          |
| Realtime     | Laravel Reverb on the server, Laravel Echo in the browser                                                                                        |
| Simulation   | One TypeScript engine, no rendering code inside it, run in a Web Worker                                                                          |
| Determinism  | Integer math, seeded random numbers, fixed ticks. Same seed and commands always give the same game.                                              |
| Online model | Browsers send commands to Laravel. The server gathers them into numbered turns and broadcasts each turn. Every browser simulates the same turns. |
| Opponents    | Humans online, with computer players filling empty seats. The campaign uses computer players.                                                    |
| Progress     | Stored on the server per account, never only in the browser                                                                                      |
| Map sizes    | Medium 128x128, large 192x192, huge 256x256 nodes                                                                                                |
| Models       | Realistic. Shapes built in code, with CC0 surface scans and skies from Poly Haven, served from our own site. See `docs/art-direction.md`         |

### What makes it its own game

- **Beacons hold territory.** A lit beacon claims land. It burns lamp oil, so a badly supplied
  border goes dark and shrinks.
- **The river is a road.** Barges carry bulk goods downstream quickly and upstream slowly.
- **Your valley is your profile.** The logged-in page is a living 3D valley that grows with
  each level won. There are no charts or dashboard cards.

### Tribes (working names)

| Tribe         | Home        | Strength            | Weakness             |
| ------------- | ----------- | ------------------- | -------------------- |
| Rimefolk      | Glacier     | Mines and stonework | Poor farms           |
| Reedkin       | Marsh       | Barges and fishing  | Weak stone buildings |
| Terrace Clans | Hillsides   | Farms and food      | Slow road building   |
| Saltwake      | River mouth | Trade and lamp oil  | Little timber        |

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

- [ ] **0.2.1** Create the simulation engine: fixed ticks, seeded random numbers, command queue and state hash.
      Done when: two runs with the same seed and commands give the same hash after 10,000 ticks.
- [ ] **0.2.2** Add the map model: node grid, height, terrain type, water and resources.
      Done when: a map can be saved, loaded and compared as identical.
- [ ] **0.2.3** Run the engine in a Web Worker and pass its state to the page.
      Done when: the page stays responsive while the engine runs at top speed.
- [ ] **0.2.4** Render terrain in three.js with scanned ground, slopes and shorelines, and serve the scans from our own site.
      Done when: a hand-made test map matches the approved art direction.
- [ ] **0.2.5** Render the river with visible flow direction.
      Done when: upstream and downstream can be told apart at a glance.
- [ ] **0.2.6** Add the camera: pan, zoom, rotate, edge limits and touch support.
      Done when: it works with mouse, trackpad and touch.
- [ ] **0.2.7** Add node picking with a hover marker.
      Done when: the correct node is picked on steep slopes and at every zoom level.
- [ ] **0.2.8** Draw realistic trees, rocks and reeds with instancing, map squares and simpler far shapes.
      Done when: a huge map holds 60 frames per second on your computer.

## 0.3.0 Roads and carriers

- [ ] **0.3.1** Place and remove waystones, the stops where roads meet.
      Done when: tests cover every placement rule.
- [ ] **0.3.2** Build roads between waystones with a live preview, slope limits and clear refusal reasons.
      Done when: valid roads can be built and invalid ones explain why not.
- [ ] **0.3.3** Add the headquarters with starting goods and settlers.
      Done when: a new game starts with a working headquarters.
- [ ] **0.3.4** Assign one carrier to each road section and hand goods over at waystones.
      Done when: goods travel across several sections to the right place.
- [ ] **0.3.5** Route goods by travel cost and reroute when a road is removed.
      Done when: no goods are lost or stuck in a 50,000-tick random road test.
- [ ] **0.3.6** Show congestion and upgrade busy roads with a second carrier.
      Done when: a crowded road visibly speeds up after its upgrade.
- [ ] **0.3.7** Animate walking, carrying and waiting settlers.
      Done when: 1,000 moving settlers stay smooth on your computer.
- [ ] **0.3.8** Prove online play early: two browsers, one shared map, turns sent through Reverb.
      Done when: both browsers have equal state hashes after 30 minutes of road building.

## 0.4.0 A working economy

- [ ] **0.4.1** Add building sites: size rules, material delivery, builders and visible construction stages.
      Done when: a building goes from plan to finished using delivered goods.
- [ ] **0.4.2** Move building, good and job definitions into data files with validation.
      Done when: a new building can be added without changing engine code.
- [ ] **0.4.3** Add wood and stone: felling, replanting, sawing and quarrying.
      Done when: a settlement can supply its own building materials.
- [ ] **0.4.4** Add food: fishing, grain, milling, baking and herding.
      Done when: each chain produces food from nothing but land and workers.
- [ ] **0.4.5** Add mining: surveying, ore, coal and food use by miners.
      Done when: mines stop without food and run out when deposits do.
- [ ] **0.4.6** Add smelting, toolmaking and training of specialists by tool.
      Done when: a missing specialist can be trained by making the tool.
- [ ] **0.4.7** Add lamp oil: pressing, storage and delivery.
      Done when: oil reaches a test consumer at a steady rate.
- [ ] **0.4.8** Add storehouses, delivery priorities and production pause.
      Done when: changing a priority visibly changes where goods go.
- [ ] **0.4.9** Add river docks and barges.
      Done when: downstream delivery beats a road of equal length.
- [ ] **0.4.10** Build the in-game interface: build menu, building panel, goods overview, minimap and speed control.
      Done when: every action so far can be done without developer tools.

## 0.5.0 Borders and conflict

- [ ] **0.5.1** Add beacons that claim land when lit, with visible borders.
      Done when: borders update when beacons are lit, go dark or are removed.
- [ ] **0.5.2** Make beacons burn oil and shrink territory when dry.
      Done when: cutting the oil route turns a beacon dark after a clear warning.
- [ ] **0.5.3** Add fog over unexplored land and scouts.
      Done when: players see only what they have discovered.
- [ ] **0.5.4** Add wardens: training, equipment, ranks and posting to beacons.
      Done when: beacon crews can be raised and lowered from the interface.
- [ ] **0.5.5** Add attacks on enemy beacons, duels and capture.
      Done when: a captured beacon changes owner and redraws the border.
- [ ] **0.5.6** Handle buildings and roads on lost land.
      Done when: no goods or settlers are left in a broken state after capture.
- [ ] **0.5.7** Add victory and defeat rules with an end screen.
      Done when: a match can be won, lost and left cleanly.

## 0.6.0 First polished slice

One tribe, one level, accounts, saved progress and both themed pages.

- [ ] **0.6.1** Add account creation, login, logout, email verification and password reset, styled in the game's world.
      Done when: all flows are tested and no default starter page is visible.
- [ ] **0.6.2** Create tables for campaign progress, level results, saved games and lifetime totals.
      Done when: one player can never read or change another player's data.
- [ ] **0.6.3** Save and load a running game on the server, with autosave and version checks.
      Done when: a game started in one browser continues in another.
- [ ] **0.6.4** Add level objectives, scripted events and short story messages.
      Done when: a level can be described completely in one data file.
- [ ] **0.6.5** Build campaign level 1, which also teaches roads, building and beacons.
      Done when: someone who has never seen the game finishes it without help.
- [ ] **0.6.6** Unlock the next level on a win, with Continue and Restart Campaign.
      Done when: a return visit offers the right level, and restarting asks for confirmation.
- [ ] **0.6.7** Build the landing page: a living 3D river valley from dawn to night, with beacons lighting as you scroll.
      Done when: it matches the art direction and shows its first content within 2.5 seconds.
- [ ] **0.6.8** Build the logged-in valley page: levels are places along the river, and won levels are lit and inhabited.
      Done when: Continue, Restart, Random Map and Account are all reachable from the scene.
- [ ] **0.6.9** Show all progress as objects in the valley: a chronicle book for results, a storehouse for goods made, a hall for wardens, and banners for matches.
      Done when: every stored progress value can be found there.
- [ ] **0.6.10** Add plain versions of both pages for keyboard, screen reader, reduced motion and weak graphics.
      Done when: every action works without the 3D scene.
- [ ] **0.6.11** Playtest the slice and fix what is not fun.
      Done when: three people have played it, and their problems are fixed or added here.

## 0.7.0 Computer players and random maps

- [ ] **0.7.1** Build the map generator: river, hills, forests, ore and coast from a seed.
      Done when: the same seed always gives the same map.
- [ ] **0.7.2** Add fair starting places for 2 to 4 players.
      Done when: 1,000 generated maps all pass checks for space, resources and access.
- [ ] **0.7.3** Tune medium, large and huge maps.
      Done when: a late game with 4 players on each size meets the frame rate target.
- [ ] **0.7.4** Computer player, part one: roads, basic goods and expansion.
      Done when: it runs a stable settlement for 2 hours of game time.
- [ ] **0.7.5** Computer player, part two: full production, oil supply, defense and attack.
      Done when: it can defeat an idle player and another computer player.
- [ ] **0.7.6** Add easy, normal and hard levels that never cheat with hidden goods.
      Done when: hard beats easy in at least 9 of 10 automated matches.
- [ ] **0.7.7** Add the random map setup screen: size, seed, seats, tribe and difficulty.
      Done when: a solo match against 1 to 3 computer players starts from it.

## 0.8.0 All four tribes

- [ ] **0.8.1** Write the tribe design: looks, buildings, strengths, weaknesses and special ability.
      Done when: `docs/tribes.md` exists and you have approved it.
- [ ] **0.8.2** Finish the first tribe, the Terrace Clans.
      Done when: all its buildings, settlers and its ability are in the game.
- [ ] **0.8.3** Add the Rimefolk.
      Done when: the same checks pass as for the first tribe.
- [ ] **0.8.4** Add the Reedkin.
      Done when: the same checks pass as for the first tribe.
- [ ] **0.8.5** Add the Saltwake.
      Done when: the same checks pass as for the first tribe.
- [ ] **0.8.6** Teach the computer player to use each tribe.
      Done when: it completes a match as every tribe.
- [ ] **0.8.7** Balance the tribes with automated matches.
      Done when: each tribe wins 20 to 30 percent of 400 four-player matches.

## 0.9.0 Online matches

- [ ] **0.9.1** Create matches with a lobby, invite link, seats, tribes, map size and ready state.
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
- [ ] **0.9.9** Save match results to the valley page.
      Done when: all players see the same result.
- [ ] **0.9.10** Test 4 people on 4 computers on a huge map.
      Done when: a full match ends with equal state hashes everywhere.

## 0.10.0 The full campaign

An original story in 12 levels, from the glacier to the sea. Each tribe leads three.

- [ ] **0.10.1** Write the story, level goals and difficulty curve.
      Done when: `docs/campaign.md` exists and you have approved it.
- [ ] **0.10.2** Build a level editor for our own use.
      Done when: level 1 can be rebuilt in it from nothing.
- [ ] **0.10.3** Build levels 1 to 3, Rimefolk: learning to survive at the glacier. Move the level from 0.6.5 here and adapt it.
      Done when: all three can be won, and level 1 still teaches a new player.
- [ ] **0.10.4** Build levels 4 to 6, Terrace Clans: feeding a growing valley.
      Done when: all three can be won, each with a different main challenge.
- [ ] **0.10.5** Build levels 7 to 9, Reedkin: barges, floods and lost roads.
      Done when: all three can be won, each with a different main challenge.
- [ ] **0.10.6** Build levels 10 to 12, Saltwake: the last beacons and the sea.
      Done when: all three can be won, and level 12 ends the story.
- [ ] **0.10.7** Give each level its own place and lit state on the valley page.
      Done when: finishing the campaign lights the whole valley.
- [ ] **0.10.8** Play the whole campaign from a new account.
      Done when: all 12 levels are won in order without developer tools.

## 0.11.0 Polish and safety

- [ ] **0.11.1** Add original music that changes with calm, growth and conflict.
      Done when: every track is our own work and its source is recorded.
- [ ] **0.11.2** Add sound effects and separate volume controls.
      Done when: every important event can be heard and also seen.
- [ ] **0.11.3** Add day and night, weather, smoke, wildlife and beacon light.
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
      Done when: no known bug loses progress or blocks a level.
- [ ] **1.0.5** Check originality and licenses for the name, art, text, maps, sound and code packages.
      Done when: every item has a recorded source.
- [ ] **1.0.6** Release 1.0.0.
      Done when: a new visitor can register, win level 1, return later and join an online match on the live site.

## After 1.0.0

Not planned: phone apps, public map editor, ranked play, payments, more than 4 players.
