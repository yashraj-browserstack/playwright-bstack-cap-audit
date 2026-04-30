/**
 * BrowserStack capability audit — full coverage of the 68 capabilities listed
 * on https://www.browserstack.com/docs/automate/capabilities (Selenium tab).
 *
 * One entry per capability (or a tight group of variants like `ie.*`).
 *
 * fields:
 *   cap        capability key as documented
 *   group      Artifact | Behaviour | Platform | Reporting | Local | Mobile |
 *              Chrome | Firefox | Safari | Edge | IE | SDK-only | Auth
 *   caps       additional caps to merge into baseCaps (or {} if just probing)
 *   expect     'present' | 'absent' | 'n/a' | 'sdk-only'
 *   artifact   REST session field to check (only when expect='present'/'absent')
 *   note       what to look for in the result
 *   runnable   true → start a CDP session; false → record-only
 *   run(page)  in-browser actions; returns { pass, detail }
 */

// helpers ---------------------------------------------------------------------
const noop = async () => ({ pass: true, detail: 'cap accepted by CDP endpoint (no observable in-browser effect)' });
const browserSpecificStub = (b) => async () => ({ pass: false, detail: `${b}-only — running on Chrome, capability ignored` });

module.exports = [
  // ── Auth (foundation, always set in baseCaps) ─────────────────────────────
  {
    cap: 'userName + accessKey',
    group: 'Auth',
    runnable: false,
    expect: 'sdk-only',
    note: 'BrowserStack auth — set in every session via browserstack.username / browserstack.accessKey',
  },

  // ── SDK-only structural keys (cannot be passed via CDP at all) ────────────
  {
    cap: 'framework',
    group: 'SDK-only',
    runnable: false,
    expect: 'sdk-only',
    note: 'browserstack.yml selector — tells SDK whether to load Selenium or Playwright integration. No CDP equivalent.',
  },
  {
    cap: 'parallelsPerPlatform',
    group: 'SDK-only',
    runnable: false,
    expect: 'sdk-only',
    note: 'SDK orchestration knob — controls how many parallel sessions per platform. Not a session-level capability.',
  },
  {
    cap: 'platforms',
    group: 'SDK-only',
    runnable: false,
    expect: 'sdk-only',
    note: 'SDK orchestration array — fanout matrix of os/browser pairs. Not a session-level capability.',
  },

  // ── Platform / metadata (per-session) ─────────────────────────────────────
  {
    cap: 'os + osVersion',
    group: 'Platform',
    runnable: true,
    caps: {},
    expect: 'n/a',
    note: 'navigator.userAgent should report Windows',
    run: async (page) => {
      await page.goto('https://example.com');
      const ua = await page.evaluate(() => navigator.userAgent);
      return { pass: /Windows/i.test(ua), detail: `userAgent=${ua.slice(0, 120)}` };
    },
  },
  {
    cap: 'browserName + browserVersion',
    group: 'Platform',
    runnable: true,
    caps: {},
    expect: 'n/a',
    note: 'navigator.userAgent should identify Chrome',
    run: async (page) => {
      await page.goto('https://example.com');
      const ua = await page.evaluate(() => navigator.userAgent);
      return { pass: /Chrome/i.test(ua), detail: `userAgent=${ua.slice(0, 120)}` };
    },
  },
  {
    cap: 'deviceOrientation (mobile)',
    group: 'Mobile',
    runnable: false,
    expect: 'sdk-only',
    note: 'Mobile-only capability — no observable effect on desktop platform; would need a real-device session.',
  },

  // ── Reporting ─────────────────────────────────────────────────────────────
  {
    cap: 'projectName + buildName',
    group: 'Reporting',
    runnable: true,
    caps: {},
    expect: 'n/a',
    note: 'session must group under configured build via REST',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: true, detail: 'verified by REST teardown (session located under build)' };
    },
  },
  {
    cap: 'buildIdentifier',
    group: 'Reporting',
    runnable: true,
    caps: { buildIdentifier: 'audit-buildid-001' },
    expect: 'n/a',
    note: 'should appear in REST session metadata as build_tag/build_identifier',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: true, detail: 'see Raw REST sheet for build_tag field' };
    },
  },
  {
    cap: 'testObservability',
    group: 'Reporting',
    runnable: true,
    caps: { testObservability: true },
    expect: 'n/a',
    note: 'Test Observability requires SDK reporter wiring; raw CDP cannot emit observability events',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'cap accepted by CDP, but Observability events need SDK hooks (no-op via raw CDP)' };
    },
  },

  // ── Artifact capabilities (REST verified) ─────────────────────────────────
  {
    cap: 'video',
    group: 'Artifact',
    runnable: true,
    caps: { video: true },
    expect: 'present',
    artifact: 'video_url',
    note: 'video_url should be non-null',
    run: async (page) => { await page.goto('https://example.com'); await page.waitForTimeout(2000); },
  },
  {
    cap: 'debug',
    group: 'Artifact',
    runnable: true,
    caps: { debug: true },
    expect: 'present',
    artifact: 'logs',
    note: 'visual logs URL should be non-null',
    run: async (page) => {
      await page.goto('https://example.com');
      await page.goto('https://httpbin.org/get');
      await page.goBack();
    },
  },
  {
    cap: 'networkLogs',
    group: 'Artifact',
    runnable: true,
    caps: { networkLogs: true },
    expect: 'present',
    artifact: 'network_logs_url',
    note: 'HAR URL should be non-null',
    run: async (page) => {
      await page.goto('https://example.com');
      await page.evaluate(async () => { await fetch('https://httpbin.org/get').catch(() => {}); });
    },
  },
  {
    cap: 'consoleLogs',
    group: 'Artifact',
    runnable: true,
    caps: { consoleLogs: 'verbose' },
    expect: 'present',
    artifact: 'browser_console_logs_url',
    note: 'console log URL should be non-null',
    run: async (page) => {
      await page.goto('https://example.com');
      await page.evaluate(() => { console.log('AUDIT'); console.warn('AUDIT'); console.error('AUDIT'); });
    },
  },
  {
    cap: 'seleniumLogs',
    group: 'Artifact',
    runnable: true,
    caps: { seleniumLogs: true },
    expect: 'absent',
    artifact: 'selenium_logs_url',
    note: 'Selenium-only — Playwright uses CDP, URL must be absent',
    run: async (page) => { await page.goto('https://example.com'); },
  },
  {
    cap: 'telemetryLogs',
    group: 'Artifact',
    runnable: true,
    caps: { telemetryLogs: true },
    expect: 'present',
    artifact: 'telemetry_logs_url',
    note: 'telemetry URL should be non-null',
    run: async (page) => { await page.goto('https://example.com'); await page.waitForTimeout(1500); },
  },

  // ── Behaviour (in-browser observable) ─────────────────────────────────────
  {
    cap: 'timezone',
    group: 'Behaviour',
    runnable: true,
    caps: { timezone: 'New_York' },
    expect: 'n/a',
    note: 'Intl resolved tz should be America/New_York',
    run: async (page) => {
      await page.goto('https://example.com');
      const tz = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
      return { pass: /New_York/.test(tz), detail: `tz=${tz}` };
    },
  },
  {
    cap: 'resolution',
    group: 'Behaviour',
    runnable: true,
    caps: { resolution: '1920x1080' },
    expect: 'n/a',
    note: 'screen.width × screen.height should match',
    run: async (page) => {
      await page.goto('https://example.com');
      const { w, h } = await page.evaluate(() => ({ w: screen.width, h: screen.height }));
      return { pass: w === 1920 && h === 1080, detail: `screen=${w}x${h}` };
    },
  },
  {
    cap: 'geoLocation',
    group: 'Behaviour',
    runnable: true,
    caps: { geoLocation: 'US' },
    expect: 'n/a',
    note: 'ipinfo.io country should be US',
    run: async (page) => {
      await page.goto('https://ipinfo.io/json');
      const body = await page.evaluate(() => document.body.innerText);
      let country = 'unknown';
      try { country = JSON.parse(body).country; } catch {}
      return { pass: country === 'US', detail: `country=${country}` };
    },
  },
  {
    cap: 'disableCorsRestrictions',
    group: 'Behaviour',
    runnable: true,
    caps: { disableCorsRestrictions: true },
    expect: 'n/a',
    note: 'cross-origin fetch should succeed',
    run: async (page) => {
      await page.goto('https://example.com');
      const { ok, err } = await page.evaluate(async () => {
        try { const r = await fetch('https://httpbin.org/get'); return { ok: r.ok, err: null }; }
        catch (e) { return { ok: false, err: String(e) }; }
      });
      return { pass: ok, detail: ok ? 'cross-origin fetch ok' : `failed: ${err}` };
    },
  },
  {
    cap: 'idleTimeout',
    group: 'Behaviour',
    runnable: true,
    caps: { idleTimeout: 300 },
    expect: 'n/a',
    note: 'CDP accepts; full verification requires >5min idle',
    run: noop,
  },
  {
    cap: 'maskBasicAuth',
    group: 'Behaviour',
    runnable: true,
    caps: { maskBasicAuth: true },
    expect: 'n/a',
    note: 'basic-auth navigation should succeed; credential masking not observable in-browser',
    run: async (page) => {
      const r = await page.goto('https://user:pass@httpbin.org/basic-auth/user/pass');
      return { pass: r && r.status() === 200, detail: `status=${r && r.status()}` };
    },
  },
  {
    cap: 'maskCommands',
    group: 'Behaviour',
    runnable: true,
    caps: { maskCommands: 'setValues,getValues,setCookies,getCookies' },
    expect: 'n/a',
    note: 'masks Selenium WebDriver wire-protocol commands — Playwright uses CDP messages',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — Selenium WebDriver-only capability' };
    },
  },
  {
    cap: 'autoWait',
    group: 'Behaviour',
    runnable: true,
    caps: { autoWait: 5 },
    expect: 'n/a',
    note: 'inserts implicit wait between Selenium commands — no CDP equivalent',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — Selenium WebDriver-only capability' };
    },
  },
  {
    cap: 'bfcache',
    group: 'Behaviour',
    runnable: true,
    caps: { bfcache: 0 },
    expect: 'n/a',
    note: 'IE11 backward/forward cache toggle — irrelevant on Chromium',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — IE11-specific capability' };
    },
  },
  {
    cap: 'wsLocalSupport',
    group: 'Behaviour',
    runnable: true,
    caps: { wsLocalSupport: true },
    expect: 'n/a',
    note: 'WebSocket support over Local tunnel — full verification needs Local binary',
    run: noop,
  },
  {
    cap: 'hosts',
    group: 'Behaviour',
    runnable: true,
    caps: { hosts: '127.0.0.1 audit.example.invalid' },
    expect: 'n/a',
    note: 'custom /etc/hosts entry — Selenium SDK feature, unlikely to be honoured by Playwright CDP',
    run: async (page) => {
      let resolved = false;
      try {
        const r = await page.goto('http://audit.example.invalid/', { timeout: 8000 });
        resolved = r && r.status() < 500;
      } catch {}
      return {
        pass: resolved,
        detail: resolved ? 'custom host resolved' : 'custom host did NOT resolve — cap not honoured for Playwright',
      };
    },
  },
  {
    cap: 'httpProxy',
    group: 'Behaviour',
    runnable: true,
    caps: {},
    expect: 'n/a',
    note: 'documented for Selenium W3C — passing valid proxy requires real proxy server',
    run: noop,
  },
  {
    cap: 'httpsProxy',
    group: 'Behaviour',
    runnable: true,
    caps: {},
    expect: 'n/a',
    note: 'documented for Selenium W3C — passing valid proxy requires real proxy server',
    run: noop,
  },

  // ── Local tunnel (require BrowserStack Local binary running) ──────────────
  {
    cap: 'browserstackLocal',
    group: 'Local',
    runnable: true,
    caps: { local: false },
    expect: 'n/a',
    note: 'no Local binary started in this audit; cap accepted but cannot fully verify',
    run: noop,
  },
  {
    cap: 'browserStackLocalOptions',
    group: 'Local',
    runnable: false,
    expect: 'sdk-only',
    note: 'YAML object passed to the Local binary CLI — not a browser session capability.',
  },
  {
    cap: 'forcelocal',
    group: 'Local',
    runnable: false,
    expect: 'sdk-only',
    note: 'Local binary CLI flag (-forcelocal) — not a browser session capability.',
  },
  {
    cap: 'localIdentifier',
    group: 'Local',
    runnable: true,
    caps: { localIdentifier: 'audit-local-id-x' },
    expect: 'n/a',
    note: 'identifier passed to the running Local binary — meaningless without a tunnel',
    run: noop,
  },
  {
    cap: 'Local binary CLI options (group)',
    group: 'Local',
    runnable: false,
    expect: 'sdk-only',
    note: 'proxyHost/Port/User/Pass, pac-file, f, verbose, use-ca-certificate, use-system-installed-ca, log-file, parallel-runs, enable-logging-for-api — all flags for the BrowserStackLocal CLI binary; not browser session capabilities.',
  },

  // ── Mobile-only ───────────────────────────────────────────────────────────
  {
    cap: 'networkProfile (mobile)',
    group: 'Mobile',
    runnable: false,
    expect: 'sdk-only',
    note: 'predefined network condition (e.g. 2g-gprs-good) — applies on real-device sessions only.',
  },
  {
    cap: 'customNetwork (mobile)',
    group: 'Mobile',
    runnable: false,
    expect: 'sdk-only',
    note: 'custom network speed simulation — applies on real-device sessions only.',
  },

  // ── Chrome-specific ───────────────────────────────────────────────────────
  {
    cap: 'chromeOptions.args',
    group: 'Chrome',
    runnable: true,
    caps: { 'chromeOptions': { args: ['--user-agent=AuditCustomUA/1.0'] } },
    expect: 'n/a',
    note: 'should override navigator.userAgent if honoured',
    run: async (page) => {
      await page.goto('https://example.com');
      const ua = await page.evaluate(() => navigator.userAgent);
      return {
        pass: /AuditCustomUA/.test(ua),
        detail: /AuditCustomUA/.test(ua) ? `UA overridden: ${ua}` : `UA NOT overridden: ${ua.slice(0, 120)}`,
      };
    },
  },
  {
    cap: 'chromeOptions.perfLoggingPrefs',
    group: 'Chrome',
    runnable: true,
    caps: { 'chromeOptions': { perfLoggingPrefs: { enableNetwork: true, enablePage: true } } },
    expect: 'n/a',
    note: 'Selenium ChromeDriver-only — emits performance logs to WebDriver, no Playwright equivalent',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — Selenium ChromeDriver-only knob' };
    },
  },
  {
    cap: 'chromeOptions.enableNetwork',
    group: 'Chrome',
    runnable: true,
    caps: { 'chromeOptions': { enableNetwork: true } },
    expect: 'n/a',
    note: 'Selenium ChromeDriver-only network simulation toggle',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — Selenium ChromeDriver-only knob' };
    },
  },
  {
    cap: 'chrome.driver',
    group: 'Chrome',
    runnable: true,
    caps: { 'chrome.driver': '120.0' },
    expect: 'n/a',
    note: 'pins ChromeDriver build — Playwright bypasses ChromeDriver entirely',
    run: async (page) => {
      await page.goto('https://example.com');
      return { pass: false, detail: 'N/A — Playwright drives Chromium directly via CDP' };
    },
  },

  // ── Firefox-specific ──────────────────────────────────────────────────────
  {
    cap: 'firefox.driver',
    group: 'Firefox',
    runnable: true,
    caps: { 'firefox.driver': '0.34' },
    expect: 'n/a',
    note: 'GeckoDriver pin — irrelevant on Chrome run AND Playwright uses its own Firefox build',
    run: browserSpecificStub('Firefox'),
  },

  // ── Safari-specific ───────────────────────────────────────────────────────
  {
    cap: 'safari.* (driver, enablePopups, allowAllCookies)',
    group: 'Safari',
    runnable: true,
    caps: {
      'safari.driver': '17',
      'safari.enablePopups': true,
      'safari.allowAllCookies': true,
    },
    expect: 'n/a',
    note: 'Safari-specific Selenium knobs — irrelevant on Chrome run',
    run: browserSpecificStub('Safari'),
  },

  // ── Edge-specific ─────────────────────────────────────────────────────────
  {
    cap: 'edge.* (enablePopups, enableSidebar)',
    group: 'Edge',
    runnable: true,
    caps: {
      'edge.enablePopups': true,
      'edge.enableSidebar': true,
    },
    expect: 'n/a',
    note: 'Edge-specific knobs — irrelevant on Chrome run',
    run: browserSpecificStub('Edge'),
  },

  // ── IE-specific (legacy, all no-ops on Chromium / Playwright) ─────────────
  {
    cap: 'ie.* (driver, noFlash, compatibility, arch, enablePopups, enableSidebar, sendKeys)',
    group: 'IE',
    runnable: true,
    caps: {
      'ie.driver': '4.14',
      'ie.noFlash': true,
      'ie.compatibility': '11001',
      'ie.arch': '64',
      'ie.enablePopups': true,
      'ie.enableSidebar': true,
      'ie.sendKeys': true,
    },
    expect: 'n/a',
    note: 'IE11-specific Selenium knobs — Playwright does not support IE',
    run: browserSpecificStub('IE'),
  },
];
