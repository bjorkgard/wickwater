import { expect, test } from '@playwright/test';
import {
    drag,
    expectOtherNode,
    expectSameNode,
    longestGap,
    openValley,
    spot,
} from './valley';

// These need a real graphics card and a window that can be seen. CI has neither,
// so run them by hand: npm run test:perf
test.describe.configure({ timeout: 120_000 });

test('mouse, wheel, pinch and keys each move the camera', async ({ page }) => {
    await openValley(page);
    const { x, y } = await spot(page);
    const pick = async () => {
        // The camera glides on for a moment.
        await page.waitForTimeout(1500);
        await page.mouse.click(x, y);
    };
    // One press moves less than the way between two nodes.
    const press = async (key: string) => {
        for (let i = 0; i < 5; i++) {
            await page.keyboard.press(key);
        }
    };
    let node = await expectOtherNode(page, pick, 'None');

    await test.step('drag', async () => {
        await drag(page, { x, y }, 'left');
        // A drag is not a click.
        await expectSameNode(page, node);
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('right drag', async () => {
        await drag(page, { x, y }, 'right');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('shift drag', async () => {
        await page.keyboard.down('Shift');
        await drag(page, { x, y }, 'left');
        await page.keyboard.up('Shift');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('wheel', async () => {
        // Zoom goes toward the pointer, so it points somewhere else.
        await page.mouse.move(x + 120, y - 60);
        await page.mouse.wheel(0, 600);
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('pinch on a trackpad', async () => {
        // A trackpad sends a wheel with Ctrl, without any key press.
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: x + 120,
            y: y - 60,
            deltaX: 0,
            deltaY: -60,
            modifiers: 2,
        });
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('arrow key', async () => {
        await press('ArrowLeft');
        node = await expectOtherNode(page, pick, node);
    });
    await test.step('shift and arrow key', async () => {
        await press('Shift+ArrowLeft');
        await expectOtherNode(page, pick, node);
    });
});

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
