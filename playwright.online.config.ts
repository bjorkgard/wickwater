import { defineConfig, devices } from '@playwright/test';
import { env, port, prepare, reverbPort, url } from './tests/e2e/online.mjs';

// `npm run test:online` plays for 30 minutes, `MINUTES=1 npm run test:online` for
// one. It needs a fresh `npm run build` and a graphics card.
export default defineConfig({
    testDir: 'tests/e2e',
    testMatch: '**/*.proof.ts',
    outputDir: 'test-results/online',
    workers: 1,
    reporter: 'list',
    use: {
        ...devices['Desktop Chrome'],
        baseURL: url,
        channel: 'chromium',
        launchOptions: {
            args: [
                '--use-angle=metal',
                '--enable-gpu',
                '--ignore-gpu-blocklist',
            ],
        },
    },
    webServer: [
        {
            // Without --no-reload, artisan serve drops these settings.
            command: `${prepare} && php artisan serve --port=${port} --no-reload`,
            url: `${url}/up`,
            reuseExistingServer: false,
            env,
        },
        {
            command: 'php artisan reverb:start',
            port: reverbPort,
            reuseExistingServer: false,
            // It may start before the database is there.
            env: { ...env, CACHE_STORE: 'array' },
        },
    ],
});
