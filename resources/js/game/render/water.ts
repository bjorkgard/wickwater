import {
    BufferAttribute,
    BufferGeometry,
    DataTexture,
    Euler,
    FloatType,
    IcosahedronGeometry,
    InstancedMesh,
    Matrix4,
    MeshStandardMaterial,
    Quaternion,
    RGBAFormat,
    Vector3,
} from 'three';
import { neighbour } from '../sim/map';
import { createRng, nextRandom } from '../sim/random';
import { DROP, noise, SPACING } from './ground';
import type { Ground } from './ground';
import { surface } from './look.js';
import type { Files } from './look.js';

/** Rounds of averaging that turn the six flow directions into smooth bends. */
const BENDS = 3;

/** Meters that water without a wet node nearby stays below the land. */
const HIDDEN = 0.05;

/** One in this many river nodes may hold a stone, if its wake has room. */
const STONE_EVERY = 6;

/** Meters along one side of a cell of the wake picture. */
const CELL = 4;

export interface Stone {
    x: number;
    z: number;
    radius: number;
    /** Where its wake points, clockwise from the east. */
    angle: number;
}

/** Everything the picture knows about the water of one map. */
export class Water {
    /** Seconds. The water stands still as long as this does not change. */
    readonly time = { value: 0 };
    readonly stones: Stone[];
    readonly material: MeshStandardMaterial;
    private readonly wet: Uint8Array;
    /** Meters above the sea; dry nodes get the level of the nearest water. */
    private readonly level: Float32Array;
    /** Where the river runs at every node, up to 1 long. Zero is still water. */
    private readonly east: Float32Array;
    private readonly south: Float32Array;
    private readonly wakes: DataTexture;

    constructor(private readonly ground: Ground) {
        const { size, height, water, flow } = ground.map;
        this.wet = Uint8Array.from(height, (value, node) =>
            water[node] > value ? 1 : 0,
        );
        this.level = Float32Array.from(water, (value) => value / 10);
        const turn = (direction: number) => ((direction - 1) * Math.PI) / 3;
        this.east = Float32Array.from(flow, (direction) =>
            direction === 0 ? 0 : Math.cos(turn(direction)),
        );
        this.south = Float32Array.from(flow, (direction) =>
            direction === 0 ? 0 : Math.sin(turn(direction)),
        );
        this.smoothBends();
        this.spreadToLand();

        const cells = new Float32Array(size * size * 4);
        this.stones = this.placeStones(cells);
        this.wakes = new DataTexture(cells, size, size, RGBAFormat, FloatType);
        this.wakes.needsUpdate = true;
        this.material = this.createMaterial();
    }

    /**
     * Meters above the sea of the drawn water at a place where the land is `y`
     * high. On dry land that is somewhere below it.
     */
    surface(x: number, y: number, z: number): number {
        if (this.isOpenSea(x, z)) {
            return -DROP;
        }

        const { ground, wet, level } = this;
        const surface = ground.mix(x, z, (node) => level[node]) - DROP;

        // Between dry nodes the land may dip, but no water gets there.
        return this.isOnMap(x, z) &&
            ground.mix(x, z, (node) => wet[node]) < 1e-3
            ? Math.min(surface, y - HIDDEN)
            : surface;
    }

    /**
     * The water over a piece of land, given the corners and triangles of that
     * piece. Both bend at the same places, so they meet in one clean line, and
     * a triangle that lies wholly below the land is left out.
     */
    over(land: ArrayLike<number>, triangles: ArrayLike<number>) {
        const { ground, east, south } = this;
        const corners = land.length / 3;
        const surface = new Float32Array(corners);

        for (let i = 0; i < corners; i++) {
            const [x, y, z] = [land[i * 3], land[i * 3 + 1], land[i * 3 + 2]];
            surface[i] = this.surface(x, y, z);
        }

        const places: number[] = [];
        const flows: number[] = [];
        const depths: number[] = [];
        const index: number[] = [];
        const used = new Map<number, number>();
        const use = (corner: number) => {
            let at = used.get(corner);

            if (at === undefined) {
                at = used.size;
                used.set(corner, at);
                const [x, z] = [land[corner * 3], land[corner * 3 + 2]];
                const flow = this.isOpenSea(x, z)
                    ? [0, 0]
                    : [east, south].map((part) =>
                          ground.mix(x, z, (node) => part[node]),
                      );
                places.push(x, surface[corner], z);
                flows.push(...flow);
                depths.push(surface[corner] - land[corner * 3 + 1]);
            }

            return at;
        };

        for (let i = 0; i < triangles.length; i += 3) {
            const all = [triangles[i], triangles[i + 1], triangles[i + 2]];

            if (all.some((corner) => surface[corner] > land[corner * 3 + 1])) {
                index.push(...all.map(use));
            }
        }

        const geometry = new BufferGeometry();
        const add = (name: string, values: number[], count: number) =>
            geometry.setAttribute(
                name,
                new BufferAttribute(new Float32Array(values), count),
            );
        add('position', places, 3);
        add(
            'normal',
            places.map((_, i) => (i % 3 === 1 ? 1 : 0)),
            3,
        );
        add('aFlow', flows, 2);
        add('aDepth', depths, 1);
        geometry.setIndex(index);

        return geometry;
    }

    /** The stones that part the river, as one mesh. */
    stoneMesh(files: Files) {
        const shape = worn(new IcosahedronGeometry(1, 3), 0.42);
        const mesh = new InstancedMesh(
            shape,
            surface(files, 'rock_face_03', { metres: 3, tint: '#8f9396' }),
            this.stones.length,
        );
        const matrix = new Matrix4();
        this.stones.forEach(({ x, z, radius, angle }, i) => {
            const level = this.ground.mix(x, z, (node) => this.level[node]);
            matrix.compose(
                new Vector3(x, level - DROP + radius * 0.1, z),
                new Quaternion().setFromEuler(new Euler(0, i * 2.4 - angle, 0)),
                new Vector3(radius, radius * 0.75, radius),
            );
            mesh.setMatrixAt(i, matrix);
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        return mesh;
    }

    dispose(): void {
        this.wakes.dispose();
    }

    private isOnMap(x: number, z: number): boolean {
        const { width, depth } = this.ground;

        // Corners are stored with fewer digits, so the edge may lie a hair off.
        return x > -0.01 && x < width + 0.01 && z > -0.01 && z < depth + 0.01;
    }

    /** The river comes in at the north. All other water outside is the sea. */
    private isOpenSea(x: number, z: number): boolean {
        return z >= 0 && !this.isOnMap(x, z);
    }

    private smoothBends(): void {
        const { size, flow } = this.ground.map;
        const river = [...flow.keys()].filter((node) => flow[node] > 0);

        for (let round = 0; round < BENDS; round++) {
            for (const part of [this.east, this.south]) {
                const before = part.slice();

                for (const node of river) {
                    let count = 1;

                    for (let direction = 1; direction <= 6; direction++) {
                        const other = neighbour(size, node, direction);

                        if (other !== -1 && this.wet[other]) {
                            part[node] += before[other];
                            count++;
                        }
                    }

                    part[node] /= count;
                }
            }
        }
    }

    /**
     * Gives every dry node the level and flow of the nearest water, one ring of
     * nodes at a time, so both run on evenly until they meet the bank.
     */
    private spreadToLand(): void {
        const { size } = this.ground.map;
        const ring = Int32Array.from(this.wet, (isWet) => (isWet ? 0 : -1));
        const queue = [...ring.keys()].filter((node) => ring[node] === 0);

        for (const node of queue) {
            const nearer: number[] = [];

            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(size, node, direction);

                if (other === -1) {
                    continue;
                }

                if (ring[other] === -1) {
                    ring[other] = ring[node] + 1;
                    queue.push(other);
                } else if (ring[other] < ring[node]) {
                    nearer.push(other);
                }
            }

            if (ring[node] > 0) {
                for (const part of [this.level, this.east, this.south]) {
                    part[node] =
                        nearer.reduce((sum, other) => sum + part[other], 0) /
                        nearer.length;
                }
            }
        }
    }

    /**
     * Scatters stones over the river where their wakes have room, and writes
     * into every cell which wake runs through it: x, z, angle and radius.
     */
    private placeStones(cells: Float32Array): Stone[] {
        const { ground, east, south, level } = this;
        const { size, flow } = ground.map;
        const rng = createRng(1);
        const random = () => nextRandom(rng) / 2 ** 32;
        const stones: Stone[] = [];

        flow.forEach((direction, node) => {
            if (direction === 0 || random() > 1 / STONE_EVERY) {
                return;
            }

            const at = ground.position(node);
            const x = at.x + (random() - 0.5) * SPACING;
            const z = at.z + (random() - 0.5) * SPACING;
            const radius = 0.6 + random() * 0.7;
            const mix = (part: Float32Array, aheadX: number, aheadZ: number) =>
                ground.mix(aheadX, aheadZ, (other) => part[other]);
            const angle = Math.atan2(mix(south, x, z), mix(east, x, z));
            const [alongX, alongZ] = [Math.cos(angle), Math.sin(angle)];
            const length = wakeLength(radius);

            // The wake is straight, so the river must be, and deep enough.
            for (let ahead = 0; ahead < length * 0.7; ahead++) {
                const aheadX = x + alongX * ahead;
                const aheadZ = z + alongZ * ahead;
                const depth =
                    mix(level, aheadX, aheadZ) -
                    DROP -
                    ground.height(aheadX, aheadZ);
                const straight =
                    mix(east, aheadX, aheadZ) * alongX +
                    mix(south, aheadX, aheadZ) * alongZ;

                if (depth < 0.2 || straight < 0.7) {
                    return;
                }
            }

            const mine = new Set<number>();

            for (let ahead = -3; ahead <= length + 1; ahead++) {
                const half = radius + 1.5 + Math.max(0, ahead) * 0.35;

                for (let aside = -half; aside <= half; aside++) {
                    const column = Math.floor(
                        (x + alongX * ahead - alongZ * aside) / CELL,
                    );
                    const row = Math.floor(
                        (z + alongZ * ahead + alongX * aside) / CELL,
                    );

                    // The outermost cells stay empty: they go on outside the map.
                    if (
                        Math.min(column, row) < 1 ||
                        Math.max(column, row) > size - 2
                    ) {
                        return;
                    }

                    mine.add(row * size + column);
                }
            }

            if ([...mine].some((cell) => cells[cell * 4 + 3] > 0)) {
                return;
            }

            for (const cell of mine) {
                cells.set([x, z, angle, radius], cell * 4);
            }

            stones.push({ x, z, radius, angle });
        });

        return stones;
    }

    /** The water of the approved sample, but running where the map says. */
    private createMaterial(): MeshStandardMaterial {
        const material = new MeshStandardMaterial({ roughness: 0.09 });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.uT = this.time;
            shader.uniforms.tWake = { value: this.wakes };
            shader.vertexShader = shader.vertexShader
                .replace(
                    '#include <common>',
                    `#include <common>
                    attribute vec2 aFlow; attribute float aDepth; varying vec2 vFlow; varying float vDepth; varying vec3 vW;`,
                )
                .replace(
                    '#include <project_vertex>',
                    `#include <project_vertex>
                    vFlow = aFlow; vDepth = aDepth; vW = (modelMatrix * vec4(transformed, 1.)).xyz;`,
                );
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>\n${PARS}`)
                .replace('#include <color_fragment>', COLOR)
                .replace('#include <normal_fragment_maps>', NORMAL)
                // The camera pass reads this as how strongly it mirrors the scene.
                .replace(
                    '#include <opaque_fragment>',
                    '#include <opaque_fragment>\ngl_FragColor.a = .25;',
                );
        };

        return material;
    }
}

/** Moves every corner up to `amount` meters, so nothing looks machine made. */
export function worn(shape: BufferGeometry, amount: number): BufferGeometry {
    const { position } = shape.attributes;

    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [
            position.getX(i),
            position.getY(i),
            position.getZ(i),
        ];
        position.setXYZ(
            i,
            x + (noise(y * 0.9 + z, x * 0.7 + 3) - 0.5) * amount * 2,
            y + (noise(x * 0.6, z * 0.6 + 9) - 0.5) * amount * 2,
            z + (noise(x * 0.8 + y, 5 + z * 0.3) - 0.5) * amount * 2,
        );
    }

    shape.computeVertexNormals();

    return shape;
}

/** Meters from a stone to where its wake is gone. The shader has it too. */
function wakeLength(radius: number): number {
    return 4 + radius * 8;
}

const PARS = `
varying vec2 vFlow; varying float vDepth; varying vec3 vW; uniform float uT; uniform sampler2D tWake;
float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }
// Two copies of the pattern run 7 m downstream each. One fades out while the
// other starts again, so neighbouring places never drift far apart.
vec3 phase(vec2 p, vec2 dir, float i){ float t = uT / 5. + i * .5, f = fract(t); return vec3(p - dir * (f - .5) * 7. + mod(floor(t), 64.) * 7.7 + i * 31.3, 1. - abs(2. * f - 1.)); }
// The V behind a stone: x is how high the water stands, y is foam.
vec2 wake(vec2 p, vec4 stone){
    if (stone.w <= 0.) return vec2(0.);
    vec2 d = vec2(cos(stone.z), sin(stone.z)), q = p - stone.xy;
    float r = stone.w, s = dot(q, d), a = abs(dot(q, vec2(-d.y, d.x))), len = 4. + r * 8., t = s + r * 1.15, k = max(t, 0.);
    float arm = (a - k * .3 - r * .75 * sqrt(min(k / r, 1.))) / (.16 + k * .045);
    float fade = smoothstep(-.35, .05, t) * (1. - smoothstep(len * .35, len, t)), crest = exp(-arm * arm) * fade;
    float tail = exp(-pow(a / (r * .75 + k * .05), 2.)) * smoothstep(0., r, s) * (1. - smoothstep(len * .15, len * .75, s));
    return vec2(crest - tail * .3, max(crest, tail * .8));
}
float ripple(vec2 p, vec2 d){ return (vn((p - d * .8) * 1.1) + vn((p + d * .8) * 1.1)) * .55 + vn(p * 2.9) * .3; }
float still(vec2 p){ float t = uT * .25; return (vn(p * .9 + vec2(t, t * .6)) + vn(p.yx * .9 - vec2(t, t * .6))) * .35 + (vn(p * 2.3 + vec2(-t, t)) + vn(p.yx * 2.3 + vec2(t, -t))) * .15; }
`;

const COLOR = `
float speed = length(vFlow), runs = smoothstep(.15, .6, speed); vec2 dir = speed > .001 ? vFlow / speed : vec2(0.);
vec4 stone = texture2D(tWake, vW.xz / float(${CELL}) / vec2(textureSize(tWake, 0)));
float mid = smoothstep(0., .8, vDepth), far = length(vW - cameraPosition), away = smoothstep(260., 40., far);
diffuseColor.rgb = mix(vec3(.10, .10, .065), vec3(.020, .048, .046), mid);
// Foam gathers in spots, and every spot draws a tail downstream.
float streak = 0.;
if (runs > 0.) for (int i = 0; i < 2; i++) { vec3 ph = phase(vW.xz, dir, float(i)); float sum = 0.; for (int k = 0; k < 14; k++) sum += (1. - float(k) * .065) * smoothstep(.45, 1., vn((ph.xy - dir * float(k) * .4) * 1.4)); streak += ph.z * sum; }
float rough = vn(vW.xz * 3.1 - dir * uT * 1.2), v = wake(vW.xz, stone).y;
float shore = smoothstep(.24, .03, vDepth + (vn(vW.xz * .9 - dir * uT * .3) - .5) * .3) * smoothstep(.45, .85, rough);
float foam = max(max(shore * .5, smoothstep(1.3, 4.2, streak) * runs * .22), v * (.5 + .5 * rough));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .6, .6), foam);`;

const NORMAL = `{
vec3 h = vec3(0.); vec3 pa = phase(vW.xz, dir, 0.), pb = phase(vW.xz, dir, 1.);
for (int i = 0; i < 3; i++) { vec2 o = i == 1 ? vec2(.22, 0.) : i == 2 ? vec2(0., .22) : vec2(0.); float y = 0.; if (runs < 1.) y += still(vW.xz + o) * (1. - runs); if (runs > 0.) y += (ripple(pa.xy + o, dir) * pa.z + ripple(pb.xy + o, dir) * pb.z) * runs; h[i] = y + wake(vW.xz + o, stone).x * .5; }
float k = .55 * (.12 + .88 * away); normal = normalize((viewMatrix * vec4(normalize(vec3((h.x - h.y) * k, 1., (h.x - h.z) * k)), 0.)).xyz);
}`;
