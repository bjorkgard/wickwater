import {
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    DoubleSide,
    Euler,
    Float32BufferAttribute,
    IcosahedronGeometry,
    InstancedMesh,
    Matrix4,
    MeshStandardMaterial,
    Quaternion,
    SRGBColorSpace,
    Vector2,
    Vector3,
} from 'three';
import type { Material, MeshDepthMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Wind } from '../sim/engine';
import { RESOURCE, TERRAIN } from '../sim/map';
import type { MapSize } from '../sim/map';
import { createRng, nextRandom } from '../sim/random';
import { clamp, LEVEL_END, noise, smoothstep, SPACING } from './ground';
import type { Ground } from './ground';
import { surface } from './look.js';
import type { Files } from './look.js';
import { ROAD_PARS } from './roads';
import type { RoadPicture } from './roads';
import type { Rest } from './terrain';
import { worn } from './water';
import type { Water } from './water';

/** Nodes along one side of a square of plants. */
const SQUARE = 16;

/**
 * Meters from the eye to the middle of a square where its plants change to
 * their far shapes, and where they change back. The gap stops flicker.
 */
const SIMPLER = 180;
const FULLER = 160;

/** Meters the eye moves before the trees near it are put in order again. */
const REORDER = 8;

/** Meters from the eye where tufts have shrunk to nothing. */
const TUFT_REACH = 110;

/** Meters around a harbor place without reeds and grass, so its post shows. */
const HARBOR_ROOM = 7;

/** Meters from the middle of a road without reeds and grass. */
const ROAD_ROOM = 0.95;

/** Meters that plants go into the ground, so none floats on a slope. */
const SUNK = 0.1;

/** Meters a plant stands above the drawn water. Hidden water lies deeper. */
const DRY = 0.04;

/** The part of a change in the wind that plants follow in each frame. */
const FOLLOW = 0.02;

/** Leaf cards of the near trees, as in the approved sample, and the far ones. */
const PINE_CARDS = [210, 35];
const BROAD_CARDS = [24, 4];

export type Kind = 'pine' | 'broad' | 'boulder' | 'reed' | 'tuft';

export interface Plant {
    /** The node it belongs to. Everything else follows from that number. */
    node: number;
    x: number;
    y: number;
    z: number;
    size: [x: number, y: number, z: number];
    turn: [x: number, y: number, z: number];
    /** How bright it is next to others of its kind. */
    tone: number;
}

/** Colors of the approved sample. */
const COLORS: Record<Kind, string> = {
    pine: '#dfe8dc',
    broad: '#e2e3c4',
    boulder: '#ffffff',
    reed: '#978a55',
    tuft: '#6d7440',
};

/** The approved sample warms leaves and blades on lit land by this much. */
const WARM = new Color(1.12, 1.05, 0.86);

/** Numbers from 0 to 1. */
export type Random = () => number;

export function randomFrom(seed: number): Random {
    const rng = createRng(seed);

    return () => nextRandom(rng) / 2 ** 32;
}

/** The first column and row of every square of plants. */
export function plantSquaresOf(size: MapSize): [column: number, row: number][] {
    const squares: [number, number][] = [];

    for (let row = 0; row < size; row += SQUARE) {
        for (let column = 0; column < size; column += SQUARE) {
            squares.push([column, row]);
        }
    }

    return squares;
}

/**
 * The plants of one square. Low plants come in rounds over the whole square, so
 * the first half of the list is a thinner version of all of it.
 */
export function plantsIn(
    ground: Ground,
    river: Water,
    column: number,
    row: number,
): Record<Kind, Plant[]> {
    const { size, height, water, terrain, resource } = ground.map;
    const found: Record<Kind, Plant[]> = {
        pine: [],
        broad: [],
        boulder: [],
        reed: [],
        tuft: [],
    };
    const rounds: Plant[][] = [];
    const posts = ground.map.harbors.map((node) => ground.position(node));
    const hidesPost = ({ x, z }: { x: number; z: number }) =>
        posts.some((post) => Math.hypot(post.x - x, post.z - z) < HARBOR_ROOM);

    for (let i = 0; i < SQUARE * SQUARE; i++) {
        const node =
            (row + Math.floor(i / SQUARE)) * size + column + (i % SQUARE);

        if (water[node] > height[node]) {
            continue;
        }

        const random = randomFrom(node);
        const around = (share: number) => 1 + (random() - 0.5) * 2 * share;
        const middle = ground.position(node);
        // Never outside the map, where the land is drawn too coarsely to stand
        // on. Every other row ends half a node distance further in.
        const near = (reach: number) => ({
            x: clamp(
                middle.x + (random() - 0.5) * reach,
                SPACING / 2,
                ground.width - SPACING / 2,
            ),
            z: clamp(middle.z + (random() - 0.5) * reach, 0, ground.depth),
        });
        const plant = (
            { x, z }: { x: number; z: number },
            size: Plant['size'],
            turn: Plant['turn'],
            share: number,
            sunk = SUNK,
        ): Plant => ({
            node,
            x,
            y: ground.height(x, z) - sunk,
            z,
            size,
            turn,
            tone: around(share),
        });
        const isDry = ({ x, z }: { x: number; z: number }) => {
            const land = ground.height(x, z);

            return land > river.surface(x, land, z) + DRY;
        };
        const lean = () => (random() - 0.5) * 0.09;

        if (resource[node] === RESOURCE.timber) {
            const above = middle.y - ground.waterLevel(middle.x, middle.z);
            const isPine = random() < smoothstep(3, 15, above);
            const spot = near(SPACING * 0.8);
            const size = around(isPine ? 0.35 : 0.3);
            found[isPine ? 'pine' : 'broad'].push(
                plant(
                    isDry(spot) ? spot : middle,
                    [size, size * around(0.16), size],
                    [lean(), random() * 6.283, lean()],
                    0.2,
                ),
            );
        } else if (resource[node] === RESOURCE.stone) {
            const spot = near(SPACING * 0.8);
            const size = 0.4 + random() ** 2 * 1.7;
            found.boulder.push(
                plant(
                    isDry(spot) ? spot : middle,
                    [size * around(0.3), size * 0.8, size],
                    [random() * 6.283, random() * 6.283, random() * 6.283],
                    0.1,
                    size * 0.25,
                ),
            );
        }

        const isReedy =
            terrain[node] === TERRAIN.marsh || terrain[node] === TERRAIN.shore;

        if (!isReedy && terrain[node] !== TERRAIN.grass) {
            continue;
        }

        const { x, z } = middle;
        const clumps = isReedy
            ? smoothstep(0.35, 0.7, noise(x * 0.07, z * 0.07)) * 12
            : smoothstep(0.1, 0.8, noise(x * 0.05, z * 0.05 + 9)) * 8;

        for (let round = 0; round < Math.round(clumps); round++) {
            const spot = near(SPACING);
            const size = around(isReedy ? 0.35 : 0.45);

            if (
                isDry(spot) &&
                !hidesPost(spot) &&
                ground.fromWalls(spot.x, spot.z) > LEVEL_END
            ) {
                (rounds[round] ??= []).push(
                    plant(
                        spot,
                        [size, size * around(0.16), size],
                        [lean(), random() * 6.283, lean()],
                        0.25,
                    ),
                );
            }
        }
    }

    for (const low of rounds.flat()) {
        const isTuft = terrain[low.node] === TERRAIN.grass;
        found[isTuft ? 'tuft' : 'reed'].push(low);
    }

    return found;
}

interface Shape {
    near: BufferGeometry;
    far: BufferGeometry;
    material: Material | Material[];
}

/** One kind of plant in one square. */
export type PlantMesh = InstancedMesh<BufferGeometry, Material | Material[]>;

/** Builds the plants of the whole map, and lets the page work in between. */
export async function createPlants(
    ground: Ground,
    river: Water,
    files: Files,
    calm: boolean,
    rest: Rest,
    roads: RoadPicture,
): Promise<Plants> {
    const plants = new Plants(files, calm, roads);

    for (const [column, row] of plantSquaresOf(ground.map.size)) {
        plants.add(plantsIn(ground, river, column, row));
        await rest();
    }

    return plants;
}

/**
 * Trees, boulders, reeds and tufts. They are scenery: a click goes through them
 * to the land. The leaf pictures belong to `files`, which frees them.
 */
export class Plants {
    /** Add these to the scene. */
    readonly meshes: PlantMesh[] = [];
    /** Where the wind blows, east and south. In a storm it is 1 long. */
    readonly wind = { value: new Vector2() };
    private readonly blowsTo = new Vector2();
    private readonly time = { value: 0 };
    private readonly shapes: Record<Kind, Shape>;
    private readonly low: PlantMesh[] = [];
    private readonly tufts: PlantMesh[] = [];

    constructor(
        files: Files,
        private readonly calm: boolean,
        private readonly roads: RoadPicture,
    ) {
        const random = randomFrom(1);
        const bark = surface(files, 'bark_brown_02', {
            metres: 1,
            tint: '#8d8074',
            key: 'bark',
        });
        const rock = surface(files, 'rock_face_03', {
            metres: 3,
            tint: '#8f9396',
        });
        const needles = this.foliage(needlePicture(files, random));
        const leaves = this.foliage(leafPicture(files, random));
        const blades = this.foliage(null);
        this.bend(bark, 0.004);
        this.bend(needles, 0.004);
        this.bend(leaves, 0.004);
        this.bend(blades, 0.12, 1e6, ROAD_ROOM);
        const grass = this.foliage(null);
        this.bend(grass, 0.6, TUFT_REACH, ROAD_ROOM);

        const pines = PINE_CARDS.map((cards, far) =>
            withTrunk(pine(random, cards), 11, 0.24, far === 1),
        );
        const broads = BROAD_CARDS.map((cards, far) =>
            withTrunk(broad(random, cards), 6, 0.26, far === 1),
        );
        const boulders = [4, 1].map((detail) =>
            worn(new IcosahedronGeometry(1, detail), 0.42),
        );
        const reeds = [clump(random, 11, 2, 1, 1), clump(random, 2, 2, 1, 3)];
        const tuft = clump(random, 8, 0.46, 1.05, 1);
        this.shapes = {
            pine: { near: pines[0], far: pines[1], material: [needles, bark] },
            broad: {
                near: broads[0],
                far: broads[1],
                material: [leaves, bark],
            },
            boulder: { near: boulders[0], far: boulders[1], material: rock },
            reed: { near: reeds[0], far: reeds[1], material: blades },
            tuft: { near: tuft, far: tuft, material: grass },
        };
    }

    /** Adds a mesh for every kind that grows in the square. */
    add(square: Record<Kind, Plant[]>): void {
        const matrix = new Matrix4();
        const position = new Vector3();
        const turn = new Quaternion();
        const angles = new Euler();
        const size = new Vector3();
        const color = new Color();

        for (const kind of Object.keys(square) as Kind[]) {
            const plants = square[kind];

            if (plants.length === 0) {
                continue;
            }

            const { near, material } = this.shapes[kind];
            const mesh: PlantMesh = new InstancedMesh(
                near,
                material,
                plants.length,
            );
            const shade = new Color(COLORS[kind]);

            if (kind !== 'boulder') {
                shade.multiply(WARM);
            }

            plants.forEach((plant, i) => {
                matrix.compose(
                    position.set(plant.x, plant.y, plant.z),
                    turn.setFromEuler(angles.set(...plant.turn)),
                    size.set(...plant.size),
                );
                mesh.setMatrixAt(i, matrix);
                mesh.setColorAt(
                    i,
                    color.copy(shade).multiplyScalar(plant.tone),
                );
            });
            const isLow = kind === 'reed' || kind === 'tuft';
            mesh.castShadow = !isLow;
            mesh.receiveShadow = true;
            mesh.onBeforeShadow = useCoarsePicture;
            // Drawn before the land, so the land they hide costs nothing.
            mesh.renderOrder = -1;
            mesh.computeBoundingSphere();
            mesh.userData = {
                kind,
                middle: mesh.boundingSphere!.center,
                orderedFrom: new Vector3(Infinity),
            };
            this.meshes.push(mesh);

            if (isLow) {
                this.low.push(mesh);
            }

            if (kind === 'tuft') {
                this.tufts.push(mesh);
            }
        }
    }

    setWind({ direction, strength }: Wind): void {
        const angle = (direction / 16) * Math.PI * 2;
        this.blowsTo
            .set(Math.cos(angle), Math.sin(angle))
            .multiplyScalar(this.calm ? 0 : strength / 8);
    }

    /** Call it once per frame, after the camera has moved. */
    update(eye: Vector3, now: number): void {
        this.time.value = now / 1000;
        this.wind.value.lerp(this.blowsTo, FOLLOW);

        for (const mesh of this.meshes) {
            const { near, far } = this.shapes[mesh.userData.kind as Kind];
            const distance = eye.distanceTo(mesh.userData.middle as Vector3);

            if (distance > SIMPLER) {
                mesh.geometry = far;
            } else if (distance < FULLER) {
                mesh.geometry = near;
            }

            if (
                Array.isArray(mesh.material) &&
                mesh.geometry === near &&
                eye.distanceTo(mesh.userData.orderedFrom as Vector3) > REORDER
            ) {
                nearestFirst(mesh, eye);
            }
        }

        for (const mesh of this.tufts) {
            const { center, radius } = mesh.boundingSphere!;
            mesh.visible = eye.distanceTo(center) < TUFT_REACH + radius;
        }
    }

    /** Draws only half of the reeds and tufts. */
    thin(): void {
        for (const mesh of this.low) {
            mesh.count = Math.ceil(mesh.count / 2);
        }
    }

    dispose(): void {
        for (const mesh of this.meshes) {
            mesh.dispose();
        }

        for (const { near, far, material } of Object.values(this.shapes)) {
            near.dispose();
            far.dispose();
            [material].flat().forEach((each) => each.dispose());
        }
    }

    /** Leaves let light through, so both sides take the light of the crown. */
    private foliage(map: CanvasTexture | null): MeshStandardMaterial {
        const material = new MeshStandardMaterial({
            map,
            alphaTest: map ? 0.42 : 0,
            vertexColors: !map,
            side: DoubleSide,
            roughness: 0.85,
            envMapIntensity: 0.8,
        });
        material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    '#include <normal_fragment_begin>',
                    '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
                )
                // At the edge of a thin blade the color can come out below
                // zero, which the camera turns into a black dot.
                .replace(
                    '#include <color_fragment>',
                    '#include <color_fragment>\ndiffuseColor.rgb = max(diffuseColor.rgb, 0.);',
                );
        };

        return material;
    }

    /**
     * Lets a storm push a plant `amount` meters aside at 1 m height, and four
     * times as far at 2 m. Beyond `reach` meters it shrinks to nothing, and so
     * it does where the middle of a road is nearer than `room`.
     */
    private bend(
        material: MeshStandardMaterial,
        amount: number,
        reach = 1e6,
        room = 0,
    ): void {
        const before = material.onBeforeCompile.bind(material);
        material.onBeforeCompile = (shader, renderer) => {
            before(shader, renderer);
            Object.assign(shader.uniforms, {
                uWind: this.wind,
                uTime: this.time,
                uBend: { value: new Vector3(amount, reach, room) },
                ...this.roads.uniforms,
            });
            shader.vertexShader = shader.vertexShader
                .replace(
                    '#include <common>',
                    `#include <common>\nuniform vec2 uWind; uniform vec3 uBend; uniform float uTime;\n${ROAD_PARS}`,
                )
                .replace('#include <begin_vertex>', BEND);
        };
    }
}

// The wind has the same direction for all, so it is turned back by the turn of
// each plant before that turn is applied.
const BEND = `#include <begin_vertex>
{
    vec3 root = instanceMatrix[3].xyz;
    float gust = .65 + .35 * sin(uTime * 1.1 + root.x * .11 + root.z * .07) + .12 * sin(uTime * 2.7 + root.x * .9 + root.z * .7);
    vec3 push = vec3(uWind.x, 0., uWind.y) * gust * uBend.x * position.y * position.y;
    transformed += push * mat3(instanceMatrix) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
    transformed *= 1. - smoothstep(uBend.y * .6, uBend.y, distance(cameraPosition, root));
    if (uBend.z > 0. && fromRoad(root.xz) < uBend.z) transformed *= 0.;
}`;

/**
 * Puts the trees of a square in order, so the graphics card can skip the many
 * leaves that nearer trees hide.
 */
function nearestFirst(mesh: PlantMesh, eye: Vector3): void {
    const { instanceMatrix: places, instanceColor: colors } = mesh;
    const [oldPlaces, oldColors] = [places.clone(), colors!.clone()];
    const at = new Matrix4();
    const place = new Vector3();
    Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, at);

        return { i, distance: place.setFromMatrixPosition(at).distanceTo(eye) };
    })
        .sort((a, b) => a.distance - b.distance)
        .forEach(({ i }, to) => {
            places.copyAt(to, oldPlaces, i);
            colors!.copyAt(to, oldColors, i);
        });
    places.needsUpdate = colors!.needsUpdate = true;
    (mesh.userData.orderedFrom as Vector3).copy(eye);
}

/** Leaves throw shadows with the coarse copy of their picture. */
const useCoarsePicture: PlantMesh['onBeforeShadow'] = (...all) => {
    const material = all[5] as MeshDepthMaterial;

    if (material.map) {
        material.map = material.map.userData.coarse as CanvasTexture;
    }
};

function picture(
    files: Files,
    draw: (context: CanvasRenderingContext2D) => void,
): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    draw(canvas.getContext('2d')!);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    // Sharp reads from the side took half the time of drawing the shadows of a
    // forest, and shadows do not show them.
    const coarse = texture.clone();
    coarse.anisotropy = 1;
    texture.userData.coarse = coarse;
    files.scans.push(texture, coarse);

    return texture;
}

/** A twig of a pine with its side twigs, growing up from the lower edge. */
function needlePicture(files: Files, random: Random): CanvasTexture {
    return picture(files, (context) => {
        context.lineCap = 'round';
        const line = (x: number, y: number, angle: number, length: number) => {
            context.beginPath();
            context.moveTo(x, y);
            context.lineTo(
                x + Math.cos(angle) * length,
                y + Math.sin(angle) * length,
            );
            context.stroke();
        };
        const twig = (
            x: number,
            y: number,
            angle: number,
            length: number,
            isSide: boolean,
        ) => {
            const needles = length / 4.2;

            for (let i = 0; i < needles; i++) {
                const along = i / needles;
                const atX = x + Math.cos(angle) * length * along;
                const atY = y + Math.sin(angle) * length * along;

                for (const side of [-1, 1]) {
                    context.strokeStyle = `hsl(${92 + random() * 34} ${20 + random() * 16}% ${19 + random() * 19}%)`;
                    context.lineWidth = 1.7;
                    line(
                        atX,
                        atY,
                        angle + side * (0.75 + random() * 0.35),
                        (isSide ? 12 : 13) *
                            (1 - along * 0.45) *
                            (0.7 + random() * 0.5),
                    );

                    if (!isSide && i % 5 === 3) {
                        twig(
                            atX,
                            atY,
                            angle + side * 0.8,
                            96 * (1 - along * 0.8),
                            true,
                        );
                    }
                }
            }

            context.strokeStyle = '#3b2d22';
            context.lineWidth = isSide ? 1.5 : 3;
            line(x, y, angle, length * 0.95);
        };
        twig(128, 250, -Math.PI / 2, 236, false);
    });
}

/** A round bunch of leaves. */
function leafPicture(files: Files, random: Random): CanvasTexture {
    return picture(files, (context) => {
        for (let i = 0; i < 110; i++) {
            const angle = random() * 6.283;
            const out = Math.sqrt(random()) * 104;
            const length = 13 + random() * 9;
            context.save();
            context.translate(
                128 + Math.cos(angle) * out,
                128 + Math.sin(angle) * out,
            );
            context.rotate(random() * 6.283);
            context.fillStyle = `hsl(${66 + random() * 34} ${24 + random() * 18}% ${22 + random() * 20}%)`;
            context.beginPath();
            context.ellipse(0, 0, length, length * 0.42, 0, 0, 6.283);
            context.fill();
            context.strokeStyle = 'rgba(230, 230, 170, .25)';
            context.beginPath();
            context.moveTo(-length, 0);
            context.lineTo(length, 0);
            context.stroke();
            context.restore();
        }
    });
}

/** A flat piece with a picture of leaves on it. */
interface Card {
    /** The middle of its lower edge. */
    at: Vector3;
    /** From the lower edge to the upper one. */
    along: Vector3;
    up: Vector3;
    width: number;
    length: number;
    /** Which way it takes light, whatever way it faces. */
    normal: Vector3;
}

function shapeOf(
    places: number[],
    normals: number[],
    pictures: number[],
    index: number[],
): BufferGeometry {
    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute(places, 3));
    shape.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    shape.setAttribute('uv', new Float32BufferAttribute(pictures, 2));
    shape.setIndex(index);

    return shape;
}

function cards(list: Card[]): BufferGeometry {
    const places: number[] = [];
    const normals: number[] = [];
    const pictures: number[] = [];
    const index: number[] = [];

    list.forEach(({ at, along, up, width, length, normal }, i) => {
        const aside = new Vector3()
            .crossVectors(along, up)
            .normalize()
            .multiplyScalar(width / 2);

        for (const [side, end] of [
            [-1, 0],
            [1, 0],
            [1, 1],
            [-1, 1],
        ]) {
            places.push(
                ...at
                    .clone()
                    .addScaledVector(aside, side)
                    .addScaledVector(along, length * end),
            );
            normals.push(...normal);
            pictures.push((side + 1) / 2, end);
        }

        index.push(...[0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner));
    });

    return shapeOf(places, normals, pictures, index);
}

/** The crown of a pine, 11 m high. Fewer cards are wider ones. */
function pine(random: Random, count: number): BufferGeometry {
    const wider = Math.sqrt(PINE_CARDS[0] / count);
    const list: Card[] = [];

    for (let i = 0; i < count; i++) {
        const part = (i / count) ** 0.82;
        const angle = i * 2.399 + random() * 0.7;
        const [east, south] = [Math.cos(angle), Math.sin(angle)];
        const length =
            ((1 - part) ** 0.8 * 2.7 + 0.4) * (0.62 + random() * 0.62);
        const drop = 0.42 - part * 0.75 + (random() - 0.5) * 0.3;
        // The few wide ones also stand up more, or they vanish from the side.
        const roll = (random() - 0.5) * 1.5 * wider;
        list.push({
            at: new Vector3(east * 0.04, 1.3 + part * 9.6, south * 0.04),
            along: new Vector3(east, -drop, south).normalize(),
            up: new Vector3(-south * roll, 1, east * roll),
            width: length * 0.78 * wider,
            length,
            normal: new Vector3(east, 0.55, south).normalize(),
        });
    }

    for (let i = 0; i < 2; i++) {
        list.push({
            at: new Vector3(0, 10.2, 0),
            along: new Vector3(
                (random() - 0.5) * 0.2,
                1,
                (random() - 0.5) * 0.2,
            ).normalize(),
            up: new Vector3(Math.cos(i * 1.57), 0, Math.sin(i * 1.57)),
            width: 0.55,
            length: 1.3,
            normal: new Vector3(0, 1, 0),
        });
    }

    return cards(list);
}

/** The crown of a broadleaf tree: 13 lumps with `count` cards each. */
function broad(random: Random, count: number): BufferGeometry {
    const wider = Math.sqrt(BROAD_CARDS[0] / count);
    const middle = new Vector3(0, 5.2, 0);
    const any = () => random() - 0.5;
    const list: Card[] = [];

    for (let lump = 0; lump < 13; lump++) {
        const angle = lump * 2.4;
        const out = lump === 0 ? 0 : 1 + random() * 1.5;
        const heart = new Vector3(
            Math.cos(angle) * out,
            4.6 + random() * 3.1,
            Math.sin(angle) * out,
        );

        for (let i = 0; i < count; i++) {
            const outward = new Vector3(
                any(),
                random() - 0.42,
                any(),
            ).normalize();
            const at = heart
                .clone()
                .addScaledVector(outward, 1 + random() * 0.45);
            const along = new Vector3(any(), any(), any()).normalize();
            const size = (1.2 + random() * 0.7) * wider;
            list.push({
                at: at.clone().addScaledVector(along, -size / 2),
                along,
                up: outward,
                width: size,
                length: size,
                normal: at
                    .clone()
                    .sub(middle)
                    .normalize()
                    .lerp(outward, 0.4)
                    .normalize(),
            });
        }
    }

    return cards(list);
}

/** Leaves are the first group of the shape, and the trunk is the second. */
function withTrunk(
    leaves: BufferGeometry,
    height: number,
    radius: number,
    isFar: boolean,
): BufferGeometry {
    const trunk = worn(
        new CylinderGeometry(
            radius * 0.25,
            radius,
            height,
            isFar ? 5 : 8,
            isFar ? 1 : 5,
        ).translate(0, height / 2 - 0.3, 0),
        0.06,
    );

    return mergeGeometries([leaves, trunk], true);
}

/** Bent blades of reed or grass that stand together. */
function clump(
    random: Random,
    blades: number,
    height: number,
    reach: number,
    wider: number,
): BufferGeometry {
    const places: number[] = [];
    const normals: number[] = [];
    const pictures: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];

    for (let blade = 0; blade < blades; blade++) {
        const angle = random() * 6.283;
        const [east, south] = [Math.cos(angle), Math.sin(angle)];
        const x = (random() - 0.5) * reach;
        const z = (random() - 0.5) * reach;
        const length = height * (0.6 + random() * 0.6);
        const bow = length * (0.2 + random() * 0.4);
        const half = (0.03 + height * 0.025) * wider;
        const first = blade * 6;

        for (let level = 0; level <= 2; level++) {
            const part = level / 2;
            const out = bow * part * part;
            const wide = half * (1 - part);
            const light = 0.35 + part * 0.75;

            for (const side of [-1, 1]) {
                places.push(
                    x + east * out - south * wide * side,
                    length * part * (1 - part * 0.18),
                    z + south * out + east * wide * side,
                );
                normals.push(east * 0.35, 1, south * 0.35);
                pictures.push(0, 0);
                colors.push(light, light * 0.96, light * (0.72 - part * 0.1));
            }
        }

        index.push(
            ...[0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5].map(
                (corner) => first + corner,
            ),
        );
    }

    const shape = shapeOf(places, normals, pictures, index);
    shape.setAttribute('color', new Float32BufferAttribute(colors, 3));

    return shape;
}
