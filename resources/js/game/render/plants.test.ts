import {
    Box3,
    Color,
    Matrix4,
    MeshDepthMaterial,
    MeshStandardMaterial,
    Raycaster,
    Triangle,
    Vector3,
} from 'three';
import type { Mesh, Texture } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES, RESOURCE, TERRAIN } from '../sim/map';
import type { MapSize } from '../sim/map';
import { sampleGrounds } from '../sim/sample-grounds';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import type { Files } from './look.js';
import { createPlants, plantsIn, plantSquaresOf } from './plants';
import type { Kind, Plant, PlantMesh } from './plants';
import { createTerrain } from './terrain';
import { RoadPicture } from './roads';
import { Water } from './water';

// Node cannot load pictures or draw them, and no test here looks at one.
vi.mock('./look.js', () => ({
    color: () => null,
    surface: () => new MeshStandardMaterial(),
}));
vi.stubGlobal('document', {
    createElement: () => ({
        getContext: () =>
            new Proxy({}, { get: () => () => {}, set: () => true }),
    }),
});

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const rest = () => Promise.resolve();
const files = () => ({ scans: [] }) as unknown as Files;

/** Every plant on the map, by kind. */
function allPlants(
    ground: Ground,
    water = new Water(ground),
): Record<Kind, Plant[]> {
    const all: Record<Kind, Plant[]> = {
        pine: [],
        broad: [],
        boulder: [],
        reed: [],
        tuft: [],
    };

    for (const [column, row] of plantSquaresOf(ground.map.size)) {
        const here = plantsIn(ground, water, column, row);

        for (const kind of Object.keys(all) as Kind[]) {
            all[kind].push(...here[kind]);
        }
    }

    return all;
}

/** Tells how high the drawn triangles are at a point on the map. */
function heightOf(meshes: Mesh[]): (x: number, z: number) => number {
    const CELL = 4;
    const cells = new Map<string, Triangle[]>();

    for (const { geometry } of meshes) {
        const { position } = geometry.attributes;
        const index = geometry.index!;

        for (let i = 0; i < index.count; i += 3) {
            const [a, b, c] = [0, 1, 2].map((k) =>
                new Vector3().fromBufferAttribute(position, index.getX(i + k)),
            );
            const triangle = new Triangle(a, b, c);
            const { min, max } = new Box3().setFromPoints([a, b, c]);

            // The large ones far outside the map cannot be under a plant.
            if (max.x - min.x > 50 || max.z - min.z > 50) {
                continue;
            }

            for (let x = Math.floor(min.x / CELL); x <= max.x / CELL; x++) {
                for (let z = Math.floor(min.z / CELL); z <= max.z / CELL; z++) {
                    const key = `${x} ${z}`;
                    cells.set(key, cells.get(key) ?? []);
                    cells.get(key)!.push(triangle);
                }
            }
        }
    }

    return (x, z) => {
        const key = `${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`;

        for (const { a, b, c } of cells.get(key) ?? []) {
            const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
            const toB =
                ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
            const toC =
                ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;

            if (toB >= -1e-6 && toC >= -1e-6 && toB + toC <= 1 + 1e-6) {
                return a.y + (b.y - a.y) * toB + (c.y - a.y) * toC;
            }
        }

        return NaN;
    };
}

describe.each(MAP_SIZES)('plants at size %i', (size) => {
    let ground: Ground;
    let plants: Record<Kind, Plant[]>;

    beforeAll(() => {
        ground = new Ground(testValley(size));
        plants = allPlants(ground);
    });

    it('are the same for the same map', () => {
        expect(allPlants(new Ground(testValley(size)))).toEqual(plants);
    });

    it('stand where the map says', () => {
        const { height, water, resource, terrain } = ground.map;
        const dry = (isWanted: (node: number) => boolean) =>
            [...height.keys()].filter(
                (node) => water[node] <= height[node] && isWanted(node),
            ).length;
        const kindsAt = (list: Plant[]) =>
            new Set(list.map(({ node }) => terrain[node]));

        expect(plants.pine.length + plants.broad.length).toBe(
            dry((node) => resource[node] === RESOURCE.timber),
        );
        expect(plants.boulder.length).toBe(
            dry((node) => resource[node] === RESOURCE.stone),
        );
        expect(kindsAt(plants.reed)).toEqual(
            new Set([TERRAIN.marsh, TERRAIN.shore]),
        );
        expect(kindsAt(plants.tuft)).toEqual(new Set([TERRAIN.grass]));

        const mean = (list: Plant[]) =>
            list.reduce(
                (sum, { x, y, z }) => sum + y - ground.waterLevel(x, z),
                0,
            ) / list.length;
        expect(mean(plants.pine)).toBeGreaterThan(mean(plants.broad) + 5);
    });

    it('stand on the drawn ground and out of the drawn water', async () => {
        const water = new Water(ground);
        const meshes = await createTerrain(
            ground,
            files(),
            rest,
            () => {},
            water,
        );
        const surfaces = meshes.filter(
            (mesh) => mesh.material === water.material,
        );
        // Tests every triangle under a plant, so some of the plants near
        // water are enough.
        const near = Object.values(plants)
            .flat()
            .filter(({ x, y, z }) => y < ground.waterLevel(x, z) + 0.3);
        const step = Math.ceil(near.length / 1500);
        const ray = new Raycaster();
        const down = new Vector3(0, -1, 0);
        const drowned = near.filter(({ x, z }, i) => {
            if (i % step !== 0) {
                return false;
            }

            ray.set(new Vector3(x, 1000, z), down);
            const [hit] = ray.intersectObjects(surfaces as Mesh[], false);

            return hit && hit.point.y > ground.height(x, z);
        });

        expect(near.length).toBeGreaterThan(100);
        expect(drowned).toEqual([]);

        const drawn = heightOf(
            meshes.filter((mesh) => mesh.material !== water.material),
        );
        const wrong = (Object.keys(plants) as Kind[]).flatMap((kind) =>
            plants[kind].filter(({ x, y, z, size: [, , width] }) => {
                // Meters that its base goes into the land.
                const sunk = kind === 'boulder' ? width * 0.25 : 0.1;

                return !(Math.abs(y + sunk - drawn(x, z)) < 0.05);
            }),
        );
        expect(wrong).toEqual([]);
    });
});

describe('the drawn plants', () => {
    const size: MapSize = 128;
    const build = (calm = false) => {
        const ground = new Ground(testValley(size));

        return createPlants(
            ground,
            new Water(ground),
            files(),
            calm,
            rest,
            new RoadPicture(ground),
        );
    };

    it('switch once at the border distance, not back and forth', async () => {
        const plants = await build();
        const [mesh] = plants.meshes;
        const middle = mesh.userData.middle as Vector3;
        const eye = new Vector3();
        let shape = mesh.geometry;
        let switches = 0;
        const stand = (distance: number) => {
            plants.update(eye.copy(middle).setX(middle.x + distance), 0);

            if (mesh.geometry !== shape) {
                shape = mesh.geometry;
                switches++;
            }
        };

        stand(50);
        switches = 0;

        // Trembles by 8 m around every distance on the way out and back.
        for (let distance = 50; distance < 400; distance += 0.5) {
            stand(distance + (distance % 1 === 0 ? 4 : -4));
        }

        expect(switches).toBe(1);

        for (let distance = 400; distance > 50; distance -= 0.5) {
            stand(distance + (distance % 1 === 0 ? 4 : -4));
        }

        expect(switches).toBe(2);
    });

    it('have about a sixth of the leaves far away', async () => {
        const plants = await build();
        const leaves = () =>
            plants.meshes
                .filter((mesh) => mesh.geometry.groups.length === 2)
                .map((mesh) => mesh.geometry.groups[0].count);
        plants.update(new Vector3(256, 0, 220), 0);
        const mixed = new Set(leaves());
        plants.update(new Vector3(256, 5000, 220), 0);
        const far = new Set(leaves());

        // Two kinds of tree: two shapes far away, and near ones besides.
        expect(far.size).toBe(2);
        expect(mixed.size).toBeGreaterThan(2);
        const near = [...mixed].filter((count) => !far.has(count));
        const ratio = Math.max(...far) / Math.max(...near);
        expect(ratio).toBeGreaterThan(1 / 8);
        expect(ratio).toBeLessThan(1 / 5);
    });

    it('read their pictures coarsely for shadows, and sharply for the eye', async () => {
        const plants = await build();
        const trees = plants.meshes.filter((mesh) =>
            Array.isArray(mesh.material),
        );
        expect(trees.length).toBeGreaterThan(0);

        for (const mesh of trees) {
            const [{ map: sharp }, bark] =
                mesh.material as MeshStandardMaterial[];
            const map = (own: Texture | null) => {
                const shadow = new MeshDepthMaterial({ map: own });
                const no = null as never;
                mesh.onBeforeShadow(no, no, no, no, no, shadow, no);

                return shadow.map;
            };

            expect(sharp!.anisotropy).toBe(8);
            expect(map(sharp)!.anisotropy).toBe(1);
            expect(map(sharp)!.image).toBe(sharp!.image);
            expect(map(bark.map)).toBe(null);
        }
    });

    it('are drawn from the nearest tree to the farthest near the eye', async () => {
        const plants = await build();
        const trees = plants.meshes.filter((mesh) =>
            Array.isArray(mesh.material),
        );
        const at = new Matrix4();
        const place = new Vector3();
        const color = new Color();
        const list = (mesh: PlantMesh) =>
            Array.from({ length: mesh.count }, (_, i) => {
                mesh.getMatrixAt(i, at);
                mesh.getColorAt(i, color);

                return [...at.elements, ...color.toArray()].join(' ');
            }).sort();
        const before = trees.map(list);

        for (const eye of [
            new Vector3(256, 20, 220),
            new Vector3(200, 20, 400),
        ]) {
            plants.update(eye, 0);
            const near = trees.filter(
                ({ userData }) => eye.distanceTo(userData.middle) < 150,
            );
            expect(near.length).toBeGreaterThan(3);

            for (const mesh of near) {
                const distances = Array.from({ length: mesh.count }, (_, i) => {
                    mesh.getMatrixAt(i, at);

                    return place.setFromMatrixPosition(at).distanceTo(eye);
                });
                expect(distances).toEqual([...distances].sort((a, b) => a - b));
            }
        }

        // Every tree is still there, with its own color.
        expect(trees.map(list)).toEqual(before);
    });

    it('hide the tufts far away', async () => {
        const plants = await build();
        const hidden = () =>
            plants.meshes.filter((mesh) => !mesh.visible).length;
        plants.update(new Vector3(256, 5000, 220), 0);
        const all = hidden();
        plants.update(new Vector3(256, 20, 220), 0);

        expect(all).toBeGreaterThan(0);
        expect(hidden()).toBeLessThan(all);
    });

    it('thin out low plants evenly, and leave the trees', async () => {
        const plants = await build();
        const count = () => plants.meshes.map((mesh) => mesh.count);
        const before = count();
        plants.thin();
        const after = count();
        const isTree = plants.meshes.map(
            (mesh) => mesh.geometry.groups.length === 2,
        );

        expect(after.filter((_, i) => isTree[i])).toEqual(
            before.filter((_, i) => isTree[i]),
        );
        expect(after.some((value, i) => value < before[i] * 0.6)).toBe(true);
    });

    it('are all freed', async () => {
        const plants = await build();
        const freed = new Set<unknown>();

        for (const mesh of plants.meshes) {
            mesh.addEventListener('dispose', () => freed.add(mesh));
        }

        plants.dispose();
        expect(freed.size).toBe(plants.meshes.length);
        expect(freed.size).toBeGreaterThan(0);
    });

    it('bend with the wind, and stand still when the visitor is calm', async () => {
        const windy = await build();
        windy.setWind({ direction: 4, strength: 8 });

        for (let frame = 0; frame < 600; frame++) {
            windy.update(new Vector3(), frame * 16);
        }

        // Direction 4 of 16 is a quarter turn clockwise from east: south.
        expect(windy.wind.value.x).toBeCloseTo(0, 2);
        expect(windy.wind.value.y).toBeCloseTo(1, 2);

        const calm = await build(true);
        calm.setWind({ direction: 4, strength: 8 });
        calm.update(new Vector3(), 1000);
        expect(calm.wind.value.length()).toBe(0);
    });
});

describe('headquarters', () => {
    it.each([
        ['valley', testValley(128)],
        ['sample map', sampleGrounds()],
    ])('of the %s have nothing growing or lying inside', (_, map) => {
        const ground = new Ground(map);
        const { reed, tuft, pine, broad, boulder } = allPlants(ground);
        const nearest = (list: Plant[]) =>
            Math.min(...list.map(({ x, z }) => ground.fromWalls(x, z)));

        // Blades of grass reach half a meter to the side.
        expect(nearest([...reed, ...tuft])).toBeGreaterThan(0.6);
        expect(nearest([...reed, ...tuft])).toBeLessThan(2);
        // And a crown nearly three.
        expect(nearest([...pine, ...broad, ...boulder])).toBeGreaterThan(3);
    });
});

describe('harbor places', () => {
    it('are kept free of reeds and grass, so the post can be seen', () => {
        const map = sampleGrounds();
        const ground = new Ground(map);
        const { reed, tuft } = allPlants(ground);
        const nearest = map.harbors.map((node) => {
            const { x, z } = ground.position(node);

            return Math.min(
                ...[...reed, ...tuft].map((plant) =>
                    Math.hypot(plant.x - x, plant.z - z),
                ),
            );
        });

        expect(nearest).toHaveLength(3);

        for (const distance of nearest) {
            expect(distance).toBeGreaterThanOrEqual(7);
            // The shore around it still has its reeds.
            expect(distance).toBeLessThan(20);
        }
    });
});
