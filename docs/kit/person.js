// PERSON: a human body with bones, 1.8 m, facing +z, feet at y = 0. Clothes come from outside as shapes of their own (see clothes.js),
// so hems, collars and cuffs are real edges. The head, hands and bones come from the "make it realistic" guide (free to use).
import * as THREE from 'three';
import { sculpt, smin, smax, caps, ell, noise, clamp } from './sculpt.js';

const J = {
    hips: [0, 0.96, 0],
    spine: [0, 1.12, -0.005],
    chest: [0, 1.3, -0.01],
    neck: [0, 1.5, -0.015],
    head: [0, 1.6, 0.01],
};
for (const [s, k] of [
    [1, 'L'],
    [-1, 'R'],
])
    Object.assign(J, {
        ['arm' + k]: [s * 0.175, 1.44, -0.01],
        ['fore' + k]: [s * 0.245, 1.17, -0.015],
        ['hand' + k]: [s * 0.295, 0.925, 0.02],
        ['leg' + k]: [s * 0.095, 0.93, 0],
        ['shin' + k]: [s * 0.105, 0.5, 0.01],
        ['foot' + k]: [s * 0.11, 0.085, -0.02],
    });
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
for (const k of 'LR')
    Object.assign(PARENT, {
        ['arm' + k]: 'chest',
        ['fore' + k]: 'arm' + k,
        ['hand' + k]: 'fore' + k,
        ['leg' + k]: 'hips',
        ['shin' + k]: 'leg' + k,
        ['foot' + k]: 'shin' + k,
    });
const NAMES = Object.keys(J),
    TIP = {
        head: [0, 1.78, 0.01],
        handL: [0.31, 0.8, 0.03],
        handR: [-0.31, 0.8, 0.03],
        footL: [0.115, 0.03, 0.15],
        footR: [-0.115, 0.03, 0.15],
    };
const end = (b) =>
    TIP[b] ||
    J[NAMES.find((c) => PARENT[c] === b && c.slice(-1) === b.slice(-1))] ||
    J[NAMES.find((c) => PARENT[c] === b)];

/** The body as distances. `g` makes a part thicker, which is how clothes are made from it. */
export function body({ woman = false, seed = 0 } = {}) {
    const th = woman ? 0.88 : 1,
        torso = (x, y, z, g = 0) => {
            const a = Math.abs(x);
            let d = ell(x, y - 1.31, z + 0.005, 0.165 * th + g, 0.22 + g, 0.115 * th + g);
            d = smin(d, ell(x, y - 1.06, z, (woman ? 0.128 : 0.145) + g, 0.19 + g, (woman ? 0.094 : 0.105) + g), 0.08);
            if (woman) d = smin(d, ell(a - 0.062, y - 1.3, z - 0.075, 0.056 + g, 0.06 + g, 0.034 + g), 0.065);
            // Shoulders slope down from the neck
            return smin(d, caps(a, y, z, [0.03, 1.492, -0.022], [woman ? 0.148 : 0.165, 1.422, -0.014], 0.047 + g, (woman ? 0.047 : 0.056) + g), 0.05);
        },
        arm = (x, y, z, g = 0) => {
            const X = Math.abs(x);
            return smin(
                caps(X, y, z, [0.175, 1.43, -0.01], [0.245, 1.17, -0.015], 0.052 * th + g, 0.041 * th + g),
                caps(X, y, z, [0.245, 1.17, -0.015], [0.292, 0.945, 0.016], 0.041 * th + g, 0.029 + g),
                0.02,
            );
        },
        leg = (x, y, z, g = 0) => {
            const X = Math.abs(x);
            let d = smin(
                caps(X, y, z, [0.092, 0.9, 0], [0.105, 0.5, 0.008], 0.08 * th + g, 0.05 + g),
                caps(X, y, z, [0.105, 0.5, 0.008], [0.11, 0.1, -0.02], 0.047 + g, 0.034 + g),
                0.02,
            );
            // Calf
            return smin(d, ell(X - 0.107, y - 0.36, z + 0.018, 0.047 + g, 0.12 + g, 0.05 + g), 0.03);
        },
        foot = (x, y, z, g = 0) => {
            const X = Math.abs(x) - 0.11;
            let d = smin(ell(X, y - 0.045, z - 0.075, 0.043 + g, 0.045 + g, 0.112 + g), caps(X, y, z, [0, 0.07, -0.03], [0, 0.17, -0.018], 0.044 + g, 0.034 + g), 0.04);
            return smax(d, 0.018 - y, 0.004);
        },
        fold = (x, y, z, a, f) =>
            (noise(x * f + seed, y * f * 0.55, z * f) - 0.5) * a + (noise(x * f * 2.3, y * f * 1.1 + seed, z * f * 2.3) - 0.5) * a * 0.45,
        // Sharp cloth folds
        crease = (x, y, z, f = 13) => (1 - Math.abs(noise(x * f + seed, y * f * 0.6, z * f + 7) * 2 - 1)) ** 3,
        skull = (x, y, z, g = 0) => ell(x, y - 1.7, z + 0.008, 0.08 + g, 0.098 + g, 0.1 + g);
    return { th, woman, torso, arm, leg, foot, fold, crease, skull };
}

const headF = (woman) => (x, y, z) => {
    const a = Math.abs(x);
    let d = ell(x, y - 1.685, z - 0.005, 0.076, 0.098, 0.096);
    d = smin(d, ell(x, y - 1.612, z - 0.032, woman ? 0.044 : 0.052, woman ? 0.05 : 0.055, woman ? 0.053 : 0.058), 0.045);
    d = smin(d, caps(x, y, z, [0, 1.682, 0.092], [0, 1.65, woman ? 0.108 : 0.112], woman ? 0.007 : 0.009, woman ? 0.011 : 0.014), 0.018);
    d = smin(d, ell(a - 0.03, y - 1.703, z - 0.083, 0.028, 0.01, woman ? 0.012 : 0.016), 0.02);
    d = smax(d, -ell(a - 0.031, y - 1.686, z - 0.108, 0.017, 0.012, 0.016), 0.014);
    d = smin(d, ell(x, y - 1.622, z - 0.088, woman ? 0.021 : 0.024, 0.009, 0.01), 0.012);
    d = smin(d, ell(a - 0.077, y - 1.675, z + 0.005, 0.01, 0.03, 0.02), 0.01);
    return smin(d, caps(x, y, z, [0, 1.6, -0.01], [0, 1.44, -0.015], woman ? 0.045 : 0.052, woman ? 0.056 : 0.062), 0.03);
};
const handF = (x, y, z) => {
    const X = Math.abs(x);
    let d = ell(X - 0.302, y - 0.885, z - 0.024, 0.02, 0.052, 0.04);
    for (let f = 0; f < 4; f++)
        d = smin(d, caps(X, y, z, [0.304, 0.85, -0.006 + f * 0.021], [0.297 - 0.004 * f, 0.775 + Math.abs(f - 1.4) * 0.009, 0.004 + f * 0.019], 0.0105, 0.0075), 0.008);
    d = smin(d, caps(X, y, z, [0.296, 0.895, 0.056], [0.284, 0.835, 0.08], 0.012, 0.009), 0.012);
    return smin(d, caps(X, y, z, [0.262, 1.06, -0.005], [0.296, 0.925, 0.02], 0.036, 0.025), 0.02);
};

/**
 * Builds one person. mats = { skin, hair }. `wear` is a list of { f, lo, hi, cell, mat, skirt, tone }: f is the distance of a
 * garment, lo and hi the box around it, `skirt` lets it hang between the legs, `tone(x, y, z)` its own brightness.
 * bare = { arms, legs, feet }: which skin to make. detail: 1 close, 2 far away.
 */
export function person(mats, wear, { bare = {}, detail = 1, brows = [0.4, 0.32, 0.28], ...o } = {}) {
    const b = body(o),
        bones = {},
        list = NAMES.map((n) => {
            const q = (bones[n] = new THREE.Bone());
            q.name = n;
            return q;
        });
    for (const n of NAMES) {
        const p = PARENT[n],
            a = J[n],
            q = p ? J[p] : [0, 0, 0];
        bones[n].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]);
        if (p) bones[p].add(bones[n]);
    }
    const root = new THREE.Group();
    root.add(bones.hips);
    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(list),
        id = (n) => NAMES.indexOf(n);
    const limbs = NAMES.map((n, k) => ({
        k,
        a: J[n],
        e: end(n),
        side: { L: 1, R: -1 }[n.slice(-1)] || 0,
        upper: /fore|hand/.test(n),
        thick: /hips|spine|chest/.test(n) ? 0.07 : /leg/.test(n) ? 0.03 : 0,
    }));
    // The four nearest bones, the nearest by far the strongest
    const near = (x, y, z) => {
        // Cloth at the waist hangs from the body, also when an arm is close to it
        const w = [],
            waist = y < 1.3 && (y < 0.76 || b.torso(x, y, z) < b.arm(x, y, z) + 0.01);
        for (const { k, a, e, side, thick, upper } of limbs)
            w.push([k, side * x < -0.01 || (waist && upper) ? 0 : Math.max(0.004, caps(x, y, z, a, e, 0, 0) - thick) ** -5]);
        w.sort((p, q) => q[1] - p[1]).length = 4;
        const s = w[0][1] + w[1][1] + w[2][1] + w[3][1];
        for (const q of w) q[1] /= s;
        return w;
    };
    // A skirt follows both legs, each the more on its own side
    const hang = (x, y, z) => {
        const t = clamp((0.95 - y) / 0.35),
            L = clamp((x + 0.12) / 0.24),
            l = t * 0.8;
        if (!t) return near(x, y, z);
        const up = near(x * 0.6, 0.97, z);
        return [
            [id('legL'), l * L],
            [id('legR'), l * (1 - L)],
            [up[0][0], (1 - l) * (up[0][1] / (up[0][1] + up[1][1]))],
            [up[1][0], (1 - l) * (up[1][1] / (up[0][1] + up[1][1]))],
        ];
    };
    const add = ({ f, lo, hi, cell = 0.0125, mat, skirt, tone }) => {
        const g = sculpt(f, lo, hi, cell * detail),
            p = g.attributes.position,
            si = [],
            sw = [],
            uv = [],
            c = [];
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i),
                y = p.getY(i),
                z = p.getZ(i),
                // Above 0.9 m the cuffs begin at 0.21
                w = skirt && Math.abs(x) < (y > 0.9 ? 0.21 : 0.27) ? hang(x, y, z) : near(x, y, z),
                t = tone ? tone(x, y, z) : 1;
            for (const [k, v] of w) {
                si.push(k);
                sw.push(v);
            }
            uv.push(Math.atan2(x - Math.sign(x) * (Math.abs(x) > 0.21 ? 0.27 : 0), z) * 0.16, y);
            c.push(...(Array.isArray(t) ? t : [t, t, t]));
        }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        const m = new THREE.SkinnedMesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        m.bind(skeleton, new THREE.Matrix4());
        root.add(m);
        return m;
    };
    add({
        f: headF(b.woman),
        lo: [-0.12, 1.42, -0.13],
        hi: [0.12, 1.82, 0.16],
        cell: 0.0075,
        mat: mats.skin,
        tone: (x, y, z) => {
            const a = Math.abs(x);
            if (z > 0.06 && a > 0.012 && a < 0.052 && Math.abs(y - 1.711 + (a - 0.03) ** 2 * 6) < 0.006) return brows;
            if (z > 0.085 && a < 0.025 && Math.abs(y - 1.622) < 0.008) return [0.86, 0.62, 0.6];
            if (z > 0.06 && Math.abs(a - 0.032) < 0.02 && Math.abs(y - 1.687) < 0.013) return 0.8;
            return 1 + (noise(x * 40, y * 40, z * 40) - 0.5) * 0.08;
        },
    });
    for (const s of [1, -1])
        add({
            f: (x, y, z) => handF(x, y, z),
            lo: s > 0 ? [0.21, 0.74, -0.07] : [-0.36, 0.74, -0.07],
            hi: s > 0 ? [0.36, 1.08, 0.12] : [-0.21, 1.08, 0.12],
            cell: 0.0075,
            mat: mats.skin,
        });
    if (bare.arms) for (const s of [1, -1]) add({ f: (x, y, z) => b.arm(x, y, z), lo: [s > 0 ? 0.1 : -0.36, 0.9, -0.09], hi: [s > 0 ? 0.36 : -0.1, 1.5, 0.09], cell: 0.012, mat: mats.skin });
    if (bare.legs) add({ f: (x, y, z) => b.leg(x, y, z), lo: [-0.2, 0.05, -0.12], hi: [0.2, 0.98, 0.12], cell: 0.012, mat: mats.skin });
    if (bare.feet) add({ f: (x, y, z) => b.foot(x, y, z), lo: [-0.19, -0.02, -0.12], hi: [0.19, 0.22, 0.22], cell: 0.01, mat: mats.skin });
    // Eyes
    for (const s of [1, -1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 12, 10).scale(1, 0.72, 1), EYE);
        e.position.set(s * 0.031, 1.6865 - J.head[1], 0.0795 - J.head[2]);
        bones.head.add(e);
        const i = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 8), IRIS);
        i.position.set(s * 0.0305, 1.6865 - J.head[1], 0.0855 - J.head[2]);
        bones.head.add(i);
    }
    for (const w of wear.filter(Boolean)) {
        if (!w.mesh) add(w);
        else {
            // A stiff thing, such as a hat: rides on one bone
            const at = J[w.on || 'head'];
            w.mesh.position.x -= at[0];
            w.mesh.position.y -= at[1];
            w.mesh.position.z -= at[2];
            w.mesh.castShadow = w.mesh.receiveShadow = true;
            bones[w.on || 'head'].add(w.mesh);
        }
    }
    return { root, bones };
}
const EYE = new THREE.MeshStandardMaterial({ color: '#8a8078', roughness: 0.25 }),
    IRIS = new THREE.MeshStandardMaterial({ color: '#1a100a', roughness: 0.15 });

const V = new THREE.Vector3(),
    G = new THREE.Vector3();
/** Bends one arm until the hand is at `goal` (meters, in the person's own space). k is 'L' or 'R'. */
export function reach(root, b, k, goal) {
    const c = [0.35, 0, (k === 'L' ? 1 : -1) * 0.28, -0.9, 0],
        far = () => {
            b['arm' + k].rotation.set(c[0], c[1], c[2]);
            b['fore' + k].rotation.set(c[3], 0, c[4]);
            b.hips.updateMatrixWorld(true);
            return root.worldToLocal(b['hand' + k].getWorldPosition(V)).distanceTo(G.set(...goal));
        };
    root.updateMatrixWorld(true);
    let best = far();
    for (let s = 0.2; s > 0.004; s *= 0.7)
        for (let i = 0; i < 5; i++)
            for (const d of [s, -s]) {
                c[i] += d;
                // Elbows do not bend backward
                const e = c[3] > 0 ? 9 : far();
                if (e < best - 1e-5) best = e;
                else c[i] -= d;
            }
    far();
    return c;
}
/** A relaxed stance: weight on one leg, shoulder down, the other knee loose (`knee` = how much). side = 1 or -1, time in seconds. */
export function stand(b, side = 1, time = 0, look = [0, 0], knee = 1) {
    const s = Math.sin,
        br = s(time * 1.6),
        sw = s(time * 0.43) * 0.5 + s(time * 0.27 + 1) * 0.5,
        S = side,
        on = S > 0 ? 'L' : 'R',
        off = S > 0 ? 'R' : 'L';
    b.hips.position.set(S * (0.03 + sw * 0.005), J.hips[1] - 0.01, 0);
    b.hips.rotation.set(0, S * 0.05, S * 0.05 + sw * 0.006);
    b.spine.rotation.set(0.02, -S * 0.03, -S * 0.05);
    b.chest.rotation.set(-0.03 + br * 0.008, -S * 0.04, -S * 0.03 - sw * 0.008);
    b.neck.rotation.set(0.05, look[0] * 0.4, S * 0.02);
    b.head.rotation.set(look[1] + 0.02 + sw * 0.01, look[0] * 0.6 + sw * 0.03, S * 0.02);
    b['leg' + on].rotation.set(0.01, 0, -S * 0.08);
    b['shin' + on].rotation.set(0.02, 0, 0);
    b['foot' + on].rotation.set(-0.03, S * 0.16, S * 0.03);
    b['leg' + off].rotation.set(-0.16 * knee, -S * 0.12, -S * 0.08);
    b['shin' + off].rotation.set(0.24 * knee, 0, 0);
    b['foot' + off].rotation.set(-0.08 * knee, -S * 0.15, S * 0.03);
}
/** One step of a walk. t runs 2π per two steps, stride is the swing of a leg in radians. */
export function stride(b, t, swing = 0.45) {
    for (const [k, p] of [
        ['L', 0],
        ['R', Math.PI],
    ]) {
        b['leg' + k].rotation.x = -Math.sin(t + p) * swing;
        b['shin' + k].rotation.x = Math.max(0, Math.sin(t + p + 0.9)) * swing * 1.75;
        b['foot' + k].rotation.x = Math.max(0, -Math.sin(t + p)) * swing * 0.3;
    }
    b.hips.position.y = J.hips[1] - Math.abs(Math.sin(t)) * swing * 0.045;
    b.spine.rotation.x = 0.05;
    b.chest.rotation.y = Math.sin(t) * swing * 0.18;
}
