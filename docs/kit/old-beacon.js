// OLD BEACON: one kind in the whole world, older than all four peoples. 18 m tall: three leaning legs, a glass cage, a pointed iron hat.
// Origin on the ground between the legs. `flame` is driven by the scene: burn(k, time, night) with k from 0 (dark) to 1 (lit).
import * as THREE from 'three';
import {
    COLOR,
    block,
    dent,
    dice,
    group,
    leaves,
    mesh,
    metric,
    place,
    pole,
    scan,
    stuff,
    tube,
    turned,
    whole,
} from './parts.js';

const TOP = 13;
export function oldBeacon(seed = 1) {
    const r = dice(seed),
        wood = scan('bark_brown_02', 1, { dye: '#4b3d34', amount: 0.75, bump: 1.4, vary: 0.5 }),
        parts = group(),
        angle = (k) => (k * Math.PI * 2) / 3 + 0.5,
        far = (y) => 3.5 - (y / TOP) * 2.3,
        at = (k, y, d = 0) => [Math.cos(angle(k)) * (far(y) + d), y, Math.sin(angle(k)) * (far(y) + d)];
    for (let k = 0; k < 3; k++) {
        const stone = mesh(metric(dent(new THREE.IcosahedronGeometry(1.05, 4), 0.3, 1.3)), stuff.stone(), ...at(k, -0.25), 0.95);
        stone.scale.y = 0.75;
        stone.rotation.y = k * 2;
        parts.add(stone, pole(at(k, 0.2), at(k, TOP), 0.33, 0.27, wood, { sides: 14, bend: 0.05, tone: 1.2 }));
        for (const y of [4, 8.2])
            parts.add(pole(at(k, y + k * 0.08, 0.1), at((k + 1) % 3, y + 0.1 + k * 0.08, 0.1), 0.13, 0.12, wood, { sides: 9, tone: 1.1 }));
        for (const y of [0.95, 3.75, 4.35, 7.95, 8.55, 12.5]) {
            const band = mesh(new THREE.CylinderGeometry(0.335 - y * 0.0035, 0.34 - y * 0.0035, 0.14, 16), stuff.iron(), 0, 0, 0, 1.2);
            band.position.set(...at(k, y));
            band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...at(k, 5)).sub(new THREE.Vector3(...at(k, 4))).normalize());
            parts.add(band);
        }
        // Struts under the floor
        parts.add(pole(at(k, 11.2, 0.1), [Math.cos(angle(k)) * 1.95, TOP - 0.1, Math.sin(angle(k)) * 1.95], 0.09, 0.08, wood, { tone: 1.1 }));
    }
    // Moss on the north side of the legs and stones
    for (let k = 0; k < 3; k++)
        parts.add(
            leaves(
                420,
                () => {
                    const y = r() ** 2 * 6 + 0.3,
                        a = -Math.PI / 2 + (r() - 0.5) * 2.2,
                        p = at(k, y);
                    return [p[0] + Math.cos(a) * 0.33, y, p[2] + Math.sin(a) * 0.33];
                },
                0.045,
                '#4c5a30',
                r,
            ),
        );
    // Floor: planks cut to a circle
    for (let q = -7; q <= 7; q++) {
        const x = q * 0.285,
            l = 2 * Math.sqrt(Math.max(0.05, 2.1 ** 2 - x * x));
        parts.add(block(0.272, 0.12, l, stuff.planks(), x, TOP + 0.02, 0, { tone: 0.8 + r() * 0.5 }));
    }
    parts.add(
        mesh(new THREE.TorusGeometry(2.09, 0.075, 7, 40).rotateX(Math.PI / 2), stuff.iron(), 0, TOP + 0.02, 0, 1.2),
        block(0.2, 0.2, 3.7, wood, 0.8, TOP - 0.13, 0),
        block(0.2, 0.2, 3.7, wood, -0.8, TOP - 0.13, 0),
    );
    // Cage
    const R = 1.62;
    for (let k = 0; k < 8; k++) {
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        parts.add(pole([Math.cos(a) * R, TOP, Math.sin(a) * R], [Math.cos(a) * R, TOP + 3.02, Math.sin(a) * R], 0.05, 0.05, stuff.iron(), { sides: 7, tone: 1.1 }));
    }
    for (const y of [0.12, 1.5, 2.95]) parts.add(mesh(new THREE.TorusGeometry(R, y === 1.5 ? 0.03 : 0.055, 6, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), stuff.iron(), 0, TOP + y, 0, 1.1));
    // Hat, wider than the cage, its edge curved
    parts.add(
        turned(
            [
                [1.9, 2.93],
                [2.42, 2.9],
                [2.46, 2.98],
                [2.0, 3.12],
                [1.35, 3.5],
                [0.75, 4.05],
                [0.32, 4.6],
                [0.07, 4.98],
                [0, 5.02],
            ],
            stuff.iron(),
            0,
            TOP,
            0,
            32,
            1.15,
        ),
        mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.03, 24), stuff.iron(), 0, TOP + 2.96, 0, 0.6),
    );
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2,
            c = Math.cos(a),
            s = Math.sin(a);
        parts.add(tube([[c * 2.4, TOP + 3.0, s * 2.4], [c * 1.36, TOP + 3.52, s * 1.36], [c * 0.76, TOP + 4.07, s * 0.76], [c * 0.06, TOP + 5, s * 0.06]], 0.035, stuff.iron(), { sides: 5, tone: 1 }));
    }
    // Fire basket, open, filled with wood
    for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        parts.add(tube([[Math.cos(a) * 0.3, TOP + 0.4, Math.sin(a) * 0.3], [Math.cos(a) * 0.5, TOP + 0.65, Math.sin(a) * 0.5], [Math.cos(a) * 0.62, TOP + 1.05, Math.sin(a) * 0.62]], 0.025, stuff.iron(), { sides: 5, tone: 1.2 }));
    }
    for (const [y, q] of [
        [0.42, 0.31],
        [0.72, 0.53],
        [1.04, 0.63],
    ])
        parts.add(mesh(new THREE.TorusGeometry(q, 0.028, 5, 24).rotateX(Math.PI / 2), stuff.iron(), 0, TOP + y, 0, 1.2));
    parts.add(turned([[0.12, 0], [0.2, 0.06], [0.1, 0.15], [0.12, 0.4], [0.3, 0.42]], stuff.iron(), 0, TOP + 0.06, 0, 12));
    for (let k = 0; k < 11; k++) {
        const a = k * 2.4,
            d = 0.22 + r() * 0.2;
        parts.add(pole([Math.cos(a) * d, TOP + 0.5, Math.sin(a) * d], [-Math.cos(a + 0.6) * d * 0.5, TOP + 1.2 + r() * 0.2, -Math.sin(a + 0.6) * d * 0.5], 0.07, 0.055, wood, { sides: 7, tone: 0.8 }));
    }
    // A ladder of short rungs follows one leg
    const L = [Math.cos(angle(0)), Math.sin(angle(0))],
        rail = (s, y) => {
            const p = at(0, y, 0.52);
            return [p[0] - L[1] * s * 0.24, y, p[2] + L[0] * s * 0.24];
        };
    for (const s of [-1, 1]) parts.add(pole(rail(s, 0), rail(s, TOP + 0.9), 0.04, 0.035, stuff.timber(), { sides: 6, tone: 1.7 }));
    for (let y = 0.45; y < TOP; y += 0.36) parts.add(pole(rail(-1.15, y), rail(1.15, y), 0.026, 0.026, stuff.timber(), { sides: 5, tone: 1.8 }));
    for (const y of [2, 6, 10.4]) parts.add(pole(at(0, y), at(0, y, 0.54), 0.035, 0.035, stuff.iron(), { sides: 5 }));

    const tower = new THREE.Group();
    tower.add(whole(parts, { sag: 0.05 }));
    // Glass: eight panes, two of them broken
    const dusty = new THREE.MeshStandardMaterial({ color: '#8f9a96', transparent: true, opacity: 0.4, roughness: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const P = [];
    for (let k = 0; k < 8; k++) {
        const a = ((k - 0.5) / 8) * Math.PI * 2,
            b = ((k + 0.5) / 8) * Math.PI * 2,
            p = (u, y) => [(Math.cos(a) * (1 - u) + Math.cos(b) * u) * R, TOP + y, (Math.sin(a) * (1 - u) + Math.sin(b) * u) * R],
            tri = (...q) => q.forEach(([u, y]) => P.push(...p(u, y)));
        for (const [y0, y1] of [
            [0.14, 1.5],
            [1.5, 2.93],
        ]) {
            // A broken pane keeps only its corners
            if ((k === 1 && y0 > 1) || (k === 6 && y0 < 1)) {
                tri([0, y0], [0.55, y0], [0, y0 + 0.62]);
                tri([1, y0], [1, y0 + 1.1], [0.68, y0]);
                tri([0, y1], [0.3, y1], [0, y1 - 0.35]);
            } else tri([0, y0], [1, y0], [1, y1], [0, y0], [1, y1], [0, y1]);
        }
    }
    const pane = new THREE.BufferGeometry();
    pane.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    pane.computeVertexNormals();
    const glass = new THREE.Mesh(pane, dusty);
    glass.renderOrder = 3;
    tower.add(glass);

    // Fire
    const u = { uT: { value: 0 }, uK: { value: 0 } },
        fire = new THREE.ShaderMaterial({
            uniforms: u,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
            fragmentShader: `varying vec2 vU; uniform float uT, uK;
                float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
                float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
                void main(){ float y = vU.y / max(uK, .05), x = vU.x - .5;
                    // Several tongues: a wide foot that breaks up as it climbs
                    float s = (n(vec2(vU.x * 3., y * 2.2 - uT * 2.6)) - .5) * .42 * y + (n(vec2(vU.x * 9., y * 5. - uT * 4.4)) - .5) * .2 * y;
                    float tongue = .74 + .26 * n(vec2(vU.x * 7. + 3., uT * 1.7));
                    float w = .46 * pow(max(1. - y / tongue, 0.), .62) * smoothstep(-.10, .20, y), d = abs(x + s), a = smoothstep(w, w * .35, d) * step(y, 1.);
                    float core = smoothstep(w * .75, w * .05, d) * (1. - y * .7);
                    vec3 c = mix(vec3(1., .26, .04), vec3(1., .60, .16), smoothstep(w, w * .3, d)); c = mix(c, vec3(1., .86, .58), core);
                    gl_FragColor = vec4(c * 5.5 * a, a) * step(.02, uK); }`,
        });
    for (let k = 0; k < 3; k++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), fire);
        p.position.y = TOP + 1.78;
        p.rotation.y = (k * Math.PI) / 3;
        p.renderOrder = 4;
        tower.add(p);
    }
    // Sparks
    const n = 46,
        spark = new THREE.BufferGeometry();
    spark.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const sparks = new THREE.Points(spark, new THREE.PointsMaterial({ color: new THREE.Color('#f0803c').multiplyScalar(6), size: 0.055, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sparks.frustumCulled = false;
    sparks.renderOrder = 5;
    const light = new THREE.PointLight('#ffc37d', 0, 42, 1.5);
    light.position.y = TOP + 1.7;
    tower.add(sparks, light);
    // Birds on the hat
    const birds = group(),
        feather = new THREE.MeshStandardMaterial({ color: '#1f2124', roughness: 0.8 });
    for (const [a, q, y] of [
        [0.4, 1.95, 3.17],
        [1.0, 2.2, 3.08],
        [2.9, 1.2, 3.68],
        [4.6, 2.1, 3.12],
        [5.1, 1.7, 3.33],
    ]) {
        const b = group(
            new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8).scale(0.75, 0.8, 1.35), feather).translateY(0.13),
            new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 7), feather).translateY(0.25).translateZ(0.12),
            new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 5).rotateX(Math.PI / 2), feather).translateY(0.245).translateZ(0.2),
            new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.2), feather).translateY(0.1).translateZ(-0.2),
        );
        birds.add(place(b, Math.cos(a) * q, TOP + y, Math.sin(a) * q, a * 3));
    }
    tower.add(birds);
    // One leg has sunk: the tower leans about 2 degrees
    tower.rotation.set(0.018, 0, -0.03);
    const out = new THREE.Group();
    out.add(tower);

    const warm = new THREE.Color(COLOR.wick),
        cold = new THREE.Color('#000');
    dusty.emissive = new THREE.Color();
    return {
        root: out,
        height: TOP + 5,
        burn(k, time, night) {
            u.uT.value = time;
            u.uK.value = k;
            const flicker = 0.9 + Math.sin(time * 7.3) * 0.04 + Math.sin(time * 12.7 + 1) * 0.05;
            light.intensity = k * flicker * (30 + night * 270);
            // Fire behind dusty glass makes the whole cage glow a little
            dusty.emissive.copy(cold).lerp(warm, k * 0.11 * flicker);
            dusty.opacity = 0.42 - k * 0.24;
            birds.visible = k < 0.05;
            sparks.visible = k > 0.4;
            const p = spark.attributes.position;
            for (let i = 0; i < n; i++) {
                const f = (time * (0.25 + (i % 7) * 0.04) + i * 0.137) % 1,
                    a = i * 2.4 + time * 0.8;
                p.setXYZ(i, Math.cos(a) * (0.15 + f * 0.9), TOP + 1.3 + f * 1.6, Math.sin(a) * (0.15 + f * 0.9));
            }
            p.needsUpdate = true;
        },
    };
}
