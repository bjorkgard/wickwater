import { describe, expect, it } from 'vite-plus/test';
import { DONKEY, FLAG_ROOM, roadsOf, staffing } from './carriers';
import { changeStock, createGame, enqueue, hash, step } from './engine';
import type { Command, CommandRefused, Game } from './engine';
import { KINDS } from './goods';
import type { Kind } from './goods';
import { RESOURCE } from './map';
import type { GameMap } from './map';
import { STEEPEST } from './headquarters';
import {
    isDonkeyRoad,
    nodesAlong,
    walkingTicks,
    withDonkeyRoad,
} from './roads';
import { countAll, meadow } from './testing';

const SIZE = 128;
const at = (row: number, column: number) => row * SIZE + column;
const kind = (name: Kind) => KINDS.indexOf(name);

/** The first headquarters and its flag, and those of the second player. */
const START = at(60, 60);
const HOME = at(61, 60);
const START_2 = at(90, 60);
const HOME_2 = at(91, 60);

const HELPERS = 52;
const DONKEYS = 8;
const EAST = 1;
const WEST = 4;

/** A game that is checked after every tick: nothing is lost and nothing is new. */
class Play {
    readonly game: Game;
    readonly refused: CommandRefused[] = [];
    private seq = 0;
    private expected: Record<string, number>[];

    constructor(spoil: (map: GameMap) => void = () => {}) {
        const map = meadow(SIZE, [START, START_2]);
        spoil(map);
        this.game = createGame(1, map);
        this.expected = countAll(this.game);
    }

    /** Gives a command for the next tick. */
    give(
        type: Command['type'],
        node: number,
        rest: { player?: number; steps?: number[]; kind?: number } = {},
    ): this {
        const { tick } = this.game;
        const command = { tick, player: 0, seq: this.seq++, type, node };
        expect(enqueue(this.game, { ...command, ...rest })).toBeNull();

        return this;
    }

    road(node: number, ...steps: number[]): this {
        return this.give('road', node, { steps });
    }

    send(target: number, name: Kind = 'boards', count = 1): this {
        for (let i = 0; i < count; i++) {
            this.give('send', target, { kind: kind(name) });
        }

        return this;
    }

    run(ticks: number, look: () => void = () => {}): this {
        for (let i = 0; i < ticks; i++) {
            this.refused.push(...step(this.game));
            expect(countAll(this.game)).toEqual(this.expected);
            const { carriers } = this.game;
            expect(new Set(carriers.map(({ id }) => id)).size).toBe(
                carriers.length,
            );
            look();
        }

        return this;
    }

    /** Runs until this is so, but not forever. */
    until(isSo: (play: this) => boolean): this {
        for (let i = 0; !isSo(this); i++) {
            expect(i, 'ticks of waiting').toBeLessThan(10_000);
            this.run(1);
        }

        return this;
    }

    /** Changes the game by hand. From now on it counts as it is then. */
    set(change: (game: Game) => void): this {
        change(this.game);
        this.expected = countAll(this.game);

        return this;
    }

    delivered(name: Kind = 'boards', player = 0): number {
        return this.game.delivered[player][kind(name)];
    }

    stock(name: Kind, player = 0): number {
        return this.game.stocks[player][kind(name)];
    }

    /** The goods that lie at a flag. */
    lying(flag: number) {
        return this.game.goods.filter((good) => good.at === flag);
    }

    /** The carrier of the road with this node in its middle. */
    carrier(middle: number) {
        return this.game.carriers.find(
            ({ road, kind }) => road === middle && kind !== DONKEY,
        );
    }

    /** The donkey of that road. */
    donkey(middle: number) {
        return this.game.carriers.find(
            ({ road, kind }) => road === middle && kind === DONKEY,
        );
    }

    isDonkeyRoad(node: number): boolean {
        return isDonkeyRoad(this.game.roads, node);
    }

    /** Lets the headquarters have orders for this flag that never end. */
    flood(target: number, count = 2000): this {
        return this.set((game) => {
            changeStock(game, 0, 'boards', count);
            game.orders = game.orders.with(
                0,
                Array.from({ length: count }, () => ({
                    kind: kind('boards'),
                    target,
                    road: -1,
                })),
            );
        }).again();
    }

    /** Makes all goods choose and all roads call, by a flag far away. */
    again(): this {
        const far = at(40, 40);
        const type = this.game.flags[far] === -1 ? 'flag' : 'unflag';

        return this.give(type, far).run(1);
    }
}

describe('a carrier', () => {
    it('leaves the headquarters as a helper and waits in the middle of his road', () => {
        const play = new Play().road(HOME, EAST, EAST, EAST, EAST).run(1);

        expect(play.stock('helper')).toBe(HELPERS - 1);
        expect(play.game.carriers).toMatchObject([
            { player: 0, road: HOME + 2, from: START, to: HOME, load: null },
        ]);

        // One step to the flag and two to the middle.
        play.run(3 * 20 - 2);
        expect(play.carrier(HOME + 2)).toMatchObject({ from: HOME + 1 });
        play.run(1);
        expect(play.carrier(HOME + 2)).toMatchObject({
            from: HOME + 2,
            to: HOME + 2,
        });
        const { carriers } = play.game;
        play.run(100);
        // Nothing happens, so the page hears nothing.
        expect(play.game.carriers).toBe(carriers);
    });

    it('takes longer uphill', () => {
        const play = new Play((map) => {
            map.height[HOME + 2] += STEEPEST;
            map.height[HOME + 3] += STEEPEST;
        })
            .road(HOME, EAST, EAST, EAST)
            .send(HOME + 3)
            .until((play) => play.delivered() === 1);
        const { map, tick } = play.game;

        expect(walkingTicks(map, HOME + 1, HOME + 2)).toBe(36);
        // He starts in tick 0, takes the board at the flag and climbs one step.
        expect(tick).toBe(20 + 20 + 36 + 20);
    });

    it('walks to a road far away along other roads', () => {
        const north = [6, 6, 6, 6];
        const play = new Play().road(HOME, EAST, EAST).run(100);
        play.road(HOME + 2, ...north);
        const seen = new Set<number>();
        play.run(300, () =>
            seen.add(play.game.carriers.find((c) => c.road !== HOME + 1)!.to),
        );

        // Over the first road, then half of his own: rows 60 and 59.
        expect([...seen]).toEqual([
            HOME,
            HOME + 1,
            HOME + 2,
            at(60, 63),
            at(59, 63),
        ]);
    });

    it('is waited for until he steps onto his road', () => {
        const play = new Play().road(HOME, EAST, EAST);
        const said: string[] = [];
        play.run(60, () =>
            said.push(staffing(play.game, play.game.carriers, HOME + 1)),
        );

        // In tick 20 he has made the step from the door to the flag.
        expect(new Set(said.slice(0, 19))).toEqual(new Set(['waiting']));
        expect(new Set(said.slice(19))).toEqual(new Set(['staffed']));
    });

    it('goes first to the good that has waited longest, at either end', () => {
        const goesTo = (near: number, far: number) => {
            const good = { player: 0, kind: 1, road: HOME + 2 };
            const play = new Play()
                .road(HOME, EAST, EAST, EAST, EAST)
                .run(200)
                .set((game) => {
                    game.goods = [
                        { ...good, at: HOME, target: HOME + 4, since: near },
                        { ...good, at: HOME + 4, target: HOME, since: far },
                    ].sort((a, b) => a.since - b.since);
                })
                .run(1);

            return play.carrier(HOME + 2)!.to;
        };

        expect(goesTo(150, 151)).toBe(HOME + 1);
        expect(goesTo(151, 150)).toBe(HOME + 3);
    });

    it('is not called to a road that no road connects', () => {
        const far = at(40, 40);
        const play = new Play()
            .give('flag', far)
            .road(far, EAST, EAST)
            .run(100);

        expect(play.game.carriers).toEqual([]);
        expect(staffing(play.game, play.game.carriers, far + 1)).toBe(
            'unreachable',
        );
    });
});

describe('goods', () => {
    it('cross five road sections to the right flag', () => {
        const play = new Play();

        for (let i = 0; i < 5; i++) {
            // With a wrong way at every flag.
            play.road(HOME + i * 2, EAST, EAST).run(1);
            play.road(HOME + i * 2, 2, 2).run(1);
        }

        const target = HOME + 10;
        const places = new Set<number>();
        const hands = new Set<number>();
        play.send(target);
        play.run(1500, () => {
            play.game.goods.forEach((good) => places.add(good.at));
            play.game.carriers.forEach(
                ({ load, road }) => load && hands.add(road),
            );
        });

        expect(play.refused).toEqual([]);
        expect([...places]).toEqual([0, 2, 4, 6, 8].map((i) => HOME + i));
        expect([...hands]).toEqual([1, 3, 5, 7, 9].map((i) => HOME + i));
        expect(play.delivered()).toBe(1);
        expect(play.stock('boards')).toBe(43);
        expect(play.game.goods).toEqual([]);
        expect(play.game.orders).toEqual([[], []]);
    });

    it('take the cheapest way, not the one with the fewest roads', () => {
        const target = HOME + 6;
        const play = new Play()
            // One road that goes round, and three short ones.
            .road(HOME, 6, EAST, EAST, EAST, EAST, EAST, 2)
            .run(1)
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, EAST, EAST)
            .run(1)
            .road(HOME + 4, EAST, EAST)
            .run(500)
            .send(target)
            .run(1);

        expect(play.game.goods).toMatchObject([{ at: HOME, road: HOME + 1 }]);
        play.until(() => play.delivered() === 1);
    });

    it('take the way with the lowest next node when two cost the same', () => {
        const target = at(63, 60);
        const play = new Play()
            // The road to the east has the lower middle, so it comes first in
            // every list.
            .road(HOME, WEST, 3, 3, EAST, EAST)
            .run(1)
            .road(HOME, EAST, EAST, 3, 3, WEST)
            .run(500)
            .send(target)
            .run(1);
        const { goods, carriers } = play.game;
        const [east, west] = carriers.map(({ road }) => road);

        expect(play.refused).toEqual([]);
        expect(carriers).toHaveLength(2);
        expect(east).toBeLessThan(west);
        expect(goods).toMatchObject([{ at: HOME, road: west }]);
    });

    it('that are put down in the same tick are listed by what they are', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(100)
            .send(HOME + 2, 'stone')
            .send(HOME + 2, 'logs')
            .run(1);
        const since = play.game.tick;

        expect(play.game.goods).toMatchObject([
            { kind: kind('logs'), since },
            { kind: kind('stone'), since },
        ]);
    });

    it('leave a flag in the order in which they came', () => {
        const play = new Play().road(HOME, EAST, EAST).run(100);
        const came: Kind[] = ['stone', 'boards', 'logs', 'coal'];
        const went: string[] = [];

        for (const name of came) {
            play.send(HOME + 2, name).run(1);
        }

        play.run(500, () => {
            const load = play.game.carriers[0].load;

            if (load && went.at(-1) !== KINDS[load.kind]) {
                went.push(KINDS[load.kind]);
            }
        });
        expect(went).toEqual(came);
    });
});

/**
 * A short road and then a long one, so goods pile up at the flag between them.
 */
const BETWEEN = HOME + 2;
const END = BETWEEN + 12;
describe('a full flag', () => {
    /** Runs until the carrier of the short road stands there with a load. */
    const fill = () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(1)
            .road(BETWEEN, ...Array<number>(12).fill(EAST))
            .run(500)
            .send(END, 'boards', 12)
            // A donkey would keep the flag from filling up.
            .set((game) => changeStock(game, 0, 'donkey', -DONKEYS));

        return play.until(() => {
            const { from, to, load } = play.carrier(HOME + 1)!;

            return from === to && load !== null;
        });
    };

    it('makes a carrier wait with his load until there is room', () => {
        const play = fill();
        expect(FLAG_ROOM).toBe(8);
        expect(play.lying(BETWEEN)).toHaveLength(FLAG_ROOM);
        expect(play.carrier(HOME + 1)).toMatchObject({ to: BETWEEN });

        // The other carrier takes one away.
        play.set((game) => {
            game.goods = game.goods.filter(
                (good) => good !== play.lying(BETWEEN)[0],
            );
        });
        play.run(1);
        expect(play.lying(BETWEEN)).toHaveLength(FLAG_ROOM);
        expect(play.carrier(HOME + 1)).toMatchObject({
            from: BETWEEN,
            to: HOME + 1,
            load: null,
        });
    });

    it('lets him swap at once with a good that wants his road', () => {
        const play = fill();
        play.set((game) => {
            const [first] = play.lying(BETWEEN);
            game.goods = game.goods.map((good) =>
                good === first
                    ? { ...good, target: HOME, road: HOME + 1 }
                    : good,
            );
        });
        play.run(1);

        expect(play.lying(BETWEEN)).toHaveLength(FLAG_ROOM);
        expect(play.lying(BETWEEN).every(({ target }) => target === END)).toBe(
            true,
        );
        expect(play.carrier(HOME + 1)).toMatchObject({
            to: HOME + 1,
            load: { target: HOME },
            goal: HOME,
        });

        const before = play.stock('boards');
        const outside = play.game.orders[0].length;
        play.run(40);
        // It is back inside, and nobody ordered it again.
        expect(play.stock('boards') + play.lying(HOME).length).toBeGreaterThan(
            before,
        );
        expect(play.game.orders[0].length).toBeLessThanOrEqual(outside);
    });

    it('gets one more after 100 ticks of waiting, and the extra one arrives too', () => {
        const play = fill();
        const { start } = play.carrier(HOME + 1)!;
        // Nobody takes anything away.
        const other = play.carrier(BETWEEN + 6)!;
        play.set((game) => {
            game.carriers = game.carriers.map((carrier) =>
                carrier === other
                    ? {
                          ...carrier,
                          from: BETWEEN + 6,
                          to: BETWEEN + 5,
                          start: game.tick,
                          ticks: 150,
                      }
                    : carrier,
            );
        });
        play.until(() => play.game.tick === start + 99);
        expect(play.lying(BETWEEN)).toHaveLength(FLAG_ROOM);
        play.run(1);
        expect(play.lying(BETWEEN)).toHaveLength(FLAG_ROOM + 1);
        expect(play.carrier(HOME + 1)).toMatchObject({ load: null });

        play.until(() => play.delivered() + play.stock('boards') === 44);
        expect(play.delivered()).toBe(12);
    });

    it('lets the headquarters put out no more than 8', () => {
        const play = new Play()
            .road(HOME, ...Array<number>(20).fill(EAST))
            .run(1)
            .send(HOME + 20, 'boards', 12)
            .run(1);

        expect(play.lying(HOME)).toHaveLength(FLAG_ROOM);
        expect(play.stock('boards')).toBe(44 - FLAG_ROOM);
        expect(play.game.orders[0]).toHaveLength(12 - FLAG_ROOM);
    });
});

describe('an order', () => {
    it('waits for stock and for a way, without holding up the rest', () => {
        const noWay = at(40, 40);
        const play = new Play()
            .give('flag', noWay)
            .road(HOME, EAST, EAST)
            .run(100)
            .send(HOME + 2, 'coins')
            .send(noWay, 'stone')
            .send(HOME + 2, 'boards')
            .run(300);

        expect(play.delivered('boards')).toBe(1);
        expect(play.stock('stone')).toBe(68);
        expect(play.game.orders[0]).toMatchObject([
            { kind: kind('coins'), road: HOME + 1 },
            { kind: kind('stone'), road: -1 },
        ]);

        play.set((game) => changeStock(game, 0, 'coins', 1)).run(300);
        expect(play.delivered('coins')).toBe(1);
    });

    it.each([
        ['no flag', HOME + 1, 'flag is not here'],
        ['the flag of another player', HOME_2, 'flag is not yours'],
        [
            'the flag of the headquarters',
            HOME,
            'flag belongs to a headquarters',
        ],
    ])('to %s is refused', (_, target, reason) => {
        const play = new Play().send(target).run(1);

        expect(play.refused).toEqual([{ player: 0, seq: 0, reason }]);
        expect(play.game.orders).toEqual([[], []]);
    });

    it('ends when its target is removed', () => {
        const target = at(40, 40);
        const play = new Play().give('flag', target).send(target).run(1);
        expect(play.game.orders[0]).toHaveLength(1);

        play.give('unflag', target).run(1);
        expect(play.game.orders[0]).toEqual([]);
        expect(play.stock('boards')).toBe(44);
    });
});

describe('without helpers', () => {
    it('a road waits, and gets its carrier when a helper comes home', () => {
        const play = new Play()
            .set((game) => changeStock(game, 0, 'helper', 1 - HELPERS))
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME, 3, 3)
            .run(1)
            .send(at(63, 59))
            .run(300);
        const waiting = at(62, 60);

        expect(play.stock('helper')).toBe(0);
        expect(play.game.carriers.map(({ road }) => road)).toEqual([HOME + 1]);
        expect(staffing(play.game, play.game.carriers, HOME + 1)).toBe(
            'staffed',
        );
        expect(staffing(play.game, play.game.carriers, waiting)).toBe(
            'waiting',
        );
        // A road without a carrier is no way.
        expect(play.game.orders[0]).toHaveLength(1);
        expect(play.game.goods).toEqual([]);

        play.give('unroad', HOME + 1).run(1);
        expect(play.game.carriers).toMatchObject([{ road: -1 }]);
        play.until(() => play.delivered() === 1);
        expect(play.game.carriers.map(({ road }) => road)).toEqual([waiting]);
        expect(play.stock('helper')).toBe(0);
    });
});

describe('when a road is removed', () => {
    it('its carrier takes his load home, and it goes again when there is a way', () => {
        const target = HOME + 6;
        const play = new Play()
            .road(HOME, ...Array<number>(6).fill(EAST))
            .send(target)
            .until((play) => play.carrier(HOME + 3)?.to === HOME + 4)
            .give('unroad', HOME + 3)
            .run(1);
        expect(play.game.carriers).toMatchObject([
            { road: -1, goal: -1, load: { target } },
        ]);

        play.until(() => play.game.carriers.length === 0);
        expect(play.stock('helper')).toBe(HELPERS);
        expect(play.stock('boards')).toBe(44);
        expect(play.game.orders[0]).toMatchObject([{ target, road: -1 }]);

        play.road(HOME, ...Array<number>(6).fill(EAST)).until(
            (play) => play.delivered() === 1,
        );
        expect(play.stock('boards')).toBe(43);
    });

    it('its carrier walks over land that can be walked, around what is in the way', () => {
        // A river with one ford, and a row of trees with one gap.
        const ford = at(50, 66);
        const gap = at(55, 62);
        const play = new Play((map) => {
            for (let i = 0; i < SIZE; i++) {
                map.water[at(i, 66)] = 11;
                map.resource[at(55, i)] = RESOURCE.timber;
            }

            map.water[ford] = 0;
            map.resource[gap] = RESOURCE.none;
        });
        const between = at(50, 63);
        const north = Array.from({ length: 11 }, (_, i) => (i % 2 ? 5 : 6));
        play.road(HOME, EAST, EAST, ...north).run(1);
        play.road(between, ...Array<number>(9).fill(EAST)).run(1000);
        expect(play.refused).toEqual([]);
        expect(play.carrier(ford + 2)).toMatchObject({ to: ford + 2 });

        play.give('unflag', between);
        const steps: number[] = [];
        play.run(1500, () => {
            for (const { from, to } of play.game.carriers) {
                expect(play.game.map.water[to]).toBeLessThanOrEqual(10);
                expect(play.game.map.resource[to]).toBe(RESOURCE.none);
                steps.push(from, to);
            }
        });
        expect(steps).toEqual(expect.arrayContaining([ford, gap]));
        expect(play.game.carriers).toEqual([]);
        expect(play.stock('helper')).toBe(HELPERS);
    });

    it('its carrier walks around a wall of rock that is too steep', () => {
        // Too steep to climb from the west, except at one place.
        const gap = at(52, 63);
        const play = new Play((map) => {
            for (let row = 0; row < SIZE; row++) {
                for (let column = 64; column < SIZE; column++) {
                    map.height[at(row, column)] += STEEPEST + 1;
                }
            }

            map.height[gap + 1] -= 1;
        });
        const north = Array.from({ length: 9 }, (_, i) => (i % 2 ? 5 : 6));
        play.road(HOME, EAST, EAST, ...north).run(1);
        play.road(gap, ...Array<number>(9).fill(EAST)).run(1000);
        expect(play.refused).toEqual([]);
        expect(play.game.carriers).toHaveLength(2);

        play.give('unflag', gap);
        play.run(1500, () => {
            const { height } = play.game.map;

            for (const { from, to } of play.game.carriers) {
                expect(Math.abs(height[to] - height[from])).toBeLessThanOrEqual(
                    STEEPEST,
                );
            }
        });
        expect(play.stock('helper')).toBe(HELPERS);
    });

    it('a helper on his way there turns back', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, EAST, EAST)
            .run(30)
            .give('unroad', HOME + 1)
            .run(1);
        // Both are on the first road, and the second one is out of reach.
        expect(play.game.carriers.map(({ road }) => road)).toEqual([-1, -1]);
        play.run(200);
        expect(play.stock('helper')).toBe(HELPERS);
        expect(staffing(play.game, play.game.carriers, HOME + 3)).toBe(
            'unreachable',
        );
    });

    it('goods without a way wait, and go on when there is one', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, ...Array<number>(8).fill(EAST))
            .run(400)
            .send(HOME + 10, 'boards', 3)
            .until((play) => play.lying(HOME + 2).length === 2)
            .give('unroad', HOME + 6)
            .run(300);

        expect(play.lying(HOME + 2)).toMatchObject([
            { road: -1 },
            { road: -1 },
        ]);
        play.road(HOME + 2, 2, ...Array<number>(7).fill(EAST), 6).until(
            (play) => play.delivered() === 3,
        );
        expect(play.refused).toEqual([]);
    });
});

describe('when a flag is removed', () => {
    it('the goods on it are back in the headquarters at once, and go again', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, ...Array<number>(8).fill(EAST))
            .run(400)
            .send(HOME + 10, 'boards', 3)
            .until((play) => play.lying(HOME + 2).length === 2);
        const before = play.stock('boards');
        play.give('unflag', HOME + 2).run(1);

        expect(play.stock('boards')).toBe(before + 2);
        expect(play.game.goods.every(({ at }) => at === HOME)).toBe(true);
        expect(play.game.carriers.map(({ road }) => road)).toEqual([-1, -1]);

        play.run(1000);
        expect(play.game.carriers).toEqual([]);
        expect(play.game.goods).toEqual([]);
        expect(play.stock('boards')).toBe(44);
        expect(play.game.orders[0]).toHaveLength(3);
        play.road(HOME, ...Array<number>(10).fill(EAST)).until(
            (play) => play.delivered() === 3,
        );
    });

    it('goods on their way to it come home and stay', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, EAST, EAST)
            .run(200)
            .send(HOME + 4, 'boards', 6)
            .until((play) => play.delivered() === 1)
            .give('unflag', HOME + 4)
            .run(1500);

        expect(play.stock('boards')).toBe(43);
        expect(play.game.goods).toEqual([]);
        expect(play.game.orders[0]).toEqual([]);
        expect(play.stock('helper')).toBe(HELPERS - 1);
    });
});

describe('when a flag splits a road', () => {
    // From the tick in which he takes the board to the one in which it arrives.
    it.each(Array.from({ length: 14 }, (_, i) => i * 10))(
        'both halves work, and the board arrives, %i ticks after he took it',
        (wait) => {
            const cut = HOME + 3;
            const play = new Play()
                .road(HOME, ...Array<number>(6).fill(EAST))
                .run(200)
                .send(HOME + 6)
                .until((play) => play.game.carriers[0].load !== null)
                .run(wait);
            const isDone = play.delivered() === 1;
            play.give('flag', cut).run(1);

            expect(play.game.carriers.map(({ road }) => road)).toEqual([
                HOME + 2,
                HOME + 5,
            ]);
            expect(isDone).toBe(wait >= 120);
            play.until(() => play.delivered() === 1).run(200);
            expect(play.game.carriers).toMatchObject([
                { from: HOME + 2, to: HOME + 2 },
                { from: HOME + 5, to: HOME + 5 },
            ]);
            expect(play.stock('helper')).toBe(HELPERS - 2);

            play.send(HOME + 6).until((play) => play.delivered() === 2);
        },
    );
});

/**
 * Two roads from the headquarters' flag to one target: straight on in 80 ticks,
 * or round through the south in 160. A bump makes its road one tick longer.
 */
describe('the cost of a way', () => {
    const target = HOME + 4;
    const straight = HOME + 2;
    const across = [EAST, EAST, EAST, EAST];
    const bumpOnStraight = HOME + 1;
    const bumpOnRound = at(63, 61);
    const twoWays = (bump: number | null, round = [2, 3, ...across, 5, 6]) =>
        new Play((map) => {
            if (bump !== null) {
                map.height[bump]++;
            }
        })
            .road(HOME, ...round)
            .run(700)
            .road(HOME, ...across);
    /** Which goods at the headquarters' flag take the straight road. */
    const areStraight = (play: Play) =>
        play.lying(HOME).map(({ road }) => road === straight);

    it.each([
        ['cheaper by one tick', bumpOnStraight, 2],
        ['as dear', null, 3],
        ['dearer by one tick', bumpOnRound, 3],
    ])(
        'counts 40 ticks for each waiting good: the other way is %s',
        (_, bump, onStraight) => {
            const play = twoWays(bump).run(200).send(target, 'boards', 3);
            play.run(1);

            // The third one finds two before it, which is 80 ticks.
            expect(play.refused).toEqual([]);
            expect(areStraight(play).filter(Boolean)).toHaveLength(onStraight);
            expect(play.lying(HOME)).toHaveLength(3);
            play.until(() => play.delivered() === 3);
        },
    );

    it('counts goods only where they enter the road', () => {
        const play = twoWays(null)
            .run(200)
            .set((game) => {
                const good = { player: 0, kind: 1, target: HOME };
                game.goods = Array.from({ length: 8 }, () => ({
                    ...good,
                    at: target,
                    since: game.tick,
                    road: straight,
                }));
            })
            .send(target)
            .run(1);

        expect(areStraight(play)).toEqual([true]);
    });

    it('counts goods that wait at flags further on', () => {
        const middle = HOME + 6;
        const end = HOME + 8;
        const play = twoWays(null)
            .run(200)
            // On from the target, and past it: 120 ticks more than through it.
            .road(target, EAST, EAST, EAST, EAST)
            .run(1)
            .road(HOME, 3, 3, 3, ...Array<number>(8).fill(EAST), 6, 6, 6)
            .run(1000);
        expect(play.refused).toEqual([]);
        const past = play.game.carriers.find(
            ({ road }) =>
                ![straight, middle].includes(road) && road > at(64, 0),
        )!.road;
        const wait = (count: number) =>
            play.set((game) => {
                game.goods = Array.from({ length: count }, () => ({
                    player: 0,
                    kind: 1,
                    target: end,
                    at: target,
                    since: game.tick,
                    road: middle,
                }));
            });

        // 160 ticks through the target, 280 past it: three goods are 120.
        wait(3).send(end, 'stone').run(1);
        expect(play.lying(HOME)).toMatchObject([{ road: straight }]);
        play.until(() => play.delivered('stone') === 1).run(1000);
        wait(4).send(end, 'stone').run(1);
        expect(play.lying(HOME)).toMatchObject([{ road: past }]);
    });

    it.each([
        ['cheaper by one tick', bumpOnStraight, false],
        ['as dear', null, true],
        ['dearer by one tick', bumpOnRound, true],
    ])(
        'counts 1,000 ticks while a carrier is on his way: the other way is %s',
        (_, bump, isStraight) => {
            const down = Array.from({ length: 25 }, (_, i) => (i % 2 ? 3 : 2));
            const up = down.map((step) => step + 3).toReversed();
            const play = twoWays(bump, [...down, ...across, ...up])
                .send(target)
                .run(1);

            expect(play.refused).toEqual([]);
            expect(play.game.carriers).toHaveLength(2);
            expect(areStraight(play)).toEqual([isStraight]);

            // He steps onto his road in tick 20, and the good chooses again.
            play.run(18);
            expect(areStraight(play)).toEqual([isStraight]);
            play.run(1);
            // In time to take it, or else he comes back for it.
            const { from, load } = play.carrier(straight)!;
            expect(from).toBe(HOME);
            expect(load ? [true] : areStraight(play)).toEqual([true]);
            play.until(() => play.delivered() === 1);
        },
    );

    it('does not count the good that chooses', () => {
        const play = twoWays(bumpOnStraight, [2, 2, EAST, EAST, 6, 6])
            .run(200)
            .send(target)
            .run(1);
        expect(areStraight(play)).toEqual([true]);

        // 81 ticks against 120. With itself it would be 121.
        play.give('flag', at(40, 40)).run(1);
        expect(areStraight(play)).toEqual([true]);
    });

    it('counts the goods that have just chosen again', () => {
        const play = new Play()
            .road(HOME, ...across)
            .run(200)
            .send(target, 'boards', 6)
            .run(1);
        const roads = () => {
            const isStraight = areStraight(play);
            const onStraight = isStraight.filter(Boolean).length;

            return [onStraight, isStraight.length - onStraight];
        };
        expect(roads()).toEqual([6, 0]);

        // Once his carrier is there, the round way is 160 ticks, the straight 80.
        play.road(HOME, 2, 3, ...across, 5, 6).run(1);
        const round = play.game.carriers.find(
            ({ road }) => road !== straight,
        )!.road;
        play.until(() => play.carrier(round)!.from === HOME);
        expect(roads()).toEqual([4, 2]);
    });

    it('is not looked at again in each tick', () => {
        const play = twoWays(null).run(200).send(target, 'boards', 4).run(1);
        const onRound = () => areStraight(play).filter((is) => !is).length;
        expect(onRound()).toBe(1);

        // One leaves on the straight road, so it is as cheap now.
        play.until(() => play.lying(HOME).length === 3).run(10);
        expect(onRound()).toBe(1);
        // Any change of the network makes them choose.
        play.give('flag', at(40, 40)).run(1);
        expect(onRound()).toBe(0);
    });
});

describe('a cut road', () => {
    // The board waits at the flag, or its carrier has it in his hands.
    it.each([
        ['waits for it', false],
        ['is on it', true],
    ])(
        'does not stop or double a good that %s when there is another way',
        (_, isCarried) => {
            const target = HOME + 4;
            const beyond = HOME + 8;
            const play = new Play()
                .road(HOME, EAST, EAST, EAST, EAST)
                .run(1)
                .road(HOME, 2, 3, EAST, EAST, EAST, EAST, 5, 6)
                .run(1)
                .road(target, EAST, EAST, EAST, EAST)
                .run(500)
                .send(target, 'logs')
                .send(beyond, 'boards', 7)
                .run(1);
            const before = play.stock('logs') + 1;
            const load = () => play.carrier(HOME + 2)?.load;

            if (isCarried) {
                play.until(() => load()?.kind === kind('logs'));
            }

            expect(
                play.lying(HOME).filter(({ road }) => road === HOME + 2).length,
            ).toBeGreaterThan(1);
            play.give('unroad', HOME + 2);
            play.until(
                () => play.delivered('logs') + play.delivered() === 8,
            ).run(2000);

            expect(play.refused).toEqual([]);
            expect(play.delivered('logs')).toBe(1);
            expect(play.stock('logs')).toBe(before - 1);
            expect(play.delivered()).toBe(7);
            expect(play.game.goods).toEqual([]);
        },
    );

    it('with eight goods at the headquarters does not stop another branch', () => {
        const south = at(63, 60);
        const play = new Play()
            .road(HOME, EAST, EAST, EAST, EAST)
            .run(1)
            .road(HOME, 2, 3)
            .run(200)
            .send(HOME + 4, 'boards', 12)
            .run(1);
        expect(play.lying(HOME)).toHaveLength(FLAG_ROOM);

        play.give('unroad', HOME + 2)
            .send(south, 'stone')
            .run(1);
        expect(play.lying(HOME)).toMatchObject([{ target: south }]);
        // He hears of it a tick later, walks to the flag and over the road.
        play.run(1 + 20 + 40);
        expect(play.delivered('stone')).toBe(1);
        expect(play.stock('boards')).toBe(44);
        expect(play.game.orders[0]).toHaveLength(12);
    });

    it.each([0, FLAG_ROOM])(
        'beyond the headquarters sends goods inside at once, past %i others',
        (others) => {
            const west = HOME - 4;
            const east = HOME + 4;
            const south = at(81, 60);
            const down = Array.from({ length: 20 }, (_, i) => (i % 2 ? 3 : 2));
            const play = new Play()
                .road(HOME, WEST, WEST, WEST, WEST)
                .run(1)
                .road(HOME, EAST, EAST, EAST, EAST)
                .run(1)
                .road(HOME, ...down)
                .run(1000)
                .set((game) => {
                    game.goods = [
                        {
                            player: 0,
                            kind: kind('boards'),
                            target: east,
                            at: west,
                            since: game.tick,
                            road: HOME - 2,
                        },
                    ];
                })
                .until((play) => play.carrier(HOME - 2)!.load !== null)
                .send(south, 'stone', others)
                .give('unroad', HOME + 2)
                .run(79);
            const lies = () => play.lying(HOME).filter((g) => g.kind === 1);
            expect(play.refused).toEqual([]);
            expect(play.lying(HOME)).toHaveLength(others);
            expect(play.stock('boards')).toBe(44);

            play.run(1);
            expect(lies()).toEqual([]);
            expect(play.stock('boards')).toBe(45);
            expect(play.game.orders[0]).toMatchObject([
                { target: east, road: -1 },
            ]);

            play.road(HOME, EAST, EAST, EAST, EAST);
            play.until(() => play.delivered() === 1).run(1000);
            expect(play.delivered()).toBe(1);
            expect(play.stock('boards')).toBe(44);
        },
    );
});

describe('a delivery that waits for the last helper', () => {
    it('finishes when a carrier comes home, without another change', () => {
        const play = new Play();

        // A long road in 26 parts, each with a side road to the south.
        for (let i = 1; i <= HELPERS / 2; i++) {
            play.road(HOME + i * 2 - 2, EAST, EAST);
            play.road(HOME + i * 2, 2, 3);
        }

        const last = HOME + HELPERS + 2;
        play.road(last - 2, EAST, EAST)
            .send(last)
            .run(1500);
        expect(play.refused).toEqual([]);
        expect(play.stock('helper')).toBe(0);
        expect(play.game.carriers).toHaveLength(HELPERS);
        expect(play.carrier(last - 1)).toBeUndefined();
        expect(play.game.orders[0]).toMatchObject([{ road: -1 }]);

        const side = play.game.carriers.find(({ road }) => road > at(62, 0))!;
        play.give('unroad', side.road);
        play.until(() => play.delivered() === 1);
        expect(play.carrier(last - 1)).toBeDefined();
        expect(play.stock('helper')).toBe(0);
    });
});

describe('a ring of full flags', () => {
    it('clears, and each extra good arrives once', () => {
        const start = HOME + 2;
        const roads = [
            [start, EAST, EAST, EAST, EAST, EAST, EAST],
            [start + 6, EAST, EAST, EAST, 2, 3, 2],
            [at(64, 72), 3, 2, 3, WEST, WEST, WEST],
            [at(67, 68), WEST, WEST, WEST, WEST, WEST, WEST],
            [at(67, 62), 6, 5, 6, 5, 6, 5],
        ];
        const play = new Play().road(HOME, EAST, EAST).run(1);
        const middles: number[] = [];

        for (const [node, ...steps] of roads) {
            play.road(node, ...steps).run(1);
            const { carriers } = play.game;
            middles.push(
                carriers.find(
                    ({ road }) => road !== HOME + 1 && !middles.includes(road),
                )!.road,
            );
        }

        const flags = roads.map(([node]) => node);
        play.run(1500);
        expect(play.refused).toEqual([]);

        // At each flag eight goods of a kind of their own want to go the same
        // way round, past the next flag to the one after it. Each carrier
        // brings one more, so nobody finds room.
        play.set((game) => {
            const goodFrom = (i: number) => ({
                kind: i,
                target: flags[(i + 2) % 5],
            });
            game.goods = flags
                .flatMap((at, i) =>
                    Array.from({ length: FLAG_ROOM }, () => ({
                        ...goodFrom(i),
                        player: 0,
                        at,
                        since: game.tick,
                        road: middles[i],
                    })),
                )
                .sort((a, b) => a.at - b.at);
            game.carriers = game.carriers.map((carrier) => {
                const i = middles.indexOf(carrier.road);

                return i === -1
                    ? carrier
                    : {
                          ...carrier,
                          load: goodFrom(i),
                          goal: flags[(i + 1) % 5],
                      };
            });
        });
        let most = 0;
        const count = () => flags.map((flag) => play.lying(flag).length);
        play.until(() => {
            most = Math.max(most, ...count());

            return (
                play.game.goods.length === 0 &&
                play.game.carriers.every(({ load }) => load === null)
            );
        }).run(1000);

        expect(most).toBeGreaterThan(FLAG_ROOM);
        expect(Array.from(play.game.delivered[0].slice(0, 6))).toEqual([
            9, 9, 9, 9, 9, 0,
        ]);
    });
});

/** One road of six steps to the east, which its carrier has reached. */
describe('a busy road', () => {
    const middle = HOME + 3;
    const target = HOME + 6;
    const long = Array<number>(6).fill(EAST);
    const built = () => new Play().road(HOME, ...long).run(1);

    /** Sends the carrier, who rests, on a walk of so many ticks. */
    const work = (play: Play, ticks: number, road = middle) =>
        play.set((game) => {
            game.carriers = game.carriers.map((carrier) =>
                carrier.road === road
                    ? {
                          ...carrier,
                          from: road - 1,
                          to: road,
                          start: game.tick + 1,
                          ticks,
                          goal: HOME,
                      }
                    : carrier,
            );
        });

    it.each([
        [480, false],
        [481, true],
    ])('that works %i of 600 ticks asks for a donkey: %s', (ticks, asks) => {
        const play = work(built().run(1000), ticks).run(ticks - 1);
        expect(play.isDonkeyRoad(middle)).toBe(false);
        play.run(1);
        expect(play.isDonkeyRoad(middle)).toBe(asks);
        expect(play.stock('donkey')).toBe(asks ? DONKEYS - 1 : DONKEYS);
        play.run(700);
        expect(play.isDonkeyRoad(middle)).toBe(asks);
        expect(play.stock('donkey')).toBe(asks ? DONKEYS - 1 : DONKEYS);
    });

    it('counts work in several parts, and forgets what is older than 600 ticks', () => {
        const play = built().run(1000);

        // 240 of every 340 ticks: at most 480 of any 600 in a row.
        for (let i = 0; i < 6; i++) {
            work(play, 240).run(340);
        }

        expect(play.isDonkeyRoad(middle)).toBe(false);
        // 240 of every 280 ticks.
        work(play, 240).run(280);
        work(play, 240).run(280);
        expect(play.isDonkeyRoad(middle)).toBe(false);
        work(play, 240).run(1);
        expect(play.isDonkeyRoad(middle)).toBe(true);
    });

    it('counts waiting with a load as work, and resting not', () => {
        const wait = (load: { kind: number; target: number } | null) =>
            built()
                .run(1000)
                .set((game) => {
                    // The flag is full, and nobody takes anything away.
                    game.goods = Array.from({ length: FLAG_ROOM }, () => ({
                        player: 0,
                        kind: 1,
                        target: HOME,
                        at: target,
                        since: 0,
                        road: -1,
                    }));
                    game.carriers = game.carriers.map((carrier) => ({
                        ...carrier,
                        from: load ? target : middle,
                        to: load ? target : middle,
                        start: load ? game.tick : 0,
                        ticks: load ? 481 : 0,
                        load,
                        goal: load ? target : -1,
                    }));
                })
                .run(481)
                .isDonkeyRoad(middle);

        expect(wait({ kind: 1, target: HOME + 20 })).toBe(true);
        expect(wait(null)).toBe(false);
    });

    it('counts the way back to the middle as work', () => {
        const play = built().run(1000);
        const { tick } = play.game;

        // One good at a time, so each round ends with that way: 60 of 240 ticks.
        while (play.game.tick < tick + 730) {
            const { from, to } = play.carrier(middle)!;

            if (from === to && play.lying(HOME).length === 0) {
                play.send(target);
            }

            play.run(1);
        }

        expect(play.delivered()).toBe(3);
        expect(play.isDonkeyRoad(middle)).toBe(true);
    });

    it('is judged when its carrier has been on it for 600 ticks, not before', () => {
        const play = built().flood(target);
        play.until(() => play.carrier(middle)!.from === HOME);
        const { tick } = play.game;
        play.run(598);
        expect(play.isDonkeyRoad(middle)).toBe(false);
        expect(staffing(play.game, play.game.carriers, middle)).toBe('staffed');
        play.run(1);
        expect(play.isDonkeyRoad(middle)).toBe(true);
        // With the tick in which he stepped onto it.
        expect(play.game.tick - tick + 1).toBe(600);
    });

    it('says that it is busy, and then that a donkey helps', () => {
        const play = work(built().run(1000), 481);
        const said: string[] = [];
        play.run(560, () =>
            said.push(staffing(play.game, play.game.carriers, middle)),
        );

        // The donkey is on the road when it has made the step from the door.
        expect(said.indexOf('busy')).toBe(480);
        expect(said.indexOf('helped')).toBe(500);
        expect(new Set(said.slice(500))).toEqual(new Set(['helped']));
    });

    it('is marked along its whole length, but not at its flags', () => {
        const play = work(built().road(HOME, WEST, WEST).run(1000), 481);
        play.run(481);
        const marked = [-2, -1, 0, 1, 2, 3, 4, 5, 6].filter((i) =>
            play.isDonkeyRoad(HOME + i),
        );
        expect(marked).toEqual([1, 2, 3, 4, 5]);
    });

    it('keeps its donkey when it is quiet', () => {
        const play = work(built().run(1000), 481).run(5000);
        const donkey = {
            player: 0,
            road: middle,
            from: middle,
            to: middle,
            load: null,
        };

        expect(play.isDonkeyRoad(middle)).toBe(true);
        expect(play.donkey(middle)).toMatchObject(donkey);
        expect(play.stock('donkey')).toBe(DONKEYS - 1);
        const { carriers } = play.game;
        play.run(100);
        // Nothing happens, so the page hears nothing.
        expect(play.game.carriers).toBe(carriers);
    });

    it('gets its donkey along other roads, and none before the donkey is there', () => {
        const north = [6, 6, 6, 6];
        const play = built().road(target, ...north);
        const side = at(59, 67);
        const seen: number[] = [];
        work(play.run(1000), 481, side).run(481);
        expect(play.donkey(side)).toMatchObject({ from: START, to: HOME });
        play.run(300, () => {
            const { to } = play.donkey(side)!;

            if (seen.at(-1) !== to) {
                seen.push(to);
            }
        });

        expect(seen).toEqual([
            ...Array.from({ length: 7 }, (_, i) => HOME + i),
            at(60, 67),
            side,
        ]);
    });

    it.each([2, 6, 11])(
        'of %i steps delivers at least 1.7 times as much with its donkey',
        (length) => {
            const end = HOME + length;
            const own = HOME + (length + 1 - ((length + 1) % 2)) / 2;
            const steps = Array<number>(length).fill(EAST);
            const play = new Play()
                .set((game) => changeStock(game, 0, 'donkey', -DONKEYS))
                .road(HOME, ...steps)
                .run(1)
                .flood(end)
                .run(1000);
            const deliveredIn = (ticks: number) => {
                const before = play.delivered();
                play.run(ticks);

                return play.delivered() - before;
            };
            expect(play.isDonkeyRoad(own)).toBe(true);
            const alone = deliveredIn(6000);

            play.set((game) => changeStock(game, 0, 'donkey', 1)).again();
            play.until(() => !!play.donkey(own)?.load);
            const together = deliveredIn(6000);

            expect(alone).toBeGreaterThan(10);
            expect(together / alone).toBeGreaterThanOrEqual(1.7);
            expect(play.game.orders[0].length).toBeGreaterThan(0);
        },
        60_000,
    );

    it('keeps its count in the half with its carrier when a flag splits it', () => {
        const play = work(built().run(1000), 481).run(400);
        // He walks between the second node and the third.
        play.give('flag', HOME + 4).run(80);
        const [own, other] = [HOME + 2, HOME + 5];
        expect(play.isDonkeyRoad(own)).toBe(false);
        play.run(1);
        expect(play.isDonkeyRoad(own)).toBe(true);
        expect(play.isDonkeyRoad(other)).toBe(false);
    });

    it('that finds no donkey changes nothing about its carriers', () => {
        const play = work(built().run(1000), 481)
            .set((game) => changeStock(game, 0, 'donkey', -DONKEYS))
            .run(480);
        const { carriers } = play.game;
        play.run(1);

        expect(play.isDonkeyRoad(middle)).toBe(true);
        expect(play.game.carriers).toBe(carriers);
    });

    it('does not make goods choose again when its donkey comes', () => {
        const play = built()
            .road(HOME, 2, 3, ...long, EAST, EAST, 5, 6)
            .run(1000);
        const round = play.game.carriers.find(({ road }) => road !== middle)!;
        work(play, 481)
            .run(481)
            .set((game) => {
                // By hand on the dearer road, whose carrier is far away.
                game.goods = [0, 1].map((since) => ({
                    player: 0,
                    kind: 1,
                    target,
                    at: HOME,
                    since,
                    road: round.road,
                }));
            });
        play.until(() => play.donkey(middle)!.from === HOME);
        expect(play.lying(HOME)).toMatchObject([
            { road: round.road },
            { road: round.road },
        ]);
    });

    it('is as dear as before while its donkey is still coming', () => {
        // Straight on in 120 ticks, or round through the south in 200.
        const play = built()
            .road(HOME, 2, 3, ...long, EAST, EAST, 5, 6)
            .run(1000);
        work(play, 481).run(481);
        expect(play.donkey(middle)).toMatchObject({ from: START });
        play.send(target, 'stone', 2).run(1);

        expect(play.donkey(middle)).toMatchObject({ from: START });
        expect(play.refused).toEqual([]);
        expect(play.lying(HOME)).toMatchObject([
            { road: middle },
            { road: middle },
        ]);
    });
});

describe('without donkeys', () => {
    it('busy roads keep asking, in the order of their middles, and get one that comes home', () => {
        const [first, second, third] = [HOME + 3, at(63, 61), at(64, 60)];
        const play = new Play()
            .set((game) => changeStock(game, 0, 'donkey', 1 - DONKEYS))
            // The last ones first, so the order of building does not count.
            .road(HOME, 3, 2, 3, 2, 3, 2)
            .run(1)
            .road(HOME, 2, 2, EAST, EAST)
            .run(1)
            .road(HOME, EAST, EAST, EAST, EAST, EAST, EAST)
            .run(1000);
        expect(play.refused).toEqual([]);
        const middles = play.game.carriers.map(({ road }) => road);
        expect(middles).toHaveLength(3);
        expect(middles[0]).toBe(first);
        expect(second).toBeLessThan(third);

        // All three get busy in one tick.
        play.set((game) => {
            game.carriers = game.carriers.map((carrier) => ({
                ...carrier,
                from: carrier.road,
                to: carrier.road + 1,
                start: game.tick + 1,
                ticks: 481,
                goal: HOME,
            }));
        }).run(600);
        expect(middles.map((node) => play.isDonkeyRoad(node))).toEqual([
            true,
            true,
            true,
        ]);
        const helped = () => middles.map((node) => !!play.donkey(node));
        expect(helped()).toEqual([true, false, false]);
        expect(play.stock('donkey')).toBe(0);
        play.run(1000);
        expect(helped()).toEqual([true, false, false]);
        expect(staffing(play.game, play.game.carriers, middles[1])).toBe(
            'busy',
        );

        // Nothing else changes until the donkey is home.
        play.give('unroad', middles[0]).run(2);
        expect(helped()).toEqual([false, false, false]);
        play.until(() => !!play.donkey(middles[1]));
        expect(helped()).toEqual([false, true, false]);
        play.give('unroad', middles[1]);
        play.until(() => !!play.donkey(middles[2]));
        expect(play.stock('donkey')).toBe(0);
    });
});

/** A road of six steps that never rests, with its donkey. */
describe('a donkey', () => {
    const middle = HOME + 3;
    const target = HOME + 6;
    const helped = (goods = 2000) => {
        const play = new Play()
            .road(HOME, EAST, EAST, EAST, EAST, EAST, EAST)
            .run(1)
            .flood(target, goods);

        return play.until(() => !!play.donkey(middle)?.load);
    };
    /** Both rest, and nothing is on its way. */
    const rested = () => {
        const play = helped(60);

        return play
            .until(() => play.delivered() === 60)
            .run(200)
            .set(() => {});
    };
    const lie = (play: Play, ...flags: number[]) =>
        play.set((game) => {
            game.goods = flags.map((flag, i) => ({
                player: 0,
                kind: i,
                target: flag === HOME ? target : HOME,
                at: flag,
                since: game.tick + i - flags.length,
                road: middle,
            }));
        });
    const both = (play: Play) => [play.carrier(middle)!, play.donkey(middle)!];

    it.each([
        ['at home', [HOME], [-1, 0]],
        ['at the target', [target], [1, 0]],
        ['at home, then at the target', [HOME, target], [-1, 1]],
        ['at the target, then at home', [target, HOME], [1, -1]],
        ['twice at home, then at the target', [HOME, HOME, target], [-1, -1]],
    ])(
        'goes for the next good, never for the one the carrier is on his way to: %s',
        (_, flags, ways) => {
            const pair = both(lie(rested(), ...flags).run(1));

            expect(pair.map(({ to }) => to - middle)).toEqual(ways);
        },
    );

    it('goes for a good at the flag to which the carrier brings another one', () => {
        const play = lie(rested(), target);
        play.set((game) => {
            game.carriers = both(play).map((one) =>
                one.kind === DONKEY
                    ? one
                    : {
                          ...one,
                          to: middle + 1,
                          start: game.tick,
                          ticks: 20,
                          load: { kind: 5, target },
                          goal: target,
                      },
            );
        }).run(1);

        expect(play.donkey(middle)).toMatchObject({
            to: middle + 1,
            goal: target,
        });
    });

    it('leaves a good to the carrier who comes for it, also when it is there first', () => {
        const play = lie(rested(), target);
        play.set((game) => {
            // The donkey arrives with a load while he is still on his way.
            game.carriers = both(play).map((one) => ({
                ...one,
                from: one.kind === DONKEY ? target - 1 : middle,
                to: one.kind === DONKEY ? target : middle + 1,
                start: game.tick,
                ticks: one.kind === DONKEY ? 5 : 20,
                load: one.kind === DONKEY ? { kind: 5, target } : null,
                goal: target,
            }));
        }).run(6);

        expect(play.donkey(middle)).toMatchObject({
            to: target - 1,
            load: null,
        });
        expect(play.lying(target)).toHaveLength(1);
        play.until(() => play.carrier(middle)!.load !== null);
        expect(play.carrier(middle)).toMatchObject({ from: target });
    });

    it('and its carrier never walk for the same good', () => {
        const play = helped(60);
        let walks = 0;
        play.run(10_000, () => {
            const free = both(play).filter(
                (one) => one.road === middle && !one.load && one.goal !== -1,
            );
            const wanted = (flag: number) =>
                play.lying(flag).filter(({ road }) => road === middle).length;

            for (const { goal } of free) {
                walks++;
                expect(
                    free.filter((one) => one.goal === goal).length,
                ).toBeLessThanOrEqual(wanted(goal));
            }
        });
        expect(walks).toBeGreaterThan(1000);
        expect(play.delivered()).toBe(60);
    });

    it('takes its load home when its road is removed, and is in stock again', () => {
        const play = helped(20).run(30);
        const { load } = play.donkey(middle)!;
        expect(load).not.toBeNull();
        play.give('unroad', middle).run(1);

        expect(
            play.game.carriers.filter(({ kind }) => kind === DONKEY),
        ).toMatchObject([{ road: -1, goal: -1, load }]);
        play.until(() => play.game.carriers.length === 0);
        expect(play.stock('donkey')).toBe(DONKEYS);
        expect(play.stock('helper')).toBe(HELPERS);
        expect(play.stock('boards') + play.delivered()).toBe(44 + 20);
        expect(play.game.roads.some(Boolean)).toBe(false);

        // A new road in the same place starts from zero.
        play.road(HOME, EAST, EAST, EAST, EAST, EAST, EAST).run(500);
        expect(play.isDonkeyRoad(middle)).toBe(false);
        play.until(() => play.delivered() === 20);
    });

    it.each(Array.from({ length: 24 }, (_, i) => i * 10))(
        'stays with the half it is on when a flag splits its road, %i ticks after it took a load',
        (wait) => {
            const play = helped().run(wait);
            const { from, to } = play.donkey(middle)!;
            // On the new flag it belongs to the first half.
            const isWest = Math.max(from, to) <= middle;
            play.give('flag', middle).run(1);
            const [own, other] = isWest
                ? [HOME + 2, HOME + 5]
                : [HOME + 5, HOME + 2];

            // The middle of three steps is the second node from the west.
            expect(
                [1, 2, 3, 4, 5].filter((i) => play.isDonkeyRoad(HOME + i)),
            ).toEqual(isWest ? [1, 2] : [4, 5]);
            expect(play.donkey(own)).toBeDefined();
            expect(play.donkey(other)).toBeUndefined();
            expect(play.stock('donkey')).toBe(DONKEYS - 1);
            expect(play.carrier(own)).toBeDefined();
            expect(play.carrier(other)).toBeDefined();

            // The other half starts from zero, and is busy for 600 ticks then.
            play.run(598);
            expect(play.isDonkeyRoad(other)).toBe(false);
            play.until(() => play.isDonkeyRoad(other));
            const before = play.delivered();
            play.run(500);
            expect(play.delivered()).toBeGreaterThan(before);
        },
    );

    it.each([
        [HOME + 2, HOME + 4, HOME + 1],
        [HOME + 4, HOME + 2, HOME + 5],
    ])(
        'that is not there yet goes to the half with the old middle: flag at %i',
        (cut, own, other) => {
            const play = new Play()
                .road(HOME, EAST, EAST, EAST, EAST, EAST, EAST)
                .run(1)
                .flood(target)
                .until((play) => play.isDonkeyRoad(middle));
            expect(play.donkey(middle)).toMatchObject({ from: START });
            play.give('flag', cut).run(1);

            expect(play.donkey(own)).toMatchObject({ from: START });
            expect([own, other].map((node) => play.isDonkeyRoad(node))).toEqual(
                [true, false],
            );
            play.until(() => !!play.donkey(own)?.load);
        },
    );

    it('stays with its half when another road ends on its road', () => {
        const play = helped().until(
            (play) => play.donkey(middle)!.from > middle,
        );
        // From the south, and it places its own flag there.
        play.road(HOME, 2, 2, EAST, 6, 6).run(1);
        expect(play.refused).toEqual([]);
        expect(play.game.flags[middle]).toBe(0);
        expect(
            [1, 2, 3, 4, 5].filter((i) => play.isDonkeyRoad(HOME + i)),
        ).toEqual([4, 5]);
        expect(play.donkey(HOME + 5)).toBeDefined();
    });

    it('is not called to a road that no road connects any more', () => {
        const far = HOME + 5;
        const play = new Play()
            .set((game) => changeStock(game, 0, 'donkey', -DONKEYS))
            .road(HOME, EAST, EAST)
            .run(1)
            .road(HOME + 2, EAST, EAST, EAST, EAST, EAST, EAST)
            .run(1)
            .flood(HOME + 8)
            .until((play) => play.isDonkeyRoad(far))
            .give('unroad', HOME + 1)
            .run(1)
            .set((game) => changeStock(game, 0, 'donkey', 1))
            .again();
        expect(play.isDonkeyRoad(far)).toBe(true);
        expect(play.stock('donkey')).toBe(1);

        play.road(HOME, EAST, EAST).run(1);
        expect(play.donkey(far)).toMatchObject({ from: START });
    });

    it('is no way without a carrier', () => {
        const play = helped(20);
        play.until(() => play.donkey(middle)!.from > middle)
            .set((game) => {
                changeStock(game, 0, 'helper', -play.stock('helper'));
                game.carriers = game.carriers.filter(
                    ({ kind }) => kind === DONKEY,
                );
            })
            .again();
        expect(staffing(play.game, play.game.carriers, middle)).toBe('waiting');
        const { length } = play.game.orders[0];
        const before = play.delivered();
        play.run(1000);
        // It brings what it has, and rests.
        expect(play.delivered()).toBe(before + 1);
        expect(play.lying(HOME)).toEqual([]);
        expect(play.game.orders[0].length).toBeGreaterThanOrEqual(length);
        expect(play.donkey(middle)).toMatchObject({ from: middle, to: middle });
    });
});

describe('two players', () => {
    it('send goods at once, each on roads of their own', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .give('road', HOME_2, { player: 1, steps: [WEST, WEST] })
            .run(1);

        for (let i = 0; i < 5; i++) {
            play.send(HOME + 2, 'logs').give('send', HOME_2 - 2, {
                player: 1,
                kind: kind('stone'),
            });
        }

        play.run(700);
        expect(play.refused).toEqual([]);
        expect([play.delivered('logs'), play.delivered('stone')]).toEqual([
            5, 0,
        ]);
        expect([play.delivered('logs', 1), play.delivered('stone', 1)]).toEqual(
            [0, 5],
        );
        expect([play.stock('helper'), play.stock('helper', 1)]).toEqual([
            HELPERS - 1,
            HELPERS - 1,
        ]);
    });
});

it('a helper turns back in the middle of a road when a new one makes that shorter', () => {
    const far = HOME + 8;
    const corner = nodesAlong(SIZE, far, [3, 3, 3, 3, 3])[5];
    const [, middle] = nodesAlong(SIZE, corner, [2, 2]);
    const play = new Play()
        .road(HOME, 1, 1, 1, 1, 1, 1, 1, 1)
        .road(far, 3, 3, 3, 3, 3)
        .road(corner, 2, 2)
        .until((p) => p.carrier(middle)?.to === HOME + 1)
        // Back and along it are 1 + 8 steps, and onward there are 7 + 5.
        .road(HOME, 2, 2, 2, 2, 2, 1, 1, 1)
        .until((p) => p.carrier(middle)?.from === HOME + 1);

    expect(play.refused).toEqual([]);
    expect(play.carrier(middle)?.to).toBe(HOME);
});

describe('hundreds of walkers', () => {
    /** Two hundred roads in all directions from the headquarters, over hills. */
    const net = (): Game => {
        const map = meadow(SIZE, [START]);
        map.height.forEach((_, node) => {
            const column = node % SIZE;
            const row = (node - column) / SIZE;
            const isHome = Math.abs(row - 60) < 4 && Math.abs(column - 60) < 4;
            map.height[node] = isHome ? 10 : 10 + ((row * 5 + column * 3) % 7);
        });
        const game = createGame(1, map);
        const flags = new Set([HOME]);
        let count = 0;

        // The list grows on the way.
        for (const node of flags) {
            for (const direction of [1, 3, 4, 6]) {
                const steps = Array<number>(4).fill(direction);
                const { tick } = game;

                if (count < 200) {
                    const command = { tick, player: 0, seq: 0, node, steps };
                    enqueue(game, { ...command, type: 'road' });

                    if (step(game).length === 0) {
                        count++;
                        flags.add(nodesAlong(SIZE, node, steps)[4]);
                    }
                }
            }
        }

        return game;
    };

    it('take the cheapest ways, and of equal ones the one with the lowest nodes', () => {
        const game = net();
        game.stocks = [game.stocks[0].with(kind('helper'), 300)];
        const give = (type: Command['type'], node: number) =>
            enqueue(game, { tick: game.tick, player: 0, seq: 0, type, node });
        // Everyone who is missing leaves in this tick.
        give('flag', at(63, 59));

        for (let i = 0; i < 400; i++) {
            if (i % 7 === 3 && i > 60 && i < 200) {
                // Some must turn back in the middle of a road.
                const middles = [...roadsOf(game).keys()];
                give('unroad', middles[(i * 7) % middles.length]);
            }

            expect(step(game)).toEqual([]);
        }

        expect(game.carriers.length).toBeGreaterThan(150);
        // As it was when every node was searched for each step.
        expect(hash(game)).toBe(812_905_047);
    });
});

describe('the number of a carrier', () => {
    const ids = ({ carriers }: Game) =>
        carriers.map(({ id }) => id).sort((a, b) => a - b);

    it('goes on for all players together, and nobody gets it again', () => {
        const play = new Play()
            .road(HOME, EAST, EAST)
            .give('road', HOME_2, { player: 1, steps: [EAST, EAST] })
            .run(1);
        const { game } = play;
        expect(game.carriers.map(({ player, id }) => [player, id])).toEqual([
            [0, 0],
            [1, 1],
        ]);

        play.run(100).give('unroad', HOME + 1);
        play.run(100).road(HOME, EAST, EAST).run(1);
        expect(ids(game)).toEqual([1, 2]);
    });

    it('stays his from the door until he is home', () => {
        const play = new Play()
            .road(HOME, ...Array<number>(8).fill(EAST))
            .send(HOME + 8, 'boards', 12);
        const { game } = play;
        const last = new Map<number, Game['carriers'][number]>();
        const look = () => {
            const now = new Map(game.carriers.map((c) => [c.id, c]));

            for (const [id, { kind, from, to }] of now) {
                const before = last.get(id);
                // He goes on from a node of his last step, or he has just come out.
                expect(before ? [before.from, before.to] : [START]).toContain(
                    from,
                );
                expect(before?.kind ?? kind).toBe(kind);
                expect(before || to === HOME).toBeTruthy();
            }

            for (const [id, { to }] of last) {
                expect(now.has(id) || to === START).toBe(true);
            }

            last.clear();
            now.forEach((carrier, id) => last.set(id, carrier));
        };

        play.run(200, look);
        play.set((game) => {
            const nodes = nodesAlong(SIZE, HOME, Array(8).fill(EAST));
            game.roads = withDonkeyRoad(game.roads, nodes, true);
        });
        // Two flags in one tick, and later one half after the other goes.
        play.give('flag', HOME + 2)
            .give('flag', HOME + 5)
            .run(300, look);
        expect(ids(game)).toEqual([0, 1, 2, 3]);
        play.give('unroad', HOME + 6).run(37, look);
        play.give('unflag', HOME + 2).run(600, look);
        expect(ids(game)).toEqual([]);
        expect(play.refused).toEqual([]);
    });

    it('is the same in two browsers, and in a copy that goes on', () => {
        const played = (isTurned: boolean) => {
            const { map } = new Play().game;
            const game = createGame(1, map);
            const commands = [HOME, HOME_2].flatMap((node, player) =>
                [EAST, 3, 2].map((way, seq) => ({
                    tick: 5 * seq,
                    player,
                    seq,
                    type: 'road' as const,
                    node,
                    steps: [way, way],
                })),
            );
            (isTurned ? commands.toReversed() : commands).forEach((command) =>
                expect(enqueue(game, command)).toBeNull(),
            );

            return game;
        };
        const run = (game: Game, ticks: number) => {
            for (let i = 0; i < ticks; i++) {
                expect(step(game)).toEqual([]);
            }

            return game;
        };
        const [one, other] = [false, true].map((is) => run(played(is), 7));
        const copy = structuredClone(one);

        expect(ids(one)).toEqual([0, 1, 2, 3]);
        [one, other, copy].forEach((game) => run(game, 100));
        expect(ids(one)).toEqual([0, 1, 2, 3, 4, 5]);
        expect(other.carriers).toEqual(one.carriers);
        expect(copy.carriers).toEqual(one.carriers);
        expect([other.nextId, copy.nextId]).toEqual([6, 6]);
    });
});

describe('the fingerprint', () => {
    it('is the same for equal states, however they came to be', () => {
        const roads = [
            [HOME, EAST, EAST],
            [HOME, 3, 3],
            [HOME, 2, 2, 2],
        ];
        const played = (order: number[], isSplit: boolean) => {
            const play = new Play();

            for (const i of order) {
                const [node, ...steps] = roads[i];
                play.road(node, ...steps).run(17);
            }

            if (isSplit) {
                play.give('flag', HOME + 10).run(5);
                play.give('unflag', HOME + 10);
            }

            play.run(1000 - play.game.tick);

            return hash(play.game);
        };

        expect(played([2, 0, 1], false)).toBe(played([0, 1, 2], false));
        expect(played([1, 2, 0], true)).toBe(played([0, 1, 2], false));
    });

    it('does not tell in which order carriers on their way home are listed', () => {
        const walk = (isTurned: boolean) => {
            const play = new Play()
                .road(HOME, EAST, EAST, EAST)
                .run(1)
                .road(HOME, 3, 3, 3)
                .run(200)
                .give('unroad', HOME + 1)
                .give('unroad', at(62, 60))
                .run(5);
            expect(play.game.carriers.map(({ road }) => road)).toEqual([
                -1, -1,
            ]);

            if (isTurned) {
                play.set(
                    (game) => (game.carriers = game.carriers.toReversed()),
                );
            }

            return hash(play.run(20).game);
        };

        expect(walk(true)).toBe(walk(false));
    });

    it('does not tell in which order carriers with different loads are listed', () => {
        const loads = [
            { kind: 1, target: HOME },
            { kind: 2, target: HOME },
            { kind: 2, target: HOME + 9 },
            // On a donkey.
            { kind: 1, target: HOME },
        ];
        const walk = (order: number[]) =>
            hash(
                new Play()
                    .set((game) => {
                        game.carriers = order.map((i, id) => ({
                            id,
                            kind: kind(i === 3 ? 'donkey' : 'helper'),
                            player: 0,
                            road: -1,
                            from: HOME + 9,
                            to: HOME + 8,
                            start: 0,
                            ticks: 20,
                            load: loads[i],
                            goal: -1,
                        }));
                    })
                    .run(30).game,
            );

        expect(walk([1, 0, 2])).toBe(walk([0, 1, 2]));
        expect(walk([0, 2, 1])).toBe(walk([0, 1, 2]));
        expect(walk([3, 0])).toBe(walk([0, 3]));
    });

    it('does not tell which numbers carriers have', () => {
        const { game } = new Play().road(HOME, EAST, EAST).run(100);
        const carriers = game.carriers.map((c) => ({ ...c, id: c.id + 5 }));

        expect(carriers).toHaveLength(1);
        expect(hash({ ...game, carriers, nextId: 9 })).toBe(hash(game));
    });

    it('does not tell in which order goods for different roads are listed', () => {
        const lie = (middles: number[]) =>
            hash(
                new Play()
                    .road(HOME, ...Array<number>(6).fill(EAST))
                    .run(1)
                    .road(HOME, 2, 3)
                    .run(300)
                    .set((game) => {
                        game.goods = middles.map((road) => ({
                            player: 0,
                            kind: 1,
                            target: HOME + 6,
                            at: HOME,
                            since: 0,
                            road,
                        }));
                    })
                    .send(at(63, 60))
                    .run(1).game,
            );

        expect(lie([at(62, 61), HOME + 3])).toBe(lie([HOME + 3, at(62, 61)]));
    });

    it('does not tell what a carrier did more than 600 ticks ago', () => {
        const rest = (goods: number) => {
            const play = new Play()
                .road(HOME, EAST, EAST, EAST, EAST)
                .run(1000)
                .set((game) => {
                    game.goods = Array.from({ length: goods }, () => ({
                        player: 0,
                        kind: 0,
                        target: HOME,
                        at: HOME + 4,
                        since: 0,
                        road: HOME + 2,
                    }));
                })
                .run(500);
            const worked = [...play.game.shifts.values()][0].worked;
            // What came home is in stock, which is not what this is about.
            play.set((game) => changeStock(game, 0, 'logs', -goods));

            return { play, worked };
        };
        const [busy, quiet] = [rest(2), rest(0)];
        expect(busy.worked).toBeGreaterThan(quiet.worked);
        expect(hash(busy.play.game)).not.toBe(hash(quiet.play.game));
        expect(hash(busy.play.run(600).game)).toBe(
            hash(quiet.play.run(600).game),
        );
    });

    it('does not tell in which order roads were watched', () => {
        const { game } = new Play()
            .road(HOME, EAST, EAST)
            .road(HOME, 3, 3)
            .run(300);
        const turned = { ...game, shifts: new Map([...game.shifts].reverse()) };

        expect(game.shifts.size).toBe(2);
        expect(hash(turned)).toBe(hash(game));
    });

    it('covers everything about carriers, goods, orders and deliveries', () => {
        const play = new Play()
            .road(HOME, ...Array<number>(6).fill(EAST))
            .run(200)
            .send(HOME + 6, 'boards', 4)
            .send(HOME + 6, 'coins')
            .until((play) => play.delivered() === 1)
            .until((play) => play.game.carriers[0].load !== null);
        const { game } = play;
        const [carrier] = game.carriers;
        const fields = Object.keys(carrier).filter((key) => key !== 'id');
        const [good] = game.goods;
        const [order] = game.orders[0];
        const [[road, shift]] = game.shifts;
        const changes: Partial<Game>[] = [
            ...fields.map((key) => ({
                carriers: [
                    {
                        ...carrier,
                        [key]:
                            key === 'load'
                                ? null
                                : carrier[key as 'player'] + 1,
                    },
                ],
            })),
            {
                carriers: [{ ...carrier, load: { ...carrier.load!, kind: 7 } }],
            },
            {
                carriers: [
                    { ...carrier, load: { ...carrier.load!, target: 7 } },
                ],
            },
            ...Object.keys(good).map((key) => ({
                goods: game.goods.with(0, {
                    ...good,
                    [key]: good[key as 'player'] + 1,
                }),
            })),
            ...Object.keys(order).map((key) => ({
                orders: [[{ ...order, [key]: order[key as 'kind'] + 1 }], []],
            })),
            { orders: [[], [order]] },
            { delivered: game.delivered.toReversed() },
            { shifts: new Map() },
            { shifts: new Map([[road + 1, shift]]) },
            ...[
                { ticks: shift.ticks + 1 },
                { worked: shift.worked + 1 },
                { each: shift.each.with(599, 1 - shift.each[599]) },
            ].map((change) => ({
                shifts: new Map([[road, { ...shift, ...change }]]),
            })),
        ];
        const all = new Set([
            hash(game),
            ...changes.map((change) => hash({ ...game, ...change })),
        ]);

        expect(changes).toHaveLength(9 + 2 + 6 + 3 + 2 + 5);
        expect(all.size).toBe(changes.length + 1);
    });
});
