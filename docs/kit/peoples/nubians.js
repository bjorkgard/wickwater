// NUBIANS: thick walls of mud brick that lean inward and end in round vaults, with no roof edge at all.
// The model is the Nile valley south of Egypt: vaults built without a wooden frame, and painted house fronts.
// Each function returns one group: middle of the building on the ground at the origin, front toward +z.
import * as THREE from 'three';
import { noise, rbox, caps, ell, sculpt, smin, smax } from '../sculpt.js';
import {
    COLOR,
    blend,
    block,
    board,
    dice,
    dull,
    glow,
    group,
    jar,
    mesh,
    place,
    pole,
    scan,
    sheet,
    stuff,
    turned,
    whole,
} from '../parts.js';

const MUD = dull(blend(COLOR.clay, COLOR.reed, 1 / 3), 0.15);
let kit;
const own = () =>
    (kit ??= {
        clay: scan('clay_plaster', 2, { dye: MUD, amount: 0.92, bump: 1.6, dirt: 0.55, vary: 0.45 }),
        // The same clay on the vaults, with the leaning rows of brick showing through
        vault: scan('clay_plaster', 2, { dye: MUD, amount: 0.92, bump: 1.6, vary: 0.45, lines: 0.24 }),
        beam: scan('weathered_planks', 2, { dye: '#6a5442', amount: 0.85 }),
        glaze: new THREE.MeshStandardMaterial({ color: '#aab8b2', roughness: 0.18, vertexColors: true }),
        mat: scan('reed_roof_03', 1.2, { dye: '#a3925e', amount: 0.9, side: THREE.DoubleSide }),
    });
const LEAN = Math.tan((5 * Math.PI) / 180);

/** Distance to one vault: walls that lean inward, then a round top. x is its middle, w its width on the ground. */
const vault =
    ({ x: cx, w, top, spring, z0, z1 }) =>
    (x, y, z) => {
        const X = Math.abs(x - cx),
            a = w / 2,
            s = a - spring * LEAN,
            side = y < spring ? (X - a + y * LEAN) * 0.996 : ell(X, y - spring, 0, s, top - spring, 1e3),
            lean = Math.min(y, spring) * LEAN,
            ends = Math.max(z - z1 + lean, z0 + lean - z);
        return smax(side, ends, 0.25);
    };

/**
 * Turns a distance into clay walls and vaults. Everything above `spring` gets the rows of brick, a shade paler where the
 * sun has dried it. `spring(x)` is the height where the vault at x begins.
 */
function clay(f, size, high, spring, rnd) {
    const k = own(),
        // Hand-laid clay is never flat
        rough = (x, y, z) =>
            f(x, y, z) + (noise(x * 1.1 + 4, y * 1.1, z * 1.1) - 0.5) * 0.045 + (noise(x * 3.3, y * 3.3 + 8, z * 3.3) - 0.5) * 0.012,
        g = sculpt(rough, [-size[0], -1.4, -size[1]], [size[0], high + 0.3, size[1]], 0.085).toNonIndexed(),
        p = g.attributes.position,
        n = g.attributes.normal,
        out = [[], []];
    for (let i = 0; i < p.count; i += 3) {
        const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3,
            x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3,
            flat = Math.abs(n.getZ(i)) > 0.75;
        out[y > spring(x) && !flat ? 1 : 0].push(i, i + 1, i + 2);
    }
    const shift = rnd() * 5;
    return group(
        ...out.map((list, q) => {
            const o = new THREE.BufferGeometry(),
                P = [],
                N = [],
                U = [],
                C = [];
            for (const i of list) {
                const x = p.getX(i),
                    y = p.getY(i),
                    z = p.getZ(i),
                    ny = n.getY(i);
                P.push(x, y, z);
                N.push(n.getX(i), ny, n.getZ(i));
                // Rows lean against the back wall, so they climb as they come forward
                if (q) U.push(x + (y - spring(x)) + shift, z + (y - spring(x)) * 0.32);
                else U.push(Math.abs(n.getX(i)) > 0.7 ? z + shift : x + shift, y);
                const t = 0.95 + Math.max(0, ny) * 0.32 + (y > spring(x) ? 0.05 : 0);
                C.push(t, t * 1.01, t * 1.02);
            }
            o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
            o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
            o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
            o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
            return mesh(o, q ? k.vault : k.clay);
        }),
    );
}

// Paint --------------------------------------------------------------------------
let brush;
/** Worn hand painting, drawn once: rows of bands on one picture. Each band is [v0, v1] of it. */
function paint() {
    if (brush) return brush;
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const x = c.getContext('2d'),
        r = dice(12),
        ink = [blend(COLOR.fog, MUD, 0.38), blend(blend(COLOR.river, MUD, 0.18), COLOR.soot, 0.3), COLOR.soot],
        shake = (v) => v + (r() - 0.5) * 7,
        shape = (color, pts) => {
            x.fillStyle = color;
            x.beginPath();
            pts.forEach(([a, b], i) => (i ? x.lineTo(shake(a), shake(b)) : x.moveTo(shake(a), shake(b))));
            x.fill();
        },
        // y0..y1 in picture rows, one pattern every `s` across. 512 across is one meter
        band = (y0, y1, s, draw) => {
            for (let a = 0; a < 2048; a += s) draw(a, y0, s, y1 - y0);
        };
    // Wide band, 0.5 m: a line, triangles that stand on each other, a line
    x.fillStyle = ink[0];
    x.fillRect(0, 6, 2048, 244);
    band(6, 250, 128, (a, y, s, h) => {
        shape(ink[1], [[a + 4, y + h - 40], [a + s / 2, y + 44], [a + s - 4, y + h - 40]]);
        shape(ink[0], [[a + s * 0.3, y + h - 52], [a + s / 2, y + 104], [a + s * 0.7, y + h - 52]]);
        shape(ink[2], [[a + s * 0.42, y + h - 56], [a + s / 2, y + 150], [a + s * 0.58, y + h - 56]]);
        shape(ink[2], [[a - s * 0.2, y + 38], [a + s * 0.2, y + 38], [a, y + 92]]);
    });
    shape(ink[2], [[0, 8], [2048, 8], [2048, 26], [0, 26]]);
    shape(ink[1], [[0, 222], [2048, 222], [2048, 246], [0, 246]]);
    // Narrow band, 0.25 m: a zigzag
    x.fillStyle = ink[0];
    x.fillRect(0, 262, 2048, 116);
    band(262, 378, 96, (a, y, s, h) => {
        shape(ink[2], [[a, y + h * 0.78], [a + s / 2, y + h * 0.2], [a + s, y + h * 0.78], [a + s, y + h * 0.98], [a + s / 2, y + h * 0.42], [a, y + h * 0.98]]);
    });
    // Frame around a door, 0.3 m: steps
    x.fillStyle = ink[1];
    x.fillRect(0, 390, 2048, 154);
    band(390, 544, 154, (a, y, s, h) => {
        shape(ink[0], [[a + 10, y + h - 14], [a + 10, y + h * 0.62], [a + s * 0.3, y + h * 0.62], [a + s * 0.3, y + h * 0.36], [a + s * 0.62, y + h * 0.36], [a + s * 0.62, y + 14], [a + s - 12, y + 14], [a + s - 12, y + h - 14]]);
        shape(ink[2], [[a + s * 0.66, y + h - 26], [a + s * 0.66, y + h * 0.5], [a + s * 0.85, y + h * 0.5], [a + s * 0.85, y + h - 26]]);
    });
    // Time has rubbed holes in it
    const d = x.getImageData(0, 0, 2048, 1024);
    for (let j = 0; j < 1024; j++)
        for (let i = 0; i < 2048; i++) {
            const q = (j * 2048 + i) * 4 + 3,
                a = noise(i * 0.012, j * 0.012, 3) * 0.55 + noise(i * 0.05, j * 0.05, 7) * 0.3 + noise(i * 0.22, j * 0.22, 1) * 0.15;
            d.data[q] *= Math.min(1, Math.max(0, (a - 0.3) * 9));
        }
    x.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
    brush = new THREE.MeshStandardMaterial({
        map: t,
        roughness: 0.95,
        alphaTest: 0.5,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });
    return brush;
}
const BAND = { wide: [1 - 250 / 1024, 1 - 6 / 1024], narrow: [1 - 378 / 1024, 1 - 262 / 1024], frame: [1 - 544 / 1024, 1 - 390 / 1024] };

/** Paints on the clay itself: every corner of the picture is moved inward until it meets the wall. */
function painted(f, at, from, nu, nv, band, long) {
    const [v0, v1] = BAND[band],
        o = sheet(
            (u, v) => {
                const p = at(u, v);
                for (let i = 0; i < 24; i++) {
                    const d = f(...p) - 0.03;
                    p[0] -= from[0] * d;
                    p[2] -= from[1] * d;
                }
                return p;
            },
            nu,
            nv,
            paint(),
            { lay: (u, v) => [(u * long) / 4, v0 + (v1 - v0) * v] },
        );
    return o;
}

/** A door 1 m wide and 2 m high, set 0.4 m deep, under a flat beam. z is the face of the wall at its foot. */
function door(f, x, z, rnd) {
    const k = own(),
        g = group();
    for (let q = 0; q < 5; q++)
        g.add(board(0.19, 2, 0.06, k.beam, x - 0.4 + q * 0.2, 1, z - 0.4, 0.75 + rnd() * 0.4));
    for (const y of [0.35, 1.6]) g.add(board(0.92, 0.12, 0.04, k.beam, x, y, z - 0.35, 0.8));
    g.add(
        mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12), stuff.iron(), x + 0.3, 1.05, z - 0.34, 1.2),
        block(1.5, 0.2, 0.62, k.beam, x, 2.1, z - 0.42, { tone: 0.95 }),
        block(1.24, 0.12, 0.75, stuff.stone(), x, 0.02, z - 0.1, { r: 0.05, steps: 2, tone: 1.1 }),
        // The frame: two uprights and a band above
        painted(f, (u, v) => [x - 0.52 - v * 0.3, u * 2.22 + 0.04, z + 0.3], [0, 1], 12, 2, 'frame', 2.2),
        painted(f, (u, v) => [x + 0.52 + v * 0.3, 2.26 - u * 2.22, z + 0.3], [0, 1], 12, 2, 'frame', 2.2),
    );
    return g;
}

/** A group of triangular holes, 0.2 m each, high in a wall that looks along +z. */
function holes(f, x, y, rows, zFrom) {
    const g = group(),
        k = own();
    for (let r = 0; r < rows; r++)
        for (let q = 0; q < rows - r; q++) {
            const px = x + (q - (rows - r - 1) / 2) * 0.29,
                py = y + r * 0.27;
            let z = zFrom;
            for (let i = 0; i < 24; i++) z -= f(px, py + 0.08, z);
            const s = 0.115,
                tri = [
                    [-s, 0],
                    [s, 0],
                    [0, s * 1.75],
                ],
                t = new THREE.Shape(tri.map((p) => new THREE.Vector2(...p))),
                o = group(mesh(new THREE.ShapeGeometry(t).toNonIndexed(), glow.window, 0, 0, 0.034));
            // A rim of clay around each hole
            for (let i = 0; i < 3; i++) {
                const a = tri[i],
                    b = tri[(i + 1) % 3];
                o.add(pole([a[0], a[1], 0.03], [b[0], b[1], 0.03], 0.026, 0.026, k.clay, { sides: 6, tone: 0.95 }));
            }
            o.rotation.x = -Math.atan(LEAN);
            g.add(place(o, px, py, z));
            o.rotation.x = -Math.atan(LEAN);
        }
    return g;
}
const vents = (list, y) =>
    group(
        ...list.map(([x, z, h = 0.6], q) =>
            turned(
                [
                    [0.13, -0.3],
                    [0.12, 0],
                    [0.1, h * 0.8],
                    [0.13, h],
                    [0.09, h],
                    [0.07, h * 0.7],
                ],
                stuff.jar(),
                x,
                typeof y === 'function' ? y(x, z) : y,
                z,
                12,
                0.85 + (q % 3) * 0.1,
            ),
        ),
    );
/** Glazed bowls set into the clay. */
const bowls = (f, list, zFrom) =>
    group(
        ...list.map(([x, y, r = 0.13]) => {
            let z = zFrom;
            for (let i = 0; i < 24; i++) z -= f(x, y, z);
            const o = group(
                mesh(new THREE.SphereGeometry(r, 16, 8, 0, 6.29, Math.PI * 0.62, Math.PI * 0.38).scale(1, 0.5, 1), own().glaze, 0, 0.06, 0),
                mesh(new THREE.TorusGeometry(r * 0.94, 0.02, 6, 18).rotateX(Math.PI / 2), own().glaze, 0, 0.03, 0, 1.15),
                mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.01, 10), own().glaze, 0, -0.005 + 0.012, 0, [0.15, 0.36, 0.4]),
            );
            o.children[0].material.side = THREE.DoubleSide;
            o.rotation.x = Math.PI / 2 - Math.atan(LEAN);
            return place(group(o), x, y, z + 0.01);
        }),
    );

// Outdoor details ----------------------------------------------------------------
function waterStand(rnd) {
    const k = own(),
        g = group(),
        w = 1.7,
        d = 0.75;
    for (const x of [-1, 1])
        for (const z of [-1, 1]) g.add(pole([(x * w) / 2, -0.4, (z * d) / 2], [(x * w) / 2, 1.75 - z * 0.12, (z * d) / 2], 0.05, 0.045, stuff.timber(), { tone: 1.6, bend: 0.03 }));
    g.add(
        sheet((u, v) => [(u - 0.5) * (w + 0.45), 1.8 + v * 0.22 - 0.05 + Math.sin(u * 3.14) * -0.07 + Math.sin(u * 20) * 0.012, (0.5 - v) * (d + 0.5)], 14, 5, k.mat, { thick: 0.05 }),
        block(w - 0.1, 0.12, d - 0.05, stuff.stone(), 0, 0.2, 0, { r: 0.03, tone: 1.1 }),
    );
    for (let q = 0; q < 3; q++) g.add(place(jar(0.82 + rnd() * 0.08, 0.6, stuff.jar(), 0.8 + rnd() * 0.45), (q - 1) * 0.52, 0.24, 0));
    return g;
}
function awning(w, d, rnd) {
    const k = own(),
        g = group();
    for (const x of [-1, 1])
        for (const z of [-1, 1]) g.add(pole([(x * w) / 2, -0.4, (z * d) / 2], [(x * w) / 2 + (rnd() - 0.5) * 0.06, 2.05, (z * d) / 2], 0.055, 0.045, stuff.timber(), { tone: 1.6, bend: 0.03 }));
    for (const z of [-1, 1]) g.add(pole([-w / 2 - 0.15, 2.05, (z * d) / 2], [w / 2 + 0.15, 2.07, (z * d) / 2], 0.04, 0.035, stuff.timber(), { tone: 1.6 }));
    g.add(
        sheet(
            (u, v) => [(u - 0.5) * (w + 0.5), 2.14 - Math.sin(v * 3.14) * 0.12 - Math.sin(u * 6.28) * 0.02 - (v < 0.1 || v > 0.9 ? 0.1 : 0) + Math.sin(u * 26 + v * 9) * 0.01, (0.5 - v) * (d + 0.45)],
            20,
            10,
            k.mat,
            { thick: 0.035 },
        ),
    );
    return g;
}
function trays(rnd) {
    const g = group();
    [
        [0, 0],
        [0.68, 0.1],
        [0.3, 0.6],
    ].forEach(([x, z]) => {
        const t = group(
            turned(
                [
                    [0, 0.02],
                    [0.29, 0],
                    [0.34, 0.06],
                    [0.32, 0.07],
                    [0.28, 0.03],
                    [0, 0.04],
                ],
                stuff.straw(),
            ),
        );
        for (let i = 0; i < 40; i++) {
            const a = i * 2.4,
                r = Math.sqrt(i / 40) * 0.26,
                k = 0.5 + rnd() * 0.5;
            t.add(place(mesh(new THREE.CapsuleGeometry(0.014, 0.024, 2, 5).rotateZ(Math.PI / 2), stuff.jar(), 0, 0, 0, [k * 0.9, k * 0.7, k * 0.55]), Math.cos(a) * r, 0.055, Math.sin(a) * r, rnd() * 6));
        }
        g.add(place(t, x, 0, z));
    });
    return g;
}

// Buildings --------------------------------------------------------------------------
export function headquarters(seed = 1) {
    const r = dice(seed),
        mid = { x: 0, w: 3, top: 6.4, spring: 3.7, z0: -2.5, z1: 2.3 },
        side = (s) => ({ x: s * 2.65, w: 2.3, top: 4.6, spring: 2.7, z0: -2.5, z1: 2.05 }),
        A = vault(mid),
        B = vault(side(-1)),
        C = vault(side(1)),
        body = (x, y, z) => {
            let d = Math.min(A(x, y, z), smin(B(x, y, z), C(x, y, z), 0.02));
            // The gate: a tall front with leaning sides and a rounded molding on top
            const lean = y * LEAN,
                gate = smax(smax(Math.abs(x) - 1.72 + lean, Math.abs(z - 2.12 + lean * 0.7) - 0.38, 0.2), y - 5.3, 0.1);
            d = smin(d, gate, 0.06);
            d = smin(d, caps(x, y, z, [-1.12, 5.33, 1.8], [1.12, 5.33, 1.8], 0.17, 0.17), 0.08);
            // A small ledge under the molding
            d = smin(d, rbox(x, y - 4.98, z - 1.84, 1.3, 0.05, 0.36, 0.04), 0.05);
            return d;
        },
        f = (x, y, z) => smax(body(x, y, z), -rbox(x, y - 0.9, z - 2.5, 0.5, 1.1, 0.42, 0.04), 0.04),
        parts = group(clay(f, [4.1, 2.9], 6.4, (x) => (Math.abs(x) < 1.42 ? 3.7 : 2.7), r));
    parts.add(
        door(f, 0, 2.5, r),
        painted(f, (u, v) => [-1.42 + u * 2.84, 2.34 + v * 0.5, 3], [0, 1], 24, 4, 'wide', 2.84),
        ...[-1, 1].map((s) => painted(f, (u, v) => [s * 2.72 - 0.82 + u * 1.64, 2.3 + v * 0.5, 3], [0, 1], 16, 4, 'wide', 1.64)),
        ...[-1, 1].map((s) => painted(f, (u, v) => [s * 2.7 - 0.9 + u * 1.8, 0.06 + v * 0.25, 3], [0, 1], 16, 3, 'narrow', 1.8)),
        ...[-1, 1].map((s) => painted(f, (u, v) => [s * 1.24 - 0.33 + u * 0.66, 0.06 + v * 0.25, 3], [0, 1], 6, 3, 'narrow', 0.66)),
        ...[-1, 1].map((s) => painted(f, (u, v) => [s * 4.2, 0.06 + v * 0.25, s * (-(u - 0.5) * 4)], [s, 0], 24, 3, 'narrow', 4)),
        ...[-1, 1].map((s) => painted(f, (u, v) => [s * 4.2, 2.02 + v * 0.5, s * (-(u - 0.5) * 3.7)], [s, 0], 24, 4, 'wide', 3.7)),
        bowls(
            f,
            [
                [-0.72, 3.3],
                [0, 3.42, 0.17],
                [0.72, 3.3],
                [-0.36, 3.12, 0.09],
                [0.36, 3.12, 0.09],
            ],
            3,
        ),
        holes(f, 0, 3.95, 3, 3),
        holes(f, -2.65, 3.1, 3, 3),
        holes(f, 2.65, 3.1, 3, 3),
        vents(
            [
                [0, 0.6, 0.6],
                [0, -0.5, 0.75],
                [0, -1.6, 0.55],
            ],
            6.36,
        ),
        place(waterStand(r), 4.35, 0, -0.7, Math.PI / 2),
        place(trays(r), -3.1, 0, 2.5),
    );
    return whole(parts, { sag: 0.03, banner: [1.62, 3.45, 2.75], bannerPole: true, smoke: null });
}

export function medium(seed = 2) {
    const r = dice(seed),
        A = vault({ x: -1.05, w: 2.7, top: 4.6, spring: 2.6, z0: -1.6, z1: 1.6 }),
        B = vault({ x: 1.35, w: 2.1, top: 3.4, spring: 1.9, z0: -1.6, z1: 1.4 }),
        f = (x, y, z) => smax(Math.min(A(x, y, z), B(x, y, z)), -rbox(x + 1.05, y - 0.9, z - 1.6, 0.5, 1.1, 0.42, 0.04), 0.04);
    return whole(
        group(
            clay(f, [2.7, 1.9], 4.6, (x) => (x < 0.3 ? 2.6 : 1.9), r),
            door(f, -1.05, 1.6, r),
            painted(f, (u, v) => [-1.05 - 1.02 + u * 2.04, 2.34 + v * 0.5, 2.2], [0, 1], 18, 4, 'wide', 2.04),
            painted(f, (u, v) => [1.38 - 0.86 + u * 1.72, 0.06 + v * 0.25, 2.2], [0, 1], 16, 3, 'narrow', 1.72),
            painted(f, (u, v) => [-2.8, 0.06 + v * 0.25, -1.25 + u * 2.5], [-1, 0], 18, 3, 'narrow', 2.5),
            bowls(
                f,
                [
                    [-1.45, 3.12],
                    [-1.05, 3.22, 0.15],
                    [-0.65, 3.12],
                ],
                2.2,
            ),
            holes(f, -1.05, 3.55, 2, 2.2),
            holes(f, 1.38, 2.05, 3, 2.2),
            vents(
                [
                    [-1.05, 0.5, 0.5],
                    [-1.05, -0.3, 0.6],
                    [-1.05, -1.0, 0.5],
                ],
                4.56,
            ),
            place(jar(0.75, 0.56, stuff.jar(), 1), 1.0, 0, 1.75),
            place(jar(0.68, 0.52, stuff.jar(), 0.85), 1.6, 0, 1.72),
        ),
        { sag: 0.03 },
    );
}

export function small(seed = 3) {
    const r = dice(seed),
        A = vault({ x: 0, w: 3.4, top: 3.6, spring: 1.7, z0: -1.6, z1: 1.6 }),
        // The low bench along the front
        f = (x, y, z) =>
            smin(
                smax(A(x, y, z), -rbox(x + 0.5, y - 0.9, z - 1.6, 0.5, 1.1, 0.42, 0.04), 0.04),
                rbox(x - 1.06, y - 0.05, z - 1.72, 0.6, 0.35, 0.3, 0.08),
                0.06,
            );
    return whole(
        group(
            clay(f, [2, 2.2], 3.6, () => 1.7, r),
            door(f, -0.5, 1.6, r),
            painted(f, (u, v) => [-1.32 + u * 2.64, 2.33 + v * 0.42, 2.3], [0, 1], 20, 4, 'wide', 2.64),
            painted(f, (u, v) => [-2, 0.06 + v * 0.25, -1.25 + u * 2.5], [-1, 0], 18, 3, 'narrow', 2.5),
            holes(f, 0.85, 1.35, 3, 2.3),
            vents(
                [
                    [0, 0.6, 0.45],
                    [0, -0.1, 0.55],
                    [0, -0.8, 0.45],
                ],
                3.57,
            ),
            place(jar(0.5, 0.36, stuff.jar(), 1), 1.4, 0.4, 1.72),
        ),
        { sag: 0.03 },
    );
}
export const shade = (seed = 4) => {
    const r = dice(seed);
    return whole(group(awning(2.4, 1.7, r), place(trays(r), -0.4, 0, -0.2)), { sag: 0.01 });
};
export const jarStand = (seed = 5) => whole(waterStand(dice(seed)), { sag: 0.01 });
