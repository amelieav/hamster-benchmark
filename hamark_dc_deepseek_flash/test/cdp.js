// Headless Chrome harness (CDP over WebSocket) for smoke-testing the page.
// Usage: node test/cdp.js "<query string>" <out.png> [width] [height]
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const root = path.join(__dirname, '..');
const query = process.argv[2] || '';
const outPng = process.argv[3] || path.join(__dirname, 'shot.png');
const W = parseInt(process.argv[4] || '960', 10);
const H = parseInt(process.argv[5] || '600', 10);
const profile = path.join(__dirname, '.chrome-profile');
fs.mkdirSync(profile, { recursive: true });

const url = 'file:///' + path.join(root, 'index.html').replace(/\\/g, '/') + (query ? '?' + query : '');
const port = 9333;
const args = [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--use-gl=angle',
  '--disable-gpu-sandbox',
  '--no-sandbox',
  '--hide-scrollbars',
  '--mute-audio',
  '--window-size=' + W + ',' + H,
  '--user-data-dir=' + profile,
  '--remote-debugging-port=' + port,
  'about:blank'
];
const chrome = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let stderr = '';
chrome.stderr.on('data', d => { stderr += d.toString(); });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch (e) { /* retry */ }
    await sleep(250);
  }
  throw new Error('no devtools target');
}

(async () => {
  let code = 0;
  try {
    const wsUrl = await getTarget();
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    const logs = [];
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push('[' + msg.params.type + '] ' + msg.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        logs.push('[exception] ' + (msg.params.exceptionDetails.exception ?
          (msg.params.exceptionDetails.exception.description || msg.params.exceptionDetails.text) : msg.params.exceptionDetails.text));
      } else if (msg.method === 'Log.entryAdded') {
        logs.push('[log:' + msg.params.entry.level + '] ' + msg.params.entry.text);
      }
    };
    const send = (method, params) => new Promise((res, rej) => {
      const myId = ++id;
      pending.set(myId, { res, rej });
      ws.send(JSON.stringify({ id: myId, method, params: params || {} }));
    });

    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });

    // wait for the app to finish its frames
    let state = null;
    for (let i = 0; i < 240; i++) {
      await sleep(500);
      const r = await send('Runtime.evaluate', {
        expression: `JSON.stringify({done: document.body.dataset.done||'', err: document.body.dataset.err||'', verts: document.body.dataset.verts||'', loading: document.getElementById('loading') ? document.getElementById('loading').style.display : 'n/a'})`,
        returnByValue: true
      });
      try { state = JSON.parse(r.result.value); } catch (e) { state = null; }
      if (state && (state.done === '1' || state.err)) break;
    }
    await sleep(400);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPng, Buffer.from(shot.data, 'base64'));

    // dump canvas pixel stats
    const stats = await send('Runtime.evaluate', {
      expression: `(function(){
        var c = document.getElementById('gl');
        if (!c) return 'no canvas';
        return JSON.stringify({w: c.width, h: c.height});
      })()`,
      returnByValue: true
    });
    console.log('state:', JSON.stringify(state));
    console.log('canvas:', stats.result.value);
    console.log('logs:');
    for (const l of logs) console.log('  ' + l);
    console.log('screenshot:', outPng);
    if (!state || state.err) code = 1;
    ws.close();
  } catch (e) {
    console.log('harness error:', e.message);
    console.log('chrome stderr tail:', stderr.slice(-1200));
    code = 1;
  } finally {
    try { chrome.kill(); } catch (e) { }
    await sleep(300);
    process.exit(code);
  }
})();
