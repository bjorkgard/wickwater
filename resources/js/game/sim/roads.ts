import {
    flagOf,
    headquartersAt,
    isConnected,
    landRefusal,
    STEEPEST,
} from './headquarters';
import { neighbour } from './map';
import type { GameMap, MapSize } from './map';

/** The player whose flag stands on each node, or -1. */
export type Flags = Int8Array<ArrayBuffer>;

/**
 * The directions in which roads leave each node, direction 1 in the lowest bit.
 * Roads meet only at flags, so this says it all: a node in the middle of a road
 * has two of them, and a flag has one for each of its roads. In the middle of a
 * donkey road every node has one more bit.
 */
export type Roads = Uint8Array<ArrayBuffer>;

/** What the rules look at. */
export interface Network {
    map: GameMap;
    flags: Flags;
    roads: Roads;
}

/** Why the rules say no. The page has words for each. */
export type RuleRefusal =
    | 'node is in water'
    | 'ground is not firm'
    | 'timber is in the way'
    | 'stone is in the way'
    | 'headquarters is in the way'
    | 'land is not connected'
    | 'flag is already here'
    | 'flag is too close'
    | 'flag is not here'
    | 'flag is not yours'
    | 'flag belongs to a headquarters'
    | 'flag is in the way'
    | 'road is in the way'
    | 'road is not here'
    | 'road is not yours'
    | 'road is too short'
    | 'road is too long'
    | 'road is too steep'
    | 'road crosses itself'
    | 'road leaves the map';

/** Why there can be no road, and the node where it fails. */
export interface RoadRefusal {
    reason: RuleRefusal;
    node: number;
}

/** The most steps in one road. The search for one looks no further. */
export const LONGEST_ROAD = 100;

const SHORTEST_ROAD = 2;

/** The bit of a donkey road, above those of the six directions. */
const DONKEY_BIT = 1 << 6;

/** Ticks for one step on level ground or downhill. */
const STEP_TICKS = 20;

/** Ticks more for each decimeter uphill, so the steepest step takes 36. */
const CLIMB_TICKS = 1;

/** More ticks than any way takes. */
const NEVER = 0x7fffffff;

export function noFlags(size: MapSize): Flags {
    return new Int8Array(size * size).fill(-1);
}

export function noRoads(size: MapSize): Roads {
    return new Uint8Array(size * size);
}

/** Why nothing may be built on this ground, or null when it may. */
export function groundRefusal(map: GameMap, node: number): RuleRefusal | null {
    return (
        landRefusal(map, node) ??
        (headquartersAt(map, node) === -1 ? null : 'headquarters is in the way')
    );
}

/** Why this player may not place a flag here, or null when they may. */
export function flagRefusal(
    network: Network,
    player: number,
    node: number,
): RuleRefusal | null {
    const { map, flags } = network;
    const refusal = groundRefusal(map, node);

    if (refusal) {
        return refusal;
    }

    if (flags[node] !== -1) {
        return 'flag is already here';
    }

    for (let direction = 1; direction <= 6; direction++) {
        const next = neighbour(map.size, node, direction);

        if (next !== -1 && flags[next] !== -1) {
            return 'flag is too close';
        }
    }

    // On a road of the same player it splits that road in two.
    if (![-1, player].includes(roadOwner(network, node))) {
        return 'road is not yours';
    }

    return isConnected(map, player, node) ? null : 'land is not connected';
}

/** Why this player may not remove a flag here, or null when they may. */
export function unflagRefusal(
    { map, flags }: Network,
    player: number,
    node: number,
): RuleRefusal | null {
    return (
        ownFlagRefusal(flags, player, node) ??
        (node === flagOf(map.size, map.starts[player])
            ? 'flag belongs to a headquarters'
            : null)
    );
}

/** Why this is no flag of this player, or null when it is. */
function ownFlagRefusal(
    flags: Flags,
    player: number,
    node: number,
): RuleRefusal | null {
    if (flags[node] === -1) {
        return 'flag is not here';
    }

    return flags[node] === player ? null : 'flag is not yours';
}

/**
 * Why this player may not build a road from the flag at `start` along these
 * directions, or null when they may. Where it ends, a flag is placed if there
 * is none.
 */
export function roadRefusal(
    network: Network,
    player: number,
    start: number,
    steps: number[],
): RoadRefusal | null {
    const { map, flags } = network;
    const refusal = ownFlagRefusal(flags, player, start);

    if (refusal) {
        return { reason: refusal, node: start };
    }

    if (steps.length < SHORTEST_ROAD) {
        return { reason: 'road is too short', node: start };
    }

    const visited = new Set([start]);
    let node = start;

    for (const [i, direction] of steps.entries()) {
        const next = neighbour(map.size, node, direction);

        if (next === -1) {
            return { reason: 'road leaves the map', node };
        }

        const isEnd = i === steps.length - 1;
        const reason = visited.has(next)
            ? 'road crosses itself'
            : stepRefusal(network, player, node, next, isEnd);

        if (reason) {
            return { reason, node: next };
        }

        visited.add(next);
        node = next;
    }

    return null;
}

/** Why a road may not go on from one node to the next, or null when it may. */
function stepRefusal(
    network: Network,
    player: number,
    from: number,
    to: number,
    isEnd: boolean,
): RuleRefusal | null {
    const { height } = network.map;
    const refusal = isEnd
        ? endRefusal(network, player, to)
        : middleRefusal(network, to);

    if (refusal) {
        return refusal;
    }

    return Math.abs(height[to] - height[from]) > STEEPEST
        ? 'road is too steep'
        : null;
}

function endRefusal(
    network: Network,
    player: number,
    node: number,
): RuleRefusal | null {
    return network.flags[node] === -1
        ? flagRefusal(network, player, node)
        : ownFlagRefusal(network.flags, player, node);
}

function middleRefusal(
    { map, flags, roads }: Network,
    node: number,
): RuleRefusal | null {
    if (flags[node] !== -1) {
        return 'flag is in the way';
    }

    return roads[node] === 0 ? groundRefusal(map, node) : 'road is in the way';
}

/** Why this player may not remove the road through this node, or null. */
export function unroadRefusal(
    network: Network,
    player: number,
    node: number,
): RuleRefusal | null {
    const owner = roadOwner(network, node);

    if (owner === -1) {
        return 'road is not here';
    }

    return owner === player ? null : 'road is not yours';
}

/**
 * The player whose road goes through this node, or -1. At a flag roads end, and
 * none goes through.
 */
export function roadOwner(network: Network, node: number): number {
    const { map, flags } = network;
    const [steps] = flags[node] === -1 ? roadsAt(network, node) : [];

    return steps ? flags[endOf(map.size, node, steps)] : -1;
}

/**
 * The directions along every road from this node to the next flag. In the
 * middle of a road that gives its two parts.
 */
export function roadsAt(
    { map, flags, roads }: Network,
    node: number,
): number[][] {
    const found: number[][] = [];

    for (let first = 1; first <= 6; first++) {
        if (!(roads[node] & bit(first))) {
            continue;
        }

        const steps: number[] = [];
        let direction = first;
        let at = node;

        do {
            steps.push(direction);
            at = neighbour(map.size, at, direction);
            // Of the two ways out of a middle, the one it did not come from.
            const onward = roads[at] & ~bit(opposite(direction)) & ~DONKEY_BIT;
            direction = 32 - Math.clz32(onward);
        } while (flags[at] === -1);

        found.push(steps);
    }

    return found;
}

/** Whether this node lies in the middle of a donkey road. */
export function isDonkeyRoad(roads: Roads, node: number): boolean {
    return (roads[node] & DONKEY_BIT) !== 0;
}

/** Makes the road along these nodes a donkey road, or a road like others. */
export function withDonkeyRoad(
    roads: Roads,
    nodes: number[],
    isOne: boolean,
): Roads {
    const changed = roads.slice();

    for (const node of nodes.slice(1, -1)) {
        changed[node] &= ~DONKEY_BIT;
        changed[node] |= isOne ? DONKEY_BIT : 0;
    }

    return changed;
}

/** Every node on the way, with the first and the last one. */
export function nodesAlong(
    size: MapSize,
    start: number,
    steps: number[],
): number[] {
    const nodes = [start];

    for (const direction of steps) {
        nodes.push(neighbour(size, nodes[nodes.length - 1], direction));
    }

    return nodes;
}

/** The node where these directions lead. */
export function endOf(size: MapSize, start: number, steps: number[]): number {
    return nodesAlong(size, start, steps)[steps.length];
}

/** The network with this road, and with a flag where it ends. */
export function withRoad(
    { map, flags, roads }: Network,
    player: number,
    start: number,
    steps: number[],
): Network {
    const end = endOf(map.size, start, steps);

    return {
        map,
        flags: flags[end] === -1 ? flags.with(end, player) : flags,
        roads: toggled(map.size, roads, start, steps),
    };
}

/** The roads without the one through this node, or without all that end here. */
export function withoutRoadsAt(network: Network, node: number): Roads {
    return roadsAt(network, node).reduce(
        (roads, steps) => toggled(network.map.size, roads, node, steps),
        network.roads,
    );
}

/** Adds what is not there, and takes away what is. No new road has a donkey. */
function toggled(
    size: MapSize,
    roads: Roads,
    start: number,
    steps: number[],
): Roads {
    const changed = roads.slice();
    let node = start;

    for (const direction of steps) {
        const next = neighbour(size, node, direction);
        changed[node] ^= bit(direction);
        changed[node] &= ~DONKEY_BIT;
        changed[next] ^= bit(opposite(direction));
        changed[next] &= ~DONKEY_BIT;
        node = next;
    }

    return changed;
}

function bit(direction: number): number {
    return 1 << (direction - 1);
}

function opposite(direction: number): number {
    return ((direction + 2) % 6) + 1;
}

/** How long it takes to walk from one node to the next. */
export function walkingTicks(map: GameMap, from: number, to: number): number {
    const uphill = Math.max(0, map.height[to] - map.height[from]);

    return STEP_TICKS + uphill * CLIMB_TICKS;
}

/**
 * The road that takes the least time from the flag at `start` to `end`. When
 * several take the same time, it comes to each node from the lowest number.
 * When there is none, it tells what stops the way that gets nearest.
 */
export function findRoad(
    network: Network,
    player: number,
    start: number,
    end: number,
): { steps: number[] } | RoadRefusal {
    const { map, flags } = network;
    const { size, height } = map;
    const fromStart = ownFlagRefusal(flags, player, start);

    if (fromStart) {
        return { reason: fromStart, node: start };
    }

    if (start === end) {
        return { reason: 'road is too short', node: end };
    }

    if (distance(size, start, end) > LONGEST_ROAD) {
        return { reason: 'road is too long', node: end };
    }

    const atEnd = endRefusal(network, player, end);

    if (atEnd) {
        return { reason: atEnd, node: end };
    }

    // A* search. Totals are whole numbers, so the nodes that wait are simply
    // listed by theirs: the ticks so far and the least that is still to come.
    const ticks = new Int32Array(size * size).fill(NEVER);
    const before = new Int32Array(size * size);
    const waiting: number[][] = [];
    const wait = (node: number) => {
        const total =
            ticks[node] +
            distance(size, node, end) * STEP_TICKS +
            Math.max(0, height[end] - height[node]) * CLIMB_TICKS;
        (waiting[total] ??= []).push(node);
    };
    // The way that gets nearest to the end, for when none arrives.
    let nearest = start;
    const isNearer = (node: number) =>
        (distance(size, node, end) - distance(size, nearest, end) ||
            ticks[node] - ticks[nearest] ||
            node - nearest) < 0;

    ticks[start] = 0;
    wait(start);

    for (let total = 0; total < waiting.length; total++) {
        // Also those with the same total, because they may win a tie.
        if (total > ticks[end]) {
            break;
        }

        // The list may grow on the way. A node that got a lower total since
        // then is only looked at once more, which changes nothing.
        for (const node of waiting[total] ?? []) {
            if (isNearer(node)) {
                nearest = node;
            }

            for (let direction = 1; direction <= 6; direction++) {
                const next = neighbour(size, node, direction);

                if (
                    next === -1 ||
                    distance(size, start, next) + distance(size, next, end) >
                        LONGEST_ROAD
                ) {
                    continue;
                }

                const cost = ticks[node] + walkingTicks(map, node, next);

                if (
                    cost > ticks[next] ||
                    (cost === ticks[next] && node >= before[next]) ||
                    stepRefusal(network, player, node, next, next === end)
                ) {
                    continue;
                }

                before[next] = node;

                if (cost < ticks[next]) {
                    ticks[next] = cost;
                    wait(next);
                }
            }
        }
    }

    if (ticks[end] === NEVER) {
        return blockedAt(network, player, nearest, end);
    }

    const steps: number[] = [];

    for (let node = end; node !== start; node = before[node]) {
        steps.unshift(directionTo(size, before[node], node));
    }

    // It may wind so much that it gets too long, although the end is near.
    return steps.length > LONGEST_ROAD
        ? { reason: 'road is too long', node: end }
        : { steps };
}

/** What stops a way that got no nearer to the end than this node. */
function blockedAt(
    network: Network,
    player: number,
    from: number,
    end: number,
): RoadRefusal {
    const { size } = network.map;

    for (let direction = 1; direction <= 6; direction++) {
        const node = neighbour(size, from, direction);

        if (
            node !== -1 &&
            distance(size, node, end) < distance(size, from, end)
        ) {
            const isEnd = node === end;
            const reason = stepRefusal(network, player, from, node, isEnd);

            if (reason) {
                return { reason, node };
            }
        }
    }

    return { reason: 'road is too long', node: end };
}

function directionTo(size: MapSize, from: number, to: number): number {
    return [1, 2, 3, 4, 5, 6].find(
        (direction) => neighbour(size, from, direction) === to,
    )!;
}

/** Steps between two nodes when nothing is in the way. */
function distance(size: MapSize, a: number, b: number): number {
    const [rowA, rowB] = [Math.floor(a / size), Math.floor(b / size)];
    // Columns that lean with direction 2, so a step down changes only the row.
    const leanA = (a % size) - (rowA - (rowA % 2)) / 2;
    const leanB = (b % size) - (rowB - (rowB % 2)) / 2;
    const down = rowB - rowA;
    const along = leanB - leanA;

    return Math.max(Math.abs(down), Math.abs(along), Math.abs(down + along));
}
