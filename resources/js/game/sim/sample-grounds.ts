import { neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap, MapSize } from './map';
import {
    closeness,
    FINE,
    noise,
    position,
    scatter,
    setLife,
    setResources,
    smoothGround,
    squareRoot,
} from './test-valley';

// Drawn like the test valley: positions in half meters, heights in decimeters.
const SIZE: MapSize = 128;

const COAST = 555;

/** x of the river at every 80 half meters to the south. */
const RIVER = [550, 535, 515, 505, 500, 505, 515, 505, 505];

/** Terrain, x, y, radius. What is left is grass, and shore along the water. */
const AREAS = [
    [TERRAIN.snow, 200, 150, 85],
    [TERRAIN.mountain, 380, 155, 95],
    [TERRAIN.rock, 668, 150, 78],
    [TERRAIN.lava, 830, 160, 82],
    [TERRAIN.desert, 292, 400, 85],
    [TERRAIN.marsh, 612, 395, 72],
    [TERRAIN.wasteland, 760, 400, 80],
];

/** x, y, radius, height. */
const HILLS = [
    [190, 140, 130, 160],
    [380, 160, 110, 90],
    [330, 165, 62, 210],
    [392, 125, 60, 330],
    [440, 175, 50, 190],
    [375, 205, 46, 120],
    [665, 150, 90, 70],
    [622, 175, 44, 200],
    [655, 140, 46, 330],
    [700, 160, 40, 220],
    [725, 125, 36, 150],
    [830, 160, 110, 120],
    [830, 160, 34, -80],
];

/** x, y, radius. */
const ISLANDS = [
    [360, 700, 78],
    [670, 700, 82],
];

/** Resource, x, y, radius, chance out of 256. The first match wins. */
const DEPOSITS = [
    [RESOURCE.gold, 345, 125, 28, 150],
    [RESOURCE.iron, 415, 125, 28, 150],
    [RESOURCE.coal, 345, 190, 28, 150],
    [RESOURCE.granite, 415, 190, 28, 150],
    [RESOURCE.stone, 665, 150, 75, 24],
    [RESOURCE.stone, 455, 275, 22, 130],
    [RESOURCE.fish, 515, 690, 70, 110],
    [RESOURCE.timber, 110, 480, 60, 170],
    [RESOURCE.timber, 925, 480, 60, 170],
    [RESOURCE.timber, 100, 290, 50, 150],
    [RESOURCE.timber, 935, 290, 50, 150],
    [RESOURCE.timber, 660, 510, 26, 150],
    [RESOURCE.timber, 345, 690, 32, 130],
    [RESOURCE.timber, 690, 690, 32, 130],
];

/** x, y. Every one moves south to the last dry node before the sea. */
const HARBORS = [
    [420, 500],
    [380, 700],
    [650, 700],
];

/** x, y. */
const STARTS = [
    [420, 340],
    [420, 450],
];

/** A map to look at: every kind of ground in an area of its own. */
export function sampleGrounds(): GameMap {
    const nodes = SIZE * SIZE;
    const map: GameMap = {
        size: SIZE,
        height: new Int16Array(nodes),
        terrain: new Uint8Array(nodes),
        water: new Int16Array(nodes),
        flow: new Uint8Array(nodes),
        resource: new Uint8Array(nodes),
        amount: new Uint8Array(nodes),
        groundWater: new Uint8Array(nodes),
        animals: new Uint8Array(nodes),
        harbors: [],
        starts: STARTS.map(([x, y]) => nodeAt(x, y)),
    };
    const { height, water, terrain, flow } = map;
    const isWet = (node: number) => water[node] > height[node];

    for (let node = 0; node < nodes; node++) {
        const { x, y } = position(SIZE, node);
        const { fromSea, fromRiver } = distances(x, y);

        water[node] = levelAt(Math.floor(y / FINE));
        height[node] =
            water[node] + groundAt(x, y, Math.min(fromSea, fromRiver));
    }

    smoothGround(map);
    smoothGround(map);

    for (let node = 0; node < nodes; node++) {
        const { x, y } = position(SIZE, node);
        const { fromSea, fromRiver } = distances(x, y);

        if (isWet(node) && fromRiver < 0 && fromSea >= 0) {
            flow[node] = downstream(node, isWet);
        }

        if (fromSea < 18 || fromRiver < 6) {
            terrain[node] = TERRAIN.shore;
        } else {
            const wobble = noise(x, y, 30) - 128;
            const area = AREAS.find(
                ([, areaX, areaY, radius]) =>
                    closeness(x, y, areaX, areaY, radius) + wobble < 1024,
            );
            terrain[node] = area ? area[0] : TERRAIN.grass;
        }
    }

    setResources(map, DEPOSITS);
    setLife(map);

    for (const [x, y] of HARBORS) {
        let node = nodeAt(x, y);

        while (!isWet(node + SIZE)) {
            node += SIZE;
        }

        map.harbors.push(node);
    }

    return map;
}

function nodeAt(x: number, y: number): number {
    return Math.floor((y * SIZE) / 887) * SIZE + Math.floor(x / 8);
}

/** The river is level beside the marsh, so the pools there are as well. */
function levelAt(y: number): number {
    return y < 310
        ? 8 + Math.floor((310 - y) / 10)
        : Math.min(8, Math.max(0, Math.floor((COAST - 10 - y) / 7)));
}

/** Half meters to the sea and to the river; below zero in the water. */
function distances(
    x: number,
    y: number,
): { fromSea: number; fromRiver: number } {
    const wobble = Math.floor(noise(x, y, 60) / 8);
    let fromSea = COAST + Math.floor(wobble / 2) - Math.floor(y / FINE);

    for (const [islandX, islandY, radius] of ISLANDS) {
        const dx = x - islandX * FINE;
        const dy = y - islandY * FINE;
        const away = Math.floor(squareRoot(dx * dx + dy * dy) / FINE);
        fromSea = Math.max(fromSea, radius + wobble - 16 - away);
    }

    // It reaches the most southern bay, but does not cut through the islands.
    if (y > (COAST + 20) * FINE) {
        return { fromSea, fromRiver: Infinity };
    }

    const bend = Math.floor(y / FINE / 80);
    const part = Math.floor(y / FINE) - bend * 80;
    const riverX =
        RIVER[bend] + Math.floor(((RIVER[bend + 1] - RIVER[bend]) * part) / 80);
    const halfWidth = 14 + Math.floor(noise(0, y, 50) / 32);

    return {
        fromSea,
        fromRiver: Math.abs(Math.floor(x / FINE) - riverX) - halfWidth,
    };
}

/** Decimeters above the nearest water level; below zero under water. */
function groundAt(x: number, y: number, fromWater: number): number {
    if (fromWater < 0) {
        return Math.max(-60, -4 + fromWater);
    }

    const [, marshX, marshY, marshRadius] = AREAS.find(
        ([terrain]) => terrain === TERRAIN.marsh,
    )!;

    if (closeness(x, y, marshX, marshY, marshRadius) < 1100 && fromWater > 10) {
        const hollow = noise(x, y, 26);

        return hollow < 112 ? -10 : 2 + Math.floor((hollow - 112) / 40);
    }

    const bank = 2 + Math.min(10, Math.floor(fromWater / 3));
    let hills = Math.floor(noise(x, y, 70) / 20) + Math.floor(fromWater / 20);

    // Folded bumps make ridges with hollows between them.
    const ridge = 255 - Math.abs(noise(x, y, 48) * 2 - 255);
    const rough = 120 + Math.floor(ridge / 2) + Math.floor(noise(x, y, 26) / 3);

    for (const [hillX, hillY, radius, top] of HILLS) {
        const inside = Math.max(
            0,
            1024 - closeness(x, y, hillX, hillY, radius),
        );
        hills += Math.floor(
            (((top * inside * inside) / (1024 * 1024)) * rough) / 256,
        );
    }

    // Hills begin 15 meters from the water and reach full height at 50.
    const open = Math.min(Math.max(fromWater - 30, 0), 70);

    return bank + Math.floor((hills * open * open) / (70 * 70));
}

/**
 * South-east or south-west, whichever keeps the water on its side of the river.
 * The level falls from row to row, so it never runs uphill.
 */
function downstream(node: number, isWet: (node: number) => boolean): number {
    const { x, y } = position(SIZE, node);
    const here = distances(x, y).fromRiver;
    const choices = [2, 3]
        .map((direction) => {
            const next = neighbour(SIZE, node, direction);
            const at = position(SIZE, next);

            return {
                direction,
                next,
                aside: Math.abs(distances(at.x, at.y).fromRiver - here),
            };
        })
        .filter(({ next }) => isWet(next));

    // Both are as good in a straight river, so they take turns.
    return choices.reduce((best, choice) =>
        choice.aside < best.aside ||
        (choice.aside === best.aside && scatter(node, 0) % 2 === 1)
            ? choice
            : best,
    ).direction;
}
