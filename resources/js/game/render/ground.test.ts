import { describe, expect, it } from 'vite-plus/test';
import { MAP_SIZES } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { DROP, Ground, LIMIT, noise, noiseSlope, SPACING } from './ground';

describe.each(MAP_SIZES)('the ground at size %i', (size) => {
    const map = testValley(size);
    const ground = new Ground(map);
    const nodes = Array.from({ length: size * size }, (_, node) => node);

    it('has small bumps, at most 0.4 m from the map', () => {
        const off = nodes.map((node) => {
            const { x, z } = ground.position(node);

            return Math.abs(ground.height(x, z) - map.height[node] / 10);
        });

        expect(Math.max(...off)).toBeLessThan(LIMIT + 1e-9);
        // Every third node or more is moved by 10 cm or more.
        expect(off.filter((meters) => meters > 0.1).length).toBeGreaterThan(
            nodes.length / 3,
        );
    });

    it('keeps every node on its own side of the shoreline', () => {
        const wrong = nodes.filter((node) => {
            const surface = map.water[node] / 10 - DROP;
            const isWet = map.water[node] > map.height[node];

            return ground.position(node).y < surface !== isWet;
        });

        expect(wrong).toEqual([]);
    });

    it('is level under every headquarters, from wall to wall', () => {
        expect(ground.sites).toHaveLength(2);

        for (const { x, y, z } of ground.sites) {
            const off: number[] = [];

            for (let across = -3.7; across <= 3.71; across += 0.1) {
                for (let deep = -2.5; deep <= 2.51; deep += 0.1) {
                    // The front looks 30 degrees east of south.
                    const east = across * Math.cos(Math.PI / 6) + deep / 2;
                    const south = deep * Math.cos(Math.PI / 6) - across / 2;
                    const slope = ground.slope(x + east, z + south);
                    off.push(
                        Math.abs(ground.height(x + east, z + south) - y),
                        Math.abs(slope.east),
                        Math.abs(slope.south),
                    );
                }
            }

            expect(Math.max(...off)).toBeLessThan(1e-9);
        }
    });

    it('finds the nearest node from anywhere around it', () => {
        const reach = SPACING * 0.49;
        const wrong = nodes.filter((node) => {
            const { x, z } = ground.position(node);

            return [0, 1, 2, 3, 4, 5, 6].some((turn) => {
                const far = turn === 0 ? 0 : reach;

                return (
                    ground.nearestNode(
                        x + Math.cos(turn) * far,
                        z + Math.sin(turn) * far,
                    ) !== node
                );
            });
        });

        expect(wrong).toEqual([]);
    });
});

describe('the ground', () => {
    const map = testValley(128);
    const ground = new Ground(map);

    it('puts all six neighbours at the same distance', () => {
        const middle = ground.position(64 * 128 + 64);
        const distances = [
            64 * 128 + 65,
            65 * 128 + 64,
            65 * 128 + 63,
            64 * 128 + 63,
            63 * 128 + 63,
            63 * 128 + 64,
        ].map((node) => {
            const { x, z } = ground.position(node);

            return Math.hypot(x - middle.x, z - middle.z);
        });

        for (const distance of distances) {
            expect(distance).toBeCloseTo(SPACING, 9);
        }
    });

    it('is rounded between nodes and never jumps', () => {
        const step = 0.01;
        let largestJump = 0;
        let largestBend = 0;

        for (let line = 0; line < 20; line++) {
            const z = 30 + line * 19.3;
            let before = ground.height(10, z);
            let slopeBefore = ground.slope(10, z).east;

            for (let x = 10 + step; x < 490; x += step) {
                const here = ground.height(x, z);
                const slope = ground.slope(x, z).east;
                largestJump = Math.max(largestJump, Math.abs(here - before));
                largestBend = Math.max(
                    largestBend,
                    Math.abs(slope - slopeBefore),
                );
                before = here;
                slopeBefore = slope;
            }
        }

        // A slope of 2 rises 2 cm in this step; a facet would bend by tenths.
        expect(largestJump).toBeLessThan(0.02);
        expect(largestBend).toBeLessThan(0.01);
    });

    it('knows how steep it is beside a headquarters', () => {
        const [{ x, z }] = ground.sites;
        const step = 1e-4;

        for (let i = 0; i < 200; i++) {
            const [atX, atZ] = [
                x + Math.cos(i) * (2 + i / 40),
                z + Math.sin(i) * (2 + i / 40),
            ];
            const rise = (east: number, south: number) =>
                (ground.height(atX + east, atZ + south) -
                    ground.height(atX - east, atZ - south)) /
                (2 * step);
            const slope = ground.slope(atX, atZ);
            // Rounding makes `slope` a little softer than the land itself.
            expect(Math.abs(slope.east - rise(step, 0))).toBeLessThan(0.1);
            expect(Math.abs(slope.south - rise(0, step))).toBeLessThan(0.1);
        }
    });

    it('knows how steep its bumps are', () => {
        for (let i = 0; i < 200; i++) {
            const x = 20 + i * 2.3;
            const step = 1e-4;
            const rise =
                (noise(x + step, 7.3) - noise(x - step, 7.3)) / (2 * step);
            const fall =
                (noise(7.3, x + step) - noise(7.3, x - step)) / (2 * step);
            expect(noiseSlope(x, 7.3).east).toBeCloseTo(rise, 3);
            expect(noiseSlope(7.3, x).south).toBeCloseTo(fall, 3);
        }
    });

    it('answers outside the map, without a cliff at the edge', () => {
        const middle = ground.width / 2;
        const edges = [
            [0, middle, -1, 0],
            [ground.width, middle, 1, 0],
            [middle, 0, 0, -1],
            [middle, ground.depth, 0, 1],
        ];

        for (const [x, z, east, south] of edges) {
            const inside = ground.height(x - east * 3, z - south * 3);
            const outside = ground.height(x + east * 3, z + south * 3);
            expect(Math.abs(outside - inside)).toBeLessThan(5);
        }

        expect(ground.nearestNode(-50, -50)).toBe(0);
        expect(ground.nearestNode(9999, 9999)).toBe(128 * 128 - 1);
    });
});
