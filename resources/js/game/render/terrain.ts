import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    CylinderGeometry,
    InstancedMesh,
    Matrix4,
    Mesh,
    Vector2,
} from 'three';
import type { MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
import { ROAD_PARS, RoadPicture } from './roads';
import { Water, worn } from './water';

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

/** The order in `aRare`, which only maps with one of these have. */
const RARE = [
    TERRAIN.mountain,
    TERRAIN.desert,
    TERRAIN.wasteland,
    TERRAIN.lava,
];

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
    roads = new RoadPicture(ground),
): Promise<LandMesh[]> {
    const meshes: LandMesh[] = [];
    const land = landMaterial(ground, files, roads);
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

function hasRare({ terrain }: GameMap): boolean {
    return terrain.some((kind) => RARE.includes(kind));
}

/**
 * How much of each of `KINDS`, and of `RARE` if the map has any, every node
 * shows, averaged over the nodes around it, so one kind gives way to the next
 * over several meters.
 */
export async function kindsOf(map: GameMap, rest: Rest): Promise<Float32Array> {
    const all = hasRare(map) ? [...KINDS, ...RARE] : KINDS;
    const count = all.length;
    let kinds = new Float32Array(map.terrain.length * count);
    map.terrain.forEach((terrain, node) => {
        const kind = all.indexOf(terrain);

        if (kind !== -1) {
            kinds[node * count + kind] = 1;
        }
    });

    for (let round = 0; round < 7; round++) {
        // Only snow goes on: it thins out over a longer way.
        const snow = KINDS.indexOf(TERRAIN.snow);
        const [first, end] = round < 2 ? [0, count] : [snow, snow + 1];
        const before = kinds;
        kinds = before.slice();

        for (let node = 0; node < map.terrain.length; node++) {
            let nodes = 1;

            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(map.size, node, direction);

                if (other !== -1) {
                    nodes++;

                    for (let kind = first; kind < end; kind++) {
                        kinds[node * count + kind] +=
                            before[other * count + kind];
                    }
                }
            }

            for (let kind = first; kind < end; kind++) {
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
    private readonly rare: Float32Array | null;
    /** How many kinds `mapKinds` has for every node. */
    private readonly perNode: number;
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
        this.perNode = mapKinds.length / ground.map.terrain.length;
        this.rare =
            this.perNode > KINDS.length ? new Float32Array(total * 4) : null;
    }

    add(x: number, z: number): void {
        const { ground, mapKinds, perNode } = this;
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
            const share = (kind: number) =>
                ground.mix(x, z, (node) => mapKinds[node * perNode + kind]) *
                (1 - smoothstep(0, WILD, outside));

            for (let kind = 0; kind < KINDS.length; kind++) {
                this.kinds[i * 4 + kind] = share(kind);

                if (this.rare) {
                    this.rare[i * 4 + kind] = share(KINDS.length + kind);
                }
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

        if (this.rare) {
            geometry.setAttribute('aRare', new BufferAttribute(this.rare, 4));
        }

        geometry.setIndex(new BufferAttribute(index, 1));

        return geometry;
    }
}

type PostMesh = InstancedMesh<BufferGeometry, MeshStandardMaterial>;

/** Wooden mooring posts at every place where a harbor may stand, as one mesh. */
export function harborPosts(ground: Ground, files: Files): PostMesh[] {
    const { harbors } = ground.map;

    if (harbors.length === 0) {
        return [];
    }

    // Mooring posts: one taller than the reeds, a low one and a rail between them.
    // A single post with a plank across would look like a grave.
    const post = new CylinderGeometry(0.17, 0.24, 4.4, 9, 6);
    const low = new CylinderGeometry(0.17, 0.24, 2.4, 9, 4);
    const rail = new BoxGeometry(1.7, 0.22, 0.14, 6, 1, 1);
    const posts = new InstancedMesh(
        worn(
            mergeGeometries([
                post.translate(-0.7, 1.8, 0),
                low.translate(0.7, 0.8, 0),
                rail.translate(0, 1.1, 0.22),
            ]),
            0.05,
        ),
        surface(files, 'bark_brown_02', { metres: 1.2, tint: '#fff4e2' }),
        harbors.length,
    );
    harbors.forEach((node, i) => {
        const { x, y, z } = ground.position(node);
        posts.setMatrixAt(i, new Matrix4().makeTranslation(x, y, z));
    });
    posts.castShadow = true;
    posts.receiveShadow = true;

    return [posts];
}

/**
 * Grass that turns to dry grass, mud, rock and snow by kind and by slope. The
 * rare kinds have a part of the shader that other maps leave out.
 */
function landMaterial(
    ground: Ground,
    files: Files,
    roads: RoadPicture,
): MeshStandardMaterial {
    const rare = hasRare(ground.map);

    const material = surface(files, 'sparse_grass', {
        metres: 3.2,
        bump: 1.1,
        vary: 0.5,
        key: rare ? 'rare land' : 'land',
        uniforms: {
            uMap: { value: new Vector2(ground.width, ground.depth) },
            ...roads.uniforms,
            tRock: { value: color(files, 'rock_face_03') },
            tMud: { value: color(files, 'brown_mud_leaves_01') },
            tDry: { value: color(files, 'withered_grass') },
            ...(rare && {
                tSand: { value: color(files, 'sand_01') },
                tClay: { value: color(files, 'mud_cracked_dry_03') },
                tBurnt: { value: color(files, 'burned_ground_01') },
            }),
        },
        hook: {
            vpars:
                'attribute vec4 aKind; attribute float aAbove; varying vec4 vKind; varying float vAbove;' +
                (rare ? 'attribute vec4 aRare; varying vec4 vRare;' : ''),
            vert:
                'vKind = aKind; vAbove = aAbove;' +
                (rare ? 'vRare = aRare;' : ''),
            pars:
                'varying vec4 vKind; varying float vAbove; uniform vec2 uMap; uniform sampler2D tRock, tMud, tDry; float gRoad = 0.;' +
                ROAD_PARS +
                (rare ? RARE_PARS : ''),
            norm: (rare ? RARE_NORMAL : '') + 'ny.xy *= 1. - gRoad * .5;',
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
                ${rare ? RARE_COLOR : ''}
                ${roadColor(rare)}
                g *= mix(.42, 1., smoothstep(-.1, .5, vAbove + (n - .5) * .3));
                diffuseColor.rgb = g;
            }`,
        },
    });
    const compile = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_physical_fragment>',
            `#include <lights_physical_fragment>
            // Seen from low, the sky mirrored in dark earth would turn it gray.
            material.specularColor *= 1. - gRoad;
            material.specularColorBlended *= 1. - gRoad;
            material.specularF90 *= 1. - gRoad;`,
        );
    };

    return material;
}

/**
 * Two ruts, the marks of hooves between and beside them, and flat stones in the
 * soft places. What is small fades before it flickers.
 */
const DONKEY_ROAD = `
vec2 bent = vWp.xz + (vec2(vn(vWp.xz * 1.7), vn(vWp.xz * 1.7 + 9.)) - .5) * .5;
float fine = smoothstep(.35, .12, across), lane = ways.y + (n - .5) * .12;
float rut = smoothstep(.17, .07, abs(lane - .44));
earth *= mix(mix(1.15, .8, smoothstep(.1, .7, lane)), .3, rut);
vec2 hoof = bent * 2.7, tread = floor(hoof), foot = hoof - tread - .5 - (vec2(hh(tread), hh(tread + 7.7)) - .5) * .5;
// A ring that is open at one side.
float mark = smoothstep(.09, .03, abs(length(foot * vec2(1.25, 1.)) - .19)) * smoothstep(-.14, -.04, foot.y) * smoothstep(.35, .45, hh(tread + 3.1));
earth *= 1. - mark * fine * (1. - rut) * .75;
vec2 slab = bent * 1.5, bed = floor(slab), at = slab - bed - .5 - (vec2(hh(bed + 1.3), hh(bed + 5.9)) - .5) * .3;
float laid = step(.62, hh(bed + 11.)), rim = max(abs(at.x) * 1.1 + abs(at.y) * .5, abs(at.y) * 1.15 + abs(at.x) * .3) + (speck - .5) * .12;
earth = mix(earth, earth * .5, laid * smoothstep(.40, .34, rim));
earth = mix(earth, vec3(.105, .095, .082) * (.7 + hh(bed + 2.) * .6) * (.6 + speck * .8), laid * smoothstep(.34, .29, rim) * trod);`;

// Trodden earth, and crushed stone where a road crosses rock.
const roadColor = (rare: boolean) => `
vec2 ways = fromRoads(vWp.xz);
float way = fromRoad(vWp.xz);
if (way < 1.) {
    // Meters that a pixel covers. A road fades far away, before it flickers.
    float across = (abs(gX.x) + abs(gX.z) + abs(gY.x) + abs(gY.z)) / uM.x, soft = .08 + across * .3;
    // Grass creeps in from the sides.
    float side = .5 + (speck - .5) * .55;
    // Less so on a donkey road, which is 1.6 m wide.
    float trod = smoothstep(.8 + soft, .8 - soft, ways.y + (speck - .5) * .3);
    gRoad = max(smoothstep(side + soft, side - soft, ways.x), trod) * smoothstep(6., 2.5, across);
    float packed = smoothstep(.45, .1, ways.x + (n - .5) * .3);
    // Peat. The scan gives only light and dark, because its leaves are red and green.
    vec3 earth = vec3(.50, .33, .21) * dot(tri(tMud).rgb, vec3(.33)) * mix(.6, 1.15, packed);
    float hard = smoothstep(.4, .7, ${rare ? 'max(vKind.y, vRare.x)' : 'vKind.y'});
    if (hard > 0.) earth = mix(earth, textureGrad(tRock, gP.xz * 3., gX.xz * 3., gY.xz * 3.).rgb * mix(vec3(1., 1.4, 2.1), vec3(1.4, 1.95, 2.9), packed), hard);
    if (trod > 0.) {
        ${DONKEY_ROAD}
    }
    g = mix(g, earth, gRoad);
}`;

const RARE_PARS = `
varying vec4 vRare; uniform sampler2D tSand, tClay, tBurnt;
// How little the blades of grass show in the light, and the ripples of sand.
float gBare = 0., gSoot = 0.; vec2 gRipple = vec2(0.);
// A picture laid \`far\` times as large as the grass.
vec3 large(sampler2D t, float far){ vec3 c = vec3(0.); float k = 1. / far;
    if (gW.x > 0.) c += textureGrad(t, gP.zy * k, gX.zy * k, gY.zy * k).rgb * gW.x;
    if (gW.y > 0.) c += textureGrad(t, gP.xz * k, gX.xz * k, gY.xz * k).rgb * gW.y;
    if (gW.z > 0.) c += textureGrad(t, gP.xy * k, gX.xy * k, gY.xy * k).rgb * gW.z;
    return c; }
vec2 spot(vec2 cell){ return cell + .5 + (vec2(hh(cell), hh(cell + 17.3)) - .5) * .8; }
// Meters to the nearest crack between plates of cooled lava.
float crack(vec2 p){ vec2 cell = floor(p), a = vec2(0.); float near = 9., edge = 9.;
    for (int i = 0; i < 9; i++) { vec2 s = spot(cell + vec2(i % 3 - 1, i / 3 - 1)); float d = distance(p, s); if (d < near) { near = d; a = s; } }
    for (int i = 0; i < 25; i++) { vec2 s = spot(cell + vec2(i % 5 - 2, i / 5 - 2)), way = s - a; if (dot(way, way) > 1e-4) edge = min(edge, dot((a + s) * .5 - p, normalize(way))); }
    return edge; }
`;

const RARE_COLOR = `
if (max(max(vRare.x, vRare.y), max(vRare.z, vRare.w)) > 0.) {
    vec4 rare = smoothstep(.3, .7, vRare + ((n - .5) * .8 + (speck - .5) * 1.2) * vRare * (1. - vRare) * 4.);
    // Meters that a pixel covers. Steps worked out inside an \`if\` are not reliable.
    float pixel = (abs(gX.x) + abs(gX.z) + abs(gY.x) + abs(gY.z)) / uM.x;
    gBare = max(max(rare.x, rare.y), max(rare.z, rare.w));
    if (rare.x > 0.) {
        // Dark slate in layers, with rust where ore comes to the surface.
        vec3 rk = mix(tri(tRock).rgb, large(tRock, 4.), .5);
        float layer = vn(vec2(vWp.y * .9 + n * 6., vWp.x * .05)) * .5 + vn(vec2(vWp.y * 3.1 + speck * 3., vWp.z * .08)) * .5;
        float grain = dot(rk, vec3(.33));
        vec3 slate = grain * smoothstep(.02, .22, grain) * mix(vec3(.32, .36, .42), vec3(.60, .65, .72), smoothstep(.3, .7, layer));
        slate = mix(slate, rk * vec3(.85, .56, .36), smoothstep(.6, .85, vn(vWp.xz * .21 + 5.) * .5 + layer * .3 + speck * .2) * .75);
        g = mix(g, slate, rare.x);
    }
    if (rare.y > 0.) {
        // Wind draws ripples in the sand. They fade before they flicker.
        float across = dot(vWp.xz, vec2(.94, .34)) * 4.2 + vn(vWp.xz * .12) * 9. + vn(vWp.xz * .5) * 1.6;
        float seen = rare.y * smoothstep(1.6, .4, pixel * 5.);
        gRipple = vec2(.94, -.34) * cos(across) * .22 * seen;
        g = mix(g, mix(tri(tSand).rgb, large(tSand, 6.), .4) * vec3(1.42, 1.24, 1.1) * (1. + sin(across) * .07 * seen), rare.y);
    }
    if (rare.z > 0.) {
        // Cracks of three sizes, so some show from any distance.
        vec3 clay = large(tClay, 2.2) * mix(vec3(1.), large(tClay, 9.) / vec3(.63, .40, .23), .8) * mix(vec3(1.), large(tClay, 31.) / vec3(.63, .40, .23), .6);
        // Halfway to the color of worked clay, and dull.
        g = mix(g, mix(clay, vec3(.323, .105, .056) * dot(clay, vec3(.8)), .5) * vec3(.9, .92, .72) * mix(.24, .40, speck), rare.z);
    }
    if (rare.w > 0.) {
        vec2 bent = vWp.xz * .3 + vec2(vn(vWp.xz * .7), vn(vWp.xz * .7 + 31.)) * .5;
        float gap = crack(bent) / .3, heat = smoothstep(.56, .78, vn(vWp.xz * .07 + 11.) * .7 + n * .3);
        // A crack thinner than a pixel gives it only a part of its light.
        // Together the cracks cover less than a tenth of the lava.
        float wide = .015 + .045 * heat, glow = smoothstep(wide + pixel * .5, 0., gap) * rare.w / (1. + pixel * .5 / wide);
        gSoot = rare.w;
        // Soot, with little of the scan, which has pale needles in it.
        g = mix(g, mix(tri(tBurnt).rgb * .25, vec3(.011, .008, .007), .75), rare.w);
        totalEmissiveRadiance += mix(vec3(.5, .05, .004), vec3(3., .75, .15), glow * heat) * glow * heat;
    }
}`;

// A metal mirrors the sky in its own color, so black crust stays black.
const RARE_NORMAL =
    'metalnessFactor = gSoot; ny.xy = ny.xy * (1. - gBare * .6) + gRipple; nx.xy *= 1. - gBare * .3; nz.xy *= 1. - gBare * .3;';
