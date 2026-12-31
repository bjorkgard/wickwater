import type { Game } from './engine';
import { KINDS } from './goods';
import { TERRAIN } from './map';
import type { GameMap, MapSize } from './map';

/** Dry level grass with a headquarters at each of these nodes. */
export function meadow(size: MapSize, starts: number[]): GameMap {
    const nodes = size * size;

    return {
        size,
        height: new Int16Array(nodes).fill(10),
        terrain: new Uint8Array(nodes).fill(TERRAIN.grass),
        water: new Int16Array(nodes),
        flow: new Uint8Array(nodes),
        resource: new Uint8Array(nodes),
        amount: new Uint8Array(nodes),
        groundWater: new Uint8Array(nodes),
        animals: new Uint8Array(nodes),
        harbors: [],
        starts,
    };
}

/**
 * How much of every kind each player has: in stock, at flags, on carriers and
 * delivered. Carriers count as the helpers and donkeys they were. No tick may
 * change it.
 */
export function countAll(game: Game): Record<string, number>[] {
    return game.stocks.map((stock, player) => {
        const count: Record<string, number> = {};
        const add = (kind: string, by: number) =>
            (count[kind] = (count[kind] ?? 0) + by);
        const own = game.carriers.filter((c) => c.player === player);

        KINDS.forEach((kind, i) =>
            add(
                kind === 'carrier' ? 'helper' : kind,
                stock[i] + game.delivered[player][i],
            ),
        );
        own.forEach((carrier) => add(KINDS[carrier.kind], 1));

        for (const { kind } of [
            ...game.goods.filter((good) => good.player === player),
            ...own.flatMap(({ load }) => load ?? []),
        ]) {
            add(KINDS[kind], 1);
        }

        return count;
    });
}
