const { test, expect } = require('@playwright/test');

test('smoke — navigate to example.com', async ({ page }) => {
  await page.goto('https://example.com');
  const title = await page.title();
  console.log(`title = ${title}`);
  expect(title).toContain('Example');
});
