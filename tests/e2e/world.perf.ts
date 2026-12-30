import { loadavg } from 'node:os';
import { expect, test } from '@playwright/test';
import {
    drag,
    expectOtherNode,
    expectSameNode,
    longestGap,
    openValley,
    spot,
} from './valley';
import { openWorkbench, serveModules } from './workbench';

// These need a real graphics card and a window that can be seen. CI has neither,
// so run them by hand: npm run test:perf
test.describe.configure({ timeout: 120_000 });
test.use({
    // Recording a trace films the window, which costs frames.
    trace: 'off',
    // A window that another one covers would be slowed down on purpose.
    launchOptions: { args: ['--disable-backgrounding-occluded-windows'] },
});

test('mouse, wheel, pinch and keys each move the camera', async ({ page }) => {
    await openValley(page);
    const { x, y } = await spot(page);
    const pick = async () => {
        // The camera glides on for a moment.
        await page.waitForTimeout(1500);
        await page.mouse.click(x, y);
    };
    // One press moves less than the way between two nodes.
    const press = async (key: string) => {
        for (let i = 0; i < 5; i++) {
            await page.keyboard.press(key);
        }
    };
    let node = await expectOtherNode(page, pick, 'None');

    await test.step('drag', async () => {
        await drag(page, { x, y }, 'left');
        // A drag is not a click.
        await expectSameNode(page, node);
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('right drag', async () => {
        await drag(page, { x, y }, 'right');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('shift drag', async () => {
        await page.keyboard.down('Shift');
        await drag(page, { x, y }, 'left');
        await page.keyboard.up('Shift');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('wheel', async () => {
        // Zoom goes toward the pointer, so it points somewhere else.
        await page.mouse.move(x + 120, y - 60);
        await page.mouse.wheel(0, 600);
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('pinch on a trackpad', async () => {
        // A trackpad sends a wheel with Ctrl, without any key press.
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: x + 120,
            y: y - 60,
            deltaX: 0,
            deltaY: -60,
            modifiers: 2,
        });
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('arrow key', async () => {
        await press('ArrowLeft');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('shift and arrow key', async () => {
        await press('Shift+ArrowLeft');
        await expectOtherNode(page, pick, node);
    });
});

test('the page stays responsive at top speed with the picture', async ({
    page,
}, testInfo) => {
    await openValley(page);
    const tick = page.getByTestId('tick');
    await page.getByRole('button', { name: 'Top speed' }).click();
    await expect
        .poll(async () => Number(await tick.innerText()))
        .toBeGreaterThan(10_000);

    const longest = await longestGap(page);
    testInfo.annotations.push({
        type: 'longest gap between frames',
        description: `${longest.toFixed(1)} ms`,
    });
    console.log(`Longest gap between frames: ${longest.toFixed(1)} ms`);
    expect(longest, 'longest gap in ms').toBeLessThan(100);
});

test.describe('speed', () => {
    test.use({ viewport: null });

    test('a 60-second flight over the huge map stays at 60 frames per second', async ({
        page,
    }, testInfo) => {
        const session = await page.context().newCDPSession(page);
        const { windowId } = await session.send('Browser.getWindowForTarget');
        await session.send('Browser.setWindowBounds', {
            windowId,
            bounds: { windowState: 'maximized' },
        });
        const server = await serveModules();

        try {
            await openWorkbench(page, server, 256);
            await page.bringToFront();
            const load = () =>
                loadavg()
                    .map((value) => value.toFixed(1))
                    .join(', ');
            const before = load();
            const flight = await page.evaluate(fly);
            const after = load();
            const report = [
                `average ${flight.average.toFixed(1)} frames per second`,
                `slowest second ${flight.slowest} frames`,
                `longest gap ${flight.longest.toFixed(1)} ms`,
                `quality steps used ${flight.step} of 4`,
                `draw calls ${flight.drawCalls.mean.toFixed(0)} on average, ${flight.drawCalls.most} at most`,
                `triangles ${(flight.triangles.mean / 1e6).toFixed(2)} million on average, ${(flight.triangles.most / 1e6).toFixed(2)} at most`,
                `picture ${flight.start.join(' by ')} pixels at first, ${flight.end.join(' by ')} at the end`,
                `load average ${before} before, ${after} after (1, 5, 15 minutes)`,
            ].join('\n');
            console.log(report);
            testInfo.annotations.push({ type: 'speed', description: report });

            // A 60 Hz screen measures a hair above or below 60.
            expect.soft(Math.round(flight.average)).toBeGreaterThanOrEqual(60);
            expect.soft(flight.slowest).toBeGreaterThanOrEqual(50);
        } finally {
            await server.close();
        }
    });
});

/** Runs in the page: the same way over the map every time, by the clock. */
async function fly() {
    // Meters of the huge map.
    const [WIDTH, DEPTH] = [1022, 883];
    const FLIGHT = 60_000;
    const WARM_UP = 5000;
    const bench = window.workbench;
    const canvas = document.querySelector('canvas')!;
    const start = [canvas.width, canvas.height];
    const frames: number[] = [];
    const drawCalls: number[] = [];
    const triangles: number[] = [];
    const begin = performance.now() + WARM_UP;

    // One round over the whole map, near and far, low and high.
    bench.fly = ({ target, eye }, now) => {
        const part = Math.min(1, Math.max(0, (now - begin) / FLIGHT));
        const round = part * Math.PI * 2;
        const distance = 140 - Math.cos(round * 3) * 105;
        const tilt = 1.1 + Math.cos(round * 2) * 0.2;
        const turn = round * 1.5;
        target.x = WIDTH * (0.5 + 0.36 * Math.cos(round));
        target.z = DEPTH * (0.5 + 0.36 * Math.sin(round));
        eye.position.set(
            target.x + Math.sin(turn) * Math.sin(tilt) * distance,
            target.y + Math.cos(tilt) * distance,
            target.z + Math.cos(turn) * Math.sin(tilt) * distance,
        );
    };

    await new Promise<void>((resolve) => {
        const frame = (now: number) => {
            if (now >= begin) {
                frames.push(now);
                drawCalls.push(bench.view.stats.drawCalls);
                triangles.push(bench.view.stats.triangles);
            }

            if (now < begin + FLIGHT) {
                requestAnimationFrame(frame);
            } else {
                resolve();
            }
        };
        requestAnimationFrame(frame);
    });

    // The fewest frames in any second, wherever that second begins.
    let slowest = Infinity;
    let end = 0;

    for (let i = 0; frames[i] + 1000 <= frames[frames.length - 1]; i++) {
        while (frames[end] < frames[i] + 1000) {
            end++;
        }

        slowest = Math.min(slowest, end - i);
    }

    const summary = (values: number[]) => ({
        mean: values.reduce((sum, value) => sum + value, 0) / values.length,
        most: Math.max(...values),
    });

    return {
        average:
            ((frames.length - 1) * 1000) /
            (frames[frames.length - 1] - frames[0]),
        slowest,
        longest: Math.max(...frames.slice(1).map((now, i) => now - frames[i])),
        step: bench.view.stats.step,
        drawCalls: summary(drawCalls),
        triangles: summary(triangles),
        start,
        end: [canvas.width, canvas.height],
    };
}
