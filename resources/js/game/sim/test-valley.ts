import { neighbour, RESOURCE, TERRAIN } from './map';
import type { GameMap, MapSize } from './map';

// Everything below is drawn at the huge size, 1,024 by 887 meters with the
// glacier at the top. Smaller maps shrink the whole drawing, hills included, so
// slopes stay the same. Positions are in meters, heights in decimeters.
const WIDTH = 1024;
const LENGTH = 887;

/** x, y, half the width, water level. */
const RIVER = [
    [600, -60, 9, 170],
    [610, 60, 9, 166],
    [500, 140, 10, 160],
    [420, 230, 10, 150],
    [480, 320, 11, 110],
    [620, 370, 13, 100],
    [700, 450, 14, 92],
    [630, 550, 15, 84],
    [470, 580, 16, 76],
    [370, 650, 17, 44],
    [430, 730, 19, 34],
    [540, 780, 22, 0],
    [560, 830, 26, 0],
    [560, 960, 30, 0],
];

/** x, y. The sea lies south of this line. */
const COAST = [
    [0, 800],
    [180, 835],
    [380, 800],
    [560, 790],
    [760, 830],
    [1024, 780],
];

/** x, y, radius, height. */
const HILLS = [
    [150, 90, 290, 950],
    [330, 20, 190, 620],
    [880, 130, 300, 1150],
    [1010, 380, 230, 600],
    [40, 380, 230, 520],
    [230, 400, 130, 240],
    [860, 610, 210, 380],
    [90, 640, 180, 300],
];

/** x, y, radius. */
const MARSHES = [
    [560, 460, 110],
    [480, 690, 80],
    [660, 760, 90],
];

/** Resource, x, y, radius, chance out of 256. The first match wins. */
const DEPOSITS = [
    [RESOURCE.fish, 700, 450, 60, 110],
    [RESOURCE.fish, 430, 730, 60, 110],
    [RESOURCE.fish, 300, 860, 90, 80],
    [RESOURCE.fish, 720, 870, 90, 80],
    [RESOURCE.stone, 450, 280, 60, 70],
    [RESOURCE.stone, 410, 620, 50, 70],
    [RESOURCE.iron, 800, 200, 60, 150],
    [RESOURCE.iron, 210, 160, 50, 150],
    [RESOURCE.coal, 940, 330, 60, 150],
    [RESOURCE.coal, 90, 330, 60, 150],
    [RESOURCE.stone, 880, 130, 260, 24],
    [RESOURCE.stone, 150, 90, 240, 24],
    [RESOURCE.timber, 330, 300, 100, 170],
    [RESOURCE.timber, 700, 270, 110, 170],
    [RESOURCE.timber, 850, 480, 130, 190],
    [RESOURCE.timber, 210, 560, 150, 190],
    [RESOURCE.timber, 800, 700, 120, 150],
    [RESOURCE.timber, 250, 740, 80, 130],
    [RESOURCE.timber, 560, 660, 60, 120],
];

/** x, y. Both lie west of the river, on open level grass. */
const STARTS = [
    [460, 364],
    [452, 468],
];

/** Positions are counted in sixteenths of a meter, so divisions stay smooth. */
export const FINE = 16;

/** Where each neighbour direction points, in thousandths. Starts at 1. */
const DIRECTIONS = [
    [0, 0],
    [1000, 0],
    [500, 866],
    [-500, 866],
    [-1000, 0],
    [-500, -866],
    [500, -866],
];

/** The hand-made map used until real levels exist. Same bytes on every computer. */
export function testValley(size: MapSize): GameMap {
    const nodes = size * size;
    const map: GameMap = {
        size,
        height: new Int16Array(nodes),
        terrain: new Uint8Array(nodes),
        water: new Int16Array(nodes),
        flow: new Uint8Array(nodes),
        resource: new Uint8Array(nodes),
        amount: new Uint8Array(nodes),
        groundWater: new Uint8Array(nodes),
        animals: new Uint8Array(nodes),
        harbors: [],
        starts: STARTS.map(([x, y]) => nodeAt(size, x, y)),
    };
    const river = roundCorners(
        RIVER.map(([x, y, halfWidth, level]) => [
            x * FINE,
            y * FINE,
            halfWidth * FINE,
            level,
        ]),
    );
    const nearest = new Uint16Array(nodes);
    const toScale = (decimeters: number) =>
        Math.floor((decimeters * size) / 256);

    for (let node = 0; node < nodes; node++) {
        const { x, y } = position(size, node);
        const point = nearestPoint(river, x, y);
        const [riverX, riverY, halfWidth, riverLevel] = river[point];
        const fromCoast = coastAt(x) - y;
        const fromRiver =
            squareRoot(
                (x - riverX) * (x - riverX) + (y - riverY) * (y - riverY),
            ) - halfWidth;
        const nearLevel = fromCoast < Math.max(fromRiver, 0) ? 0 : riverLevel;
        const fromWater = Math.min(fromCoast, fromRiver);
        // The nearest water jumps from one bend to another halfway between them.
        // From 10 to 60 meters inland, change to the river level straight east
        // or west, which has no such steps.
        const farLevel = (
            river.find((other) => other[1] >= y) ?? river[river.length - 1]
        )[3];
        const inland = Math.floor(fromWater / FINE) - 10;
        const level =
            nearLevel +
            Math.floor(
                ((farLevel - nearLevel) * Math.min(Math.max(inland, 0), 50)) /
                    50,
            );

        nearest[node] = point;
        // Dry nodes also carry the level of nearby water, so a water surface can
        // be drawn flat until it meets the bank.
        map.water[node] = toScale(level);
        map.height[node] = toScale(level + groundAt(x, y, fromWater));
    }

    smoothGround(map);
    smoothGround(map);
    setFlow(map, river, nearest);
    setTerrain(map);
    setResources(map, DEPOSITS);
    setLife(map);

    return map;
}

export function nodeAt(size: MapSize, x: number, y: number): number {
    return (
        Math.floor((y * size) / LENGTH) * size + Math.floor((x * size) / WIDTH)
    );
}

/** Meters of the huge map, times `FINE`. */
export function position(
    size: MapSize,
    node: number,
): { x: number; y: number } {
    const row = Math.floor(node / size);
    const halfColumns = (node % size) * 2 + (row % 2);

    return {
        x: Math.floor((halfColumns * WIDTH * FINE) / (size * 2)),
        y: Math.floor((row * LENGTH * FINE) / size),
    };
}

/** Cuts every corner four times (Chaikin's method), which leaves smooth bends. */
function roundCorners(line: number[][]): number[][] {
    for (let round = 0; round < 4; round++) {
        const cut = [line[0]];

        for (let i = 1; i < line.length; i++) {
            const from = line[i - 1];
            const to = line[i];
            cut.push(
                from.map((value, k) => Math.floor((value * 3 + to[k]) / 4)),
                from.map((value, k) => Math.floor((value + to[k] * 3) / 4)),
            );
        }

        cut.push(line[line.length - 1]);
        line = cut;
    }

    return line;
}

function nearestPoint(line: number[][], x: number, y: number): number {
    let nearest = 0;
    let shortest = Infinity;

    for (let i = 0; i < line.length; i++) {
        const dx = line[i][0] - x;
        const dy = line[i][1] - y;
        const squared = dx * dx + dy * dy;

        if (squared < shortest) {
            shortest = squared;
            nearest = i;
        }
    }

    return nearest;
}

function coastAt(x: number): number {
    const next = COAST.findIndex(([coastX]) => coastX * FINE > x);
    const [fromX, fromY] = COAST[next - 1];
    const [toX, toY] = COAST[next];
    const straight =
        fromY * FINE +
        Math.floor(((toY - fromY) * (x - fromX * FINE)) / (toX - fromX));

    return straight + Math.floor(((noise(x, 0, 90) - 128) * FINE) / 8);
}

/** Decimeters above the nearest water level; below zero under water. */
function groundAt(x: number, y: number, fromWater: number): number {
    if (fromWater < 0) {
        return Math.max(-80, -4 - Math.floor((-fromWater * 2) / FINE));
    }

    const meters = Math.floor(fromWater / FINE);
    const bank = 2 + Math.min(10, meters) + Math.floor(meters / 25);
    const roughness = Math.floor((noise(x, y, 120) * 3 + noise(x, y, 45)) / 10);
    let hills = Math.floor(Math.min(meters, 300) / 3) + roughness;

    for (const [hillX, hillY, radius, top] of HILLS) {
        const inside = Math.max(
            0,
            1024 - closeness(x, y, hillX, hillY, radius),
        );
        hills += Math.floor((top * inside * inside) / (1024 * 1024));
    }

    // Hills begin 40 meters from the water and reach full height at 180.
    const open = Math.min(Math.max(meters - 40, 0), 140);

    return bank + Math.floor((hills * open * open) / (140 * 140));
}

/** Squared distance to a spot: 0 at its middle, 1024 at its radius. */
export function closeness(
    x: number,
    y: number,
    spotX: number,
    spotY: number,
    radius: number,
): number {
    const dx = x - spotX * FINE;
    const dy = y - spotY * FINE;

    return Math.floor(
        ((dx * dx + dy * dy) * 1024) / (radius * radius * FINE * FINE),
    );
}

/** Evens out creases, and never moves a shoreline. */
export function smoothGround(map: GameMap): void {
    const before = map.height.slice();

    for (let node = 0; node < before.length; node++) {
        const level = map.water[node];
        let sum = before[node];
        let count = 1;

        for (let direction = 1; direction <= 6; direction++) {
            const other = neighbour(map.size, node, direction);

            if (other !== -1) {
                sum += before[other];
                count++;
            }
        }

        const average = Math.floor(sum / count);
        map.height[node] =
            before[node] < level
                ? Math.min(average, level - 1)
                : Math.max(average, level);
    }
}

/**
 * Walks upstream from the sea, one ring of river nodes at a time. Every node
 * flows to a node of the ring before it, so the river always reaches the sea,
 * and is lifted to at least that node's level, so it never flows uphill.
 */
function setFlow(map: GameMap, river: number[][], nearest: Uint16Array): void {
    const { size, height, water, flow } = map;
    const isSea = (node: number) => {
        const { x, y } = position(size, node);

        return y > coastAt(x);
    };
    const distance = new Int32Array(water.length).fill(-1);
    const queue: number[] = [];

    for (let node = 0; node < water.length; node++) {
        if (water[node] > height[node] && isSea(node)) {
            distance[node] = 0;
            queue.push(node);
        }
    }

    for (const node of queue) {
        const ahead = river[Math.min(nearest[node] + 2, river.length - 1)];
        const behind = river[Math.max(nearest[node] - 2, 0)];
        let straightest = -Infinity;
        let lowest = 0;

        for (let direction = 1; direction <= 6; direction++) {
            const other = neighbour(size, node, direction);

            if (other === -1 || water[other] <= height[other]) {
                continue;
            }

            if (distance[other] === -1) {
                distance[other] = distance[node] + 1;
                queue.push(other);
            } else if (distance[other] === distance[node] - 1) {
                const [east, south] = DIRECTIONS[direction];
                const along =
                    east * (ahead[0] - behind[0]) +
                    south * (ahead[1] - behind[1]);

                if (along > straightest) {
                    straightest = along;
                    flow[node] = direction;
                    lowest = water[other];
                }
            }
        }

        if (distance[node] > 0) {
            water[node] = Math.max(water[node], lowest);
        }
    }
}

function setTerrain(map: GameMap): void {
    const { size, height, water, terrain } = map;

    for (let node = 0; node < terrain.length; node++) {
        const { x, y } = position(size, node);
        const wobble = noise(x, y, 40) - 128;
        const aboveWater = height[node] - water[node];
        let steepest = 0;

        for (let direction = 1; direction <= 6; direction++) {
            const other = neighbour(size, node, direction);

            if (other !== -1) {
                steepest = Math.max(
                    steepest,
                    Math.abs(height[node] - height[other]),
                );
            }
        }

        const snowLine = Math.floor((y * 5) / (FINE * 2)) + wobble;
        const isMarsh = MARSHES.some(
            ([marshX, marshY, radius]) =>
                closeness(x, y, marshX, marshY, radius) + wobble * 2 < 1024,
        );

        if (aboveWater * 256 < 6 * size) {
            terrain[node] = TERRAIN.shore;
        } else if (steepest >= 24) {
            terrain[node] = TERRAIN.rock;
        } else if (height[node] * 256 > snowLine * size) {
            terrain[node] = TERRAIN.snow;
        } else if (isMarsh && aboveWater * 256 < 24 * size) {
            terrain[node] = TERRAIN.marsh;
        } else {
            terrain[node] = TERRAIN.grass;
        }
    }
}

export function setResources(map: GameMap, deposits: number[][]): void {
    const { size, height, water, terrain, resource, amount } = map;

    for (let node = 0; node < resource.length; node++) {
        const { x, y } = position(size, node);
        const wobble = noise(x, y, 40) - 128;
        const roll = scatter(node % size, Math.floor(node / size));
        const isWet = water[node] > height[node];
        const canHold = (kind: number) => {
            switch (kind) {
                case RESOURCE.fish:
                    return isWet;
                case RESOURCE.timber:
                    return terrain[node] === TERRAIN.grass;
                case RESOURCE.stone:
                    return terrain[node] !== TERRAIN.marsh;
                default:
                    return !isWet;
            }
        };
        const deposit = deposits.find(
            ([kind, spotX, spotY, radius, chance]) =>
                roll < chance &&
                closeness(x, y, spotX, spotY, radius) + wobble * 3 < 1024 &&
                canHold(kind),
        );

        if (deposit) {
            resource[node] = deposit[0];
            amount[node] = 4 + (roll % 5);
        }
    }
}

/** Ground water lies highest near rivers, and animals keep to the woods. */
export function setLife(map: GameMap): void {
    const { size, height, water, terrain, resource, groundWater, animals } =
        map;
    const wettest = new Map([
        [TERRAIN.grass, 12],
        [TERRAIN.marsh, 16],
        [TERRAIN.shore, 8],
        [TERRAIN.wasteland, 3],
    ]);

    for (let node = 0; node < terrain.length; node++) {
        const aboveWater = height[node] - water[node];

        if (aboveWater < 0) {
            continue;
        }

        groundWater[node] = Math.max(
            0,
            (wettest.get(terrain[node]) ?? 0) - Math.floor(aboveWater / 20),
        );

        const roll = scatter(Math.floor(node / size), node % size);

        if (resource[node] === RESOURCE.timber && roll < 8) {
            animals[node] = 1 + (roll % 3);
        }
    }
}

/** An even spread of 0 to 255 that depends only on the two numbers. */
export function scatter(a: number, b: number): number {
    const mixed = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
    const stirred = Math.imul(mixed ^ (mixed >>> 13), 1274126177);

    return (stirred ^ (stirred >>> 16)) & 255;
}

/** Smooth bumps of 0 to 255, each about `meters` wide. */
export function noise(x: number, y: number, meters: number): number {
    const cell = meters * FINE;
    const column = Math.floor(x / cell);
    const row = Math.floor(y / cell);
    const right = ease(Math.floor(((x - column * cell) * 256) / cell));
    const down = ease(Math.floor(((y - row * cell) * 256) / cell));
    const top =
        scatter(column, row) * (256 - right) + scatter(column + 1, row) * right;
    const bottom =
        scatter(column, row + 1) * (256 - right) +
        scatter(column + 1, row + 1) * right;

    return Math.floor((top * (256 - down) + bottom * down) / 65536);
}

/** Slow at both ends of 0 to 256, so bumps join without a crease. */
function ease(part: number): number {
    return Math.floor((part * part * (768 - 2 * part)) / 65536);
}

/** The whole part of the square root, by Newton's method. */
export function squareRoot(value: number): number {
    let guess = value;
    let better = Math.floor((value + 1) / 2);

    while (better < guess) {
        guess = better;
        better = Math.floor((guess + Math.floor(value / guess)) / 2);
    }

    return guess;
}
