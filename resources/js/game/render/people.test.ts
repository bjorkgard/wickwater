import { InstancedMesh, Matrix4, Sprite, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { DONKEY } from '../sim/carriers';
import type { WaitingGood } from '../sim/carriers';
import { changeStock, createGame, enqueue, step } from '../sim/engine';
import type { Game } from '../sim/engine';
import { GOODS, KINDS } from '../sim/goods';
import { neighbour } from '../sim/map';
import { REPLAY } from '../sim/replay';
import { isDonkeyRoad } from '../sim/roads';
import { testValley } from '../sim/test-valley';
import { meadow } from '../sim/testing';
import { goodsShapes } from './goods';
import { Ground } from './ground';
import { donkey, settler } from './figures';
import { Clock, People } from './people';
import { bendAt } from './roads';
import type { Spot } from './roads';

const ground = new Ground(testValley(128));
/** Wherever people are, they are drawn. */
const EYE = new Vector3(100, 60, 200);
const triangles = (shape: BufferGeometry) =>
    shape.attributes.position.count / 3;

afterEach(() => vi.unstubAllGlobals());

/** Where every instance of these meshes is. */
function placesOf(meshes: InstancedMesh[]): Matrix4[] {
    return meshes.flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, i) => {
            const at = new Matrix4();
            mesh.getMatrixAt(i, at);

            return at;
        }),
    );
}

const instanced = (people: People) =>
    people.group.children.filter((one) => one instanceof InstancedMesh);
const everyone = (people: People) => placesOf(instanced(people).slice(0, 4));
const allGoods = (people: People) => placesOf(instanced(people).slice(4));
const spotOf = (at: Matrix4) => new Vector3().setFromMatrixPosition(at);

describe('a settler', () => {
    it.each([false, true])(
        'is 1.8 m tall, stands on his feet and is light, far away: %s',
        (isFar) => {
            const shape = settler(isFar);
            shape.computeBoundingBox();
            const { min, max } = shape.boundingBox!;

            expect(triangles(shape)).toBeLessThanOrEqual(1500);
            expect(max.y).toBeGreaterThan(1.77);
            expect(max.y).toBeLessThan(1.83);
            expect(Math.abs(min.y)).toBeLessThan(0.02);
            expect(max.x - min.x).toBeLessThan(0.8);
        },
    );
});

describe('goods', () => {
    const names = Object.keys(GOODS);
    const shapes = goodsShapes();

    /** Which squares of 8 cm a shape covers, seen from above and in front. */
    const outline = (shape: BufferGeometry) => {
        const { position } = shape.attributes;
        const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
        const seen = new Set<string>();

        for (let i = 0; i < position.count; i += 3) {
            a.fromBufferAttribute(position, i);
            b.fromBufferAttribute(position, i + 1);
            c.fromBufferAttribute(position, i + 2);

            for (let u = 0; u <= 1; u += 0.1) {
                for (let v = 0; v <= 1 - u; v += 0.1) {
                    const at = a
                        .clone()
                        .addScaledVector(b.clone().sub(a), u)
                        .addScaledVector(c.clone().sub(a), v)
                        .multiplyScalar(12.5)
                        .round();
                    seen.add(`above ${at.x} ${at.z}`);
                    seen.add(`front ${at.x} ${at.y}`);
                }
            }
        }

        return seen;
    };

    it.each(names.map((name, i) => [name, shapes[i]] as const))(
        '%s lie on the ground and fit between two others',
        (_, shape) => {
            shape.computeBoundingBox();
            const { min, max } = shape.boundingBox!;

            expect(min.y).toBeGreaterThan(-0.02);
            expect(min.y).toBeLessThan(0.05);
            expect(max.y).toBeLessThan(0.9);
            expect(max.x - min.x).toBeLessThan(1.25);
            expect(max.z - min.z).toBeLessThan(0.75);
            expect(triangles(shape)).toBeLessThan(600);
        },
    );

    it('have shapes that differ without their colors', () => {
        const outlines = shapes.map(outline);
        const alike: string[] = [];

        outlines.forEach((one, i) => {
            outlines.slice(0, i).forEach((other, j) => {
                const both = one.intersection(other).size;
                const share = both / one.union(other).size;

                if (share > 0.8) {
                    alike.push(`${names[i]} and ${names[j]}: ${share}`);
                }
            });
        });

        expect(shapes).toHaveLength(names.length);
        expect(alike).toEqual([]);
    });
});

describe('the clock', () => {
    /** Reads it in every frame while ticks arrive at these times. */
    const watch = (arrivals: [at: number, tick: number][], until: number) => {
        const clock = new Clock();
        const read: { now: number; tick: number; told: number }[] = [];
        let told = 0;

        for (let now = 0; now <= until; now += 10) {
            while (arrivals[0]?.[0] <= now) {
                told = arrivals[0][1];
                clock.tell(arrivals.shift()![1], now);
            }

            read.push({ now, tick: clock.at(now), told });
        }

        return read;
    };

    it('runs evenly although ticks arrive unevenly', () => {
        const late = [0, 30, -20, 10, 40, -30, 0, 20, -10, 30];
        const read = watch(
            Array.from({ length: 60 }, (_, i) => [
                i * 100 + 100 + late[i % 10],
                i + 1,
            ]),
            6000,
        ).slice(100);

        read.slice(1).forEach(({ tick, told }, i) => {
            const moved = tick - read[i].tick;
            // 0.1 of a tick in 10 ms would be perfect.
            expect(moved).toBeGreaterThan(0.05);
            expect(moved).toBeLessThan(0.2);
            expect(tick).toBeLessThanOrEqual(told);
            expect(told - tick).toBeLessThan(3);
        });
    });

    it('stops at exactly the last tick in a pause, and goes on without a jump', () => {
        const ticks = Array.from({ length: 20 }, (_, i): [number, number] => [
            i * 100 + (i < 10 ? 0 : 5000),
            i + 1,
        ]);
        const read = watch(ticks, 7500);

        expect(read.filter(({ tick }) => tick === 10).length).toBeGreaterThan(
            400,
        );
        read.slice(1).forEach(({ tick }, i) => {
            expect(tick - read[i].tick).toBeGreaterThanOrEqual(0);
            expect(tick - read[i].tick).toBeLessThan(0.2);
        });
        expect(read.at(-1)!.tick).toBe(20);
    });
});

/** Plays the first part of the replay, as the page hears of it. */
function play(
    ticks: number,
    look: (people: People, game: Game, now: number) => void,
    { ticksPerMessage = 1, pauseAt = -1 } = {},
): People {
    const people = new People(ground, false);
    const game = createGame(REPLAY.seed, ground.map);
    REPLAY.commands.forEach((command) => enqueue(game, command));
    let now = 0;

    while (game.tick < ticks) {
        for (let i = 0; i < ticksPerMessage; i++) {
            step(game);
        }

        people.tell({ ...game }, now);
        const frames = game.tick === pauseAt ? 300 : 6;

        for (let i = 0; i < frames; i++) {
            now += 100 / 6;
            people.update(EYE, now);
            look(people, game, now);
        }
    }

    return people;
}

describe('people', () => {
    it('walk without a jump, on the drawn land, looking where they go', () => {
        let before: Vector3[] = [];
        let longest = 0;
        let isLooking = 0;
        let moves = 0;

        play(
            1200,
            (people) => {
                const places = everyone(people);
                const spots = places.map(spotOf);

                // The lists change order only when someone comes or takes a load.
                for (const [i, spot] of spots.entries()) {
                    const nearest = before.toSorted(
                        (a, b) => a.distanceTo(spot) - b.distanceTo(spot),
                    )[0];
                    expect(spot.y).toBeCloseTo(
                        ground.height(spot.x, spot.z),
                        3,
                    );

                    if (!nearest || before.length !== spots.length) {
                        continue;
                    }

                    const way = spot.clone().sub(nearest).setY(0);
                    longest = Math.max(longest, way.length());

                    if (way.length() > 0.005) {
                        const facing = new Vector3(0, 0, 1)
                            .transformDirection(places[i])
                            .setY(0);
                        moves++;
                        isLooking +=
                            facing.normalize().dot(way.normalize()) > 0.9
                                ? 1
                                : 0;
                    }
                }

                before = spots;
            },
            { pauseAt: 450 },
        );

        // 2 m in a second is 3 cm in a frame, and a little more to catch up.
        expect(longest).toBeLessThan(0.08);
        expect(moves).toBeGreaterThan(2000);
        expect(isLooking / moves).toBeGreaterThan(0.98);
    });

    it('walk in the bend of a road and beside the pole of a flag', () => {
        const people = new People(ground, false);
        const { flags, roads } = createGame(1, ground.map);
        // From the flag to the east, and sharply back to the south-west.
        const [flag, bend] = [6841, 6842];
        const end = neighbour(128, bend, 3);
        const here = [0b1, 0b1100];
        const road = roads.with(flag, here[0]).with(bend, here[1]);
        const spotAt = (from: number, to: number, tick: number) => {
            people.tell(
                {
                    tick,
                    carriers: [
                        {
                            id: 0,
                            kind: KINDS.indexOf('helper'),
                            player: 0,
                            road: bend,
                            from,
                            to,
                            // So slow that he stays a quarter of the way.
                            start: from === to ? 0 : tick - 1000,
                            ticks: from === to ? 0 : 4000,
                            load: null,
                            goal: -1,
                        },
                    ],
                    goods: [],
                    flags: flags.with(end, 0),
                    roads: road.with(end, 0b100000),
                },
                tick * 1000,
            );
            people.update(EYE, tick * 1000 + 500);

            return spotOf(everyone(people)[0]);
        };
        const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
        const [first, turn, last] = [flag, bend, end].map((node) =>
            ground.position(node),
        );

        expect(apart(spotAt(bend, bend, 1), turn)).toBeCloseTo(
            Math.sqrt(3) / 2,
            2,
        );
        expect(apart(spotAt(flag, flag, 2), first)).toBeCloseTo(0.45, 2);
        expect(
            apart(spotAt(bend, end, 3), bendAt(first, turn, last, 0.75)),
        ).toBeLessThan(0.02);
    });

    it('are where the engine has them after a long time without a frame', () => {
        const people = new People(ground, false);
        const game = createGame(REPLAY.seed, ground.map);
        REPLAY.commands.forEach((command) => enqueue(game, command));
        let most = 0;

        // As in a hidden tab.
        for (let i = 1; i <= 10_000; i++) {
            step(game);
            // Something is new every time, as in a busy world.
            people.tell({ ...game, carriers: [...game.carriers] }, i * 100);
            most = Math.max(most, people['coming'].length);
        }

        expect(most).toBeLessThan(6);

        const end = 10_000 * 100 + 1000;
        const fresh = new People(ground, false);
        fresh.tell({ ...game }, end - 1000);
        people.update(EYE, end);
        fresh.update(EYE, end);
        const spots = (of: People) =>
            [...everyone(of), ...allGoods(of)].map((o) => spotOf(o).toArray());

        expect(everyone(people)).toHaveLength(game.carriers.length);
        expect(game.carriers.length).toBeGreaterThan(1);
        expect(spots(people)).toEqual(spots(fresh));
    });

    it('stay on the step they take at top speed', () => {
        const seen: number[] = [];
        play(
            10_000,
            (people, game) => {
                const spots = everyone(people).map(spotOf);

                if (spots.length === game.carriers.length) {
                    seen.push(spots.length);
                }

                for (const { x, y, z } of spots) {
                    expect([x, y, z].every(Number.isFinite)).toBe(true);
                    expect(ground.isInside(x, z)).toBe(true);
                }
            },
            { ticksPerMessage: 137 },
        );
        expect(Math.max(...seen)).toBeGreaterThan(2);
    });

    it('carry what they have in front of them, and it is drawn once', () => {
        let carried = 0;
        play(1200, (people, game) => {
            const loads = people['walkers']
                .filter(({ carrier }) => carrier.load)
                .map(({ at }) => at);
            const goods = allGoods(people);

            for (const at of loads) {
                carried++;
                const hands = new Vector3(0, 1.02, 0.36).applyMatrix4(at);
                expect(
                    goods.filter((o) => spotOf(o).distanceTo(hands) < 0.001),
                ).toHaveLength(1);
            }

            expect(goods.length - loads.length).toBeLessThanOrEqual(
                Math.max(game.goods.length, 8),
            );
        });
        expect(carried).toBeGreaterThan(500);
    });
});

/** A shape from above, wherever it stands. */
interface Footprint {
    middle: Vector3;
    /** From the middle to its right side and to its front. */
    sides: Vector3[];
}

function footprint(shape: BufferGeometry, at: Matrix4): Footprint {
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox!;
    const middle = min.clone().add(max).multiplyScalar(0.5);
    const [x, , z] = max.clone().sub(middle).toArray();
    const place = (point: Vector3) => point.applyMatrix4(at).setY(0);
    const to = place(middle.clone());

    return {
        middle: to,
        sides: [new Vector3(x, 0, 0), new Vector3(0, 0, z)].map((side) =>
            place(side.add(middle)).sub(to),
        ),
    };
}

/** Meters between two footprints, or below 0 when they are in each other. */
function gap(a: Footprint, b: Footprint): number {
    const way = b.middle.clone().sub(a.middle);
    const all = [...a.sides, ...b.sides];

    return Math.max(
        ...all.map((side) => {
            const axis = side.clone().normalize();
            const reach = all.reduce(
                (sum, one) => sum + Math.abs(one.dot(axis)),
                0,
            );

            return Math.abs(way.dot(axis)) - reach;
        }),
    );
}

describe('a donkey', () => {
    const shape = donkey();

    it('is light, stands on its hooves, and has long ears', () => {
        shape.computeBoundingBox();
        const { min, max } = shape.boundingBox!;

        expect(triangles(shape)).toBeLessThanOrEqual(1500);
        expect(min.y).toBeGreaterThan(-0.02);
        expect(min.y).toBeLessThan(0.02);
        // The back is at 1.15 m, and the ears are the highest.
        expect(max.y).toBeGreaterThan(1.55);
        expect(max.y).toBeLessThan(1.8);
        expect(max.x - min.x).toBeLessThan(0.75);
        expect(max.z - min.z).toBeGreaterThan(1.5);
        expect(max.z - min.z).toBeLessThan(2);
    });

    // Straight on, softly bent, and as sharp as a road can turn.
    it.each([
        ['straight', [1, 1, 1, 1]],
        ['bent', [1, 2, 1, 6, 1]],
        ['sharply bent', [1, 1, 3, 1, 1, 3, 1]],
    ])(
        'and its carrier never stand in or walk through each other: %s road',
        (_, steps) => {
            const start = 40 * 128 + 40;
            const land = new Ground(meadow(128, [start]));
            const game = createGame(1, land.map);
            const flag = start + 128;
            const people = new People(land, false);
            const goods = Object.keys(GOODS).length;
            const shapes = goodsShapes();
            enqueue(game, {
                tick: 0,
                player: 0,
                seq: 0,
                type: 'road',
                node: flag,
                steps,
            });
            expect(step(game)).toEqual([]);
            const end = game.flags.findLastIndex((player) => player === 0);

            // Every kind of goods, both ways, in an order that mixes them.
            for (let i = 0; i < goods * 4; i++) {
                changeStock(game, 0, KINDS[i % goods], 1);
                game.orders[0].push({
                    kind: (i * 7) % goods,
                    target: end,
                    road: -1,
                });
            }

            const wasOnRoad = () =>
                game.carriers.some(
                    ({ kind, road, from }) =>
                        kind === DONKEY &&
                        isDonkeyRoad(game.roads, road) &&
                        from !== start,
                );
            let together = 0;
            let least = Infinity;
            let longest = 0;
            let before: Vector3[] = [];

            while (game.tick < 7000) {
                if (game.tick === 20) {
                    // Now goods choose their road, and some come back.
                    game.orders = game.orders.map((all) =>
                        all.map((good) => ({
                            ...good,
                            road: game.carriers[0].road,
                        })),
                    );
                }

                if (game.tick % 200 === 100 && game.goods.length < 6) {
                    game.goods = [
                        ...game.goods,
                        {
                            player: 0,
                            kind: (game.tick / 100) % goods,
                            at: end,
                            target: flag,
                            since: game.tick,
                            road: game.carriers[0].road,
                        },
                    ];
                }

                step(game);
                const now = game.tick * 100;
                people.tell({ ...game }, now);
                people.update(EYE, now + 200);
                const meshes = instanced(people);
                const [man] = placesOf(meshes.slice(0, 2));
                const [beast] = placesOf(meshes.slice(2, 4));
                // The carrier too, when he makes room for the donkey.
                const spots = [man, beast].filter(Boolean).map(spotOf);
                before.forEach((spot, i) => {
                    longest = Math.max(longest, spot.distanceTo(spots[i]));
                });
                before = spots;

                if (!wasOnRoad() || !beast) {
                    continue;
                }

                const hands = new Vector3(0, 1.02, 0.36).applyMatrix4(man);
                const loads = meshes.slice(4).flatMap((mesh, kind) =>
                    placesOf([mesh])
                        .filter((at) => {
                            const { x, y, z } = spotOf(at);

                            return y > land.height(x, z) + 0.7;
                        })
                        .map((at) => ({
                            isHis: spotOf(at).distanceTo(hands) < 0.001,
                            is: footprint(shapes[kind], at),
                        })),
                );
                const his = [
                    footprint(meshes[0].geometry, man),
                    ...loads.filter(({ isHis }) => isHis).map(({ is }) => is),
                ];
                const its = [
                    footprint(shape, beast),
                    ...loads.filter(({ isHis }) => !isHis).map(({ is }) => is),
                ];
                together++;
                least = Math.min(
                    least,
                    ...his.flatMap((a) => its.map((b) => gap(a, b))),
                );
            }

            expect(together).toBeGreaterThan(5000);
            expect(least).toBeGreaterThan(0);
            // They walk 20 cm in a tick, and more on the outside of a bend.
            expect(longest).toBeLessThan(0.45);
        },
        30_000,
    );

    it('carries on its back', () => {
        const people = new People(ground, false);
        const game = createGame(REPLAY.seed, ground.map);
        REPLAY.commands.forEach((command) => enqueue(game, command));

        while (
            !game.carriers.some(({ kind, load }) => kind === DONKEY && load)
        ) {
            step(game);
        }

        people.tell({ ...game }, 0);
        people.update(EYE, 1000);
        const [at] = placesOf(instanced(people).slice(2, 4));
        const back = new Vector3(0, 1.25, -0.05).applyMatrix4(at);
        const loads = allGoods(people).filter(
            (o) => spotOf(o).distanceTo(back) < 0.1,
        );
        expect(loads).toHaveLength(1);
        // What is long lies along the donkey, not across.
        const [ahead, along] = [
            new Vector3(0, 0, 1).transformDirection(at),
            new Vector3(1, 0, 0).transformDirection(loads[0]),
        ];
        expect(Math.abs(ahead.dot(along))).toBeCloseTo(1, 3);
    });

    it('has room beside its carrier for every kind of goods', () => {
        const reach = (axis: 'x' | 'z', ...all: BufferGeometry[]) =>
            Math.max(
                ...all.flatMap((one) => {
                    one.computeBoundingBox();
                    const { min, max } = one.boundingBox!;

                    return [-min[axis], max[axis]];
                }),
            );
        const goods = goodsShapes();
        // The largest man is 1.85 m tall, and 0.57 m is their way from the middle.
        const his = (reach('x', ...goods, settler()) * 1.85) / 1.8;
        // Loads lie on the donkey with their middle over its back.
        const its = Math.max(
            ...goods.map((one) => reach('z', one.clone().center())),
            reach('x', shape),
        );

        expect(his + its).toBeLessThan(2 * 0.57);
    });
});

describe('goods at a flag', () => {
    const flag = 6841;
    const lay = (people: People, goods: WaitingGood[], now: number) => {
        const { flags, roads } = createGame(1, ground.map);
        people.tell({ tick: now, carriers: [], goods, flags, roads }, now);
        people.update(EYE, now + 1000);
    };
    const good = (since: number, kind = 1): WaitingGood => ({
        player: 0,
        kind,
        target: 7225,
        at: flag,
        since,
        road: -1,
    });

    it('lie in a ring 0.8 m from the pole, each at a place of its own', () => {
        const people = new People(ground, false);
        // The last three are alike in everything.
        lay(
            people,
            [1, 2, 3, 4, 5, 6, 6, 6].map((n) => good(n)),
            1,
        );
        const spots = allGoods(people).map(spotOf);
        const { x, z } = ground.position(flag);

        expect(spots).toHaveLength(8);
        spots.forEach((spot, i) => {
            expect(Math.hypot(spot.x - x, spot.z - z)).toBeCloseTo(0.8, 3);
            expect(spot.y).toBeCloseTo(ground.height(spot.x, spot.z), 3);
            spots.slice(0, i).forEach((other) => {
                expect(other.distanceTo(spot)).toBeGreaterThan(0.6);
            });
        });
    });

    it('stay where they are when another one is taken', () => {
        const people = new People(ground, false);
        lay(people, [good(1), good(2), good(3)], 1);
        const before = allGoods(people).map((at) => at.elements.join());
        lay(people, [good(2), good(3), good(4)], 2000);
        const after = allGoods(people).map((at) => at.elements.join());

        // The new one lies where the first one was.
        expect(after.slice(0, 2)).toEqual(before.slice(1));
        expect(after[2]).toBe(before[0]);
    });

    it('show a number for those that have no place', () => {
        const texts: string[] = [];
        const pen = new Proxy(
            { fillText: (text: string) => texts.push(text) },
            { get: (own, name) => Reflect.get(own, name) ?? (() => {}) },
        );
        vi.stubGlobal('document', {
            createElement: () => ({ getContext: () => pen }),
        });
        const people = new People(ground, false);
        const tags = () =>
            people.group.children.filter((one) => one instanceof Sprite);
        lay(
            people,
            Array.from({ length: 10 }, (_, i) => good(i)),
            1,
        );

        expect(allGoods(people)).toHaveLength(8);
        expect(texts).toEqual(['+2']);
        expect(tags()).toHaveLength(1);

        lay(
            people,
            Array.from({ length: 8 }, (_, i) => good(i)),
            2000,
        );
        expect(tags()).toHaveLength(0);
    });
});

it('frees every shape and every list of places', () => {
    const people = play(600, () => {});
    const meshes = instanced(people);
    const kept = new Set<object>();

    for (const part of meshes.flatMap((mesh) => [mesh, mesh.geometry])) {
        kept.add(part);
        (part as BufferGeometry).addEventListener('dispose', () =>
            kept.delete(part),
        );
    }

    expect(kept.size).toBe(2 * (4 + Object.keys(GOODS).length));
    people.dispose();
    expect(kept.size).toBe(0);
});
