import { PerspectiveCamera, Vector3 } from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import type { Ground } from './ground';

/** From the river to the eye when the valley opens, as in the approved sample. */
const OPENING = new Vector3(-60, 20, 64).setLength(75);

const NEAREST = 25;
const FARTHEST = 260;

/** Meters the eye stays above land and water. */
const CLEARANCE = 6;

/** The part of a height difference that the target makes up in each frame. */
const CLIMB = 0.1;

/**
 * The eye above the map. MapControls turns mouse, wheel, touch and keys into
 * movement, and this keeps the result over the map and above the land.
 */
export class MapCamera {
    readonly eye = new PerspectiveCamera(34, 1, 1, 9000);
    readonly controls: MapControls;
    /** The point on the map that the eye looks at. */
    readonly target: Vector3;
    private readonly before = new Vector3();
    private isHeld = false;

    /** Without a canvas it hears no visitor, for tests. */
    constructor(
        private readonly ground: Ground,
        calm: boolean,
        canvas?: HTMLCanvasElement,
    ) {
        this.controls = new MapControls(this.eye, canvas);
        this.target = this.controls.target;
        this.target.copy(riverNearMiddle(ground));
        this.eye.position.copy(this.target).add(OPENING);
        Object.assign(this.controls, {
            minDistance: NEAREST,
            maxDistance: FARTHEST,
            minPolarAngle: 0.2,
            // As low as the approved sample goes, 12 degrees above level.
            maxPolarAngle: 1.36,
            zoomToCursor: true,
            enableDamping: !calm,
            // One key press must be a step that can be seen.
            keyPanSpeed: 30,
            keyRotateSpeed: 8,
        });
        this.controls.addEventListener('start', () => (this.isHeld = true));
        this.controls.addEventListener('end', () => (this.isHeld = false));

        if (canvas) {
            // Before MapControls, or it would hear these keys first.
            window.addEventListener('keydown', this.leaveToBrowser);
            this.controls.listenToKeyEvents(window);
        }

        this.update();
    }

    /** Call it before every frame. */
    update(): void {
        const { controls, eye, target, ground, before } = this;
        controls.update();
        before.copy(target);
        target.x = Math.min(ground.width, Math.max(0, target.x));
        target.z = Math.min(ground.depth, Math.max(0, target.z));

        // MapControls drags along a level plane that it fixes at the press.
        // Rising during the drag would feed back into it and run away.
        if (!this.isHeld) {
            const { height, water } = ground.map;
            const surface = ground.mix(
                target.x,
                target.z,
                (node) => Math.max(height[node], water[node]) / 10,
            );
            target.y +=
                (surface - target.y) * (controls.enableDamping ? CLIMB : 1);
        }

        eye.position.add(target).sub(before);
        const { x, z } = eye.position;
        eye.position.y = Math.max(
            eye.position.y,
            Math.max(ground.height(x, z), ground.waterLevel(x, z)) + CLEARANCE,
        );
        eye.lookAt(target);
        eye.updateMatrixWorld();
    }

    /** Moves over the map until this node is in the middle of the picture. */
    lookAt(node: number): void {
        const { x, y, z } = this.ground.position(node);
        const way = new Vector3(x, y, z).sub(this.target);
        this.target.add(way);
        this.eye.position.add(way);
    }

    dispose(): void {
        window.removeEventListener('keydown', this.leaveToBrowser);
        this.controls.dispose();
    }

    /**
     * With Cmd, Ctrl or Alt an arrow belongs to the browser, as in Back.
     * MapControls would move the camera and cancel it.
     */
    private readonly leaveToBrowser = (event: KeyboardEvent) => {
        if (
            (event.metaKey || event.ctrlKey || event.altKey) &&
            event.code.startsWith('Arrow')
        ) {
            event.stopImmediatePropagation();
        }
    };
}

function riverNearMiddle(ground: Ground): Vector3 {
    const { flow } = ground.map;
    let nearest = new Vector3(ground.width / 2, 0, ground.depth / 2);
    let shortest = Infinity;

    for (let node = 0; node < flow.length; node++) {
        if (flow[node] === 0) {
            continue;
        }

        const { x, z } = ground.position(node);
        const distance = Math.hypot(x - ground.width / 2, z - ground.depth / 2);

        if (distance < shortest) {
            shortest = distance;
            nearest = new Vector3(x, ground.waterLevel(x, z), z);
        }
    }

    return nearest;
}
