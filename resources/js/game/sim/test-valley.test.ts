import { describe, expect, it } from 'vite-plus/test';
import { MAP_SIZES, neighbour, RESOURCE, TERRAIN } from './map';
import { testValley } from './test-valley';

describe.each(MAP_SIZES)('the test valley at size %i', (size) => {
    const map = testValley(size);
    const nodes = Array.from({ length: size * size }, (_, node) => node);
    const isWet = (node: number) => map.water[node] > map.height[node];
    const steepest = (node: number) =>
        Math.max(
            ...[1, 2, 3, 4, 5, 6].map((direction) => {
                const other = neighbour(size, node, direction);

                return other === -1
                    ? 0
                    : Math.abs(map.height[node] - map.height[other]);
            }),
        );

    it('has a river that never flows uphill and reaches the sea', () => {
        const sources = nodes.slice(0, size).filter(isWet);
        expect(sources.length).toBeGreaterThan(0);

        const ends = new Set<number>();
        const uphill: number[] = [];

        for (const start of nodes.filter((node) => map.flow[node] > 0)) {
            let node = start;

            for (let steps = 0; map.flow[node] > 0; steps++) {
                if (steps > nodes.length) {
                    throw new Error(`The river runs in a ring at ${node}`);
                }

                const next = neighbour(size, node, map.flow[node]);

                if (!isWet(next) || map.water[next] > map.water[node]) {
                    uphill.push(node);
                }

                node = next;
            }

            ends.add(node);
        }

        expect(uphill).toEqual([]);

        // From where the current ends, still water at sea level leads to the last row.
        for (const end of ends) {
            for (let node = end; node < nodes.length; node += size) {
                expect(isWet(node)).toBe(true);
                expect(map.water[node]).toBe(0);
            }
        }

        // Several meters from source to sea, in decimeters.
        for (const source of sources) {
            expect(map.flow[source]).toBeGreaterThan(0);
            expect(map.water[source]).toBeGreaterThanOrEqual(50);
        }
    });

    it('has its own kinds of ground and resource', () => {
        const { grass, marsh, rock, shore, snow } = TERRAIN;
        const { none, timber, stone, fish, iron, coal } = RESOURCE;

        expect(new Set(map.terrain)).toEqual(
            new Set([grass, marsh, rock, shore, snow]),
        );
        expect(new Set(map.resource)).toEqual(
            new Set([none, timber, stone, fish, iron, coal]),
        );
    });

    it('has ground water and animals on dry land only', () => {
        const wrong = nodes.filter(
            (node) =>
                (map.groundWater[node] > 0 || map.animals[node] > 0) &&
                (isWet(node) ||
                    map.terrain[node] === TERRAIN.rock ||
                    map.terrain[node] === TERRAIN.snow),
        );

        expect(wrong).toEqual([]);
        expect(map.groundWater.some((amount) => amount > 0)).toBe(true);
        expect(map.animals.some((count) => count > 0)).toBe(true);
    });

    it('keeps resources where they belong', () => {
        const misplaced = nodes.filter((node) => {
            const resource = map.resource[node];
            const isLeft = map.amount[node] > 0;

            return (
                isLeft !== resource > 0 ||
                (resource === RESOURCE.fish && !isWet(node)) ||
                (resource === RESOURCE.timber &&
                    map.terrain[node] !== TERRAIN.grass)
            );
        });

        expect(misplaced).toEqual([]);
    });

    it('has snow in the north only', () => {
        const rows = nodes
            .filter((node) => map.terrain[node] === TERRAIN.snow)
            .map((node) => Math.floor(node / size));

        expect(Math.max(...rows)).toBeLessThan(size / 2);
    });

    it('has steep slopes and flat land near the river', () => {
        // 28 decimeters over 4 meters is 35 degrees; 2 is under 3 degrees.
        expect(nodes.some((node) => steepest(node) >= 28)).toBe(true);

        const flatNearWater = nodes.filter(
            (node) =>
                map.terrain[node] === TERRAIN.grass &&
                map.height[node] - map.water[node] <= 30 &&
                steepest(node) <= 2,
        );
        expect(flatNearWater.length).toBeGreaterThan(nodes.length / 20);
    });
});
