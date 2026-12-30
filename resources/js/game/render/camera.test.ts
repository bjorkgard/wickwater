import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MAP_SIZES } from '../sim/map';
import { testValley } from '../sim/test-valley';
import { MapCamera, SAMPLE_OPENING } from './camera';
import { FACES, Ground } from './ground';

/** Runs until a glide or a push from the ground has ended. */
function settle(view: MapCamera): void {
    for (let i = 0; i < 50; i++) {
        view.update();
    }
}

describe.each(MAP_SIZES)('the camera at size %i', (size) => {
    const ground = new Ground(testValley(size));

    it('opens on the first headquarters, about 75 m away', () => {
        const { eye, target } = new MapCamera(ground, true);

        expect(ground.nearestNode(target.x, target.z)).toBe(
            ground.map.starts[0],
        );
        expect(eye.position.distanceTo(target)).toBeGreaterThan(70);
        expect(eye.position.distanceTo(target)).toBeLessThan(80);
    });

    it('opens in front of the first headquarters, as high as before', () => {
        const [front, before] = [undefined, SAMPLE_OPENING].map((from) => {
            const { eye, target } = new MapCamera(
                ground,
                true,
                undefined,
                from,
            );

            return eye.position.clone().sub(target);
        });
        const turned = Math.atan2(front.x, front.z) - FACES;

        expect(Math.abs(turned)).toBeLessThan(Math.PI / 6);
        expect(Math.abs(front.y - before.y)).toBeLessThan(2);
        expect(Math.abs(front.length() - before.length())).toBeLessThan(2);
    });

    it('goes to a node, and keeps its distance and its turn', () => {
        const view = new MapCamera(ground, true);
        const { eye, target } = view;
        const before = eye.position.clone().sub(target);
        const node = (size / 2) * size + size / 4;
        view.lookAt(node);
        settle(view);

        expect(ground.nearestNode(target.x, target.z)).toBe(node);
        const after = eye.position.clone().sub(target);
        expect(after.distanceTo(before)).toBeLessThan(5);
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

describe('the keyboard', () => {
    const ground = new Ground(testValley(128));

    afterEach(() => vi.unstubAllGlobals());

    /** A camera with a canvas that only knows what MapControls asks of it. */
    const open = () => {
        const keyboard = new EventTarget();
        vi.stubGlobal('window', keyboard);
        const canvas = Object.assign(new EventTarget(), {
            clientHeight: 600,
            style: {},
            ownerDocument: new EventTarget(),
        });
        const view = new MapCamera(
            ground,
            true,
            canvas as unknown as HTMLCanvasElement,
        );
        /** What one press changes. */
        const press = (more: object) => {
            const event = Object.assign(
                new Event('keydown', { cancelable: true }),
                { code: 'ArrowLeft', ...more },
            );
            const target = view.target.clone();
            const eye = view.eye.position.clone();
            keyboard.dispatchEvent(event);
            view.update();

            return {
                isTaken: event.defaultPrevented,
                hasMoved: view.target.distanceTo(target) > 0.1,
                hasTurned: view.eye.position.distanceTo(eye) > 0.1,
            };
        };

        return { view, press };
    };

    it('moves with an arrow, and turns with Shift and an arrow', () => {
        const { press } = open();
        expect(press({})).toMatchObject({ isTaken: true, hasMoved: true });
        expect(press({ shiftKey: true })).toEqual({
            isTaken: true,
            hasMoved: false,
            hasTurned: true,
        });
    });

    it.each(['metaKey', 'ctrlKey', 'altKey'])(
        'leaves an arrow with %s to the browser',
        (key) => {
            const { press } = open();
            const nothing = {
                isTaken: false,
                hasMoved: false,
                hasTurned: false,
            };
            expect(press({ [key]: true })).toEqual(nothing);
            expect(press({ [key]: true, shiftKey: true })).toEqual(nothing);
        },
    );

    it('is let go with the camera', () => {
        const { view, press } = open();
        view.dispose();
        expect(press({}).isTaken).toBe(false);
    });
});
