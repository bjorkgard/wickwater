import type { Command } from './engine';
import type { MapSize } from './map';

const command = (
    tick: number,
    player: number,
    seq: number,
    node: number,
    type: Command['type'] = 'mark',
): Command => ({ tick, player, seq, type, node });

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
        command(100, 2, 2, 7016, 'flag'),
        command(100, 3, 2, 8240, 'flag'),
        command(200, 2, 3, 7016, 'unflag'),
        command(1234, 3, 0, 16_000),
        command(5000, 0, 1, 300),
        command(5000, 1, 1, 8200),
        command(9999, 3, 1, 12_345),
        // Still waiting when the hash is taken.
        command(10_000, 0, 2, 4321),
        command(10_000, 3, 3, 8240, 'unflag'),
    ],
};

/**
 * The hash after `REPLAY.ticks`. Every browser must find the same number. It
 * changes only when a rule, the test valley or the map format is changed.
 */
export const REPLAY_HASH = 3096939308;
