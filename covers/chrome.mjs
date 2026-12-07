// Runs a page's work in headless Chrome over its DevTools socket and returns what the page's `window.done` promise
// resolves to. The page is written beside `out` and removed afterwards.
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const b64 = (p) => readFileSync(p).toString('base64');

export async function run(page, out) {
  const html = out.replace(/\.png$/, '.html'), profile = mkdtempSync(join(tmpdir(), 'cover-'));
  writeFileSync(html, page);
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  try {
    let port;
    for (let n = 0; n < 100 && !port; n++) { await sleep(100); try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
    if (!port) throw new Error('Chrome did not start');
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    const waiting = new Map(), events = []; let id = 0;
    ws.onmessage = (e) => { const msg = JSON.parse(e.data); if (msg.id) waiting.get(msg.id)?.(msg); else events.push(msg.method); };
    const send = (method, params = {}) => new Promise((ok) => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    await send('Page.enable'); await send('Page.navigate', { url: 'file://' + html });
    for (let n = 0; n < 300 && !events.includes('Page.loadEventFired'); n++) await sleep(100);
    const got = await send('Runtime.evaluate', { expression: 'window.done', awaitPromise: true, returnByValue: true });
    if (got.result?.exceptionDetails || !got.result?.result?.value) throw new Error('the page failed: ' + JSON.stringify(got.result?.exceptionDetails?.exception?.description ?? got).slice(0, 800));
    const { info, png } = got.result.result.value;
    writeFileSync(out, Buffer.from(png, 'base64'));
    ws.close();
    return info;
  } finally { const gone = new Promise((ok) => chrome.once('exit', ok)); chrome.kill(); await gone; rmSync(html, { force: true }); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}
