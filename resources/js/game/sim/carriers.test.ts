import { describe, expect, it } from 'vite-plus/test';
import { FLAG_ROOM, staffing } from './carriers';
import { changeStock, createGame, enqueue, hash, step } from './engine';
import type { Command, CommandRefused, Game } from './engine';
import { KINDS } from './goods';
import type { Kind } from './goods';
import { RESOURCE } from './map';
import type { GameMap } from './map';
import { STEEPEST } from './headquarters';
import { walkingTicks } from './roads';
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
        return this.game.carriers.find(({ road }) => road === middle);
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
            .send(END, 'boards', 12);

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
        ];
        const walk = (order: number[]) =>
            hash(
                new Play()
                    .set((game) => {
                        game.carriers = order.map((i) => ({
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
        const [good] = game.goods;
        const [order] = game.orders[0];
        const changes: Partial<Game>[] = [
            ...Object.keys(carrier).map((key) => ({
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
        ];
        const all = new Set([
            hash(game),
            ...changes.map((change) => hash({ ...game, ...change })),
        ]);

        expect(changes).toHaveLength(8 + 2 + 6 + 3 + 2);
        expect(all.size).toBe(changes.length + 1);
    });
});
