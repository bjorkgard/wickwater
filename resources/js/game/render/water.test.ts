import { MeshStandardMaterial } from 'three';
import type { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES, neighbour } from '../sim/map';
import type { GameMap } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { DROP, Ground } from './ground';
import type { Files } from './look.js';
import { createTerrain } from './terrain';
import { Water } from './water';

// Node cannot load pictures, and the shape of the water does not need them.
vi.mock('./look.js', () => ({
    color: () => null,
    surface: () => new MeshStandardMaterial(),
}));

vi.setConfig({ testTimeout: 30_000 });

/** Water on the map, one geometry per square, and the water around it. */
async function build(map: GameMap) {
    const ground = new Ground(map);
    const water = new Water(ground);
    const meshes = await createTerrain(
        ground,
        {} as Files,
        () => Promise.resolve(),
        () => {},
        water,
    );
    const all = meshes
        .filter((mesh) => mesh.material === water.material)
        .map((mesh) => mesh.geometry);

    return { ground, water, squares: all.slice(0, -1), around: all.at(-1)! };
}

const place = (geometry: BufferGeometry, corner: number) => {
    const { position } = geometry.attributes;

    return `${position.getX(corner)} ${position.getZ(corner)}`;
};

/** Every corner by its place on the ground. */
function cornersOf(geometries: BufferGeometry[]) {
    const corners = new Map<
        string,
        { y: number; depth: number; flow: [number, number] }
    >();

    for (const geometry of geometries) {
        const { position, aFlow, aDepth } = geometry.attributes;

        for (let i = 0; i < position.count; i++) {
            corners.set(place(geometry, i), {
                y: position.getY(i),
                depth: aDepth.getX(i),
                flow: [aFlow.getX(i), aFlow.getY(i)],
            });
        }
    }

    return corners;
}

/** Meters that the open edges of the water hang above the land, at most. */
function highestLip(ground: Ground, squares: BufferGeometry[]): number {
    const sides = new Map<string, [number, number, number][]>();

    for (const geometry of squares) {
        const { position } = geometry.attributes;
        const index = geometry.index!;

        for (let i = 0; i < index.count; i++) {
            const next = i % 3 === 2 ? i - 2 : i + 1;
            const ends = [index.getX(i), index.getX(next)];
            const key = ends
                .map((corner) => place(geometry, corner))
                .sort()
                .join(' to ');

            // The second triangle on the same side closes it.
            if (!sides.delete(key)) {
                sides.set(
                    key,
                    ends.map((corner) => [
                        position.getX(corner),
                        position.getY(corner),
                        position.getZ(corner),
                    ]),
                );
            }
        }
    }

    const heights = [...sides.values()]
        // The water outside the map goes on where the map ends.
        .filter(
            ([[x1, , z1], [x2, , z2]]) =>
                Math.min(x1, x2) > 2.1 &&
                Math.max(x1, x2) < ground.width - 2.1 &&
                Math.min(z1, z2) > 0.1 &&
                Math.max(z1, z2) < ground.depth - 0.1,
        )
        .flat()
        .map(([x, y, z]) => y - ground.height(x, z));
    expect(heights.length).toBeGreaterThan(100);

    return Math.max(...heights);
}

describe.each(MAP_SIZES)('the water at size %i', (size) => {
    const map = testValley(size);
    const nodes = Array.from({ length: size * size }, (_, node) => node);
    const isWet = (node: number) => map.water[node] > map.height[node];

    it('flows toward the downstream neighbour, and only in the river', async () => {
        const { ground, squares } = await build(map);
        const corners = cornersOf(squares);
        const wrong: number[] = [];

        for (const node of nodes.filter(isWet)) {
            const { x, z } = ground.position(node);
            const { y, flow } = corners.get(
                `${Math.fround(x)} ${Math.fround(z)}`,
            )!;
            const [east, south] = flow;
            expect(y).toBeCloseTo(map.water[node] / 10 - DROP, 4);

            if (map.flow[node] === 0) {
                // Corners are stored with fewer digits, hence not exactly zero.
                expect(Math.hypot(east, south)).toBeLessThan(1e-4);
                continue;
            }

            const to = ground.position(neighbour(size, node, map.flow[node]));
            const along =
                (east * (to.x - x) + south * (to.z - z)) /
                (Math.hypot(east, south) * Math.hypot(to.x - x, to.z - z));

            // Nearer to this neighbour than to the opposite half of the six.
            if (!(along > 0.5)) {
                wrong.push(node);
            }
        }

        expect(wrong).toEqual([]);
    });

    it('covers no dry node', async () => {
        const { ground, squares } = await build(map);
        const corners = cornersOf(squares);
        const covered = nodes.filter((node) => {
            const { x, y, z } = ground.position(node);
            const corner = corners.get(`${Math.fround(x)} ${Math.fround(z)}`);

            return !isWet(node) && corner !== undefined && corner.y >= y;
        });

        expect(covered).toEqual([]);
    });

    it('ends below the land everywhere', async () => {
        const { ground, squares } = await build(map);
        expect(highestLip(ground, squares)).toBeLessThan(0.001);
    });

    it('needs no water level on dry nodes', async () => {
        const { ground, squares } = await build({
            ...map,
            water: map.water.map((level, node) =>
                isWet(node) ? level : Math.min(0, map.height[node]),
            ),
        });
        const filled = cornersOf((await build(map)).squares);
        const seen = [...cornersOf(squares)].filter(
            ([at, { depth }]) => depth > 0 && (filled.get(at)?.depth ?? 0) > 0,
        );
        expect(seen.length).toBeGreaterThan(nodes.filter(isWet).length);
        expect(seen.filter(([at, { y }]) => filled.get(at)!.y !== y)).toEqual(
            [],
        );
        expect(highestLip(ground, squares)).toBeLessThan(0.001);
    });

    it('goes on outside the map without a step', async () => {
        const { squares, around } = await build(map);
        const inside = cornersOf(squares);
        const shared = [...cornersOf([around])].filter(([at]) =>
            inside.has(at),
        );
        expect(shared.length).toBeGreaterThan(size);
        expect(shared.filter(([at, { y }]) => inside.get(at)!.y !== y)).toEqual(
            [],
        );
    });

    it('has stones in the river, each with open water downstream', () => {
        const ground = new Ground(map);
        const { stones } = new Water(ground);
        expect(stones.length).toBeGreaterThan(size / 8);

        for (const { x, z, angle, radius } of stones) {
            const node = ground.nearestNode(x, z);
            const to = ground.position(neighbour(size, node, map.flow[node]));
            const from = ground.position(node);
            const [east, south] = [Math.cos(angle), Math.sin(angle)];
            expect(
                (east * (to.x - from.x) + south * (to.z - from.z)) / 4,
            ).toBeGreaterThan(0.5);

            for (const meters of [0, 2, 4]) {
                const at = [x + east * meters, z + south * meters] as const;
                expect(ground.height(...at)).toBeLessThan(
                    ground.waterLevel(...at) - DROP,
                );
            }

            expect(radius).toBeGreaterThan(0.3);
        }
    });
});
