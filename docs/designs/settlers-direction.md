# Turn Wickwater toward Settlers II

## ELI5

Wickwater was planned as a river game where lamp oil keeps the borders alive. You want it to play like Settlers II instead, with our own look. This plan rewrites the build plan to match. Soldiers in military buildings hold the land. There are 31 buildings plus the headquarters, 12 tools and 5 soldier ranks. Four peoples look different and play exactly the same. There are four campaigns: the Roman one teaches the game, and the other three start with everything and get harder. The old beacons stay, but as the goal of each chapter instead of the border. No game code changes now. The finished engine, valley and camera are kept.

## Before → after

- **Before:** a lit beacon holds land and burns lamp oil. **After:** barracks, guardhouses, watchtowers and fortresses hold land. Lamp oil is gone.
- **Before:** four invented tribes with strengths and weaknesses. **After:** Romans, Vikings, Japanese and Africans with identical rules and their own people and buildings.
- **Before:** one campaign of 12 levels. **After:** four campaigns with 46 chapters.
- **Before:** river barges that are fast downstream. **After:** boats on short water routes, and ships, harbors and expeditions for islands.
- **Before:** about 20 buildings hinted at in the tasks. **After:** every building has its size, cost, worker, tool, input and output written down.

## Why it matters

Only terrain, river, camera and the engine core exist today. Roads, goods and buildings start with the next task. Changing direction now costs documents. After 0.5.0 it would cost the border, supply and combat code.

## What caused this work

You asked for a design close to Settlers II, and supplied eleven text files: civilizations, buildings, tools, military, soldiers, industry, distribution, transport, headquarters, keyboard and the first campaign.

## Big decisions

1. **Military buildings hold the land, and lamp oil is removed. Pick: yes.** Your building list works this way, and two border systems would fight each other. Keeping oil as an extra would keep the game's most unusual idea, but move it away from the original.
2. **The goal of a chapter is an old beacon, not a stone gateway. Pick: yes.** You settle until your land reaches the beacon. Lighting it shows the way to the next chapter. It does the same job as the original gateway, keeps the name Wickwater meaningful, and is our own.
3. **The Roman campaign has 10 chapters, the others 12 each. Pick: yes.** Your campaign file describes 10. The other reading of your message is 12 for all four, which adds two late Roman chapters.
4. **Roman buildings unlock over chapters 1 to 7. Pick: yes.** The original gives nearly everything in chapter 1. You asked for chapter by chapter, so each chapter adds 2 to 7 buildings, and 8 to 10 use them all.
5. **The African people are called Nubians in the game. Pick: yes.** Roman, Viking and Japanese each name one people, while African names a continent. Nubians are the real people your campaign file uses, and they give us a building style to work from. The other choice is to show the name Africans.
6. **All twelve leader names from your file are used. Pick: yes.** The list under "Leaders" shows where. Several come from the original game, so task 1.0.5 checks them before release. The other choice is to invent new names now.
7. **All story text is newly written. Pick: yes.** Your campaign file quotes the original game's diary and a fan's walkthrough. Copying either into a released game would be a copyright problem, and some lines describe the Japanese by skin and eyes in an insulting way. The files stay out of the repository; only facts and rules come in.
8. **The realistic 3D look stays as our own graphic style. Pick: yes.** You approved it on 2026-12-29. The building shapes are redrawn for the four peoples.
9. **Your valley page becomes a coast with four routes. Pick: yes.** One river with 12 places cannot show four campaigns. Each won chapter becomes a lit beacon along its route.
10. **Online matches and random maps stay in 1.0.0. Pick: yes.** You did not ask to remove them.
11. **Bigger outcome (recommended off): let players make and share their own maps and campaigns.** It takes a public editor, map checks, storage and moderation. It could keep the game alive for years, but 1.0.0 is already large.

## Implementation plan

The problem: `TODO.md`, `README.md` and the art direction describe a different game from the one you want. The one idea: write the Settlers II rules down once as reference data, and let every task point to it. Two documents are added: `docs/game-design.md` for rules and `docs/campaigns.md` for stories. The oil, beacon border, tribe balance and barge tasks are deleted. No game code changes in this work.

### Files

- `docs/game-design.md` (new): the rules under "Game rules" below, and a look for each people.
- `docs/campaigns.md` (new): the four campaigns below, with goal, map, opponents and story for each chapter.
- `TODO.md`: new decisions table, peoples table and tasks from 0.3.0 onward. 0.1.0 and 0.2.0 are finished and stay as they are.
- `README.md`: new description, new peoples section without the old tribe pictures, new roadmap lines. The top picture becomes the real game valley until task 0.3.1 makes new samples.
- `docs/art-direction.md`: a note at the top that oil, tribes and beacon borders are replaced, until task 0.3.1 rewrites it for your approval.

### Game rules

Costs, land ranges and hit points come from the source of Return to the Roots, the open-source remake. We use the numbers as starting values and copy no code, because its license (GPL) would then apply to ours.

| Building                          | Size                      | Boards, stone | Worker (tool)           | Needs          | Gives                             |
| --------------------------------- | ------------------------- | ------------- | ----------------------- | -------------- | --------------------------------- |
| Woodcutter                        | Small                     | 2, 0          | Woodcutter (axe)        | Trees          | Logs                              |
| Forester                          | Small                     | 2, 0          | Forester (shovel)       | Free land      | Trees                             |
| Quarry                            | Small                     | 2, 0          | Stonemason (pick-axe)   | Stone deposits | Stone                             |
| Fishery                           | Small                     | 2, 0          | Fisher (rod and line)   | Fish           | Food                              |
| Hunter                            | Small                     | 2, 0          | Hunter (bow)            | Wild animals   | Food                              |
| Lookout tower                     | Small                     | 4, 0          | Scout (bow)             | Nothing        | Sight                             |
| Well                              | Small                     | 2, 0          | Helper                  | Ground water   | Water                             |
| Sawmill                           | Medium                    | 2, 0          | Carpenter (saw)         | Logs           | Boards                            |
| Slaughterhouse                    | Medium                    | 2, 2          | Butcher (cleaver)       | Pigs           | Food                              |
| Mill                              | Medium                    | 2, 2          | Miller                  | Grain          | Flour                             |
| Bakery                            | Medium                    | 2, 2          | Baker (rolling pin)     | Flour, water   | Food                              |
| Iron smelter                      | Medium                    | 2, 2          | Iron founder (crucible) | Iron ore, coal | Iron                              |
| Armory                            | Medium                    | 2, 2          | Armorer (tongs)         | Iron, coal     | Swords and shields in turn        |
| Metalworks                        | Medium                    | 2, 2          | Metalworker (hammer)    | Iron, boards   | Tools                             |
| Mint                              | Medium                    | 2, 2          | Minter (crucible)       | Gold, coal     | Coins                             |
| Brewery                           | Medium                    | 2, 2          | Brewer                  | Grain, water   | Beer                              |
| Storehouse                        | Medium                    | 4, 3          | None                    | Any goods      | Storage                           |
| Shipyard                          | Medium                    | 2, 3          | Shipwright (hammer)     | Boards         | Boats or ships                    |
| Catapult                          | Medium                    | 4, 2          | Helper                  | Stone          | Shots at enemy military buildings |
| Farm                              | Large                     | 3, 3          | Farmer (scythe)         | Free land      | Grain                             |
| Pig farm                          | Large                     | 3, 3          | Pig breeder             | Grain, water   | Pigs                              |
| Donkey breeder                    | Large                     | 3, 3          | Donkey breeder          | Grain, water   | Donkeys                           |
| Harbor                            | Large, harbor places only | 4, 6          | None                    | Any goods      | Storage, expeditions              |
| Granite, coal, iron and gold mine | Mine                      | 4, 0          | Miner (pick-axe)        | Food           | Stone, coal, iron ore, gold       |
| Barracks                          | Small                     | 2, 0          | 2 soldiers              | Coins          | Land, range 8                     |
| Guardhouse                        | Small                     | 2, 3          | 3 soldiers              | Coins          | Land, range 9                     |
| Watchtower                        | Medium                    | 3, 5          | 6 soldiers              | Coins          | Land, range 10                    |
| Fortress                          | Large                     | 4, 7          | 9 soldiers              | Coins          | Land, range 11                    |

- **Headquarters:** range 9, holds everything without limit, cannot be built. When it is destroyed its goods are lost, and its people look for a nearby storehouse or die.
- **Tools (12):** tongs, axe, saw, pick-axe, hammer, shovel, crucible, rod and line, scythe, cleaver, rolling pin, bow. A helper with the right tool becomes the specialist. Builders and planers use a hammer and a shovel, geologists a hammer.
- **Garrisons:** the soldier numbers in the table are the most a building holds. One soldier is enough to claim its land. Coins only promote; no building needs them to work.
- **Starting soldiers:** the headquarters starts with soldiers. Roman chapters 1 to 3 must be winnable with only those, because recruiting unlocks in chapter 4.
- **Expeditions:** a ship carries a builder and the boards and stone for one harbor. It may build at any free harbor place it reaches, even with no land there. The finished harbor claims land, range 8. Soldiers and goods then come by ship, so the first military building can follow.
- **Soldiers (5 ranks):** private, private first class, sergeant, officer, general, with 3 to 7 hit points. A soldier needs a sword, a shield and a beer. One coin raises one soldier of each rank present below general by one rank. That gives the coin table in your file: 12 coins for a full fortress, 5 for barracks.
- **Distribution:** food to the four mines; grain to mill, pig farm, donkey breeder and brewery; iron to armory and metalworks; coal to armory, smelter and mint; boards to construction, metalworks and shipyard; water to bakery, brewery, pig farm and donkey breeder.
- **Transport order at start:** coins, weapons, beer, gold, coal, food, boards, stone, iron, iron ore, tools, logs, water, boats. This is the recommended order in your file. Food means fish, meat and bread. Your file does not list grain, flour and pigs, so they come right after food.
- **Military settings:** recruiting rate, protection, attackers, defenders, and occupation inland, in the middle and at the border.
- **Keyboard:** P pause, H headquarters, B previous position, N messages, L map, M main menu, Space building places, C building names, S status of houses, Z or Y zoom window, V fast speed, I info, Alt+W or Esc close window, Alt+Q leave game, F1 load, F2 save, F8 keyboard help, F9 what's new, F12 options, arrow keys scroll. `docs/game-design.md` lists each with its button. F12 opens developer tools in browsers and cannot be taken over reliably, so options also open with O. Every shortcut has a button too, because Mac function keys need Fn.

### Leaders

| People   | Leader      | Where                                                              |
| -------- | ----------- | ------------------------------------------------------------------ |
| Romans   | Octavius    | Leads the Roman campaign                                           |
| Romans   | Julius      | Governor of the south coast, opponent in Viking chapters 5 and 8   |
| Romans   | Brutus      | Opponent in Roman chapter 10                                       |
| Vikings  | Erik        | Leads the Viking campaign                                          |
| Vikings  | Olaf        | Erik's rival in Viking chapter 4, his ally in the story afterwards |
| Vikings  | Knut        | Opponent in Roman chapters 4 and 8, Viking chapters 7 and 12       |
| Japanese | Yamauchi    | Leads the Japanese campaign, opponent in Roman chapter 9           |
| Japanese | Tsunami     | Opponent in Japanese chapters 4, 8 and 12                          |
| Japanese | Hakirawashi | Japanese chapter 5, opponent or friend; revealed in chapter 10     |
| Nubians  | Shaka       | Leads the Nubian campaign, opponent in Roman chapters 5 and 7      |
| Nubians  | Todo        | Tells the story in Nubian chapters 2 and 8                         |
| Nubians  | Muga Tscha  | Tells the story in Nubian chapters 10 and 12                       |

### Looks

| People   | Buildings                                               | Settlers                    |
| -------- | ------------------------------------------------------- | --------------------------- |
| Romans   | Square plastered brick, red tile roofs, arches          | Short tunics, leather belts |
| Vikings  | Low timber halls, turf and shingle roofs, carved gables | Wool, hoods, braided hair   |
| Japanese | Raised timber frames, white walls, deep curved eaves    | Wrapped jackets, straw hats |
| Nubians  | Thick mud brick, rounded vaults, painted bands          | White linen, colored sashes |

### Roman campaign: The Long Way Home

Captain Octavius runs a grain ship onto an uncharted island. An old beacon stands there. When it is lit, another light answers across the water. The crew follows ten lights home. The opponents are led by Knut, Shaka, Yamauchi and, last, the Roman Brutus.

| #   | Chapter                | New buildings                                                             | Challenge                                          |
| --- | ---------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | Driftwood              | Woodcutter, forester, sawmill, quarry, fishery, hunter, barracks          | First roads and borders, no opponent               |
| 2   | Bread and Stone        | Well, farm, mill, bakery, guardhouse, granite mine                        | Food for miners, first geologist, no opponent      |
| 3   | Iron in the Hill       | Coal mine, iron mine, iron smelter, metalworks, lookout tower, storehouse | Tools run out and must be made, no opponent        |
| 4   | Smoke on the Far Shore | Brewery, armory, pig farm, slaughterhouse, watchtower                     | First soldiers, one weak opponent                  |
| 5   | The Price of Loyalty   | Gold mine, mint, fortress                                                 | Coins and ranks, one opponent                      |
| 6   | Open Water             | Shipyard, harbor                                                          | First expedition; the iron is on another island    |
| 7   | The Stone Throwers     | Catapult, donkey breeder                                                  | A fortified pass, one strong opponent              |
| 8   | Two Valleys            | All                                                                       | Two opponents, two entrances to defend             |
| 9   | Ash Island             | All                                                                       | Little farmland among lava, two opponents          |
| 10  | The Last Light         | All                                                                       | Brutus holds the beacon that shows the way to Rome |

### Viking campaign: The Winter Fleet

The herring stop coming and the fjord freezes early. Erik leads three ships south to find land that can feed his people. Olaf follows him, and Knut wants the fleet for himself. The theme is the sea: islands, harbors and thin supplies.

| #   | Chapter            | Challenge                                                        |
| --- | ------------------ | ---------------------------------------------------------------- |
| 1   | The Empty Nets     | Few fish; farms must work before the stores run out; no opponent |
| 2   | Birch and Turf     | Little timber; one easy opponent                                 |
| 3   | The Whale Road     | Three small islands, each missing something; one easy opponent   |
| 4   | Olaf's Harbor      | Only one good harbor place, and the opponent wants it            |
| 5   | Salt Fog           | Start split over two shores; one normal opponent                 |
| 6   | The Amber Coast    | Gold is across the water, coal at home; two easy opponents       |
| 7   | Broken Oaths       | Knut attacks early with trained soldiers                         |
| 8   | The Narrow Sound   | Two normal opponents, one on each side                           |
| 9   | Iron Winter        | No iron on the start island; two normal opponents                |
| 10  | The Burned Hall    | Start with a small, damaged settlement; one hard opponent        |
| 11  | Seven Skerries     | Seven tiny islands, two hard opponents                           |
| 12  | Where the Ice Ends | Knut and two allies hold the last beacon; three hard opponents   |

### Japanese campaign: The Broken Signal

A chain of signal fires once warned the coast of storms. After an earthquake it goes dark. Yamauchi, a road surveyor, is sent to relight it. Lord Tsunami profits from the silence, and Hakirawashi does not say whose side he is on. The theme is mountains: little flat land, long roads and careful planning.

| #   | Chapter              | Challenge                                                                            |
| --- | -------------------- | ------------------------------------------------------------------------------------ |
| 1   | After the Quake      | Rebuild on narrow terraces; no opponent                                              |
| 2   | The Cedar Slope      | Few large building places; one easy opponent                                         |
| 3   | Rice and Rain        | One valley must feed every mine; one easy opponent                                   |
| 4   | The Toll Road        | The only pass belongs to an opponent                                                 |
| 5   | Hakirawashi's Bridge | Two shores joined by boats; one normal opponent                                      |
| 6   | The Copper Lantern   | A race: lost if the opponent holds the beacon first                                  |
| 7   | Under the Volcano    | Rich mines, almost no farmland; two normal opponents                                 |
| 8   | Closed Gates         | Rows of enemy fortresses; catapults matter                                           |
| 9   | The Quiet Village    | Hold out for a set time; the beacon can be lit only after that; two normal opponents |
| 10  | Two Banners          | Two hard opponents who also fight each other                                         |
| 11  | The Hidden Bay       | Late landing on a settled island; two hard opponents                                 |
| 12  | The First Fire       | Lord Tsunami's mountain; three hard opponents                                        |

### Nubian campaign: The River That Stopped

The river falls lower each year. Shaka leads the people upstream to learn why. Todo keeps the grain, and Muga Tscha knows the old songs about beacons at the source. The theme is dry land: few springs, scattered trees and long supply lines.

| #   | Chapter           | Challenge                                                                                 |
| --- | ----------------- | ----------------------------------------------------------------------------------------- |
| 1   | The Low River     | Green land only along the bank; no opponent                                               |
| 2   | Todo's Granary    | Collect a large grain store; one easy opponent                                            |
| 3   | The Red Desert    | Water only at two springs; one easy opponent                                              |
| 4   | Caravan Stones    | Settlements far apart; storehouses and donkeys matter                                     |
| 5   | The Gold Hills    | Much gold, little coal; one normal opponent                                               |
| 6   | Cataract          | The river splits the map; two easy opponents                                              |
| 7   | The Salt Kings    | Two normal opponents who hold all the iron                                                |
| 8   | Dust Season       | Few trees and many foresters; one hard opponent                                           |
| 9   | The Walled Oasis  | One fortified center everyone needs; two normal opponents                                 |
| 10  | Muga Tscha's Song | Hold three small beacons at the same time; a lost one must be retaken; two hard opponents |
| 11  | The Black Gorge   | One long, narrow front; two hard opponents                                                |
| 12  | The Source        | Whoever dammed the river holds the last beacon; three hard opponents                      |

Chapters need only four kinds of goal: hold a place, own an amount of something, last for a time, and defeat an opponent. A chapter can also name what loses it, such as an opponent holding the beacon first. Losing the headquarters and every storehouse, harbor and military building always loses. Task 0.6.4 tests the race, the timed defense and the three beacons on small maps.

### New task list

- **0.3.0 Roads and carriers (10):** art direction for the four peoples and new samples; map model with gold, granite, water, animals, mountain, desert, wasteland, lava, islands and harbor places, with the new ground drawn and checked on a sample map of its own; flags; roads; headquarters; carriers; routing; donkeys on busy roads; walking settlers; two-browser proof.
- **0.4.0 A working economy (17):** building places by size; building sites; all buildings as checked data; wood and stone; fish and game; grain, water and bread; pigs; geologist and four mines; iron, 12 tools and training; beer and weapons; coins; storehouses and donkey breeding; distribution; transport order; boats on water routes; the in-game windows; keyboard shortcuts.
- **0.5.0 Borders and conflict (10):** land from military buildings; fog, scouts and lookout towers; recruiting; coins and ranks; military settings; attack, duel and capture; catapults; loss of a headquarters; lost land; winning and losing.
- **0.6.0 First polished slice (11):** as now, with Roman chapter 1 as the level and the coast page. Progress and saves name their campaign from the start, in 0.6.2.
- **0.7.0 Computer players and random maps (8):** as now, without oil, plus the level editor moved here from 0.10.0. The editor can start from a generated map.
- **0.8.0 Four civilizations and the sea (10):** four finished peoples; a test that all follow the same rules; harbors; ships; expeditions, tested by starting with no land on the far island and bringing its iron home; computer players at sea; random island maps.
- **0.9.0 Online matches (10):** as now.
- **0.10.0 Four campaigns (12):** choosing a campaign and separate progress, tested by restarting one campaign while another keeps its save and unlocks; each campaign in two halves; a measured difficulty curve; the lit coast; one full play of all four.
- **0.11.0 (8) and 1.0.0 (6):** as now, with oil and beacon wording removed.

### What can fail

- **46 hand-made maps are the largest cost in the plan.** The editor comes before the campaigns and starts from generated maps.
- **Late chapters depend on a strong computer player.** Each must be beaten by a person, and an automated player must not win the last chapters by standing still.
- **The map file changes.** New terrain and resource numbers go at the end, as `map.ts` requires, and harbor places raise the file version. No saved player maps exist yet.
- **README and TODO drift apart.** `tests/Unit/RoadmapTest.php` compares them.

### Tests

- `php artisan test tests/Unit/RoadmapTest.php` passes.
- A search finds no lamp oil, tribe, warden, waystone or barge in unfinished `TODO.md` tasks or in `README.md`.
- Every building, tool and rank in your files appears in `docs/game-design.md`.
- `docs/campaigns.md` has 10, 12, 12 and 12 chapters, and the Roman unlocks cover all 31 buildings once.

### Prior art & build-vs-reuse

- **Q1, what exists:** here, the engine, map, valley and camera from 0.2.0. Outside, Return to the Roots, an open-source remake, and the guide at settlers2.net.
- **Q2, use of each:** the 0.2.0 code: reuse. Return to the Roots (GPL-2.0-or-later in the file read): skip the code, take cost and range numbers as facts. settlers2.net: read to check workers and tools.
- **Q3, strongest evidence against:** players who want Settlers II exactly can already play the original or the remake. Our reasons to exist are the browser, our own look and three new campaigns.
- **Q4, what changed:** see the table. The coin rule was checked by calculation: it gives 12, 9, 6 and 5 coins, the same as your table. External decision shifts: 1.

| Decision                                   | Changed (yes/no) | Origin                  | Note                                                                |
| ------------------------------------------ | ---------------- | ----------------------- | ------------------------------------------------------------------- |
| Starting costs, land ranges and hit points | yes              | external primary source | Taken from the remake's source, because your files do not give them |

- **Q5, where it stopped:** one pass. Another pass would not change a choice, because your files settle the rules.

### Alternatives

- **Keep oil and beacons, and add your buildings on top.** More original, but two border systems, and further from Settlers II.
- **Build one campaign first and leave the other three for after 1.0.0.** Much faster to release. Not picked, because you asked for four.
- **Extend the open-source remake instead.** It has all the rules already, but it is a desktop program in C++ that needs the original game's files, and its license would cover our game.

### Trade-offs

- The game loses its most unusual idea, the oil border, and is easier to compare with the original.
- Equal peoples are simpler to balance, but choosing one only changes the look.
- 46 chapters instead of 12 move 1.0.0 much further away.

### What can't be undone

Nothing: only documents change, and git keeps the old plan.

### What's still uncertain

- Whether the leader names and the closeness to Settlers II cause a legal problem. Rules are generally free to reuse; names, text, maps and pictures are not. This is not legal advice, and 1.0.5 checks it.
- Whether the starting costs feel right on our map, where nodes are 4 meters apart. Playtests in 0.6.11 decide.
- How long 46 chapters take. Measure it on Roman chapters 1 to 5 before planning the rest.

## Review record

- F1: fixed: starting soldiers, garrison size and optional coins are stated, and Roman chapters 1 to 3 must be winnable without recruiting.
- F2: fixed: the expedition rule says what can be built without land and how soldiers follow; 0.8.0 tests it.
- F3: fixed: win and loss rules are stated for Japanese 6 and 9 and Nubian 10, and 0.6.4 tests them.
- F4: fixed: the map task includes drawing the new ground and a separate sample map.
- F5: fixed: campaign is part of progress from 0.6.2, and 0.10.0 tests restarting one of two.
- F6: fixed: grain, flour and pigs come right after food.
- F7: fixed: Julius was missing; a list now shows where all twelve leaders appear.
- F8: fixed: the full key list is in the plan and goes into the design document.
