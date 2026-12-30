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
import { FLAG_ROOM } from '../sim/carriers';
import type { Carrier, WaitingGood } from '../sim/carriers';
import { neighbour } from '../sim/map';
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

/** Where a load is held: in front of the chest. */
const HOLD = new Vector3(0, 1.02, 0.36);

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
    /** Someone with empty hands, and someone who carries. */
    private readonly figures: Shapes[];
    /** One for each kind of goods. */
    private readonly goods: Shapes[];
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
    private readonly turns = new Map<number, number>();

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
        this.figures = [false, true].map((carries) =>
            instanced(settler(carries)),
        );
        this.goods = goodsShapes().map(instanced);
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

    private moveEveryone(traffic: Traffic, tick: number): void {
        const people: Matrix4[][] = [[], []];
        const goods = this.goods.map((_, kind) => [
            ...(this.lying[kind] ?? []),
        ]);

        for (const carrier of traffic.carriers) {
            const { road, load } = carrier;
            const { x, z, turn } = this.placeOf(traffic, carrier, tick);
            // Everyone has a height of his own, from 1.7 to 1.85 m.
            const size = (1.7 + (Math.max(road, 0) % 4) * 0.05) / 1.8;
            const at = new Matrix4().compose(
                new Vector3(x, this.ground.height(x, z), z),
                new Quaternion().setFromAxisAngle(UP, turn),
                new Vector3(size, size, size),
            );
            people[load ? 1 : 0].push(at);

            if (load) {
                goods[load.kind].push(
                    at.clone().multiply(new Matrix4().setPosition(HOLD)),
                );
            }
        }

        this.figures.forEach((mesh, i) => place(mesh, people[i]));
        this.goods.forEach((mesh, i) => place(mesh, goods[i]));
    }

    private placeOf(
        traffic: Traffic,
        { road, from, to, start, ticks }: Carrier,
        tick: number,
    ): Spot & { turn: number } {
        if (from === to) {
            return {
                ...this.passing(traffic, from),
                turn: this.turns.get(road) ?? 0,
            };
        }

        const part = Math.min(1, Math.max(0, (tick - start) / ticks));
        const [behind, ahead] = [part - 0.02, part + 0.02].map((near) =>
            this.wayBetween(traffic, from, to, Math.min(1, Math.max(0, near))),
        );
        const turn = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);

        if (road !== -1) {
            this.turns.set(road, turn);
        }

        return { ...this.wayBetween(traffic, from, to, part), turn };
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

/**
 * A Roman, 1.8 m tall, who looks along z: a short tunic to the knee, a broad
 * belt, sandals and short dark hair. The kit's person is only a model for it.
 */
export function settler(carries: boolean): BufferGeometry {
    const sides = [-1, 1];
    /** A round limb from one point to another. */
    const limb = (
        from: [number, number, number],
        to: [number, number, number],
        start: number,
        end: number,
        color: string,
    ) => {
        const [a, b] = [new Vector3(...from), new Vector3(...to)];
        const way = b.clone().sub(a);
        const shape = new CylinderGeometry(end, start, way.length(), 7, 1);

        return colored(shape, color)
            .applyQuaternion(
                new Quaternion().setFromUnitVectors(UP, way.normalize()),
            )
            .translate(...a.add(b).multiplyScalar(0.5).toArray());
    };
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
            const elbow: [number, number, number] = [side * 0.27, 1.16, -0.02];
            const hand: [number, number, number] = carries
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
