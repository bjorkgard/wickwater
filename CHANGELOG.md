# Changelog

All notable changes to Wickwater, newest first. The version numbers follow the milestones in `TODO.md`.

## [0.3.0] - 2026-12-31

Roads and carriers: build roads from a Roman headquarters, send goods along them, and share one map online.

### Added

- Art direction and samples for the four peoples.
- Nine kinds of ground, shown on a sample map at `/world?map=grounds`.
- Flags and roads, with a preview before you build and a reason when something cannot be built.
- A Roman headquarters with starting goods, settlers, donkeys and soldiers.
- Carriers who bring goods from flag to flag. Goods go round busy roads and find another way when a road is removed.
- Donkeys as second carriers on busy roads.
- Settlers and donkeys who walk, carry and wait with moving bodies.
- A first online match for two accounts, started with `match:start` and `match:run`. Two browsers stayed exactly equal for 30 minutes.

### Changed

- The browser gets the address and key of Reverb from Laravel. The `VITE_REVERB_*` settings do nothing any more.
- The checks on GitHub may take 30 minutes instead of 15.

### Known limits

- Clothes have plain colors, without a scanned cloth.
- A donkey can jump when its road is removed just as it reaches a flag, and it looks stretched while it turns.
- Online play has no lobby, limits per player or repair after a difference. It was tested with two browsers on one computer.
- An order that the server answers after more than 5 seconds is shown as not sent, though it may have arrived.
- Only tested in Chromium, with simulated touch.

## [0.2.0] - 2026-12-30

A world on screen: a 3D river valley that you can explore at `/world`, without logging in.

### Added

- A valley drawn from scanned ground, with hills, shorelines and a river whose flow you can see.
- Trees, rocks, reeds and grass that bend in the wind.
- A camera for mouse, trackpad and touch: pan, zoom and rotate, with limits at the edges of the map.
- Picking: a ring follows the pointer, and a click marks a spot on the map.
- Three map sizes: medium, large and huge.
- A simulation engine that gives the same result every time for the same seed and commands. It runs in the background, so the page stays responsive.
- Lower picture quality in steps when the game runs too slowly.
- A clear message when the browser cannot show the valley.

### Known limits

- The picture is drawn at 80 percent resolution, so the huge map stays at 60 frames per second on a wide screen. The ground and thin blades look slightly softer for it.
- Trackpad and touch have only been tested with simulated input.

## [0.1.0] - 2026-12-29

Foundation. This version was never tagged.

### Added

- Laravel with React, accounts and login.
- MySQL, Redis, and realtime events through Reverb and Echo.
- One command that runs every check, also on GitHub for every change.
- The name Wickwater and the approved art direction.
