import type { Command } from './engine';
import type { MapSize } from './map';

const command = (
    tick: number,
    player: number,
    seq: number,
    node: number,
    type: Command['type'] = 'mark',
    steps?: number[],
): Command => ({ tick, player, seq, type, node, ...(steps && { steps }) });

/** One fixed game, played on the test valley of this size. */
export const REPLAY: {
    seed: number;
    size: MapSize;
    ticks: number;
    commands: Command[];
} = {
    seed: 20261229,
    size: 128,
    ticks: 10_000,
    commands: [
        command(0, 0, 0, 5000),
        command(0, 1, 0, 6000),
        command(40, 2, 0, 7000),
        command(40, 2, 1, 7100),
        command(100, 0, 3, 6169, 'flag'),
        // Refused, because it is next to the one before.
        command(100, 1, 2, 6170, 'flag'),
        command(100, 1, 3, 9006, 'flag'),
        command(100, 1, 4, 8240, 'flag'),
        command(200, 1, 5, 9006, 'unflag'),
        command(300, 0, 4, 6169, 'road', [1, 1, 1, 1]),
        command(300, 1, 6, 8240, 'road', [6, 5, 5, 6]),
        // Splits the road, and then its first half goes.
        command(310, 0, 5, 6171, 'flag'),
        command(320, 0, 6, 6170, 'unroad'),
        // A new road that ends at a flag, and a half that goes with its flag.
        command(330, 0, 7, 6171, 'road', [5, 4, 3]),
        command(340, 1, 7, 7984, 'flag'),
        command(350, 1, 8, 7728, 'unflag'),
        // From the flag of the first headquarters.
        command(360, 0, 8, 6841, 'road', [3, 3, 2]),
        command(1234, 3, 0, 16_000),
        command(5000, 0, 1, 300),
        command(5000, 1, 1, 8200),
        command(9999, 3, 1, 12_345),
        // Still waiting when the hash is taken.
        command(10_000, 0, 2, 4321),
        command(10_000, 1, 9, 8240, 'unflag'),
        command(10_000, 1, 10, 8240, 'road', [2, 2]),
    ],
};

/**
 * The hash after `REPLAY.ticks`. Every browser must find the same number. It
 * changes only when a rule, the test valley or the map format is changed.
 */
export const REPLAY_HASH = 4207714957;
