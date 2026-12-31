import {
    CanvasTexture,
    CapsuleGeometry,
    CylinderGeometry,
    DoubleSide,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    LatheGeometry,
    Matrix4,
    MeshStandardMaterial,
    Quaternion,
    SphereGeometry,
    Sprite,
    SpriteMaterial,
    SRGBColorSpace,
    Vector2,
    Vector3,
} from 'three';
import type { BufferGeometry } from 'three';
import { DONKEY, FLAG_ROOM, roadsOf } from '../sim/carriers';
import type { Carrier, Road, WaitingGood } from '../sim/carriers';
import { neighbour } from '../sim/map';
import { isDonkeyRoad } from '../sim/roads';
import type { Flags, Roads } from '../sim/roads';
import { goodsShapes, joined } from './goods';
import type { Ground } from './ground';
import { bendAt, between, colored } from './roads';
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

/** Ticks in which a carrier goes aside, before his donkey can be there. */
const ASIDE = 20;

/** Where a load is held: in front of the chest. */
const HOLD = new Matrix4().setPosition(0, 1.02, 0.36);

/** On the back of a donkey, what is long lies along it. */
const BACK = new Matrix4()
    .makeRotationY(Math.PI / 2)
    .setPosition(0, 1.22, -0.05);

/** Milliseconds that the picture takes to catch up with a tick. */
const GLIDE = 200;

const UP = new Vector3(0, 1, 0);

type Shapes = InstancedMesh<BufferGeometry, MeshStandardMaterial>;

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
    /** Someone with empty hands, someone who carries, and a donkey. */
    private readonly figures: Shapes[];
    /** One for each kind of goods. */
    private readonly goods: Shapes[];
    /** Where each kind lies on a donkey: with its middle over the back. */
    private readonly backs: Matrix4[];
    /** What was told and is not drawn yet. */
    private readonly coming: Traffic[] = [];
    private told: Traffic | null = null;
    private shown: Traffic | null = null;
    private shownTick = -1;
    /** Where the goods of each kind lie. */
    private lying: Matrix4[][] = [];
    /** Which good lies at each of the places of a flag, by its own name. */
    private places = new Map<number, (string | null)[]>();
    private tags: Sprite[] = [];
    /** How everyone is turned who has a road, for when he stands. */
    private readonly turns = new Map<string, number>();
    /** Every donkey road, and the tick in which it became one. */
    private lanes = new Map<number, number>();

    constructor(private readonly ground: Ground) {
        const instanced = (shape: BufferGeometry) => {
            const mesh: Shapes = new InstancedMesh(shape, this.material, 8);
            mesh.count = 0;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            // They are all over the map, like flags.
            mesh.frustumCulled = false;

            return mesh;
        };
        this.figures = [settler(false), settler(true), donkey()].map(instanced);
        const shapes = goodsShapes();
        this.goods = shapes.map(instanced);
        this.backs = shapes.map((shape) => {
            shape.computeBoundingBox();
            const { x, z } = shape.boundingBox!.getCenter(new Vector3());

            return BACK.clone().multiply(new Matrix4().setPosition(-x, 0, -z));
        });
        this.group.add(...this.figures, ...this.goods);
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

    /** Call it once per frame. Does nothing while nobody can have moved. */
    update(now: number): void {
        const tick = this.clock.at(now);
        let next: Traffic | undefined;

        // Not before its tick, or people would jump ahead at every node.
        while (this.coming.length > 0 && this.coming[0].tick <= tick) {
            next = this.coming.shift();
        }

        if (next) {
            const isNew = next.goods !== this.shown?.goods;
            this.findLanes(next);
            this.shown = next;

            if (isNew) {
                this.layGoods(next.goods);
            }
        } else if (tick === this.shownTick) {
            return;
        }

        this.shownTick = tick;

        if (this.shown) {
            this.moveEveryone(this.shown, tick);
        }
    }

    dispose(): void {
        for (const mesh of [...this.figures, ...this.goods]) {
            mesh.geometry.dispose();
            mesh.dispose();
        }

        this.material.dispose();
        this.clearTags();
    }

    private findLanes(next: Traffic): void {
        const { shown, lanes } = this;

        if (next.roads === shown?.roads) {
            return;
        }

        const middles = [...roadsOf({ map: this.ground.map, ...next }).keys()];
        this.lanes = new Map(
            middles
                .filter((middle) => isDonkeyRoad(next.roads, middle))
                .map((middle) => {
                    // Half of a donkey road was one before.
                    const isOld = !shown || isDonkeyRoad(shown.roads, middle);

                    return [
                        middle,
                        lanes.get(middle) ?? (isOld ? -Infinity : next.tick),
                    ];
                }),
        );
    }

    private moveEveryone(traffic: Traffic, tick: number): void {
        const people: Matrix4[][] = [[], [], []];
        const goods = this.goods.map((_, kind) => [
            ...(this.lying[kind] ?? []),
        ]);

        for (const carrier of traffic.carriers) {
            const { kind, road, load } = carrier;
            const isDonkey = kind === DONKEY;
            const { x, z, turn } = this.placeOf(traffic, carrier, tick);
            // Every man has a height of his own, from 1.7 to 1.85 m.
            const size = isDonkey
                ? 1
                : (1.7 + (Math.max(road, 0) % 4) * 0.05) / 1.8;
            const at = new Matrix4().compose(
                new Vector3(x, this.ground.height(x, z), z),
                new Quaternion().setFromAxisAngle(UP, turn),
                new Vector3(size, size, size),
            );
            people[isDonkey ? 2 : load ? 1 : 0].push(at);

            if (load) {
                goods[load.kind].push(
                    at
                        .clone()
                        .multiply(isDonkey ? this.backs[load.kind] : HOLD),
                );
            }
        }

        this.figures.forEach((mesh, i) => place(mesh, people[i]));
        this.goods.forEach((mesh, i) => place(mesh, goods[i]));
    }

    private placeOf(
        traffic: Traffic,
        carrier: Carrier,
        tick: number,
    ): Spot & { turn: number } {
        const { kind, road, from, to, start, ticks } = carrier;
        const name = `${road} ${kind}`;
        const spotAt = (part: number) => {
            const spot =
                from === to
                    ? this.passing(traffic, from)
                    : this.wayBetween(traffic, from, to, part);
            const since = this.lanes.get(road);

            return since === undefined
                ? spot
                : between(
                      spot,
                      this.inLane(traffic, carrier, part) ?? spot,
                      Math.min(1, (tick - since) / ASIDE),
                  );
        };

        if (from === to) {
            return { ...spotAt(0), turn: this.turns.get(name) ?? 0 };
        }

        const part = Math.min(1, Math.max(0, (tick - start) / ticks));
        const [behind, ahead] = [part - 0.02, part + 0.02].map((near) =>
            spotAt(Math.min(1, Math.max(0, near))),
        );
        const turn = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);

        if (road !== -1) {
            this.turns.set(name, turn);
        }

        return { ...spotAt(part), turn };
    }

    /**
     * His place on his own donkey road, or on the last half step to it. Null
     * where he walks like everyone.
     */
    private inLane(
        traffic: Traffic,
        { kind, road, from, to }: Carrier,
        part: number,
    ): Spot | null {
        const own = roadsOf({ map: this.ground.map, ...traffic }).get(road)!;
        const side = kind === DONKEY ? -LANE : LANE;
        const [start, end] = [from, to].map((node) => own.nodes.indexOf(node));

        if (start !== -1) {
            return this.beside(own, start + (end - start) * part, side);
        }

        return end !== -1 && part > 0.5
            ? between(
                  this.wayBetween(traffic, from, to, 0.5),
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
        traffic: Traffic,
        from: number,
        to: number,
        part: number,
    ): Spot {
        return part < 0.5
            ? this.halfWay(traffic, from, to, part * 2)
            : this.halfWay(traffic, to, from, (1 - part) * 2);
    }

    /** From where people pass a node to the middle of a step. */
    private halfWay(
        traffic: Traffic,
        node: number,
        toward: number,
        part: number,
    ): Spot {
        const { ground } = this;
        const next = ground.position(toward);
        const others = this.throughRoad(traffic, node);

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

        return between(this.passing(traffic, node), middle, part);
    }

    /** The nodes before and after this one when it is in the middle of a road. */
    private throughRoad({ flags, roads }: Traffic, node: number): number[] {
        return flags[node] === -1
            ? [1, 2, 3, 4, 5, 6]
                  .filter((direction) => roads[node] & (1 << (direction - 1)))
                  .map((direction) =>
                      neighbour(this.ground.map.size, node, direction),
                  )
            : [];
    }

    /** Where people pass a node: in the bend of a road, or beside a pole. */
    private passing(traffic: Traffic, node: number): Spot {
        const { ground } = this;
        const { x, z } = ground.position(node);
        const [before, after] = this.throughRoad(traffic, node);

        if (after !== undefined) {
            return bendAt(
                ground.position(before),
                { x, z },
                ground.position(after),
                0.5,
            );
        }

        return { x, z: traffic.flags[node] === -1 ? z : z + PASSING };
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

/** Draws a shape at all of these places. */
function place(mesh: Shapes, places: Matrix4[]): void {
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

// Fog, dulled and warmer, or the sky would turn it blue like a player.
const CLOTH = '#8d8a7e';
const LEATHER = '#3a2e2a';
const SKIN = '#9a6a4b';
const HAIR = '#2a1f19';

type Point = [number, number, number];

/** A round limb from one point to another. */
function limb(
    from: Point,
    to: Point,
    start: number,
    end: number,
    color: string,
): BufferGeometry {
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    const way = b.clone().sub(a);
    const shape = new CylinderGeometry(end, start, way.length(), 7, 1);

    return colored(shape, color)
        .applyQuaternion(
            new Quaternion().setFromUnitVectors(UP, way.normalize()),
        )
        .translate(...a.add(b).multiplyScalar(0.5).toArray());
}

/**
 * A Roman, 1.8 m tall, who looks along z: a short tunic to the knee, a broad
 * belt, sandals and short dark hair. The kit's person is only a model for it.
 */
export function settler(carries: boolean): BufferGeometry {
    const sides = [-1, 1];
    const tunic = new LatheGeometry(
        [
            [0.17, 0.52],
            [0.225, 0.5],
            [0.2, 0.76],
            [0.165, 1],
            [0.185, 1.13],
            [0.2, 1.3],
            [0.175, 1.42],
            [0.09, 1.49],
            [0.05, 1.5],
        ].map(([x, y]) => new Vector2(x, y)),
        18,
    );
    const { position } = tunic.attributes;

    // Pleats that fall from the belt.
    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [
            position.getX(i),
            position.getY(i),
            position.getZ(i),
        ];
        const pleat = y < 0.9 ? 1 + 0.07 * (i % 2 ? 1 : -1) * (1 - y) : 1;
        position.setXYZ(i, x * pleat, y, z * 0.68 * pleat);
    }

    tunic.computeVertexNormals();

    return joined([
        colored(tunic, CLOTH),
        colored(new CylinderGeometry(0.182, 0.182, 0.065, 14, 1, true), LEATHER)
            .scale(1, 1, 0.72)
            .translate(0, 1, 0),
        ...sides.flatMap((side) => {
            const x = side * 0.1;
            const elbow: Point = [side * 0.27, 1.16, -0.02];
            const hand: Point = carries
                ? [side * 0.2, 1.05, 0.32]
                : [side * 0.29, 0.9, 0.05];

            return [
                limb([x, 0.72, 0], [x, 0.46, 0.01], 0.075, 0.058, SKIN),
                limb([x, 0.46, 0.01], [x, 0.06, -0.02], 0.055, 0.036, SKIN),
                colored(new SphereGeometry(1, 8, 5), LEATHER)
                    .scale(0.05, 0.04, 0.135)
                    .translate(x, 0.035, 0.045),
                limb([side * 0.17, 1.41, 0], elbow, 0.075, 0.066, CLOTH),
                limb(elbow, hand, 0.042, 0.03, SKIN),
                colored(new SphereGeometry(0.045, 7, 5), SKIN).translate(
                    ...hand,
                ),
            ];
        }),
        limb([0, 1.46, -0.01], [0, 1.6, 0.01], 0.055, 0.05, SKIN),
        colored(new CapsuleGeometry(0.078, 0.07, 3, 10), SKIN)
            .scale(1, 1, 1.12)
            .translate(0, 1.67, 0.01),
        colored(new SphereGeometry(0.02, 5, 4), SKIN)
            .scale(0.8, 1.2, 1)
            .translate(0, 1.665, 0.1),
        // Open at the face.
        colored(new SphereGeometry(0.098, 12, 6, 0, Math.PI * 2, 0, 1.95), HAIR)
            .scale(0.95, 1.02, 1.1)
            .rotateX(-0.65)
            .translate(0, 1.695, -0.012),
    ]);
}

// Gray-brown, and warmer than it looks, because the sky makes it blue.
const COAT = '#6b5641';
const BELLY = '#a08c72';
const MUZZLE = '#cdc3b0';
const MANE = '#2b2320';
const BLANKET = '#6e4a37';
const WOOD = '#6b523c';

/**
 * A donkey with a pack saddle, 1.15 m high at its back, which looks along z. Its
 * long ears, pale nose and dark mane tell it from any other animal.
 */
export function donkey(): BufferGeometry {
    const sides = [-1, 1];
    // From the tail to the chest: how thick, and where along the body.
    const body = new LatheGeometry(
        [
            [0, -0.6],
            [0.13, -0.57],
            [0.22, -0.46],
            [0.245, -0.28],
            [0.25, -0.05],
            [0.24, 0.2],
            [0.225, 0.36],
            [0.15, 0.48],
            [0, 0.53],
        ].map(([x, y]) => new Vector2(x, y)),
        14,
    )
        .rotateX(Math.PI / 2)
        .scale(0.9, 1.08, 1)
        .translate(0, 0.89, 0);

    return joined([
        colored(body, COAT),
        // A pale belly shows below the coat.
        colored(new SphereGeometry(1, 10, 5), BELLY)
            .scale(0.17, 0.12, 0.4)
            .translate(0, 0.735, -0.04),
        limb([0, 0.98, 0.32], [0, 1.33, 0.66], 0.17, 0.1, COAT),
        // Upright hair along the neck, and the dark line down its back.
        limb([0, 1.12, 0.3], [0, 1.47, 0.63], 0.045, 0.035, MANE).scale(
            0.8,
            1,
            1,
        ),
        limb([0, 1.135, -0.5], [0, 1.145, 0.32], 0.03, 0.035, MANE),
        limb([0, 1.38, 0.62], [0, 1.2, 0.92], 0.115, 0.075, COAT),
        colored(new SphereGeometry(0.115, 9, 6), COAT).translate(0, 1.37, 0.64),
        colored(new SphereGeometry(1, 9, 6), MUZZLE)
            .scale(0.078, 0.078, 0.1)
            .translate(0, 1.175, 0.95),
        ...sides.flatMap((side) => {
            const ear: Point = [side * 0.06, 1.43, 0.6];
            const tip: Point = [side * 0.15, 1.74, 0.56];

            return [
                limb(ear, [side * 0.11, 1.58, 0.585], 0.032, 0.052, COAT),
                limb([side * 0.11, 1.58, 0.585], tip, 0.052, 0.008, MANE),
                colored(new SphereGeometry(0.02, 5, 4), MANE).translate(
                    side * 0.092,
                    1.35,
                    0.74,
                ),
                // Nostrils.
                colored(new SphereGeometry(0.014, 4, 3), MANE).translate(
                    side * 0.035,
                    1.185,
                    1.04,
                ),
                ...[-0.42, 0.33].flatMap((z) => {
                    const x = side * 0.125;
                    const knee: Point = [x, 0.4, z + (z < 0 ? -0.03 : 0.01)];

                    return [
                        limb([x, 0.86, z], knee, 0.095, 0.05, COAT),
                        limb(knee, [x, 0.07, z], 0.045, 0.036, BELLY),
                        limb(
                            [x, 0.09, z],
                            [x, 0, z + 0.015],
                            0.042,
                            0.055,
                            MANE,
                        ),
                    ];
                }),
                // The boards of the saddle, which hold the load.
                colored(new CylinderGeometry(0.02, 0.02, 0.62, 5), WOOD)
                    .rotateX(Math.PI / 2)
                    .translate(side * 0.17, 1.2, -0.05),
                ...[-0.24, 0.14].map((z) =>
                    limb(
                        [side * 0.25, 1.02, z],
                        [side * 0.03, 1.245, z],
                        0.022,
                        0.022,
                        WOOD,
                    ),
                ),
            ];
        }),
        // A blanket over its back, and the strap that holds it all.
        colored(
            new CylinderGeometry(
                0.265,
                0.265,
                0.6,
                10,
                1,
                true,
                Math.PI * 0.55,
                Math.PI * 0.9,
            ),
            BLANKET,
        )
            .rotateX(Math.PI / 2)
            .scale(0.95, 1.08, 1)
            .translate(0, 0.89, -0.05),
        colored(new CylinderGeometry(0.257, 0.257, 0.05, 14, 1, true), LEATHER)
            .rotateX(Math.PI / 2)
            .scale(0.92, 1.08, 1)
            .translate(0, 0.885, 0.1),
        limb([0, 1.03, -0.57], [0, 0.72, -0.68], 0.03, 0.02, COAT),
        limb([0, 0.74, -0.675], [0, 0.5, -0.67], 0.022, 0.045, MANE),
    ]);
}
