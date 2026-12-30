export const MAP_SIZES = [128, 192, 256] as const;

export type MapSize = (typeof MAP_SIZES)[number];

// These numbers are saved in map files. Add new ones at the end.
export const TERRAIN = { grass: 0, marsh: 1, rock: 2, shore: 3, snow: 4 };

export const RESOURCE = {
    none: 0,
    timber: 1,
    stone: 2,
    fish: 3,
    iron: 4,
    coal: 5,
};

/**
 * A square map with one value per node, row by row. Row 0 is the glacier end
 * and the last row is the sea. Odd rows sit half a node further right.
 */
export interface GameMap {
    size: MapSize;
    /** Decimeters above the sea. */
    height: Int16Array;
    terrain: Uint8Array;
    /** Water surface in decimeters. A node is wet when this is above `height`. */
    water: Int16Array;
    /** 0 is still water, 1 to 6 is the `neighbour` direction downstream. */
    flow: Uint8Array;
    resource: Uint8Array;
    /** How much of the resource is left. */
    amount: Uint8Array;
}

/**
 * The node next to `node`, or -1 off the map. Directions go clockwise:
 * 1 east, 2 south-east, 3 south-west, 4 west, 5 north-west, 6 north-east.
 */
export function neighbour(
    size: MapSize,
    node: number,
    direction: number,
): number {
    const row = Math.floor(node / size);
    const odd = row % 2;
    const rowStep = [0, 0, 1, 1, 0, -1, -1][direction];
    const columnStep = [0, 1, odd, odd - 1, -1, odd - 1, odd][direction];
    const column = (node % size) + columnStep;
    const isOnMap =
        column >= 0 &&
        column < size &&
        row + rowStep >= 0 &&
        row + rowStep < size;

    return isOnMap ? (row + rowStep) * size + column : -1;
}

const MAGIC = 'WWMP';
const VERSION = 1;
const HEADER_BYTES = 10;
const NODE_BYTES = 8;

/**
 * Header: `WWMP`, then version, width and height as 16-bit numbers. Then each
 * array in the order of `GameMap`. All 16-bit numbers are little-endian.
 */
export function encode(map: GameMap): Uint8Array<ArrayBuffer> {
    const nodes = map.size * map.size;
    const bytes = new Uint8Array(HEADER_BYTES + nodes * NODE_BYTES);
    const view = new DataView(bytes.buffer);
    let offset = HEADER_BYTES;

    const writeBytes = (values: Uint8Array) => {
        bytes.set(values, offset);
        offset += nodes;
    };
    const writeInt16s = (values: Int16Array) => {
        for (const value of values) {
            view.setInt16(offset, value, true);
            offset += 2;
        }
    };

    for (let i = 0; i < MAGIC.length; i++) {
        bytes[i] = MAGIC.charCodeAt(i);
    }

    view.setUint16(4, VERSION, true);
    view.setUint16(6, map.size, true);
    view.setUint16(8, map.size, true);
    writeInt16s(map.height);
    writeBytes(map.terrain);
    writeInt16s(map.water);
    writeBytes(map.flow);
    writeBytes(map.resource);
    writeBytes(map.amount);

    return bytes;
}

/** Throws an error that names the problem if the bytes are not a valid map. */
export function decode(bytes: Uint8Array): GameMap {
    if (bytes.length < HEADER_BYTES) {
        throw new Error(`Map length ${bytes.length} is too short for a header`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    if (String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC) {
        throw new Error('This is not a Wickwater map');
    }

    const version = view.getUint16(4, true);
    const width = view.getUint16(6, true);
    const height = view.getUint16(8, true);
    const size = MAP_SIZES.find((allowed) => allowed === width);

    if (version !== VERSION) {
        throw new Error(`Map version ${version} is not supported`);
    }

    if (size === undefined || width !== height) {
        throw new Error(`Map size ${width}x${height} is not supported`);
    }

    const nodes = size * size;
    const expectedLength = HEADER_BYTES + nodes * NODE_BYTES;

    if (bytes.length !== expectedLength) {
        throw new Error(
            `Map length ${bytes.length} should be ${expectedLength}`,
        );
    }

    let offset = HEADER_BYTES;

    const readBytes = () => {
        offset += nodes;

        return Uint8Array.from(bytes.subarray(offset - nodes, offset));
    };
    const readInt16s = () => {
        const values = new Int16Array(nodes);

        for (let node = 0; node < nodes; node++) {
            values[node] = view.getInt16(offset, true);
            offset += 2;
        }

        return values;
    };

    // Written in reading order: each line continues where the last one stopped.
    const map: GameMap = {
        size,
        height: readInt16s(),
        terrain: readBytes(),
        water: readInt16s(),
        flow: readBytes(),
        resource: readBytes(),
        amount: readBytes(),
    };

    checkRange('terrain', map.terrain, Object.keys(TERRAIN).length - 1);
    checkRange('flow', map.flow, 6);
    checkRange('resource', map.resource, Object.keys(RESOURCE).length - 1);

    map.flow.forEach((direction, node) => {
        if (direction === 0) {
            return;
        }

        if (map.water[node] <= map.height[node]) {
            throw new Error(
                `Map flow ${direction} at node ${node} is on dry land`,
            );
        }

        if (neighbour(size, node, direction) === -1) {
            throw new Error(
                `Map flow ${direction} at node ${node} leaves the map`,
            );
        }
    });

    return map;
}

function checkRange(name: string, values: Uint8Array, highest: number): void {
    const node = values.findIndex((value) => value > highest);

    if (node !== -1) {
        throw new Error(
            `Map ${name} ${values[node]} at node ${node} is out of range`,
        );
    }
}

export function sameMap(a: GameMap, b: GameMap): boolean {
    const bytes = encode(b);

    // Maps of different size already differ in the header.
    return encode(a).every((byte, i) => byte === bytes[i]);
}
