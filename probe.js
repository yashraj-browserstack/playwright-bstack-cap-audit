const { chromium } = require('playwright');

const USERNAME = process.env.BROWSERSTACK_USERNAME;
const ACCESS_KEY = process.env.BROWSERSTACK_ACCESS_KEY;

const caps = {
  browser: 'chrome',
  browser_version: 'latest',
  os: 'Windows',
  os_version: '11',
  name: 'cdp-probe',
  build: 'cdp-probe',
  'browserstack.username': USERNAME,
  'browserstack.accessKey': ACCESS_KEY,
  'client.playwrightVersion': '1.42.1',
};

process.on('unhandledRejection', (e) => { console.error('UNHANDLED:', e); process.exit(1); });
process.on('uncaughtException', (e) => { console.error('UNCAUGHT:', e); process.exit(1); });

(async () => {
  const ws = `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(JSON.stringify(caps))}`;
  console.log('ws endpoint:', ws);
  const t0 = Date.now();
  try {
    console.log('calling chromium.connect…');
    const browser = await chromium.connect({ wsEndpoint: ws, timeout: 45_000 });
    console.log(`Connected in ${Date.now() - t0}ms`);
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('https://example.com');
    console.log('title:', await page.title());
    await browser.close();
    console.log('OK');
  } catch (e) {
    console.error(`Failed in ${Date.now() - t0}ms:`, e.message);
    console.error('stack:', e.stack);
  }
  console.log('script done');
})();
