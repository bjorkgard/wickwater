// MARKERS: flags, border posts and banners. The same for every people, so an owner is always read in the same way.
// Cloth and paint use the player color, a Soot outline outermost, a Bone edge inside it, and the pattern in Soot.
import * as THREE from 'three';
import { COLOR, block, dent, group, mesh, metric, pole, stuff, whole } from './parts.js';

export const PLAYERS = {
    woad: ['#4c8df0', 'plain'],
    madder: ['#d6405b', 'band'],
    bone: ['#f1efe6', 'bars'],
    heather: ['#b57be0', 'dot'],
};

/** Draws one cloth, w by h meters. Pattern sizes: band and bars take a fifth of the cloth, the dot half its width. */
function draw(c, player, x0, w, h, k, rim = true, line = 0.05) {
    const [color, pattern] = PLAYERS[player],
        X = (v) => (x0 + v) * k,
        e = rim ? line : 0;
    c.fillStyle = COLOR.soot;
    c.fillRect(X(0), 0, w * k, h * k);
    c.fillStyle = COLOR.bone;
    if (rim) c.fillRect(X(e), e * k, (w - e * 2) * k, (h - e * 2) * k);
    c.save();
    c.beginPath();
    c.rect(X(e * 2), e * 2 * k, (w - e * 4) * k, (h - e * 4) * k);
    c.clip();
    c.fillStyle = color;
    c.fillRect(X(0), 0, w * k, h * k);
    c.fillStyle = COLOR.soot;
    if (pattern === 'band') {
        const t = Math.min(w, h) * 0.2;
        c.lineWidth = t * k;
        c.strokeStyle = COLOR.soot;
        c.beginPath();
        c.moveTo(X(-0.1 * w), h * 1.1 * k);
        c.lineTo(X(1.1 * w), -0.1 * h * k);
        c.stroke();
    }
    if (pattern === 'bars') for (const y of [0.2, 0.6]) c.fillRect(X(0), y * h * k, w * k, h * 0.2 * k);
    if (pattern === 'dot') {
        c.beginPath();
        c.arc(X(w / 2), (h / 2) * k, (w / 4) * k, 0, 7);
        c.fill();
    }
    c.restore();
}
const picture = (w, h, k, fill) => {
    const c = document.createElement('canvas');
    c.width = w * k;
    c.height = h * k;
    const x = c.getContext('2d');
    fill(x);
    // Woven and weathered, never one flat color
    const d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
        const n = 0.86 + Math.random() * 0.12 + ((i / 4) % 3 ? 0 : -0.05);
        for (let q = 0; q < 3; q++) d.data[i + q] *= n;
    }
    x.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
};
const made = new Map();
const once = (key, make) => made.get(key) || made.set(key, make()).get(key);

export const wind = { value: 0 };
/** Cloth that moves. With `wind` at rest it hangs still and slightly open, so the pattern can be read. */
const cloth = (key, map, hang) =>
    once(key, () => {
        const m = new THREE.MeshStandardMaterial({ map: map(), side: THREE.DoubleSide, roughness: 0.92 });
        m.onBeforeCompile = (s) => {
            s.uniforms.uWind = wind;
            s.vertexShader = s.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uWind;')
                .replace(
                    '#include <beginnormal_vertex>',
                    `#include <beginnormal_vertex>
                    float fu = ${hang ? '1. - uv.y' : 'uv.x'}, fp = ${hang ? 'uv.x * 7. + uv.y * 3.' : 'uv.x * 7.5 - uv.y * 1.6'} - uWind * ${hang ? '1.3' : '3.1'};
                    float fw = sin(fp) * ${hang ? '.035' : '.085'} * fu, fd = cos(fp) * ${hang ? '.20' : '.55'} * fu; objectNormal = normalize(objectNormal + vec3(-fd, 0., 0.));`,
                )
                .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed.z += fw; ${hang ? '' : 'transformed.y -= fu * fu * .09;'}`);
        };
        m.customProgramCacheKey = () => 'cloth' + hang;
        return m;
    });

const FLAG = [1, 0.7];
/** A flag at a node: pole 2.4 m, three stones at its foot. */
export function flag(player) {
    const post = once('flagpole', () => {
        const g = group(pole([0, -0.4, 0], [0.03, 2.4, 0], 0.045, 0.034, stuff.timber(), { tone: 1.2 }));
        for (let k = 0; k < 3; k++) {
            const s = mesh(metric(dent(new THREE.IcosahedronGeometry(0.17, 2), 0.04, 5)), stuff.stone(), Math.cos(k * 2.1) * 0.17, 0.05, Math.sin(k * 2.1) * 0.17, 0.9 + k * 0.12);
            s.scale.y = 0.75;
            g.add(s);
        }
        return whole(g, { sag: 0 });
    });
    const f = new THREE.Mesh(
        once('flagcloth', () => new THREE.PlaneGeometry(...FLAG, 18, 6).translate(FLAG[0] / 2 + 0.03, 0, 0)),
        cloth('flag' + player, () => picture(...FLAG, 160, (c) => draw(c, player, 0, ...FLAG, 160)), false),
    );
    f.position.set(0.02, 2.0, 0);
    f.castShadow = f.receiveShadow = true;
    return group(post.clone(), f);
}
/** A banner that hangs from a crossbar. Its top is at the origin, front toward +z. */
export function banner(player, w = 0.9, h = 2.2) {
    const bar = once('bar' + w, () =>
        whole(
            group(
                pole([-w / 2 - 0.12, 0, 0], [w / 2 + 0.12, 0.01, 0], 0.03, 0.03, stuff.timber(), { tone: 1.3 }),
                ...[-1, 1].map((s) => mesh(new THREE.SphereGeometry(0.045, 8, 6), stuff.iron(), s * (w / 2 + 0.13), 0, 0)),
                pole([0, 0, 0], [0, 0.02, -0.25], 0.022, 0.022, stuff.iron(), { sides: 5 }),
            ),
            { sag: 0 },
        ),
    );
    const f = new THREE.Mesh(
        once('bannercloth' + w, () => new THREE.PlaneGeometry(w, h, 10, 16).translate(0, -h / 2, 0)),
        cloth('banner' + player + w, () => picture(w, h, 160, (c) => draw(c, player, 0, w, h, 160, true, 0.06)), true),
    );
    f.castShadow = f.receiveShadow = true;
    return group(bar.clone(), f);
}
/** A border post, 2.1 m tall and 0.3 m thick, painted at the top. `lean` is a small random number pair. */
export function borderPost(player, lean = [0, 0]) {
    const paint = once('paint' + player, () => {
        // Four copies around the post, so the pattern shows from every side
        const w = 0.94,
            h = 0.6,
            k = 260;
        return new THREE.MeshStandardMaterial({
            roughness: 0.75,
            map: picture(w, h, k, (c) => {
                for (let q = 0; q < 4; q++) draw(c, player, (q * w) / 4, w / 4, h, k, false);
                for (const [y, color] of [
                    [0, COLOR.soot],
                    [0.05, COLOR.bone],
                    [0.5, COLOR.bone],
                    [0.55, COLOR.soot],
                ]) {
                    c.fillStyle = color;
                    c.fillRect(0, y * k, w * k, 0.05 * k + 1);
                }
            }),
        });
    });
    const post = once('post', () => whole(group(pole([0, -0.6, 0], [0, 2.1, 0], 0.15, 0.14, stuff.timber(), { sides: 12, tone: 0.9 }), block(0.2, 0.03, 0.2, stuff.timber(), 0, 2.09, 0)), { sag: 0 }));
    const top = new THREE.Mesh(once('posttop', () => new THREE.CylinderGeometry(0.15, 0.152, 0.6, 16)), paint);
    top.position.y = 1.81;
    top.castShadow = top.receiveShadow = true;
    const g = group(post.clone(), top);
    g.rotation.set(lean[0], 0, lean[1]);
    return g;
}
