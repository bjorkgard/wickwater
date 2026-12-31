import { expect, test } from '@playwright/test';
import type { Page, WebSocketRoute } from '@playwright/test';
import { flagOf } from '../../resources/js/game/sim/headquarters';
import { testValley } from '../../resources/js/game/sim/test-valley';
import type { Turn } from '../../resources/js/game/worker/runner';
import { opening, pickedNode } from './valley';
import { holdFrames } from './workbench';

// Draws without a graphics card, like the tests of the picture.
test.use({
    viewport: { width: 400, height: 500 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
});
test.describe.configure({ timeout: 120_000 });

const waiting = 'Waiting for the other players';

/** Plays the server of a match, so no database and no Reverb is needed. */
class FakeMatch {
    readonly turns: Turn[] = [];
    /** What the page has sent to the commands and the reports. */
    readonly posts: { to: string; data: unknown }[] = [];
    isDown = false;
    asked = 0;
    private socket: WebSocketRoute | null = null;

    constructor(private readonly page: Page) {}

    /** Opens the page as the second player. */
    async open(): Promise<void> {
        const { page } = this;
        await page.route('**/match/9', async (route) => {
            const response = await route.fetch({
                url: new URL('/world', route.request().url()).href,
            });
            const match = {
                id: 9,
                seed: 5,
                size: 128,
                player: 1,
                socket: {
                    key: 'key',
                    host: 'reverb.test',
                    port: 80,
                    isSecure: false,
                },
            };
            const body = (await response.text()).replace(
                '"props":{',
                `"props":{"match":${JSON.stringify(match)},`,
            );
            await route.fulfill({ response, body });
        });
        await page.route('**/match/9/turns?*', async (route) => {
            this.asked++;
            const after = Number(
                new URL(route.request().url()).searchParams.get('after'),
            );
            await route.fulfill({
                json: {
                    last: this.turns.length,
                    turns: this.turns.slice(after),
                },
            });
        });
        await page.route(/\/match\/9\/(commands|reports)$/, async (route) => {
            if (this.isDown) {
                await route.abort();

                return;
            }

            const request = route.request();
            this.posts.push({
                to: request.url().split('/').at(-1)!,
                data: request.postDataJSON() as unknown,
            });
            await route.fulfill({ status: 204 });
        });
        await page.route('**/broadcasting/auth', (route) =>
            route.fulfill({ json: { auth: 'key:signature' } }),
        );
        await page.routeWebSocket(/reverb\.test/, (socket) => {
            const tell = (event: string, data: object, channel?: string) =>
                socket.send(
                    JSON.stringify({
                        event,
                        channel,
                        data: JSON.stringify(data),
                    }),
                );
            socket.onMessage((message) => {
                const { event, data } = JSON.parse(String(message)) as {
                    event: string;
                    data: { channel: string };
                };

                if (event === 'pusher:subscribe') {
                    expect(data.channel).toBe('private-match.9');
                    tell(
                        'pusher_internal:subscription_succeeded',
                        {},
                        data.channel,
                    );
                    this.socket = socket;
                }
            });
            tell('pusher:connection_established', {
                socket_id: '1.1',
                activity_timeout: 30,
            });
        });
        await page.goto('/match/9');
        await expect.poll(() => this.socket).not.toBeNull();
    }

    close(commands: Turn['commands'] = []): Turn {
        const turn = { number: this.turns.length + 1, commands };
        this.turns.push(turn);

        return turn;
    }

    say(turn: Partial<Turn>): void {
        this.socket!.send(
            JSON.stringify({
                event: 'App\\Events\\TurnClosed',
                channel: 'private-match.9',
                data: JSON.stringify(turn),
            }),
        );
    }

    async hangUp(): Promise<void> {
        const { socket } = this;
        this.socket = null;
        await socket!.close();
    }

    isConnected(): boolean {
        return this.socket !== null;
    }
}

/** The engine runs all the same, and drawing would only take time. */
const withoutPicture = (page: Page) =>
    page.route('**/scans/**', (route) => route.abort());

test('a match runs only by its turns, and fetches those that are missing', async ({
    page,
}) => {
    await withoutPicture(page);
    const match = new FakeMatch(page);
    match.close();
    await match.open();
    const tick = page.getByTestId('tick');

    // This one was closed before the page opened.
    await expect(tick).toHaveText('2');
    await expect(page.getByText('Medium, 128 by 128')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Speed' })).toBeHidden();
    await expect(page.getByText(waiting)).toBeVisible();
    await expect(tick).toHaveText('2');

    match.say(match.close());
    await expect(tick).toHaveText('4');
    await expect(page.getByText(waiting)).toBeHidden();

    // Nobody hears of the third, and the fifth comes without its commands.
    match.close();
    match.say(match.close());
    await expect(tick).toHaveText('8');
    match.say({ number: match.close().number });
    await expect(tick).toHaveText('10');

    // The connection is lost, and so are two turns.
    await match.hangUp();
    match.close();
    match.close();
    await expect(tick).toHaveText('14');
    await expect
        .poll(() => match.isConnected(), { timeout: 15_000 })
        .toBe(true);
    match.say(match.close());
    await expect(tick).toHaveText('16');
    expect(match.posts).toEqual([]);
});

test('a match reports its fingerprint after 600 ticks', async ({ page }) => {
    await withoutPicture(page);
    const match = new FakeMatch(page);

    for (let number = 1; number <= 301; number++) {
        match.close();
    }

    await match.open();
    await expect(page.getByTestId('tick')).toHaveText('602');
    await expect
        .poll(() => match.posts)
        .toEqual([
            {
                to: 'reports',
                data: { tick: 600, hash: expect.any(Number) as unknown },
            },
        ]);
});

test('a player opens at the own headquarters, and a click waits for its turn', async ({
    page,
}) => {
    // Each frame takes long, and only a pick needs one.
    await holdFrames(page);
    const match = new FakeMatch(page);
    match.close();
    await match.open();
    await expect(page.getByText(opening)).toBeHidden({ timeout: 60_000 });

    const { size, starts } = testValley(128);
    const [, home] = starts;
    const flag = flagOf(size, home);
    const own = page.getByRole('group', { name: 'Picked spot' });

    const pickTheMiddle = async () => {
        await page.locator('canvas').press('Enter');
        await page.evaluate(() => window.runFrames(1, 16));
    };

    await pickTheMiddle();
    await expect
        .poll(() => match.posts, { timeout: 60_000 })
        .toEqual([{ to: 'commands', data: { type: 'mark', node: home } }]);
    await expect(pickedNode(page)).toHaveText('None');

    match.say(match.close([{ player: 1, seq: 70, type: 'mark', node: home }]));
    await expect(own).toContainText('Your headquarters', { timeout: 60_000 });

    // Refused by the rules in its turn, and told where the road would end.
    match.say(
        match.close([
            { player: 1, seq: 71, type: 'mark', node: flag + 1 },
            { player: 1, seq: 75, type: 'road', node: flag, steps: [1] },
            { player: 0, seq: 76, type: 'road', node: flag, steps: [1, 1] },
        ]),
    );
    await expect(own).toContainText('A road needs at least 2 steps', {
        timeout: 60_000,
    });

    match.isDown = true;
    await pickTheMiddle();
    await expect(page.getByRole('alert')).toHaveText(
        'That could not be sent. Try again.',
        { timeout: 60_000 },
    );

    match.isDown = false;
    await pickTheMiddle();
    await expect(page.getByRole('alert')).toBeHidden({ timeout: 60_000 });
});
