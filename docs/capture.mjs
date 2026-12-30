// Retakes the README images: `node docs/capture.mjs` from the repository root.
// Needs PHP, Playwright's Chromium, a real GPU, a fresh `npm run build` and the internet (fonts,
// three.js, scans).
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// site: 0 Rimefolk, 1 Reedkin, 2 Terrace Clans, 3 Saltwake. ui: keep the title and panels.
// lit: set the beacon first; it stays that way, so these shots come last.
const SHOTS = [
    { file: 'valley-dusk', site: 2, hour: 'Dusk', ui: true },
    { file: 'rimefolk-dawn', site: 0, hour: 'Dawn' },
    { file: 'reedkin-day', site: 1, hour: 'Day' },
    { file: 'terrace-clans-dusk', site: 2, hour: 'Dusk' },
    { file: 'saltwake-night', site: 3, hour: 'Night' },
    { file: 'beacon-lit', site: 0, hour: 'Night', lit: true },
    { file: 'beacon-dark', site: 0, hour: 'Night', lit: false },
];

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
    await serve(8013, 'docs');
    await serve(
        8014,
        'public',
        '../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php',
    );

    browser = await chromium.launch({
        channel: 'chromium',
        args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
    });
    const page = await browser.newPage({
        viewport: { width: 1600, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // The page only warns when a scan fails to load, and renders without it.
    page.on('console', (message) => {
        if (message.text().startsWith('no scan')) {
            errors.push(message.text());
        }
    });

    await page.goto(URL);
    await page.waitForFunction(
        () => !document.getElementById('loading'),
        null,
        { timeout: 120_000 },
    );
    // The last quality step: stops the page from lowering its own quality.
    await page.evaluate(() => (window.world.stats.step = 4));

    const images = [];

    for (const { file, site, hour, lit, ui } of SHOTS) {
        await page.evaluate(
            async ({ site, hour, lit, ui }) => {
                for (const el of document.querySelectorAll(
                    '.title, .panel, .controls',
                )) {
                    el.style.visibility = ui ? '' : 'hidden';
                }

                window.world.go(site, true);
                await window.world.setHour(hour);

                if (lit !== undefined && window.world.SITES[site].lit !== lit) {
                    window.world.toggle(site);
                }
            },
            { site, hour, lit, ui },
        );
        // Long enough for the 1.2 s beacon fade and for shadows to redraw.
        await page.waitForTimeout(5000);
        images.push([
            `${OUT}/${file}.jpg`,
            await page.screenshot({ type: 'jpeg', quality: 85 }),
        ]);
    }

    // The game itself, as it opens. The buttons under it are left out.
    await page.goto(GAME);
    await page.locator('canvas').waitFor({ timeout: 120_000 });
    await page
        .getByText('Opening the valley')
        .waitFor({ state: 'hidden', timeout: 120_000 });

    if (await page.getByRole('alert').count()) {
        throw new Error(await page.getByRole('alert').innerText());
    }

    await page.waitForTimeout(5000);
    images.push([
        `${OUT}/game-valley.jpg`,
        await page.locator('canvas').screenshot({ type: 'jpeg', quality: 85 }),
    ]);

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
