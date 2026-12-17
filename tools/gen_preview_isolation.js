// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_isolation.js
// 预览「块隔离」现在只出现在一处：整体认读模式的拼写输入栏。
//   查词页 / 闪卡页 / 结果弹框：一律不隔离（字母等距）
//   整体认读输入栏：按认读体隔离（mo | th | er）
// 用法：node tools/gen_preview_isolation.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const G = require(path.join(ROOT, 'utils/grapheme'));
const sight = require(path.join(ROOT, 'utils/sight'));

// 每屏：标题 + 若干行 { word, mode, chips }
const panels = [
  {
    title: '查词页 · 单词列表',
    sub: '不隔离：整词与可拼词都一行等距排开（例外块仍保留琥珀色）',
    rows: [
      { word: 'mother', note: '整体认读词 → 不隔离' },
      { word: 'school', note: '可拼词 → 例外块仍标色，但不隔离' },
      { word: 'the', note: '整体认读词 → 不隔离' },
      { word: 'grandmother', note: '可拼词 → 一行等距' },
    ],
  },
  {
    title: '整体认读闪卡',
    sub: '不隔离：整词一次看完，不做块切分',
    big: 'mother',
    bigNote: 'mo·th·er 的认读体不再画出来',
  },
  {
    title: '结果弹框',
    sub: '不隔离：四线格里一个词完整排开，不打块间距也不打点',
    dialog: 'school',
  },
  {
    title: '整体认读 · 拼写输入栏',
    sub: '唯一隔离处：按认读体一块一块隔开，拼到哪块看得见边界',
    input: 'mother',
    inputNote: '认读体 mo | th | er',
  },
];

const data = panels.map((p) => {
  const out = Object.assign({}, p);
  if (p.rows) {
    out.rows = p.rows.map((r) => ({
      word: r.word,
      note: r.note,
      units: G.glyphUnits(r.word).map((u) => ({ ch: u.ch, chunkStart: false, exc: u.exc })),
    }));
  }
  if (p.big) out.bigUnits = G.glyphUnits(p.big).map((u) => ({ ch: u.ch, chunkStart: false, exc: u.exc }));
  if (p.dialog) out.dialogUnits = G.glyphUnits(p.dialog).map((u) => ({ ch: u.ch, chunkStart: false, exc: u.exc }));
  if (p.input) {
    const st = sight.unitStartSet(p.input) || new Set();
    out.inputStarts = Array.from(st);
    out.inputUnits = Array.from(p.input).map((ch, i) => ({ ch: ch, sep: st.has(i) }));
  }
  return out;
});

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>块隔离范围 · 预览</title>
<style>
  html,body{width:390px;margin:0;background:#fff7ee;font-family:-apple-system,"Microsoft YaHei",sans-serif;}
  canvas{display:block;}
</style></head>
<body>
<canvas id="c" width="780" height="2060" style="width:390px;height:1030px"></canvas>
<script>
const DATA = ${JSON.stringify(data)};
const c = document.getElementById('c');
const ctx = c.getContext('2d');
ctx.scale(2, 2);
const W = 390, PAD = 20;

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawWord(word, units, x, y, fz, gap, color, dotColor) {
  let cx = x;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.chunkStart && i > 0 && gap > 0) {
      if (dotColor) {
        ctx.fillStyle = dotColor;
        ctx.beginPath(); ctx.arc(cx - gap * 0.5, y - fz * 0.28, Math.max(1.4, fz * 0.055), 0, Math.PI * 2); ctx.fill();
      }
      cx += gap;
    }
    ctx.fillStyle = u.exc ? '#c2410c' : color;
    ctx.fillText(u.ch, cx, y);
    cx += ctx.measureText(u.ch).width;
  }
  return cx - x;
}

ctx.fillStyle = '#fff7ee'; ctx.fillRect(0, 0, W, 1030);
ctx.fillStyle = '#5a2d00'; ctx.font = 'bold 20px -apple-system,"Microsoft YaHei"';
ctx.fillText('块隔离只剩一处', PAD, 42);
ctx.fillStyle = '#9a7654'; ctx.font = '12px -apple-system,"Microsoft YaHei"';
ctx.fillText('只有整体认读的拼写输入栏按认读体隔开，其余场景全部等距', PAD, 64);

let y = 82;
DATA.forEach(function (p) {
  const cardH = p.rows ? 38 + p.rows.length * 46 + 8 : 122;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  roundRect(PAD, y, W - PAD * 2, cardH, 14); ctx.fill();

  ctx.fillStyle = '#5a2d00'; ctx.font = 'bold 15px -apple-system,"Microsoft YaHei"';
  ctx.fillText(p.title, PAD + 14, y + 24);
  ctx.fillStyle = 'rgba(154,118,84,0.85)'; ctx.font = '11px -apple-system,"Microsoft YaHei"';
  ctx.fillText(p.sub, PAD + 14, y + 42);

  if (p.rows) {
    let ry = y + 66;
    p.rows.forEach(function (r) {
      ctx.font = 'bold 26px -apple-system,"Microsoft YaHei"';
      drawWord(r.word, r.units, PAD + 16, ry + 20, 26, 0, '#2e7d32', null);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(154,118,84,0.9)'; ctx.font = '11px -apple-system,"Microsoft YaHei"';
      ctx.fillText(r.note, W - PAD - 14, ry + 18);
      ctx.textAlign = 'left';
      ry += 46;
    });
  } else if (p.big) {
    ctx.font = 'bold 48px -apple-system,"Microsoft YaHei"';
    const w = 48 * p.big.length * 0.56;
    drawWord(p.big, p.bigUnits, W / 2 - w / 2, y + 86, 48, 0, '#2e7d32', null);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(154,118,84,0.85)'; ctx.font = '11px -apple-system,"Microsoft YaHei"';
    ctx.fillText(p.bigNote, W / 2, y + 108);
    ctx.textAlign = 'left';
  } else if (p.dialog) {
    // 四线格
    const gx = PAD + 16, gy = y + 56, gw = W - PAD * 2 - 32, gh = 62;
    ctx.strokeStyle = 'rgba(90,150,210,0.5)'; ctx.lineWidth = 1.2;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath(); ctx.moveTo(gx, gy + 8 + k * 15.3); ctx.lineTo(gx + gw, gy + 8 + k * 15.3); ctx.stroke();
    }
    ctx.font = 'bold 30px -apple-system,"Microsoft YaHei"';
    const pw = 30 * p.dialog.length * 0.56;
    drawWord(p.dialog, p.dialogUnits, gx + gw / 2 - pw / 2, gy + 8 + 15.3 * 2, 30, 0, '#5a2d00', null);
  } else if (p.input) {
    const gx = PAD + 16, gy = y + 58, gw = W - PAD * 2 - 32, gh = 62;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundRect(gx, gy, gw, gh, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(90,150,210,0.45)'; ctx.lineWidth = 1.2;
    roundRect(gx, gy, gw, gh, 10); ctx.stroke();
    ctx.font = 'bold 30px -apple-system,"Microsoft YaHei"';
    let ix = gx + 16;
    p.inputUnits.forEach(function (u) {
      if (u.sep) {
        // 隔离：块之间一条极淡竖线 + 留白
        ctx.strokeStyle = 'rgba(90,150,210,0.28)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(ix - 5, gy + 12); ctx.lineTo(ix - 5, gy + gh - 12); ctx.stroke();
        ix += 10;
      }
      ctx.fillStyle = '#5a2d00';
      ctx.fillText(u.ch, ix, gy + gh * 0.66);
      ix += ctx.measureText(u.ch).width;
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(194,65,12,0.9)'; ctx.font = '11px -apple-system,"Microsoft YaHei"';
    ctx.fillText(p.inputNote, W - PAD - 14, y + cardH - 8);
    ctx.textAlign = 'left';
  }
  y += cardH + 12;
});

ctx.fillStyle = '#9a7654'; ctx.font = '11px -apple-system,"Microsoft YaHei"';
ctx.fillText('数据：glyphUnits() 无块间距；sight.unitStartSet() 只在整词输入栏生效', PAD, y + 14);
</script>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-isolation.html'), html, 'utf8');
console.log('已写入 docs/preview-isolation.html');
console.log('mother 认读体边界下标:', JSON.stringify(data[3].inputStarts));
console.log('mother 音图块:', JSON.stringify(G.wordChunksOf('mother')));
