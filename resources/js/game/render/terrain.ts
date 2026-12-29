import {
    BufferAttribute,
    BufferGeometry,
    Mesh,
    MeshStandardMaterial,
    Vector2,
} from 'three';
import { neighbour, TERRAIN } from '../sim/map';
import type { GameMap, MapSize } from '../sim/map';
import { noise, ROW_SPACING, smoothstep, SPACING } from './ground';
import type { Ground } from './ground';
import { color, surface } from './look.js';
import type { Files } from './look.js';

/** Node distances along one side of a land square. */
const SQUARE = 32;

/** Every node distance is cut in this many parts, so hills look round. */
const SPLIT = 3;

/** Corners along one side of each loop around the map. */
const LOOP_SIDE = 256;

/** Meters from the map to where the land outside ends, deep in the haze. */
const HORIZON = 6000;

/** Meters outside the map where its kinds of land no longer count. */
const WILD = 60;

/** Corners to place around the map before the page may need a turn. */
const REST_EVERY = 64;

/**
 * Meters the water is drawn below its level. Dry nodes may lie exactly at that
 * level, and there the shoreline would run from node to node in a zigzag.
 */
const DROP = 0.3;

/** The order of the four numbers in `aKind`. Grass is what is left. */
const KINDS = [TERRAIN.marsh, TERRAIN.rock, TERRAIN.shore, TERRAIN.snow];

/** Lets the page do its own work between two pieces, when it is time to. */
export type Rest = () => Promise<void>;

/**
 * Draws the map in squares, so squares outside the picture are skipped, and
 * the land around it. `onPart` runs after each of the `partsOf` pieces.
 */
export async function createTerrain(
    ground: Ground,
    files: Files,
    rest: Rest,
    onPart: () => void,
): Promise<LandMesh[]> {
    const meshes: LandMesh[] = [];
    const land = landMaterial(ground, files);
    const water = waterMaterial();
    const kinds = await kindsOf(ground.map, rest);
    const add = (
        geometry: BufferGeometry,
        material: MeshStandardMaterial,
        castShadow = false,
    ) => {
        const mesh = new Mesh(geometry, material);
        mesh.receiveShadow = true;
        mesh.castShadow = castShadow;
        meshes.push(mesh);
    };

    for (const [column, row] of squaresOf(ground.map.size)) {
        add(landSquare(ground, kinds, column, row), land, true);
        add(waterSquare(ground, column, row), water);
        onPart();
        await rest();
    }

    const surroundings = await buildSurroundings(ground, kinds, rest);
    // Its triangles are too coarse to cast shadows on themselves without ripples.
    add(surroundings.land, land);
    add(surroundings.water, water);
    onPart();

    return meshes;
}

type LandMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

export function partsOf(size: MapSize): number {
    return squaresOf(size).length + 1;
}

/** The first column and row of every land square. */
export function squaresOf(size: MapSize): [column: number, row: number][] {
    const squares: [number, number][] = [];

    for (let row = 0; row < size - 1; row += SQUARE) {
        for (let column = 0; column < size - 1; column += SQUARE) {
            squares.push([column, row]);
        }
    }

    return squares;
}

/**
 * How much of each of `KINDS` every node shows, averaged over the nodes around
 * it, so one kind gives way to the next over several meters.
 */
export async function kindsOf(map: GameMap, rest: Rest): Promise<Float32Array> {
    const count = KINDS.length;
    let kinds = new Float32Array(map.terrain.length * count);
    map.terrain.forEach((terrain, node) => {
        const kind = KINDS.indexOf(terrain);

        if (kind !== -1) {
            kinds[node * count + kind] = 1;
        }
    });

    for (let round = 0; round < 2; round++) {
        const before = kinds;
        kinds = before.slice();

        for (let node = 0; node < map.terrain.length; node++) {
            let nodes = 1;

            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(map.size, node, direction);

                if (other !== -1) {
                    nodes++;

                    for (let kind = 0; kind < count; kind++) {
                        kinds[node * count + kind] +=
                            before[other * count + kind];
                    }
                }
            }

            for (let kind = 0; kind < count; kind++) {
                kinds[node * count + kind] /= nodes;
            }

            if (node % map.size === 0) {
                await rest();
            }
        }
    }

    return kinds;
}

export function landSquare(
    ground: Ground,
    kinds: Float32Array,
    column: number,
    row: number,
): BufferGeometry {
    const [columns, rows] = extent(ground, column, row);
    const corners = new Corners(
        ground,
        kinds,
        (columns * SPLIT + 1) * (rows * SPLIT + 1),
    );

    for (let down = 0; down <= rows * SPLIT; down++) {
        for (let along = 0; along <= columns * SPLIT; along++) {
            const [x, z] = splitPoint(
                column * SPLIT + along,
                row * SPLIT + down,
            );
            corners.add(x, z);
        }
    }

    return corners.geometry(gridIndex(columns, rows, SPLIT));
}

/**
 * The land from the edge of the map to the haze, in ever wider loops, and the
 * sea and river that continue there. The first loop is the edge itself.
 */
export async function buildSurroundings(
    ground: Ground,
    kinds: Float32Array,
    rest: Rest,
): Promise<{ land: BufferGeometry; water: BufferGeometry }> {
    const { size } = ground.map;
    const last = (size - 1) * SPLIT;
    const edge: [number, number][] = [];

    for (let i = 0; i < last * 4; i++) {
        const along = i % last;
        const back = last - along;
        const [column, row] = [
            [along, 0],
            [last, along],
            [back, last],
            [0, back],
        ][Math.floor(i / last)];
        edge.push(splitPoint(column, row));
    }

    const loops = loopDistances();
    const corners = new Corners(
        ground,
        kinds,
        edge.length + loops.length * LOOP_SIDE * 4,
    );

    for (let i = 0; i < edge.length; i++) {
        corners.add(...edge[i]);

        if (i % REST_EVERY === 0) {
            await rest();
        }
    }

    for (const distance of loops) {
        for (let i = 0; i < LOOP_SIDE * 4; i++) {
            const along = (i % LOOP_SIDE) / LOOP_SIDE;
            const back = 1 - along;
            const [across, down] = [
                [along, 0],
                [1, along],
                [back, 1],
                [0, back],
            ][Math.floor(i / LOOP_SIDE)];
            corners.add(
                across * (ground.width + distance * 2) - distance,
                down * (ground.depth + distance * 2) - distance,
            );

            if (i % REST_EVERY === 0) {
                await rest();
            }
        }
    }

    const index: number[] = [];
    let inner = 0;
    let innerSide = last;

    for (let loop = 0; loop < loops.length; loop++) {
        const outer = inner + innerSide * 4;
        const from = index.length;
        stitch(index, inner, innerSide, outer);
        corners.light(index.slice(from), edge.length);
        inner = outer;
        innerSide = LOOP_SIDE;
        await rest();
    }

    const land = corners.geometry(new Uint32Array(index));
    const levels = new Float32Array(corners.places);

    for (let i = 0; i < corners.above.length; i++) {
        levels[i * 3 + 1] -= corners.above[i] + DROP;
    }

    const { above } = corners;
    const wet: number[] = [];

    for (let i = 0; i < index.length; i += 3) {
        const a = index[i];
        const b = index[i + 1];
        const c = index[i + 2];

        if (Math.min(above[a], above[b], above[c]) < 1) {
            wet.push(a, b, c);
        }
    }

    await rest();

    return { land, water: flat(levels, wet) };
}

/** A plain, still surface. */
function waterSquare(
    ground: Ground,
    column: number,
    row: number,
): BufferGeometry {
    const { size, height, water } = ground.map;
    const [columns, rows] = extent(ground, column, row);
    const levels: number[] = [];
    const isNearWater: boolean[] = [];

    for (let down = 0; down <= rows; down++) {
        for (let along = 0; along <= columns; along++) {
            const node = (row + down) * size + column + along;
            const { x, z } = ground.position(node);
            levels.push(x, water[node] / 10 - DROP, z);
            isNearWater.push(
                [0, 1, 2, 3, 4, 5, 6].some((direction) => {
                    const other =
                        direction === 0
                            ? node
                            : neighbour(size, node, direction);

                    return other !== -1 && water[other] > height[other];
                }),
            );
        }
    }

    const index = gridIndex(columns, rows, 1);
    const wet: number[] = [];

    for (let i = 0; i < index.length; i += 3) {
        const triangle = [...index.subarray(i, i + 3)];

        if (triangle.every((corner) => isNearWater[corner])) {
            wet.push(...triangle);
        }
    }

    return flat(new Float32Array(levels), wet);
}

function flat(places: Float32Array, index: number[]): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(places, 3));
    geometry.setAttribute(
        'normal',
        new BufferAttribute(
            new Float32Array(places.length).map((_, i) =>
                i % 3 === 1 ? 1 : 0,
            ),
            3,
        ),
    );
    geometry.setIndex(index);

    return geometry;
}

/** Node distances from the first node of a square to its last. */
function extent(
    ground: Ground,
    column: number,
    row: number,
): [columns: number, rows: number] {
    const last = ground.map.size - 1;

    return [Math.min(SQUARE, last - column), Math.min(SQUARE, last - row)];
}

/** Column and row count in parts of a node distance. */
function splitPoint(column: number, row: number): [x: number, z: number] {
    const nodeRow = Math.floor(row / SPLIT);
    const part = (row % SPLIT) / SPLIT;
    const shift = nodeRow % 2 === 1 ? (1 - part) / 2 : part / 2;

    return [(column / SPLIT + shift) * SPACING, (row / SPLIT) * ROW_SPACING];
}

/** Triangles of a staggered grid. A square always starts on an even row. */
function gridIndex(columns: number, rows: number, split: number): Uint32Array {
    const width = columns * split + 1;
    const index: number[] = [];

    for (let down = 0; down < rows * split; down++) {
        const isOdd = Math.floor(down / split) % 2 === 1;

        for (let along = 0; along < columns * split; along++) {
            const a = down * width + along;
            const b = a + 1;
            const c = a + width;
            const d = c + 1;

            if (isOdd) {
                index.push(a, d, b, a, c, d);
            } else {
                index.push(a, c, b, b, c, d);
            }
        }
    }

    return new Uint32Array(index);
}

/** How far each loop lies from the map: close together at first. */
function loopDistances(): number[] {
    const distances: number[] = [];
    let step = 5;

    for (let at = step; at < HORIZON; at += step) {
        distances.push(at);
        step *= at < 2500 ? (step < 30 ? 1.12 : 1) : 1.12;
    }

    return distances;
}

/** Fills the strip between two loops that may differ in number of corners. */
function stitch(
    index: number[],
    inner: number,
    innerSide: number,
    outer: number,
): void {
    for (let side = 0; side < 4; side++) {
        const innerAt = (i: number) =>
            inner + ((side * innerSide + i) % (innerSide * 4));
        const outerAt = (i: number) =>
            outer + ((side * LOOP_SIDE + i) % (LOOP_SIDE * 4));
        let i = 0;
        let j = 0;

        while (i < innerSide || j < LOOP_SIDE) {
            if ((i + 1) * LOOP_SIDE <= (j + 1) * innerSide) {
                index.push(innerAt(i), innerAt(i + 1), outerAt(j));
                i++;
            } else {
                index.push(innerAt(i), outerAt(j + 1), outerAt(j));
                j++;
            }
        }
    }
}

/** Collects the corners of a piece of land. */
class Corners {
    readonly places: Float32Array;
    private readonly normals: Float32Array;
    private readonly kinds: Float32Array;
    /** Meters above the nearby water. */
    readonly above: Float32Array;
    private count = 0;

    constructor(
        private readonly ground: Ground,
        private readonly mapKinds: Float32Array,
        total: number,
    ) {
        this.places = new Float32Array(total * 3);
        this.normals = new Float32Array(total * 3);
        this.kinds = new Float32Array(total * 4);
        this.above = new Float32Array(total);
    }

    add(x: number, z: number): void {
        const { ground, mapKinds } = this;
        const i = this.count++;
        const y = ground.height(x, z);
        const outside = Math.hypot(
            Math.max(-x, 0, x - ground.width),
            Math.max(-z, 0, z - ground.depth),
        );
        this.places.set([x, y, z], i * 3);
        this.above[i] = y - ground.waterLevel(x, z);

        if (outside === 0) {
            const { east, south } = ground.slope(x, z);
            const length = Math.hypot(east, 1, south);
            this.normals.set(
                [-east / length, 1 / length, -south / length],
                i * 3,
            );
        }

        if (outside < WILD) {
            for (let kind = 0; kind < KINDS.length; kind++) {
                this.kinds[i * 4 + kind] =
                    ground.mix(x, z, (node) => mapKinds[node * 4 + kind]) *
                    (1 - smoothstep(0, WILD, outside));
            }
        }

        if (outside > 0) {
            // Snow lies lower toward the glacier, on the map as outside it.
            const snowLine = z / 4 + (noise(x * 0.014, z * 0.014) - 0.5) * 70;
            this.kinds[i * 4 + 3] +=
                smoothstep(0, WILD, outside) *
                smoothstep(-25, 25, y - snowLine);
        }
    }

    /**
     * Turns every corner toward the average of the triangles around it. The
     * first ones, on the edge of the map, keep the light they have there, so
     * the join does not show.
     */
    light(triangles: number[], first: number): void {
        const { places, normals } = this;

        for (let i = 0; i < triangles.length; i += 3) {
            const [a, b, c] = [0, 1, 2].map((k) => triangles[i + k] * 3);
            const [ux, uy, uz] = [0, 1, 2].map(
                (k) => places[b + k] - places[a + k],
            );
            const [vx, vy, vz] = [0, 1, 2].map(
                (k) => places[c + k] - places[a + k],
            );

            for (const corner of [a, b, c]) {
                if (corner >= first * 3) {
                    normals[corner] += uy * vz - uz * vy;
                    normals[corner + 1] += uz * vx - ux * vz;
                    normals[corner + 2] += ux * vy - uy * vx;
                }
            }
        }
    }

    geometry(index: Uint32Array): BufferGeometry {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(this.places, 3));
        geometry.setAttribute('normal', new BufferAttribute(this.normals, 3));
        geometry.setAttribute('aKind', new BufferAttribute(this.kinds, 4));
        geometry.setAttribute('aAbove', new BufferAttribute(this.above, 1));
        geometry.setIndex(new BufferAttribute(index, 1));

        return geometry;
    }
}

/** Grass that turns to dry grass, mud, rock and snow by kind and by slope. */
function landMaterial(ground: Ground, files: Files): MeshStandardMaterial {
    return surface(files, 'sparse_grass', {
        metres: 3.2,
        bump: 1.1,
        vary: 0.5,
        key: 'land',
        uniforms: {
            uMap: { value: new Vector2(ground.width, ground.depth) },
            tRock: { value: color(files, 'rock_face_03') },
            tMud: { value: color(files, 'brown_mud_leaves_01') },
            tDry: { value: color(files, 'withered_grass') },
        },
        hook: {
            vpars: 'attribute vec4 aKind; attribute float aAbove; varying vec4 vKind; varying float vAbove;',
            vert: 'vKind = aKind; vAbove = aAbove;',
            pars:
                'varying vec4 vKind; varying float vAbove; uniform vec2 uMap; uniform sampler2D tRock, tMud, tDry;\n' +
                'float lumps(vec2 p){ return vn(p * .23) * 1.1 + vn(p * .61) * .5 + vn(p * 1.7) * .16; }',
            color: `{
                float n = vn(vWp.xz * .05) * .6 + vn(vWp.xz * .4) * .4, up = normalize(vWn).y;
                float big = smoothstep(40., 420., length(max(vec2(0.), max(-vWp.xz, vWp.xz - uMap))));
                vec3 third = vec3(.33), mud = tri(tMud).rgb, dry = tri(tDry).rgb;
                float grit = dot(dry, third) - .31, speck = vn(vWp.xz * .7) * .4 + vn(vWp.xz * 2.3) * .3 + vn(vWp.xz * 7.1) * .3;
                // Noise moves the border between two kinds, so the grid does not show.
                vec4 kind = smoothstep(.2, .8, vKind + (vn(vWp.xz * .13) * .35 + speck * .65 - .5) * 1.1);
                // The scans keep their detail and take the colors of the art direction.
                vec3 g = mix(diffuseColor.rgb * vec3(.9, 1.35, 1.2), vec3(.072, .096, .030) * (.4 + dot(diffuseColor.rgb, third) * 12.), .6) * mix(.88, .72, big);
                g = mix(g, dry * vec3(.31, .325, .165), smoothstep(.3, .8, vn(vWp.xz * .06) * .4 + speck * .6 + grit * .6) * .7);
                g = mix(g, mix(dry * vec3(.42, .40, .17), mud * vec3(.5, .56, .4), smoothstep(.35, .7, vn(vWp.xz * .16 + 7.) * .5 + speck * .5 - grit * .5)), kind.x * .85);
                float bank = max(smoothstep(.9, .15, vAbove + (speck - .5) * .7), kind.z * .7);
                g = mix(g, mud * vec3(.8, .76, .7), bank * .85);
                vec3 bp = vWp * .021, bt = texture2D(tRock, bp.zy).rgb * gW.x + texture2D(tRock, bp.xz).rgb * gW.y + texture2D(tRock, bp.xy).rgb * gW.z;
                vec3 rk = mix(tri(tRock).rgb, bt, .3 + .7 * big);
                float grain = dot(rk, third);
                rk = mix(rk * vec3(.72, .74, .76), grain * vec3(.70, .74, .76), .6);
                g = mix(g, rk, max(smoothstep(.88, .72, up + (n - .5) * .22), kind.y * smoothstep(.98, .9, up)) * smoothstep(.4, 2., vAbove));
                float snow = kind.w * smoothstep(.5, .74, up + (n - .5) * .2 + (grain - .3) * .5);
                g = mix(g, vec3(.42, .46, .50), smoothstep(.38, .62, snow + (grain - .32) * 1.1));
                g *= mix(.42, 1., smoothstep(-.1, .5, vAbove + (n - .5) * .3));
                // Warm means kept: land that no beacon lights is cooler and duller.
                diffuseColor.rgb = mix(g, vec3(dot(g, third)) * vec3(.88, .98, 1.06), .33);
            }`,
            // Low lumps between the nodes, by light alone: the land stays where the map says.
            norm: `{ float a = lumps(vWp.xz); ny.xy += vec2(a - lumps(vWp.xz + vec2(.6, 0.)), lumps(vWp.xz + vec2(0., .6)) - a) * .9; }`,
        },
    });
}

function waterMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
        color: '#17302e',
        roughness: 0.09,
    });
    // The camera pass reads this as how strongly a surface mirrors the scene.
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            '#include <opaque_fragment>\ngl_FragColor.a = .25;',
        );
    };

    return material;
}
