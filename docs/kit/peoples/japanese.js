// JAPANESE: wings. Roof edges far wider than the walls, corners turned up, and daylight under the floor.
// Each function returns one group: middle of the building on the ground at the origin, front toward +z.
import * as THREE from 'three';
import {
    block,
    board,
    dent,
    dice,
    firewood,
    glow,
    group,
    mesh,
    metric,
    place,
    pole,
    scan,
    sheet,
    stuff,
    tube,
    turned,
    whole,
} from '../parts.js';

let kit;
const own = () =>
    (kit ??= {
        panel: scan('white_plaster_rough_01', 2, {
            dye: '#d2cfc2',
            amount: 0.85,
            vary: 0.3,
        }),
        wood: scan('japanese_cedar_planks', 1.1, {
            dye: '#43362e',
            amount: 0.96,
            vary: 0.4,
        }),
        tile: scan('grey_roof_tiles_02', 1.5, {
            dye: '#595955',
            amount: 0.9,
            bump: 1.3,
            vary: 0.5,
            side: THREE.DoubleSide,
        }),
        thatch: scan('reed_roof_03', 2.5, {
            dye: '#7d6d4c',
            amount: 0.7,
            bump: 1.7,
            vary: 0.6,
        }),
        bamboo: scan('japanese_cedar_planks', 1.1, {
            dye: '#8a8655',
            amount: 0.95,
            bump: 0.3,
        }),
    });
const SIDES = [
    [0, true],
    [Math.PI / 2, false],
    [Math.PI, true],
    [-Math.PI / 2, false],
];
const POST = 0.18;
// The reed photo shows bare poles along one edge: stay on the part with reed only
const fold = (v) => {
    const b = 1.72,
        t = ((v % (2 * b)) + 2 * b) % (2 * b);
    return t < b ? t : 2 * b - t;
};

/**
 * A curved roof. w, d: the walls below. `edge` is the height of its lower edge, `ridge` its top, `over` how far it reaches
 * out, `lift` how much the corners rise. `stop` ends it at an upper floor of size [w, d] instead of a ridge.
 */
function roof({ w, d, edge, ridge, over, lift, thick, tiled, stop }, rnd) {
    const k = own(),
        g = group(),
        W = w / 2 + over,
        D = d / 2 + over,
        rx = stop ? stop[0] / 2 : Math.max(0.35, W - D) + (tiled ? 0.42 : 0.12),
        rz = stop ? stop[1] / 2 : 0,
        gable = stop ? 1 : tiled ? 0.62 : 0.8,
        up = ridge - edge,
        // Flat at the edge, steep at the top
        rise = (v) => up * (0.58 * v + 0.42 * v * v),
        curl = (s, v) => lift * Math.abs(s) ** 3.2 * (1 - v) ** 2.2,
        // Half length of the front slope at height v, and its distance from the middle
        halfX = (v) => (v < gable ? W + (rx - W) * (v / gable) : rx),
        halfZ = (v) => D + (rz - D) * v,
        m = tiled ? k.tile : k.thatch,
        rib = tiled ? 0.034 : 0;
    const face = (wide) => {
        const top = wide ? 1 : gable,
            half = wide ? halfX : halfZ,
            out = wide ? halfZ : halfX,
            point = (s, v, add = 0) => {
                const h = half(v),
                    q = h / half(0),
                    // Corners reach a little further out as well
                    e = 1 + curl(s, v) * 0.1;
                return [s * h * e, edge + rise(v) + curl(s * q, v) + add, out(v) * e];
            },
            length = [0];
        for (let j = 1; j <= 24; j++) {
            const a = (j / 24) * top,
                b = ((j - 1) / 24) * top;
            length.push(length[j - 1] + Math.hypot(rise(a) - rise(b), out(a) - out(b)));
        }
        const run = (v) => length[Math.round(v * 24)];
        const side = group(
            sheet((u, v) => point(u * 2 - 1, v * top), 24, 12, m, {
                thick,
                into: tiled ? [0, -1, 0] : [0, -0.92, 0.1],
                lay: (u, v) => [
                    (u * 2 - 1) * half(v * top),
                    tiled ? run(v) : fold(run(v)),
                ],
                tone: (u, v) => (tiled ? 1 : 0.86 + v * 0.2),
            }),
        );
        if (tiled) {
            // Half-round ribs from the ridge down to the edge
            const n = Math.round((half(0) * 2) / 0.3);
            for (let q = 0; q <= n; q++) {
                const x = -half(0) + 0.06 + (q / n) * (half(0) * 2 - 0.12);
                // A rib ends where the slope gets narrower than its place
                let end = top;
                if (Math.abs(x) > half(top)) {
                    let a = 0,
                        b = top;
                    for (let i = 0; i < 14; i++) {
                        const c = (a + b) / 2;
                        if (half(c) > Math.abs(x)) a = c;
                        else b = c;
                    }
                    end = a;
                }
                if (end < 0.06) continue;
                const pts = [];
                for (let i = 0; i <= 5; i++) {
                    const v = (i / 5) * end,
                        p = point(x / half(v), v, rib * 0.5);
                    pts.push([x * (p[0] / (x || 1) || 1), p[1], p[2] + (i ? 0 : 0.03)]);
                    pts[i][0] = p[0];
                }
                side.add(
                    tube(pts, 0.05, m, { sides: 6, tone: 0.95 + rnd() * 0.3 }),
                    // Round end tile
                    mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.04, 10).rotateX(Math.PI / 2), m, pts[0][0], pts[0][1] - 0.01, pts[0][2] + 0.02, 1.15),
                );
            }
        }
        // Rafter ends and the board that ties them, following the lifted corners
        const deep = tiled ? 0.12 : thick,
            count = Math.round((half(0) * 2) / 0.42);
        for (let q = 0; q <= count; q++) {
            const s = -0.94 + (q / count) * 1.88,
                a = point(s, 0.0),
                // Near a corner the slope is short: stop below it
                room = ((half(0) - Math.abs(a[0])) / (half(0) - half(gable))) * gable,
                b = point(s * 0.99, Math.min(stop ? 0.42 : 0.3, room * 0.8));
            if (room < 0.1) continue;
            side.add(
                pole([a[0], a[1] - deep - 0.05, a[2] - 0.1], [a[0], b[1] - deep - 0.06, b[2]], 0.045, 0.045, k.wood, { sides: 4, tone: 1.5 }),
            );
        }
        const lip = [];
        for (let i = 0; i <= 10; i++) {
            const p = point(-0.985 + (i / 10) * 1.97, 0.03);
            lip.push([p[0], p[1] - deep - 0.02, p[2] - 0.04]);
        }
        side.add(tube(lip, 0.045, k.wood, { sides: 4, tone: 1.3 }));
        return side;
    };
    for (const [turn, wide] of SIDES) g.add(place(face(wide), 0, 0, 0, turn));
    // Hips: heavy bands over the seams, ending in a turned-up tile
    for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
            const pts = [];
            for (let i = 0; i <= 7; i++) {
                const v = (i / 7) * gable,
                    e = 1 + curl(1, v) * 0.1;
                pts.push([sx * halfX(v) * e, edge + rise(v) + curl(halfX(v) / W, v) + (tiled ? 0.05 : 0.0), sz * halfZ(v) * e]);
            }
            if (tiled) {
                const a = pts[0];
                pts.unshift([a[0] * 1.012, a[1] + 0.07, a[2] * 1.018]);
                g.add(tube(pts, (t) => 0.1 - t * 0.02, m, { sides: 8, tone: 0.9 }));
            } else g.add(tube(pts, 0.07, m, { sides: 7, tone: 1.05 }));
        }
    if (!stop) {
        // Small upright gables under the ends of the ridge
        for (const s of [-1, 1]) {
            const y0 = edge + rise(gable),
                z0 = halfZ(gable),
                q = new THREE.Shape([
                    new THREE.Vector2(-z0, y0 - 0.05),
                    new THREE.Vector2(z0, y0 - 0.05),
                    new THREE.Vector2(0, ridge - 0.02),
                ]),
                t = new THREE.ExtrudeGeometry(q, { depth: 0.05, bevelEnabled: false });
            t.rotateY(Math.PI / 2);
            g.add(mesh(metric(t.index ? t.toNonIndexed() : t), tiled ? k.wood : k.thatch, s * (rx - 0.14) - 0.025, 0, 0, 0.8));
            // Boards along its edges
            for (const e of [-1, 1]) {
                const pts = [];
                for (let i = 0; i <= 4; i++) {
                    const v = gable + (i / 4) * (1 - gable);
                    pts.push([s * (rx + 0.0), edge + rise(v) - 0.03, e * halfZ(v)]);
                }
                g.add(tube(pts, 0.05, tiled ? m : k.wood, { sides: 6, tone: 1.1 }));
            }
        }
        ridgeBeam(g, rx, ridge, tiled, rnd);
    }
    return g;
}
function ridgeBeam(g, rx, ridge, tiled, rnd) {
    const k = own();
    if (tiled) {
        g.add(
            block(rx * 2 + 0.16, 0.3, 0.2, k.tile, 0, ridge + 0.1, 0, { r: 0.03, tone: 0.95 }),
            tube([-1, -0.5, 0, 0.5, 1].map((s) => [s * (rx + 0.12), ridge + 0.27 + s * s * 0.05, 0]), 0.09, k.tile, { sides: 9, tone: 1.1 }),
        );
        for (const s of [-1, 1]) g.add(block(0.09, 0.38, 0.3, k.tile, s * (rx + 0.1), ridge + 0.13, 0, { r: 0.04, steps: 2, tone: 0.85 }));
    } else {
        g.add(
            tube([-1, -0.5, 0, 0.5, 1].map((s) => [s * (rx + 0.12), ridge + 0.1 + s * s * 0.03, 0]), 0.15, k.thatch, { sides: 9, tone: 0.8 }),
            pole([-rx - 0.26, ridge + 0.25, 0], [rx + 0.26, ridge + 0.26, 0], 0.075, 0.07, k.wood, { tone: 1.4 }),
        );
        // Short timbers that ride on the ridge and hold it down
        const n = Math.max(3, Math.round((rx * 2) / 0.42));
        for (let q = 0; q < n; q++) {
            const x = -rx + 0.05 + (q / (n - 1)) * (rx * 2 - 0.1);
            for (const s of [-1, 1])
                g.add(pole([x, ridge + 0.36, -s * 0.07], [x + (rnd() - 0.5) * 0.04, ridge - 0.2, s * 0.32], 0.04, 0.035, k.wood, { sides: 6, tone: 1.4 }));
        }
    }
}

/** One wall of posts, beams and panels, seen from outside. `bays` lists [width, kind]: '', 'door' or 'window'. */
function wall(bays, y0, y1, rnd, { sill = 1.05 } = {}) {
    const k = own(),
        g = group(),
        l = bays.reduce((a, b) => a + b[0], 0),
        lintel = Math.min(y0 + 2.06, y1 - 0.12);
    let x = -l / 2;
    g.add(
        block(l, POST, POST, k.wood, 0, y0 + 0.02, 0, { tone: 1.1 }),
        block(l + 0.1, POST, POST, k.wood, 0, y1, 0, { tone: 1.1 }),
            );
    if (y1 - y0 > 2.3)
        g.add(block(l, 0.12, 0.15, k.wood, 0, lintel, 0, { tone: 1.05 }));
    for (const [w, kind] of bays) {
        g.add(block(POST, y1 - y0, POST, k.wood, x, (y0 + y1) / 2, 0, { tone: 0.95 + rnd() * 0.3 }));
        const c = x + w / 2,
            inner = w - POST;
        // The panels sit 4 cm behind the frame, so it casts a line of shadow
        const panel = (a, b, h0, h1) => {
            if (b - a > 0.03 && h1 - h0 > 0.03)
                g.add(block(b - a, h1 - h0, 0.06, k.panel, (a + b) / 2, (h0 + h1) / 2, POST / 2 - 0.07, { r: 0.004, tone: 0.95 + rnd() * 0.08 }));
        };
        const L = c - inner / 2,
            R = c + inner / 2;
        if (kind === 'door') {
            panel(L, R, lintel, y1);
            const n = 2,
                dw = inner / n;
            for (let q = 0; q < n; q++) {
                const dx = L + (q + 0.5) * dw,
                    z = q ? 0.035 : -0.015;
                g.add(
                    board(dw - 0.02, lintel - y0 - 0.12, 0.012, glow.paper, dx, (y0 + lintel) / 2 + 0.03, z),
                    board(dw, 0.46, 0.03, k.wood, dx, y0 + 0.3, z + 0.008, 1.3),
                );
                for (const e of [-1, 1]) g.add(board(0.06, lintel - y0 - 0.1, 0.045, k.wood, dx + e * (dw / 2 - 0.03), (y0 + lintel) / 2 + 0.03, z + 0.01, 1.2));
                for (let i = 1; i < 4; i++) g.add(board(0.02, lintel - y0 - 0.6, 0.03, k.wood, dx - dw / 2 + (i / 4) * dw, (y0 + lintel) / 2 + 0.24, z + 0.014, 1.2));
                for (let i = 0; i < 6; i++) g.add(board(dw, 0.02, 0.03, k.wood, dx, y0 + 0.58 + i * 0.27, z + 0.014, 1.2));
            }
        } else if (kind === 'window') {
            const ww = Math.min(1.2, inner),
                hh = 0.6,
                y = y0 + sill;
            panel(L, R, y0, y);
            panel(L, R, y + hh, lintel);
            panel(L, R, lintel, y1);
            panel(L, c - ww / 2, y, y + hh);
            panel(c + ww / 2, R, y, y + hh);
            g.add(
                board(ww, hh, 0.02, glow.window, c, y + hh / 2, -0.03),
                board(ww + 0.12, 0.07, 0.12, k.wood, c, y - 0.02, POST / 2 - 0.05, 1.2),
                board(ww + 0.12, 0.07, 0.12, k.wood, c, y + hh + 0.02, POST / 2 - 0.05, 1.2),
            );
            for (const e of [-1, 1]) g.add(board(0.07, hh, 0.12, k.wood, c + (e * ww) / 2, y + hh / 2, POST / 2 - 0.05, 1.2));
            for (let i = 1; i < 9; i++) g.add(board(0.04, hh, 0.04, k.wood, c - ww / 2 + (i / 9) * ww, y + hh / 2, POST / 2 - 0.05, 1.3));
        } else {
            panel(L, R, y0, lintel);
            panel(L, R, lintel, y1);
        }
        x += w;
    }
    g.add(block(POST, y1 - y0, POST, k.wood, x, (y0 + y1) / 2, 0));
    return g;
}
/** Four walls around a room, front first and then to the right. */
const room = (w, d, y0, y1, front, right, back, left, rnd, o) =>
    group(
        place(wall(front, y0, y1, rnd, o), 0, 0, d / 2 - POST / 2),
        place(wall(right, y0, y1, rnd, o), w / 2 - POST / 2, 0, 0, Math.PI / 2),
        place(wall(back, y0, y1, rnd, o), 0, 0, -d / 2 + POST / 2, Math.PI),
        place(wall(left, y0, y1, rnd, o), -w / 2 + POST / 2, 0, 0, -Math.PI / 2),
    );

/** A plank floor on posts that stand on stones. Daylight shows underneath. */
function floor(x0, x1, z0, z1, y, rnd) {
    const k = own(),
        g = group(),
        n = Math.round((z1 - z0) / 0.24);
    for (let q = 0; q < n; q++)
        g.add(board(x1 - x0, 0.05, (z1 - z0) / n - 0.008, k.wood, (x0 + x1) / 2, y - 0.025, z0 + ((q + 0.5) / n) * (z1 - z0), 1.35 + rnd() * 0.5));
    for (const z of [z0 + 0.09, z1 - 0.09]) g.add(block(x1 - x0 - 0.02, 0.15, 0.12, k.wood, (x0 + x1) / 2, y - 0.13, z, { tone: 1.1 }));
    for (const x of [x0 + 0.09, x1 - 0.09]) g.add(block(0.12, 0.15, z1 - z0 - 0.02, k.wood, x, y - 0.13, (z0 + z1) / 2, { tone: 1.1 }));
    const nx = Math.max(2, Math.round((x1 - x0) / 1.7) + 1),
        nz = Math.max(2, Math.round((z1 - z0) / 1.7) + 1);
    for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
            const x = x0 + 0.12 + (i / (nx - 1)) * (x1 - x0 - 0.24),
                z = z0 + 0.12 + (j / (nz - 1)) * (z1 - z0 - 0.24),
                s = mesh(metric(dent(new THREE.IcosahedronGeometry(0.24, 2), 0.05, 4)), stuff.stone(), x, -0.03, z, 1 + rnd() * 0.3);
            s.scale.y = 0.75;
            s.rotation.y = rnd() * 6;
            g.add(s, block(0.15, y - 0.16, 0.15, k.wood, x, (y - 0.1) / 2 + 0.04, z, { tone: 1.1 }));
        }
    return g;
}

// Outdoor details ------------------------------------------------------------------
function basin() {
    const k = own(),
        g = group(
            turned(
                [
                    [0, 0],
                    [0.3, 0],
                    [0.36, 0.2],
                    [0.38, 0.5],
                    [0.36, 0.56],
                    [0.27, 0.55],
                    [0.24, 0.47],
                    [0, 0.46],
                ],
                stuff.stone(),
                0,
                0,
                0,
                12,
                1,
            ),
            mesh(new THREE.CircleGeometry(0.26, 16).rotateX(-Math.PI / 2), (k.water ??= new THREE.MeshStandardMaterial({ color: '#1b2b2c', roughness: 0.05 })), 0, 0.51, 0),
            pole([-0.62, -0.2, 0], [-0.62, 0.98, 0], 0.05, 0.05, k.bamboo),
            pole([-0.68, 0.94, 0], [-0.1, 0.8, 0], 0.035, 0.032, k.bamboo, { tone: 1.1 }),
        );
    for (let q = 0; q < 9; q++) {
        const a = q * 0.7;
        g.add(place(block(0.16, 0.1, 0.13, stuff.stone(), 0, 0, 0, { r: 0.05, steps: 2, tone: 0.9 + (q % 3) * 0.15 }), Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.46, a));
    }
    return g;
}
function baskets(rnd) {
    const g = group(),
        fill = ['#c9c4ae', '#a4562c', '#c9c4ae'];
    [
        [0, 0],
        [0.72, 0.12],
        [0.32, 0.62],
    ].forEach(([x, z], q) => {
        const b = group(
            turned(
                [
                    [0, 0.02],
                    [0.3, 0],
                    [0.36, 0.09],
                    [0.34, 0.1],
                    [0.29, 0.035],
                    [0, 0.045],
                ],
                stuff.straw(),
            ),
        );
        const c = new THREE.Color(fill[q]);
        for (let i = 0; i < 24; i++) {
            const a = i * 2.4,
                r = Math.sqrt(i / 24) * 0.26,
                t = 1.5 + rnd() * 0.8,
                o =
                    q === 1
                        ? mesh(new THREE.SphereGeometry(0.036, 7, 5), stuff.jar(), 0, 0, 0, [c.r * t * 1.5, c.g * t * 2.1, c.b * t * 1.6])
                        : mesh(new THREE.CapsuleGeometry(0.016, 0.12, 2, 5).rotateZ(Math.PI / 2), stuff.linen(), 0, 0, 0, 1.5 + rnd() * 0.5);
            b.add(place(o, Math.cos(a) * r, 0.07, Math.sin(a) * r, rnd() * 6));
        }
        g.add(place(b, x, 0, z, rnd() * 6));
    });
    return g;
}

// Buildings --------------------------------------------------------------------------
export function headquarters(seed = 1) {
    const r = dice(seed),
        F = 0.7,
        w = 6,
        d = 3.6,
        v = 0.8,
        k = own(),
        parts = group(
            floor(-w / 2 - v, w / 2 + v, -d / 2 - v, d / 2 + v, F, r),
            room(
                w,
                d,
                F,
                3.55,
                [
                    [1.82, 'window'],
                    [2.18, 'door'],
                    [1.82, 'window'],
                ],
                [
                    [1.71, 'window'],
                    [1.71, ''],
                ],
                [
                    [1.82, ''],
                    [2.18, 'window'],
                    [1.82, ''],
                ],
                [
                    [1.71, ''],
                    [1.71, 'window'],
                ],
                r,
            ),
            roof({ w, d, edge: 3.3, ridge: 4.75, over: 1.1, lift: 0.5, thick: 0.1, tiled: true, stop: [3.2, 1.8] }, r),
            room(
                3.2,
                1.8,
                4.55,
                5.95,
                [
                    [0.75, ''],
                    [1.52, 'window'],
                    [0.75, ''],
                ],
                [[1.62, '']],
                [[3.02, 'window']],
                [[1.62, '']],
                r,
                { sill: 0.42 },
            ),
            roof({ w: 3.2, d: 1.8, edge: 5.75, ridge: 7.25, over: 0.85, lift: 0.5, thick: 0.1, tiled: true }, r),
        );
    // Posts that carry the wide roof stand along the edge of the veranda
    for (const x of [-3.65, -1.25, 1.25, 3.65])
        for (const s of [-1, 1])
            parts.add(block(0.14, 2.75, 0.14, k.wood, x, F + 1.35, s * (d / 2 + v - 0.12), { tone: 1.15 }));
    for (const s of [-1, 1]) parts.add(block(7.4, 0.14, 0.12, k.wood, 0, F + 2.68, s * (d / 2 + v - 0.12), { tone: 1.1 }));
    // Three broad steps
    for (let q = 0; q < 3; q++)
        parts.add(block(2.1, 0.08, 0.34, k.wood, 0, F * (0.78 - q * 0.27) - 0.02, d / 2 + v + 0.16 + q * 0.29, { tone: 1.7 }));
    for (const s of [-1, 1]) {
        const o = board(0.07, 0.2, 1.1, k.wood, s * 0.98, F * 0.42, d / 2 + v + 0.44, 1.2);
        o.rotation.x = 0.58;
        parts.add(o);
    }
    parts.add(
        block(2.2, 0.12, 0.5, stuff.stone(), 0, 0.0, d / 2 + v + 1.12, { r: 0.05, steps: 2, tone: 1.1 }),
        place(basin(), 3.1, 0, 3.0, 0.4),
        place(baskets(r), -3.2, F, 2.05, 0.3),
        place(firewood(1.6, 0.85, stuff.timber(), r, 0.42), -3.55, F, -0.4, -Math.PI / 2),
    );
    return whole(parts, { sag: 0.02, banner: [-1.75, 4.3, 3.35], bannerPole: true, smoke: [0.4, 7.5, 0] });
}

function house({ w, d, F, over, edge, ridge, lift, front, side, veranda }, seed, extra) {
    const r = dice(seed),
        parts = group(
            floor(-w / 2, w / 2, -d / 2, d / 2 + veranda, F, r),
            room(w, d, F, edge + 0.22, front, side, [[w - POST, '']], side, r, { sill: 1.02 }),
            roof({ w, d, edge, ridge, over, lift, thick: 0.35, tiled: false }, r),
            extra(r),
        );
    return whole(parts, { sag: 0.025, smoke: [0, ridge + 0.4, 0] });
}
export const medium = (seed = 2) =>
    house(
        {
            w: 3.4,
            d: 2.4,
            F: 0.5,
            over: 0.8,
            edge: 2.95,
            ridge: 4.7,
            lift: 0.35,
            veranda: 0.5,
            front: [
                [1.72, 'door'],
                [1.5, 'window'],
            ],
            side: [
                [1.11, ''],
                [1.11, ''],
            ],
        },
        seed,
        (r) =>
            group(
                block(1.3, 0.24, 0.42, stuff.stone(), -0.75, 0.1, 1.95, { r: 0.05, steps: 2, tone: 1.1 }),
                place(baskets(r), 0.75, 0, 2.0),
                place(firewood(1.5, 1.2, stuff.timber(), r, 0.4), 1.95, 0, 0, Math.PI / 2),
            ),
    );
export const small = (seed = 3) =>
    house(
        {
            w: 2.6,
            d: 2.2,
            F: 0.4,
            over: 0.7,
            edge: 2.75,
            ridge: 3.95,
            lift: 0.25,
            veranda: 0,
            front: [
                [1.4, 'door'],
                [1.02, ''],
            ],
            side: [[2.02, 'window']],
        },
        seed,
        (r) =>
            group(
                block(1.2, 0.2, 0.42, stuff.stone(), -0.5, 0.08, 1.35, { r: 0.05, steps: 2, tone: 1.1 }),
                place(firewood(1.2, 1.0, stuff.timber(), r, 0.4), -1.55, 0, -0.1, -Math.PI / 2),
            ),
    );
export const waterBasin = () => whole(basin(), { sag: 0 });
