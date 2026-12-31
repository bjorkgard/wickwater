// A match with everything of its own: database, web server and Reverb. The online
// proof and docs/capture.mjs use it.
import { execFileSync } from 'node:child_process';

export const port = 8016;
export const reverbPort = 8017;
export const url = `http://127.0.0.1:${port}`;

export const env = {
    APP_URL: url,
    BROADCAST_CONNECTION: 'reverb',
    CACHE_STORE: 'database',
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: `${import.meta.dirname}/../../database/online.sqlite`,
    DB_URL: '',
    LOG_CHANNEL: 'stderr',
    MAIL_MAILER: 'array',
    QUEUE_CONNECTION: 'sync',
    REVERB_APP_ID: 'online',
    REVERB_APP_KEY: 'online',
    REVERB_APP_SECRET: 'online',
    REVERB_HOST: '127.0.0.1',
    REVERB_PORT: String(reverbPort),
    REVERB_SCALING_ENABLED: 'false',
    REVERB_SCHEME: 'http',
    REVERB_SERVER_HOST: '127.0.0.1',
    REVERB_SERVER_PORT: String(reverbPort),
    SESSION_DRIVER: 'database',
};

/** A new database with the two accounts. */
export const prepare = [
    'rm -f database/online.sqlite',
    'touch database/online.sqlite',
    'php artisan migrate --force --database=sqlite',
    'php artisan db:seed --force --class=OnlineProofSeeder',
].join(' && ');

export const EMAILS = ['first@example.com', 'second@example.com'];

/**
 * Makes a match and returns its number.
 *
 * @param {number} seed
 */
export function startMatch(seed) {
    const address = execFileSync(
        'php',
        ['artisan', 'match:start', ...EMAILS, `--seed=${seed}`],
        { env: { ...process.env, ...env }, encoding: 'utf8' },
    );

    return Number(address.trim().split('/').at(-1));
}

/**
 * Logs in the account of this player and opens the match.
 *
 * @param {import('@playwright/test').Page} page
 * @param {number} match
 * @param {number} player
 */
export async function openMatch(page, match, player) {
    // The start of a session leads back to the page that was asked for.
    await page.goto(`${url}/match/${match}`);
    await page.getByLabel('Email address').fill(EMAILS[player]);
    await page.getByLabel('Password', { exact: true }).fill('password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL(`${url}/match/${match}`);
    await page.locator('canvas').waitFor({ timeout: 120_000 });
    await page
        .getByText('Opening the valley')
        .waitFor({ state: 'hidden', timeout: 120_000 });
}

/**
 * Moves the view with the arrow keys by so many meters on the map, as near as
 * they get: a key moves it about 2 m. It must look as it did at first.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{ east: number, south: number }} way
 */
export async function moveView(page, { east, south }) {
    const canvas = page.locator('canvas');
    const { height } = await canvas.boundingBox();
    // The eye is 75 m away and sees 34 degrees. A key moves the view 30 pixels.
    const metersPerKey =
        (30 * 2 * 75 * Math.tan((17 * Math.PI) / 180)) / height;
    // It stands 49 m east and 73 m south of what it looks at.
    const far = Math.hypot(49, 73);
    const ahead = (-49 * east - 73 * south) / far / metersPerKey;
    const aside = (73 * east - 49 * south) / far / metersPerKey;
    await canvas.focus();

    for (const [keys, more, less] of [
        [Math.round(ahead), 'ArrowUp', 'ArrowDown'],
        [Math.round(aside), 'ArrowRight', 'ArrowLeft'],
    ]) {
        for (let i = 0; i < Math.abs(keys); i++) {
            await page.keyboard.press(keys > 0 ? more : less);
        }
    }

    // The next frame moves the eye.
    await page.waitForTimeout(100);
}
