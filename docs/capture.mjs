// Retakes the README images: `node docs/capture.mjs` from the repository root takes all of them,
// `node docs/capture.mjs romans settlers` only those two.
// Needs PHP, Playwright's Chromium, a real GPU and the internet (fonts, three.js, scans).
// The game shots also need a fresh `npm run build`.
import { execSync, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import {
    env as onlineEnv,
    moveView,
    openMatch,
    port as onlinePort,
    prepare,
    startMatch,
} from '../tests/e2e/online.mjs';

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
// Two players in one match, each in a browser of their own.
const ONLINE = 'game-online';
const ALL = [...[...SHOTS, ...GAME_SHOTS].map((shot) => shot.file), ONLINE];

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

const ROUTER =
    '../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php';

const servers = [];
let browser;

/** Waits for our own program to say it started, so a busy port fails here. */
function start(args, says, cwd, env) {
    const server = spawn('php', args, {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ...env },
    });
    servers.push(server);

    return new Promise((resolve, reject) => {
        let log = '';
        const listen = (data) => {
            log += data;

            if (log.includes(says)) {
                resolve(server);
            }
        };
        server.on('error', reject);
        server.on('exit', () =>
            reject(new Error(`php ${args.join(' ')} stopped: ${log}`)),
        );
        server.stdout.on('data', listen);
        server.stderr.on('data', listen);
    });
}

/** The game page needs no database for a visitor. */
function serve(
    port,
    folder,
    router = [],
    env = { SESSION_DRIVER: 'array', CACHE_STORE: 'array' },
) {
    return start(
        ['-S', `127.0.0.1:${port}`, ...router],
        'started',
        folder,
        env,
    );
}

/** What each player builds: from which own flag, counted from the north, and how. */
const ONLINE_ROADS = [
    [
        [1, 'South-west', 'South-east', 'South-west', 'South-east'],
        [2, 'West', 'West', 'South-west'],
    ],
    [
        [1, 'North-east', 'North-east', 'North-west'],
        [1, 'East', 'East', 'North-east'],
    ],
];

/** Meters from the flag of each headquarters to the place that both look at. */
const TO_THE_SAME_PLACE = [
    { east: -4, south: 22 },
    { east: -2, south: -30 },
];

/** Both build towards each other, and look at the same land at the same tick. */
async function takeOnline(watch) {
    execSync(prepare, { env: { ...process.env, ...onlineEnv } });
    await serve(onlinePort, 'public', [ROUTER], onlineEnv);
    await start(['artisan', 'reverb:start'], 'Starting server', '.', {
        ...onlineEnv,
        CACHE_STORE: 'array',
    });
    const match = startMatch(1);
    const pages = [];

    for (const player of [0, 1]) {
        const context = await browser.newContext({
            viewport: { width: 796, height: 900 },
            // The view stops at once, so the arrow keys are exact.
            reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        watch(page);
        await openMatch(page, match, player);
        pages.push(page);
    }

    const clock = spawn('php', ['artisan', 'match:run', String(match)], {
        env: { ...process.env, ...onlineEnv },
        stdio: 'ignore',
    });
    servers.push(clock);

    for (const [player, page] of pages.entries()) {
        const press = (name) =>
            page.getByRole('button', { name, exact: true }).press('Enter');
        const flag = (i, count) =>
            page.getByRole('button', {
                name: `Build a road from flag ${i} of ${count}`,
            });

        for (const [i, [from, ...steps]] of ONLINE_ROADS[player].entries()) {
            await flag(from, i + 1).press('Enter');

            for (const step of steps) {
                await press(step);
            }

            await press('Build');
            // The new flag is picked when the turn with it has come.
            await flag(1, i + 2).waitFor({ state: 'attached' });
            await page.waitForTimeout(1000);

            for (let sent = 0; sent < 4; sent++) {
                await press('Send here');
            }
        }

        // The headquarters of the first player is north of all else, the other south.
        await flag(player === 0 ? 1 : 3, 3).focus();
        await page.waitForTimeout(500);
        await moveView(page, TO_THE_SAME_PLACE[player]);
        await page.locator('canvas').blur();
        await page.mouse.move(398, 895);
    }

    // Until carriers walk with goods on both sides. Then the clock stops.
    await pages[0].waitForTimeout(15_000);
    clock.kill();
    await pages[0].waitForTimeout(5000);
    const ticks = await Promise.all(
        pages.map((page) => page.getByTestId('tick').innerText()),
    );

    if (ticks[0] !== ticks[1]) {
        throw new Error(`The pages stand at ticks ${ticks.join(' and ')}`);
    }

    const sides = [];

    for (const page of pages) {
        // The clock has stopped, so both say that they wait.
        const image = await page
            .locator('canvas')
            .screenshot({ style: '[role=status] { visibility: hidden }' });
        sides.push(
            `<img src="data:image/png;base64,${image.toString('base64')}">`,
        );
    }

    const both = await browser.newPage({
        viewport: { width: 1600, height: 900 },
    });
    await both.setContent(
        `<body style="margin:0"><div style="display:flex;gap:8px;background:#fff">${sides.join('')}</div>`,
    );

    return both.locator('div').screenshot({ type: 'jpeg', quality: 85 });
}

try {
    browser = await chromium.launch({
        channel: 'chromium',
        args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
    });
    const errors = [];
    const watch = (page) => {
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
    };
    const page = await browser.newPage({
        viewport: { width: 1600, height: 900 },
    });
    watch(page);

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
        await serve(8014, 'public', [ROUTER]);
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

    if (wanted(ONLINE)) {
        images.push([`${OUT}/${ONLINE}.jpg`, await takeOnline(watch)]);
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
