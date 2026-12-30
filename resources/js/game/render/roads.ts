import {
    CylinderGeometry,
    DataTexture,
    DoubleSide,
    Group,
    IcosahedronGeometry,
    InstancedMesh,
    LinearFilter,
    LinearMipmapLinearFilter,
    Matrix4,
    MeshStandardMaterial,
    PlaneGeometry,
    SRGBColorSpace,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noFlags } from '../sim/roads';
import type { Flags } from '../sim/roads';
import { noise } from './ground';
import type { Ground } from './ground';
import { surface } from './look.js';
import type { Files } from './look.js';
import { worn } from './water';

const SOOT = 0x1b1614;
const BONE = 0xf1efe6;

/** Woad, Madder, Bone and Heather, in the order of the players. */
const PLAYER_COLORS = [0x4c8df0, 0xd6405b, BONE, 0xb57be0];

/** Meters of the cloth, and of its outline and of the edge inside that. */
const WIDTH = 1;
const HEIGHT = 0.7;
const LINE = 0.05;

/** Meters from the foot of the pole to its top, and to the middle of the cloth. */
const POLE = 2.4;
const CLOTH = 2;

/** Meters the pole goes into the ground, which is drawn lower from far away. */
const SUNK = 0.4;

const PIXELS_PER_METER = 160;

type FlagMesh = InstancedMesh<BufferGeometry, MeshStandardMaterial[]>;

/** Every flag on the map. They are scenery: a click goes through to the land. */
export class FlagMeshes {
    /** Add this to the scene. */
    readonly group = new Group();
    /** Seconds. The cloth moves with it. */
    readonly time = { value: 0 };
    /** The pole, the stones at its foot and the cloth. */
    private readonly materials: MeshStandardMaterial[];
    /** One for each player, with its own part of the cloth picture. */
    private readonly shapes: BufferGeometry[];
    private meshes: FlagMesh[] = [];

    constructor(
        private readonly ground: Ground,
        files: Files,
    ) {
        this.materials = [
            surface(files, 'bark_brown_02', { metres: 1, tint: '#8d8074' }),
            surface(files, 'rock_face_03', { metres: 3, tint: '#8f9396' }),
            clothMaterial(this.time),
        ];
        this.shapes = PLAYER_COLORS.map((_, player) => flagShape(player));
        // Also without flags, so the first one does not wait for its shader.
        this.show(noFlags(ground.map.size));
    }

    /** Draws these flags and no others. */
    show(flags: Flags): void {
        this.clear();
        this.meshes = this.shapes.map((shape, player) => {
            const nodes = [...flags.keys()].filter(
                (node) => flags[node] === player,
            );
            const mesh: FlagMesh = new InstancedMesh(
                shape,
                this.materials,
                nodes.length,
            );
            nodes.forEach((node, i) => {
                const { x, y, z } = this.ground.position(node);
                mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, y, z));
            });
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            // They stand all over the map, so some are nearly always in sight.
            mesh.frustumCulled = false;

            return mesh;
        });
        this.group.add(...this.meshes);
    }

    dispose(): void {
        this.clear();
        this.shapes.forEach((shape) => shape.dispose());

        for (const material of this.materials) {
            material.map?.dispose();
            material.dispose();
        }
    }

    private clear(): void {
        this.group.clear();
        this.meshes.forEach((mesh) => mesh.dispose());
    }
}

function flagShape(player: number): BufferGeometry {
    const pole = new CylinderGeometry(0.034, 0.045, POLE + SUNK, 7);
    const stones = [0, 1, 2].map((i) =>
        worn(new IcosahedronGeometry(1, 2), 0.3)
            .rotateY(i * 2)
            .scale(0.17, 0.13, 0.17)
            .translate(
                Math.cos(i * 2.1) * 0.17,
                0.05,
                Math.sin(i * 2.1) * 0.17,
            ),
    );
    const cloth = new PlaneGeometry(WIDTH, HEIGHT, 14, 4);
    const { uv } = cloth.attributes;

    for (let i = 0; i < uv.count; i++) {
        uv.setY(i, (uv.getY(i) + player) / PLAYER_COLORS.length);
    }

    return mergeGeometries(
        [
            pole.translate(0, (POLE - SUNK) / 2, 0).toNonIndexed(),
            mergeGeometries(stones),
            cloth.translate(WIDTH / 2 + 0.03, CLOTH, 0).toNonIndexed(),
        ],
        true,
    );
}

/**
 * The color at a point of the cloth, in meters from the pole and from the top.
 * Exported for its test.
 */
export function clothColor(player: number, x: number, y: number): number {
    const edge = Math.min(x, WIDTH - x, y, HEIGHT - y);

    if (edge < LINE) {
        return SOOT;
    }

    if (edge < LINE * 2) {
        return BONE;
    }

    return isPattern(player, x / WIDTH, y / HEIGHT)
        ? SOOT
        : PLAYER_COLORS[player];
}

/** Both numbers go from 0 to 1. */
function isPattern(player: number, across: number, down: number): boolean {
    switch (player) {
        case 1:
            // A diagonal band.
            return Math.abs(across + down - 1) < 0.12;
        case 2:
            // Two bars.
            return Math.abs(down - 0.3) < 0.1 || Math.abs(down - 0.7) < 0.1;
        case 3:
            // A dot.
            return (
                Math.hypot((across - 0.5) * WIDTH, (down - 0.5) * HEIGHT) <
                WIDTH / 4
            );
        default:
            return false;
    }
}

/** The cloths of all players, the first one at the bottom. */
function clothPicture(): DataTexture {
    const width = Math.round(WIDTH * PIXELS_PER_METER);
    const height = Math.round(HEIGHT * PIXELS_PER_METER);
    const rows = height * PLAYER_COLORS.length;
    const pixels = new Uint8Array(width * rows * 4);

    for (let i = 0; i < width * rows; i++) {
        const column = i % width;
        const row = Math.floor(i / width);
        const color = clothColor(
            Math.floor(row / height),
            (column + 0.5) / PIXELS_PER_METER,
            HEIGHT - ((row % height) + 0.5) / PIXELS_PER_METER,
        );
        // Woven and weathered, never one flat color.
        const shade =
            0.84 +
            noise(column * 0.9, row * 0.9) * 0.1 +
            noise(column * 0.06, row * 0.06) * 0.06;

        for (let part = 0; part < 3; part++) {
            pixels[i * 4 + part] = ((color >> (16 - part * 8)) & 255) * shade;
        }

        pixels[i * 4 + 3] = 255;
    }

    const picture = new DataTexture(pixels, width, rows);
    picture.colorSpace = SRGBColorSpace;
    picture.magFilter = LinearFilter;
    picture.minFilter = LinearMipmapLinearFilter;
    picture.generateMipmaps = true;
    picture.anisotropy = 8;
    picture.needsUpdate = true;

    return picture;
}

function clothMaterial(time: { value: number }): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
        map: clothPicture(),
        // Or the sun would bleach the colors of the players.
        color: '#b4b4b4',
        side: DoubleSide,
        roughness: 0.92,
    });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nuniform float uTime;',
            )
            .replace('#include <beginnormal_vertex>', WAVE_NORMAL)
            .replace('#include <begin_vertex>', WAVE);
    };

    return material;
}

// Waves run away from the pole, and each flag is at another point of them.
const WAVE_NORMAL = `#include <beginnormal_vertex>
float wave = position.x * 7.5 - position.y * 2.3 - uTime * 3.1 + instanceMatrix[3].x;
objectNormal = normalize(objectNormal + vec3(-cos(wave) * .55 * position.x, 0., 0.));`;
const WAVE = `#include <begin_vertex>
transformed.z += sin(wave) * .085 * position.x;
transformed.y -= position.x * position.x * .09;`;
