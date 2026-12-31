// ROMANS: boxes with straight walls and low roofs, one box taller than the next. Doors and windows are round arches.
// Each function returns one group: middle of the building on the ground at the origin, front toward +z.
import * as THREE from 'three';
import {
    COLOR,
    arch,
    blend,
    block,
    board,
    boards,
    dice,
    firewood,
    glow,
    group,
    hole,
    jar,
    leaves,
    mesh,
    place,
    plate,
    pole,
    rect,
    scan,
    sheet,
    stones,
    stuff,
    whole,
} from '../parts.js';

let kit;
const own = () =>
    (kit ??= {
        plaster: scan('white_plaster_rough_01', 2, {
            dye: '#d3cbb6',
            amount: 0.75,
            dirt: 0.75,
            vary: 0.4,
        }),
        brick: scan('white_plaster_rough_01', 2, {
            dye: blend(COLOR.clay, '#6d4a3c', 0.4),
            amount: 0.85,
            vary: 0.5,
        }),
        tile: scan('clay_roof_tiles_02', 2.5, {
            dye: '#75503f',
            amount: 0.72,
            bump: 1.6,
            vary: 0.6,
        }),
        door: scan('bark_brown_02', 1, { dye: '#4a372c', amount: 0.8 }),
    });
const T = 0.3; // wall thickness

// Sides of a box, seen from outside: turn, and which size runs along it
const SIDES = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };

/** Bricks standing in a bow over an opening. */
function bow(x, y, r, rnd, { long = 0.2, deep = 0.12 } = {}) {
    const g = group(),
        n = Math.round((Math.PI * (r + long / 2)) / 0.088);
    for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI,
            b = block(
                long * (0.94 + rnd() * 0.1),
                0.068,
                deep,
                own().brick,
                0,
                0,
                0,
                { r: 0.012, tone: 0.75 + rnd() * 0.5, shift: [rnd() * 9, k] },
            );
        b.position.set(
            x + Math.cos(a) * (r + long / 2),
            y + Math.sin(a) * (r + long / 2),
            0.025 - deep / 2 + rnd() * 0.008,
        );
        b.rotation.z = a;
        g.add(b);
    }
    return g;
}

function window_(x, y, rnd, { shut = false, side = 1 } = {}) {
    const w = 0.5,
        h = 0.8,
        r = w / 2,
        k = own(),
        flap = group();
    for (let q = 0; q < 4; q++)
        flap.add(
            board(0.118, h - 0.06, 0.03, k.door, 0.062 + q * 0.122, h / 2, 0, 1 + rnd() * 0.7),
        );
    for (const e of [0.15, 0.6])
        flap.add(board(0.46, 0.06, 0.025, k.door, 0.25, e, 0.026, 0.9));
    return group(
        bow(x, y + h - r, r, rnd, { long: 0.15 }),
        place(
            block(w + 0.22, 0.09, 0.2, stuff.stone(), 0, 0, 0, { tone: 1.3 }),
            x,
            y - 0.05,
            0.03,
        ),
        place(
            plate(arch(0, 0, w, h), [], 0.03, shut ? glow.dark : glow.window, { edge: 0 }),
            x,
            y,
            -0.17,
        ),
        board(0.035, h, 0.04, k.door, x, y + h / 2, -0.15),
        board(w, 0.035, 0.04, k.door, x, y + h * 0.36, -0.15),
        board(w, 0.035, 0.04, k.door, x, y + h * 0.68, -0.15),
        place(flap, x + side * (r + 0.02), y, 0.03, side > 0 ? -0.35 : Math.PI + 0.35),
    );
}

/** Two leaves of separate boards under a half-round arch. 1 m wide, 2 m high. */
function door(x, rnd) {
    const g = group(bow(x, 1.5, 0.5, rnd, { long: 0.24 })),
        k = own();
    for (let q = 0; q < 8; q++) {
        const a = -0.5 + (q + 0.5) * 0.125,
            top = (e) => 1.5 + Math.sqrt(Math.max(0, 0.25 - e * e));
        g.add(
            place(
                boards(a - 0.062, a + 0.062, 0.05, top, 0.125, 0.06, k.door, rnd),
                x,
                0,
                -0.14,
            ),
        );
    }
    for (const s of [-1, 1])
        for (const y of [0.35, 1.25])
            g.add(
                board(0.42, 0.07, 0.03, stuff.iron(), x + s * 0.26, y, -0.13, 0.9),
            );
    g.add(
        board(0.03, 1.9, 0.03, k.door, x, 1, -0.12, 0.5),
        board(0.03, 0.16, 0.05, stuff.iron(), x + 0.07, 1.02, -0.11, 1.4),
        place(
            block(1.3, 0.12, 0.5, stuff.stone(), 0, 0, 0, { r: 0.03, tone: 1.15 }),
            x,
            0.03,
            0.1,
        ),
        plate(arch(x, 0, 1, 2), [], 0.04, glow.dark, { edge: 0 }).translateZ(-0.24),
    );
    return g;
}

/** Where plaster has fallen off: rows of brick with a ragged outline. */
function bare(x, y, w, h, rnd) {
    const g = group();
    for (let r = 0; r * 0.095 < h; r++) {
        const v = (r * 0.095) / h,
            half = (w / 2) * Math.sin(Math.min(1, v * 1.15 + 0.12) * Math.PI) ** 0.6,
            n = Math.round((half * 2) / 0.31);
        for (let q = 0; q < n; q++)
            g.add(
                block(
                    0.295,
                    0.078,
                    0.05,
                    own().brick,
                    x + (q - (n - 1) / 2) * 0.31 + (r % 2 ? 0.15 : 0) + rnd() * 0.02,
                    y + r * 0.095,
                    -0.006 + rnd() * 0.008,
                    { r: 0.012, tone: 0.8 + rnd() * 0.5, shift: [rnd() * 9, r] },
                ),
            );
    }
    return g;
}

/**
 * One box: four plaster walls on a stone foot. `on` gives, for each side, a list of functions (length of the side) →
 * { cut: outline of a hole, add: parts in front of the wall }.
 */
function box({ x = 0, z = 0, w, d, h }, on, rnd, { foot = 0.6, base = true } = {}) {
    const g = group(),
        k = own();
    for (const [name, turn] of Object.entries(SIDES)) {
        const wide = name === 'front' || name === 'back',
            l = wide ? w : d - T * 2 + 0.03,
            out = wide ? d / 2 : w / 2,
            things = on[name] || [],
            side = group(
                plate(
                    rect(-l / 2, -0.3, l / 2, h),
                    things.filter((t) => t.cut).map((t) => hole(t.cut)),
                    T,
                    k.plaster,
                    { tone: 1 },
                ),
                ...things.map((t) => t.add),
            );
        g.add(place(side, x + Math.sin(turn) * out, 0, z + Math.cos(turn) * out, turn));
    }
    if (base) {
        const X = [x - w / 2, x + w / 2],
            Z = [z - d / 2, z + d / 2],
            // Leave the foot open where a door or arch stands
            gaps = (on.front || [])
                .filter((t) => t.cut && t.cut[0][1] < 0.1)
                .map((t) => [t.cut[0][0] + x, t.cut[1][0] + x])
                .sort((a, b) => a[0] - b[0]);
        let from = X[0];
        for (const [a, b] of [...gaps, [X[1], X[1]]]) {
            if (a - from > 0.12)
                g.add(stones([from, Z[1]], [a, Z[1]], foot, 2, stuff.stone(), rnd));
            from = b;
        }
        g.add(
            stones([X[1], Z[1]], [X[1], Z[0]], foot, 2, stuff.stone(), rnd),
            stones([X[1], Z[0]], [X[0], Z[0]], foot, 2, stuff.stone(), rnd),
            stones([X[0], Z[0]], [X[0], Z[1]], foot, 2, stuff.stone(), rnd),
            block(w + 0.06, 1.5, d + 0.06, stuff.stone(), x, -0.74, z, { r: 0.03 }),
        );
    }
    return g;
}
const win = (x, y, rnd, o) => ({
    cut: arch(x, y, 0.5, y + 0.8),
    add: window_(x, y, rnd, o),
});
const entry = (x, rnd) => ({ cut: arch(x, -0.01, 1, 2), add: door(x, rnd) });

/** Half-round tiles in a row from a to b, each lying over the one below. */
function tiles(a, b, r, rnd) {
    const A = new THREE.Vector3(...a),
        B = new THREE.Vector3(...b),
        l = A.distanceTo(B),
        n = Math.max(1, Math.round(l / 0.33)),
        g = group();
    for (let k = 0; k < n; k++) {
        const q = new THREE.CylinderGeometry(
            r * 0.9,
            r * 1.08,
            l / n + 0.07,
            9,
            1,
            false,
            -Math.PI / 2,
            Math.PI,
        );
        q.rotateX(Math.PI / 2).rotateY(Math.PI);
        const o = mesh(q, own().tile, 0, 0, 0, 0.7 + rnd() * 0.7);
        o.position.copy(A).lerp(B, (k + 0.5) / n);
        o.lookAt(B);
        o.rotateY((rnd() - 0.5) * 0.06);
        g.add(o);
    }
    return g;
}

/** A low roof with four sloping sides. `y` is the wall top, `rise` the height of the ridge above it. */
function hip({ x = 0, z = 0, w, d, y, rise, over }, rnd) {
    const g = group(),
        W = w / 2 + over,
        D = d / 2 + over,
        short = Math.min(W, D),
        rx = W - short,
        rz = D - short,
        tan = rise / short,
        // The slope passes over the outer edge of the wall
        y0 = y - over * tan + 0.05,
        top = y + rise,
        up = top - y0,
        m = own().tile;
    for (const [name, turn] of Object.entries(SIDES)) {
        const wide = name === 'front' || name === 'back',
            [L, l, out, inn] = wide ? [W, rx, D, rz] : [D, rz, W, rx],
            slope = Math.hypot(up, out - inn),
            side = group(
                sheet(
                    (u, v) => [
                        (u * 2 - 1) * (L + (l - L) * v),
                        y0 + up * v - Math.sin(v * 3.14) * 0.03 + Math.sin(u * 9 + out) * 0.008,
                        out + (inn - out) * v,
                    ],
                    10,
                    5,
                    m,
                    {
                        thick: 0.07,
                        lay: (u, v) => [(u * 2 - 1) * (L + (l - L) * v), v * slope],
                    },
                ),
            ),
            tilt = Math.atan2(up, out - inn);
        // The ends of the cover tiles make the edge
        for (let s = -L + 0.1; s < L - 0.05; s += 0.17) {
            const q = new THREE.CylinderGeometry(0.062, 0.07, 0.34, 7, 1, false, -Math.PI / 2, Math.PI);
            q.rotateX(Math.PI / 2);
            const o = mesh(q, m, s, y0 + 0.055, out - 0.12, 0.65 + rnd() * 0.7);
            o.rotation.x = tilt;
            o.rotation.y = (rnd() - 0.5) * 0.08;
            side.add(o);
        }
        // Rafter ends below the edge
        for (let s = -L + 0.35; s < L - 0.2; s += 0.55) {
            const o = board(0.09, 0.1, over + 0.2, own().door, s, y0 - 0.02 + over * 0.2, out - over / 2 - 0.12, 1.2);
            o.rotation.x = tilt;
            side.add(o);
        }
        g.add(place(side, x, 0, z, turn));
    }
    for (const sx of [-1, 1])
        for (const sz of [-1, 1])
            g.add(
                tiles(
                    [x + sx * W, y0 + 0.05, z + sz * D],
                    [x + sx * rx, top + 0.02, z + sz * rz],
                    0.1,
                    rnd,
                ),
            );
    if (rx > 0.1) g.add(tiles([x - rx, top + 0.03, z], [x + rx, top + 0.03, z], 0.12, rnd));
    if (rz > 0.1) g.add(tiles([x, top + 0.03, z - rz], [x, top + 0.03, z + rz], 0.12, rnd));
    return g;
}
/** A row of brick that marks a floor. */
const course = (x, z, w, d, y) =>
    group(
        ...[0, 0.075].map((e, k) =>
            block(w + 0.08 + k * 0.05, 0.07, d + 0.08 + k * 0.05, own().brick, x, y + e, z, {
                r: 0.015,
                tone: 0.9 + k * 0.15,
            }),
        ),
    );

// Outdoor details --------------------------------------------------------------
function jars(n, rnd) {
    const g = group();
    for (let k = 0; k < n; k++) {
        const o = jar(0.95 + rnd() * 0.12, 0.38, stuff.jar(), 0.8 + rnd() * 0.5);
        o.rotation.set(-0.2, rnd() * 6, (rnd() - 0.5) * 0.1, 'XYZ');
        g.add(place(group(o), (k - (n - 1) / 2) * 0.42, 0, rnd() * 0.05));
    }
    return g;
}
const trough = () =>
    group(
        block(1.5, 0.14, 0.5, stuff.stone(), 0, 0.12, 0, { r: 0.03, tone: 1.15 }),
        ...[-1, 1].map((s) =>
            block(1.5, 0.42, 0.09, stuff.stone(), 0, 0.33, s * 0.21, { r: 0.03, tone: 1.2 }),
        ),
        ...[-1, 1].map((s) =>
            block(0.1, 0.42, 0.5, stuff.stone(), s * 0.71, 0.33, 0, { r: 0.03, tone: 1.1 }),
        ),
        mesh(
            new THREE.PlaneGeometry(1.36, 0.36).rotateX(-Math.PI / 2),
            (own().water ??= new THREE.MeshStandardMaterial({
                color: '#1d2f30',
                roughness: 0.05,
            })),
            0,
            0.47,
            0,
        ),
    );
function vine(w, h, d, rnd) {
    const g = group();
    for (const x of [-w / 2, 0, w / 2]) {
        g.add(
            pole([x, -0.4, d], [x, h, d], 0.06, 0.05, stuff.timber(), { tone: 1.3, bend: 0.03 }),
            pole([x, h, -0.1], [x, h + 0.04, d + 0.25], 0.05, 0.045, stuff.timber(), { tone: 1.3 }),
        );
    }
    for (let k = 0; k < 5; k++)
        g.add(
            pole([-w / 2 - 0.2, h + 0.08, (k / 4) * d], [w / 2 + 0.2, h + 0.07, (k / 4) * d + 0.05], 0.03, 0.025, stuff.timber(), { tone: 1.5 }),
        );
    g.add(
        pole([-w / 2 + 0.08, 0, d - 0.05], [-w / 2, h + 0.1, d - 0.1], 0.045, 0.02, stuff.timber(), { bend: 0.06, tone: 0.9 }),
        pole([w / 2 - 0.07, 0, d - 0.05], [w / 2 - 0.2, h + 0.1, d - 0.2], 0.04, 0.02, stuff.timber(), { bend: -0.07, tone: 0.9 }),
        leaves(
            620,
            () => {
                const a = rnd() * 3.1,
                    x = (rnd() - 0.5) * (w + 0.5),
                    hang = rnd() ** 3 * 0.55;
                return [x, h + 0.12 + Math.sin(a) * 0.12 - hang, rnd() * (d + 0.3) - 0.05];
            },
            0.085,
            '#5a6c38',
            rnd,
        ),
        leaves(
            60,
            () => [(rnd() < 0.5 ? -w / 2 : w / 2) + (rnd() - 0.5) * 0.25, rnd() * h, d + (rnd() - 0.5) * 0.2],
            0.07,
            '#5a6c38',
            rnd,
        ),
    );
    return g;
}

// Buildings ----------------------------------------------------------------------
export function headquarters(seed = 1) {
    const r = dice(seed),
        // The main block stands to the right, the tower to the left and 1 m back
        M = { x: 1.2, z: 0, w: 5, d: 5, h: 5 },
        W = { x: -2.5, z: 0.3, w: 2.4, d: 2.4, h: 7.2 },
        inner = 1.3,
        arches = [-1.4, 0, 1.4],
        parts = group(
            box(
                M,
                {
                    front: [
                        ...arches.map((x) => ({
                            cut: arch(x, -0.01, 1.1, 2.65),
                            add: bow(x, 2.1, 0.55, r, { long: 0.26 }),
                        })),
                        win(-1.4, 3.62, r),
                        win(0, 3.62, r, { side: -1 }),
                        win(1.4, 3.62, r),
                    ],
                    right: [win(-1, 3.62, r), win(1, 3.62, r, { side: -1 }), win(-0.4, 1.3, r), { add: bare(1.2, 2.1, 1.3, 0.75, r) }],
                    back: [win(-1.2, 3.62, r), win(1.2, 3.62, r)],
                    left: [win(-1.6, 1.4, r)],
                },
                r,
            ),
            course(M.x, M.z, M.w, M.d, 3.06),
            hip({ ...M, y: M.h, rise: 1.2, over: 0.4 }, r),
            box(
                W,
                {
                    front: [win(0, 5.75, r), { add: bare(0.55, 1.35, 1, 0.7, r) }],
                    left: [win(0, 5.75, r, { side: -1 }), win(0, 3.5, r), { add: bare(-0.5, 2.35, 1.1, 0.6, r) }],
                    back: [win(0, 5.75, r)],
                    right: [win(0, 5.95, r)],
                },
                r,
            ),
            course(W.x, W.z, W.w, W.d, 3.06),
            course(W.x, W.z, W.w, W.d, 5.42),
            hip({ ...W, y: W.h, rise: 0.8, over: 0.4 }, r),
        );
    // The porch: a wall 1.2 m behind the arches, with the door behind the left one
    parts.add(
        place(
            group(
                plate(
                    rect(-2.21, -0.3, 2.21, 3.05),
                    [hole(arch(-1.4, -0.01, 1, 2)), hole(arch(0, 1.1, 0.5, 1.9)), hole(arch(1.4, 1.1, 0.5, 1.9))],
                    T,
                    own().plaster,
                    { tone: 0.95 },
                ),
                door(-1.4, r),
                window_(0, 1.1, r),
                window_(1.4, 1.1, r, { side: -1 }),
            ),
            M.x,
            0,
            inner,
        ),
        block(4.5, 0.1, 1.3, own().door, M.x, 3.02, inner + 0.55, { tone: 0.8 }),
        block(4.96, 0.16, 1.5, stuff.stone(), M.x, 0.0, 1.9, { r: 0.03, tone: 1.2 }),
    );
    parts.add(
        place(jars(4, r), -2.5, 0, 1.78),
        place(trough(), 3.98, 0, -0.9, Math.PI / 2),
        place(vine(2.2, 2.3, 1.2, r), -2.5, 0, -0.95, Math.PI),
    );
    return whole(parts, {
        sag: 0.03,
        // Where the scene may hang the banner, and where smoke would leave
        banner: [-2.5, 5.2, 1.66],
        smoke: null,
    });
}

export function medium(seed = 2) {
    const r = dice(seed),
        A = { x: -1, z: 0, w: 2.8, d: 3.2, h: 4.2 },
        B = { x: 1.4, z: 0.1, w: 2, d: 3, h: 2.8 };
    return whole(
        group(
            box(
                A,
                {
                    front: [entry(-0.35, r), win(0.65, 2.95, r), win(-0.65, 2.95, r, { side: -1 })],
                    left: [win(-0.7, 2.95, r), win(0.6, 1.3, r), { add: bare(-0.6, 1.5, 1.1, 0.7, r) }],
                    right: [win(0.5, 3.35, r)],
                    back: [win(0, 2.95, r)],
                },
                r,
            ),
            course(A.x, A.z, A.w, A.d, 2.56),
            hip({ ...A, y: A.h, rise: 0.9, over: 0.3 }, r),
            box(B, { front: [win(0.1, 1.2, r, { side: -1 })], right: [win(0, 1.2, r)], back: [] }, r),
            hip({ ...B, y: B.h, rise: 0.9, over: 0.3 }, r),
            place(jars(2, r), 1.9, 0, 1.78),
        ),
        { sag: 0.03 },
    );
}

export function small(seed = 3) {
    const r = dice(seed),
        A = { x: 0.55, z: 0, w: 2.5, d: 3, h: 2.8 },
        x0 = -1.8,
        x1 = A.x - A.w / 2,
        lean = sheet(
            (u, v) => [x0 - 0.12 + (x1 - x0 + 0.14) * v, 1.6 + v * 0.42, 1.25 - u * 2.5],
            6,
            4,
            own().tile,
            { thick: 0.06, lay: (u, v) => [u * 2.5, v * 1.2] },
        );
    return whole(
        group(
            box(
                A,
                {
                    front: [entry(-0.45, r), win(0.65, 1.25, r)],
                    right: [win(0.3, 1.25, r), { add: bare(-0.7, 1.3, 1, 0.65, r) }],
                    back: [win(0, 1.25, r)],
                },
                r,
            ),
            hip({ ...A, y: A.h, rise: 0.9, over: 0.3 }, r),
            lean,
            ...[1.1, -1.1].map((z) =>
                pole([x0 + 0.08, -0.5, z], [x0 + 0.06, 1.62, z], 0.07, 0.06, stuff.timber(), { tone: 1.3 }),
            ),
            pole([x0 + 0.06, 1.56, 1.25], [x0 + 0.06, 1.56, -1.25], 0.06, 0.055, stuff.timber(), { tone: 1.3 }),
            place(firewood(1.9, 1.15, stuff.timber(), r, 0.5), -1.1, 0, 0, -Math.PI / 2),
        ),
        { sag: 0.03 },
    );
}
