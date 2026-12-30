import { neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap, MapSize } from './map';

/** The player whose flag stands on each node, or -1. */
export type Flags = Int8Array<ArrayBuffer>;

/** Why the rules say no. The page has words for each. */
export type RuleRefusal =
    | 'node is in water'
    | 'ground is not firm'
    | 'timber is in the way'
    | 'stone is in the way'
    | 'flag is already here'
    | 'flag is too close'
    | 'flag is not here'
    | 'flag is not yours';

const FIRM = [
    TERRAIN.grass,
    TERRAIN.shore,
    TERRAIN.rock,
    TERRAIN.mountain,
    TERRAIN.desert,
    TERRAIN.wasteland,
];

export function noFlags(size: MapSize): Flags {
    return new Int8Array(size * size).fill(-1);
}

/** Why no flag may be placed here, or null when it may. */
export function flagRefusal(
    map: GameMap,
    flags: Flags,
    node: number,
): RuleRefusal | null {
    if (map.water[node] > map.height[node]) {
        return 'node is in water';
    }

    if (!FIRM.includes(map.terrain[node])) {
        return 'ground is not firm';
    }

    if (map.resource[node] === RESOURCE.timber) {
        return 'timber is in the way';
    }

    if (map.resource[node] === RESOURCE.stone) {
        return 'stone is in the way';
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

    return null;
}

/** Why this player may not remove a flag here, or null when they may. */
export function unflagRefusal(
    flags: Flags,
    player: number,
    node: number,
): RuleRefusal | null {
    if (flags[node] === -1) {
        return 'flag is not here';
    }

    return flags[node] === player ? null : 'flag is not yours';
}
