import { Box3, BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import type { MeshStandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import {
    buildSurroundings,
    farIndex,
    kindsOf,
    landSquare,
    simplifyFar,
    squaresOf,
} from './terrain';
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

describe.each(MAP_SIZES)('far land squares at size %i', (size) => {
    it('close every gap, keep their sides and leave the water alone', async () => {
        const ground = new Ground(testValley(size));
        const kinds = await kindsOf(ground.map, rest);
        const water = new Water(ground);
        let near = 0;
        let far = 0;

        for (const [column, row] of squaresOf(size)) {
            const square = landSquare(ground, kinds, column, row);
            const columns = Math.min(32, size - 1 - column);
            const rows = Math.min(32, size - 1 - row);
            const fine = square.index!.array;
            const coarse = farIndex(square, columns, rows).array;
            near += fine.length;
            far += coarse.length;

            // A triangle side that no other triangle has the other way round
            // lies at an opening, and only the outer sides may be one.
            expect(openSides(coarse)).toEqual(openSides(fine));

            const land = square.attributes.position.array;
            const [before, after] = [fine, coarse].map((index) =>
                triangles(water.over(land, index)),
            );
            expect(after).toEqual(before);
        }

        expect(far).toBeLessThan(near / 2);
    });
});

/** Sides of triangles without a neighbour, as pairs of corners. */
function openSides(index: ArrayLike<number>): string[] {
    const sides = new Set<string>();

    for (let i = 0; i < index.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            const [from, to] = [index[i + k], index[i + ((k + 1) % 3)]];

            if (!sides.delete(`${to} ${from}`)) {
                sides.add(`${from} ${to}`);
            }
        }
    }

    return [...sides].sort();
}

/** The places of the corners of every triangle, in no particular order. */
function triangles(geometry: BufferGeometry): string[] {
    const { position } = geometry.attributes;
    const index = geometry.index!;
    const found: string[] = [];

    for (let i = 0; i < index.count; i += 3) {
        found.push(
            [0, 1, 2]
                .map((k) => index.getX(i + k))
                .map((at) => `${position.getX(at)} ${position.getZ(at)}`)
                .join(', '),
        );
    }

    return found.sort();
}

describe('the switch to fewer triangles', () => {
    it('follows the distance to the square and does not flicker', () => {
        const near = new BufferAttribute(new Uint32Array(6), 1);
        const far = new BufferAttribute(new Uint32Array(3), 1);
        const geometry = new BufferGeometry().setIndex(near);
        geometry.boundingBox = new Box3(new Vector3(), new Vector3(9, 9, 9));
        const square = new Mesh<BufferGeometry, MeshStandardMaterial>(geometry);
        square.userData = { near, far };
        const indexAt = (distance: number) => {
            simplifyFar([square], new Vector3(9 + distance, 5, 5));

            return geometry.index;
        };

        expect(indexAt(112)).toBe(near);
        expect(indexAt(121)).toBe(far);
        expect(indexAt(112)).toBe(far);
        expect(indexAt(104)).toBe(near);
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
