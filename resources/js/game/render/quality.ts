/** The art direction never allows fewer frames per second than this. */
const LOWEST = 50;

/** Frames in one measurement. */
const COUNT = 60;

/** Slow measurements in a row before quality goes down, so a hiccup does not. */
const PATIENCE = 3;

/** Lowers quality one step at a time while the picture stays too slow. */
export class Quality {
    /** How many steps were taken. */
    step = 0;
    /** Frames per second in the last measurement. */
    fps = 0;
    private slow = 0;
    /** Frames since `since`, or -1 when the next frame begins a measurement. */
    private counted = -1;
    private since = 0;

    /** Slow frames before `settled`, in milliseconds, do not lower quality. */
    constructor(
        private readonly steps: (() => void)[],
        private readonly settled: number,
    ) {}

    /** Call it once per frame that can be seen. */
    frame(now: number): void {
        this.counted++;

        if (this.counted === 0) {
            this.since = now;
        } else if (this.counted === COUNT) {
            const fps = (COUNT * 1000) / (now - this.since);
            this.fps = Math.round(fps);
            this.counted = 0;
            this.since = now;

            if (now > this.settled) {
                this.measure(fps);
            }
        }
    }

    /**
     * Forgets the frames so far. Call it when the window was hidden: a long gap
     * alone does not tell that from a very slow computer.
     */
    restart(): void {
        this.counted = -1;
        this.slow = 0;
    }

    private measure(fps: number): void {
        this.slow = fps < LOWEST ? this.slow + 1 : 0;

        if (this.slow === PATIENCE && this.step < this.steps.length) {
            this.slow = 0;
            this.steps[this.step++]();
        }
    }
}
