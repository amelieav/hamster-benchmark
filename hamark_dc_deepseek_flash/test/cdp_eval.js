// Evaluate an expression inside the page (after load) using headless Chrome.
// Usage: node test/cdp_eval.js "<query>" "<expression>"
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const root = path.join(__dirname, '..');
const query = process.argv[2] || '';
const expr = process.argv[3] || '1';
const profile = path.join(__dirname, '.chrome-profile');
fs.mkdirSync(profile, { recursive: true });
const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/') + (query ? '?' + query : '');
const port = 9334;
const chrome = spawn(CHROME, ['--headless=new', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  '--disable-gpu-sandbox', '--no-sandbox', '--window-size=640,400',
  '--user-data-dir=' + profile, '--remote-debugging-port=' + port, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch (e) { }
    await sleep(250);
  }
  throw new Error('no target');
}

(async () => {
  try {
    const ws = new WebSocket(await getTarget());
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map(); const logs = [];
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id); pending.delete(m.id);
        if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result);
      } else if (m.method === 'Runtime.consoleAPICalled') {
        logs.push('[' + m.params.type + '] ' + m.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        logs.push('[exc] ' + (m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    await sleep(6000);
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    console.log('result:', JSON.stringify(r.result && r.result.value !== undefined ? r.result.value : r, null, 1));
    for (const l of logs) console.log('log: ' + l);
    ws.close();
  } catch (e) { console.log('err', e.message); }
  finally { try { chrome.kill(); } catch (e) { } await sleep(300); process.exit(0); }
})();
