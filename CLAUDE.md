# Wickwater

`TODO.md` is the build plan and the source of truth for progress. Follow "How to use this file" there.

## Keep the README in step

In the same commit as a ticked task in `TODO.md`:

- Update that milestone's count in the `README.md` roadmap, and tick it when all its tasks are done.
- If the task changes what a player can see, add or retake images with `node docs/capture.mjs`
  (add the shot to its list) and move the feature to "What works today".
- Replace art direction sample images with real game images as soon as the game can show the same thing.

Check: `php artisan test tests/Unit/RoadmapTest.php`
