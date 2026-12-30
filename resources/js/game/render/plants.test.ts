import { Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES, RESOURCE, TERRAIN } from '../sim/map';
import type { MapSize } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import type { Files } from './look.js';
import { createPlants, plantsIn, plantSquaresOf } from './plants';
import type { Kind, Plant } from './plants';
import { createTerrain } from './terrain';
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

        for (const { x, y, z } of Object.values(plants).flat()) {
            expect(Math.abs(y - ground.height(x, z))).toBeLessThan(0.8);
        }
    });
});

describe('the drawn plants', () => {
    const size: MapSize = 128;
    const build = (calm = false) => {
        const ground = new Ground(testValley(size));

        return createPlants(ground, new Water(ground), files(), calm, rest);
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
