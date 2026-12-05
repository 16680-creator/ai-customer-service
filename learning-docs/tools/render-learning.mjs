#!/usr/bin/env node
/**
 * render-learning.mjs
 * 为 learning-docs 下的专题目录（01-Java基础 / 02-Spring微服务 / 06-前端开发）
 * 批量渲染 2x 高清 PNG 图解并幂等注入到对应 Markdown 文档中。
 *
 * 用法：
 *   node learning-docs/tools/render-learning.mjs             # 全部执行
 *   node learning-docs/tools/render-learning.mjs 01-java     # 按文件名过滤
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildHtml } from '../24-源码分析/tools/diagram-engine.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const LEARNING_ROOT = resolve(HERE, '..');
const DATA_DIR = join(HERE, 'visual-specs');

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
  throw new Error('未找到本机 Edge 或 Chrome');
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
    } catch {}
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

function buildVisualBlock(item, mdPath, imgAbsPath) {
  const relImg = relative(dirname(mdPath), imgAbsPath).replace(/\\/g, '/');
  const lines = [
    `<!-- VISUAL:BEGIN ${item.id} -->`,
    `![${item.alt || item.title}](${relImg})`,
    '',
    `> **🖼️ 一图看懂（对照图中模块阅读）**：${item.lead}`,
    '',
  ];
  if (item.bullets && item.bullets.length) {
    for (const b of item.bullets) lines.push(`- ${b}`);
    lines.push('');
  }
  if (item.tip) {
    lines.push(`> 💡 **核心记忆点**：${item.tip}`);
    lines.push('');
  }
  lines.push(`<!-- VISUAL:END ${item.id} -->`);
  return lines.join('\n');
}

function injectVisual(content, item, mdPath, imgAbsPath) {
  const block = buildVisualBlock(item, mdPath, imgAbsPath);
  const beginMarker = `<!-- VISUAL:BEGIN ${item.id} -->`;
  const endMarker = `<!-- VISUAL:END ${item.id} -->`;
  const existingRe = new RegExp(
    `${beginMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${endMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
  );
  if (existingRe.test(content)) {
    return content.replace(existingRe, block);
  }

  const lines = content.split(/\r?\n/);
  const eol = content.includes('\r\n') ? '\r\n' : '\n';

  // 默认插在第一个二级标题 (## ...) 之前（即标题与导语之后），让读者一打开文档先看全景图解再读正文
  let insertAt = lines.findIndex((l) => /^##\s+/.test(l));
  if (insertAt === -1) insertAt = lines.length;

  // 若前面正好是 --- 分割线，插在分割线之前或之后均可，统一插在首个 ## 之前并保留整洁空行
  const blockLines = [...block.split('\n'), '', '---', ''];
  lines.splice(insertAt, 0, ...blockLines);
  return lines.join(eol);
}

async function main() {
  const filters = process.argv.slice(2);
  if (!existsSync(DATA_DIR)) {
    console.log('[render-learning] visual-specs 目录为空');
    return;
  }
  const files = (await readdir(DATA_DIR)).filter((f) => f.endsWith('.mjs')).sort();
  const items = [];
  for (const f of files) {
    if (filters.length && !filters.some((flt) => f.includes(flt))) continue;
    const mod = await import(pathToFileURL(join(DATA_DIR, f)).href);
    const list = mod.default || [];
    items.push(...list);
  }
  if (!items.length) {
    console.log('[render-learning] 没有匹配到待处理项');
    return;
  }

  // 1) 渲染所有 PNG
  const browserPath = findBrowser();
  const port = 19333 + Math.floor(Math.random() * 500);
  const userDataDir = await mkdtemp(join(tmpdir(), 'aics-learn-edge-'));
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

    let count = 0;
    for (const item of items) {
      const html = buildHtml(item.diagram);
      await cdp.send('Page.setDocumentContent', { frameId, html });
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
        clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 },
      });

      const mdAbs = resolve(LEARNING_ROOT, item.file);
      if (!existsSync(mdAbs)) throw new Error(`Markdown 不存在: ${item.file}`);
      const imgAbs = resolve(dirname(mdAbs), 'assets', 'images', item.image);
      await mkdir(dirname(imgAbs), { recursive: true });
      await writeFile(imgAbs, Buffer.from(shot.data, 'base64'));

      // 2) 注入图文到 Markdown
      let text = await readFile(mdAbs, 'utf8');
      const hasBom = text.startsWith('\uFEFF');
      if (hasBom) text = text.slice(1);
      text = injectVisual(text, item, mdAbs, imgAbs);
      await writeFile(mdAbs, (hasBom ? '\uFEFF' : '') + text, 'utf8');

      count++;
      console.log(`[${count}/${items.length}] OK  ${item.file}  (${rect.width}x${rect.height} @2x)`);
    }
    console.log(`\n[render-learning] 全部完成：共生成并注入 ${count} 篇图文`);
  } finally {
    if (cdp) {
      try { await cdp.send('Browser.close'); } catch {}
      cdp.close();
    }
    proc.kill();
    await new Promise((r) => setTimeout(r, 300));
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('[render-learning] ERROR:', err);
  process.exit(1);
});
