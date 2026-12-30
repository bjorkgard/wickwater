import { describe, expect, it } from 'vite-plus/test';
import { Quality } from './quality';

/** Runs the frames of whole counts at these speeds, and gives the clock. */
function run(quality: Quality, start: number, ...speeds: number[]): number {
    let now = start;

    for (const fps of speeds) {
        for (let frame = 0; frame < 60; frame++) {
            quality.frame((now += 1000 / fps));
        }
    }

    return now;
}

/** Counts from the first frame on, and lists the numbers of the steps. */
function counter(settled = 0): { quality: Quality; steps: number[] } {
    const steps: number[] = [];
    const quality = new Quality(
        [1, 2, 3, 4].map((step) => () => steps.push(step)),
        settled,
    );
    quality.frame(0);

    return { quality, steps };
}

/** The steps that were taken, by number, after counts at these speeds. */
function taken(...speeds: number[]): number[] {
    const { quality, steps } = counter();
    run(quality, 0, ...speeds);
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

    it('wait until the picture has settled', () => {
        const { quality, steps } = counter(10_000);
        const now = run(quality, 0, 20, 20, 20);
        expect(now).toBe(9000);
        expect(steps).toEqual([]);

        run(quality, now, 20, 20, 20);
        expect(steps).toEqual([1]);
    });

    it('do not count the time in which the window was hidden', () => {
        const { quality, steps } = counter();
        let now = 0;

        // Hidden for two seconds, then seen for a quarter of a second.
        for (let round = 0; round < 50; round++) {
            quality.restart();
            now += 2000;

            for (let frame = 0; frame < 15; frame++) {
                quality.frame((now += 1000 / 60));
            }
        }

        expect(steps).toEqual([]);
    });

    it('start again with three slow counts after the window was hidden', () => {
        const { quality, steps } = counter();
        let now = run(quality, 0, 48, 48);
        quality.restart();
        quality.frame((now += 2000));
        now = run(quality, now, 48, 48);
        expect(steps).toEqual([]);

        run(quality, now, 48);
        expect(steps).toEqual([1]);
    });

    it('do not measure across the time in which the window was hidden', () => {
        const { quality } = counter();
        const now = run(quality, 0, 60);
        quality.restart();
        quality.frame(now + 2000);
        run(quality, now + 2000, 60);
        expect(quality.fps).toBe(60);
    });

    it('also start on a computer that draws one frame in two seconds', () => {
        expect(taken(0.5, 0.5, 0.5)).toEqual([1]);
    });

    it('come with the measured speed', () => {
        const { quality } = counter();
        run(quality, 0, 48);
        expect(quality.fps).toBe(48);
    });
});
