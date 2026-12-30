import { describe, expect, it } from 'vite-plus/test';
import { createGame } from './engine';
import {
    coveredBy,
    flagOf,
    headquartersAt,
    isConnected,
    roomRefusal,
} from './headquarters';
import { MAP_SIZES, neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap } from './map';
import { flagRefusal } from './roads';
import { sampleGrounds } from './sample-grounds';
import { testValley } from './test-valley';

const SIZE = 128;
const at = (row: number, column: number) => row * SIZE + column;

/** Dry grass with a headquarters at each of these nodes. */
function meadow(...starts: number[]): GameMap {
    const nodes = SIZE * SIZE;

    return {
        size: SIZE,
        height: new Int16Array(nodes).fill(10),
        terrain: new Uint8Array(nodes).fill(TERRAIN.grass),
        water: new Int16Array(nodes),
        flow: new Uint8Array(nodes),
        resource: new Uint8Array(nodes),
        amount: new Uint8Array(nodes),
        groundWater: new Uint8Array(nodes),
        animals: new Uint8Array(nodes),
        harbors: [],
        starts,
    };
}

describe('a headquarters', () => {
    // Written out by hand, because the rule itself asks `neighbour`.
    it.each([
        [
            'on an even row',
            at(20, 20),
            [at(20, 20), at(20, 19), at(19, 19), at(19, 20)],
            at(21, 20),
        ],
        [
            'on an odd row',
            at(21, 20),
            [at(21, 20), at(21, 19), at(20, 20), at(20, 21)],
            at(22, 21),
        ],
    ])('%s covers four nodes, with its flag beside', (_, start, all, flag) => {
        expect(coveredBy(SIZE, start)).toEqual(all);
        expect(flagOf(SIZE, start)).toBe(flag);
    });

    it('is found from the nodes it covers, and from no other', () => {
        const map = meadow(at(20, 20), at(40, 40));
        const found = [...map.height.keys()].filter(
            (node) => headquartersAt(map, node) !== -1,
        );

        expect(found).toHaveLength(8);
        expect(
            coveredBy(SIZE, at(40, 40)).map((node) =>
                headquartersAt(map, node),
            ),
        ).toEqual([1, 1, 1, 1]);
    });
});

describe('room for a headquarters', () => {
    const start = at(20, 20);
    const refusal = (spoil: (map: GameMap) => void) => {
        const map = meadow(at(60, 60), start);
        spoil(map);

        return roomRefusal(map);
    };

    it('is there on a level meadow', () => {
        expect(refusal(() => {})).toBeNull();
    });

    it.each<[string, (map: GameMap, node: number) => void]>([
        ['node is in water', (map, node) => (map.water[node] = 11)],
        [
            'ground is not firm',
            (map, node) => (map.terrain[node] = TERRAIN.marsh),
        ],
        [
            'timber is in the way',
            (map, node) => (map.resource[node] = RESOURCE.timber),
        ],
        [
            'stone is in the way',
            (map, node) => (map.resource[node] = RESOURCE.stone),
        ],
    ])('is missing when %s, on it or beside it', (reason, spoil) => {
        for (const node of [
            ...coveredBy(SIZE, start),
            flagOf(SIZE, start),
            // The far side.
            at(18, 19),
        ]) {
            expect(refusal((map) => spoil(map, node))).toBe(
                `No room for a headquarters at node ${start}: ${reason}`,
            );
        }

        // Two nodes away it does no harm.
        expect(refusal((map) => spoil(map, at(17, 20)))).toBeNull();
    });

    it('is missing on a slope, but not on a small bump', () => {
        const raised = (by: number) =>
            refusal((map) => (map.height[at(20, 19)] += by));

        expect(raised(4)).toBeNull();
        expect(raised(5)).toContain('ground is not level');
        expect(
            refusal((map) => (map.height[flagOf(SIZE, start)] += 17)),
        ).toContain('flag cannot be reached');
    });

    it('is missing at the edge of the map', () => {
        for (const edge of [
            0,
            at(0, 60),
            at(60, 0),
            at(127, 60),
            at(60, 127),
        ]) {
            expect(roomRefusal(meadow(edge))).toContain('map ends there');
        }
    });

    it('is missing beside another headquarters', () => {
        expect(roomRefusal(meadow(start, at(20, 22)))).toContain(
            'another headquarters is too close',
        );
        expect(roomRefusal(meadow(start, at(20, 26)))).toBeNull();
    });

    it('is asked for when a game starts', () => {
        const map = meadow(start);
        expect(createGame(1, map).flags[flagOf(SIZE, start)]).toBe(0);
        map.terrain[start] = TERRAIN.lava;

        expect(() => createGame(1, map)).toThrow(
            'No room for a headquarters at node 2580: ground is not firm',
        );
        expect(() => createGame(1, meadow())).toThrow(
            'The map has no place to start',
        );
    });

    it.each(MAP_SIZES)('is there in the valley at size %i', (size) => {
        const map = testValley(size);
        expect(map.starts).toHaveLength(2);
        expect(roomRefusal(map)).toBeNull();

        // On the same side of the river, with open land around.
        const [first, second] = map.starts;
        expect(isConnected(map, 0, flagOf(size, second))).toBe(true);
        expect(isConnected(map, 1, flagOf(size, first))).toBe(true);
        const { flags, roads } = createGame(1, map);

        for (const [player, start] of map.starts.entries()) {
            let around = new Set([start]);

            for (let ring = 0; ring < 4; ring++) {
                around = new Set(
                    [...around].flatMap((node) => [
                        node,
                        ...[1, 2, 3, 4, 5, 6].map((direction) =>
                            neighbour(size, node, direction),
                        ),
                    ]),
                );
            }

            const free = [...around].filter(
                (node) => !flagRefusal({ map, flags, roads }, player, node),
            );
            // Of 61 nodes, 4 are covered and 7 belong to the flag.
            expect(free.length).toBeGreaterThan(40);
        }
    });

    it('is there on the sample map', () => {
        expect(roomRefusal(sampleGrounds())).toBeNull();
    });
});

describe('connected land', () => {
    const start = at(20, 20);
    const [near, far] = [at(20, 30), at(20, 50)];
    /** Spoils a line from north to south, two nodes wide. */
    const divided = (spoil: (map: GameMap, node: number) => void) => {
        const map = meadow(start);

        for (let row = 0; row < SIZE; row++) {
            spoil(map, at(row, 40));
            spoil(map, at(row, 41));
        }

        return map;
    };

    it.each<[string, (map: GameMap, node: number) => void]>([
        ['a river', (map, node) => (map.water[node] = 11)],
        ['a cliff', (map, node) => (map.height[node] = 10 + 17)],
        ['marsh', (map, node) => (map.terrain[node] = TERRAIN.marsh)],
    ])('ends at %s', (_, spoil) => {
        const map = divided(spoil);

        expect(isConnected(map, 0, near)).toBe(true);
        expect(isConnected(map, 0, far)).toBe(false);
    });

    it.each<[string, (map: GameMap, node: number) => void]>([
        ['a slope of 16', (map, node) => (map.height[node] = 10 + 16)],
        [
            'a wood, because trees can be cut',
            (map, node) => (map.resource[node] = RESOURCE.timber),
        ],
    ])('goes on over %s', (_, spoil) => {
        expect(isConnected(divided(spoil), 0, far)).toBe(true);
    });

    it('goes around the end of a river', () => {
        const map = divided((land, node) => (land.water[node] = 11));
        map.water[at(100, 40)] = map.water[at(100, 41)] = 0;

        expect(isConnected(map, 0, far)).toBe(true);
    });

    it('is counted from the headquarters of the player', () => {
        const map = divided((land, node) => (land.water[node] = 11));
        map.starts.push(at(20, 60));

        expect(
            [0, 1, 2].map((player) => isConnected(map, player, far)),
        ).toEqual([false, true, false]);
    });
});
