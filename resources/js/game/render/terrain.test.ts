import type { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import { buildSurroundings, kindsOf, landSquare, squaresOf } from './terrain';
import { Water } from './water';

const rest = () => Promise.resolve();

// Every corner of the huge map takes a second, and far longer on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

/** The height and normal of every corner, by its place on the ground. */
function corners(
    geometry: BufferGeometry,
    isWanted: (corner: number) => boolean = () => true,
): Map<string, string> {
    const { position, normal } = geometry.attributes;
    const found = new Map<string, string>();

    for (let i = 0; i < position.count; i++) {
        if (isWanted(i)) {
            found.set(
                `${position.getX(i)} ${position.getZ(i)}`,
                [
                    position.getY(i),
                    normal.getX(i),
                    normal.getY(i),
                    normal.getZ(i),
                ].join(' '),
            );
        }
    }

    return found;
}

/** The four sides of every land square. */
async function squareSides(ground: Ground): Promise<Map<string, string>[]> {
    const { size } = ground.map;
    const kinds = await kindsOf(ground.map, rest);

    return squaresOf(size).map(([column, row]) => {
        const across = Math.min(32, size - 1 - column) * 3 + 1;
        const down = Math.min(32, size - 1 - row) * 3 + 1;

        return corners(
            landSquare(ground, kinds, column, row),
            (i) =>
                i % across === 0 ||
                i % across === across - 1 ||
                i < across ||
                i >= across * (down - 1),
        );
    });
}

describe.each(MAP_SIZES)('land squares at size %i', (size) => {
    it('share their sides exactly', async () => {
        const all = new Map<string, string>();
        const different: string[] = [];
        let shared = 0;

        for (const side of await squareSides(new Ground(testValley(size)))) {
            for (const [place, value] of side) {
                const other = all.get(place);

                if (other !== undefined) {
                    shared++;

                    if (other !== value) {
                        different.push(`${place}: ${other} and ${value}`);
                    }
                }

                all.set(place, value);
            }
        }

        // Every line between squares, three corners to a node distance.
        const lines = size / 32 - 1;
        const perLine = (size - 1) * 3 + 1;
        expect(shared).toBe(2 * lines * perLine + lines * lines);
        expect(different).toEqual([]);
    });
});

describe('the land around the map', () => {
    it('joins the map without a gap', async () => {
        const size = 128;
        const ground = new Ground(testValley(size));
        const { land } = await buildSurroundings(
            ground,
            await kindsOf(ground.map, rest),
            rest,
            new Water(ground),
        );
        const inside = new Map(
            (await squareSides(ground)).flatMap((side) => [...side]),
        );
        const joined = [...corners(land)].filter(([place]) =>
            inside.has(place),
        );

        expect(joined).toHaveLength((size - 1) * 3 * 4);
        expect(
            joined.filter(([place, value]) => inside.get(place) !== value),
        ).toEqual([]);
    });
});
