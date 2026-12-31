import { expect, it } from 'vite-plus/test';
import { DONKEY } from './carriers';
import type { Carrier } from './carriers';
import { createGame, enqueue, step } from './engine';
import type { Command, Game } from './engine';
import { GOODS } from './goods';
import { flagOf } from './headquarters';
import { createRng, nextRandom } from './random';
import {
    endOf,
    flagRefusal,
    nodesAlong,
    roadRefusal,
    roadsAt,
    unflagRefusal,
} from './roads';
import { testValley } from './test-valley';
import { countAll } from './testing';

const TICKS = 50_000;
const LAST = 10_000;

/** Each player gives a command every so many ticks. */
const PACE = 10;

/** What each player has at most. */
const MOST_ROADS = 24;
const MOST_ORDERS = 48;
const LONGEST = 8;

/**
 * How long goods may still take when building has stopped. The dearest step takes
 * 36 ticks, and 56 there and back. So a carrier needs at most 8 x 56 ticks for
 * both ways, and 100 more at each end if the flag is full: 648. When goods follow
 * each other over 24 roads, the last of 48 is there after 48 + 24 such rounds.
 * Before that, people and loads may have to walk as far as all roads together.
 */
const ROUND = LONGEST * 56 + 2 * 100;
const TIME_TO_ARRIVE =
    (MOST_ORDERS + MOST_ROADS) * ROUND + MOST_ROADS * LONGEST * 36;

/** The roads at this flag as lists of nodes, from the flag to the other end. */
function roadsFrom(game: Game, flag: number): number[][] {
    return roadsAt(game, flag).map((steps) =>
        nodesAlong(game.map.size, flag, steps),
    );
}

/** Every flag with a way from this one, without asking the goods or the engine. */
function reachedFrom(game: Game, from: number): Set<number> {
    const staffed = new Set(
        game.carriers
            .filter(({ kind }) => kind !== DONKEY)
            .map(({ road }) => road),
    );
    const reached = new Set([from]);

    for (const flag of reached) {
        for (const nodes of roadsFrom(game, flag)) {
            if (nodes.slice(1, -1).some((node) => staffed.has(node))) {
                reached.add(nodes[nodes.length - 1]);
            }
        }
    }

    return reached;
}

function hasWay(game: Game, from: number, target: number): boolean {
    return reachedFrom(game, from).has(target);
}

function homeOf({ map }: Game, player: number): number {
    return flagOf(map.size, map.starts[player]);
}

/** Two players who build, split, remove and send at random, by this seed. */
class LongGame {
    readonly game: Game;
    /** The ticks of all deliveries, and of roads removed under a load. */
    readonly deliveries: number[] = [];
    readonly cuts: number[] = [];
    /** The ticks in which a donkey carried something along its road. */
    readonly donkeys: number[] = [];
    private readonly rng;
    readonly start: Record<string, number>[];
    private seq = 0;

    constructor(readonly seed: number) {
        this.game = createGame(seed, testValley(128));
        this.rng = createRng(seed);
        this.start = countAll(this.game);
    }

    /** Runs one tick and puts what was delivered back into the stock. */
    tick(): void {
        const { game } = this;
        const { delivered, tick } = game;
        step(game);

        if (game.delivered !== delivered) {
            this.deliveries.push(tick);
            game.stocks = game.stocks.map((stock, player) =>
                stock.map((count, i) => count + game.delivered[player][i]),
            );
            game.delivered = delivered;
        }

        if (
            game.carriers.some(
                (carrier) => carrier.kind === DONKEY && this.isOnRoad(carrier),
            )
        ) {
            this.donkeys.push(tick);
        }

        if (game.tick % 100 === 0) {
            expect(countAll(game), this.place()).toEqual(this.start);
        }
    }

    place(): string {
        return `seed ${this.seed}, tick ${this.game.tick}`;
    }

    act(player: number): void {
        const { game } = this;
        const flags = [...game.flags.keys()].filter(
            (node) => game.flags[node] === player,
        );
        // Mostly one with a way, or there would soon be little traffic.
        const reached = reachedFrom(game, homeOf(game, player));
        const flag = this.pick(nextRandom(this.rng) % 8 ? [...reached] : flags);
        const roads = flags.flatMap((from) =>
            roadsFrom(game, from).filter((nodes) => from < nodes.at(-1)!),
        );
        // They go first and soon, because orders would wait for them.
        const lost = flags.filter((flag) => !reached.has(flag));
        const chance = nextRandom(this.rng) % 100;

        if (chance < 12) {
            const legal = Array.from({ length: 30 }, () =>
                this.randomSteps(),
            ).filter((steps) => !roadRefusal(game, player, flag, steps));
            // Rather one to another flag, so that goods can choose.
            const steps =
                legal.find(
                    (steps) =>
                        game.flags[endOf(game.map.size, flag, steps)] ===
                        player,
                ) ?? legal[0];

            if (roads.length < MOST_ROADS && steps) {
                this.give({ player, type: 'road', node: flag, steps });
            }
        } else if (chance < 15) {
            const node = this.pick(roads.flat());

            if (
                roads.length < MOST_ROADS &&
                node !== undefined &&
                !flagRefusal(game, player, node)
            ) {
                this.give({ player, type: 'flag', node });
            }
        } else if (chance < 18) {
            // Half of the time one with a load on it.
            const loaded = game.carriers.filter(
                (carrier) =>
                    carrier.player === player && this.isOnRoad(carrier),
            );
            const node =
                chance % 2 && loaded.length > 0
                    ? this.pick(loaded).road
                    : this.pick(roads)?.[1];

            if (node !== undefined) {
                this.give({ player, type: 'unroad', node });

                if (loaded.some(({ road }) => this.isSame(road, node))) {
                    this.cuts.push(game.tick);
                }
            }
        } else if (chance < (lost.length > 0 ? 40 : 19)) {
            const node = this.pick(lost.length > 0 ? lost : flags);

            if (!unflagRefusal(game, player, node)) {
                this.give({ player, type: 'unflag', node });
            }
        } else if (this.underWay(player) < MOST_ORDERS) {
            const kind = nextRandom(this.rng) % Object.keys(GOODS).length;

            if (
                game.stocks[player][kind] > 0 &&
                !unflagRefusal(game, player, flag)
            ) {
                this.give({ player, type: 'send', node: flag, kind });
            }
        }
    }

    /** What has a way and is not there yet. */
    unfinished(): string[] {
        const { game } = this;
        const lying = game.goods
            .filter(({ at, target }) => hasWay(game, at, target))
            .map(({ at, target }) => `${at} to ${target}`);
        const inside = game.orders.flatMap((orders, player) => {
            const home = homeOf(game, player);

            return orders
                .filter(({ target }) => hasWay(game, home, target))
                .map(({ target }) => `inside to ${target}`);
        });
        const carried = game.carriers
            .filter(({ load, road }) => load || road === -1)
            .map(({ to, load }) => `carrier at ${to} to ${load?.target}`);

        return [...lying, ...inside, ...carried];
    }

    private give(command: Omit<Command, 'tick' | 'seq'>): void {
        const { tick } = this.game;
        const refusal = enqueue(this.game, {
            ...command,
            tick,
            seq: this.seq++,
        });
        expect(refusal, this.place()).toBeNull();
    }

    private pick<T>(list: T[]): T {
        return list[nextRandom(this.rng) % Math.max(list.length, 1)];
    }

    /** Mostly straight on, so that roads get somewhere. */
    private randomSteps(): number[] {
        const length = 2 + (nextRandom(this.rng) % (LONGEST - 1));
        const steps = [1 + (nextRandom(this.rng) % 6)];

        while (steps.length < length) {
            const turn = [0, 0, 1, 5][nextRandom(this.rng) % 4];
            steps.push(((steps[steps.length - 1] - 1 + turn) % 6) + 1);
        }

        return steps;
    }

    private isOnRoad({ load, road }: Carrier): boolean {
        return load !== null && road !== -1;
    }

    /** Whether both nodes are in the middle of one road. */
    private isSame(road: number, node: number): boolean {
        return roadsFrom(this.game, node).some((nodes) => nodes.includes(road));
    }

    private underWay(player: number): number {
        const { goods, carriers, orders } = this.game;

        return (
            orders[player].length +
            goods.filter((good) => good.player === player).length +
            carriers.filter((c) => c.player === player && c.load).length
        );
    }
}

/** Plays one long game for each seed. Every message names the seed and tick. */
export function testLongGames(...seeds: number[]): void {
    it.each(seeds)(
        'loses nothing and gets nothing stuck in 50,000 ticks, seed %i',
        (seed) => {
            const play = new LongGame(seed);
            const { game } = play;

            while (game.tick < TICKS) {
                if (game.tick % PACE === 0) {
                    play.act(0);
                    play.act(1);
                }

                play.tick();
            }

            const late = (ticks: number[]) =>
                ticks.filter((tick) => tick >= TICKS - LAST).length;
            expect(late(play.deliveries), play.place()).toBeGreaterThan(0);
            expect(late(play.cuts), play.place()).toBeGreaterThan(0);
            expect(late(play.donkeys), play.place()).toBeGreaterThan(0);

            while (
                game.tick < TICKS + TIME_TO_ARRIVE &&
                play.unfinished().length > 0
            ) {
                play.tick();
            }

            expect(play.unfinished(), play.place()).toEqual([]);
            expect(countAll(game), play.place()).toEqual(play.start);
        },
        120_000,
    );
}
