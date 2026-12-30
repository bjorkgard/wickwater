import { describe, expect, it } from 'vite-plus/test';
import { decode, encode, MAP_SIZES, neighbour, sameMap } from './map';
import { sampleGrounds } from './sample-grounds';
import { testValley } from './test-valley';

// Byte offsets in a saved 128 map, counted by hand from the documented format.
const NODES = 128 * 128;
const TERRAIN = 14 + NODES * 2;
const FLOW = TERRAIN + NODES * 3;
const RESOURCE = FLOW + NODES;

const FIELDS = [
    'height',
    'terrain',
    'water',
    'flow',
    'resource',
    'amount',
    'groundWater',
    'animals',
] as const;

const PLACES = ['harbors', 'starts'] as const;

const valley = testValley(128);
const dryNode = valley.water.findIndex(
    (level, node) => level <= valley.height[node],
);
const wetCorner = NODES - 1;

describe('neighbour', () => {
    it.each(MAP_SIZES)('agrees both ways on a %i map', (size) => {
        const oneSided: number[][] = [];
        let edges = 0;

        for (let node = 0; node < size * size; node++) {
            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(size, node, direction);
                const back = ((direction + 2) % 6) + 1;

                if (other === -1) {
                    edges++;
                } else if (neighbour(size, other, back) !== node) {
                    oneSided.push([node, direction]);
                }
            }
        }

        expect(oneSided).toEqual([]);
        // Two for each node of the top and bottom rows, four for each row's
        // two ends, less the two corners that would be counted twice.
        expect(edges).toBe(8 * size - 2);
    });

    it('goes clockwise from east on even and odd rows', () => {
        const around = (node: number) =>
            [1, 2, 3, 4, 5, 6].map((d) => neighbour(128, node, d) - node);

        expect(around(128 * 2 + 5)).toEqual([1, 128, 127, -1, -129, -128]);
        expect(around(128 * 3 + 5)).toEqual([1, 129, 128, -1, -128, -127]);
    });

    it('stops at every edge', () => {
        expect(neighbour(128, 127, 1)).toBe(-1);
        expect(neighbour(128, 0, 4)).toBe(-1);
        expect(neighbour(128, 0, 6)).toBe(-1);
        expect(neighbour(128, 128 * 2, 3)).toBe(-1);
        expect(neighbour(128, 128 + 127, 2)).toBe(-1);
        expect(neighbour(128, NODES - 1, 3)).toBe(-1);
    });
});

describe('saved maps', () => {
    it.each(MAP_SIZES)('come back identical at size %i', (size) => {
        const map = testValley(size);
        const copy = decode(encode(map));

        expect(copy.size).toBe(size);
        expect(sameMap(copy, map)).toBe(true);

        for (const field of FIELDS) {
            expect(copy[field].every((v, i) => v === map[field][i])).toBe(true);
        }
    });

    it('keep every value and list of the sample map', () => {
        const map = sampleGrounds();
        const copy = decode(encode(map));

        // Compared one by one, so this does not lean on what `sameMap` reads.
        for (const field of FIELDS) {
            expect([...copy[field]]).toEqual([...map[field]]);
        }

        expect(copy.harbors).toEqual(map.harbors);
        expect(copy.starts).toEqual(map.starts);
        expect(copy.harbors.length).toBeGreaterThan(0);
        expect(copy.starts.length).toBeGreaterThan(0);
    });

    it('keep places in the order they have', () => {
        const map = structuredClone(valley);
        map.starts = [dryNode + 2, dryNode, dryNode + 1];

        expect(decode(encode(map)).starts).toEqual(map.starts);
    });

    it('can be read from the middle of a larger buffer', () => {
        const bytes = encode(valley);
        const larger = new Uint8Array(bytes.length + 3);
        larger.set(bytes, 3);

        expect(sameMap(decode(larger.subarray(3)), valley)).toBe(true);
    });

    it('use the documented byte order', () => {
        const map = structuredClone(valley);
        map.height[0] = -2;
        map.height[1] = 0x0102;
        map.harbors = [0x0304];
        map.starts = [5, 6];
        const bytes = encode(map);

        // WWMP, version 2, 128 by 128, 1 harbor and 2 starts, then two heights.
        expect([...bytes.subarray(0, 18)]).toEqual([
            87, 87, 77, 80, 2, 0, 128, 0, 128, 0, 1, 0, 2, 0, 254, 255, 2, 1,
        ]);
        expect([...bytes.subarray(-12)]).toEqual([
            4, 3, 0, 0, 5, 0, 0, 0, 6, 0, 0, 0,
        ]);
    });

    it.each(FIELDS)('differ when one %s differs', (field) => {
        const other = structuredClone(valley);
        other[field][NODES - 1] ^= 1;

        expect(sameMap(other, valley)).toBe(false);
    });

    it.each(PLACES)('differ when the %s differ', (places) => {
        const [one, other] = [structuredClone(valley), structuredClone(valley)];
        one[places] = [dryNode];
        other[places] = [dryNode + 1];

        expect(sameMap(one, valley)).toBe(false);
        expect(sameMap(one, other)).toBe(false);
    });
});

describe('damaged maps', () => {
    const damaged = (offset: number, value: number) => {
        const bytes = encode(valley);
        bytes[offset] = value;

        return () => decode(bytes);
    };

    it('are refused when the length is wrong', () => {
        const bytes = encode(valley);

        expect(() => decode(new Uint8Array())).toThrow('length');
        expect(() => decode(bytes.subarray(0, 13))).toThrow('length');
        expect(() => decode(bytes.subarray(0, -1))).toThrow('length');
        expect(() => decode(new Uint8Array([...bytes, 0]))).toThrow('length');
    });

    it('are refused when the header is wrong', () => {
        expect(damaged(0, 0)).toThrow('not a Wickwater map');
        expect(damaged(4, 1)).toThrow('Map version 1 is not supported');
        expect(damaged(4, 3)).toThrow('version 3');
        expect(damaged(6, 129)).toThrow('size 129x128');
        expect(damaged(8, 192)).toThrow('size 128x192');
    });

    it('are refused when a value is out of range', () => {
        expect(damaged(TERRAIN + 7, 9)).toThrow('terrain 9 at node 7');
        expect(damaged(FLOW + wetCorner, 7)).toThrow(
            `flow 7 at node ${wetCorner}`,
        );
        expect(damaged(RESOURCE + 7, 8)).toThrow('resource 8 at node 7');
    });

    it('are refused when water flows on dry land or off the map', () => {
        expect(damaged(FLOW + dryNode, 1)).toThrow(
            `flow 1 at node ${dryNode} is on dry land`,
        );
        expect(damaged(FLOW + wetCorner, 1)).toThrow(
            `flow 1 at node ${wetCorner} leaves the map`,
        );
    });

    it.each(PLACES)(
        'are refused when one of the %s is not on land',
        (places) => {
            const name = { harbors: 'harbor', starts: 'start' }[places];
            const withPlace = (node: number) => {
                const map = structuredClone(valley);
                map[places] = [dryNode, node];

                return () => decode(encode(map));
            };

            expect(withPlace(dryNode + 1)).not.toThrow();
            expect(withPlace(NODES)).toThrow(`${name} ${NODES} is off the map`);
            expect(withPlace(-1)).toThrow('is off the map');
            expect(withPlace(wetCorner)).toThrow(
                `${name} ${wetCorner} is in water`,
            );
        },
    );

    it.each(PLACES)(
        'are refused when one of the %s is there twice',
        (places) => {
            const name = { harbors: 'harbor', starts: 'start' }[places];
            const map = structuredClone(valley);
            map[places] = [dryNode, dryNode + 1, dryNode];

            expect(() => decode(encode(map))).toThrow(
                `${name} ${dryNode} is there twice`,
            );
        },
    );

    it('may start a player on a harbor place', () => {
        const map = structuredClone(valley);
        map.harbors = map.starts = [dryNode];

        expect(() => decode(encode(map))).not.toThrow();
    });

    it('are refused with more than 4 starts', () => {
        const map = structuredClone(valley);
        map.starts = [0, 1, 2, 3].map((step) => dryNode + step);
        expect(() => decode(encode(map))).not.toThrow();

        map.starts.push(dryNode + 4);
        expect(() => decode(encode(map))).toThrow('5 starts');
    });
});
