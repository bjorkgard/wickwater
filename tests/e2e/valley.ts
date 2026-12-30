import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const opening = /^Opening the valley/;

export async function openValley(page: Page): Promise<void> {
    await page.goto('/world');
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
