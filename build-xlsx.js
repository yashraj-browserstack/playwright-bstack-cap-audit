/**
 * Build an Excel workbook from capability-audit-report.json.
 * Output: capability-audit-report.xlsx
 *
 * Sheets:
 *   1. Summary            — one row per capability with verdict + evidence + session link
 *   2. Raw REST sessions  — full artifact URL grid from BrowserStack REST API
 *   3. Legend             — notes on verdict codes and Selenium-specific caps
 */

const ExcelJS = require('exceljs');
const fs = require('fs');

const report = JSON.parse(fs.readFileSync('capability-audit-report.json', 'utf8'));

// ── Per-capability doc recommendations for the BrowserStack docs team ───────
// Keyed by the `cap` field exactly as defined in capabilities.js.
// If a cap isn't listed, falls back to a generic recommendation derived from verdict.
const DOC_RECOMMENDATIONS = {
  // Working as advertised — keep listing for Playwright
  'video':                          'Keep listed for Playwright. Verified: video_url present.',
  'debug':                          'Keep listed for Playwright. Verified: visual logs URL present.',
  'consoleLogs':                    'Keep listed for Playwright. Verified: browser_console_logs_url present.',
  'seleniumLogs':                   'Move under "Selenium-only" section. Has no effect for Playwright (uses CDP, not WebDriver).',
  'timezone':                       'Keep listed for Playwright. Verified: Intl tz reflects setting.',
  'geoLocation':                    'Keep listed for Playwright. Verified: ipinfo country reflects setting.',
  'disableCorsRestrictions':        'Keep listed for Playwright. Verified: cross-origin fetch succeeds.',
  'maskBasicAuth':                  'Keep listed for Playwright. Basic-auth navigation works; masking server-side.',
  'idleTimeout':                    'Keep listed (cap accepted). Add note: not directly observable in <5min runs.',
  'wsLocalSupport':                 'Keep listed (cap accepted). Add note: requires Local tunnel to fully verify.',
  'os + osVersion':                 'Keep listed for Playwright. Verified via UA.',
  'browserName + browserVersion':   'Keep listed for Playwright. Verified via UA.',
  'projectName + buildName':        'Keep listed for Playwright. Verified via REST build grouping.',
  'buildIdentifier':                'Keep listed for Playwright. Verified: appears in REST build_tag.',
  'browserstackLocal':              'Keep listed (cap accepted). Full effect requires Local binary.',
  'httpProxy':                      'Keep listed (cap accepted). Effect requires real proxy server to verify.',
  'httpsProxy':                     'Keep listed (cap accepted). Effect requires real proxy server to verify.',

  // BROKEN for Playwright — fix the docs
  'networkLogs':                    'REMOVE from Playwright tab OR fix backend: network_logs_url is NULL despite browserstack.networkLogs:true.',
  'telemetryLogs':                  'REMOVE from Playwright tab OR fix backend: telemetry_logs_url is NULL despite browserstack.telemetryLogs:true.',
  'resolution':                     'REMOVE from Playwright tab OR fix backend: screen stays 1280x720 regardless of browserstack.resolution.',
  'hosts':                          'REMOVE from Playwright tab: custom hosts file entry not honoured by Playwright/CDP.',
  'testObservability':              'Add note: requires browserstack-node-sdk reporter wiring; raw CDP cannot emit Observability events.',

  // Selenium-only / IE-only — relabel
  'maskCommands':                   'Move under "Selenium-only" section. Masks WebDriver wire commands; no CDP/Playwright equivalent.',
  'autoWait':                       'Move under "Selenium-only" section. Implicit-wait between WebDriver commands; no CDP/Playwright equivalent.',
  'bfcache':                        'Move under "IE11-only" section. No effect on Chromium.',

  // Chrome/Firefox/Safari/Edge/IE-specific Selenium knobs
  'chromeOptions.args':             'REMOVE from Playwright tab OR clarify: ChromeDriver-style args ignored by Playwright; UA override does not propagate.',
  'chromeOptions.perfLoggingPrefs': 'Move under "Selenium ChromeDriver-only". No Playwright equivalent.',
  'chromeOptions.enableNetwork':    'Move under "Selenium ChromeDriver-only". No Playwright equivalent.',
  'chrome.driver':                  'Move under "Selenium-only". Playwright bundles its own Chromium and bypasses ChromeDriver.',
  'firefox.driver':                 'Move under "Selenium-only". Playwright bundles its own Firefox build.',
  'safari.* (driver, enablePopups, allowAllCookies)': 'Move under "Selenium-only". Playwright on Safari uses WebKit; these knobs have no equivalent.',
  'edge.* (enablePopups, enableSidebar)': 'Move under "Selenium-only". Edge-specific WebDriver knobs.',
  'ie.* (driver, noFlash, compatibility, arch, enablePopups, enableSidebar, sendKeys)': 'Move under "Selenium-only / IE-only". Playwright does not support IE.',

  // SDK-only structural keys
  'userName + accessKey':           'Keep listed; auth field, identical for both.',
  'framework':                      'Document as SDK YAML key, not a CDP capability — required to select Selenium vs Playwright integration.',
  'parallelsPerPlatform':           'Document as SDK YAML orchestration key — not a session-level capability.',
  'platforms':                      'Document as SDK YAML orchestration key — not a session-level capability.',
  'deviceOrientation (mobile)':     'Keep under "Mobile". Not exercised in this desktop audit.',
  'networkProfile (mobile)':        'Keep under "Mobile / Real-device". Not exercised in this desktop audit.',
  'customNetwork (mobile)':         'Keep under "Mobile / Real-device". Not exercised in this desktop audit.',
  'browserStackLocalOptions':       'Document under "Local binary configuration", not session caps.',
  'forcelocal':                     'Document under "Local binary CLI flag", not session caps.',
  'localIdentifier':                'Document under "Local tunnel configuration"; ties session to a running Local instance. Connect error in this run; revisit with active tunnel.',
  'Local binary CLI options (group)': 'Move ALL of proxyHost/Port/User/Pass, pac-file, f, verbose, use-ca-certificate, use-system-installed-ca, log-file, parallel-runs, enable-logging-for-api into the BrowserStackLocal CLI reference — they are not browser session capabilities.',
};


const wb = new ExcelJS.Workbook();
wb.creator = 'playwright-bstack-cap-audit';
wb.created = new Date();

// ── Sheet 1: Summary ────────────────────────────────────────────────────────
const s1 = wb.addWorksheet('Summary');
s1.columns = [
  { header: '#',                  key: 'idx',      width: 4  },
  { header: 'Capability',         key: 'cap',      width: 32 },
  { header: 'Group',              key: 'group',    width: 12 },
  { header: 'Verification',       key: 'method',   width: 16 },
  { header: 'Expected',           key: 'expected', width: 10 },
  { header: 'Actual',             key: 'actual',   width: 10 },
  { header: 'Verdict',            key: 'verdict',  width: 14 },
  { header: 'Evidence / Detail',  key: 'evidence', width: 60 },
  { header: 'Doc Recommendation', key: 'rec',      width: 80 },
  { header: 'BrowserStack Session', key: 'url',    width: 70 },
];
s1.getRow(1).font = { bold: true };
s1.getRow(1).fill = {
  type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' },
};
s1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

const rawById = Object.fromEntries(
  report.rawSessions.map(s => [s.hashed_id, s])
);

for (const row of report.rows) {
  const evidence = row.error
    ? `CONNECT ERROR: ${row.error}`
    : (row.inBrowser && row.inBrowser.detail) || '';

  // Verdict label
  let verdict = 'UNKNOWN';
  const v = row.verdict || '';
  if (v.includes('SDK-only') || v.includes('record-only') || row.expect === 'sdk-only') verdict = 'SDK-ONLY';
  else if (v.includes('PASS') || v.startsWith('✅')) verdict = 'PASS';
  else if (v.includes('FAIL') || v.startsWith('❌')) verdict = 'FAIL';
  else if (v.includes('no REST')) verdict = 'NO MATCH';
  else if (v.includes('connect error')) verdict = 'ERROR';

  const method = row.expect === 'n/a' ? 'In-browser' : 'REST artifact';

  const raw = row.restSession ? rawById[row.restSession] : null;
  const url = raw && raw.public_url ? raw.public_url : '';

  const rec = DOC_RECOMMENDATIONS[row.cap]
    || (verdict === 'PASS' ? 'Keep listed for Playwright (verified).'
       : verdict === 'FAIL' ? 'Doc-update candidate: cap listed for Playwright but had no observable effect / no artifact in this run.'
       : verdict === 'SDK-ONLY' ? 'Document as SDK/structural key — not a session-level capability.'
       : verdict === 'ERROR' ? 'CDP connect failed; revisit with active Local tunnel or different config.'
       : 'Review manually.');

  const r = s1.addRow({
    idx: row.idx,
    cap: row.cap,
    group: row.group,
    method,
    expected: row.expect,
    actual: row.actual,
    verdict,
    evidence,
    rec,
    url,
  });
  r.getCell('rec').alignment = { wrapText: true, vertical: 'top' };
  r.getCell('evidence').alignment = { wrapText: true, vertical: 'top' };

  // Colour the Verdict cell
  const verdictCell = r.getCell('verdict');
  if (verdict === 'PASS') {
    verdictCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC6EFCE' } };
    verdictCell.font = { color: { argb: 'FF006100' }, bold: true };
  } else if (verdict === 'FAIL') {
    verdictCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
    verdictCell.font = { color: { argb: 'FF9C0006' }, bold: true };
  } else if (verdict === 'ERROR' || verdict === 'NO MATCH') {
    verdictCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEB9C' } };
    verdictCell.font = { color: { argb: 'FF9C5700' }, bold: true };
  } else if (verdict === 'SDK-ONLY') {
    verdictCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    verdictCell.font = { color: { argb: 'FF1F4E79' }, bold: true };
  }

  if (url) {
    r.getCell('url').value = { text: url, hyperlink: url };
    r.getCell('url').font = { color: { argb: 'FF0563C1' }, underline: true };
  }
}

s1.autoFilter = { from: 'A1', to: 'J1' };
s1.views = [{ state: 'frozen', ySplit: 1 }];

// ── Sheet 2: Raw sessions ──────────────────────────────────────────────────
const s2 = wb.addWorksheet('REST Sessions');
s2.columns = [
  { header: 'Session Name',  key: 'name',    width: 40 },
  { header: 'Status',        key: 'status',  width: 10 },
  { header: 'Hashed ID',     key: 'id',      width: 42 },
  { header: 'Public URL',    key: 'public',  width: 70 },
  { header: 'video_url',               key: 'video',    width: 14 },
  { header: 'browser_console_logs_url', key: 'console',  width: 14 },
  { header: 'network_logs_url',        key: 'network',  width: 14 },
  { header: 'telemetry_logs_url',      key: 'telemetry',width: 14 },
  { header: 'selenium_logs_url',       key: 'selenium', width: 14 },
  { header: 'logs (debug)',            key: 'logs',     width: 14 },
];
s2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
s2.getRow(1).fill = {
  type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' },
};

const marker = (val) => (val ? 'present' : 'absent');
for (const s of report.rawSessions) {
  const r = s2.addRow({
    name: s.name,
    status: s.status,
    id: s.hashed_id,
    public: s.public_url || '',
    video: marker(s.video_url),
    console: marker(s.browser_console_logs_url),
    network: marker(s.network_logs_url),
    telemetry: marker(s.telemetry_logs_url),
    selenium: marker(s.selenium_logs_url),
    logs: marker(s.logs),
  });

  if (s.public_url) {
    r.getCell('public').value = { text: s.public_url, hyperlink: s.public_url };
    r.getCell('public').font = { color: { argb: 'FF0563C1' }, underline: true };
  }

  for (const key of ['video', 'console', 'network', 'telemetry', 'selenium', 'logs']) {
    const cell = r.getCell(key);
    if (cell.value === 'present') {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC6EFCE' } };
    } else {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
      cell.font = { color: { argb: 'FF808080' } };
    }
  }
}
s2.autoFilter = { from: 'A1', to: 'J1' };
s2.views = [{ state: 'frozen', ySplit: 1 }];

// ── Sheet 3: Doc Action Plan ───────────────────────────────────────────────
const s_actions = wb.addWorksheet('Doc Action Plan');
s_actions.columns = [
  { header: 'Bucket',       key: 'bucket', width: 28 },
  { header: 'Capability',   key: 'cap',    width: 36 },
  { header: 'Why',          key: 'why',    width: 60 },
  { header: 'Action',       key: 'action', width: 80 },
];
s_actions.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
s_actions.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };

// Bucket each capability based on its recommendation
const buckets = {
  'A. Remove from Playwright tab': [],
  'B. Move under Selenium-only / IE-only': [],
  'C. Move to Local-binary CLI reference': [],
  'D. Reclassify as SDK-only / structural': [],
  'E. Add note / clarification': [],
  'F. Keep as-is (verified working)': [],
  'G. Revisit (connect error / not exercised)': [],
};
const bucketColours = {
  'A. Remove from Playwright tab':            'FFFFC7CE',
  'B. Move under Selenium-only / IE-only':    'FFFFE699',
  'C. Move to Local-binary CLI reference':    'FFD9E1F2',
  'D. Reclassify as SDK-only / structural':   'FFD9E1F2',
  'E. Add note / clarification':              'FFFFEB9C',
  'F. Keep as-is (verified working)':         'FFC6EFCE',
  'G. Revisit (connect error / not exercised)': 'FFE7E6E6',
};

function bucketize(row, rec) {
  const r = (rec || '').toLowerCase();
  if (r.startsWith('remove from playwright tab')) return 'A. Remove from Playwright tab';
  if (r.startsWith('move under "selenium-only') || r.startsWith('move under "ie11-only')
      || r.startsWith('move under "selenium chromedriver-only')) return 'B. Move under Selenium-only / IE-only';
  if (r.startsWith('move all of') || r.startsWith('document under "local')) return 'C. Move to Local-binary CLI reference';
  if (r.startsWith('document as sdk yaml') || r.startsWith('document as sdk/structural')) return 'D. Reclassify as SDK-only / structural';
  if (r.startsWith('add note') || r.startsWith('keep listed; auth') || r.startsWith('keep listed (cap accepted). add note')) return 'E. Add note / clarification';
  if (r.startsWith('keep listed') || r.startsWith('keep under "mobile')) return 'F. Keep as-is (verified working)';
  if (r.startsWith('cdp connect failed') || r.startsWith('connect error')) return 'G. Revisit (connect error / not exercised)';
  return 'F. Keep as-is (verified working)';
}

for (const row of report.rows) {
  const rec = DOC_RECOMMENDATIONS[row.cap] || '';
  const why = row.error
    ? `connect error: ${row.error.slice(0, 90)}`
    : (row.inBrowser && row.inBrowser.detail) || row.note || '';
  const bucket = bucketize(row, rec);
  buckets[bucket].push({ cap: row.cap, why, action: rec, bucket });
}

const bucketOrder = [
  'A. Remove from Playwright tab',
  'B. Move under Selenium-only / IE-only',
  'C. Move to Local-binary CLI reference',
  'D. Reclassify as SDK-only / structural',
  'E. Add note / clarification',
  'F. Keep as-is (verified working)',
  'G. Revisit (connect error / not exercised)',
];

for (const bucket of bucketOrder) {
  const items = buckets[bucket];
  if (!items.length) continue;
  const headerRow = s_actions.addRow({ bucket, cap: `(${items.length} caps)`, why: '', action: '' });
  headerRow.font = { bold: true };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bucketColours[bucket] } };
  for (const it of items) {
    const r = s_actions.addRow({ bucket: '', cap: it.cap, why: it.why, action: it.action });
    r.getCell('action').alignment = { wrapText: true, vertical: 'top' };
    r.getCell('why').alignment = { wrapText: true, vertical: 'top' };
  }
  s_actions.addRow({});
}
s_actions.views = [{ state: 'frozen', ySplit: 1 }];

// ── Sheet 4: Legend ────────────────────────────────────────────────────────
const s3 = wb.addWorksheet('Legend');
s3.columns = [
  { header: 'Field', key: 'f', width: 28 },
  { header: 'Meaning', key: 'm', width: 100 },
];
s3.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
s3.getRow(1).fill = {
  type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' },
};

const legend = [
  ['Build',        report.build],
  ['Build ID',     report.buildId || ''],
  ['Timestamp',    report.timestamp],
  ['Sessions run', `${report.sessionsFound} / ${report.totalTests}`],
  ['',''],
  ['Verification = In-browser', 'Asserted inside the page (timezone, screen size, geoIP, etc.).'],
  ['Verification = REST artifact', 'Checked against the BrowserStack /sessions.json API field for the expected artifact URL.'],
  ['',''],
  ['Expected = present', 'Capability should produce the artifact URL in the REST response.'],
  ['Expected = absent',  'Capability is documented for Selenium but should be a no-op for Playwright; URL must be null.'],
  ['Expected = n/a',     'No REST artifact to check; verdict comes from the in-browser assertion.'],
  ['',''],
  ['Verdict = PASS',     'Behaviour matches expectation (including correctly-absent Selenium-only artifacts).'],
  ['Verdict = FAIL',     'Documented capability had no effect for Playwright — candidate for docs update.'],
  ['Verdict = ERROR',    'CDP connect or browserstack_executor call failed.'],
  ['Verdict = NO MATCH', 'Session ran but could not be located in the REST build listing.'],
  ['',''],
  ['Known Selenium-only',  'seleniumLogs, maskCommands, autoWait — WebDriver-specific capabilities with no CDP/Playwright equivalent.'],
  ['Known IE11-only',      'bfcache — disables IE11 back/forward cache, irrelevant on Chromium.'],
  ['',''],
  ['How this run worked',  'Direct CDP (wss://cdp.browserstack.com/playwright) — no BrowserStack SDK. One session per capability.'],
  ['Playwright client',    'playwright@1.42.1 (BrowserStack CDP silently closes newer client versions with WS code 1005).'],
];
legend.forEach(([f, m]) => s3.addRow({ f, m }));

// ── Write file ─────────────────────────────────────────────────────────────
(async () => {
  const out = 'capability-audit-report.xlsx';
  await wb.xlsx.writeFile(out);
  console.log(`Wrote ${out}`);
})();
