import { changeStock } from './engine';
import type { Game } from './engine';
import { KINDS } from './goods';
import { flagOf, isConnected, STEEPEST } from './headquarters';
import { neighbour } from './map';
import type { GameMap } from './map';
import {
    groundRefusal,
    isDonkeyRoad,
    nodesAlong,
    roadsAt,
    walkingTicks,
    withDonkeyRoad,
} from './roads';
import type { Flags, Network, Roads } from './roads';

/** How many goods lie at a flag before carriers wait to put down more. */
export const FLAG_ROOM = 8;

/** Ticks that a carrier waits at a full flag. Then he puts his load down anyway. */
const PATIENCE = 100;

/** Ticks that a walker over land goes round to miss a tree, a stone or a wall. */
const DETOUR = 200;

/** Ticks that a good adds to a road by waiting for it, for those that choose. */
const QUEUE_TICKS = 40;

/** Ticks that a road costs more while its carrier is still on his way to it. */
const COMING_TICKS = 1000;

/** So many ticks are looked at to tell whether a road is busy. */
const WATCHED = 600;

/** A carrier who works more of them than this needs a donkey. */
const BUSY = 480;

const HELPER = KINDS.indexOf('helper');

/** The `kind` of a donkey among the carriers. */
export const DONKEY = KINDS.indexOf('donkey');

/** One good that is on its way. */
export interface Good {
    /** Its place in `KINDS`. */
    kind: number;
    /** The flag it goes to. That of the headquarters means back into the stock. */
    target: number;
}

/** A good that lies at a flag. */
export interface WaitingGood extends Good {
    player: number;
    at: number;
    /** The tick in which it was put down. */
    since: number;
    /** The road it waits for, by its middle, or -1 when it has no way. */
    road: number;
}

/** A good that is still to leave the headquarters. */
export interface Order extends Good {
    /** The road it will take first, or -1 when it has no way. */
    road: number;
}

/**
 * Someone who carries goods along one road, or is on his way there or home. A
 * donkey road has two: a man and a donkey.
 */
export interface Carrier {
    /**
     * His from the door of the headquarters until he is home, and then nobody's.
     * Only the drawing needs it, to find him again.
     */
    id: number;
    /** What he is in the stock, by its place in `KINDS`: a helper or a donkey. */
    kind: number;
    player: number;
    /** The node in the middle of his road, or -1 when he goes home. */
    road: number;
    /** The step he takes. Both are the same node while he stands. */
    from: number;
    to: number;
    /** The tick in which the step began, and how many it takes. */
    start: number;
    ticks: number;
    load: Good | null;
    /**
     * The end of his road where he takes his load or goes to fetch one, or -1.
     */
    goal: number;
}

/** How much the carrier of a road worked. Donkey roads need no such count. */
export interface Shift {
    /** How many ticks he has been on it. No more than `WATCHED` are counted. */
    ticks: number;
    /** In how many of the last `WATCHED` ticks he worked. */
    worked: number;
    /** 1 for each of them in which he did, at its number modulo `WATCHED`. */
    each: Uint8Array<ArrayBuffer>;
}

/** What lies between two flags. */
export interface Road {
    player: number;
    /** From one flag to the other, the lower number first. */
    nodes: number[];
    /** Names the road, because no other one goes through it. */
    middle: number;
}

/** A road as seen from one of its flags. */
interface Way {
    road: number;
    to: number;
    /** The first node after the flag. Of equal ways the lowest one wins. */
    next: number;
    ticks: number;
    /** What the same road takes from its other end. */
    back: number;
}

/** The cheapest walk to somewhere, and the lowest first node of equal ones. */
interface Walk {
    ticks: number;
    next: number;
}

/** What is known about all roads, until one of them changes. */
interface Ways {
    from: Map<number, Way[]>;
    /** For each flag from which someone walked, the walks to every other one. */
    walks: Map<number, Map<number, Walk>>;
    /** For each target, the least ticks from every flag, however busy roads are. */
    least: Map<number, Map<number, number>>;
}

/** A flag that a search has reached. */
interface Reached {
    flag: number;
    first: Way;
    ticks: number;
    /** With the least that is still to come. */
    total: number;
}

/** Finds the road that a good takes next. `own` is the one it waits for now. */
type Chooser = (at: number, target: number, own?: number) => number;

// All follow from their key, so they are no part of the game.
const knownRoads = new WeakMap<Flags, WeakMap<Roads, Map<number, Road>>>();
const knownWays = new WeakMap<Map<number, Road>, Ways>();
const knownStaff = new WeakMap<Carrier[], Map<number, Carrier>>();
// shortcut: found once for each map, like the land in headquarters.ts.
const knownLand = new WeakMap<GameMap, Map<number, number>[]>();

/** Every road by its middle, the lowest number first. */
export function roadsOf(network: Network): Map<number, Road> {
    const { map, flags, roads } = network;
    const known = knownRoads.get(flags)?.get(roads);

    if (known) {
        return known;
    }

    const found: Road[] = [];

    for (let node = 0; node < flags.length; node++) {
        const player = flags[node];

        if (player === -1 || roads[node] === 0) {
            continue;
        }

        for (const steps of roadsAt(network, node)) {
            const nodes = nodesAlong(map.size, node, steps);

            if (node < nodes[steps.length]) {
                const middle = nodes[nodes.length >> 1];
                found.push({ player, nodes, middle });
            }
        }
    }

    found.sort((a, b) => a.middle - b.middle);
    const list = new Map(found.map((road) => [road.middle, road]));
    knowRoads(network, list);

    return list;
}

/** The picture asks for the roads before and after a change in turn. */
function knowRoads({ flags, roads }: Network, list: Map<number, Road>): void {
    const known = knownRoads.get(flags) ?? new WeakMap();
    knownRoads.set(flags, known.set(roads, list));
}

function roadsOfPlayer(network: Network, player: number): Road[] {
    return [...roadsOf(network).values()].filter(
        (road) => road.player === player,
    );
}

/** The nodes on both sides of every node on these roads. */
function besideOn(roads: Road[]): (node: number) => number[] {
    const beside = new Map<number, number[]>();
    const add = (node: number, other: number) =>
        beside.set(node, [...(beside.get(node) ?? []), other]);

    for (const { nodes } of roads) {
        for (let i = 1; i < nodes.length; i++) {
            add(nodes[i - 1], nodes[i]);
            add(nodes[i], nodes[i - 1]);
        }
    }

    return (node) => beside.get(node) ?? [];
}

/** The least ticks from every node to the nearest goal. No way: left out. */
function ticksTo(
    goals: number[],
    beside: (node: number) => number[],
    cost: (from: number, to: number) => number,
): Map<number, number> {
    const ticks = new Map(goals.map((goal) => [goal, 0]));
    const open = [...goals];

    // The list grows on the way. A node is looked at again when it gets nearer.
    for (const node of open) {
        for (const before of beside(node)) {
            const total = ticks.get(node)! + cost(before, node);

            if (total < (ticks.get(before) ?? Infinity)) {
                ticks.set(before, total);
                open.push(before);
            }
        }
    }

    return ticks;
}

/** The first node on the cheapest way, the lowest of equals, or -1. */
function stepToward(
    from: number,
    ticks: Map<number, number>,
    beside: (node: number) => number[],
    cost: (from: number, to: number) => number,
): number {
    let best = -1;
    let least = Infinity;

    for (const node of beside(from)) {
        const total = cost(from, node) + (ticks.get(node) ?? Infinity);

        if (total < least || (total === least && node < best)) {
            best = node;
            least = total;
        }
    }

    return least === Infinity ? -1 : best;
}

/** The next node for someone who walks along roads to one of these flags, or -1. */
function stepAlong(network: Network, from: number, goals: number[]): number {
    const { map, flags } = network;
    const ways = waysOf(network);
    let best: Walk = { ticks: Infinity, next: -1 };
    const look = (walk: Walk) => {
        best = isShorter(walk, best) ? walk : best;
    };

    if (flags[from] !== -1) {
        const walks = walksFrom(ways, from);
        goals.forEach((goal) => look(walks.get(goal) ?? best));

        return best.next;
    }

    // Both ways out of the middle of a road.
    for (const steps of roadsAt(network, from)) {
        const nodes = nodesAlong(map.size, from, steps);
        const walks = walksFrom(ways, nodes[steps.length]);

        for (const goal of goals) {
            const onward = walks.get(goal)?.ticks ?? Infinity;
            look({ ticks: ticksAlong(map, nodes) + onward, next: nodes[1] });
        }
    }

    return best.next;
}

/** The cheapest walk along roads from this flag to every flag. No way: left out. */
function walksFrom({ from, walks }: Ways, start: number): Map<number, Walk> {
    const known = walks.get(start);

    if (known) {
        return known;
    }

    const found = new Map([[start, { ticks: 0, next: -1 }]]);
    const open = [start];

    // The list grows on the way, as in `ticksTo`.
    for (const flag of open) {
        const { ticks, next } = found.get(flag)!;

        for (const way of from.get(flag) ?? []) {
            const walk = {
                ticks: ticks + way.ticks,
                next: flag === start ? way.next : next,
            };

            if (isShorter(walk, found.get(way.to))) {
                found.set(way.to, walk);
                open.push(way.to);
            }
        }
    }

    walks.set(start, found);

    return found;
}

function isShorter(a: Walk, b?: Walk): boolean {
    return !b || (a.ticks - b.ticks || a.next - b.next) < 0;
}

function ticksAlong(map: GameMap, nodes: number[]): number {
    return nodes
        .slice(1)
        .reduce((sum, node, i) => sum + walkingTicks(map, nodes[i], node), 0);
}

/** The next node over land for someone who walks to his headquarters. */
function stepHome(map: GameMap, player: number, from: number): number {
    const start = map.starts[player];
    const flag = flagOf(map.size, start);

    // Through the door, not through a wall.
    if (from === flag) {
        return start;
    }

    const beside = (node: number) =>
        [1, 2, 3, 4, 5, 6]
            .map((direction) => neighbour(map.size, node, direction))
            .filter(
                (next) =>
                    next !== -1 &&
                    isConnected(map, player, next) &&
                    Math.abs(map.height[next] - map.height[node]) <= STEEPEST,
            );
    const cost = (a: number, b: number) =>
        walkingTicks(map, a, b) + (groundRefusal(map, a) ? DETOUR : 0);
    const known = knownLand.get(map) ?? [];
    knownLand.set(map, known);
    known[player] ??= ticksTo([flag], beside, cost);

    return stepToward(from, known[player], beside, cost);
}

function homeFlag({ map }: Network, player: number): number {
    return flagOf(map.size, map.starts[player]);
}

function waysOf(network: Network): Ways {
    const roads = roadsOf(network);
    const known = knownWays.get(roads);

    if (known) {
        return known;
    }

    const { map } = network;
    const from = new Map<number, Way[]>();

    for (const { nodes, middle } of roads.values()) {
        const turned = nodes.toReversed();

        for (const [along, other] of [
            [nodes, turned],
            [turned, nodes],
        ]) {
            const way: Way = {
                road: middle,
                to: other[0],
                next: along[1],
                ticks: ticksAlong(map, along),
                back: ticksAlong(map, other),
            };
            from.set(along[0], [...(from.get(along[0]) ?? []), way]);
        }
    }

    const ways = { from, walks: new Map(), least: new Map() };
    knownWays.set(roads, ways);

    return ways;
}

/** The least walking ticks from every flag to this one. No way: left out. */
function leastTo({ from, least }: Ways, target: number): Map<number, number> {
    const known = least.get(target);

    if (known) {
        return known;
    }

    const ticks = new Map([[target, 0]]);
    const open = [target];

    // The list grows on the way, as in `ticksTo`.
    for (const flag of open) {
        for (const { to, back } of from.get(flag) ?? []) {
            const total = ticks.get(flag)! + back;

            if (total < (ticks.get(to) ?? Infinity)) {
                ticks.set(to, total);
                open.push(to);
            }
        }
    }

    least.set(target, ticks);

    return ticks;
}

/** The man on each road that has one. A donkey alone makes no way. */
function staffOf(carriers: Carrier[]): Map<number, Carrier> {
    const known =
        knownStaff.get(carriers) ??
        new Map(
            carriers
                .filter(({ kind }) => kind !== DONKEY)
                .map((carrier) => [carrier.road, carrier]),
        );
    knownStaff.set(carriers, known);

    return known;
}

/** Whether he has not stepped onto his road yet. */
function isComing({ nodes }: Road, { from }: Carrier): boolean {
    return !nodes.includes(from);
}

/**
 * Finds the first road of the cheapest way for goods as they lie now. Only a road
 * with a carrier is a way, also while he is still coming.
 */
function chooser(game: Game): Chooser {
    const roads = roadsOf(game);
    const ways = waysOf(game);
    const staff = staffOf(game.carriers);
    const queues = new Map<number, number>();
    const queueAt = (flag: number, road: number) =>
        flag * game.flags.length + road;

    for (const { at, road } of game.goods) {
        const queue = queueAt(at, road);
        queues.set(queue, (queues.get(queue) ?? 0) + 1);
    }

    const cost = (flag: number, { road, ticks }: Way) => {
        const carrier = staff.get(road);

        return carrier
            ? ticks +
                  (queues.get(queueAt(flag, road)) ?? 0) * QUEUE_TICKS +
                  (isComing(roads.get(road)!, carrier) ? COMING_TICKS : 0)
            : Infinity;
    };

    return (at, target, own) => {
        if (at === target) {
            return -1;
        }

        // A* search. The flag with the least total is looked at first, and of
        // equal ones that with the lowest first node.
        const least = leastTo(ways, target);
        const reached = new Map<number, Reached>();
        const open: Reached[] = [];
        const reach = (flag: number, first: Way, ticks: number) => {
            const total = ticks + (least.get(flag) ?? Infinity);
            const next = { flag, first, ticks, total };
            const known = reached.get(flag);

            if (total < Infinity && (!known || isBefore(next, known))) {
                reached.set(flag, next);
                open.push(next);
            }
        };

        for (const way of ways.from.get(at) ?? []) {
            // No good is in its own way.
            const less = way.road === own ? QUEUE_TICKS : 0;
            reach(way.to, way, cost(at, way) - less);
        }

        while (open.length > 0) {
            const best = open.reduce((a, b) => (isBefore(b, a) ? b : a));
            open.splice(open.indexOf(best), 1);

            if (best.flag === target) {
                return best.first.road;
            }

            for (const way of ways.from.get(best.flag)!) {
                reach(way.to, best.first, best.ticks + cost(best.flag, way));
            }
        }

        return -1;
    };
}

function isBefore(a: Reached, b: Reached): boolean {
    return (a.total - b.total || a.first.next - b.first.next) < 0;
}

/** Puts a new good on the way. It leaves when it can. */
export function order(game: Game, player: number, good: Good): void {
    const home = homeFlag(game, player);
    const road = chooser(game)(home, good.target);
    const { kind, target } = good;

    game.orders = game.orders.with(player, [
        ...game.orders[player],
        { kind, target, road },
    ]);
}

/** Takes a good back into the stock. If its target still stands, it goes again. */
function takeIn(game: Game, player: number, good: Good): void {
    changeStock(game, player, KINDS[good.kind], 1);

    if (
        good.target !== homeFlag(game, player) &&
        game.flags[good.target] === player
    ) {
        order(game, player, good);
    }
}

/** In this order goods leave a flag. Equal ones cannot be told apart. */
function compareGoods(a: WaitingGood, b: WaitingGood): number {
    return (
        a.since - b.since ||
        a.at - b.at ||
        a.kind - b.kind ||
        a.target - b.target ||
        a.road - b.road
    );
}

/** The order in which carriers act. Equal ones differ only in `id`, which no rule sees. */
function compareCarriers(a: Carrier, b: Carrier): number {
    return (
        a.road - b.road ||
        a.player - b.player ||
        a.kind - b.kind ||
        a.to - b.to ||
        a.from - b.from ||
        a.start - b.start ||
        (a.load?.kind ?? -1) - (b.load?.kind ?? -1) ||
        (a.load?.target ?? -1) - (b.load?.target ?? -1)
    );
}

function putDown(game: Game, player: number, at: number, good: Good): void {
    const { kind, target } = good;
    const road = chooser(game)(at, target);

    game.goods = [
        ...game.goods,
        { player, kind, target, at, since: game.tick, road },
    ].sort(compareGoods);
}

function goodsAt(game: Game, flag: number): number {
    return game.goods.reduce((sum, { at }) => sum + (at === flag ? 1 : 0), 0);
}

/**
 * Brings carriers and goods in line after flags or roads have changed. `before`
 * is how the network was.
 */
export function adaptTraffic(game: Game, before: Network): void {
    const { flags, map } = game;
    const old = roadsOf(before);
    const roads = [...roadsOf(game).values()];
    /** A good whose target is gone goes home. */
    const aimed = <T extends Good>(player: number, good: T): T =>
        flags[good.target] === player
            ? good
            : { ...good, target: homeFlag(game, player) };

    const shifts: Game['shifts'] = new Map();

    const carriers = game.carriers.map((carrier): Carrier => {
        const { player, from, to } = carrier;
        const load = carrier.load && aimed(player, carrier.load);
        const was = old.get(carrier.road)?.nodes ?? [];
        // The same road, its two halves when it was cut in two, or none. He
        // keeps the half he is on, or else the one with the old middle.
        const left = roads.filter(({ middle }) => was.includes(middle));
        const own =
            left.find(({ nodes }) =>
                [from, to].every((n) => nodes.includes(n)),
            ) ?? left.find(({ nodes }) => nodes.includes(carrier.road));
        const ends = own ? endsOf(own) : [];

        if (
            !own ||
            (!own.nodes.includes(to) && stepAlong(game, to, ends) === -1)
        ) {
            return { ...carrier, load, road: -1, goal: -1 };
        }

        const shift = game.shifts.get(carrier.road);

        if (shift && carrier.kind !== DONKEY) {
            shifts.set(own.middle, shift);
        }

        // At a new flag he hands over what he meant to take further. What he
        // meant to fetch is looked for again.
        const goal = ends.includes(carrier.goal)
            ? carrier.goal
            : load
              ? ends.find((end) => before.flags[end] === -1)!
              : -1;

        return { ...carrier, load, road: own.middle, goal };
    });
    game.carriers = carriers.sort(compareCarriers);
    game.shifts = shifts;
    cutDonkeyRoad(game, before);

    const lost = game.goods.filter(({ at }) => flags[at] === -1);
    game.goods = game.goods
        .filter(({ at }) => flags[at] !== -1)
        .map((good) => aimed(good.player, good))
        .sort(compareGoods);
    game.orders = game.orders.map((orders, player) =>
        orders.filter(({ target }) => flags[target] === player),
    );
    lost.forEach((good) => takeIn(game, good.player, good));
    map.starts.forEach((_, player) => {
        callCarriers(game, player);
        chooseAgain(game, player);
    });
}

function endsOf({ nodes }: Road): number[] {
    return [nodes[0], nodes[nodes.length - 1]];
}

/**
 * A donkey road that a new flag has cut in two goes on as one half: that of its
 * donkey, or else the one with the old middle.
 */
function cutDonkeyRoad(game: Game, before: Network): void {
    const { flags, carriers } = game;
    const cut = flags.findIndex(
        (player, node) => player !== -1 && isDonkeyRoad(before.roads, node),
    );
    const was = [...roadsOf(before).values()].find(({ nodes }) =>
        nodes.includes(cut),
    );

    if (!was) {
        return;
    }

    const halves = [...roadsOf(game).values()].filter(({ middle }) =>
        was.nodes.includes(middle),
    );
    const own =
        halves.find(({ middle }) =>
            carriers.some((c) => c.kind === DONKEY && c.road === middle),
        ) ?? halves.find(({ nodes }) => nodes.includes(was.middle))!;
    markRoad(game, was, false);
    markRoad(game, own, true);
}

function markRoad(game: Game, { nodes }: Road, isDonkeys: boolean): void {
    const list = roadsOf(game);
    game.roads = withDonkeyRoad(game.roads, nodes, isDonkeys);
    // The roads are the same, so all that is known about them stays.
    knowRoads(game, list);
}

/**
 * Every road that can be reached by roads calls who it needs, as long as there
 * are any: a helper, and a donkey when it is a donkey road.
 */
function callCarriers(game: Game, player: number): void {
    const { map } = game;
    const start = map.starts[player];
    const home = homeFlag(game, player);
    const reached = reachedBy(game, player);
    const called: Carrier[] = [];

    for (const kind of [HELPER, DONKEY]) {
        const staffed = new Set(
            game.carriers.filter((c) => c.kind === kind).map((c) => c.road),
        );

        for (const { middle } of roadsOfPlayer(game, player)) {
            if (
                staffed.has(middle) ||
                (kind === DONKEY && !isDonkeyRoad(game.roads, middle)) ||
                !reached.has(middle) ||
                !changeStock(game, player, KINDS[kind], -1)
            ) {
                continue;
            }

            called.push({
                id: game.nextId++,
                kind,
                player,
                road: middle,
                from: start,
                to: home,
                start: game.tick,
                ticks: walkingTicks(map, start, home),
                load: null,
                goal: -1,
            });
        }
    }

    if (called.length > 0) {
        game.carriers = [...game.carriers, ...called].sort(compareCarriers);
    }
}

/** One good after the other, so each knows what those before it have chosen. */
function chooseAgain(game: Game, player: number): void {
    const home = homeFlag(game, player);
    let choose = chooser(game);

    game.goods.forEach((good, i) => {
        if (good.player !== player) {
            return;
        }

        const road = choose(good.at, good.target, good.road);

        if (road !== good.road) {
            game.goods = game.goods.with(i, { ...good, road });
            choose = chooser(game);
        }
    });

    game.orders = game.orders.with(
        player,
        game.orders[player].map((good) => ({
            ...good,
            road: choose(home, good.target),
        })),
    );

    // At the headquarters a good without a way would only take up room.
    const isStuck = ({ at, road }: WaitingGood) => at === home && road === -1;
    const stuck = game.goods.filter(isStuck);
    game.goods = game.goods.filter((good) => !isStuck(good)).sort(compareGoods);
    stuck.forEach((good) => takeIn(game, player, good));
}

/** Every node to which roads lead from the headquarters of this player. */
function reachedBy(network: Network, player: number): Map<number, number> {
    return ticksTo(
        [homeFlag(network, player)],
        besideOn(roadsOfPlayer(network, player)),
        () => 1,
    );
}

/** What the page tells about the road through this node. */
export function staffing(
    network: Network,
    carriers: Carrier[],
    node: number,
): 'staffed' | 'busy' | 'helped' | 'waiting' | 'unreachable' {
    const own = [...roadsOf(network).values()].find((road) =>
        road.nodes.includes(node),
    )!;
    const [carrier, donkey] = [HELPER, DONKEY].map((kind) =>
        carriers.find((c) => c.road === own.middle && c.kind === kind),
    );

    if (carrier && !isComing(own, carrier)) {
        if (!isDonkeyRoad(network.roads, node)) {
            return 'staffed';
        }

        return donkey && !isComing(own, donkey) ? 'helped' : 'busy';
    }

    return carrier || reachedBy(network, own.player).has(node)
        ? 'waiting'
        : 'unreachable';
}

/** Runs one tick for everyone who walks and everything that is carried. */
export function runTraffic(game: Game): void {
    // In most ticks nobody arrives, and a quiet world must cost nothing.
    if (game.carriers.some((carrier) => isDue(game, carrier))) {
        moveCarriers(game);
    }

    watchCarriers(game);

    for (let player = 0; player < game.orders.length; player++) {
        if (game.orders[player].length > 0) {
            sendOut(game, player);
        }
    }
}

/** Counts who works in this tick. A road that is too busy gets a donkey. */
function watchCarriers(game: Game): void {
    const { shifts } = game;
    const asking = new Set<number>();

    for (const carrier of game.carriers) {
        const { kind, player, road, from, to, load, goal } = carrier;

        if (road === -1 || kind === DONKEY || isDonkeyRoad(game.roads, road)) {
            continue;
        }

        let shift = shifts.get(road);

        if (!shift) {
            if (!roadsOf(game).get(road)!.nodes.includes(from)) {
                continue;
            }

            shift = { ticks: 0, worked: 0, each: new Uint8Array(WATCHED) };
            shifts.set(road, shift);
        }

        // His first way to the middle is no work, or a long road would get a
        // donkey that nobody needs. Every way back comes after some work.
        const isBack = from !== to && shift.worked > 0;
        const works = load || goal !== -1 || isBack ? 1 : 0;
        const place = game.tick % WATCHED;
        shift.ticks = Math.min(shift.ticks + 1, WATCHED);
        shift.worked += works - shift.each[place];
        shift.each[place] = works;

        if (shift.ticks === WATCHED && shift.worked > BUSY) {
            shifts.delete(road);
            markRoad(game, roadsOf(game).get(road)!, true);
            asking.add(player);
        }
    }

    asking.forEach((player) => callCarriers(game, player));
}

/** Whether a carrier has arrived, or something may have ended his waiting. */
function isDue({ tick, goods }: Game, carrier: Carrier): boolean {
    const { road, from, to, start, ticks } = carrier;

    if (from !== to) {
        return tick >= start + ticks;
    }

    return from !== road || goods.some((good) => good.road === road);
}

function moveCarriers(game: Game): void {
    const carriers: Carrier[] = [];
    // Players of whom someone came home or stepped onto his road.
    const changed = new Set<number>();
    let hasChanged = false;

    for (const [i, carrier] of game.carriers.entries()) {
        // The two of one road follow each other in the list.
        const other = [carriers.at(-1), game.carriers[i + 1]].find(
            (one) => one && carrier.road !== -1 && one.road === carrier.road,
        );
        const next = isDue(game, carrier) ? act(game, carrier, other) : carrier;
        hasChanged ||= next !== carrier;

        if (next) {
            carriers.push(next);
        }

        const own = roadsOf(game).get(carrier.road);

        if (
            !next ||
            (own &&
                carrier.kind !== DONKEY &&
                isComing(own, carrier) &&
                !isComing(own, next))
        ) {
            changed.add(carrier.player);
        }
    }

    if (hasChanged) {
        game.carriers = carriers.sort(compareCarriers);
        // A road may have waited for a helper, and goods for its carrier.
        changed.forEach((player) => {
            callCarriers(game, player);
            chooseAgain(game, player);
        });
    }
}

/**
 * What a carrier does at the node he has reached. Null: he is home. `other` is
 * the donkey beside a man, or the man beside a donkey.
 */
function act(game: Game, carrier: Carrier, other?: Carrier): Carrier | null {
    const { map } = game;
    const { player, road, from, to: at, start, ticks, load, goal } = carrier;
    const step = (to: number, change: Partial<Carrier> = {}): Carrier => ({
        ...carrier,
        ...change,
        from: at,
        to,
        start: game.tick,
        ticks: walkingTicks(map, at, to),
    });

    if (road === -1) {
        if (at !== map.starts[player]) {
            return step(stepHome(map, player, at));
        }

        changeStock(game, player, KINDS[carrier.kind], 1);

        if (load) {
            takeIn(game, player, load);
        }

        return null;
    }

    const own = roadsOf(game).get(road)!;
    const { nodes } = own;
    const ends = endsOf(own);
    const place = nodes.indexOf(at);

    if (place === -1) {
        return step(stepAlong(game, at, ends));
    }

    const toward = (node: number, change?: Partial<Carrier>) =>
        step(nodes[place + Math.sign(nodes.indexOf(node) - place)], change);

    if (load && at !== goal) {
        return toward(goal);
    }

    // One good is left for the other one when he is on his way to fetch it.
    const taken =
        other && !other.load
            ? game.goods.find((g) => g.road === road && g.at === other.goal)
            : undefined;
    const wanted = game.goods.filter(
        (good) => good.road === road && good !== taken,
    );
    const here = wanted.find((good) => good.at === at);

    if (load) {
        const isThere = load.target === at;
        // At the headquarters a good without a way goes inside.
        const isStuck =
            !isThere &&
            at === homeFlag(game, player) &&
            chooser(game)(at, load.target) === -1;
        const isFull = !isThere && !isStuck && goodsAt(game, at) >= FLAG_ROOM;
        const isPatient = from !== at || game.tick < start + ticks;

        if (isFull && !here && isPatient) {
            return from === at
                ? carrier
                : { ...carrier, from: at, start: game.tick, ticks: PATIENCE };
        }

        if (isStuck) {
            takeIn(game, player, load);
        } else if (isThere) {
            deliver(game, player, load);
        } else {
            putDown(game, player, at, load);
        }
    }

    if (here) {
        const { kind, target } = here;
        game.goods = game.goods.filter((good) => good !== here);
        const other = ends[0] === at ? ends[1] : ends[0];

        return toward(other, { load: { kind, target }, goal: other });
    }

    const goalNow = wanted[0]?.at ?? -1;
    const next = goalNow === -1 ? road : goalNow;
    const free = { load: null, goal: goalNow };

    if (next !== at) {
        return toward(next, free);
    }

    // The same for everyone who waits, however long he has been here.
    return from === at
        ? carrier
        : { ...carrier, ...free, from: at, start: 0, ticks: 0 };
}

function deliver(game: Game, player: number, good: Good): void {
    if (good.target === homeFlag(game, player)) {
        takeIn(game, player, good);

        return;
    }

    const delivered = game.delivered[player];

    game.delivered = game.delivered.with(
        player,
        delivered.with(good.kind, delivered[good.kind] + 1),
    );
}

/** The headquarters puts out what its flag has room for. The rest waits. */
function sendOut(game: Game, player: number): void {
    const home = homeFlag(game, player);
    const orders = game.orders[player];
    const waiting = orders.filter((good) => {
        if (
            good.road === -1 ||
            goodsAt(game, home) >= FLAG_ROOM ||
            !changeStock(game, player, KINDS[good.kind], -1)
        ) {
            return true;
        }

        putDown(game, player, home, good);

        return false;
    });

    if (waiting.length < orders.length) {
        game.orders = game.orders.with(player, waiting);
    }
}
