import { describe, expect, it } from 'vite-plus/test';
import { RESOURCE, TERRAIN } from './map';
import type { GameMap } from './map';
import { flagRefusal, noFlags, unflagRefusal } from './roads';

const SIZE = 128;

/** Dry grass with nothing on it. */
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
        starts: [],
    };
}

const at = (row: number, column: number) => row * SIZE + column;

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

        expect(flagRefusal(map, noFlags(SIZE), node)).toBe(refusal);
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

        expect(flagRefusal(map, noFlags(SIZE), node)).toBe(refusal);
    });

    it('needs dry land, and water exactly as high as the land leaves it dry', () => {
        const map = meadow();
        map.water[node] = map.height[node];
        expect(flagRefusal(map, noFlags(SIZE), node)).toBeNull();

        map.water[node]++;
        expect(flagRefusal(map, noFlags(SIZE), node)).toBe('node is in water');
    });

    it.each([0, 3])('cannot stand where player %i has one', (owner) => {
        const flags = noFlags(SIZE);
        flags[node] = owner;

        expect(flagRefusal(meadow(), flags, node)).toBe('flag is already here');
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
        const map = meadow();
        // Of another player, because that makes no difference.
        const flags = noFlags(SIZE);
        flags[flag] = 2;
        const tooClose = [...flags.keys()].filter(
            (other) => flagRefusal(map, flags, other) === 'flag is too close',
        );

        expect(tooClose).toEqual(neighbours);
    });
});

describe('removing a flag', () => {
    const node = at(10, 10);

    it('is up to its owner', () => {
        const flags = noFlags(SIZE);
        flags[node] = 0;

        expect(unflagRefusal(flags, 0, node)).toBeNull();
        expect(unflagRefusal(flags, 1, node)).toBe('flag is not yours');
    });

    it('needs a flag', () => {
        expect(unflagRefusal(noFlags(SIZE), 0, node)).toBe('flag is not here');
    });
});
