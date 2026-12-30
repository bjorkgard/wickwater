import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export const opening = /^Opening the valley/;

export async function openValley(page: Page, url = '/world'): Promise<void> {
    await page.goto(url);
    await expect(page.locator('canvas')).toBeVisible();
    await expect(page.getByText(opening)).toBeHidden({ timeout: 60_000 });
    await expect(page.getByRole('alert')).toBeHidden();
    // The first frames take seconds, because they prepare the graphics.
    await frames(page, 4);
}

export const frames = (page: Page, count: number): Promise<void> =>
    page.evaluate(async (left) => {
        for (let frame = 0; frame < left; frame++) {
            await new Promise(requestAnimationFrame);
        }
    }, count);

/** The number in the strip, or `None`. */
export const pickedNode = (page: Page): Locator =>
    page.locator('dt:text-is("Picked node") + dd');

/** A place in the picture, away from its middle, so zoom and turns show. */
export async function spot(page: Page): Promise<{ x: number; y: number }> {
    const { x, y, width, height } = (await page
        .locator('canvas')
        .boundingBox())!;

    return { x: x + width * 0.3, y: y + height * 0.75 };
}

export async function drag(
    page: Page,
    { x, y }: { x: number; y: number },
    button: 'left' | 'right',
): Promise<void> {
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + 60, y - 40, { steps: 4 });
    await page.mouse.up({ button });
}

/** Waits as long as a click would need to reach the strip. */
export async function expectSameNode(page: Page, node: string): Promise<void> {
    await frames(page, 3);
    await page.waitForTimeout(500);
    expect(await pickedNode(page).innerText()).toBe(node);
}

/** Picks, and waits until the strip shows another node than `before`. */
export async function expectOtherNode(
    page: Page,
    pick: () => Promise<void>,
    before: string,
): Promise<string> {
    await pick();
    await expect(pickedNode(page)).not.toHaveText(before, { timeout: 120_000 });

    return pickedNode(page).innerText();
}

/** The longest time in ms between two frames, measured for three seconds. */
export const longestGap = (page: Page): Promise<number> =>
    page.evaluate(
        () =>
            new Promise((resolve) => {
                const start = performance.now();
                let last = start;
                let longest = 0;

                const frame = () => {
                    const now = performance.now();
                    longest = Math.max(longest, now - last);
                    last = now;

                    if (now - start < 3000) {
                        requestAnimationFrame(frame);
                    } else {
                        resolve(longest);
                    }
                };

                requestAnimationFrame(frame);
            }),
    );
