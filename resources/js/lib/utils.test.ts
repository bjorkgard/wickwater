import { describe, expect, it } from 'vite-plus/test';
import { cn, toUrl } from './utils';

describe('cn', () => {
    it('lets the last conflicting class win', () => {
        expect(cn('p-2 text-sm', false, 'p-4')).toBe('text-sm p-4');
    });
});

describe('toUrl', () => {
    it('accepts a plain address or a route object', () => {
        expect(toUrl('/login')).toBe('/login');
        expect(toUrl({ url: '/login', method: 'get' })).toBe('/login');
    });
});
