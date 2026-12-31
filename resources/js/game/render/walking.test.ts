import { InstancedMesh, Matrix4, ShaderLib, Vector3 } from 'three';
import type {
    BufferAttribute,
    BufferGeometry,
    Material,
    WebGLProgramParametersWithUniforms,
} from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { DONKEY } from '../sim/carriers';
import { createGame, enqueue, step } from '../sim/engine';
import type { Command, Game } from '../sim/engine';
import {
    nodesAlong,
    noFlags,
    noRoads,
    withDonkeyRoad,
    withoutRoadsAt,
    withRoad,
} from '../sim/roads';
import { meadow } from '../sim/testing';
import {
    BEAST,
    donkey,
    HOLD,
    MAN,
    poseLines,
    poseMaterials,
    settler,
} from './figures';
import type { Body } from './figures';
import { goodsShapes } from './goods';
import { Ground } from './ground';
import { People } from './people';
import type { Traffic } from './people';

// Long films take seconds, and more on a busy computer.
vi.setConfig({ testTimeout: 30_000 });

const SIZE = 128;
const START = 60 * SIZE + 60;
const HOME = START + SIZE;
/** Milliseconds of a frame. */
const FRAME = 16;

type Pose = Record<string, number>;

/** Runs the lines of the vertex shader for one corner of a shape. */
const benders = new Map(
    [MAN, BEAST].map((body) => {
        const names = [
            ...'x y z nx ny nz part limb phase walk hold sway look sink'.split(
                ' ',
            ),
            ...body.legs.flatMap((_, i) =>
                ['x', 'y', 'z', 'turn'].map((axis) => `f${i}${axis}`),
            ),
        ];
        // The only way to run the very lines that the graphics card gets.
        // oxlint-disable-next-line no-new-func, typescript/no-implied-eval
        const run = new Function(
            ...names,
            `const { sin, cos, acos, sqrt, abs, min, max } = Math;
            const fract = (a) => a - Math.floor(a);
            const atan = Math.atan2;
            const clamp = (a, low, high) => min(high, max(low, a));
            const mix = (a, b, part) => a + (b - a) * part;
            const smoothstep = (a, b, at) => {
                const part = clamp((at - a) / (b - a), 0, 1);
                return part * part * (3 - 2 * part);
            };
            ${poseLines(body).replaceAll('float ', 'let ')}
            return [x, y, z, nx, ny, nz];`,
        ) as (...values: number[]) => number[];

        return [
            body,
            (pose: Pose) => run(...names.map((name) => pose[name])),
        ] as const;
    }),
);

/** The numbers of one figure, as they are sent to the shader. */
function poseOf({ geometry }: InstancedMesh, i: number, body: Body): Pose {
    const read = (name: string, ...names: string[]) =>
        names.map((one, axis) => [
            one,
            (geometry.attributes[name] as BufferAttribute).getComponent(
                i,
                axis,
            ),
        ]);

    return Object.fromEntries([
        ...read('aGait', 'phase', 'walk', 'hold'),
        ...read('aIdle', 'sway', 'look', 'sink'),
        ...body.legs.flatMap((_, leg) =>
            read(
                `aFoot${leg}`,
                ...['x', 'y', 'z', 'turn'].map((axis) => `f${leg}${axis}`),
            ),
        ),
    ]) as Pose;
}

/** Where a joint of a leg is in this pose, as the end of the bone `part`. */
function joint(
    body: Body,
    pose: Pose,
    leg: number,
    part: 'thigh' | 'shin' | 'foot',
    name: 'hip' | 'knee' | 'ankle',
): Vector3 {
    const { x, z } = body.legs[leg];
    const [nx, ny, nz] = [0, 1, 0];
    const at = { x, y: body[name], z, nx, ny, nz };
    const bone = { part: { thigh: 5, shin: 6, foot: 7 }[part], limb: leg };

    return new Vector3(...benders.get(body)!({ ...pose, ...at, ...bone }));
}

/** One corner of a shape in this pose. */
function bent(
    shape: BufferGeometry,
    corner: number,
    pose: Pose,
    body: Body,
): Vector3 {
    const { position, normal, aPart } = shape.attributes;
    const [x, y, z] = benders.get(body)!({
        ...pose,
        x: position.getX(corner),
        y: position.getY(corner),
        z: position.getZ(corner),
        nx: normal.getX(corner),
        ny: normal.getY(corner),
        nz: normal.getZ(corner),
        part: aPart.getX(corner),
        limb: aPart.getY(corner),
    });

    return new Vector3(x, y, z);
}

const cornersOf = (
    { attributes: { position, aPart } }: BufferGeometry,
    is: (part: number, limb: number, height: number) => boolean,
) =>
    [...Array(position.count).keys()].filter((i) =>
        is(aPart.getX(i), aPart.getY(i), position.getY(i)),
    );

const meshes = (people: People) =>
    people.group.children.filter((one) => one instanceof InstancedMesh);

/** Someone in one frame. */
interface Seen {
    /** Stays the same for one person. */
    who: People['walkers'][number];
    carrier: Game['carriers'][number];
    body: Body;
    at: Matrix4;
    pose: Pose;
    /** A corner of his shape, on the map. */
    corner: (i: number) => Vector3;
}

/** Plays a game at normal speed and shows everyone in every frame. */
class Film {
    readonly people: People;
    readonly game: Game;
    readonly ground: Ground;
    readonly shapes = new Map([
        [MAN, settler()],
        [BEAST, donkey()],
    ]);
    private now = 0;
    /** When the next tick is told. */
    private next = 0;
    /** Milliseconds between two frames. */
    frame = FRAME;

    constructor(
        heightAt: (row: number, column: number) => number = () => 10,
        { calm = false } = {},
    ) {
        const map = meadow(SIZE, [START]);
        map.height.forEach((_, node) => {
            const column = node % SIZE;
            map.height[node] = heightAt((node - column) / SIZE, column);
        });
        this.game = createGame(1, map);
        this.ground = new Ground(map);
        this.people = new People(this.ground, calm);
    }

    give(type: Command['type'], node: number, rest: Partial<Command> = {}) {
        const { tick } = this.game;
        const command = { tick, player: 0, seq: 0, type, node, ...rest };
        expect(enqueue(this.game, command)).toBeNull();
    }

    /** `ticksAtOnce` is above 1 at top speed. */
    run(
        ticks: number,
        look: (all: Seen[], film: this) => void = () => {},
        ticksAtOnce = 1,
    ): this {
        const { game, people } = this;
        const end = game.tick + ticks;
        // So near to everyone that they have all details.
        const { x, y, z } = this.ground.position(HOME);
        const eye = new Vector3(x, y + 30, z);

        while (game.tick < end) {
            for (let i = 0; i < ticksAtOnce; i++) {
                expect(step(game)).toEqual([]);
            }

            people.tell({ ...game }, this.now);

            for (this.next += 100; this.now < this.next;) {
                this.now += this.frame;
                people.update(eye, this.now);
                look(this.seen(), this);
            }
        }

        return this;
    }

    private seen(): Seen[] {
        const all = meshes(this.people);

        return [[MAN, all[0]] as const, [BEAST, all[2]] as const].flatMap(
            ([body, mesh]) => {
                const walkers = this.people['walkers'].filter(
                    ({ carrier }) =>
                        (carrier.kind === DONKEY) === (body === BEAST),
                );
                expect(mesh.count).toBe(walkers.length);

                return walkers.map((who, i) => {
                    const at = new Matrix4();
                    mesh.getMatrixAt(i, at);
                    const pose = poseOf(mesh, i, body);
                    const shape = this.shapes.get(body)!;

                    return {
                        who,
                        carrier: who.carrier,
                        body,
                        at,
                        pose,
                        corner: (corner: number) =>
                            bent(shape, corner, pose, body).applyMatrix4(at),
                    };
                });
            },
        );
    }
}

const EAST = 1;
const BENT = [1, 2, 1, 6, 1];
const SHARP = [1, 1, 3, 1, 1, 3, 1];

/** A road that has its carrier, and goods for its end. */
function busyRoad(film: Film, steps: number[], goods = 6): number[] {
    const nodes = nodesAlong(SIZE, HOME, steps);
    film.give('road', HOME, { steps });
    film.run(1);

    for (let i = 0; i < goods; i++) {
        film.give('send', nodes[steps.length], { kind: i % 3 });
    }

    return nodes;
}

/** The same with a donkey, after both have come. */
function donkeyRoad(film: Film, steps: number[]): number[] {
    const nodes = busyRoad(film, steps, 0);
    film.run(1);
    film.game.roads = withDonkeyRoad(film.game.roads, nodes, true);
    // A change, so the donkey is called.
    film.give('flag', HOME + 20);
    film.run(260);

    for (let i = 0; i < 12; i++) {
        film.give('send', nodes[steps.length], { kind: i % 3 });

        // One of them goes first, so a cut can part them.
        if (i === 0) {
            film.run(50);
        }
    }

    return nodes;
}

/** How far a foot has slid since it came down, for the point that it stands on. */
function slides(film: Film, ticks: number, ticksAtOnce = 1) {
    const soles = new Map(
        [...film.shapes].map(([body, shape]) => [
            body,
            body.legs.map((_, leg) =>
                cornersOf(
                    shape,
                    (part, limb, height) =>
                        part === 7 && limb === leg && height < 0.03,
                ),
            ),
        ]),
    );
    const before = new Map<
        string,
        { points: Vector3[]; slid: number; down: object }
    >();
    const names = new Map<object, number>();
    let most = 0;
    let steps = 0;
    let high = 0;
    let fastest = 0;
    const last = new Map<object, Vector3>();

    film.run(
        ticks,
        (all) => {
            for (const { who, body, corner, pose, at } of all) {
                names.set(who, names.get(who) ?? names.size);
                const middle = new Vector3().setFromMatrixPosition(at);
                fastest = Math.max(
                    fastest,
                    middle.distanceTo(last.get(who) ?? middle),
                );
                last.set(who, middle);
                body.legs.forEach(({ offset }, leg) => {
                    const name = `${names.get(who)} ${leg}`;

                    const part = (pose.phase + offset) % 1;

                    // Lifted, or lifted and set down again since the last frame.
                    const down = who.gait['down'][leg];

                    if (part >= body.duty || down !== before.get(name)?.down) {
                        steps += before.delete(name) ? 1 : 0;
                    }

                    if (part >= body.duty) {
                        return;
                    }

                    const points = soles.get(body)![leg].map(corner);
                    const heights = points.map(({ y }) => y);
                    const lowest = heights.indexOf(Math.min(...heights));
                    const old = before.get(name);
                    const point = points[lowest];
                    const slid =
                        (old?.slid ?? 0) +
                        (old
                            ? Math.hypot(
                                  point.x - old.points[lowest].x,
                                  point.z - old.points[lowest].z,
                              )
                            : 0);
                    before.set(name, { points, slid, down });
                    most = Math.max(most, slid);
                    // Against the land straight below his hip when it came down.
                    const land = new Vector3(
                        pose[`f${leg}x`],
                        pose[`f${leg}y`],
                        pose[`f${leg}z`],
                    ).applyMatrix4(at);
                    high = Math.max(
                        high,
                        Math.abs(point.y - land.y),
                        Math.abs(land.y - film.ground.height(land.x, land.z)),
                    );
                });
            }
        },
        ticksAtOnce,
    );

    return { most, steps, high, fastest };
}

const LEVEL = () => 10;
const hill = (steep: number) => (_: number, column: number) =>
    10 + Math.max(0, column - 61) * steep;

describe('a foot on the ground', () => {
    // Uphill they walk at 5/6 and 5/8 of the speed on level ground.
    it.each([
        ['on level ground', LEVEL, [1, 1, 1, 1, 1], 1],
        ['uphill', hill(4), [1, 1, 1, 1, 1], 1],
        ['up a steep hill', hill(12), [1, 1, 1, 1, 1], 1],
        ['in bends', LEVEL, BENT, 1],
        ['in sharp bends', LEVEL, SHARP, 1],
        ['at 8 times the speed', LEVEL, BENT, 8],
    ])('stays where it is: %s', (_, heightAt, steps, speed) => {
        const film = new Film(heightAt);
        busyRoad(film, steps);
        const { most, steps: count, high } = slides(film, 500 * speed, speed);

        expect(count).toBeGreaterThan(60);
        expect(most).toBeLessThan(0.03);
        expect(high).toBeLessThan(0.03);
    });

    it.each([
        ['straight', [1, 1, 1, 1, 1]],
        ['sharply bent', SHARP],
    ])('of a donkey stays where it is too: %s road', (_, steps) => {
        const film = new Film();
        donkeyRoad(film, steps);
        const { most, steps: count, high } = slides(film, 500);

        expect(count).toBeGreaterThan(200);
        expect(most).toBeLessThan(0.03);
        expect(high).toBeLessThan(0.03);
    });

    it('stays where it is in a pause and after it', () => {
        const film = new Film();
        busyRoad(film, [1, 1, 1, 1, 1]);
        film.run(130);
        const eye = new Vector3(0, 60, 0);
        const spots = () =>
            film.people['walkers'].map(({ gait }) =>
                gait.feet.map((foot) => ({ ...foot })),
            );
        const at = film['now'];

        for (let i = 1; i < 60; i++) {
            film.people.update(eye, at + 1000 + i * FRAME);
        }

        const before = spots();

        for (let i = 60; i < 300; i++) {
            film.people.update(eye, at + 1000 + i * FRAME);
        }

        expect(spots()).toEqual(before);
        film['now'] = film['next'] = at + 6000;
        expect(slides(film, 100).most).toBeLessThan(0.03);
    });

    it('comes down 0.7 m in front of the other one, and further for a tall man', () => {
        const lengths = [0, 1, 2, 3].map((name) => {
            const film = new Film();
            // The node in its middle gives him his size.
            busyRoad(film, Array<number>(5 + name * 2).fill(EAST), 0);
            const spots: number[] = [];
            let size = 0;
            film.run(90, (all) => {
                for (const { at, pose } of all) {
                    if (
                        pose.walk > 0.99 &&
                        pose.phase > 0.02 &&
                        pose.phase < 0.04
                    ) {
                        size = new Vector3().setFromMatrixScale(at).x;
                        spots.push((pose.f0z - pose.f1z) * size);
                    }
                }
            });
            expect(spots.length).toBeGreaterThan(2);

            return { size, length: Math.max(...spots) };
        });

        expect(new Set(lengths.map(({ size }) => size)).size).toBeGreaterThan(
            1,
        );

        for (const { size, length } of lengths) {
            expect(Math.abs(length / size - 0.7)).toBeLessThan(0.07);
        }
    });
});

/** The most that any corner moves out of its way in a frame, in meters. */
function jumps(film: Film, ticks: number) {
    const corners = new Map(
        [...film.shapes].map(([body, shape]) => [
            body,
            // Everywhere on the body, and not every one of them.
            cornersOf(shape, () => true).filter((i) => i % 31 === 0),
        ]),
    );
    // By number, so another figure for someone is seen too.
    let before = new Map<number, { points: Vector3[]; ways: Vector3[] }>();
    let most = 0;
    let fastest = 0;
    let what = '';
    // Quick legs come 6 cm away from a straight line in 16 ms, which is no jump.
    // In 4 ms it is 16 times less, and a jump stays as large as it is.
    film.frame = FRAME / 4;

    film.run(ticks, (all) => {
        const now = new Map<number, { points: Vector3[]; ways: Vector3[] }>();

        for (const { body, corner, at, carrier, pose } of all) {
            const points = [
                new Vector3().setFromMatrixPosition(at),
                ...corners.get(body)!.map(corner),
            ];
            const old = before.get(carrier.id);
            const ways = old
                ? points.map((point, i) => point.clone().sub(old.points[i]))
                : [];
            now.set(carrier.id, { points, ways });
            fastest = Math.max(fastest, (ways[0]?.length() ?? 0) * 4);

            // How far it is from where it would be if it had gone on.
            for (const [i, way] of (old?.ways ?? []).entries()) {
                const jump = way.distanceTo(ways[i]);

                if (jump > most) {
                    most = jump;
                    what = `tick ${film.game.tick}, corner ${i}, ${JSON.stringify(carrier)}, ${JSON.stringify(pose)}`;
                }
            }
        }

        before = now;
    });

    return { most, fastest, what };
}

describe('nobody jumps', () => {
    it('when he takes a load, puts it down, turns or waits', () => {
        const film = new Film();
        busyRoad(film, [1, 1, 1, 1, 1], 4);
        const { most, fastest, what } = jumps(film, 450);

        expect(most, what).toBeLessThan(0.05);
        expect(fastest).toBeLessThan(0.05);
    });

    it('when his donkey takes loads beside him', () => {
        const film = new Film();
        donkeyRoad(film, [1, 1, 1, 1, 1]);
        const { most, fastest, what } = jumps(film, 450);

        expect(most, what).toBeLessThan(0.05);
        expect(fastest).toBeLessThan(0.05);
    });

    describe.each([
        ['a road', busyRoad],
        ['a donkey road', donkeyRoad],
    ])('when %s', (_, build) => {
        it.each([
            ['is removed', 'unroad' as const],
            ['is split', 'flag' as const],
        ])('%s', (__, type) => {
            for (const wait of [3, 17, 45, 71, 104]) {
                const film = new Film();
                const nodes = build(film, [1, 1, 1, 2, 1, 1]);
                film.run(100 + wait);
                film.give(type, nodes[3]);
                const { most, fastest, what } = jumps(film, 60);

                expect(most, what).toBeLessThan(0.05);
                expect(fastest).toBeLessThan(0.05);
            }
        });
    });
});

/**
 * Tells how far anyone has moved since the last time, by his number. A newcomer
 * has moved too when he is not at the door, and another figure for the same person
 * is a jump without end.
 */
function mover(ground: Ground): (people: People) => number {
    const last = new Map<number, { who: object; at: Vector3 }>();
    const { x, y, z } = ground.position(START);
    const door = new Vector3(x, y, z);

    return (people) =>
        Math.max(
            0,
            ...people['walkers'].map((who) => {
                const { id } = who.carrier;
                const at = new Vector3().setFromMatrixPosition(who.at);
                // The engine tells of someone when he has walked for one tick.
                const isHere = at.distanceTo(door) < 0.1;
                const old = last.get(id) ?? { who, at: isHere ? at : door };
                last.set(id, { who, at });

                return who === old.who ? at.distanceTo(old.at) : Infinity;
            }),
        );
}

/** The farthest that anyone moves in a frame when this order is given at each tick. */
function farthestMoves(
    build: typeof busyRoad,
    change: (game: Game, nodes: number[]) => void,
    ticks: number,
): number[] {
    const film = new Film();
    const nodes = build(film, [1, 1, 1, 2, 1, 1]);
    const { game, ground } = film;
    const eye = new Vector3();
    const told: Traffic[] = [];

    for (let i = 0; i < 15; i++) {
        film.run(1);
        told.push({ ...game });
    }

    return Array.from({ length: ticks }, () => {
        expect(step(game)).toEqual([]);
        told.push({ ...game });
        // Someone needs a moment to walk as he does in a longer film.
        const people = new People(ground, false);
        let [now, next, most] = [0, 0, 0];
        const moved = mover(ground);
        const show = (traffic: Traffic, frame: number) => {
            people.tell(traffic, now);

            for (next += 100; now < next;) {
                now += frame;
                people.update(eye, now);
                const far = moved(people);
                most = frame === FRAME ? Math.max(most, far) : 0;
            }
        };
        told.slice(-15).forEach((traffic) => show(traffic, 100));
        const fork = structuredClone(game);
        change(fork, nodes);

        for (let i = 0; i < 5; i++) {
            expect(step(fork)).toEqual([]);
            show({ ...fork }, FRAME);
        }

        // Nobody is missing who was there before and still is.
        const drawn = people['walkers'].map(({ carrier }) => carrier.id);
        const stay = fork.carriers.filter(({ id }) =>
            game.carriers.some((carrier) => carrier.id === id),
        );
        expect(drawn).toEqual(expect.arrayContaining(stay.map(({ id }) => id)));

        return most;
    });
}

describe('at any moment', () => {
    const give =
        (type: Command['type'], ...places: number[]) =>
        (game: Game, nodes: number[]) =>
            places.forEach((i, seq) => {
                const [tick, node] = [game.tick, nodes[i]];
                enqueue(game, { tick, player: 0, seq, type, node });
            });
    const quiet = (film: Film, steps: number[]) => busyRoad(film, steps, 0);
    const long = Array<number>(9).fill(1);
    const helped = (game: Game, nodes: number[]) => {
        game.roads = withDonkeyRoad(game.roads, nodes, true);
    };

    it.each([
        ['a road is removed', busyRoad, give('unroad', 3)],
        ['a donkey road is removed', donkeyRoad, give('unroad', 3)],
        ['a quiet road is split', quiet, give('flag', 3)],
        ['a road is split', busyRoad, give('flag', 3)],
        ['a donkey road is split', donkeyRoad, give('flag', 3)],
        [
            'a road is split twice in a tick',
            (film: Film) => busyRoad(film, long),
            give('flag', 3, 6),
        ],
        [
            'a donkey road is split twice in a tick',
            (film: Film) => donkeyRoad(film, long),
            give('flag', 3, 6),
        ],
        ['a road becomes a donkey road', busyRoad, helped],
    ])(
        'nobody jumps when %s',
        (_, build, change) => {
            const all = farthestMoves(build, change, 330);
            const most = Math.max(...all);

            // Someone in a hurry walks 5.2 cm in a frame.
            expect(most, `after ${all.indexOf(most)} ticks`).toBeLessThan(0.06);
        },
        30_000,
    );

    it('nobody who has gone home is still drawn', () => {
        const film = new Film();
        const nodes = busyRoad(film, [1, 1, 1, 1], 0);
        film.run(100);
        film.give('unroad', nodes[2]);
        film.run(200);

        expect(film.game.carriers).toEqual([]);
        expect(meshes(film.people).map(({ count }) => count)).not.toContain(1);
    });

    it('nobody jumps who was first seen waiting, when his road is split there', () => {
        const film = new Film();
        const nodes = busyRoad(film, [1, 1, 1, 2, 1, 1], 0);
        film.run(1);
        film.game.roads = withDonkeyRoad(film.game.roads, nodes, true);
        film.give('flag', HOME + 20);
        film.run(380);
        // As after the picture was opened again.
        Object.assign(film, { people: new People(film.ground, false) });
        film.run(20);
        const donkey = film.game.carriers.find(({ kind }) => kind === DONKEY)!;
        expect(donkey.from).toBe(donkey.to);
        film.give('flag', donkey.from);
        const moved = mover(film.ground);
        moved(film.people);
        let most = 0;
        film.run(30, (_, { people }) => {
            most = Math.max(most, moved(people));
        });

        expect(most).toBeLessThan(0.06);
    });

    it('nobody gets the body of someone who was sent home', () => {
        const [first, round] = [
            [1, 1, 1, 1],
            [2, 2, 1, 1, 6, 6],
        ];
        let most = 0;

        for (let wait = 40; wait < 60; wait++) {
            const film = new Film();
            const nodes = nodesAlong(SIZE, HOME, first);
            film.give('road', HOME, { steps: first });
            film.run(1);
            film.give('road', HOME, { steps: round });
            film.run(1);
            film.give('road', nodes[4], { steps: first });
            film.run(23 + wait);
            film.give('unroad', nodes[2]);
            const moved = mover(film.ground);
            moved(film.people);
            film.run(4, (_, { people }) => {
                most = Math.max(most, moved(people));
            });
        }

        expect(most).toBeLessThan(0.05);
    });
});

/** A thousand people on roads of two steps, all over the map. */
function crowd() {
    const map = meadow(SIZE, [START]);
    let network = { map, flags: noFlags(SIZE), roads: noRoads(SIZE) };
    const carriers: Traffic['carriers'] = [];

    for (let node = SIZE + 2; carriers.length < 1000; node += 4) {
        network = {
            ...network,
            flags: network.flags.with(node, 0) as typeof network.flags,
        };
        network = withRoad(network, 0, node, [1, 1]);
        carriers.push({
            id: node,
            kind: 0,
            player: 0,
            road: node + 1,
            from: node,
            to: node + 1,
            start: 0,
            ticks: 20,
            load: null,
            goal: node + 2,
        });
    }

    return { ...network, carriers, goods: [] };
}

it('a changed road costs a thousand people at most 10 ms more', () => {
    const { map, ...traffic } = crowd();
    const { flags, roads, carriers } = traffic;
    const own = carriers[500];
    const nodes = [own.from, own.road, own.goal];
    const eye = new Vector3();
    /** The least of five times, because other programs only make it longer. */
    const time = (change: Partial<Traffic>) =>
        Math.min(
            ...Array.from({ length: 5 }, () => {
                const people = new People(new Ground(map), false);

                // Times without a change, so that all code is warm.
                for (let tick = 1; tick < 8; tick++) {
                    people.tell({ ...traffic, tick }, tick * 100);
                    people.update(eye, tick * 100 + 50);
                }

                const next = { ...traffic, carriers: [...carriers], tick: 8 };
                // New lists, so nothing is known about them.
                people.tell({ ...next, ...change }, 800);
                const start = performance.now();
                people.update(eye, 1000);

                return performance.now() - start;
            }),
        );
    const usual = time({});
    const removed = time({
        roads: withoutRoadsAt({ map, flags, roads }, own.road),
        carriers: carriers.with(500, { ...own, road: -1, goal: -1 }),
    });
    const helped = time({ roads: withDonkeyRoad(roads, nodes, true) });

    expect(removed - usual, 'a removed road').toBeLessThan(10);
    expect(helped - usual, 'a donkey road').toBeLessThan(10);
}, 60_000);

describe('the poses', () => {
    const man = settler();
    /** The middle of a hand: left is 0 and right is 1. */
    const hand = (seen: Seen, side: number) => {
        const { position } = man.attributes;
        const all = cornersOf(
            man,
            (part, limb, height) => part === 4 && limb === side && height < 0.9,
        );
        const middle = all
            .reduce(
                (sum, i) =>
                    sum.add(new Vector3().fromBufferAttribute(position, i)),
                new Vector3(),
            )
            .divideScalar(all.length);
        const nearest = all.toSorted(
            (a, b) =>
                new Vector3()
                    .fromBufferAttribute(position, a)
                    .distanceTo(middle) -
                new Vector3()
                    .fromBufferAttribute(position, b)
                    .distanceTo(middle),
        )[0];

        return seen.corner(nearest).applyMatrix4(seen.at.clone().invert());
    };

    it('of someone who carries keep both hands at the load, at any step', () => {
        const film = new Film();
        busyRoad(film, BENT);
        const shapes = goodsShapes();
        const spots: Vector3[][] = [[], []];
        let farthest = 0;
        film.run(500, (all) => {
            for (const seen of all) {
                const { load } = seen.carrier;

                if (!load) {
                    continue;
                }

                expect(seen.pose.hold).toBeCloseTo(1, 5);
                const shape = shapes[load.kind];
                shape.computeBoundingBox();
                const box = shape
                    .boundingBox!.clone()
                    .translate(new Vector3(...HOLD));

                for (const side of [0, 1]) {
                    const at = hand(seen, side);
                    spots[side].push(at);
                    farthest = Math.max(farthest, box.distanceToPoint(at));
                }
            }
        });

        for (const all of spots) {
            expect(all.length).toBeGreaterThan(500);
            // The load does not move against his body, so his hands may not.
            expect(
                Math.max(...all.map((at) => at.distanceTo(all[0]))),
            ).toBeLessThan(0.001);
        }

        expect(farthest).toBeLessThan(0.05);
    });

    it('of someone with empty hands swing each arm against the leg on its side', () => {
        const film = new Film();
        busyRoad(film, Array<number>(9).fill(EAST), 0);
        let against = 0;
        const swing: number[] = [];
        film.run(100, (all) => {
            for (const seen of all.filter(({ pose }) => pose.walk > 0.99)) {
                const [left, right] = [0, 1].map((side) => hand(seen, side).z);
                const legs = seen.pose.f0z - seen.pose.f1z;
                swing.push(left);
                against += (left - right) * legs;
            }
        });

        expect(swing.length).toBeGreaterThan(200);
        expect(against).toBeLessThan(0);
        expect(Math.max(...swing) - Math.min(...swing)).toBeGreaterThan(0.3);
    });

    /** Two carriers who wait on their roads, watched for a while. */
    const waiting = (calm: boolean) => {
        const film = new Film(LEVEL, { calm });
        busyRoad(film, [1, 1, 1, 1], 0);
        busyRoad(film, [4, 4, 4, 4], 0);
        film.run(100);
        const poses = new Map<object, Pose[]>();
        film.run(400, (all) => {
            for (const { who, pose } of all) {
                poses.set(who, [...(poses.get(who) ?? []), pose]);
            }
        });

        return [...poses.values()];
    };

    it('of those who wait shift and look around, each at his own time', () => {
        const [one, other] = waiting(false);
        const range = (all: Pose[], name: string) =>
            Math.max(...all.map((pose) => pose[name])) -
            Math.min(...all.map((pose) => pose[name]));

        for (const all of [one, other]) {
            expect(range(all, 'sway')).toBeGreaterThan(0.03);
            expect(range(all, 'look')).toBeGreaterThan(0.3);
            expect(range(all, 'phase')).toBe(0);
            expect(range(all, 'f0x')).toBeLessThan(0.001);
        }

        const together = one.filter(
            ({ sway }, i) => Math.abs(sway - other[i].sway) < 0.005,
        );
        expect(together.length / one.length).toBeLessThan(0.5);
    });

    it('stand still with reduced motion, but people still walk', () => {
        for (const all of waiting(true)) {
            expect(new Set(all.map((pose) => JSON.stringify(pose))).size).toBe(
                1,
            );
        }

        const film = new Film(LEVEL, { calm: true });
        busyRoad(film, [1, 1, 1, 1, 1]);
        const { most, steps } = slides(film, 300);
        expect(steps).toBeGreaterThan(40);
        expect(most).toBeLessThan(0.03);
    });
});

describe('on a donkey road', () => {
    it('both turn 0.6 m before the pole of its flag', () => {
        const film = new Film();
        const [flag] = donkeyRoad(film, [1, 1, 1, 1, 1]);
        const { x } = film.ground.position(flag);
        const nearest = new Map<Body, number>();
        film.run(500, (all) => {
            for (const { body, at } of all) {
                const far = new Vector3().setFromMatrixPosition(at).x - x;
                nearest.set(body, Math.min(far, nearest.get(body) ?? Infinity));
            }
        });

        expect(nearest.get(MAN)).toBeCloseTo(0.6, 2);
        expect(nearest.get(BEAST)).toBeCloseTo(0.6, 2);
    });

    it.each([
        ['is removed', 'unroad' as const],
        ['is split', 'flag' as const],
    ])('they walk over in 20 ticks when it %s', (_, type) => {
        let farthest = 0;

        // Not everyone is moved by a new flag.
        for (const wait of [60, 100, 140, 180, 220]) {
            const film = new Film();
            const nodes = donkeyRoad(film, [1, 1, 1, 1, 1, 1, 1, 1]);
            film.run(wait);
            film.give(type, nodes[4]);
            const left: number[] = [];
            film.run(30, (_all, { people }) => {
                const tick = people['shownTick'];
                const far = people['walkers'].map(({ aside, asideSince }) =>
                    tick < asideSince + 20 ? Math.hypot(aside.x, aside.z) : 0,
                );
                left.push(Math.max(0, ...far));
            });
            const far = left.filter((meters) => meters > 0);

            if (far.length > 0) {
                farthest = Math.max(farthest, ...far);
                expect(Math.abs((far.length * FRAME) / 100 - 20)).toBeLessThan(
                    0.5,
                );
                expect(left.at(-1)).toBe(0);
            }
        }

        // From the side of the road to its middle.
        expect(farthest).toBeGreaterThan(0.5);
    });
});

describe('a leg', () => {
    const SLOPES: [string, (row: number, column: number) => number][] = [
        ['level', LEVEL],
        ['a gentle hill', hill(4)],
        ['a hill', hill(8)],
        ['the steepest hill', hill(16)],
        ['ridges', (_, column) => (column < 64 ? 10 : 10 + (column % 2) * 16)],
        [
            'steps',
            (_, column) => (column < 64 ? 10 : 10 + ((column - 62) >> 1) * 16),
        ],
        [
            'waves',
            (_, column) => 10 + (Math.max(0, column - 60) % 4 > 1 ? 16 : 0),
        ],
        [
            'rough land',
            (row, column) =>
                column < 64 ? 10 : 10 + ((row * 31 + column * 17) % 17),
        ],
        ['across a hill', (row) => 10 + Math.max(0, row - 61) * 8],
    ];

    it.each(SLOPES)(
        'reaches its foot, and that of a donkey is at most 15 percent longer: %s',
        (_, heightAt) => {
            const film = new Film(heightAt);
            donkeyRoad(film, [1, 1, 2, 1, 1]);
            let [longest, apart, wrong, uneven] = [0, 0, 0, 0];
            film.run(400, (all) => {
                for (const { body, pose } of all) {
                    body.legs.forEach(({ bend }, leg) => {
                        const find = (...one: Parameters<typeof joint>) =>
                            joint(...one);
                        const hip = find(body, pose, leg, 'thigh', 'hip');
                        const knee = find(body, pose, leg, 'thigh', 'knee');
                        const shin = find(body, pose, leg, 'shin', 'knee');
                        const ankle = find(body, pose, leg, 'shin', 'ankle');
                        const foot = find(body, pose, leg, 'foot', 'ankle');
                        // To the side it is longer for a moment when it turns.
                        const thighs = Math.hypot(
                            hip.y - knee.y,
                            hip.z - knee.z,
                        );
                        const shins = Math.hypot(
                            shin.y - ankle.y,
                            shin.z - ankle.z,
                        );
                        uneven = Math.max(
                            uneven,
                            shins / (body.knee - body.ankle) -
                                thighs / (body.hip - body.knee),
                        );
                        apart = Math.max(
                            apart,
                            // Along the leg, not to the side.
                            Math.hypot(knee.y - shin.y, knee.z - shin.z),
                            Math.hypot(ankle.y - foot.y, ankle.z - foot.z),
                        );
                        // Where the knee would be on a straight leg.
                        const part = (hip.y - knee.y) / (hip.y - ankle.y);
                        const straight = hip.z + (ankle.z - hip.z) * part;
                        wrong = Math.max(wrong, (straight - knee.z) * bend);

                        if (body === BEAST) {
                            longest = Math.max(
                                longest,
                                (thighs + shins) / (body.hip - body.ankle),
                            );
                        }
                    });
                }
            });

            expect(uneven).toBeLessThan(0.02);
            expect(apart).toBeLessThan(0.001);
            expect(wrong).toBeLessThan(0.001);
            expect(longest).toBeLessThan(1.15);
        },
        30_000,
    );
});

describe('a donkey', () => {
    it('sets one foot down after the other: behind, and then in front on that side', () => {
        const film = new Film();
        donkeyRoad(film, Array<number>(9).fill(EAST));
        const steps: { leg: number; phase: number; isFull: boolean }[] = [];
        let before: Pose | undefined;
        film.run(200, (all) => {
            const { pose } = all.find(({ body }) => body === BEAST)!;
            const [now, old] = [pose, before ?? pose].map(({ phase }) =>
                BEAST.legs.map(({ offset }) => (phase + offset) % 1),
            );
            const landed = now.flatMap((one, leg) =>
                one < old[leg] ? [leg] : [],
            );
            expect(landed.length).toBeLessThan(2);
            landed.forEach((leg) =>
                steps.push({
                    leg,
                    phase: pose.phase,
                    isFull: pose.walk > 0.99,
                }),
            );
            before = pose;
        });
        let count = 0;

        for (const [i, { leg, phase, isFull }] of steps.slice(1).entries()) {
            const last = steps[i];

            if (isFull && last.isFull) {
                const [a, b] = [last.leg, leg].map((one) => BEAST.legs[one]);
                count++;
                expect(b.z > 0).toBe(a.z < 0);
                expect(b.x === a.x).toBe(b.z > 0);
                // One round of all legs has four steps of the same length.
                expect((phase - last.phase + 1) % 1).toBeCloseTo(0.25, 1);
            }
        }

        expect(count).toBeGreaterThan(20);
    });

    it('tilts with the land below its feet, and its load with it', () => {
        // Up and down 1.6 m in every 4 m to the east.
        const film = new Film((_, column) =>
            column < 64 ? 10 : 10 + (column % 2) * 16,
        );
        donkeyRoad(film, Array<number>(7).fill(EAST));
        const up = new Vector3();
        const tilts: number[] = [];
        let [steepest, deepest] = [0, 0];
        const { people } = film;
        film.run(400, (all) => {
            const seen = all.find(({ body }) => body === BEAST)!;
            const { x } = new Vector3().setFromMatrixPosition(seen.at);
            const isAlone = all.every(
                ({ body, carrier }) => body === BEAST || !carrier.load,
            );

            if (x > film.ground.position(HOME + 2).x + 1) {
                up.setFromMatrixColumn(seen.at, 1);
                const [hind, fore] = [-0.42, 0.33].map((z) => {
                    const flat = new Matrix4()
                        .makeRotationY(seen.who.turn)
                        .setPosition(
                            new Vector3().setFromMatrixPosition(seen.at),
                        );
                    const spot = new Vector3(0, 0, z).applyMatrix4(flat);

                    return spot.setY(film.ground.height(spot.x, spot.z));
                });
                const back = fore.sub(hind).normalize();
                steepest = Math.max(steepest, back.y);
                expect(up.dot(back)).toBeCloseTo(0, 4);

                if (seen.carrier.load && isAlone) {
                    const mesh = meshes(people)[4 + seen.carrier.load.kind];
                    const load = new Matrix4();
                    mesh.getMatrixAt(mesh.count - 1, load);
                    tilts.push(
                        new Vector3()
                            .setFromMatrixColumn(load, 1)
                            .distanceTo(up),
                    );
                    // It lies on the saddle, however far the donkey bends its legs.
                    const { y } = new Vector3()
                        .setFromMatrixPosition(load)
                        .applyMatrix4(seen.at.clone().invert());
                    const [, saddle] = benders.get(BEAST)!({
                        ...seen.pose,
                        x: 0,
                        y: 1.22,
                        z: 0,
                        nx: 0,
                        ny: 1,
                        nz: 0,
                        part: 0,
                        limb: 0,
                    });
                    expect(y).toBeCloseTo(saddle, 3);
                    deepest = Math.max(deepest, 1.22 - y);
                }
            }
        });

        expect(steepest).toBeGreaterThan(0.28);
        expect(deepest).toBeGreaterThan(0.01);
        expect(tilts.length).toBeGreaterThan(50);
        expect(Math.max(...tilts)).toBeLessThan(0.001);
    });
});

describe('the graphics card', () => {
    it.each([
        ['a man', MAN],
        ['a donkey', BEAST],
    ])('bends %s and the shadow by the same lines', (_, body) => {
        const { material, shadow } = poseMaterials(body);
        const texts = [
            [material, ShaderLib.standard] as const,
            [shadow, ShaderLib.depth] as const,
        ].map(([one, { vertexShader }]) => {
            const shader = { vertexShader };
            one.onBeforeCompile(
                shader as WebGLProgramParametersWithUniforms,
                undefined!,
            );

            return shader.vertexShader;
        });

        for (const text of texts) {
            expect(text).toContain(poseLines(body));
            // What the tests read from the same places.
            expect(text).toContain(
                'phase = aGait.x, walk = aGait.y, hold = aGait.z, sway = aIdle.x, look = aIdle.y, sink = aIdle.z;',
            );
            const main = text.slice(text.indexOf('void main'));
            const [call, bent] = /\bpose\((\w+), \w+\);/.exec(main)!;
            const [before, after] = main.split(call);
            expect(before).toMatch(new RegExp(`\\b${bent} = position\\b`));
            // It is what three.js puts on the screen.
            expect(
                bent === 'transformed' ||
                    after.includes(`vec3 transformed = ${bent};`),
            ).toBe(true);
            expect(after).toContain('#include <project_vertex>');
            expect(after).not.toContain('transformed = position');
        }
    });
});

it('after a long pause those who wait go on from where they were', () => {
    const film = new Film();
    busyRoad(film, [1, 1, 1, 1], 0);
    film.run(100);
    const poses: Pose[] = [];
    const eye = new Vector3().copy(film.ground.position(HOME));
    const [mesh] = meshes(film.people);
    const look = () => poses.push(poseOf(mesh, 0, MAN));

    for (const pause of [3000, 5000, 8000, 13_000]) {
        look();
        film['now'] += pause;
        film['next'] = film['now'];
        film.people.tell(
            { ...film.game, tick: film.game.tick + 1 },
            film['now'],
        );
        film.people.update(eye, film['now'] + 16);
        look();
        film.run(20);
    }

    for (let i = 0; i < poses.length; i += 2) {
        // A tenth of a second, and not three seconds or more.
        expect(Math.abs(poses[i].look - poses[i + 1].look)).toBeLessThan(0.05);
        expect(Math.abs(poses[i].sway - poses[i + 1].sway)).toBeLessThan(0.004);
    }
});

describe('from far away', () => {
    const film = new Film();
    donkeyRoad(film, [1, 1, 1, 1]);
    film.run(60);
    const { people } = film;

    /** What is drawn, and what throws a shadow, from so many meters. */
    const drawn = (who: number, meters: number) => {
        const at = new Vector3().setFromMatrixPosition(
            people['walkers'][who].at,
        );
        people.update(at.add(new Vector3(0, meters, 0)), film['now']);
        const isDonkey = people['walkers'][who].carrier.kind === DONKEY;
        const figures = meshes(people).slice(
            isDonkey ? 2 : 0,
            isDonkey ? 4 : 2,
        );
        const counts = figures.map(({ count }) => count);
        const shaded = figures.map((mesh) => {
            const run = (hook: 'onBeforeShadow' | 'onAfterShadow') =>
                (mesh[hook] as () => void)();
            run('onBeforeShadow');
            const { count } = mesh;
            run('onAfterShadow');

            return count;
        });
        expect(figures.map(({ count }) => count)).toEqual(counts);

        return { counts, shaded };
    };

    // The time stands still, so this also holds in a pause.
    it.each([0, 1])(
        'fewer details from 60 m and no shadow from 150 m: %s',
        (who) => {
            expect(drawn(who, 59)).toEqual({ counts: [1, 0], shaded: [1, 0] });
            expect(drawn(who, 61)).toEqual({ counts: [0, 1], shaded: [0, 1] });
            expect(drawn(who, 149)).toEqual({ counts: [0, 1], shaded: [0, 1] });
            expect(drawn(who, 151)).toEqual({ counts: [0, 1], shaded: [0, 0] });
        },
    );

    it.each([
        ['a man', settler(), settler(true)],
        ['a donkey', donkey(), donkey(true)],
    ])(
        '%s has the same size and color with a third of the triangles',
        (_, near, far) => {
            const look = (shape: BufferGeometry) => {
                const { position, color } = shape.attributes;
                const point = (i: number) =>
                    new Vector3().fromBufferAttribute(position, i);
                const mean = new Vector3();
                let area = 0;

                for (let i = 0; i < position.count; i += 3) {
                    const size = point(i + 1)
                        .sub(point(i))
                        .cross(point(i + 2).sub(point(i)))
                        .length();
                    area += size;
                    mean.addScaledVector(
                        new Vector3().fromBufferAttribute(color, i),
                        size,
                    );
                }

                shape.computeBoundingBox();

                return {
                    box: shape.boundingBox!,
                    mean: mean.divideScalar(area),
                };
            };
            const [a, b] = [look(near), look(far)];

            expect(far.attributes.position.count).toBeLessThan(
                near.attributes.position.count / 3,
            );
            expect(a.box.min.distanceTo(b.box.min)).toBeLessThan(0.04);
            expect(a.box.max.distanceTo(b.box.max)).toBeLessThan(0.04);
            expect(a.mean.distanceTo(b.mean) / a.mean.length()).toBeLessThan(
                0.05,
            );
        },
    );
});

it('frees its materials, and its old numbers when more people come', () => {
    const film = new Film();
    const parts = meshes(film.people)
        .slice(0, 4)
        .flatMap(({ material, customDepthMaterial }) => [
            material as Material,
            customDepthMaterial!,
        ]);
    const kept = new Set(parts);
    kept.forEach((part) =>
        part.addEventListener('dispose', () => kept.delete(part)),
    );
    let freed = 0;
    meshes(film.people)[1].geometry.addEventListener('dispose', () => freed++);

    busyRoad(film, [1, 1], 0);
    film.run(5);
    const { game, people } = film;
    // More than the 16 that fit at first.
    const carriers = Array.from({ length: 17 }, (_, id) => ({
        ...game.carriers[0],
        id,
    }));
    people.tell({ ...game, carriers }, film['now']);
    people.update(new Vector3(), film['now'] + 1000);
    expect(meshes(people)[1].count + meshes(people)[0].count).toBe(17);
    expect(freed).toBe(1);
    expect(kept.size).toBe(4);
    film.people.dispose();
    expect(freed).toBe(2);
    expect(kept.size).toBe(0);
});
