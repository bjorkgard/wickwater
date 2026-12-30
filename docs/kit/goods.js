// GOODS: what lies by the flags and is carried on the roads. The same for every people, so it is learned only once.
import * as THREE from 'three';
import {
    block,
    board,
    dent,
    dice,
    group,
    jar,
    mesh,
    metric,
    place,
    pole,
    stuff,
    turned,
    whole,
} from './parts.js';

const still = (parts) => whole(parts, { sag: 0 });

/** One log, lying along x. */
export const log = (seed = 1) => {
    const r = dice(seed),
        k = 0.11 + r() * 0.03,
        o = pole([-0.75, k, 0], [0.75, k, 0], k, k * 0.9, stuff.timber(), {
            sides: 10,
            tone: 1.3,
        }),
        end = (x) => {
            // Year rings: every other ring is paler
            const g = new THREE.RingGeometry(0.004, k * 0.9, 12, 6),
                c = [];
            for (let i = 0; i < g.attributes.position.count; i++) {
                const t = Math.floor(i / 13) % 2 ? 0.23 : 0.34;
                c.push(t, t * 0.78, t * 0.55);
            }
            g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
            g.rotateY((Math.sign(x) * Math.PI) / 2);
            return mesh(g, stuff.leaf(), x, k, 0);
        };
    return still(group(o, end(-0.756), end(0.756)));
};
/** A tied sack of grain, standing. */
export const sack = (seed = 1) => {
    const r = dice(seed),
        body = dent(
            new THREE.SphereGeometry(0.26, 24, 18).scale(1, 1.2, 0.78),
            0.045,
            6,
        ),
        p = body.attributes.position;
    for (let i = 0; i < p.count; i++)
    {
        // Slumped below, gathered in folds toward the string
        const y = p.getY(i),
            a = Math.atan2(p.getZ(i), p.getX(i)),
            f = Math.max(0, y / 0.3),
            k = 1 + (y < 0 ? 0.1 : 0) - f * 0.28 + Math.sin(a * 9) * 0.05 * f;
        p.setXYZ(i, p.getX(i) * k, Math.max(-0.25, y) + 0.25, p.getZ(i) * k);
    }
    body.computeVertexNormals();
    return still(
        group(
            mesh(
                metric(body.toNonIndexed()),
                stuff.linen(),
                0,
                0,
                0,
                0.8 + r() * 0.3,
            ),
            turned(
                [
                    [0.05, 0],
                    [0.045, 0.05],
                    [0.1, 0.13],
                    [0.06, 0.12],
                ],
                stuff.linen(),
                0,
                0.52,
                0,
                10,
                0.8,
            ),
        ),
    );
};
/** A small stack of sawn planks, along x. */
export const planks = (seed = 1) => {
    const r = dice(seed),
        g = group();
    for (let y = 0; y < 3; y++)
        for (let k = 0; k < 3; k++)
            g.add(
                place(
                    board(1.5, 0.045, 0.17, stuff.planks(), 0, 0, 0, 1.2 + r() * 0.6),
                    (r() - 0.5) * 0.12,
                    0.025 + y * 0.05,
                    (k - 1) * 0.18,
                    (r() - 0.5) * 0.05,
                ),
            );
    return still(g);
};
/** A woven basket full of apples, grain or fish. */
export const basket = (seed = 1, fill = '#7d4a38') => {
    const r = dice(seed),
        g = group(
            turned(
                [
                    [0, 0.01],
                    [0.17, 0],
                    [0.2, 0.08],
                    [0.23, 0.2],
                    [0.245, 0.25],
                    [0.225, 0.25],
                    [0.2, 0.17],
                    [0, 0.16],
                ],
                stuff.straw(),
            ),
        ),
        c = new THREE.Color(fill);
    for (let k = 0; k < 26; k++) {
        const a = k * 2.4,
            q = Math.sqrt(k / 26) * 0.19,
            t = 0.7 + r() * 0.7;
        g.add(
            mesh(
                new THREE.IcosahedronGeometry(0.045, 1),
                stuff.leaf(),
                Math.cos(a) * q,
                0.225 + (0.19 - q) * 0.25,
                Math.sin(a) * q,
                k % 3 ? [c.r * t, c.g * t, c.b * t] : [c.g * t * 1.4, c.g * t * 1.5, c.b * t],
            ),
        );
    }
    return still(g);
};
/** A stone block with a rope around it. */
export const stoneBlock = (seed = 1) => {
    const r = dice(seed);
    return still(
        group(
            place(
                block(0.5, 0.34, 0.36, stuff.stone(), 0, 0, 0, {
                    r: 0.04,
                    steps: 2,
                    tone: 1.2,
                }),
                0,
                0.17,
                0,
                (r() - 0.5) * 0.3,
            ),
        ),
    );
};
export const waterJar = () => still(group(jar(0.5, 0.36, stuff.jar(), 1.1)));


/** A flat stone, 1 m across: pressed into a donkey road, only its top shows. */
const flat = new Map();
export const flatStone = (seed = 1) => {
    if (!flat.has(seed)) {
        const g = dent(new THREE.IcosahedronGeometry(0.5, 2), 0.14, 2.4 + seed * 0.3);
        g.scale(1, 0.16, 0.8);
        flat.set(seed, still(group(mesh(metric(g), stuff.stone(), 0, 0, 0, 0.7 + (seed % 3) * 0.12))));
    }
    return flat.get(seed).clone();
};
/** A pole that carries a banner. */
export const mast = (high) =>
    still(group(pole([0, -0.6, 0], [0, high, 0], 0.06, 0.045, stuff.timber(), { tone: 1.2 }), mesh(new THREE.SphereGeometry(0.06, 10, 8), stuff.iron(), 0, high + 0.03, 0)));
/** A landing stage that reaches `long` meters out along +x, its deck 0.95 m above the water. `bed(x)` is the ground below. */
export function stage(long, bed) {
    const r = dice(long),
        g = group();
    for (let x = 0; x < long; x += 0.3)
        g.add(place(board(0.28, 0.06, 1.9 + r() * 0.12, stuff.planks(), 0, 0, 0, 0.9 + r() * 0.6), x, 0.95 + (r() - 0.5) * 0.03, (r() - 0.5) * 0.08, (r() - 0.5) * 0.04));
    for (const z of [-0.8, 0.8]) {
        g.add(pole([-0.2, 0.86, z], [long - 0.1, 0.86, z], 0.08, 0.08, stuff.timber(), { tone: 1.2 }));
        for (let x = 1.2; x < long; x += 2.6)
            g.add(pole([x, Math.min(0, bed(x)) - 0.8, z * 1.12], [x, 1.25 + r() * 0.45, z * 1.12], 0.12, 0.1, stuff.timber(), { tone: 1.1 }));
    }
    return still(g);
}

/** What lies in a ring 0.8 m from a flag, so it never hides the pole. */
export function pile(seed = 1) {
    const r = dice(seed),
        g = new THREE.Group(),
        makers = [log, sack, basket, planks, stoneBlock],
        n = 2 + ((r() * 3) | 0),
        turn = r() * 6;
    for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * 6.28,
            far = makers[(seed + k) % 5] === log || makers[(seed + k) % 5] === planks;
        g.add(
            place(
                makers[(seed + k) % 5](seed + k),
                Math.cos(a) * 0.95,
                0,
                Math.sin(a) * 0.95,
                far ? -a + 1.57 : r() * 6,
                0.9,
            ),
        );
    }
    return g;
}
