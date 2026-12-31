import { loadavg } from 'node:os';
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import type { InstancedMesh } from 'three';
import {
    drag,
    expectOtherNode,
    expectSameNode,
    longestGap,
    openValley,
    spot,
} from './valley';
import { openWorkbench, serveModules } from './workbench';

declare global {
    interface Window {
        /** What was seen of the settlers of `walk` until now. */
        crowd: () => Record<
            | 'inside'
            | 'near'
            | 'middle'
            | 'far'
            | 'walking'
            | 'loaded'
            // Seconds with a crowd near the camera, and changed roads.
            | 'busy'
            | 'changes',
            number
        >;
    }
}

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
        await measure(page, testInfo, async () => ({
            flight: await page.evaluate(fly, {
                milliseconds: 60_000,
                // One round over the whole map.
                middle: [WIDTH / 2, DEPTH / 2],
                reach: [WIDTH * 0.36, DEPTH * 0.36],
            }),
        }));
    });

    test('1,000 walking settlers stay at 60 frames per second', async ({
        page,
    }, testInfo) => {
        const { seen } = await measure(page, testInfo, async () => {
            await page.evaluate(walk, { count: CROWD, town: TOWN });
            const flight = await page.evaluate(fly, {
                milliseconds: 30_000,
                middle: [TOWN[0], TOWN[1] + 60],
                reach: [40, 40],
                town: TOWN,
            });
            const seen = await page.evaluate(() => window.crowd());

            return {
                flight,
                seen,
                report: [
                    `settlers ${CROWD}, ${seen.loaded} with a load, ${seen.walking.toFixed(0)} of them moving on average`,
                    `in the picture ${seen.inside.toFixed(0)} on average: ${seen.near.toFixed(0)} nearer than 60 m, ${seen.middle.toFixed(0)} to 150 m, ${seen.far.toFixed(0)} farther`,
                    `seconds with 100 or more of them nearer than 60 m ${seen.busy.toFixed(1)}`,
                    'one road was removed and one became a donkey road',
                ],
            };
        });

        expect.soft(seen.loaded).toBe(CROWD / 2);
        expect.soft(seen.changes).toBe(2);
        expect.soft(seen.inside).toBeGreaterThanOrEqual(300);
        expect.soft(seen.busy).toBeGreaterThanOrEqual(10);
        expect.soft(seen.near).toBeGreaterThan(0);
        expect.soft(seen.middle).toBeGreaterThan(0);
        expect.soft(seen.far).toBeGreaterThan(0);
    });
});

/** Meters of the huge map. */
const [WIDTH, DEPTH] = [1022, 883];

/** Settlers in the speed test. */
const CROWD = 1000;

/** Where the huge map has the most room for a busy town, in meters. */
const TOWN = [560, 166];

/** Opens the huge map over the whole screen, and reports how fast it was drawn. */
async function measure<
    Result extends {
        flight: Awaited<ReturnType<typeof fly>>;
        report?: string[];
    },
>(page: Page, testInfo: TestInfo, run: () => Promise<Result>): Promise<Result> {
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
        const result = await run();
        const after = load();
        const { flight, report: more = [] } = result;
        const report = [
            `average ${flight.average.toFixed(1)} frames per second`,
            `slowest second ${flight.slowest} frames`,
            `longest gap ${flight.longest.toFixed(1)} ms`,
            `quality steps used ${flight.step} of 4`,
            `draw calls ${flight.drawCalls.mean.toFixed(0)} on average, ${flight.drawCalls.most} at most`,
            `triangles ${(flight.triangles.mean / 1e6).toFixed(2)} million on average, ${(flight.triangles.most / 1e6).toFixed(2)} at most`,
            `picture ${flight.start.join(' by ')} pixels at first, ${flight.end.join(' by ')} at the end`,
            `load average ${before} before, ${after} after (1, 5, 15 minutes)`,
            ...more,
        ].join('\n');
        console.log(report);
        testInfo.annotations.push({ type: 'speed', description: report });

        // A 60 Hz screen measures a hair above or below 60.
        expect.soft(Math.round(flight.average)).toBeGreaterThanOrEqual(60);
        expect.soft(flight.slowest).toBeGreaterThanOrEqual(50);

        return result;
    } finally {
        await server.close();
    }
}

/**
 * Runs in the page: puts settlers on roads, where they go to and fro. Around `town`
 * roads are as short and as many as the rules allow, and others pass through. Beyond
 * it roads have 4 steps. Every other settler has a load. The engine has no way to get so many so
 * soon, so this moves them as it would, ten times in a second. On the way one road
 * is removed, and another one gets a donkey.
 */
async function walk({ count, town }: { count: number; town: number[] }) {
    const from = '/resources/js/game';
    const { testValley } = (await import(
        `${from}/sim/test-valley.ts`
    )) as typeof import('../../resources/js/game/sim/test-valley');
    const {
        groundRefusal,
        nodesAlong,
        noFlags,
        noRoads,
        walkingTicks,
        withDonkeyRoad,
        withoutRoadsAt,
        withRoad,
    } = (await import(
        `${from}/sim/roads.ts`
    )) as typeof import('../../resources/js/game/sim/roads');
    const { GOODS, KINDS } = (await import(
        `${from}/sim/goods.ts`
    )) as typeof import('../../resources/js/game/sim/goods');
    const { Ground } = (await import(
        `${from}/render/ground.ts`
    )) as typeof import('../../resources/js/game/render/ground');
    const { view } = window.workbench;
    const map = testValley(256);
    const ground = new Ground(map);
    const { size, height } = map;
    const farFrom = (node: number) => {
        const { x, z } = ground.position(node);

        return Math.hypot(x - town[0], z - town[1]);
    };
    let network = { map, flags: noFlags(size), roads: noRoads(size) };
    const roads: number[][] = [];
    /** Builds a road if the land allows it, and tells where it ends. */
    const build = (start: number, steps: number[]): number => {
        const nodes = nodesAlong(size, start, steps);
        const isFree = nodes.every(
            (node, i) =>
                node !== -1 &&
                !groundRefusal(map, node) &&
                (i === 0 || Math.abs(height[node] - height[nodes[i - 1]]) <= 8),
        );
        const isNew = network.roads[nodes[1]] === 0;

        if (isFree && isNew && roads.length < count) {
            const flags = network.flags.slice();
            flags[start] = 0;
            network = withRoad({ ...network, flags }, 0, start, steps);
            roads.push(nodes);
        }

        return isFree ? nodes[steps.length] : -1;
    };

    const nearest = (nodes: number[]) =>
        nodes.sort((a, b) => farFrom(a) - farFrom(b));
    const all = nearest(
        [...map.height.keys()].filter(
            // Not at the edge, where a road could leave the map.
            (node) => node % size > 5 && node % size < size - 5,
        ),
    );
    const flags = new Set([all.find((node) => !groundRefusal(map, node))!]);

    // The set grows on the way.
    for (const flag of flags) {
        for (const direction of [1, 2, 3, 4, 5, 6]) {
            const end = nodesAlong(size, flag, [direction, direction])[2];

            if (
                farFrom(end) < 45 &&
                build(flag, [direction, direction]) !== -1
            ) {
                flags.add(end);
            }
        }
    }

    const inTown = roads.length;
    // One more on every other of them, who passes through on his way home.
    roads.push(...roads.filter((_, i) => i % 2));
    const passing = roads.length;

    for (const node of all.filter((one) => farFrom(one) > 60)) {
        const nodes = nodesAlong(size, node, [1, 1, 1, 1]);

        if (nodes.every((one) => network.roads[one] === 0)) {
            build(node, [1, 1, 1, 1]);
        }
    }

    let tick = 0;
    let walkers = roads.map((nodes, i) => {
        const at = i % (nodes.length - 1);
        const isPassing = i >= inTown && i < passing;

        return {
            nodes,
            carrier: {
                id: i,
                kind: KINDS.indexOf('helper'),
                player: 0,
                road: isPassing ? -1 : nodes[nodes.length >> 1],
                from: nodes[at],
                to: nodes[at + 1],
                start: -(i % 20),
                ticks: 20,
                load:
                    i % 2
                        ? {
                              kind: (i >> 1) % Object.keys(GOODS).length,
                              target: nodes[0],
                          }
                        : null,
                goal: isPassing ? -1 : nodes[nodes.length - 1],
            },
        };
    });
    view.setFlags(network.flags);
    view.setRoads(network.flags, network.roads);
    let changes = 0;
    /** Changes the road of this settler, and the picture hears of it. */
    const change = (i: number, isRemoved: boolean) => {
        const { nodes, carrier } = walkers[i];
        const { road } = carrier;
        network = {
            ...network,
            roads: isRemoved
                ? withoutRoadsAt(network, road)
                : withDonkeyRoad(network.roads, nodes, true),
        };
        walkers = isRemoved
            ? walkers.with(i, {
                  nodes,
                  carrier: { ...carrier, road: -1, goal: -1 },
              })
            : [
                  ...walkers,
                  {
                      nodes,
                      carrier: {
                          ...carrier,
                          id: walkers.length,
                          kind: KINDS.indexOf('donkey'),
                          load: null,
                      },
                  },
              ];
        view.setRoads(network.flags, network.roads);
        changes++;
    };
    const tell = () => {
        tick++;

        // While the camera is over the town.
        if (tick === 190) {
            change(inTown >> 1, true);
        } else if (tick === 230) {
            change(inTown >> 2, false);
        }

        walkers = walkers.map((one) => {
            const { nodes, carrier } = one;

            if (tick < carrier.start + carrier.ticks) {
                return one;
            }

            const { from: last, to } = carrier;
            const [before, at] = [last, to].map((node) => nodes.indexOf(node));
            const end = nodes.length - 1;
            const next =
                nodes[at + (at === 0 || (at < end && at > before) ? 1 : -1)];

            return {
                nodes,
                carrier: {
                    ...carrier,
                    from: to,
                    to: next,
                    start: tick,
                    ticks: walkingTicks(map, to, next),
                    goal:
                        carrier.road === -1
                            ? -1
                            : nodes[nodes.indexOf(next) > at ? end : 0],
                },
            };
        });
        view.setTraffic({
            tick,
            carriers: walkers.map(({ carrier }) => carrier),
            goods: [],
            flags: network.flags,
            roads: network.roads,
        });
    };
    tell();
    setInterval(tell, 100);

    // Who is inside the picture, by what is really drawn.
    const samples: number[][] = [];
    // `fly` warms up for as long.
    const begin = performance.now() + 5000;
    setInterval(() => {
        if (performance.now() < begin) {
            return;
        }

        const { scene, camera } = window.workbench;
        const { eye } = camera;
        const spot = eye.position.clone();
        const found = [0, 0, 0, 0];
        scene.traverse((part) => {
            const mesh = part as InstancedMesh;

            if (!mesh.geometry?.attributes.aGait) {
                return;
            }

            for (let i = 0; i < mesh.count; i++) {
                spot.fromArray(mesh.instanceMatrix.array, i * 16 + 12);
                const far = spot.distanceTo(eye.position);
                found[3] +=
                    mesh.geometry.attributes.aGait.getY(i) > 0.5 ? 1 : 0;
                spot.y += 0.9;
                spot.project(eye);

                if (Math.max(...[spot.x, spot.y, spot.z].map(Math.abs)) < 1) {
                    found[far < 60 ? 0 : far < 150 ? 1 : 2]++;
                }
            }
        });
        samples.push(found);
    }, 250);
    window.crowd = () => {
        const [near, center, far, walking] = [0, 1, 2, 3].map(
            (i) =>
                samples.reduce((sum, one) => sum + one[i], 0) / samples.length,
        );

        return {
            near,
            middle: center,
            far,
            inside: near + center + far,
            walking,
            loaded: walkers.filter(({ carrier }) => carrier.load).length,
            busy: samples.filter(([one]) => one >= 100).length / 4,
            changes,
        };
    };
}

/** Runs in the page: the same way over the map every time, by the clock. */
async function fly({
    milliseconds,
    middle,
    reach,
    town,
}: {
    milliseconds: number;
    middle: number[];
    /** Meters from there, to each side. */
    reach: number[];
    /** Where the camera stays for almost half of the time, 46 m away. */
    town?: number[];
}) {
    const WARM_UP = 5000;
    const bench = window.workbench;
    const canvas = document.querySelector('canvas')!;
    const start = [canvas.width, canvas.height];
    const frames: number[] = [];
    const drawCalls: number[] = [];
    const triangles: number[] = [];
    const begin = performance.now() + WARM_UP;

    const mix = (a: number, b: number, share: number) => a + (b - a) * share;

    // One round, near and far, low and high.
    bench.fly = ({ target, eye }, now) => {
        const part = Math.min(1, Math.max(0, (now - begin) / milliseconds));
        const round = part * Math.PI * 2;
        // From 0 to 1 and back, without a jolt.
        const near = town
            ? Math.min(1, Math.max(0, 2.6 - Math.abs(part - 0.5) * 8))
            : 0;
        const share = near * near * (3 - 2 * near);
        const distance = mix(140 - Math.cos(round * 3) * 105, 46, share);
        const tilt = mix(1.1 + Math.cos(round * 2) * 0.2, 0.75, share);
        const turn = round * 1.5;
        const [x, z] = town ?? middle;
        target.x = mix(middle[0] + reach[0] * Math.cos(round), x, share);
        target.z = mix(middle[1] + reach[1] * Math.sin(round), z, share);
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

            if (now < begin + milliseconds) {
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
