// Takes SKYFALL's four screenshots from its own code: serves game/ on a
// loopback port, opens each staged scene in the cached headless Chromium,
// waits for window.__shotReady, and writes 1280×720 JPEGs under screenshots/.
//
//   node take-shots.mjs
//
// Node 22+, no dependencies: the DevTools protocol runs over the built-in
// WebSocket. Set CHROME_PATH to use a different Chromium build.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const GAME = resolve(join(here, 'game'));
const OUT = resolve(join(here, 'screenshots'));
const WIDTH = 1280;
const HEIGHT = 720;
const MAX_BYTES = 256 * 1024;

const CHROME = process.env.CHROME_PATH || join(
  homedir(),
  '.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell',
);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const SHOTS = [
  { file: '01-cover.jpg', shot: 'cover' },
  { file: '02-title.jpg', shot: 'title' },
  { file: '03-flip.jpg', shot: 'flip' },
  { file: '04-beacon.jpg', shot: 'beacon' },
];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function startServer() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400).end('bad request');
      return;
    }
    if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(join(GAME, pathname));
    if (file !== GAME && !file.startsWith(GAME + '/')) {
      response.writeHead(403).end('forbidden');
      return;
    }
    try {
      if (!statSync(file).isFile()) throw new Error('not a file');
      const body = readFileSync(file);
      response.writeHead(200, {
        'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'content-length': body.length,
        'cache-control': 'no-store',
      });
      response.end(body);
    } catch {
      response.writeHead(404).end('not found');
    }
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => done({ server, port: server.address().port }));
  });
}

async function launchChrome(profile) {
  const args = [
    '--no-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${WIDTH},${HEIGHT}`,
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
  const child = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  // The WebSocket endpoint is printed to stderr as "DevTools listening on ws://...".
  for (let i = 0; i < 200; i++) {
    const match = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
    if (match) return { child, browserWs: match[1] };
    if (child.exitCode !== null) break;
    await sleep(50);
  }
  child.kill('SIGKILL');
  throw new Error(`Chromium did not expose a DevTools endpoint.\n${stderr.slice(-4000)}`);
}

function connect(url) {
  return new Promise((done, fail) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let next = 0;
    const errors = [];
    ws.addEventListener('open', () => {
      done({
        errors,
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = ++next;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          try { ws.close(); } catch { /* already closed */ }
        },
      });
    });
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const { res, rej } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) rej(new Error(`${message.error.message} (${message.error.code})`));
        else res(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const detail = message.params.exceptionDetails;
        errors.push(`exception: ${detail.text} ${detail.exception?.description ?? ''}`.trim());
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(`console.error: ${message.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
      } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        errors.push(`log: ${message.params.entry.text}`);
      }
    });
    ws.addEventListener('error', () => fail(new Error(`could not connect to ${url}`)));
  });
}

/** The page the browser opened at about:blank; its per-target WebSocket is only in /json/list. */
async function pageSocket(browserWs) {
  const match = /ws:\/\/127\.0\.0\.1:(\d+)\//.exec(browserWs);
  if (!match) throw new Error(`unexpected DevTools URL ${browserWs}`);
  const endpoint = `http://127.0.0.1:${match[1]}/json/list`;
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(endpoint)).json();
      const page = list.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* browser still starting */ }
    await sleep(50);
  }
  throw new Error('no page target appeared in /json/list');
}

async function main() {
  if (!statSync(CHROME, { throwIfNoEntry: false })) {
    throw new Error(`Chromium not found at ${CHROME}; set CHROME_PATH.`);
  }
  mkdirSync(OUT, { recursive: true });
  const { server, port } = await startServer();
  const profile = mkdtempSync(join(tmpdir(), 'skyfall-shots-'));
  let chrome = null;
  let page = null;

  try {
    const launched = await launchChrome(profile);
    chrome = launched.child;
    page = await connect(await pageSocket(launched.browserWs));

    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false,
    });

    for (const entry of SHOTS) {
      const url = `http://127.0.0.1:${port}/index.html?shot=${entry.shot}&seed=7`;
      await page.send('Page.navigate', { url });
      let ready = false;
      for (let i = 0; i < 300; i++) {
        const result = await page.send('Runtime.evaluate', {
          expression: 'window.__shotReady === true',
          returnByValue: true,
        }).catch(() => null);
        if (result?.result?.value === true) {
          ready = true;
          break;
        }
        await sleep(50);
      }
      if (!ready) {
        throw new Error(`scene "${entry.shot}" never set window.__shotReady${page.errors.length ? `\n${page.errors.join('\n')}` : ''}`);
      }
      await sleep(120);

      let quality = 88;
      let bytes = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const capture = await page.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality,
          clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
          captureBeyondViewport: false,
        });
        bytes = Buffer.from(capture.data, 'base64');
        if (bytes.length <= MAX_BYTES) break;
        quality -= 8;
      }
      if (!bytes || bytes.length > MAX_BYTES) {
        throw new Error(`${entry.file} is over ${MAX_BYTES} bytes even at low JPEG quality`);
      }
      writeFileSync(join(OUT, entry.file), bytes);
      const dims = `${WIDTH}x${HEIGHT}`;
      console.log(`${entry.file}  ${dims}  ${(bytes.length / 1024).toFixed(1)} KiB  q${quality}  ?shot=${entry.shot}`);
      if (page.errors.length > 0) {
        console.error(`  page errors during ${entry.shot}:\n    ${page.errors.join('\n    ')}`);
        page.errors.length = 0;
      }
    }
  } finally {
    page?.close();
    chrome?.kill('SIGKILL');
    server.close();
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

main().catch((error) => {
  console.error(`take-shots.mjs: ${error.message}`);
  process.exitCode = 1;
});
