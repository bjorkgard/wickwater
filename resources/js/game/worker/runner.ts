import {
    createGame,
    enqueue,
    hash,
    step,
    TICKS_PER_SECOND,
} from '../sim/engine';
import type {
    Command,
    CommandRefused,
    Game,
    Refusal,
    Wind,
} from '../sim/engine';
import type { GameMap, MapSize } from '../sim/map';
import { sampleGrounds } from '../sim/sample-grounds';
import { testValley } from '../sim/test-valley';

const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const MAX_CATCH_UP_TICKS = 5;
const SLICE_MS = 8;
const MS_BETWEEN_SNAPSHOTS = 50;

/** One turn of a match. The server closes one every 200 ms. */
const TICKS_PER_TURN = 2;
/** More waiting turns than this mean that the engine is behind. */
const MOST_WAITING = 3;
/** In a match the hash is told each time this many ticks have run. */
export const TICKS_PER_REPORT = 600;

/** Pause, normal, or as fast as the computer can. */
export type Speed = 0 | 1 | 'top';

/** What the server lets everyone do next. The first one has number 1. */
export interface Turn {
    number: number;
    commands: Omit<Command, 'tick'>[];
}

export type Request =
    | {
          type: 'start';
          seed: number;
          size: MapSize;
          /** Left out, it is the test valley. The grounds have one size only. */
          map?: 'grounds';
          paused?: boolean;
          /** A match: ticks run only when their turn has come. */
          inTurns?: boolean;
      }
    /** They may come early, twice and in any order. */
    | { type: 'turns'; turns: Turn[] }
    /** Without a tick, the command gets the next one. That is how clicks arrive. */
    | { type: 'command'; command: Omit<Command, 'tick'> & { tick?: number } }
    | { type: 'speed'; speed: Speed }
    /** Runs at top speed, pauses at exactly this tick and answers with the hash. */
    | { type: 'runTo'; tick: number }
    | { type: 'hash' };

/** Left out of a snapshot when they are the same as in the one before. */
type Changes = Pick<
    Game,
    'flags' | 'roads' | 'stocks' | 'carriers' | 'goods' | 'delivered'
>;

export interface Snapshot extends Partial<Changes> {
    tick: number;
    wind: Wind;
    marks: Game['marks'];
}

export type Reply =
    | { type: 'ready'; map: GameMap }
    | ({ type: 'snapshot' } & Snapshot)
    | { type: 'accepted'; command: Command }
    | { type: 'refused'; reason: Refusal }
    /** The rules refused an accepted command when its tick came. */
    | ({ type: 'event' } & CommandRefused)
    | { type: 'hash'; tick: number; hash: number }
    | { type: 'failed'; message: string };

/** Decides when the engine runs and what the page hears about it. */
export class Runner {
    private game: Game | null = null;
    private speed: Speed = 0;
    /** Where `runTo` stops. */
    private goal: number | null = null;
    private nextTickAt = 0;
    private lastSnapshotAt = -Infinity;
    private lastSnapshotTick = -1;
    private sent: Partial<Changes> = {};
    /**
     * Only in a match: the commands of turns that have not begun, by number. The
     * hash covers the commands in the engine, so these wait outside.
     */
    private turns: Map<number, Turn['commands']> | null = null;

    constructor(
        private readonly now: () => number,
        /** Must copy what it gets, because the runner keeps changing it. */
        private readonly post: (reply: Reply) => void,
    ) {}

    receive(request: Request): void {
        if (request.type === 'start') {
            this.game = createGame(
                request.seed,
                request.map === 'grounds'
                    ? sampleGrounds()
                    : testValley(request.size),
            );
            this.lastSnapshotTick = -1;
            this.turns = request.inTurns ? new Map() : null;
            this.setSpeed(request.paused ? 0 : 1);
            this.post({ type: 'ready', map: this.game.map });

            return;
        }

        const { game } = this;

        if (!game) {
            throw new Error('The engine has not started');
        }

        switch (request.type) {
            case 'turns':
                for (const { number, commands } of request.turns) {
                    if ((number - 1) * TICKS_PER_TURN >= game.tick) {
                        this.turns?.set(number, commands);
                    }
                }

                break;
            case 'command': {
                const command = {
                    ...request.command,
                    tick: request.command.tick ?? game.tick,
                };
                const reason = enqueue(game, command);

                this.post(
                    reason
                        ? { type: 'refused', reason }
                        : { type: 'accepted', command },
                );
                break;
            }
            case 'speed':
                this.setSpeed(request.speed);
                break;
            case 'runTo':
                if (!Number.isInteger(request.tick)) {
                    this.post({ type: 'refused', reason: 'tick is not valid' });
                } else if (request.tick < game.tick) {
                    this.post({ type: 'refused', reason: 'tick has passed' });
                } else {
                    this.setSpeed(0);
                    this.goal = request.tick;
                }

                break;
            case 'hash':
                this.postHash(game);
                break;
        }
    }

    /**
     * Does the work that is due. Returns how many ms to wait before the next
     * call, or null when there is nothing to do until a request arrives.
     */
    run(): number | null {
        const { game } = this;

        if (!game) {
            return null;
        }

        if (this.goal !== null || this.speed === 'top') {
            this.runSlice(game);
        } else if (this.isBehind(game)) {
            this.runTurns(game);
        } else if (this.speed === 1) {
            this.catchUp(game);
        }

        const snapshotAt = this.lastSnapshotAt + MS_BETWEEN_SNAPSHOTS;

        if (game.tick !== this.lastSnapshotTick && this.now() >= snapshotAt) {
            const { tick, wind, marks } = game;
            const { flags, roads, stocks, carriers, goods, delivered } = game;
            const { sent } = this;
            this.post({
                type: 'snapshot',
                tick,
                wind,
                marks,
                ...(flags !== sent.flags && { flags }),
                ...(roads !== sent.roads && { roads }),
                ...(stocks !== sent.stocks && { stocks }),
                ...(carriers !== sent.carriers && { carriers }),
                ...(goods !== sent.goods && { goods }),
                ...(delivered !== sent.delivered && { delivered }),
            });
            this.sent = { flags, roads, stocks, carriers, goods, delivered };
            this.lastSnapshotAt = this.now();
            this.lastSnapshotTick = tick;
        }

        if (this.goal !== null || this.speed === 'top' || this.isBehind(game)) {
            return 0;
        }

        const nextAt = Math.min(
            this.speed === 1 ? this.nextTickAt : Infinity,
            game.tick === this.lastSnapshotTick ? Infinity : snapshotAt,
        );

        return nextAt === Infinity ? null : Math.max(nextAt - this.now(), 0);
    }

    private setSpeed(speed: Speed): void {
        this.speed = speed;
        this.goal = null;
        this.nextTickAt = this.now() + MS_PER_TICK;
    }

    private runSlice(game: Game): void {
        const end = this.now() + SLICE_MS;

        while (game.tick !== this.goal && this.now() < end) {
            this.step(game);
        }

        if (game.tick === this.goal) {
            this.goal = null;
            this.postHash(game);
        }
    }

    private catchUp(game: Game): void {
        const now = this.now();

        for (
            let i = 0;
            i < MAX_CATCH_UP_TICKS && now >= this.nextTickAt && this.may(game);
            i++
        ) {
            this.step(game);
            this.nextTickAt += MS_PER_TICK;
        }

        if (now >= this.nextTickAt) {
            this.nextTickAt = now + MS_PER_TICK;
        }
    }

    /** Runs the turns that wait, until one is left to go on with. */
    private runTurns(game: Game): void {
        const end = this.now() + SLICE_MS;

        while (this.turns!.size > 1 && this.may(game) && this.now() < end) {
            this.step(game);
        }
    }

    private isBehind(game: Game): boolean {
        return (
            this.turns !== null &&
            this.turns.size > MOST_WAITING &&
            this.may(game)
        );
    }

    /** Whether the next tick may run. In a match, its turn must have come. */
    private may({ tick }: Game): boolean {
        return (
            this.turns === null ||
            tick % TICKS_PER_TURN !== 0 ||
            this.turns.has(turnAt(tick))
        );
    }

    private step(game: Game): void {
        const { tick } = game;

        if (this.turns && tick % TICKS_PER_TURN === 0) {
            // Whatever is refused here is refused in every browser.
            for (const command of this.turns.get(turnAt(tick))!) {
                enqueue(game, { ...command, tick });
            }

            this.turns.delete(turnAt(tick));
        }

        for (const refused of step(game)) {
            this.post({ type: 'event', ...refused });
        }

        // Before the next turn is loaded, or the hash would depend on when it came.
        if (this.turns && game.tick % TICKS_PER_REPORT === 0) {
            this.postHash(game);
        }
    }

    private postHash(game: Game): void {
        this.post({ type: 'hash', tick: game.tick, hash: hash(game) });
    }
}

/** The number of the turn that begins at this tick. */
function turnAt(tick: number): number {
    return tick / TICKS_PER_TURN + 1;
}
