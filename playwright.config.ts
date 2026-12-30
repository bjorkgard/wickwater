import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:8011';

export default defineConfig({
    testDir: 'tests/e2e',
    forbidOnly: Boolean(process.env.CI),
    reporter: 'list',
    use: { baseURL: url, trace: 'retain-on-failure' },
    projects: [
        { name: 'chromium', use: devices['Desktop Chrome'] },
        {
            name: 'visible',
            testMatch: '**/*.perf.ts',
            use: {
                ...devices['Desktop Chrome'],
                // A window that fills the screen keeps the screen's own.
                deviceScaleFactor: undefined,
                headless: false,
            },
        },
    ],
    webServer: {
        // Without --no-reload, artisan serve drops these settings and uses the real database from .env.
        command: [
            'rm -f database/e2e.sqlite',
            'touch database/e2e.sqlite',
            'php artisan migrate --force --database=sqlite',
            'php artisan serve --port=8011 --no-reload',
        ].join(' && '),
        url: `${url}/up`,
        reuseExistingServer: false,
        env: {
            APP_URL: url,
            BROADCAST_CONNECTION: 'null',
            CACHE_STORE: 'database',
            DB_CONNECTION: 'sqlite',
            DB_DATABASE: `${import.meta.dirname}/database/e2e.sqlite`,
            DB_URL: '',
            MAIL_MAILER: 'array',
            QUEUE_CONNECTION: 'sync',
            SESSION_DRIVER: 'database',
        },
    },
});
