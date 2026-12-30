import { Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import type { EventDispatcher, InstancedMesh } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { noFlags } from '../sim/roads';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import type { Files } from './look.js';
import { clothColor, FlagMeshes } from './roads';

// Node cannot load pictures, and no test here looks at one.
vi.mock('./look.js', () => ({ surface: () => new MeshStandardMaterial() }));

const ground = new Ground(testValley(128));
const build = () => new FlagMeshes(ground, {} as Files);
const meshesOf = ({ group }: FlagMeshes) => group.children as InstancedMesh[];

function placesOf(mesh: InstancedMesh): Vector3[] {
    const at = new Matrix4();

    return Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, at);

        return new Vector3().setFromMatrixPosition(at);
    });
}

describe('flags', () => {
    it('stand on the land at their nodes, in the colors of their owners', () => {
        const flags = noFlags(128);
        flags[6169] = 0;
        flags[8240] = 0;
        flags[7016] = 3;
        const drawn = build();
        drawn.show(flags);
        const places = meshesOf(drawn).map(placesOf);

        expect(places.map(({ length }) => length)).toEqual([2, 0, 0, 1]);
        [6169, 8240].forEach((node, i) => {
            const { x, y, z } = ground.position(node);
            expect(places[0][i].distanceTo(new Vector3(x, y, z))).toBeLessThan(
                0.01,
            );
        });
        const { x, y, z } = ground.position(7016);
        expect(places[3][0].distanceTo(new Vector3(x, y, z))).toBeLessThan(
            0.01,
        );
    });

    it('go away when they are removed, and leave nothing behind', () => {
        const flags = noFlags(128);
        flags[6169] = 1;
        const drawn = build();
        drawn.show(flags);
        const before = meshesOf(drawn).slice();
        const freed = new Set<unknown>();
        before.forEach((mesh) =>
            mesh.addEventListener('dispose', () => freed.add(mesh)),
        );
        drawn.show(noFlags(128));

        expect(meshesOf(drawn).map(({ count }) => count)).toEqual([0, 0, 0, 0]);
        // Never compare the meshes themselves: showing how they differ takes minutes.
        expect(before.map((mesh) => freed.has(mesh))).toEqual([
            true,
            true,
            true,
            true,
        ]);
    });

    it('free everything they made', () => {
        const drawn = build();
        const freed = new Set<unknown>();
        const made = new Set<EventDispatcher<{ dispose: object }>>(
            meshesOf(drawn).flatMap((mesh) => {
                const materials = mesh.material as MeshStandardMaterial[];

                return [
                    mesh,
                    mesh.geometry,
                    ...materials,
                    ...materials.flatMap(({ map }) => map ?? []),
                ];
            }),
        );
        made.forEach((each) =>
            each.addEventListener('dispose', () => freed.add(each)),
        );
        drawn.dispose();

        // Four meshes with a shape each, three materials and one picture.
        expect(made.size).toBe(12);
        expect(freed.size).toBe(12);
    });
});

describe('the cloth', () => {
    const SOOT = 0x1b1614;
    const BONE = 0xf1efe6;
    const COLORS = [0x4c8df0, 0xd6405b, 0xf1efe6, 0xb57be0];

    it.each([0, 1, 2, 3])(
        'of player %i has an outline and an edge all around',
        (player) => {
            for (const along of [0.2, 0.5, 0.8]) {
                expect([
                    clothColor(player, 0.02, along * 0.7),
                    clothColor(player, 0.98, along * 0.7),
                    clothColor(player, along, 0.02),
                    clothColor(player, along, 0.68),
                ]).toEqual([SOOT, SOOT, SOOT, SOOT]);
                expect([
                    clothColor(player, 0.07, along * 0.7),
                    clothColor(player, 0.93, along * 0.7),
                    clothColor(player, along, 0.07),
                    clothColor(player, along, 0.63),
                ]).toEqual([BONE, BONE, BONE, BONE]);
            }
        },
    );

    it('has the pattern of its player', () => {
        // The middle, a corner of the inside, and two points on a bar.
        const spots = [
            [0.5, 0.35],
            [0.13, 0.13],
            [0.5, 0.2],
            [0.13, 0.5],
        ];
        const isSoot = COLORS.map((color, player) =>
            spots.map(([x, y]) => {
                const seen = clothColor(player, x, y);
                expect([SOOT, color]).toContain(seen);

                return seen === SOOT;
            }),
        );

        expect(isSoot).toEqual([
            [false, false, false, false],
            [true, false, false, false],
            [false, false, true, true],
            [true, false, true, false],
        ]);
    });

    it('has patterns of the size the art direction gives', () => {
        /** Meters of Soot on a line through the inside of the cloth. */
        const sootOn = (
            player: number,
            length: number,
            at: (along: number) => [x: number, y: number],
        ) => {
            const steps = Math.round(length * 1000);
            const seen = Array.from({ length: steps }, (_, i) =>
                clothColor(player, ...at((i + 0.5) / 1000)),
            );

            return seen.filter((color) => color === SOOT).length / 1000;
        };
        const [width, height] = [1, 0.7];
        const diagonal = Math.hypot(width, height);

        // The dot takes half the width.
        expect(sootOn(3, 0.8, (x) => [0.1 + x, height / 2])).toBeCloseTo(0.5);
        // The band takes a fifth of the height, measured straight across it.
        expect(
            sootOn(1, 0.4, (along) => [
                width / 2 + ((along - 0.2) * height) / diagonal,
                height / 2 + ((along - 0.2) * width) / diagonal,
            ]),
        ).toBeCloseTo(height / 5);
        // Each bar takes a fifth of the height.
        for (const top of [0.1, height / 2]) {
            expect(sootOn(2, 0.25, (y) => [width / 2, top + y])).toBeCloseTo(
                height / 5,
            );
        }
    });
});
