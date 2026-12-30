import { describe, expect, it } from 'vite-plus/test';
// The words of the design, so the table and the code cannot drift apart.
import design from '../../../../docs/game-design.md?raw';
import { GOODS, KINDS, PEOPLE, startingStock } from './goods';

/** The rows under a heading of the design whose last column is a number. */
function tableUnder(heading: string): [string, number][] {
    const [, after] = design.split(`\n${heading}\n`);
    const [section] = after.split('\n#');

    return [...section.matchAll(/^\| (.+?) +\| (\d+) +\|$/gm)].map(
        ([, name, count]) => [name.toLowerCase(), Number(count)],
    );
}

describe('the starting stock', () => {
    it('is what the design says, in the same order', () => {
        expect(tableUnder('### Goods at the start')).toEqual(
            Object.entries(GOODS),
        );
        expect(tableUnder('### People at the start')).toEqual(
            Object.entries(PEOPLE),
        );
    });

    it('has every tool, every job and every rank of the design', () => {
        /** One column of the first table under a heading. */
        const column = (heading: string, place: number) =>
            design
                .split(`\n${heading}\n`)[1]
                .split('\n#')[0]
                .split('\n')
                .filter((line) => line.startsWith('|'))
                .slice(2)
                .map((line) => line.split('|')[place].trim().toLowerCase());
        const jobs = [
            ...column('### Work and storage', 5).map(
                (worker) => worker.split(' (')[0],
            ),
            ...column('## Tools and workers', 2).flatMap((users) =>
                users.split(', '),
            ),
            ...column('## Soldiers', 1),
        ].filter((job) => job !== 'none');

        expect(new Set(jobs).size).toBeGreaterThan(25);
        expect(jobs.filter((job) => !(job in PEOPLE))).toEqual([]);
        const tools = column('## Tools and workers', 1);
        expect(tools).toHaveLength(12);
        expect(tools.filter((tool) => !(tool in GOODS))).toEqual([]);
    });

    it('holds one number for each kind, and is new every time', () => {
        const stock = startingStock();

        expect(stock).toHaveLength(KINDS.length);
        expect(new Set(KINDS).size).toBe(KINDS.length);
        expect(stock[KINDS.indexOf('stone')]).toBe(68);
        expect(stock[KINDS.indexOf('helper')]).toBe(52);
        expect(stock[KINDS.indexOf('coins')]).toBe(0);
        expect(startingStock()).not.toBe(stock);
    });
});
