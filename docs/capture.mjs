// Retakes the README images: `node docs/capture.mjs` from the repository root takes all of them,
// `node docs/capture.mjs romans settlers` only those two.
// Needs PHP, Playwright's Chromium, a real GPU and the internet (fonts, three.js, scans).
// The game shots also need a fresh `npm run build`.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// view: the name of a place button on the sample page. lit: the old beacon burns.
const SHOTS = [
    { file: 'romans', view: 'Romans', hour: 'Day' },
    { file: 'vikings', view: 'Vikings', hour: 'Dawn' },
    { file: 'japanese', view: 'Japanese', hour: 'Dusk' },
    { file: 'nubians', view: 'Nubians', hour: 'Day' },
    { file: 'old-beacon', view: 'Old beacon', hour: 'Night', lit: true },
    { file: 'settlers', view: 'Settlers', hour: 'Day' },
];
// query: what follows /world. far: from high up and far away, looking north.
// headquarters: close to its front.
// road: a built road between two flags, and a planned one that goes on from there.
// carriers: two of them bring goods from the headquarters along two roads.
// wide: from farther away, so the valley around them is seen too.
// busy: a road with so many goods that a donkey helps, beside one like all others.
const GAME_SHOTS = [
    { file: 'game-valley', query: '', carriers: true, wide: true },
    { file: 'game-grounds', query: '?map=grounds', far: true },
    { file: 'game-road', query: '', road: true },
    { file: 'game-headquarters', query: '', headquarters: true },
    { file: 'game-carriers', query: '', carriers: true },
    { file: 'game-busy-road', query: '', busy: true },
];
const ALL = [...SHOTS, ...GAME_SHOTS].map((shot) => shot.file);

const named = process.argv.slice(2);
const unknown = named.filter((name) => !ALL.includes(name));

if (unknown.length) {
    throw new Error(
        `No shot named ${unknown.join(', ')}. Choose from: ${ALL.join(', ')}`,
    );
}

const wanted = (name) => !named.length || named.includes(name);
const shots = SHOTS.filter((shot) => wanted(shot.file));
const gameShots = GAME_SHOTS.filter((shot) => wanted(shot.file));

const URL = 'http://127.0.0.1:8013/art-direction-sample.html';
const GAME = 'http://127.0.0.1:8014/world';
const OUT = 'docs/images';

const servers = [];
let browser;

/** Waits for our own server to say it started, so a busy port fails here. */
function serve(port, folder, ...router) {
    const server = spawn('php', ['-S', `127.0.0.1:${port}`, ...router], {
        cwd: folder,
        stdio: ['ignore', 'ignore', 'pipe'],
        // The game page needs no database for a visitor.
        env: { ...process.env, SESSION_DRIVER: 'array', CACHE_STORE: 'array' },
    });
    servers.push(server);

    return new Promise((resolve, reject) => {
        let log = '';
        server.on('error', reject);
        server.on('exit', () => reject(new Error(`php -S stopped: ${log}`)));
        server.stderr.on('data', (data) => {
            log += data;

            if (log.includes('started')) {
                resolve();
            }
        });
    });
}

try {
    browser = await chromium.launch({
        channel: 'chromium',
        args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({
        viewport: { width: 1600, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // The page only warns when a scan fails to load, and shows a message when the 3D view cannot start.
    page.on('console', (message) => {
        if (
            message.text().startsWith('no scan') ||
            (message.type() === 'error' &&
                !message.text().startsWith('Failed to load resource'))
        ) {
            errors.push(message.text());
        }
    });

    const images = [];

    if (shots.length) {
        await serve(8013, 'docs');
        await page.goto(URL, { timeout: 120_000 });
        await page.waitForFunction(
            () => !document.getElementById('loading'),
            null,
            { timeout: 120_000 },
        );

        if (errors.length) {
            throw new Error(`Page errors: ${errors.join('; ')}`);
        }

        await page.evaluate(() => {
            // The last quality step: stops the page from lowering its own quality.
            window.world.stats.step = 4;

            for (const el of document.querySelectorAll(
                '.title, .panel, .controls',
            )) {
                el.style.visibility = 'hidden';
            }
        });
    }

    for (const { file, view, hour, lit = false } of shots) {
        await page.evaluate(
            async ({ view, hour, lit }) => {
                const { world } = window;
                world.go(
                    world.VIEWS.findIndex((v) => v.name === view),
                    true,
                );
                await world.setHour(hour);

                if (world.lit !== lit) {
                    world.toggle();
                }
            },
            { view, hour, lit },
        );
        // Long enough for the 1.2 s of lighting the beacon and for shadows to redraw.
        await page.waitForTimeout(5000);
        images.push([
            `${OUT}/${file}.jpg`,
            await page.screenshot({ type: 'jpeg', quality: 85 }),
        ]);
    }

    // The game itself. The buttons under it are left out.
    if (gameShots.length) {
        await serve(
            8014,
            'public',
            '../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php',
        );
    }

    for (const {
        file,
        query,
        far = false,
        road = false,
        headquarters = false,
        carriers = false,
        wide = false,
        busy = false,
    } of gameShots) {
        await page.goto(GAME + query);
        await page.locator('canvas').waitFor({ timeout: 120_000 });
        await page
            .getByText('Opening the valley')
            .waitFor({ state: 'hidden', timeout: 120_000 });

        if (await page.getByRole('alert').count()) {
            throw new Error(await page.getByRole('alert').innerText());
        }

        if (far) {
            await page.mouse.move(800, 400);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(688, 448, { steps: 8 });
            await page.mouse.up({ button: 'right' });

            for (let turn = 0; turn < 12; turn++) {
                await page.mouse.wheel(0, 400);
                await page.waitForTimeout(100);
            }

            // Off the picture, so no ring is drawn under the pointer.
            await page.mouse.move(800, 895);
        }

        if (headquarters) {
            await page.mouse.move(800, 400);

            for (let turn = 0; turn < 5; turn++) {
                await page.mouse.wheel(0, -400);
                await page.waitForTimeout(100);
            }

            // The view aims at the ground, so go on until the roof is seen too.
            await page.locator('canvas').focus();

            for (let i = 0; i < 11; i++) {
                await page.keyboard.press('ArrowUp');
            }

            // Without the line around a picture that has the focus.
            await page.locator('canvas').blur();

            await page.mouse.move(800, 895);
        }

        if (road) {
            // Every wait lets the camera stop, so the clicks hit the same places.
            const press = async (name) => {
                await page.getByRole('button', { name, exact: true }).click();
                await page.waitForTimeout(700);
            };
            // Away from the reeds, which would hide the road.
            await page.locator('canvas').focus();

            for (let i = 0; i < 10; i++) {
                await page.keyboard.press('ArrowLeft');
            }

            await page.waitForTimeout(700);
            await page.locator('canvas').blur();
            await page.mouse.move(800, 450);

            for (let turn = 0; turn < 3; turn++) {
                await page.mouse.wheel(0, -400);
                await page.waitForTimeout(100);
            }

            await page.waitForTimeout(700);
            await page.mouse.click(820, 560);
            await press('Place flag');
            await press('Build road');
            await page.mouse.click(380, 520);
            await press('Build road');
            await page.mouse.move(1150, 540);
            await page.getByText(/^Road of \d+ steps$/).waitFor();
            await page.mouse.move(800, 895);
        }

        if (carriers || busy) {
            const press = (name) =>
                page.getByRole('button', { name, exact: true }).click();
            const build = async (...steps) => {
                for (const step of steps) {
                    await press(step);
                }

                // Two clicks close together would count as a double click.
                await page.waitForTimeout(600);
                await press('Build');
                await page.waitForTimeout(600);
            };
            const southWest = 'South-west';
            const flag = (i, count) =>
                page.getByRole('button', {
                    name: `Build a road from flag ${i} of ${count}`,
                });
            await flag(1, 1).press('Enter');

            if (busy) {
                await build('West', southWest, 'West', southWest);
                await flag(1, 2).press('Enter');
                await build(...Array(4).fill(southWest), 'South-east');
            } else {
                await build(southWest, southWest, southWest);
                await press('Build road');
                await build('West', ...Array(7).fill(southWest));
            }

            // Until both carriers wait on their roads. Then all goods leave in one tick.
            await press('Top speed');
            await page.waitForTimeout(500);
            await press('Pause');
            await page.waitForTimeout(500);
            const goods = page.getByLabel('Goods to send');

            const kinds = ['logs', 'boards', 'stone', 'coal', 'beer'];

            for (const kind of busy
                ? Array(4).fill(kinds).flat()
                : [...kinds, 'beer']) {
                await goods.selectOption(
                    await goods
                        .locator('option', { hasText: kind })
                        .getAttribute('value'),
                );
                await press('Send here');
            }

            const sent = Number(await page.getByTestId('tick').innerText());
            await press('Normal speed');
            // By then both carry something, two goods lie at the flag between them, and
            // nobody hides anyone else, or is hidden by a flag.
            // On the busy road the carrier and his donkey have just taken their loads.
            await page.waitForFunction(
                (tick) =>
                    Number(
                        document.querySelector('[data-testid="tick"]')
                            .innerText,
                    ) >= tick,
                sent + (busy ? 735 : 540),
                { timeout: 120_000 },
            );
            await press('Pause');

            await flag(busy ? 1 : 2, 3).focus();
            await page.waitForTimeout(700);
            await page.mouse.move(800, 390);

            for (let turn = 0; turn < (wide ? 4 : 12); turn++) {
                await page.mouse.wheel(0, -400);
                await page.waitForTimeout(100);
            }

            // The view aims at the ground, so go on until the people are near.
            await page.locator('canvas').focus();

            for (let i = 0; !wide && i < 14; i++) {
                await page.keyboard.press('ArrowUp');
            }

            // Along the busy road, where both of them walk.
            for (let i = 0; busy && i < 13; i++) {
                await page.keyboard.press('ArrowLeft');
            }

            await page.locator('canvas').blur();
            await page.mouse.move(800, 895);
        }

        await page.waitForTimeout(5000);
        images.push([
            `${OUT}/${file}.jpg`,
            await page
                .locator('canvas')
                .screenshot({ type: 'jpeg', quality: 85 }),
        ]);
    }

    if (errors.length) {
        throw new Error(`Page errors: ${errors.join('; ')}`);
    }

    // Write only after every shot succeeded, so a failed run changes nothing.
    await mkdir(OUT, { recursive: true });

    for (const [path, image] of images) {
        await writeFile(path, image);
        console.log(path);
    }
} finally {
    try {
        await browser?.close();
    } finally {
        servers.forEach((server) => server.kill());
    }
}
