const WebSocket = require('ws');
const caps = {
  browser: 'chrome',
  browser_version: 'latest',
  os: 'Windows',
  os_version: '11',
  name: 'ws-raw',
  build: 'ws-raw',
  'browserstack.username': process.env.BROWSERSTACK_USERNAME,
  'browserstack.accessKey': process.env.BROWSERSTACK_ACCESS_KEY,
};
const url = `wss://cdp.browserstack.com/playwright?caps=${encodeURIComponent(JSON.stringify(caps))}`;
console.log('connecting…');
const ws = new WebSocket(url);
ws.on('open', () => { console.log('OPEN'); });
ws.on('message', (m) => { console.log('MSG:', m.toString().slice(0, 400)); });
ws.on('close', (c, r) => { console.log('CLOSE code=', c, 'reason=', r.toString().slice(0, 300)); process.exit(0); });
ws.on('error', (e) => { console.log('ERR', e.message); });
ws.on('unexpected-response', (req, res) => {
  console.log('UNEXPECTED', res.statusCode, res.headers);
  let body = '';
  res.on('data', (c) => body += c);
  res.on('end', () => { console.log('BODY:', body.slice(0, 500)); process.exit(0); });
});
setTimeout(() => { console.log('timeout'); process.exit(0); }, 20000);
