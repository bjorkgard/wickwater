import type {
    Camera,
    Color,
    DirectionalLight,
    IUniform,
    MeshStandardMaterial,
    MeshStandardMaterialParameters,
    Scene,
    Texture,
    Vector3,
    WebGLRenderer,
} from 'three';

/** One try at loading. A missing file makes `ready` fail with its name. */
export class Files {
    constructor(tick?: (done: number, total: number) => void);
    readonly all: Promise<unknown>[];
    readonly scans: Texture[];
    add<T>(file: string, load: Promise<T>): Promise<T>;
    ready(): Promise<unknown[]>;
    dispose(): void;
}

/** Only the color of a scan, to mix into another surface. */
export function color(files: Files, slug: string): Texture;

/** Lines of shader code. The names they can use are listed in `look.js`. */
export interface Hook {
    vpars?: string;
    vert?: string;
    pars?: string;
    low?: string;
    color?: string;
    rough?: string;
    norm?: string;
}

export interface SurfaceOptions extends Omit<
    MeshStandardMaterialParameters,
    'color' | 'map' | 'normalMap' | 'roughnessMap' | 'roughness' | 'metalness'
> {
    metres?: number;
    wet?: number;
    gloss?: number;
    tint?: string;
    rough?: number;
    bump?: number;
    vary?: number;
    local?: boolean;
    metal?: number;
    top?: boolean;
    hook?: Hook;
    uniforms?: Record<string, IUniform>;
    /** Every hook needs its own. */
    key?: string;
}

export function surface(
    files: Files,
    slug: string,
    options?: SurfaceOptions,
): MeshStandardMaterial;

export interface Sun extends DirectionalLight {
    /** Moves the shadows along. Call it whenever the view moves. */
    follow(point: Vector3): void;
    /** How many meters from the followed point shadows reach. */
    spread(meters: number): void;
    /** Toward the sun. */
    dir: Vector3;
    color: Color;
    ring: Texture;
}

export function sky(
    files: Files,
    scene: Scene,
    slug: string,
    options?: {
        turn?: number;
        to?: number | null;
        light?: number;
        back?: number;
        blur?: number;
        sunPower?: number;
        shadow?: number;
        map?: number;
    },
): Promise<Sun>;

export interface LookOptions {
    lamp: Sun | null;
    ao: number;
    aoSize: number;
    fog: number;
    fogColor: string;
    fogTop: number;
    floor: number;
    shaft: number;
    bloom: number;
    exposure: number;
    contrast: number;
    saturation: number;
    warm: number;
    vignette: number;
    grain: number;
    steps: number;
    ring: Texture | null;
    blur: number;
    flare: number;
    eye: number;
    fill: number | null;
}

/** The camera. Use its `render` instead of the renderer's. */
export class Look {
    constructor(
        renderer: WebGLRenderer,
        scene: Scene,
        camera: Camera,
        options?: Partial<LookOptions>,
    );
    o: LookOptions;
    render(): void;
    dispose(): void;
}
