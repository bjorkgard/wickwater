import { expect, it } from 'vite-plus/test';
import { createRng, nextRandom } from './random';

it('gives the numbers of the reference generator', () => {
    // From PractRand, where sfc32 was first published, as quoted by the tests
    // of rust-random/rngs: a 0, b 2, c 1, and 15 numbers thrown away.
    const rng = createRng(2);

    expect(Array.from({ length: 16 }, () => nextRandom(rng))).toEqual([
        0x03b80bb8, 0xa87dbc7e, 0x1787178c, 0x4c7b7234, 0xc65dade2, 0x2c692349,
        0xf52c2153, 0xdf098072, 0x9d49b03c, 0x9562381a, 0xc9b41738, 0x64b75e54,
        0x36ce9b32, 0xf106947e, 0x0afc726b, 0x549bbc87,
    ]);
});
