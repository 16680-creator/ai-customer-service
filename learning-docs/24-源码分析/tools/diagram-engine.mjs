/**
 * diagram-engine.mjs
 * 将结构化图解定义渲染为出版级 HTML/SVG 页面，供 Edge Headless 2x DPR 截图为高清 PNG。
 *
 * 支持 6 种源码图解布局：
 *   - pipeline : 分阶段泳道流水线（refresh 十二步、Bean 生命周期、Boot 启动、请求旅程等）
 *   - memory   : 内存容器 + 分步演进（三级缓存、ThreadLocal、MyBatis 一二级缓存、Seata 等）
 *   - onion    : 洋葱拦截链 / 双轨执行（AOP 拦截器链、MyBatis 插件、Gateway Filter、Security、Advisor）
 *   - compare  : 多栏对比 / 场景矩阵 / 踩坑对照（JDK vs CGLIB、事务传播/失效、版本矩阵等）
 *   - sequence : 跨组件交互时序（Nacos、Feign、Config、ToolCalling、RAG、MCP 等）
 *   - roadmap  : 主题知识全景地图（README / 导读路线图）
 */

export const THEMES = {
  overview: {
    name: '总览导读',
    primary: '#2563EB',
    primaryDark: '#1E40AF',
    primarySoft: '#EFF6FF',
    primaryBorder: '#BFDBFE',
    accent: '#0EA5E9',
    accentSoft: '#F0F9FF',
    gradFrom: '#1D4ED8',
    gradTo: '#0284C7',
  },
  spring: {
    name: '01 · Spring Framework',
    primary: '#059669',
    primaryDark: '#065F46',
    primarySoft: '#ECFDF5',
    primaryBorder: '#A7F3D0',
    accent: '#0D9488',
    accentSoft: '#F0FDFA',
    gradFrom: '#047857',
    gradTo: '#0D9488',
  },
  boot: {
    name: '02 · Spring Boot',
    primary: '#0D9488',
    primaryDark: '#115E59',
    primarySoft: '#F0FDFA',
    primaryBorder: '#99F6E4',
    accent: '#0284C7',
    accentSoft: '#F0F9FF',
    gradFrom: '#0F766E',
    gradTo: '#0369A1',
  },
  mybatis: {
    name: '03 · MyBatis',
    primary: '#EA580C',
    primaryDark: '#9A3412',
    primarySoft: '#FFF7ED',
    primaryBorder: '#FED7AA',
    accent: '#D97706',
    accentSoft: '#FFFBEB',
    gradFrom: '#C2410C',
    gradTo: '#D97706',
  },
  cloud: {
    name: '04 · Spring Cloud',
    primary: '#0284C7',
    primaryDark: '#075985',
    primarySoft: '#F0F9FF',
    primaryBorder: '#BAE6FD',
    accent: '#2563EB',
    accentSoft: '#EFF6FF',
    gradFrom: '#0369A1',
    gradTo: '#2563EB',
  },
  security: {
    name: '05 · Spring Security',
    primary: '#7C3AED',
    primaryDark: '#5B21B6',
    primarySoft: '#F5F3FF',
    primaryBorder: '#DDD6FE',
    accent: '#9333EA',
    accentSoft: '#FAF5FF',
    gradFrom: '#6D28D9',
    gradTo: '#9333EA',
  },
  ai: {
    name: '06 · Spring AI',
    primary: '#4F46E5',
    primaryDark: '#3730A3',
    primarySoft: '#EEF2FF',
    primaryBorder: '#C7D2FE',
    accent: '#0891B2',
    accentSoft: '#ECFEFF',
    gradFrom: '#4338CA',
    gradTo: '#0891B2',
  },
  method: {
    name: '07 · 方法论与迷你实现',
    primary: '#D97706',
    primaryDark: '#92400E',
    primarySoft: '#FFFBEB',
    primaryBorder: '#FDE68A',
    accent: '#B45309',
    accentSoft: '#FEF3C7',
    gradFrom: '#B45309',
    gradTo: '#D97706',
  },
  java: {
    name: '01 · Java 核心基础',
    primary: '#E11D48',
    primaryDark: '#9F1239',
    primarySoft: '#FFF1F2',
    primaryBorder: '#FECDD3',
    accent: '#EA580C',
    accentSoft: '#FFF7ED',
    gradFrom: '#BE123C',
    gradTo: '#EA580C',
  },
  microservice: {
    name: '02 · Spring 与微服务实战',
    primary: '#059669',
    primaryDark: '#065F46',
    primarySoft: '#ECFDF5',
    primaryBorder: '#A7F3D0',
    accent: '#0284C7',
    accentSoft: '#F0F9FF',
    gradFrom: '#047857',
    gradTo: '#0284C7',
  },
  frontend: {
    name: '06 · 前端开发全栈指南',
    primary: '#7C3AED',
    primaryDark: '#5B21B6',
    primarySoft: '#F5F3FF',
    primaryBorder: '#DDD6FE',
    accent: '#0891B2',
    accentSoft: '#ECFEFF',
    gradFrom: '#6D28D9',
    gradTo: '#0891B2',
  },
  devops: {
    name: '07 · 运维部署与可观测',
    primary: '#0284C7',
    primaryDark: '#075985',
    primarySoft: '#F0F9FF',
    primaryBorder: '#BAE6FD',
    accent: '#0D9488',
    accentSoft: '#F0FDFA',
    gradFrom: '#0369A1',
    gradTo: '#0D9488',
  },
  algo: {
    name: '11 · 数据结构与算法',
    primary: '#4F46E5',
    primaryDark: '#3730A3',
    primarySoft: '#EEF2FF',
    primaryBorder: '#C7D2FE',
    accent: '#7C3AED',
    accentSoft: '#F5F3FF',
    gradFrom: '#4338CA',
    gradTo: '#7C3AED',
  },
  cs: {
    name: '15 · 计算机基础（OS 与网络）',
    primary: '#0F766E',
    primaryDark: '#115E59',
    primarySoft: '#F0FDFA',
    primaryBorder: '#99F6E4',
    accent: '#1D4ED8',
    accentSoft: '#EFF6FF',
    gradFrom: '#0F766E',
    gradTo: '#1D4ED8',
  },
};

const TONE_MAP = {
  primary: null, // 动态映射到 theme
  blue: { bg: '#EFF6FF', border: '#93C5FD', text: '#1E40AF', badgeBg: '#2563EB' },
  green: { bg: '#ECFDF5', border: '#6EE7B7', text: '#065F46', badgeBg: '#059669' },
  amber: { bg: '#FFFBEB', border: '#FCD34D', text: '#92400E', badgeBg: '#D97706' },
  red: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', badgeBg: '#DC2626' },
  purple: { bg: '#F5F3FF', border: '#C4B5FD', text: '#5B21B6', badgeBg: '#7C3AED' },
  cyan: { bg: '#ECFEFF', border: '#67E8F9', text: '#155E75', badgeBg: '#0891B2' },
  slate: { bg: '#F8FAFC', border: '#CBD5E1', text: '#334155', badgeBg: '#475569' },
  orange: { bg: '#FFF7ED', border: '#FDBA74', text: '#9A3412', badgeBg: '#EA580C' },
};

function esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 支持在文本中用反引号 `code` 自动渲染成等宽代码胶囊，用 **bold** 渲染加粗 */
function rich(s) {
  if (s == null) return '';
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

function getTone(tone, theme) {
  if (!tone || tone === 'primary') {
    return {
      bg: theme.primarySoft,
      border: theme.primaryBorder,
      text: theme.primaryDark,
      badgeBg: theme.primary,
    };
  }
  return TONE_MAP[tone] || TONE_MAP.slate;
}

function renderPipeline(spec, theme) {
  const phases = spec.phases || [];
  const cols = spec.columns || Math.min(phases.length, 4);
  const phaseHtml = phases
    .map((phase, pi) => {
      const t = getTone(phase.tone || (pi % 2 === 0 ? 'primary' : 'blue'), theme);
      const stepsHtml = (phase.steps || [])
        .map((step) => {
          const st = step.tone ? getTone(step.tone, theme) : null;
          const hlStyle = st
            ? `border-color:${st.border}; background:${st.bg};`
            : '';
          const badgeBg = st ? st.badgeBg : t.badgeBg;
          const tagHtml = step.tag
            ? `<span class="mini-tag" style="background:${(st || t).bg};color:${(st || t).text};border-color:${(st || t).border}">${esc(step.tag)}</span>`
            : '';
          const codeHtml = step.code
            ? `<div class="step-code">${esc(step.code)}</div>`
            : '';
          const descHtml = step.desc
            ? `<div class="step-desc">${rich(step.desc)}</div>`
            : '';
          return `
            <div class="step-card" style="${hlStyle}">
              <div class="step-head">
                ${step.num ? `<span class="step-num" style="background:${badgeBg}">${esc(step.num)}</span>` : ''}
                <span class="step-title">${rich(step.title)}</span>
                ${tagHtml}
              </div>
              ${codeHtml}
              ${descHtml}
            </div>`;
        })
        .join('');

      const arrow =
        pi < phases.length - 1 && phases.length <= 4 && cols === phases.length
          ? `<div class="phase-connector" aria-hidden="true">
               <svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="12" fill="${theme.primarySoft}" stroke="${theme.primaryBorder}" stroke-width="1.5"/><path d="M10 8l6 5-6 5" fill="none" stroke="${theme.primary}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
             </div>`
          : '';

      return `
        <div class="phase-col" style="--p-bg:${t.bg};--p-border:${t.border};--p-text:${t.text};--p-badge:${t.badgeBg}">
          <div class="phase-header">
            <span class="phase-badge">${esc(phase.badge || `STAGE ${pi + 1}`)}</span>
            <div class="phase-title">${rich(phase.title)}</div>
            ${phase.subtitle ? `<div class="phase-sub">${rich(phase.subtitle)}</div>` : ''}
          </div>
          <div class="phase-body">
            ${stepsHtml}
          </div>
          ${phase.output ? `<div class="phase-output"><span>产出：</span>${rich(phase.output)}</div>` : ''}
        </div>
        ${arrow}`;
    })
    .join('');

  const calloutsHtml = renderCallouts(spec.callouts, theme);
  const gridClass = cols === phases.length && phases.length <= 4 ? 'pipeline-row' : `pipeline-grid cols-${cols}`;
  return `<div class="${gridClass}">${phaseHtml}</div>${calloutsHtml}`;
}

function renderMemory(spec, theme) {
  const boxes = spec.boxes || [];
  const boxCols = spec.boxColumns || Math.min(boxes.length, 3);
  const boxesHtml = boxes
    .map((box, i) => {
      const t = getTone(box.tone || (i === 0 ? 'green' : i === 1 ? 'amber' : 'purple'), theme);
      const itemsHtml = (box.items || [])
        .map(
          (it) => `
          <div class="mem-item">
            <span class="mem-k">${rich(it.key)}</span>
            <span class="mem-arrow">→</span>
            <span class="mem-v">${rich(it.val)}</span>
          </div>`
        )
        .join('');
      return `
        <div class="mem-box" style="border-color:${t.border};background:${t.bg}">
          <div class="mem-box-head">
            <span class="mem-badge" style="background:${t.badgeBg}">${esc(box.badge || `区 ${i + 1}`)}</span>
            <div class="mem-title" style="color:${t.text}">${rich(box.title)}</div>
          </div>
          ${box.code ? `<div class="step-code" style="margin-bottom:8px">${esc(box.code)}</div>` : ''}
          ${box.desc ? `<div class="mem-desc">${rich(box.desc)}</div>` : ''}
          ${itemsHtml ? `<div class="mem-items">${itemsHtml}</div>` : ''}
        </div>`;
    })
    .join('');

  const flows = spec.flows || [];
  const flowCols = spec.flowColumns || (flows.length <= 3 ? flows.length : 3);
  const flowsHtml = flows
    .map((f, idx) => {
      const t = getTone(f.tone || 'primary', theme);
      return `
        <div class="flow-step" style="border-left:4px solid ${t.badgeBg}">
          <div class="flow-step-head">
            <span class="step-num" style="background:${t.badgeBg}">${esc(f.num || String(idx + 1))}</span>
            <span class="step-title">${rich(f.title)}</span>
            ${f.tag ? `<span class="mini-tag" style="background:${t.bg};color:${t.text};border-color:${t.border}">${esc(f.tag)}</span>` : ''}
          </div>
          ${f.code ? `<div class="step-code">${esc(f.code)}</div>` : ''}
          <div class="step-desc">${rich(f.desc)}</div>
        </div>`;
    })
    .join('');

  return `
    ${spec.boxesTitle ? `<div class="section-label">${rich(spec.boxesTitle)}</div>` : ''}
    <div class="mem-grid cols-${boxCols}">${boxesHtml}</div>
    ${flows.length ? `
      <div class="section-label" style="margin-top:16px">${rich(spec.flowsTitle || '核心执行与状态流转步骤')}</div>
      <div class="flow-grid cols-${flowCols}">${flowsHtml}</div>
    ` : ''}
    ${renderCallouts(spec.callouts, theme)}
  `;
}

function renderOnion(spec, theme) {
  const layers = spec.layers || [];
  const target = spec.target || { title: '核心目标对象', code: '', desc: '' };

  const requestSteps = layers
    .map((l, idx) => {
      const t = getTone(l.tone || ['blue', 'purple', 'cyan', 'amber', 'green'][idx % 5], theme);
      return `
        <div class="onion-row" style="border-color:${t.border};background:${t.bg}">
          <div class="onion-left">
            <span class="step-num" style="background:${t.badgeBg}">${esc(l.order || `L${idx + 1}`)}</span>
            <div>
              <div class="onion-name" style="color:${t.text}">${rich(l.name)}</div>
              ${l.code ? `<div class="step-code" style="margin-top:3px">${esc(l.code)}</div>` : ''}
            </div>
          </div>
          <div class="onion-mid">
            <div class="onion-io-tag in">▶ 去程 / 前置</div>
            <div class="onion-io-text">${rich(l.before)}</div>
          </div>
          <div class="onion-right">
            <div class="onion-io-tag out">◀ 回程 / 后置</div>
            <div class="onion-io-text">${rich(l.after)}</div>
          </div>
        </div>`;
    })
    .join('<div class="onion-down-arrow">▼ 请求逐层向内穿透 &nbsp;&nbsp;|&nbsp;&nbsp; ▲ 响应/异常逐层向外回传</div>');

  const targetHtml = `
    <div class="onion-target" style="border-color:${theme.primary};background:linear-gradient(135deg, ${theme.primarySoft}, #FFFFFF)">
      <div class="onion-target-badge" style="background:${theme.primary}">CORE TARGET · 最内层目标</div>
      <div class="onion-target-title">${rich(target.title)}</div>
      ${target.code ? `<div class="step-code" style="display:inline-block;margin:6px 0">${esc(target.code)}</div>` : ''}
      ${target.desc ? `<div class="step-desc" style="margin-top:4px">${rich(target.desc)}</div>` : ''}
    </div>`;

  return `
    <div class="onion-banner">
      <span>入口：${rich(spec.entry || '外部调用 / HTTP 请求')}</span>
      <span class="onion-legend"><b style="color:#0284C7">▶ 去程按顺序执行</b> &nbsp;·&nbsp; <b style="color:#7C3AED">◀ 回程按逆序返回（责任链 / 洋葱模型）</b></span>
    </div>
    <div class="onion-stack">
      ${requestSteps}
      <div class="onion-down-arrow">▼ 到达最内层核心方法</div>
      ${targetHtml}
    </div>
    ${renderCallouts(spec.callouts, theme)}
  `;
}

function renderCompare(spec, theme) {
  const cards = spec.cards || [];
  const cols = spec.columns || (cards.length <= 2 ? 2 : cards.length === 4 ? 2 : 3);
  const cardsHtml = cards
    .map((c, idx) => {
      const t = getTone(c.tone || ['green', 'blue', 'amber', 'red', 'purple', 'cyan'][idx % 6], theme);
      const ptsHtml = (c.points || [])
        .map(
          (p) => `
          <div class="cmp-point">
            <span class="cmp-k">${rich(p.label)}</span>
            <span class="cmp-v">${rich(p.value)}</span>
          </div>`
        )
        .join('');
      return `
        <div class="cmp-card" style="border-top:4px solid ${t.badgeBg};border-color:${t.border}">
          <div class="cmp-head" style="background:${t.bg}">
            <div class="cmp-head-top">
              ${c.badge ? `<span class="phase-badge" style="background:${t.badgeBg}">${esc(c.badge)}</span>` : ''}
              ${c.verdict ? `<span class="mini-tag" style="background:#fff;color:${t.text};border-color:${t.border}">${esc(c.verdict)}</span>` : ''}
            </div>
            <div class="cmp-title" style="color:${t.text}">${rich(c.title)}</div>
            ${c.code ? `<div class="step-code" style="margin-top:5px">${esc(c.code)}</div>` : ''}
          </div>
          <div class="cmp-body">
            ${c.summary ? `<div class="cmp-summary">${rich(c.summary)}</div>` : ''}
            ${ptsHtml}
          </div>
        </div>`;
    })
    .join('');

  return `
    <div class="cmp-grid cols-${cols}">${cardsHtml}</div>
    ${renderCallouts(spec.callouts, theme)}
  `;
}

function renderSequence(spec, theme) {
  const actors = spec.actors || [];
  const steps = spec.steps || [];
  const n = actors.length || 3;
  const colW = 1120 / n;
  const centers = actors.map((_, i) => Math.round(colW * i + colW / 2));

  // Header actor boxes
  const actorsHtml = actors
    .map((a, i) => {
      const t = getTone(a.tone || (i === 0 ? 'slate' : i === n - 1 ? 'amber' : 'primary'), theme);
      return `
        <div class="seq-actor" style="width:${100 / n}%;">
          <div class="seq-actor-box" style="background:${t.bg};border-color:${t.border};color:${t.text}">
            <div class="seq-actor-name">${rich(a.name)}</div>
            ${a.sub ? `<div class="seq-actor-sub">${esc(a.sub)}</div>` : ''}
          </div>
        </div>`;
    })
    .join('');

  // Calculate SVG geometry
  const rowH = spec.rowHeight || 74;
  const padTop = 22;
  const svgH = padTop + steps.length * rowH + 22;

  const lifelines = centers
    .map(
      (cx) =>
        `<line x1="${cx}" y1="0" x2="${cx}" y2="${svgH}" stroke="#CBD5E1" stroke-width="2" stroke-dasharray="6,5"/>`
    )
    .join('');

  const arrows = steps
    .map((st, idx) => {
      const y = padTop + idx * rowH + 36;
      const fromX = centers[st.from];
      const toX = centers[st.to];
      const t = getTone(st.tone || (st.dashed ? 'slate' : 'primary'), theme);
      const color = t.badgeBg;
      const dash = st.dashed ? 'stroke-dasharray="7,4"' : '';

      let groupBg = '';
      if (st.highlight) {
        groupBg = `<rect x="12" y="${y - 31}" width="1096" height="${rowH - 4}" rx="8" fill="${t.bg}" fill-opacity="0.55" stroke="${t.border}" stroke-width="1" stroke-dasharray="4,3"/>`;
      }

      if (fromX === toX) {
        // Self call loop: 左半画布向右伸，右半画布向左伸，杜绝撞边截断
        const goLeft = fromX > 560;
        const loopW = Math.min(90, colW * 0.34);
        const dir = goLeft ? -1 : 1;
        const lx = fromX + dir * loopW;
        const path = `M ${fromX} ${y - 10} L ${lx} ${y - 10} L ${lx} ${y + 12} L ${fromX + dir * 6} ${y + 12}`;
        const head = goLeft
          ? `${fromX},${y + 12} ${fromX - 10},${y + 7} ${fromX - 10},${y + 17}`
          : `${fromX},${y + 12} ${fromX + 10},${y + 7} ${fromX + 10},${y + 17}`;
        const tx = lx + dir * 12;
        const textAnchor = goLeft ? 'end' : 'start';
        return `
          ${groupBg}
          <path d="${path}" fill="none" stroke="${color}" stroke-width="2.2" ${dash}/>
          <polygon points="${head}" fill="${color}"/>
          <circle cx="${fromX}" cy="${y - 10}" r="11" fill="${color}"/>
          <text x="${fromX}" y="${y - 6}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${esc(st.num || String(idx + 1))}</text>
          <text x="${tx}" y="${y - 1}" text-anchor="${textAnchor}" fill="#0F172A" font-size="12.5" font-weight="700">${esc(st.label)}</text>
          ${st.code ? `<text x="${tx}" y="${y + 17}" text-anchor="${textAnchor}" fill="${t.text}" font-size="11" font-family="Consolas, monospace">${esc(st.code)}</text>` : ''}
        `;
      }

      const dir = toX > fromX ? 1 : -1;
      const xStart = fromX + dir * 14;
      const x2 = toX - dir * 8;
      const midX = (fromX + toX) / 2;
      const span = Math.abs(toX - fromX);
      const labelFs = span < 320 && st.label.length > 22 ? 12 : 12.8;
      const arrowHead =
        dir === 1
          ? `${toX},${y} ${toX - 10},${y - 5.5} ${toX - 10},${y + 5.5}`
          : `${toX},${y} ${toX + 10},${y - 5.5} ${toX + 10},${y + 5.5}`;

      return `
        ${groupBg}
        <line x1="${xStart}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="2.3" ${dash}/>
        <polygon points="${arrowHead}" fill="${color}"/>
        <circle cx="${fromX}" cy="${y}" r="11" fill="${color}"/>
        <text x="${fromX}" y="${y + 4}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${esc(st.num || String(idx + 1))}</text>
        <text x="${midX}" y="${y - 13}" text-anchor="middle" fill="#0F172A" font-size="${labelFs}" font-weight="700">${esc(st.label)}</text>
        ${st.code ? `<text x="${midX}" y="${y + 20}" text-anchor="middle" fill="${t.text}" font-size="11" font-family="Consolas, monospace">${esc(st.code)}</text>` : ''}
      `;
    })
    .join('');

  return `
    <div class="seq-wrap">
      <div class="seq-actors">${actorsHtml}</div>
      <svg class="seq-svg" viewBox="0 0 1120 ${svgH}" width="1120" height="${svgH}">
        ${lifelines}
        ${arrows}
      </svg>
    </div>
    ${renderCallouts(spec.callouts, theme)}
  `;
}

function renderRoadmap(spec, theme) {
  const groups = spec.groups || [];
  const cols = spec.columns || (groups.length <= 2 ? 2 : groups.length === 4 ? 2 : 3);
  const groupsHtml = groups
    .map((g, i) => {
      const t = getTone(g.tone || ['green', 'cyan', 'orange', 'blue', 'purple', 'amber', 'primary'][i % 7], theme);
      const itemsHtml = (g.items || [])
        .map(
          (it) => `
          <div class="rm-item">
            <span class="rm-dot" style="background:${t.badgeBg}"></span>
            <div class="rm-item-body">
              <div class="rm-item-title">${rich(it.title)}</div>
              ${it.code ? `<div class="rm-item-code">${esc(it.code)}</div>` : ''}
            </div>
          </div>`
        )
        .join('');
      return `
        <div class="rm-card" style="border-color:${t.border}">
          <div class="rm-head" style="background:${t.bg};border-bottom:1px solid ${t.border}">
            <span class="phase-badge" style="background:${t.badgeBg}">${esc(g.badge || `模块 ${i + 1}`)}</span>
            <div class="rm-title" style="color:${t.text}">${rich(g.title)}</div>
            ${g.sub ? `<div class="rm-sub">${rich(g.sub)}</div>` : ''}
          </div>
          <div class="rm-list">${itemsHtml}</div>
        </div>`;
    })
    .join('');

  const routesHtml = (spec.routes || []).length
    ? `<div class="rm-routes">
         <div class="section-label">推荐学习路径</div>
         <div class="rm-route-grid">
           ${spec.routes
             .map(
               (r) => `
             <div class="rm-route-card">
               <div class="rm-route-title">${rich(r.title)}</div>
               <div class="rm-route-path">${rich(r.path)}</div>
             </div>`
             )
             .join('')}
         </div>
       </div>`
    : '';

  return `
    <div class="rm-grid cols-${cols}">${groupsHtml}</div>
    ${routesHtml}
    ${renderCallouts(spec.callouts, theme)}
  `;
}

function renderCallouts(callouts, theme) {
  if (!callouts || !callouts.length) return '';
  const cols = Math.min(callouts.length, 3);
  const html = callouts
    .map((c) => {
      const t = getTone(c.tone || 'amber', theme);
      return `
        <div class="callout-box" style="background:${t.bg};border-color:${t.border};border-left:4px solid ${t.badgeBg}">
          <div class="callout-title" style="color:${t.text}">${rich(c.title)}</div>
          <div class="callout-text">${rich(c.text)}</div>
        </div>`;
    })
    .join('');
  return `<div class="callout-grid cols-${cols}">${html}</div>`;
}

function renderArch(spec, theme) {
  const tiers = spec.tiers || [];
  const sideRails = spec.sideRails || [];

  const tiersHtml = tiers
    .map((tier, idx) => {
      const t = getTone(tier.tone || 'blue', theme);
      const groupsHtml = (tier.groups || [])
        .map((g) => {
          const gt = getTone(g.tone || tier.tone || 'blue', theme);
          const nodesHtml = (g.nodes || [])
            .map((n) => {
              const nt = n.tone ? getTone(n.tone, theme) : gt;
              return `
                <div class="arch-node" style="border-color:${nt.border};background:#FFFFFF">
                  <div class="arch-node-top">
                    <span class="arch-node-name" style="color:${nt.text}">${rich(n.name)}</span>
                    ${n.port ? `<span class="arch-port" style="background:${nt.bg};color:${nt.text};border-color:${nt.border}">${esc(n.port)}</span>` : ''}
                  </div>
                  ${n.meta ? `<div class="arch-node-meta">${rich(n.meta)}</div>` : ''}
                  ${n.badge ? `<div class="arch-node-badge" style="color:${nt.badgeBg}">${esc(n.badge)}</div>` : ''}
                </div>`;
            })
            .join('');
          const cols = g.columns || Math.min((g.nodes || []).length, 4) || 1;
          return `
            <div class="arch-group" style="border-color:${gt.border};background:${gt.bg};flex:${g.flex || 1}">
              <div class="arch-group-head">
                <span class="arch-group-title" style="color:${gt.text}">${rich(g.title)}</span>
                ${g.kind ? `<span class="mini-tag" style="background:#fff;color:${gt.text};border-color:${gt.border}">${esc(g.kind)}</span>` : ''}
              </div>
              <div class="arch-nodes cols-${cols}">${nodesHtml}</div>
            </div>`;
        })
        .join('');

      const connector =
        idx < tiers.length - 1 && tier.downLabel
          ? `<div class="arch-down-flow">
               <span class="arch-flow-pill" style="border-color:${theme.primaryBorder};background:${theme.primarySoft};color:${theme.primaryDark}">▼ ${rich(tier.downLabel)}</span>
             </div>`
          : idx < tiers.length - 1
            ? `<div class="arch-down-flow"><span class="arch-flow-arrow">▼</span></div>`
            : '';

      return `
        <div class="arch-tier" style="border-color:${t.border};background:#FFFFFF">
          <div class="arch-tier-bar" style="background:${t.bg};border-bottom:1px solid ${t.border}">
            <span class="phase-badge" style="background:${t.badgeBg};margin-bottom:0">${esc(tier.badge)}</span>
            <span class="arch-tier-title" style="color:${t.text}">${rich(tier.title)}</span>
            ${tier.ns ? `<span class="arch-ns">${esc(tier.ns)}</span>` : ''}
          </div>
          <div class="arch-tier-body">${groupsHtml}</div>
        </div>
        ${connector}`;
    })
    .join('');

  const railsHtml = sideRails.length
    ? `<div class="arch-rails cols-${Math.min(sideRails.length, 3)}">
         ${sideRails
           .map((r) => {
             const rt = getTone(r.tone || 'slate', theme);
             const itemsHtml = (r.items || [])
               .map(
                 (it) => `
                 <div class="arch-rail-item">
                   <span class="arch-rail-k" style="color:${rt.text}">${rich(it.name)}</span>
                   <span class="arch-rail-v">${rich(it.desc)}</span>
                 </div>`
               )
               .join('');
             return `
               <div class="arch-rail" style="border-color:${rt.border};background:${rt.bg}">
                 <div class="arch-rail-head">
                   <span class="phase-badge" style="background:${rt.badgeBg};margin-bottom:0">${esc(r.badge)}</span>
                   <span class="arch-rail-title" style="color:${rt.text}">${rich(r.title)}</span>
                 </div>
                 <div class="arch-rail-list">${itemsHtml}</div>
               </div>`;
           })
           .join('')}
       </div>`
    : '';

  return `
    <div class="arch-wrap">${tiersHtml}</div>
    ${railsHtml}
    ${renderCallouts(spec.callouts, theme)}
  `;
}

export function buildHtml(spec) {
  const theme = THEMES[spec.theme] || THEMES.overview;
  let body = '';
  switch (spec.layout) {
    case 'pipeline':
      body = renderPipeline(spec, theme);
      break;
    case 'memory':
      body = renderMemory(spec, theme);
      break;
    case 'onion':
      body = renderOnion(spec, theme);
      break;
    case 'compare':
      body = renderCompare(spec, theme);
      break;
    case 'sequence':
      body = renderSequence(spec, theme);
      break;
    case 'roadmap':
      body = renderRoadmap(spec, theme);
      break;
    case 'arch':
      body = renderArch(spec, theme);
      break;
    default:
      throw new Error(`Unsupported layout: ${spec.layout}`);
  }

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #FFFFFF;
    font-family: 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', system-ui, sans-serif;
    color: #0F172A;
    padding: 0;
    width: 1200px;
  }
  #canvas {
    width: 1200px;
    background: #F8FAFC;
    border: 1.5px solid #E2E8F0;
    border-radius: 18px;
    overflow: hidden;
    position: relative;
  }
  .top-bar {
    background: linear-gradient(120deg, ${theme.gradFrom}, ${theme.gradTo});
    color: #FFFFFF;
    padding: 20px 28px 18px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
  }
  .top-left { flex: 1; }
  .theme-pill {
    display: inline-block;
    background: rgba(255,255,255,0.18);
    border: 1px solid rgba(255,255,255,0.32);
    color: #FFFFFF;
    font-size: 12px;
    font-weight: 700;
    padding: 3px 10px;
    border-radius: 999px;
    letter-spacing: 0.4px;
    margin-bottom: 8px;
  }
  .main-title {
    font-size: 24px;
    font-weight: 800;
    line-height: 1.28;
    letter-spacing: -0.2px;
  }
  .main-sub {
    margin-top: 6px;
    font-size: 14px;
    line-height: 1.48;
    color: rgba(255,255,255,0.92);
  }
  .top-right {
    flex-shrink: 0;
    text-align: right;
  }
  .ver-badge {
    display: inline-block;
    background: rgba(15,23,42,0.28);
    border: 1px solid rgba(255,255,255,0.25);
    padding: 5px 11px;
    border-radius: 8px;
    font-family: 'Consolas', monospace;
    font-size: 12px;
    color: #F8FAFC;
    font-weight: 600;
  }
  .content {
    padding: 22px 24px 18px;
  }
  .inline-code {
    font-family: 'Consolas', 'Courier New', monospace;
    font-size: 0.88em;
    background: rgba(15, 23, 42, 0.065);
    color: #0F172A;
    padding: 1px 4px;
    border-radius: 4px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .section-label {
    font-size: 13.5px;
    font-weight: 800;
    color: #334155;
    margin-bottom: 10px;
    padding-left: 10px;
    border-left: 4px solid ${theme.primary};
  }

  /* Pipeline */
  .pipeline-row {
    display: flex;
    align-items: stretch;
    gap: 6px;
  }
  .pipeline-grid {
    display: grid;
    gap: 14px;
  }
  .cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .phase-col {
    flex: 1;
    min-width: 0;
    background: #FFFFFF;
    border: 1.5px solid var(--p-border);
    border-radius: 13px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 2px 6px rgba(15,23,42,0.04);
  }
  .phase-connector {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .phase-header {
    background: var(--p-bg);
    border-bottom: 1.5px solid var(--p-border);
    padding: 12px 13px 10px;
  }
  .phase-badge {
    display: inline-block;
    background: var(--p-badge);
    color: #FFFFFF;
    font-size: 11px;
    font-weight: 800;
    padding: 2px 8px;
    border-radius: 6px;
    letter-spacing: 0.3px;
    margin-bottom: 5px;
  }
  .phase-title {
    font-size: 15.5px;
    font-weight: 800;
    color: var(--p-text);
    line-height: 1.3;
  }
  .phase-sub {
    font-size: 12px;
    color: #475569;
    margin-top: 3px;
    line-height: 1.4;
  }
  .phase-body {
    padding: 11px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
  }
  .step-card {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 9px;
    padding: 9px 10px;
  }
  .step-head {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .step-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 21px;
    height: 21px;
    padding: 0 5px;
    border-radius: 999px;
    color: #FFFFFF;
    font-size: 11.5px;
    font-weight: 800;
    flex-shrink: 0;
  }
  .step-title {
    font-size: 13px;
    font-weight: 700;
    color: #0F172A;
    line-height: 1.35;
    overflow-wrap: anywhere;
    word-break: break-word;
    flex: 1;
    min-width: 0;
  }
  .mini-tag {
    margin-left: auto;
    font-size: 11px;
    font-weight: 700;
    padding: 1px 7px;
    border-radius: 999px;
    border: 1px solid transparent;
    white-space: nowrap;
  }
  .step-code {
    margin-top: 5px;
    font-family: 'Consolas', monospace;
    font-size: 11.5px;
    color: #1E293B;
    background: #EFF6FF;
    border: 1px solid #DBEAFE;
    border-radius: 5px;
    padding: 3px 7px;
    overflow-wrap: anywhere;
    word-break: normal;
    line-height: 1.35;
  }
  .step-desc {
    margin-top: 5px;
    font-size: 12.5px;
    color: #334155;
    line-height: 1.48;
  }
  .phase-output {
    background: #F1F5F9;
    border-top: 1px dashed #CBD5E1;
    padding: 8px 12px;
    font-size: 12px;
    color: #334155;
    line-height: 1.4;
  }
  .phase-output span { font-weight: 800; color: var(--p-text); }

  /* Memory */
  .mem-grid { display: grid; gap: 13px; }
  .mem-box {
    border: 1.5px solid #CBD5E1;
    border-radius: 12px;
    padding: 13px 14px;
  }
  .mem-box-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 7px;
  }
  .mem-badge {
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    padding: 2px 8px;
    border-radius: 6px;
    flex-shrink: 0;
  }
  .mem-title { font-size: 14.5px; font-weight: 800; overflow-wrap: anywhere; }
  .mem-desc { font-size: 12.5px; color: #334155; line-height: 1.45; margin-bottom: 8px; }
  .mem-items { display: flex; flex-direction: column; gap: 5px; }
  .mem-item {
    background: rgba(255,255,255,0.85);
    border: 1px solid rgba(15,23,42,0.08);
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 12px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .mem-k { font-weight: 700; color: #0F172A; white-space: nowrap; flex-shrink: 0; }
  .mem-arrow { color: #94A3B8; font-weight: 800; flex-shrink: 0; }
  .mem-v { color: #334155; flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .flow-grid { display: grid; gap: 11px; }
  .flow-step {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 10px;
    padding: 10px 12px;
    box-shadow: 0 1px 4px rgba(15,23,42,0.03);
  }
  .flow-step-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

  /* Onion */
  .onion-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 10px;
    padding: 9px 14px;
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 12px;
  }
  .onion-legend { font-size: 12px; font-weight: 600; color: #475569; }
  .onion-stack { display: flex; flex-direction: column; gap: 6px; }
  .onion-row {
    display: grid;
    grid-template-columns: 1.15fr 1fr 1fr;
    gap: 12px;
    border: 1.5px solid #CBD5E1;
    border-radius: 11px;
    padding: 11px 14px;
    align-items: center;
  }
  .onion-left { display: flex; align-items: flex-start; gap: 9px; }
  .onion-name { font-size: 14.5px; font-weight: 800; }
  .onion-mid, .onion-right {
    background: rgba(255,255,255,0.86);
    border: 1px solid rgba(15,23,42,0.08);
    border-radius: 8px;
    padding: 7px 10px;
  }
  .onion-io-tag { font-size: 11px; font-weight: 800; margin-bottom: 3px; }
  .onion-io-tag.in { color: #0284C7; }
  .onion-io-tag.out { color: #7C3AED; }
  .onion-io-text { font-size: 12.5px; color: #334155; line-height: 1.42; }
  .onion-down-arrow {
    text-align: center;
    font-size: 11.5px;
    font-weight: 700;
    color: #64748B;
    line-height: 1;
    padding: 2px 0;
  }
  .onion-target {
    border: 2px solid #059669;
    border-radius: 12px;
    padding: 13px 18px;
    text-align: center;
  }
  .onion-target-badge {
    display: inline-block;
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    padding: 2px 10px;
    border-radius: 999px;
    margin-bottom: 5px;
  }
  .onion-target-title { font-size: 16px; font-weight: 800; color: #0F172A; }

  /* Compare */
  .cmp-grid { display: grid; gap: 14px; }
  .cmp-card {
    background: #FFFFFF;
    border: 1.5px solid #E2E8F0;
    border-radius: 12px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    box-shadow: 0 2px 6px rgba(15,23,42,0.04);
  }
  .cmp-head { padding: 12px 14px; border-bottom: 1px solid #E2E8F0; }
  .cmp-head-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
  .cmp-title { font-size: 15.5px; font-weight: 800; }
  .cmp-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
  .cmp-summary { font-size: 12.8px; color: #334155; line-height: 1.5; padding-bottom: 6px; border-bottom: 1px dashed #E2E8F0; }
  .cmp-point { display: flex; gap: 8px; font-size: 12.5px; line-height: 1.45; }
  .cmp-k { font-weight: 800; color: #0F172A; flex-shrink: 0; min-width: 72px; }
  .cmp-v { color: #334155; flex: 1; }

  /* Sequence */
  .seq-wrap {
    background: #FFFFFF;
    border: 1.5px solid #E2E8F0;
    border-radius: 13px;
    padding: 16px 16px 10px;
  }
  .seq-actors { display: flex; align-items: stretch; margin-bottom: 4px; }
  .seq-actor { padding: 0 6px; display: flex; justify-content: center; }
  .seq-actor-box {
    width: 100%;
    border: 1.5px solid #CBD5E1;
    border-radius: 10px;
    padding: 9px 10px;
    text-align: center;
  }
  .seq-actor-name { font-size: 13.5px; font-weight: 800; line-height: 1.25; }
  .seq-actor-sub { font-size: 11px; color: #475569; margin-top: 3px; font-family: 'Consolas', monospace; }
  .seq-svg { display: block; width: 100%; height: auto; }

  /* Roadmap */
  .rm-grid { display: grid; gap: 13px; }
  .rm-card {
    background: #FFFFFF;
    border: 1.5px solid #E2E8F0;
    border-radius: 12px;
    overflow: hidden;
  }
  .rm-head { padding: 11px 14px; }
  .rm-title { font-size: 15.5px; font-weight: 800; margin-top: 3px; }
  .rm-sub { font-size: 12px; color: #475569; margin-top: 2px; }
  .rm-list { padding: 10px 13px; display: flex; flex-direction: column; gap: 7px; }
  .rm-item { display: flex; align-items: flex-start; gap: 8px; }
  .rm-item-body { flex: 1; min-width: 0; }
  .rm-dot { width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex-shrink: 0; }
  .rm-item-title { font-size: 13px; font-weight: 700; color: #0F172A; line-height: 1.35; overflow-wrap: anywhere; }
  .rm-item-code { font-size: 11.2px; font-family: 'Consolas', monospace; color: #475569; margin-top: 1px; overflow-wrap: anywhere; }
  .rm-routes { margin-top: 14px; }
  .rm-route-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 11px; }
  .rm-route-card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; }
  .rm-route-title { font-size: 13px; font-weight: 800; color: ${theme.primaryDark}; margin-bottom: 4px; }
  .rm-route-path { font-size: 12px; color: #334155; line-height: 1.45; }

  /* Callouts */
  .callout-grid { display: grid; gap: 12px; margin-top: 15px; }

  /* Layered K8s Architecture Topology */
  .arch-wrap { display: flex; flex-direction: column; gap: 4px; }
  .arch-tier {
    border: 1.5px solid #CBD5E1;
    border-radius: 12px;
    overflow: hidden;
    box-shadow: 0 2px 6px rgba(15,23,42,0.03);
  }
  .arch-tier-bar {
    padding: 8px 14px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .arch-tier-title { font-size: 14px; font-weight: 800; }
  .arch-ns {
    margin-left: auto;
    font-family: 'Consolas', monospace;
    font-size: 11px;
    font-weight: 700;
    color: #475569;
    background: rgba(255,255,255,0.8);
    padding: 2px 8px;
    border-radius: 6px;
    border: 1px solid #CBD5E1;
  }
  .arch-tier-body {
    padding: 10px 12px;
    display: flex;
    gap: 10px;
    align-items: stretch;
  }
  .arch-group {
    border: 1px solid #CBD5E1;
    border-radius: 10px;
    padding: 9px 10px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .arch-group-head { display: flex; align-items: center; gap: 8px; }
  .arch-group-title { font-size: 12.5px; font-weight: 800; }
  .arch-nodes { display: grid; gap: 7px; }
  .arch-nodes.cols-1 { grid-template-columns: 1fr; }
  .arch-nodes.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .arch-nodes.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .arch-nodes.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .arch-nodes.cols-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .arch-node {
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 6px 8px;
    min-width: 0;
  }
  .arch-node-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; flex-wrap: wrap; }
  .arch-node-name { font-size: 12px; font-weight: 800; overflow-wrap: anywhere; }
  .arch-port {
    font-family: 'Consolas', monospace;
    font-size: 10.5px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid transparent;
  }
  .arch-node-meta { font-size: 11px; color: #334155; margin-top: 3px; line-height: 1.35; overflow-wrap: anywhere; }
  .arch-node-badge { font-size: 10.5px; font-weight: 700; margin-top: 2px; font-family: 'Consolas', monospace; }
  .arch-down-flow { text-align: center; padding: 1px 0; line-height: 1.2; }
  .arch-flow-arrow { color: #64748B; font-size: 13px; font-weight: 800; }
  .arch-flow-pill {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    padding: 2px 12px;
    border-radius: 999px;
    border: 1px solid transparent;
  }
  .arch-rails { display: grid; gap: 11px; margin-top: 12px; }
  .arch-rail {
    border: 1.5px solid #CBD5E1;
    border-radius: 11px;
    padding: 10px 12px;
  }
  .arch-rail-head { display: flex; align-items: center; gap: 8px; margin-bottom: 7px; }
  .arch-rail-title { font-size: 13px; font-weight: 800; }
  .arch-rail-list { display: flex; flex-direction: column; gap: 5px; }
  .arch-rail-item {
    background: rgba(255,255,255,0.85);
    border: 1px solid rgba(15,23,42,0.08);
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 11.5px;
    line-height: 1.38;
  }
  .arch-rail-k { font-weight: 800; margin-right: 6px; }
  .arch-rail-v { color: #334155; }
  .callout-box {
    border: 1px solid #CBD5E1;
    border-radius: 10px;
    padding: 10px 13px;
  }
  .callout-title { font-size: 13px; font-weight: 800; margin-bottom: 3px; }
  .callout-text { font-size: 12.3px; color: #334155; line-height: 1.48; }

  /* Footer */
  .footer {
    background: #FFFFFF;
    border-top: 1px solid #E2E8F0;
    padding: 11px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: #64748B;
    gap: 16px;
  }
  .footer-key { color: #0F172A; font-weight: 700; }
  .footer-right { font-family: 'Consolas', monospace; font-size: 11.5px; color: #64748B; flex-shrink: 0; }
</style>
</head>
<body>
  <div id="canvas">
    <div class="top-bar">
      <div class="top-left">
        <div class="theme-pill">${esc(spec.pill || theme.name)}</div>
        <div class="main-title">${rich(spec.title)}</div>
        ${spec.subtitle ? `<div class="main-sub">${rich(spec.subtitle)}</div>` : ''}
      </div>
      ${spec.source ? `<div class="top-right"><div class="ver-badge">${esc(spec.source)}</div></div>` : ''}
    </div>
    <div class="content">
      ${body}
    </div>
    <div class="footer">
      <div>${spec.footer ? `<span class="footer-key">记忆要点：</span>${rich(spec.footer)}` : 'Spring 全家桶源码精读 · 图文对照版'}</div>
      <div class="footer-right">${esc(spec.id || '')}</div>
    </div>
  </div>
</body>
</html>`;
}
