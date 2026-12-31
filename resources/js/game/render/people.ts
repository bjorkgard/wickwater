import {
    CanvasTexture,
    DoubleSide,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    MeshStandardMaterial,
    Quaternion,
    Sprite,
    SpriteMaterial,
    SRGBColorSpace,
    Vector3,
} from 'three';
import type { BufferGeometry, MeshDepthMaterial } from 'three';
import { DONKEY, FLAG_ROOM, roadsOf } from '../sim/carriers';
import type { Carrier, Road, WaitingGood } from '../sim/carriers';
import { neighbour } from '../sim/map';
import { isDonkeyRoad } from '../sim/roads';
import type { Flags, Network, Roads } from '../sim/roads';
import {
    BEAST,
    donkey,
    HOLD,
    MAN,
    poseMaterials,
    poseNumbers,
    settler,
} from './figures';
import type { Body } from './figures';
import { Gait, turnBetween } from './gait';
import { goodsShapes } from './goods';
import type { Ground } from './ground';
import { bendAt, between } from './roads';
import type { Spot } from './roads';

/** What people, goods and their ways were after a tick. */
export interface Traffic {
    tick: number;
    carriers: Carrier[];
    goods: WaitingGood[];
    flags: Flags;
    roads: Roads;
}

/** Meters from the pole of a flag to where goods lie, and to where people pass. */
const RING = 0.8;
const PASSING = 0.45;

/**
 * Meters from the middle of a donkey road to where its carrier walks on one side
 * and its donkey on the other, and from the pole of a flag to where they turn.
 */
const LANE = 0.57;
const TURNING = 0.6;

/**
 * Ticks in which a carrier goes aside, before his donkey can be there. He takes
 * the same time whenever a change of roads moves his way.
 */
const ASIDE = 20;

/** Meters from the eye where a simpler figure is drawn, and no shadow any more. */
const SIMPLER = 60;
const SHADOWS = 150;

/**
 * At the ends of his road someone turns round. He is there these ticks early,
 * and leaves when he has turned so far that no more than `VEER` radians are left.
 */
const EARLY = 4;
const VEER = 0.6;

/** The part of a step that he may stand for that, or he would have to run. */
const STANDS = 0.18;

/** Ticks in which someone who stood reaches his speed, and in which he stops. */
const SPEEDING = 1.5;

/** Radians in a tick. A donkey is long, so it turns more slowly. */
const TURNS = 0.44;
const DONKEY_TURNS = 0.3;

/** Meters that a donkey steps aside to turn, or it would push its carrier. */
const ROOM_TO_TURN = 0.42;

/** Meters in a tick that it does so. */
const STEP_ASIDE = 0.09;

/**
 * Meters from the hip of a donkey to its ankle. Its legs are drawn longer when they
 * do not reach the ground, and by more than 15 percent that would be seen.
 */
const LONGEST_LEG = (BEAST.hip - BEAST.ankle) * 1.12;

/** Meters in a tick that it bends them for that. */
const SINKING = 0.4;

/** Ticks in which hands go to a load, and how much earlier they begin. */
const GRAB = 4;
const GRAB_EARLY = 1;

/** Ticks in which someone who waits begins to look around. */
const REST = 10;

/** Milliseconds. After a pause nobody moves on by more than this. */
const LONGEST_FRAME = 100;

const HOLDING = new Matrix4().setPosition(...HOLD);

/** From there to where hands hang, for a load that is taken without notice. */
const HANGING = new Vector3(0, -0.16, -0.28);

/** On the back of a donkey, what is long lies along it. */
const BACK = new Matrix4()
    .makeRotationY(Math.PI / 2)
    .setPosition(0, 1.22, -0.05);

/** Milliseconds that the picture takes to catch up with a tick. */
const GLIDE = 200;

const UP = new Vector3(0, 1, 0);

type Shapes = InstancedMesh<BufferGeometry, MeshStandardMaterial>;

/** Everything about one body: how it is drawn near and far. */
interface Figure {
    body: Body;
    near: Shapes;
    far: Shapes;
    shadow: MeshDepthMaterial;
}

/** Someone on the roads as he is drawn, for as long as he is there. */
interface Walker {
    carrier: Carrier;
    size: number;
    /** From 0 to 1. Whatever everyone does at his own time follows from it. */
    own: number;
    gait: Gait;
    /** Where he looks, and where he will look when he has turned, in radians. */
    turn: number;
    aim: number;
    /** Whether he stands when this step begins, and for how many ticks, to turn. */
    stood: boolean;
    pause: number;
    /** How far he was from his way at the tick in which it moved. */
    aside: Spot;
    asideSince: number;
    /** Meters that a donkey has stepped aside to turn, and which way that is. */
    room: number;
    outward: number;
    /** How much he holds a load, and how much he rests: from 0 to 1. */
    hold: number;
    rest: number;
    /** Meters that a donkey bends its legs, so that all of them reach the ground. */
    sink: number;
    at: Matrix4;
}

/**
 * The tick to draw, which is a little behind the engine. Between two messages it
 * moves on evenly, and it never passes the last tick that was told.
 */
export class Clock {
    private from = 0;
    private to = 0;
    private since = -Infinity;

    tell(tick: number, now: number): void {
        this.from = this.at(now);
        this.to = tick;
        this.since = now;
    }

    at(now: number): number {
        const part = (now - this.since) / GLIDE;

        return part >= 1
            ? this.to
            : this.from + (this.to - this.from) * Math.max(0, part);
    }
}

/** Everyone on the roads, what they carry, and what lies at flags. */
export class People {
    /** Add this to the scene. */
    readonly group = new Group();
    private readonly clock = new Clock();
    private readonly material = new MeshStandardMaterial({
        vertexColors: true,
        // A boat and a pot are seen from inside too.
        side: DoubleSide,
        roughness: 0.85,
    });
    /** A man and a donkey. */
    private readonly figures: Figure[];
    /** One for each kind of goods. */
    private readonly goods: Shapes[];
    /** Where each kind lies on a donkey: with its middle over the back. */
    private readonly backs: Matrix4[];
    /** What was told and is not drawn yet. */
    private readonly coming: Traffic[] = [];
    private told: Traffic | null = null;
    private shown: (Traffic & Network) | null = null;
    private shownTick = -1;
    private readonly shownFrom = new Vector3(Infinity);
    private shownAt = -Infinity;
    /** Seconds in which people have moved, for those who wait. */
    private life = 0;
    /** In the order of the carriers. */
    private walkers: Walker[] = [];
    /** Where the goods of each kind lie. */
    private lying: Matrix4[][] = [];
    /** Which good lies at each of the places of a flag, by its own name. */
    private places = new Map<number, (string | null)[]>();
    private tags: Sprite[] = [];

    /** With `calm`, those who wait stand still. */
    constructor(
        private readonly ground: Ground,
        private readonly calm: boolean,
    ) {
        this.figures = [
            { body: MAN, shape: settler },
            { body: BEAST, shape: donkey },
        ].map(({ body, shape }) => {
            const { material, shadow } = poseMaterials(body);
            const [near, far] = [shape(), shape(true)].map((one) => {
                const mesh = instanced(one, material);
                mesh.customDepthMaterial = shadow;
                makeRoom(mesh, body, 8);

                return mesh;
            });

            return { body, near, far, shadow };
        });
        const shapes = goodsShapes();
        this.goods = shapes.map((shape) => instanced(shape, this.material));
        this.backs = shapes.map((shape) => {
            shape.computeBoundingBox();
            const { x, z } = shape.boundingBox!.getCenter(new Vector3());

            return BACK.clone().multiply(new Matrix4().setPosition(-x, 0, -z));
        });
        this.group.add(
            ...this.figures.flatMap(({ near, far }) => [near, far]),
            ...this.goods,
        );
    }

    /** `now` is on the same clock as that of `update`, in milliseconds. */
    tell(traffic: Traffic, now: number): void {
        const { told } = this;
        this.clock.tell(traffic.tick, now);

        if (
            told?.carriers !== traffic.carriers ||
            told.goods !== traffic.goods ||
            told.flags !== traffic.flags ||
            told.roads !== traffic.roads
        ) {
            this.told = traffic;
            this.coming.push(traffic);

            // A hidden tab draws no frames, and the list would only grow.
            while (
                this.coming.length > 1 &&
                this.coming[1].tick <= this.clock.at(now)
            ) {
                this.coming.shift();
            }
        }
    }

    /**
     * Call it once per frame, after the camera has moved. Does nothing while
     * nobody can have moved, and nobody can look different from `eye`.
     */
    update(eye: Vector3, now: number): void {
        const tick = this.clock.at(now);
        let next: Traffic | undefined;

        // Not before its tick, or people would jump ahead at every node.
        while (this.coming.length > 0 && this.coming[0].tick <= tick) {
            next = this.coming.shift();
        }

        if (next) {
            const isNew = next.goods !== this.shown?.goods;
            this.meet({ map: this.ground.map, ...next }, tick);

            if (isNew) {
                this.layGoods(next.goods);
            }
        } else if (tick === this.shownTick && eye.equals(this.shownFrom)) {
            return;
        }

        if (this.shown && (next || tick !== this.shownTick)) {
            const ticks = Math.max(0, tick - this.shownTick);
            this.life += Math.min(now - this.shownAt, LONGEST_FRAME) / 1000;

            for (const walker of this.walkers) {
                this.move(this.shown, walker, tick, ticks);
            }
        }

        this.shownTick = tick;
        this.shownAt = now;
        this.shownFrom.copy(eye);
        this.draw(eye);
    }

    dispose(): void {
        for (const mesh of [
            ...this.figures.flatMap(({ near, far }) => [near, far]),
            ...this.goods,
        ]) {
            mesh.geometry.dispose();
            mesh.dispose();
        }

        for (const { near, shadow } of this.figures) {
            near.material.dispose();
            shadow.dispose();
        }

        this.material.dispose();
        this.clearTags();
    }

    /** Finds everyone again after a change, and lets newcomers in. */
    private meet(next: Traffic & Network, tick: number): void {
        const { shown } = this;
        const known = new Map(
            this.walkers.map((walker) => [walker.carrier.id, walker]),
        );
        this.shown = next;
        this.walkers = next.carriers.map((carrier) => {
            const walker = known.get(carrier.id);

            if (!walker || !shown) {
                return this.newcomer(next, carrier, tick);
            }

            const before = walker.carrier;
            const { road, from, to, start } = before;
            const hasStepped =
                from !== carrier.from ||
                to !== carrier.to ||
                start !== carrier.start;
            walker.carrier = carrier;

            if (hasStepped) {
                walker.pause = 0;
                const hasStopped =
                    from === to || isStop(next, walker.carrier, carrier.from);
                const { aim } = this.wayOf(next, walker, carrier.start);
                const left = Math.abs(turnBetween(walker.turn, aim)) - VEER;
                // Who did not stop turns while he goes on, as far as he can.
                walker.pause = Math.min(
                    carrier.ticks * (hasStopped ? STANDS : STANDS / 2),
                    Math.max(0, left) / turnsOf(carrier),
                );
                walker.stood = hasStopped || walker.pause > 0;
            }

            if (road !== carrier.road || hasChanged(shown, next, carrier)) {
                // The same step along the roads as they were, where he meant to go.
                const was = {
                    ...walker,
                    carrier: hasStepped ? { ...carrier, road } : before,
                };
                const [old, now] = [
                    this.wayOf(shown, was, tick),
                    this.wayOf(next, walker, tick),
                ];
                const [x, z] = [old.x - now.x, old.z - now.z];

                // A change somewhere else does not hold him up.
                if (Math.hypot(x, z) > 0.001) {
                    const left = asideAt(walker, tick);
                    walker.aside = { x: left.x + x, z: left.z + z };
                    walker.asideSince = tick;
                }
            }

            return walker;
        });
    }

    private newcomer(network: Network, carrier: Carrier, tick: number): Walker {
        const { ground } = this;
        const { kind, road, load } = carrier;
        const isDonkey = kind === DONKEY;
        // Every man has a height of his own, from 1.7 to 1.85 m.
        const size = isDonkey
            ? 1
            : (1.7 + (Math.max(road, 0) % 4) * 0.05) / 1.8;
        const own = (Math.max(road, 0) * 0.618) % 1;
        const walker = { carrier, turn: 0, aim: 0, stood: true, pause: 0 };
        // Who already waits looks along his road, and not south.
        const nodes = roadsOf(network).get(road)?.nodes;

        if (nodes && carrier.from === carrier.to) {
            const at = nodes.indexOf(carrier.from);
            const [a, b] = [Math.max(0, at - 1), at + 1].map((i) =>
                ground.position(nodes[Math.min(nodes.length - 1, i)]),
            );
            walker.aim = Math.atan2(b.x - a.x, b.z - a.z);
        }

        const { x, z, aim } = this.wayOf(network, walker, tick);

        return {
            ...walker,
            size,
            own,
            turn: aim,
            aim,
            gait: new Gait(
                isDonkey ? BEAST : MAN,
                size,
                (east, south) => ground.height(east, south),
                { x, z, turn: aim },
                own,
            ),
            aside: { x: 0, z: 0 },
            asideSince: -Infinity,
            room: 0,
            outward: 0,
            hold: load ? 1 : 0,
            rest: 0,
            sink: 0,
            at: new Matrix4(),
        };
    }

    /** Brings someone to where he is at this tick, with his hands and feet. */
    private move(
        traffic: Traffic & Network,
        walker: Walker,
        tick: number,
        ticks: number,
    ): void {
        const { carrier, gait, size } = walker;
        const { load, from, to } = carrier;
        const way = this.wayOf(traffic, walker, tick);
        const aside = asideAt(walker, tick);
        walker.aim = way.aim;
        this.turn(walker, way.outward, ticks);

        if (carrier.kind === DONKEY) {
            // Its head swings away from the carrier, and its tail not toward him.
            const across =
                way.outward === null
                    ? 0
                    : Math.abs(Math.cos(walker.turn - way.outward));
            walker.room = toward(
                walker.room,
                across * ROOM_TO_TURN,
                STEP_ASIDE * ticks,
            );
            walker.outward = way.outward ?? walker.outward;
        }

        const { room, outward } = walker;
        const x = way.x + aside.x + Math.sin(outward) * room;
        const z = way.z + aside.z + Math.cos(outward) * room;
        gait.move({ x, z, turn: walker.turn }, ticks);

        const grabs = load !== null || this.isGrabbing(traffic, carrier, tick);
        walker.hold = toward(walker.hold, grabs ? 1 : 0, ticks / GRAB);
        const rests = from === to && gait.walk === 0 && !this.calm;
        walker.rest = toward(walker.rest, rests ? 1 : 0, ticks / REST);
        walker.at.compose(
            new Vector3(x, this.ground.height(x, z), z),
            new Quaternion().setFromAxisAngle(UP, walker.turn),
            new Vector3(size, size, size),
        );

        if (carrier.kind === DONKEY) {
            this.settle(walker, ticks);
        }
    }

    /**
     * Tilts a donkey with the land between its hind and its fore feet. It bends its
     * legs as far as the longest of them needs.
     */
    private settle(walker: Walker, ticks: number): void {
        const { at, gait } = walker;
        const { hip, ankle, legs, sway } = BEAST;
        const [hind, fore] = legs.map(({ z }) => {
            const { x, z: south } = new Vector3(0, 0, z).applyMatrix4(at);

            return this.ground.height(x, south);
        });
        const slope = (fore - hind) / (legs[1].z - legs[0].z);
        at.multiply(new Matrix4().makeRotationX(-Math.atan(slope)));

        const inverse = at.clone().invert();
        const missing = gait.feet.map((foot, i) => {
            const { y, z } = new Vector3().copy(foot).applyMatrix4(inverse);
            const round = (gait.phase + legs[i].offset) * Math.PI * 2;
            const ahead = z - legs[i].z - sway * gait.walk * Math.cos(round);
            const down = Math.sqrt(Math.max(0, LONGEST_LEG ** 2 - ahead ** 2));

            return hip - ankle - y - down;
        });
        walker.sink = toward(
            walker.sink,
            Math.max(0, ...missing),
            SINKING * ticks,
        );
    }

    /** `outward` is the turn away from the other one on a donkey road. */
    private turn(walker: Walker, outward: number | null, ticks: number): void {
        const { turn, aim, carrier } = walker;
        const left = turnBetween(turn, aim);
        const most = turnsOf(carrier) * ticks;

        if (Math.abs(left) <= most) {
            walker.turn = aim;
        } else {
            // To turn round, both of them turn their backs on each other.
            const way =
                outward !== null && Math.abs(left) > 2
                    ? turnBetween(turn, outward)
                    : left;
            walker.turn = turn + Math.sign(way) * most;
        }
    }

    /** Whether he is about to take a good from the flag that he comes to. */
    private isGrabbing(
        traffic: Traffic & Network,
        { kind, road, from, to, start, ticks }: Carrier,
        tick: number,
    ): boolean {
        return (
            from !== to &&
            kind !== DONKEY &&
            tick > start + ticks - GRAB - GRAB_EARLY &&
            traffic.goods.some((good) => good.at === to && good.road === road)
        );
    }

    /** Everyone near with all details, and everyone else more simply. */
    private draw(eye: Vector3): void {
        const goods = this.goods.map((_, kind) => [
            ...(this.lying[kind] ?? []),
        ]);
        const farGoods = this.goods.map((): Matrix4[] => []);
        const spot = new Vector3();
        // Those with a shadow first.
        const sorted = this.walkers.map((walker) => ({
            walker,
            distance: spot.setFromMatrixPosition(walker.at).distanceTo(eye),
        }));
        const isNear = ({ distance }: { distance: number }) =>
            distance < SIMPLER;
        const hasShadow = ({ distance }: { distance: number }) =>
            distance < SHADOWS;

        for (const { body, near, far } of this.figures) {
            const own = sorted.filter(
                ({ walker }) =>
                    (walker.carrier.kind === DONKEY) === (body === BEAST),
            );
            const away = own.filter((one) => !isNear(one));
            const shaded = away.filter(hasShadow);
            this.drawFigures(near, body, own.filter(isNear));
            this.drawFigures(
                far,
                body,
                [...shaded, ...away.filter((one) => !hasShadow(one))],
                shaded.length,
            );
        }

        for (const { walker, distance } of sorted) {
            const { carrier, at, hold, sink } = walker;
            const { load, kind } = carrier;

            if (load) {
                const place = at
                    .clone()
                    .multiply(new Matrix4().setPosition(0, -sink, 0))
                    .multiply(
                        kind === DONKEY ? this.backs[load.kind] : HOLDING,
                    );

                if (kind !== DONKEY && hold < 1) {
                    const low = HANGING.clone().multiplyScalar(1 - hold);
                    place.multiply(new Matrix4().setPosition(low));
                }

                (hasShadow({ distance }) ? goods : farGoods)[load.kind].push(
                    place,
                );
            }
        }

        this.goods.forEach((mesh, i) =>
            place(mesh, [...goods[i], ...farGoods[i]], goods[i].length),
        );
    }

    private drawFigures(
        mesh: Shapes,
        body: Body,
        all: { walker: Walker }[],
        shaded = all.length,
    ): void {
        makeRoom(mesh, body, all.length);
        const numbers = poseNumbers(body).map(
            ([name]) =>
                mesh.geometry.attributes[name] as InstancedBufferAttribute,
        );
        const [gaits, idles, ...feet] = numbers;

        all.forEach(({ walker }, i) => {
            const { gait, hold, rest, sink, own, at, turn } = walker;
            const time = this.life * (0.7 + 0.6 * own) + own * 50;
            const glance = Math.sin(time * 0.6) * Math.sin(time * 0.23 + 1);
            const inverse = at.clone().invert();
            gaits.setXYZ(i, gait.phase, gait.walk, hold);
            idles.setXYZ(
                i,
                Math.sin(time * 0.8) * 0.03 * rest,
                glance * 0.6 * rest,
                sink,
            );

            gait.feet.forEach((foot, leg) => {
                const { x, y, z } = new Vector3()
                    .copy(foot)
                    .applyMatrix4(inverse);
                feet[leg].setXYZW(i, x, y, z, foot.turn - turn);
            });
        });

        if (all.length > 0) {
            numbers.forEach((one) => (one.needsUpdate = true));
        }

        place(
            mesh,
            all.map(({ walker }) => walker.at),
            shaded,
        );
    }

    /**
     * Where someone's way has brought him at this tick, where he looks there,
     * and on a donkey road which turn leads away from the other one.
     */
    private wayOf(
        network: Network,
        {
            carrier,
            aim,
            stood,
            pause,
        }: Pick<Walker, 'carrier' | 'aim' | 'stood' | 'pause'>,
        tick: number,
    ): Spot & { aim: number; outward: number | null } {
        const { kind, road, from, to, start, ticks } = carrier;
        const own = roadsOf(network).get(road);
        const lane = own && isDonkeyRoad(network.roads, road) ? own : undefined;
        const [first, last] = [from, to].map(
            (node) => own?.nodes.indexOf(node) ?? -1,
        );
        const spotAt = (part: number) => {
            const spot =
                from === to
                    ? this.passing(network, from)
                    : this.wayBetween(network, from, to, part);

            return lane
                ? (this.inLane(network, lane, carrier, part) ?? spot)
                : spot;
        };
        const outwardAt = (part: number) => {
            if (!lane || first === -1) {
                return null;
            }

            const along = first + (last - first) * part;
            const [inside, outside] = [0, kind === DONKEY ? -1 : 1].map(
                (side) => this.beside(lane, along, side),
            );

            return Math.atan2(outside.x - inside.x, outside.z - inside.z);
        };

        if (from === to) {
            return { ...spotAt(0), aim, outward: outwardAt(0) };
        }

        // At the end of his own road he turns round.
        const isEnd = first !== -1 && last !== -1 && network.flags[to] !== -1;
        const early = isEnd ? Math.min(EARLY, ticks * STANDS - pause) : 0;
        const part = progress(
            tick - start - pause,
            ticks - pause - early,
            stood,
            isStop(network, carrier, to),
        );
        const [behind, ahead] = [part - 0.02, part + 0.02].map((near) =>
            spotAt(Math.min(1, Math.max(0, near))),
        );
        const back = isEnd && part === 1 ? Math.PI : 0;

        return {
            ...spotAt(part),
            aim: Math.atan2(ahead.x - behind.x, ahead.z - behind.z) + back,
            outward: outwardAt(part),
        };
    }

    /**
     * His place on his own donkey road, or on the last half step to it. Null
     * where he walks like everyone.
     */
    private inLane(
        network: Network,
        own: Road,
        { kind, from, to }: Carrier,
        part: number,
    ): Spot | null {
        const side = kind === DONKEY ? -LANE : LANE;
        const [start, end] = [from, to].map((node) => own.nodes.indexOf(node));

        if (start !== -1) {
            return this.beside(own, start + (end - start) * part, side);
        }

        return end !== -1 && part > 0.5
            ? between(
                  this.wayBetween(network, from, to, 0.5),
                  this.beside(own, end, side),
                  part * 2 - 1,
              )
            : null;
    }

    /** `along` counts steps from the first node. `side` is in meters. */
    private beside({ nodes }: Road, along: number, side: number): Spot {
        const { ground } = this;
        const last = nodes.length - 1;
        const at = Math.round(along);
        // As if the road went on straight past its flags.
        const [node, before, after] = [at, at - 1, at + 1].map((i) => {
            const near = Math.min(last - 1, Math.max(0, i));
            const [a, b] = [near, near + 1].map((n) =>
                ground.position(nodes[n]),
            );

            return between(a, b, i - near);
        });
        const part = along - at + 0.5;
        const ahead = between(
            { x: node.x - before.x, z: node.z - before.z },
            { x: after.x - node.x, z: after.z - node.z },
            part,
        );
        const length = Math.hypot(ahead.x, ahead.z);
        const spot = bendAt(before, node, after, part);

        // Between a flag and the middle of the step he gains on the pole.
        const near = Math.min(along, last - along);
        const inward = Math.max(0, 1 - near * 2) * TURNING;
        const [east, south] = [ahead.x / length, ahead.z / length];
        const back = along < last / 2 ? inward : -inward;

        return {
            x: spot.x - south * side + east * back,
            z: spot.z + east * side + south * back,
        };
    }

    /** A place on the way from one node to the next, along the drawn road. */
    private wayBetween(
        network: Network,
        from: number,
        to: number,
        part: number,
    ): Spot {
        return part < 0.5
            ? this.halfWay(network, from, to, part * 2)
            : this.halfWay(network, to, from, (1 - part) * 2);
    }

    /** From where people pass a node to the middle of a step. */
    private halfWay(
        network: Network,
        node: number,
        toward: number,
        part: number,
    ): Spot {
        const { ground } = this;
        const next = ground.position(toward);
        const others = this.throughRoad(network, node);

        if (others.includes(toward)) {
            const before = others[0] === toward ? others[1] : others[0];

            return bendAt(
                ground.position(before),
                ground.position(node),
                next,
                0.5 + part / 2,
            );
        }

        const middle = between(ground.position(node), next, 0.5);

        return between(this.passing(network, node), middle, part);
    }

    /** The nodes before and after this one when it is in the middle of a road. */
    private throughRoad({ flags, roads }: Network, node: number): number[] {
        return flags[node] === -1
            ? [1, 2, 3, 4, 5, 6]
                  .filter((direction) => roads[node] & (1 << (direction - 1)))
                  .map((direction) =>
                      neighbour(this.ground.map.size, node, direction),
                  )
            : [];
    }

    /** Where people pass a node: in the bend of a road, or beside a pole. */
    private passing(network: Network, node: number): Spot {
        const { ground } = this;
        const { x, z } = ground.position(node);
        const [before, after] = this.throughRoad(network, node);

        if (after !== undefined) {
            return bendAt(
                ground.position(before),
                { x, z },
                ground.position(after),
                0.5,
            );
        }

        return { x, z: network.flags[node] === -1 ? z : z + PASSING };
    }

    /** Every good keeps its place until it is taken. */
    private layGoods(goods: WaitingGood[]): void {
        const { ground } = this;
        const places = new Map<number, (string | null)[]>();
        const flags = Map.groupBy(goods, ({ at }) => at);
        this.lying = this.goods.map(() => []);
        this.clearTags();

        for (const [flag, here] of flags) {
            const names = here.map(
                ({ since, kind, target }, i) =>
                    `${since} ${kind} ${target} ${here.slice(0, i).filter((o) => o.since === since && o.kind === kind && o.target === target).length}`,
            );
            const old =
                this.places.get(flag) ?? Array<null>(FLAG_ROOM).fill(null);
            const kept = old.map((name) =>
                name !== null && names.includes(name) ? name : null,
            );
            places.set(flag, kept);
            const { x, y, z } = ground.position(flag);

            names.forEach((name, i) => {
                if (!kept.includes(name) && kept.includes(null)) {
                    kept[kept.indexOf(null)] = name;
                }

                const spot = kept.indexOf(name);

                if (spot !== -1) {
                    const angle = ((spot + 0.5) / FLAG_ROOM) * Math.PI * 2;
                    const east = x + Math.cos(angle) * RING;
                    const south = z + Math.sin(angle) * RING;

                    // What is long points to the pole, so it lies on no other.
                    this.lying[here[i].kind].push(
                        new Matrix4()
                            .makeRotationY(-angle)
                            .setPosition(
                                east,
                                ground.height(east, south),
                                south,
                            ),
                    );
                }
            });

            if (here.length > FLAG_ROOM) {
                const tag = numberTag(`+${here.length - FLAG_ROOM}`);
                tag.position.set(x, y + 3.4, z);
                this.tags.push(tag);
                this.group.add(tag);
            }
        }

        this.places = places;
    }

    private clearTags(): void {
        for (const tag of this.tags) {
            tag.removeFromParent();
            tag.material.map?.dispose();
            tag.material.dispose();
        }

        this.tags = [];
    }
}

function instanced(
    shape: BufferGeometry,
    material: MeshStandardMaterial,
): Shapes {
    const mesh: Shapes = new InstancedMesh(shape, material, 8);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // They are all over the map, like flags.
    mesh.frustumCulled = false;
    let count = 0;
    mesh.onBeforeShadow = () => {
        ({ count } = mesh);
        mesh.count = mesh.userData.shaded as number;
    };
    mesh.onAfterShadow = () => {
        mesh.count = count;
    };

    return mesh;
}

/** Gives a figure numbers for the poses of so many. */
function makeRoom({ geometry }: Shapes, body: Body, count: number): void {
    if (count > (geometry.attributes.aGait?.count ?? 0)) {
        // Frees the old numbers on the graphics card. The shape stays in use.
        geometry.dispose();

        for (const [name, size] of poseNumbers(body)) {
            geometry.setAttribute(
                name,
                new InstancedBufferAttribute(
                    new Float32Array(count * 2 * size),
                    size,
                ),
            );
        }
    }
}

/** Draws a shape at all of these places. The first `shaded` have a shadow. */
function place(mesh: Shapes, places: Matrix4[], shaded: number): void {
    if (places.length > mesh.instanceMatrix.count) {
        // Frees the old numbers on the graphics card. The mesh stays in use.
        mesh.dispose();
        mesh.instanceMatrix = new InstancedBufferAttribute(
            new Float32Array(places.length * 2 * 16),
            16,
        );
    }

    if (places.length > 0 || mesh.count > 0) {
        places.forEach((at, i) => mesh.setMatrixAt(i, at));
        mesh.instanceMatrix.needsUpdate = true;
    }

    mesh.count = places.length;
    mesh.userData.shaded = shaded;
}

/** Whether his own road is another one now, or a road at the step that he takes. */
function hasChanged(
    before: Network,
    after: Network,
    { road, from, to }: Carrier,
): boolean {
    return (
        (before.flags !== after.flags || before.roads !== after.roads) &&
        [from, to, ...(roadsOf(before).get(road)?.nodes ?? [])].some(
            (node) =>
                before.flags[node] !== after.flags[node] ||
                before.roads[node] !== after.roads[node],
        )
    );
}

/** Whether someone who comes to this node stands there for a moment. */
function isStop(
    network: Network,
    { road, load, goal }: Carrier,
    node: number,
): boolean {
    const own = roadsOf(network).get(road);

    return (
        own !== undefined &&
        (node === road
            ? load === null && goal === -1
            : network.flags[node] !== -1 && own.nodes.includes(node))
    );
}

/** The part of the way after `time`. Who stands before or after it speeds up or slows down. */
function progress(
    time: number,
    all: number,
    startsSlowly: boolean,
    endsSlowly: boolean,
): number {
    const [first, last] = [startsSlowly, endsSlowly].map((isSlow) =>
        isSlow ? Math.min(SPEEDING, all / 2) : 0,
    );
    const speed = 1 / (all - (first + last) / 2);
    const left = all - time;

    if (time <= 0) {
        return 0;
    }

    if (left <= 0) {
        return 1;
    }

    return time < first
        ? (speed * time * time) / (2 * first)
        : left < last
          ? 1 - (speed * left * left) / (2 * last)
          : speed * (time - first / 2);
}

function turnsOf({ kind }: Carrier): number {
    return kind === DONKEY ? DONKEY_TURNS : TURNS;
}

/** How far someone still is from his way after it has moved. */
function asideAt({ aside, asideSince }: Walker, tick: number): Spot {
    const left = Math.max(0, 1 - (tick - asideSince) / ASIDE);

    return { x: aside.x * left, z: aside.z * left };
}

function toward(from: number, to: number, most: number): number {
    return from + Math.min(most, Math.max(-most, to - from));
}

/** Fog with dark text and one cut corner, as large on the screen from anywhere. */
function numberTag(text: string): Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 72;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#c9d6d3';
    pen.beginPath();
    pen.moveTo(0, 0);
    pen.lineTo(104, 0);
    pen.lineTo(128, 24);
    pen.lineTo(128, 72);
    pen.lineTo(0, 72);
    pen.fill();
    pen.fillStyle = '#1b1614';
    pen.font = '600 52px "Instrument Sans", sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 60, 40);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const tag = new Sprite(
        // Over everything, or a tree would hide it.
        new SpriteMaterial({ map, sizeAttenuation: false, depthTest: false }),
    );
    tag.scale.set(0.0355, 0.02, 1);
    tag.renderOrder = 1;

    return tag;
}
