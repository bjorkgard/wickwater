import { coveredBy } from '../sim/headquarters';
import { neighbour } from '../sim/map';
import type { GameMap } from '../sim/map';

/** Meters between neighbouring nodes. */
export const SPACING = 4;
export const ROW_SPACING = (SPACING * Math.sqrt(3)) / 2;

/** Meters that a slope at the edge of the map keeps going outside it. */
const EDGE_REACH = 30;

/** Meters over which the edge of the map gives way to the mountains. */
const BLEND = 180;

/** Meters that the drawn land may differ from the height on the map. */
export const LIMIT = 0.4;

/**
 * Meters the water is drawn below its level. Dry nodes may lie exactly at that
 * level, and the shoreline has to run between them and the wet ones.
 */
export const DROP = 0.3;

/** Bumps per meter, as in the approved sample. */
const WIDE = 0.05;
const SMALL = 0.21;

/** How a headquarters is turned, in radians: its front looks at its flag. */
export const FACES = Math.PI / 6;

/** Meters from the middle of a headquarters to its walls, aside and in front. */
const WALLS = [3.7, 2.5];

/**
 * Meters from the walls where the land is still level, and where it is as it was.
 * No uncovered node is nearer than that.
 */
const LEVEL_TO = 0.3;
export const LEVEL_END = 1.5;

/** Meters below the sea far from land. */
const SEA_FLOOR = 12;

/**
 * The only answer to how high the land is and where the nodes are. One unit is
 * one meter: x goes east, z goes south, and node 0 is at the origin.
 *
 * Between nodes the land is rounded with the slopes at the three corners of
 * each triangle (Phong tessellation). Small bumps and rounder banks move it up
 * to `LIMIT` from the map, also at the nodes. Outside the map it runs on into
 * mountains, or into the sea.
 */
export class Ground {
    readonly width: number;
    readonly depth: number;
    /** The middle of the floor of every headquarters, in the order of players. */
    readonly sites: { x: number; y: number; z: number }[];
    /** Meters above the sea of every node, before the bumps. */
    private readonly drawn: Float64Array;
    /** Meters that bumps may move the land at every node. */
    private readonly bumpy: Float64Array;
    private readonly east: Float64Array;
    private readonly south: Float64Array;
    private readonly westCoast: number;
    private readonly eastCoast: number;
    /** The answer of `locate`, reused because it is asked for every point. */
    private readonly found = {
        columns: [0, 0, 0],
        rows: [0, 0, 0],
        weights: [0, 0, 0],
    };

    constructor(readonly map: GameMap) {
        const { size } = map;
        this.width = (size - 0.5) * SPACING;
        this.depth = (size - 1) * ROW_SPACING;
        this.sites = map.starts.map((start) => {
            const { x, z } = this.spot(start);
            const heights = coveredBy(size, start).map(
                (node) => map.height[node] / 10,
            );

            return {
                x: x - SPACING / 4,
                y: heights.reduce((sum, height) => sum + height) / 4,
                z: z - ROW_SPACING / 2,
            };
        });
        this.drawn = roundBanks(map);
        // None at the water, or they would break the shoreline.
        this.bumpy = this.drawn.map(
            (height, node) =>
                (LIMIT - Math.abs(height - map.height[node] / 10)) *
                smoothstep(0, 0.5, height - map.water[node] / 10),
        );
        this.westCoast = this.coast(0);
        this.eastCoast = this.coast(size - 1);
        this.east = new Float64Array(size * size);
        this.south = new Float64Array(size * size);

        for (let node = 0; node < size * size; node++) {
            const here = this.spot(node);

            for (let direction = 1; direction <= 6; direction++) {
                const turn = ((direction - 1) * Math.PI) / 3;
                const x = Math.cos(turn) * SPACING;
                const z = Math.sin(turn) * SPACING;
                const other = neighbour(size, node, direction);
                const height =
                    other === -1
                        ? this.outside(here.x + x, here.z + z)
                        : this.drawn[other];

                // The plane that fits the six neighbours best.
                this.east[node] += (height * x) / (3 * SPACING * SPACING);
                this.south[node] += (height * z) / (3 * SPACING * SPACING);
            }
        }
    }

    position(node: number): { x: number; y: number; z: number } {
        const { x, z } = this.spot(node);

        return { x, y: this.height(x, z), z };
    }

    private spot(node: number): { x: number; z: number } {
        const row = Math.floor(node / this.map.size);

        return {
            x: ((node % this.map.size) + (row % 2) / 2) * SPACING,
            z: row * ROW_SPACING,
        };
    }

    /** Outside the map, the nearest node on its edge. */
    nearestNode(x: number, z: number): number {
        const { size } = this.map;
        const last = size - 1;
        const above = Math.floor(z / ROW_SPACING);
        let nearest = 0;
        let shortest = Infinity;

        for (const row of [clamp(above, 0, last), clamp(above + 1, 0, last)]) {
            const column = Math.round(x / SPACING - (row % 2) / 2);
            const node = row * size + clamp(column, 0, last);
            const at = this.spot(node);
            const distance = Math.hypot(at.x - x, at.z - z);

            if (distance < shortest) {
                shortest = distance;
                nearest = node;
            }
        }

        return nearest;
    }

    isInside(x: number, z: number): boolean {
        this.locate(x, z);
        const { columns, rows, weights } = this.found;
        const last = this.map.size - 1;

        // A point on the edge may land a hair outside, with no weight there.
        return weights.every(
            (weight, i) =>
                Math.abs(weight) < 1e-9 ||
                (columns[i] >= 0 &&
                    columns[i] <= last &&
                    rows[i] >= 0 &&
                    rows[i] <= last &&
                    weight > 0),
        );
    }

    height(x: number, z: number): number {
        const height = this.natural(x, z);
        const level = this.levelAt(x, z);

        return level ? height + (level.y - height) * level.share : height;
    }

    /** Meters to the walls of the nearest headquarters, 0 inside. */
    fromWalls(x: number, z: number): number {
        return Math.min(
            ...this.sites.map((site) => fromWallsOf(site, x, z).distance),
        );
    }

    /** The floor that the land is drawn up or down to here, and how far. */
    private levelAt(x: number, z: number) {
        for (const site of this.sites) {
            const { distance, east, south } = fromWallsOf(site, x, z);

            if (distance < LEVEL_END) {
                const part = clamp(
                    (distance - LEVEL_TO) / (LEVEL_END - LEVEL_TO),
                    0,
                    1,
                );
                // How fast the share changes for each meter away from the wall.
                const change =
                    (-6 * part * (1 - part)) / (LEVEL_END - LEVEL_TO);

                return {
                    y: site.y,
                    share: 1 - smoothstep(0, 1, part),
                    east: east * change,
                    south: south * change,
                };
            }
        }

        return null;
    }

    /** The land as it would be without buildings. */
    private natural(x: number, z: number): number {
        const room = this.room(x, z);
        const bump = room === 0 ? 0 : room * bumps(x, z);

        if (!this.isInside(x, z)) {
            return this.outside(x, z) + bump;
        }

        const { columns, rows, weights } = this.found;
        const { size } = this.map;
        let result = bump;

        for (let i = 0; i < 3; i++) {
            if (Math.abs(weights[i]) < 1e-9) {
                continue;
            }

            const node = rows[i] * size + columns[i];
            const east = x - (columns[i] + (rows[i] % 2) / 2) * SPACING;
            const south = z - rows[i] * ROW_SPACING;

            // Half of the way to the slope of the corner is what makes a
            // steady curve come out exact.
            result +=
                weights[i] *
                (this.drawn[node] +
                    (this.east[node] * east + this.south[node] * south) / 2);
        }

        return result;
    }

    /** Meters up per meter east and south. Only inside the map. */
    slope(x: number, z: number): { east: number; south: number } {
        const room = this.room(x, z);
        const wide = noiseSlope(x * WIDE, z * WIDE);
        const small = noiseSlope(x * SMALL, z * SMALL);
        const east =
            this.mix(x, z, (node) => this.east[node]) +
            room * (wide.east * WIDE * 0.6 + small.east * SMALL * 1.4);
        const south =
            this.mix(x, z, (node) => this.south[node]) +
            room * (wide.south * WIDE * 0.6 + small.south * SMALL * 1.4);
        const level = this.levelAt(x, z);

        if (!level) {
            return { east, south };
        }

        const up = level.y - this.natural(x, z);

        return {
            east: east * (1 - level.share) + up * level.east,
            south: south * (1 - level.share) + up * level.south,
        };
    }

    /** Meters that bumps may move the land here. They end outside the map. */
    private room(x: number, z: number): number {
        const outside = Math.hypot(
            Math.max(-x, 0, x - this.width),
            Math.max(-z, 0, z - this.depth),
        );

        return outside >= EDGE_REACH
            ? 0
            : this.mix(x, z, (node) => this.bumpy[node]) *
                  (1 - smoothstep(0, EDGE_REACH, outside));
    }

    /** Meters above the sea of the nearby water surface. */
    waterLevel(x: number, z: number): number {
        // The river comes in at the north. All other water outside is the sea.
        return this.isInside(x, z) || z < 0
            ? this.mix(x, z, (node) => this.map.water[node] / 10)
            : 0;
    }

    /** Any value of the nodes, evenly mixed between them. */
    mix(x: number, z: number, value: (node: number) => number): number {
        const { size } = this.map;
        this.locate(clamp(x, 0, this.width), clamp(z, 0, this.depth));
        const { columns, rows, weights } = this.found;
        let result = 0;

        for (let i = 0; i < 3; i++) {
            const node = rows[i] * size + clamp(columns[i], 0, size - 1);
            result += weights[i] * value(node);
        }

        return result;
    }

    /** Finds the triangle around a point, and how near each corner is. */
    private locate(x: number, z: number): void {
        const { columns, rows, weights } = this.found;
        const row = clamp(Math.floor(z / ROW_SPACING), 0, this.map.size - 2);
        const down = z / ROW_SPACING - row;
        const isOdd = row % 2 === 1;
        // The next row starts half a node further east below an even row, and
        // half a node further west below an odd one.
        const along = x / SPACING - (isOdd ? 0.5 - down / 2 : down / 2);
        const column = Math.floor(along);
        const part = along - column;
        const corner = (
            i: number,
            columnStep: number,
            rowStep: number,
            weight: number,
        ) => {
            columns[i] = column + columnStep;
            rows[i] = row + rowStep;
            weights[i] = weight;
        };

        if (isOdd) {
            if (part >= down) {
                corner(0, 0, 0, 1 - part);
                corner(1, 1, 0, part - down);
                corner(2, 1, 1, down);
            } else {
                corner(0, 0, 0, 1 - down);
                corner(1, 1, 1, part);
                corner(2, 0, 1, down - part);
            }
        } else if (part + down <= 1) {
            corner(0, 0, 0, 1 - part - down);
            corner(1, 1, 0, part);
            corner(2, 0, 1, down);
        } else {
            corner(0, 1, 1, part + down - 1);
            corner(1, 1, 0, 1 - down);
            corner(2, 0, 1, 1 - part);
        }
    }

    /** Where the land ends along one side of the map. */
    private coast(column: number): number {
        const { size, height, water } = this.map;
        let row = size - 1;

        while (row >= 0) {
            const node = row * size + column;

            if (water[node] !== 0 || height[node] >= 0) {
                break;
            }

            row--;
        }

        return (row + 0.5) * ROW_SPACING;
    }

    private outside(x: number, z: number): number {
        // Every other row ends half a node further in. Reading beyond the
        // shorter ones would pull that zigzag out into ripples.
        const flat = (atX: number, atZ: number) =>
            this.mix(
                clamp(atX, SPACING / 2, this.width - SPACING / 2),
                atZ,
                (node) => this.drawn[node],
            );
        const edgeX = clamp(x, 0, this.width);
        const edgeZ = clamp(z, 0, this.depth);
        const distance = Math.hypot(x - edgeX, z - edgeZ);

        if (distance === 0) {
            return flat(x, z);
        }

        const coast =
            this.westCoast +
            (this.eastCoast - this.westCoast) * clamp(x / this.width, 0, 1);
        const bend = (noise(x * 0.011, z * 0.011 + 40) - 0.5) * 1.4;
        const fromSea = coast - z + bend * Math.min(distance, 160);
        const mountains =
            smoothstep(0, 420, fromSea) *
            (90 + 430 * smoothstep(120, 900, distance));
        const far =
            fromSea < 0
                ? Math.max(-SEA_FLOOR, fromSea * 0.12)
                : Math.min(fromSea, 40) * 0.09 +
                  fromSea * 0.025 +
                  ridges(x * 0.0017 + 4, z * 0.0017) * mountains;

        if (distance >= BLEND) {
            return far;
        }

        // Averaged over a wider stretch further out, or every bump of the edge
        // would be pulled into a long straight ridge. The points keep the same
        // distance from each other, because sliding points draw ripples.
        const reach = distance * 0.7;
        let edge = 0;
        let weights = 0;

        for (let aside = 0; aside <= reach; aside += 2 * SPACING) {
            const weight = 1 - smoothstep(0, 1, aside / reach);
            edge +=
                weight *
                (flat(x + aside, z + aside) + flat(x - aside, z - aside));
            weights += weight * 2;
        }

        edge /= weights;

        const inland = flat(
            edgeX - ((x - edgeX) / distance) * 8,
            edgeZ - ((z - edgeZ) / distance) * 8,
        );
        const rise = clamp((flat(edgeX, edgeZ) - inland) / 8, -0.7, 0.7);
        const near =
            edge + rise * EDGE_REACH * (1 - Math.exp(-distance / EDGE_REACH));

        return near + (far - near) * smoothstep(0, BLEND, distance);
    }
}

/** Meters to the walls of a headquarters, and the direction away from them. */
function fromWallsOf(
    site: { x: number; z: number },
    x: number,
    z: number,
): { distance: number; east: number; south: number } {
    const [cos, sin] = [Math.cos(FACES), Math.sin(FACES)];
    const [dx, dz] = [x - site.x, z - site.z];
    const beyond = (along: number, wall: number) =>
        Math.sign(along) * Math.max(0, Math.abs(along) - wall);
    const aside = beyond(dx * cos - dz * sin, WALLS[0]);
    const ahead = beyond(dx * sin + dz * cos, WALLS[1]);
    const distance = Math.hypot(aside, ahead);

    return {
        distance,
        east: distance && (aside * cos + ahead * sin) / distance,
        south: distance && (ahead * cos - aside * sin) / distance,
    };
}

/**
 * The height of every node in meters, with the nodes on both sides of a bank
 * moved so that the waterline between them bends smoothly. A straight mix of the
 * map heights would run in a zigzag from node to node.
 */
function roundBanks(map: GameMap): Float64Array {
    const { size, height, water } = map;
    const drawn = Float64Array.from(height, (value) => value / 10);
    // 1 is dry and -1 is wet; averaged, the border between them gets round.
    const isWet = (node: number) => water[node] > height[node];
    let dry = drawn.map((_, node) => (isWet(node) ? -1 : 1));

    for (let round = 0; round < 3; round++) {
        const before = dry;
        dry = before.map((value, node) => {
            let sum = value;
            let count = 1;

            for (let direction = 1; direction <= 6; direction++) {
                const other = neighbour(size, node, direction);

                if (other !== -1) {
                    sum += before[other];
                    count++;
                }
            }

            return sum / count;
        });
    }

    for (let node = 0; node < drawn.length; node++) {
        if (Math.abs(dry[node]) < 0.8) {
            // Never the wrong side of the water, whatever the average says.
            const side = isWet(node)
                ? Math.min(dry[node], -0.05)
                : Math.max(dry[node], 0.05);
            const target = water[node] / 10 - DROP + side * 0.8;
            drawn[node] = clamp(
                target,
                drawn[node] - LIMIT,
                drawn[node] + LIMIT,
            );
        }
    }

    return drawn;
}

/** Bumps from -1 to 1, wide ones and the small ones that give grass relief. */
function bumps(x: number, z: number): number {
    return (
        (noise(x * WIDE, z * WIDE) - 0.5) * 0.6 +
        (noise(x * SMALL, z * SMALL) - 0.5) * 1.4
    );
}

export function clamp(value: number, lowest: number, highest: number): number {
    return Math.min(highest, Math.max(lowest, value));
}

export function smoothstep(from: number, to: number, value: number): number {
    const part = clamp((value - from) / (to - from), 0, 1);

    return part * part * (3 - 2 * part);
}

function scatter(column: number, row: number): number {
    const mixed = Math.sin(column * 127.1 + row * 311.7) * 43758.5453;

    return mixed - Math.floor(mixed);
}

/** Smooth bumps of 0 to 1, each one unit wide. */
export function noise(x: number, y: number): number {
    const column = Math.floor(x);
    const row = Math.floor(y);
    const right = smoothstep(0, 1, x - column);
    const down = smoothstep(0, 1, y - row);

    return (
        (scatter(column, row) * (1 - right) +
            scatter(column + 1, row) * right) *
            (1 - down) +
        (scatter(column, row + 1) * (1 - right) +
            scatter(column + 1, row + 1) * right) *
            down
    );
}

/** How fast `noise` rises toward larger x and toward larger y. */
export function noiseSlope(
    x: number,
    y: number,
): { east: number; south: number } {
    const column = Math.floor(x);
    const row = Math.floor(y);
    const along = x - column;
    const below = y - row;
    const right = smoothstep(0, 1, along);
    const down = smoothstep(0, 1, below);
    const here = scatter(column, row);
    const east = scatter(column + 1, row) - here;
    const south = scatter(column, row + 1) - here;
    const both = scatter(column + 1, row + 1) - here - east - south;

    return {
        east: 6 * along * (1 - along) * (east + both * down),
        south: 6 * below * (1 - below) * (south + both * right),
    };
}

/** Mountain ridges of 0 to about 1: folded noise, finer on the high parts. */
function ridges(x: number, y: number): number {
    let size = 0.55;
    let scale = 1;
    let weight = 1;
    let sum = 0;

    for (let layer = 0; layer < 6; layer++) {
        const fold =
            1 -
            Math.abs(
                noise(x * scale + layer * 17, y * scale - layer * 9) * 2 - 1,
            );
        const ridge = fold * fold * weight;
        sum += ridge * size;
        weight = Math.min(1, ridge * 1.6 + 0.15);
        size *= 0.5;
        scale *= 2.07;
    }

    return sum;
}
