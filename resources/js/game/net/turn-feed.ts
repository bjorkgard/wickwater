import type { Turn } from '../worker/runner';

/** Milliseconds without the next turn before the page says so and asks. */
const SILENCE = 2000;

/** A turn from the socket. A large one comes without its commands. */
export type HeardTurn = Pick<Turn, 'number'> & Partial<Turn>;

export interface Answer {
    /** The number of the newest turn that the server has. */
    last: number;
    /** Those after the last one that the page has, perhaps not all of them. */
    turns: Turn[];
}

/**
 * Passes on every turn of a match once, and asks for those that are missing.
 * They may come out of order; the runner puts them in place.
 */
export class TurnFeed {
    /** This turn and all before it have come. */
    private last = 0;
    /** The highest number that is known to exist. */
    private newest = 0;
    /** What has come after a missing one. */
    private readonly early = new Set<number>();
    private isAsking = false;
    private isStopped = false;
    private timer: ReturnType<typeof setTimeout> | undefined;

    constructor(
        private readonly fetchAfter: (last: number) => Promise<Answer>,
        private readonly onTurns: (turns: Turn[]) => void,
        private readonly onWaiting: (isWaiting: boolean) => void,
    ) {}

    start(): void {
        this.wait();
        void this.ask();
    }

    stop(): void {
        this.isStopped = true;
        clearTimeout(this.timer);
    }

    hear({ number, commands }: HeardTurn): void {
        this.take(number, commands ? [{ number, commands }] : []);

        if (this.newest > this.last) {
            void this.ask();
        }
    }

    /** Fetches the turns after the last one, for as long as that brings more. */
    async ask(): Promise<void> {
        if (this.isAsking || this.isStopped) {
            return;
        }

        this.isAsking = true;
        let before: number;

        try {
            do {
                before = this.last;
                const { last, turns } = await this.fetchAfter(before);
                this.take(last, turns);
            } while (
                !this.isStopped &&
                this.last > before &&
                this.newest > this.last
            );
        } catch {
            // The next turn asks again, or the silence does.
        } finally {
            this.isAsking = false;
        }
    }

    private take(newest: number, turns: Turn[]): void {
        if (this.isStopped) {
            return;
        }

        this.newest = Math.max(this.newest, newest);
        const { last } = this;
        const fresh = turns.filter(
            ({ number }) => number > last && !this.early.has(number),
        );
        fresh.forEach(({ number }) => this.early.add(number));

        while (this.early.delete(this.last + 1)) {
            this.last++;
        }

        if (fresh.length > 0) {
            this.onTurns(fresh);
        }

        if (this.last > last) {
            this.onWaiting(false);
            this.wait();
        }
    }

    private wait(): void {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.onWaiting(true);
            void this.ask();
            this.wait();
        }, SILENCE);
    }
}
