import { expect, test } from '@playwright/test';
import { REPLAY, REPLAY_HASH } from '../../resources/js/game/sim/replay';
import type { Reply, Request } from '../../resources/js/game/worker/runner';

// The engine must run without a picture.
test.use({ launchOptions: { args: ['--disable-3d-apis'] } });

const noPicture =
    'This browser cannot draw the valley. Turn on graphics acceleration or try another browser.';

test('without WebGL the visitor is told, and the engine still runs', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/world?size=large');
    await expect(page.getByText(noPicture)).toBeVisible();
    await expect(page.getByText('Large, 192 by 192')).toBeVisible();

    const tick = page.getByTestId('tick');
    await expect
        .poll(async () => Number(await tick.innerText()))
        .toBeGreaterThan(3);

    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Read fingerprint' }).click();
    await expect(page.getByText(/^\d+ at tick \d+$/)).toBeVisible();
    expect(errors).toEqual([]);
});

test('an unknown map size opens the medium map', async ({ page }) => {
    await page.goto('/world?size=constructor');
    await expect(page.getByText('Medium, 128 by 128')).toBeVisible();
});

test('the visitor is told when the engine cannot start', async ({ page }) => {
    await page.route(/sim\.worker.*\.js/, (route) => route.abort());
    await page.goto('/world');
    await expect(
        page.getByText('The valley stopped. Reload to try again.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeDisabled();
});

test('the visitor is told when the browser refuses a worker', async ({
    page,
}) => {
    await page.addInitScript(() => {
        window.Worker = class {
            constructor() {
                throw new Error('Refused');
            }
        } as unknown as typeof Worker;
    });
    await page.goto('/world');
    await expect(
        page.getByText('The valley stopped. Reload to try again.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeDisabled();
});

test('the browser finds the same world as Node after 10,000 ticks', async ({
    page,
}) => {
    const opened = page.waitForEvent('worker');
    await page.goto('/world');
    const url = (await opened).url();

    const requests: Request[] = [
        { type: 'start', seed: REPLAY.seed, size: REPLAY.size, paused: true },
        ...REPLAY.commands.map((command): Request => ({
            type: 'command',
            command,
        })),
        { type: 'runTo', tick: REPLAY.ticks },
    ];

    // A second copy of the page's own worker, so the page needs no test controls.
    const result = await page.evaluate(
        ({ url, requests }) =>
            new Promise<Reply>((resolve, reject) => {
                const worker = new Worker(url, { type: 'module' });
                worker.onerror = (event) => reject(new Error(event.message));
                worker.onmessage = ({ data }: MessageEvent<Reply>) => {
                    if (data.type === 'hash' || data.type === 'refused') {
                        worker.terminate();
                        resolve(data);
                    }
                };
                requests.forEach((request) => worker.postMessage(request));
            }),
        { url, requests },
    );

    expect(result).toEqual({
        type: 'hash',
        tick: REPLAY.ticks,
        hash: REPLAY_HASH,
    });
});

test('the page stays responsive at top speed', async ({ page }, testInfo) => {
    await page.goto('/world');
    const tick = page.getByTestId('tick');
    await expect
        .poll(async () => Number(await tick.innerText()))
        .toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Top speed' }).click();
    await expect
        .poll(async () => Number(await tick.innerText()))
        .toBeGreaterThan(10_000);

    const longest = await page.evaluate(
        () =>
            new Promise<number>((resolve) => {
                const start = performance.now();
                let last = start;
                let longestGap = 0;

                const frame = () => {
                    const now = performance.now();
                    longestGap = Math.max(longestGap, now - last);
                    last = now;

                    if (now - start < 3000) {
                        requestAnimationFrame(frame);
                    } else {
                        resolve(longestGap);
                    }
                };

                requestAnimationFrame(frame);
            }),
    );
    testInfo.annotations.push({
        type: 'longest gap between frames',
        description: `${longest.toFixed(1)} ms`,
    });

    await page.getByRole('button', { name: 'Pause' }).click();
    // The last snapshot may still be on its way.
    await page.waitForTimeout(200);
    const stopped = await tick.innerText();
    await page.waitForTimeout(500);
    expect(await tick.innerText()).toBe(stopped);

    expect(longest, 'longest gap in ms').toBeLessThan(100);
});
