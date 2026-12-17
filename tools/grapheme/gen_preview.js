// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/gen_preview.js
// 生成 docs/preview-grapheme.html：把「音图视觉切分」的排版结果画成静态预览页，
// 用和 game.js 相同的字号/间距算法，方便不开开发者工具也能看效果、调参。
// 用法：node tools/grapheme/split.js && node tools/grapheme/gen_preview.js
//       （可选）用无头浏览器截图："msedge --headless=new --screenshot=... file:///..."

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));

const pick = en => rows.find(r => r.en.toLowerCase() === en);
const SAMPLE = ['bird', 'thirteen', 'butterfly', 'grandmother', 'apple', 'teacher', 'favourite', 'one'];
const data = {};
SAMPLE.forEach(en => {
  const r = pick(en);
  if (!r) return;
  data[en] = { chunks: r.mode === 'grapheme' ? r.chunks : [en], cn: r.cn || '', mode: r.mode };
});

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>音图视觉切分 · 预览</title>
<style>
  body { margin:0; background:#fff7ee; font-family:-apple-system,"Microsoft YaHei",sans-serif; }
  canvas { display:block; }
</style></head>
<body>
<canvas id="c" width="750" height="1160" style="width:375px;height:580px"></canvas>
<script>
const DATA = ${JSON.stringify(data)};
const c = document.getElementById('c');
const ctx = c.getContext('2d');
ctx.scale(2, 2);                      // 750 宽画布按 375 逻辑宽绘制（等同 2 倍图）
const W = 375;

// —— 与 utils/grapheme.js 同构：块长决定边界，字符取原词
function unitsOf(word) {
  const d = DATA[word.toLowerCase()];
  const w = word;
  const chunks = d ? d.chunks : null;
  if (!chunks || chunks.join('') !== w.toLowerCase()) {
    return Array.from(w).map(ch => ({ ch, chunkStart: false }));
  }
  const out = []; let p = 0;
  chunks.forEach((ck, ci) => {
    const flag = ci > 0 && (ck.length > 1 || chunks[ci - 1].length > 1);
    for (let i = 0; i < ck.length; i++) { out.push({ ch: w[p], chunkStart: i === 0 && flag }); p++; }
  });
  return out;
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ============ 上半：全部单词查阅（列表行） ============
ctx.fillStyle = '#b06a2b';
ctx.font = 'bold 13px sans-serif';
ctx.fillText('全部单词查阅 · 按读音块排版', 16, 22);

let y = 34;
${'' /* 行高 66，与游戏里 rowH 接近 */}
const list = ['bird', 'thirteen', 'butterfly', 'grandmother', 'apple', 'teacher'];
list.forEach((en, idx) => {
  const rowH = 66, rx = 16, rw = W - 32;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  roundRect(rx, y, rw, rowH, 14); ctx.fill();

  const btnSize = 34, btnGap = 12;
  const textRight = W - 32 - (btnSize * 2 + btnGap + 8);
  const maxTextW = textRight - (rx + 16);
  const units = unitsOf(en);
  let enFont = Math.min(24, W * 0.062);
  const gapOf = f => Math.max(2, f * 0.22);
  const widthOf = (u, g) => u.reduce((s, x) => s + ctx.measureText(x.ch).width, 0)
    + u.filter(x => x.chunkStart).length * g;
  while (enFont > 14 && widthOf(units, gapOf(enFont)) > maxTextW) enFont -= 1;
  ctx.font = 'bold ' + enFont + 'px sans-serif';
  ctx.textBaseline = 'middle';
  let chunkGap = gapOf(enFont);
  if (widthOf(units, chunkGap) > maxTextW) chunkGap = 0;

  let cx = rx + 16;
  units.forEach((u, k) => {
    if (u.chunkStart && k > 0) {
      cx += chunkGap;
      ctx.fillStyle = 'rgba(46,125,50,0.30)';
      ctx.beginPath();
      ctx.arc(cx - chunkGap / 2, y + 22 + enFont * 0.30, Math.max(1.2, enFont * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2e7d32';
    ctx.fillText(u.ch, cx, y + 22);
    cx += ctx.measureText(u.ch).width;
  });

  // 右侧两个按钮（示意，不交互）
  const btnY = y + (rowH - btnSize) / 2;
  const readR = { x: W - 32 - btnSize, y: btnY, w: btnSize, h: btnSize };
  const speakR = { x: readR.x - btnGap - btnSize, y: btnY, w: btnSize, h: btnSize };
  ctx.fillStyle = '#ff7a18';
  ctx.beginPath(); ctx.arc(speakR.x + 17, speakR.y + 17, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🔊', speakR.x + 17, speakR.y + 18);
  ctx.fillStyle = '#1e88e5';
  roundRect(readR.x, readR.y, 34, 34, 9); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('ABC', readR.x + 17, readR.y + 18);
  ctx.textAlign = 'left';

  // 中文
  ctx.fillStyle = '#8a5a2b';
  ctx.font = '15px sans-serif';
  ctx.fillText((DATA[en] || {}).cn || '', rx + 16, y + 43);
  y += 74;
});

// ============ 下半：拼写页输入区（四线三格） ============
y += 6;
ctx.fillStyle = '#b06a2b';
ctx.font = 'bold 13px sans-serif';
ctx.fillText('听音拼单词 · 输入区（已输入 butterfly）', 16, y);
y += 14;

const boxW = Math.min(360, W - 60), lineGap = 22, pad = 16;
const boxH = lineGap * 3 + pad * 2, boxX = W / 2 - boxW / 2, boxY = y;
ctx.fillStyle = 'rgba(255,255,255,0.97)';
roundRect(boxX, boxY, boxW, boxH, 20); ctx.fill();
ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,122,24,0.5)';
roundRect(boxX, boxY, boxW, boxH, 20); ctx.stroke();

const lineY = [0, 1, 2, 3].map(k => boxY + pad + k * lineGap);
for (let k = 0; k < 4; k++) {
  ctx.beginPath(); ctx.moveTo(boxX + 10, lineY[k]); ctx.lineTo(boxX + boxW - 10, lineY[k]);
  ctx.lineWidth = (k === 1 || k === 2) ? 1 : 1.5;
  ctx.strokeStyle = (k === 1 || k === 2) ? 'rgba(90,150,210,0.35)' : 'rgba(90,150,210,0.6)';
  ctx.stroke();
}

const input = 'butterfly';
const starts = new Set(); { let i = 0; (DATA[input].chunks || []).forEach((c, ci) => { if (ci > 0) starts.add(i); i += c.length; }); }
const fz = 40;                        // 预览用固定字号（游戏里按字体 x-height 校准，截图环境算不准）
ctx.font = fz + 'px sans-serif';
ctx.textBaseline = 'alphabetic';
const adv = Array.from(input).map(ch => ctx.measureText(ch).width);
const lettersW = adv.reduce((a, b) => a + b, 0);
const sepCount = starts.size;
let stepGap = fz * 0.12, sepGap = fz * 0.30;
const avail = boxW - 20;
const rawGaps = stepGap * (input.length - 1) + sepGap * sepCount;
if (lettersW + rawGaps > avail && rawGaps > 0) {
  const k = Math.max(0, (avail - lettersW) / rawGaps);
  stepGap *= k; sepGap *= k;
}
const totalW = lettersW + stepGap * (input.length - 1) + sepGap * sepCount;
let x = W / 2 - totalW / 2;
for (let i = 0; i < input.length; i++) {
  ctx.fillStyle = '#5a2d00';
  ctx.fillText(input[i], x + adv[i] / 2, lineY[2]);
  const gapAfter = stepGap + (starts.has(i + 1) ? sepGap : 0);
  if (starts.has(i + 1) && sepGap > 2) {
    ctx.fillStyle = 'rgba(90,45,0,0.20)';
    ctx.beginPath();
    ctx.arc(x + adv[i] + gapAfter / 2, (lineY[1] + lineY[2]) / 2, Math.max(1.5, fz * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
  x += adv[i] + gapAfter;
}

// 图例
ctx.fillStyle = '#8a7a6a';
ctx.font = '12px sans-serif';
ctx.fillText('块之间的淡点 = 读音块边界：but·ter·fly / b·ir·d / th·ir·t·ee·n', 16, boxY + boxH + 26);
</script>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-grapheme.html'), html, 'utf8');
console.log('已写入 docs/preview-grapheme.html');
