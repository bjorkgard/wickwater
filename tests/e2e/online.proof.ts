import { spawn } from 'node:child_process';
import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import {
    createGame,
    enqueue,
    hash,
    step,
} from '../../resources/js/game/sim/engine';
import type { Game } from '../../resources/js/game/sim/engine';
import { createRng, nextRandom } from '../../resources/js/game/sim/random';
import { testValley } from '../../resources/js/game/sim/test-valley';
import type { Answer } from '../../resources/js/game/net/turn-feed';
import { TICKS_PER_REPORT } from '../../resources/js/game/worker/runner';
import type { Turn } from '../../resources/js/game/worker/runner';
import { env, moveView, openMatch, startMatch } from './online.mjs';

const MINUTES = Number(process.env.MINUTES ?? 30);
const TURNS_PER_MINUTE = 300;
const MS_PER_TURN = 200;
const TICKS_PER_TURN = 2;

/** Each player must change a road in every stretch of this many ticks. */
const LONGEST_REST = 5 * TURNS_PER_MINUTE * TICKS_PER_TURN;

/** Milliseconds after the last turn in which both pages must be done. */
const TIME_TO_FINISH = 20_000;

/** Milliseconds between a pick and the strip that tells of it. */
const TIME_TO_PICK = 800;

/** With this many flags a player rather takes some away. */
const MANY_FLAGS = 30;

const SEED = 20261231;

const DIRECTIONS = [
    'East',
    'South-east',
    'South-west',
    'West',
    'North-west',
    'North-east',
];

/** One player: a browser of its own, and what it has told and heard. */
interface Player {
    name: string;
    page: Page;
    /** The hash that it reported after each tick. */
    reports: Map<number, number>;
    /** When each turn came through the socket, by its number. */
    heard: Map<number, number>;
    random: (below: number) => number;
}

interface Result {
    turns: number;
    ticks: number;
    commands: number[];
    roadChanges: number[];
    reportsCompared: number;
    finalHash: number;
    longestDelayMs: number;
    /** Turns that a page did not hear and had to ask for. */
    turnsNotHeard: number[];
}

/** Plays a match of this length and throws an error at the first problem. */
async function play(
    browser: Browser,
    { minutes, leavesAfter }: { minutes: number; leavesAfter?: number },
): Promise<Result> {
    const turns = minutes * TURNS_PER_MINUTE;
    const match = startMatch(SEED);
    const { promise: broken, reject: fail } = Promise.withResolvers<never>();
    // It may break when nobody listens yet.
    broken.catch(() => {});
    const players: Player[] = [];

    for (const player of [0, 1]) {
        // With reduced motion the view stops at once, so the arrow keys are exact.
        const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        const rng = createRng(SEED + player);
        const own: Player = {
            name: `Player ${player + 1}`,
            page,
            reports: new Map(),
            heard: new Map(),
            random: (below) => nextRandom(rng) % below,
        };
        players.push(own);
        listen(own, players, fail);
        await openMatch(page, match, player);
    }

    const run = spawn(
        'php',
        ['artisan', 'match:run', String(match), `--turns=${turns}`],
        { env: { ...process.env, ...env } },
    );
    let log = '';
    run.stdout.on('data', (data) => (log += String(data)));
    run.stderr.on('data', (data) => (log += String(data)));
    let isOver = false;
    const over = new Promise<void>((resolve, reject) => {
        run.on('error', reject);
        run.on('exit', (code) => {
            isOver = true;

            if (code === 0) {
                resolve();
            } else {
                reject(new Error(`match:run stopped with ${code}: ${log}`));
            }
        });
    });
    const [, leaver] = players;
    const leaving = setTimeout(
        () => void leaver.page.close(),
        leavesAfter ?? 2 ** 31 - 1,
    );

    try {
        const acting = players.map((player) =>
            actUntil(() => isOver, player).catch(fail),
        );
        await Promise.race([over, broken]);
        await Promise.race([Promise.all(acting), broken]);
        await Promise.race([finish(players, turns), broken]);

        return check(players, await storedTurns(players[0].page, match), turns);
    } finally {
        clearTimeout(leaving);
        run.kill();
        await Promise.all(players.map(({ page }) => page.context().close()));
    }
}

/** Compares every report as it comes, and notes when each turn does. */
function listen(
    player: Player,
    players: Player[],
    fail: (error: Error) => void,
): void {
    const { page, name, reports, heard } = player;
    page.on('pageerror', (error) => fail(new Error(`${name}: ${error}`)));
    page.on('response', (response) => {
        const request = response.request();

        if (request.method() !== 'POST') {
            return;
        }

        if (!response.ok() && !response.url().includes('/login')) {
            fail(
                new Error(
                    `${name}: ${response.status()} for ${response.url()}`,
                ),
            );
        }

        if (response.url().endsWith('/reports')) {
            const { tick, hash } = request.postDataJSON() as {
                tick: number;
                hash: number;
            };
            reports.set(tick, hash);
            const missing = players.find(
                (other) =>
                    tick > TICKS_PER_REPORT &&
                    !other.reports.has(tick - TICKS_PER_REPORT),
            );

            if (missing) {
                fail(noReport(missing, tick - TICKS_PER_REPORT));
            }

            const other = players.find(
                (one) => one !== player && one.reports.has(tick),
            );

            if (other && other.reports.get(tick) !== hash) {
                fail(
                    new Error(
                        `Different at tick ${tick}: ${name} has ${hash}, ${other.name} has ${other.reports.get(tick)}`,
                    ),
                );
            } else if (other) {
                console.log(`Equal at tick ${tick}: ${hash}`);
            }
        }
    });
    page.on('websocket', (socket) =>
        socket.on('framereceived', ({ payload }) => {
            const at = Date.now();
            const { event, data } = JSON.parse(String(payload)) as {
                event: string;
                data: string;
            };

            if (event === 'App\\Events\\TurnClosed') {
                heard.set((JSON.parse(data) as Turn).number, at);
            }
        }),
    );
}

const noReport = ({ name }: Player, tick: number) =>
    new Error(`${name} has not reported tick ${tick}`);

/** Acts at random every 1 to 2.5 seconds, until the match is over. */
async function actUntil(isOver: () => boolean, player: Player): Promise<void> {
    while (!isOver() && !player.page.isClosed()) {
        try {
            await act(player);
            await player.page.waitForTimeout(1000 + player.random(1500));
        } catch (error) {
            if (!player.page.isClosed()) {
                throw error;
            }
        }
    }
}

/** Does one thing with the keyboard, as a visitor would. */
async function act({ page, random }: Player): Promise<void> {
    const press = (name: string) =>
        page.getByRole('button', { name, exact: true }).press('Enter');
    const pressIfThere = async (name: string) => {
        await page.waitForTimeout(TIME_TO_PICK);
        const button = page.getByRole('button', { name, exact: true });

        if (await button.isVisible()) {
            await button.press('Enter');
        }
    };
    const flags = page.getByRole('button', {
        name: /^Build a road from flag/,
    });
    const count = await flags.count();
    const flag = flags.nth(random(count));
    const chance = random(100);

    if (chance < (count > MANY_FLAGS ? 20 : 45)) {
        await flag.press('Enter');
        const direction = random(6);

        // Mostly straight on, so that roads get somewhere.
        for (let left = 2 + random(5); left > 0; left--) {
            const turn = [0, 0, 1, 5][random(4)];
            await press(DIRECTIONS[(direction + turn) % 6]);
        }

        const build = page.getByRole('button', { name: 'Build', exact: true });
        await press((await build.isEnabled()) ? 'Build' : 'Cancel');
    } else if (chance < 60) {
        await flag.focus();
        await pressIfThere('Remove flag');
    } else if (chance < 80) {
        await flag.focus();
        await page.waitForTimeout(TIME_TO_PICK);
        // To a node beside the flag, perhaps the first one of a road.
        const angle = (random(6) * Math.PI) / 3;
        await moveView(page, {
            east: 4 * Math.cos(angle),
            south: 4 * Math.sin(angle),
        });
        await page.locator('canvas').press('Enter');
        await pressIfThere('Remove road');
    } else {
        await flag.focus();
        await pressIfThere('Send here');
    }
}

/** Waits until both have reported everything and stand at the last tick. */
async function finish(players: Player[], turns: number): Promise<void> {
    const ticks = turns * TICKS_PER_TURN;
    const end = Date.now() + TIME_TO_FINISH;

    for (const player of players) {
        for (
            let tick = TICKS_PER_REPORT;
            tick <= ticks;
            tick += TICKS_PER_REPORT
        ) {
            while (!player.reports.has(tick)) {
                if (Date.now() > end) {
                    throw noReport(player, tick);
                }

                await new Promise((resolve) => setTimeout(resolve, 100));
            }
        }

        await expect(
            player.page.getByTestId('tick'),
            `${player.name} ends at the last tick`,
        ).toHaveText(String(ticks), { timeout: TIME_TO_FINISH });
    }
}

/** Every turn as the server has stored it. */
async function storedTurns(page: Page, match: number): Promise<Turn[]> {
    const all: Turn[] = [];

    for (;;) {
        const response = await page.request.get(
            `/match/${match}/turns?after=${all.length}`,
        );
        const { last, turns } = (await response.json()) as Answer;
        all.push(...turns);

        if (all.length >= last || turns.length === 0) {
            return all;
        }
    }
}

/** Plays the stored turns in a third engine and compares it with both reports. */
function check(players: Player[], stored: Turn[], turns: number): Result {
    expect(
        stored.map(({ number }) => number),
        'numbers of the stored turns',
    ).toEqual(Array.from({ length: turns }, (_, i) => i + 1));

    const game = createGame(SEED, testValley(128));
    const commands = players.map(() => 0);
    /** The ticks in which each player built or removed a road. */
    const changes: number[][] = players.map(() => []);
    let reportsCompared = 0;

    for (const turn of stored) {
        for (const command of turn.commands) {
            expect(enqueue(game, { ...command, tick: game.tick })).toBeNull();
            commands[command.player]++;
        }

        const { tick } = game;
        const refused = new Set(step(game).map(({ seq }) => seq));
        step(game);

        for (const { player, seq, type } of turn.commands) {
            if ((type === 'road' || type === 'unroad') && !refused.has(seq)) {
                changes[player].push(tick);
            }
        }

        if (game.tick % TICKS_PER_REPORT === 0) {
            for (const { name, reports } of players) {
                expect(
                    reports.get(game.tick),
                    `hash of ${name} and of the third engine at tick ${game.tick}`,
                ).toBe(hash(game));
                reportsCompared++;
            }
        }
    }

    changes.forEach((ticks, player) =>
        expect(
            longestRest(ticks, game),
            `longest rest in ticks of ${players[player].name}`,
        ).toBeLessThan(Math.min(LONGEST_REST, game.tick)),
    );
    const turnsNotHeard = players.map(({ heard }) => turns - heard.size);

    // The rest is for a moment in which this computer was too busy.
    for (const missing of turnsNotHeard) {
        expect(missing, 'turns not sent by Reverb').toBeLessThan(turns / 100);
    }

    return {
        turns,
        ticks: game.tick,
        commands,
        roadChanges: changes.map(({ length }) => length),
        reportsCompared,
        finalHash: hash(game),
        longestDelayMs: Math.max(...players.map(longestDelay)),
        turnsNotHeard,
    };
}

function longestRest(changes: number[], { tick }: Game): number {
    const all = [0, ...changes, tick];

    return Math.max(...all.slice(1).map((at, i) => at - all[i]));
}

/** How much later than the fastest one a turn came, against the clock. */
function longestDelay({ heard }: Player): number {
    const late = [...heard].map(([number, at]) => at - number * MS_PER_TURN);

    return (
        late.reduce((a, b) => Math.max(a, b)) -
        late.reduce((a, b) => Math.min(a, b))
    );
}

test(`two browsers stay equal for ${MINUTES} minutes`, async ({ browser }) => {
    test.setTimeout((MINUTES + 4) * 60_000);
    console.log(await play(browser, { minutes: MINUTES }));
});

test('a proof in which one browser leaves fails', async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    await expect(
        play(browser, { minutes: 1, leavesAfter: 20_000 }),
    ).rejects.toThrow('Player 2 has not reported tick 600');
});
