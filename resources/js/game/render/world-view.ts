import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Wind } from '../sim/engine';
import type { GameMap } from '../sim/map';
import { Ground } from './ground';
import { Files, Look, sky } from './look.js';
import { createTerrain, partsOf } from './terrain';
import { Water } from './water';

/** Meters from the eye to the river, and which way the eye lies from it. */
const DISTANCE = 140;
const DIRECTION = new Vector3(-0.42, 0.62, 0.66).normalize();

/** Milliseconds of building before the page gets a turn. */
const WORK_SLICE = 8;

export interface WorldViewOptions {
    /** The visitor asked for reduced motion. */
    calm: boolean;
    onProgress: (done: number, total: number) => void;
    /** The graphics context is gone. Nothing is drawn after this. */
    onLost: () => void;
    /** Nothing calls it until there is picking (0.2.7). */
    onPick: (node: number) => void;
}

export interface WorldView {
    setWind: (wind: Wind) => void;
    /** The node each player has marked, or -1. */
    setMarks: (marks: Int32Array) => void;
    /** Kept up to date while the view runs. */
    stats: {
        fps: number;
        /** How many times quality was lowered. */
        step: number;
        frames: number;
        drawCalls: number;
        triangles: number;
    };
    dispose: () => void;
}

/**
 * Draws the map on the canvas. If a scan is missing it rejects with an error
 * whose message is the file name, and the canvas is still unused, so the same
 * call can be made again. `dispose` gives the graphics context back, which uses
 * the canvas up: the next view needs a new one.
 */
export async function createWorldView(
    canvas: HTMLCanvasElement,
    map: GameMap,
    { calm, onProgress, onLost }: WorldViewOptions,
): Promise<WorldView> {
    let done = 0;
    let hasFailed = false;
    const onPart = () => {
        if (!hasFailed) {
            onProgress(++done, files.all.length + partsOf(map.size));
        }
    };
    const files = new Files(onPart);
    let sliceEnd = 0;
    const rest = async () => {
        if (hasFailed) {
            throw new Error('Loading was given up');
        }

        if (performance.now() > sliceEnd) {
            await new Promise((resolve) => setTimeout(resolve));
            sliceEnd = performance.now() + WORK_SLICE;
        }
    };

    const scene = new Scene();
    const ground = new Ground(map);
    const water = new Water(ground);
    const stones = water.stoneMesh(files);
    let renderer: WebGLRenderer;
    let sun;
    let terrain;

    try {
        [sun, terrain] = await Promise.all([
            sky(files, scene, 'kloofendal_48d_partly_cloudy_puresky', {
                to: 1.15,
                sunPower: 4.2,
                light: 1,
                back: 0.85,
                map: 4096,
            }),
            createTerrain(ground, files, rest, onPart, water),
            files.ready(),
        ]);
        renderer = new WebGLRenderer({
            canvas,
            antialias: false,
            powerPreference: 'high-performance',
        });
    } catch (error) {
        hasFailed = true;
        files.dispose();

        throw error;
    }

    scene.add(...terrain, stones);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.info.autoReset = false;

    const camera = new PerspectiveCamera(34, 1, 1, 9000);
    const target = riverNearMiddle(ground);
    camera.position.copy(target).addScaledVector(DIRECTION, DISTANCE);
    camera.position.y = Math.max(
        camera.position.y,
        ground.height(camera.position.x, camera.position.z) + 6,
    );
    camera.lookAt(target);
    sun.spread(DISTANCE * 1.2);
    sun.follow(target);

    const frame = canvas.parentElement ?? canvas;
    const resize = () => {
        const { width, height } = frame.getBoundingClientRect();
        // The camera pass works at half size, so it needs two pixels.
        renderer.setSize(Math.max(2, width), Math.max(2, height), false);
        camera.aspect = Math.max(2, width) / Math.max(2, height);
        camera.updateProjectionMatrix();
    };
    resize();

    const look = new Look(renderer, scene, camera, {
        lamp: sun,
        fog: 0.0006,
        fogTop: 90,
        fogColor: '#ffffff',
        exposure: 1.3,
        contrast: 1.12,
        aoSize: 1.3,
        bloom: 0.13,
        saturation: 1.02,
        shaft: 0.7,
        vignette: 0.24,
        grain: 0.025,
        steps: 12,
        fill: 0.7,
    });
    renderer.shadowMap.autoUpdate = false;

    // Upload one scan at a time, so the first frame does not hold up the page.
    for (const scan of files.scans) {
        renderer.initTexture(scan);
        await rest();
    }

    const stats = { fps: 0, step: 0, frames: 0, drawCalls: 0, triangles: 0 };
    let counted = 0;
    let countedSince = performance.now();
    renderer.setAnimationLoop((now) => {
        renderer.shadowMap.needsUpdate = stats.frames % 3 === 0;
        renderer.info.reset();

        if (!calm) {
            water.time.value = now / 1000;
        }

        look.render();
        stats.frames++;
        stats.drawCalls = renderer.info.render.calls;
        stats.triangles = renderer.info.render.triangles;

        if (++counted === 60) {
            stats.fps = Math.round(60000 / (now - countedSince));
            counted = 0;
            countedSince = now;
        }
    });

    const resizes = new ResizeObserver(resize);
    resizes.observe(frame);
    const lose = () => {
        renderer.setAnimationLoop(null);
        onLost();
    };
    canvas.addEventListener('webglcontextlost', lose);

    return {
        // Nothing bends in the wind until there are plants (0.2.8).
        setWind: () => {},
        // The marker comes with picking (0.2.7).
        setMarks: () => {},
        stats,
        dispose: () => {
            canvas.removeEventListener('webglcontextlost', lose);
            resizes.disconnect();
            renderer.setAnimationLoop(null);

            for (const mesh of terrain) {
                mesh.geometry.dispose();
                mesh.material.dispose();
            }

            stones.geometry.dispose();
            stones.material.dispose();
            stones.dispose();
            water.dispose();
            sun.dispose();
            files.dispose();
            look.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}

function riverNearMiddle(ground: Ground): Vector3 {
    const { flow } = ground.map;
    let nearest = new Vector3(ground.width / 2, 0, ground.depth / 2);
    let shortest = Infinity;

    for (let node = 0; node < flow.length; node++) {
        const { x, z } = ground.position(node);
        const distance = Math.hypot(x - ground.width / 2, z - ground.depth / 2);

        if (flow[node] > 0 && distance < shortest) {
            shortest = distance;
            nearest = new Vector3(x, ground.waterLevel(x, z), z);
        }
    }

    return nearest;
}
