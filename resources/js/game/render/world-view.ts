import {
    MeshBasicMaterial,
    Scene,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three';
import type { Wind } from '../sim/engine';
import type { GameMap } from '../sim/map';
import type { Flags, Roads } from '../sim/roads';
import { Buildings } from './buildings';
import { MapCamera, SAMPLE_OPENING } from './camera';
import { Ground } from './ground';
import { Files, Look, sky } from './look.js';
import { People } from './people';
import type { Traffic } from './people';
import { Picking } from './picking';
import type { PickedBy } from './picking';
import { createPlants } from './plants';
import { Quality } from './quality';
import { FlagMeshes, RoadPicture, RoadPreview } from './roads';
import type { Preview } from './roads';
import { createTerrain, harborPosts, partsOf, simplifyFar } from './terrain';
import { Water } from './water';

/**
 * Shadows reach further when the eye is further away, in steps of this many
 * meters. A smooth change would make their edges crawl.
 */
const SHADOW_STEP = 40;

/** Milliseconds after opening in which slow frames do not lower quality. */
const SETTLE = 4000;

/** Smaller turns of the view are not told. */
const TURN_STEP = Math.PI / 12;

/** Milliseconds of building before the page gets a turn. */
const WORK_SLICE = 8;

export interface WorldViewOptions {
    /** The visitor asked for reduced motion. */
    calm: boolean;
    /** The map is the sample with every ground, which opens from another side. */
    isSample?: boolean;
    onProgress: (done: number, total: number) => void;
    /**
     * The graphics context is gone. Nothing is drawn after this. It may run
     * before the view is there.
     */
    onLost: () => void;
    /** The visitor picked a node by mouse, finger or keyboard. */
    onPick: (node: number, by: PickedBy) => void;
    /** A mouse or pen now points at this node. */
    onHover: (node: number) => void;
    /**
     * The view has turned: by how much a direction on the map is turned on the
     * screen, in radians clockwise. It also tells how it opens.
     */
    onTurn: (turn: number) => void;
}

export interface WorldView {
    setWind: (wind: Wind) => void;
    /** The node to keep marked, or -1. */
    setMark: (node: number) => void;
    /** The flags to draw. */
    setFlags: (flags: Flags) => void;
    /** The roads to draw, and the flags where they end. */
    setRoads: (flags: Flags, roads: Roads) => void;
    setPreview: (preview: Preview | null) => void;
    /** Call it for every tick that is told, also when only the tick changed. */
    setTraffic: (traffic: Traffic) => void;
    /** Moves the view to a node. */
    lookAt: (node: number) => void;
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
    {
        calm,
        isSample,
        onProgress,
        onLost,
        onPick,
        onHover,
        onTurn,
    }: WorldViewOptions,
): Promise<WorldView> {
    let done = 0;
    let hasFailed = false;
    const onPart = () => {
        if (!hasFailed) {
            // All plants together count as one part.
            onProgress(++done, files.all.length + partsOf(map.size) + 1);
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
    // Few and small, so they stay as they are at any distance.
    const props = [water.stoneMesh(files), ...harborPosts(ground, files)];
    const flagMeshes = new FlagMeshes(ground, files);
    const people = new People(ground, calm);
    const buildings = new Buildings(ground, files, flagMeshes.time);
    const roads = new RoadPicture(ground);
    // Uploaded and freed together with the scans.
    files.scans.push(roads.picture);
    const preview = new RoadPreview(ground);
    let renderer: WebGLRenderer;
    let sun;
    let terrain;
    let plants;

    try {
        [sun, terrain, plants] = await Promise.all([
            sky(files, scene, 'kloofendal_48d_partly_cloudy_puresky', {
                to: 1.15,
                sunPower: 4.2,
                light: 1,
                back: 0.85,
                map: 4096,
            }),
            createTerrain(ground, files, rest, onPart, water, roads),
            createPlants(ground, water, files, calm, rest, roads).then(
                (built) => {
                    onPart();

                    return built;
                },
            ),
            files.ready(),
        ]);
        renderer = new WebGLRenderer({
            canvas,
            // Not see-through, or the screen has to mix it with the page behind
            // it in every frame. three.js cannot ask for that itself.
            context: canvas.getContext('webgl2', {
                alpha: false,
                antialias: false,
                powerPreference: 'high-performance',
            })!,
        });
    } catch (error) {
        hasFailed = true;
        files.dispose();

        throw error;
    }

    let isLost = false;
    const lose = () => {
        isLost = true;
        renderer.setAnimationLoop(null);
        onLost();
    };
    canvas.addEventListener('webglcontextlost', lose);

    // At full sharpness a huge map is too slow on a wide screen.
    const full = Math.min(devicePixelRatio, 1.5);
    const sharpness = 0.8 * full;
    renderer.setPixelRatio(sharpness);
    renderer.info.autoReset = false;

    const view = new MapCamera(
        ground,
        calm,
        canvas,
        isSample ? SAMPLE_OPENING : undefined,
    );
    const camera = view.eye;
    const picking = new Picking({
        canvas,
        eye: camera,
        ground,
        terrain,
        things: {
            hit: (ray) => {
                const hits = [flagMeshes.hit(ray), buildings.hit(ray)];

                return hits.reduce((first, hit) =>
                    first &&
                    hit &&
                    hit.point.distanceTo(ray.origin) >
                        first.point.distanceTo(ray.origin)
                        ? first
                        : (hit ?? first),
                );
            },
        },
        onPick,
        onHover,
    });
    scene.add(
        ...picking.markers,
        ...preview.meshes,
        flagMeshes.group,
        people.group,
    );
    let shadowReach = 0;
    let turn = NaN;
    const move = () => {
        view.update();
        const reach =
            Math.ceil(camera.position.distanceTo(view.target) / SHADOW_STEP) *
            SHADOW_STEP *
            1.2;

        if (reach !== shadowReach) {
            shadowReach = reach;
            sun.spread(reach);
        }

        sun.follow(view.target);

        const { x, z } = camera.position;
        const turned =
            Math.round(
                Math.atan2(x - view.target.x, z - view.target.z) / TURN_STEP,
            ) * TURN_STEP;

        if (turned !== turn) {
            turn = turned;
            onTurn(turn);
        }
    };
    move();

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

    // Upload the meshes too, or each holds up the frame in which it is first seen.
    // They go through a scene of their own that draws nothing, out of sight.
    const upload = new Scene();
    const plain = new MeshBasicMaterial();
    const nowhere = new WebGLRenderTarget(1, 1);
    upload.overrideMaterial = plain;

    for (const mesh of [
        ...terrain,
        ...props,
        ...buildings.meshes,
        ...plants.meshes,
    ]) {
        mesh.frustumCulled = false;
        mesh.geometry.setDrawRange(0, 0);
        upload.add(mesh);
        renderer.setRenderTarget(nowhere);
        renderer.render(upload, camera);
        mesh.geometry.setDrawRange(0, Infinity);
        mesh.frustumCulled = true;
        scene.add(mesh);
        await rest();
    }

    renderer.setRenderTarget(null);
    nowhere.dispose();
    plain.dispose();

    const quality = new Quality(
        [
            () => renderer.setPixelRatio(Math.min(1, sharpness)),
            () => (look.o.steps = 6),
            () => plants.thin(),
            () => renderer.setPixelRatio(0.8 * Math.min(1, full)),
        ],
        performance.now() + SETTLE,
    );
    const restartCount = () => quality.restart();
    document.addEventListener('visibilitychange', restartCount);
    const stats = { fps: 0, step: 0, frames: 0, drawCalls: 0, triangles: 0 };
    renderer.setAnimationLoop((now) => {
        renderer.shadowMap.needsUpdate = stats.frames % 3 === 0;
        renderer.info.reset();

        if (!calm) {
            water.time.value = now / 1000;
            flagMeshes.time.value = now / 1000;
        }

        move();
        simplifyFar(terrain, camera.position);
        plants.update(camera.position, now);
        picking.update();
        preview.update(camera.position);
        people.update(camera.position, now);
        look.render();
        stats.frames++;
        stats.drawCalls = renderer.info.render.calls;
        stats.triangles = renderer.info.render.triangles;

        if (document.visibilityState === 'visible') {
            quality.frame(now);
            stats.fps = quality.fps;
            stats.step = quality.step;
        }
    });

    const resizes = new ResizeObserver(resize);
    resizes.observe(frame);

    // Lost while loading, so the loop must not start.
    if (isLost) {
        renderer.setAnimationLoop(null);
    }

    return {
        setWind: (wind) => plants.setWind(wind),
        setMark: (node) => picking.setMark(node),
        setFlags: (flags) => flagMeshes.show(flags),
        setRoads: (flags, all) => roads.show(flags, all),
        setPreview: (road) => preview.show(road),
        setTraffic: (traffic) => people.tell(traffic, performance.now()),
        lookAt: (node) => view.lookAt(node),
        stats,
        dispose: () => {
            canvas.removeEventListener('webglcontextlost', lose);
            document.removeEventListener('visibilitychange', restartCount);
            resizes.disconnect();
            renderer.setAnimationLoop(null);
            view.dispose();
            picking.dispose();

            for (const mesh of terrain) {
                mesh.geometry.dispose();
                mesh.material.dispose();
            }

            plants.dispose();
            flagMeshes.dispose();
            buildings.dispose();
            preview.dispose();
            people.dispose();

            for (const mesh of props) {
                mesh.geometry.dispose();
                mesh.material.dispose();
                mesh.dispose();
            }

            water.dispose();
            sun.dispose();
            files.dispose();
            look.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}
