// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/gen_preview_whole_split.js
// 预览：整体认读词（97 条）现在也有了「结构切分」。
// 有块结构的按读音块排版（b · ir · d 那种），切不出有效块的退回逐字母。
// 用法：node tools/grapheme/gen_preview_whole_split.js

const fs = require('fs');
const path = require('path');
const G = require('../../utils/grapheme');

const ROOT = path.resolve(__dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));
const whole = rows.filter((r) => r.mode === 'whole');
const SAMPLE = ['the', 'this', 'come', 'mother', 'eye', 'one', 'two', 'bookshelf', 'everyone', 'listen', 'guess', 'orange'];

const data = SAMPLE.map((en) => {
  const r = whole.find((x) => x.en.toLowerCase() === en);
  const units = G.glyphUnits(en);
  const chunks = G.wordChunksOf(en);
  return {
    en: en,
    cn: r ? r.cn : '',
    reason: r ? r.reason : '',
    chunks: chunks ? chunks.map((c) => c.t) : null,
    splits: (r && r.splits) || null,
    units: units,
  };
});

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>整体认读词的结构切分 · 预览</title>
<style>
  html,body{width:390px;margin:0;background:#fff7ee;font-family:-apple-system,"Microsoft YaHei",sans-serif;}
  canvas{display:block;}
</style></head>
<body>
<canvas id="c" width="780" height="2160" style="width:390px;height:1080px"></canvas>
<script>
const DATA = ${JSON.stringify(data)};
const c = document.getElementById('c');
const ctx = c.getContext('2d');
ctx.scale(2, 2);
const W = 390, PAD = 22;

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

ctx.fillStyle = '#fff7ee'; ctx.fillRect(0, 0, W, 1080);
ctx.fillStyle = '#5a2d00'; ctx.font = 'bold 21px -apple-system,"Microsoft YaHei"';
ctx.fillText('整体认读词，也能看出结构', PAD, 44);
ctx.fillStyle = '#9a7654'; ctx.font = '13px -apple-system,"Microsoft YaHei"';
ctx.fillText('发音例外 ≠ 切不动：拼写边界照样画，只是不标例外色', PAD, 68);

const rowH = 76;
let y = 92;
DATA.forEach((d) => {
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  roundRect(PAD, y, W - PAD * 2, rowH - 8, 14); ctx.fill();

  // 词：按块排版，块间留白 + 淡点
  const fz = 30;
  ctx.font = 'bold ' + fz + 'px -apple-system,"Microsoft YaHei"';
  const gap = fz * 0.24;
  let x = PAD + 16;
  const baseY = y + 34;
  d.units.forEach((u) => {
    if (u.chunkStart) {
      ctx.fillStyle = 'rgba(140,100,60,0.42)';
      ctx.beginPath(); ctx.arc(x - gap * 0.5, baseY - fz * 0.28, 1.9, 0, Math.PI * 2); ctx.fill();
      x += gap;
    }
    ctx.fillStyle = '#5a2d00';
    ctx.fillText(u.ch, x, baseY);
    x += ctx.measureText(u.ch).width;
  });

  // 右：块结构 / 未切
  ctx.textAlign = 'right';
  ctx.font = '12px -apple-system,"Microsoft YaHei"';
  if (d.chunks && d.chunks.some((c) => c.length > 1)) {
    ctx.fillStyle = '#8a5a1e';
    ctx.fillText(d.chunks.join(' · '), W - PAD - 16, baseY - 4);
  } else if (d.splits && d.splits.length >= 2 && d.splits.every((c) => c.length === 1)) {
    ctx.fillStyle = 'rgba(90,45,0,0.42)';
    ctx.fillText('块=单个字母，显示同逐字母', W - PAD - 16, baseY - 4);
  } else {
    ctx.fillStyle = 'rgba(90,45,0,0.38)';
    ctx.fillText('逐字母', W - PAD - 16, baseY - 4);
  }
  ctx.textAlign = 'left';

  // 左：中文 + 原因
  ctx.font = '12px -apple-system,"Microsoft YaHei"';
  ctx.fillStyle = '#9a7654';
  const cn = d.cn.length > 14 ? d.cn.slice(0, 14) + '…' : d.cn;
  ctx.fillText(cn, PAD + 16, y + 62);
  if (d.reason) {
    ctx.fillStyle = 'rgba(154,118,84,0.62)';
    ctx.font = '11px -apple-system,"Microsoft YaHei"';
    ctx.textAlign = 'right';
    ctx.fillText(d.reason.length > 22 ? d.reason.slice(0, 22) + '…' : d.reason, W - PAD - 16, y + 62);
    ctx.textAlign = 'left';
  }
  y += rowH;
});

ctx.fillStyle = '#9a7654'; ctx.font = '12px -apple-system,"Microsoft YaHei"';
ctx.fillText('49 条有块结构；bookshelf 等切出词零件的退逐字母', PAD, y + 40);
</script>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-whole-split.html'), html, 'utf8');
console.log('已写入 docs/preview-whole-split.html');
data.forEach((d) => console.log('  ' + d.en.padEnd(10) + (d.chunks ? d.chunks.join('·') : '（逐字母）')));
