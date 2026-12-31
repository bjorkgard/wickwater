import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import type { Turn } from '../worker/runner';
import { TurnFeed } from './turn-feed';
import type { Answer } from './turn-feed';

const turn = (number: number): Turn => ({ number, commands: [] });

/** What the server has stored. */
let stored: number;
let isDown: boolean;
let asked: number[];
let heard: number[];
let waiting: boolean[];
let feed: TurnFeed;

beforeEach(() => {
    vi.useFakeTimers();
    stored = 0;
    isDown = false;
    asked = [];
    heard = [];
    waiting = [];
    feed = new TurnFeed(
        // In parts of 3, with 50 ms on the way.
        async (after): Promise<Answer> => {
            asked.push(after);
            const last = stored;
            await new Promise((resolve) => setTimeout(resolve, 50));

            if (isDown) {
                throw new Error('No connection');
            }

            const numbers = [after + 1, after + 2, after + 3];

            return {
                last,
                turns: numbers.filter((n) => n <= last).map(turn),
            };
        },
        (turns) => heard.push(...turns.map(({ number }) => number)),
        (isWaiting) => waiting.push(isWaiting),
    );
});

afterEach(() => {
    feed.stop();
    vi.useRealTimers();
});

const letPass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

it('asks for everything on opening, in as many parts as it takes', async () => {
    stored = 8;
    feed.start();
    await letPass(500);

    expect(heard).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(asked).toEqual([0, 3, 6]);
});

it('passes on what it hears and asks for nothing when nothing is missing', async () => {
    feed.start();
    await letPass(100);

    for (stored = 1; stored <= 20; stored++) {
        feed.hear(turn(stored));
        await letPass(200);
    }

    expect(heard).toHaveLength(20);
    expect(asked).toEqual([0]);
    expect(waiting).not.toContain(true);
});

it('asks at once when a number is missing, or comes without its commands', async () => {
    feed.start();
    await letPass(100);
    feed.hear(turn(1));
    stored = 3;
    feed.hear(turn(3));
    await letPass(60);

    expect(asked).toEqual([0, 1]);
    expect(heard).toEqual([1, 3, 2]);

    stored = 4;
    feed.hear({ number: 4 });
    await letPass(60);

    expect(asked).toEqual([0, 1, 3]);
    expect(heard).toEqual([1, 3, 2, 4]);
});

it('passes on nothing twice', async () => {
    feed.start();
    stored = 2;
    feed.hear(turn(2));
    feed.hear(turn(2));
    feed.hear(turn(1));
    feed.hear(turn(1));
    await letPass(500);

    expect(heard).toEqual([2, 1]);
});

it('asks again for what appeared while it was asking', async () => {
    feed.start();
    await letPass(20);
    stored = 1;
    feed.hear({ number: 1 });
    await letPass(1900);
    // The answer was older than the message, so the next question brings it.
    await letPass(200);

    expect(heard).toEqual([1]);
});

it('says that it waits after 2 seconds of silence, and asks by itself', async () => {
    feed.start();
    await letPass(1900);
    expect(waiting).not.toContain(true);
    await letPass(200);
    expect(waiting.at(-1)).toBe(true);
    expect(asked).toEqual([0, 0]);

    stored = 2;
    await letPass(2000);
    expect(heard).toEqual([1, 2]);
    expect(waiting.at(-1)).toBe(false);
});

it('waits as well when turns come but one before them stays missing', async () => {
    feed.start();
    await letPass(100);
    isDown = true;

    for (const number of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
        feed.hear(turn(number));
        await letPass(200);
    }

    expect(waiting.at(-1)).toBe(true);

    isDown = false;
    stored = 14;
    feed.hear(turn(14));
    await letPass(100);

    expect(waiting.at(-1)).toBe(false);
    expect(heard).toHaveLength(14);
});

it('is silent once it has stopped', async () => {
    stored = 2;
    feed.start();
    feed.stop();
    await letPass(10_000);
    feed.hear(turn(1));

    expect([heard, waiting, asked]).toEqual([[], [], [0]]);
});
