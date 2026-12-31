import type { Body } from './figures';
import type { Spot } from './roads';

/** Someone's place and turn, in meters and radians on the map. */
export interface Stand extends Spot {
    turn: number;
}

/** Ticks in which steps grow from none to full length, or stop. */
const EASE = 4;

/**
 * Rounds of the legs in a tick for someone who stays where he is and has a foot
 * out of place, as when he turns or has just stopped.
 */
const SHUFFLE = 0.25;

/**
 * Where the round begins for someone who stands. The first leg is about to step,
 * and the others are not left far behind before it is their turn.
 */
const START = 0.7;

/** Meters and radians that a foot may be out of place. */
const LOOSE = 0.02;
const LOOSE_TURN = 0.1;

/** Slower than this, in meters per tick, steps get shorter. */
const FULL_STEPS = 0.15;

/**
 * How someone sets his feet. The way he has walked drives his legs. A foot that
 * has come down stays at that place on the map until it is lifted again, so it
 * cannot slide, however he goes or turns.
 */
export class Gait {
    /** How far the round of all legs is, from 0 to 1. */
    phase: number;
    /** Where every foot is now. */
    readonly feet: (Stand & { y: number })[];
    /** Where every foot last came down. */
    private readonly down: (Stand & { y: number })[];
    /** From his middle to where a foot comes down. */
    private lead: Spot = { x: 0, z: 0 };
    private readonly stride: number;
    /** The longest lead. */
    private readonly reach: number;

    constructor(
        private readonly body: Body,
        private readonly size: number,
        private readonly heightAt: (x: number, z: number) => number,
        private at: Stand,
        phase: number,
    ) {
        this.phase = phase % 1;
        this.stride = body.stride * size;
        this.reach = (this.stride * body.duty) / 2;
        this.down = body.legs.map((_, i) => {
            const { x, z } = this.below(i);

            return { x, y: heightAt(x, z), z, turn: at.turn };
        });
        this.feet = this.down.map((foot) => ({ ...foot }));
    }

    /** How much he walks: 0 when he stands, and 1 with full steps. */
    get walk(): number {
        return Math.hypot(this.lead.x, this.lead.z) / this.reach;
    }

    /** Moves him to this place, which takes some ticks. */
    move(to: Stand, ticks: number): void {
        const { at, body, lead, reach } = this;
        const [x, z] = [to.x - at.x, to.z - at.z];
        const walked = Math.hypot(x, z);
        this.at = to;

        const full = Math.min(1, walked / (FULL_STEPS * ticks)) * reach;
        const wanted = walked > 0 ? full / walked : 0;
        const [dx, dz] = [x * wanted - lead.x, z * wanted - lead.z];
        const change = Math.hypot(dx, dz);
        const part = Math.min(1, ((reach / EASE) * ticks) / (change || 1));
        this.lead = { x: lead.x + dx * part, z: lead.z + dz * part };

        let rounds = walked / this.stride;

        if (this.isOutOfPlace()) {
            rounds += (1 - this.walk) * SHUFFLE * ticks;
        } else if (rounds === 0 && this.walk === 0) {
            // Nobody sees it, because all feet stand below him.
            this.phase = START;
        }

        const before = this.phase;
        this.phase = (before + rounds) % 1;

        body.legs.forEach(({ offset }, i) => {
            const round = (before + offset) % 1;
            this.setFoot(i, (round + rounds) % 1, round + rounds >= 1);
        });
    }

    private setFoot(leg: number, part: number, hasLanded: boolean): void {
        const { duty, lift } = this.body;
        const { lead, heightAt } = this;
        const below = this.below(leg);
        /** Where it comes down when he has this much of a round still to go. */
        const landing = (rest: number): Stand & { y: number } => {
            const far = 1 + (rest * 2) / duty;
            const [x, z] = [below.x + lead.x * far, below.z + lead.z * far];

            return { x, y: heightAt(x, z), z, turn: this.at.turn };
        };

        if (hasLanded) {
            this.down[leg] = landing(-part);
        }

        const from = this.down[leg];

        if (part < duty) {
            this.feet[leg] = from;

            return;
        }

        const to = landing(1 - part);
        const passed = (part - duty) / (1 - duty);
        const share = passed * passed * (3 - 2 * passed);
        const way = Math.hypot(to.x - from.x, to.z - from.z);
        const high = Math.sin(passed * Math.PI) * lift * Math.min(1, way / 0.3);

        this.feet[leg] = {
            x: from.x + (to.x - from.x) * share,
            y: from.y + (to.y - from.y) * share + high * this.size,
            z: from.z + (to.z - from.z) * share,
            turn: from.turn + turnBetween(from.turn, to.turn) * share,
        };
    }

    private isOutOfPlace(): boolean {
        return this.down.some((foot, i) => {
            const { x, z } = this.below(i);

            return (
                Math.hypot(foot.x - x, foot.z - z) > LOOSE ||
                Math.abs(turnBetween(foot.turn, this.at.turn)) > LOOSE_TURN
            );
        });
    }

    /** The place on the ground straight below the hip of this leg. */
    private below(leg: number): Spot {
        const { at, body, size } = this;
        const { x, z } = body.legs[leg];
        const [sin, cos] = [Math.sin(at.turn), Math.cos(at.turn)];

        return {
            x: at.x + (x * cos + z * sin) * size,
            z: at.z + (z * cos - x * sin) * size,
        };
    }
}

/** The shorter way from one turn to another, in radians. */
export function turnBetween(from: number, to: number): number {
    const turn = (to - from) % (Math.PI * 2);

    return turn > Math.PI
        ? turn - Math.PI * 2
        : turn < -Math.PI
          ? turn + Math.PI * 2
          : turn;
}
