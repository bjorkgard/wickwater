import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { Files } from './look.js';

describe('loading scans', () => {
    it('names the missing file, and the next try starts clean', async () => {
        const first = new Files();
        void first.add('grass.jpg', Promise.resolve());
        void first.add('rock.jpg', Promise.reject(new Error('404')));
        await expect(first.ready()).rejects.toThrow('rock.jpg');

        const seen: number[] = [];
        const second = new Files((done) => seen.push(done));
        void second.add('grass.jpg', Promise.resolve());
        void second.add('rock.jpg', Promise.resolve());
        await expect(second.ready()).resolves.toBeDefined();
        expect(seen).toEqual([1, 2]);
    });

    it('never points at an outside scan site', () => {
        const root = join(import.meta.dirname, '../../..');
        const guilty = readdirSync(root, { recursive: true, encoding: 'utf8' })
            .filter((file) => /\.(js|ts|tsx|css|php|json)$/.test(file))
            .filter((file) =>
                /polyhaven\.(org|com)/i.test(
                    readFileSync(join(root, file), 'utf8'),
                ),
            );

        expect(guilty).toEqual([]);
    });
});
