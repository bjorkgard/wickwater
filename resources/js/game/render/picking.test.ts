import {
    MeshStandardMaterial,
    PerspectiveCamera,
    Vector2,
    Vector3,
} from 'three';
import type { Mesh } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { noFlags } from '../sim/roads';
import { testValley } from '../sim/test-valley';
import { DROP, Ground } from './ground';
import type { Files } from './look.js';
import { Marker, Picking, pickNode, squaresOn, visibleHeight } from './picking';
import { FlagMeshes } from './roads';
import { createTerrain, squaresOf } from './terrain';

// Node cannot load pictures, and the shape of the land does not need them.
vi.mock('./look.js', () => ({
    color: () => null,
    surface: () => new MeshStandardMaterial(),
}));

const size = 128;
const map = testValley(size);
const ground = new Ground(map);
const nodes = Array.from({ length: size * size }, (_, node) => node);
let squares: Mesh[];
const noFlagMeshes = new FlagMeshes(ground, {} as Files);

beforeAll(async () => {
    const terrain = await createTerrain(
        ground,
        {} as Files,
        () => Promise.resolve(),
        () => {},
    );
    squares = squaresOn(ground, terrain);
});

const isWet = (node: number) => map.water[node] > map.height[node];

/**
 * The nodes of a square of `side` nodes with this first column and row. Not the
 * outermost ones: half of what is near them lies outside the map.
 */
const square = (column: number, row: number, side: number) =>
    nodes.filter((node) => {
        const [x, y] = [node % size, Math.floor(node / size)];

        if (Math.min(x, y) === 0 || Math.max(x, y) === size - 1) {
            return false;
        }

        return x >= column && x < column + side && y >= row && y < row + side;
    });

const around = (node: number, reach: number) =>
    square(
        (node % size) - reach,
        Math.floor(node / size) - reach,
        reach * 2 + 1,
    );

/** How far land and water stay below the line from the eye to the node. */
function clearance(eye: Vector3, node: number): number {
    const { x, z } = ground.position(node);
    const to = new Vector3(x, visibleHeight(ground, x, z), z);
    const length = eye.distanceTo(to);
    const point = new Vector3();
    let least = Infinity;

    // The last meters always come close, because the line ends on the land.
    for (let along = 0; along < length - 3; along += 1) {
        point.lerpVectors(eye, to, along / length);
        least = Math.min(
            least,
            point.y - visibleHeight(ground, point.x, point.z),
        );
    }

    return least;
}

/** Looks at the middle one of the nodes and picks each of them. */
function pickAll(wanted: number[], distance: number, turn: number) {
    const middle = ground.position(wanted[Math.floor(wanted.length / 2)]);
    const target = new Vector3(
        middle.x,
        visibleHeight(ground, middle.x, middle.z),
        middle.z,
    );
    // The angle of the approved sample, unless the land is in the way.
    const eye = new PerspectiveCamera(34, 16 / 9, 1, 9000);
    eye.position.setFromSphericalCoords(distance, 1.1, turn).add(target);
    eye.position.y = Math.max(
        eye.position.y,
        visibleHeight(ground, eye.position.x, eye.position.z) + 6,
    );
    eye.lookAt(target);
    eye.updateMatrixWorld();

    const wrong: string[] = [];
    let seen = 0;

    for (const node of wanted) {
        const { x, z } = ground.position(node);
        const point = new Vector3(x, visibleHeight(ground, x, z), z).project(
            eye,
        );

        if (
            Math.abs(point.x) > 1 ||
            Math.abs(point.y) > 1 ||
            point.z > 1 ||
            clearance(eye.position, node) < 0.3
        ) {
            continue;
        }

        seen++;
        const picked = pickNode(
            new Vector2(point.x, point.y),
            eye,
            squares,
            ground,
            noFlagMeshes,
        );

        if (picked !== node) {
            wrong.push(`${node} gave ${picked}`);
        }
    }

    return { seen, wrong };
}

const steepness = (node: number) => {
    const { x, z } = ground.position(node);
    const { east, south } = ground.slope(x, z);

    return Math.hypot(east, south);
};
const steepest = squaresOf(size)
    .map(([column, row]) => square(column, row, 32))
    .reduce((a, b) => {
        const total = (all: number[]) =>
            all.reduce((sum, node) => sum + steepness(node), 0);

        return total(b) > total(a) ? b : a;
    });
const deepest = nodes
    .filter((node) => map.flow[node] > 0)
    .reduce((a, b) =>
        map.water[b] - map.height[b] > map.water[a] - map.height[a] ? b : a,
    );
const shore = nodes.find(
    (node) =>
        map.water[node] === 0 &&
        isWet(node) &&
        !isWet(node - size) &&
        Math.abs((node % size) - 30) < 5,
)!;

describe.each([
    ['nearest', 25],
    ['middle', 90],
    ['farthest', 260],
])('from the %s zoom', (_, distance) => {
    it.each([
        ['the steepest square', () => steepest.filter((_, i) => i % 10 === 0)],
        ['a deep river bend', () => around(deepest, 6)],
        ['a shoreline', () => around(shore, 6)],
    ])('picks every node seen in %s', (_name, wanted) => {
        let seen = 0;
        const wrong: string[] = [];

        for (const turn of [0, 0.8, 2.1, 3.9, 5.3]) {
            const result = pickAll(wanted(), distance, turn);
            seen += result.seen;
            wrong.push(...result.wrong);
        }

        expect(wrong).toEqual([]);
        expect(seen).toBeGreaterThan(20);
    });
});

describe('picking', () => {
    it('leaves only the large mesh around the map out', () => {
        expect(squares).toHaveLength(squaresOf(size).length * 2);
    });

    const eye = new PerspectiveCamera(34, 1, 1, 9000);
    const look = (from: Vector3, to: Vector3, flags = noFlagMeshes) => {
        eye.position.copy(from);
        eye.lookAt(to);
        eye.updateMatrixWorld();

        return pickNode(new Vector2(), eye, squares, ground, flags);
    };

    it('takes the water that is seen, not the bed behind it', () => {
        const { x, z } = ground.position(deepest);
        const level = visibleHeight(ground, x, z);
        expect(level).toBeGreaterThan(ground.height(x, z) + 1);
        expect(
            look(new Vector3(x, level + 7, z + 20), new Vector3(x, level, z)),
        ).toBe(deepest);
    });

    it('takes the flag that is seen, not the land behind it', () => {
        const node = 6169;
        const { x, y, z } = ground.position(node);
        const flags = new FlagMeshes(ground, {} as Files);
        flags.show(noFlags(size).with(node, 0));
        const from = new Vector3(x + 6, y + 12, z + 40);

        for (const [what, to] of [
            ['the foot', new Vector3(x, y + 0.1, z)],
            ['the top of the pole', new Vector3(x, y + 2.3, z)],
            ['the cloth', new Vector3(x + 0.6, y + 2, z)],
            ['its far corner', new Vector3(x + 1, y + 1.7, z)],
        ] as const) {
            expect(look(from, to, flags), what).toBe(node);
        }

        // Without the flag, the same clicks reach the land far behind it.
        const cloth = new Vector3(x + 0.6, y + 2, z);
        expect(look(from, cloth)).not.toBe(node);
        // Beside and above the flag nothing is in the way.
        expect(look(from, new Vector3(x - 0.6, y + 2, z), flags)).not.toBe(
            node,
        );
        expect(look(from, new Vector3(x + 0.6, y + 2.6, z), flags)).not.toBe(
            node,
        );

        // From below the ground, the land comes first.
        const hill = steepest[500];
        const top = ground.position(hill);
        flags.show(noFlags(size).with(hill, 0));
        const { east, south } = ground.slope(top.x, top.z);
        const uphill = new Vector3(east, 0, south).setLength(60);
        const behind = new Vector3(top.x, top.y + 1, top.z).add(uphill);
        behind.y = ground.height(behind.x, behind.z) + 1;
        const seen = look(behind, new Vector3(top.x, top.y + 1, top.z), flags);
        expect(seen).toBe(hill);
        expect(
            look(behind, new Vector3(top.x, top.y - 6, top.z), flags),
        ).not.toBe(hill);
    });

    it('finds nothing in the sky or on land outside the map', () => {
        const over = new Vector3(100, 200, 100);
        expect(look(over, new Vector3(100, 300, -100))).toBe(-1);
        expect(look(over, new Vector3(-150, 0, 100))).toBe(-1);
    });

    it('finds nothing behind a mountain outside the map', () => {
        let ridge = new Vector3();

        for (let x = -600; x < -50; x += 5) {
            const z = ground.depth / 3;
            const height = ground.height(x, z);

            if (height > ridge.y) {
                ridge = new Vector3(x, height, z);
            }
        }

        const inside = new Vector3(40, ground.height(40, ridge.z), ridge.z);
        const behind = ridge.clone().sub(inside).setY(0).setLength(200);
        const from = ridge
            .clone()
            .add(behind)
            .setY(ridge.y - 20);
        expect(look(from, inside)).toBe(-1);
    });

    it('finds nothing behind the sea outside the map', () => {
        const from = new Vector3(330, 19, 505);

        for (const z of [449, ground.depth + 1]) {
            expect(look(from, new Vector3(291, -DROP, z))).toBe(-1);
        }

        // One meter further the sea lies on the map.
        const { depth } = ground;
        const node = look(from, new Vector3(291, -DROP, depth - 1));
        expect(node).toBe(ground.nearestNode(291, depth - 1));
    });
});

describe('a marker', () => {
    const eye = new Vector3(0, 60, 0);

    it.each([
        ['the river', () => deepest],
        ['a shoreline', () => shore],
        ['a slope', () => steepest[500]],
    ])('lies just above what is seen of %s', (_name, node) => {
        const marker = new Marker(ground, 1.7);
        marker.show(node(), eye);
        const { position } = marker.mesh.geometry.attributes;
        const gaps = Array.from(
            { length: position.count },
            (_, i) =>
                position.getY(i) -
                visibleHeight(ground, position.getX(i), position.getZ(i)),
        );

        expect(marker.mesh.visible).toBe(true);
        expect(Math.min(...gaps)).toBeGreaterThan(0.1);
        expect(Math.max(...gaps)).toBeLessThan(0.7);
    });

    it('grows with the distance and hides without a node', () => {
        const marker = new Marker(ground, 1.7);
        const { x, y, z } = ground.position(deepest);
        const { geometry } = marker.mesh;
        marker.show(deepest, new Vector3(x, y + 50, z));
        const near = geometry.boundingSphere!.radius;
        marker.show(deepest, new Vector3(x, y + 250, z));
        expect(geometry.boundingSphere!.radius).toBeGreaterThan(near * 1.8);

        marker.show(-1, eye);
        expect(marker.mesh.visible).toBe(false);
    });
});

describe('the pointer', () => {
    /** A view with a canvas that only knows its size and its events. */
    const open = () => {
        const canvas = Object.assign(new EventTarget(), {
            clientWidth: 800,
            clientHeight: 600,
        });
        const eye = new PerspectiveCamera(34, 4 / 3, 1, 9000);
        const { x, y, z } = ground.position(deepest);
        eye.position.set(x, y + 60, z + 40);
        eye.lookAt(x, y, z);
        eye.updateMatrixWorld();
        const picked: number[] = [];
        const pickedBy: string[] = [];
        const hovered: number[] = [];
        const picking = new Picking({
            canvas: canvas as unknown as HTMLCanvasElement,
            eye,
            ground,
            terrain: squares,
            things: noFlagMeshes,
            onPick: (node, by) => {
                picked.push(node);
                pickedBy.push(by);
            },
            onHover: (node) => hovered.push(node),
        });
        const send = (type: string, x = 0, more: object = {}) =>
            canvas.dispatchEvent(
                Object.assign(new Event(type), {
                    offsetX: 400 + x,
                    offsetY: 300,
                    pointerType: 'mouse',
                    isPrimary: true,
                    button: 0,
                    ...more,
                }),
            );
        const [hover, mark] = picking.markers;

        return { picking, picked, pickedBy, hovered, eye, send, hover, mark };
    };

    it('clicks when the press moves under 5 pixels', () => {
        const { picking, picked, send } = open();
        send('pointerdown');
        send('pointermove', 4);
        send('pointerup', 4);
        expect(picked).toHaveLength(0);
        picking.update();
        picking.update();
        expect(picked).toHaveLength(1);
    });

    it('does not click after a drag, even back to where it began', () => {
        const { picking, picked, send } = open();
        send('pointerdown');
        send('pointerup', 5);
        send('pointerdown');
        send('pointermove', 60);
        send('pointermove', 0);
        send('pointerup', 0);
        picking.update();
        expect(picked).toEqual([]);
    });

    it('does not click with a second finger, a right button or a lost press', () => {
        const { picking, picked, send } = open();
        const first = { pointerType: 'touch' };
        const second = { pointerType: 'touch', isPrimary: false };
        send('pointerdown', 0, first);
        send('pointerdown', 90, second);
        send('pointerup', 90, second);
        send('pointerup', 0, first);
        send('pointerdown', 0, { button: 2 });
        send('pointerup', 0, { button: 2 });
        send('pointerdown');
        send('pointercancel');
        send('pointerup');
        picking.update();
        expect(picked).toEqual([]);
    });

    it('hovers with a mouse, not with a finger', () => {
        const { picking, send, hover } = open();
        send('pointermove', 0, { pointerType: 'touch' });
        picking.update();
        expect(hover.visible).toBe(false);
        send('pointermove');
        picking.update();
        expect(hover.visible).toBe(true);
        send('pointerleave');
        picking.update();
        expect(hover.visible).toBe(false);
    });

    it('tells whether a mouse, a finger or a key picked', () => {
        const { picking, pickedBy, send } = open();

        for (const pointerType of ['mouse', 'pen', 'touch']) {
            send('pointerdown', 0, { pointerType });
            send('pointerup', 0, { pointerType });
            picking.update();
        }

        send('keydown', 0, { key: 'Enter' });
        picking.update();
        expect(pickedBy).toEqual(['mouse', 'mouse', 'touch', 'key']);
    });

    it('tells each node it comes to once, and nothing when only the camera moves', () => {
        const { picking, hovered, eye, send } = open();
        send('pointermove', 0);
        picking.update();
        send('pointermove', 1);
        picking.update();
        expect(hovered).toHaveLength(1);

        eye.position.x += 20;
        eye.updateMatrixWorld();
        picking.update();
        send('pointerleave');
        picking.update();
        expect(hovered).toHaveLength(1);

        send('pointermove', 100);
        picking.update();
        expect(hovered).toHaveLength(2);
        expect(hovered[1]).not.toBe(hovered[0]);

        // Whoever comes back asks again, also without a frame in between.
        send('pointerleave');
        send('pointermove', 100);
        picking.update();
        expect(hovered).toHaveLength(3);
        expect(hovered[2]).toBe(hovered[1]);
    });

    it('marks what the engine says, not what was clicked', () => {
        const { picking, send, mark } = open();
        send('pointerdown');
        send('pointerup');
        picking.update();
        expect(mark.visible).toBe(false);
        picking.setMark(deepest);
        picking.update();
        expect(mark.visible).toBe(true);
    });
});
