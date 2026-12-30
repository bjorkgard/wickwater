import { expect, test } from '@playwright/test';
import { longestGap, openValley } from './valley';

// These need a real graphics card and a window that can be seen. CI has neither,
// so run them by hand: npm run test:perf
test.describe.configure({ timeout: 120_000 });

test('the page stays responsive at top speed with the picture', async ({
    page,
}, testInfo) => {
    await openValley(page);
    const tick = page.getByTestId('tick');
    await page.getByRole('button', { name: 'Top speed' }).click();
    await expect
        .poll(async () => Number(await tick.innerText()))
        .toBeGreaterThan(10_000);

    const longest = await longestGap(page);
    testInfo.annotations.push({
        type: 'longest gap between frames',
        description: `${longest.toFixed(1)} ms`,
    });
    console.log(`Longest gap between frames: ${longest.toFixed(1)} ms`);
    expect(longest, 'longest gap in ms').toBeLessThan(100);
});
