import {
    BoxGeometry,
    CylinderGeometry,
    IcosahedronGeometry,
    LatheGeometry,
    SphereGeometry,
    TorusGeometry,
    Vector2,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GOODS } from '../sim/goods';
import { colored } from './roads';

/**
 * How goods look, on the ground and in someone's arms. One unit is a meter, they
 * stand on y = 0, and what is long lies along x. Shape tells them apart, not
 * only color.
 */

const TIMBER = '#5b4636';
const PLANK = '#a98d62';
const STRAW = '#b3a45a';
const LINEN = '#a39a84';
const STONE = '#7d7a70';
const IRON = '#565d63';
const RUST = '#7d4a38';
const GOLD = '#b98d2c';
const COAL = '#1b1a1b';
const BONE = '#d8d2bf';

type Shape = BufferGeometry;

const box = (width: number, height: number, depth: number, color: string) =>
    colored(new BoxGeometry(width, height, depth), color);

const ball = (x: number, y: number, z: number, color: string) =>
    colored(new SphereGeometry(1, 10, 7).scale(x, y, z), color);

const lump = (size: number, color: string, tone = 1) =>
    colored(new IcosahedronGeometry(size), color, tone);

/** Upright, from its middle up and down. */
const post = (top: number, bottom: number, height: number, color: string) =>
    colored(new CylinderGeometry(top, bottom, height, 10), color);

/** A round bar along x. */
const bar = (thick: number, length: number, color: string) =>
    post(thick, thick, length, color).rotateZ(Math.PI / 2);

/** Turned around y: pairs of how wide and how high. */
const turned = (color: string, ...points: [number, number][]) =>
    colored(
        new LatheGeometry(
            points.map(([x, y]) => new Vector2(x, y)),
            12,
        ),
        color,
    );

/** Lumps in a heap. */
const heap = (size: number, height: number, color: string): Shape[] =>
    [
        [-0.13, 0, -0.08],
        [0.12, 0, -0.1],
        [0, 0, 0.13],
        [-0.17, 0.01, 0.12],
        [0.17, 0.01, 0.1],
        [0, size * 0.9, 0],
    ].map(([x, y, z], i) =>
        lump(size, color, 0.75 + (i % 3) * 0.25)
            .rotateY(i)
            .translate(x, y + height, z),
    );

/** A handle along x, with its head at the right end. */
const tool = (length: number, ...head: Shape[]): Shape[] => [
    bar(0.022, length, TIMBER).translate(0, 0.05, 0),
    ...head.map((part) => part.translate(length / 2, 0.05, 0)),
];

const SHAPES: Record<keyof typeof GOODS, () => Shape[]> = {
    logs: () => [
        bar(0.13, 1.1, TIMBER).translate(0, 0.13, 0),
        // Pale where it was sawn.
        bar(0.115, 1.11, PLANK).translate(0, 0.13, 0),
    ],
    boards: () =>
        [0, 1, 2, 3, 4].map((i) =>
            box(1.1, 0.05, 0.17, i % 2 ? PLANK : '#bb9f72')
                .rotateY((i - 2) * 0.025)
                .translate(
                    (i % 3) * 0.05 - 0.05,
                    i < 3 ? 0.03 : 0.085,
                    i < 3 ? (i - 1) * 0.18 : (i - 3.5) * 0.19,
                ),
        ),
    stone: () => [
        box(0.52, 0.36, 0.4, STONE).rotateY(0.15).translate(0, 0.18, 0),
        box(0.44, 0.02, 0.32, '#918d82').rotateY(0.15).translate(0, 0.37, 0),
    ],
    fish: () =>
        [-1, 0, 1].flatMap((i) => [
            ball(0.24, 0.06, 0.065, '#8296a0').translate(0, 0.06, i * 0.15),
            colored(new CylinderGeometry(0, 0.09, 0.13, 4), '#62757f')
                .scale(1, 1, 0.4)
                .rotateX(Math.PI / 2)
                .rotateY(-Math.PI / 2)
                .translate(0.27, 0.06, i * 0.15),
        ]),
    meat: () => [
        ball(0.22, 0.14, 0.15, '#8c4438').translate(-0.05, 0.14, 0),
        bar(0.03, 0.3, BONE).translate(0.26, 0.14, 0),
        ball(0.05, 0.045, 0.055, BONE).translate(0.41, 0.14, 0),
    ],
    bread: () =>
        [
            [-0.17, 0.09, -0.08],
            [0.17, 0.09, -0.08],
            [0, 0.09, 0.17],
            [0, 0.23, 0.01],
        ].map(([x, y, z], i) =>
            ball(0.17, 0.1, 0.14, i % 2 ? '#a8713c' : '#96602f')
                .rotateY(i)
                .translate(x, y, z),
        ),
    grain: () => [
        // A sheaf that stands, tied in its middle.
        turned(
            STRAW,
            [0.2, 0],
            [0.09, 0.36],
            [0.13, 0.55],
            [0.24, 0.78],
            [0.12, 0.84],
            [0, 0.8],
        ),
        post(0.1, 0.1, 0.06, TIMBER).translate(0, 0.37, 0),
    ],
    flour: () => [
        // A full sack, tied at the top.
        turned(
            '#c4c0b2',
            [0, 0],
            [0.24, 0.02],
            [0.27, 0.16],
            [0.23, 0.38],
            [0.07, 0.52],
            [0.12, 0.62],
            [0, 0.58],
        ).scale(1, 1, 0.8),
        post(0.075, 0.075, 0.035, TIMBER).translate(0, 0.52, 0),
    ],
    pigs: () => [
        ball(0.36, 0.19, 0.18, '#b98a7c').translate(0, 0.34, 0),
        ball(0.14, 0.13, 0.12, '#b98a7c').translate(0.36, 0.38, 0),
        bar(0.06, 0.12, '#a37265').translate(0.5, 0.35, 0),
        ...[-0.2, 0.2].flatMap((x) =>
            [-0.09, 0.09].map((z) =>
                post(0.045, 0.035, 0.24, '#a37265').translate(x, 0.12, z),
            ),
        ),
    ],
    water: () => [
        // A bucket with a high handle.
        turned(PLANK, [0, 0.02], [0.15, 0], [0.2, 0.34], [0.17, 0.34]),
        post(0.18, 0.18, 0.02, '#2b6f77').translate(0, 0.3, 0),
        colored(new TorusGeometry(0.19, 0.012, 4, 10, Math.PI), IRON).translate(
            0,
            0.33,
            0,
        ),
    ],
    coal: () => [
        // In a round basket.
        turned(STRAW, [0, 0.01], [0.24, 0], [0.31, 0.24], [0.27, 0.24]),
        ...heap(0.12, 0.23, COAL),
    ],
    'iron ore': () => [
        // In a long crate.
        box(0.9, 0.05, 0.34, TIMBER).translate(0, 0.03, 0),
        ...[-1, 1].flatMap((side) => [
            box(0.9, 0.2, 0.03, PLANK).translate(0, 0.1, side * 0.17),
            box(0.03, 0.2, 0.34, PLANK).translate(side * 0.45, 0.1, 0),
        ]),
        ...[-0.3, -0.1, 0.1, 0.3].map((x, i) =>
            lump(0.14, RUST, 0.75 + (i % 3) * 0.25)
                .rotateY(i)
                .translate(x, 0.2, 0.02 * (i % 2)),
        ),
    ],
    iron: () =>
        // Two bars across two others.
        [
            [0, 0.055, -0.17],
            [0, 0.055, 0.17],
            [-0.24, 0.165, 0],
            [0.24, 0.165, 0],
        ].map(([x, y, z], i) =>
            colored(new CylinderGeometry(0.06, 0.09, 0.11, 4), IRON)
                .rotateY(Math.PI / 4)
                .scale(6.6, 1, 1)
                .rotateY(i < 2 ? 0 : Math.PI / 2)
                .scale(1, 1, i < 2 ? 1 : 0.7)
                .translate(x, y, z),
        ),
    gold: () => [
        // Nuggets in a pan with a long handle.
        post(0.27, 0.2, 0.07, IRON).translate(-0.15, 0.035, 0),
        bar(0.022, 0.45, TIMBER).translate(0.32, 0.05, 0),
        ...[
            [-0.2, 0.11, -0.04, 0.11],
            [-0.03, 0.1, 0.06, 0.08],
            [-0.17, 0.09, 0.13, 0.06],
        ].map(([x, y, z, size]) => lump(size, GOLD).translate(x, y, z)),
    ],
    coins: () =>
        [
            [-0.17, 0.3, 0],
            [0.05, 0.42, -0.1],
            [0.18, 0.2, 0.1],
            [-0.04, 0.12, 0.2],
        ].flatMap(([x, height, z]) => [
            post(0.095, 0.095, height, GOLD).translate(x, height / 2, z),
            post(0.075, 0.075, 0.01, '#d9b04a').translate(x, height, z),
        ]),
    beer: () =>
        [
            // A barrel on its side.
            turned(
                '#7a5a3c',
                [0, -0.42],
                [0.17, -0.42],
                [0.23, 0],
                [0.17, 0.42],
                [0, 0.42],
            ),
            ...[-0.26, 0.26].map((y) =>
                post(0.212, 0.212, 0.05, IRON).translate(0, y, 0),
            ),
        ].map((part) => part.rotateZ(Math.PI / 2).translate(0, 0.23, 0)),
    swords: () => [
        box(0.86, 0.02, 0.075, '#a9b1b5').translate(0.12, 0.05, 0),
        box(0.045, 0.05, 0.28, GOLD).translate(-0.33, 0.05, 0),
        bar(0.025, 0.2, TIMBER).translate(-0.45, 0.05, 0),
        ball(0.045, 0.045, 0.045, GOLD).translate(-0.57, 0.05, 0),
    ],
    shields: () =>
        [
            post(0.36, 0.36, 0.05, RUST),
            post(0.3, 0.3, 0.06, PLANK),
            ball(0.11, 0.09, 0.11, IRON).translate(0, 0.03, 0),
        ].map((part) => part.rotateX(0.3).translate(0, 0.14, 0)),
    boats: () => [
        // An open hull with two benches.
        colored(
            new SphereGeometry(1, 14, 5, 0, Math.PI * 2, Math.PI / 2, 1.2),
            '#7a5a3c',
        )
            .scale(0.58, 0.36, 0.28)
            .translate(0, 0.34, 0),
        colored(new TorusGeometry(1, 0.05, 4, 18), PLANK)
            .rotateX(Math.PI / 2)
            .scale(0.57, 0.5, 0.27)
            .translate(0, 0.34, 0),
        ...[-0.2, 0.2].map((x) =>
            box(0.1, 0.03, 0.48, PLANK).translate(x, 0.28, 0),
        ),
    ],
    tongs: () => [
        ...[-1, 1].flatMap((side) => [
            bar(0.02, 0.8, IRON)
                .rotateY(side * 0.2)
                .translate(-0.1, 0.05, 0),
            bar(0.026, 0.2, IRON)
                .rotateY(side * -0.35)
                .translate(0.37, 0.05, side * -0.055),
        ]),
        post(0.04, 0.04, 0.05, '#7d868c').translate(-0.1, 0.06, 0),
    ],
    axe: () =>
        tool(
            0.85,
            box(0.1, 0.07, 0.09, IRON).translate(-0.06, 0, 0),
            // The edge is wider than the neck.
            colored(new CylinderGeometry(0.17, 0.06, 0.2, 4), '#8d969b')
                .rotateY(Math.PI / 4)
                .scale(1, 1, 0.2)
                .rotateX(Math.PI / 2)
                .translate(-0.06, 0, 0.13),
        ),
    saw: () => [
        // A frame with its blade below and a cord above.
        box(1.05, 0.015, 0.09, '#a9b1b5').translate(0, 0.05, 0.24),
        box(1, 0.04, 0.04, TIMBER).translate(0, 0.05, 0),
        bar(0.01, 1.05, LINEN).translate(0, 0.05, -0.2),
        ...[-0.52, 0.52].map((x) =>
            box(0.05, 0.05, 0.56, PLANK).translate(x, 0.05, 0.02),
        ),
    ],
    'pick-axe': () =>
        tool(
            0.95,
            ...[-1, 1].map((side) =>
                colored(new CylinderGeometry(0.008, 0.045, 0.36, 6), IRON)
                    .rotateX((side * Math.PI) / 2)
                    .rotateY(side * 0.22)
                    .translate(-0.08, 0, side * 0.17),
            ),
        ),
    hammer: () =>
        tool(0.7, box(0.15, 0.15, 0.36, IRON).translate(-0.05, 0.03, 0)),
    shovel: () =>
        tool(
            0.9,
            colored(new CylinderGeometry(0.17, 0.17, 0.02, 12), '#7d868c')
                .scale(1.25, 1, 0.85)
                .translate(0.1, 0, 0),
        ).concat(
            bar(0.022, 0.2, TIMBER).rotateY(1.57).translate(-0.45, 0.05, 0),
        ),
    crucible: () => [
        // A thick pot with a lip.
        turned(
            '#6b625c',
            [0, 0],
            [0.12, 0],
            [0.19, 0.2],
            [0.17, 0.36],
            [0.23, 0.42],
            [0.15, 0.4],
            [0.13, 0.12],
            [0, 0.1],
        ),
    ],
    'rod and line': () => [
        bar(0.016, 1.2, PLANK).translate(0, 0.04, 0),
        bar(0.006, 0.95, BONE).rotateY(0.35).translate(0.15, 0.03, 0.16),
        ball(0.05, 0.05, 0.05, RUST).translate(-0.3, 0.05, 0.32),
        post(0.07, 0.07, 0.05, TIMBER).translate(-0.4, 0.06, 0),
    ],
    scythe: () =>
        tool(
            1.1,
            // A long blade that bends back along the handle.
            colored(new TorusGeometry(0.55, 0.045, 3, 10, 1.15), '#8d969b')
                .scale(1, 1, 0.3)
                .rotateX(Math.PI / 2)
                .translate(-0.55, 0, 0),
        ).concat(
            bar(0.018, 0.17, TIMBER).rotateY(1.57).translate(0, 0.05, 0.08),
        ),
    cleaver: () => [
        box(0.36, 0.025, 0.21, '#a9b1b5').translate(0.1, 0.05, 0.04),
        bar(0.03, 0.24, TIMBER).translate(-0.2, 0.05, -0.03),
    ],
    'rolling pin': () => [
        bar(0.085, 0.46, PLANK).translate(0, 0.085, 0),
        bar(0.03, 0.76, TIMBER).translate(0, 0.085, 0),
    ],
    bow: () => [
        colored(new TorusGeometry(0.62, 0.02, 5, 14, 2.1), TIMBER)
            .rotateZ(Math.PI / 2 - 1.05)
            .rotateX(Math.PI / 2)
            .translate(0, 0.04, -0.42),
        bar(0.007, 1.07, BONE).translate(0, 0.04, -0.11),
    ],
};

/** One shape for each kind of goods, in the order of `KINDS`. */
export function goodsShapes(): BufferGeometry[] {
    return Object.values(SHAPES).map((parts) => joined(parts()));
}

/** One shape of parts that each have their color. */
export function joined(parts: BufferGeometry[]): BufferGeometry {
    return mergeGeometries(
        parts.map((part) => {
            const shape = part.index ? part.toNonIndexed() : part;
            shape.deleteAttribute('uv');

            return shape;
        }),
    );
}
