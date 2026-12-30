import { describe, expect, it, vi } from 'vite-plus/test';
import { createGame, enqueue, step } from './engine';
import type { Command, Game } from './engine';
import { coveredBy, flagOf } from './headquarters';
import { neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap } from './map';
import { createRng, nextRandom } from './random';
import {
    endOf,
    findRoad,
    flagRefusal,
    LONGEST_ROAD,
    nodesAlong,
    noFlags,
    noRoads,
    roadOwner,
    roadRefusal,
    roadsAt,
    unflagRefusal,
    unroadRefusal,
    walkingTicks,
    withoutRoadsAt,
    withRoad,
} from './roads';
import type { Network, RuleRefusal } from './roads';
import { testValley } from './test-valley';

// Every node of a map is looked at, for 10,000 roads.
vi.setConfig({ testTimeout: 30_000 });

const SIZE = 128;

/** Where the players start, away from what the tests build. */
const STARTS = [100, 106, 112, 118].map((row) => row * SIZE + 100);

/** Dry grass with nothing on it but a headquarters for each player. */
function meadow(): GameMap {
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
        starts: [...STARTS],
    };
}

const at = (row: number, column: number) => row * SIZE + column;

/** Makes one node unfit for a road. */
type Spoil = (map: GameMap, node: number) => void;

/** No roads, and the flags of these nodes and players. */
function network(map: GameMap, flags: Record<number, number> = {}): Network {
    // The flags of the headquarters are left out where no rule asks for them.
    const owners = noFlags(SIZE);

    for (const [node, player] of Object.entries(flags)) {
        owners[Number(node)] = player;
    }

    return { map, flags: owners, roads: noRoads(SIZE) };
}

describe('a flag', () => {
    const node = at(10, 10);

    it.each([
        ['grass', null],
        ['shore', null],
        ['rock', null],
        ['mountain', null],
        ['desert', null],
        ['wasteland', null],
        ['marsh', 'ground is not firm'],
        ['snow', 'ground is not firm'],
        ['lava', 'ground is not firm'],
    ] as const)('on %s: %s', (kind, refusal) => {
        const map = meadow();
        map.terrain[node] = TERRAIN[kind];

        expect(flagRefusal(network(map), 0, node)).toBe(refusal);
    });

    it('has an answer for every kind of ground', () => {
        // A new kind must be added to the table above.
        expect(Object.keys(TERRAIN)).toHaveLength(9);
    });

    it.each([
        ['none', null],
        ['timber', 'timber is in the way'],
        ['stone', 'stone is in the way'],
        ['fish', null],
        ['iron', null],
        ['coal', null],
        ['gold', null],
        ['granite', null],
    ] as const)('on a node with %s: %s', (kind, refusal) => {
        const map = meadow();
        map.resource[node] = RESOURCE[kind];

        expect(flagRefusal(network(map), 0, node)).toBe(refusal);
    });

    it('needs dry land, and water exactly as high as the land leaves it dry', () => {
        const map = meadow();
        map.water[node] = map.height[node];
        expect(flagRefusal(network(map), 0, node)).toBeNull();

        map.water[node]++;
        expect(flagRefusal(network(map), 0, node)).toBe('node is in water');
    });

    it.each([0, 3])('cannot stand where player %i has one', (owner) => {
        expect(flagRefusal(network(meadow(), { [node]: owner }), 0, node)).toBe(
            'flag is already here',
        );
    });

    // Written out by hand, because the rule itself asks `neighbour`.
    it.each([
        [
            'on an even row',
            at(10, 10),
            [at(9, 9), at(9, 10), at(10, 9), at(10, 11), at(11, 9), at(11, 10)],
        ],
        [
            'on an odd row',
            at(11, 10),
            [
                at(10, 10),
                at(10, 11),
                at(11, 9),
                at(11, 11),
                at(12, 10),
                at(12, 11),
            ],
        ],
        ['in the first corner', at(0, 0), [at(0, 1), at(1, 0)]],
        ['in the last corner', at(127, 127), [at(126, 127), at(127, 126)]],
        [
            'at the west side on an even row',
            at(2, 0),
            [at(1, 0), at(2, 1), at(3, 0)],
        ],
        [
            'at the west side on an odd row',
            at(3, 0),
            [at(2, 0), at(2, 1), at(3, 1), at(4, 0), at(4, 1)],
        ],
        [
            'at the east side on an even row',
            at(2, 127),
            [at(1, 126), at(1, 127), at(2, 126), at(3, 126), at(3, 127)],
        ],
        [
            'at the east side on an odd row',
            at(3, 127),
            [at(2, 127), at(3, 126), at(4, 127)],
        ],
    ])('%s keeps exactly its neighbours free', (_, flag, neighbours) => {
        // Of another player, because that makes no difference.
        const around = network(meadow(), { [flag]: 2 });
        const tooClose = [...around.flags.keys()].filter(
            (other) => flagRefusal(around, 0, other) === 'flag is too close',
        );

        expect(tooClose).toEqual(neighbours);
    });
});

describe('a headquarters', () => {
    const [start] = STARTS;
    const flag = flagOf(SIZE, start);

    it('lets no flag stand on it, of any player', () => {
        for (const node of coveredBy(SIZE, start)) {
            for (const player of [0, 1]) {
                expect(
                    flagRefusal(network(meadow(), { [flag]: 0 }), player, node),
                ).toBe('headquarters is in the way');
            }
        }
    });

    it('lets no road through and none end on it', () => {
        const land = network(meadow(), { [flag]: 0 });

        // To the north-west lies the headquarters itself.
        expect(roadRefusal(land, 0, flag, [5, 5])).toEqual({
            reason: 'headquarters is in the way',
            node: start,
        });
        expect(roadRefusal(land, 0, flag, [4, 5])).toEqual({
            reason: 'headquarters is in the way',
            node: neighbour(SIZE, start, 4),
        });
        expect(findRoad(land, 0, flag, start)).toEqual({
            reason: 'headquarters is in the way',
            node: start,
        });
    });

    it('is gone around by the cheapest road', () => {
        const land = network(meadow(), { [flag]: 0 });
        const north = endOf(SIZE, start, [5, 5]);
        const found = findRoad(land, 0, flag, north);
        const steps = 'steps' in found ? found.steps : [];

        // Straight through it would be 3.
        expect(steps.length).toBeGreaterThan(3);
        const way = nodesAlong(SIZE, flag, steps);
        expect(coveredBy(SIZE, start).filter((n) => way.includes(n))).toEqual(
            [],
        );
    });
});

describe('land across a river', () => {
    const start = at(100, 60);
    const across = at(100, 40);
    const divided = () => {
        const map = meadow();

        for (let row = 0; row < SIZE; row++) {
            map.water[at(row, 50)] = map.water[at(row, 51)] = 11;
        }

        return map;
    };

    it('takes no flag and no road end', () => {
        const land = network(divided(), { [start]: 0 });

        expect(flagRefusal(land, 0, at(90, 60))).toBeNull();
        expect(flagRefusal(land, 0, across)).toBe('land is not connected');
        expect(findRoad(land, 0, start, across)).toEqual({
            reason: 'land is not connected',
            node: across,
        });
    });

    it('takes no road end, also when a flag stands there already', () => {
        const land = network(divided(), { [across]: 0 });

        expect(roadRefusal(land, 0, across, [4, 4])).toEqual({
            reason: 'land is not connected',
            node: at(100, 38),
        });
    });
});

describe('removing a flag', () => {
    const node = at(10, 10);

    it('is up to its owner', () => {
        const land = network(meadow(), { [node]: 0 });

        expect(unflagRefusal(land, 0, node)).toBeNull();
        expect(unflagRefusal(land, 1, node)).toBe('flag is not yours');
    });

    it('needs a flag', () => {
        expect(unflagRefusal(network(meadow()), 0, node)).toBe(
            'flag is not here',
        );
    });

    it('is never allowed for the one of a headquarters', () => {
        const [own, other] = STARTS.map((start) => flagOf(SIZE, start));
        const land = network(meadow(), { [own]: 0, [other]: 1 });

        expect(unflagRefusal(land, 0, own)).toBe(
            'flag belongs to a headquarters',
        );
        expect(unflagRefusal(land, 0, other)).toBe('flag is not yours');
        // Roads start and end there all the same.
        expect(roadRefusal(land, 0, own, [1, 1])).toBeNull();
        expect(findRoad(land, 0, endOf(SIZE, own, [1]), own)).toEqual({
            reason: 'flag is not here',
            node: endOf(SIZE, own, [1]),
        });
        const away = endOf(SIZE, own, [1, 1, 1]);
        const joining = network(meadow(), { [own]: 0, [away]: 0 });
        expect(findRoad(joining, 0, away, own)).toEqual({ steps: [4, 4, 4] });
    });
});

/** Two flags of player 0, eight nodes apart, with a straight road. */
function joined(): Network {
    const before = network(meadow(), { [at(10, 10)]: 0, [at(10, 18)]: 0 });

    return withRoad(before, 0, at(10, 10), [1, 1, 1, 1, 1, 1, 1, 1]);
}

describe('a road', () => {
    const start = at(10, 10);
    const steps = [1, 1, 1, 1];
    const [first, middle, last, end] = [11, 12, 13, 14].map((column) =>
        at(10, column),
    );

    it.each([
        ['to a place for a new flag', {}],
        ['to a flag of the same player', { [end]: 0 }],
        ['past the flags of others', { [at(9, 11)]: 1, [at(11, 12)]: 2 }],
    ])('may be built %s', (_, flags) => {
        const land = network(meadow(), { [start]: 0, ...flags });

        expect(roadRefusal(land, 0, start, steps)).toBeNull();
    });

    it.each([
        ['flag is not here', start, {}],
        ['flag is not yours', start, { [start]: 1 }],
        ['flag is in the way', middle, { [start]: 0, [middle]: 0 }],
        ['flag is in the way', middle, { [start]: 0, [middle]: 1 }],
        ['flag is not yours', end, { [start]: 0, [end]: 1 }],
        ['flag is too close', end, { [start]: 0, [at(10, 15)]: 0 }],
    ] as const)('is refused: %s, at node %i', (reason, node, flags) => {
        const land = network(meadow(), flags);

        expect(roadRefusal(land, 0, start, steps)).toEqual({ reason, node });
    });

    it.each<[RuleRefusal, Spoil]>([
        ['node is in water', (map, n) => (map.water[n] = 11)],
        ['ground is not firm', (map, n) => (map.terrain[n] = TERRAIN.marsh)],
        ['ground is not firm', (map, n) => (map.terrain[n] = TERRAIN.snow)],
        ['ground is not firm', (map, n) => (map.terrain[n] = TERRAIN.lava)],
        [
            'timber is in the way',
            (map, n) => (map.resource[n] = RESOURCE.timber),
        ],
        ['stone is in the way', (map, n) => (map.resource[n] = RESOURCE.stone)],
        // From the east it can still be reached.
        ['road is too steep', (map, n) => map.height.set([10 + 17, 10 + 8], n)],
        [
            'road is too steep',
            (map, n) => {
                map.height.set([10 - 17, 10 - 8], n);
                map.water[n] = 10 - 17;
            },
        ],
    ])('is refused: %s, on every node of it', (reason, spoil) => {
        for (const node of [first, middle, last, end]) {
            const map = meadow();
            spoil(map, node);

            // The start, the other nodes and both ends stay as they should be.
            expect(
                roadRefusal(network(map, { [start]: 0 }), 0, start, steps),
            ).toEqual({ reason, node });
        }
    });

    it('may climb and fall exactly 16 decimeters in a step', () => {
        const map = meadow();
        map.height[middle] = 10 + 16;
        const land = network(map, { [start]: 0 });

        expect(roadRefusal(land, 0, start, steps)).toBeNull();
        expect(findRoad(land, 0, start, end)).toEqual({ steps });
    });

    it.each([
        ['has no steps', [], 'road is too short', start],
        ['has one step', [1], 'road is too short', start],
        ['turns back', [1, 1, 4, 2], 'road crosses itself', first],
        ['goes around', [1, 1, 3, 5, 1], 'road crosses itself', first],
        ['comes home', [1, 1, 3, 4, 5, 6], 'road crosses itself', start],
        ['leaves the map', Array(11).fill(6), 'road leaves the map', at(0, 15)],
    ])('is refused when it %s', (_, way, reason, node) => {
        const land = network(meadow(), { [start]: 0 });

        expect(roadRefusal(land, 0, start, way)).toEqual({ reason, node });
    });

    it.each([0, 1])('may not touch a road of player %i', (player) => {
        const land = withRoad(
            network(meadow(), { [start]: 0, [at(8, 12)]: player }),
            player,
            at(8, 12),
            [2, 2, 2, 2],
        );
        const crossing = at(10, 13);
        expect(roadsAt(land, crossing)).toHaveLength(2);

        expect(roadRefusal(land, 0, start, [1, 1, 1, 1, 1])).toEqual({
            reason: 'road is in the way',
            node: crossing,
        });
        // Its end may split a road, but only one of the same player.
        expect(roadRefusal(land, 0, start, [1, 1, 1])).toEqual(
            player === 0
                ? null
                : { reason: 'road is not yours', node: crossing },
        );
    });

    it('is there once it is built, with a flag at its end', () => {
        const before = network(meadow(), { [start]: 3 });
        const after = withRoad(before, 3, start, [1, 2, 2, 3]);
        const turned = at(13, 11);

        expect(endOf(SIZE, start, [1, 2, 2, 3])).toBe(turned);
        expect(after.flags[turned]).toBe(3);
        expect(roadsAt(after, start)).toEqual([[1, 2, 2, 3]]);
        expect(roadsAt(after, turned)).toEqual([[6, 5, 5, 4]]);
        expect(roadOwner(after, at(11, 11))).toBe(3);
        expect(roadOwner(after, turned)).toBe(-1);
        expect(roadOwner(after, at(11, 10))).toBe(-1);
        // What was there before is not touched.
        expect(before.flags[turned]).toBe(-1);
        expect(before.roads.some(Boolean)).toBe(false);
    });
});

describe('a flag on a road', () => {
    const inside = [11, 12, 13, 14, 15, 16, 17].map((column) => at(10, column));

    it('is only for the owner of the road', () => {
        expect(flagRefusal(joined(), 0, at(10, 14))).toBeNull();
        expect(flagRefusal(joined(), 1, at(10, 14))).toBe('road is not yours');
    });

    it('splits it in two, each at least 2 steps long', () => {
        const refusals = inside.map((node) => flagRefusal(joined(), 0, node));
        expect(refusals).toEqual([
            'flag is too close',
            ...Array(5).fill(null),
            'flag is too close',
        ]);

        inside.slice(1, -1).forEach((node, i) => {
            const { map, flags, roads } = joined();
            const split = { map, roads, flags: flags.with(node, 0) };

            expect(roadsAt(split, at(10, 10))).toEqual([Array(i + 2).fill(1)]);
            expect(roadsAt(split, at(10, 18))).toEqual([Array(6 - i).fill(4)]);
            expect(roadsAt(split, node)).toHaveLength(2);
        });
    });
});

describe('removing roads', () => {
    it('takes the whole road from any node in its middle, and no flag', () => {
        for (let column = 11; column <= 17; column++) {
            const after = withoutRoadsAt(joined(), at(10, column));

            expect(after.some(Boolean)).toBe(false);
        }
    });

    it('takes only the half that is named after a split', () => {
        const { map, flags, roads } = joined();
        const split = { map, roads, flags: flags.with(at(10, 14), 0) };
        const after = {
            ...split,
            roads: withoutRoadsAt(split, at(10, 12)),
        };

        expect(roadsAt(after, at(10, 10))).toEqual([]);
        expect(roadsAt(after, at(10, 14))).toEqual([[1, 1, 1, 1]]);
    });

    it('takes every road that ends at a flag', () => {
        const hub = at(20, 20);
        let land = network(meadow(), { [hub]: 0 });

        for (let direction = 1; direction <= 6; direction++) {
            land = withRoad(land, 0, hub, Array(3).fill(direction));
        }

        // One more, between two of the other ends.
        const [east, south] = [at(20, 23), endOf(SIZE, hub, [2, 2, 2])];
        land = withRoad(land, 0, east, [3, 3, 3]);
        expect(roadsAt(land, hub)).toHaveLength(6);

        const after = { ...land, roads: withoutRoadsAt(land, hub) };
        expect(roadsAt(after, hub)).toEqual([]);
        expect(roadsAt(after, east)).toEqual([[3, 3, 3]]);
        expect(roadsAt(after, south)).toEqual([[6, 6, 6]]);
        expect(after.roads.filter(Boolean)).toHaveLength(4);
    });

    it('is up to the owner, and needs a road', () => {
        expect(unroadRefusal(joined(), 0, at(10, 12))).toBeNull();
        expect(unroadRefusal(joined(), 1, at(10, 12))).toBe(
            'road is not yours',
        );
        expect(unroadRefusal(joined(), 0, at(11, 12))).toBe('road is not here');
        // Several roads may end at a flag, so it names none.
        expect(unroadRefusal(joined(), 0, at(10, 10))).toBe('road is not here');
    });
});

describe('the cheapest road', () => {
    const start = at(10, 10);
    const from = (map: GameMap, flags: Record<number, number> = {}) =>
        network(map, { [start]: 0, ...flags });

    it('costs 20 ticks for each step and one for each decimeter uphill', () => {
        const map = meadow();
        map.height[at(10, 11)] = 10 + 7;

        expect(walkingTicks(map, start, at(9, 10))).toBe(20);
        expect(walkingTicks(map, start, at(10, 11))).toBe(27);
        expect(walkingTicks(map, at(10, 11), start)).toBe(20);
    });

    it('takes the lowest node number when two cost the same', () => {
        // The three ways are 6 6 1, 6 1 6 and 1 6 6.
        expect(findRoad(from(meadow()), 0, start, at(8, 12))).toEqual({
            steps: [6, 6, 1],
        });
    });

    it('goes around water between two good ends', () => {
        const map = meadow();
        map.water[at(10, 12)] = 11;

        expect(findRoad(from(map), 0, start, at(10, 14))).toEqual({
            steps: [6, 1, 1, 1, 2],
        });
    });

    it('goes over one hill, and around two', () => {
        const map = meadow();
        map.height[at(10, 11)] = 26;
        // 96 ticks, against 100 for the way around.
        expect(findRoad(from(map), 0, start, at(10, 14))).toEqual({
            steps: [1, 1, 1, 1],
        });

        map.height[at(10, 13)] = 26;
        // 112 ticks now.
        expect(findRoad(from(map), 0, start, at(10, 14))).toEqual({
            steps: [6, 1, 1, 1, 2],
        });
    });

    it('goes around flags and roads, and may end on an own road', () => {
        const land = withRoad(
            from(meadow(), { [at(8, 13)]: 0 }),
            0,
            at(8, 13),
            [3, 3, 3, 3],
        );
        // 4 steps to the north-west of the flag, one past it and 3 back.
        const beyond = findRoad(land, 0, start, at(10, 14));
        expect(beyond).toHaveProperty('steps.length', 8);
        expect(findRoad(land, 0, start, at(10, 12))).toEqual({ steps: [1, 1] });
    });

    it.each<[RuleRefusal, Spoil]>([
        ['node is in water', (map, n) => (map.water[n] = 11)],
        ['road is too steep', (map, n) => (map.height[n] = 27)],
        [
            'timber is in the way',
            (map, n) => (map.resource[n] = RESOURCE.timber),
        ],
    ])('is none across a wall: %s', (reason, spoil) => {
        const map = meadow();

        for (let row = 0; row < SIZE; row++) {
            spoil(map, at(row, 12));
            spoil(map, at(row, 13));
        }

        expect(findRoad(from(map), 0, start, at(10, 16))).toEqual({
            reason,
            node: at(10, 12),
        });
    });

    it.each([
        ['flag is too close', at(10, 11), {}],
        ['flag is not yours', at(10, 14), { [at(10, 14)]: 1 }],
        ['road is too short', start, {}],
        ['road is too long', at(10, 11 + LONGEST_ROAD), {}],
    ] as const)('is none when the end is wrong: %s', (reason, end, flags) => {
        const land = from(meadow(), flags);

        expect(findRoad(land, 0, start, end)).toEqual({ reason, node: end });
    });

    it('reaches as far as a road may be long', () => {
        expect(
            findRoad(from(meadow()), 0, start, at(10, 10 + LONGEST_ROAD)),
        ).toEqual({ steps: Array(LONGEST_ROAD).fill(1) });
    });

    it('is none when it must wind for too long, although the end is near', () => {
        const map = meadow();

        // Three dry rows, joined at the east end and then at the west end.
        for (let row = 9; row <= 15; row++) {
            for (let column = 9; column <= 46; column++) {
                // The first row is open to the west, where the headquarters is.
                const isDry =
                    (column > 9 || row === 10) &&
                    column < 46 &&
                    ([10, 12, 14].includes(row) ||
                        (row === 11 && column === 45) ||
                        (row === 13 && column === 10));
                map.water[at(row, column)] = isDry ? 0 : 11;
            }
        }

        const near = findRoad(from(map), 0, start, at(14, 30));
        expect(near).toHaveProperty('steps.length', 92);
        const end = at(14, 44);
        expect(findRoad(from(map), 0, start, end)).toEqual({
            reason: 'road is too long',
            node: end,
        });
    });

    it('starts only at an own flag', () => {
        const end = at(10, 14);
        expect(findRoad(network(meadow()), 0, start, end)).toEqual({
            reason: 'flag is not here',
            node: start,
        });
        expect(findRoad(from(meadow()), 1, start, end)).toEqual({
            reason: 'flag is not yours',
            node: start,
        });
    });
});

describe('10,000 random roads', () => {
    const valley = testValley(SIZE);

    /**
     * The rules once more, written from their text and with plain distances, so
     * a mistake in the ones of the game is not made twice.
     */
    const spot = (node: number) => {
        const row = Math.floor(node / SIZE);

        return { x: (node % SIZE) * 2 + (row % 2), y: row };
    };
    const isNext = (a: number, b: number) => {
        const [p, q] = [spot(a), spot(b)];
        const [x, y] = [Math.abs(p.x - q.x), Math.abs(p.y - q.y)];

        return (y === 0 && x === 2) || (y === 1 && x === 1);
    };
    const covered = valley.starts.flatMap((start) =>
        [...valley.height.keys()].filter((node) => {
            const [p, q] = [spot(node), spot(start)];

            return (
                node === start ||
                (isNext(node, start) && q.y >= p.y && p.x < q.x + 2)
            );
        }),
    );
    const isDryLand = (node: number) =>
        valley.water[node] <= valley.height[node] &&
        [0, 2, 3, 5, 6, 7].includes(valley.terrain[node]);
    // Both players start on the same land.
    const reached = new Set(covered.slice(0, 1));

    for (const node of reached) {
        for (const next of [-129, -128, -127, -1, 1, 127, 128, 129]) {
            const to = node + next;

            if (
                to in valley.height &&
                isNext(node, to) &&
                isDryLand(to) &&
                Math.abs(valley.height[node] - valley.height[to]) <= 16
            ) {
                reached.add(to);
            }
        }
    }

    const isFree = (node: number) =>
        !covered.includes(node) &&
        isDryLand(node) &&
        ![1, 2].includes(valley.resource[node]);
    const isAllowed = (
        { flags, roads }: Network,
        player: number,
        nodes: number[],
    ) => {
        const end = nodes[nodes.length - 1];
        const isPlaceForFlag = () =>
            isFree(end) &&
            reached.has(end) &&
            flags[end] === -1 &&
            !flags.some((owner, other) => owner !== -1 && isNext(end, other)) &&
            (roads[end] === 0 ||
                roadOwner({ map: valley, flags, roads }, end) === player);

        return (
            nodes.length > 2 &&
            flags[nodes[0]] === player &&
            new Set(nodes).size === nodes.length &&
            nodes
                .slice(1)
                .every(
                    (node, i) =>
                        isNext(nodes[i], node) &&
                        Math.abs(
                            valley.height[nodes[i]] - valley.height[node],
                        ) <= 16,
                ) &&
            nodes
                .slice(1, -1)
                .every(
                    (node) =>
                        isFree(node) && flags[node] === -1 && roads[node] === 0,
                ) &&
            (flags[end] === player || isPlaceForFlag())
        );
    };

    it('get the same answer from the page and from the engine', () => {
        const rng = createRng(334);
        const random = (below: number) => nextRandom(rng) % below;
        const pick = (nodes: number[]) => nodes[random(nodes.length)];
        const dry = [...valley.height.keys()].filter(isFree);
        const counts = { found: 0, walked: 0, refused: 0 };
        const reasons = new Set<string>();
        let game: Game = createGame(1, valley);

        const run = (command: Omit<Command, 'tick' | 'seq'>) => {
            expect(
                enqueue(game, { ...command, tick: game.tick, seq: 0 }),
            ).toBeNull();

            return step(game)[0]?.reason ?? null;
        };

        for (let i = 0; i < 10_000; i++) {
            // A map that is full would refuse nearly everything.
            if (i % 250 === 0) {
                game = createGame(1, valley);

                for (let flag = 0; flag < 40; flag++) {
                    run({ player: flag % 2, type: 'flag', node: pick(dry) });
                }
            }

            const player = random(2);
            const own = [...game.flags.keys()].filter(
                (node) => game.flags[node] === player,
            );
            const start = pick(own);
            let steps: number[];

            if (i % 2 === 0) {
                // As the page does it: an end somewhere near.
                const end = Math.min(
                    Math.max(start + (random(31) - 15) * SIZE, 0),
                    SIZE * SIZE - 1,
                );
                const answer = findRoad(
                    game,
                    player,
                    start,
                    end + random(15) - 7,
                );

                if (!('steps' in answer)) {
                    counts.refused++;
                    reasons.add(answer.reason);

                    continue;
                }

                ({ steps } = answer);
                counts.found++;
            } else {
                // Mostly straight on, or it would cross itself at once.
                let direction = 1 + random(6);
                steps = Array.from({ length: random(7) }, () => {
                    direction = ((direction + 4 + random(3)) % 6) + 1;

                    return direction;
                });
            }

            const nodes = nodesAlong(SIZE, start, steps);

            const isGood = isAllowed(game, player, nodes);
            const answer = roadRefusal(game, player, start, steps);
            const before = { flags: game.flags, roads: game.roads };
            const reason = run({ player, type: 'road', node: start, steps });

            expect(reason).toBe(answer?.reason ?? null);
            expect(reason === null).toBe(isGood);

            if (i % 2 === 0) {
                expect(reason).toBeNull();
            } else if (reason) {
                reasons.add(reason);
                expect(game.flags).toBe(before.flags);
                expect(game.roads).toBe(before.roads);
            } else {
                counts.walked++;
            }
        }

        // Every kind of answer has been given, or the test shows little.
        expect(counts.found).toBeGreaterThan(1000);
        expect(counts.walked).toBeGreaterThan(300);
        expect(counts.refused).toBeGreaterThan(1000);
        expect([...reasons].sort()).toEqual(
            expect.arrayContaining([
                'flag is not yours',
                'flag is too close',
                'ground is not firm',
                'headquarters is in the way',
                'land is not connected',
                'node is in water',
                'road crosses itself',
                'road is in the way',
                'road is not yours',
                'road is too short',
                'road is too steep',
                'timber is in the way',
            ]),
        );
    });

    it('are the cheapest there are, and none is missed', () => {
        const rng = createRng(7);
        const random = (below: number) => nextRandom(rng) % below;
        const dry = [...valley.height.keys()].filter(isFree);
        let found = 0;

        for (let i = 0; i < 200; i++) {
            const start = dry[random(dry.length)];
            const flags = noFlags(SIZE).with(start, 0);
            const land = { map: valley, flags, roads: noRoads(SIZE) };
            const end = dry[random(dry.length)];

            if (end === start) {
                continue;
            }

            // Every cost once more, until none gets lower. The first round
            // that reaches a node tells the fewest steps to it.
            const ticks = new Map([[start, 0]]);
            const fewest = new Map([[start, 0]]);
            let round = 0;
            let changed = [start];

            while (changed.length > 0) {
                const next = new Set<number>();
                round++;

                for (const node of changed) {
                    for (let direction = 1; direction <= 6; direction++) {
                        const to = neighbour(SIZE, node, direction);
                        const up = valley.height[to] - valley.height[node];

                        if (to === -1 || !isFree(to) || Math.abs(up) > 16) {
                            continue;
                        }

                        const cost = ticks.get(node)! + 20 + Math.max(0, up);

                        if (!fewest.has(to)) {
                            fewest.set(to, round);
                        }

                        if (cost < (ticks.get(to) ?? Infinity)) {
                            ticks.set(to, cost);
                            next.add(to);
                        }
                    }
                }

                changed = [...next];
            }

            const answer = findRoad(land, 0, start, end);

            if ('steps' in answer) {
                found++;
                let at = start;
                let cost = 0;

                for (const direction of answer.steps) {
                    const to = neighbour(SIZE, at, direction);
                    cost += walkingTicks(valley, at, to);
                    at = to;
                }

                expect(at).toBe(end);
                expect(cost).toBe(ticks.get(end));
            } else if (
                answer.reason !== 'road is too long' &&
                answer.node !== end
            ) {
                // Never when a road could have been short enough.
                expect(fewest.get(end) ?? Infinity).toBeGreaterThan(
                    LONGEST_ROAD,
                );
            }
        }

        expect(found).toBeGreaterThan(10);
    });
});
