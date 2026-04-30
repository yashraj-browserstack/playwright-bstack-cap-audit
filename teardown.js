/**
 * Global teardown — runs after all Playwright tests complete.
 * Calls the BrowserStack REST API to verify which artifact URLs were actually
 * generated for the build, then prints a verdict table for each capability.
 *
 * Writes: capability-audit-report.json
 */

const https = require('https');
const fs = require('fs');

const USERNAME = process.env.BROWSERSTACK_USERNAME;
const ACCESS_KEY = process.env.BROWSERSTACK_ACCESS_KEY;
const BUILD_NAME = process.env.BUILD_NAME || 'playwright-cap-audit';

// ── Artifact checks ───────────────────────────────────────────────────────────
// field:    key in the BrowserStack session API response
// expected: 'present' if the capability should create an artifact,
//           'absent'  if it's Selenium-specific and should NOT exist for Playwright
const ARTIFACT_CHECKS = [
  { cap: 'video',              field: 'video_url',                 expected: 'present' },
  { cap: 'consoleLogs',        field: 'browser_console_logs_url',  expected: 'present' },
  { cap: 'networkLogs',        field: 'network_logs_url',          expected: 'present' },
  { cap: 'debug',              field: 'logs',                      expected: 'present' },
  { cap: 'seleniumLogs ⚠️',    field: 'selenium_logs_url',         expected: 'absent'  },
  { cap: 'telemetryLogs',      field: 'telemetry_logs_url',        expected: 'present' },
];

// ── Helper ────────────────────────────────────────────────────────────────────

function bstackGet(path) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      {
        hostname: 'api.browserstack.com',
        path:     `/automate${path}`,
        auth:     `${USERNAME}:${ACCESS_KEY}`,
        headers:  { Accept: 'application/json' },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch {
            reject(new Error(`Non-JSON response (HTTP ${res.statusCode}): ${raw.slice(0, 300)}`));
          }
        });
      }
    );
    req.on('error', reject);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function pad(str, n) {
  return String(str).padEnd(n);
}

// ── Main ──────────────────────────────────────────────────────────────────────

module.exports = async function globalTeardown() {
  if (!USERNAME || !ACCESS_KEY) {
    console.warn('\n[teardown] BROWSERSTACK_USERNAME / BROWSERSTACK_ACCESS_KEY not set — skipping REST API verification.\n');
    return;
  }

  console.log('\n╔══════════════════════════════════════════════════════════════════╗');
  console.log('║        BrowserStack REST API — Capability Artifact Audit         ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log(`\nBuild: "${BUILD_NAME}"`);

  // BrowserStack takes a few seconds to finalise session metadata
  console.log('\nWaiting 12s for BrowserStack to finalise session records...');
  await sleep(12000);

  // ── 1. Find build ──────────────────────────────────────────────────────────
  let builds;
  try {
    builds = await bstackGet('/builds.json?limit=10');
  } catch (e) {
    console.error('[teardown] Could not fetch builds:', e.message);
    return;
  }

  // Take the most recent build that matches the name
  const build = builds.find((b) => b.automation_build.name === BUILD_NAME);
  if (!build) {
    console.warn(`[teardown] Build "${BUILD_NAME}" not found in last 10 builds.`);
    console.warn('Builds found:', builds.map((b) => b.automation_build.name).join(', '));
    return;
  }

  const buildId   = build.automation_build.hashed_id;
  const buildStat = build.automation_build.status;
  console.log(`Found build — id: ${buildId}, status: ${buildStat}\n`);

  // ── 2. Fetch sessions ──────────────────────────────────────────────────────
  let sessionsRaw;
  try {
    sessionsRaw = await bstackGet(`/builds/${buildId}/sessions.json?limit=50`);
  } catch (e) {
    console.error('[teardown] Could not fetch sessions:', e.message);
    return;
  }

  const sessions = sessionsRaw.map((s) => s.automation_session);
  console.log(`Sessions in build: ${sessions.length}`);

  if (sessions.length === 0) {
    console.warn('[teardown] No sessions found — nothing to verify.');
    return;
  }

  // Use the FIRST session as the representative for artifact checks
  // (all sessions in this build share the same browserstack.yml capability config)
  const rep = sessions[0];

  // ── 3. Dump every artifact/log field from the raw session object ───────────
  const ALL_LOG_FIELDS = [
    'video_url',
    'browser_console_logs_url',
    'network_logs_url',
    'logs',
    'selenium_logs_url',
    'telemetry_logs_url',
    'appium_logs_url',
    'screenshot_url',
    'public_url',
  ];

  console.log('\n── All log/artifact fields in representative session ──────────────');
  for (const field of ALL_LOG_FIELDS) {
    const val    = rep[field];
    const exists = field in rep;
    const status = !exists ? '⚪ field not returned by API'
                 : val     ? '✅ present'
                 :           '❌ null/empty';
    console.log(`  ${pad(field, 34)} ${status}`);
    if (val) console.log(`     → ${val}`);
  }

  // ── 4. Verdict table for each audited capability ───────────────────────────
  console.log('\n── Capability Artifact Verdict ────────────────────────────────────');
  console.log(`  ${'Capability'.padEnd(24)}${'API Field'.padEnd(34)}${'Expected'.padEnd(10)}${'Actual'.padEnd(10)}Verdict`);
  console.log('  ' + '─'.repeat(90));

  const verdicts = {};
  for (const { cap, field, expected } of ARTIFACT_CHECKS) {
    const val    = rep[field];
    const exists = field in rep;
    const actual = val ? 'present' : 'absent';

    let verdict;
    if (!exists) {
      verdict = '⚪ field absent from API response';
    } else if (actual === expected) {
      verdict = expected === 'absent' ? '✅ PASS (N/A as expected)' : '✅ PASS';
    } else {
      verdict = '❌ FAIL';
    }

    console.log(`  ${pad(cap, 24)}${pad(field, 34)}${pad(expected, 10)}${pad(actual, 10)}${verdict}`);
    verdicts[cap] = { field, expected, actual, verdict, url: val || null };
  }

  // ── 5. Platform metadata ───────────────────────────────────────────────────
  console.log('\n── Session platform metadata ──────────────────────────────────────');
  const meta = {
    os:              rep.os,
    os_version:      rep.os_version,
    browser:         rep.browser,
    browser_version: rep.browser_version,
    device:          rep.device || 'null (desktop run)',
    project_name:    rep.project_name,
    build_name:      build.automation_build.name,
  };
  for (const [k, v] of Object.entries(meta)) {
    console.log(`  ${pad(k, 20)} ${v}`);
  }

  // ── 6. Summary of known Selenium-specific / OS-specific capabilities ───────
  console.log('\n── Expected no-ops in Playwright (Selenium / IE11-specific) ───────');
  [
    ['seleniumLogs',        'Captures Selenium WebDriver protocol logs — Playwright uses CDP'],
    ['maskCommands',        'Masks Selenium WebDriver wire-protocol command payloads'],
    ['autoWait',            'Adds fixed delay between Selenium WebDriver commands'],
    ['bfcache',             'Disables IE 11 backward/forward cache — irrelevant on Chrome'],
  ].forEach(([cap, reason]) =>
    console.log(`  ⚠️  ${pad(cap, 18)} ${reason}`)
  );

  // ── 7. Per-session summary (test name + status) ────────────────────────────
  console.log('\n── Per-test session summary ───────────────────────────────────────');
  console.log(`  ${'Test name'.padEnd(52)} ${'Status'.padEnd(8)} ${'Browser'.padEnd(18)} Device`);
  console.log('  ' + '─'.repeat(90));
  for (const s of sessions) {
    const browser = `${s.browser} ${s.browser_version}`.slice(0, 16);
    const device  = s.device || '-';
    console.log(`  ${pad(s.name, 52)} ${pad(s.status, 8)} ${pad(browser, 18)} ${device}`);
  }

  // ── 8. Write JSON report ───────────────────────────────────────────────────
  const report = {
    timestamp:          new Date().toISOString(),
    build:              BUILD_NAME,
    buildId,
    representativeSession: rep.hashed_id,
    artifactVerdicts:   verdicts,
    rawLogFields:       Object.fromEntries(ALL_LOG_FIELDS.map((f) => [f, rep[f] ?? null])),
    platform:           meta,
    allSessions:        sessions.map((s) => ({
      name:     s.name,
      status:   s.status,
      browser:  `${s.browser} ${s.browser_version}`,
      os:       `${s.os} ${s.os_version}`,
      device:   s.device || null,
      video:    s.video_url || null,
    })),
  };

  fs.writeFileSync('capability-audit-report.json', JSON.stringify(report, null, 2));
  console.log('\n✅ Full report written to capability-audit-report.json\n');
};
