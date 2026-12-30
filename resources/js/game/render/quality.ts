/** The art direction never allows fewer frames per second than this. */
const LOWEST = 50;

/** Slow measurements in a row before quality goes down, so a hiccup does not. */
const PATIENCE = 3;

/** Lowers quality one step at a time while the picture stays too slow. */
export class Quality {
    /** How many steps were taken. */
    step = 0;
    private slow = 0;

    constructor(private readonly steps: (() => void)[]) {}

    measure(fps: number): void {
        this.slow = fps < LOWEST ? this.slow + 1 : 0;

        if (this.slow === PATIENCE && this.step < this.steps.length) {
            this.slow = 0;
            this.steps[this.step++]();
        }
    }
}
