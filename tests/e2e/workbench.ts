import type { Page } from '@playwright/test';
import type { Scene } from 'three';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

type Camera = typeof import('../../resources/js/game/render/camera');
type Look = typeof import('../../resources/js/game/render/look.js');
type View = typeof import('../../resources/js/game/render/world-view');
type WaterModule = typeof import('../../resources/js/game/render/water');
type Client = typeof import('../../resources/js/game/worker/client');
type MapCamera = InstanceType<Camera['MapCamera']>;
type WaterOf = InstanceType<WaterModule['Water']>;

/** What tests can reach of a picture that runs outside the game's page. */
export interface Workbench {
    view: Awaited<ReturnType<View['createWorldView']>>;
    /** What three.js counts as still in graphics memory. */
    memory: { geometries: number; textures: number };
    /** The camera of the running picture. */
    camera: MapCamera;
    /** The water of the running picture. */
    water: WaterOf;
    /** Every node that a click picked. */
    picked: number[];
    /** Runs before every frame, and may put the eye anywhere. */
    fly: ((camera: MapCamera, now: number) => void) | null;
    /** Everything in the running picture. */
    scene: Scene;
    /** Skips the slow part of a frame, for tests that only count frames. */
    drawsNothing: boolean;
}

declare global {
    interface Window {
        workbench: Workbench;
        /** Only there after `holdFrames`. */
        runFrames: (count: number, milliseconds: number) => void;
    }
}

/**
 * Serves the game's own modules, without the page around them, so a test can
 * reach the camera and the counters while the page keeps no door for tests.
 */
export function serveModules(): Promise<ViteDevServer> {
    const root = `${import.meta.dirname}/../..`;

    // The project's own settings would tell Laravel that `npm run dev` runs.
    return createServer({
        configFile: false,
        root,
        cacheDir: `${root}/node_modules/.vite-workbench`,
        logLevel: 'error',
        optimizeDeps: { noDiscovery: true },
        resolve: { alias: { '@': `${root}/resources/js` } },
        server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    }).then((server) => server.listen());
}

/** Opens a page with nothing but a canvas, which can import the modules. */
export async function openCanvas(
    page: Page,
    server: ViteDevServer,
): Promise<void> {
    const url = `${server.resolvedUrls!.local[0]}workbench`;
    await page.route(url, (route) =>
        route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><body style="margin: 0"><div style="position: fixed; inset: 0"><canvas style="width: 100%; height: 100%"></canvas></div>',
        }),
    );
    await page.goto(url);
}

/**
 * Frames of the page wait until the test runs them, and it tells how long each
 * one took. The clock of the frames starts at 0. Call it before the page opens.
 */
export function holdFrames(page: Page): Promise<unknown> {
    return page.addInitScript(() => {
        const waiting: FrameRequestCallback[] = [];
        let now = 0;
        window.requestAnimationFrame = (run) => waiting.push(run);
        window.runFrames = (count, milliseconds) => {
            for (let i = 0; i < count; i++) {
                now += milliseconds;
                waiting.splice(0).forEach((run) => run(now));
            }
        };
    });
}

/** Opens the picture over the whole window, with the engine beside it. */
export async function openWorkbench(
    page: Page,
    server: ViteDevServer,
    size: 128 | 192 | 256,
    map?: 'grounds',
): Promise<void> {
    await openCanvas(page, server);
    await page.evaluate(
        async ({ size, map }) => {
            const from = '/resources/js/game';
            const { MapCamera } = (await import(
                `${from}/render/camera.ts`
            )) as Camera;
            const { Look } = (await import(`${from}/render/look.js`)) as Look;
            const { Water } = (await import(
                `${from}/render/water.ts`
            )) as WaterModule;
            const { createWorldView } = (await import(
                `${from}/render/world-view.ts`
            )) as View;
            const { openSim } = (await import(
                `${from}/worker/client.ts`
            )) as Client;
            const bench = {
                fly: null,
                picked: [] as number[],
            } as unknown as Workbench;
            window.workbench = bench;

            const cameras = MapCamera.prototype as {
                update: (this: MapCamera) => void;
            };
            const update = cameras.update;
            cameras.update = function () {
                bench.camera = this;
                bench.fly?.(this, performance.now());
                update.call(this);
            };
            const waters = Water.prototype as {
                stoneMesh: (
                    this: WaterOf,
                    ...files: Parameters<WaterOf['stoneMesh']>
                ) => ReturnType<WaterOf['stoneMesh']>;
            };
            const stoneMesh = waters.stoneMesh;
            waters.stoneMesh = function (...files) {
                bench.water = this;

                return stoneMesh.apply(this, files);
            };
            const looks = Look.prototype as unknown as {
                renderer: { info: { memory: Workbench['memory'] } };
                scene: Scene;
                render: (this: typeof looks) => void;
            };
            const render = looks.render;
            looks.render = function () {
                bench.memory = this.renderer.info.memory;
                bench.scene = this.scene;

                if (!bench.drawsNothing) {
                    render.call(this);
                }
            };

            await new Promise<void>((resolve, reject) => {
                const sim = openSim((reply) => {
                    if (reply.type === 'ready') {
                        createWorldView(
                            document.querySelector('canvas')!,
                            reply.map,
                            {
                                calm: matchMedia(
                                    '(prefers-reduced-motion: reduce)',
                                ).matches,
                                onProgress: () => {},
                                onLost: () => {},
                                onPick: (node) => bench.picked.push(node),
                                onHover: () => {},
                                onTurn: () => {},
                            },
                        ).then((view) => {
                            bench.view = view;
                            resolve();
                        }, reject);
                    } else if (reply.type === 'snapshot') {
                        bench.view?.setWind(reply.wind);
                    }
                });
                sim.send({ type: 'start', seed: 1, size, map });
            });
        },
        { size, map },
    );
}
