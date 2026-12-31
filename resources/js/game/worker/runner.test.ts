import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { changeStock, createGame, enqueue, hash, step } from '../sim/engine';
import { KINDS, startingStock } from '../sim/goods';
import { flagOf } from '../sim/headquarters';
import { TERRAIN } from '../sim/map';
import { REPLAY, REPLAY_HASH } from '../sim/replay';
import { isDonkeyRoad } from '../sim/roads';
import { testValley } from '../sim/test-valley';
import { Runner, TICKS_PER_REPORT } from './runner';
import type { Reply, Turn } from './runner';

let time: number;
/** How much time passes each time the runner looks at the clock. */
let msPerLook: number;
let replies: Reply[];
let runner: Runner;

beforeEach(() => {
    time = 1000;
    msPerLook = 0;
    replies = [];
    runner = new Runner(
        () => (time += msPerLook),
        // The runner may keep changing what it sent, as postMessage copies it.
        (reply) => replies.push(structuredClone(reply)),
    );
});

function start(paused = false): void {
    runner.receive({
        type: 'start',
        seed: REPLAY.seed,
        size: REPLAY.size,
        paused,
    });
}

function sent<T extends Reply['type']>(type: T): Extract<Reply, { type: T }>[] {
    return replies.filter(
        (reply): reply is Extract<Reply, { type: T }> => reply.type === type,
    );
}

/** Does what the worker does: runs, then waits as long as it is told. */
function letPass(ms: number): void {
    const end = time + ms;

    for (;;) {
        const wait = runner.run();

        if (wait === null || time + wait > end) {
            time = Math.max(time, end);

            return;
        }

        time += wait;
    }
}

function tick(): number {
    runner.receive({ type: 'hash' });

    return sent('hash').at(-1)!.tick;
}

describe('start', () => {
    it('sends the map once and then a first snapshot', () => {
        start(true);
        letPass(1000);

        expect(sent('ready').map(({ map }) => map.size)).toEqual([REPLAY.size]);
        expect(sent('snapshot').map((snapshot) => snapshot.tick)).toEqual([0]);
    });

    it('opens the map it is asked for', () => {
        start(true);
        runner.receive({ type: 'start', seed: 1, size: 128, map: 'grounds' });

        expect(
            sent('ready').map(({ map }) => map.terrain.includes(TERRAIN.lava)),
        ).toEqual([false, true]);
    });

    it('must come before anything else', () => {
        expect(runner.run()).toBeNull();
        expect(() => runner.receive({ type: 'hash' })).toThrow('not started');
    });
});

describe('speed', () => {
    it('stands still while paused and needs no more turns', () => {
        start(true);
        letPass(5000);

        expect(tick()).toBe(0);
        expect(runner.run()).toBeNull();
    });

    it('runs 10 ticks per second at normal speed', () => {
        start();
        letPass(3000);

        expect(tick()).toBe(30);
    });

    it('catches up 5 ticks after a stall and drops the rest', () => {
        start();
        letPass(1000);
        time += 60_000;
        runner.run();
        runner.run();

        expect(tick()).toBe(15);

        letPass(1000);

        expect(tick()).toBe(25);
    });

    it('catches up fully after a short stall', () => {
        start();
        time += 350;
        letPass(650);

        expect(tick()).toBe(10);
    });

    it('stops after 8 ms at top speed, so a pause gets in', () => {
        start(true);
        runner.receive({ type: 'speed', speed: 'top' });
        msPerLook = 1;
        const before = time;

        expect(runner.run()).toBe(0);
        expect(time - before).toBeGreaterThanOrEqual(8);
        expect(time - before).toBeLessThan(15);

        const reached = tick();
        expect(reached).toBeGreaterThan(0);

        runner.receive({ type: 'speed', speed: 0 });
        letPass(1000);

        expect(tick()).toBe(reached);
    });

    it('sends the last state after a pause', () => {
        start();
        runner.receive({ type: 'speed', speed: 'top' });
        msPerLook = 1;
        runner.run();
        runner.run();
        runner.receive({ type: 'speed', speed: 0 });
        letPass(100);

        expect(sent('snapshot').at(-1)!.tick).toBe(tick());
    });
});

describe('snapshots', () => {
    it('sends at most 20 per second at top speed', () => {
        start();
        runner.receive({ type: 'speed', speed: 'top' });
        msPerLook = 0.5;
        letPass(2000);

        const { length } = sent('snapshot');
        expect(length).toBeGreaterThan(30);
        expect(length).toBeLessThanOrEqual(41);
    });

    it('holds tick, wind and marks but not the map', () => {
        start();
        letPass(200);

        expect(sent('snapshot')[0].stocks).toEqual([
            startingStock(),
            startingStock(),
        ]);
        expect(Object.keys(sent('snapshot')[1]).sort()).toEqual([
            'marks',
            'tick',
            'type',
            'wind',
        ]);
    });

    it('holds the flags at first, and then only when they have changed', () => {
        const flag = { player: 1, type: 'flag', node: 6169 } as const;
        start();
        letPass(500);
        runner.receive({ type: 'command', command: { ...flag, seq: 0 } });
        letPass(500);
        // Refused, so the flags stay as they are.
        runner.receive({ type: 'command', command: { ...flag, seq: 1 } });
        letPass(500);

        const withFlags = sent('snapshot').filter(({ flags }) => flags);
        expect(withFlags.map(({ flags }) => flags![6169])).toEqual([-1, 1]);
        expect(withFlags.map((snapshot) => snapshot.tick)).toEqual([0, 6]);
        expect(sent('snapshot')).toHaveLength(16);
    });

    it('holds the roads at first, and then only when they have changed', () => {
        const at = { player: 1, node: 6169 };
        start();
        letPass(500);
        runner.receive({
            type: 'command',
            command: { ...at, type: 'flag', seq: 0 },
        });
        letPass(500);
        runner.receive({
            type: 'command',
            command: { ...at, type: 'road', steps: [1, 1, 1], seq: 1 },
        });
        letPass(500);

        const withRoads = sent('snapshot').filter(({ roads }) => roads);
        expect(withRoads.map(({ roads }) => roads![6170])).toEqual([0, 0b1001]);
        expect(withRoads.map((snapshot) => snapshot.tick)).toEqual([0, 11]);
        // The flag at its end comes with it.
        expect(withRoads[1].flags![6172]).toBe(1);
    });

    it('holds the stock at first, and then only when it has changed', () => {
        start();
        letPass(500);
        expect(changeStock(runner['game']!, 1, 'helper', -1)).toBe(true);
        letPass(500);
        // Refused, so nothing is sent.
        expect(changeStock(runner['game']!, 1, 'helper', -99)).toBe(false);
        letPass(500);

        const helper = KINDS.indexOf('helper');
        const withStock = sent('snapshot').filter(({ stocks }) => stocks);
        expect(
            withStock.map(({ stocks }) => stocks!.map((all) => all[helper])),
        ).toEqual([
            [52, 52],
            [52, 51],
        ]);
        expect(withStock.map((snapshot) => snapshot.tick)).toEqual([0, 6]);
    });

    it('holds carriers, goods and deliveries only when they have changed', () => {
        const flag = flagOf(128, testValley(128).starts[0]);
        start();
        letPass(200);
        const commands = [
            { type: 'road', node: flag, steps: [3, 3, 2], seq: 0 },
            { type: 'send', node: flag + 3 * 128, kind: 1, seq: 1 },
        ] as const;

        for (const command of commands) {
            runner.receive({
                type: 'command',
                command: {
                    ...command,
                    player: 0,
                    steps: 'steps' in command ? [...command.steps] : undefined,
                },
            });
        }

        letPass(30_000);

        const all = sent('snapshot');
        const ticksWith = (name: 'carriers' | 'goods' | 'delivered') =>
            all.filter((one) => one[name]).map(({ tick }) => tick);

        // At first, when the helper leaves, at each node and when he stands.
        const [first, leaves, ...steps] = ticksWith('carriers');
        expect([first, leaves]).toEqual([0, 3]);
        expect(steps).toHaveLength(5);
        // The board is put out and taken.
        expect(ticksWith('goods')).toEqual([0, 3, steps[0]]);
        expect(ticksWith('delivered')).toEqual([0, steps[3]]);
        expect(all.at(-1)!.tick).toBeGreaterThan(300);

        const { carriers } = all.find(({ tick }) => tick === steps[0])!;
        expect(carriers).toMatchObject([
            { player: 0, from: flag, load: { kind: 1 } },
        ]);
    });

    it('tells which roads and which walkers are donkeys, only when that changes', () => {
        const flag = flagOf(128, testValley(128).starts[0]);
        const middle = flag + 128;
        start();
        runner.receive({
            type: 'command',
            command: {
                player: 0,
                type: 'road',
                node: flag,
                steps: [3, 3, 2],
                seq: 0,
            },
        });

        for (let seq = 1; seq <= 40; seq++) {
            runner.receive({
                type: 'command',
                command: {
                    player: 0,
                    type: 'send',
                    node: flag + 3 * 128,
                    kind: 1,
                    seq,
                },
            });
        }

        letPass(90_000);

        const roads = sent('snapshot').filter((one) => one.roads);
        const donkeysIn = (one: (typeof roads)[number]) =>
            one.carriers?.filter(({ kind }) => KINDS[kind] === 'donkey');
        expect(
            roads.map((one) =>
                [flag, middle].map((node) => isDonkeyRoad(one.roads!, node)),
            ),
        ).toEqual([
            [false, false],
            [false, false],
            [false, true],
        ]);
        // Its carrier steps onto it in tick 20, the first of 600 that count.
        expect(roads.map(({ tick }) => tick)).toEqual([0, 1, 619]);
        expect(roads.map(donkeysIn)).toMatchObject([
            [],
            [],
            [{ player: 0, road: expect.any(Number) }],
        ]);
    });

    it('holds the flags again after a new start', () => {
        start(true);
        letPass(100);
        start(true);
        letPass(100);

        expect(sent('snapshot').map(({ flags }) => flags?.length)).toEqual([
            REPLAY.size ** 2,
            REPLAY.size ** 2,
        ]);
    });
});

describe('commands', () => {
    const click = { player: 0, type: 'mark', node: 77 } as const;

    it('gives a late click the next tick and reports it', () => {
        start();
        runner.receive({ type: 'speed', speed: 'top' });
        msPerLook = 1;
        runner.run();
        const next = tick();
        runner.receive({ type: 'command', command: { ...click, seq: 0 } });

        expect(sent('accepted')).toEqual([
            { type: 'accepted', command: { ...click, seq: 0, tick: next } },
        ]);

        letPass(200);

        expect(sent('snapshot').at(-1)!.marks[0]).toBe(77);
    });

    it('refuses a command for a tick that has passed', () => {
        start();
        letPass(500);
        runner.receive({
            type: 'command',
            command: { ...click, seq: 0, tick: 2 },
        });

        expect(sent('refused')).toEqual([
            { type: 'refused', reason: 'tick has passed' },
        ]);
        expect(sent('accepted')).toEqual([]);
    });
});

describe('events', () => {
    const flag = { type: 'flag', node: 6169 } as const;
    const refusals = [
        { type: 'event', player: 1, seq: 4, reason: 'flag is already here' },
        { type: 'event', player: 2, seq: 3, reason: 'flag is already here' },
    ];

    it.each(['at normal speed', 'at top speed', 'on the way to a tick'])(
        'tell which commands the rules refused, %s',
        (how) => {
            start(true);

            for (const [player, seq] of [
                [2, 3],
                [1, 4],
                [0, 5],
            ]) {
                runner.receive({
                    type: 'command',
                    command: { ...flag, player, seq },
                });
            }

            letPass(500);
            expect(sent('accepted')).toHaveLength(3);
            expect(sent('event')).toEqual([]);

            if (how === 'on the way to a tick') {
                runner.receive({ type: 'runTo', tick: 5 });
            } else {
                runner.receive({
                    type: 'speed',
                    speed: how === 'at top speed' ? 'top' : 1,
                });
            }

            msPerLook = 0.5;
            letPass(500);
            expect(sent('event')).toEqual(refusals);
        },
    );
});

describe('runTo', () => {
    it('plays the replay to exactly its last tick', () => {
        start(true);

        for (const command of REPLAY.commands) {
            runner.receive({ type: 'command', command });
        }

        runner.receive({ type: 'runTo', tick: REPLAY.ticks });
        msPerLook = 0.01;
        letPass(10_000);

        expect(sent('hash')).toEqual([
            { type: 'hash', tick: REPLAY.ticks, hash: REPLAY_HASH },
        ]);
        expect(sent('snapshot').at(-1)!.tick).toBe(REPLAY.ticks);
        expect(tick()).toBe(REPLAY.ticks);
    });

    it('answers at once when it is already there', () => {
        start(true);
        runner.receive({ type: 'runTo', tick: 0 });
        letPass(100);

        expect(sent('hash').map((reply) => reply.tick)).toEqual([0]);
    });

    it('leaves a running engine paused', () => {
        start();
        runner.receive({ type: 'runTo', tick: 3 });
        letPass(1000);

        expect(tick()).toBe(3);
        expect(runner.run()).toBeNull();
    });

    it('can be paused on the way', () => {
        start(true);
        runner.receive({ type: 'runTo', tick: 1_000_000 });
        msPerLook = 1;
        runner.run();
        runner.receive({ type: 'speed', speed: 0 });
        letPass(1000);

        expect(tick()).toBeLessThan(1_000_000);
        expect(runner.run()).toBeNull();
    });

    it('refuses a tick it can never reach', () => {
        start();
        letPass(500);

        for (const goal of [4, 5.5, NaN, Infinity]) {
            runner.receive({ type: 'runTo', tick: goal });
        }

        expect(sent('refused').map(({ reason }) => reason)).toEqual([
            'tick has passed',
            'tick is not valid',
            'tick is not valid',
            'tick is not valid',
        ]);
        letPass(500);
        expect(tick()).toBe(10);
    });
});

describe('turns', () => {
    /** The commands of the replay, in turns of 2 ticks. */
    const turns = Array.from({ length: 650 }, (_, i): Turn => ({
        number: i + 1,
        commands: REPLAY.commands.filter(
            ({ tick }) => Math.floor(tick / 2) === i,
        ),
    }));
    // Both turns around the first hash have something to do.
    turns[299].commands.push({ player: 0, seq: 90, type: 'mark', node: 299 });
    turns[300].commands.push({ player: 1, seq: 91, type: 'mark', node: 300 });

    const join = () =>
        runner.receive({
            type: 'start',
            seed: REPLAY.seed,
            size: REPLAY.size,
            inTurns: true,
        });
    const hear = (...numbers: number[]) =>
        runner.receive({
            type: 'turns',
            turns: numbers.map((number) => turns[number - 1]),
        });
    const count = (from: number, to: number) =>
        Array.from({ length: to - from + 1 }, (_, i) => from + i);

    /** The same game in the bare engine, with the hash after each 600 ticks. */
    function expected(): { type: 'hash'; tick: number; hash: number }[] {
        const game = createGame(REPLAY.seed, testValley(REPLAY.size));
        const hashes = [];

        for (const { commands } of turns) {
            for (const command of commands) {
                enqueue(game, { ...command, tick: game.tick });
            }

            step(game);
            step(game);

            if (game.tick % TICKS_PER_REPORT === 0) {
                hashes.push({
                    type: 'hash' as const,
                    tick: game.tick,
                    hash: hash(game),
                });
            }
        }

        return hashes;
    }

    it('run 2 ticks each, and nothing runs without one', () => {
        join();
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(0);

        hear(1);
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(2);

        // The one between is missing.
        hear(3);
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(2);

        hear(2);
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(6);
    });

    it('run at normal speed when they come in time, also when they come twice', () => {
        join();

        for (const number of count(1, 50)) {
            hear(number);

            // In the middle of the turn too.
            for (let i = 0; i < 4; i++) {
                letPass(50);
                hear(number);
            }
        }

        const at = sent('snapshot').map(({ tick }) => tick);
        expect(at.at(-1)).toBeGreaterThanOrEqual(98);
        // Never two in one go.
        expect(at).toEqual(at.map((_, i) => i));
    });

    it('catch up when they are far behind, and then go on at normal speed', () => {
        join();
        msPerLook = 0.5;
        hear(...count(1, 500));
        letPass(3000);
        const reached = sent('snapshot').at(-1)!.tick;
        expect(reached).toBeGreaterThanOrEqual(998);

        for (const number of count(501, 510)) {
            hear(number);
            letPass(200);
        }

        const { tick } = sent('snapshot').at(-1)!;
        expect(tick).toBeGreaterThanOrEqual(1014);
        expect(tick).toBeLessThanOrEqual(1020);
    });

    it('stop at a missing one while they catch up', () => {
        join();
        hear(...count(1, 10), ...count(12, 20));
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(20);

        hear(11);
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(40);
    });

    it('give the same hashes one by one, at once, early, twice and out of order', () => {
        const ways: Record<string, () => void> = {
            'one by one': () =>
                count(1, 650).forEach((number) => {
                    hear(number);
                    letPass(200);
                }),
            'at once': () => hear(...count(1, 650)),
            'early and twice': () => {
                hear(...count(1, 299));
                letPass(5000);
                hear(301, 301, 302, 299);
                letPass(5000);
                hear(300, 1, 301);
                letPass(5000);
                hear(...count(290, 650), ...count(1, 650));
            },
            'out of order': () => {
                for (let last = 650; last > 0; last -= 50) {
                    hear(...count(last - 49, last).reverse());
                    letPass(100);
                }
            },
        };
        const wanted = expected();
        expect(wanted.map(({ tick }) => tick)).toEqual([600, 1200]);

        for (const [way, play] of Object.entries(ways)) {
            replies = [];
            join();
            play();
            letPass(200_000);

            expect(sent('hash'), way).toEqual(wanted);
            expect(sent('refused'), way).toEqual([]);
        }
    });

    it('take the hash before the next turn is known to the engine', () => {
        const wanted = expected()[0];
        join();
        hear(...count(1, 300));
        letPass(100_000);
        expect(sent('hash')).toEqual([wanted]);

        // Asked for by hand, while the next turn waits outside.
        hear(302);
        runner.receive({ type: 'hash' });
        expect(sent('hash')).toEqual([wanted, wanted]);
    });

    it('are forgotten at a new start', () => {
        join();
        hear(...count(1, 3), 5);
        letPass(1000);
        join();
        letPass(1000);
        expect(sent('snapshot').at(-1)!.tick).toBe(0);

        // The fifth has to come again.
        hear(...count(1, 4));
        letPass(2000);
        expect(sent('snapshot').at(-1)!.tick).toBe(8);
    });
});
