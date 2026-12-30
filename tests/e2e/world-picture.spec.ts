import { expect, test } from '@playwright/test';
import {
    expectOtherNode,
    opening,
    openValley,
    pickedNode,
    spot,
} from './valley';
import { openWorkbench, serveModules } from './workbench';

// Draws without a graphics card, as in CI, so the window is small. With reduced
// motion the camera stops at once, because every frame is slow.
test.use({
    viewport: { width: 400, height: 500 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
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
    expect(problems).toEqual([]);
});

test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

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
    await page.addInitScript(() => {
        const canvases = HTMLCanvasElement.prototype as {
            getContext: (this: HTMLCanvasElement, ...all: unknown[]) => unknown;
        };
        const create = canvases.getContext;
        canvases.getContext = function (...all) {
            const context = create.apply(this, all);

            // The page also tries WebGL on a canvas that is never shown.
            if (this.isConnected && context instanceof WebGL2RenderingContext) {
                setTimeout(() =>
                    context.getExtension('WEBGL_lose_context')!.loseContext(),
                );
            }

            return context;
        };
    });

    await page.goto('/world');
    const lost = page.getByText(
        'The picture was lost. Reload to bring it back.',
    );
    await expect(lost).toBeVisible({ timeout: 60_000 });
    // The rest of the loading must not hide it again.
    await page.waitForTimeout(3000);
    await expect(lost).toBeVisible();
});

test('leaving the valley frees all graphics memory', async ({ page }) => {
    const server = await serveModules();

    try {
        await openWorkbench(page, server, 128);
        const [before, after] = await page.evaluate(async () => {
            const bench = window.workbench;

            while (bench.view.stats.frames < 3) {
                await new Promise(requestAnimationFrame);
            }

            const drawn = { ...bench.memory };
            bench.view.dispose();

            return [drawn, { ...bench.memory }];
        });

        expect(before.geometries).toBeGreaterThan(0);
        expect(before.textures).toBeGreaterThan(0);
        expect(after).toEqual({ geometries: 0, textures: 0 });
    } finally {
        await server.close();
    }
});
