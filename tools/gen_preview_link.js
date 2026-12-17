// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_link.js
// 生成 docs/preview-link.html：字母连连网格（6 列 × 8 行 = 48 格）
// 用真实常量 + 真实铺路算法（utils/link.js）算出一局，再按 canvas 的几何复刻成 HTML，
// 只用于看版式疏密，不参与游戏逻辑。
// 运行：node tools/gen_preview_link.js

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const cfg = require(path.join(ROOT, 'config/gameConfig.js'));
const { buildPath } = require(path.join(ROOT, 'utils/link.js'));
const { BOOKS } = require(path.join(ROOT, 'data/book_index.js'));

const COLS = cfg.LINK_GRID_COLS;
const ROWS = cfg.LINK_GRID_ROWS;
const WORD_MIN = cfg.LINK_WORD_MIN;
const WORD_MAX = cfg.LINK_WORD_MAX;
const FILL_RATIO = cfg.LINK_FILL_RATIO;

// ---- 与 startLink 相同的抽词 / 铺路 ----
const book = BOOKS.g3;
const chapter = book.chapters[0];
const words = chapter.words
  .filter((w) => /^[a-z]+$/i.test(w.en) && w.en.length >= 2 && w.en.length <= cfg.LINK_MAX_WORD_LEN)
  .map((w) => ({ en: w.en.toLowerCase(), cn: w.cn || '' }));

const cellBudget = Math.round(COLS * ROWS * FILL_RATIO);
const grid = new Array(COLS * ROWS).fill('');
const occupied = new Set();
const targets = [];
let tries = 0;
for (const w of words) {
  if (targets.length >= WORD_MAX) break;
  if (targets.length >= WORD_MIN && occupied.size >= cellBudget) break;
  if (++tries > 120) break;
  const upper = w.en.toUpperCase();
  const cells = buildPath(COLS, ROWS, upper.length, occupied);
  if (!cells) continue;
  for (let k = 0; k < upper.length; k++) grid[cells[k]] = upper[k];
  cells.forEach((i) => occupied.add(i));
  targets.push({ en: w.en, cn: w.cn, cells });
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const pool = targets.map((t) => t.en.toUpperCase()).join('').split('');
for (let i = 0; i < grid.length; i++) {
  if (grid[i]) continue;
  grid[i] = (pool.length && Math.random() < 0.7)
    ? pool[Math.floor(Math.random() * pool.length)]
    : LETTERS[Math.floor(Math.random() * LETTERS.length)];
}

// ---- 几何：与 game.js 的布局公式一致 ----
const W = 375, H = 812;
const padX = 16, gap = 6;
const gridTop = Math.round(H * 0.22);
const bottomReserve = Math.min(120, H * 0.20);
const availW = W - padX * 2;
const availH = Math.max(120, H - gridTop - bottomReserve - 12);
const cell = Math.max(24, Math.min(
  (availW - gap * (COLS - 1)) / COLS,
  (availH - gap * (ROWS - 1)) / ROWS
));
const gridW = COLS * cell + gap * (COLS - 1);
const gridX = W / 2 - gridW / 2;

const cells = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const x = gridX + c * (cell + gap);
    const y = gridTop + r * (cell + gap);
    const i = r * COLS + c;
    cells.push(`<div class="cell" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${cell.toFixed(1)}px;height:${cell.toFixed(1)}px;border-radius:${Math.min(12, cell * 0.22).toFixed(1)}px">${grid[i]}</div>`);
  }
}

const listTop = gridTop + ROWS * cell + (ROWS - 1) * gap + 12;

// 章节名按可用宽度等比收字号（与 game.js 里 measureTextCached 收字号同一规则）
const chapText = `${book.title} · ${chapter.name}`;
let chapFs = Math.min(15, W * 0.038);
const estW = [...chapText].reduce((s, ch) => s + (/[\u4e00-\u9fa5]/.test(ch) ? chapFs : chapFs * 0.55), 0);
if (estW > W - 96) chapFs = Math.max(10, chapFs * (W - 96) / estW);
const listHtml = targets.map((t) =>
  `<div class="item"><b>${t.cn}</b><span>${t.en}</span></div>`).join('');

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>字母连连 6 列 × 8 行</title>
<style>
  html,body{width:${W}px;height:${H}px;margin:0;overflow:hidden;
    background:linear-gradient(180deg,#fdf6ec 0%,#f7efe2 100%);
    font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .title{position:absolute;top:${Math.round(H * 0.09) - 14}px;left:0;width:100%;text-align:center;
    font:700 ${Math.min(30, W * 0.08)}px sans-serif;color:#5a2d00}
  .sub{position:absolute;top:${Math.round(H * 0.145) - 9}px;left:0;width:100%;text-align:center;
    font:${Math.min(17, W * 0.042)}px sans-serif;color:#8a5a2b}
  .chap{position:absolute;top:${Math.round(H * 0.185) - 8}px;left:0;width:100%;text-align:center;
    font:${chapFs.toFixed(1)}px sans-serif;color:#8a5a2b;white-space:nowrap}
  .grid{position:absolute;left:0;top:0;width:100%;height:100%}
  .cell{position:absolute;background:#fff;border:1.5px solid rgba(120,80,40,.18);
    display:flex;align-items:center;justify-content:center;
    font:700 ${Math.min(30, cell * 0.56)}px "Andika","Segoe UI",sans-serif;color:#5a2d00;box-sizing:border-box}
  .list{position:absolute;left:16px;top:${listTop.toFixed(1)}px;width:${W - 32}px;
    display:grid;grid-template-columns:1fr 1fr;gap:6px 8px}
  .item{display:flex;align-items:center;justify-content:space-between;gap:6px;
    background:#fff;border:1px solid rgba(120,80,40,.14);border-radius:10px;
    padding:6px 10px;font-size:14px;color:#5a2d00}
  .item b{font-weight:600}
  .item span{font-size:12.5px;color:#b06a2b}
  .cap{position:absolute;left:0;bottom:6px;width:100%;text-align:center;font-size:11.5px;color:#9ca3af}
</style></head>
<body>
  <div class="title">字母连连</div>
  <div class="sub">横 / 竖 / 转弯连成单词</div>
  <div class="chap">${chapText}</div>
  <div class="grid">${cells.join('')}</div>
  <div class="list">${listHtml}</div>
  <div class="cap">${ROWS} 行 × ${COLS} 列 = ${ROWS * COLS} 格 · 本局 ${targets.length} 个词占 ${occupied.size} 格 · 每格 ${cell.toFixed(0)}px</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-link.html'), html, 'utf8');
console.log('已写入 docs/preview-link.html（' + ROWS + ' 行 × ' + COLS + ' 列，' + targets.length + ' 词占 ' + occupied.size + ' 格）');
