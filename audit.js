/**
 * BrowserStack capability audit — direct CDP, no SDK.
 *
 * One BrowserStack session per capability. For each entry in capabilities.js:
 *   1. Build a caps object (base + per-test overrides).
 *   2. chromium.connect({ wsEndpoint: wss://cdp.browserstack.com/playwright?caps=… }).
 *   3. Run the in-browser assertions, mark the session pass/fail via the
 *      browserstack_executor CDP bridge, close.
 *   4. After all sessions, query the REST API to verify artifact URLs.
 *
 * Usage:
 *   BROWSERSTACK_USERNAME=… BROWSERSTACK_ACCESS_KEY=… node audit.js
 */

const { chromium } = require('playwright');
const https = require('https');
const fs = require('fs');
const tests = require('./capabilities');

const USERNAME = process.env.BROWSERSTACK_USERNAME;
const ACCESS_KEY = process.env.BROWSERSTACK_ACCESS_KEY;
const BUILD_NAME = process.env.BUILD_NAME || `playwright-cap-audit-${Date.now()}`;
const PROJECT = 'playwright-cap-audit';

if (!USERNAME || !ACCESS_KEY) {
  console.error('Set BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY');
  process.exit(1);
}

process.on('unhandledRejection', (e) => {
  console.error('\n[UNHANDLED-REJECTION]', e && e.stack || e);
});
process.on('uncaughtException', (e) => {
  console.error('\n[UNCAUGHT]', e && e.stack || e);
});

// ── cap key translation: YAML-style ──→ CDP-style ───────────────────────────
// BrowserStack's Playwright CDP endpoint expects most capabilities namespaced
// under "browserstack.<name>", except for platform-level fields.
const PLATFORM_KEYS = new Set([
  'browser', 'browser_version', 'browserName', 'browserVersion',
  'os', 'os_version', 'osVersion',
  'device', 'deviceName', 'realMobile', 'real_mobile',
  'name', 'build', 'project',
]);

const CAP_ALIASES = {
  // YAML key → CDP key
  consoleLogs: 'browserstack.console',
  browserVersion: 'browser_version',
  osVersion: 'os_version',
  browserName: 'browser',
  projectName: 'project',
  buildName: 'build',
};

function toCdpCaps(baseCaps) {
  const out = {};
  for (const [k, v] of Object.entries(baseCaps)) {
    const alias = CAP_ALIASES[k];
    if (alias) { out[alias] = String(v); continue; }
    if (PLATFORM_KEYS.has(k)) { out[k] = String(v); continue; }
    if (k.startsWith('browserstack.')) { out[k] = String(v); continue; }
    out[`browserstack.${k}`] = String(v);
  }
  return out;
}

// ── Base caps — platform + auth ─────────────────────────────────────────────
const baseCaps = {
  browser: 'chrome',
  browser_version: 'latest',
  os: 'Windows',
  os_version: '11',
  project: PROJECT,
  build: BUILD_NAME,
  'browserstack.username': USERNAME,
  'browserstack.accessKey': ACCESS_KEY,
  'client.playwrightVersion': '1.42.1', // must match installed `playwright` version; BrowserStack CDP rejects newer builds silently (ws close code 1005)
};

// ── browserstack_executor helper ────────────────────────────────────────────
async function markSession(page, status, reason) {
  try {
    await page.evaluate(
      () => {},
      `browserstack_executor: ${JSON.stringify({
        action: 'setSessionStatus',
        arguments: { status, reason: reason.slice(0, 250) },
      })}`
    );
  } catch (e) {
    // ignore — session will still close; teardown uses in-browser result
  }
}

async function getSessionId(page) {
  try {
    const out = await page.evaluate(
      () => {},
      `browserstack_executor: ${JSON.stringify({ action: 'getSessionDetails' })}`
    );
    const parsed = typeof out === 'string' ? JSON.parse(out) : out;
    return parsed && parsed.hashed_id ? parsed.hashed_id : null;
  } catch { return null; }
}

// ── REST helpers ────────────────────────────────────────────────────────────
function bstackGet(path) {
  return new Promise((resolve, reject) => {
    const req = https.get({
      hostname: 'api.browserstack.com',
      path: `/automate${path}`,
      auth: `${USERNAME}:${ACCESS_KEY}`,
      headers: { Accept: 'application/json' },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => raw += c);
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch { reject(new Error(`HTTP ${res.statusCode}: ${raw.slice(0, 200)}`)); }
      });
    });
    req.on('error', reject);
  });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pad = (s, n) => String(s).padEnd(n);

// ── Run one test = one session ──────────────────────────────────────────────
async function runOne(t, idx) {
  const sessionName = `${idx.toString().padStart(2, '0')}-${t.cap}`.slice(0, 80);
  const capsCdp = {
    ...toCdpCaps(baseCaps),
    ...toCdpCaps(t.caps || {}),
    name: sessionName,
  };

  const wsEndpoint =
    `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(JSON.stringify(capsCdp))}`;

  const record = { idx, cap: t.cap, group: t.group, note: t.note, expect: t.expect };

  // Non-runnable entries: SDK-only / structural / Local-binary CLI flags etc.
  if (t.runnable === false) {
    record.skipped = true;
    record.inBrowser = { pass: true, detail: t.note || 'record-only — no CDP session' };
    return record;
  }

  let browser;
  try {
    browser = await chromium.connect({ wsEndpoint, timeout: 90_000 });
    const context = await browser.newContext();
    const page = await context.newPage();

    record.sessionId = await getSessionId(page);

    let inBrowser = { pass: true, detail: 'completed' };
    try {
      const r = await t.run(page);
      if (r && typeof r === 'object') inBrowser = r;
    } catch (e) {
      inBrowser = { pass: false, detail: `threw: ${e.message}` };
    }

    record.inBrowser = inBrowser;
    await markSession(page, inBrowser.pass ? 'passed' : 'failed', inBrowser.detail || '');
    await context.close();
  } catch (e) {
    record.error = e.message;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  return record;
}

// ── Main ────────────────────────────────────────────────────────────────────
(async () => {
  console.log(`\n▶ Running ${tests.length} capability sessions under build "${BUILD_NAME}"\n`);

  const results = [];
  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];
    process.stdout.write(`  [${String(i + 1).padStart(2)}/${tests.length}] ${pad(t.cap, 34)} `);
    const r = await runOne(t, i + 1);
    results.push(r);
    if (r.error) console.log(`✗ connect error — ${r.error.slice(0, 80)}`);
    else console.log(`${r.inBrowser.pass ? '✓' : '✗'} ${r.inBrowser.detail || ''}`.slice(0, 90));
  }

  // ── REST verification ─────────────────────────────────────────────────────
  console.log('\n⏳ Waiting 30s for BrowserStack to finalise session metadata…');
  await sleep(30_000);

  let builds = [];
  try { builds = await bstackGet('/builds.json?limit=20'); }
  catch (e) { console.error('REST /builds.json failed:', e.message); }

  const build = builds.find(b => b.automation_build && b.automation_build.name === BUILD_NAME);
  let sessions = [];
  if (build) {
    const id = build.automation_build.hashed_id;
    try {
      const raw = await bstackGet(`/builds/${id}/sessions.json?limit=100`);
      sessions = raw.map(s => s.automation_session);
    } catch (e) { console.error('REST sessions fetch failed:', e.message); }
  } else {
    console.warn(`Build "${BUILD_NAME}" not found in last 20 builds.`);
  }

  // Index REST sessions by name AND hashed_id — getSessionDetails isn't always
  // reachable before close, so fall back to name-match when we don't have an id.
  const byName = Object.fromEntries(sessions.map(s => [s.name, s]));
  const byId = Object.fromEntries(sessions.map(s => [s.hashed_id, s]));

  // ── Verdict table ─────────────────────────────────────────────────────────
  console.log('\n╔════════════════════════════════════════════════════════════════════╗');
  console.log('║               BrowserStack × Playwright capability audit          ║');
  console.log('╚════════════════════════════════════════════════════════════════════╝');
  console.log(`Build: ${BUILD_NAME}`);
  console.log(`Sessions found via REST: ${sessions.length}/${tests.length}\n`);

  const header =
    pad('Cap', 32) + pad('Group', 12) + pad('Expected', 10) + pad('Actual', 10) + 'Verdict';
  console.log(header);
  console.log('─'.repeat(header.length + 10));

  const rows = [];
  for (const r of results) {
    const sessionName = `${r.idx.toString().padStart(2, '0')}-${r.cap}`.slice(0, 80);
    const rest = (r.sessionId && byId[r.sessionId]) || byName[sessionName]
      || sessions.find(s => s.name && s.name.startsWith(String(r.idx).padStart(2, '0') + '-'));
    let actual = 'n/a', verdict = '—';

    if (r.skipped) {
      verdict = '◻ SDK-only / record-only';
      actual = 'n/a';
    } else if (r.error) {
      verdict = `✗ connect error: ${r.error.slice(0, 30)}`;
      actual = 'error';
    } else if (r.expect === 'n/a') {
      actual = r.inBrowser.pass ? 'pass' : 'fail';
      verdict = r.inBrowser.pass
        ? `✅ ${r.inBrowser.detail || ''}`.slice(0, 50)
        : `❌ ${r.inBrowser.detail || ''}`.slice(0, 50);
    } else if (!rest) {
      verdict = '⚪ no REST session match';
      actual = 'unknown';
    } else {
      const url = rest[r.expect === 'present' ? (tests[r.idx - 1].artifact) : (tests[r.idx - 1].artifact)];
      // Use the artifact field defined on the test
      const artifactField = tests[r.idx - 1].artifact;
      const val = rest[artifactField];
      actual = val ? 'present' : 'absent';
      if (r.expect === 'present')
        verdict = val ? '✅ PASS' : '❌ FAIL (artifact missing)';
      else if (r.expect === 'absent')
        verdict = val ? '❌ FAIL (artifact unexpectedly present)' : '✅ PASS (N/A as expected)';
    }

    rows.push({ ...r, restSession: rest ? rest.hashed_id : null, actual, verdict });
    console.log(pad(r.cap, 32) + pad(r.group, 12) + pad(r.expect, 10) + pad(actual, 10) + verdict);
  }

  // ── Write JSON report ─────────────────────────────────────────────────────
  const report = {
    timestamp: new Date().toISOString(),
    build: BUILD_NAME,
    buildId: build ? build.automation_build.hashed_id : null,
    totalTests: tests.length,
    sessionsFound: sessions.length,
    rows,
    rawSessions: sessions.map(s => ({
      name: s.name,
      status: s.status,
      hashed_id: s.hashed_id,
      video_url: s.video_url || null,
      browser_console_logs_url: s.browser_console_logs_url || null,
      network_logs_url: s.network_logs_url || null,
      selenium_logs_url: s.selenium_logs_url || null,
      telemetry_logs_url: s.telemetry_logs_url || null,
      logs: s.logs || null,
      public_url: s.public_url || null,
    })),
  };
  fs.writeFileSync('capability-audit-report.json', JSON.stringify(report, null, 2));
  console.log('\n✅ Report → capability-audit-report.json');
})().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
