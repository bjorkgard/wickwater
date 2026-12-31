// VIKINGS: a longship's back. A steep roof nearly to the ground, higher at both ends, with crossed horns on each gable.
// Each function returns one group: middle of the building on the ground at the origin, front toward +z.
import * as THREE from 'three';
import {
    block,
    board,
    boards,
    dent,
    dice,
    firewood,
    glow,
    group,
    mesh,
    metric,
    place,
    plate,
    pole,
    scan,
    sheet,
    stuff,
    tube,
    tufts,
    turned,
    whole,
} from '../parts.js';
import { noise } from '../sculpt.js';

let kit;
const own = () =>
    (kit ??= {
        wall: scan('raw_plank_wall', 1.9, {
            dye: '#5a4a40',
            amount: 0.6,
            flat: true,
            bump: 1.2,
            dirt: 0.5,
        }),
        frame: scan('bark_brown_02', 1, { dye: '#4a3b33', amount: 0.85 }),
        carved: scan('weathered_planks', 2, { dye: '#54433a', amount: 0.75 }),
        groove: scan('weathered_planks', 2, { dye: '#9a8c55', amount: 0.9 }),
        shingle: scan('weathered_planks', 2, {
            dye: '#69716f',
            amount: 0.75,
            bump: 1.3,
            vary: 0.6,
        }),
        birch: scan('bark_brown_02', 1, { dye: '#7b7264', amount: 0.9 }),
        turf: scan('withered_grass', 2, {
            dye: '#48512f',
            amount: 0.95,
            bump: 1.6,
            vary: 0.7,
            side: THREE.DoubleSide,
        }),
    });

/** Rounded field stones along a line, outer side to the right of a → b. */
function field(a, b, high, rnd) {
    const g = group(),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l;
    for (const [row, y] of [
        [0, high * 0.22],
        [1, high * 0.68],
    ])
        for (let s = row * 0.14; s < l; ) {
            const w = 0.26 + rnd() * 0.24,
                q = dent(new THREE.IcosahedronGeometry(0.5, 2), 0.09, 2.2),
                o = mesh(metric(q), stuff.stone(), 0, 0, 0, 0.75 + rnd() * 0.5);
            o.scale.set(w * 1.12, high * 0.68, 0.34);
            o.position.set(
                a[0] + dx * (s + w / 2) + dz * 0.1,
                y,
                a[1] + dz * (s + w / 2) - dx * 0.1,
            );
            o.rotation.set((rnd() - 0.5) * 0.3, -Math.atan2(dz, dx) + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 'YXZ');
            g.add(o);
            s += w;
        }
    return g;
}

/** A heavy plank door with iron bands and a carved frame. 1 m wide, 2 m high, front at z = 0. */
function door(rnd) {
    const k = own(),
        g = group(
            boards(-0.5, 0.5, 0.04, () => 2, 0.2, 0.07, k.carved, rnd),
            ...[0.45, 1.5].map((y) =>
                board(0.86, 0.08, 0.02, stuff.iron(), -0.06, y, 0.012, 1.1),
            ),
            mesh(
                new THREE.TorusGeometry(0.07, 0.013, 6, 14),
                stuff.iron(),
                0.33,
                1.05,
                0.03,
                1.3,
            ),
            block(1.5, 0.14, 0.55, stuff.stone(), 0, 0.02, 0.2, { r: 0.05, steps: 2, tone: 1.1 }),
        );
    for (const s of [-1, 1])
        g.add(
            block(0.17, 2.1, 0.16, k.carved, s * 0.59, 1.05, 0.03, { tone: 0.95 }),
            knot(0.1, 1.9, 5).translateX(s * 0.59).translateY(0.1).translateZ(0.112),
        );
    g.add(
        block(1.5, 0.2, 0.18, k.carved, 0, 2.1, 0.03, { tone: 1 }),
        (() => {
            const q = knot(0.11, 1.3, 4);
            q.rotation.z = Math.PI / 2;
            q.position.set(0.65, 2.1, 0.122);
            return q;
        })(),
    );
    return g;
}

/** Flat knotwork: two bands that wind around each other, `wide` across, along +y. */
function knot(wide, long, turns) {
    const g = group();
    for (const s of [-1, 1]) {
        const n = turns * 8,
            w = wide * 0.13;
        g.add(
            sheet(
                (u, v) => {
                    const a = v * turns * Math.PI,
                        x = Math.sin(a) * s * wide * 0.36,
                        t = Math.atan2(Math.cos(a) * s * wide * 0.36 * turns * Math.PI, long),
                        e = (u - 0.5) * 2 * w;
                    return [x + e * Math.cos(t), v * long - e * Math.sin(t), Math.cos(a) * s * 0.003 + 0.004];
                },
                1,
                n,
                own().groove,
            ),
        );
    }
    return g;
}

/**
 * The hall that all three share. The ridge runs along z, gables at both ends. `wide` is across the ridge.
 * { long, wide, wall, ridge, lift: how much higher the ridge is at its ends, horn, over, turf }
 */
function hall({ long, wide, wall, ridge, lift, horn, over, turf, doorAt, windows = [1, -1], rnd }) {
    const k = own(),
        g = group(),
        L = long / 2,
        W = wide / 2,
        slope = (ridge - wall) / W,
        crest = (z) => ridge + lift * Math.abs(z / L) ** 2.3,
        thick = turf ? 0.26 : 0.05,
        far = L + over,
        // Underside of the roof at a distance from the ridge
        under = (x, z = L) => crest(z) - (thick * 0.9) - (Math.abs(x) * (crest(z) - wall)) / W;
    // Side walls: planks between round posts
    for (const s of [-1, 1]) {
        const side = boards(-L, L, 0.3, () => wall + 0.1, 0.23, 0.09, k.wall, rnd);
        g.add(place(side, s * (W - 0.05), 0, 0, (s * Math.PI) / 2));
        for (let q = 0, n = Math.round(long / 1.5); q <= n; q++)
            g.add(
                pole([s * (W + 0.0), -0.5, -L + (q / n) * long], [s * W, wall + 0.12, -L + (q / n) * long], 0.1, 0.09, k.frame, { tone: 1.2 }),
            );
        g.add(field(s > 0 ? [W, L] : [-W, -L], s > 0 ? [W, -L] : [-W, L], 0.42, rnd));
    }
    // Gables
    for (const s of [-1, 1]) {
        const open = s === doorAt,
            lit = windows.includes(s),
            hy = ridge - (ridge - wall) * 0.36,
            y = Math.max(open ? 2.45 : 2, hy - 0.5),
            face = group(
                boards(-W, W, 0.3, (x) => under(x), 0.23, 0.09, k.wall, rnd, (x) => open && Math.abs(x) < 0.5),
                open &&
                    boards(-0.5, 0.5, 2.05, (x) => under(x), 0.23, 0.09, k.wall, rnd),
                ...[-1, 1].map((e) =>
                    pole([e * W, -0.5, 0], [e * W, wall + 0.15, 0], 0.12, 0.1, k.frame, { tone: 1.2 }),
                ),
                board(wide * 0.98, 0.16, 0.12, k.carved, 0, open ? Math.max(wall, 2.28) : wall, 0.03, 0.9),
                open && door(rnd).translateZ(0.02),
            );
        if (open && wall < 2.2) {
            // The beam over the door rests on the roof line, not outside it
            const b = face.children.find((c) => c.isMesh && c.geometry.type !== 'CylinderGeometry');
            const half = ((ridge - 2.36 - thick) * W) / (ridge - wall) - 0.06;
            b.scale.x = (half * 2) / (wide * 0.98);
        }
        if (lit)
            face.add(
                block(0.4, 0.4, 0.03, glow.window, 0, y + 0.2, 0.0),
                board(0.03, 0.4, 0.03, k.carved, 0, y + 0.2, 0.02),
                ...[-1, 1].map((e) => board(0.08, 0.56, 0.09, k.carved, e * 0.24, y + 0.2, 0.03)),
                board(0.6, 0.08, 0.11, k.carved, 0, y + 0.44, 0.03),
                board(0.6, 0.08, 0.13, k.carved, 0, y - 0.04, 0.03),
                place(boards(0, 0.4, 0, () => 0.4, 0.13, 0.03, k.carved, rnd), 0.27, y, 0.08, -0.5),
            );
        g.add(place(face, 0, 0, s * L, s > 0 ? 0 : Math.PI));
        g.add(field(s > 0 ? [-W, L] : [W, -L], s > 0 ? (open ? [-0.7, L] : [W, L]) : open ? [0.7, -L] : [-W, -L], 0.42, rnd));
        if (open) g.add(field(s > 0 ? [0.7, L] : [-0.7, -L], s > 0 ? [W, L] : [-W, -L], 0.42, rnd));
    }
    g.add(block(wide - 0.1, 1.5, long - 0.1, stuff.stone(), 0, -0.62, 0));
    // Roof
    const edgeX = W + over * 0.55,
        drop = (z, x) => crest(z) - (x * (crest(z) - wall)) / W;
    for (const s of [-1, 1]) {
        if (turf) {
            g.add(
                sheet(
                    (u, v) => {
                        const z = (u * 2 - 1) * far * -s,
                            x = edgeX * (1 - v),
                            // Earth is thick: it bulges between the ridge and the edge
                            fat = Math.sin(Math.min(1, v) * Math.PI) ** 0.5 * (0.05 + noise(u * 14, v * 7, s) * 0.09);
                        return [s * (x + fat), drop(z, x) + 0.05 + fat + Math.sin(u * 40 + v * 9) * 0.012, z];
                    },
                    30,
                    14,
                    k.turf,
                    { thick, into: [-s * 0.75, -0.66, 0], tone: (u, v) => 0.85 + Math.sin(u * 17 + v * 5) * 0.12 },
                ),
                // Boards under the turf, seen from below at the edge
                sheet(
                    (u, v) => {
                        const z = (u * 2 - 1) * (far - 0.05) * -s,
                            x = edgeX * (1 - v * 0.5) - 0.02;
                        return [s * (x - 0.18), drop(z, x) - 0.2, z];
                    },
                    12,
                    2,
                    k.wall,
                    { thick: 0.05, into: [-s * 0.7, -0.7, 0] },
                ),
                pole([s * (edgeX + 0.07), drop(0, edgeX) + 0.02, far], [s * (edgeX + 0.07), drop(0, edgeX) + 0.04, -far], 0.12, 0.1, k.frame, { tone: 1.3, bend: 0.03, sides: 10 }),
                tufts(
                    7500,
                    () => {
                        const v = rnd() ** 1.2,
                            z = (rnd() * 2 - 1) * far * 0.99,
                            x = edgeX * (1 - v);
                        return [s * (x + 0.04), drop(z, x) + 0.05, z];
                    },
                    0.2,
                    '#5b663a',
                    rnd,
                ),
            );
            for (let q = 0; q < 6; q++) {
                const z = -far + 0.7 + (q / 5) * (far * 2 - 1.4);
                g.add(
                    pole([s * (edgeX + 0.2), drop(z, edgeX) - 0.12, z], [s * (edgeX - 0.35), drop(z, edgeX - 0.35) - 0.2, z], 0.035, 0.035, k.frame, { sides: 6, tone: 1.4 }),
                );
            }
        } else {
            // Rows of split boards, each row over the one below
            const run = Math.hypot(edgeX, ridge - drop(0, edgeX)),
                rows = Math.round(run / 0.3),
                tilt = Math.atan2(ridge - drop(0, edgeX), edgeX);
            for (let q = 0; q < rows; q++) {
                const v = (q + 0.5) / rows,
                    n = Math.round((far * 2) / 0.2);
                for (let e = 0; e < n; e++) {
                    const z = -far + ((e + 0.5) / n) * far * 2 + (q % 2 ? 0.07 : -0.03),
                        x = edgeX * (1 - v),
                        o = board(0.46, 0.032, 0.188 + rnd() * 0.01, k.shingle, 0, 0, 0, 0.62 + rnd() * 0.65);
                    o.position.set(s * (x + 0.03 + rnd() * 0.012), drop(z, x) + 0.055 + rnd() * 0.015, z);
                    // Lies on the slope, its lower end lifted by the row below
                    o.rotation.z = -s * (tilt - 0.075 + (rnd() - 0.5) * 0.03);
                    g.add(o);
                }
            }
            g.add(
                sheet(
                    (u, v) => {
                        const z = (u * 2 - 1) * (far - 0.03) * -s,
                            x = edgeX * (1 - v) - 0.03;
                        return [s * x, drop(z, x) - 0.02, z];
                    },
                    8,
                    2,
                    k.wall,
                    { thick: 0.05, into: [-s * 0.8, -0.6, 0] },
                ),
            );
        }
        // Purlin ends under the gable boards
        for (const v of [0.35, 0.72])
            for (const e of [-1, 1]) {
                const x = s * edgeX * (1 - v),
                    y = drop(L, Math.abs(x)) - (turf ? 0.62 : 0.3);
                g.add(pole([x, y, e * (far - 0.02)], [x, y, e * (L - 0.3)], 0.07, 0.07, k.frame, { tone: 1.3 }));
            }
    }
    // The ridge: a row of logs that follow its curve
    const line = [];
    for (let q = 0; q <= 8; q++) {
        const z = -far - 0.05 + (q / 8) * (far * 2 + 0.1);
        line.push([0, crest(z) + (turf ? 0.12 : 0.08), z]);
    }
    g.add(tube(line, turf ? 0.12 : 0.085, k.frame, { sides: 9, tone: 1.3 }));
    // Gable boards: up the slope, crossing at the top and ending in a curl
    for (const s of [-1, 1])
        for (const e of [-1, 1]) {
            const top = crest(far),
                a = Math.atan2(top - wall, W),
                c = Math.cos(a),
                n = Math.sin(a),
                broad = turf ? 0.36 : 0.26,
                x0 = edgeX + 0.06,
                y0 = top - (x0 * (top - wall)) / W,
                run = x0 / c,
                // The curl reaches `horn` above the ridge
                more = (horn / n) * 0.86,
                b = group(
                    plate(hornShape(run, more, broad, horn), [], 0.075, k.carved, { tone: 1.05 }),
                    knot(broad * 0.72, run * 0.9, Math.round(run / 0.26)).translateZ(0.004),
                );
            // Drawn along +y, then laid on the slope
            b.children[1].position.x = 0;
            b.rotation.z = e * (Math.PI / 2 - a);
            b.position.set(e * x0, y0 - 0.02, 0);
            if (e < 0) b.position.z = -0.08;
            const holder = place(group(b), 0, 0, s * (far + 0.06), s > 0 ? 0 : Math.PI);
            if (e > 0) b.scale.x = 1;
            else b.scale.x = -1;
            g.add(holder);
        }
    return { g, crest, drop, far, edgeX };
}
/** Outline of a gable board: straight along the roof, then a horn that bends out and curls. */
function hornShape(run, more, wide, horn) {
    const s = new THREE.Shape(),
        w = wide / 2,
        c = 0.13 + horn * 0.12,
        top = run + more;
    s.moveTo(-w, 0);
    s.lineTo(w, 0);
    s.lineTo(w, run - 0.1);
    s.bezierCurveTo(w, run + more * 0.35, w * 0.35, run + more * 0.55, w * 0.55, top - c * 1.1);
    s.bezierCurveTo(w * 0.7, top - c * 0.3, w * 0.55 + c * 0.75, top - c * 0.1, w * 0.55 + c * 0.95, top - c * 0.62);
    s.bezierCurveTo(w * 0.55 + c * 1.05, top - c * 0.95, w * 0.55 + c * 0.6, top - c * 1.05, w * 0.55 + c * 0.55, top - c * 0.72);
    s.bezierCurveTo(w * 0.55 + c * 0.95, top - c * 1.45, w * 0.55 + c * 1.75, top - c * 0.7, w * 0.55 + c * 1.2, top - c * 0.1);
    s.bezierCurveTo(w * 0.55 + c * 0.7, top + c * 0.35, w * 0.1, top + c * 0.1, -w * 0.12, top - c * 0.75);
    s.bezierCurveTo(-w * 0.5, run + more * 0.55, -w, run + more * 0.4, -w, run - 0.05);
    s.closePath();
    return s;
}

/** A small raised roof over the smoke hole. */
function hatch(y, rnd) {
    const k = own(),
        g = group();
    for (const s of [-1, 1]) {
        g.add(
            board(0.05, 0.3, 0.8, k.carved, s * 0.27, y + 0.1, 0, 0.8),
            ...[0, 1, 2, 3].map((q) => {
                const o = board(0.48, 0.03, 0.23, k.shingle, s * 0.2, y + 0.42, -0.36 + q * 0.24, 0.8 + rnd() * 0.5);
                o.rotation.z = -s * 0.75;
                return o;
            }),
        );
    }
    g.add(board(0.5, 0.2, 0.74, glow.dark, 0, y + 0.12, 0), pole([0, y + 0.6, -0.55], [0, y + 0.6, 0.55], 0.05, 0.05, k.frame, { tone: 1.3 }));
    return g;
}

/** A carved head on a long neck, looking along +x. */
function dragon() {
    const k = own(),
        neck = [
            [0, 0, 0],
            [0.42, 0.1, 0],
            [0.68, 0.42, 0],
            [0.7, 0.8, 0],
            [0.84, 1.06, 0],
            [1.08, 1.08, 0],
        ],
        g = group(
            tube(neck, (t) => 0.185 - t * 0.085, k.carved, { sides: 9, tone: 1.1 }),
        );
    const head = new THREE.Shape();
    head.moveTo(-0.1, 0.1);
    head.bezierCurveTo(0.02, 0.2, 0.2, 0.16, 0.34, 0.08);
    head.bezierCurveTo(0.44, 0.08, 0.46, 0.0, 0.4, -0.02);
    head.lineTo(0.16, -0.03);
    head.lineTo(0.34, -0.1);
    head.bezierCurveTo(0.3, -0.16, 0.12, -0.14, -0.04, -0.1);
    head.closePath();
    const h = plate(head, [], 0.13, k.carved, { tone: 1.1, edge: 0.03 });
    h.scale.set(1.3, 1.3, 1.25);
    h.position.set(1.0, 1.1, 0.08);
    g.add(h);
    // Mane: a row of flat curls down the neck
    for (let q = 0; q < 6; q++) {
        const t = 0.32 + q * 0.11,
            c = new THREE.CatmullRomCurve3(neck.map((p) => new THREE.Vector3(...p))).getPointAt(t),
            o = block(0.17, 0.05, 0.05, k.groove, c.x - 0.15, c.y + 0.06, 0, { r: 0.02, tone: 0.85 });
        o.rotation.z = 0.9 + t * 0.6;
        g.add(o);
    }
    for (const s of [-1, 1])
        g.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), k.groove, 1.14, 1.18, s * 0.083, 1.3));
    return g;
}

// Outdoor details ----------------------------------------------------------------
function rack(rnd) {
    const k = own(),
        g = group();
    for (const x of [-1, 1])
        for (const z of [-1, 1])
            g.add(pole([x * 0.95, -0.4, z * 0.42], [x * 0.95, 1.95, -z * 0.06], 0.05, 0.04, k.frame, { tone: 1.4 }));
    for (const [y, z] of [
        [1.8, 0],
        [1.25, 0.18],
        [1.25, -0.18],
    ]) {
        g.add(pole([-1.2, y, z], [1.2, y + 0.03, z], 0.03, 0.025, k.frame, { tone: 1.5, sides: 6 }));
        for (let q = 0; q < 11; q++) {
            const fish = turned(
                [
                    [0, 0],
                    [0.05, -0.03],
                    [0.02, -0.07],
                    [0.055, -0.18],
                    [0.05, -0.3],
                    [0.015, -0.4],
                    [0, -0.41],
                ],
                stuff.linen(),
                -0.95 + q * 0.19 + rnd() * 0.05,
                y - 0.02,
                z,
                7,
                0.75 + rnd() * 0.35,
            );
            fish.scale.z = 0.4;
            fish.rotation.y = 1.57 + (rnd() - 0.5) * 0.7;
            g.add(fish);
        }
    }
    return g;
}
function grindstone() {
    const k = own(),
        g = group(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.11, 22).rotateX(Math.PI / 2), stuff.stone(), 0, 0.62, 0, 0.8));
    for (const z of [-0.17, 0.17])
        for (const x of [-1, 1]) g.add(pole([x * 0.42, 0, z], [x * 0.05, 0.72, z], 0.045, 0.04, k.frame, { tone: 1.4 }));
    g.add(
        pole([0, 0.62, -0.3], [0, 0.62, 0.36], 0.025, 0.025, stuff.iron(), { sides: 6 }),
        pole([0, 0.62, 0.36], [0.2, 0.48, 0.36], 0.02, 0.02, stuff.iron(), { sides: 6 }),
        block(0.8, 0.12, 0.3, k.carved, 0, 0.16, 0),
    );
    return g;
}
function birch(rnd) {
    const g = group(place(firewood(1.7, 1.05, own().birch, rnd, 0.5), 0, 0, 0));
    g.add(
        sheet((u, v) => [(u - 0.5) * 2, 1.1 + Math.sin(v * 3.14) * 0.14 + Math.sin(u * 9) * 0.02, (0.5 - v) * 0.8], 8, 6, own().turf, { thick: 0.12 }),
        tufts(260, () => [(rnd() - 0.5) * 1.9, 1.16, (rnd() - 0.5) * 0.65], 0.16, '#5b663a', rnd),
        ...[-0.92, 0.92].map((x) => pole([x, -0.3, 0], [x, 1.1, 0], 0.045, 0.04, own().frame, { tone: 1.4 })),
    );
    return g;
}

// Buildings ----------------------------------------------------------------------
export function headquarters(seed = 1) {
    const r = dice(seed),
        k = own(),
        h = hall({ long: 8.6, wide: 4.2, wall: 1.6, ridge: 5.2, lift: 0.5, horn: 0.9, over: 0.3, turf: true, rnd: r }),
        hallway = group(h.g),
        parts = group(hallway);
    // Ridge from left to right: the long side faces the flag
    hallway.rotation.y = Math.PI / 2;
    for (const s of [-1, 1]) {
        const d = dragon();
        d.scale.setScalar(0.95);
        d.rotation.y = s > 0 ? 0 : Math.PI;
        d.position.set(s * (h.far - 0.05), h.crest(h.far) + 0.06, 0);
        parts.add(d);
    }
    parts.add(hatch(5.22, r).rotateY(Math.PI / 2));
    // The porch
    const front = 3,
        w = 1.1,
        top = 3.2,
        eave = 1.5,
        roof = (x) => top - 0.12 - (Math.abs(x) * (top - eave)) / w;
    parts.add(
        place(
            group(
                boards(-w, w, 0.3, roof, 0.2, 0.09, k.wall, r, (x) => Math.abs(x) < 0.55),
                boards(-0.55, 0.55, 2.1, roof, 0.2, 0.09, k.wall, r),
                door(r).translateZ(0.02),
                ...[-1, 1].map((e) => pole([e * w, -0.5, 0], [e * w, eave + 0.1, 0], 0.12, 0.1, k.frame, { tone: 1.2 })),
            ),
            0,
            0,
            front,
        ),
        field([-w, front], [-0.7, front], 0.42, r),
        field([0.7, front], [w, front], 0.42, r),
        field([w, front], [w, 2.1], 0.42, r),
        field([-w, 2.1], [-w, front], 0.42, r),
    );
    for (const s of [-1, 1]) {
        parts.add(
            place(boards(-0.45, 0.45, 0.3, () => eave, 0.2, 0.09, k.wall, r), s * (w - 0.04), 0, front - 0.45, (s * Math.PI) / 2),
        );
        const run = Math.hypot(w + 0.22, ((top - eave) / w) * (w + 0.22)),
            rows = Math.round(run / 0.3),
            tilt = Math.atan2(top - eave, w);
        for (let q = 0; q < rows; q++)
            for (let e = 0; e < 13; e++) {
                const x = (w + 0.22) * (1 - (q + 0.5) / rows),
                    o = board(0.44, 0.032, 0.188, k.shingle, 0, 0, 0, 0.62 + r() * 0.65);
                o.position.set(s * (x + 0.03), top - (x * (top - eave)) / w + 0.05 + r() * 0.012, front + 0.18 - e * 0.196);
                o.rotation.z = -s * (tilt - 0.075 + (r() - 0.5) * 0.03);
                parts.add(o);
            }
        // Its gable boards cross like the big ones
        const a = tilt,
            x0 = w + 0.26,
            b = group(
                plate(hornShape(x0 / Math.cos(a), 0.36, 0.2, 0.3), [], 0.06, k.carved, { tone: 1.05 }),
                knot(0.14, (x0 / Math.cos(a)) * 0.9, 6).translateZ(0.004),
            );
        b.rotation.z = s * (Math.PI / 2 - a);
        b.scale.x = s;
        b.position.set(s * x0, top - (x0 * (top - eave)) / w, front + 0.3 - (s < 0 ? 0.065 : 0));
        parts.add(b);
    }
    parts.add(
        pole([0, top + 0.06, front + 0.24], [0, top + 0.06, 1.1], 0.07, 0.07, k.frame, { tone: 1.3 }),
        place(birch(r), -2.7, 0, 2.75),
        place(grindstone(), 3.3, 0, 2.75, 0.2),
        place(rack(r), -0.6, 0, -2.95),
    );
    return whole(parts, {
        sag: 0.045,
        banner: [1.95, 3.6, 3.1],
        bannerPole: true,
        smoke: [0, 5.9, 0],
    });
}

function house(o, seed, extra) {
    const r = dice(seed),
        h = hall({ ...o, turf: false, doorAt: 1, windows: [1, -1], over: 0.2, rnd: r }),
        parts = group(h.g, hatch(h.crest(-0.5) + 0.02, r).translateZ(-0.5), extra(r));
    return whole(parts, { sag: 0.04, smoke: [0, o.ridge + 0.6, -0.5] });
}
export const medium = (seed = 2) =>
    house({ long: 3.6, wide: 3.2, wall: 1.6, ridge: 4.25, lift: 0.15, horn: 0.6 }, seed, (r) =>
        place(birch(r), -1.98, 0, -0.3, -Math.PI / 2),
    );
export const small = (seed = 3) =>
    house({ long: 3, wide: 2.8, wall: 1.5, ridge: 3.65, lift: 0.15, horn: 0.4 }, seed, () =>
        place(grindstone(), 1.85, 0, 0.2, 1.4),
    );
export const fishRack = (seed = 4) => whole(rack(dice(seed)), { sag: 0.02 });
