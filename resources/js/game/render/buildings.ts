import {
    Box3,
    BoxGeometry,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Float32BufferAttribute,
    Group,
    LatheGeometry,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Path,
    PlaneGeometry,
    Quaternion,
    Ray,
    Shape,
    Vector2,
    Vector3,
} from 'three';
import type { Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FACES } from './ground';
import type { Ground } from './ground';
import { surface } from './look.js';
import type { Files } from './look.js';
import { randomFrom } from './plants';
import type { Random } from './plants';
import { BANNER, bannerMaterial, PLAYER_COLORS } from './roads';
import { worn } from './water';

/**
 * The headquarters of the Romans, as in the approved sample (docs/kit/peoples).
 * The middle of the building is at the origin, its front looks along z, and one
 * unit is a meter. Left and right are as seen from the flag.
 */

type Stuff = 'plaster' | 'brick' | 'tile' | 'wood' | 'stone' | 'leaf' | 'dark';

/** Where a box of the building stands, and how large it is. */
interface Walls {
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    /** Meters from the top of the walls to the top of the roof. */
    rise: number;
}

/** What is put on a wall, and the hole it needs. */
interface Opening {
    hole?: Vector2[];
    parts: Object3D;
}

type Side = keyof typeof SIDES;

const HOUSE: Walls = { x: 1.2, z: 0, width: 5, depth: 5, height: 5, rise: 1.2 };
const TOWER: Walls = {
    x: -2.5,
    z: 0.3,
    width: 2.4,
    depth: 2.4,
    height: 7.2,
    rise: 0.8,
};

/** The turn of each side, whose parts are made as if it were the front. */
const SIDES = {
    front: 0,
    right: Math.PI / 2,
    back: Math.PI,
    left: -Math.PI / 2,
};

const THICK = 0.3;

/** Meters that roof edges stick out. */
const OVER = 0.4;

/** Meters that the walls go into the ground. */
const FOOTING = 1.5;

/** Meters of the photo of roof tiles. */
const TILE_PHOTO = 2.5;

/** The top of the banner, on the front of the tower. */
const BANNER_AT = new Vector3(TOWER.x, 5.2, 1.66);

/** Corners bend up to this many meters, so nothing is quite straight. */
const BEND = 0.03;

/** Where a click hits the building. */
const HIT_BOXES = [HOUSE, TOWER].map(
    ({ x, z, width, depth, height, rise }) =>
        new Box3(
            new Vector3(x - width / 2, 0, z - depth / 2),
            new Vector3(x + width / 2, height + rise, z + depth / 2),
        ),
);

type BuildingMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

/** Every building on the map. */
export class Buildings {
    /** Add these to the scene. */
    readonly meshes: BuildingMesh[] = [];
    /** From the map to each building, with the node that a click on it means. */
    private readonly places: { node: number; inward: Matrix4 }[];

    /** The banners move with `time`, in seconds. */
    constructor(ground: Ground, files: Files, time: { value: number }) {
        const shapes = headquarters();
        const looks = materials(files);
        const cloth = bannerMaterial(time);

        this.places = ground.sites.map(({ x, y, z }, player) => {
            const add = (shape: BufferGeometry, look: MeshStandardMaterial) => {
                const mesh = new Mesh(shape, look);
                mesh.position.set(x, y, z);
                mesh.rotation.y = FACES;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.updateMatrixWorld();
                this.meshes.push(mesh);

                return mesh;
            };

            for (const [stuff, shape] of shapes) {
                add(shape, looks[stuff]);
            }

            const banner = add(bannerShape(player), cloth);

            return {
                node: ground.map.starts[player],
                inward: banner.matrixWorld.clone().invert(),
            };
        });
    }

    /** The building that a ray meets first, and where. */
    hit(ray: Ray): { node: number; point: Vector3 } | null {
        const local = new Ray();
        const point = new Vector3();
        let first: { node: number; point: Vector3 } | null = null;
        let shortest = Infinity;

        for (const { node, inward } of this.places) {
            local.copy(ray).applyMatrix4(inward);

            for (const box of HIT_BOXES) {
                const distance =
                    local.intersectBox(box, point)?.distanceTo(local.origin) ??
                    Infinity;

                if (distance < shortest) {
                    shortest = distance;
                    first = {
                        node,
                        point: point
                            .clone()
                            .applyMatrix4(inward.clone().invert()),
                    };
                }
            }
        }

        return first;
    }

    dispose(): void {
        for (const { geometry, material } of this.meshes) {
            geometry.dispose();
            material.dispose();
        }

        // The photos belong to `files`, but the picture on the cloth does not.
        this.meshes[this.meshes.length - 1].material.map?.dispose();
    }
}

function materials(files: Files): Record<Stuff, MeshStandardMaterial> {
    const photos = surface(files, 'clay_roof_tiles_02');
    // Rows of tiles follow the slope of each roof, so they are laid by hand.
    const tile = new MeshStandardMaterial({
        map: photos.map,
        normalMap: photos.normalMap,
        normalScale: new Vector2(1.6, 1.6),
        roughnessMap: photos.roughnessMap,
        aoMap: photos.roughnessMap,
        vertexColors: true,
    });
    tile.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>\n${dye('#75503f', 0.72)}`,
        );
    };

    return {
        tile,
        plaster: dyed(
            files,
            'white_plaster_rough_01',
            2,
            '#d3cbb6',
            0.75,
            0.75,
        ),
        brick: dyed(files, 'white_plaster_rough_01', 2, '#88553f', 0.85),
        wood: dyed(files, 'bark_brown_02', 1, '#4a372c', 0.8),
        stone: dyed(files, 'rock_face_03', 2.7, '#84847c', 0.8, 0.5),
        leaf: new MeshStandardMaterial({
            vertexColors: true,
            side: DoubleSide,
            roughness: 0.85,
        }),
        // Behind the windows, and water in the trough. Windows glow from dusk
        // to dawn, and the game has only day.
        dark: new MeshStandardMaterial({ color: '#0d0b09', roughness: 0.25 }),
    };
}

/** Keeps the light and dark of a photo, but goes `amount` of the way to a color. */
function dye(to: string, amount: number): string {
    const [r, g, b] = new Color(to).toArray().map((part) => part.toFixed(4));

    return `{
        float mean = dot(textureLod(map, vec2(.5), 10.).rgb, vec3(.333));
        float light = dot(diffuseColor.rgb, vec3(.333)) / max(mean, .02);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${r}, ${g}, ${b}) * light, ${amount.toFixed(2)});
    }`;
}

/** A dyed photo that gets darker toward the ground by `dirt`. */
function dyed(
    files: Files,
    slug: string,
    metres: number,
    to: string,
    amount: number,
    dirt = 0,
): MeshStandardMaterial {
    return surface(files, slug, {
        metres,
        local: true,
        vertexColors: true,
        key: `dyed ${to}`,
        hook: {
            color: `${dye(to, amount)}
            {
                float low = smoothstep(.7, .05, vWp.y + (vn((vWp.xz + vWp.y) * 5.) - .5) * .5) * ${dirt.toFixed(2)};
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .056, .042), low * .75);
            }`,
        },
    });
}

/** The part of the cloth picture that belongs to this player. */
function bannerShape(player: number): BufferGeometry {
    const { width, height } = BANNER;
    const cloth = new PlaneGeometry(width, height, 10, 16);
    const { uv } = cloth.attributes;

    for (let i = 0; i < uv.count; i++) {
        uv.setY(i, (uv.getY(i) + player) / PLAYER_COLORS.length);
    }

    return cloth.translate(BANNER_AT.x, BANNER_AT.y - height / 2, BANNER_AT.z);
}

/** One shape for each stuff. */
function headquarters(): Map<Stuff, BufferGeometry> {
    const random = randomFrom(1);
    const high = 3.62;
    const arches = [-1.4, 0, 1.4].map((x): Opening => ({
        hole: arch(x, -0.01, 1.1, 2.65),
        parts: bow(x, 2.1, 0.55, 0.26, random),
    }));

    return merged(
        walls(
            HOUSE,
            {
                front: [
                    ...arches,
                    window(-1.4, high, 1, random),
                    window(0, high, -1, random),
                    window(1.4, high, 1, random),
                ],
                right: [
                    window(-1, high, 1, random),
                    window(1, high, -1, random),
                    window(-0.4, 1.3, 1, random),
                    { parts: bareBrick(1.2, 2.1, 1.3, 0.75, random) },
                ],
                back: [
                    window(-1.2, high, 1, random),
                    window(1.2, high, 1, random),
                ],
                left: [window(-1.6, 1.4, 1, random)],
            },
            random,
        ),
        course(HOUSE, 3.06),
        roof(HOUSE, random),
        walls(
            TOWER,
            {
                front: [
                    window(0, 5.75, 1, random),
                    { parts: bareBrick(0.55, 1.35, 1, 0.7, random) },
                ],
                left: [
                    window(0, 5.75, -1, random),
                    window(0, 3.5, 1, random),
                    { parts: bareBrick(-0.5, 2.35, 1.1, 0.6, random) },
                ],
                back: [window(0, 5.75, 1, random)],
                right: [window(0, 5.95, 1, random)],
            },
            random,
        ),
        course(TOWER, 3.06),
        course(TOWER, 5.42),
        roof(TOWER, random),
        porch(random),
        at(jars(4, random), TOWER.x, 0, 1.78),
        at(trough(), 3.98, 0, -0.9, Math.PI / 2),
        at(vine(2.2, 2.3, 1.2, random), TOWER.x, 0, -0.95, Math.PI),
        bannerBar(),
    );
}

/** A wall 1.2 m behind the arches. The door is behind the left one. */
function porch(random: Random): Object3D {
    const behind = 1.3;
    const openings = [
        door(-1.4, random),
        window(0, 1.1, 1, random),
        window(1.4, 1.1, -1, random),
    ];

    return together(
        at(
            together(
                plate(
                    rectangle(-2.21, -0.3, 2.21, 3.05),
                    openings.flatMap(({ hole }) => (hole ? [hole] : [])),
                ),
                ...openings.map(({ parts }) => parts),
            ),
            HOUSE.x,
            0,
            behind,
        ),
        at(box('wood', 4.5, 0.1, 0.95, 0.8), HOUSE.x, 3.02, behind + 0.45),
        at(stone(4.96, 0.16, 1.5, 1.2, 0.03), HOUSE.x, 0, 1.9),
    );
}

/** Four plaster walls on a foot of rough stones. */
function walls(
    { x, z, width, depth, height }: Walls,
    openings: Record<Side, Opening[]>,
    random: Random,
): Object3D {
    const foot = 0.6;
    const all = together();

    for (const side of Object.keys(SIDES) as Side[]) {
        const isWide = side === 'front' || side === 'back';
        const length = isWide ? width : depth;
        const inner = isWide ? width : depth - THICK * 2 + 0.03;
        const here = openings[side];
        const wall = together(
            plate(
                rectangle(-inner / 2, -0.3, inner / 2, height),
                here.flatMap(({ hole }) => (hole ? [hole] : [])),
            ),
            ...here.map(({ parts }) => parts),
        );
        // The foot stays open where an arch comes down to the ground.
        const gaps = here
            .flatMap(({ hole }) => (hole && hole[0].y < 0.1 ? [hole] : []))
            .map(([left, right]) => [left.x, right.x]);
        let from = -length / 2;

        for (const [gap, next] of [...gaps, [length / 2, 0]]) {
            if (gap - from > 0.12) {
                wall.add(roughStones(from, gap, foot, random));
            }

            from = next;
        }

        const turn = SIDES[side];
        const out = (isWide ? depth : width) / 2;
        all.add(
            at(
                wall,
                x + Math.sin(turn) * out,
                0,
                z + Math.cos(turn) * out,
                turn,
            ),
        );
    }

    all.add(
        at(
            stone(width + 0.06, FOOTING, depth + 0.06, 1, 0.03),
            x,
            0.01 - FOOTING / 2,
            z,
        ),
    );

    return all;
}

/** Two rows of stones along the foot of a wall. */
function roughStones(
    from: number,
    to: number,
    high: number,
    random: Random,
): Object3D {
    const stones = together();
    const row = high / 2;

    for (const level of [0, 1]) {
        // The joints of the upper row lie elsewhere.
        for (let x = from - level * 0.2; x < to - 0.08;) {
            const long = Math.min(row * (1.2 + random() * 1.3), to - x + 0.05);
            stones.add(
                at(
                    stone(
                        long - 0.012,
                        row * (0.96 + random() * 0.06),
                        0.34,
                        0.8 + random() * 0.42,
                        0.05,
                    ),
                    x + long / 2,
                    (level + 0.5) * row,
                    0.05 - 0.17 + random() * 0.03,
                    (random() - 0.5) * 0.04,
                ),
            );
            x += long;
        }
    }

    return stones;
}

/** Bricks that stand in a half circle over an opening. */
function bow(
    x: number,
    y: number,
    radius: number,
    long: number,
    random: Random,
): Object3D {
    const middle = radius + long / 2;
    const count = Math.round((Math.PI * middle) / 0.088);
    const bricks = together();

    for (let i = 0; i < count; i++) {
        const angle = ((i + 0.5) / count) * Math.PI;
        const brick = box(
            'brick',
            long * (0.94 + random() * 0.1),
            0.068,
            0.12,
            0.75 + random() * 0.5,
        );
        brick.rotation.z = angle;
        bricks.add(
            at(
                brick,
                x + Math.cos(angle) * middle,
                y + Math.sin(angle) * middle,
                random() * 0.008 - 0.035,
            ),
        );
    }

    return bricks;
}

/** 0.5 by 0.8 m, with one open shutter to the right (1) or the left (-1). */
function window(x: number, y: number, side: 1 | -1, random: Random): Opening {
    const [width, height] = [0.5, 0.8];
    const radius = width / 2;
    const shutter = together(
        ...[0, 1, 2, 3].map((i) =>
            at(
                box('wood', 0.118, height - 0.06, 0.03, 1 + random() * 0.7),
                0.062 + i * 0.122,
                height / 2,
                0,
            ),
        ),
        ...[0.15, 0.6].map((up) =>
            at(box('wood', 0.46, 0.06, 0.025, 0.9), 0.25, up, 0.026),
        ),
    );
    const parts = together(
        at(bow(0, height - radius, radius, 0.15, random), x, y, 0),
        at(stone(width + 0.22, 0.09, 0.2, 1.3, 0.02), x, y - 0.05, 0.03),
        at(pane(width, height), x, y, -0.17),
        at(box('wood', 0.035, height, 0.04, 1), x, y + height / 2, -0.15),
        ...[0.36, 0.68].map((part) =>
            at(box('wood', width, 0.035, 0.04, 1), x, y + height * part, -0.15),
        ),
        at(
            shutter,
            x + side * (radius + 0.02),
            y,
            0.03,
            side > 0 ? -0.35 : Math.PI + 0.35,
        ),
    );

    return { hole: arch(x, y, width, y + height), parts };
}

/** Two leaves of boards under a round arch, 1 m wide and 2 m high. */
function door(x: number, random: Random): Opening {
    const boards = 8;
    const wide = 1 / boards;
    const parts = together(bow(0, 1.5, 0.5, 0.24, random));

    for (let i = 0; i < boards; i++) {
        const middle = (i + 0.5) * wide - 0.5;
        // Every board ends where the arch begins.
        const long = 1.45 + Math.sqrt(0.25 - middle * middle);
        parts.add(
            at(
                box('wood', wide - 0.012, long, 0.06, 0.75 + random() * 0.5),
                middle,
                0.05 + long / 2,
                random() * 0.02 - 0.18,
            ),
        );
    }

    for (const side of [-1, 1]) {
        for (const up of [0.35, 1.25]) {
            // Iron bands, as dark as the wood can be.
            parts.add(
                at(box('wood', 0.42, 0.07, 0.03, 0.45), side * 0.26, up, -0.13),
            );
        }
    }

    parts.add(
        at(box('wood', 0.03, 1.9, 0.03, 0.4), 0, 1, -0.12),
        at(box('wood', 0.03, 0.16, 0.05, 0.6), 0.07, 1.02, -0.11),
        at(stone(1.3, 0.12, 0.5, 1.15, 0.03), 0, 0.03, 0.1),
        at(pane(1, 2), 0, 0, -0.24),
    );

    return { hole: arch(x, -0.01, 1, 2), parts: at(parts, x, 0, 0) };
}

/** Where plaster has fallen off: rows of brick with a ragged outline. */
function bareBrick(
    x: number,
    y: number,
    width: number,
    height: number,
    random: Random,
): Object3D {
    const bricks = together();

    for (let row = 0; row * 0.095 < height; row++) {
        const part = Math.min(1, ((row * 0.095) / height) * 1.15 + 0.12);
        const count = Math.round(
            (width * Math.sin(part * Math.PI) ** 0.6) / 0.31,
        );

        for (let i = 0; i < count; i++) {
            bricks.add(
                at(
                    box('brick', 0.295, 0.078, 0.05, 0.8 + random() * 0.5),
                    x +
                        (i - (count - 1) / 2) * 0.31 +
                        (row % 2) * 0.15 +
                        random() * 0.02,
                    y + row * 0.095,
                    random() * 0.008 - 0.006,
                ),
            );
        }
    }

    return bricks;
}

/** Two rows of brick all around, where a floor lies. */
function course({ x, z, width, depth }: Walls, y: number): Object3D {
    return together(
        ...[0, 1].map((row) => {
            const wider = 0.08 + row * 0.05;

            return at(
                box(
                    'brick',
                    width + wider,
                    0.07,
                    depth + wider,
                    0.9 + row * 0.15,
                ),
                x,
                y + row * 0.075,
                z,
            );
        }),
    );
}

/** A low roof with four slopes, and half-round tiles on edges and ridges. */
function roof(
    { x, z, width, depth, height, rise }: Walls,
    random: Random,
): Object3D {
    const [halfWidth, halfDepth] = [width / 2 + OVER, depth / 2 + OVER];
    const run = Math.min(halfWidth, halfDepth);
    const [ridgeX, ridgeZ] = [halfWidth - run, halfDepth - run];
    // The slope passes over the outer edge of the wall.
    const low = height - (OVER * rise) / run + 0.05;
    const top = height + rise;
    const tilt = Math.atan2(top - low, run);
    const all = together();

    for (const side of Object.keys(SIDES) as Side[]) {
        const isWide = side === 'front' || side === 'back';
        const [long, short, out, inner] = isWide
            ? [halfWidth, ridgeX, halfDepth, ridgeZ]
            : [halfDepth, ridgeZ, halfWidth, ridgeX];
        const slope = together(
            slab(long, short, new Vector2(out, low), new Vector2(inner, top)),
        );

        // The ends of the cover tiles make the edge.
        for (let along = 0.1 - long; along < long - 0.05; along += 0.17) {
            const tile = halfTile(0.062, 0.07, 0.34, 0.65 + random() * 0.7);
            tile.rotation.x = tilt;
            slope.add(
                at(
                    tile,
                    along,
                    low + 0.055,
                    out - 0.12,
                    (random() - 0.5) * 0.08,
                ),
            );
        }

        // Ends of rafters below the edge.
        for (let along = 0.35 - long; along < long - 0.2; along += 0.55) {
            const rafter = box('wood', 0.09, 0.1, OVER + 0.2, 1.2);
            rafter.rotation.x = tilt;
            slope.add(
                at(
                    rafter,
                    along,
                    low - 0.02 + OVER * 0.2,
                    out - OVER / 2 - 0.12,
                ),
            );
        }

        slope.rotation.y = SIDES[side];
        all.add(slope);
    }

    for (const right of [-1, 1]) {
        for (const front of [-1, 1]) {
            all.add(
                ridge(
                    new Vector3(
                        right * halfWidth,
                        low + 0.05,
                        front * halfDepth,
                    ),
                    new Vector3(right * ridgeX, top + 0.02, front * ridgeZ),
                    random,
                ),
            );
        }
    }

    return at(all, x, 0, z);
}

/**
 * One slope of a roof, 7 cm thick. It is `long` meters to each side at the edge
 * and `short` at the top. Both ends say how far out they are, and how high.
 */
function slab(
    long: number,
    short: number,
    edge: Vector2,
    top: Vector2,
): Object3D {
    const shape = new BoxGeometry(1, 1, 1, 10, 1, 5);
    const { position, uv } = shape.attributes;
    const length = edge.distanceTo(top);

    for (let i = 0; i < position.count; i++) {
        const up = 0.5 - position.getZ(i);
        const along = position.getX(i) * 2 * (long + (short - long) * up);
        const under = (0.5 - position.getY(i)) * 0.07;
        const { x: out, y } = edge.clone().lerp(top, up);
        position.setXYZ(i, along, y - under, out);
        uv.setXY(i, along / TILE_PHOTO, (up * length) / TILE_PHOTO);
    }

    shape.computeVertexNormals();

    return piece('tile', shape, 1);
}

/** Half-round tiles in a row, each lying over the one below. */
function ridge(from: Vector3, to: Vector3, random: Random): Object3D {
    const length = from.distanceTo(to);
    const count = Math.round(length / 0.33);
    const row = together();

    for (let i = 0; i < count; i++) {
        const tile = halfTile(
            0.09,
            0.108,
            length / count + 0.07,
            0.7 + random() * 0.7,
        );
        const { x, y, z } = from.clone().lerp(to, (i + 0.5) / count);
        at(tile, x, y, z).lookAt(to);
        // The wide end lies down the slope.
        tile.rotateY(Math.PI + (random() - 0.5) * 0.06);
        row.add(tile);
    }

    return row;
}

/** Lies along z, with its round side up and its wide end in front. */
function halfTile(
    narrow: number,
    wide: number,
    length: number,
    tone: number,
): Mesh {
    const shape = new CylinderGeometry(
        narrow,
        wide,
        length,
        8,
        1,
        false,
        Math.PI / 2,
        Math.PI,
    ).rotateX(-Math.PI / 2);
    const { uv } = shape.attributes;

    for (let i = 0; i < uv.count; i++) {
        uv.setXY(
            i,
            (uv.getX(i) * wide * Math.PI) / TILE_PHOTO,
            (uv.getY(i) * length) / TILE_PHOTO,
        );
    }

    return piece('tile', shape, tone);
}

/** Tall jars of clay that lean against a wall. */
function jars(count: number, random: Random): Object3D {
    const profile = [
        [0, 0],
        [0.22, 0],
        [0.36, 0.12],
        [0.49, 0.38],
        [0.5, 0.55],
        [0.4, 0.76],
        [0.2, 0.88],
        [0.19, 0.95],
        [0.25, 1],
        [0.13, 0.98],
    ];

    return together(
        ...Array.from({ length: count }, (_, i) => {
            const height = 0.95 + random() * 0.12;
            const jar = piece(
                'brick',
                new LatheGeometry(
                    profile.map(
                        ([out, up]) => new Vector2(out * 0.38, up * height),
                    ),
                    14,
                ),
                0.8 + random() * 0.4,
            );
            jar.rotation.set(-0.2, 0, (random() - 0.5) * 0.1);
            jar.position.set((i - (count - 1) / 2) * 0.42, 0, random() * 0.05);

            return jar;
        }),
    );
}

/** A stone trough with water in it. */
function trough(): Object3D {
    return together(
        at(stone(1.5, 0.14, 0.5, 1.15, 0.03), 0, 0.12, 0),
        ...[-1, 1].flatMap((side) => [
            at(stone(1.5, 0.42, 0.09, 1.2, 0.03), 0, 0.33, side * 0.21),
            at(stone(0.1, 0.42, 0.5, 1.1, 0.03), side * 0.71, 0.33, 0),
        ]),
        at(box('dark', 1.36, 0.02, 0.36, 1), 0, 0.46, 0),
    );
}

/** A frame of poles with a climbing vine over it. */
function vine(
    width: number,
    height: number,
    depth: number,
    random: Random,
): Object3D {
    const half = width / 2;
    const all = together();
    const pole = (from: number[], to: number[], thick: number) =>
        all.add(
            rod(
                new Vector3().fromArray(from),
                new Vector3().fromArray(to),
                thick,
            ),
        );

    for (const x of [-half, 0, half]) {
        pole([x, -0.4, depth], [x, height, depth], 0.055);
        pole([x, height, -0.1], [x, height + 0.04, depth + 0.25], 0.045);
    }

    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
        const z = part * depth;
        pole(
            [-half - 0.2, height + 0.08, z],
            [half + 0.2, height + 0.07, z],
            0.03,
        );
    }

    for (const side of [-1, 1]) {
        pole(
            [side * (half - 0.08), 0, depth - 0.05],
            [side * half, height + 0.1, depth - 0.1],
            0.04,
        );
    }

    const roofLeaves = Array.from(
        { length: 620 },
        () =>
            new Vector3(
                (random() - 0.5) * (width + 0.5),
                height + 0.12 + random() * 0.12 - random() ** 3 * 0.55,
                random() * (depth + 0.3) - 0.05,
            ),
    );
    const climbing = Array.from(
        { length: 60 },
        () =>
            new Vector3(
                (random() < 0.5 ? -half : half) + (random() - 0.5) * 0.25,
                random() * height,
                depth + (random() - 0.5) * 0.2,
            ),
    );
    all.add(leaves([...roofLeaves, ...climbing], random));

    return all;
}

/** Loose leaves, one small diamond each, lit from above. */
function leaves(places: Vector3[], random: Random): Object3D {
    const color = new Color('#5a6c38');
    const corners: number[] = [];
    const colors: number[] = [];
    const any = () => random() - 0.5;

    for (const place of places) {
        const size = 0.085 * (0.6 + random() * 0.8);
        const tone = 0.6 + random() * 0.8;
        const along = new Vector3(any(), any(), any()).setLength(size);
        const aside = new Vector3(any(), any(), any())
            .cross(along)
            .setLength(size * 0.62);
        const ends = [
            place.clone().sub(along),
            place.clone().add(aside),
            place.clone().add(along),
            place.clone().sub(aside),
        ];

        for (const i of [0, 1, 2, 0, 2, 3]) {
            corners.push(...ends[i]);
            colors.push(color.r * tone, color.g * tone, color.b * tone);
        }
    }

    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute(corners, 3));
    shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
    shape.setAttribute(
        'normal',
        new Float32BufferAttribute(
            corners.map((_, i) => (i % 3 === 1 ? 1 : 0)),
            3,
        ),
    );

    return piece('leaf', shape, 1);
}

/** What the banner hangs from. */
function bannerBar(): Object3D {
    const { x, y, z } = BANNER_AT;
    const half = BANNER.width / 2 + 0.12;

    return together(
        rod(new Vector3(x - half, y, z), new Vector3(x + half, y, z), 0.03),
        rod(new Vector3(x, y, z), new Vector3(x, y, TOWER.z), 0.022),
    );
}

/** A round pole between two points. */
function rod(from: Vector3, to: Vector3, thick: number): Object3D {
    const way = to.clone().sub(from);
    const pole = piece(
        'wood',
        new CylinderGeometry(thick * 0.85, thick, way.length(), 7),
        0.8,
    );
    pole.position.copy(from).addScaledVector(way, 0.5);
    pole.quaternion.copy(
        new Quaternion().setFromUnitVectors(
            new Vector3(0, 1, 0),
            way.normalize(),
        ),
    );

    return pole;
}

/** A wall cut from a drawing, with its front at z = 0. */
function plate(outline: Vector2[], holes: Vector2[][]): Object3D {
    const drawing = new Shape(outline);
    drawing.holes.push(...holes.map((hole) => new Path(hole)));
    const shape = new ExtrudeGeometry(drawing, {
        depth: THICK,
        bevelEnabled: false,
    }).translate(0, 0, -THICK);

    // Small enough to bend together with what is fixed to it.
    return piece('plaster', new TessellateModifier(0.9, 14).modify(shape), 1);
}

/** The darkness behind a window or a door. */
function pane(width: number, height: number): Object3D {
    const shape = new ExtrudeGeometry(new Shape(arch(0, 0, width, height)), {
        depth: 0.03,
        bevelEnabled: false,
    });

    return piece('dark', shape, 1);
}

function rectangle(
    left: number,
    bottom: number,
    right: number,
    top: number,
): Vector2[] {
    return [
        new Vector2(left, bottom),
        new Vector2(right, bottom),
        new Vector2(right, top),
        new Vector2(left, top),
    ];
}

/** An opening with a half-round top. Its first two corners are at the bottom. */
function arch(
    x: number,
    bottom: number,
    width: number,
    top: number,
): Vector2[] {
    const radius = width / 2;
    const round = Array.from({ length: 13 }, (_, i) => {
        const angle = (i / 12) * Math.PI;

        return new Vector2(
            x + Math.cos(angle) * radius,
            top - radius + Math.sin(angle) * radius,
        );
    });

    return [
        new Vector2(x - radius, bottom),
        new Vector2(x + radius, bottom),
        ...round,
    ];
}

function box(
    stuff: Stuff,
    width: number,
    height: number,
    depth: number,
    tone: number,
): Mesh {
    return piece(stuff, new BoxGeometry(width, height, depth), tone);
}

/** A block of stone with soft edges. */
function stone(
    width: number,
    height: number,
    depth: number,
    tone: number,
    round: number,
): Mesh {
    return piece(
        'stone',
        new RoundedBoxGeometry(width, height, depth, 1, round),
        tone,
    );
}

/** A part of one stuff, and how bright it is next to others. */
function piece(stuff: Stuff, shape: BufferGeometry, tone: number): Mesh {
    const mesh = new Mesh(shape);
    mesh.userData = { stuff, tone };

    return mesh;
}

function together(...parts: Object3D[]): Object3D {
    const group = new Group();

    // three.js complains when nothing is added.
    return parts.length > 0 ? group.add(...parts) : group;
}

function at<T extends Object3D>(
    part: T,
    x: number,
    y: number,
    z: number,
    turn = 0,
): T {
    part.position.set(x, y, z);
    part.rotation.y += turn;

    return part;
}

/** Joins hundreds of parts to one shape for each stuff, and bends them all. */
function merged(...parts: Object3D[]): Map<Stuff, BufferGeometry> {
    const all = together(...parts);
    const lists = new Map<Stuff, BufferGeometry[]>();
    all.updateMatrixWorld();
    all.traverse((part) => {
        if (!(part instanceof Mesh)) {
            return;
        }

        const { stuff, tone } = part.userData as { stuff: Stuff; tone: number };
        const given = part.geometry as BufferGeometry;
        const shape = given.index ? given.toNonIndexed() : given;
        shape.applyMatrix4(part.matrixWorld);

        if (!shape.attributes.color) {
            const { count } = shape.attributes.position;
            shape.setAttribute(
                'color',
                new Float32BufferAttribute(
                    new Float32Array(count * 3).fill(tone),
                    3,
                ),
            );
        }

        // The other photos are laid on by place.
        if (stuff !== 'tile') {
            shape.deleteAttribute('uv');
        }

        lists.set(stuff, [...(lists.get(stuff) ?? []), shape]);
    });

    return new Map(
        [...lists].map(([stuff, shapes]) => {
            const shape = mergeGeometries(shapes);
            // Round parts must stay round in the light.
            const normal = shape.attributes.normal.clone();

            return [stuff, worn(shape, BEND).setAttribute('normal', normal)];
        }),
    );
}
