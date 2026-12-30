import { neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap, MapSize } from './map';
import type { RuleRefusal } from './roads';

/** Decimeters that a step may go up or down. */
export const STEEPEST = 16;

/**
 * Decimeters that the ground under a headquarters may differ. It is drawn level,
 * and drawn land may lie no more than that from the map.
 */
const LEVEL = 4;

const FIRM = [
    TERRAIN.grass,
    TERRAIN.shore,
    TERRAIN.rock,
    TERRAIN.mountain,
    TERRAIN.desert,
    TERRAIN.wasteland,
];

/** What follows from the starting places and the land between them. */
interface Sites {
    /** The player whose headquarters covers each node, or -1. */
    headquarters: Int8Array;
    /** The first player whose headquarters can be reached on foot, or -1. */
    reach: Int8Array;
}

// shortcut: a map is looked at only once, so the first rule that changes height
// or ground during a game (0.4.x) must make this forget it.
const known = new WeakMap<GameMap, Sites>();

/** Why the land lets nobody walk here, or null when it does. */
function wayRefusal(map: GameMap, node: number): RuleRefusal | null {
    if (map.water[node] > map.height[node]) {
        return 'node is in water';
    }

    return FIRM.includes(map.terrain[node]) ? null : 'ground is not firm';
}

/** Why nothing may stand on this land, or null when it may. */
export function landRefusal(map: GameMap, node: number): RuleRefusal | null {
    const refusal = wayRefusal(map, node);

    if (refusal) {
        return refusal;
    }

    if (map.resource[node] === RESOURCE.timber) {
        return 'timber is in the way';
    }

    return map.resource[node] === RESOURCE.stone ? 'stone is in the way' : null;
}

/** The nodes under the headquarters that belongs to this starting place. */
export function coveredBy(size: MapSize, start: number): number[] {
    return [
        start,
        ...[4, 5, 6].map((direction) => neighbour(size, start, direction)),
    ];
}

/** Where the flag of the headquarters stands: to the south-east. */
export function flagOf(size: MapSize, start: number): number {
    return neighbour(size, start, 2);
}

/** The player whose headquarters covers this node, or -1. */
export function headquartersAt(map: GameMap, node: number): number {
    return sitesOf(map).headquarters[node];
}

/**
 * Whether this player can walk to this node from the own headquarters. Trees and
 * stones do not count, because they can be cleared away.
 */
export function isConnected(
    map: GameMap,
    player: number,
    node: number,
): boolean {
    const { reach } = sitesOf(map);

    return (
        player < map.starts.length &&
        reach[node] !== -1 &&
        reach[node] === reach[flagOf(map.size, map.starts[player])]
    );
}

function sitesOf(map: GameMap): Sites {
    let sites = known.get(map);

    if (!sites) {
        const { size, height, starts } = map;
        const headquarters = new Int8Array(size * size).fill(-1);
        const reach = new Int8Array(size * size).fill(-1);
        sites = { headquarters, reach };
        known.set(map, sites);

        starts.forEach((start, player) => {
            for (const node of coveredBy(size, start)) {
                headquarters[node] = player;
            }

            const flag = flagOf(size, start);
            const reached = reach[flag] === -1 ? [flag] : [];
            reached.forEach((node) => (reach[node] = player));

            // The list grows on the way.
            for (const node of reached) {
                for (let direction = 1; direction <= 6; direction++) {
                    const next = neighbour(size, node, direction);

                    if (
                        next !== -1 &&
                        reach[next] === -1 &&
                        !wayRefusal(map, next) &&
                        Math.abs(height[next] - height[node]) <= STEEPEST
                    ) {
                        reach[next] = player;
                        reached.push(next);
                    }
                }
            }
        });
    }

    return sites;
}

/** Why a game cannot start on this map, in words, or null when it can. */
export function roomRefusal(map: GameMap): string | null {
    const taken = new Set<number>();

    if (map.starts.length === 0) {
        return 'The map has no place to start';
    }

    for (const start of map.starts) {
        const reason = siteRefusal(map, start, taken);

        if (reason) {
            return `No room for a headquarters at node ${start}: ${reason}`;
        }
    }

    return null;
}

/**
 * The nodes around must be free as well, so that no tree grows into the walls and
 * a road can leave. Every site adds its nodes to `taken`.
 */
function siteRefusal(
    map: GameMap,
    start: number,
    taken: Set<number>,
): string | null {
    const { size, height } = map;
    const covered = coveredBy(size, start);
    const site = new Set(
        covered.flatMap((node) => [
            node,
            ...[1, 2, 3, 4, 5, 6].map((direction) =>
                node === -1 ? -1 : neighbour(size, node, direction),
            ),
        ]),
    );

    if (site.has(-1)) {
        return 'the map ends there';
    }

    for (const node of site) {
        const reason = taken.has(node)
            ? 'another headquarters is too close'
            : landRefusal(map, node);

        if (reason) {
            return reason;
        }

        taken.add(node);
    }

    const heights = covered.map((node) => height[node]);

    if (Math.max(...heights) - Math.min(...heights) > LEVEL) {
        return 'the ground is not level';
    }

    return Math.abs(height[flagOf(size, start)] - height[start]) > STEEPEST
        ? 'its flag cannot be reached'
        : null;
}
