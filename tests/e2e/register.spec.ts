import { expect, test } from '@playwright/test';

test('a visitor can create an account from the start page', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/Wickwater/);
    await page.getByRole('link', { name: 'Register' }).click();

    await page.getByLabel('Name').fill('Test Player');
    await page.getByLabel('Email address').fill('player@example.com');
    await page.getByLabel('Password', { exact: true }).fill('e2e-Test-pass-1');
    await page.getByLabel('Confirm password').fill('e2e-Test-pass-1');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/email\/verify$/);
    expect(errors).toEqual([]);
});
