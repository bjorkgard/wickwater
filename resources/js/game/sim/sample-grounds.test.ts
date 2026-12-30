import { describe, expect, it } from 'vite-plus/test';
import { neighbour, RESOURCE, TERRAIN } from './map';
import { sampleGrounds } from './sample-grounds';

const map = sampleGrounds();
const { size } = map;
const nodes = [...map.terrain.keys()];
const isWet = (node: number) => map.water[node] > map.height[node];
const around = (node: number) =>
    [1, 2, 3, 4, 5, 6]
        .map((direction) => neighbour(size, node, direction))
        .filter((other) => other !== -1);

/** Nodes that hang together, largest piece first. */
function pieces(isIn: (node: number) => boolean): number[][] {
    const seen = new Set<number>();
    const found: number[][] = [];

    for (const start of nodes) {
        if (!isIn(start) || seen.has(start)) {
            continue;
        }

        const piece = [start];
        seen.add(start);

        for (const node of piece) {
            for (const other of around(node)) {
                if (isIn(other) && !seen.has(other)) {
                    seen.add(other);
                    piece.push(other);
                }
            }
        }

        found.push(piece);
    }

    return found.sort((a, b) => b.length - a.length);
}

const touchesEdge = (piece: number[]) =>
    piece.some((node) => around(node).length < 6);

describe('the sample map', () => {
    it('has every kind of ground and resource', () => {
        expect(Object.keys(TERRAIN)).toHaveLength(9);
        expect(new Set(map.terrain)).toEqual(new Set(Object.values(TERRAIN)));
        expect(new Set(map.resource)).toEqual(new Set(Object.values(RESOURCE)));
    });

    it.each(Object.entries(TERRAIN))('has a clear area of %s', (_, terrain) => {
        const [largest] = pieces(
            (node) => map.terrain[node] === terrain && !isWet(node),
        );

        // Shore is a strip. The others are at least 60 meters across.
        expect(largest.length).toBeGreaterThan(
            terrain === TERRAIN.shore ? 60 : 200,
        );
    });

    it('has two islands in the sea, and a harbor place on each', () => {
        const islands = pieces((node) => !isWet(node)).filter(
            (piece) => !touchesEdge(piece),
        );

        expect(islands).toHaveLength(2);

        for (const island of islands) {
            expect(island.length).toBeGreaterThan(100);
            expect(map.harbors.some((node) => island.includes(node))).toBe(
                true,
            );
        }
    });

    it('has harbor places beside the sea', () => {
        const inland = map.harbors.filter(
            (node) =>
                !around(node)
                    .flatMap(around)
                    .some((other) => isWet(other) && map.flow[other] === 0),
        );

        expect(inland).toEqual([]);
    });

    it('starts players on level grass', () => {
        expect(map.starts.length).toBeGreaterThan(1);

        for (const start of map.starts) {
            for (const node of [start, ...around(start)]) {
                expect(map.terrain[node]).toBe(TERRAIN.grass);
                expect(map.resource[node]).toBe(RESOURCE.none);
                expect(
                    Math.abs(map.height[node] - map.height[start]),
                ).toBeLessThanOrEqual(8);
            }
        }
    });

    it('has a river that runs down to the sea', () => {
        const river = nodes.filter((node) => map.flow[node] > 0);
        const stuck = river.filter((node) => {
            const next = neighbour(size, node, map.flow[node]);

            return !isWet(next) || map.water[next] > map.water[node];
        });

        expect(river.length).toBeGreaterThan(size);
        expect(stuck).toEqual([]);
        // It only ever runs south, so it cannot run in a ring.
        expect(river.every((node) => [2, 3].includes(map.flow[node]))).toBe(
            true,
        );
    });

    it('keeps ores in the mountain', () => {
        const { gold, granite, iron, coal } = RESOURCE;
        const outside = nodes.filter(
            (node) =>
                [gold, granite, iron, coal].includes(map.resource[node]) &&
                map.terrain[node] !== TERRAIN.mountain,
        );

        expect(outside).toEqual([]);
    });
});
