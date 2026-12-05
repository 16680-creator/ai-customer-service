#!/usr/bin/env node
/**
 * render-diagrams.mjs
 * 使用本机 Edge/Chrome Headless + CDP，将 tools/diagrams/*.mjs 里的图解配置
 * 批量渲染为 2x Retina 高清 PNG（assets/images/...）。
 *
 * 用法：
 *   node tools/render-diagrams.mjs                 # 渲染全部图解模块
 *   node tools/render-diagrams.mjs 01-spring       # 按模块名或图片 id 过滤渲染
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildHtml } from './diagram-engine.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DIAGRAMS_DIR = join(HERE, 'diagrams');
const OUT_ROOT = join(ROOT, 'assets', 'images');

const BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (existsSync(p)) return p;
  }
  throw new Error('未找到本机 Edge 或 Chrome，无法执行无头截图');
}

async function waitForDevTools(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (resp.ok) {
        const list = await resp.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`等待 DevTools 端口 ${port} 超时`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return new CdpClient(ws);
}

async function loadSpecs(filters) {
  if (!existsSync(DIAGRAMS_DIR)) return [];
  const files = (await readdir(DIAGRAMS_DIR))
    .filter((f) => f.endsWith('.mjs'))
    .sort();
  const specs = [];
  for (const f of files) {
    const mod = await import(pathToFileURL(join(DIAGRAMS_DIR, f)).href);
    const list = mod.default || mod.diagrams || [];
    for (const s of list) {
      if (!filters.length || filters.some((flt) => f.includes(flt) || (s.out && s.out.includes(flt)) || (s.id && s.id.includes(flt)))) {
        specs.push(s);
      }
    }
  }
  return specs;
}

async function main() {
  const filters = process.argv.slice(2);
  const specs = await loadSpecs(filters);
  if (!specs.length) {
    console.log('[render-diagrams] 没有匹配到待渲染图解');
    return;
  }

  const browserPath = findBrowser();
  const port = 19222 + Math.floor(Math.random() * 500);
  const userDataDir = await mkdtemp(join(tmpdir(), 'aics-edge-'));

  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let cdp;
  try {
    const wsUrl = await waitForDevTools(port);
    cdp = await connectCdp(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1240,
      height: 1600,
      deviceScaleFactor: 2,
      mobile: false,
    });

    const { frameTree } = await cdp.send('Page.getFrameTree');
    const frameId = frameTree.frame.id;

    let done = 0;
    for (const spec of specs) {
      const html = buildHtml(spec);
      await cdp.send('Page.setDocumentContent', { frameId, html });
      // 等待字体与布局稳定
      const rectRes = await cdp.send('Runtime.evaluate', {
        expression: `(async () => {
          if (document.fonts && document.fonts.ready) await document.fonts.ready;
          const el = document.getElementById('canvas');
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: Math.ceil(r.width), height: Math.ceil(r.height) };
        })()`,
        awaitPromise: true,
        returnByValue: true,
      });
      const rect = rectRes.result.value;

      // 调整视口高度以防超长图裁剪异常
      if (rect.height > 1500) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: 1240,
          height: rect.height + 60,
          deviceScaleFactor: 2,
          mobile: false,
        });
      }

      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          scale: 1,
        },
      });

      const outPath = join(OUT_ROOT, spec.out);
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, Buffer.from(shot.data, 'base64'));
      done++;
      console.log(`[${done}/${specs.length}] OK  ${spec.out}  (${rect.width}x${rect.height} @2x)`);
    }
    console.log(`[render-diagrams] 全部完成：共生成 ${done} 张高清图`);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close');
      } catch {
        // ignore
      }
      cdp.close();
    }
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('[render-diagrams] ERROR:', err);
  process.exit(1);
});
