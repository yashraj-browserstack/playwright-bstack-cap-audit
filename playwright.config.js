const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 90 * 1000,
  retries: 0,
  workers: 1,
  globalTeardown: './teardown.js',
  reporter: [
    ['list'],
    ['json', { outputFile: 'test-results.json' }],
  ],
  projects: [
    {
      name: 'chrome',
      use: {
        browserName: 'chromium',
        channel: 'chrome',
        actionTimeout: 15000,
        navigationTimeout: 30000,
      },
    },
  ],
});
