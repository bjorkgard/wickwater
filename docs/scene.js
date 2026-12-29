// Wickwater realistic look study. One unit is one metre. The kit in ./kit comes from the "make it realistic" guide (free to use).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { sky, surface, ready, Look } from './kit/look.js';
import { person } from './kit/person.js';

export async function build(canvas, { calm = false, onTime = () => {} } = {}) {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 1, 9000);
    const ss = (a, b, x) => {
        x = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return x * x * (3 - 2 * x);
    };
    let seed = 7;
    const rand = () =>
        (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const around = (v, k) => v * (1 + (rand() - 0.5) * 2 * k);

    // Land -----------------------------------------------------------------
    const h2 = (i, j) => {
        const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
        return s - Math.floor(s);
    };
    const vn = (x, z) => {
        const i = Math.floor(x),
            j = Math.floor(z);
        let f = x - i,
            g = z - j;
        f = f * f * (3 - 2 * f);
        g = g * g * (3 - 2 * g);
        return (
            (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) +
            (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g
        );
    };
    const ridged = (x, z) => {
        let a = 0.55,
            s = 0,
            f = 1,
            w = 1;
        for (let k = 0; k < 6; k++) {
            const n =
                (1 - Math.abs(vn(x * f + k * 17, z * f - k * 9) * 2 - 1)) ** 2 *
                w;
            s += n * a;
            w = Math.min(1, n * 1.6 + 0.15);
            a *= 0.5;
            f *= 2.07;
        }
        return s;
    };
    const riverX = (z) => 24 * Math.sin(z * 0.0171) + 10 * Math.sin(z * 0.037);
    const zone = (z) => Math.min(1, Math.max(0, (z + 210) / 420));
    const WATER = 0;
    function height(x, z) {
        const t = zone(z),
            w = 11 + t * 9,
            d = Math.abs(x - riverX(z)) + (vn(x * 0.09, z * 0.09) - 0.5) * 5;
        const hill = ss(w + 34, w + 150, d);
        let h = -3.4 + ss(w - 5, w + 6, d) * 4.6 + ss(w + 4, w + 40, d) * 2.6;
        h +=
            hill *
            (20 + 44 * (1 - t) ** 1.3) *
            (0.55 + vn(x * 0.012, z * 0.012) * 0.9);
        h +=
            (vn(x * 0.05, z * 0.05) - 0.5) * (1 + hill * 9) * ss(w, w + 14, d) +
            (vn(x * 0.21, z * 0.21) - 0.5) * 0.7 * ss(w, w + 10, d);
        const step =
            ss(4, 24, z) * (1 - ss(78, 100, z)) * ss(w + 26, w + 40, d);
        if (step > 0) {
            const s = 2.6,
                q = h / s,
                f = q - Math.floor(q);
            h += ((Math.floor(q) + ss(0.62, 0.98, f)) * s - h) * step;
        }
        const sea = ss(150, 260, z + (vn(x * 0.02, 3) - 0.5) * 60),
            far = ss(
                150,
                760,
                Math.hypot(x, z) + (vn(x * 0.004, z * 0.004) - 0.5) * 160,
            );
        h += far * ridged(x * 0.0017 + 4, z * 0.0017) * 520 * ss(24, 330, d);
        return h + (-9 - h) * sea;
    }

    const SITES = [
        ['Rimefolk', 'Stone Prow', -126],
        ['Reedkin', 'Low Hythe', -42],
        ['Terrace Clans', 'Nine Steps', 40],
        ['Saltwake', 'Last Light', 112],
    ].map(([tribe, place, z], i) => {
        const side = i % 2 ? -1 : 1,
            x = riverX(z) + side * (11 + zone(z) * 9 + 22);
        return {
            tribe,
            place,
            z,
            x,
            side,
            lit: i !== 1,
            glow: i !== 1 ? 1 : 0,
        };
    });
    const SPOTS = [
        [15, -14, 1.12],
        [18, 13, 1],
        [-2, 19, 0.86],
        [1, -21, 0.9],
        [33, 0, 0.94],
    ];
    for (const s of SITES)
        s.houses = SPOTS.map(([a, b, k]) => ({
            x: s.x + s.side * a,
            z: s.z + b,
            k,
        }));
    const seg = (px, pz, ax, az, bx, bz) => {
        const dx = bx - ax,
            dz = bz - az,
            t = Math.min(
                1,
                Math.max(
                    0,
                    ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz),
                ),
            );
        return Math.hypot(px - ax - dx * t, pz - az - dz * t);
    };
    // Trodden ground: 1 on paths and yards, 0 in the wild
    function trodden(x, z) {
        let p = 0;
        const n = (vn(x * 0.35, z * 0.35) - 0.5) * 1.8;
        for (const s of SITES) {
            if (Math.abs(z - s.z) > 60 || Math.abs(x - s.x) > 70) continue;
            p = Math.max(
                p,
                1 - ss(3.4, 6.5, Math.hypot(x - s.x, z - s.z) + n),
                1 -
                    ss(
                        0.9,
                        2.5,
                        seg(x, z, s.x, s.z, s.x - s.side * 24, s.z + 5) + n,
                    ),
            );
            for (const h of s.houses)
                p = Math.max(
                    p,
                    1 - ss(0.8, 2.3, seg(x, z, s.x, s.z, h.x, h.z) + n),
                    0.85 * (1 - ss(4, 7, Math.hypot(x - h.x, z - h.z) + n)),
                );
        }
        return p;
    }
    // Level each yard, so buildings stand on the ground
    const yards = SITES.flatMap((s) => [
        { x: s.x, z: s.z, r: 5 },
        ...s.houses.map((h) => ({ x: h.x, z: h.z, r: 6 })),
    ]);
    for (const y of yards) y.h = Math.max(1.1, height(y.x, y.z));
    const land = (x, z) => {
        let h = height(x, z);
        for (const y of yards) {
            const d = Math.hypot(x - y.x, z - y.z);
            if (d < y.r + 6) h += (y.h - h) * (1 - ss(y.r - 1, y.r + 6, d));
        }
        return h;
    };

    function grid(x0, x1, z0, z1, cell, hole, y, extra) {
        const nx = Math.round((x1 - x0) / cell),
            nz = Math.round((z1 - z0) / cell),
            P = [],
            E = [],
            I = [];
        for (let j = 0; j <= nz; j++)
            for (let i = 0; i <= nx; i++) {
                const x = x0 + i * cell,
                    z = z0 + j * cell;
                P.push(x, y(x, z), z);
                E.push(extra ? extra(x, z) : 0);
            }
        for (let j = 0; j < nz; j++)
            for (let i = 0; i < nx; i++) {
                const x = x0 + i * cell,
                    z = z0 + j * cell;
                if (
                    hole &&
                    x >= hole[0] &&
                    x + cell <= hole[1] &&
                    z >= hole[2] &&
                    z + cell <= hole[3]
                )
                    continue;
                const a = j * (nx + 1) + i,
                    b = a + nx + 1;
                I.push(a, b, a + 1, b, b + 1, a + 1);
            }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('aE', new THREE.Float32BufferAttribute(E, 1));
        g.setIndex(I);
        g.computeVertexNormals();
        return g;
    }
    const IN = [-180, 180, -200, 200];
    const beacons = {
        value: SITES.map((s) => new THREE.Vector3(s.x, s.z, s.glow)),
    };
    const scan = (slug) => ({ value: surface(slug).map });
    const uniforms = {
        uB: beacons,
        tRock: scan('rock_face_03'),
        tMud: scan('brown_mud_leaves_01'),
        tDry: scan('withered_grass'),
    };
    // The rule "warm means kept": land inside a lit beacon's reach is warmer and richer, all other land is cooler and duller
    const KEPT = `float kept = 0.; for (int i = 0; i < 4; i++) { float d = distance(vWp.xz, uB[i].xy) + (vn(vWp.xz * .25) - .5) * 3.; kept = max(kept, uB[i].z * (1. - smoothstep(44. * uB[i].z, 49. * uB[i].z + .1, d))); }
        { float l = dot(diffuseColor.rgb, vec3(.33)); diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(l) * vec3(.88, .98, 1.06), .42), diffuseColor.rgb * vec3(1.13, 1.06, .84), kept); }`;
    const ground = surface('sparse_grass', {
        metres: 3.2,
        bump: 1.1,
        vary: 0.5,
        uniforms,
        key: 'land',
        hook: {
            vpars: 'attribute float aE; varying float vE;',
            vert: 'vE = aE;',
            pars: 'varying float vE; uniform vec3 uB[4]; uniform sampler2D tRock, tMud, tDry;',
            color: `{ float n = vn(vWp.xz * .05) * .6 + vn(vWp.xz * .4) * .4, up = normalize(vWn).y, big = smoothstep(120., 420., length(vWp.xz));
                vec3 g = diffuseColor.rgb * mix(vec3(.62, .78, .42), vec3(.5, .62, .4), big);
                g = mix(g, tri(tDry).rgb * vec3(.66, .68, .44), smoothstep(.3, .85, vn(vWp.xz * .09) * .4 + vn(vWp.xz * .7) * .35 + vn(vWp.xz * 2.3) * .25) * .75);
                float bank = smoothstep(2.6, .7, vWp.y + n * 1.2 - .6);
                g = mix(g, tri(tMud).rgb * vec3(1., .92, .8), bank * .85); g = mix(g, (tri(tMud).rgb * .45 + vec3(.16, .125, .088)) * (.8 + .4 * vn(vWp.xz * 1.7)), smoothstep(.25, .7, vE) * .95);
                vec3 bp = vWp * .021, bt = texture2D(tRock, bp.zy).rgb * gW.x + texture2D(tRock, bp.xz).rgb * gW.y + texture2D(tRock, bp.xy).rgb * gW.z; vec3 rk = mix(tri(tRock).rgb, bt, .3 + .7 * big) * vec3(.86, .88, .9);
                g = mix(g, rk, smoothstep(.86, .66, up + (n - .5) * .22) * smoothstep(1., 5., vWp.y));
                float cold = smoothstep(-40., -190., vWp.z), snow = smoothstep(mix(190., 17., cold), mix(300., 46., cold), vWp.y + (vn(vWp.xz * .014) - .5) * 70. * big + (n - .5) * 12.) * smoothstep(.5, .74, up + (n - .5) * .2 + (dot(rk, vec3(.33)) - .3) * .5);
                snow = smoothstep(.38, .60, snow + (dot(rk, vec3(.33)) - .32) * 1.1); g = mix(g, vec3(.70, .75, .81), snow);
                g *= mix(.42, 1., smoothstep(.05, .75, vWp.y + (n - .5) * .3));
                diffuseColor.rgb = g; ${KEPT} }`,
        },
    });
    const near = new THREE.Mesh(grid(...IN, 1.25, null, land, trodden), ground);
    near.receiveShadow = near.castShadow = true;
    const outer = new THREE.Mesh(
        grid(
            -3600,
            3600,
            -3600,
            3600,
            20,
            [-160, 160, -200, 200],
            (x, z) =>
                height(x, z) -
                (Math.abs(x) < 200 && Math.abs(z) < 230 ? 1.2 : 0),
        ),
        ground,
    );
    scene.add(near, outer);

    // Water ----------------------------------------------------------------
    const flow = { value: 0 };
    const water = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.09,
        metalness: 0,
    });
    water.onBeforeCompile = (s) => {
        s.uniforms.uT = flow;
        s.vertexShader = s.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aE; varying float vE; varying vec3 vW;',
            )
            .replace(
                '#include <project_vertex>',
                '#include <project_vertex>\nvE = aE; vW = (modelMatrix * vec4(transformed, 1.)).xyz;',
            );
        s.fragmentShader = s.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
            varying float vE; varying vec3 vW; uniform float uT;
            float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
            float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }
            float wave(vec2 p){ float t = uT; return vn(p * vec2(.55, .22) - vec2(0., t * .34)) * .5 + vn(p * vec2(1.3, .6) + vec2(t * .15, -t * .8)) * .3 + vn(p * 2.9 - vec2(t * .3, t * 1.3)) * .2; }`,
            )
            .replace(
                '#include <color_fragment>',
                `float mid = smoothstep(.2, 2.6, vE), away = smoothstep(260., 40., length(vW - cameraPosition));
                diffuseColor.rgb = mix(vec3(.10, .10, .065), vec3(.020, .048, .046), mid);
                float foam = smoothstep(.42, .05, vE + (vn(vW.xz * .9 + vec2(0., -uT * .3)) - .5) * .5) * smoothstep(.48, .75, vn(vW.xz * 2.4 - vec2(0., uT * .5)));
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .6, .6), foam * .5);`,
            )
            .replace(
                '#include <normal_fragment_maps>',
                `{ float e = .22, a = wave(vW.xz); vec3 n = normalize(vec3((a - wave(vW.xz + vec2(e, 0.))) * .55 * (.12 + .88 * away), 1., (a - wave(vW.xz + vec2(0., e))) * .55 * (.12 + .88 * away))); normal = normalize((viewMatrix * vec4(n, 0.)).xyz); }`,
            )
            .replace(
                '#include <opaque_fragment>',
                '#include <opaque_fragment>\ngl_FragColor.a = .25;',
            );
    };
    const depth = (x, z) => WATER - land(x, z);
    const w1 = new THREE.Mesh(
            grid(...IN, 2.5, null, () => WATER, depth),
            water,
        ),
        w2 = new THREE.Mesh(
            grid(
                -3600,
                3600,
                -3600,
                3600,
                40,
                [-160, 160, -200, 200],
                () => WATER - 0.05,
                (x, z) => WATER - height(x, z),
            ),
            water,
        );
    w1.receiveShadow = true;
    scene.add(w1, w2);

    // Materials --------------------------------------------------------------
    // Keep the detail of a scan but replace its hue with ours
    const dyed = (slug, hex, o = {}) => {
        const c = new THREE.Color(hex),
            k = `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(3)).join()})`;
        const { gain = 2.4, ...rest } = o;
        return surface(slug, {
            ...rest,
            tint: '#ffffff',
            key: slug + hex,
            hook: {
                color: `diffuseColor.rgb = mix(diffuseColor.rgb, ${k} * (.35 + dot(diffuseColor.rgb, vec3(.33)) * ${gain.toFixed(2)}), .85);`,
            },
        });
    };
    const mat = {
        stone: dyed('castle_brick_07', '#8d9296', {
            metres: 2.6,
            bump: 1.6,
            gain: 3,
        }),
        slate: surface('roof_slates_02', {
            metres: 2.4,
            tint: '#d2dae0',
            bump: 1.4,
            side: THREE.DoubleSide,
        }),
        thatch: surface('thatch_roof_angled', {
            metres: 1.3,
            tint: '#f3e6c0',
            bump: 1.9,
            side: THREE.DoubleSide,
        }),
        woven: surface('reed_roof_03', { metres: 1.6, tint: '#c2a878' }),
        planks: surface('weathered_planks', { metres: 1.8, tint: '#a08d78' }),
        dark: surface('weathered_planks', { metres: 1.6, tint: '#5b4c40' }),
        clay: dyed('clay_plaster', '#a8785a', { metres: 2.2, vary: 0.6 }),
        clay2: dyed('clay_plaster', '#946449', { metres: 2.2, vary: 0.6 }),
        turf: surface('withered_grass', { metres: 1.6, tint: '#8f9d62' }),
        lime: surface('painted_plaster_wall', {
            metres: 2,
            tint: '#efeadd',
            vary: 0.45,
        }),
        sail: dyed('rough_linen', '#b9ab8c', {
            metres: 0.7,
            side: THREE.DoubleSide,
        }),
        iron: surface('rusty_metal_02', {
            metres: 1,
            tint: '#8a7a66',
            metal: 0.7,
            rough: 0.8,
        }),
        rock: surface('rock_face_03', { metres: 3, tint: '#a9adb0' }),
        bark: surface('bark_brown_02', { metres: 1, tint: '#8d8074' }),
    };
    const panes = SITES.map(
        () =>
            new THREE.MeshStandardMaterial({
                color: '#0b0a08',
                roughness: 0.15,
                emissive: '#ff9d3c',
                emissiveIntensity: 0,
            }),
    );

    // Building parts ---------------------------------------------------------
    const mesh = (g, m, x = 0, y = 0, z = 0) => {
        const o = new THREE.Mesh(g, m);
        o.position.set(x, y, z);
        o.castShadow = o.receiveShadow = true;
        return o;
    };
    // Nothing old is straight: every block sags and leans a little
    const worn = (g, a = 0.05) => {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i),
                y = p.getY(i),
                z = p.getZ(i);
            p.setXYZ(
                i,
                x + (vn(y * 0.9 + z, x * 0.7 + 3) - 0.5) * a * 2,
                y + (vn(x * 0.6, z * 0.6 + 9) - 0.5) * a * 2,
                z + (vn(x * 0.8 + y, 5 + z * 0.3) - 0.5) * a * 2,
            );
        }
        g.computeVertexNormals();
        return g;
    };
    const block = (w, h, d, m, x, y, z, r = 0.07) =>
        mesh(
            worn(
                new RoundedBoxGeometry(
                    w,
                    h,
                    d,
                    3,
                    Math.min(r, w / 2.1, h / 2.1, d / 2.1),
                ),
                Math.min(0.05, h * 0.05),
            ),
            m,
            x,
            y,
            z,
        );
    const pole = (a, b, r0, r1, m, n = 8) => {
        const A = new THREE.Vector3(...a),
            B = new THREE.Vector3(...b),
            o = mesh(new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), n), m);
        o.position.copy(A).add(B).multiplyScalar(0.5);
        o.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            B.sub(A).normalize(),
        );
        return o;
    };
    const sheet = (fn, nu, nv, m, thick = 0) => {
        const P = [],
            I = [],
            layer = (k) => {
                for (let j = 0; j <= nv; j++)
                    for (let i = 0; i <= nu; i++) {
                        const p = fn(i / nu, j / nv);
                        P.push(p[0], p[1] - k * thick, p[2]);
                    }
            };
        const n = (nu + 1) * (nv + 1);
        layer(0);
        if (thick) layer(1);
        for (let j = 0; j < nv; j++)
            for (let i = 0; i < nu; i++) {
                const a = j * (nu + 1) + i,
                    b = a + nu + 1;
                I.push(a, a + 1, b, b, a + 1, b + 1);
                if (thick)
                    I.push(
                        a + n,
                        b + n,
                        a + n + 1,
                        b + n,
                        b + n + 1,
                        a + n + 1,
                    );
            }
        if (thick) {
            const rim = [];
            for (let i = 0; i < nu; i++) rim.push([i, i + 1]);
            for (let j = 0; j < nv; j++)
                rim.push([j * (nu + 1) + nu, (j + 1) * (nu + 1) + nu]);
            for (let i = nu; i > 0; i--)
                rim.push([nv * (nu + 1) + i, nv * (nu + 1) + i - 1]);
            for (let j = nv; j > 0; j--)
                rim.push([j * (nu + 1), (j - 1) * (nu + 1)]);
            for (const [a, b] of rim) I.push(a, a + n, b, b, a + n, b + n);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setIndex(I);
        g.computeVertexNormals();
        return mesh(g, m);
    };
    const window_ = (i, x, y, z, w = 0.7, h = 0.9, ry = 0) => {
        const g = new THREE.Group();
        g.add(
            mesh(new THREE.BoxGeometry(w, h, 0.06), panes[i], 0, 0, 0),
            block(w + 0.3, 0.14, 0.24, mat.dark, 0, h / 2 + 0.05, 0.04, 0.02),
            block(w + 0.36, 0.12, 0.3, mat.dark, 0, -h / 2 - 0.05, 0.06, 0.02),
            block(0.13, h, 0.2, mat.dark, -w / 2 - 0.05, 0, 0.04, 0.02),
            block(0.13, h, 0.2, mat.dark, w / 2 + 0.05, 0, 0.04, 0.02),
            block(0.05, h, 0.06, mat.dark, 0, 0, 0.05, 0.01),
            block(w, 0.05, 0.06, mat.dark, 0, 0.05, 0.05, 0.01),
        );
        g.position.set(x, y, z);
        g.rotation.y = ry;
        return g;
    };
    const door = (x, z, y = 0) => {
        const g = new THREE.Group();
        g.add(
            block(1, 2, 0.12, mat.planks, 0, 1, 0, 0.02),
            block(0.18, 2.15, 0.28, mat.dark, -0.58, 1.07, 0.02, 0.03),
            block(0.18, 2.15, 0.28, mat.dark, 0.58, 1.07, 0.02, 0.03),
            block(1.5, 0.22, 0.32, mat.dark, 0, 2.2, 0.02, 0.03),
            block(1.5, 0.16, 0.7, mat.rock, 0, 0.05, 0.4, 0.05),
        );
        g.position.set(x, y, z);
        return g;
    };
    const barrel = () => {
        const g = new THREE.Group(),
            pts = [
                [0, 0],
                [0.27, 0],
                [0.33, 0.22],
                [0.35, 0.45],
                [0.33, 0.68],
                [0.27, 0.9],
                [0.24, 0.87],
                [0, 0.87],
            ].map((p) => new THREE.Vector2(...p));
        g.add(mesh(new THREE.LatheGeometry(pts, 14), mat.planks));
        for (const [y, r] of [
            [0.18, 0.335],
            [0.72, 0.335],
        ]) {
            const b = mesh(
                new THREE.TorusGeometry(r, 0.018, 5, 18),
                mat.iron,
                0,
                y,
                0,
            );
            b.rotation.x = Math.PI / 2;
            g.add(b);
        }
        return g;
    };
    const logs = () => {
        const g = new THREE.Group();
        [
            [0, 0],
            [1, 0],
            [2, 0],
            [3, 0],
            [0.5, 1],
            [1.5, 1],
            [2.5, 1],
            [1, 2],
            [2, 2],
        ].forEach(([a, b]) => {
            const l = pole(
                [around(-1.1, 0.12), 0, 0],
                [around(1.1, 0.12), 0, 0],
                0.16,
                around(0.15, 0.15),
                mat.bark,
                9,
            );
            l.position.set(0, 0.16 + b * 0.27, a * 0.32 - 0.5);
            g.add(l);
        });
        return g;
    };
    const sacks = () => {
        const g = new THREE.Group();
        for (let k = 0; k < 4; k++) {
            const s = mesh(
                worn(new THREE.SphereGeometry(0.34, 14, 10), 0.05),
                mat.sail,
                (k % 3) * 0.55 + rand() * 0.1,
                k === 3 ? 0.62 : 0.27,
                rand() * 0.25,
            );
            s.scale.set(1, 0.85, 0.75);
            s.rotation.y = rand() * 3;
            g.add(s);
        }
        return g;
    };

    const HOUSE = [
        // Rimefolk: battered stone walls under a slate ridge that juts forward like a bow
        (i) => {
            const g = new THREE.Group(),
                w = 3.1,
                d = 3.7,
                top = 3.3,
                body = new RoundedBoxGeometry(w * 2, top + 0.9, d * 2, 6, 0.18),
                p = body.attributes.position;
            for (let k = 0; k < p.count; k++) {
                const f = 1.14 - (p.getY(k) / (top + 0.9) + 0.5) * 0.22;
                p.setX(k, p.getX(k) * f);
                p.setZ(k, p.getZ(k) * f);
            }
            g.add(mesh(worn(body, 0.09), mat.stone, 0, top / 2 - 0.4, 0));
            const ridge = (v) => [
                0,
                top + 2.6 + v * 2.3 + Math.sin(v * 3.1) * -0.22,
                -d - 0.5 + v * (d * 2 + 3.6),
            ];
            for (const s of [-1, 1])
                g.add(
                    sheet(
                        (u, v) => {
                            const r = ridge(v),
                                e = -d - 0.45 + v * (d * 2 + 1.1),
                                k = u;
                            return [
                                s * k * (w + 0.75) * (1 - 0.12 * v),
                                r[1] * (1 - k) +
                                    (top - 0.45 + Math.sin(k * 3.1) * -0.3) *
                                        k +
                                    (vn(u * 5 + s, v * 9) - 0.5) * 0.09,
                                r[2] * (1 - k) + e * k,
                            ];
                        },
                        10,
                        16,
                        mat.slate,
                        0.17,
                    ),
                );
            for (const [v, z] of [
                [0.02, -d * 0.93],
                [0.7, d * 0.93],
            ]) {
                const r = ridge(v),
                    y1 = r[1] - 0.35;
                const tri = new THREE.Shape([
                        new THREE.Vector2(-w * 0.93, top - 0.2),
                        new THREE.Vector2(w * 0.93, top - 0.2),
                        new THREE.Vector2(0, y1),
                    ]),
                    e = mesh(
                        new THREE.ExtrudeGeometry(tri, {
                            depth: 0.25,
                            bevelEnabled: false,
                        }),
                        mat.dark,
                        0,
                        0,
                        z - 0.12,
                    );
                g.add(e);
            }
            const a = ridge(0),
                b = ridge(1);
            g.add(
                pole(
                    [0, a[1] + 0.02, a[2]],
                    [0, b[1] + 0.08, b[2] + 0.35],
                    0.16,
                    0.13,
                    mat.dark,
                ),
            );
            g.add(
                block(1.1, 3.4, 1.1, mat.stone, -1.7, top + 1.7, -1.5, 0.08),
                door(0.2, d * 1.05),
                window_(i, -1.65, 1.75, d * 1.0, 0.5, 0.7),
                window_(i, 1.8, 1.75, d * 1.0, 0.5, 0.7),
                window_(i, w * 1.03, 1.7, 0.9, 0.55, 0.7, Math.PI / 2),
                window_(i, -w * 1.03, 1.7, -0.6, 0.55, 0.7, -Math.PI / 2),
            );
            return g;
        },
        // Reedkin: a woven hut on stilts under an upturned boat of thatch
        (i) => {
            const g = new THREE.Group(),
                L = 4.6,
                W = 2.5,
                F = 1.5;
            for (const x of [-1.9, 0, 1.9])
                for (const z of [-3, -1, 1, 3])
                    g.add(
                        pole(
                            [x * 1.06, -1.4, z * 1.03],
                            [x, F, z],
                            0.15,
                            0.12,
                            mat.bark,
                        ),
                    );
            for (let k = 0; k < 19; k++)
                g.add(
                    block(
                        around(5.1, 0.03),
                        0.09,
                        0.42,
                        mat.planks,
                        (rand() - 0.5) * 0.1,
                        F + 0.05,
                        -4.05 + k * 0.45,
                        0.015,
                    ),
                );
            g.add(
                mesh(
                    worn(new RoundedBoxGeometry(3.9, 2.5, 6.2, 6, 0.55), 0.08),
                    mat.woven,
                    0,
                    F + 1.3,
                    0,
                ),
            );
            for (const x of [-1.95, 1.95])
                for (const z of [-2.9, -1, 1, 2.9])
                    g.add(
                        pole(
                            [x, F, z],
                            [x, F + 2.6, z],
                            0.09,
                            0.08,
                            mat.dark,
                            6,
                        ),
                    );
            g.add(
                sheet(
                    (u, v) => {
                        const z = v * 2 - 1,
                            a = (u * 2 - 1) * 1.62,
                            wide = W * 1.22 * (1 - Math.abs(z) ** 2.6 * 0.9),
                            lift = Math.abs(z) ** 2.6 * 1.15;
                        return [
                            Math.sin(a) * wide,
                            F +
                                2.1 +
                                Math.cos(a) * (2.35 - 0.7 * z * z) +
                                lift +
                                (vn(u * 30, v * 24) - 0.5) * 0.16,
                            z * L * 1.12,
                        ];
                    },
                    30,
                    34,
                    mat.thatch,
                    0.34,
                ),
            );
            g.add(
                sheet(
                    (u, v) => {
                        const z = v * 2 - 1,
                            a = (u * 2 - 1) * 0.34;
                        return [
                            Math.sin(a) * W * 1.24,
                            F +
                                2.22 +
                                Math.cos(a) * (2.35 - 0.7 * z * z) +
                                Math.abs(z) ** 2.6 * 1.15,
                            z * L * 0.98,
                        ];
                    },
                    6,
                    24,
                    mat.woven,
                    0.12,
                ),
            );
            for (let k = 0; k < 6; k++) {
                const z = -3.4 + k * 1.36,
                    n = z / (L * 1.12);
                g.add(
                    pole(
                        [-0.75, F + 4.3 - 0.7 * n * n, z],
                        [0.75, F + 4.3 - 0.7 * n * n, z + 0.1],
                        0.05,
                        0.05,
                        mat.bark,
                        6,
                    ),
                );
            }
            g.add(
                door(0, 3.13, F + 0.1),
                window_(i, -1.35, F + 1.45, 3.1, 0.5, 0.7),
                window_(i, 1.35, F + 1.45, 3.1, 0.5, 0.7),
                window_(i, 1.96, F + 1.45, 0, 0.8, 0.7, Math.PI / 2),
                window_(i, -1.96, F + 1.45, 0, 0.8, 0.7, -Math.PI / 2),
            );
            for (let k = 0; k < 6; k++)
                g.add(
                    block(
                        1.5,
                        0.08,
                        0.3,
                        mat.planks,
                        0,
                        0.12 + k * 0.25,
                        5.85 - k * 0.3,
                        0.015,
                    ),
                );
            return g;
        },
        // Terrace Clans: clay blocks, each set back, with planted roofs and outside stairs
        (i) => {
            const g = new THREE.Group(),
                H = 2.9;
            [
                [7.8, 6.8, 0, 0],
                [5.4, 4.8, -0.95, -0.85],
                [3.1, 2.9, -1.7, -1.5],
            ].forEach(([w, d, x, z], k) => {
                const y = k * H,
                    m = k % 2 ? mat.clay2 : mat.clay,
                    b = new RoundedBoxGeometry(w, H + (k ? 0 : 1), d, 6, 0.22),
                    p = b.attributes.position;
                for (let q = 0; q < p.count; q++) {
                    const f = 1.03 - (p.getY(q) / H + 0.5) * 0.06;
                    p.setX(q, p.getX(q) * f);
                    p.setZ(q, p.getZ(q) * f);
                }
                g.add(
                    mesh(worn(b, 0.1), m, x, y + H / 2 - (k ? 0 : 0.5), z),
                    block(
                        w - 0.7,
                        0.3,
                        d - 0.7,
                        mat.turf,
                        x,
                        y + H + 0.02,
                        z,
                        0.1,
                    ),
                );
                for (const [a, c, e, f] of [
                    [w, 0.36, 0, d / 2 - 0.18],
                    [w, 0.36, 0, -d / 2 + 0.18],
                    [0.36, d, w / 2 - 0.18, 0],
                    [0.36, d, -w / 2 + 0.18, 0],
                ])
                    g.add(
                        block(a, 0.5, c, m, x + e, y + H + 0.14, z + f, 0.13),
                    );
                for (let q = -2; q <= 2; q++)
                    g.add(
                        pole(
                            [x + (q * w) / 5.6, y + H - 0.42, z + d / 2 - 0.3],
                            [x + (q * w) / 5.6, y + H - 0.42, z + d / 2 + 0.45],
                            0.09,
                            0.08,
                            mat.bark,
                            7,
                        ),
                    );
                for (let q = 0; q < 9; q++) {
                    const s = mesh(
                        worn(
                            new THREE.IcosahedronGeometry(around(0.34, 0.4), 2),
                            0.12,
                        ),
                        mat.turf,
                        x + (rand() - 0.5) * (w - 1.3),
                        y + H + 0.26,
                        z + (rand() - 0.5) * (d - 1.3),
                    );
                    s.scale.y = 0.75;
                    g.add(s);
                }
            });
            for (let k = 0; k < 11; k++)
                g.add(
                    block(
                        1.3,
                        0.3 + k * 0.27,
                        0.42,
                        mat.clay2,
                        3.05,
                        (0.3 + k * 0.27) / 2 - 0.1,
                        7.35 - k * 0.38,
                        0.06,
                    ),
                );
            g.add(
                door(-0.9, 3.45),
                window_(i, -2.6, 1.55, 3.42),
                window_(i, 1, 1.55, 3.42),
                window_(i, -2, H + 1.4, 1.55),
                window_(i, 0, H + 1.4, 1.55),
                window_(i, -1.7, H * 2 + 1.4, -0.05, 0.6, 0.8),
                window_(i, 3.9, 1.5, -1, 0.7, 0.9, Math.PI / 2),
                window_(i, -3.9, 1.5, 0.6, 0.7, 0.9, -Math.PI / 2),
            );
            return g;
        },
        // Saltwake: a pale tapering tower with a canvas fin that turns with the wind
        (i) => {
            const g = new THREE.Group(),
                T = 9;
            g.add(
                mesh(
                    worn(
                        new THREE.LatheGeometry(
                            [
                                [2.75, -1],
                                [2.7, 0],
                                [2.42, 2],
                                [2.16, 4],
                                [1.94, 6],
                                [1.8, 8],
                                [1.78, T],
                            ].map((p) => new THREE.Vector2(...p)),
                            28,
                        ),
                        0.05,
                    ),
                    mat.lime,
                ),
                mesh(
                    new THREE.CylinderGeometry(2.95, 3.1, 1.3, 20),
                    mat.rock,
                    0,
                    -0.35,
                    0,
                ),
                mesh(
                    new THREE.CylinderGeometry(2.25, 1.85, 0.4, 24),
                    mat.dark,
                    0,
                    T + 0.1,
                    0,
                ),
            );
            for (let k = 0; k < 14; k++) {
                const a = (k / 14) * 6.283;
                g.add(
                    pole(
                        [Math.cos(a) * 2.1, T + 0.3, Math.sin(a) * 2.1],
                        [Math.cos(a) * 2.14, T + 1.15, Math.sin(a) * 2.14],
                        0.05,
                        0.05,
                        mat.planks,
                        5,
                    ),
                );
            }
            const ring = mesh(
                new THREE.TorusGeometry(2.13, 0.06, 6, 28),
                mat.planks,
                0,
                T + 1.15,
                0,
            );
            ring.rotation.x = Math.PI / 2;
            const cap = mesh(
                new THREE.ConeGeometry(1.5, 1.2, 18),
                mat.planks,
                0,
                T + 0.9,
                0,
            );
            g.add(ring, cap);
            const fin = new THREE.Group();
            fin.add(
                pole([0, T, 0], [0, T + 8, 0], 0.15, 0.08, mat.dark),
                pole([0, T + 1.7, 0], [0.4, T + 1.9, 5.4], 0.1, 0.07, mat.dark),
            );
            fin.add(
                sheet(
                    (u, v) => {
                        const y = T + 7.7 - v * 5.8,
                            reach =
                                5.2 *
                                Math.sin(Math.min(1, v * 1.06) * 1.5) ** 1.1;
                        return [
                            Math.sin(u * 3.1) * 0.75 * v +
                                Math.sin(u * 14 + v * 5) * 0.035 +
                                0.38 * u * v,
                            y - u * 0.25 * v,
                            0.1 + u * reach,
                        ];
                    },
                    18,
                    22,
                    mat.sail,
                ),
            );
            for (let k = 1; k < 5; k++) {
                const v = k / 5;
                fin.add(
                    pole(
                        [0, T + 7.7 - v * 5.8, 0.1],
                        [
                            0.38 * v,
                            T + 7.5 - v * 5.9,
                            5.2 * Math.sin(v * 1.59) ** 1.1,
                        ],
                        0.035,
                        0.03,
                        mat.dark,
                        5,
                    ),
                );
            }
            fin.rotation.y = 0.9;
            g.add(
                fin,
                door(0, 2.55),
                window_(i, 0, 4.1, 2.12, 0.55, 0.8),
                window_(i, 0, 6.8, 1.88, 0.5, 0.75),
                window_(i, 2.32, 3.1, 0, 0.5, 0.8, Math.PI / 2),
                window_(i, -2.1, 5.2, 0, 0.5, 0.8, -Math.PI / 2),
            );
            return g;
        },
    ];

    // The beacon: three leaning legs, a glass cage, a hanging oil keg
    const flames = [];
    function beacon() {
        const g = new THREE.Group(),
            top = 13;
        for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI * 2) / 3 + 0.5,
                c = Math.cos(a),
                s = Math.sin(a),
                at = (y) => {
                    const r = 3.5 - (y / top) * 2.3;
                    return [c * r, y, s * r];
                };
            g.add(
                pole(at(-1), at(top), 0.32, 0.22, mat.bark, 11),
                mesh(
                    worn(new THREE.IcosahedronGeometry(0.8, 2), 0.2),
                    mat.rock,
                    c * 3.5,
                    0,
                    s * 3.5,
                ),
            );
            for (const y of [4, 8.2]) {
                const b = (k + 1) * ((Math.PI * 2) / 3) + 0.5,
                    r = 3.5 - (y / top) * 2.3;
                g.add(
                    pole(
                        at(y),
                        [Math.cos(b) * r, y + 0.2, Math.sin(b) * r],
                        0.11,
                        0.1,
                        mat.dark,
                        7,
                    ),
                );
            }
            for (const y of [3.9, 8.1, 12.4]) {
                const t = mesh(
                    new THREE.CylinderGeometry(0.32, 0.33, 0.24, 11),
                    mat.iron,
                );
                t.position.set(...at(y));
                g.add(t);
            }
        }
        g.add(
            mesh(
                new THREE.CylinderGeometry(2.1, 1.8, 0.28, 18),
                mat.planks,
                0,
                top,
                0,
            ),
            mesh(
                new THREE.TorusGeometry(2.08, 0.07, 6, 26).rotateX(Math.PI / 2),
                mat.iron,
                0,
                top + 0.1,
                0,
            ),
        );
        const keg = mesh(
            new THREE.LatheGeometry(
                [
                    [0, -1.25],
                    [0.6, -1.15],
                    [1.05, -0.6],
                    [1.18, 0],
                    [1.05, 0.6],
                    [0.6, 1.15],
                    [0, 1.25],
                ].map((p) => new THREE.Vector2(...p)),
                20,
            ),
            mat.planks,
            0,
            10.5,
            0,
        );
        g.add(keg);
        for (const [y, r] of [
            [-0.55, 1.1],
            [0, 1.2],
            [0.55, 1.1],
        ])
            g.add(
                mesh(
                    new THREE.TorusGeometry(r, 0.045, 5, 24).rotateX(
                        Math.PI / 2,
                    ),
                    mat.iron,
                    0,
                    10.5 + y,
                    0,
                ),
            );
        g.add(pole([0, 11.6, 0], [0, top, 0], 0.07, 0.07, mat.iron, 6));
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * 6.283;
            g.add(
                pole(
                    [Math.cos(a) * 1.4, top, Math.sin(a) * 1.4],
                    [Math.cos(a) * 1.34, top + 3, Math.sin(a) * 1.34],
                    0.055,
                    0.05,
                    mat.iron,
                    6,
                ),
            );
        }
        const glass = new THREE.Mesh(
            new THREE.CylinderGeometry(1.3, 1.36, 2.8, 8, 1, true),
            new THREE.MeshStandardMaterial({
                color: '#b9c9c4',
                transparent: true,
                opacity: 0.12,
                roughness: 0.06,
                side: THREE.DoubleSide,
                depthWrite: false,
            }),
        );
        glass.position.y = top + 1.5;
        glass.renderOrder = 3;
        g.add(
            glass,
            mesh(
                new THREE.LatheGeometry(
                    [
                        [0, 2.1],
                        [0.22, 1.9],
                        [0.3, 1.5],
                        [0.9, 0.75],
                        [2, 0.12],
                        [2.05, 0],
                        [1.8, 0],
                    ].map((p) => new THREE.Vector2(...p)),
                    20,
                ),
                mat.iron,
                0,
                top + 3,
                0,
            ),
            mesh(
                new THREE.CylinderGeometry(0.42, 0.55, 0.4, 14),
                mat.iron,
                0,
                top + 0.35,
                0,
            ),
        );
        for (let k = 0; k < 18; k++)
            g.add(
                pole(
                    [-0.28, 0.6 + k * 0.68, 0],
                    [0.28, 0.6 + k * 0.68, 0],
                    0.03,
                    0.03,
                    mat.bark,
                    5,
                ),
            );
        for (let k = g.children.length - 18; k < g.children.length; k++) {
            const c = g.children[k],
                y = c.position.y,
                r = 3.5 - (y / top) * 2.3 + 0.36;
            c.position.set(Math.cos(0.5) * r, y, Math.sin(0.5) * r);
            c.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), Math.PI / 2 - 0.5);
        }
        const u = { uT: flow, uK: { value: 1 } },
            fire = new THREE.ShaderMaterial({
                uniforms: u,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                vertexShader:
                    'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
                fragmentShader: `varying vec2 vU; uniform float uT, uK; float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
            void main(){ float y = vU.y / max(uK, .05), s = (n(vec2(vU.x * 3., y * 2.4 - uT * 3.)) - .5) * .32 * y, w = .27 * pow(max(1. - y, 0.), .6) * smoothstep(-.12, .22, y), d = abs(vU.x - .5 + s), a = smoothstep(w, w * .3, d) * step(y, 1.); vec3 c = mix(vec3(1., .30, .05), vec3(1., .74, .34), smoothstep(w, w * .1, d) * (1. - y * .6)); gl_FragColor = vec4(c * 9. * a, a) * step(.02, uK); }`,
            });
        for (let k = 0; k < 3; k++) {
            const p = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.3), fire);
            p.position.y = top + 1.65;
            p.rotation.y = (k * Math.PI) / 3;
            p.renderOrder = 4;
            g.add(p);
        }
        const light = new THREE.PointLight('#ffb067', 0, 75, 1.6);
        light.position.y = top + 1.9;
        g.add(light);
        flames.push({ u, light });
        return g;
    }

    // Merge all still parts of a settlement by material: hundreds of parts become a few draws
    function bake(groups) {
        const by = new Map(),
            still = new THREE.Group();
        for (const g of groups) {
            g.updateMatrixWorld(true);
            g.traverse((o) => {
                if (
                    !o.isMesh ||
                    o.material.isShaderMaterial ||
                    o.material.transparent
                )
                    return;
                let q = o.geometry.index
                    ? o.geometry.toNonIndexed()
                    : o.geometry.clone();
                for (const k of Object.keys(q.attributes))
                    if (k !== 'position' && k !== 'normal')
                        q.deleteAttribute(k);
                q.applyMatrix4(o.matrixWorld);
                q.setAttribute(
                    'uv',
                    new THREE.Float32BufferAttribute(
                        new Float32Array(q.attributes.position.count * 2),
                        2,
                    ),
                );
                (
                    by.get(o.material) || by.set(o.material, []).get(o.material)
                ).push(q);
                o.visible = false;
            });
        }
        for (const [m, list] of by) still.add(mesh(mergeGeometries(list), m));
        return still;
    }
    const blocked = yards.map((y) => [y.x, y.z, y.r + 1.2]);
    const smokeAt = [];
    SITES.forEach((s, i) => {
        const parts = [],
            put = (o, x, z, ry, y = land(x, z), k = 1) => {
                o.position.set(x, y, z);
                o.rotation.y = ry;
                o.scale.setScalar(k);
                scene.add(o);
                parts.push(o);
                return o;
            };
        put(beacon(), s.x, s.z, rand() * 6);
        s.houses.forEach((h, q) => {
            const o = HOUSE[i](i),
                face =
                    Math.atan2(s.x - s.side * 18 - h.x, s.z + 22 - h.z) +
                    (rand() - 0.5) * 0.7 +
                    (i === 0 ? 0.9 : 0);
            put(o, h.x, h.z, face, land(h.x, h.z), h.k);
            [
                [3.9, 2.6, barrel],
                [4.2, 3.4, barrel],
                [-4.6, 1, logs],
                [-3.4, 4.6, sacks],
            ].forEach(([a, b, make], n) => {
                if ((q + n) % 2) return;
                const c = Math.cos(face),
                    d = Math.sin(face),
                    x = h.x + (a * c + b * d) * h.k * 1.18,
                    z = h.z + (b * c - a * d) * h.k * 1.18;
                put(make(), x, z, face + (n === 2 ? 1.57 : rand()));
            });
            if (q % 2 === 0)
                smokeAt.push({
                    i,
                    x: h.x + (i === 0 ? -1.7 : 0),
                    y: land(h.x, h.z) + [8.2, 6.2, 9.4, 10.6][i] * h.k,
                    z: h.z - 1,
                });
        });
        // Landing stage
        const ax = s.x - s.side * 20,
            dir = -s.side;
        for (let k = 0; k < 24; k++) {
            const b = block(
                0.44,
                0.1,
                around(3, 0.04),
                mat.planks,
                0,
                0,
                0,
                0.015,
            );
            put(
                b,
                ax + dir * k * 0.5,
                s.z + 5 + (rand() - 0.5) * 0.08,
                (rand() - 0.5) * 0.04,
                0.95 + (rand() - 0.5) * 0.03,
            );
        }
        for (let k = 0; k < 5; k++)
            for (const z of [-1.4, 1.4])
                put(
                    pole(
                        [0, -4, 0],
                        [0, 1.5 + rand() * 0.4, 0],
                        0.16,
                        0.14,
                        mat.bark,
                    ),
                    ax + dir * (1 + k * 2.6),
                    s.z + 5 + z,
                    0,
                    0,
                );
        // Border posts: dark post, pale band, player colour
        const colours = ['#4c8df0', '#d6405b', '#f1efe6', '#b57be0'],
            paint = new THREE.MeshStandardMaterial({
                color: colours[i],
                roughness: 0.7,
            }),
            pale = new THREE.MeshStandardMaterial({
                color: '#d9d3c4',
                roughness: 0.8,
            });
        for (let k = 0; k < 24; k++) {
            const a = (k / 24) * 6.283,
                x = s.x + Math.cos(a) * 46,
                z = s.z + Math.sin(a) * 46;
            if (land(x, z) < 0.6) continue;
            const p = new THREE.Group();
            p.add(
                pole(
                    [0, -0.5, 0],
                    [(rand() - 0.5) * 0.16, 2.1, (rand() - 0.5) * 0.16],
                    0.16,
                    0.14,
                    mat.dark,
                ),
                mesh(
                    new THREE.CylinderGeometry(0.19, 0.19, 0.16, 10),
                    pale,
                    0,
                    1.6,
                    0,
                ),
                mesh(
                    new THREE.CylinderGeometry(0.2, 0.2, 0.42, 10),
                    paint,
                    0,
                    1.95,
                    0,
                ),
            );
            put(p, x, z, 0);
        }
        scene.add(bake(parts));
    });

    // Plants -----------------------------------------------------------------
    const picture = (w, h, draw) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        draw(c.getContext('2d'));
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        return t;
    };
    const needles = picture(256, 256, (c) => {
        c.lineCap = 'round';
        const twig = (x, y, a, l, d) => {
            const n = l / 4.2;
            for (let k = 0; k < n; k++) {
                const f = k / n,
                    px = x + Math.cos(a) * l * f,
                    py = y + Math.sin(a) * l * f;
                for (const s of [-1, 1]) {
                    const q = a + s * (0.75 + rand() * 0.35),
                        m =
                            (d ? 12 : 13) *
                            (1 - f * 0.45) *
                            (0.7 + rand() * 0.5);
                    c.strokeStyle = `hsl(${92 + rand() * 34} ${20 + rand() * 16}% ${19 + rand() * 19}%)`;
                    c.lineWidth = 1.7;
                    c.beginPath();
                    c.moveTo(px, py);
                    c.lineTo(px + Math.cos(q) * m, py + Math.sin(q) * m);
                    c.stroke();
                }
                if (!d && k % 5 === 3)
                    for (const s of [-1, 1])
                        twig(px, py, a + s * 0.8, 96 * (1 - f * 0.8), 1);
            }
            c.strokeStyle = '#3b2d22';
            c.lineWidth = d ? 1.5 : 3;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x + Math.cos(a) * l * 0.95, y + Math.sin(a) * l * 0.95);
            c.stroke();
        };
        twig(128, 250, -Math.PI / 2, 236, 0);
    });
    const leaves = picture(256, 256, (c) => {
        for (let k = 0; k < 110; k++) {
            const a = rand() * 6.28,
                r = Math.sqrt(rand()) * 104,
                x = 128 + Math.cos(a) * r,
                y = 128 + Math.sin(a) * r,
                l = 13 + rand() * 9;
            c.save();
            c.translate(x, y);
            c.rotate(rand() * 6.28);
            c.fillStyle = `hsl(${66 + rand() * 34} ${24 + rand() * 18}% ${22 + rand() * 20}%)`;
            c.beginPath();
            c.ellipse(0, 0, l, l * 0.42, 0, 0, 6.28);
            c.fill();
            c.strokeStyle = 'rgba(230,230,170,.25)';
            c.beginPath();
            c.moveTo(-l, 0);
            c.lineTo(l, 0);
            c.stroke();
            c.restore();
        }
    });
    const foliage = (map, sway) => {
        const m = new THREE.MeshStandardMaterial({
            map,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 0.85,
            envMapIntensity: 0.8,
        });
        m.onBeforeCompile = (s) => {
            s.uniforms.uT = flow;
            s.uniforms.uB = beacons;
            s.vertexShader = s.vertexShader
                .replace(
                    '#include <common>',
                    '#include <common>\nuniform float uT; varying vec3 vP;',
                )
                .replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>\n{ vec3 o = instanceMatrix[3].xyz; vP = o; float k = ${sway} * position.y * position.y; transformed.x += sin(uT * 1.1 + o.x * .11 + o.z * .07) * k; transformed.z += sin(uT * .8 + o.x * .05) * k * .6; }`,
                );
            s.fragmentShader = s.fragmentShader
                .replace(
                    '#include <common>',
                    '#include <common>\nuniform vec3 uB[4]; varying vec3 vP;',
                )
                .replace(
                    '#include <normal_fragment_begin>',
                    '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
                )
                .replace(
                    '#include <color_fragment>',
                    '#include <color_fragment>\nfloat kept = 0.; for (int i = 0; i < 4; i++) kept = max(kept, uB[i].z * (1. - smoothstep(44. * uB[i].z, 48. * uB[i].z + .1, distance(vP.xz, uB[i].xy)))); diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(.88, .98, 1.05), .35), diffuseColor.rgb * vec3(1.12, 1.05, .86), kept);',
                );
        };
        return m;
    };
    const cards = (list) => {
        const P = [],
            N = [],
            U = [],
            I = [];
        for (const { at, dir, up, w, l, n } of list) {
            const k = P.length / 3,
                s = new THREE.Vector3()
                    .crossVectors(dir, up)
                    .normalize()
                    .multiplyScalar(w / 2);
            for (const [a, b] of [
                [-1, 0],
                [1, 0],
                [1, 1],
                [-1, 1],
            ]) {
                P.push(
                    at.x + s.x * a + dir.x * l * b,
                    at.y + s.y * a + dir.y * l * b,
                    at.z + s.z * a + dir.z * l * b,
                );
                N.push(n.x, n.y, n.z);
                U.push((a + 1) / 2, b);
            }
            I.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
        g.setIndex(I);
        return g;
    };
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const pine = () => {
        const L = [];
        for (let k = 0; k < 210; k++) {
            const f = (k / 210) ** 0.82,
                y = 1.3 + f * 9.6,
                a = k * 2.399 + rand() * 0.7,
                c = Math.cos(a),
                t = Math.sin(a),
                l = ((1 - f) ** 0.8 * 2.7 + 0.4) * (0.62 + rand() * 0.62),
                drop = 0.42 - f * 0.75 + (rand() - 0.5) * 0.3,
                roll = (rand() - 0.5) * 1.5;
            L.push({
                at: V(c * 0.04, y, t * 0.04),
                dir: V(c, -drop, t).normalize(),
                up: V(-t * roll, 1, c * roll),
                w: l * 0.78,
                l,
                n: V(c, 0.55, t).normalize(),
            });
        }
        for (let k = 0; k < 4; k++)
            L.push({
                at: V(0, 10.2, 0),
                dir: V(
                    (rand() - 0.5) * 0.2,
                    1,
                    (rand() - 0.5) * 0.2,
                ).normalize(),
                up: V(Math.cos(k), 0, Math.sin(k)),
                w: 0.55,
                l: 1.3,
                n: V(0, 1, 0),
            });
        return cards(L);
    };
    const broad = () => {
        const L = [],
            lumps = Array.from({ length: 13 }, (_, k) => {
                const a = k * 2.4,
                    r = k ? 1 + rand() * 1.5 : 0;
                return V(Math.cos(a) * r, 4.6 + rand() * 3.1, Math.sin(a) * r);
            }),
            mid = V(0, 5.2, 0);
        for (const p of lumps)
            for (let k = 0; k < 24; k++) {
                const o = V(
                        rand() - 0.5,
                        rand() - 0.42,
                        rand() - 0.5,
                    ).normalize(),
                    at = p.clone().addScaledVector(o, 1 + rand() * 0.45),
                    d = V(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
                    s = 1.2 + rand() * 0.7;
                L.push({
                    at: at.clone().addScaledVector(d, -s / 2),
                    dir: d,
                    up: o,
                    w: s,
                    l: s,
                    n: at.clone().sub(mid).normalize().lerp(o, 0.4).normalize(),
                });
            }
        return cards(L);
    };
    const trunk = (h, r) =>
        worn(
            new THREE.CylinderGeometry(r * 0.25, r, h, 8, 5).translate(
                0,
                h / 2 - 0.3,
                0,
            ),
            0.06,
        );
    // Plants are split into 90 m squares, so squares outside the picture cost nothing
    const plant = (n, geo, stem, m, ok, size, tone, shade = true) => {
        const M = new THREE.Matrix4(),
            q = new THREE.Quaternion(),
            e = new THREE.Euler(),
            squares = new Map(),
            out = [];
        for (let t = 0, k = 0; t < n * 14 && k < n; t++) {
            const p = ok();
            if (!p) continue;
            const s = size();
            e.set((rand() - 0.5) * 0.09, rand() * 6.3, (rand() - 0.5) * 0.09);
            M.compose(
                V(p[0], land(p[0], p[1]) - 0.1, p[1]),
                q.setFromEuler(e),
                V(s, s * around(1, 0.16), s),
            );
            const id = Math.floor(p[0] / 90) + ',' + Math.floor(p[1] / 90);
            (squares.get(id) || squares.set(id, []).get(id)).push([
                M.clone(),
                tone(p),
            ]);
            k++;
        }
        for (const list of squares.values())
            for (const [g, mt] of [
                [geo, m],
                [stem, mat.bark],
            ]) {
                if (!g) continue;
                const o = new THREE.InstancedMesh(g, mt, list.length);
                list.forEach(([a, c], k) => {
                    o.setMatrixAt(k, a);
                    if (g === geo) o.setColorAt(k, c);
                });
                o.castShadow = shade;
                o.receiveShadow = true;
                o.computeBoundingSphere();
                scene.add(o);
                out.push(o);
            }
        return out;
    };
    const clear = (x, z, pad = 0) =>
        !blocked.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + pad) &&
        trodden(x, z) < 0.15;
    const wild =
        (lo, hi, dens, z0, z1, wide = 178) =>
        () => {
            const x = (rand() - 0.5) * 2 * wide,
                z = z0 + rand() * (z1 - z0),
                h = land(x, z);
            if (
                h < lo ||
                h > hi ||
                vn(x * 0.028 + 7, z * 0.028) < dens ||
                !clear(x, z, 2.5)
            )
                return null;
            const sl =
                Math.abs(land(x + 1.5, z) - h) + Math.abs(land(x, z + 1.5) - h);
            if (sl > 2.3) return null;
            for (const s of SITES) {
                const d = Math.hypot(x - s.x, z - s.z);
                if (
                    (d < 40 && rand() < 0.86) ||
                    (d < 62 && z > s.z + 12 && (x - s.x) * s.side < 14)
                )
                    return null;
            }
            return [x, z];
        };
    const tone = (c, k) => () =>
        new THREE.Color(c).multiplyScalar(around(1, k));
    const pineMat = foliage(needles, '.0011'),
        leafMat = foliage(leaves, '.0016');
    void [
        ...plant(
            1050,
            pine(),
            trunk(11, 0.24),
            pineMat,
            wild(2.2, 58, 0.42, -198, 30),
            () => around(1.02, 0.35),
            tone('#dfe8dc', 0.2),
        ),
        ...plant(
            420,
            broad(),
            trunk(6, 0.26),
            leafMat,
            wild(2, 40, 0.42, -40, 170),
            () => around(1, 0.3),
            tone('#e2e3c4', 0.22),
        ),
    ];
    const blade = (n, h, w) => {
        const P = [],
            N = [],
            C = [],
            I = [];
        for (let k = 0; k < n; k++) {
            const a = rand() * 6.283,
                x = (rand() - 0.5) * w,
                z = (rand() - 0.5) * w,
                l = h * (0.6 + rand() * 0.6),
                b = l * (0.2 + rand() * 0.4),
                t = 0.03 + h * 0.025,
                o = P.length / 3;
            for (let j = 0; j <= 2; j++) {
                const f = j / 2,
                    r = b * f * f,
                    y = l * f * (1 - f * 0.18),
                    q = t * (1 - f);
                for (const s of [-1, 1]) {
                    P.push(
                        x + Math.cos(a) * r - Math.sin(a) * q * s,
                        y,
                        z + Math.sin(a) * r + Math.cos(a) * q * s,
                    );
                    N.push(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35);
                    const c = 0.35 + f * 0.75;
                    C.push(c, c * 0.96, c * (0.72 - f * 0.1));
                }
                if (j)
                    I.push(
                        o + j * 2 - 2,
                        o + j * 2 - 1,
                        o + j * 2,
                        o + j * 2,
                        o + j * 2 - 1,
                        o + j * 2 + 1,
                    );
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        g.setAttribute(
            'uv',
            new THREE.Float32BufferAttribute(
                new Float32Array((P.length / 3) * 2),
                2,
            ),
        );
        g.setIndex(I);
        return g;
    };
    const grassMat = foliage(null, '.05');
    grassMat.alphaTest = 0;
    grassMat.vertexColors = true;
    const nearSite = (r, lo, hi) => () => {
        const s = SITES[(rand() * 4) | 0],
            a = rand() * 6.283,
            d = Math.sqrt(rand()) * r,
            x = s.x + Math.cos(a) * d,
            z = s.z + Math.sin(a) * d,
            h = land(x, z);
        return h < lo ||
            h > hi ||
            trodden(x, z) > 0.3 ||
            yards.some((y) => Math.hypot(y.x - x, y.z - z) < 4)
            ? null
            : [x, z];
    };
    const low = [
        ...plant(
            24000,
            blade(8, 0.46, 1.05),
            null,
            grassMat,
            nearSite(62, 1.3, 26),
            () => around(1, 0.45),
            tone('#6d7440', 0.25),
            false,
        ),
        ...plant(
            5200,
            blade(11, 2, 1),
            null,
            grassMat,
            () => {
                const z = -190 + rand() * 340,
                    s = rand() < 0.5 ? -1 : 1,
                    x = riverX(z) + s * (9 + zone(z) * 9 + rand() * 9),
                    h = land(x, z);
                return h < -0.45 ||
                    h > 0.85 ||
                    vn(x * 0.07, z * 0.07) < 0.42 ||
                    SITES.some((q) => Math.abs(z - q.z - 5) < 4)
                    ? null
                    : [x, z];
            },
            () => around(1, 0.35),
            tone('#978a55', 0.22),
            false,
        ),
        ...plant(
            1500,
            broad().scale(0.3, 0.22, 0.3).translate(0, -0.5, 0),
            null,
            leafMat,
            wild(1.4, 40, 0.3, -190, 165),
            () => around(1, 0.5),
            tone('#cfd0a4', 0.3),
        ),
    ];
    const boulder = worn(new THREE.IcosahedronGeometry(1, 4), 0.42);
    {
        const m = new THREE.InstancedMesh(boulder, mat.rock, 460),
            M = new THREE.Matrix4();
        let k = 0;
        for (let t = 0; t < 9000 && k < 460; t++) {
            const x = (rand() - 0.5) * 340,
                z = -196 + rand() * 370,
                h = land(x, z);
            if (
                h < -0.7 ||
                h > 40 ||
                !clear(x, z, 1) ||
                (h > 1.6 && vn(x * 0.05, z * 0.05 + 40) < 0.62)
            )
                continue;
            const s = 0.3 + rand() ** 3 * 1.9;
            M.compose(
                V(x, h - s * 0.25, z),
                new THREE.Quaternion().setFromEuler(
                    new THREE.Euler(rand() * 6, rand() * 6, rand() * 6),
                ),
                V(s * around(1.1, 0.3), s * 0.8, s),
            );
            m.setMatrixAt(k++, M);
        }
        m.count = k;
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        scene.add(m);
    }

    // Boat and people --------------------------------------------------------
    const boat = new THREE.Group();
    boat.add(
        sheet(
            (u, v) => {
                const z = v * 2 - 1,
                    a = (u * 2 - 1) * 1.5,
                    w = 1.25 * (1 - Math.abs(z) ** 2.8),
                    rise = Math.abs(z) ** 3 * 0.7;
                return [
                    Math.sin(a) * w,
                    0.62 - Math.cos(a) * 1.05 * (1 - z ** 4 * 0.6) + rise,
                    z * 4.2,
                ];
            },
            14,
            26,
            mat.dark,
            0.07,
        ),
    );
    for (const z of [-2.2, -0.4, 1.5])
        boat.add(block(2.1, 0.08, 0.36, mat.planks, 0, 0.42, z, 0.02));
    boat.add(pole([0, 0, 2.6], [0.05, 2.7, 2.7], 0.06, 0.04, mat.bark));
    for (const [x, z] of [
        [-0.35, -1.3],
        [0.35, -1.2],
        [0, 0.5],
    ]) {
        const b = barrel();
        b.position.set(x, 0, z);
        boat.add(b);
    }
    const lamp = mesh(
        new THREE.SphereGeometry(0.13, 10, 8),
        new THREE.MeshStandardMaterial({
            color: '#100',
            emissive: '#ffab4a',
            emissiveIntensity: 5,
        }),
        0.05,
        2.65,
        2.75,
    );
    lamp.castShadow = false;
    boat.add(lamp);
    scene.add(boat);
    const cloth = (tint) =>
            dyed('rough_linen', tint, { metres: 0.4, local: true }),
        skin = new THREE.MeshStandardMaterial({
            color: '#a9785c',
            roughness: 0.55,
        }),
        hair = new THREE.MeshStandardMaterial({
            color: '#2e2118',
            roughness: 0.8,
        });
    const makers = [
        ['#6f7f86', '#4a4038', 1, 0],
        ['#8a6f45', '#3d3b34', 0, 3],
        ['#7d4c3c', '#4b4a42', 1, 5],
    ].map(([a, b, hood, sd]) =>
        person(
            { skin, hair, coat: cloth(a), trousers: cloth(b) },
            { hood: !!hood, seed: sd, detail: 2.4 },
        ),
    );
    const walkers = [];
    SITES.forEach((s, i) => {
        for (let k = 0; k < 6; k++) {
            const root = clone(makers[(k + i) % 3].root),
                bones = {};
            root.traverse((o) => {
                if (o.isBone) bones[o.name] = o;
            });
            const h = s.houses[k % 5];
            const load = k % 2 ? barrel() : null;
            if (load) {
                load.scale.setScalar(0.62);
                load.position.set(0, -0.02, 0.32);
                bones.chest.add(load);
            }
            scene.add(root);
            walkers.push({
                root,
                bones,
                load,
                a: V(h.x + (s.x - h.x) * 0.22, 0, h.z + (s.z - h.z) * 0.22),
                b:
                    k === 5
                        ? V(s.x - s.side * 24, 0, s.z + 5)
                        : V(
                              s.x + (h.x - s.x) * 0.2,
                              0,
                              s.z + (h.z - s.z) * 0.2,
                          ),
                at: rand(),
                v: around(1.15, 0.2),
                hip: bones.hips.position.y,
            });
        }
    });
    const walk = (w, dt) => {
        const len = w.a.distanceTo(w.b);
        w.at = (w.at + (dt * w.v) / len / 2) % 1;
        const back = w.at > 0.5,
            f = back ? 2 - w.at * 2 : w.at * 2,
            x = w.a.x + (w.b.x - w.a.x) * f,
            z = w.a.z + (w.b.z - w.a.z) * f,
            t = (f * len * Math.PI) / 0.7,
            b = w.bones;
        w.root.position.set(x, land(x, z), z);
        w.root.rotation.y =
            Math.atan2(w.b.x - w.a.x, w.b.z - w.a.z) + (back ? Math.PI : 0);
        for (const [k, p] of [
            ['L', 0],
            ['R', Math.PI],
        ]) {
            b['leg' + k].rotation.x = -Math.sin(t + p) * 0.45;
            b['shin' + k].rotation.x = Math.max(0, Math.sin(t + p + 0.9)) * 0.8;
            b['arm' + k].rotation.x = w.load ? -0.75 : Math.sin(t + p) * 0.38;
            b['fore' + k].rotation.x = w.load ? -0.75 : -0.2;
        }
        b.hips.position.y = w.hip - Math.abs(Math.sin(t)) * 0.02;
        b.spine.rotation.x = w.load ? -0.03 : 0.06;
        b.chest.rotation.y = Math.sin(t) * 0.08;
    };

    // Smoke --------------------------------------------------------------------
    const puff = picture(128, 128, (c) => {
        const d = c.createImageData(128, 128);
        for (let y = 0; y < 128; y++)
            for (let x = 0; x < 128; x++) {
                const r = Math.hypot(x - 64, y - 64) / 64,
                    n =
                        vn(x * 0.06, y * 0.06) * 0.6 +
                        vn(x * 0.14, y * 0.14) * 0.4;
                d.data.set(
                    [
                        255,
                        255,
                        255,
                        255 *
                            Math.max(0, Math.min(1, (1 - r) * 1.8)) *
                            ss(0.25, 0.8, n),
                    ],
                    (y * 128 + x) * 4,
                );
            }
        c.putImageData(d, 0, 0);
    });
    const smokes = smokeAt.flatMap((s) =>
        Array.from({ length: 13 }, (_, k) => {
            const o = new THREE.Sprite(
                new THREE.SpriteMaterial({
                    map: puff,
                    transparent: true,
                    depthWrite: false,
                    color: '#9aa0a3',
                    rotation: rand() * 6,
                }),
            );
            o.renderOrder = 6;
            scene.add(o);
            return { o, s, p: k / 13, spin: rand() - 0.5 };
        }),
    );

    // Light through the day -----------------------------------------------------
    // Sky photographs hold no beacons, so every hour also says how strongly lamps read
    const HOURS = {
        Dawn: {
            slug: 'kloofendal_misty_morning_puresky',
            to: 0.35,
            sun: 4.2,
            light: 0.9,
            back: 0.9,
            dark: 0.35,
            fog: 0.0018,
            top: 22,
            exposure: 1.55,
            contrast: 1.24,
        },
        Day: {
            slug: 'kloofendal_48d_partly_cloudy_puresky',
            to: 1.15,
            sun: 4.2,
            light: 1,
            back: 0.85,
            dark: 0.03,
            fog: 0.0006,
            top: 90,
            exposure: 1.3,
            contrast: 1.12,
        },
        Dusk: {
            slug: 'belfast_sunset_puresky',
            to: 2.75,
            sun: 2.8,
            light: 0.95,
            back: 0.75,
            dark: 0.6,
            fog: 0.001,
            top: 60,
            exposure: 1.25,
            contrast: 1.16,
        },
        Night: {
            slug: 'kloppenheim_02_puresky',
            to: 2,
            sun: 0.5,
            light: 0.24,
            back: 0.15,
            dark: 1,
            fog: 0.0008,
            top: 40,
            exposure: 1.2,
            contrast: 1.12,
            moon: true,
        },
    };
    let look,
        sun,
        settle = 0,
        dark = 0.75,
        turn = 0;
    const loaded = {};
    async function setHour(name) {
        const h = HOURS[name],
            mine = ++turn;
        if (!h) return;
        if (!loaded[name]) {
            const keep = [
                scene.environment,
                scene.background,
                scene.environmentRotation.clone(),
                scene.backgroundRotation.clone(),
                scene.environmentIntensity,
                scene.backgroundIntensity,
            ];
            const s = await sky(scene, h.slug, {
                to: h.to,
                sunPower: h.sun,
                light: h.light,
                back: h.back,
                shadow: 95,
                map: 4096,
            });
            s.visible = false;
            if (h.moon) s.color.set('#9fc0ff');
            loaded[name] = {
                s,
                set: [
                    scene.environment,
                    scene.environmentRotation.clone(),
                    scene.environmentIntensity,
                    scene.backgroundIntensity,
                ],
            };
            if (keep[0]) {
                [
                    scene.environment,
                    scene.background,
                    ,
                    ,
                    scene.environmentIntensity,
                    scene.backgroundIntensity,
                ] = keep;
                scene.environmentRotation.copy(keep[2]);
                scene.backgroundRotation.copy(keep[3]);
            }
        }
        if (mine !== turn) return;
        const { s, set } = loaded[name];
        if (sun) {
            sun.visible = false;
            sun.castShadow = false;
        }
        sun = s;
        sun.visible = sun.castShadow = true;
        scene.environment = scene.background = set[0];
        scene.environmentRotation.copy(set[1]);
        scene.backgroundRotation.copy(set[1]);
        scene.environmentIntensity = set[2];
        scene.backgroundIntensity = set[3];
        dark = h.dark;
        const o = {
            lamp: sun,
            ring: sun.ring,
            fog: h.fog,
            fogTop: h.top,
            fogColor: '#ffffff',
            exposure: h.exposure,
            contrast: h.contrast,
            flare: 0,
            aoSize: 1.3,
            ao: 1,
            bloom: 0.13,
            saturation: 1.02,
            shaft: 0.7,
            vignette: 0.24,
            grain: 0.025,
            steps: 12,
            fill: 0.7,
        };
        if (look) Object.assign(look.o, o);
        else look = new Look(renderer, scene, camera, o);
        settle = performance.now() + 4000;
        renderer.shadowMap.needsUpdate = true;
        onTime(name);
    }

    // Camera and loop --------------------------------------------------------------
    const orbit = new OrbitControls(camera, canvas);
    Object.assign(orbit, {
        enablePan: false,
        enableZoom: false,
        minPolarAngle: 0.75,
        maxPolarAngle: 1.36,
        enableDamping: !calm,
    });
    let cur = 2,
        fly = null;
    const view = () => {
        const s = SITES[cur],
            slim = camera.aspect < 0.9;
        return {
            t: V(s.x + s.side * (slim ? 6 : 12), slim ? 2 : 7, s.z - 2),
            p: V(
                s.x - s.side * (slim ? 62 : 48),
                slim ? 56 : 27,
                s.z + (slim ? 78 : 62),
            ),
        };
    };
    const go = (i, jump = calm) => {
        cur = i;
        const e = view();
        if (jump) {
            camera.position.copy(e.p);
            orbit.target.copy(e.t);
        } else
            fly = {
                p: camera.position.clone(),
                t: orbit.target.clone(),
                e,
                at: performance.now(),
            };
    };
    const size = () => {
        const r = canvas.parentElement.getBoundingClientRect();
        renderer.setSize(r.width, r.height, false);
        camera.aspect = r.width / r.height;
        camera.updateProjectionMatrix();
    };
    addEventListener('resize', () => {
        size();
        go(cur, true);
    });
    size();
    go(2, true);
    await Promise.all([setHour('Dusk'), ready()]);
    renderer.shadowMap.autoUpdate = false;
    settle = performance.now() + 4000;
    let last = performance.now(),
        n = 0,
        clock = 0,
        slow = 0;
    const stats = { fps: 0, frames: 0, step: 0 };
    renderer.setAnimationLoop((now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        clock += now - last;
        last = now;
        if (!calm) flow.value += dt;
        if (++n === 60) {
            stats.fps = Math.round(60000 / clock);
            n = clock = 0;
            if (
                stats.frames > 150 &&
                stats.fps < 45 &&
                document.visibilityState === 'visible'
            ) {
                if (now > settle && ++slow >= 3 && stats.step < 4) {
                    slow = 0;
                    stats.step++;
                    if (stats.step === 1) renderer.setPixelRatio(1);
                    if (stats.step === 2) look.o.steps = 6;
                    if (stats.step === 3)
                        for (const o of low) o.count = (o.count / 2) | 0;
                    if (stats.step === 4) renderer.setPixelRatio(0.8);
                    size();
                }
            } else slow = 0;
        }
        SITES.forEach((s, i) => {
            const to = s.lit ? 1 : 0;
            s.glow = calm
                ? to
                : Math.max(
                      0,
                      Math.min(1, s.glow + Math.sign(to - s.glow) * (dt / 1.2)),
                  );
            if (Math.abs(to - s.glow) < 0.005) s.glow = to;
            beacons.value[i].z = s.glow;
            const f = calm ? 1 : 0.88 + vn(flow.value * 8, i * 9) * 0.24;
            flames[i].u.uK.value = s.glow;
            flames[i].light.intensity = s.glow * f * (30 + dark * 620);
            panes[i].emissiveIntensity = s.glow * dark * 2.4;
        });
        if (!calm || stats.frames < 2) for (const w of walkers) walk(w, dt);
        for (const q of smokes) {
            const a = calm ? q.p : (flow.value * 0.085 + q.p) % 1,
                k = 0.8 + a * 5.2;
            q.o.position.set(
                q.s.x + a * a * 9 + Math.sin(a * 7 + q.p * 9) * 0.4,
                q.s.y + a * 13,
                q.s.z - a * 3,
            );
            q.o.scale.set(k, k, 1);
            q.o.material.rotation += q.spin * dt * 0.3;
            q.o.material.opacity =
                SITES[q.s.i].glow *
                0.3 *
                ss(0, 0.12, a) *
                (1 - a) *
                (1 - dark * 0.45);
            q.o.material.color.setScalar(0.62 - dark * 0.42);
        }
        const bz = calm ? 62 : -150 + ((flow.value * 2.2 + 190) % 290),
            bx = riverX(bz) + 3;
        boat.position.set(bx, 0.05 + Math.sin(flow.value * 1.3) * 0.05, bz);
        boat.rotation.set(
            Math.sin(flow.value) * 0.012,
            Math.atan2(riverX(bz + 2) + 3 - bx, 2),
            Math.sin(flow.value * 0.8) * 0.025,
        );
        if (fly) {
            let k = Math.min(1, (now - fly.at) / 2200);
            k = k * k * (3 - 2 * k);
            camera.position.lerpVectors(fly.p, fly.e.p, k);
            camera.position.y += Math.sin(k * Math.PI) * 12;
            orbit.target.lerpVectors(fly.t, fly.e.t, k);
            if (k === 1) fly = null;
        }
        orbit.update();
        const floor = land(camera.position.x, camera.position.z) + 6;
        if (camera.position.y < floor) camera.position.y = floor;
        sun.follow(orbit.target);
        if (fly || stats.frames % 3 === 0)
            renderer.shadowMap.needsUpdate = true;
        look.render();
        stats.frames++;
    });
    return {
        SITES,
        HOURS: Object.keys(HOURS),
        setHour,
        go,
        stats,
        renderer,
        get look() {
            return look;
        },
        scene,
        camera,
        toggle: (i) => (SITES[i].lit = !SITES[i].lit),
    };
}
