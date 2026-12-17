// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_dot.js
// 生成 docs/preview-dot.html：字母点点（找字母 · 字母点点）一屏
//   固定 5 列 × 6 行 = 30 格，格子大小按可用宽高算，与 game.js 的 dotFillScreen 几何一致。
//   纯 HTML/CSS 复刻，只用于看版式疏密，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const W = 375, H = 812;
const SAFE_TOP = 44;          // iPhone 刘海机型安全区
const TOP_RESERVE = 158;
const BOTTOM_PAD = 12;

const cols = 5, rows = 6;
const availH = H - TOP_RESERVE - BOTTOM_PAD;
const cell = Math.min((W * 0.94) / cols, (availH * 0.94) / rows);
const total = cols * rows;
const K = 10;                                   // 预览固定 10 种，实际是 8~14 随机
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const pool = LETTERS.slice(0, K).split('');
const counts = pool.map(() => 1);
let rem = total - K;
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
while (rem-- > 0) counts[Math.floor(rnd() * K)]++;
const flat = [];
pool.forEach((ch, i) => { for (let c = 0; c < counts[i]; c++) flat.push(ch); });
// 简单洗牌
for (let i = flat.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [flat[i], flat[j]] = [flat[j], flat[i]];
}

const gridW = cols * cell;
const offX = (W - gridW) / 2;
const offY = TOP_RESERVE + (availH - rows * cell) / 2;
const size = cell * 0.42;

const cellsHtml = flat.map((ch, idx) => {
  const col = idx % cols, row = Math.floor(idx / cols);
  const cx = offX + col * cell + cell / 2;
  const cy = offY + row * cell + cell / 2;
  const display = rnd() < 0.5 ? ch : ch.toLowerCase();
  const r = Math.min(14, size).toFixed(1);
  return `<div class="cell" style="left:${(cx - size).toFixed(1)}px;top:${(cy - size).toFixed(1)}px;` +
    `width:${(size * 2).toFixed(1)}px;height:${(size * 2).toFixed(1)}px;border-radius:${r}px;` +
    `font-size:${Math.round(size * 1.05)}px">${display}</div>`;
}).join('');

const hearts = Array.from({ length: 3 }, (_, i) => i < 3 ? '❤' : '♡').join('');

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>字母点点 5 列 × 6 行</title>
<style>
  html,body{width:${W}px;height:${H}px;margin:0;overflow:hidden;
    background:linear-gradient(180deg,#fdf6ec 0%,#f7efe2 100%);
    font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .hud{position:absolute;left:0;top:0;width:100%}
  .score{position:absolute;left:0;width:100%;top:${40 + SAFE_TOP - 18}px;text-align:center;
    font:700 36px/1 sans-serif;color:#ff7a18}
  .time{position:absolute;left:0;width:100%;top:${80 + SAFE_TOP - 11}px;text-align:center;
    font:700 22px/1 sans-serif;color:#8a5a2b}
  .lives{position:absolute;left:0;width:100%;top:${108 + SAFE_TOP - 10}px;text-align:center;
    font-size:16px;line-height:1;color:#e74c3c;letter-spacing:6px}
  .bar{position:absolute;left:30px;top:${134 + SAFE_TOP}px;width:${W - 60}px;height:10px;
    background:rgba(255,255,255,.5);border-radius:5px;overflow:hidden}
  .bar i{display:block;height:100%;width:72%;background:#ff7a18;border-radius:5px}
  .exit{position:absolute;left:20px;top:${16 + SAFE_TOP}px;width:84px;height:44px;border-radius:22px;
    background:rgba(255,255,255,.85);border:1.5px solid rgba(192,57,43,.5);
    display:flex;align-items:center;justify-content:center;font:700 24px sans-serif;color:#c0392b}
  .cell{position:absolute;background:#fff;border:2px solid rgba(120,80,40,.18);color:#5a2d00;
    display:flex;align-items:center;justify-content:center;box-sizing:border-box;
    font-weight:700;font-family:"Andika","Segoe UI",sans-serif}
  .cap{position:absolute;left:0;bottom:6px;width:100%;text-align:center;font-size:11.5px;color:#9ca3af}
</style></head>
<body>
  <div class="hud">
    <div class="score">得分 12</div>
    <div class="time">剩余 43 秒</div>
    <div class="lives">${hearts}</div>
    <div class="bar"><i></i></div>
  </div>
  <div class="exit">退出</div>
  ${cellsHtml}
  <div class="cap">${rows} 行 × ${cols} 列 = ${total} 格 · 每格 ${(cell).toFixed(0)}px · 字母 ${(size * 2).toFixed(0)}px 方块 · ${K} 种字母（实际 8~14 随机）</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-dot.html'), html, 'utf8');
console.log('已写入 docs/preview-dot.html（' + rows + ' 行 × ' + cols + ' 列 = ' + total + ' 格，格子 ' + cell.toFixed(1) + 'px）');
