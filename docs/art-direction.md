# Wickwater art direction

Status: **approved 2026-12-29**

> **Partly replaced on 2026-12-30.** These parts no longer apply: lamp oil, the four tribes and their building shapes, beacons that hold the border, and the river as the "Your valley" page. The game now follows [game-design.md](game-design.md), and the logged-in page becomes a coast. Task 0.3.1 in [TODO.md](../TODO.md) rewrites this file for your approval. The realistic look stays.

See it move: open `art-direction-sample.html` through a local server (command at the end).

## The one idea

**Warm means kept.** The valley is cold: slate, river green, fog. The only warm things in it are fed by lamp oil. When a beacon is lit, the land around it warms. When the oil runs out, the warmth drains away.

The same rule runs the interface. A warm control is the thing to press. Everything else stays cool. If a screen has warm color in more than about a tenth of its area, something is wrong.

This rule outranks every other rule here.

## Realism

The whole game looks like a photograph of a real valley, seen from a hill. This covers the game view, the landing page and the logged-in pages. The interface keeps its own flat materials, so it always reads against the picture.

- **Real size.** One unit is one meter. A settler is 1.8 m, a door 2 m, a beacon 18 m.
- **Real surfaces.** Ground, stone, slate, thatch, clay and timber use photographed scans, laid on in meters so nothing stretches. A scan whose hue is wrong keeps its detail and takes our color.
- **Real light.** One sky photograph per hour gives the background, the soft light and the reflections. One sun or moon casts the shadows, from the same direction as in the photograph.
- **Nothing is straight or new.** Walls lean, ridges sag, planks differ. Grass, stones, logs and sacks break up every empty area.
- **Dull colors.** Surfaces stay muted, so lamplight is the strongest color in any picture.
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

These colors are exact in the interface. In the valley they are targets for what the scans should look like in daylight.

### Cool: the valley

| Name      | Hex       | Use                                |
| --------- | --------- | ---------------------------------- |
| Deepwater | `#0E2A33` | Page background, deep river, night |
| Glaze     | `#17424B` | Panels                             |
| River     | `#2B6F77` | Water, quiet buttons               |
| Shallows  | `#7DB8AE` | Panel edges, shoreline, icons      |
| Slate     | `#4A5D6B` | Rock, unlit land tint              |
| Fog       | `#C9D6D3` | Secondary text, haze, snow shadow  |

### Ground

| Name | Hex       | Use                           |
| ---- | --------- | ----------------------------- |
| Moss | `#5E7444` | Grass                         |
| Reed | `#B3A45A` | Marsh, grain, thatch          |
| Clay | `#9A5B43` | Worked earth, terrace walls   |
| Peat | `#3A2E2A` | Timber, roads, bare soil      |
| Soot | `#1B1614` | Text on warm colors, outlines |

### Warm: only what oil or the player keeps alive

| Name   | Hex       | Use                                        |
| ------ | --------- | ------------------------------------------ |
| Wick   | `#FFC34D` | Flames, lit windows, the main action       |
| Ember  | `#F0803C` | Oil running low, danger, irreversible acts |
| Tallow | `#FFF0CF` | Main text on dark, flame core              |

### Players

| Player  | Hex       | Banner pattern |
| ------- | --------- | -------------- |
| Woad    | `#4C8DF0` | Plain          |
| Madder  | `#D6405B` | Diagonal band  |
| Bone    | `#F1EFE6` | Two bars       |
| Heather | `#B57BE0` | Center dot     |

Player colors sit too close to grass in brightness (1.2 to 1.7 to 1, except Bone). They are never used alone: every border post and banner has a Soot outline, a Bone edge and its pattern. Tribe and player are separate. A tribe is recognized by shape, a player by banner.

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
- Grenze is for names only: the game, places, tribes, buildings, levels. Never for sentences or buttons.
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
- Lit territory is warmer and more saturated. Unlit land is mixed about a third toward Slate.
- A beacon with little oil turns from Wick to Ember and gutters. A dark one leaves a thin smoke line.
- Fog hides unexplored land as low river mist, never as solid black.

## Building shapes

Real buildings at real size, made from scanned stone, slate, reed, clay, lime and canvas. Each tribe has one silhouette rule that must read when a building is 40 pixels tall and entirely black.

| Tribe         | Silhouette rule          | Body                             | Roof                                   |
| ------------- | ------------------------ | -------------------------------- | -------------------------------------- |
| Rimefolk      | **Prow**: leans forward  | Thick sloped stone, tiny windows | Steep slate ridge that juts like a bow |
| Reedkin       | **Hull**: round, raised  | Woven walls on stilts            | Upturned boat in reed thatch           |
| Terrace Clans | **Steps**: flat, stacked | Clay blocks, each set back       | Planted roofs, outside stairs          |
| Saltwake      | **Sail**: tall, thin     | Pale tapering tower              | Canvas fin that turns with the wind    |

- Bigger buildings repeat the rule. They do not just scale up.
- Work shows outside: logs, sacks, nets and jars pile up where goods wait.
- Doors face the road and are always the same height, so size is easy to judge.
- Windows glow only inside lit territory.

**The beacon is shared by all tribes,** because all of them inherited it: three leaning legs, a glass cage, a round oil keg hung below. It is the tallest thing in any settlement and the only object with this shape.

## Interface materials

The interface is made of things from a lamp-keeper's boat. No carved wood, stone frames or parchment.

| Material         | Used for                      | Look                                                |
| ---------------- | ----------------------------- | --------------------------------------------------- |
| **Glazed tile**  | Panels, build menu            | Glaze color, 6 px corners, one bright top edge      |
| **Lit tile**     | The one main action           | Wick with Soot text                                 |
| **Quiet tile**   | Other actions                 | River with Tallow text                              |
| **Waxcloth tag** | Goods, counts, building names | Fog with Soot text and one cut corner               |
| **Oil glass**    | Any amount that runs out      | A tube that empties, always with a number beside it |

- Panels sit at the screen edges. The middle belongs to the valley.
- No drop shadows and no blur. A pressed tile moves down 2 px.
- Keyboard focus is a 3 px Tallow outline with a 3 px gap.
- Touch targets are at least 44 px.
- Icons are solid shapes with one cut-out, drawn on a 24 px grid.
- Color never carries meaning alone. Warnings also have an icon and words.

## Motion

- Goods and settlers are the main movement. The interface stays still.
- One special moment: lighting a beacon. Warmth spreads outward over 1.2 seconds. Nothing else gets an effect that large.
- With reduced motion, light changes at once and the camera jumps instead of flying.

## The two themed pages

**Landing page.** You drift down the river. Scrolling moves the boat from glacier to sea and from dawn to night, and each beacon you pass lights up. The game's name is on the first screen, with Create account and Log in always within reach.

**Your valley.** The same river, but yours. Won levels are lit and lived in. The next level is a dark beacon with a waiting boat. Your chronicle, storehouse and warden hall are buildings you open. There are no charts and no rows of statistic cards.

## Words

- Short, plain and calm. "The press is out of seed", not "Production halted".
- Every warning says what is wrong and what to do about it.
- No fake old-fashioned speech.

## Do not

- Use warm colors as decoration.
- Copy or trace shapes, layouts, icons or maps from another game.
- Let a surface look smooth, evenly colored or like plastic.
- Use carved frames, scrolls, gems, gold trim or lens flares.
- Give a tribe a second silhouette rule.

## View the sample

```bash
php -S 127.0.0.1:8012 -t docs
```

Then open http://127.0.0.1:8012/art-direction-sample.html. It loads fonts, three.js, scans and skies from the internet. The game itself will serve its own copies.
