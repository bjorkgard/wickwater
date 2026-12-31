// PARTS: what every building, flag and jar is put together from. One unit is one meter.
// Every shape carries uv in meters, so a photograph follows the piece it lies on, also when the building turns.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './look.js';
import { noise } from './sculpt.js';

export const COLOR = {
    slate: '#4a5d6b',
    river: '#2b6f77',
    fog: '#c9d6d3',
    moss: '#5e7444',
    reed: '#b3a45a',
    clay: '#9a5b43',
    peat: '#3a2e2a',
    soot: '#1b1614',
    wick: '#ffc34d',
    bone: '#f1efe6',
};
/** A palette color moved toward another one, or toward '#000' or '#fff'. */
export const blend = (a, b, t) =>
    '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
/** A palette color that has lost part of its strength. */
export const dull = (hex, t) => {
    const c = new THREE.Color(hex),
        l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    return '#' + c.lerp(new THREE.Color(l, l, l), t).getHexString();
};

/** The same seed always gives the same building. */
export const dice = (seed = 1) => {
    let s = (seed * 2654435761) >>> 0;
    const next = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    next();
    next();
    return next;
};

// Materials ------------------------------------------------------------------
const photos = new Map();
const photo = (slug) =>
    photos.get(slug) || photos.set(slug, surface(slug)).get(slug);

/**
 * A photographed surface. `size` is the length one copy of the photo covers, `dye` the color it takes and `amount`
 * how far it goes there (its detail stays). `flat` turns a photo whose boards lie sideways. `dirt` darkens the foot of a wall.
 */
export function scan(
    slug,
    size,
    {
        dye = '#ffffff',
        amount = 0,
        flat = false,
        bump = 1,
        dirt = 0,
        vary = 0.3,
        lines = 0,
        ...rest
    } = {},
) {
    const p = photo(slug),
        k = new THREE.Color(dye),
        m = new THREE.MeshStandardMaterial({
            map: p.map,
            normalMap: p.normalMap,
            roughnessMap: p.roughnessMap,
            aoMap: p.roughnessMap,
            normalScale: new THREE.Vector2(bump, bump),
            vertexColors: true,
            ...rest,
        });
    m.onBeforeCompile = (s) => {
        s.uniforms.uDye = { value: new THREE.Vector4(k.r, k.g, k.b, amount) };
        s.uniforms.uWear = { value: new THREE.Vector3(dirt, vary, lines) };
        s.vertexShader = s.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aLow; varying float vLow; varying vec3 vSpot; varying vec2 vLaid;',
            )
            .replace(
                '#include <uv_vertex>',
                `#include <uv_vertex>
                vLaid = uv; vLow = aLow; vSpot = (modelMatrix * vec4(position, 1.)).xyz;
                vMapUv = vNormalMapUv = vRoughnessMapUv = vAoMapUv = ${flat ? 'uv.yx' : 'uv'} / ${size.toFixed(3)};`,
            );
        s.fragmentShader = s.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform vec4 uDye; uniform vec3 uWear; varying float vLow; varying vec3 vSpot; varying vec2 vLaid;
                float hw(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
                float nw(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
                    return mix(mix(mix(hw(i), hw(i + vec3(1,0,0)), f.x), mix(hw(i + vec3(0,1,0)), hw(i + vec3(1,1,0)), f.x), f.y),
                        mix(mix(hw(i + vec3(0,0,1)), hw(i + vec3(1,0,1)), f.x), mix(hw(i + vec3(0,1,1)), hw(i + 1.), f.x), f.y), f.z); }`,
            )
            .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                { float mean = dot(textureLod(map, vec2(.5), 10.).rgb, vec3(.33)), l = dot(sampledDiffuseColor.rgb, vec3(.33)) / max(mean, .02);
                diffuseColor.rgb = mix(diffuseColor.rgb, uDye.rgb * l, uDye.a);
                float big = nw(vSpot * .9) * .6 + nw(vSpot * 3.1) * .4; diffuseColor.rgb *= 1. + (big - .5) * uWear.y * 1.6;
                float low = smoothstep(.15, .95, vLow + (nw(vSpot * 5.) - .5) * .7) * uWear.x; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .056, .042), low * .75);
                float row = abs(fract(vLaid.y / .3) - .5) * 2.; diffuseColor.rgb *= 1. - uWear.z * smoothstep(.72, .98, row + (nw(vSpot * 7.) - .5) * .2); }`,
            );
    };
    m.customProgramCacheKey = () => 'scan' + slug + size + flat;
    return m;
}

/** Glowing materials. The scene sets their strength with `setGlow`: 0 by day, 1 at night. */
export const glow = {
    window: new THREE.MeshStandardMaterial({
        color: '#0d0b09',
        roughness: 0.25,
        emissive: COLOR.wick,
        emissiveIntensity: 0,
    }),
    // Shutters closed or nobody home: never lit
    dark: new THREE.MeshStandardMaterial({ color: '#0d0b09', roughness: 0.6 }),
    paper: new THREE.MeshStandardMaterial({
        color: '#cfcab8',
        roughness: 0.9,
        emissive: '#ffc66a',
        emissiveIntensity: 0,
    }),
};
export const setGlow = (k) => {
    glow.window.emissiveIntensity = k * 2.1;
    glow.paper.emissiveIntensity = k * 0.62;
};

const made = new Map();
/** Shared stuff, made on first use so that a page which shows one people loads only that people's photos. */
const once = (name, make) => () =>
    made.get(name) || made.set(name, make()).get(name);
export const stuff = {
    iron: once('iron', () =>
        scan('rusty_metal_02', 1, {
            dye: '#38332f',
            amount: 0.9,
            metalness: 0.4,
            roughness: 1,
        }),
    ),
    timber: once('timber', () =>
        scan('bark_brown_02', 1, { dye: COLOR.peat, amount: 0.75, bump: 1.2 }),
    ),
    planks: once('planks', () =>
        scan('weathered_planks', 2, {
            dye: '#6b5848',
            amount: 0.65,
            bump: 1.1,
        }),
    ),
    stone: once('stone', () =>
        scan('rock_face_03', 2.7, {
            dye: '#84847c',
            amount: 0.8,
            bump: 1.3,
            dirt: 0.5,
        }),
    ),
    linen: once('linen', () =>
        scan('rough_linen', 0.3, {
            dye: '#a99a78',
            amount: 1,
            side: THREE.DoubleSide,
        }),
    ),
    jar: once('jar', () =>
        scan('clay_plaster', 1, { dye: '#935a40', amount: 0.9, dirt: 0.3 }),
    ),
    // Leaves and blades: their color sits in the shape
    leaf: once(
        'leaf',
        () =>
            new THREE.MeshStandardMaterial({
                vertexColors: true,
                side: THREE.DoubleSide,
                roughness: 0.85,
            }),
    ),
    straw: once('straw', () =>
        scan('reed_roof_03', 1.2, {
            dye: '#9c8c55',
            amount: 0.8,
            side: THREE.DoubleSide,
        }),
    ),
};

// Shapes ---------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Gives a shape the attributes all others have, so they can be merged. `tone` is its own brightness: planks differ. */
export function mesh(g, m, x = 0, y = 0, z = 0, tone = 1) {
    if (!g.attributes.color) {
        const n = g.attributes.position.count,
            t = Array.isArray(tone) ? tone : [tone, tone, tone],
            c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) c.set(t, i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    return o;
}

/** Lays uv in meters on a shape of flat sides. The grain of the photo follows the axis `along`. */
export function metric(g, along = 1, shift = [0, 0]) {
    const p = g.attributes.position,
        n = g.attributes.normal,
        uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i += 3) {
        const s = [0, 1, 2].map((a) =>
                Math.abs(
                    n.getComponent(i, a) +
                        n.getComponent(i + 1, a) +
                        n.getComponent(i + 2, a),
                ),
            ),
            face = s.indexOf(Math.max(...s)),
            two = [0, 1, 2].filter((a) => a !== face),
            v = two.includes(along) ? along : two[1],
            u = two.find((a) => a !== v);
        for (let k = i; k < i + 3; k++) {
            uv[k * 2] = p.getComponent(k, u) + shift[0];
            uv[k * 2 + 1] = p.getComponent(k, v) + shift[1];
        }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
}

/** Dents a shape a little. */
export function dent(g, a, f = 0.9) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) * f,
            y = p.getY(i) * f,
            z = p.getZ(i) * f;
        p.setXYZ(
            i,
            p.getX(i) + (noise(x + 3, y, z) - 0.5) * a * 2,
            p.getY(i) + (noise(x, y + 7, z) - 0.5) * a * 2,
            p.getZ(i) + (noise(x, y, z + 11) - 0.5) * a * 2,
        );
    }
    g.computeVertexNormals();
    return g;
}

/** A block with soft edges. Origin in its middle. */
export function block(
    w,
    h,
    d,
    m,
    x = 0,
    y = 0,
    z = 0,
    { r = 0.02, steps = 1, tone = 1, shift = [x * 1.7 + z, y * 2.3 + z] } = {},
) {
    const g = new RoundedBoxGeometry(
            w,
            h,
            d,
            steps,
            Math.min(r, w / 2.2, h / 2.2, d / 2.2),
        ),
        q = g.index ? g.toNonIndexed() : g,
        s = [w, h, d];
    return mesh(metric(q, s.indexOf(Math.max(...s)), shift), m, x, y, z, tone);
}

/** A sawn board: a plain box, for the hundreds. */
export function board(w, h, d, m, x, y, z, tone = 1, along = null) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(),
        s = [w, h, d];
    return mesh(
        metric(g, along ?? s.indexOf(Math.max(...s)), [
            x * 3.7 + z * 1.3 + y,
            y * 2.9 + x,
        ]),
        m,
        x,
        y,
        z,
        tone,
    );
}

/** A round timber from a to b, a little crooked. */
export function pole(a, b, r0, r1, m, { sides = 8, bend = 0, tone = 1 } = {}) {
    const A = V(...a),
        B = V(...b),
        l = A.distanceTo(B),
        g = new THREE.CylinderGeometry(r1, r0, l, sides, bend ? 5 : 1),
        uv = g.attributes.uv,
        p = g.attributes.position,
        turn = a[0] * 1.3 + a[2] * 2.1;
    for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * r0 * 6.28 + turn, p.getY(i) + turn);
        if (bend)
            p.setX(i, p.getX(i) + Math.sin((p.getY(i) / l + 0.5) * 3.14) * bend);
    }
    if (bend) g.computeVertexNormals();
    const o = mesh(g, m, 0, 0, 0, tone);
    o.position.copy(A).add(B).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize());
    return o;
}

/** A tube along a list of points, for carved horns and bamboo. */
export function tube(points, r, m, { sides = 7, tone = 1 } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p))),
        n = points.length * 4,
        g = new THREE.TubeGeometry(curve, n, 1, sides),
        p = g.attributes.position,
        uv = g.attributes.uv,
        l = curve.getLength(),
        at = typeof r === 'function' ? r : () => r;
    for (let i = 0; i <= n; i++) {
        const c = curve.getPointAt(i / n),
            k = at(i / n);
        for (let j = 0; j <= sides; j++) {
            const q = i * (sides + 1) + j;
            p.setXYZ(
                q,
                c.x + (p.getX(q) - c.x) * k,
                c.y + (p.getY(q) - c.y) * k,
                c.z + (p.getZ(q) - c.z) * k,
            );
            uv.setXY(q, (j / sides) * k * 6.28, (i / n) * l);
        }
    }
    g.computeVertexNormals();
    return mesh(g, m, 0, 0, 0, tone);
}

/** A turned shape, for jars and bowls. Points are [radius, height]. */
export function turned(points, m, x = 0, y = 0, z = 0, sides = 18, tone = 1) {
    const g = new THREE.LatheGeometry(
            points.map((p) => new THREE.Vector2(...p)),
            sides,
        ),
        p = g.attributes.position,
        uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) * 1.5 + x, p.getY(i) + z);
    return mesh(g, m, x, y, z, tone);
}

/**
 * A thin plate cut from a drawing on the xy plane, `deep` meters thick toward -z, front at z = 0.
 * Large plates are split up, so that `whole` can bend them.
 */
export function plate(outline, holes, deep, m, { tone = 1, edge = 0.012 } = {}) {
    const s =
        outline instanceof THREE.Shape
            ? outline
            : new THREE.Shape(outline.map((p) => new THREE.Vector2(...p)));
    s.holes = holes || [];
    let g = new THREE.ExtrudeGeometry(s, {
        depth: deep - edge * 2,
        bevelEnabled: edge > 0,
        bevelSize: edge,
        bevelOffset: -edge,
        bevelThickness: edge,
        bevelSegments: 1,
        curveSegments: 8,
    });
    g.translate(0, 0, edge - deep);
    if (g.index) g = g.toNonIndexed();
    g = new TessellateModifier(0.7, 5).modify(g);
    return mesh(g, m, 0, 0, 0, tone);
}
export const rect = (x0, y0, x1, y1) => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
];
export const hole = (points) =>
    new THREE.Path(points.map((p) => new THREE.Vector2(...p)));
/** An opening with a half-round top. `top` is its highest point. */
export const arch = (x, y0, w, top, n = 12) => {
    const r = w / 2,
        P = [
            [x - r, y0],
            [x + r, y0],
        ];
    for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI;
        P.push([x + Math.cos(a) * r, top - r + Math.sin(a) * r]);
    }
    return P;
};

/**
 * A bent surface from fn(u, v) → [x, y, z], `thick` meters deep along -y or along `into`. `lay(u, v)` gives its uv in meters;
 * without it the lengths of the surface itself are measured.
 */
export function sheet(fn, nu, nv, m, { thick = 0, into = [0, -1, 0], lay, tone } = {}) {
    const P = [],
        U = [],
        C = [],
        I = [],
        n = (nu + 1) * (nv + 1),
        at = [];
    for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) at.push(fn(i / nu, j / nv));
    const span = (a, b) =>
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const k of thick ? [0, 1] : [0])
        for (let j = 0; j <= nv; j++)
            for (let i = 0; i <= nu; i++) {
                const q = j * (nu + 1) + i,
                    p = at[q],
                    d = typeof into === 'function' ? into(i / nu, j / nv) : into;
                P.push(
                    p[0] + d[0] * k * thick,
                    p[1] + d[1] * k * thick,
                    p[2] + d[2] * k * thick,
                );
                if (lay) U.push(...lay(i / nu, j / nv));
                else {
                    const o = k * n + q;
                    U.push(
                        i ? U[(o - 1) * 2] + span(p, at[q - 1]) : 0,
                        j ? U[(o - nu - 1) * 2 + 1] + span(p, at[q - nu - 1]) : 0,
                    );
                }
                const t = tone ? tone(i / nu, j / nv) : 1;
                C.push(t * (k ? 0.7 : 1), t * (k ? 0.7 : 1), t * (k ? 0.7 : 1));
            }
    for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
            const a = j * (nu + 1) + i,
                b = a + nu + 1;
            I.push(a, a + 1, b, b, a + 1, b + 1);
            if (thick)
                I.push(a + n, b + n, a + n + 1, b + n, b + n + 1, a + n + 1);
        }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    if (thick) {
        // The cut edge gets corners of its own, so it stays sharp
        const E = [],
            W = [],
            T = [],
            rim = [],
            row = nu + 1;
        for (let i = 0; i < nu; i++) rim.push([i, i + 1]);
        for (let j = 0; j < nv; j++)
            rim.push([j * row + nu, (j + 1) * row + nu]);
        for (let i = nu; i > 0; i--) rim.push([nv * row + i, nv * row + i - 1]);
        for (let j = nv; j > 0; j--) rim.push([j * row, (j - 1) * row]);
        let run = 0;
        for (const [a, b] of rim) {
            const l = span(at[a], at[b]);
            for (const [q, u, v] of [
                [a, 0, 0],
                [a + n, 0, thick],
                [b, l, 0],
                [b, l, 0],
                [a + n, 0, thick],
                [b + n, l, thick],
            ]) {
                E.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]);
                W.push(run + u, v);
                T.push(0.85, 0.85, 0.85);
            }
            run += l;
        }
        const e = new THREE.BufferGeometry();
        e.setAttribute('position', new THREE.Float32BufferAttribute(E, 3));
        e.setAttribute('uv', new THREE.Float32BufferAttribute(W, 2));
        e.setAttribute('color', new THREE.Float32BufferAttribute(T, 3));
        e.computeVertexNormals();
        g = mergeGeometries([g.toNonIndexed(), e]);
    }
    return mesh(g, m);
}

export const group = (...parts) => {
    const g = new THREE.Group();
    for (const p of parts.flat(9)) if (p) g.add(p);
    return g;
};
export const place = (o, x, y, z, ry = 0, k = 1) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.scale.setScalar(k);
    return o;
};

/**
 * Turns hundreds of parts into one shape per material, and lets the building settle: every part bends with its neighbors,
 * so nothing is straight and nothing comes loose. Origin: middle of the building on the ground, front toward +z.
 */
export function whole(parts, { sag = 0.035, lean = 0, ...data } = {}) {
    const by = new Map(),
        p = V(0, 0, 0);
    parts.updateMatrixWorld(true);
    parts.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.index
            ? o.geometry.toNonIndexed()
            : o.geometry.clone();
        for (const k of Object.keys(g.attributes))
            if (!['position', 'normal', 'uv', 'color'].includes(k))
                g.deleteAttribute(k);
        g.applyMatrix4(o.matrixWorld);
        if (o.matrixWorld.determinant() < 0) turnOut(g);
        const q = g.attributes.position,
            low = new Float32Array(q.count);
        for (let i = 0; i < q.count; i++) {
            p.fromBufferAttribute(q, i);
            low[i] = Math.min(1, Math.max(0, 1 - p.y / 0.8));
            const up = Math.min(1, Math.max(0, p.y / 2)),
                f = 0.42;
            q.setXYZ(
                i,
                p.x +
                    (noise(p.x * f + 9, p.y * f, p.z * f) - 0.5) * 2 * sag * up +
                    p.y * lean,
                p.y +
                    (noise(p.x * f, p.y * f + 5, p.z * f) - 0.5) * 2 * sag * up,
                p.z +
                    (noise(p.x * f, p.y * f, p.z * f + 3) - 0.5) * 2 * sag * up,
            );
        }
        g.setAttribute('aLow', new THREE.BufferAttribute(low, 1));
        (by.get(o.material) || by.set(o.material, []).get(o.material)).push(g);
    });
    const out = new THREE.Group();
    for (const [m, list] of by) {
        const o = new THREE.Mesh(mergeGeometries(list), m);
        o.castShadow = o.receiveShadow = true;
        out.add(o);
    }
    Object.assign(out.userData, data);
    return out;
}

/** A mirrored part has its sides inside out: swap two corners of every triangle. */
function turnOut(g) {
    for (const a of Object.values(g.attributes))
        for (let i = 0; i < a.count; i += 3)
            for (let k = 0; k < a.itemSize; k++) {
                const t = a.getComponent(i + 1, k);
                a.setComponent(i + 1, k, a.getComponent(i + 2, k));
                a.setComponent(i + 2, k, t);
            }
}

// Parts more than one people uses ----------------------------------------------
/** Rough stones along a wall foot, from a to b on the ground. Their outer side is to the right of a → b. */
export function stones(a, b, high, rows, m, rnd, { thick = 0.34, out = 0.05, round = 0.05 } = {}) {
    const g = new THREE.Group(),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l,
        h = high / rows;
    for (let r = 0; r < rows; r++)
        for (let s = r % 2 ? -0.2 : 0; s < l - 0.08; ) {
            const w = Math.min(h * (1.2 + rnd() * 1.3), l - s + 0.05),
                c = s + w / 2,
                o = block(
                    w - 0.012,
                    h * (0.96 + rnd() * 0.06),
                    thick,
                    m,
                    0,
                    0,
                    0,
                    {
                        r: round,
                        steps: 2,
                        tone: 0.8 + rnd() * 0.42,
                        shift: [rnd() * 9, rnd() * 9],
                    },
                );
            o.position.set(
                a[0] + dx * c + -dz * (thick / 2 - out - rnd() * 0.03) * -1,
                r * h + h / 2,
                a[1] + dz * c + dx * (thick / 2 - out - rnd() * 0.03) * -1,
            );
            o.rotation.y = -Math.atan2(dz, dx) + (rnd() - 0.5) * 0.04;
            g.add(o);
            s += w;
        }
    return g;
}

/** Split firewood, stacked `long` wide and `high`, its cut ends toward +z. */
export function firewood(long, high, m, rnd, deep = 0.45) {
    const g = new THREE.Group();
    for (let y = 0.07; y < high; y += 0.125)
        for (let x = -long / 2 + 0.07; x < long / 2 - 0.04; x += 0.14) {
            const r = 0.05 + rnd() * 0.024,
                z = (rnd() - 0.5) * 0.1,
                o = new THREE.CylinderGeometry(r, r, deep, 5 + ((rnd() * 3) | 0));
            o.rotateX(Math.PI / 2).rotateZ(rnd() * 3);
            const q = metric(o.toNonIndexed(), 2, [rnd() * 3, rnd() * 3]),
                t = mesh(q, m, x + (rnd() - 0.5) * 0.045, y + (rnd() - 0.5) * 0.02, z),
                c = q.attributes.color,
                n = q.attributes.normal,
                k = 0.85 + rnd() * 0.4;
            // The cut end is paler than the bark
            for (let i = 0; i < c.count; i++) {
                const e = Math.abs(n.getZ(i)) > 0.7 ? 1.75 * k : k;
                c.setXYZ(i, e, e * 0.94, e * 0.84);
            }
            g.add(t);
        }
    return g;
}

/** A tall jar with a narrow foot, or a round one. */
export const jar = (h, wide, m, tone = 1) =>
    turned(
        [
            [0, 0],
            [wide * 0.22, 0],
            [wide * 0.36, h * 0.12],
            [wide * 0.49, h * 0.38],
            [wide * 0.5, h * 0.55],
            [wide * 0.4, h * 0.76],
            [wide * 0.2, h * 0.88],
            [wide * 0.19, h * 0.95],
            [wide * 0.25, h],
            [wide * 0.17, h * 0.985],
            [wide * 0.13, h * 0.86],
        ],
        m,
        0,
        0,
        0,
        16,
        tone,
    );

/** Upright boards that fill the space under `top(x)`, from x0 to x1, front at z = 0. */
export function boards(x0, x1, bottom, top, wide, thick, m, rnd, skip = () => false) {
    const g = new THREE.Group(),
        n = Math.max(1, Math.round((x1 - x0) / wide)),
        w = (x1 - x0) / n;
    for (let k = 0; k < n; k++) {
        const x = x0 + (k + 0.5) * w;
        if (skip(x)) continue;
        const y0 = typeof bottom === 'function' ? bottom(x) : bottom,
            a = top(x - w / 2),
            b = top(x + w / 2);
        if (Math.max(a, b) - y0 < 0.06) continue;
        const o = board(
                w - 0.012,
                1,
                thick * (0.85 + rnd() * 0.3),
                m,
                0,
                0,
                0,
                0.75 + rnd() * 0.5,
                1,
            ),
            p = o.geometry.attributes.position,
            uv = o.geometry.attributes.uv,
            s = [rnd() * 5, rnd() * 5];
        for (let i = 0; i < p.count; i++) {
            const y = p.getY(i) > 0 ? (p.getX(i) < 0 ? a : b) : y0;
            uv.setXY(
                i,
                uv.getX(i) + s[0],
                Math.abs(uv.getY(i)) > 0.4 ? y + s[1] : uv.getY(i),
            );
            p.setY(i, y);
        }
        o.position.set(x, 0, -thick / 2 + (rnd() - 0.5) * 0.02);
        o.rotation.z = (rnd() - 0.5) * 0.008;
        g.add(o);
    }
    return g;
}

/** Loose leaves, one small diamond each. `at` gives [x, y, z] for each leaf. */
export function leaves(n, at, size, color, rnd) {
    const P = [],
        C = [],
        c = new THREE.Color(color),
        d = V(0, 0, 0),
        e = V(0, 0, 0);
    for (let k = 0; k < n; k++) {
        const o = V(...at(k)),
            s = size * (0.6 + rnd() * 0.8),
            t = 0.6 + rnd() * 0.8;
        d.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).setLength(s);
        e.set(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5)
            .cross(d)
            .setLength(s * 0.62);
        const q = [
            o.clone().sub(d),
            o.clone().add(e),
            o.clone().add(d),
            o.clone().sub(e),
        ];
        for (const i of [0, 1, 2, 0, 2, 3]) {
            P.push(q[i].x, q[i].y, q[i].z);
            C.push(c.r * t, c.g * t * (0.9 + rnd() * 0.15), c.b * t);
        }
    }
    return loose(P, C);
}

/** Blades of grass. `at` gives the foot, [x, y, z]. */
export function tufts(n, at, high, color, rnd) {
    const P = [],
        C = [],
        c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
        const [x, y, z] = at(k),
            a = rnd() * 6.28,
            h = high * (0.5 + rnd() * 0.9),
            w = 0.012 + high * 0.03,
            b = (rnd() - 0.5) * h,
            t = 0.55 + rnd() * 0.9,
            dx = Math.cos(a) * w,
            dz = Math.sin(a) * w;
        P.push(x - dx, y, z - dz, x + dx, y, z + dz, x + dz * 9 * b, y + h, z + b);
        for (const s of [0.5, 0.5, 1.15])
            C.push(c.r * t * s, c.g * t * s, c.b * t * s);
    }
    return loose(P, C);
}
function loose(P, C) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2),
    );
    // Lit from above like the ground they stand on
    const n = new Float32Array(P.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    return mesh(g, stuff.leaf());
}
