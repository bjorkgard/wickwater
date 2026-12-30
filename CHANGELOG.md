# Changelog

All notable changes to Wickwater, newest first. The version numbers follow the milestones in `TODO.md`.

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
- A clear message when the browser cannot show the valley, with a way to try again.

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
