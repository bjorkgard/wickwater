import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Mesh } from 'three';
import { Ground } from '../../resources/js/game/render/ground';
import { createGame } from '../../resources/js/game/sim/engine';
import { GOODS, KINDS, PEOPLE } from '../../resources/js/game/sim/goods';
import { flagOf } from '../../resources/js/game/sim/headquarters';
import { testValley } from '../../resources/js/game/sim/test-valley';
import {
    expectOtherNode,
    frames,
    opening,
    openValley,
    pickedNode,
    spot,
} from './valley';
import {
    holdFrames,
    openCanvas,
    openWorkbench,
    serveModules,
} from './workbench';

declare global {
    interface Window {
        contexts: WebGL2RenderingContext[];
    }
}

/** The page answers between two frames, and each may take seconds here. */
const patiently = expect.configure({ timeout: 120_000 });

const newGround = /sand_01|mud_cracked_dry_03|burned_ground_01/;

// Draws without a graphics card, as in CI, so the window is small. With reduced
// motion the camera stops at once, because every frame is slow.
test.use({
    viewport: { width: 400, height: 500 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
        args: [
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            // Below about 5 frames per second Chromium loses a key that scrolls smoothly.
            '--disable-smooth-scrolling',
        ],
    },
});
test.describe.configure({ timeout: 300_000 });

test('the valley is drawn from our own files, and a click marks a node', async ({
    page,
    baseURL,
}) => {
    const problems: string[] = [];
    const scans: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') {
            problems.push(message.text());
        }
    });
    page.on('request', (request) => {
        const url = new URL(request.url());

        if (/^https?:$/.test(url.protocol) && url.origin !== baseURL) {
            problems.push(`Asked another site: ${url.href}`);
        }
    });
    page.on('response', (response) => {
        const { pathname } = new URL(response.url());

        if (pathname.startsWith('/scans/')) {
            scans.push(pathname);

            if (!response.ok()) {
                problems.push(`${response.status()} for ${pathname}`);
            }
        }
    });

    await openValley(page);
    expect(scans).toContain('/scans/sparse_grass_diff_1k.jpg');
    expect(scans.some((scan) => scan.endsWith('.hdr'))).toBe(true);
    // The valley has no sand, dry mud or lava, so it does not wait for them.
    expect(scans.filter((scan) => newGround.test(scan))).toEqual([]);
    // A canvas that may be see-through costs the screen more in every frame.
    expect(
        await page
            .locator('canvas')
            .evaluate(
                (canvas: HTMLCanvasElement) =>
                    canvas.getContext('webgl2')!.getContextAttributes()!.alpha,
            ),
    ).toBe(false);

    // One color all over would mean that nothing was drawn.
    const picture = await page.locator('canvas').screenshot();
    const shades = await page.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0, 32, 32);
        const { data } = context.getImageData(0, 0, 32, 32);
        const found = new Set<number>();

        for (let i = 0; i < data.length; i += 4) {
            found.add((data[i] + data[i + 1] + data[i + 2]) >> 4);
        }

        return found.size;
    }, picture.toString('base64'));
    expect(shades).toBeGreaterThan(8);

    const { x, y } = await spot(page);
    await expect(pickedNode(page)).toHaveText('None');
    const pick = () => page.mouse.click(x, y);
    const node = await expectOtherNode(page, pick, 'None');
    expect(node).toMatch(/^\d+$/);

    // The ring under the mouse must go first, so only the mark is left.
    await page.mouse.move(0, 0);
    await page.getByRole('button', { name: 'Pause' }).hover();
    await frames(page, 3);
    const marked = await page.locator('canvas').screenshot();
    const corner = (await page.locator('canvas').boundingBox())!;
    const changed = await page.evaluate(changedPixels, {
        pictures: [picture, marked].map((png) => png.toString('base64')),
        left: x - corner.x - 30,
        top: y - corner.y - 30,
        side: 60,
    });
    expect(changed).toBeGreaterThan(10);
    expect(problems).toEqual([]);
});

test('a flag is placed and removed with the mouse, and a refusal is read', async ({
    page,
}) => {
    await openValley(page);
    const { x, y, width, height } = (await page
        .locator('canvas')
        .boundingBox())!;
    const [flagX, flagY] = [x + width * 0.275, y + height * 0.84];
    const place = page.getByRole('button', { name: 'Place flag' });
    const remove = page.getByRole('button', { name: 'Remove flag' });
    const said = page
        .getByRole('group', { name: 'Picked spot' })
        .getByRole('status');
    /** The picture with the pointer off it, so no ring follows it. */
    const picture = async () => {
        await page.getByRole('button', { name: 'Pause' }).hover();
        await frames(page, 3);

        return (await page.locator('canvas').screenshot()).toString('base64');
    };

    await patiently(said).toHaveText('Pick a spot to place a flag');
    await patiently(place).toBeHidden();
    await page.mouse.click(flagX, flagY);
    await patiently(place).toBeVisible();
    const size = (await place.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
    const empty = await picture();

    await place.click();
    await patiently(remove).toBeVisible();
    await patiently(place).toBeHidden();
    const changed = await page.evaluate(changedPixels, {
        pictures: [empty, await picture()],
        left: flagX - x - 30,
        top: flagY - y - 45,
        side: 60,
    });
    expect(changed).toBeGreaterThan(5);

    await test.step('the page says why a neighbour cannot have one', async () => {
        await page.mouse.click(flagX + 35, flagY);
        await patiently(said).toHaveText('Too close to another flag');
        await patiently(place).toBeHidden();
        await patiently(remove).toBeHidden();
    });

    await page.mouse.click(flagX, flagY);
    await patiently(remove).toBeVisible();
    await remove.click();
    await patiently(place).toBeVisible();
});

test('a flag is placed and removed with the keyboard alone', async ({
    page,
}) => {
    await openValley(page);
    const place = page.getByRole('button', { name: 'Place flag' });
    const remove = page.getByRole('button', { name: 'Remove flag' });

    await page.keyboard.press('Tab');
    await patiently(page.locator('canvas')).toBeFocused();

    // The middle of the picture opens on the headquarters, so walk away from it.
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('ArrowLeft');
    }

    await frames(page, 2);
    await page.keyboard.press('Enter');
    await patiently(place).toBeVisible();

    await page.keyboard.press('Tab');
    await patiently(place).toBeFocused();
    await page.keyboard.press('Enter');
    // It is still the same button, so the keyboard does not lose its place.
    await patiently(remove).toBeFocused();
    await page.keyboard.press('Enter');
    await patiently(place).toBeFocused();

    await test.step('the page says what the engine refused in its tick', async () => {
        const { height } = (await page.locator('canvas').boundingBox())!;

        // While the game stands still, the same command can be given twice.
        for (const key of ['Tab', 'Enter', 'Shift+Tab', 'Enter', 'Enter']) {
            await page.keyboard.press(key);
        }

        const said = page.getByText('There is already a flag here');
        await patiently(said).toBeHidden();
        await page.getByRole('button', { name: 'Normal speed' }).press('Enter');
        await patiently(said).toBeVisible();
        await patiently(remove).toBeVisible();
        // The words must not move the picture, or the next click would miss.
        expect(await page.locator('canvas').boundingBox()).toHaveProperty(
            'height',
            height,
        );
    });
});

test('a late refusal is not shown at another spot', async ({ page }) => {
    await openValley(page);
    const { x, y, width, height } = (await page
        .locator('canvas')
        .boundingBox())!;
    const place = page.getByRole('button', { name: 'Place flag' });
    await page.mouse.click(x + width * 0.15, y + height * 0.65);
    await patiently(place).toBeVisible();

    // The second command is refused as soon as the game goes on.
    await page.getByRole('button', { name: 'Pause' }).click();
    await place.press('Enter');
    await place.press('Enter');
    await page.mouse.click(x + width * 0.65, y + height * 0.72);
    await frames(page, 3);
    await page.getByRole('button', { name: 'Normal speed' }).click();

    await patiently(
        page.getByRole('group', { name: 'Picked spot' }).getByRole('status'),
    ).toHaveText('A flag cannot stand on marsh, snow or lava');
});

test('a double click places a flag and leaves it standing', async ({
    page,
}) => {
    await openValley(page);
    const { x, y, width, height } = (await page
        .locator('canvas')
        .boundingBox())!;
    const place = page.getByRole('button', { name: 'Place flag' });
    const remove = page.getByRole('button', { name: 'Remove flag' });
    await page.mouse.click(x + width * 0.15, y + height * 0.65);
    await patiently(place).toBeVisible();
    const box = (await place.boundingBox())!;
    const click = () => page.mouse.click(box.x + 20, box.y + 20);

    // No more frames, or the button would change too late for the second click.
    await page.evaluate(() => {
        window.requestAnimationFrame = () => 0;
    });
    await click();
    await page.waitForTimeout(200);
    await click();
    await page.waitForTimeout(1000);
    await expect(remove).toBeVisible();

    await click();
    await patiently(place).toBeVisible();
});

test('the headquarters says what it is, and the other bank is refused', async ({
    page,
}) => {
    await openValley(page);
    const { button, spotSays } = roadParts(page);

    // The camera opens on it, so its walls are in the middle.
    await page.mouse.click(207, 88);
    await patiently(spotSays).toHaveText('Your headquarters');
    await expect(button('Place flag')).toBeHidden();

    await page.mouse.click(199, 101);
    await patiently(spotSays).toHaveText('The flag of your headquarters');
    await expect(button('Remove flag')).toBeHidden();
    await expect(button('Build road')).toBeVisible();

    await page.mouse.click(380, 80);
    await patiently(spotSays).toHaveText(
        'Nobody can walk here from your headquarters',
    );
    await expect(button('Place flag')).toBeHidden();
});

test('a road from the headquarters brings goods to a flag', async ({
    page,
}) => {
    await openValley(page);
    const { button } = roadParts(page);
    const size = async () => (await page.locator('canvas').boundingBox())!;
    const before = await size();
    const fact = (name: string) => page.locator(`dt:text-is("${name}") + dd`);

    await expect(fact('Delivered')).toHaveText('0');
    // The first flag stands at the headquarters.
    await page
        .getByRole('button', { name: 'Build a road from flag 1 of 1' })
        .press('Enter');
    await patiently(button('East')).toBeFocused();

    for (const direction of ['South-west', 'South-west', 'South-east']) {
        await button(direction).press('Enter');
    }

    await patiently(button('Build')).toBeEnabled();
    await button('Build').press('Enter');
    const goods = page.getByLabel('Goods to send');
    await patiently(goods).toBeVisible();
    await frames(page, 3);
    expect(await size()).toEqual(before);

    await button('Send here').click();
    // By keyboard, a letter chooses what begins with it.
    await goods.focus();
    await page.keyboard.press('l');
    await patiently(goods).toHaveValue('0');
    await page.keyboard.press('Tab');
    await expect(button('Send here')).toBeFocused();
    await page.keyboard.press('Enter');

    await button('Top speed').click();
    await patiently(fact('Delivered')).toHaveText('2');
    await patiently(goods.locator('option:checked')).toHaveText('logs (23)');
    expect(await size()).toEqual(before);

    // Ordered in a pause they all wait at once, so the road gets busy. Then its
    // donkey stays, whatever comes.
    await button('Pause').click();

    for (let i = 0; i < 8; i++) {
        await button('Send here').click();
    }

    await button('Top speed').click();
    await patiently(fact('Delivered')).toHaveText('10');
    // Now the second flag is in the middle of the picture. The road starts 4 m
    // behind it, so the click goes 1 m past the pole. The picture is 48 m high.
    await page
        .getByRole('button', { name: 'Build a road from flag 2 of 2' })
        .focus();
    // Without focus that button no longer covers the picture.
    await page.locator('canvas').focus();
    await frames(page, 3);
    const { x, y, width, height } = await size();
    const meter = height / 48;
    await page.mouse.click(x + width / 2 - meter, y + height / 2 - 0.9 * meter);
    await patiently(
        page.getByRole('group', { name: 'Picked spot' }),
    ).toContainText('Busy, a donkey helps');
    expect(await size()).toEqual(before);
});

for (const who of ['helper', 'donkey'] as const) {
    test(`a ${who} and the goods at a flag are drawn`, async ({ page }) => {
        const server = await serveModules();

        try {
            await openWorkbench(page, server, 128);
            const map = testValley(128);
            const flag = flagOf(128, map.starts[0]);
            const { x, y, z } = new Ground(map).position(flag);
            const picture = async (isBusy: boolean, kind: number) => {
                await page.evaluate(
                    ({ x, y, z, flag, isBusy, kind }) => {
                        const { view } = window.workbench;
                        window.workbench.fly = ({ target, eye }) => {
                            target.set(x, y + 1, z);
                            eye.position.set(x, y + 4, z + 12);
                        };
                        view.setTraffic({
                            tick: isBusy ? 1 : 2,
                            carriers: isBusy
                                ? [
                                      {
                                          id: 0,
                                          kind,
                                          player: 0,
                                          road: flag + 2,
                                          from: flag + 1,
                                          to: flag + 1,
                                          start: 0,
                                          ticks: 0,
                                          load: { kind: 1, target: flag },
                                          goal: flag,
                                      },
                                  ]
                                : [],
                            goods: isBusy
                                ? [0, 1, 2, 3].map((since) => ({
                                      player: 0,
                                      kind: 2,
                                      target: flag,
                                      at: flag,
                                      since,
                                      road: -1,
                                  }))
                                : [],
                            flags: new Int8Array(128 * 128).fill(-1),
                            roads: new Uint8Array(128 * 128),
                        });
                    },
                    { x, y, z, flag, isBusy, kind },
                );
                await frames(page, 4);

                return (await page.locator('canvas').screenshot()).toString(
                    'base64',
                );
            };
            const kind = KINDS.indexOf(who);
            const pictures = [
                await picture(true, kind),
                await picture(false, kind),
            ];
            const seen = await page.evaluate(
                (places) => {
                    const { eye } = window.workbench.camera;

                    return places.map((at) => {
                        const { x, y } = eye.position
                            .clone()
                            .fromArray(at)
                            .project(eye);

                        return [
                            Math.round(((x + 1) / 2) * innerWidth),
                            Math.round(((1 - y) / 2) * innerHeight),
                        ];
                    });
                },
                // The chest of a man or the load of a donkey, and a good.
                [
                    [x + 4, y + 1.2, z],
                    [x + 0.31, y + 0.2, z + 0.74],
                    [x - 5, y + 0.5, z],
                ],
            );
            const changed = [];

            for (const [left, top] of seen) {
                changed.push(
                    await page.evaluate(changedPixels, {
                        pictures,
                        left: left - 8,
                        top: top - 8,
                        side: 16,
                    }),
                );
            }

            expect(changed[0]).toBeGreaterThan(100);
            expect(changed[1]).toBeGreaterThan(100);
            expect(changed[2]).toBeLessThan(20);
        } finally {
            await server.close();
        }
    });
}

test('the stock is read in a table that does not move the picture', async ({
    page,
}) => {
    await openValley(page);
    const { button } = roadParts(page);
    const table = page.getByRole('region', {
        name: 'Stock of your headquarters',
    });
    const size = async () => (await page.locator('canvas').boundingBox())!;
    const before = await size();
    await expect(table).toBeHidden();
    await button('Stock').click();
    await patiently(table).toBeVisible();

    const read = await table
        .locator('dl > div')
        .evaluateAll((rows) =>
            rows.map((row) =>
                [...row.children].map(({ textContent }) => textContent),
            ),
        );
    expect(read).toEqual(
        Object.entries({ ...GOODS, ...PEOPLE })
            .filter(([, count]) => count > 0)
            .map(([kind, count]) => [kind, String(count)]),
    );
    expect(await size()).toEqual(before);

    // Every row fits across a phone.
    expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
        0,
    );

    await button('Stock').click();
    await patiently(table).toBeHidden();
});

for (const { width, height, isPlanning } of [
    { width: 400, height: 500, isPlanning: true },
    { width: 320, height: 568, isPlanning: false },
    { width: 320, height: 568, isPlanning: true },
]) {
    test.describe(`in a window of ${width} by ${height}`, () => {
        test.use({ viewport: { width, height }, hasTouch: true });

        test(`every row of the stock can be reached${isPlanning ? ' while a road is planned' : ''}`, async ({
            page,
        }) => {
            await openValley(page);
            const { button, roadSays } = roadParts(page);

            if (isPlanning) {
                await page
                    .getByRole('button', { name: 'Build a road from flag 1' })
                    .press('Enter');
                await patiently(roadSays).toBeVisible();
            }

            await button('Stock').press('Enter');
            const table = page.getByRole('region', {
                name: 'Stock of your headquarters',
            });
            await patiently(table).toBeVisible();
            await page.keyboard.press('Tab');
            await expect(table).toBeFocused();
            const first = table.getByRole('heading', { name: 'Goods' });
            const last = table.locator('dl > div').last();

            const {
                x,
                y,
                width: across,
                height: tall,
            } = (await table.boundingBox())!;
            const session = await page.context().newCDPSession(page);
            /** Moves a finger over this part of the table, down or up. */
            const swipe = async (part: number) => {
                const from = y + tall * (part > 0 ? 0.05 : 0.95);
                const touch = (
                    type: 'touchStart' | 'touchMove' | 'touchEnd',
                    ...fingers: number[]
                ) =>
                    session.send('Input.dispatchTouchEvent', {
                        type,
                        touchPoints: fingers.map((fingerY) => ({
                            x: x + across / 2,
                            y: fingerY,
                        })),
                    });
                await touch('touchStart', from);
                await touch('touchMove', from + tall * part);
                await touch('touchEnd');
            };

            await page.keyboard.press('End');
            await patiently(last).toBeInViewport({ ratio: 1 });
            // After a key, a swipe starts from where the last drawn frame stood.
            await frames(page, 3);
            await swipe(0.6);
            await patiently(last).not.toBeInViewport({ ratio: 1 });
            await swipe(-0.9);
            await patiently(last).toBeInViewport({ ratio: 1 });

            await page.keyboard.press('Home');
            await patiently(first).toBeInViewport({ ratio: 1 });
            await frames(page, 3);
            await swipe(-0.6);
            await patiently(first).not.toBeInViewport({ ratio: 1 });
            await swipe(0.9);
            await patiently(first).toBeInViewport({ ratio: 1 });
        });
    });
}

test('the headquarters and its flag are drawn', async ({ page }) => {
    const server = await serveModules();

    try {
        await openWorkbench(page, server, 128);
        const map = testValley(128);
        const [{ x, y, z }] = new Ground(map).sites;
        const flag = new Ground(map).position(flagOf(128, map.starts[0]));
        const picture = async (isBuilt: boolean) => {
            await page.evaluate(
                ({ x, y, z, flags, isBuilt }) => {
                    const bench = window.workbench;
                    // From in front, where the door, the banner and the flag are.
                    bench.fly = ({ target, eye }) => {
                        target.set(x, y + 4, z);
                        eye.position.set(x + 11, y + 8, z + 19);
                    };
                    bench.view.setFlags(new Int8Array(flags));

                    for (const part of bench.scene.children) {
                        if (part.position.x === x && part.position.z === z) {
                            part.visible = isBuilt;
                        }
                    }
                },
                {
                    x,
                    y,
                    z,
                    isBuilt,
                    flags: isBuilt
                        ? [...createGame(1, map).flags]
                        : Array.from(map.height, () => -1),
                },
            );
            await frames(page, 4);

            return (await page.locator('canvas').screenshot()).toString(
                'base64',
            );
        };
        /** The place on the screen of a place on the map. */
        const seenAt = (at: [number, number, number]) =>
            page.evaluate((at) => {
                const { eye } = window.workbench.camera;
                const seen = eye.position
                    .clone()
                    .set(...at)
                    .project(eye);

                return [
                    ((seen.x + 1) / 2) * innerWidth,
                    ((1 - seen.y) / 2) * innerHeight,
                ];
            }, at);
        const drawn = await picture(true);
        const [cos, sin] = [Math.cos(Math.PI / 6), 0.5];
        const banner = await seenAt([
            x - 2.5 * cos + 1.66 * sin,
            y + 4.1,
            z + 2.5 * sin + 1.66 * cos,
        ]);
        const roof = await seenAt([
            x + 1.2 * cos + 1.3 * sin,
            y + 5.7,
            z - 1.2 * sin + 1.3 * cos,
        ]);
        const cloth = await seenAt([flag.x, flag.y + 2.5, flag.z]);
        const bare = await picture(false);

        // Woad on the cloths and clay on the roof, and neither on bare land.
        for (const { at, side, more, less, least } of [
            { at: banner, side: 12, more: 2, less: 0, least: 100 },
            { at: roof, side: 12, more: 0, less: 1, least: 100 },
            { at: cloth, side: 60, more: 2, less: 0, least: 300 },
        ]) {
            const count = (picture: string) =>
                page.evaluate(tintedPixels, {
                    picture,
                    left: Math.round(at[0] - side / 2),
                    top: Math.round(at[1] - side / 2),
                    side,
                    more,
                    less,
                });
            expect(await count(drawn)).toBeGreaterThan(least);
            expect(await count(bare)).toBeLessThan(least / 4);
        }
    } finally {
        await server.close();
    }
});

test('the sample map draws its new ground from three more scans', async ({
    page,
}) => {
    const problems: string[] = [];
    const scans = new Set<string>();
    page.on('pageerror', (error) => problems.push(error.message));
    // A mistake in the land shader is reported here and leaves the land black.
    page.on('console', (message) => {
        if (message.type() === 'error') {
            problems.push(message.text());
        }
    });
    page.on('response', (response) => {
        const { pathname } = new URL(response.url());

        if (newGround.test(pathname) && response.ok()) {
            scans.add(pathname);
        }
    });

    await openValley(page, '/world?map=grounds');
    expect([...scans].sort()).toEqual([
        '/scans/burned_ground_01_diff_1k.jpg',
        '/scans/mud_cracked_dry_03_diff_1k.jpg',
        '/scans/sand_01_diff_1k.jpg',
    ]);
    expect(problems).toEqual([]);
});

/** Everything a test reads or presses to build a road. */
const roadParts = (page: Page) => {
    const button = (name: string) =>
        page.getByRole('button', { name, exact: true });

    return {
        button,
        spotSays: page
            .getByRole('group', { name: 'Picked spot' })
            .getByRole('status'),
        roadSays: page
            .getByRole('group', { name: 'New road' })
            .getByRole('status'),
    };
};

test('a road is planned and given up with the mouse', async ({ page }) => {
    await openValley(page);
    const { button, roadSays } = roadParts(page);
    const flag = [110, 165] as const;
    const end = [60, 105] as const;

    await page.mouse.click(...flag);
    await button('Place flag').click();
    await button('Build road').click();
    await patiently(roadSays).toHaveText('Choose where the road ends');
    await patiently(button('Build')).toBeDisabled();
    await frames(page, 3);
    const start = await pickedNode(page).innerText();
    const empty = await page.locator('canvas').screenshot();

    await test.step('the way follows the pointer, or the page says why there is none', async () => {
        await page.mouse.move(240, 53);
        await patiently(roadSays).toHaveText('Water is in the way');
        await patiently(button('Build')).toBeDisabled();
        await page.mouse.click(240, 53);
        await frames(page, 3);
        await expect(roadSays).toHaveText('Water is in the way');

        await page.mouse.move(...end);
        await patiently(roadSays).toHaveText('Road of 5 steps');
        await frames(page, 3);
        const planned = await page.locator('canvas').screenshot();
        expect(
            await page.evaluate(changedPixels, {
                pictures: [empty, planned].map((png) => png.toString('base64')),
                // The middle of the way, between the rings at its two ends.
                left: 86,
                top: 98,
                side: 22,
            }),
        ).toBeGreaterThan(10);
    });

    await page.keyboard.press('Escape');
    await patiently(roadSays).toBeHidden();
    await expect(pickedNode(page)).toHaveText(start);
    await expect(button('Remove road')).toBeHidden();
});

test('a road is built and removed with the mouse', async ({ page }) => {
    await openValley(page);
    const { button, spotSays, roadSays } = roadParts(page);
    const flag = [110, 165] as const;
    const end = [60, 105] as const;
    const size = await page.locator('canvas').boundingBox();

    await page.mouse.click(...flag);
    await button('Place flag').click();
    await button('Build road').click();
    await patiently(roadSays).toHaveText('Choose where the road ends');
    const start = await pickedNode(page).innerText();
    await frames(page, 3);
    await page.mouse.move(...end);
    await patiently(roadSays).toHaveText('Road of 5 steps');
    await frames(page, 3);
    await page.mouse.click(...end);
    await patiently(button('Remove flag')).toBeVisible();
    // The new flag at the end is picked, so the next road can start there.
    await patiently(pickedNode(page)).not.toHaveText(start);
    await patiently(button('Build road')).toBeVisible();
    await expect(spotSays).toHaveText('');

    // The strip is lower now, and the picture needs a frame to fit again.
    await frames(page, 3);
    await page.mouse.click(60, 150);
    await patiently(button('Remove road')).toBeVisible();
    await expect(spotSays).toHaveText(
        'No carrier can reach this road. Connect it to the headquarters.',
    );
    await frames(page, 3);
    expect(await page.locator('canvas').boundingBox()).toEqual(size);
    await expect(button('Place flag')).toBeVisible();
    await button('Remove road').click();
    await patiently(button('Remove road')).toBeHidden();
    await expect(button('Place flag')).toBeVisible();
});

test('a road is planned, given up and built with the keyboard alone', async ({
    page,
}) => {
    await openValley(page);
    const { button, roadSays } = roadParts(page);
    const press = async (...keys: string[]) => {
        for (const key of keys) {
            await page.keyboard.press(key);
        }
    };
    const fromFlag = page.getByRole('button', {
        // The first one stands at the headquarters.
        name: 'Build a road from flag 2 of 2',
    });

    await press('Tab');
    await patiently(page.locator('canvas')).toBeFocused();
    await press('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft');
    await frames(page, 2);
    await press('Enter');
    await patiently(button('Place flag')).toBeVisible();
    await press('Tab', 'Enter');
    await patiently(button('Remove flag')).toBeFocused();

    // Every own flag comes after the other buttons.
    await fromFlag.waitFor({ state: 'attached' });

    for (let i = 0; i < 14; i++) {
        if (await fromFlag.evaluate((el) => el === document.activeElement)) {
            break;
        }

        await press('Tab');
    }

    await patiently(fromFlag).toBeFocused();
    await press('Enter');
    await patiently(button('East')).toBeFocused();
    const start = await pickedNode(page).innerText();

    await press('Tab', 'Tab');
    await patiently(button('South-west')).toBeFocused();
    await press('Enter');
    await patiently(roadSays).toHaveText('Too close to another flag');
    await press('Enter', 'Enter');
    await patiently(roadSays).toHaveText('Road of 3 steps');
    await press('Escape');
    await patiently(roadSays).toBeHidden();
    await expect(pickedNode(page)).toHaveText(start);

    // The row took the focus, so the next Tab reaches its first button.
    await press('Tab', 'Tab');
    await patiently(button('Build road')).toBeFocused();
    await press('Enter');
    await patiently(button('East')).toBeFocused();
    await press('Tab', 'Tab', 'Enter', 'Enter', 'Enter');
    await patiently(roadSays).toHaveText('Road of 3 steps');

    // The arrow keys still move the view, and leave the end where it is.
    const before = await page.locator('canvas').screenshot();
    await press('ArrowRight');
    await page.locator('canvas').focus();
    await press('ArrowRight', 'ArrowRight');
    await frames(page, 3);
    const after = await page.locator('canvas').screenshot();
    expect(after.equals(before)).toBe(false);
    await expect(roadSays).toHaveText('Road of 3 steps');

    await press('Enter');
    await patiently(roadSays).toBeHidden();
    await patiently(pickedNode(page)).not.toHaveText(start);
    await patiently(button('Remove flag')).toBeVisible();
});

test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a road is planned and given up with a finger', async ({ page }) => {
        await openValley(page);
        const { button, roadSays } = roadParts(page);
        await page.touchscreen.tap(60, 127);
        await button('Place flag').tap();
        await button('Build road').tap();
        await patiently(roadSays).toHaveText('Choose where the road ends');
        const start = await pickedNode(page).innerText();

        for (const name of ['Build', 'Cancel', 'East']) {
            const { width, height } = (await button(name).boundingBox())!;
            expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
        }

        // A tap only chooses the end.
        await frames(page, 3);
        await page.touchscreen.tap(170, 80);
        await patiently(roadSays).toHaveText('Road of 5 steps');
        await button('Cancel').tap();
        await patiently(roadSays).toBeHidden();
        await expect(pickedNode(page)).toHaveText(start);
    });

    test('a road is built with a finger', async ({ page }) => {
        await openValley(page);
        const { button, roadSays } = roadParts(page);
        await page.touchscreen.tap(60, 127);
        await button('Place flag').tap();
        await button('Build road').tap();
        await patiently(roadSays).toHaveText('Choose where the road ends');
        const start = await pickedNode(page).innerText();
        await frames(page, 3);
        await page.touchscreen.tap(240, 53);
        await patiently(roadSays).toHaveText('Water is in the way');
        await patiently(button('Build')).toBeDisabled();
        await page.touchscreen.tap(170, 80);
        await patiently(roadSays).toHaveText('Road of 5 steps');
        await page.waitForTimeout(600);
        await button('Build').tap();
        await patiently(roadSays).toBeHidden();
        await patiently(pickedNode(page)).not.toHaveText(start);
        await patiently(button('Remove flag')).toBeVisible();
    });

    test('one finger pans, two zoom, a tap marks', async ({ page }) => {
        await openValley(page);
        const { x, y } = await spot(page);
        const pick = () => page.touchscreen.tap(x, y);
        const session = await page.context().newCDPSession(page);
        const touch = (
            type: 'touchStart' | 'touchMove' | 'touchEnd',
            ...fingers: [number, number][]
        ) =>
            session.send('Input.dispatchTouchEvent', {
                type,
                touchPoints: fingers.map(([fingerX, fingerY], id) => ({
                    x: fingerX,
                    y: fingerY,
                    id,
                })),
            });
        let node = await expectOtherNode(page, pick, 'None');

        await touch('touchStart', [x, y]);
        await touch('touchMove', [x + 60, y - 40]);
        await touch('touchEnd');
        node = await expectOtherNode(page, pick, node);

        await touch('touchStart', [x, y]);
        await touch('touchStart', [x, y], [x + 60, y]);
        await touch('touchMove', [x - 40, y], [x + 140, y]);
        await touch('touchEnd', [x - 40, y]);
        await touch('touchEnd');
        await expectOtherNode(page, pick, node);
    });
});

test('a missing scan is named, and Try again opens the valley', async ({
    page,
}) => {
    let failures = 0;
    await page.route('**/scans/rock_face_03_diff_1k.jpg', (route) =>
        failures++ === 0 ? route.abort() : route.continue(),
    );
    let loads = 0;
    page.on('load', () => loads++);

    await page.goto('/world');
    await expect(page.getByText('Part of the valley did not load')).toBeVisible(
        { timeout: 60_000 },
    );
    await expect(page.getByText('rock_face_03_diff_1k.jpg')).toBeVisible();

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert')).toBeHidden();
    await expect(page.getByText(opening)).toBeHidden({ timeout: 60_000 });
    expect(failures).toBe(2);
    expect(loads).toBe(1);
});

test('the visitor sees the progress, and is told when the picture is lost', async ({
    page,
}) => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/scans/*.hdr', async (route) => {
        await released;
        await route.continue();
    });

    await page.goto('/world');
    await expect(
        page.getByText(/^Opening the valley, \d+ of \d+$/),
    ).toBeVisible({ timeout: 60_000 });
    release();
    await expect(page.getByText(opening)).toBeHidden({ timeout: 60_000 });

    await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        canvas
            .getContext('webgl2')!
            .getExtension('WEBGL_lose_context')!
            .loseContext();
    });
    await expect(
        page.getByText('The picture was lost. Reload to bring it back.'),
    ).toBeVisible();
});

test('the visitor is told when the picture is lost while it loads', async ({
    page,
}) => {
    await watchContexts(page, true);

    await page.goto('/world');
    const lost = page.getByText(
        'The picture was lost. Reload to bring it back.',
    );
    await expect(lost).toBeVisible({ timeout: 60_000 });
    // The rest of the loading must not hide it again.
    await page.waitForTimeout(3000);
    await expect(lost).toBeVisible();
});

test('nothing is drawn when the picture is lost while it loads', async ({
    page,
}) => {
    const server = await serveModules();

    try {
        await watchContexts(page, true);
        await openWorkbench(page, server, 128);
        await frames(page, 5);
        expect(
            await page.evaluate(() => ({
                lost: window.contexts.map((context) => context.isContextLost()),
                frames: window.workbench.view.stats.frames,
            })),
        ).toEqual({ lost: [true], frames: 0 });
    } finally {
        await server.close();
    }
});

for (const { screen, sharpness } of [
    { screen: 1.5, sharpness: [1.2, 1, 1, 1, 0.8] },
    // A browser that is zoomed out.
    { screen: 0.5, sharpness: [0.4, 0.4, 0.4, 0.4, 0.4] },
]) {
    test.describe(`with ${screen} pixels per CSS pixel`, () => {
        test.use({ deviceScaleFactor: screen });

        test('only a slow picture that is seen gets less sharp', async ({
            page,
        }) => {
            const server = await serveModules();

            try {
                await holdFrames(page);
                await openWorkbench(page, server, 128);
                const seen = await page.evaluate(countSlowFrames);
                expect(seen.whileSettling).toBe(0);
                expect(seen.afterHiding).toBe(0);
                expect(seen.whileHidden).toBe(0);
                expect(seen.sharpness).toEqual(sharpness);
            } finally {
                await server.close();
            }
        });
    });
}

test('leaving a map frees all graphics memory', async ({ page }) => {
    const server = await serveModules();

    try {
        // The sample map has everything the valley has, and more.
        await openWorkbench(page, server, 128, 'grounds');
        const { before, after, isContextLost } = await page.evaluate(
            async (donkey) => {
                const bench = window.workbench;

                while (bench.view.stats.frames < 3) {
                    await new Promise(requestAnimationFrame);
                }

                // One flag for each player.
                const flags = new Int8Array(128 * 128).fill(-1);
                flags.set([0, -1, 1, -1, 2, -1, 3], 5000);
                bench.view.setFlags(flags);
                // A donkey road between the first two, and both kinds of preview.
                const roads = new Uint8Array(128 * 128);
                roads.set([0b1, 0b1001001, 0b1000], 5000);
                bench.view.setRoads(flags, roads);
                bench.view.setPreview({ start: 5000, steps: [6, 1, 1] });
                await new Promise(requestAnimationFrame);
                bench.view.setPreview({ node: 5100 });
                // A donkey with a load, and more goods than a flag has room for.
                const good = { kind: 1, target: 5000 };
                bench.view.setTraffic({
                    tick: 0,
                    carriers: [
                        {
                            id: 0,
                            kind: donkey,
                            player: 0,
                            road: 5001,
                            from: 5001,
                            to: 5002,
                            start: 0,
                            ticks: 20,
                            load: good,
                            goal: 5002,
                        },
                    ],
                    goods: Array.from({ length: 10 }, (_, since) => ({
                        ...good,
                        player: 0,
                        at: 5000,
                        since,
                        road: 5001,
                    })),
                    flags,
                    roads,
                });
                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                const before = { ...bench.memory };
                const context = document
                    .querySelector('canvas')!
                    .getContext('webgl2')!;
                bench.view.dispose();

                return {
                    before,
                    after: { ...bench.memory },
                    isContextLost: context.isContextLost(),
                };
            },
            KINDS.indexOf('donkey'),
        );

        // Browsers allow only a few contexts at a time, so it is given back.
        expect(isContextLost).toBe(true);
        expect(before.geometries).toBeGreaterThan(0);
        expect(before.textures).toBeGreaterThan(0);
        expect(after).toEqual({ geometries: 0, textures: 0 });
    } finally {
        await server.close();
    }
});

test('leaving the page while the valley loads gives the graphics back', async ({
    page,
    baseURL,
}) => {
    await watchContexts(page);
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/scans/*.hdr', async (route) => {
        await released;
        await route.continue();
    });
    // No page links to the valley yet, so another link leads there.
    await page.route('**/register', (route) =>
        route.continue({ url: `${baseURL}/world` }),
    );

    await page.goto('/login');
    await page.getByRole('link', { name: 'Sign up' }).click();
    await expect(
        page.getByText(/^Opening the valley, \d+ of \d+$/),
    ).toBeVisible({ timeout: 60_000 });
    await page.goBack();
    await expect(page.getByRole('link', { name: 'Sign up' })).toBeVisible();
    release();

    // The first one is the page's check whether the browser can draw at all.
    await expect
        .poll(
            () =>
                page.evaluate(() =>
                    window.contexts.map((context) => context.isContextLost()),
                ),
            { timeout: 60_000 },
        )
        .toEqual([true, true]);
});

test('the picture keeps up with the window, the camera and calm mode', async ({
    page,
}) => {
    const server = await serveModules();

    try {
        await openWorkbench(page, server, 128);
        await frames(page, 4);

        await test.step('the water stands still with reduced motion', async () => {
            expect(
                await page.evaluate(() => window.workbench.water.time.value),
            ).toBe(0);
        });
        await test.step('only land far away has fewer triangles', async () => {
            const { far, near } = await page.evaluate(() => {
                const lands = window.workbench.scene.children.filter(
                    (part) => part.userData.far,
                ) as Mesh[];
                const isFar = ({ geometry, userData }: Mesh) =>
                    geometry.index === userData.far;

                return {
                    far: lands.filter(isFar).length,
                    near: lands.filter((land) => !isFar(land)).length,
                };
            });
            expect(far).toBeGreaterThan(0);
            expect(near).toBeGreaterThan(0);
        });
        await test.step('another window shape does not stretch it', async () => {
            await page.setViewportSize({ width: 600, height: 400 });
            const shape = () =>
                page.evaluate(() => {
                    const { eye } = window.workbench.camera;
                    const across = eye.projectionMatrix.elements;
                    const { width, height } = document.querySelector('canvas')!;

                    return [width / height, across[5] / across[0]].map(
                        (value) => value.toFixed(3),
                    );
                });
            await expect
                .poll(shape, { timeout: 60_000 })
                .toEqual(['1.500', '1.500']);
        });
        await test.step('a click uses the camera of its own frame', async () => {
            await page.evaluate(() => {
                const bench = window.workbench;
                const x = bench.camera.target.x + 100;
                const { z } = bench.camera.target;
                // The camera jumps in the frame that also handles the click.
                document
                    .querySelector('canvas')!
                    .addEventListener('pointerup', () => {
                        bench.fly = ({ target, eye }) => {
                            target.set(x, target.y, z);
                            eye.position.set(x, target.y + 120, z + 30);
                        };
                    });
            });
            await page.mouse.click(300, 200);
            const seen = () =>
                page.evaluate(() => {
                    const { picked, camera } = window.workbench;
                    const { x, z } = camera.target;

                    return { node: picked[0], x, z };
                });
            await expect
                .poll(async () => (await seen()).node, { timeout: 60_000 })
                .toBeDefined();
            const { node, x, z } = await seen();
            const at = new Ground(testValley(128)).position(node);
            // The middle of the picture shows the target.
            expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(5);
        });
    } finally {
        await server.close();
    }
});

test('the water runs downstream, and so do the wakes of its stones', async ({
    page,
}) => {
    const server = await serveModules();

    try {
        await openCanvas(page, server);
        const { flows, wakes } = await page.evaluate(drawWater);

        for (const { downstream, upstream } of flows) {
            expect(downstream).toBeLessThan(upstream / 1.5);
        }

        expect(wakes.length).toBeGreaterThan(10);

        for (const { downstream, upstream } of wakes) {
            expect(downstream).toBeGreaterThan(upstream + 10);
        }
    } finally {
        await server.close();
    }
});

test('grass and reeds lean with the wind, shrink far away and leave roads free', async ({
    page,
}) => {
    const server = await serveModules();

    try {
        await openCanvas(page, server);
        const { leans, sizes, onRoads } = await page.evaluate(drawPlants);

        for (const { along, aside } of leans) {
            expect(along).toBeGreaterThan(1);
            expect(Math.abs(aside)).toBeLessThan(along / 2);
        }

        const [near, halfway, far] = sizes;
        expect(near).toBeGreaterThan(100);
        expect(halfway).toBeLessThan(near * 0.7);
        expect(halfway).toBeGreaterThan(0);
        expect(far).toBe(0);

        for (const { free, inRoad } of onRoads) {
            expect(free).toBeGreaterThan(100);
            expect(inRoad).toBe(0);
        }
    } finally {
        await server.close();
    }
});

/**
 * Keeps every WebGL context of the page in `window.contexts`, and can lose the
 * one of the picture as soon as it exists.
 */
async function watchContexts(page: Page, losesPicture = false): Promise<void> {
    await page.addInitScript((loses) => {
        const canvases = HTMLCanvasElement.prototype as {
            getContext: (this: HTMLCanvasElement, ...all: unknown[]) => unknown;
        };
        const create = canvases.getContext;
        window.contexts = [];
        canvases.getContext = function (...all) {
            const context = create.apply(this, all);

            if (context instanceof WebGL2RenderingContext) {
                window.contexts.push(context);

                // The page also tries WebGL on a canvas that is never shown.
                if (loses && this.isConnected) {
                    setTimeout(() =>
                        context
                            .getExtension('WEBGL_lose_context')!
                            .loseContext(),
                    );
                }
            }

            return context;
        };
    }, losesPicture);
}

/**
 * Runs in the page, with held frames: the quality steps taken at each stage, and
 * the canvas pixels per CSS pixel at first and after each step.
 */
function countSlowFrames() {
    const bench = window.workbench;
    const canvas = document.querySelector('canvas')!;
    const { stats } = bench.view;
    const show = (visibilityState: DocumentVisibilityState) => {
        Object.defineProperty(document, 'visibilityState', {
            value: visibilityState,
            configurable: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const sharpness = [canvas.width / canvas.clientWidth];
    bench.drawsNothing = true;

    // Three slow counts within the first seconds.
    window.runFrames(181, 22);
    const whileSettling = stats.step;
    window.runFrames(1, 100_000);
    window.runFrames(120, 16);

    for (let round = 0; round < 10; round++) {
        show('hidden');
        // The first frame after two hidden seconds, and the rest of half a second.
        show('visible');
        window.runFrames(1, 2000);
        window.runFrames(29, 16);
    }

    const afterHiding = stats.step;
    // Some browsers draw a hidden page about once per second.
    show('hidden');
    window.runFrames(300, 1000);
    const whileHidden = stats.step;
    show('visible');

    for (let step = 1; step <= 4; step++) {
        window.runFrames(181, 2000);
        sharpness.push(canvas.width / canvas.clientWidth);
    }

    return { whileSettling, afterHiding, whileHidden, sharpness };
}

/** Runs in the page: how many pixels of a square differ clearly. */
async function changedPixels({
    pictures,
    left,
    top,
    side,
}: {
    pictures: string[];
    left: number;
    top: number;
    side: number;
}) {
    const [before, after] = await Promise.all(
        pictures.map(async (base64) => {
            const image = new Image();
            image.src = `data:image/png;base64,${base64}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = side;
            const context = canvas.getContext('2d')!;
            context.drawImage(image, -left, -top);

            return context.getImageData(0, 0, side, side).data;
        }),
    );
    let changed = 0;

    for (let i = 0; i < before.length; i += 4) {
        // Film grain moves a color by 5 at most.
        if (Math.abs(before[i] - after[i]) > 25) {
            changed++;
        }
    }

    return changed;
}

/**
 * Runs in the page: how many pixels in a square have clearly more of one part of
 * the color (0 red, 1 green, 2 blue) than of another.
 */
async function tintedPixels({
    picture,
    left,
    top,
    side,
    more,
    less,
}: {
    picture: string;
    left: number;
    top: number;
    side: number;
    more: number;
    less: number;
}) {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, -left, -top);
    const { data } = context.getImageData(0, 0, side, side);
    let count = 0;

    for (let i = 0; i < data.length; i += 4) {
        if (data[i + more] > data[i + less] * 1.2) {
            count++;
        }
    }

    return count;
}

/**
 * Runs in the page: draws pieces of the water from straight above, lit evenly,
 * so only its foam shows.
 */
async function drawWater() {
    const PIXELS = 128;
    const three = '/node_modules/three/build/three.module.js';
    const from = '/resources/js/game';
    const {
        AmbientLight,
        BufferAttribute,
        Mesh,
        OrthographicCamera,
        PlaneGeometry,
        Scene,
        WebGLRenderer,
        WebGLRenderTarget,
    } = (await import(three)) as typeof import('three');
    const { Ground: Land } = (await import(
        `${from}/render/ground.ts`
    )) as typeof import('../../resources/js/game/render/ground');
    const { Water } = (await import(
        `${from}/render/water.ts`
    )) as typeof import('../../resources/js/game/render/water');
    const { testValley: valley } = (await import(
        `${from}/sim/test-valley.ts`
    )) as typeof import('../../resources/js/game/sim/test-valley');

    const water = new Water(new Land(valley(128)));
    const renderer = new WebGLRenderer({
        canvas: document.querySelector('canvas')!,
    });
    const target = new WebGLRenderTarget(PIXELS, PIXELS);
    renderer.setRenderTarget(target);

    /** The red of every pixel, rows from south to north. */
    const draw = (
        x: number,
        z: number,
        half: number,
        flow: [number, number],
        time: number,
    ) => {
        const piece = new PlaneGeometry(half * 2, half * 2);
        piece.rotateX(-Math.PI / 2).translate(x, 0, z);
        piece.setAttribute(
            'aFlow',
            new BufferAttribute(
                new Float32Array([...flow, ...flow, ...flow, ...flow]),
                2,
            ),
        );
        piece.setAttribute(
            'aDepth',
            new BufferAttribute(new Float32Array([2, 2, 2, 2]), 1),
        );
        const scene = new Scene();
        scene.add(new Mesh(piece, water.material), new AmbientLight('#fff', 5));
        const eye = new OrthographicCamera(-half, half, half, -half, 1, 100);
        eye.position.set(x, 50, z);
        eye.up.set(0, 0, -1);
        eye.lookAt(x, 0, z);
        water.time.value = time;
        renderer.render(scene, eye);
        const pixels = new Uint8Array(PIXELS * PIXELS * 4);
        renderer.readRenderTargetPixels(target, 0, 0, PIXELS, PIXELS, pixels);

        return pixels.filter((_, i) => i % 4 === 0);
    };

    // Half a second later the same foam is 0.7 m further downstream. No wake
    // reaches this far outside the map.
    const flows = [0, 2, 4].map((angle) => {
        const [east, south] = [Math.cos(angle), Math.sin(angle)];
        const at = (meters: number, time: number) =>
            draw(
                -40 + east * meters,
                -40 + south * meters,
                8,
                [east, south],
                time,
            );
        const before = at(0, 1);
        const difference = (after: Uint8Array) =>
            after.reduce((sum, red, i) => sum + Math.abs(red - before[i]), 0);

        return {
            downstream: difference(at(0.7, 1.5)),
            upstream: difference(at(-0.7, 1.5)),
        };
    });

    // Still water has no foam of its own, so all that shows is the wake.
    const wakes = water.stones.map(({ x, z, angle }) => {
        const pixels = draw(x, z, 4, [0, 0], 0);
        const sides = { downstream: 0, upstream: 0 };
        let count = 0;

        pixels.forEach((red, i) => {
            const right = (((i % PIXELS) + 0.5) / PIXELS) * 8 - 4;
            const down = 4 - ((Math.floor(i / PIXELS) + 0.5) / PIXELS) * 8;
            const along = right * Math.cos(angle) + down * Math.sin(angle);
            const aside = down * Math.cos(angle) - right * Math.sin(angle);

            // Nearer lies the stone, and further the wake of another one.
            if (
                Math.abs(aside) < 1.5 &&
                Math.abs(along) > 1.6 &&
                Math.abs(along) < 3
            ) {
                sides[along > 0 ? 'downstream' : 'upstream'] += red;
                count++;
            }
        });

        return {
            downstream: (sides.downstream / count) * 2,
            upstream: (sides.upstream / count) * 2,
        };
    });

    return { flows, wakes };
}

/**
 * Runs in the page: draws one plant from straight above. `leans` tells how many
 * pixels its middle moves along the wind and across it when the wind turns
 * around, `sizes` how many pixels grass covers from ever further away, and
 * `onRoads` how many a plant covers without a road and in the middle of one.
 */
async function drawPlants() {
    const PIXELS = 256;
    const three = '/node_modules/three/build/three.module.js';
    const from = '/resources/js/game/render';
    const {
        AmbientLight,
        OrthographicCamera,
        Scene,
        WebGLRenderer,
        WebGLRenderTarget,
    } = (await import(three)) as typeof import('three');
    const { Files } = (await import(
        `${from}/look.js`
    )) as typeof import('../../resources/js/game/render/look.js');
    const { Plants } = (await import(
        `${from}/plants.ts`
    )) as typeof import('../../resources/js/game/render/plants');
    const { RoadPicture } = (await import(
        `${from}/roads.ts`
    )) as typeof import('../../resources/js/game/render/roads');
    const { Ground: Land } = (await import(
        `${from}/ground.ts`
    )) as typeof import('../../resources/js/game/render/ground');
    const { testValley: valley } = (await import(
        `${from}/../sim/test-valley.ts`
    )) as typeof import('../../resources/js/game/sim/test-valley');
    const land = new Land(valley(128));
    // The plant stands at node 0, where this road starts.
    const road = new RoadPicture(land);
    const bits = new Uint8Array(128 * 128);
    bits.set([0b1, 0b1001, 0b1000]);
    const ends = new Int8Array(128 * 128).fill(-1);
    ends.set([0, -1, 0]);
    road.show(ends, bits);

    const renderer = new WebGLRenderer({
        canvas: document.querySelector('canvas')!,
    });
    const target = new WebGLRenderTarget(PIXELS, PIXELS);
    renderer.setRenderTarget(target);

    /** The size and the middle of a plant, in pixels east and south. */
    const draw = (
        kind: 'reed' | 'tuft',
        half: number,
        wind: { direction: number; strength: number },
        height: number,
        roads = new RoadPicture(land),
    ) => {
        const plants = new Plants(new Files(() => {}), false, roads);
        plants.add({
            pine: [],
            broad: [],
            boulder: [],
            reed: [],
            tuft: [],
            // Turned, because the wind must not turn with the plant.
            [kind]: [
                {
                    node: 0,
                    x: 0,
                    y: 0,
                    z: 0,
                    size: [1, 1, 1],
                    turn: [0, 2, 0],
                    tone: 1,
                },
            ],
        });
        plants.setWind(wind);
        const scene = new Scene();
        scene.add(...plants.meshes, new AmbientLight('#fff', 9));
        const eye = new OrthographicCamera(-half, half, half, -half, 1, 200);
        eye.position.set(0, height, 0);
        eye.up.set(0, 0, -1);
        eye.lookAt(0, 0, 0);

        for (let frame = 0; frame < 600; frame++) {
            plants.update(eye.position, 0);
        }

        renderer.render(scene, eye);
        const pixels = new Uint8Array(PIXELS * PIXELS * 4);
        renderer.readRenderTargetPixels(target, 0, 0, PIXELS, PIXELS, pixels);
        const middle = { size: 0, east: 0, south: 0 };

        for (let i = 0; i < PIXELS * PIXELS; i++) {
            if (pixels[i * 4] > 0) {
                middle.size++;
                middle.east += i % PIXELS;
                middle.south -= Math.floor(i / PIXELS);
            }
        }

        middle.east /= middle.size;
        middle.south /= middle.size;

        return middle;
    };

    const leans = (['reed', 'tuft'] as const).flatMap((kind) => {
        const half = kind === 'reed' ? 3 : 1;
        // Against the opposite wind, so the shape of the plant does not count.
        const blown = (direction: number) =>
            draw(kind, half, { direction, strength: 8 }, 20);

        return [0, 4].map((direction) => {
            const [to, back] = [blown(direction), blown(direction + 8)];
            const [x, z] = [to.east - back.east, to.south - back.south];

            return direction === 0
                ? { along: x, aside: z }
                : { along: z, aside: x };
        });
    });
    // Nothing is left at 110 m.
    const sizes = [20, 88, 115].map(
        (height) => draw('tuft', 1, { direction: 0, strength: 0 }, height).size,
    );

    const onRoads = (['reed', 'tuft'] as const).map((kind) => {
        const still = { direction: 0, strength: 0 };

        return {
            free: draw(kind, 1, still, 20).size,
            inRoad: draw(kind, 1, still, 20, road).size,
        };
    });

    return { leans, sizes, onRoads };
}
