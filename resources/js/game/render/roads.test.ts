import { Matrix4, MeshStandardMaterial, Ray, Vector3 } from 'three';
import type { EventDispatcher, InstancedMesh } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { neighbour, RESOURCE } from '../sim/map';
import type { GameMap, MapSize } from '../sim/map';
import {
    findRoad,
    nodesAlong,
    noFlags,
    noRoads,
    withDonkeyRoad,
    withoutRoadsAt,
    withRoad,
} from '../sim/roads';
import type { Network } from '../sim/roads';
import { testValley } from '../sim/test-valley';
import { Ground } from './ground';
import type { Files } from './look.js';
import { visibleHeight } from './picking';
import { clothColor, FlagMeshes, RoadPicture, RoadPreview } from './roads';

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

    it('are hit by a ray, the nearest one first', () => {
        const drawn = build();
        const from = ground.position(6169);
        const behind = ground.position(6169 - 128 * 2);
        drawn.show(
            noFlags(128)
                .with(6169, 0)
                .with(6169 - 128 * 2, 1),
        );
        const north = new Vector3(0, 0, -1);
        const ray = (x: number, y: number) =>
            new Ray(new Vector3(from.x + x, from.y + y, from.z + 30), north);

        expect(drawn.hit(ray(0.5, 2))?.node).toBe(6169);
        expect(drawn.hit(ray(0.5, 2))?.point.z).toBeCloseTo(from.z, 0);
        expect(drawn.hit(ray(-3, 2))).toBeNull();
        // Over the first one, if the other stands higher.
        const over = behind.y - from.y + 2;
        expect(drawn.hit(ray(0.5, 40))).toBeNull();
        drawn.show(noFlags(128).with(6169 - 128 * 2, 1));
        expect(drawn.hit(ray(0.5, over))?.node).toBe(6169 - 128 * 2);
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

describe('the road picture', () => {
    const { map } = ground;
    const hub = 6169;
    const empty: Network = {
        map,
        flags: noFlags(128).with(hub, 0),
        roads: noRoads(128),
    };
    const dotsOf = ({ picture }: RoadPicture) =>
        picture.image.data as Uint8Array;
    const shown = ({ flags, roads }: Network) => {
        const picture = new RoadPicture(ground);
        picture.show(flags, roads);

        return picture;
    };
    const isSame = (a: RoadPicture, b: RoadPicture) =>
        dotsOf(a).every((dot, i) => dot === dotsOf(b)[i]);

    /** Meters to the middle of a road, read as the shader does it. */
    const fromRoad = (picture: RoadPicture, x: number, z: number) => {
        const { width, height } = picture.picture.image;
        const {
            x: west,
            y: north,
            z: across,
            w: down,
        } = picture.uniforms.uRoads.value;
        const column = Math.floor((x - west) * across * width);
        const row = Math.floor((z - north) * down * height);

        return (1 - dotsOf(picture)[(row * width + column) * 2] / 255) * 1.5;
    };

    /** The same for the middle of a donkey road. */
    const fromDonkeyRoad = (picture: RoadPicture, x: number, z: number) => {
        const { width } = picture.picture.image;
        const { x: west, y: north } = picture.uniforms.uRoads.value;
        const [column, row] = [(x - west) * 2, (z - north) * 2].map(Math.floor);
        const near = dotsOf(picture)[(row * width + column) * 2 + 1] / 255;

        return Math.sqrt(1 - near) * 1.8;
    };

    it('has a road along the way, and nothing beside it', () => {
        const steps = [1, 1, 1, 1];
        const picture = shown(withRoad(empty, 0, hub, steps));
        const { x, z } = ground.position(hub);

        for (let along = 0; along <= 16; along += 0.5) {
            expect(fromRoad(picture, x + along, z)).toBeLessThan(0.4);
            expect(fromRoad(picture, x + along, z + 1)).toBeGreaterThan(0.2);
            expect(fromRoad(picture, x + along, z + 2.3)).toBe(1.5);
        }

        expect(fromRoad(picture, x - 3, z)).toBe(1.5);
        // The patch at a flag is half a meter wider than a road.
        expect(fromRoad(picture, x, z + 0.75)).toBeLessThan(0.55);
        expect(fromRoad(picture, x + 8, z + 0.75)).toBeGreaterThan(0.45);
        expect(fromRoad(picture, x - 0.75, z)).toBeLessThan(0.55);
    });

    it('keeps a donkey road apart from the others that meet it', () => {
        const both = withRoad(
            withRoad(empty, 0, hub, [1, 1, 1]),
            0,
            hub,
            [4, 4, 4],
        );
        const picture = shown({
            ...both,
            roads: withDonkeyRoad(
                both.roads,
                nodesAlong(128, hub, [1, 1, 1]),
                true,
            ),
        });
        const { x, z } = ground.position(hub);

        for (let along = 1; along <= 11; along += 0.5) {
            expect(fromDonkeyRoad(picture, x + along, z)).toBeLessThan(0.4);
            expect(
                Math.abs(fromDonkeyRoad(picture, x + along, z + 0.75) - 0.75),
            ).toBeLessThan(0.3);
            expect(fromDonkeyRoad(picture, x + along, z + 2.6)).toBe(1.8);
            expect(fromDonkeyRoad(picture, x - along - 1.5, z)).toBe(1.8);
            expect(fromRoad(picture, x - along, z)).toBeLessThan(0.4);
        }

        // Away from the patches at its flags it is no other road too.
        expect(fromRoad(picture, x + 6, z)).toBe(1.5);
    });

    it('bends softly past a node', () => {
        const picture = shown(withRoad(empty, 0, hub, [1, 1, 2, 2]));
        const { x, z } = ground.position(hub + 2);

        // The sharp corner is cut by half a meter.
        expect(fromRoad(picture, x - 0.3, z + 0.4)).toBeLessThan(0.35);
        expect(fromRoad(picture, x + 0.6, z - 0.6)).toBeGreaterThan(0.9);
    });

    it('looks the same however it came to be, and is empty at the end', () => {
        const picture = shown(empty);
        const { picture: dots } = picture;
        dots.clearUpdateRanges();
        let land = empty;
        const show = (next: Network) => {
            land = next;
            dots.clearUpdateRanges();
            const before = dotsOf(picture).slice();
            picture.show(land.flags, land.roads);
            expect(isSame(picture, shown(land))).toBe(true);

            // Exactly what differs is sent, or a little more.
            const isSent = new Uint8Array(before.length / 2);

            for (const { start, count } of dots.updateRanges) {
                isSent.fill(1, start / 4, (start + count) / 4);
            }

            const sent = isSent.filter(Boolean).length;
            expect(
                before.every(
                    (dot, i) => dot === dotsOf(picture)[i] || isSent[i >> 1],
                ),
            ).toBe(true);
            expect(sent).toBeLessThan(isSent.length / 50);

            return sent;
        };

        expect(show(withRoad(land, 0, hub, [1, 1, 2, 2]))).toBeGreaterThan(0);
        show(withRoad(land, 0, hub, [6, 1, 1, 1]));
        // A flag that splits a road only adds a patch.
        show({ ...land, flags: land.flags.with(hub + 2, 0) });
        expect(show({ ...land, flags: land.flags.with(8240, 0) })).toBe(0);
        // Another kind of road in the same place.
        const way = nodesAlong(128, hub, [1, 1]);
        const kind = (isOne: boolean) =>
            show({ ...land, roads: withDonkeyRoad(land.roads, way, isOne) });
        expect(kind(true)).toBeGreaterThan(0);
        expect(kind(false)).toBeGreaterThan(0);
        kind(true);
        show({ ...land, roads: withoutRoadsAt(land, hub + 1) });
        show({ ...land, roads: withoutRoadsAt(land, hub) });
        show({ ...land, roads: withoutRoadsAt(land, hub + 2) });
        expect(dotsOf(picture).some(Boolean)).toBe(false);
    });

    it('has every edge of the map inside it', () => {
        const last = 128 * 128 - 1;
        const picture = shown({
            map,
            flags: noFlags(128).with(0, 0).with(2, 0).with(last, 0),
            // By hand, because water and hills would not allow them.
            roads: noRoads(128)
                .with(0, 0b1)
                .with(1, 0b1001)
                .with(2, 0b1000)
                .with(last, 0b1000)
                .with(last - 1, 0b1001),
        });
        const { width, height } = picture.picture.image;
        const isEdge = (i: number) =>
            i < width ||
            i >= width * (height - 1) ||
            i % width === 0 ||
            i % width === width - 1;

        expect(dotsOf(picture).some(Boolean)).toBe(true);
        expect(
            dotsOf(picture).some((dot, i) => dot > 0 && isEdge(i >> 1)),
        ).toBe(false);
        const { x, z } = ground.position(last);
        expect(fromRoad(picture, x, z)).toBe(0);
    });
});

describe('the preview of a road', () => {
    const eye = new Vector3(0, 60, 0);
    const start = 6169;
    const steps = [1, 1, 2, 2];
    const open = () => {
        const preview = new RoadPreview(ground);
        const [dots, cross] = preview.meshes as [InstancedMesh, InstancedMesh];

        return { preview, dots, cross };
    };

    it('is a row of dots just above the land, up to the end', () => {
        const { preview, dots, cross } = open();
        preview.show({ start, steps });
        preview.update(eye);
        const places = placesOf(dots);
        const end = ground.position(nodesAlong(128, start, steps)[4]);
        const last = places[places.length - 1];

        expect([dots.visible, cross.visible]).toEqual([true, false]);
        expect(places).toHaveLength(7);
        expect(Math.hypot(last.x - end.x, last.z - end.z)).toBeLessThan(0.01);
        places.forEach(({ x, y, z }, i) => {
            const lift = y - visibleHeight(ground, x, z);
            expect(lift).toBeGreaterThan(0.1);
            expect(lift).toBeLessThan(0.4);

            if (i > 0) {
                const before = places[i - 1];
                const gap = Math.hypot(x - before.x, z - before.z);
                expect(gap).toBeGreaterThan(1.5);
                expect(gap).toBeLessThan(i === places.length - 1 ? 4.1 : 2.5);
            }
        });
    });

    it('is a cross at the node where it fails, and nothing without one', () => {
        const { preview, dots, cross } = open();
        preview.show({ node: 7016 });
        preview.update(eye);
        const { x, z } = ground.position(7016);
        const at = new Vector3().setFromMatrixPosition(cross.matrix);
        expect([dots.visible, cross.visible]).toEqual([false, true]);
        expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(0.01);

        preview.show(null);
        preview.update(eye);
        expect([dots.visible, cross.visible]).toEqual([false, false]);
    });
});

it('a road is found fast on the huge map, also when it must look everywhere', () => {
    const size: MapSize = 256;
    const nodes = size * size;
    const start = 128 * size + 100;
    const end = start + 2;
    const map: GameMap = {
        ...testValley(size),
        height: new Int16Array(nodes).fill(10),
        terrain: new Uint8Array(nodes),
        water: new Int16Array(nodes),
        resource: new Uint8Array(nodes),
    };

    // Trees stand all around the end, so every node near enough is searched.
    for (let direction = 1; direction <= 6; direction++) {
        map.resource[neighbour(size, end, direction)] = RESOURCE.timber;
    }

    const flags = noFlags(size).with(start, 0);
    const land = { map, flags, roads: noRoads(size) };
    const times = Array.from({ length: 20 }, () => {
        const before = performance.now();
        expect(findRoad(land, 0, start, end)).toEqual({
            reason: 'timber is in the way',
            node: end - 1,
        });

        return performance.now() - before;
    });

    // The quickest one, because other programs may slow down the rest.
    expect(Math.min(...times)).toBeLessThan(8);
});
