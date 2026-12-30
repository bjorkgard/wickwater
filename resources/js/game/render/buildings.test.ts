import { Box3, Ray, Vector3 } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import { describe, expect, it, vi } from 'vite-plus/test';
import { flagOf } from '../sim/headquarters';
import { testValley } from '../sim/test-valley';
import { Buildings } from './buildings';
import { Ground } from './ground';
import type { Files } from './look.js';

// Nothing is drawn here, so a surface without its photos is enough.
vi.mock('./look.js', async () => {
    const { MeshStandardMaterial } = await import('three');

    return { surface: () => new MeshStandardMaterial() };
});

const ground = new Ground(testValley(128));
const build = () => new Buildings(ground, {} as Files, { value: 0 });
/** From the middle of a building, turned with it: right, up and to the front. */
const placeAt = (site: number, x: number, y: number, z: number) =>
    new Vector3(x, y, z)
        .applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 6)
        .add(ground.sites[site] as Vector3);

describe('the headquarters', () => {
    it('is one mesh for each material, and one banner, at every start', () => {
        const { meshes } = build();
        const materials = new Set(meshes.map(({ material }) => material));

        // Plaster, brick, tile, wood, stone, leaves, dark glass and cloth.
        expect(materials.size).toBe(8);
        expect(meshes).toHaveLength(2 * 8);
        expect(meshes.every((mesh) => mesh.castShadow)).toBe(true);
    });

    it('has few enough triangles for a map full of players', () => {
        const corners = build()
            .meshes.slice(0, 7)
            .map(({ geometry }) => geometry.attributes.position.count);

        expect(corners.reduce((sum, count) => sum + count) / 3).toBeLessThan(
            50_000,
        );
    });

    it('has the size of the art direction, and stands deep in the land', () => {
        const all = new Box3();

        for (const { geometry } of build().meshes as Mesh[]) {
            geometry.computeBoundingBox();
            all.union(geometry.boundingBox!);
        }

        // Walls of 7.4 by 5 m, with roof edges of 0.4 m, and a tower of 8 m.
        expect(all.max.x - all.min.x).toBeGreaterThan(8);
        expect(all.max.x - all.min.x).toBeLessThan(9);
        expect(all.max.z - all.min.z).toBeLessThan(6.2);
        expect(all.max.y).toBeGreaterThan(7.9);
        expect(all.max.y).toBeLessThan(8.3);
        expect(all.min.y).toBeLessThan(-1.4);
    });

    it('has a door that faces its flag, on level ground', () => {
        const [start] = ground.map.starts;
        const flag = ground.position(flagOf(128, start));
        const { x, z } = placeAt(0, 0, 0, 6);

        expect(Math.hypot(flag.x - x, flag.z - z)).toBeLessThan(0.01);

        for (const mesh of build().meshes.slice(0, 7)) {
            expect(mesh.position.y).toBe(ground.sites[0].y);
        }
    });

    it('shows the color of its player on its banner', () => {
        const rows = (mesh: Mesh) => {
            const { array } = mesh.geometry.attributes.uv;
            const down = [...array].filter((_, i) => i % 2 === 1);

            return [Math.min(...down), Math.max(...down)];
        };
        const banners = build().meshes.filter((mesh, _, all) =>
            all.every(
                (other) => other === mesh || other.geometry !== mesh.geometry,
            ),
        );

        // One quarter of the picture for each player.
        expect(banners.map(rows)).toEqual([
            [0, 0.25],
            [0.25, 0.5],
        ]);
    });

    it('is hit by a ray at its walls, and not beside them', () => {
        const buildings = build();
        const hit = (to: Vector3) => {
            const from = to.clone().add(new Vector3(0, 60, 0));

            return buildings.hit(new Ray(from, new Vector3(0, -1, 0)));
        };

        ground.map.starts.forEach((start, site) => {
            expect(hit(placeAt(site, 1, 0, 0))?.node).toBe(start);
            const tower = hit(placeAt(site, -2.5, 0, 0.3));
            expect(tower?.node).toBe(start);
            expect(tower!.point.y - ground.sites[site].y).toBeCloseTo(8, 1);
            // In the corner that the tower leaves free, and in front.
            expect(hit(placeAt(site, -2.5, 0, -1.6))).toBeNull();
            expect(hit(placeAt(site, 0, 0, 3)?.clone())).toBeNull();
        });
    });

    it('frees every shape, material and picture', () => {
        const buildings = build();
        const kept = new Set<BufferGeometry | Mesh['material']>();

        for (const mesh of buildings.meshes as Mesh[]) {
            for (const part of [mesh.geometry, mesh.material]) {
                kept.add(part);
                (part as BufferGeometry).addEventListener('dispose', () =>
                    kept.delete(part),
                );
            }
        }

        expect(kept.size).toBeGreaterThan(15);
        buildings.dispose();
        expect(kept.size).toBe(0);
    });
});
