import {
    Box3,
    BufferAttribute,
    BufferGeometry,
    Color,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Ray,
    Raycaster,
    Sphere,
    Vector2,
    Vector3,
} from 'three';
import type { PerspectiveCamera } from 'three';
import { DROP, SPACING } from './ground';
import type { Ground } from './ground';

/** Pixels a press may move and still be a click. */
const CLICK_REACH = 5;

/** Corners of the triangles in one strip of a square. */
const STRIP = 3 * 1024;

/** Corners along one circle of a marker. */
const TURNS = 48;

/** Meters a marker lies above the surface, so the land does not cut it. */
export const LIFT = 0.15;

/** Markers get one size larger for each of these meters, or they would fade. */
export const GROW_EVERY = 130;

/** Meters that the triangles of a bank may lie below the drawn water. */
const BANK_DIP = 0.1;

export const TALLOW = '#FFF0CF';
const SOOT = '#1B1614';

const raycaster = new Raycaster();

/** Things on the land that a click can hit. Each belongs to a node. */
export interface Things {
    hit: (ray: Ray) => { node: number; point: Vector3 } | null;
}

/** Meters above the sea of what can be seen here: the land, or the water on it. */
export function visibleHeight(ground: Ground, x: number, z: number): number {
    return Math.max(ground.height(x, z), ground.waterLevel(x, z) - DROP);
}

/**
 * The squares of land and water that lie on the map. The land around it is one
 * mesh of 300,000 triangles, too slow to test in every frame.
 */
export function squaresOn(ground: Ground, terrain: Mesh[]): Mesh[] {
    return terrain.filter(({ geometry }) => {
        geometry.computeBoundingBox();

        return geometry.boundingBox!.max.x <= ground.width + 1;
    });
}

/** The strips of every square that a ray has crossed so far. */
const known = new WeakMap<Mesh, Mesh[]>();

/**
 * The same triangles in strips, each with its own box. three.js skips a mesh
 * when the ray misses its box, and otherwise tests every triangle in it.
 */
function stripsOf(square: Mesh): Mesh[] {
    let strips = known.get(square);

    if (!strips) {
        strips = [];
        const { position } = square.geometry.attributes;
        const index = square.geometry.index!;
        const corner = new Vector3();

        for (let start = 0; start < index.count; start += STRIP) {
            const strip = new BufferGeometry();
            strip.setAttribute('position', position);
            strip.setIndex(index);
            strip.setDrawRange(start, STRIP);
            const box = new Box3();
            const end = Math.min(start + STRIP, index.count);

            for (let i = start; i < end; i++) {
                box.expandByPoint(
                    corner.fromBufferAttribute(position, index.getX(i)),
                );
            }

            strip.boundingBox = box;
            strip.boundingSphere = box.getBoundingSphere(new Sphere());
            strips.push(new Mesh(strip, square.material));
        }

        known.set(square, strips);
    }

    return strips;
}

/**
 * The node nearest to what is seen at a point of the picture, or -1 when that
 * is the sky or lies outside the map. A flag or a building belongs to its own
 * node, whatever land is behind it. The point goes from -1 to 1 both ways.
 */
export function pickNode(
    point: Vector2,
    eye: PerspectiveCamera,
    squares: Mesh[],
    ground: Ground,
    things: Things,
): number {
    raycaster.setFromCamera(point, eye);
    const [hit] = raycaster.intersectObjects(
        squares
            .filter(({ geometry }) =>
                raycaster.ray.intersectsBox(geometry.boundingBox!),
            )
            .flatMap(stripsOf),
        false,
    );

    const thing = things.hit(raycaster.ray);

    if (
        thing &&
        (!hit || thing.point.distanceTo(eye.position) < hit.distance) &&
        !isHiddenOutside(eye.position, thing.point, ground)
    ) {
        return thing.node;
    }

    return hit && !isHiddenOutside(eye.position, hit.point, ground)
        ? ground.nearestNode(hit.point.x, hit.point.z)
        : -1;
}

/** Whether land or water outside the map hides what a ray first meets on it. */
function isHiddenOutside(from: Vector3, to: Vector3, ground: Ground): boolean {
    // Water on the map would have been met before its bed, so this ray went into
    // the water outside.
    if (ground.waterLevel(to.x, to.z) - DROP - BANK_DIP > to.y) {
        return true;
    }

    const point = new Vector3();
    const steps = Math.ceil(from.distanceTo(to) / SPACING);

    for (let step = 0; step < steps; step++) {
        const { x, y, z } = point.lerpVectors(from, to, step / steps);

        // The map has straight sides, so from here on the ray stays over it.
        if (ground.isInside(x, z)) {
            return false;
        }

        if (ground.height(x, z) > y) {
            return true;
        }
    }

    return false;
}

export interface PickingOptions {
    canvas: HTMLCanvasElement;
    eye: PerspectiveCamera;
    ground: Ground;
    terrain: Mesh[];
    things: Things;
    onPick: (node: number, by: PickedBy) => void;
    /** A mouse or pen now points at this node. The camera alone never tells. */
    onHover: (node: number) => void;
}

export type PickedBy = 'mouse' | 'touch' | 'key';

/** Follows pointer and keys, tells clicks from drags, and draws two markers. */
export class Picking {
    /** Add these to the scene. */
    readonly markers: Mesh[];
    private readonly squares: Mesh[];
    private readonly hover: Marker;
    private readonly mark: Marker;
    /** Where a mouse or pen points. Fingers do not hover. */
    private pointer: Vector2 | null = null;
    private hasPointerMoved = false;
    private readonly seenFrom = new Matrix4();
    private hovered = -1;
    /** What `onHover` heard since the pointer came in. */
    private told = -1;
    private marked = -1;
    private press: Vector2 | null = null;
    /** A click that waits for the next frame. */
    private click: { at: Vector2; by: PickedBy } | null = null;
    private readonly listeners = new AbortController();

    constructor(private readonly options: PickingOptions) {
        this.squares = squaresOn(options.ground, options.terrain);
        this.hover = new Marker(options.ground, 1.1);
        this.mark = new Marker(options.ground, 1.7);
        this.markers = [this.hover.mesh, this.mark.mesh];

        const { canvas } = options;
        const { signal } = this.listeners;
        const at = (event: PointerEvent) =>
            new Vector2(event.offsetX, event.offsetY);
        const isClick = (event: PointerEvent) =>
            this.press !== null &&
            this.press.distanceTo(at(event)) < CLICK_REACH;

        canvas.addEventListener(
            'pointerdown',
            (event) => {
                // A second finger is not primary, and ends the click of the first.
                this.press =
                    event.isPrimary && event.button === 0 ? at(event) : null;
            },
            { signal },
        );
        canvas.addEventListener(
            'pointermove',
            (event) => {
                if (event.pointerType !== 'touch') {
                    this.pointer = at(event);
                    this.hasPointerMoved = true;
                }

                if (event.isPrimary && !isClick(event)) {
                    this.press = null;
                }
            },
            { signal },
        );
        canvas.addEventListener(
            'pointerup',
            (event) => {
                if (event.isPrimary && isClick(event)) {
                    const by =
                        event.pointerType === 'touch' ? 'touch' : 'mouse';
                    this.click = { at: at(event), by };
                }

                this.press = null;
            },
            { signal },
        );
        canvas.addEventListener('pointercancel', () => (this.press = null), {
            signal,
        });
        // The arrow keys move the view, and Enter picks what is in its middle.
        canvas.addEventListener(
            'keydown',
            (event) => {
                if (event.key === 'Enter') {
                    this.click = {
                        at: new Vector2(
                            canvas.clientWidth / 2,
                            canvas.clientHeight / 2,
                        ),
                        by: 'key',
                    };
                }
            },
            { signal },
        );
        canvas.addEventListener(
            'pointerleave',
            () => {
                this.pointer = null;
                this.told = -1;
                this.hasPointerMoved = true;
            },
            { signal },
        );
    }

    /** Call it once per frame, after the camera has moved. */
    update(): void {
        const { matrixWorld, position } = this.options.eye;

        if (this.hasPointerMoved || !this.seenFrom.equals(matrixWorld)) {
            this.hovered = this.pointer ? this.nodeAt(this.pointer) : -1;

            if (
                this.hasPointerMoved &&
                this.hovered !== -1 &&
                this.hovered !== this.told
            ) {
                this.told = this.hovered;
                this.options.onHover(this.hovered);
            }

            this.hasPointerMoved = false;
            this.seenFrom.copy(matrixWorld);
        }

        this.hover.show(this.hovered, position);
        this.mark.show(this.marked, position);

        if (this.click) {
            const { at, by } = this.click;
            const node = this.nodeAt(at);
            this.click = null;

            if (node !== -1) {
                this.options.onPick(node, by);
            }
        }
    }

    /** The node to keep marked, or -1. */
    setMark(node: number): void {
        this.marked = node;
    }

    dispose(): void {
        this.listeners.abort();
        this.hover.dispose();
        this.mark.dispose();
    }

    private nodeAt({ x, y }: Vector2): number {
        const { canvas, eye, ground, things } = this.options;

        return pickNode(
            new Vector2(
                (x / canvas.clientWidth) * 2 - 1,
                1 - (y / canvas.clientHeight) * 2,
            ),
            eye,
            this.squares,
            ground,
            things,
        );
    }
}

/** A ring around a node that lies on the land and the water as they are seen. */
export class Marker {
    readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
    private readonly circles: number[];
    private readonly middle = new Vector3();
    private node = -1;
    private size = 0;

    constructor(
        private readonly ground: Ground,
        radius: number,
    ) {
        // Soot, Tallow, Soot. Each band has its own corners, so colors do not mix.
        const bands = [
            [radius - 0.15, radius, SOOT],
            [radius, radius + 0.45, TALLOW],
            [radius + 0.45, radius + 0.6, SOOT],
        ] as const;
        this.circles = bands.flatMap(([inner, outer]) => [inner, outer]);
        const colors: number[] = [];
        const index: number[] = [];

        bands.forEach(([, , name], band) => {
            const { r, g, b } = new Color(name);

            for (let i = 0; i < TURNS * 2; i++) {
                colors.push(r, g, b);
            }

            for (let turn = 0; turn < TURNS; turn++) {
                const next = (turn + 1) % TURNS;
                const inner = band * 2 * TURNS;
                const outer = inner + TURNS;
                index.push(inner + turn, inner + next, outer + turn);
                index.push(inner + next, outer + next, outer + turn);
            }
        });

        const geometry = new BufferGeometry();
        geometry.setAttribute(
            'position',
            new BufferAttribute(new Float32Array(colors.length), 3),
        );
        geometry.setAttribute(
            'color',
            new BufferAttribute(new Float32Array(colors), 3),
        );
        geometry.setIndex(index);
        this.mesh = new Mesh(
            geometry,
            new MeshBasicMaterial({ vertexColors: true }),
        );
        this.mesh.visible = false;
    }

    /** Does nothing if it already looks like that. -1 hides it. */
    show(node: number, eye: Vector3): void {
        this.mesh.visible = node !== -1;

        if (node === -1) {
            return;
        }

        const { ground, circles } = this;
        const { geometry } = this.mesh;
        const { position } = geometry.attributes;
        const middle = this.middle.copy(ground.position(node));
        const size = Math.ceil(eye.distanceTo(middle) / GROW_EVERY);

        if (node === this.node && size === this.size) {
            return;
        }

        this.node = node;
        this.size = size;

        circles.forEach((radius, circle) => {
            for (let turn = 0; turn < TURNS; turn++) {
                const angle = (turn / TURNS) * Math.PI * 2;
                const x = middle.x + Math.cos(angle) * radius * size;
                const z = middle.z + Math.sin(angle) * radius * size;
                position.setXYZ(
                    circle * TURNS + turn,
                    x,
                    visibleHeight(ground, x, z) + LIFT * size,
                    z,
                );
            }
        });
        position.needsUpdate = true;
        geometry.computeBoundingSphere();
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
