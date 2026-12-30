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
// flag: close to a flag placed in the middle.
// road: a built road between two flags, and a planned one that goes on from there.
const GAME_SHOTS = [
    { file: 'game-valley', query: '' },
    { file: 'game-grounds', query: '?map=grounds', far: true },
    { file: 'game-flag', query: '', flag: true },
    { file: 'game-road', query: '', road: true },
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

    // The game itself, as it opens. The buttons under it are left out.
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
        flag = false,
        road = false,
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

        if (flag) {
            const place = page.getByRole('button', { name: 'Place flag' });
            await page.locator('canvas').focus();
            await page.keyboard.press('Enter');
            await page.waitForTimeout(1000);

            // Moves the view until a flag may stand in the middle.
            for (let i = 0; i < 20 && !(await place.isVisible()); i++) {
                await page.keyboard.down('ArrowLeft');
                await page.waitForTimeout(400);
                await page.keyboard.up('ArrowLeft');
                await page.waitForTimeout(500);
                await page.keyboard.press('Enter');
                await page.waitForTimeout(1000);
            }

            await place.click();
            await page.mouse.move(800, 415);

            for (let turn = 0; turn < 12; turn++) {
                await page.mouse.wheel(0, -400);
                await page.waitForTimeout(100);
            }

            await page.mouse.move(800, 895);
        }

        if (road) {
            // Every wait lets the camera stop, so the clicks hit the same places.
            const press = async (name) => {
                await page.getByRole('button', { name, exact: true }).click();
                await page.waitForTimeout(700);
            };
            await page.locator('canvas').focus();

            for (const [key, times] of [
                ['ArrowLeft', 12],
                ['ArrowDown', 3],
            ]) {
                for (let i = 0; i < times; i++) {
                    await page.keyboard.press(key);
                }

                await page.waitForTimeout(700);
            }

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
