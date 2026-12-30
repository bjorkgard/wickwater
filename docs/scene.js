// Wickwater realistic look study. One unit is one meter. The kit in ./kit comes from the "make it realistic" guide (free to use).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { sky, surface, ready, Look } from './kit/look.js';
import {
    block,
    dent,
    dice,
    glow,
    place,
    pole,
    setGlow,
    sheet,
    stuff,
} from './kit/parts.js';
import * as romans from './kit/peoples/romans.js';
import * as vikings from './kit/peoples/vikings.js';
import * as japanese from './kit/peoples/japanese.js';
import * as nubians from './kit/peoples/nubians.js';
import * as goods from './kit/goods.js';
import { PEOPLES } from './kit/clothes.js';
import { reach, stand, stride } from './kit/person.js';
import { banner, borderPost, flag, wind } from './kit/markers.js';
import { oldBeacon } from './kit/old-beacon.js';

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
    const TERRACES = [-84, -16];
    function height(x, z) {
        const t = zone(z),
            w = 11 + t * 9,
            d = Math.abs(x - riverX(z)) + (vn(x * 0.09, z * 0.09) - 0.5) * 5;
        const hill = ss(w + 34, w + 150, d);
        let h = -3.4 + ss(w - 5, w + 6, d) * 4.6 + ss(w + 4, w + 40, d) * 2.6;
        h +=
            hill *
            (20 + 44 * (1 - t) ** 1.3) *
            // Low dunes around the river mouth
            (1 - 0.75 * ss(72, 98, z)) *
            (0.55 + vn(x * 0.012, z * 0.012) * 0.9);
        h +=
            (vn(x * 0.05, z * 0.05) - 0.5) * (1 + hill * 9) * ss(w, w + 14, d) +
            (vn(x * 0.21, z * 0.21) - 0.5) * 0.7 * ss(w, w + 10, d);
        const step =
            ss(TERRACES[0], TERRACES[0] + 14, z) *
            (1 - ss(TERRACES[1], TERRACES[1] + 16, z)) *
            ss(w + 36, w + 48, d);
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

    // Peoples ------------------------------------------------------------------
    // Nodes are 4 m apart, as in the game: [q, r] is a node, r counts southward
    const ROW = 3.4641,
        TURN = Math.PI / 6;
    // Where houses, flags and roads lie, in nodes. The first road, down to the river, is a donkey road
    const LAYOUT = {
        wide: {
            houses: [
                ['medium', 3, 0],
                ['small', -3, 2],
                ['small', -4, -1],
                ['medium', 2, -4],
            ],
            flags: [
                [0, 1],
                [3, 1],
                [-3, 3],
                [-4, 0],
                [2, -3],
            ],
            roads: [
                [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], 'stage'],
                [
                    [0, 1],
                    [-1, 2],
                    [-2, 3],
                    [-3, 3],
                ],
                [
                    [0, 1],
                    [0, 2],
                    [0, 3],
                    [0, 4],
                    [0, 5],
                    [-1, 6],
                ],
                [
                    [2, 1],
                    [2, 0],
                    [2, -1],
                    [2, -2],
                    [2, -3],
                ],
                [
                    [-3, 3],
                    [-4, 3],
                    [-4, 2],
                    [-4, 1],
                    [-4, 0],
                ],
            ],
        },
        close: {
            houses: [
                ['small', 3, 0],
                ['medium', -3, 2],
                ['small', -2, -3],
            ],
            flags: [
                [0, 1],
                [3, 1],
                [-3, 3],
                [-2, 0],
                [-2, -2],
                [-1, 4],
            ],
            roads: [
                [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], 'stage'],
                [
                    [0, 1],
                    [-1, 2],
                    [-2, 3],
                    [-3, 3],
                ],
                [
                    [0, 1],
                    [0, 2],
                    [-1, 3],
                    [-1, 4],
                    [-2, 5],
                    [-2, 6],
                ],
                [
                    [3, 1],
                    [3, 2],
                    [3, 3],
                    [2, 4],
                    [1, 5],
                ],
                [
                    [-1, 2],
                    [-1, 1],
                    [-2, 1],
                    [-2, 0],
                    [-2, -1],
                    [-2, -2],
                ],
            ],
        },
    };
    const SITES = [
        {
            people: 'Romans',
            place: 'Alba Ford',
            plan: 'wide',
            player: 'woad',
            make: romans,
            wear: PEOPLES.romans,
            z: 38,
            text: 'Boxes with low tiled roofs, one taller than the next. They settle on mild, green land.',
        },
        {
            people: 'Vikings',
            place: 'Stone Ness',
            plan: 'close',
            player: 'madder',
            make: vikings,
            wear: PEOPLES.vikings,
            z: -128,
            text: 'A roof like the back of a longship. They live between the pines and the snow.',
        },
        {
            people: 'Japanese',
            place: 'Nine Steps',
            plan: 'wide',
            player: 'heather',
            make: japanese,
            wear: PEOPLES.japanese,
            z: -44,
            text: 'Wide roofs with raised corners, and daylight under the floor. Steep, wooded land behind.',
        },
        {
            people: 'Nubians',
            place: 'Low Palms',
            plan: 'close',
            player: 'bone',
            make: nubians,
            wear: PEOPLES.nubians,
            z: 116,
            text: 'Thick clay walls that end in round vaults. Dry sand, with a green strip by the river.',
        },
    ];
    // Walls of each building, [width, depth], and how far its flag stands from its middle
    const SIZE = {
        romans: { headquarters: [7.4, 5], medium: [4.8, 3.2], small: [3.6, 3] },
        vikings: {
            headquarters: [8.6, 4.2],
            medium: [3.2, 3.6],
            small: [2.8, 3],
        },
        japanese: {
            headquarters: [7.6, 5.2],
            medium: [3.4, 2.9],
            small: [2.6, 2.2],
        },
        nubians: {
            headquarters: [7.6, 5],
            medium: [4.8, 3.2],
            small: [3.4, 3.2],
        },
    };
    const segment = (px, pz, a, b) => {
        const dx = b[0] - a[0],
            dz = b[1] - a[1],
            t = Math.min(
                1,
                Math.max(
                    0,
                    ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz),
                ),
            );
        return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
    };
    for (const s of SITES) {
        const d = dice(s.z + 200);
        s.x = riverX(s.z) - (11 + zone(s.z) * 9 + 29);
        const node = (q, r) => [s.x + 4 * (q + r / 2), s.z + ROW * r];
        s.houses = [['headquarters', 0, 0], ...LAYOUT[s.plan].houses].map(
            ([kind, q, r], i) => {
                const [x, z] = node(q, r),
                    big = kind === 'headquarters',
                    [w, l] = SIZE[s.people.toLowerCase()][kind];
                // A headquarters covers four nodes: its middle lies west and north of its own
                return {
                    kind,
                    x: x - (big ? 1 : 0),
                    z: z - (big ? 1.73 : 0),
                    w,
                    l,
                    seed: i + 1,
                };
            },
        );
        // Where the road meets the river
        let bank = s.x + 20;
        while (height(bank, s.z + ROW) > 0.75 && bank < s.x + 60) bank += 0.25;
        s.stage = [bank - 0.6, s.z + ROW + 0.4];
        s.roads = LAYOUT[s.plan].roads.map((list, i) => {
            const P = list.map((n, k) => {
                    const [x, z] = n === 'stage' ? s.stage : node(...n),
                        free = k && k < list.length - 1 ? 0.35 : 0;
                    return new THREE.Vector3(
                        x + (d() - 0.5) * free,
                        0,
                        z + (d() - 0.5) * free,
                    );
                }),
                curve = new THREE.CatmullRomCurve3(P, false, 'centripetal'),
                n = Math.ceil(curve.getLength() / 0.5);
            return {
                donkey: i === 0,
                points: curve.getSpacedPoints(n).map((p) => [p.x, p.z]),
            };
        });
        s.flags = LAYOUT[s.plan].flags.map((n) => node(...n));
        s.border = 23;
    }
    // One old beacon, on open ground between two peoples
    const BEACON = { z: 77 };
    BEACON.x = riverX(BEACON.z) - (11 + zone(BEACON.z) * 9 + 24);
    // A meadow on the other bank, where one man and one woman of each people stand side by side
    const MEADOW = { z: 4 };
    MEADOW.x = riverX(MEADOW.z) + (11 + zone(MEADOW.z) * 9 + 13);

    /** Distance from a point to the walls of a house: below 0 inside. */
    const walls = (h, x, z) => {
        const c = Math.cos(TURN),
            n = Math.sin(TURN),
            dx = x - h.x,
            dz = z - h.z,
            a = Math.abs(dx * c - dz * n) - h.w / 2,
            b = Math.abs(dx * n + dz * c) - h.l / 2;
        return (
            Math.hypot(Math.max(a, 0), Math.max(b, 0)) +
            Math.min(Math.max(a, b), 0)
        );
    };
    // Roads and yards, drawn once on a picture of the valley: red = distance to a road, green = donkey road, blue = trodden yard
    const MAP = { x: -180, z: -200, w: 360, l: 400, k: 5 },
        REACH = 2.5,
        roads = new Uint8Array(MAP.w * MAP.k * MAP.l * MAP.k * 4);
    for (let i = 0; i < roads.length; i += 4) roads[i] = roads[i + 3] = 255;
    const draw = (x0, x1, z0, z1, fn) => {
        for (
            let j = Math.floor((z0 - MAP.z) * MAP.k);
            j <= (z1 - MAP.z) * MAP.k;
            j++
        )
            for (
                let i = Math.floor((x0 - MAP.x) * MAP.k);
                i <= (x1 - MAP.x) * MAP.k;
                i++
            )
                if (i >= 0 && j >= 0 && i < MAP.w * MAP.k && j < MAP.l * MAP.k)
                    fn(
                        MAP.x + (i + 0.5) / MAP.k,
                        MAP.z + (j + 0.5) / MAP.k,
                        (j * MAP.w * MAP.k + i) * 4,
                    );
    };
    const near1 = (q, v, donkey) => {
        const e = Math.min(255, (v / REACH) * 255);
        if (e < roads[q]) {
            roads[q] = e;
            roads[q + 1] = donkey ? 255 : 0;
        }
    };
    for (const s of SITES) {
        // The donkey road last, so it lies on top where two meet
        for (const r of [...s.roads].reverse())
            for (let i = 1; i < r.points.length; i++) {
                const a = r.points[i - 1],
                    b = r.points[i];
                draw(
                    Math.min(a[0], b[0]) - REACH,
                    Math.max(a[0], b[0]) + REACH,
                    Math.min(a[1], b[1]) - REACH,
                    Math.max(a[1], b[1]) + REACH,
                    (x, z, q) => near1(q, segment(x, z, a, b), r.donkey),
                );
            }
        // A round trodden patch, 2 m across, at each flag
        for (const [fx, fz] of s.flags)
            draw(fx - 2, fx + 2, fz - 2, fz + 2, (x, z, q) => {
                const v = 1 - ss(0.75, 1.35, Math.hypot(x - fx, z - fz));
                roads[q + 2] = Math.max(roads[q + 2], v * 255);
            });
        for (const h of s.houses) {
            // The way from the door to the flag
            const far = h.kind === 'headquarters' ? 6 : 4,
                a = [h.x, h.z],
                b = [h.x + Math.sin(TURN) * far, h.z + Math.cos(TURN) * far];
            draw(h.x - 8, h.x + 8, h.z - 8, h.z + 8, (x, z, q) => {
                const v = Math.max(
                    0.8 * (1 - ss(0.2, 1.5, walls(h, x, z))),
                    0.95 * (1 - ss(0.45, 1.15, segment(x, z, a, b))),
                );
                roads[q + 2] = Math.max(roads[q + 2], v * 255);
            });
        }
    }
    const roadMap = new THREE.DataTexture(roads, MAP.w * MAP.k, MAP.l * MAP.k);
    roadMap.magFilter = roadMap.minFilter = THREE.LinearFilter;
    roadMap.needsUpdate = true;
    /** Trodden ground: 1 on roads and yards, 0 in the wild. */
    function trodden(x, z) {
        const i = Math.floor((x - MAP.x) * MAP.k),
            j = Math.floor((z - MAP.z) * MAP.k);
        if (i < 0 || j < 0 || i >= MAP.w * MAP.k || j >= MAP.l * MAP.k)
            return 0;
        const q = (j * MAP.w * MAP.k + i) * 4;
        return Math.max(
            1 -
                ss(
                    0.55,
                    1.05,
                    (roads[q] / 255) * REACH - (roads[q + 1] ? 0.3 : 0),
                ),
            roads[q + 2] / 255,
        );
    }
    // Level the ground under each building, the beacon and the meadow, so that everything stands on it
    const yards = [
        ...SITES.flatMap((s) =>
            s.houses.map((h) => ({
                x: h.x,
                z: h.z,
                r: h.kind === 'headquarters' ? 5.6 : 3.4,
                soft: 4.5,
            })),
        ),
        { ...BEACON, r: 5, soft: 9 },
        { ...MEADOW, r: 6, soft: 8 },
    ];
    for (const y of yards) y.h = Math.max(1.15, height(y.x, y.z));
    const land = (x, z) => {
        let h = height(x, z);
        for (const y of yards) {
            const d = Math.hypot(x - y.x, z - y.z);
            if (d < y.r + y.soft)
                h += (y.h - h) * (1 - ss(y.r - 0.6, y.r + y.soft, d));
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
    const scan = (slug) => ({ value: surface(slug).map });
    const uniforms = {
        tRock: scan('rock_face_03'),
        tMud: scan('brown_mud_leaves_01'),
        tDry: scan('withered_grass'),
        tSand: scan('sand_01'),
        tRoad: { value: roadMap },
    };
    const ground = surface('sparse_grass', {
        metres: 3.2,
        bump: 1.1,
        vary: 0.5,
        uniforms,
        key: 'land',
        hook: {
            pars: 'uniform sampler2D tRock, tMud, tDry, tSand, tRoad; float sandy;',
            color: `{ float n = vn(vWp.xz * .05) * .6 + vn(vWp.xz * .4) * .4, up = normalize(vWn).y, big = smoothstep(120., 420., length(vWp.xz));
                vec3 g = diffuseColor.rgb * mix(vec3(.62, .78, .42), vec3(.5, .62, .4), big);
                g = mix(g, tri(tDry).rgb * vec3(.66, .68, .44), smoothstep(.3, .85, vn(vWp.xz * .09) * .4 + vn(vWp.xz * .7) * .35 + vn(vWp.xz * 2.3) * .25) * .75);
                // Mild and green in the south, dull and dry toward the snow
                float mild = smoothstep(-90., -20., vWp.z); g = mix(mix(g, vec3(dot(g, vec3(.33))) * vec3(1.02, .98, .8), .3), g * vec3(.86, 1.02, .72), mild);
                float bank = smoothstep(2.6, .7, vWp.y + n * 1.2 - .6);
                g = mix(g, tri(tMud).rgb * vec3(1., .92, .8), bank * .85);
                // Dry land around the river mouth: pale sand with long low ripples, green only close to the water
                sandy = smoothstep(82., 97., vWp.z + (n - .5) * 26.) * smoothstep(1.0, 1.75, vWp.y + (vn(vWp.xz * .3) - .5) * 1.1);
                { vec3 s = tri(tSand).rgb; float l = dot(s, vec3(.33)) / max(.04, dot(textureLod(tSand, vec2(.5), 10.).rgb, vec3(.33)));
                float r = sin(dot(vWp.xz, vec2(.82, .57)) * 5.2 + vn(vWp.xz * .45) * 7.); s = vec3(.215, .165, .095) * (.55 + .45 * l) * (1. + r * .07) * (.88 + .24 * vn(vWp.xz * .13)); g = mix(g, s, sandy); }
                vec3 bp = vWp * .021, bt = texture2D(tRock, bp.zy).rgb * gW.x + texture2D(tRock, bp.xz).rgb * gW.y + texture2D(tRock, bp.xy).rgb * gW.z; vec3 rk = mix(tri(tRock).rgb, bt, .3 + .7 * big) * vec3(.86, .88, .9);
                // Rock is gray here, the photo is brown
                rk = mix(rk, vec3(dot(rk, vec3(.33))) * vec3(.93, 1., 1.05), .68);
                g = mix(g, rk, smoothstep(.80, .60, up + (n - .5) * .22) * smoothstep(1., 5., vWp.y));
                float cold = smoothstep(-40., -190., vWp.z), snow = smoothstep(mix(190., 17., cold), mix(300., 46., cold), vWp.y + (vn(vWp.xz * .014) - .5) * 70. * big + (n - .5) * 12.) * smoothstep(.5, .74, up + (n - .5) * .2 + (dot(rk, vec3(.33)) - .3) * .5);
                snow = smoothstep(.38, .60, snow + (dot(rk, vec3(.33)) - .32) * 1.1);
                // Old snow lies in patches around the northern village
                snow = max(snow, smoothstep(.55, .63, vn(vWp.xz * .13 + 3.) * .62 + vn(vWp.xz * .6) * .26 + vn(vWp.xz * 2.7) * .12) * smoothstep(-92., -108., vWp.z) * smoothstep(.9, 1.6, vWp.y));
                vec4 rd = big > .5 ? vec4(1., 0., 0., 1.) : texture2D(tRoad, (vWp.xz - vec2(${MAP.x}., ${MAP.z}.)) / vec2(${MAP.w}., ${MAP.l}.));
                float mid = rd.r * ${REACH.toFixed(1)}, away = mid + (vn(vWp.xz * 1.7) - .5) * .42 + (vn(vWp.xz * 6.) - .5) * .16, ass = smoothstep(.35, .65, rd.g);
                float half_ = mix(.46, .78, ass), road = 1. - smoothstep(half_ - .10, half_ + .24, away), yard = smoothstep(.2, .75, rd.b + (vn(vWp.xz * 2.1) - .5) * .5);
                g = mix(g, vec3(.70, .75, .81) * (.93 + .14 * vn(vWp.xz * 1.3)), snow * (1. - max(road, yard * .9)));
                vec3 mud = tri(tMud).rgb; float ml = dot(mud, vec3(.33)) / max(.03, dot(textureLod(tMud, vec2(.5), 10.).rgb, vec3(.33)));
                // Trodden Peat earth, packed and paler in the middle. Yards keep some of the ground they lie on
                vec3 peat = vec3(.092, .061, .041) * (.45 + .55 * ml) * (.85 + .3 * vn(vWp.xz * 1.1));
                g = mix(g, mix(peat * 1.25, g, mix(.18, .5, sandy)), yard * .85 * (1. - road));
                vec3 lane = mix(peat * (1. + .38 * smoothstep(.42, .05, away)), peat * .72, ass);
                // Two worn ruts, hoof marks between them
                float rut = ass * smoothstep(.17, .05, abs(mid - .44 + (vn(vWp.xz * .9) - .5) * .12)); lane *= 1. - rut * .52; lane *= 1. + ass * .28 * smoothstep(.05, .0, abs(abs(mid - .44) - .16));
                { vec2 c = vWp.xz * 3.1, i = floor(c), f = fract(c) - .5 - (vec2(hh(i), hh(i + 7.)) - .5) * .5; float hoof = ass * smoothstep(.34, .2, mid) * step(.45, hh(i + 3.)) * smoothstep(.22, .13, abs(length(f * vec2(1., .85)) - .0) ); lane *= 1. - hoof * .38; }
                g = mix(g, lane, road);
                g *= mix(.42, 1., smoothstep(.05, .75, vWp.y + (n - .5) * .3));
                // All land has one color, inside a border and outside it
                diffuseColor.rgb = mix(g, vec3(dot(g, vec3(.33))) * vec3(.95, 1., 1.02), .12); }`,
        },
    });
    const near = new THREE.Mesh(grid(...IN, 1, null, land), ground);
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

    // Villages -----------------------------------------------------------------
    // Trees and boulders lie anywhere, so their photographs follow the world instead of the shape
    const mat = {
        rock: surface('rock_face_03', {
            metres: 3,
            tint: '#a9adb0',
            key: 'gray',
            hook: {
                color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(.96, 1., 1.03), .72);',
            },
        }),
        bark: surface('bark_brown_02', { metres: 1, tint: '#8d8074' }),
    };
    /** Joins the still parts of a village by material: hundreds of parts become a few draws. */
    function bake(parts) {
        const by = new Map(),
            still = new THREE.Group();
        for (const p of parts) {
            p.updateMatrixWorld(true);
            p.traverse((o) => {
                // Cloth and paint move or carry their own pictures
                if (!o.isMesh || !o.geometry.attributes.aLow) return;
                const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
                (
                    by.get(o.material) || by.set(o.material, []).get(o.material)
                ).push(g);
                o.visible = false;
            });
        }
        for (const [m, list] of by) {
            const o = new THREE.Mesh(mergeGeometries(list), m);
            o.castShadow = o.receiveShadow = true;
            still.add(o);
        }
        return still;
    }
    const smokeAt = [];
    for (const s of SITES) {
        const parts = [],
            r = dice(s.z + 300),
            put = (o, x, z, ry = 0, y = land(x, z), k = 1) => {
                scene.add(place(o, x, y, z, ry, k));
                parts.push(o);
                return o;
            };
        // A place given in a building's own axes, in the world
        const from = (h, x, z) => [
            h.x + x * Math.cos(TURN) + z * Math.sin(TURN),
            h.z - x * Math.sin(TURN) + z * Math.cos(TURN),
        ];
        for (const h of s.houses) {
            const o = put(s.make[h.kind](h.seed), h.x, h.z, TURN),
                { smoke, banner: at, bannerPole } = o.userData,
                y = o.position.y;
            if (smoke) {
                const [x, z] = from(h, smoke[0], smoke[2]);
                smokeAt.push({ x, y: y + smoke[1], z });
            }
            if (at) {
                const [x, z] = from(h, at[0], at[2]);
                put(banner(s.player), x, z, TURN, y + at[1]);
                if (bannerPole) {
                    const [px, pz] = from(h, at[0], at[2] - 0.25);
                    put(goods.mast(at[1] + 0.35), px, pz, TURN, y);
                }
            }
        }
        s.flags.forEach(([x, z], k) => {
            put(flag(s.player), x, z, 0.15 + r() * 0.3);
            put(goods.pile(k + Math.abs(s.z)), x, z, r() * 6);
        });
        // Extra things that stand by the houses of one people
        if (s.make.fishRack)
            put(s.make.fishRack(), ...from(s.houses[1], 2.9, 0.2), TURN + 1.5);
        if (s.make.shade) put(s.make.shade(), s.x + 6.4, s.z + 9.6, TURN);
        if (s.make.jarStand)
            put(
                s.make.jarStand(),
                ...from(s.houses[2], -2.6, 0.3),
                TURN + 1.57,
            );
        // Flat stones pressed into the soft places of the donkey road
        for (const [x, z] of s.roads[0].points)
            for (let k = 0; k < 2; k++) {
                if (r() < 0.55) continue;
                const w = 0.2 + r() * 0.24;
                put(
                    goods.flatStone(1 + ((r() * 4) | 0)),
                    x + (r() - 0.5) * 1.1,
                    z + (r() - 0.5) * 1.1,
                    r() * 6,
                    undefined,
                    w,
                );
            }
        // Border posts, 12 m apart
        const n = Math.round((s.border * Math.PI * 2) / 12);
        for (let k = 0; k < n; k++) {
            const a = ((k + 0.35) / n) * 6.283,
                x = s.x + 2 + Math.cos(a) * s.border,
                z = s.z + 2 + Math.sin(a) * s.border * 0.86;
            if (land(x, z) < 0.6 || trodden(x, z) > 0.1) continue;
            put(
                borderPost(s.player, [(r() - 0.5) * 0.09, (r() - 0.5) * 0.09]),
                x,
                z,
                r() * 6,
            );
        }
        // Landing stage
        const [sx, sz] = s.stage;
        put(
            goods.stage(12, (x) => land(sx + x, sz)),
            sx,
            sz,
            0,
            0,
        );
        scene.add(bake(parts));
    }
    const beacon = oldBeacon(3);
    beacon.root.position.set(BEACON.x, land(BEACON.x, BEACON.z), BEACON.z);
    scene.add(beacon.root);
    let burning = false,
        burn = 0;
    smokeAt.push({
        x: BEACON.x + 0.4,
        y: beacon.root.position.y + 18.3,
        z: BEACON.z,
        wide: true,
    });
    const blocked = yards.map((y) => [y.x, y.z, y.r + 1.2]);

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
                    '#include <common>\nvarying vec3 vP;',
                )
                .replace(
                    '#include <normal_fragment_begin>',
                    '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
                )
                .replace(
                    '#include <color_fragment>',
                    '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))), .12);',
                );
        };
        return m;
    };
    const cards = (list) => {
        const P = [],
            N = [],
            U = [],
            I = [];
        for (const { at, dir, up, w, l, n, v = [0, 1] } of list) {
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
                U.push((a + 1) / 2, v[0] + (v[1] - v[0]) * b);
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
        dent(
            new THREE.CylinderGeometry(r * 0.25, r, h, 8, 5).translate(
                0,
                h / 2 - 0.3,
                0,
            ),
            0.06,
        );
    // Plants are split into squares, `cell` meters wide, so squares outside the picture cost nothing
    const plant = (
        n,
        geo,
        stem,
        m,
        ok,
        size,
        tone,
        shade = true,
        cell = 90,
    ) => {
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
            const id = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell);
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
    const MEADOW_TURN = 1.05;
    // What the camera looks at, from where. `turn` is the way to the camera, clockwise from south toward east
    const view = (x, z, turn, away, high, up, side = 0) => {
        const a = turn,
            t = V(
                x + Math.cos(a) * side,
                land(x, z) + up,
                z - Math.sin(a) * side,
            );
        return {
            t,
            p: V(
                t.x + Math.sin(a) * away,
                land(x, z) + high,
                t.z + Math.cos(a) * away,
            ),
        };
    };
    const VIEWS = [
        ...SITES.map((s) => ({
            name: s.people,
            ...view(s.x + 2.5, s.z + 0.5, 0.2, 31, 11.6, 2.5),
        })),
        {
            name: 'Old beacon',
            ...view(BEACON.x, BEACON.z, 0.12, 41, 8, 9.4, 3),
        },
        {
            name: 'Settlers',
            ...view(MEADOW.x, MEADOW.z, MEADOW_TURN, 7.9, 2, 1.02),
        },
    ];
    const clear = (x, z, pad = 0) =>
        !blocked.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + pad) &&
        trodden(x, z) < 0.15 &&
        // Nothing tall between a camera and what it shows
        !VIEWS.some(
            (v) => segment(x, z, [v.p.x, v.p.z], [v.t.x, v.t.z]) < pad * 3.2,
        );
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
            // Villages lie in a clearing
            for (const s of SITES)
                if (Math.hypot(x - s.x - 2, (z - s.z) * 1.1) < 21) return null;
            if (Math.hypot(x - BEACON.x, z - BEACON.z) < 14) return null;
            return [x, z];
        };
    const tone = (c, k) => () =>
        new THREE.Color(c).multiplyScalar(around(1, k));
    const pineMat = foliage(needles, '.0011'),
        leafMat = foliage(leaves, '.0016');
    // Date palms: the only trees on the dry ground
    const fronds = picture(128, 256, (c) => {
        c.lineCap = 'round';
        for (let k = 0; k < 60; k++) {
            const y = 250 - k * 4,
                l =
                    58 *
                    Math.sin(Math.min(1, (k + 6) / 34) * 1.57) *
                    (1 - (k / 64) ** 4);
            for (const s of [-1, 1]) {
                c.strokeStyle = `hsl(${74 + rand() * 24} ${20 + rand() * 14}% ${22 + rand() * 18}%)`;
                c.lineWidth = 2.6;
                c.beginPath();
                c.moveTo(64, y);
                c.lineTo(64 + s * l, y - 26 - rand() * 10);
                c.stroke();
            }
        }
        c.strokeStyle = '#8a8055';
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(64, 254);
        c.lineTo(64, 8);
        c.stroke();
    });
    const palm = () => {
        const L = [];
        for (let k = 0; k < 34; k++) {
            const a = k * 2.4,
                f = k / 34,
                c = Math.cos(a),
                t = Math.sin(a);
            // Each frond is three cards in a row, bending further down
            let at = V(c * 0.12, 6.4 + f * 0.25, t * 0.12),
                rise = 1.25 - f * 0.05 - (1 - f) * 1.35;
            for (let q = 0; q < 3; q++) {
                const d = V(
                        c * Math.cos(rise),
                        Math.sin(rise),
                        t * Math.cos(rise),
                    ),
                    l = 0.95;
                L.push({
                    at: at.clone(),
                    dir: d,
                    up: V(
                        -c * Math.sin(rise),
                        Math.cos(rise),
                        -t * Math.sin(rise),
                    ),
                    w: 0.95 - q * 0.12,
                    l,
                    n: V(c * 0.5, 0.9, t * 0.5).normalize(),
                    v: [q / 3, (q + 1) / 3],
                });
                at = at.addScaledVector(d, l);
                rise -= 0.42 + rand() * 0.14;
            }
        }
        return cards(L);
    };
    const palmStem = () => {
        const g = new THREE.CylinderGeometry(0.15, 0.21, 6.9, 9, 26).translate(
                0,
                3.15,
                0,
            ),
            p = g.attributes.position;
        // Old leaf bases make rings
        for (let i = 0; i < p.count; i++) {
            const y = p.getY(i),
                k = 1 + 0.16 * ((y * 3.4) % 1);
            p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
        }
        g.computeVertexNormals();
        return g;
    };
    plant(
        1250,
        pine(),
        trunk(11, 0.24),
        pineMat,
        wild(2.2, 58, 0.36, -198, 6),
        () => around(1.02, 0.35),
        tone('#dfe8dc', 0.2),
    );
    plant(
        420,
        broad(),
        trunk(6, 0.26),
        leafMat,
        wild(2, 40, 0.42, -20, 84),
        () => around(1, 0.3),
        tone('#e2e3c4', 0.22),
    );
    plant(
        70,
        palm(),
        palmStem(),
        foliage(fronds, '.0010'),
        () => {
            const z = 97 + rand() * 57,
                x =
                    riverX(z) +
                    (rand() < 0.6 ? -1 : 1) *
                        (12 + zone(z) * 9 + rand() ** 1.5 * 26),
                h = land(x, z),
                s = SITES[3];
            // A few stand between the houses
            return h < 0.9 ||
                h > 7 ||
                !clear(x, z, 0.3) ||
                (z > s.z + 4 && Math.abs(x - s.x - 5) < 32) ||
                Math.hypot(x - VIEWS[4].p.x, z - VIEWS[4].p.z) < 24 ||
                (Math.hypot(x - s.x - 2, z - s.z) < 17 && rand() < 0.8)
                ? null
                : [x, z];
        },
        () => around(1, 0.22),
        tone('#e6e4c6', 0.18),
    );
    const blade = (n, h, w, thin = 0.03 + h * 0.025) => {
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
                t = thin,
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
    const nearSite =
        (r, lo, hi, dry = false) =>
        () => {
            const s = [...SITES, BEACON, MEADOW][(rand() * 6) | 0],
                a = rand() * 6.283,
                d = Math.sqrt(rand()) * r,
                x = s.x + 2 + Math.cos(a) * d,
                z = s.z + 2 + Math.sin(a) * d,
                h = land(x, z);
            // Hardly anything grows on sand
            if (
                z > 88 + vn(x * 0.2, z * 0.2) * 8 &&
                h > 1.45 &&
                rand() < (dry ? 0.9 : 0.985)
            )
                return null;
            return h < lo ||
                h > hi ||
                trodden(x, z) > 0.45 ||
                SITES.some((q) => q.houses.some((w) => walls(w, x, z) < 0.05))
                ? null
                : [x, z];
        };
    const grassTone = (p) => {
        const c = new THREE.Color(
            p[1] < -90
                ? '#77713f'
                : p[1] < 10
                  ? '#65713c'
                  : p[1] > 88
                    ? '#87814a'
                    : '#667a3c',
        );
        return c.multiplyScalar(around(1, 0.25));
    };
    const low = [
        ...plant(
            20000,
            blade(9, 0.26, 0.72, 0.013),
            null,
            grassMat,
            nearSite(31, 1.2, 26),
            () => around(1, 0.45),
            grassTone,
            false,
            24,
        ),
        ...plant(
            7000,
            blade(8, 0.42, 1.05, 0.016),
            null,
            grassMat,
            nearSite(75, 1.3, 26),
            () => around(1, 0.45),
            grassTone,
            false,
            40,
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
                    SITES.some((q) => Math.abs(z - q.stage[1]) < 3)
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
            wild(1.4, 40, 0.3, -190, 86),
            () => around(1, 0.5),
            tone('#cfd0a4', 0.3),
        ),
    ];
    const boulder = dent(new THREE.IcosahedronGeometry(1, 4), 0.42);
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
                    -Math.sin(a) * w,
                    0.62 - Math.cos(a) * 1.05 * (1 - z ** 4 * 0.6) + rise,
                    z * 4.2,
                ];
            },
            14,
            26,
            stuff.planks(),
            { thick: 0.07 },
        ),
        ...[-2.2, -0.4, 1.5].map((z) =>
            block(2.1, 0.08, 0.36, stuff.planks(), 0, 0.42, z),
        ),
        pole([0, 0, 2.6], [0.05, 2.7, 2.7], 0.06, 0.04, stuff.timber()),
        place(goods.sack(1), -0.4, -0.1, -1.4),
        place(goods.sack(2), 0.35, -0.1, -1.2, 1),
        place(goods.basket(3), 0, -0.1, 0.5),
        place(goods.planks(4), 0.2, 0.46, -0.3, 1.5),
    );
    const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        glow.window,
    );
    lamp.position.set(0.05, 2.6, 2.8);
    boat.add(lamp);
    scene.add(boat);

    const settlers = [],
        // One man and one woman per people close up, and simpler ones for the villages
        crowd = SITES.map((s, i) => ({
            close: [
                s.wear.man(i === 1 ? 0 : i),
                s.wear.woman(i === 2 ? 3 : i + 1),
            ],
            far: [
                s.wear.man(i === 1 ? 2 : i + 3, { detail: 1.9 }),
                s.wear.man(i + (i === 1 ? 4 : 4), { detail: 1.9 }),
                s.wear.woman(i + 1, { detail: 1.9 }),
                s.wear.woman(i + 2, { detail: 1.9 }),
            ],
        }));
    const bonesOf = (root) => {
        const b = {};
        root.traverse((o) => {
            if (o.isBone) b[o.name] = o;
        });
        return b;
    };
    // How a load is carried: [thing, its place and turn on the chest, where the hands go]
    const CHEST = [0, 1.3, -0.01],
        LOADS = {
            basket: {
                make: goods.basket,
                at: [0, 1.0, 0.34],
                hands: [
                    [0.2, 1.1, 0.3],
                    [-0.2, 1.1, 0.3],
                ],
            },
            sack: {
                make: goods.sack,
                at: [-0.19, 1.52, 0.1],
                tilt: -1.3,
                k: 0.72,
                hands: [null, [-0.21, 1.56, 0.2]],
            },
            log: {
                make: goods.log,
                at: [-0.19, 1.49, 0],
                ry: Math.PI / 2,
                hands: [null, [-0.2, 1.52, 0.27]],
            },
            jar: {
                make: goods.waterJar,
                at: [0, 0.98, 0.32],
                hands: [
                    [0.17, 1.14, 0.3],
                    [-0.17, 1.08, 0.3],
                ],
            },
            // No load: thumbs in the belt, or hands folded
            belt: {
                hands: [
                    [0.15, 0.99, 0.13],
                    [-0.15, 0.99, 0.13],
                ],
            },
            folded: {
                hands: [
                    [0.03, 1.02, 0.2],
                    [-0.03, 1.04, 0.18],
                ],
            },
            planks: {
                make: goods.planks,
                at: [-0.2, 1.49, 0.05],
                ry: Math.PI / 2,
                k: 0.9,
                hands: [null, [-0.2, 1.5, 0.28]],
            },
        };
    /** Adds a settler. `path` is a list of points to walk along, or one point to stand on. */
    const add = (
        who,
        path,
        {
            load,
            turn = 0,
            at = rand(),
            long = false,
            look = [0, 0],
            real = false,
        } = {},
    ) => {
        const root = real ? who.root : clone(who.root),
            b = bonesOf(root),
            w = {
                root,
                b,
                real,
                path,
                at,
                turn,
                long,
                look,
                side: rand() < 0.5 ? 1 : -1,
                v: around(1.15, 0.12),
                held: {},
            };
        if (load) {
            const c = LOADS[load],
                o = c.make && c.make(1 + ((rand() * 9) | 0));
            if (o) {
                o.position.set(
                    c.at[0] - CHEST[0],
                    c.at[1] - CHEST[1],
                    c.at[2] - CHEST[2],
                );
                o.rotation.set(c.tilt || 0, c.ry || 0, 0);
                o.scale.setScalar(c.k || 1);
                b.chest.add(o);
            }
            c.hands.forEach((g, k) => {
                if (g) w.held[k ? 'R' : 'L'] = reach(root, b, k ? 'R' : 'L', g);
            });
        }
        // Between 1.7 m and 1.85 m
        root.scale.setScalar(around(0.985, 0.03));
        if (path.length > 1) {
            w.run = [0];
            for (let i = 1; i < path.length; i++)
                w.run.push(
                    w.run[i - 1] +
                        Math.hypot(
                            path[i][0] - path[i - 1][0],
                            path[i][1] - path[i - 1][1],
                        ),
                );
        }
        scene.add(root);
        settlers.push(w);
        return w;
    };
    SITES.forEach((s, i) => {
        const [m1, m2, w1, w2] = crowd[i].far,
            [river, west, south, north] = s.roads.map((r) => r.points),
            hq = s.houses[0],
            by = (x, z) => [
                hq.x + x * Math.cos(TURN) + z * Math.sin(TURN),
                hq.z - x * Math.sin(TURN) + z * Math.cos(TURN),
            ];
        add(m1, river, { load: ['sack', 'log', 'sack', 'basket'][i], at: 0.1 });
        add(w1, river, {
            load: ['basket', 'basket', 'basket', 'jar'][i],
            at: 0.8,
            long: true,
        });
        add(m2, west, {
            load: ['planks', 'planks', 'log', 'sack'][i],
            at: 0.22,
        });
        add(w2, south, { at: 0.3, long: true });
        add(m1, north, { at: 0.4 });
        // Two talk in front of the headquarters, one works by the wall
        const a = by(1.9, 4.6),
            c = by(2.7, 5.3);
        add(w1, [a], {
            load: 'folded',
            turn: Math.atan2(c[0] - a[0], c[1] - a[1]) + 0.25,
            long: true,
        });
        add(m2, [c], { turn: Math.atan2(a[0] - c[0], a[1] - c[1]) - 0.25 });
        add(w2, [by(-3.6, 4.7)], { turn: 0.5, load: 'basket', long: true });
    });
    // Side by side on the meadow, looking at the camera
    crowd.forEach((c, i) =>
        c.close.forEach((who, k) => {
            const n = i * 2 + k - 3.5,
                x = MEADOW.x + Math.cos(MEADOW_TURN) * n * 0.98,
                z =
                    MEADOW.z -
                    Math.sin(MEADOW_TURN) * n * 0.98 +
                    Math.abs(n) * 0.07;
            add(who, [[x, z]], {
                real: true,
                turn: MEADOW_TURN - n * 0.09,
                look: [-n * 0.04, 0],
                long: k === 1,
                load: [
                    'belt',
                    'basket',
                    'log',
                    'folded',
                    'belt',
                    'basket',
                    'sack',
                    'jar',
                ][i * 2 + k],
            });
        }),
    );
    const hold = (w) => {
        for (const k of ['L', 'R']) {
            const c = w.held[k];
            if (!c) continue;
            w.b['arm' + k].rotation.set(c[0], c[1], c[2]);
            w.b['fore' + k].rotation.set(c[3], 0, c[4]);
        }
    };
    const live = (w, dt, time) => {
        const b = w.b;
        if (w.path.length === 1) {
            const [x, z] = w.path[0];
            w.root.position.set(x, land(x, z), z);
            w.root.rotation.y = w.turn;
            stand(b, w.side, time + w.at * 9, w.look, w.long ? 0.35 : 1);
            for (const [k, s] of [
                ['L', 1],
                ['R', -1],
            ]) {
                b['arm' + k].rotation.set(0.04, 0, s * 0.03);
                b['fore' + k].rotation.set(-0.22, 0, s * -0.05);
            }
            hold(w);
            return;
        }
        const len = w.run.at(-1);
        w.at = (w.at + (dt * w.v) / len / 2) % 1;
        const back = w.at > 0.5,
            f = (back ? 2 - w.at * 2 : w.at * 2) * len;
        let i = 1;
        while (i < w.run.length - 1 && w.run[i] < f) i++;
        const k = (f - w.run[i - 1]) / (w.run[i] - w.run[i - 1]),
            [ax, az] = w.path[i - 1],
            [bx, bz] = w.path[i],
            // Keep to one side of the road, so nobody walks through another
            dir = Math.atan2(bx - ax, bz - az) + (back ? Math.PI : 0),
            x = ax + (bx - ax) * k - Math.cos(dir) * 0.32,
            z = az + (bz - az) * k + Math.sin(dir) * 0.32,
            swing = w.long ? 0.3 : 0.44,
            t = (f * Math.PI) / (w.long ? 0.55 : 0.72);
        w.root.position.set(x, land(x, z), z);
        // Turn with the bends instead of jumping
        const d =
            ((dir - w.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        w.root.rotation.y +=
            Math.abs(d) > 2 || !dt ? d : d * Math.min(1, dt * 6);
        stride(b, t, swing);
        for (const [q, p] of [
            ['L', 0],
            ['R', Math.PI],
        ]) {
            b['arm' + q].rotation.set(Math.sin(t + p) * 0.36, 0, 0);
            b['fore' + q].rotation.set(-0.22, 0, 0);
        }
        hold(w);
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
        Array.from({ length: s.wide ? 15 : 9 }, (_, k) => {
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
    // `dark` says how strongly windows and fire read. `to` keeps the sun to the side of the camera
    const HOURS = {
        Dawn: {
            slug: 'kloofendal_misty_morning_puresky',
            to: 0.25,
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
            to: 0.5,
            sun: 4.2,
            light: 1,
            back: 0.85,
            dark: 0.03,
            fog: 0.0006,
            top: 90,
            exposure: 1.3,
            contrast: 1.18,
        },
        Dusk: {
            slug: 'belfast_sunset_puresky',
            to: 1.95,
            sun: 3.6,
            light: 1.45,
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
            exposure: 1.14,
            contrast: 1.12,
            moon: true,
        },
    };
    let look,
        sun,
        calmFrom = 0,
        dark = 0.75,
        turn = 0;
    const loaded = {};
    async function setHour(name) {
        const h = HOURS[name],
            mine = ++turn;
        if (!h) return;
        if (!loaded[name]) {
            // sky() writes to the scene it is given, so a slow load must not get the live one
            const own = new THREE.Scene();
            const s = await sky(own, h.slug, {
                to: h.to,
                sunPower: h.sun,
                light: h.light,
                back: h.back,
                shadow: 62,
                map: 4096,
            });
            if (h.moon) s.color.set('#9fc0ff');
            loaded[name] = {
                s,
                set: [
                    own.environment,
                    own.environmentRotation,
                    own.environmentIntensity,
                    own.backgroundIntensity,
                ],
            };
        }
        if (mine !== turn) return;
        const { s, set } = loaded[name];
        if (sun) {
            sun.visible = false;
            sun.castShadow = false;
        }
        sun = s;
        scene.add(sun, sun.target);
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
        calmFrom = performance.now() + 4000;
        renderer.shadowMap.needsUpdate = true;
        onTime(name);
    }

    // Camera and loop --------------------------------------------------------------
    const orbit = new OrbitControls(camera, canvas);
    Object.assign(orbit, {
        enablePan: false,
        enableZoom: false,
        minPolarAngle: 0.75,
        maxPolarAngle: 1.5,
        enableDamping: !calm,
    });
    let cur = 0,
        fly = null;
    const eye = () => {
        const { p, t } = VIEWS[cur];
        // A tall screen needs more room to show the same width
        const k = Math.max(1, 1.25 / camera.aspect);
        return { t, p: p.clone().sub(t).multiplyScalar(k).add(t) };
    };
    const go = (i, jump = calm) => {
        cur = i;
        const e = eye();
        if (jump) {
            fly = null;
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
    go(0, true);
    await Promise.all([setHour('Day'), ready()]);
    renderer.shadowMap.autoUpdate = false;
    calmFrom = performance.now() + 4000;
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
        wind.value = flow.value;
        if (++n === 60) {
            stats.fps = Math.round(60000 / clock);
            n = clock = 0;
            if (
                stats.frames > 150 &&
                stats.fps < 45 &&
                document.visibilityState === 'visible'
            ) {
                if (now > calmFrom && ++slow >= 3 && stats.step < 4) {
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
        // The flame climbs and its light reaches outward over 1.2 seconds
        const to = burning ? 1 : 0;
        burn = calm
            ? to
            : Math.max(
                  0,
                  Math.min(1, burn + Math.sign(to - burn) * (dt / 1.2)),
              );
        if (Math.abs(to - burn) < 0.005) burn = to;
        beacon.burn(burn, calm ? 1 : flow.value, dark);
        const warm = ss(0.1, 0.6, dark);
        setGlow(warm);
        for (const w of settlers) {
            // Nobody sees people farther away than this
            w.root.visible =
                Math.hypot(
                    w.path[0][0] - camera.position.x,
                    w.path[0][1] - camera.position.z,
                ) < (w.real ? 45 : 75);
            if (w.root.visible && (!calm || stats.frames < 2 || !w.done)) {
                live(w, calm ? 0 : dt, calm ? 0 : flow.value);
                w.done = true;
            }
        }
        for (const q of smokes) {
            const a = calm ? q.p : (flow.value * 0.085 + q.p) % 1,
                big = q.s.wide,
                k = big ? 0.9 + a * 5.2 : 0.35 + a * 2.6;
            q.o.position.set(
                q.s.x + a * a * 7 + Math.sin(a * 7 + q.p * 9) * 0.3,
                q.s.y + a * (big ? 12 : 8),
                q.s.z - a * 2.4,
            );
            q.o.scale.set(k, k, 1);
            q.o.material.rotation += q.spin * dt * 0.3;
            q.o.material.opacity =
                (big ? burn : 1) *
                (big ? 0.26 : 0.3) *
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
        const floor = land(camera.position.x, camera.position.z) + 1.5;
        if (camera.position.y < floor) camera.position.y = floor;
        sun.follow(orbit.target);
        if (fly || stats.frames % 3 === 0)
            renderer.shadowMap.needsUpdate = true;
        look.render();
        stats.frames++;
    });
    return {
        SITES,
        VIEWS,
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
        get lit() {
            return burning;
        },
        toggle: () => (burning = !burning),
    };
}
