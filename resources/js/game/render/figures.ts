import {
    BufferAttribute,
    CapsuleGeometry,
    CylinderGeometry,
    DoubleSide,
    LatheGeometry,
    MeshDepthMaterial,
    MeshStandardMaterial,
    Quaternion,
    SphereGeometry,
    Vector2,
    Vector3,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { joined } from './goods';
import { colored } from './roads';

/**
 * How people and donkeys look, and how they bend. Each shape stands upright with
 * straight limbs, and the vertex shader puts it in its pose: `poseLines`.
 */

/** Where a leg hangs, in meters, and when it steps. */
export interface Leg {
    x: number;
    z: number;
    /** Its place in the round of all legs, from 0 to 1. */
    offset: number;
    /** 1 when its middle joint bends to the front, -1 when to the back. */
    bend: number;
}

/** The measures of a walk, for someone of size 1. */
export interface Body {
    legs: Leg[];
    /** Heights of the joints of a leg. */
    hip: number;
    knee: number;
    ankle: number;
    /** How much longer the bones are, so the joint in the middle is never locked. */
    slack: number;
    /** Where a foot turns when its heel is up, and when its toes are. */
    toe: number;
    heel: number;
    /** Meters in one round of all legs. */
    stride: number;
    /** The part of a round in which a foot is on the ground. */
    duty: number;
    /** Meters that a foot is lifted. */
    lift: number;
    /** Meters that a hip goes to and fro with its leg. */
    sway: number;
}

export const MAN: Body = {
    legs: [
        { x: -0.1, z: 0, offset: 0, bend: 1 },
        { x: 0.1, z: 0, offset: 0.5, bend: 1 },
    ],
    hip: 0.93,
    knee: 0.49,
    ankle: 0.07,
    slack: 1.004,
    toe: 0.1,
    heel: -0.07,
    stride: 1.4,
    duty: 0.55,
    lift: 0.05,
    sway: 0.04,
};

/** One leg after the other: behind on a side, and then in front on that side. */
export const BEAST: Body = {
    legs: [
        { x: -0.125, z: -0.42, offset: 0, bend: -1 },
        { x: -0.125, z: 0.33, offset: 0.75, bend: 1 },
        { x: 0.125, z: -0.42, offset: 0.5, bend: -1 },
        { x: 0.125, z: 0.33, offset: 0.25, bend: 1 },
    ],
    hip: 0.86,
    knee: 0.4,
    ankle: 0.08,
    slack: 1.02,
    toe: 0.04,
    heel: -0.04,
    stride: 1.4,
    duty: 0.6,
    lift: 0.09,
    sway: 0.07,
};

/** Where the hands of a man hold a load: in front of the chest. */
export const HOLD: Point = [0, 1.02, 0.36];

/** What a corner of a shape belongs to. A leg has three parts from `THIGH` on. */
const TRUNK = 0;
const HEAD = 1;
const TUNIC = 2;
const UPPER_ARM = 3;
const LOWER_ARM = 4;
const THIGH = 5;
const SHIN = 6;
const FOOT = 7;

/** Heights of the joints of an arm. */
const SHOULDER = 1.41;
const ELBOW = 1.16;
const HAND = 0.89;

/**
 * How far shoulder and elbow are turned to hold a load, in radians. That puts
 * the hands 1.05 m high and 0.32 m in front, and 0.2 m to each side.
 */
const HOLDING = [0.325, 0.772];

const glsl = (value: number) => value.toFixed(4);
const isPart = (part: number) => `abs(part - ${glsl(part)}) < .5`;

/**
 * Shader lines that bend one corner of a shape. They change `x`, `y`, `z` and
 * the normal `nx`, `ny`, `nz`, and read:
 * - `part` and `limb`: what it belongs to, and which leg or arm;
 * - `phase`: how much of a round is walked, from 0 to 1;
 * - `walk` and `hold`: how much he walks and holds a load, from 0 to 1;
 * - `sway` and `look`: meters to the side and radians of the head;
 * - `sink`: meters that a donkey bends its legs;
 * - `f0x`, `f0y`, `f0z`, `f0turn` and so on: where each foot is, and its turn.
 *
 * They use only single numbers, so that the tests can run the same lines.
 */
export function poseLines(body: Body): string {
    const isMan = body === MAN;
    const { legs, hip, knee, ankle, slack, toe, heel, duty, sway } = body;
    const [thigh, shin] = [(hip - knee) * slack, (knee - ankle) * slack];
    const lowest = legs.reduce((all, _, i) => `min(${all}, f${i}y)`, '0.');

    return `float turn = phase * 6.283185;
${
    isMan
        ? // Lowest when both feet are down. Downhill he bends his knees.
          `float low = walk * .035 * (1. + cos(2. * turn - .314)) + abs(sway) * .15 - .5 * ${lowest};
float aside = sway - .02 * walk * cos(turn - 1.73);`
        : `float low = sink;
float aside = 0.;`
}
${legs
    .map(
        ({ z, offset }, i) => `float p${i} = fract(phase + ${glsl(offset)});
float heel${i} = walk * (${isMan ? '.7' : '.6'} * smoothstep(${glsl(duty * 0.6)}, ${glsl(duty)}, p${i}) * (1. - smoothstep(${glsl(duty)}, ${glsl(duty + 0.35)}, p${i}))${isMan ? ` - .3 * smoothstep(.75, 1., p${i}) - .3 * (1. - smoothstep(0., .1, p${i}))` : ''});
float pivot${i} = heel${i} > 0. ? ${glsl(toe)} : ${glsl(heel)};
float ahead${i} = pivot${i} - pivot${i} * cos(heel${i}) + ${glsl(ankle)} * sin(heel${i});
float hipZ${i} = ${glsl(z)} + ${glsl(sway)} * walk * cos(6.283185 * p${i});
float wayY${i} = f${i}y + ${glsl(ankle)} * cos(heel${i}) + pivot${i} * sin(heel${i}) - ${glsl(hip)} + low;
float wayZ${i} = f${i}z + ahead${i} * cos(f${i}turn) - hipZ${i};
float reach${i} = sqrt(wayY${i} * wayY${i} + wayZ${i} * wayZ${i});
float longer${i} = max(1., reach${i} / ${glsl(thigh + shin)});
float thigh${i} = ${glsl(thigh)} * longer${i};
float shin${i} = ${glsl(shin)} * longer${i};
float bend${i} = acos(clamp((thigh${i} * thigh${i} + reach${i} * reach${i} - shin${i} * shin${i}) / (2. * thigh${i} * reach${i}), -1., 1.));
float hip${i} = atan(wayZ${i}, -wayY${i}) + ${glsl(legs[i].bend)} * bend${i} * bend${i} / (bend${i} + .2);
float kneeY${i} = -thigh${i} * cos(hip${i});
float kneeZ${i} = thigh${i} * sin(hip${i});
float knee${i} = atan(wayZ${i} - kneeZ${i}, kneeY${i} - wayY${i});`,
    )
    .join('\n')}
float angle = 0.;
float stretch = 1.;
float fromY = 0.;
float fromZ = 0.;
float toY = 0.;
float toZ = 0.;
if (part > ${glsl(FOOT - 0.5)}) {
${legs
    .map(
        ({ x, z }, i) => `if (abs(limb - ${glsl(i)}) < .5) {
float side = x - ${glsl(x)};
float along = z - ${glsl(z)} - pivot${i};
float ahead = pivot${i} + along * cos(heel${i}) + y * sin(heel${i});
float level = nz * cos(heel${i}) + ny * sin(heel${i});
ny = ny * cos(heel${i}) - nz * sin(heel${i});
nz = level * cos(f${i}turn) - nx * sin(f${i}turn);
nx = nx * cos(f${i}turn) + level * sin(f${i}turn);
y = f${i}y + y * cos(heel${i}) - along * sin(heel${i});
x = f${i}x + side * cos(f${i}turn) + ahead * sin(f${i}turn);
z = f${i}z + ahead * cos(f${i}turn) - side * sin(f${i}turn);
}`,
    )
    .join('\n')}
} else if (part > ${glsl(THIGH - 0.5)}) {
${legs
    .map(
        ({ x, z }, i) => `if (abs(limb - ${glsl(i)}) < .5) {
x += mix(aside, f${i}x - ${glsl(x)} + ahead${i} * sin(f${i}turn), clamp((${glsl(hip)} - y) / ${glsl(hip - ankle)}, 0., 1.));
fromZ = ${glsl(z)};
toY = ${glsl(hip)} - low;
toZ = hipZ${i};
if (${isPart(SHIN)}) {
fromY = ${glsl(knee)};
angle = knee${i};
toY += kneeY${i};
toZ += kneeZ${i};
stretch = sqrt((wayY${i} - kneeY${i}) * (wayY${i} - kneeY${i}) + (wayZ${i} - kneeZ${i}) * (wayZ${i} - kneeZ${i})) / ${glsl(knee - ankle)};
} else {
fromY = ${glsl(hip)};
angle = hip${i};
stretch = thigh${i} / ${glsl(hip - knee)};
}
}`,
    )
    .join('\n')}
}${isMan ? MAN_ABOVE : BEAST_ABOVE}
if (fromY > 0.) {
float down = (y - fromY) * stretch;
float out_ = z - fromZ;
float up = ny;
y = toY + down * cos(angle) + out_ * sin(angle);
z = toZ - down * sin(angle) + out_ * cos(angle);
ny = up * cos(angle) + nz * sin(angle);
nz = nz * cos(angle) - up * sin(angle);
}`;
}

// What is above the legs of a man. His arms swing against his legs. The more he
// holds, the less his hands follow his body, so a load is carried evenly.
const MAN_ABOVE = ` else if (part > ${glsl(UPPER_ARM - 0.5)}) {
float holds = hold * hold * (3. - 2. * hold);
float back = cos(turn + limb * 3.141593);
float upper = mix(-.05 + walk * (.1 - .5 * back), ${glsl(HOLDING[0])}, holds);
float lower = upper + mix(.25 + walk * (.35 - .25 * back), ${glsl(HOLDING[1])}, holds);
float free = 1. - holds * clamp((${glsl(SHOULDER)} - y) / ${glsl(SHOULDER - ELBOW)}, 0., 1.);
angle = upper;
fromY = ${glsl(SHOULDER)};
toY = ${glsl(SHOULDER)} - low * free;
toZ = .024 * walk * free;
x += aside * free;
if (${isPart(LOWER_ARM)}) {
angle = lower;
fromY = ${glsl(ELBOW)};
toY -= ${glsl(SHOULDER - ELBOW)} * cos(upper);
toZ += ${glsl(SHOULDER - ELBOW)} * sin(upper);
x += (.5 - limb) * .18 * holds * clamp((${glsl(ELBOW)} - y) / ${glsl(ELBOW - HAND)}, 0., 1.);
}
} else {
if (${isPart(HEAD)}) {
float side = x;
float front = nx;
x = side * cos(look) + z * sin(look);
z = z * cos(look) - side * sin(look);
nx = front * cos(look) + nz * sin(look);
nz = nz * cos(look) - front * sin(look);
}
if (${isPart(TUNIC)}) {
z += max(0., ${glsl(MAN.hip)} - y) * 1.3 * mix(sin(hip0), sin(hip1), smoothstep(-.1, .1, x));
}
x += aside;
z += .05 * walk * (y - ${glsl(MAN.hip)});
y -= low;
}`;

// The back of a donkey does not bob, because its load lies there. It tilts with the
// land, but not here: the load has to know.
const BEAST_ABOVE = ` else if (${isPart(HEAD)}) {
float side = x;
float front = nx;
float ahead = z - .35;
x = side * cos(look) + ahead * sin(look);
z = .35 + ahead * cos(look) - side * sin(look);
y += .04 * walk * ahead * sin(2. * turn);
nx = front * cos(look) + nz * sin(look);
nz = nz * cos(look) - front * sin(look);
}
if (part < ${glsl(UPPER_ARM - 0.5)}) {
y -= low;
}`;

/** Numbers that each figure has for itself, and how many of them. */
export const poseNumbers = ({ legs }: Body): [name: string, size: number][] => [
    ['aGait', 3],
    ['aIdle', 3],
    ...legs.map((_, i): [string, number] => [`aFoot${i}`, 4]),
];

/** Bends every shape of this body, and its shadow in the same way. */
export function poseMaterials(body: Body): {
    material: MeshStandardMaterial;
    shadow: MeshDepthMaterial;
} {
    const pars = `#include <common>
attribute vec2 aPart;
${poseNumbers(body)
    .map(([name, size]) => `attribute vec${size} ${name};`)
    .join('\n')}
void pose(inout vec3 at, inout vec3 way) {
float x = at.x, y = at.y, z = at.z, nx = way.x, ny = way.y, nz = way.z;
float part = aPart.x, limb = aPart.y, phase = aGait.x, walk = aGait.y, hold = aGait.z, sway = aIdle.x, look = aIdle.y, sink = aIdle.z;
${body.legs
    .map(
        (_, i) =>
            `float f${i}x = aFoot${i}.x, f${i}y = aFoot${i}.y, f${i}z = aFoot${i}.z, f${i}turn = aFoot${i}.w;`,
    )
    .join('\n')}
${poseLines(body)}
at = vec3(x, y, z);
way = vec3(nx, ny, nz);
}`;
    const bend = (material: Material, ...lines: [string, string][]) => {
        material.onBeforeCompile = (shader) => {
            for (const [from, to] of [['#include <common>', pars], ...lines]) {
                shader.vertexShader = shader.vertexShader.replace(from, to);
            }
        };
        material.customProgramCacheKey = () => pars;
    };
    const material = new MeshStandardMaterial({
        vertexColors: true,
        // The tunic is open below.
        side: DoubleSide,
        roughness: 0.85,
    });
    bend(
        material,
        [
            '#include <beginnormal_vertex>',
            'vec3 objectNormal = normal, bent = position;\npose(bent, objectNormal);',
        ],
        ['#include <begin_vertex>', 'vec3 transformed = bent;'],
    );
    const shadow = new MeshDepthMaterial();
    bend(shadow, [
        '#include <begin_vertex>',
        'vec3 transformed = position, unused = normal;\npose(transformed, unused);',
    ]);

    return { material, shadow };
}

// Fog, dulled and warmer, or the sky would turn it blue like a player.
const CLOTH = '#8d8a7e';
const LEATHER = '#3a2e2a';
const SKIN = '#9a6a4b';
const HAIR = '#2a1f19';

type Point = [number, number, number];

/** Says what these shapes belong to. */
function as(part: number, limb: number, ...shapes: BufferGeometry[]) {
    return shapes.map((shape) => {
        const { count } = shape.attributes.position;
        const parts = Float32Array.from({ length: count * 2 }, (_, i) =>
            i % 2 ? limb : part,
        );

        return shape.setAttribute('aPart', new BufferAttribute(parts, 2));
    });
}

/**
 * A round limb from one point to another. From far away it has fewer sides and
 * is a little thicker, so it looks as wide as before.
 */
function limb(
    from: Point,
    to: Point,
    start: number,
    end: number,
    color: string,
    isFar = false,
): BufferGeometry {
    const [a, b] = [new Vector3(...from), new Vector3(...to)];
    const way = b.clone().sub(a);
    const wider = isFar ? 1.15 : 1;
    const shape = new CylinderGeometry(
        end * wider,
        start * wider,
        way.length(),
        isFar ? 4 : 7,
        1,
        isFar,
    );

    return colored(shape, color)
        .applyQuaternion(
            new Quaternion().setFromUnitVectors(
                new Vector3(0, 1, 0),
                way.normalize(),
            ),
        )
        .translate(...a.add(b).multiplyScalar(0.5).toArray());
}

/** A ball with this many sides, or a rough one for someone far away. */
function ball(
    size: number,
    color: string,
    sides: [number, number],
    isFar: boolean,
): BufferGeometry {
    return colored(
        isFar
            ? new SphereGeometry(size * 1.08, 5, 3)
            : new SphereGeometry(size, ...sides),
        color,
    );
}

/**
 * A Roman, 1.8 m tall, who looks along z: a short tunic to the knee, a broad
 * belt, sandals and short dark hair. The kit's person is only a model for it.
 * From 60 m away `isFar` looks the same.
 */
export function settler(isFar = false): BufferGeometry {
    const { knee, ankle, legs } = MAN;
    const tunic = new LatheGeometry(
        [
            ...(isFar ? [] : [[0.17, 0.52]]),
            [0.225, 0.5],
            [0.2, 0.76],
            [0.165, 1],
            ...(isFar ? [] : [[0.185, 1.13]]),
            [0.2, 1.3],
            [0.175, 1.42],
            ...(isFar ? [] : [[0.09, 1.49]]),
            [0.05, 1.5],
        ].map(([x, y]) => new Vector2(isFar ? x * 1.04 : x, y)),
        isFar ? 8 : 18,
    );
    const { position } = tunic.attributes;

    // Pleats that fall from the belt.
    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [
            position.getX(i),
            position.getY(i),
            position.getZ(i),
        ];
        const pleat =
            y < 0.9 && !isFar ? 1 + 0.07 * (i % 2 ? 1 : -1) * (1 - y) : 1;
        position.setXYZ(i, x * pleat, y, z * 0.68 * pleat);
    }

    tunic.computeVertexNormals();

    return joined([
        ...as(TUNIC, 0, colored(tunic, CLOTH)),
        ...as(
            TRUNK,
            0,
            colored(
                new CylinderGeometry(
                    isFar ? 0.186 : 0.182,
                    isFar ? 0.186 : 0.182,
                    0.065,
                    isFar ? 8 : 14,
                    1,
                    true,
                ),
                LEATHER,
            )
                .scale(1, 1, 0.72)
                .translate(0, 1, 0),
        ),
        ...legs.flatMap(({ x }, i) => {
            const side = Math.sign(x);
            const elbow: Point = [side * 0.27, ELBOW, 0];
            const hand: Point = [side * 0.29, HAND, 0];

            return [
                ...as(
                    THIGH,
                    i,
                    limb([x, 0.76, 0], [x, knee, 0], 0.064, 0.058, SKIN, isFar),
                ),
                ...as(
                    SHIN,
                    i,
                    limb(
                        [x, knee, 0],
                        [x, ankle, 0],
                        0.057,
                        0.036,
                        SKIN,
                        isFar,
                    ),
                    // The knee, which is seen when it bends.
                    ...(isFar
                        ? []
                        : [
                              ball(0.057, SKIN, [7, 4], isFar).translate(
                                  x,
                                  knee,
                                  0,
                              ),
                          ]),
                ),
                ...as(
                    FOOT,
                    i,
                    ball(1, LEATHER, [8, 5], isFar)
                        .scale(0.05, 0.04, 0.135)
                        .translate(x, isFar ? 0.043 : 0.04, 0.045),
                ),
                ...as(
                    UPPER_ARM,
                    i,
                    limb(
                        [side * 0.17, SHOULDER, 0],
                        elbow,
                        0.075,
                        0.066,
                        CLOTH,
                        isFar,
                    ),
                ),
                ...as(
                    LOWER_ARM,
                    i,
                    limb(elbow, hand, 0.042, 0.03, SKIN, isFar),
                    ball(0.045, SKIN, [7, 5], isFar).translate(...hand),
                ),
            ];
        }),
        ...as(
            HEAD,
            0,
            limb([0, 1.46, -0.01], [0, 1.6, 0.01], 0.055, 0.05, SKIN, isFar),
            colored(
                isFar
                    ? new SphereGeometry(0.084, 6, 4).scale(1, 1.38, 1)
                    : new CapsuleGeometry(0.078, 0.07, 3, 10),
                SKIN,
            )
                .scale(1, 1, 1.12)
                .translate(0, 1.67, 0.01),
            ...(isFar
                ? []
                : [
                      colored(new SphereGeometry(0.02, 5, 4), SKIN)
                          .scale(0.8, 1.2, 1)
                          .translate(0, 1.665, 0.1),
                  ]),
            // Open at the face.
            colored(
                new SphereGeometry(
                    isFar ? 0.1 : 0.098,
                    isFar ? 7 : 12,
                    isFar ? 3 : 6,
                    0,
                    Math.PI * 2,
                    0,
                    1.95,
                ),
                HAIR,
            )
                .scale(0.95, 1.02, 1.1)
                .rotateX(-0.65)
                .translate(0, 1.695, -0.012),
        ),
    ]);
}

// Gray-brown, and warmer than it looks, because the sky makes it blue.
const COAT = '#6b5641';
const BELLY = '#a08c72';
const MUZZLE = '#cdc3b0';
const MANE = '#2b2320';
const BLANKET = '#6e4a37';
const WOOD = '#6b523c';

/**
 * A donkey with a pack saddle, 1.15 m high at its back, which looks along z. Its
 * long ears, pale nose and dark mane tell it from any other animal. From 60 m
 * away `isFar` looks the same.
 */
export function donkey(isFar = false): BufferGeometry {
    const sides = [-1, 1];
    const { hip, knee, ankle, legs } = BEAST;
    // From the tail to the chest: how thick, and where along the body.
    const body = new LatheGeometry(
        [
            [0, -0.6],
            ...(isFar ? [] : [[0.13, -0.57]]),
            [0.22, -0.46],
            ...(isFar ? [] : [[0.245, -0.28]]),
            [0.25, -0.05],
            ...(isFar ? [] : [[0.24, 0.2]]),
            [0.225, 0.36],
            ...(isFar ? [] : [[0.15, 0.48]]),
            [0, 0.53],
        ].map(([x, y]) => new Vector2(isFar ? x * 1.04 : x, y)),
        isFar ? 8 : 14,
    )
        .rotateX(Math.PI / 2)
        .scale(0.9, 1.08, 1)
        .translate(0, 0.89, 0);
    const bar = (from: Point, to: Point, a: number, b: number, color: string) =>
        limb(from, to, a, b, color, isFar);

    return joined([
        ...as(
            TRUNK,
            0,
            colored(body, COAT),
            // A pale belly shows below the coat.
            ball(1, BELLY, [10, 5], isFar)
                .scale(0.17, 0.12, 0.4)
                .translate(0, 0.735, -0.04),
            // The dark line down its back.
            bar([0, 1.135, -0.5], [0, 1.145, 0.32], 0.03, 0.035, MANE),
            // A blanket over its back, and the strap that holds it all.
            colored(
                new CylinderGeometry(
                    0.265,
                    0.265,
                    0.6,
                    isFar ? 5 : 10,
                    1,
                    true,
                    Math.PI * 0.55,
                    Math.PI * 0.9,
                ),
                BLANKET,
            )
                .rotateX(Math.PI / 2)
                .scale(0.95, 1.08, 1)
                .translate(0, isFar ? 0.9 : 0.89, -0.05),
            colored(
                new CylinderGeometry(
                    isFar ? 0.265 : 0.257,
                    isFar ? 0.265 : 0.257,
                    0.05,
                    isFar ? 8 : 14,
                    1,
                    true,
                ),
                LEATHER,
            )
                .rotateX(Math.PI / 2)
                .scale(0.92, 1.08, 1)
                .translate(0, 0.885, 0.1),
            bar([0, 1.03, -0.57], [0, 0.72, -0.68], 0.03, 0.02, COAT),
            bar([0, 0.74, -0.675], [0, 0.5, -0.67], 0.022, 0.045, MANE),
            // The boards of the saddle, which hold the load.
            ...sides.flatMap((side) => [
                bar(
                    [side * 0.17, 1.2, -0.36],
                    [side * 0.17, 1.2, 0.26],
                    0.02,
                    0.02,
                    WOOD,
                ),
                ...[-0.24, 0.14].map((z) =>
                    bar(
                        [side * 0.25, 1.02, z],
                        [side * 0.03, 1.245, z],
                        0.022,
                        0.022,
                        WOOD,
                    ),
                ),
            ]),
        ),
        ...as(
            HEAD,
            0,
            bar([0, 0.98, 0.32], [0, 1.33, 0.66], 0.17, 0.1, COAT),
            // Upright hair along the neck.
            bar([0, 1.12, 0.3], [0, 1.47, 0.63], 0.045, 0.035, MANE).scale(
                0.8,
                1,
                1,
            ),
            bar([0, 1.38, 0.62], [0, 1.2, 0.92], 0.115, 0.075, COAT),
            ball(0.115, COAT, [9, 6], isFar).translate(0, 1.37, 0.64),
            ball(1, MUZZLE, [9, 6], isFar)
                .scale(0.078, 0.078, 0.1)
                .translate(0, 1.175, 0.95),
            ...sides.flatMap((side) => {
                const ear: Point = [side * 0.06, 1.43, 0.6];
                const bow: Point = [side * 0.11, 1.58, 0.585];
                const tip: Point = [side * 0.15, 1.74, 0.56];

                return [
                    bar(ear, bow, 0.032, 0.052, COAT),
                    bar(bow, tip, 0.052, 0.008, MANE),
                    ...(isFar
                        ? []
                        : [
                              // Eyes and nostrils.
                              ball(0.02, MANE, [5, 4], isFar).translate(
                                  side * 0.092,
                                  1.35,
                                  0.74,
                              ),
                              ball(0.014, MANE, [4, 3], isFar).translate(
                                  side * 0.035,
                                  1.185,
                                  1.04,
                              ),
                          ]),
                ];
            }),
        ),
        ...legs.flatMap(({ x, z }, i) => [
            ...as(THIGH, i, bar([x, hip, z], [x, knee, z], 0.095, 0.05, COAT)),
            ...as(
                SHIN,
                i,
                bar([x, knee, z], [x, ankle, z], 0.047, 0.036, BELLY),
            ),
            ...as(
                FOOT,
                i,
                bar([x, 0.09, z], [x, 0, z + 0.015], 0.042, 0.055, MANE),
            ),
        ]),
    ]);
}
