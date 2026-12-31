# Wickwater art direction

Status: **approved 2026-12-30**

See it move: open `art-direction-sample.html` through a local server (command at the end).

## The one idea

**Warm means people.** The land is cool: slate, river green, fog. Warm light comes only from hearths, windows and lit old beacons. When you see a warm light, somebody is there.

The same rule runs the interface. A warm control is the thing to press. Everything else stays cool. If a screen has warm color in more than about a tenth of its area, something is wrong.

This is a rule about light and interface color. Sand, red tiles and mud brick may have warm hues by day, but they stay dull and never glow. Lava is the one exception in the land, and it has its own rule under "Ground".

This rule outranks every other rule here.

## Realism

The whole game looks like a photograph of a real place, seen from a hill. This covers the game view, the landing page and the logged-in pages. The interface keeps its own flat materials, so it always reads against the picture.

- **Real size.** One unit is one meter. A settler is 1.8 m, a door 2 m, an old beacon 18 m.
- **Real surfaces.** Ground, stone, tile, thatch, plaster and timber use photographed scans, laid on in meters so nothing stretches. A scan whose hue is wrong keeps its detail and takes our color.
- **Real light.** One sky photograph per hour gives the background, the soft light and the reflections. One sun or moon casts the shadows, from the same direction as in the photograph.
- **Nothing is straight or new.** Walls lean, ridges sag, planks differ. Grass, stones, logs and sacks break up every empty area.
- **Dull colors.** Surfaces stay muted, so firelight is the strongest color in any picture.
- **Readable first.** When realism and play disagree, play wins: roads, borders and goods must be clear from the normal game height.

Average picture brightness, from 0 to 1: day 0.40 to 0.50, dawn 0.30 to 0.45, dusk 0.25 to 0.35, night 0.10 to 0.25. Never fully black.

### Sources and license

Scans and skies come from Poly Haven under CC0: free to use, change and sell, with no credit required. Models, plants and people are built in our own code. The camera and surface code in `kit/` comes from the "make it realistic" guide, which allows free use. No other outside art without checking its license first.

### Speed

Realism costs speed, so it has a budget. The target is 60 frames per second, and never below 50 on the owner's computer.

- Plants are split into map squares, and squares outside the picture are skipped.
- Shadows are redrawn every third frame.
- Far away, trees and buildings use simpler shapes.
- If a computer is still too slow, quality drops in steps: resolution, haze, grass, resolution again. Game rules never change.

## Palette

These colors are exact in the interface. In the game view they are targets for what the scans should look like in daylight.

### Cool: the land

| Name      | Hex       | Use                                |
| --------- | --------- | ---------------------------------- |
| Deepwater | `#0E2A33` | Page background, deep river, night |
| Glaze     | `#17424B` | Panels                             |
| River     | `#2B6F77` | Water, quiet buttons               |
| Shallows  | `#7DB8AE` | Panel edges, shoreline, icons      |
| Slate     | `#4A5D6B` | Rock, mountains, shaded slopes     |
| Fog       | `#C9D6D3` | Secondary text, haze, snow shadow  |

### Ground and materials

| Name | Hex       | Use                           |
| ---- | --------- | ----------------------------- |
| Moss | `#5E7444` | Grass                         |
| Reed | `#B3A45A` | Marsh, grain, thatch          |
| Clay | `#9A5B43` | Worked earth, mud brick walls |
| Peat | `#3A2E2A` | Timber, roads, bare soil      |
| Soot | `#1B1614` | Text on warm colors, outlines |

### Warm: only where people are

| Name   | Hex       | Use                                    |
| ------ | --------- | -------------------------------------- |
| Wick   | `#FFC34D` | Flames, lit windows, the main action   |
| Ember  | `#F0803C` | Lava cracks, danger, irreversible acts |
| Tallow | `#FFF0CF` | Main text on dark, flame core          |

### Players

| Player  | Hex       | Banner pattern |
| ------- | --------- | -------------- |
| Woad    | `#4C8DF0` | Plain          |
| Madder  | `#D6405B` | Diagonal band  |
| Bone    | `#F1EFE6` | Two bars       |
| Heather | `#B57BE0` | Center dot     |

Player colors sit too close to grass in brightness (1.2 to 1.7 to 1, except Bone). They are never used alone: every flag, border post and banner has a Soot outline, a Bone edge and its pattern. People and player are separate. A people is recognized by shape, a player by banner. Two players may choose the same people.

### Measured contrast

| Text on background  | Ratio | Allowed for               |
| ------------------- | ----- | ------------------------- |
| Tallow on Deepwater | 13.3  | All text                  |
| Tallow on Glaze     | 9.7   | All text                  |
| Fog on Glaze        | 7.3   | All text                  |
| Soot on Wick        | 11.2  | All text                  |
| Wick on Glaze       | 6.9   | All text                  |
| Soot on Ember       | 6.7   | All text                  |
| Ember on Deepwater  | 5.6   | All text                  |
| Ember on Glaze      | 4.1   | Icons and large text only |

## Lettering

| Role      | Typeface      | Weights       | Why                                                            |
| --------- | ------------- | ------------- | -------------------------------------------------------------- |
| Names     | Grenze        | 600           | Part roman, part blackletter: sturdy, like letters cut by hand |
| All other | Alegreya Sans | 400, 500, 700 | Warm, brush-like, and clear at small sizes                     |

- Both are open source and served from our own site.
- Grenze is for names only: the game, places, peoples, buildings, campaigns and chapters. Never for sentences or buttons.
- Sizes in pixels: 15, 18, 22, 32, 52, 88. Body text is 18. Nothing is smaller than 15.
- Numbers in panels use tabular figures, so counts do not jump about.
- Sentence case everywhere. No all-capitals labels.

## Light

Light carries the time and the mood. The simulation never depends on it.

| Time  | Sky       | Sun       | Feeling                                    |
| ----- | --------- | --------- | ------------------------------------------ |
| Dawn  | `#A9BFC4` | `#FFD9B0` | Fog on the river, long pale shadows        |
| Day   | `#B9D3D2` | `#FFF3DC` | Clear and quiet, the normal light for play |
| Dusk  | `#5B6F86` | `#F2A071` | Blue hills, the first windows are lit      |
| Night | `#0F2530` | `#7FA3C4` | Moonlit blue, beacons own the picture      |

- The sun stands to the side of the camera or behind it, so walls and slopes read clearly.
- Night must stay playable: roads, borders and settlers are visible without any beacon.
- Land has the same color inside and outside a border. Border posts show who owns it.
- Windows glow Wick from dusk to dawn, and only in a building where somebody lives or works. An empty building stays dark.
- Fog hides unexplored land as low mist, never as solid black.

## Ground

There are nine kinds of ground. Each has its own color, its own surface pattern and its own thing standing on it. Two of the three must be enough to tell it apart, so nobody has to rely on color. Kinds blend into each other over about 2 m.

- **Grass.** Moss green, soft and even. Short tufts and bushes. Scans: `sparse_grass` with `withered_grass`.
- **Marsh.** Reed yellow over dark wet mud. Reeds 1.5 m tall and small flat pools that mirror the sky. Scan: `brown_mud_leaves_01`.
- **Rock.** Pale Slate gray, bare and steep. Large smooth slabs, no plants and no loose stones. Scan: `rock_face_03`.
- **Shore.** A narrow brown band along water, darker and shinier at the water's edge. Pebbles and driftwood. Scan: `brown_mud_leaves_01`.
- **Snow.** The brightest ground, white with Fog shadows. Smooth, with dark stones poking through at its edges.
- **Mountain.** Dark Slate, about a third darker than rock. Broken ledges like steps, loose stones below each ledge and thin grass on top. Scan: `rock_face_03`.
- **Desert.** Pale dry sand: Reed lightened by half. Long low ripples, no cracks and nearly no plants. Scan: `sand_01`.
- **Wasteland.** Dull brown: the scan mixed halfway toward Clay. A net of cracks with plates about half a meter wide, and gray dead stumps. Scan: `mud_cracked_dry_03`, laid on at 2.5 m so the cracks read from game height.
- **Lava.** Nearly black: the scan mixed most of the way toward Soot, which also hides the pine needles in the photo. Swollen crust with branching cracks. Scan: `burned_ground_01`.

**Lava glows only in its cracks.** The cracks are Ember, never Wick, and always dimmer than a lit window. They cover less than a tenth of the surface and throw no light on the land around. A thin gray haze hangs above.

## Roads and donkey roads

- **Road.** Trodden Peat earth, 1 m wide, with soft uneven edges. The middle is packed and slightly paler, and grass creeps in from the sides. Scan: `brown_mud_leaves_01`.
- **Donkey road.** The same road, 1.6 m wide, darker, with two worn ruts, hoof marks and flat stones pressed into the soft places. No grass grows in it.
- On desert, wasteland and snow a road stays darker than the ground. On mountain and rock it is paler, made of crushed stone.
- Width and ruts carry the difference. Color only helps.
- Roads bend softly at each node and meet in a round trodden patch, 2 m across, at each flag.

## Flags, border posts and banners

All peoples use the same three, so an owner is always read in the same way. Cloth and paint use the player color, with a Soot outline outermost, a Bone edge inside it and the pattern in Soot.

- **Flag.** A Peat pole, 2.4 m tall, with three stones at its foot. The cloth is 1 m wide and 0.7 m high. The outline is 5 cm and the edge 5 cm. Goods lie in a ring 0.8 m from the pole, so they never hide it.
- **Border post.** A dark timber post, 2.1 m tall and 0.3 m thick, leaning a little. The top 0.6 m is painted in the player color, with the pattern repeated all the way around. A Soot ring and a Bone ring close the paint at top and bottom. Posts stand about 12 m apart along the border, with one at every sharp corner. There is no line and no tint between them.
- **Banner.** Hangs down, 0.9 m wide and 2.2 m high, from a crossbar. The outline is 6 cm and the edge 6 cm. A headquarters has one near its door. A military building flies one smaller, 0.6 m by 1.5 m, at its highest point.
- **Pattern sizes.** The diagonal band and each of the two bars take a fifth of the cloth. The center dot takes half its width.
- With reduced motion, cloth hangs still and slightly open, so the pattern can still be read.

## Building shapes

Real buildings at real size. Each people has one silhouette rule that must read when a building is 40 pixels tall and entirely black.

- **Romans: boxes.** Straight walls, low roofs, one box taller than the next.
- **Vikings: a longship's back.** A steep roof nearly to the ground, higher at both ends, with crossed horns.
- **Japanese: wings.** Roof edges far wider than the walls, corners turned up, and daylight under the floor.
- **Nubians: rounded vaults.** Thick walls that lean inward, round tops, no roof edge at all.

### Rules for all

- **Bigger buildings repeat the rule.** They do not just scale up.
- **Work shows outside.** Logs, sacks, nets and jars pile up where goods wait.
- **Doors face the flag** to the south-east and are always 2 m high, so size is easy to judge. The front therefore looks 30 degrees east of south.
- **Windows** start at least 1 m above the floor and are never bigger than a door. They glow as described under "Light".
- **Footings** go 1.5 m into the ground, so a building never floats on a slope.
- Sizes below are width along the front, then depth, measured at the outside of the walls. Left and right are as seen from the flag. Scan sizes are the length that one copy of the photo covers.

### Where they stand

Nodes are 4 m apart. A road may pass on every node around a building, so walls must leave it free.

- **Headquarters.** Covers its own node and the ones to the west, north-west and north-east. The middle of the building is 1 m west and 1.7 m north of its own node. The long side faces the flag, 6 m from the middle.
- **Medium and small house.** Centered on its own node, with the flag 4 m from the middle.
- **Clearance.** Nothing lower than 2.2 m comes closer than 0.8 m to the middle of a neighboring road. Higher parts, such as roof edges, stay 0.4 m away. All sizes below keep this. Outdoor details stand against the side and back walls and keep it too.

### Romans

**Silhouette:** boxes with straight walls and low roofs, one box taller than the next. Doors are round arches.

- **Headquarters:** 7.4 m by 5 m. On the left a square tower, 2.4 m wide and set back 1 m, with walls 7.2 m high and a roof top at 8 m. On the right the main block, 5 m wide, with walls 5 m high and a roof top at 6.2 m. Its ground floor opens in three arches, each 1.1 m wide with centers 1.4 m apart, onto a porch 1.2 m deep. The door is behind the left arch, straight in front of the flag. The banner hangs on the tower.
- **Medium house:** 4.8 m by 3.2 m. A tall box 2.8 m wide with walls 4.2 m high, and a low box 2 m wide with walls 2.8 m high. Roof tops are 0.9 m above the walls. The door is in the tall box.
- **Small house:** 3.6 m by 3 m, lean-to included. One box with walls 2.8 m high and a roof top at 3.7 m, and a lean-to 1.6 m high on one side for firewood.
- **Walls:** plaster, `white_plaster_rough_01` at 2 m, in its own color. The lowest 0.6 m is rough stone, `rock_face_03` at 2.7 m. Plaster has fallen off in one or two patches and shows brick: separate flat blocks, 0.3 m by 0.08 m, with the plaster scan mixed toward Clay.
- **Roof:** `clay_roof_tiles_02` at 2.5 m, kept dull. Four sloping sides at about 22 degrees. Edges stick out 0.4 m on the headquarters and 0.3 m on houses. Half-round tiles cover every ridge.
- **Doors and windows:** door 1 m wide under a half-round arch of the same bricks, two leaves of separate boards with `bark_brown_02` at 1 m, darkened to Peat. Windows 0.5 m by 0.8 m with a small brick arch and one open shutter.
- **Outdoor details:** tall clay jars leaning in a row; a stone water trough; a timber frame with a climbing vine.
- **Man:** short tunic to the knee in Fog, short sleeves, a broad Peat leather belt, a Clay cloak on one shoulder in cold places, sandals. Short dark hair, no hat.
- **Woman:** long tunic to the ankle in River, dulled by a third, with a Fog shawl over the shoulders, a thin Peat belt and sandals. Dark hair tied in a low knot.

### Vikings

**Silhouette:** a steep roof that comes nearly to the ground, with a ridge that rises at both ends and crossed horns on each gable.

- **Headquarters:** a long hall, 8.6 m by 4.2 m. Walls are only 1.6 m high. The ridge is 5.2 m high in the middle and 5.7 m at the ends. The horns reach 0.9 m higher. The long side faces the flag. A gabled porch in its middle, 2.2 m wide, 0.9 m deep and 3.2 m high, holds the door. The banner stands on a pole beside the porch.
- **Medium house:** 3.2 m by 3.6 m, with the gable toward the flag. Walls 1.6 m, ridge 4.4 m, horns 0.6 m more. The door is in the gable.
- **Small house:** 2.8 m by 3 m, with the gable toward the flag. Walls 1.5 m, ridge 3.8 m, horns 0.4 m more.
- **Walls:** upright split planks between round posts, `raw_plank_wall` at 1.9 m, mixed halfway toward Peat. The lowest 0.4 m is field stone, `rock_face_03` at 2.7 m.
- **Roof:** the headquarters has turf, `withered_grass` at 2 m mixed toward Moss, 0.3 m thick, with real grass tufts on top and a log along the lower edge. Houses have wooden shingles: overlapping rows of separate boards, 0.2 m wide, with `weathered_planks` at 2 m, grayed toward Slate. Roof edges stick out 0.3 m on the hall and 0.2 m on houses. Smoke leaves through a small raised hatch in the ridge, not a chimney.
- **Doors and windows:** a single heavy plank door, 1 m wide, with two iron bands (`rusty_metal_02` at 1 m) and a carved frame. Windows are few, 0.4 m square, high in the gables, with a plank shutter.
- **Carving:** flat knotwork cut into the gable boards, 0.3 m wide, Peat with Reed in the grooves. The horns end in a plain curl. Only the headquarters may have dragon heads, one pair.
- **Outdoor details:** fish drying on a timber rack; a grindstone in a frame; a stack of split birch under a turf cover.
- **Man:** wool tunic to mid-thigh in Slate, Peat trousers with cloth strips wound below the knee, a short Moss cape with the hood up, leather shoes. Beard, and braided hair when the hood is down. Never a horned helmet.
- **Woman:** long wool dress in Moss, with a Fog apron held by two round brooches, and a Slate shawl. One thick braid down the back.

### Japanese

**Silhouette:** a roof far wider than the walls, with corners that turn up, on a house lifted off the ground so light shows beneath.

- **Headquarters:** 6 m by 3.6 m. The floor is 0.7 m above the ground on posts set on stones. A veranda 0.8 m deep runs all the way around. The lower roof edge is 3.3 m high and sticks out 1.1 m. Above it stands a smaller upper floor, 3.2 m by 1.8 m, with its own roof and a ridge at 7.4 m. Both roofs curve upward, and their corners rise 0.5 m. Three broad steps lead to the door. The banner hangs from a tall pole beside them.
- **Medium house:** 3.4 m by 2.4 m. Floor 0.5 m up, one roof that sticks out 0.8 m, with edges at 2.9 m and the ridge at 5 m. Corners rise 0.35 m. A veranda 0.5 m deep on the front only.
- **Small house:** 2.6 m by 2.2 m. Floor 0.4 m up, roof sticks out 0.7 m, edges at 2.7 m, ridge at 4.2 m. Corners rise 0.25 m. One stone step.
- **Walls:** white plaster panels, `white_plaster_rough_01` at 2 m, between a visible frame of posts and beams 0.18 m thick. The timber is `japanese_cedar_planks` at 1.1 m, darkened to Peat. The panels sit 4 cm behind the frame, so it casts a line of shadow.
- **Roof:** the headquarters has gray tiles, `grey_roof_tiles_02` at 1.5 m, with half-round ribs built in code every 0.3 m from ridge to edge. Houses have thatch, `reed_roof_03` at 2.5 m, 0.35 m thick with a cleanly cut edge. The ridge is a heavy raised beam. Rafter ends show below the roof edge.
- **Doors and windows:** sliding doors, 1 m wide each, in a timber grid with pale paper. The paper glows softly at night, dimmer than an open window. Windows are low and wide, 1.2 m by 0.6 m, with upright wooden bars.
- **Outdoor details:** a stone water basin with a bamboo spout; firewood stacked neatly under the roof edge; wide flat baskets of drying radish and persimmon.
- **Man:** wrapped jacket to the hip in River, darkened by half, his left side over his right, tied with a Fog belt. Loose Peat trousers gathered below the knee, straw sandals, a wide cone-shaped straw hat in Reed.
- **Woman:** wrapped jacket in Clay, dulled by a third, her left side over her right, over a long Slate skirt with a wide Fog belt. Sleeves tied back for work. The same straw hat, or a Fog headcloth.

### Nubians

**Silhouette:** thick walls that lean inward and end in round vaults, with no roof edge.

The model is the building and dress of the Nile valley south of Egypt: vaults of mud brick built without a wooden frame, tapered walls, and painted house fronts. These are skilled, cared-for houses. They have the same size, order and wealth as those of the other three.

- **Headquarters:** 7.6 m by 5 m. Three vaults side by side, running from front to back. The middle one is 3 m wide and 6.4 m high. Those at the sides are 2.3 m wide and 4.6 m high. The middle front rises straight, as a tall gate 5.4 m high with leaning sides and a rounded molding on top, and the vault shows above it. The banner hangs beside the door.
- **Medium house:** 4.8 m by 3.2 m. Two vaults, one 2.7 m wide and 4.6 m high, the other 2.1 m wide and 3.4 m high. The door is in the taller one.
- **Small house:** 3.4 m by 3.2 m. One vault, 3.6 m high. A low mud bench runs along the front, 0.4 m high and 0.4 m deep.
- **Walls:** mud brick with smooth clay on top, `clay_plaster` at 2 m, mixed toward two parts Clay and one part Reed. Walls are 0.6 m thick and lean inward 5 degrees. Corners are round, with a radius of 0.25 m.
- **Roof:** the vault itself, in the same clay, a shade paler where the sun has dried it. Shallow curved lines every 0.3 m show the leaning rows of brick. Three clay vent pipes stand along the top. No tiles and no thatch.
- **Doors and windows:** door 1 m wide, set 0.4 m deep, under a flat beam of `weathered_planks` at 2 m. A painted frame 0.3 m wide surrounds it. Windows are small groups of triangular holes, each 0.2 m, high in the wall. They glow as a pattern at night.
- **Painted bands:** one band 0.5 m high at 2.3 m above the ground, and one 0.25 m high at the foot. Triangles, zigzags and steps in Fog, River and Soot on the clay. The paint is worn, hand-drawn and never quite even. Pale glazed bowls are set into the clay above the door.
- **Outdoor details:** large round water jars in a shaded stand; an awning of palm matting on four poles; flat trays of drying dates.
- **Man:** white linen tunic to below the knee, dyed to Fog, with a wide River sash and a folded shoulder cloth. Sandals, close-cut hair, and a plain Clay headband.
- **Woman:** long white linen dress, dyed to Fog, wrapped under a shoulder shawl, with a Clay sash and a wide collar of River beads. Sandals, and hair in many short fine braids.
- **Dignity:** faces, bodies and poses are made with the same care and proportions as for every other people. Upright working poses. No bare chests, bones, masks, spears for show, torn clothes or exaggerated features.

### Settlers of every people

- All settlers use the same body sizes, 1.7 m to 1.85 m, and the same movements. Only clothes, hair and skin change.
- Skin varies naturally within each people. Nubians have deep brown skin, from Peat to Peat mixed halfway with Clay.
- Cloth uses `rough_linen` at 0.3 m. The photo is blue, so it is always dyed to the color named above. No clothes use Wick, Ember, Tallow or a player color.
- From far away each people has one mark: Roman bare knees and short tunic, Viking hood, Japanese wide hat, Nubian white clothes with a colored sash.
- Tools and carried goods look the same for all peoples, so goods are learned only once.

## The old beacon

There is one kind of beacon in the whole world, older than all four peoples. Nobody remembers who built it. It is 18 m tall, and nothing else has its shape: three leaning legs, a glass cage and a pointed iron hat.

- **Legs:** three round timbers, `bark_brown_02` at 1 m, 0.6 m thick, standing on boulders 3.5 m from the center and leaning in to 1.2 m at 13 m height. Two rings of cross timbers, at 4 m and 8.2 m. Iron bands at every joint, `rusty_metal_02` at 1 m.
- **Middle:** empty. Daylight shows between the legs. A ladder of short rungs follows one leg.
- **Cage:** a round plank floor at 13 m, 4.2 m across, eight iron bars and eight glass panes, 3 m high. In the center stands an open iron fire basket filled with wood.
- **Hat:** an iron cone from 16 m to 18 m, wider than the cage, with a curved edge.
- **Age:** one leg has sunk a little, so the tower leans about 2 degrees. Moss on the north side, and one or two broken panes.
- **Dark:** the glass is dusty and gray, the basket cold, birds sit on the hat. No smoke and no glow.
- **Lit:** a Wick flame with a Tallow core, Ember sparks and thin pale smoke. Real light falls on the legs and on the ground within about 40 m. The land itself does not change color.

It carries no banner. It belongs to nobody, even inside a border.

## Interface materials

The interface is made of things from a harbor office: glazed tile and waxed cloth. No carved wood, stone frames or parchment. It looks the same for all four peoples.

| Material         | Used for                      | Look                                           |
| ---------------- | ----------------------------- | ---------------------------------------------- |
| **Glazed tile**  | Panels, build menu            | Glaze color, 6 px corners, one bright top edge |
| **Lit tile**     | The one main action           | Wick with Soot text                            |
| **Quiet tile**   | Other actions                 | River with Tallow text                         |
| **Waxcloth tag** | Goods, counts, building names | Fog with Soot text and one cut corner          |

- Panels sit at the screen edges. The middle belongs to the land.
- No drop shadows and no blur. A pressed tile moves down 2 px.
- Keyboard focus is a 3 px Tallow outline with a 3 px gap.
- Touch targets are at least 44 px.
- Icons are solid shapes with one cut-out, drawn on a 24 px grid.
- Color never carries meaning alone. Warnings also have an icon and words.

## Motion

- Goods and settlers are the main movement. The interface stays still.
- One special moment: lighting an old beacon. The flame climbs, and its light reaches outward over 1.2 seconds. Nothing else gets an effect that large.
- With reduced motion, light changes at once and the camera jumps instead of flying.

## The two themed pages

### Landing page

You drift down a river valley. Scrolling moves the boat from glacier to sea and from dawn to night, and each old beacon you pass lights up. Homes of the four peoples stand along the banks, one people after another. The game's name is on the first screen, with "Create account" and "Log in" always within reach.

### Your coast

The logged-in page is a living coast at dusk, seen from the sea. It shows what you have done as things in a place. There are no charts and no rows of statistic cards.

**Four routes.** From a shared harbor in the middle, four chains of old beacons follow the shore. Each has its own land and one house of its people at the start:

- **The Long Way Home**, Roman, 10 beacons: a wooded coast with sandy bays, ending at a high cape.
- **The Winter Fleet**, Viking, 12 beacons: a snowy fjord, then small islands, ending on a green shore.
- **The Broken Signal**, Japanese, 12 beacons: steep mountains above the sea, with terraces and cedar.
- **The River That Stopped**, Nubian, 12 beacons: a river mouth with a green strip through desert, up to a lake.

**Beacons.** A won chapter is a lit beacon with a few inhabited houses below it. The next chapter is a dark beacon with a boat waiting at its foot. Later ones are dark shapes in the mist. Each beacon that can be opened has a waxcloth tag with its number and name, and its state in words: "Won" or "Next".

**The harbor.** Four things can be opened: a chronicle book on a stand for results, a storehouse for goods made, a hall for soldiers, and a row of banners for matches. Each has a tag with its name.

**Actions.** "Continue" is the one lit tile, at the bottom center. "Restart", "Random Map" and "Account" are quiet tiles beside it. On a narrow screen the tiles stack, and one route is shown at a time, with four named buttons to switch.

**States.**

- **New player:** all beacons are dark. A boat waits at the first beacon of each route. The lit tile says "Start" instead of "Continue", and "Restart" is hidden. Only the harbor windows glow.
- **Loading:** a still picture of the coast on Deepwater. The tiles work at once.
- **3D cannot start:** the still picture stays, with a plain list of the four routes and all actions.
- **Progress cannot load:** no beacon is shown as dark or lit. A tag says "Your progress could not be loaded. Try again." with a "Try again" button.

**Keyboard and screen reader.** The order is the main actions, the four routes, each route's beacons from first to last, then the harbor. A beacon is read as, for example, "Chapter 3, Iron in the Hill, won". Every action also works in the plain list.

## Words

- Short, plain and calm. "The mill is out of grain", not "Production halted".
- Every warning says what is wrong and what to do about it.
- No fake old-fashioned speech.

## Do not

- Use warm light or warm interface colors as decoration.
- Copy or trace shapes, layouts, icons or maps from another game.
- Let a surface look smooth, evenly colored or like plastic.
- Use carved frames, scrolls, gems, gold trim or lens flares in the interface.
- Give a people a second silhouette rule, or different rules of play.
- Turn a people into a joke or a costume.

## View the sample

```bash
php -S 127.0.0.1:8012 -t docs
```

Then open http://127.0.0.1:8012/art-direction-sample.html. It loads fonts, three.js, scans and skies from the internet. The game itself will serve its own copies.
