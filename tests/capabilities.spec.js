/**
 * BrowserStack Capability Audit — Playwright
 *
 * Each test targets one capability (or a tight group) and either:
 *   A) asserts an in-browser observable effect, or
 *   B) generates the right conditions for teardown.js to verify via REST API.
 *
 * Run:  BUILD_NAME=playwright-cap-audit npm test
 */

const { test, expect } = require('@playwright/test');

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function isMobileUA(ua) {
  return /Android|iPhone|iPad/i.test(ua);
}

// ─────────────────────────────────────────────────────────────────────────────
// ARTIFACT CAPABILITIES
// Verified via BrowserStack REST API in teardown.js.
// Each test here exercises the capability so BrowserStack has data to log.
// Expected artifacts: video_url, browser_console_logs_url, network_logs_url,
//                     logs (debug), selenium_logs_url, telemetry_logs_url
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Artifact Capabilities', () => {

  test('video — session recording', async ({ page }) => {
    await page.goto('https://example.com');
    await page.waitForTimeout(2000); // ensure a few seconds of video are captured
    expect(await page.title()).toBeTruthy();
    // teardown.js checks: video_url is non-null
  });

  test('debug — visual logs (screenshots at each step)', async ({ page }) => {
    await page.goto('https://example.com');
    await page.goto('https://httpbin.org/get'); // second navigation = more debug frames
    await page.goBack();
    expect(await page.title()).toBeTruthy();
    // teardown.js checks: logs URL is non-null (visual logs page with screenshots)
  });

  test('networkLogs — XHR and fetch captured', async ({ page }) => {
    await page.goto('https://example.com');
    await page.evaluate(async () => {
      await fetch('https://httpbin.org/get').catch(() => {});
      const x = new XMLHttpRequest();
      x.open('GET', 'https://httpbin.org/status/200');
      x.send();
    });
    expect(await page.title()).toBeTruthy();
    // teardown.js checks: network_logs_url is non-null
  });

  test('consoleLogs — all log levels emitted', async ({ page }) => {
    await page.goto('https://example.com');
    await page.evaluate(() => {
      console.log('AUDIT-INFO: consoleLogs test');
      console.warn('AUDIT-WARN: consoleLogs test');
      console.error('AUDIT-ERROR: consoleLogs test');
    });
    // teardown.js checks: browser_console_logs_url is non-null
  });

  test('seleniumLogs — EXPECTED ABSENT for Playwright', async ({ page }) => {
    // Selenium logs capture WebDriver protocol traffic. Playwright uses CDP,
    // not the WebDriver protocol, so selenium_logs_url should be null/absent.
    await page.goto('https://example.com');
    expect(await page.title()).toBeTruthy();
    // teardown.js checks: selenium_logs_url — expected null (marks capability as N/A)
  });

  test('telemetryLogs — telemetry events captured', async ({ page }) => {
    await page.goto('https://example.com');
    await page.click('body');
    await page.waitForTimeout(1000);
    // teardown.js checks: telemetry_logs_url is non-null
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// BROWSER BEHAVIOUR CAPABILITIES
// Asserted in-browser with expect() where a direct check is possible.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Browser Behaviour Capabilities', () => {

  test('timezone — New_York applied to JS Date', async ({ page }) => {
    await page.goto('https://example.com');
    const tz = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    console.log(`Detected timezone: ${tz}`);
    // BrowserStack sets the OS timezone. Playwright inherits it from the OS.
    expect(tz).toMatch(/New_York|America\/New_York/);
  });

  test('resolution — 1920x1080 screen size', async ({ page }) => {
    await page.goto('https://example.com');
    const { w, h } = await page.evaluate(() => ({ w: screen.width, h: screen.height }));
    console.log(`screen.width=${w}, screen.height=${h}`);
    expect(w).toBe(1920);
    expect(h).toBe(1080);
  });

  test('geoLocation — US origin IP', async ({ page }) => {
    // httpbin returns the public IP; ip-api.com resolves it to a country code.
    const ipRes = await page.goto('https://httpbin.org/ip');
    const { origin: ip } = await ipRes.json();
    console.log(`Detected IP: ${ip}`);

    const geoRes = await page.goto(`http://ip-api.com/json/${ip}?fields=countryCode`);
    const { countryCode } = await geoRes.json();
    console.log(`Detected country: ${countryCode}`);
    expect(countryCode).toBe('US');
  });

  test('disableCorsRestrictions — cross-origin fetch succeeds', async ({ page }) => {
    await page.goto('https://example.com');
    const result = await page.evaluate(async () => {
      try {
        const r = await fetch('https://httpbin.org/get');
        return { ok: r.ok, status: r.status };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    });
    console.log(`CORS fetch: ${JSON.stringify(result)}`);
    // httpbin.org supports CORS anyway; run without this capability to compare.
    // A true CORS-restricted URL (no Access-Control-Allow-Origin header) is needed
    // to conclusively verify disableCorsRestrictions works in Playwright.
    expect(result.ok).toBe(true);
    test.info().annotations.push({
      type: 'note',
      description: 'httpbin.org supports CORS natively. Use a non-CORS URL to fully verify this capability.',
    });
  });

  test('idleTimeout — session alive within idle window', async ({ page }) => {
    await page.goto('https://example.com');
    await page.waitForTimeout(5000); // well within 300s idleTimeout
    await page.goto('https://example.com'); // second nav must succeed (session not killed)
    expect(await page.title()).toBeTruthy();
  });

  test('maskBasicAuth — basic-auth navigation (credential masking in logs)', async ({ page }) => {
    // BrowserStack should redact credentials in session logs when maskBasicAuth: true.
    // We exercise the code path; actual redaction is visible only via log inspection.
    const res = await page.goto('https://httpbin.org/basic-auth/bsuser/bspass', {
      headers: {
        Authorization: 'Basic ' + Buffer.from('bsuser:bspass').toString('base64'),
      },
    });
    expect(res.status()).toBe(200);
    test.info().annotations.push({
      type: 'note',
      description: 'Check session logs on BrowserStack dashboard to confirm "bspass" is masked as ***.',
    });
  });

  test('maskCommands — SELENIUM-SPECIFIC: expected no-op in Playwright', async ({ page }) => {
    // maskCommands masks payloads of specific Selenium WebDriver wire-protocol commands
    // (sendKeys, getCookies, etc.). Playwright uses the CDP protocol, not WebDriver.
    // Setting this capability causes no observable change.
    await page.goto('https://example.com');
    await page.fill('input', 'sensitive-data').catch(() => {}); // CDP input, not sendKeys
    const cookies = await page.context().cookies();             // CDP, not getCookies command
    expect(cookies).toBeDefined(); // no crash — capability accepted but ignored
    test.info().annotations.push({
      type: 'note',
      description: 'maskCommands is a Selenium WebDriver protocol capability — no effect in Playwright (CDP).',
    });
  });

  test('autoWait — SELENIUM-SPECIFIC: no inter-command delay in Playwright', async ({ page }) => {
    // autoWait adds a fixed delay (ms) between Selenium WebDriver commands.
    // Playwright has its own built-in auto-waiting; this capability is irrelevant.
    // If autoWait: 5 were honoured, 3 consecutive evals would take ~15 000 ms.
    await page.goto('https://example.com');
    const start = Date.now();
    await page.evaluate(() => document.title);
    await page.evaluate(() => document.title);
    await page.evaluate(() => document.title);
    const elapsed = Date.now() - start;
    console.log(`3 sequential evaluations: ${elapsed}ms (Selenium autoWait:5 would yield ~15000ms)`);
    // Playwright should finish in well under 2 s
    expect(elapsed).toBeLessThan(2000);
    test.info().annotations.push({
      type: 'note',
      description: `autoWait is Selenium-specific. Playwright ran 3 evals in ${elapsed}ms (not ~15000ms).`,
    });
  });

  test('bfcache — IE11-SPECIFIC: no-op on Chrome/Playwright', async ({ page }) => {
    // bfcache: 1 disables the IE 11 backward/forward cache. Has no effect on Chrome.
    await page.goto('https://example.com');
    await page.goto('https://httpbin.org');
    await page.goBack();
    expect(await page.title()).toBeTruthy(); // just confirms no crash from the capability
    test.info().annotations.push({
      type: 'note',
      description: 'bfcache is IE11-specific — ignored by Chrome and Playwright.',
    });
  });

  test('wsLocalSupport — WSS + PAC proxy (passive check)', async ({ page }) => {
    // wsLocalSupport enables WSS (WebSocket Secure) through PAC-configured proxies
    // on Chrome 71+. Hard to assert without a PAC proxy in place.
    // This test confirms the capability does not cause an error when set.
    await page.goto('https://example.com');
    expect(await page.title()).toBeTruthy();
    test.info().annotations.push({
      type: 'note',
      description: 'wsLocalSupport requires a PAC proxy to verify conclusively. No error = accepted.',
    });
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// PLATFORM / METADATA CAPABILITIES
// Verified via REST API session fields in teardown.js.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Platform & Metadata Capabilities', () => {

  test('os + osVersion — Windows 11 (UA check)', async ({ page }) => {
    await page.goto('https://example.com');
    const ua = await page.evaluate(() => navigator.userAgent);
    console.log(`UserAgent: ${ua}`);
    // Windows 11 still reports "Windows NT 10.0" in the UA string
    expect(ua).toMatch(/Windows NT 10\.0/);
    // teardown.js checks session.os === "Windows", session.os_version === "11"
  });

  test('browserName + browserVersion — Chrome (UA check)', async ({ page }) => {
    await page.goto('https://example.com');
    const ua = await page.evaluate(() => navigator.userAgent);
    console.log(`UserAgent: ${ua}`);
    expect(ua).toMatch(/Chrome/);
    // teardown.js checks session.browser === "chrome", session.browser_version
  });

  test('projectName + buildName — metadata present in session', async ({ page }) => {
    // No in-test assertion; teardown.js verifies project/build name via API.
    await page.goto('https://example.com');
    expect(await page.title()).toBeTruthy();
  });

});

// ─────────────────────────────────────────────────────────────────────────────
// MOBILE CAPABILITIES
// These tests auto-skip on desktop UA.
// To run: uncomment mobile platform in browserstack.yml and re-run.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Mobile Capabilities', () => {

  test('deviceName — mobile device UA', async ({ page }) => {
    await page.goto('https://example.com');
    const ua = await page.evaluate(() => navigator.userAgent);
    test.skip(!isMobileUA(ua), 'Desktop UA — enable mobile platform in browserstack.yml to run this test');
    console.log(`Mobile UA: ${ua}`);
    expect(ua).toMatch(/Android|iPhone|iPad/i);
    // teardown.js checks session.device is non-null
  });

  test('deviceOrientation — portrait: height > width', async ({ page }) => {
    await page.goto('https://example.com');
    const ua = await page.evaluate(() => navigator.userAgent);
    test.skip(!isMobileUA(ua), 'Desktop UA — enable mobile platform in browserstack.yml to run this test');
    const { w, h } = await page.evaluate(() => ({ w: screen.width, h: screen.height }));
    console.log(`Mobile screen: ${w}x${h}, orientation: ${w < h ? 'portrait' : 'landscape'}`);
    // Portrait is the default; height should exceed width on phones
    expect(h).toBeGreaterThan(w);
  });

  test('networkProfile / customNetwork — load-time proxy for throttling', async ({ page }) => {
    await page.goto('https://example.com');
    const ua = await page.evaluate(() => navigator.userAgent);
    test.skip(!isMobileUA(ua), 'Desktop UA — enable mobile platform in browserstack.yml to run this test');
    const t0 = Date.now();
    await page.goto('https://example.com');
    const loadTime = Date.now() - t0;
    console.log(`Page load time under network profile: ${loadTime}ms`);
    // No hard threshold — compare against an unthrottled baseline run manually.
    test.info().annotations.push({
      type: 'note',
      description: `Load time: ${loadTime}ms. Compare to a run without networkProfile to confirm throttling.`,
    });
    expect(loadTime).toBeGreaterThan(0);
  });

});
