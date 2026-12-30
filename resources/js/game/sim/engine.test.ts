import { describe, expect, it } from 'vite-plus/test';
import { createGame, enqueue, hash, step } from './engine';
import type { Command, Game } from './engine';
import { REPLAY, REPLAY_HASH } from './replay';
import { testValley } from './test-valley';

// No rule changes the map yet, so the games can share one.
const valley = testValley(REPLAY.size);

function play(seed: number, commands: Command[], ticks: number): Game {
    const game = createGame(seed, valley);

    for (const command of commands) {
        expect(enqueue(game, command)).toBeNull();
    }

    while (game.tick < ticks) {
        step(game);
    }

    return game;
}

const mark = (change: Partial<Command> = {}): Command => ({
    tick: 3,
    player: 0,
    seq: 0,
    type: 'mark',
    node: 100,
    ...change,
});

describe('10,000 ticks', () => {
    const { seed, commands, ticks } = REPLAY;

    it('give the expected hash, twice', () => {
        expect(ticks).toBe(10_000);
        expect(hash(play(seed, commands, ticks))).toBe(REPLAY_HASH);
        expect(hash(play(seed, commands, ticks))).toBe(REPLAY_HASH);
    });

    it('give another hash for another seed', () => {
        expect(hash(play(seed + 1, commands, ticks))).not.toBe(REPLAY_HASH);
    });

    it('give another hash when any one command differs', () => {
        for (let i = 0; i < commands.length; i++) {
            const changed = commands.with(i, {
                ...commands[i],
                node: commands[i].node + 1,
            });
            const isLastOfPlayer = !commands
                .slice(i + 1)
                .some(
                    ({ player, tick }) =>
                        player === commands[i].player && tick < ticks,
                );

            // A mark that was replaced later leaves no trace, as it should.
            expect(hash(play(seed, changed, ticks)) !== REPLAY_HASH).toBe(
                isLastOfPlayer,
            );
        }
    });

    it('give the same hash when commands arrive in another order', () => {
        const reversed = commands.toReversed();
        const rotated = [...commands.slice(3), ...commands.slice(0, 3)];

        expect(hash(play(seed, reversed, ticks))).toBe(REPLAY_HASH);
        expect(hash(play(seed, rotated, ticks))).toBe(REPLAY_HASH);
    });
});

describe('commands', () => {
    it('are applied in their own tick, the first one included', () => {
        const game = play(
            1,
            [mark({ tick: 0 }), mark({ tick: 2, node: 7 })],
            1,
        );
        expect([...game.marks]).toEqual([100, -1, -1, -1]);

        step(game);
        expect(game.marks[0]).toBe(100);

        step(game);
        expect(game.marks[0]).toBe(7);
        expect(game.queue).toEqual([]);
    });

    it('are applied by player, then seq', () => {
        const game = play(
            1,
            [
                mark({ player: 1, seq: 0, node: 5 }),
                mark({ player: 0, seq: 10, node: 6 }),
                mark({ player: 0, seq: 9, node: 7 }),
            ],
            4,
        );

        expect([...game.marks]).toEqual([6, 5, -1, -1]);
    });

    it('that tie are settled by node, whichever arrives first', () => {
        const low = mark({ node: 5 });
        const high = mark({ node: 6 });
        const game = play(1, [low, high], 4);

        expect(game.marks[0]).toBe(6);
        expect(hash(play(1, [high, low], 4))).toBe(hash(game));
        expect(hash(play(1, [high, low], 2))).toBe(
            hash(play(1, [low, high], 2)),
        );
    });

    it('of two players that mark the same node both count', () => {
        const game = play(1, [mark({ player: 0 }), mark({ player: 1 })], 4);

        expect([...game.marks]).toEqual([100, 100, -1, -1]);
    });

    it('that are exact repeats are ignored', () => {
        const game = play(1, [mark(), mark(), mark()], 0);

        expect(game.queue).toHaveLength(1);
    });

    it('count in the hash while they wait', () => {
        const waiting = hash(play(1, [mark()], 1));

        expect(waiting).not.toBe(hash(play(1, [], 1)));
        expect(waiting).not.toBe(hash(play(1, [mark({ seq: 1 })], 1)));
        expect(waiting).not.toBe(hash(play(1, [mark({ tick: 4 })], 1)));
    });

    it('are not changed by the caller afterwards', () => {
        const command = mark();
        const game = play(1, [command], 0);
        command.node = 5;

        expect(game.queue).toEqual([mark()]);
    });

    it.each([
        ['tick has passed', { tick: 1 }],
        ['tick is not valid', { tick: 3.5 }],
        ['tick is not valid', { tick: NaN }],
        ['tick is not valid', { tick: 0x100000000 }],
        ['seq is not valid', { seq: -1 }],
        ['player is unknown', { player: 4 }],
        ['player is unknown', { player: -1 }],
        ['player is unknown', { player: 0.5 }],
        ['type is unknown', { type: 'build' as 'mark' }],
        ['node is off the map', { node: REPLAY.size * REPLAY.size }],
        ['node is off the map', { node: -1 }],
        ['node is off the map', { node: 1.5 }],
    ])('are refused when the %s: %o', (reason, change) => {
        const game = play(1, [mark()], 2);
        const before = hash(game);

        expect(enqueue(game, mark(change))).toBe(reason);
        expect(hash(game)).toBe(before);
    });
});

describe('the hash', () => {
    it('covers every part of the state', () => {
        const changes: ((game: Game) => void)[] = [
            (game) => game.tick++,
            (game) => game.rng[0]++,
            (game) => game.rng[3]++,
            (game) => game.wind.direction++,
            (game) => game.wind.strength++,
            (game) => game.marks[3]++,
            (game) => game.map.height[0]++,
            (game) => game.map.amount[game.map.amount.length - 1]++,
        ];
        const hashes = changes.map((change) => {
            const game = structuredClone(play(1, [], 1));
            change(game);

            return hash(game);
        });

        expect(new Set([hash(play(1, [], 1)), ...hashes]).size).toBe(
            changes.length + 1,
        );
    });

    it('changes nothing', () => {
        const game = play(1, [mark()], 1);

        expect(hash(game)).toBe(hash(game));
    });
});

describe('wind', () => {
    it('changes every few seconds and stays within its limits', () => {
        const game = play(1, [], 0);
        const seen = new Set<string>();
        let changes = 0;
        let last = '';

        for (let i = 0; i < 10_000; i++) {
            step(game);
            const { direction, strength } = game.wind;
            const now = `${direction} ${strength}`;

            expect(direction >= 0 && direction < 16).toBe(true);
            expect(strength >= 0 && strength <= 8).toBe(true);
            changes += now === last ? 0 : 1;
            seen.add(now);
            last = now;
        }

        // At most one change every five seconds, and most of them do change.
        expect(changes).toBeGreaterThan(150);
        expect(changes).toBeLessThanOrEqual(201);
        expect(seen.size).toBeGreaterThan(30);
    });
});
