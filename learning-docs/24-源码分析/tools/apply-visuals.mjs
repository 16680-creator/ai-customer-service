#!/usr/bin/env node
/**
 * apply-visuals.mjs
 * 将 tools/visual-injections/*.mjs 中定义的高清配图与“一图看懂”图文拆解，
 * 幂等地写入各 Markdown 正文与 README 中，并将同位置的旧 Mermaid 优雅折叠（零丢失原内容）。
 *
 * 铁律：绝不修改任何 (src: ...) 代码块和 [[源码:...]] 锚点。
 */

import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const INJECT_DIR = join(HERE, 'visual-injections');

function buildVisualBlock(item, mdPath) {
  const imgAbs = resolve(ROOT, 'assets', 'images', item.image);
  if (!existsSync(imgAbs)) {
    throw new Error(`图片文件不存在: ${item.image} (供 ${item.file} 使用)`);
  }
  const relImg = relative(dirname(mdPath), imgAbs).replace(/\\/g, '/');
  const lines = [
    `<!-- VISUAL:BEGIN ${item.id} -->`,
    `![${item.alt}](${relImg})`,
    '',
    `> **🖼️ 一图看懂（对照图中模块阅读）**：${item.lead}`,
    '',
  ];
  if (item.bullets && item.bullets.length) {
    for (const b of item.bullets) {
      lines.push(`- ${b}`);
    }
    lines.push('');
  }
  if (item.tip) {
    lines.push(`> 💡 **读码先记这一句**：${item.tip}`);
    lines.push('');
  }
  lines.push(`<!-- VISUAL:END ${item.id} -->`);
  return lines.join('\n');
}

/**
 * 在指定章节标题之后插入/更新 VISUAL 块；若紧随其后是未折叠的 mermaid 块，则折叠之（避免双图打架，且不丢失原 Mermaid）。
 */
function applyItem(content, item, mdPath) {
  const block = buildVisualBlock(item, mdPath);
  const beginMarker = `<!-- VISUAL:BEGIN ${item.id} -->`;
  const endMarker = `<!-- VISUAL:END ${item.id} -->`;

  // 若已存在同 id 区块，直接原地替换（完全幂等）
  const existingRe = new RegExp(
    `${beginMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${endMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
  );
  if (existingRe.test(content)) {
    return content.replace(existingRe, block);
  }

  // 查找目标章节标题行
  const lines = content.split(/\r?\n/);
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const headingPatterns = item.anchorRegex
    ? [item.anchorRegex]
    : [/^##\s+1[\.\s、].*整体地图/, /^##\s+1[\.\s、]/, /^##\s+0[\.\s、]/, /^##\s+/];

  let targetIdx = -1;
  for (const re of headingPatterns) {
    targetIdx = lines.findIndex((l) => re.test(l));
    if (targetIdx !== -1) break;
  }
  if (targetIdx === -1) {
    throw new Error(`未在 ${item.file} 中找到可插入的章节标题`);
  }

  // 找到紧跟标题后的首个非空位置（跳过标题后直接的空行）
  let insertAt = targetIdx + 1;
  while (insertAt < lines.length && lines[insertAt].trim() === '') {
    insertAt++;
  }

  // 如果紧接着就是 ```mermaid（且未被 <details> 包裹），把它折叠起来，保持清爽版面
  if (item.foldNextMermaid !== false && insertAt < lines.length && /^```mermaid\s*$/.test(lines[insertAt].trim())) {
    let closeIdx = insertAt + 1;
    while (closeIdx < lines.length && !/^```\s*$/.test(lines[closeIdx].trim())) {
      closeIdx++;
    }
    if (closeIdx < lines.length) {
      const mermaidLines = lines.slice(insertAt, closeIdx + 1);
      const folded = [
        '<details>',
        '<summary>展开查看原始 Mermaid 文本图（可复制修改）</summary>',
        '',
        ...mermaidLines,
        '',
        '</details>',
      ];
      lines.splice(insertAt, closeIdx - insertAt + 1, ...folded);
    }
  }

  const blockLines = ['', ...block.split('\n'), ''];
  lines.splice(targetIdx + 1, 0, ...blockLines);
  return lines.join(eol);
}

async function main() {
  const filters = process.argv.slice(2);
  const files = (await readdir(INJECT_DIR))
    .filter((f) => f.endsWith('.mjs'))
    .sort();

  let totalFiles = 0;
  let totalInjections = 0;

  for (const f of files) {
    if (filters.length && !filters.some((flt) => f.includes(flt))) continue;
    const mod = await import(pathToFileURL(join(INJECT_DIR, f)).href);
    const items = mod.default || mod.injections || [];

    // 按文件分组，避免同一文件被多次读写互相干扰
    const byFile = new Map();
    for (const item of items) {
      if (!byFile.has(item.file)) byFile.set(item.file, []);
      byFile.get(item.file).push(item);
    }

    for (const [relFile, list] of byFile.entries()) {
      const absPath = resolve(ROOT, relFile);
      if (!existsSync(absPath)) {
        throw new Error(`目标 Markdown 文件不存在: ${relFile}`);
      }
      let text = await readFile(absPath, 'utf8');
      const hasBom = text.startsWith('\uFEFF');
      if (hasBom) text = text.slice(1);

      for (const item of list) {
        text = applyItem(text, item, absPath);
        totalInjections++;
      }

      await writeFile(absPath, (hasBom ? '\uFEFF' : '') + text, 'utf8');
      totalFiles++;
      console.log(`[OK] ${relFile} (+${list.length} visual)`);
    }
  }
  console.log(`\n[apply-visuals] 完成：共更新 ${totalFiles} 个文档，注入 ${totalInjections} 处图文精解`);
}

main().catch((err) => {
  console.error('[apply-visuals] ERROR:', err);
  process.exit(1);
});
