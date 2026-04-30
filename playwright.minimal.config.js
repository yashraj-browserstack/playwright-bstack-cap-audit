const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests-minimal',
  timeout: 90 * 1000,
  workers: 1,
  reporter: 'line',
  projects: [
    {
      name: 'chrome',
      use: {
        browserName: 'chromium',
        channel: 'chrome',
      },
    },
  ],
});
