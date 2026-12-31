// CLOTHES: what the settlers of each people wear, and how they wear their hair. The bodies are the same for all.
// The wearer's left side is +x. Colors are the palette names of docs/art-direction.md.
import * as THREE from 'three';
import { COLOR, blend, dull, scan, stuff } from './parts.js';
import { body, person } from './person.js';
import { caps, clamp, ell, len, mix, noise, smax, smin } from './sculpt.js';

// Cloth, leather, skin and hair ------------------------------------------------
const made = new Map();
const keep = (key, make) =>
    made.get(key) || made.set(key, make()).get(key);
// In full sun a palette color comes out lighter and stronger than its hex, so cloth is dyed darker and duller
const cloth = (color) =>
    keep('cloth' + color, () => scan('rough_linen', 0.3, { dye: dull(blend(color, '#000', 0.4), 0.3), amount: 1, bump: 1.5, vary: 0.4 }));
const plain = (color, roughness) =>
    keep(color + roughness, () => new THREE.MeshStandardMaterial({ color, roughness, vertexColors: true }));
const leather = () => plain('#4a382e', 0.55),
    straw = () => stuff.straw();

// Garments -----------------------------------------------------------------------
const BOX = { lo: [-0.42, 0, -0.24], hi: [0.42, 1.6, 0.24] };
const TAU = Math.PI * 2;
const segment = (x, y, a, b) => {
    const dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
    return len(x - a[0] - dx * t, y - a[1] - dy * t);
};

/**
 * A tunic or dress. `hem` is the height of its lower edge, `sleeve` that of the cuffs with hanging arms, `loose` the room
 * around the body, `flare` how much the skirt widens, `belt` the height where it is tied.
 */
function robe(b, { hem, sleeve = 0.955, loose = 0.014, cuff = 0.006, flare = 0.06, belt = 1, pleat = 0.011, top = 2, seed = 0 }) {
    const smooth = (x, y, z, g = 0) => {
        let d = b.torso(x, y, z, loose + g);
        const t = clamp((1.03 - y) / (1.03 - Math.min(hem, 0.6))),
            deep = clamp((1.03 - y) / 0.95),
            A = mix((b.woman ? 0.142 : 0.15) + loose, 0.178 + flare * 0.7, t ** 0.8) + deep * 0.012 + g,
            B = mix((b.woman ? 0.108 : 0.112) + loose, 0.13 + flare * 0.75, t ** 0.8) + deep * 0.012 + g,
            k = len(x / A, z / B);
        let s = ((k - 1) * k) / Math.max(1e-4, len(x / A / A, z / B / B));
        s = smax(s, y - 1.05, 0.05);
        d = smin(d, s, 0.06);
        const pull = (1 - Math.abs(y - belt) / 0.05) * (belt ? 0.012 : 0);
        return d + Math.max(0, pull);
    };
    const f = (x, y, z) => {
        let d = smooth(x, y, z);
        const t = clamp((belt - y) / 0.3),
            a = Math.atan2(z / 0.14, x / 0.17),
            // Pleats that fall from the belt, no two alike
            w = noise(Math.cos(a) * 2.6 + seed, y * 0.8, Math.sin(a) * 2.6 + seed);
        d -= pleat * t * Math.sin(a * 11 + w * 9) * (0.5 + w) + pleat * 0.5 * t * Math.sin(a * 23 + w * 14);
        // Cloth blouses a little over the belt
        d -= 0.012 * Math.max(0, 1 - Math.abs(y - belt - 0.07) / 0.06) * (belt ? 1 : 0);
        const wide = cuff * clamp((1.4 - y) / 0.25);
        let s = b.arm(x, y, z, loose + wide);
        s = smax(s, sleeve + 0.006 * noise(x * 30, 1, z * 30) - y, 0.006);
        d = smin(d, s, 0.024);
        // Below the elbow a sleeve is free from the body. person.js draws the same line between body and arm
        if (y < 1.24) d = Math.max(d, (0.016 - Math.abs(b.torso(x, y, z) - b.arm(x, y, z) - 0.01)) * clamp((1.24 - y) / 0.03));
        const c = b.crease(x, y, z),
            elbow = clamp(1 - Math.abs(y - 1.18) / 0.12) * clamp((Math.abs(x) - 0.17) / 0.05);
        // Long pulls from the shoulders to the belt
        d -= 0.007 * clamp((1.42 - y) / 0.15) * clamp((y - belt) / 0.1) * Math.sin(a * 9 + y * 14 * clamp(x * 7, -1, 1) + noise(x * 6, y * 5, z * 6 + seed) * 9);
        d += b.fold(x, y, z, 0.012, 14) - c * (0.007 + 0.008 * elbow);
        d = smax(d, y - top, 0.006);
        return smax(d, hem + 0.012 * noise(x * 14 + seed, 0, z * 14) - y, 0.006);
    };
    return { f, smooth, hem, tone: (x, y, z) => 1.06 - b.crease(x, y, z) * 0.42 - clamp(1 - Math.abs(y - belt) / 0.03) * 0.15 };
}
const garment = (r, color, o = {}) => ({ f: r.f, ...BOX, lo: [-0.42, r.hem - 0.03, -0.26], hi: [0.42, 1.6, 0.26], mat: cloth(color), skirt: true, tone: r.tone, ...o });

/** A belt or sash tied around a robe. */
const belt = (r, y, half, mat, thick = 0.014, wave = 0) => ({
    f: (x, Y, z) => smax(Math.abs(r.smooth(x, Y, z) - 0.002 - (Math.abs(Y - y) < half ? wave * Math.sin(Y * 260 + x * 9) : 0)) - thick, Math.abs(Y - y + x * 0.04) - half, 0.006),
    lo: [-0.26, y - half - 0.05, -0.22],
    hi: [0.26, y + half + 0.05, 0.22],
    cell: 0.009,
    mat,
    skirt: true,
});
/** The loose end of a sash, hanging in front. */
const tail = (r, x0, y0, y1, half, mat) => ({
    f: (x, y, z) => smax(smax(r.f(x, y, z) - 0.016 - 0.004 * Math.sin(x * 120), Math.abs(x - x0 - (y0 - y) * 0.06) - half, 0.005), Math.max(y - y0, y1 - y, 0.02 - z), 0.005),
    lo: [x0 - 0.12, y1 - 0.03, 0],
    hi: [x0 + 0.12, y0 + 0.03, 0.26],
    cell: 0.009,
    mat,
    skirt: true,
});
/** A shawl over both shoulders. `low` is how far it hangs at the back, `open` the width of its opening in front. */
function shawl(b, color, { low = 1.18, front = 1.24, open = 0.03, g = 0.03, seed = 3 } = {}) {
    const f = (x, y, z) => {
        const a = Math.abs(x);
        let d = smin(b.torso(x, y, z, g), b.arm(x, y, z, g + 0.004), 0.06);
        d += b.fold(x + seed, y, z, 0.012, 11) - Math.cos(y * 19 + a * 13 + noise(x * 6, y * 6, z * 6 + seed) * 4) ** 2 * 0.012;
        const edge = mix(low, front, clamp((z + 0.08) / 0.18)) + a * 0.12 + noise(x * 16, 2, z * 16) * 0.012;
        d = smax(d, edge - y, 0.012);
        d = smax(d, y - 1.55 + (z > 0 ? 0.03 : 0), 0.01);
        // Open at the neck, crossing on the breast
        if (z > 0) d = smax(d, open + (y - front) * 0.16 - a, 0.008);
        return smax(d, 0.066 - len(x, z + 0.012), 0.008);
    };
    return { f, lo: [-0.34, low - 0.06, -0.24], hi: [0.34, 1.6, 0.24], cell: 0.011, mat: cloth(color), tone: (x, y, z) => 1.05 - b.crease(x, y, z) * 0.25 };
}
/** Trousers down to `hem`. `wide` adds room, `wrap` winds strips of cloth around the lower leg. */
function trousers(b, color, { hem = 0.12, wide = 0.012, gather = false, wrap = 0, top = 0.8, seed = 0 } = {}) {
    const f = (x, y, z) => {
        const loose = wide * clamp((y - hem) / 0.1 + (gather ? 0.15 : 1));
        let d = b.leg(x, y, z, 0.01 + (wrap && y < wrap ? 0.004 : loose));
        d = smin(d, ell(x, y - 0.94, z, 0.14 * b.th + wide * 0.4, 0.12, 0.105 * b.th + wide * 0.4), 0.05);
        if (wrap && y < wrap) {
            const s = (y * 26 + Math.atan2(z, Math.abs(x) - 0.107) / TAU) % 1;
            d -= 0.0035 * s;
        } else d += b.fold(x + seed, y, z, 0.009, 15) - b.crease(x, y, z, 14) * (0.005 + wide * 0.35);
        // The rest is under the tunic
        return smax(smax(d, hem - y, 0.006), y - top, 0.006);
    };
    return { f, lo: [-0.26, hem - 0.03, -0.18], hi: [0.26, 1.08, 0.18], cell: wrap ? 0.0095 : 0.0125, mat: cloth(color), tone: (x, y, z) => (wrap && y < wrap ? 1.1 : 1) - b.crease(x, y, z, 14) * 0.2 };
}
const FEET = { lo: [-0.2, -0.02, -0.13], hi: [0.2, 0.24, 0.24], cell: 0.0085 };
const shoes = (b) => ({ ...FEET, f: (x, y, z) => smax(b.foot(x, y, z, 0.008) + (noise(x * 40, y * 40, z * 40) - 0.5) * 0.004, y - 0.15, 0.006), mat: leather() });
/** Sole and straps, on a bare foot. */
const sandals = (b, mat, thong = false) => ({
    ...FEET,
    cell: 0.0075,
    f: (x, y, z) => {
        const X = Math.abs(x) - 0.11,
            skin = b.foot(x, y, z),
            sole = smax(smin(ell(X, 0, z - 0.078, 0.05, 1, 0.12), len(X, z + 0.03) - 0.048, 0.035), Math.abs(y - 0.012) - 0.013, 0.004),
            shell = Math.abs(skin - 0.003) - 0.005,
            straps = thong
                ? Math.min(Math.abs(Math.abs(X) - (0.135 - z) * 0.42) - 0.007, Math.abs(y - 0.12) - 0.008)
                : Math.min(Math.abs(z - 0.11) - 0.009, Math.abs(z - 0.045 - y * 0.2) - 0.009, Math.abs(y - 0.125) - 0.009);
        return Math.min(sole, smax(smax(shell, straps, 0.003), 0.016 - y, 0.003));
    },
    mat,
});

// Hair -----------------------------------------------------------------------------
const HEAD = { lo: [-0.15, 1.5, -0.17], hi: [0.15, 1.85, 0.14], cell: 0.0075 };
const strands = (x, y, z, a = 0.012) => (noise(x * 70, y * 16, z * 70) - 0.5) * a + (noise(x * 24, y * 9, z * 24) - 0.5) * a;
/** Hair that lies on the skull. `long` lowers it at the back, `line` moves it back from the forehead. */
const hair = (b, mat, { thick = 0.01, long = 0, line = 0, extra = null } = {}) => ({
    ...HEAD,
    lo: [-0.16, 1.5 - long, -0.24],
    f: (x, y, z) => {
        let d = b.skull(x, y, z, thick) + strands(x, y, z);
        // Hairline: high over the forehead, down in front of the ears, never a straight edge
        const a = Math.abs(x);
        d = smax(d, (z - 0.052 + line) * 0.8 + (1.742 - a * 0.42 - y + (noise(x * 90, 3, z * 40) - 0.5) * 0.016) * 0.95, 0.008);
        return extra ? smin(d, extra(x, y, z) + strands(x, y, z, 0.006), 0.012) : d;
    },
    mat,
    tone: (x, y, z) => 0.7 + noise(x * 80, y * 14, z * 80) * 0.7,
});
const beard = (mat, long = 0.03) => ({
    lo: [-0.11, 1.46, -0.03],
    hi: [0.11, 1.7, 0.15],
    cell: 0.0075,
    f: (x, y, z) => {
        let d = ell(x, y - 1.605 + long * 0.4, z - 0.045, 0.063, 0.062 + long * 0.5, 0.066);
        d = smin(d, ell(Math.abs(x) - 0.068, y - 1.66, z - 0.018, 0.013, 0.05, 0.022), 0.02);
        // Room for the mouth and the cheeks
        d = smax(d, -ell(x, y - 1.626, z - 0.112, 0.023, 0.007, 0.03), 0.006);
        d = smax(d, y - 1.642 - Math.max(0, Math.abs(x) - 0.045) * 2.6, 0.008);
        return d + strands(x, y, z, 0.01);
    },
    mat,
    tone: (x, y, z) => 0.7 + noise(x * 80, y * 14, z * 80) * 0.7,
});
/** One braid along a list of points. */
const braid = (points, r) => (x, y, z) => {
    let d = 1,
        run = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
            c = points[i],
            l = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
        d = Math.min(d, caps(x, y, z, a, c, r * (1 - (i - 1) * 0.06), r * (1 - i * 0.06)));
        run += l;
    }
    return d - r * 0.28 * Math.abs(Math.sin(y * 52 + (x > 0 ? 1.5 : 0) * 0.6)) + r * 0.2;
};

// The four peoples -------------------------------------------------------------------
const SKIN = {
    roman: ['#a87a5c', '#9b6c4e', '#b38566'],
    viking: ['#bd9079', '#b28168', '#c49a84'],
    japanese: ['#b38a68', '#a67c5a', '#bb9471'],
    // Between Peat and Peat mixed halfway with Clay
    nubian: [0.42, 0.3, 0.5].map((t) => blend(COLOR.peat, COLOR.clay, t)),
};
const skin = (who, seed) => plain(SKIN[who][seed % 3], 0.62);

export const PEOPLES = {
    romans: {
        man(seed = 0, o) {
            const b = body({ seed }),
                r = robe(b, { hem: 0.54, sleeve: 1.22, cuff: 0.022, flare: 0.05, seed }),
                h = plain('#2a1e17', 0.75);
            return person(
                { skin: skin('roman', seed), hair: h },
                [garment(r, COLOR.fog), belt(r, 1, 0.032, leather()), hair(b, h, { thick: 0.007 }), sandals(b, leather())],
                { bare: { arms: 1, legs: 1, feet: 1 }, seed, ...o },
            );
        },
        woman(seed = 1, o) {
            const b = body({ woman: true, seed }),
                r = robe(b, { hem: 0.07, sleeve: 1.19, cuff: 0.024, flare: 0.045, belt: 1.09, pleat: 0.013, seed }),
                h = plain('#2b1d15', 0.7);
            return person(
                { skin: skin('roman', seed), hair: h },
                [
                    garment(r, dull(COLOR.river, 1 / 3)),
                    belt(r, 1.09, 0.013, leather(), 0.009),
                    shawl(b, COLOR.fog, { low: 1.08, front: 1.2, open: 0.02, seed }),
                    // A low knot at the neck
                    hair(b, h, { thick: 0.012, extra: (x, y, z) => ell(x, y - 1.63, z + 0.118, 0.044, 0.038, 0.036) }),
                    sandals(b, leather()),
                ],
                { bare: { arms: 1, feet: 1 }, woman: true, seed, ...o },
            );
        },
    },
    vikings: {
        man(seed = 0, o) {
            const b = body({ seed }),
                r = robe(b, { hem: 0.68, sleeve: 0.955, cuff: 0.004, flare: 0.035, seed }),
                fair = ['#6b4a2c', '#8a6a42', '#4a3423'][seed % 3],
                h = plain(fair, 0.8),
                hood = seed % 2 === 0;
            return person(
                { skin: skin('viking', seed), hair: h },
                [
                    garment(r, COLOR.slate),
                    belt(r, 1, 0.026, leather()),
                    trousers(b, blend(COLOR.peat, '#6a5a4c', 0.35), { wrap: 0.47, wide: 0.02, top: 0.72, seed }),
                    cape(b, COLOR.moss, hood, seed),
                    beard(h, 0.035),
                    !hood &&
                        hair(b, h, {
                            thick: 0.012,
                            long: 0.1,
                            extra: (x, y, z) => smin(ell(x, y - 1.63, z + 0.06, 0.082, 0.1, 0.06), braid([[0.06, 1.62, -0.09], [0.07, 1.52, -0.11], [0.06, 1.4, -0.125]], 0.018)(Math.abs(x), y, z), 0.02),
                        }),
                    shoes(b),
                ],
                { seed, brows: [0.62, 0.5, 0.4], ...o },
            );
        },
        woman(seed = 1, o) {
            const b = body({ woman: true, seed }),
                r = robe(b, { hem: 0.07, sleeve: 0.955, cuff: 0.004, flare: 0.05, belt: 0, pleat: 0.012, seed }),
                h = plain(['#8f7148', '#7a5433', '#a08458'][seed % 3], 0.75),
                // An apron in front and behind, held by straps
                apron = (x, y, z) => {
                    const a = Math.abs(x),
                        shell = r.f(x, y, z) - 0.014,
                        cut = Math.max(y - (z < 0 ? 1.2 : 1.33), 0.24 - y, a - 0.145 - clamp((1.2 - y) / 1) * 0.04),
                        strap = Math.max(Math.abs(a - 0.075 - (y - 1.33) * 0.12) - 0.012, y - 1.46, 1.3 - y, -z);
                    return smax(shell, Math.min(cut, strap), 0.005);
                };
            const wear = [
                garment(r, COLOR.moss),
                { f: apron, lo: [-0.24, 0.2, -0.24], hi: [0.24, 1.5, 0.25], cell: 0.0105, mat: cloth(COLOR.fog), skirt: true },
                shawl(b, COLOR.slate, { low: 1.12, front: 1.3, open: 0.105, g: 0.044, seed }),
                hair(b, h, {
                    thick: 0.012,
                    long: 0.52,
                    extra: (x, y, z) => smin(ell(x, y - 1.65, z + 0.07, 0.07, 0.075, 0.05), braid([[0, 1.62, -0.115], [0.005, 1.5, -0.135], [0, 1.32, -0.16], [0.012, 1.08, -0.15]], 0.029)(x, y, z), 0.02),
                }),
                shoes(b),
            ];
            for (const s of [-1, 1]) {
                const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 8).scale(1, 1, 0.45), plain('#8c7a55', 0.4));
                m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(1), 3));
                m.position.set(s * 0.076, 1.335, 0.152);
                wear.push({ mesh: m, on: 'chest' });
            }
            return person({ skin: skin('viking', seed), hair: h }, wear, { woman: true, seed, brows: [0.7, 0.56, 0.44], ...o });
        },
    },
    japanese: {
        man(seed = 0, o) {
            const b = body({ seed }),
                r = robe(b, { hem: 0.79, sleeve: 1.0, cuff: 0.034, loose: 0.018, flare: 0.07, pleat: 0.005, seed }),
                h = plain('#15110f', 0.6);
            return person(
                { skin: skin('japanese', seed), hair: h },
                [
                    garment(r, blend(COLOR.river, '#000', 0.5)),
                    ...collar(r, blend(COLOR.river, '#000', 0.72)),
                    belt(r, 1, 0.03, cloth(COLOR.fog), 0.018, 0.003),
                    trousers(b, blend(COLOR.peat, '#5c4d42', 0.4), { hem: 0.36, wide: 0.034, gather: true, top: 0.82, seed }),
                    hair(b, h, { thick: 0.01, extra: (x, y, z) => ell(x, y - 1.765, z + 0.09, 0.018, 0.022, 0.03) }),
                    sandals(b, straw(), true),
                    hat(),
                ],
                { bare: { arms: 1, legs: 1, feet: 1 }, seed, brows: [0.24, 0.2, 0.18], ...o },
            );
        },
        woman(seed = 1, o) {
            const b = body({ woman: true, seed }),
                r = robe(b, { hem: 0.8, sleeve: 1.17, cuff: 0.036, loose: 0.018, flare: 0.012, pleat: 0.005, belt: 1.05, seed }),
                skirt = robe(b, { hem: 0.08, sleeve: 9, flare: 0.012, loose: 0.01, pleat: 0.007, top: 1.02, seed: seed + 3 }),
                h = plain('#15110f', 0.6),
                wearsHat = seed % 2 === 0;
            // Only the part below the waist
            const low = { ...skirt, f: (x, y, z) => smax(skirt.f(x, y, z), Math.max(y - 1.02, Math.abs(x) - 0.24), 0.01) };
            return person(
                { skin: skin('japanese', seed), hair: h },
                [
                    garment(r, dull(COLOR.clay, 1 / 3)),
                    garment(low, blend(COLOR.slate, '#000', 0.25)),
                    ...collar(r, COLOR.fog),
                    belt(r, 1.055, 0.062, cloth(COLOR.fog), 0.018),
                    hair(b, h, { thick: 0.012, extra: (x, y, z) => ell(x, y - 1.64, z + 0.115, 0.045, 0.045, 0.035) }),
                    sandals(b, straw(), true),
                    wearsHat ? hat() : headcloth(b),
                ],
                { bare: { arms: 1, feet: 1 }, woman: true, seed, brows: [0.24, 0.2, 0.18], ...o },
            );
        },
    },
    nubians: {
        man(seed = 0, o) {
            const b = body({ seed }),
                r = robe(b, { hem: 0.4, sleeve: 1.2, cuff: 0.022, flare: 0.045, pleat: 0.009, seed }),
                h = plain('#14100e', 0.95),
                // A folded cloth over the left shoulder, front and back
                fold = (x, y, z) => {
                    const shell = b.torso(x, y, z, 0.043) - 0.004 * Math.sin(x * 150);
                    return smax(shell, Math.max(Math.abs(x - 0.098 - (1.45 - y) * 0.1) - 0.05, (z > 0 ? 1.06 : 1.14) - y), 0.006);
                };
            return person(
                { skin: skin('nubian', seed), hair: h },
                [
                    garment(r, COLOR.fog),
                    belt(r, 1, 0.062, cloth(COLOR.river), 0.015, 0.003),
                    tail(r, -0.07, 0.96, 0.64, 0.045, cloth(COLOR.river)),
                    { f: fold, lo: [0, 1.0, -0.22], hi: [0.24, 1.6, 0.22], cell: 0.0095, mat: cloth(blend(COLOR.fog, COLOR.reed, 0.35)) },
                    hair(b, h, { thick: 0.003 }),
                    band(b, COLOR.clay),
                    sandals(b, leather()),
                ],
                { bare: { arms: 1, legs: 1, feet: 1 }, seed, brows: [0.4, 0.36, 0.34], ...o },
            );
        },
        woman(seed = 1, o) {
            const b = body({ woman: true, seed }),
                r = robe(b, { hem: 0.08, sleeve: 1.24, cuff: 0.016, flare: 0.03, belt: 1.05, pleat: 0.011, seed }),
                h = plain('#15100e', 0.8);
            return person(
                { skin: skin('nubian', seed), hair: h },
                [
                    garment(r, COLOR.fog),
                    belt(r, 1.05, 0.042, cloth(COLOR.clay), 0.014, 0.002),
                    tail(r, 0.05, 1.02, 0.6, 0.04, cloth(COLOR.clay)),
                    shawl(b, blend(COLOR.fog, '#fff', 0.25), { low: 1.1, front: 1.22, open: 0.085, seed }),
                    beads(b, COLOR.river),
                    manyBraids(b, h),
                    sandals(b, leather()),
                ],
                { bare: { arms: 1, feet: 1 }, woman: true, seed, brows: [0.4, 0.36, 0.34], ...o },
            );
        },
    },
};

/** A short cape with a hood, up or lying on the back. */
function cape(b, color, hood, seed) {
    const f = (x, y, z) => {
        const a = Math.abs(x);
        let d = smin(b.torso(x, y, z, 0.034), b.arm(x, y, z, 0.036), 0.07);
        d += b.fold(x + seed, y, z, 0.012, 12) - 0.008 * Math.sin(Math.atan2(z, x) * 13 + noise(x * 5, y * 3, z * 5) * 6) * clamp((1.45 - y) / 0.2);
        d = smax(d, 1.17 + (z > 0 ? 0.05 : 0) - a * 0.1 + noise(x * 14, 0, z * 14) * 0.015 - y, 0.012);
        if (hood) {
            const h = ell(x, y - 1.67, z + 0.022, 0.118, 0.155, 0.135) - b.crease(x, y, z, 15) * 0.007,
                // The point of the hood falls back
                p = caps(x, y, z, [0, 1.76, -0.09], [0, 1.72, -0.19], 0.06, 0.02),
                shell = smax(smin(h, p, 0.04), -(h + 0.018), 0.006);
            d = smin(smax(d, 0.07 - len(x, z + 0.012), 0.01), smax(shell, z - 0.066 + (y - 1.68) * 0.12, 0.008), 0.03);
        } else d = smin(smax(d, 0.066 - len(x, z + 0.012), 0.01), smax(ell(x, y - 1.46, z + 0.1, 0.12, 0.075, 0.062), 0.066 - len(x, z + 0.012), 0.01), 0.02);
        return d;
    };
    return { f, lo: [-0.36, 1.08, -0.28], hi: [0.36, 1.88, 0.24], cell: 0.0115, mat: cloth(color), tone: (x, y, z) => 1.05 - b.crease(x, y, z) * 0.25 };
}
/** The edges of a wrapped jacket: the wearer's left side lies over the right. */
function collar(r, color) {
    const strip = (from, to, up) => ({
        f: (x, y, z) => smax(Math.abs(r.smooth(x, y, z) - 0.004 - up) - 0.007, Math.max(segment(x, y, from, to) - 0.019, 0.02 - z), 0.004),
        lo: [-0.16, 0.98, 0],
        hi: [0.16, 1.58, 0.22],
        cell: 0.0085,
        mat: cloth(color),
    });
    return [strip([0.062, 1.52], [-0.075, 1.02], 0.004), strip([-0.062, 1.52], [0.0, 1.3], 0)];
}
/** A wide cone of straw. */
function hat() {
    const g = keep('hat', () => {
        const q = new THREE.LatheGeometry(
                [
                    [0, 0.168],
                    [0.03, 0.156],
                    [0.12, 0.092],
                    [0.2, 0.038],
                    [0.262, -0.004],
                    [0.262, -0.014],
                    [0.2, 0.024],
                    [0.1, 0.09],
                    [0, 0.15],
                ].map((p) => new THREE.Vector2(...p)),
                36,
            ),
            p = q.attributes.position,
            uv = q.attributes.uv,
            c = [];
        for (let i = 0; i < p.count; i++) {
            const a = Math.atan2(p.getZ(i), p.getX(i)),
                r = Math.hypot(p.getX(i), p.getZ(i));
            uv.setXY(i, a * 0.2, r);
            p.setY(i, p.getY(i) + Math.sin(a * 2 + 1) * 0.008 * (r / 0.26) + Math.sin(a * 18) * 0.0025);
            const t = 1.15 + (Math.round(a * 5.73) % 2) * 0.12;
            c.push(t, t, t * 0.95);
        }
        q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        q.computeVertexNormals();
        return q;
    });
    const m = new THREE.Mesh(g, straw());
    m.position.set(0, 1.742, -0.004);
    m.rotation.x = 0.07;
    return { mesh: m };
}
const headcloth = (b) => ({
    lo: [-0.15, 1.52, -0.22],
    hi: [0.15, 1.86, 0.14],
    cell: 0.008,
    f: (x, y, z) => {
        let d = b.skull(x, y, z, 0.02) - b.crease(x, y, z, 17) * 0.005;
        d = smax(d, (z - 0.062) * 0.75 + (1.735 - y) * 0.9, 0.008);
        // Knot and ends at the neck
        d = smin(d, ell(x, y - 1.655, z + 0.12, 0.03, 0.022, 0.022), 0.015);
        return smin(d, caps(Math.abs(x), y, z, [0.01, 1.65, -0.125], [0.035, 1.57, -0.135], 0.012, 0.016), 0.01);
    },
    mat: cloth(COLOR.fog),
});
const band = (b, color) => ({
    lo: [-0.12, 1.68, -0.14],
    hi: [0.12, 1.8, 0.13],
    cell: 0.0065,
    f: (x, y, z) => smax(Math.abs(ell(x, y - 1.69, z + 0.002, 0.087, 0.111, 0.107)) - 0.006, Math.abs(y - 1.742 - z * 0.12) - 0.014, 0.004),
    mat: cloth(color),
});
/** A wide collar: rows of beads around the neck. */
const beads = (b, color) => ({
    lo: [-0.2, 1.3, -0.16],
    hi: [0.2, 1.58, 0.2],
    cell: 0.0065,
    f: (x, y, z) => {
        const r = len(x, (z + 0.01) * 0.95) + Math.max(0, 1.5 - y) * 0.75,
            a = Math.atan2(x, z);
        const shell = Math.abs(b.torso(x, y, z, 0.044)) - 0.005 - 0.003 * Math.abs(Math.sin(r * 190)) - 0.002 * Math.sin(a * 60);
        return smax(shell, Math.max(r - 0.178, 0.07 - len(x, z + 0.012)), 0.005);
    },
    tone: (x, y, z) => {
        const r = len(x, (z + 0.01) * 0.95) + Math.max(0, 1.5 - y) * 0.75;
        return Math.floor((r - 0.07) / 0.027) % 2 ? [1.0, 1.0, 1.0] : [1.9, 1.5, 1.35];
    },
    mat: plain(color, 0.35),
});
/** Many fine braids that fall to the shoulders. */
const manyBraids = (b, mat) => ({
    lo: [-0.15, 1.44, -0.17],
    hi: [0.15, 1.85, 0.13],
    cell: 0.007,
    f: (x, y, z) => {
        const a = Math.atan2(x, z + 0.012),
            r = 0.105 + (1.7 - y) * 0.03;
        let d = b.skull(x, y, z, 0.013);
        // Below the ears the braids hang free around the neck
        const hang = Math.max(Math.abs(len(x, (z + 0.015) * 0.92) - r + 0.013) - 0.013, 1.49 + 0.012 * Math.sin(a * 17) - y, y - 1.7);
        d = smin(d, hang, 0.015);
        d -= 0.0045 * Math.cos(a * 40) + 0.0018 * Math.sin(y * 260 + Math.round((a * 40) / TAU) * 2);
        // Parted over the forehead
        return smax(d, (z - 0.052) * 0.95 + (1.732 - y) * (y > 1.7 ? 0.95 : 0.0) + (y > 1.7 ? 0 : 0.03), 0.008);
    },
    mat,
    tone: (x, y, z) => 0.4 + 1.3 * Math.max(0, Math.cos(Math.atan2(x, z + 0.012) * 40)),
});
