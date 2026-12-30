import { Vector3 } from 'three';
import { describe, expect, it } from 'vite-plus/test';
import { MAP_SIZES } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { MapCamera } from './camera';
import { Ground } from './ground';

/** Runs until a glide or a push from the ground has ended. */
function settle(view: MapCamera): void {
    for (let i = 0; i < 50; i++) {
        view.update();
    }
}

describe.each(MAP_SIZES)('the camera at size %i', (size) => {
    const ground = new Ground(testValley(size));

    it('opens on the river near the middle, about 75 m away', () => {
        const { eye, target } = new MapCamera(ground, true);
        const node = ground.nearestNode(target.x, target.z);
        const middle = new Vector3(
            ground.width / 2,
            target.y,
            ground.depth / 2,
        );

        expect(ground.map.flow[node]).toBeGreaterThan(0);
        expect(target.distanceTo(middle)).toBeLessThan(ground.width / 5);
        expect(eye.position.distanceTo(target)).toBeGreaterThan(70);
        expect(eye.position.distanceTo(target)).toBeLessThan(80);
    });

    it('keeps every limit wherever it is sent', () => {
        const wrong: string[] = [];

        for (const x of [-900, 0.5, 900]) {
            for (const z of [-900, 0.5, 900]) {
                for (const distance of [1, 100, 5000]) {
                    for (const turn of [0, 1.5, 3, 4.5]) {
                        const view = new MapCamera(ground, true);
                        const { eye, target } = view;
                        target.set(
                            x === 0.5 ? ground.width / 2 : x * 3,
                            target.y,
                            z === 0.5 ? ground.depth / 2 : z * 3,
                        );
                        // Low enough to look up from under the land.
                        eye.position.setFromSphericalCoords(distance, 3, turn);
                        eye.position.add(target);
                        settle(view);

                        const away = eye.position.distanceTo(target);
                        const { x: eyeX, y: eyeY, z: eyeZ } = eye.position;
                        const above =
                            eyeY -
                            Math.max(
                                ground.height(eyeX, eyeZ),
                                ground.waterLevel(eyeX, eyeZ),
                            );
                        const isGood =
                            target.x >= 0 &&
                            target.x <= ground.width &&
                            target.z >= 0 &&
                            target.z <= ground.depth &&
                            away > 24.9 &&
                            away < 261 &&
                            above > 5.99 &&
                            eye.getWorldDirection(new Vector3()).y < -0.2;

                        if (!isGood) {
                            wrong.push(
                                `${x} ${z} ${distance} ${turn}: ${away} m away, ${above} m up`,
                            );
                        }
                    }
                }
            }
        }

        expect(wrong).toEqual([]);
    });
});

describe('the camera', () => {
    const ground = new Ground(testValley(128));

    it('moves along with its target at the edge, so the angle stays', () => {
        const view = new MapCamera(ground, true);
        const offset = () => view.eye.position.clone().sub(view.target);
        view.eye.position.set(
            view.target.x,
            view.target.y + 200,
            view.target.z + 40,
        );
        view.update();
        const before = offset();

        view.target.x += 5000;
        view.eye.position.x += 5000;
        view.update();

        expect(view.target.x).toBe(ground.width);
        expect(offset().distanceTo(before)).toBeLessThan(1e-6);
    });

    it('puts its target on the land, so hills can be seen from nearby', () => {
        const view = new MapCamera(ground, true);
        const highest = Math.max(...ground.map.height);
        const { x, z } = ground.position(ground.map.height.indexOf(highest));
        view.target.set(x, view.target.y, z);
        view.update();

        expect(view.target.y).toBeCloseTo(highest / 10, 6);
    });

    it('glides, unless the visitor asked for calm', () => {
        const movesAfterPush = (calm: boolean) => {
            const view = new MapCamera(ground, calm);
            view.update();
            view.controls.rotateLeft(0.5);
            const before = view.eye.position.clone();
            view.update();

            return view.eye.position.distanceTo(before) > 0.01;
        };

        expect(movesAfterPush(false)).toBe(true);
        expect(movesAfterPush(true)).toBe(false);
    });
});
