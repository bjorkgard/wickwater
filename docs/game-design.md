# Wickwater game design

These are the rules of the game. The tasks in [TODO.md](../TODO.md) point here instead of repeating
them. The four campaigns are in `docs/campaigns.md`.

Costs, land ranges and hit points are starting values. They are facts read from the source of Return
to the Roots, an open-source remake of Settlers II. No code is copied from it. Playtests may change
the numbers, and then they change here too.

## Buildings

There are 31 buildings, plus the headquarters. A mine stands only on a mountain, and a harbor only on
a harbor place. All other buildings need a building place of their size or larger.

### Work and storage

| Building       | Size   | Boards | Stone | Worker (tool)           | Needs          | Gives                      |
| -------------- | ------ | ------ | ----- | ----------------------- | -------------- | -------------------------- |
| Woodcutter     | Small  | 2      | 0     | Woodcutter (axe)        | Trees          | Logs                       |
| Forester       | Small  | 2      | 0     | Forester (shovel)       | Free land      | Trees                      |
| Quarry         | Small  | 2      | 0     | Stonemason (pick-axe)   | Stone deposits | Stone                      |
| Fishery        | Small  | 2      | 0     | Fisher (rod and line)   | Fish           | Food                       |
| Hunter         | Small  | 2      | 0     | Hunter (bow)            | Wild animals   | Food                       |
| Lookout tower  | Small  | 4      | 0     | Scout (bow)             | Nothing        | Sight                      |
| Well           | Small  | 2      | 0     | Helper                  | Ground water   | Water                      |
| Sawmill        | Medium | 2      | 0     | Carpenter (saw)         | Logs           | Boards                     |
| Slaughterhouse | Medium | 2      | 2     | Butcher (cleaver)       | Pigs           | Food                       |
| Mill           | Medium | 2      | 2     | Miller                  | Grain          | Flour                      |
| Bakery         | Medium | 2      | 2     | Baker (rolling pin)     | Flour, water   | Food                       |
| Iron smelter   | Medium | 2      | 2     | Iron founder (crucible) | Iron ore, coal | Iron                       |
| Armory         | Medium | 2      | 2     | Armorer (tongs)         | Iron, coal     | Swords and shields in turn |
| Metalworks     | Medium | 2      | 2     | Metalworker (hammer)    | Iron, boards   | Tools                      |
| Mint           | Medium | 2      | 2     | Minter (crucible)       | Gold, coal     | Coins                      |
| Brewery        | Medium | 2      | 2     | Brewer                  | Grain, water   | Beer                       |
| Storehouse     | Medium | 4      | 3     | None                    | Any goods      | Storage                    |
| Shipyard       | Medium | 2      | 3     | Shipwright (hammer)     | Boards         | Boats or ships             |
| Farm           | Large  | 3      | 3     | Farmer (scythe)         | Free land      | Grain                      |
| Pig farm       | Large  | 3      | 3     | Pig breeder             | Grain, water   | Pigs                       |
| Donkey breeder | Large  | 3      | 3     | Donkey breeder          | Grain, water   | Donkeys                    |
| Harbor         | Large  | 4      | 6     | None                    | Any goods      | Storage, expeditions       |
| Granite mine   | Mine   | 4      | 0     | Miner (pick-axe)        | Food           | Stone                      |
| Coal mine      | Mine   | 4      | 0     | Miner (pick-axe)        | Food           | Coal                       |
| Iron mine      | Mine   | 4      | 0     | Miner (pick-axe)        | Food           | Iron ore                   |
| Gold mine      | Mine   | 4      | 0     | Miner (pick-axe)        | Food           | Gold                       |

### Military

| Building   | Size   | Boards | Stone | Most soldiers | Needs | Gives                             |
| ---------- | ------ | ------ | ----- | ------------- | ----- | --------------------------------- |
| Barracks   | Small  | 2      | 0     | 2             | Coins | Land, range 8                     |
| Guardhouse | Small  | 2      | 3     | 3             | Coins | Land, range 9                     |
| Watchtower | Medium | 3      | 5     | 6             | Coins | Land, range 10                    |
| Fortress   | Large  | 4      | 7     | 9             | Coins | Land, range 11                    |
| Catapult   | Medium | 4      | 2     | None          | Stone | Shots at enemy military buildings |

A helper works the catapult. Coins only promote soldiers. No building needs them to work.

## Headquarters

- It claims land with range 9.
- It holds every kind of goods without limit.
- It cannot be built.
- When it is destroyed, its goods are lost. Its people look for a nearby storehouse, or die.
- Every player starts with one. These two tables are its stock on the first day. A test compares them
  with `resources/js/game/sim/goods.ts`.

### Goods at the start

| Goods        | At the start |
| ------------ | ------------ |
| Logs         | 24           |
| Boards       | 44           |
| Stone        | 68           |
| Fish         | 4            |
| Meat         | 6            |
| Bread        | 8            |
| Grain        | 0            |
| Flour        | 0            |
| Pigs         | 0            |
| Water        | 0            |
| Coal         | 16           |
| Iron ore     | 16           |
| Iron         | 0            |
| Gold         | 0            |
| Coins        | 0            |
| Beer         | 6            |
| Swords       | 6            |
| Shields      | 6            |
| Boats        | 12           |
| Tongs        | 0            |
| Axe          | 6            |
| Saw          | 2            |
| Pick-axe     | 2            |
| Hammer       | 16           |
| Shovel       | 4            |
| Crucible     | 4            |
| Rod and line | 6            |
| Scythe       | 8            |
| Cleaver      | 2            |
| Rolling pin  | 2            |
| Bow          | 2            |

### People at the start

| People              | At the start |
| ------------------- | ------------ |
| Helper              | 52           |
| Carrier             | 0            |
| Donkey              | 8            |
| Woodcutter          | 8            |
| Forester            | 4            |
| Stonemason          | 4            |
| Fisher              | 0            |
| Hunter              | 2            |
| Scout               | 2            |
| Carpenter           | 4            |
| Butcher             | 0            |
| Miller              | 0            |
| Baker               | 0            |
| Iron founder        | 0            |
| Armorer             | 4            |
| Metalworker         | 2            |
| Minter              | 0            |
| Brewer              | 0            |
| Shipwright          | 0            |
| Farmer              | 0            |
| Pig breeder         | 0            |
| Donkey breeder      | 0            |
| Miner               | 10           |
| Builder             | 10           |
| Geologist           | 6            |
| Planer              | 6            |
| Private             | 46           |
| Private first class | 0            |
| Sergeant            | 0            |
| Officer             | 0            |
| General             | 0            |

## Tools and workers

A helper who gets the right tool becomes the specialist. There are 12 tools.

| Tool         | Used by                                     |
| ------------ | ------------------------------------------- |
| Tongs        | Armorer                                     |
| Axe          | Woodcutter                                  |
| Saw          | Carpenter                                   |
| Pick-axe     | Stonemason, miner                           |
| Hammer       | Builder, geologist, metalworker, shipwright |
| Shovel       | Forester, planer                            |
| Crucible     | Iron founder, minter                        |
| Rod and line | Fisher                                      |
| Scythe       | Farmer                                      |
| Cleaver      | Butcher                                     |
| Rolling pin  | Baker                                       |
| Bow          | Hunter, scout                               |

These workers need no tool: helper, carrier, miller, brewer, pig breeder and donkey breeder.

## Soldiers

A new soldier needs a sword, a shield and a beer. There are 5 ranks.

| Rank                | Hit points |
| ------------------- | ---------- |
| Private             | 3          |
| Private first class | 4          |
| Sergeant            | 5          |
| Officer             | 6          |
| General             | 7          |

### Garrisons

The soldier numbers in the military table are the most a building holds. One soldier is enough to
claim its land.

The headquarters starts with soldiers. Roman chapters 1 to 3 must be winnable with only those,
because recruiting unlocks in chapter 4.

### Coins

One coin raises one soldier of each rank present below general by one rank. This many coins turn a
full building of privates into generals:

| Building   | Soldiers | Coins |
| ---------- | -------- | ----- |
| Fortress   | 9        | 12    |
| Watchtower | 6        | 9     |
| Guardhouse | 3        | 6     |
| Barracks   | 2        | 5     |

### Military settings

The player can set each of these:

- Recruiting rate
- Protection
- Attackers
- Defenders
- Occupation inland
- Occupation in the middle
- Occupation at the border

## Distribution

The player sets how much of each kind of goods goes to each place.

| Goods  | Goes to                                       |
| ------ | --------------------------------------------- |
| Food   | Granite mine, coal mine, iron mine, gold mine |
| Grain  | Mill, pig farm, donkey breeder, brewery       |
| Iron   | Armory, metalworks                            |
| Coal   | Armory, iron smelter, mint                    |
| Boards | Construction, metalworks, shipyard            |
| Water  | Bakery, brewery, pig farm, donkey breeder     |

## Transport order

When goods wait at the same flag, the kind highest on this list goes first. This is the order at the
start of a game, and the player can change it. Food means fish, meat and bread. Weapons means swords
and shields.

1. Coins
2. Weapons
3. Beer
4. Gold
5. Coal
6. Food
7. Grain
8. Flour
9. Pigs
10. Boards
11. Stone
12. Iron
13. Iron ore
14. Tools
15. Logs
16. Water
17. Boats

## Boats and ships

- A boat works a short water route between two flags, like a carrier on a road. It carries goods only.
- People cross water only by ship, between harbors. Otherwise they walk around.

## Expeditions

1. A ship carries a builder and the boards and stone for one harbor.
2. It may build at any free harbor place it reaches, even where the player has no land.
3. The finished harbor claims land with range 8.
4. Soldiers and goods then come by ship, so the first military building can follow.

## Looks

All four peoples follow exactly the same rules. Only their buildings and settlers look different.

| People   | Buildings                                               | Settlers                    |
| -------- | ------------------------------------------------------- | --------------------------- |
| Romans   | Square plastered brick, red tile roofs, arches          | Short tunics, leather belts |
| Vikings  | Low timber halls, turf and shingle roofs, carved gables | Wool, hoods, braided hair   |
| Japanese | Raised timber frames, white walls, deep curved eaves    | Wrapped jackets, straw hats |
| Nubians  | Thick mud brick, rounded vaults, painted bands          | White linen, colored sashes |

## Keyboard

Every shortcut also has a button on the screen, because the function keys on a Mac need Fn.

| Key          | Action                           | Button             |
| ------------ | -------------------------------- | ------------------ |
| P            | Pause                            | Pause              |
| V            | Fast speed                       | Fast speed         |
| H            | Go to the headquarters           | Headquarters       |
| B            | Go back to the previous position | Previous position  |
| N            | Open messages                    | Messages           |
| L            | Open the map                     | Map                |
| M            | Open the main menu               | Main menu          |
| Space        | Show building places             | Building places    |
| C            | Show building names              | Building names     |
| S            | Show the status of houses        | House status       |
| Z or Y       | Open a zoom window               | Zoom window        |
| I            | Show info                        | Info               |
| Alt+W or Esc | Close the window                 | Close              |
| Alt+Q        | Leave the game                   | Leave game         |
| F1           | Load a game                      | Load               |
| F2           | Save the game                    | Save               |
| F8           | Show keyboard help               | Keyboard help      |
| F9           | Show what's new                  | What's new         |
| F12 or O     | Open options                     | Options            |
| Arrow keys   | Scroll                           | Four scroll arrows |

- F12 opens the developer tools in many browsers, and a page cannot stop that reliably. Options
  therefore also open with O.
- The arrow keys already pan the camera, in `resources/js/game/render/camera.ts`. With Cmd, Ctrl or
  Alt held down they belong to the browser.
