import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { TERRAIN } from '../sim/map';
import { REPLAY, REPLAY_HASH } from '../sim/replay';
import { Runner } from './runner';
import type { Reply } from './runner';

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
        letPass(100);

        expect(Object.keys(sent('snapshot')[0]).sort()).toEqual([
            'marks',
            'tick',
            'type',
            'wind',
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
