import { describe, expect, it } from 'vite-plus/test';
import { Quality } from './quality';

/** The steps that were taken, by number, after these measurements. */
function taken(...measured: number[]): number[] {
    const steps: number[] = [];
    const quality = new Quality(
        [1, 2, 3, 4].map((step) => () => steps.push(step)),
    );
    measured.forEach((fps) => quality.measure(fps));
    expect(quality.step).toBe(steps.length);

    return steps;
}

describe('quality steps', () => {
    it('start at a steady 48 frames per second', () => {
        expect(taken(48, 48)).toEqual([]);
        expect(taken(48, 48, 48)).toEqual([1]);
    });

    it('never start at 52, nor at exactly 50', () => {
        expect(taken(...Array<number>(100).fill(52))).toEqual([]);
        expect(taken(...Array<number>(100).fill(50))).toEqual([]);
    });

    it('do not start for a short dip', () => {
        expect(taken(48, 48, 60, 48, 48, 60)).toEqual([]);
    });

    it('go on one at a time, and end after the last', () => {
        expect(taken(...Array<number>(6).fill(48))).toEqual([1, 2]);
        expect(taken(...Array<number>(100).fill(20))).toEqual([1, 2, 3, 4]);
    });
});
