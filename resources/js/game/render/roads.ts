import {
    Box3,
    BufferAttribute,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DataTexture,
    DoubleSide,
    Group,
    IcosahedronGeometry,
    InstancedMesh,
    LinearFilter,
    LinearMipmapLinearFilter,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    Ray,
    RGFormat,
    RingGeometry,
    SRGBColorSpace,
    Vector3,
    Vector4,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { neighbour } from '../sim/map';
import {
    isDonkeyRoad,
    LONGEST_ROAD,
    nodesAlong,
    noFlags,
    noRoads,
} from '../sim/roads';
import type { Flags, Roads } from '../sim/roads';
import { noise, SPACING } from './ground';
import type { Ground } from './ground';
import { surface } from './look.js';
import type { Files } from './look.js';
import { GROW_EVERY, LIFT, TALLOW, visibleHeight } from './picking';
import { worn } from './water';

const SOOT = 0x1b1614;
const BONE = 0xf1efe6;

/** Woad, Madder, Bone and Heather, in the order of the players. */
export const PLAYER_COLORS = [0x4c8df0, 0xd6405b, BONE, 0xb57be0];

/** Meters of a cloth, and of its outline and of the edge inside that. */
interface Cloth {
    width: number;
    height: number;
    line: number;
}

const FLAG: Cloth = { width: 1, height: 0.7, line: 0.05 };

/** It hangs down from a bar. */
export const BANNER: Cloth = { width: 0.9, height: 2.2, line: 0.06 };

/** Meters from the foot of the pole to its top, and to the middle of the cloth. */
const POLE = 2.4;
const CLOTH = 2;

/** Meters the pole goes into the ground, which is drawn lower from far away. */
const SUNK = 0.4;

const PIXELS_PER_METER = 160;

/** Where a click hits a flag. The cloth hangs down and waves inside its box. */
const HIT_BOXES = [
    new Box3(new Vector3(-0.15, 0, -0.15), new Vector3(0.15, POLE, 0.15)),
    new Box3(
        new Vector3(0, CLOTH - FLAG.height / 2 - 0.1, -0.15),
        new Vector3(FLAG.width + 0.05, CLOTH + FLAG.height / 2, 0.15),
    ),
];

type FlagMesh = InstancedMesh<BufferGeometry, MeshStandardMaterial[]>;

/** Every flag on the map. */
export class FlagMeshes {
    /** Add this to the scene. */
    readonly group = new Group();
    /** Seconds. The cloth moves with it. */
    readonly time = { value: 0 };
    /** The pole, the stones at its foot and the cloth. */
    private readonly materials: MeshStandardMaterial[];
    /** One for each player, with its own part of the cloth picture. */
    private readonly shapes: BufferGeometry[];
    private meshes: FlagMesh[] = [];
    /** Where every flag stands. */
    private places: { node: number; at: Vector3 }[] = [];

    constructor(
        private readonly ground: Ground,
        files: Files,
    ) {
        this.materials = [
            surface(files, 'bark_brown_02', { metres: 1, tint: '#8d8074' }),
            surface(files, 'rock_face_03', { metres: 3, tint: '#8f9396' }),
            clothMaterial(this.time, FLAG, WAVE_NORMAL, WAVE),
        ];
        this.shapes = PLAYER_COLORS.map((_, player) => flagShape(player));
        // Also without flags, so the first one does not wait for its shader.
        this.show(noFlags(ground.map.size));
    }

    /** Draws these flags and no others. */
    show(flags: Flags): void {
        this.clear();
        this.places = [...flags.keys()]
            .filter((node) => flags[node] !== -1)
            .map((node) => {
                const { x, y, z } = this.ground.position(node);

                return { node, at: new Vector3(x, y, z) };
            });
        this.meshes = this.shapes.map((shape, player) => {
            const own = this.places.filter(
                ({ node }) => flags[node] === player,
            );
            const mesh: FlagMesh = new InstancedMesh(
                shape,
                this.materials,
                own.length,
            );
            own.forEach(({ at }, i) =>
                mesh.setMatrixAt(i, new Matrix4().makeTranslation(at)),
            );
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            // They stand all over the map, so some are nearly always in sight.
            mesh.frustumCulled = false;

            return mesh;
        });
        this.group.add(...this.meshes);
    }

    /** The flag whose pole or cloth a ray meets first, and where. */
    hit(ray: Ray): { node: number; point: Vector3 } | null {
        const local = new Ray();
        const point = new Vector3();
        let first: { node: number; point: Vector3 } | null = null;
        let shortest = Infinity;

        for (const { node, at } of this.places) {
            local.copy(ray).origin.sub(at);

            for (const box of HIT_BOXES) {
                const distance =
                    local.intersectBox(box, point)?.distanceTo(local.origin) ??
                    Infinity;

                if (distance < shortest) {
                    shortest = distance;
                    first = { node, point: point.clone().add(at) };
                }
            }
        }

        return first;
    }

    dispose(): void {
        this.clear();
        this.shapes.forEach((shape) => shape.dispose());

        for (const material of this.materials) {
            material.map?.dispose();
            material.dispose();
        }
    }

    private clear(): void {
        this.group.clear();
        this.meshes.forEach((mesh) => mesh.dispose());
    }
}

function flagShape(player: number): BufferGeometry {
    const pole = new CylinderGeometry(0.034, 0.045, POLE + SUNK, 7);
    const stones = [0, 1, 2].map((i) =>
        worn(new IcosahedronGeometry(1, 2), 0.3)
            .rotateY(i * 2)
            .scale(0.17, 0.13, 0.17)
            .translate(
                Math.cos(i * 2.1) * 0.17,
                0.05,
                Math.sin(i * 2.1) * 0.17,
            ),
    );
    const cloth = new PlaneGeometry(FLAG.width, FLAG.height, 14, 4);
    const { uv } = cloth.attributes;

    for (let i = 0; i < uv.count; i++) {
        uv.setY(i, (uv.getY(i) + player) / PLAYER_COLORS.length);
    }

    return mergeGeometries(
        [
            pole.translate(0, (POLE - SUNK) / 2, 0).toNonIndexed(),
            mergeGeometries(stones),
            cloth.translate(FLAG.width / 2 + 0.03, CLOTH, 0).toNonIndexed(),
        ],
        true,
    );
}

/**
 * The color at a point of the cloth, in meters from the pole and from the top.
 * Exported for its test.
 */
export function clothColor(
    player: number,
    x: number,
    y: number,
    cloth = FLAG,
): number {
    const { width, height, line } = cloth;
    const edge = Math.min(x, width - x, y, height - y);

    if (edge < line) {
        return SOOT;
    }

    if (edge < line * 2) {
        return BONE;
    }

    return isPattern(player, x / width, y / height, cloth)
        ? SOOT
        : PLAYER_COLORS[player];
}

/** Both numbers go from 0 to 1. */
function isPattern(
    player: number,
    across: number,
    down: number,
    { width, height }: Cloth,
): boolean {
    switch (player) {
        case 1:
            // A diagonal band.
            return Math.abs(across + down - 1) < 0.12;
        case 2:
            // Two bars.
            return Math.abs(down - 0.3) < 0.1 || Math.abs(down - 0.7) < 0.1;
        case 3:
            // A dot.
            return (
                Math.hypot((across - 0.5) * width, (down - 0.5) * height) <
                width / 4
            );
        default:
            return false;
    }
}

/** The cloths of all players, the first one at the bottom. */
function clothPicture(cloth: Cloth): DataTexture {
    const width = Math.round(cloth.width * PIXELS_PER_METER);
    const height = Math.round(cloth.height * PIXELS_PER_METER);
    const rows = height * PLAYER_COLORS.length;
    const pixels = new Uint8Array(width * rows * 4);

    for (let i = 0; i < width * rows; i++) {
        const column = i % width;
        const row = Math.floor(i / width);
        const color = clothColor(
            Math.floor(row / height),
            (column + 0.5) / PIXELS_PER_METER,
            cloth.height - ((row % height) + 0.5) / PIXELS_PER_METER,
            cloth,
        );
        // Woven and weathered, never one flat color.
        const shade =
            0.84 +
            noise(column * 0.9, row * 0.9) * 0.1 +
            noise(column * 0.06, row * 0.06) * 0.06;

        for (let part = 0; part < 3; part++) {
            pixels[i * 4 + part] = ((color >> (16 - part * 8)) & 255) * shade;
        }

        pixels[i * 4 + 3] = 255;
    }

    const picture = new DataTexture(pixels, width, rows);
    picture.colorSpace = SRGBColorSpace;
    picture.magFilter = LinearFilter;
    picture.minFilter = LinearMipmapLinearFilter;
    picture.generateMipmaps = true;
    picture.anisotropy = 8;
    picture.needsUpdate = true;

    return picture;
}

/** For every banner. It moves with `time`, in seconds. */
export function bannerMaterial(time: { value: number }): MeshStandardMaterial {
    return clothMaterial(time, BANNER, HANG_NORMAL, HANG);
}

function clothMaterial(
    time: { value: number },
    cloth: Cloth,
    normal: string,
    place: string,
): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
        map: clothPicture(cloth),
        // Or the sun would bleach the colors of the players.
        color: '#b4b4b4',
        side: DoubleSide,
        roughness: 0.92,
    });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nuniform float uTime;',
            )
            .replace('#include <beginnormal_vertex>', normal)
            .replace('#include <begin_vertex>', place);
    };
    material.customProgramCacheKey = () => place;

    return material;
}

// Waves run away from the pole, and each flag is at another point of them.
const WAVE_NORMAL = `#include <beginnormal_vertex>
float wave = position.x * 7.5 - position.y * 2.3 - uTime * 3.1 + instanceMatrix[3].x;
objectNormal = normalize(objectNormal + vec3(-cos(wave) * .55 * position.x, 0., 0.));`;
const WAVE = `#include <begin_vertex>
transformed.z += sin(wave) * .085 * position.x;
transformed.y -= position.x * position.x * .09;`;

// A banner is held by its upper edge. The lower a place, the more it moves.
const HANG_NORMAL = `#include <beginnormal_vertex>
float hang = 1. - fract(uv.y * ${PLAYER_COLORS.length.toFixed(1)} - .0001), wave = position.x * 7.8 + position.y * 1.4 - uTime * 1.3;
objectNormal = normalize(objectNormal + vec3(-cos(wave) * .2 * hang, 0., 0.));`;
const HANG = `#include <begin_vertex>
transformed.z += sin(wave) * .035 * hang;`;

export interface Spot {
    x: number;
    z: number;
}

/** Straight pieces in the bend that a road makes at a node. */
const BEND_PIECES = 6;

export const between = (a: Spot, b: Spot, part: number): Spot => ({
    x: a.x + (b.x - a.x) * part,
    z: a.z + (b.z - a.z) * part,
});

/**
 * A road bends softly at a node: from the middle of the step before it to the
 * middle of the step after it, without touching the node itself.
 */
export function bendAt(
    before: Spot,
    node: Spot,
    after: Spot,
    part: number,
): Spot {
    const [from, to] = [between(before, node, 0.5), between(node, after, 0.5)];

    return between(between(from, node, part), between(node, to, part), part);
}

function bend(before: Spot, node: Spot, after: Spot): Spot[] {
    return Array.from({ length: BEND_PIECES + 1 }, (_, i) =>
        bendAt(before, node, after, i / BEND_PIECES),
    );
}

/** Dots of the road picture in a meter. */
const DOTS = 2;

/** Meters from the middle of a road where the road picture ends. */
const ROAD_REACH = 1.5;

/** Meters that a donkey road is wider than others, on each side. */
const DONKEY_WIDER = 0.3;

const DONKEY_REACH = ROAD_REACH + DONKEY_WIDER;

/** Meters that the round patch at a flag is wider than a road, each way. */
const PATCH = 0.5;

/** Meters of the road picture outside the map, so no road touches its edge. */
const MARGIN = 4;

/** Meters from a node to where its part of a road has ended. */
const NODE_REACH = SPACING / 2 + DONKEY_REACH;

/**
 * Shader lines that tell how many meters a place is from the middle of a road
 * and of a donkey road. From their reach on it is always that. `fromRoad` is for
 * both, and takes a donkey road as if it was no wider than others.
 */
export const ROAD_PARS = `uniform sampler2D tRoads; uniform vec4 uRoads;
vec2 fromRoads(vec2 at){ vec2 near = texture2D(tRoads, (at - uRoads.xy) * uRoads.zw).rg; return vec2((1. - near.r) * ${ROAD_REACH.toFixed(1)}, sqrt(1. - near.g) * ${DONKEY_REACH.toFixed(1)}); }
float fromRoad(vec2 at){ vec2 far = fromRoads(at); return min(far.x, max(0., far.y - ${DONKEY_WIDER.toFixed(1)})); }`;

/**
 * All roads from above, for the shaders of the land and of low plants. Every
 * dot holds how near the middle of a road is, and then that of a donkey road.
 * That stays exact between dots, while the road itself would get steps of half a
 * meter. For donkey roads it is the square of the distance, which has no crease
 * in the middle, or their ruts would wobble.
 */
export class RoadPicture {
    /** For a shader that has `ROAD_PARS`. */
    readonly uniforms: {
        tRoads: { value: DataTexture };
        uRoads: { value: Vector4 };
    };
    readonly picture: DataTexture;
    private readonly dots: Uint8Array<ArrayBuffer>;
    private readonly columns: number;
    private readonly rows: number;
    private flags: Flags;
    private roads: Roads;

    constructor(private readonly ground: Ground) {
        const { width, depth, map } = ground;
        this.columns = Math.ceil((width + 2 * MARGIN) * DOTS);
        this.rows = Math.ceil((depth + 2 * MARGIN) * DOTS);
        this.dots = new Uint8Array(this.columns * this.rows * 2);
        this.flags = noFlags(map.size);
        this.roads = noRoads(map.size);
        this.picture = new DataTexture(
            this.dots,
            this.columns,
            this.rows,
            RGFormat,
        );
        this.picture.magFilter = LinearFilter;
        this.picture.minFilter = LinearFilter;
        this.picture.needsUpdate = true;
        this.uniforms = {
            tRoads: { value: this.picture },
            uRoads: {
                value: new Vector4(
                    -MARGIN,
                    -MARGIN,
                    DOTS / this.columns,
                    DOTS / this.rows,
                ),
            },
        };
    }

    /** Paints again only around the nodes where something is different. */
    show(flags: Flags, roads: Roads): void {
        const before = { flags: this.flags, roads: this.roads };
        this.flags = flags;
        this.roads = roads;

        for (let node = 0; node < roads.length; node++) {
            const hadFlag = before.flags[node] !== -1;
            const hasFlag = flags[node] !== -1;

            if (
                roads[node] !== before.roads[node] ||
                (roads[node] !== 0 && hasFlag !== hadFlag)
            ) {
                this.paint(node);
            }

            // The half step at a flag looks like the road that it belongs to.
            if (
                isDonkeyRoad(roads, node) !== isDonkeyRoad(before.roads, node)
            ) {
                this.besideOn(node)
                    .filter((next) => flags[next] !== -1)
                    .forEach((flag) => this.paint(flag));
            }
        }
    }

    /** Where the roads at this node go next. */
    private besideOn(node: number): number[] {
        return [1, 2, 3, 4, 5, 6]
            .filter((direction) => this.roads[node] & (1 << (direction - 1)))
            .map((direction) =>
                neighbour(this.ground.map.size, node, direction),
            );
    }

    /** Paints the square around a node, with all roads that reach into it. */
    private paint(node: number): void {
        const { size } = this.ground.map;
        const { x, z } = this.ground.position(node);
        const lines: Line[] = [];
        const [row, column] = [Math.floor(node / size), node % size];

        // Two nodes away a road can still reach into the square.
        for (let down = Math.max(0, row - 2); down <= row + 2; down++) {
            for (
                let along = Math.max(0, column - 2);
                along <= Math.min(size - 1, column + 2);
                along++
            ) {
                if (down < size) {
                    lines.push(...this.linesAt(down * size + along));
                }
            }
        }

        const first = (meters: number) =>
            Math.floor((meters - NODE_REACH + MARGIN) * DOTS);
        const end = (meters: number) =>
            Math.ceil((meters + NODE_REACH + MARGIN) * DOTS);
        const [left, right] = [first(x), end(x)];

        for (let j = first(z); j < end(z); j++) {
            for (let i = left; i < right; i++) {
                const at = {
                    x: (i + 0.5) / DOTS - MARGIN,
                    z: (j + 0.5) / DOTS - MARGIN,
                };
                const nearest = (isDonkeys: boolean, reach: number) =>
                    lines.reduce(
                        (least, line) =>
                            line.isDonkeys === isDonkeys
                                ? Math.min(least, distanceTo(line, at))
                                : least,
                        reach,
                    ) / reach;
                const dot = (j * this.columns + i) * 2;
                this.dots[dot] = (1 - nearest(false, ROAD_REACH)) * 255;
                this.dots[dot + 1] =
                    (1 - nearest(true, DONKEY_REACH) ** 2) * 255;
            }

            // three.js counts four numbers for every dot, also when it has two.
            this.picture.addUpdateRange(
                (j * this.columns + left) * 4,
                (right - left) * 4,
            );
        }

        this.picture.needsUpdate = true;
    }

    /** The part of the roads that belongs to one node. */
    private linesAt(node: number): Line[] {
        if (this.roads[node] === 0) {
            return [];
        }

        const here = this.ground.position(node);
        const others = this.besideOn(node);

        if (this.flags[node] === -1) {
            const [before, after] = others.map((n) => this.ground.position(n));
            const points = bend(before, here, after);
            const isDonkeys = isDonkeyRoad(this.roads, node);

            return points
                .slice(1)
                .map((to, i) => ({ from: points[i], to, wider: 0, isDonkeys }));
        }

        return [
            { from: here, to: here, wider: PATCH, isDonkeys: false },
            ...others.map((other) => ({
                from: here,
                to: between(here, this.ground.position(other), 0.5),
                wider: 0,
                isDonkeys: isDonkeyRoad(this.roads, other),
            })),
        ];
    }
}

interface Line {
    from: Spot;
    to: Spot;
    /** Meters that count as its middle, all around. */
    wider: number;
    /** It belongs to a donkey road. */
    isDonkeys: boolean;
}

function distanceTo({ from, to, wider }: Line, at: Spot): number {
    const [east, south] = [to.x - from.x, to.z - from.z];
    const length = east * east + south * south;
    const along =
        length === 0
            ? 0
            : ((at.x - from.x) * east + (at.z - from.z) * south) / length;
    const nearest = between(from, to, Math.min(1, Math.max(0, along)));

    return Math.max(0, Math.hypot(at.x - nearest.x, at.z - nearest.z) - wider);
}

/** Dots of a planned road for every step. */
const DOTS_PER_STEP = 2;

/** The most that dots grow with the distance. Larger ones would touch. */
const LARGEST_DOT = 1.5;

const UP = new Vector3(0, 1, 0);

/** A road that could be built, or the node where one fails. */
export type Preview = { start: number; steps: number[] } | { node: number };

/**
 * A planned road as a row of dots, or a cross where it fails. Both are pale with
 * a dark rim, so one of the two stands out on any ground.
 */
export class RoadPreview {
    /** Add these to the scene. */
    readonly meshes: Mesh[];
    private readonly dots: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
    private readonly cross: Mesh<BufferGeometry, MeshBasicMaterial>;
    /** The middle of every dot, or of the cross. */
    private spots: Spot[] = [];
    private size = 0;

    constructor(private readonly ground: Ground) {
        this.dots = new InstancedMesh(
            mergeGeometries([
                colored(new CircleGeometry(0.42, 16), TALLOW),
                colored(new RingGeometry(0.42, 0.64, 16), SOOT),
            ]).rotateX(-Math.PI / 2),
            new MeshBasicMaterial({ vertexColors: true }),
            LONGEST_ROAD * DOTS_PER_STEP,
        );
        this.dots.frustumCulled = false;
        this.cross = new Mesh(
            crossShape(),
            // Over everything, or the tree that is in the way would hide it.
            new MeshBasicMaterial({ vertexColors: true, depthTest: false }),
        );
        this.cross.renderOrder = 1;
        this.cross.matrixAutoUpdate = false;
        this.meshes = [this.dots, this.cross];
        this.show(null);
    }

    show(preview: Preview | null): void {
        const { ground, dots, cross } = this;
        dots.visible = preview !== null && 'steps' in preview;
        cross.visible = preview !== null && 'node' in preview;
        this.spots = [];
        // Whatever the distance is, `update` must lay them out again.
        this.size = 0;

        if (preview && 'node' in preview) {
            this.spots = [ground.position(preview.node)];
        } else if (preview) {
            const nodes = nodesAlong(
                ground.map.size,
                preview.start,
                preview.steps,
            ).map((node) => ground.position(node));

            // In the middle of every step and in every bend, where the road
            // will be. None at the start, because a flag stands there, and only
            // one in the last step, because a ring lies around the end.
            this.spots = nodes.slice(1).flatMap((to, i) => {
                const after = nodes[i + 2];

                return after
                    ? [
                          between(nodes[i], to, 0.5),
                          bend(nodes[i], to, after)[BEND_PIECES / 2],
                      ]
                    : [to];
            });
        }
    }

    /** Call it once per frame. Does nothing if it already looks like that. */
    update(eye: Vector3): void {
        const { ground, spots, dots, cross } = this;

        if (spots.length === 0) {
            return;
        }

        const { x, z } = spots[spots.length - 1];
        const end = new Vector3(x, visibleHeight(ground, x, z), z);
        const size = Math.ceil(eye.distanceTo(end) / GROW_EVERY);

        if (size === this.size) {
            return;
        }

        this.size = size;

        if (cross.visible) {
            cross.matrix.copy(this.lay(spots[0], size));

            return;
        }

        const dot = Math.min((size + 1) / 2, LARGEST_DOT);
        dots.count = spots.length;
        spots.forEach((spot, i) => dots.setMatrixAt(i, this.lay(spot, dot)));
        dots.instanceMatrix.needsUpdate = true;
    }

    dispose(): void {
        for (const mesh of [this.dots, this.cross]) {
            mesh.geometry.dispose();
            mesh.material.dispose();
        }

        this.dots.dispose();
    }

    /** Flat on the land, or on the water, as it is seen. */
    private lay({ x, z }: Spot, size: number): Matrix4 {
        const { ground } = this;
        const y = visibleHeight(ground, x, z);
        const { east, south } =
            y > ground.height(x, z)
                ? { east: 0, south: 0 }
                : ground.slope(x, z);

        return new Matrix4().compose(
            new Vector3(x, y + LIFT * size, z),
            new Quaternion().setFromUnitVectors(
                UP,
                new Vector3(-east, 1, -south).normalize(),
            ),
            new Vector3(size, size, size),
        );
    }
}

/** `tone` makes it brighter or darker. */
export function colored(
    shape: BufferGeometry,
    name: string | number,
    tone = 1,
): BufferGeometry {
    const { r, g, b } = new Color(name).multiplyScalar(tone);
    const { count } = shape.attributes.position;
    const colors = Float32Array.from(
        { length: count * 3 },
        (_, i) => [r, g, b][i % 3],
    );

    return shape.setAttribute('color', new BufferAttribute(colors, 3));
}

/** Two bars across each other. The dark ones come first, so they lie below. */
function crossShape(): BufferGeometry {
    const bars = [
        { length: 3, width: 0.85, color: SOOT },
        { length: 2.7, width: 0.5, color: TALLOW },
    ].flatMap(({ length, width, color }) =>
        [1, -1].map((side) =>
            colored(new PlaneGeometry(length, width), color).rotateZ(
                (side * Math.PI) / 4,
            ),
        ),
    );

    return mergeGeometries(bars).rotateX(-Math.PI / 2);
}
