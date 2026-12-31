import { describe, expect, it } from 'vite-plus/test';
import { DONKEY } from './carriers';
import { changeStock, createGame, enqueue, hash, step } from './engine';
import type { Command, CommandRefused, Game } from './engine';
import { KINDS, startingStock } from './goods';
import type { Kind } from './goods';
import { flagOf } from './headquarters';
import { REPLAY, REPLAY_HASH, REROUTED } from './replay';
import { LONGEST_ROAD, roadsAt } from './roads';
import { testValley } from './test-valley';

// No rule changes the map yet, so the games can share one. A flag may stand on
// 6169 and on the three nodes east of it, and on 7984 and 8240.
const valley = testValley(REPLAY.size);
const ownFlags = valley.starts.map((start) => flagOf(valley.size, start));

/** Every flag but those of the headquarters, with its player. */
const owners = ({ flags }: Game) =>
    [...flags.entries()].filter(
        ([node, owner]) => owner !== -1 && !ownFlags.includes(node),
    );

function play(
    seed: number,
    commands: Command[],
    ticks: number,
    events: CommandRefused[] = [],
): Game {
    const game = createGame(seed, valley);

    for (const command of commands) {
        expect(enqueue(game, command)).toBeNull();
    }

    while (game.tick < ticks) {
        events.push(...step(game));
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

    it('make goods share two ways, and change to the other when one goes', () => {
        const waysAt = (tick: number) =>
            play(seed, commands, tick)
                .goods.filter(({ at }) => at === ownFlags[0])
                .map(({ road }) => road);
        const [before, after] = [waysAt(REROUTED), waysAt(REROUTED + 1)];

        expect(new Set(before).size).toBe(2);
        expect(after).toHaveLength(before.length);
        expect(new Set(after).size).toBe(1);
        expect(before).toContain(after[0]);
    });

    it('give a busy road its donkey, which delivers', () => {
        const game = play(seed, commands, 7000);
        const loads = new Set<number>();
        let brought = 0;

        while (game.tick < ticks) {
            const { carriers, delivered } = game;
            step(game);
            const before = carriers.find(({ kind }) => kind === DONKEY);
            const now = game.carriers.find(({ kind }) => kind === DONKEY);

            if (now?.load) {
                loads.add(now.load.kind);
            } else if (before?.load && game.delivered !== delivered) {
                brought++;
            }
        }

        expect([...loads]).toEqual([KINDS.indexOf('stone')]);
        expect(brought).toBeGreaterThan(2);
    });

    it('leave the roads that the replay means to build', () => {
        const events: CommandRefused[] = [];
        const game = play(seed, commands, ticks, events);

        expect(events).toEqual([
            { player: 1, seq: 2, reason: 'flag is too close' },
        ]);
        expect(
            [6171, 6169, 8240, ownFlags[0]].map((node) => roadsAt(game, node)),
        ).toEqual([
            [
                [1, 1],
                [5, 4, 3],
            ],
            [[6, 1, 2]],
            [[6, 5]],
            [
                [4, 3, 3, 3, 3, 2],
                [6, 6, 6, 1],
            ],
        ]);
    });

    it('carry all goods of the replay that can arrive to their flags', () => {
        const { delivered, orders, goods } = play(seed, commands, ticks);

        expect(
            delivered.map((counts) =>
                KINDS.filter((_, i) => counts[i] > 0).map((kind) => [
                    kind,
                    counts[KINDS.indexOf(kind)],
                ]),
            ),
        ).toEqual([
            [
                ['logs', 1],
                ['boards', 2],
                ['stone', 17],
                ['coal', 1],
            ],
            [
                ['bread', 1],
                ['beer', 1],
            ],
        ]);
        expect(orders.map((own) => own.map(({ kind }) => KINDS[kind]))).toEqual(
            [['coins'], []],
        );
        expect(goods).toEqual([]);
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
            const isReplaced =
                commands[i].type === 'mark' &&
                commands
                    .slice(i + 1)
                    .some(
                        ({ type, player, tick }) =>
                            type === 'mark' &&
                            player === commands[i].player &&
                            tick < ticks,
                    );

            // A mark that was replaced later leaves no trace, as it should.
            expect(hash(play(seed, changed, ticks)) !== REPLAY_HASH).toBe(
                !isReplaced,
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

    it('that send goods differ by what they send', () => {
        const [one, other] = [0, 1].map((kind) => mark({ type: 'send', kind }));
        const [game, turned] = [
            play(1, [one, other, one], 0),
            play(1, [other, one], 0),
        ];

        expect(game.queue).toEqual([one, other]);
        expect(turned.queue).toEqual([one, other]);
        expect(hash(play(1, [one], 0))).not.toBe(hash(play(1, [other], 0)));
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
        ['kind is not valid', { type: 'send' }],
        ['kind is not valid', { type: 'send', kind: -1 }],
        ['kind is not valid', { type: 'send', kind: 0.5 }],
        ['kind is not valid', { type: 'send', kind: KINDS.indexOf('helper') }],
        ['kind is not valid', { type: 'mark', kind: 1 }],
        ['steps are not valid', { type: 'send', kind: 1, steps: [1, 1] }],
    ] as [string, Partial<Command>][])(
        'are refused when the %s: %o',
        (reason, change) => {
            const game = play(1, [mark()], 2);
            const before = hash(game);

            expect(enqueue(game, mark(change))).toBe(reason);
            expect(hash(game)).toBe(before);
        },
    );
});

describe('flags', () => {
    const flag = (change: Partial<Command> = {}) =>
        mark({ type: 'flag', node: 6169, ...change });
    const unflag = (change: Partial<Command> = {}) =>
        flag({ type: 'unflag', tick: 4, ...change });

    it('are placed and removed by their owner', () => {
        const events: CommandRefused[] = [];
        const commands = [flag({ player: 1 }), unflag({ player: 1 })];

        expect(owners(play(1, commands, 3, events))).toEqual([]);
        expect(owners(play(1, commands, 4, events))).toEqual([[6169, 1]]);
        expect(owners(play(1, commands, 5, events))).toEqual([]);
        expect(events).toEqual([]);
    });

    it('that the rules refuse change nothing and are reported in order', () => {
        const events: CommandRefused[] = [];
        const game = play(
            1,
            [
                unflag({ player: 1, seq: 7 }),
                flag({ player: 1, seq: 8, node: 6170 }),
                flag({ player: 3, seq: 0 }),
                flag({ player: 0, seq: 5 }),
                // Accepted, so nothing is said about it.
                flag({ player: 1, seq: 9, node: 6171 }),
            ],
            10,
            events,
        );

        expect(events).toEqual([
            { player: 1, seq: 8, reason: 'flag is too close' },
            { player: 3, seq: 0, reason: 'flag is already here' },
            { player: 1, seq: 7, reason: 'flag is not yours' },
        ]);
        expect(owners(game)).toEqual([
            [6169, 0],
            [6171, 1],
        ]);
    });

    it('are judged when their tick comes, not when they arrive', () => {
        const game = play(1, [flag()], 4);

        // The place is taken now and free again by then.
        expect(enqueue(game, flag({ player: 1, tick: 6 }))).toBeNull();
        expect(enqueue(game, unflag({ tick: 5 }))).toBeNull();

        const events = Array.from({ length: 4 }, () => step(game)).flat();
        expect(events).toEqual([]);
        expect(owners(game)).toEqual([[6169, 1]]);
    });

    it('are new when they change, and the same when they do not', () => {
        const game = play(1, [flag()], 3);
        const before = game.flags;
        step(game);
        const after = game.flags;
        expect(after).not.toBe(before);
        expect(before[6169]).toBe(-1);

        enqueue(game, flag({ tick: 4 }));
        step(game);
        expect(game.flags).toBe(after);
    });

    it('that are equal give an equal hash, however they came to be', () => {
        const one = play(
            1,
            [flag({ node: 6169 }), flag({ node: 7984, player: 1 })],
            10,
        );
        const other = play(
            1,
            [
                flag({ node: 7984, player: 1, tick: 0 }),
                flag({ node: 8240, tick: 1 }),
                // Refused: a refusal is not part of the game.
                flag({ node: 8240, tick: 2 }),
                unflag({ node: 8240, tick: 3 }),
                flag({ node: 6169, tick: 8 }),
            ],
            10,
        );

        expect(hash(other)).toBe(hash(one));
        expect(hash(play(1, [], 10))).not.toBe(hash(one));
    });

    it('of another player or on another node give another hash', () => {
        const hashes = [flag(), flag({ player: 1 }), flag({ node: 6170 })].map(
            (command) => hash(play(1, [command], 10)),
        );

        expect(new Set(hashes).size).toBe(3);
    });
});

describe('roads', () => {
    const flag = (change: Partial<Command> = {}) =>
        mark({ type: 'flag', node: 6169, ...change });
    const road = (change: Partial<Command> = {}) =>
        mark({ type: 'road', node: 6169, steps: [1, 1, 1], seq: 1, ...change });
    const isEmpty = ({ roads }: Game) => !roads.some(Boolean);

    it('are built with a flag at their end, and removed without it', () => {
        const events: CommandRefused[] = [];
        const commands = [
            flag(),
            road(),
            mark({ type: 'unroad', node: 6171, tick: 4 }),
        ];
        const built = play(1, commands, 4, events);
        expect(roadsAt(built, 6169)).toEqual([[1, 1, 1]]);
        expect(owners(built)).toEqual([
            [6169, 0],
            [6172, 0],
        ]);

        const removed = play(1, commands, 5, events);
        expect(isEmpty(removed)).toBe(true);
        expect(owners(removed)).toEqual(owners(built));
        expect(events).toEqual([]);
    });

    it('that the rules refuse change nothing', () => {
        const events: CommandRefused[] = [];
        const game = play(
            1,
            [
                flag(),
                road({ steps: [1] }),
                road({ player: 1 }),
                mark({ type: 'unroad', node: 6170, seq: 2 }),
            ],
            10,
            events,
        );

        expect(events).toEqual([
            { player: 0, seq: 1, reason: 'road is too short' },
            { player: 0, seq: 2, reason: 'road is not here' },
            { player: 1, seq: 1, reason: 'flag is not yours' },
        ]);
        expect(hash(game)).toBe(hash(play(1, [flag()], 10)));
    });

    it('end with their flag', () => {
        const events: CommandRefused[] = [];
        const unflag = mark({ type: 'unflag', node: 6172, tick: 4 });
        const game = play(1, [flag(), road(), unflag], 10, events);

        expect(isEmpty(game)).toBe(true);
        expect(owners(game)).toEqual([[6169, 0]]);
        expect(events).toEqual([]);
    });

    it('are split by a flag, and only for their owner', () => {
        const events: CommandRefused[] = [];
        // From 6169 straight to the east there is room for four steps.
        const longer = road({ steps: [1, 1, 1, 1] });
        const split = (player: number) =>
            flag({ player, node: 6171, tick: 5, seq: 0 });
        const game = play(1, [flag(), longer, split(1)], 6, events);
        expect(roadsAt(game, 6169)).toEqual([[1, 1, 1, 1]]);
        expect(events).toEqual([
            { player: 1, seq: 0, reason: 'road is not yours' },
        ]);

        const mine = play(1, [flag(), longer, split(0)], 6, events);
        expect(roadsAt(mine, 6171)).toEqual([
            [1, 1],
            [4, 4],
        ]);
        expect(events).toHaveLength(1);
    });

    it('of two players for one place go to the first, in any order', () => {
        // Both want 6171: player 0 to end there, player 1 to go through.
        const commands = [
            flag(),
            road({ steps: [1, 1] }),
            flag({ player: 1, node: 6173 }),
            road({ player: 1, node: 6173, steps: [4, 4, 5] }),
        ];
        const orders = [
            commands,
            commands.toReversed(),
            [commands[3], commands[0], commands[2], commands[1]],
        ];
        const games = orders.map((order) => {
            const events: CommandRefused[] = [];
            const game = play(1, order, 4, events);
            expect(events).toEqual([
                { player: 1, seq: 1, reason: 'flag is in the way' },
            ]);
            expect(roadsAt(game, 6169)).toEqual([[1, 1]]);

            return hash(game);
        });

        expect(new Set(games).size).toBe(1);
    });

    it('that are equal give an equal hash, however they came to be', () => {
        const one = play(1, [flag(), road()], 10);
        const commands = [
            // The other way around, from a flag that was there first.
            flag({ tick: 0, node: 6172 }),
            road({ tick: 1, node: 6172, steps: [4, 4, 4] }),
            mark({ type: 'unroad', tick: 2, node: 6170 }),
            road({ tick: 3, node: 6172, steps: [4, 4, 4] }),
            // Refused, so it leaves no trace.
            road({ tick: 4, node: 6172, steps: [4, 4, 4] }),
        ];
        const other = play(1, commands, 10);

        expect(hash(other)).toBe(hash(one));
        expect(hash(play(1, commands.slice(0, 3), 10))).not.toBe(hash(one));
    });

    it('count in the hash while they wait, with every step', () => {
        const waiting = [
            [1, 1],
            [1, 2],
            [1, 1, 1],
        ].map((steps) => hash(play(1, [road({ steps })], 1)));

        expect(new Set(waiting).size).toBe(3);
    });

    it('that tie are settled by their steps, whichever arrives first', () => {
        const ways = [
            [1, 1],
            [1, 1, 1],
        ].map((steps) => road({ steps }));
        const games = [ways, ways.toReversed()].map((roads) =>
            play(1, [flag(), ...roads], 2),
        );

        expect(games[0].queue).toHaveLength(3);
        expect(games[1].queue).toEqual(games[0].queue);
        expect(enqueue(games[0], road({ steps: [1, 1] }))).toBeNull();
        expect(games[0].queue).toHaveLength(3);
    });

    it('are not changed by the caller afterwards', () => {
        const steps = [1, 1];
        const game = play(1, [road({ steps })], 0);
        steps[0] = 6;

        expect(game.queue[0].steps).toEqual([1, 1]);
    });

    it('may be as long as the limit', () => {
        const steps = Array<number>(LONGEST_ROAD).fill(1);

        expect(enqueue(play(1, [], 0), road({ steps }))).toBeNull();
    });

    it.each([
        ['are missing', undefined],
        ['are no list', '11' as unknown as number[]],
        ['are too many', Array<number>(LONGEST_ROAD + 1).fill(1)],
        ['leave the range', [1, 0]],
        ['leave the range', [7, 1]],
        ['are not whole', [1, 1.5]],
        ['are not numbers', [1, '1' as unknown as number]],
        ['have a hole', Array<number>(2)],
    ])('are refused on arrival when their steps %s', (_, steps) => {
        const game = play(1, [], 0);
        const before = hash(game);

        expect(enqueue(game, road({ steps }))).toBe('steps are not valid');
        expect(hash(game)).toBe(before);
    });

    it('are the only commands with steps', () => {
        expect(enqueue(play(1, [], 0), flag({ steps: [1, 1] }))).toBe(
            'steps are not valid',
        );
    });
});

describe('a headquarters', () => {
    it('stands with its flag at every start, and only there', () => {
        const game = play(1, [], 0);

        expect(ownFlags.map((node) => game.flags[node])).toEqual([0, 1]);
        expect(owners(game)).toEqual([]);
        expect(game.stocks).toEqual([startingStock(), startingStock()]);
    });

    it('keeps its flag, whoever wants it gone', () => {
        const events: CommandRefused[] = [];
        const unflag = (player: number, seq: number) =>
            mark({ type: 'unflag', node: ownFlags[0], player, seq });
        const road = mark({
            type: 'road',
            node: ownFlags[0],
            steps: [3, 3, 2],
        });
        const game = play(1, [road, unflag(0, 1), unflag(1, 0)], 4, events);

        expect(events).toEqual([
            { player: 0, seq: 1, reason: 'flag belongs to a headquarters' },
            { player: 1, seq: 0, reason: 'flag is not yours' },
        ]);
        expect(game.flags[ownFlags[0]]).toBe(0);
        expect(roadsAt(game, ownFlags[0])).toEqual([[3, 3, 2]]);
    });

    it('takes no flag, and lets nobody build across the river', () => {
        const events: CommandRefused[] = [];
        play(
            1,
            [
                mark({ type: 'flag', node: valley.starts[1], seq: 1 }),
                mark({ type: 'flag', node: 52 * 128 + 80, seq: 2 }),
                mark({ type: 'flag', node: 6169, player: 2, seq: 3 }),
            ],
            4,
            events,
        );

        expect(events.map(({ reason }) => reason)).toEqual([
            'headquarters is in the way',
            'land is not connected',
            // This player has no headquarters at all.
            'land is not connected',
        ]);
    });
});

describe('the stock of a headquarters', () => {
    const count = (game: Game, player: number, kind: Kind) =>
        game.stocks[player][KINDS.indexOf(kind)];

    it.each<[Kind, number]>([
        ['helper', 52],
        ['donkey', 8],
        ['boards', 44],
    ])('gives out every %s it has and takes them back', (kind, all) => {
        const game = play(1, [], 1);
        const before = hash(game);

        for (let left = all - 1; left >= 0; left--) {
            expect(changeStock(game, 0, kind, -1)).toBe(true);
            expect(count(game, 0, kind)).toBe(left);
        }

        expect(changeStock(game, 0, kind, -1)).toBe(false);
        expect(count(game, 0, kind)).toBe(0);
        // The other player and all other kinds keep what they have.
        expect(game.stocks[1]).toEqual(startingStock());
        expect(
            game.stocks[0].filter((n, i) => n !== startingStock()[i]),
        ).toEqual(Int32Array.of(0));
        expect(hash(game)).not.toBe(before);

        expect(changeStock(game, 0, kind, all)).toBe(true);
        expect(hash(game)).toBe(before);
        expect(changeStock(game, 0, kind, 1)).toBe(true);
        expect(count(game, 0, kind)).toBe(all + 1);
    });

    it('gives all that is asked for or nothing', () => {
        const game = play(1, [], 1);
        const before = game.stocks;

        expect(changeStock(game, 1, 'bread', -9)).toBe(false);
        expect(game.stocks).toBe(before);
        expect(changeStock(game, 1, 'bread', -8)).toBe(true);
        expect(count(game, 1, 'bread')).toBe(0);
        // What was there before is not touched, so a change can be seen.
        expect(before[1]).toEqual(startingStock());
        expect(game.stocks).not.toBe(before);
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
            (game) => game.flags[0]++,
            (game) => game.flags[game.flags.length - 1]++,
            (game) => game.roads[0]++,
            (game) => game.roads[game.roads.length - 1]++,
            (game) => game.stocks[0][0]++,
            (game) => game.stocks[0][KINDS.length - 1]++,
            (game) => game.stocks[1][0]++,
            (game) => game.map.starts[0]++,
            (game) => game.map.starts.reverse(),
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
