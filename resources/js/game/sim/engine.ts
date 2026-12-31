import { adaptTraffic, order, runTraffic } from './carriers';
import type { Carrier, Order, Shift, WaitingGood } from './carriers';
import { GOODS, KINDS, startingStock } from './goods';
import type { Kind, Stock } from './goods';
import { flagOf, roomRefusal } from './headquarters';
import { encode } from './map';
import type { GameMap } from './map';
import { createRng, nextRandom } from './random';
import type { Rng } from './random';
import {
    flagRefusal,
    LONGEST_ROAD,
    noFlags,
    noRoads,
    roadRefusal,
    unflagRefusal,
    unroadRefusal,
    withoutRoadsAt,
    withRoad,
} from './roads';
import type { Flags, Roads, RuleRefusal } from './roads';

export const TICKS_PER_SECOND = 10;

const PLAYERS = 4;
const WIND_TICKS = 5 * TICKS_PER_SECOND;
const WIND_DIRECTIONS = 16;
const STRONGEST_WIND = 8;

// The hash reads 32 bits of every number, so nothing larger may enter.
const LIMIT_32_BIT = 0x100000000;

// The place in this list is used for sorting and hashing. Add new ones at the end.
const COMMAND_TYPES = [
    'mark',
    'flag',
    'unflag',
    'road',
    'unroad',
    'send',
] as const;

/** Only goods can be sent, and they come first in `KINDS`. */
const KINDS_TO_SEND = Object.keys(GOODS).length;

export interface Command {
    /** The tick that applies it. */
    tick: number;
    player: number;
    /** Orders the commands of one player within a tick. */
    seq: number;
    type: (typeof COMMAND_TYPES)[number];
    /** Any node in the middle of a road names that road. */
    node: number;
    /** Only for `road`: the directions from its start at `node` to its end. */
    steps?: number[];
    /** Only for `send`, which goes to `node`: the place of a good in `KINDS`. */
    kind?: number;
}

export interface Wind {
    /** Where it blows, in sixteenths of a turn clockwise from east. */
    direction: number;
    /** 0 is calm, 8 is a storm. */
    strength: number;
}

export interface Game {
    /** How many ticks have run, which is also the number of the next one. */
    tick: number;
    rng: Rng;
    wind: Wind;
    /** The node each player has marked, or -1. */
    marks: Int32Array<ArrayBuffer>;
    /** Every change makes a new array, so another one means other flags. */
    flags: Flags;
    /** New at every change, like `flags`. */
    roads: Roads;
    /** What the headquarters of each player holds. New at every change. */
    stocks: Stock[];
    /** Goods that each player ordered and that are still inside, in order. */
    orders: Order[][];
    /** Everyone on the roads. New at every change, like the two that follow. */
    carriers: Carrier[];
    /** The number of the carrier who is called next, whoever calls him. */
    nextId: number;
    /** The work on each road that is no donkey road, by its middle. */
    shifts: Map<number, Shift>;
    /** What lies at flags. */
    goods: WaitingGood[];
    /** How many of each of `KINDS` have reached the flags of each player. */
    delivered: Stock[];
    map: GameMap;
    /** Commands that wait for their tick, in the order they will be applied. */
    queue: Command[];
}

export type Refusal =
    | 'tick is not valid'
    | 'tick has passed'
    | 'player is unknown'
    | 'seq is not valid'
    | 'type is unknown'
    | 'node is off the map'
    | 'steps are not valid'
    | 'kind is not valid';

/** A command that the rules refused in its tick. It is not part of the game. */
export interface CommandRefused {
    player: number;
    seq: number;
    reason: RuleRefusal;
}

/** Throws an error that names the problem if a headquarters has no room. */
export function createGame(seed: number, map: GameMap): Game {
    const refusal = roomRefusal(map);

    if (refusal) {
        throw new Error(refusal);
    }

    const rng = createRng(seed);
    const flags = noFlags(map.size);
    map.starts.forEach((start, player) => {
        flags[flagOf(map.size, start)] = player;
    });

    return {
        tick: 0,
        rng,
        wind: {
            direction: nextRandom(rng) % WIND_DIRECTIONS,
            strength: nextRandom(rng) % (STRONGEST_WIND + 1),
        },
        marks: new Int32Array(PLAYERS).fill(-1),
        flags,
        roads: noRoads(map.size),
        stocks: map.starts.map(startingStock),
        orders: map.starts.map(() => []),
        carriers: [],
        nextId: 0,
        shifts: new Map(),
        goods: [],
        delivered: map.starts.map(() => new Int32Array(KINDS.length)),
        map,
        queue: [],
    };
}

/**
 * Returns why the command was refused, or null when it is accepted. The rules of
 * the game are checked later, in its tick, because the world may change first.
 */
export function enqueue(game: Game, command: Command): Refusal | null {
    const refusal = refusalOf(game, command);

    if (refusal) {
        return refusal;
    }

    const { tick, player, seq, type, node, steps, kind } = command;
    const kept: Command = { tick, player, seq, type, node };

    if (steps) {
        kept.steps = [...steps];
    }

    if (kind !== undefined) {
        kept.kind = kind;
    }

    const place = game.queue.findIndex((other) => compare(other, command) >= 0);

    if (place === -1) {
        game.queue.push(kept);
    } else if (compare(game.queue[place], command) !== 0) {
        game.queue.splice(place, 0, kept);
    }

    return null;
}

function refusalOf(game: Game, command: Command): Refusal | null {
    const { tick, player, seq, type, node, steps, kind } = command;

    if (!isWholeBelow(tick, LIMIT_32_BIT)) {
        return 'tick is not valid';
    }

    if (tick < game.tick) {
        return 'tick has passed';
    }

    if (!isWholeBelow(player, PLAYERS)) {
        return 'player is unknown';
    }

    if (!isWholeBelow(seq, LIMIT_32_BIT)) {
        return 'seq is not valid';
    }

    if (!COMMAND_TYPES.includes(type)) {
        return 'type is unknown';
    }

    if (!isWholeBelow(node, game.map.size * game.map.size)) {
        return 'node is off the map';
    }

    if (type === 'road' ? !areSteps(steps) : steps !== undefined) {
        return 'steps are not valid';
    }

    if (
        type === 'send'
            ? !isWholeBelow(kind ?? -1, KINDS_TO_SEND)
            : kind !== undefined
    ) {
        return 'kind is not valid';
    }

    return null;
}

/** Whether these are directions, and not too many. The rules do the rest. */
function areSteps(steps: unknown): boolean {
    return (
        Array.isArray(steps) &&
        steps.length <= LONGEST_ROAD &&
        // Spread, because `every` skips the holes in a list.
        [...steps].every((step) => isWholeBelow(step, 7) && step > 0)
    );
}

function isWholeBelow(value: number, limit: number): boolean {
    return Number.isInteger(value) && value >= 0 && value < limit;
}

function compare(a: Command, b: Command): number {
    return (
        a.tick - b.tick ||
        a.player - b.player ||
        a.seq - b.seq ||
        COMMAND_TYPES.indexOf(a.type) - COMMAND_TYPES.indexOf(b.type) ||
        a.node - b.node ||
        (a.kind ?? 0) - (b.kind ?? 0) ||
        compareSteps(a.steps ?? [], b.steps ?? [])
    );
}

function compareSteps(a: number[], b: number[]): number {
    const other = a.findIndex((step, i) => step !== b[i]);

    return a.length - b.length || (other === -1 ? 0 : a[other] - b[other]);
}

/** Runs exactly one tick. Returns what the rules refused, in order. */
export function step(game: Game): CommandRefused[] {
    const refused: CommandRefused[] = [];

    while (game.queue[0]?.tick === game.tick) {
        const command = game.queue.shift()!;
        const { map, flags, roads } = game;
        const reason = apply(game, command);

        if (game.flags !== flags || game.roads !== roads) {
            adaptTraffic(game, { map, flags, roads });
        }

        if (reason) {
            const { player, seq } = command;
            refused.push({ player, seq, reason });
        }
    }

    game.tick++;
    runTraffic(game);

    if (game.tick % WIND_TICKS === 0) {
        turnWind(game);
    }

    return refused;
}

/** Returns why the rules refused the command, or null when it is done. */
function apply(
    game: Game,
    { player, type, node, steps = [], kind = 0 }: Command,
): RuleRefusal | null {
    switch (type) {
        case 'mark':
            game.marks[player] = node;

            return null;
        case 'flag': {
            const refusal = flagRefusal(game, player, node);

            if (!refusal) {
                game.flags = game.flags.with(node, player);
            }

            return refusal;
        }
        case 'unflag': {
            const refusal = unflagRefusal(game, player, node);

            if (!refusal) {
                game.roads = withoutRoadsAt(game, node);
                game.flags = game.flags.with(node, -1);
            }

            return refusal;
        }
        case 'road': {
            const refusal = roadRefusal(game, player, node, steps);

            if (!refusal) {
                const { flags, roads } = withRoad(game, player, node, steps);
                game.flags = flags;
                game.roads = roads;
            }

            return refusal?.reason ?? null;
        }
        case 'unroad': {
            const refusal = unroadRefusal(game, player, node);

            if (!refusal) {
                game.roads = withoutRoadsAt(game, node);
            }

            return refusal;
        }
        case 'send': {
            // It needs a flag that the player could also remove.
            const refusal = unflagRefusal(game, player, node);

            if (!refusal) {
                order(game, player, { kind, target: node });
            }

            return refusal;
        }
    }
}

/**
 * Takes goods, people or donkeys out of the headquarters of a player when `by` is
 * below 0, and puts them in when it is above. Returns false and changes nothing
 * when there are too few.
 */
export function changeStock(
    game: Game,
    player: number,
    kind: Kind,
    by: number,
): boolean {
    const stock = game.stocks[player];
    const place = KINDS.indexOf(kind);
    const left = stock[place] + by;

    if (left < 0) {
        return false;
    }

    game.stocks = game.stocks.with(player, stock.with(place, left));

    return true;
}

/** Shifts direction and strength by at most one, so the wind never jumps. */
function turnWind({ rng, wind }: Game): void {
    const turn = (nextRandom(rng) % 3) - 1;
    const change = (nextRandom(rng) % 3) - 1;

    wind.direction =
        (wind.direction + turn + WIND_DIRECTIONS) % WIND_DIRECTIONS;
    wind.strength = Math.min(
        Math.max(wind.strength + change, 0),
        STRONGEST_WIND,
    );
}

/** A 32-bit fingerprint (FNV-1a) of the whole state, waiting commands included. */
export function hash(game: Game): number {
    const { tick, rng, wind, marks, flags, roads, stocks, queue, map } = game;
    const { orders, carriers, shifts, goods, delivered } = game;
    let result = 0x811c9dc5;

    const addByte = (byte: number) => {
        result = Math.imul(result ^ byte, 0x01000193);
    };
    const add = (value: number) => {
        for (let shift = 0; shift < 32; shift += 8) {
            addByte((value >>> shift) & 255);
        }
    };

    add(tick);
    rng.forEach(add);
    add(wind.direction);
    add(wind.strength);
    marks.forEach(add);
    flags.forEach((owner) => addByte(owner & 255));
    roads.forEach(addByte);
    stocks.forEach((stock) => stock.forEach(add));
    delivered.forEach((stock) => stock.forEach(add));

    for (const own of orders) {
        add(own.length);
        own.forEach((good) => [good.kind, good.target, good.road].forEach(add));
    }

    add(goods.length);

    for (const { player, kind, target, at, since, road } of goods) {
        [player, kind, target, at, since, road].forEach(add);
    }

    add(carriers.length);

    // Without `id` and `nextId`: no rule needs them, and equal states may differ in them.
    for (const {
        kind,
        player,
        road,
        from,
        to,
        start,
        ticks,
        load,
        goal,
    } of carriers) {
        [kind, player, road, from, to, start, ticks, goal].forEach(add);
        add(load?.kind ?? -1);
        add(load?.target ?? -1);
    }

    add(shifts.size);

    for (const [road, { ticks, worked, each }] of [...shifts].sort(
        ([a], [b]) => a - b,
    )) {
        [road, ticks, worked].forEach(add);
        each.forEach(addByte);
    }

    add(queue.length);

    for (const command of queue) {
        add(command.tick);
        add(command.player);
        add(command.seq);
        add(COMMAND_TYPES.indexOf(command.type));
        add(command.node);
        add(command.steps?.length ?? 0);
        command.steps?.forEach(add);
        add(command.kind ?? 0);
    }

    encode(map).forEach(addByte);

    return result >>> 0;
}
