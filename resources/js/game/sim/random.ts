/** The four 32-bit numbers of an sfc32 generator. They are part of the state. */
export type Rng = Uint32Array<ArrayBuffer>;

export function createRng(seed: number): Rng {
    const rng = Uint32Array.of(0, seed, 1, 1);

    // The first numbers of nearby seeds look alike.
    for (let i = 0; i < 15; i++) {
        nextRandom(rng);
    }

    return rng;
}

/** A whole number from 0 up to 2^32. */
export function nextRandom(rng: Rng): number {
    const [a, b, c, counter] = rng;
    const result = (a + b + counter) >>> 0;

    rng[0] = b ^ (b >>> 9);
    rng[1] = c + (c << 3);
    rng[2] = ((c << 21) | (c >>> 11)) + result;
    rng[3] = counter + 1;

    return result;
}
