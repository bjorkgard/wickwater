import { BufferAttribute, BufferGeometry, Mesh, Vector2 } from 'three';
import type { MeshStandardMaterial, Vector3 } from 'three';
import { neighbour, TERRAIN } from '../sim/map';
import type { GameMap, MapSize } from '../sim/map';
import {
    DROP,
    noise,
    noiseSlope,
    ROW_SPACING,
    smoothstep,
    SPACING,
} from './ground';
import type { Ground } from './ground';
import { color, surface } from './look.js';
import type { Files } from './look.js';
import { Water } from './water';

export { DROP };

/** Node distances along one side of a land square. */
const SQUARE = 32;

/** Every node distance is cut in this many parts, so hills look round. */
const SPLIT = 3;

/**
 * Meters from the eye to a land square where it changes to fewer triangles, and
 * where it changes back. The gap stops flicker.
 */
const SIMPLER = 120;
const FULLER = 105;

/** Land less than this many meters above the water keeps all its triangles. */
const BANK = 0.5;

/** Corners along one side of each loop around the map. */
const LOOP_SIDE = 256;

/** Meters from the map to where the land outside ends, deep in the haze. */
const HORIZON = 6000;

/** Meters outside the map where its kinds of land no longer count. */
const WILD = 60;

/** Corners to place around the map before the page may need a turn. */
const REST_EVERY = 64;

/**
 * Gullies on hills: how many per meter, and how many meters high. Only light and
 * rock follow them, because they are deeper than land may differ from the map.
 */
const GULLIES = [
    [0.05, 8],
    [0.13, 2.5],
];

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
    water = new Water(ground),
): Promise<LandMesh[]> {
    const meshes: LandMesh[] = [];
    const land = landMaterial(ground, files);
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

        return mesh;
    };

    for (const [column, row] of squaresOf(ground.map.size)) {
        const square = landSquare(ground, kinds, column, row);
        square.computeBoundingBox();
        add(square, land, true).userData = {
            near: square.index,
            far: farIndex(square, ...extent(ground, column, row)),
        };
        add(waterOver(water, square), water.material);
        onPart();
        await rest();
    }

    const surroundings = await buildSurroundings(ground, kinds, rest, water);
    // Its triangles are too coarse to cast shadows on themselves without ripples.
    add(surroundings.land, land);
    add(surroundings.water, water.material);
    onPart();

    return meshes;
}

type LandMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

/**
 * Draws squares far from the eye with fewer triangles. Every triangle side costs
 * extra in the smoothing of edges. Call it once per frame.
 */
export function simplifyFar(terrain: LandMesh[], eye: Vector3): void {
    for (const { geometry, userData } of terrain) {
        if (!userData.far) {
            continue;
        }

        const distance = geometry.boundingBox!.distanceToPoint(eye);

        if (distance > SIMPLER) {
            geometry.setIndex(userData.far as BufferAttribute);
        } else if (distance < FULLER) {
            geometry.setIndex(userData.near as BufferAttribute);
        }
    }
}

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

    for (let round = 0; round < 7; round++) {
        // Only snow, the last one, goes on: it thins out over a longer way.
        const first = round < 2 ? 0 : KINDS.indexOf(TERRAIN.snow);
        const before = kinds;
        kinds = before.slice();

        for (let node = 0; node < map.terrain.length; node++) {
            let nodes = 1;

            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(map.size, node, direction);

                if (other !== -1) {
                    nodes++;

                    for (let kind = first; kind < count; kind++) {
                        kinds[node * count + kind] +=
                            before[other * count + kind];
                    }
                }
            }

            for (let kind = first; kind < count; kind++) {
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
    water: Water,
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
    await rest();

    return { land, water: waterOver(water, land) };
}

function waterOver(water: Water, land: BufferGeometry): BufferGeometry {
    return water.over(land.attributes.position.array, land.index!.array);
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

/**
 * Fewer triangles over the corners of a land square: one fan for each node
 * distance. Banks and the sides of the square keep every corner, so the
 * waterline stays where it is and no gap opens to the next square.
 */
export function farIndex(
    square: BufferGeometry,
    columns: number,
    rows: number,
): BufferAttribute {
    const all = square.index!.array;
    const above = square.attributes.aAbove;
    const width = columns * SPLIT + 1;
    const isFine = new Uint8Array(columns * rows);

    for (let cell = 0; cell < isFine.length; cell++) {
        const [column, row] = [cell % columns, Math.floor(cell / columns)];

        for (let down = 0; down <= SPLIT; down++) {
            for (let along = 0; along <= SPLIT; along++) {
                const corner =
                    (row * SPLIT + down) * width + column * SPLIT + along;

                if (above.getX(corner) < BANK) {
                    isFine[cell] = 1;
                }
            }
        }
    }

    const needsAll = (column: number, row: number) =>
        column < 0 ||
        row < 0 ||
        column === columns ||
        row === rows ||
        isFine[row * columns + column] === 1;
    const index: number[] = [];

    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const first = (row * width + column) * SPLIT;

            if (needsAll(column, row)) {
                for (let down = 0; down < SPLIT; down++) {
                    const from =
                        ((row * SPLIT + down) * columns + column) * SPLIT * 6;
                    index.push(...all.slice(from, from + SPLIT * 6));
                }

                continue;
            }

            // Once around the cell, the same way as the triangles turn.
            const ring: number[] = [];
            const sides: [from: number, step: number, isWhole: boolean][] = [
                [first, width, needsAll(column - 1, row)],
                [first + width * SPLIT, 1, needsAll(column, row + 1)],
                [
                    first + (width + 1) * SPLIT,
                    -width,
                    needsAll(column + 1, row),
                ],
                [first + SPLIT, -1, needsAll(column, row - 1)],
            ];

            for (const [from, step, isWhole] of sides) {
                for (let i = 0; i < (isWhole ? SPLIT : 1); i++) {
                    ring.push(from + step * i);
                }
            }

            ring.forEach((corner, i) =>
                index.push(
                    corner,
                    ring[(i + 1) % ring.length],
                    first + width + 1,
                ),
            );
        }
    }

    return new BufferAttribute(new Uint32Array(index), 1);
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
            let { east, south } = ground.slope(x, z);
            const hill = smoothstep(0.12, 0.5, Math.hypot(east, south));

            for (const [perMeter, height] of hill > 0 ? GULLIES : []) {
                const slope = noiseSlope(x * perMeter, z * perMeter);
                east += hill * slope.east * perMeter * height;
                south += hill * slope.south * perMeter * height;
            }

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
            pars: 'varying vec4 vKind; varying float vAbove; uniform vec2 uMap; uniform sampler2D tRock, tMud, tDry;',
            color: `{
                float n = vn(vWp.xz * .05) * .6 + vn(vWp.xz * .4) * .4, up = normalize(vWn).y;
                float big = smoothstep(0., 300., length(max(vec2(0.), max(-vWp.xz, vWp.xz - uMap))));
                float speck = vn(vWp.xz * .09) * .4 + vn(vWp.xz * .7) * .35 + vn(vWp.xz * 2.3) * .25;
                // Noise moves the border between two kinds, so the grid does not show.
                vec4 kind = smoothstep(.2, .8, vKind + (speck - .5) * 1.1);
                // A picture is read only where it shows.
                float withered = smoothstep(.3, .85, speck) * .75, bank = max(smoothstep(.45, .05, vAbove + (n - .5) * .4), kind.z * .7);
                vec3 dry = withered + kind.x > 0. ? tri(tDry).rgb : vec3(0.), mud = bank + kind.x > 0. ? tri(tMud).rgb : vec3(0.);
                // Grass is gold in the valley and grey-green on the hills.
                float high = max(big, smoothstep(3., 16., vAbove));
                vec3 g = diffuseColor.rgb * mix(vec3(.54, .65, .28), vec3(.37, .50, .92), high);
                g = mix(g, dry * mix(vec3(.56, .55, .29), vec3(.46, .53, .62), high), withered);
                g = mix(g, mix(dry * vec3(.42, .40, .17), mud * vec3(.5, .56, .4), smoothstep(.35, .7, speck)), kind.x * .85);
                g = mix(g, mud * vec3(1., .92, .8), bank * .85);
                float stony = smoothstep(.86, .66, up - kind.y * .04 + (n - .5) * .22) * smoothstep(.4, 2., vAbove);
                float edge = vKind.w * (1. - vKind.w) * 4., cover = vKind.w + ((n - .5) * .8 + (speck - .5) * 1.2) * edge;
                if (stony > 0. || cover > 0.) {
                    vec3 bp = vWp * .021, bx = gX * (.021 / uM.x), by = gY * (.021 / uM.x), bt = vec3(0.);
                    if (gW.x > 0.) bt += textureGrad(tRock, bp.zy, bx.zy, by.zy).rgb * gW.x;
                    if (gW.y > 0.) bt += textureGrad(tRock, bp.xz, bx.xz, by.xz).rgb * gW.y;
                    if (gW.z > 0.) bt += textureGrad(tRock, bp.xy, bx.xy, by.xy).rgb * gW.z;
                    vec3 rk = mix(tri(tRock).rgb, bt, .3 + .7 * big) * vec3(.54, .67, .94);
                    float grain = dot(rk, vec3(.33));
                    g = mix(g, rk, stony);
                    float snow = cover * smoothstep(.5, .74, up + (n - .5) * .2 + (grain - .3) * .5);
                    g = mix(g, vec3(.48, .495, .515), smoothstep(.25, .8, snow + (grain - .32) * 1.1));
                }
                g *= mix(.42, 1., smoothstep(-.1, .5, vAbove + (n - .5) * .3));
                diffuseColor.rgb = g;
            }`,
        },
    });
}
