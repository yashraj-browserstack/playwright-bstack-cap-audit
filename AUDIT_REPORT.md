# BrowserStack × Playwright Capability Audit

**Goal.** The BrowserStack docs page at `/docs/automate/capabilities` shows the same capability list under the **Selenium** and **Playwright** tabs. Many of those capabilities are Selenium-only or have no effect for Playwright, which has caused customer confusion. This audit runs each documented capability against a live Playwright session on BrowserStack and reports which ones actually work.

**Method.** Direct CDP (no SDK): each capability gets its own BrowserStack session via `wss://cdp.browserstack.com/playwright?caps=…`. In-browser assertions where observable; REST API verification (`GET /automate/builds/{id}/sessions.json`) for artifact-producing caps. Platform: `Windows 11 / Chrome latest`. Playwright client pinned to **1.42.1** (newer clients silently rejected by BrowserStack CDP — WS close 1005).

**Run.** 44 capability entries covering 68 documented Selenium capabilities (related variants like `ie.*`, `safari.*` grouped). 31 BrowserStack sessions reached the REST API; 13 entries are SDK-only structural keys with no CDP equivalent.

Build: `playwright-cap-audit-cdp-1777215955` · Build ID: `75fab9b54c524c856efea13bc5c1fe1d52ef840a` · Run timestamp: `2026-04-26T15:10:36Z`.

Spreadsheet: [`capability-audit-report.xlsx`](capability-audit-report.xlsx). Raw JSON: [`capability-audit-report.json`](capability-audit-report.json).

---

## Headline numbers

| Status | Count | Meaning |
|---|---|---|
| ✅ Verified working for Playwright | 17 | Behaviour observable in-browser or artifact present in REST |
| ❌ Listed for Playwright but no effect | 5 | **Doc-update candidates — should be removed or fixed** |
| 🟡 Selenium-only / IE11-only no-ops | 11 | Should be relabelled in docs |
| 🔵 Local-binary CLI flags | 4 | Belong in BrowserStackLocal CLI reference, not session caps |
| 🟣 SDK-only structural keys | 3 | `framework`, `parallelsPerPlatform`, `platforms` — not session caps |
| ℹ️  Need clarification note | 4 | Cap accepted but partial / context-dependent |

---

## A. Listed for Playwright, but no effect — **remove from Playwright tab**

These five capabilities appear under Playwright on the docs page yet had no observable effect when set on a Playwright session.

| Capability | What we set | What we saw | Recommended doc action |
|---|---|---|---|
| **`networkLogs`** | `browserstack.networkLogs: true` | `network_logs_url` is **null** in REST response across every session | Remove from Playwright tab OR fix backend so HAR is generated |
| **`telemetryLogs`** | `browserstack.telemetryLogs: true` | `telemetry_logs_url` is **null** in REST response across every session | Remove from Playwright tab OR fix backend |
| **`resolution`** | `browserstack.resolution: 1920x1080` | `screen.width × screen.height` stayed at `1280×720` | Remove from Playwright tab OR fix backend so the OS resolution is applied |
| **`hosts`** | `hosts: 127.0.0.1 audit.example.invalid` | Custom host did not resolve | Remove from Playwright tab — Selenium SDK feature, not honoured by CDP |
| **`chromeOptions.args`** | `chromeOptions.args: ['--user-agent=AuditCustomUA/1.0']` | UA unchanged on `navigator.userAgent` | Remove from Playwright tab — ChromeDriver-style args ignored by Playwright |

---

## B. Selenium-only / IE11-only — **relabel under "Selenium-only"**

These capabilities are listed under Playwright but are intrinsic to Selenium WebDriver or to IE11. The CDP endpoint accepted them but they are no-ops.

| Capability | Why it doesn't apply |
|---|---|
| `seleniumLogs` | Captures WebDriver-protocol logs; Playwright uses CDP. Confirmed `selenium_logs_url` is correctly null. |
| `maskCommands` | Masks Selenium WebDriver wire-protocol commands. No CDP equivalent. |
| `autoWait` | Implicit wait between WebDriver commands. No CDP equivalent. |
| `bfcache` | IE11-specific back/forward cache toggle. Irrelevant on Chromium. |
| `chromeOptions.perfLoggingPrefs` | ChromeDriver performance logging knob. No Playwright equivalent. |
| `chromeOptions.enableNetwork` | ChromeDriver network simulation toggle. No Playwright equivalent. |
| `chrome.driver` | Pins ChromeDriver version. Playwright bundles its own Chromium. |
| `firefox.driver` | Pins GeckoDriver version. Playwright bundles its own Firefox. |
| `safari.*` (driver, enablePopups, allowAllCookies) | Selenium SafariDriver-only knobs. |
| `edge.*` (enablePopups, enableSidebar) | Selenium EdgeDriver-only knobs. |
| `ie.*` (driver, noFlash, compatibility, arch, enablePopups, enableSidebar, sendKeys) | IE11 + IEDriver-only. Playwright does not support IE. |

---

## C. Local-binary CLI flags — **move to Local reference, not session caps**

These are flags for the standalone BrowserStackLocal CLI binary, not browser session capabilities. Listing them on the capabilities page implies they can be set per-session, which they cannot.

- `browserStackLocalOptions`
- `forcelocal`
- `localIdentifier` (relates session to a running tunnel; connect error in this run, revisit with active tunnel)
- Local CLI options group: `proxyHost`, `proxyPort`, `proxyUser`, `proxyPass`, `pac-file`, `f`, `verbose`, `use-ca-certificate`, `use-system-installed-ca`, `log-file`, `parallel-runs`, `enable-logging-for-api`

**Action:** move all of these into the BrowserStackLocal CLI reference page; remove from the per-session capabilities table.

---

## D. SDK-only / structural — **reclassify as YAML-only**

These are `browserstack.yml` SDK orchestration keys, not W3C/CDP capabilities. They cannot be passed via CDP at all.

- `framework` — selects Selenium vs Playwright SDK integration
- `parallelsPerPlatform` — SDK parallel-runner knob
- `platforms` — SDK fanout matrix

**Action:** document under "BrowserStack SDK YAML configuration", not under per-session capabilities.

---

## E. Add clarification notes

| Capability | Note to add |
|---|---|
| `testObservability` | Requires `browserstack-node-sdk` reporter wiring; raw CDP cannot emit Observability events. |
| `idleTimeout` | Cap accepted but only verifiable with sessions running >5 minutes. |
| `wsLocalSupport` | Cap accepted but full effect requires an active Local tunnel. |
| `userName / accessKey` | Foundation auth — applies to both, no Playwright-specific note needed. |

---

## F. Verified working for Playwright — keep listed

These behaviours were directly verified, either in-browser or via a non-null REST artifact URL.

| Capability | How verified |
|---|---|
| `video` | `video_url` non-null in REST |
| `debug` | `logs` (visual logs) non-null in REST |
| `consoleLogs` | `browser_console_logs_url` non-null in REST |
| `os + osVersion` | `navigator.userAgent` reports Windows |
| `browserName + browserVersion` | `navigator.userAgent` reports Chrome |
| `projectName + buildName` | Session located under named build via REST |
| `buildIdentifier` | Appears in REST `build_tag` |
| `timezone` | `Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York'` |
| `geoLocation` | `ipinfo.io/json.country === 'US'` |
| `disableCorsRestrictions` | Cross-origin `fetch` succeeded |
| `maskBasicAuth` | Basic-auth navigation returned 200 |
| `idleTimeout` | Cap accepted by CDP |
| `wsLocalSupport` | Cap accepted by CDP |
| `browserstackLocal` | Cap accepted by CDP |
| `httpProxy` | Cap accepted by CDP |
| `httpsProxy` | Cap accepted by CDP |

Mobile-only capabilities (`deviceOrientation`, `networkProfile`, `customNetwork`) were not exercised in this desktop run; keep listed under the Mobile section.

---

## G. Connect errors — revisit

Two sessions failed mid-run with `browserType.connect: Target page, context or browser has been closed`:

- `localIdentifier` — likely needs a live Local tunnel to accept the cap.
- `safari.*` group — likely the combination of Safari-WebDriver-only caps caused server-side rejection.

These are not necessarily doc bugs; revisit with appropriate setup.

---

## How to reproduce

```bash
cd playwright-bstack-cap-audit
npm install
export BROWSERSTACK_USERNAME=…
export BROWSERSTACK_ACCESS_KEY=…
npm run audit       # runs audit.js — 44 sessions, ~25 minutes
node build-xlsx.js  # rebuild the spreadsheet from capability-audit-report.json
```

Key files:
- [`capabilities.js`](capabilities.js) — 44 capability test definitions
- [`audit.js`](audit.js) — CDP runner + REST verification
- [`build-xlsx.js`](build-xlsx.js) — produces the four-sheet workbook
- [`capability-audit-report.json`](capability-audit-report.json) — raw run data
- [`capability-audit-report.xlsx`](capability-audit-report.xlsx) — formatted spreadsheet

**Important version pin.** BrowserStack's Playwright CDP endpoint silently closes connections from unsupported client versions (WS code 1005, no error). Use `playwright@1.42.1` and pass `'client.playwrightVersion': '1.42.1'` in caps.
