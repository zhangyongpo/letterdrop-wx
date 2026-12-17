// tools/gen_preview_modes.js
// 二级页（选择练习模式）高度压缩对照：旧 91/108 → 新 84/91
// → docs/preview-modes.html
// 几何与 game.js 的 drawSpellMode 一致：375×812，cardW = min(360, W-80)，全宽 gap 9 / 半宽 colGap 12 / rowGap 11
// 用法：node tools/gen_preview_modes.js

const fs = require('fs');
const path = require('path');

const MODES_FULL = [
  ['单词拼写', '听音 / 看中文，拼出单词'],
  ['拼写 · 整体认读', '长词、难词按读音块一块一块拼'],
  ['单词听写', '按节奏听发音，写单词'],
  ['全部单词', '浏览本单元所有单词'],
];
const MODES_TILE = [
  ['单词对对碰', '英中配对消除'],
  ['字母连连', '拖动字母连成词'],
  ['错词本', '错的词集中练'],
  ['认读闪卡', '整词多见面'],
];

// 覆盖在 game.js 里改的两个值，方便对照
function geom(cardH, tileRatio, gap, rowGap, topY) {
  const W = 375, H = 812;
  const cardW = Math.min(360, W - 80);
  const colGap = 12;
  const tileW = (cardW - colGap) / 2;
  const tileH = cardH * tileRatio;
  const avail = H - topY - 20;
  const stackH = 4 * cardH + gap * 4.4 + 2 * tileH + rowGap;
  const startY = topY + Math.max(0, Math.floor((avail - stackH) * 0.15));
  return { W, H, cardW, tileW, cardH, tileH, gap, colGap, rowGap, startY };
}

function phone(title, cap, g) {
  const w = (t, s, h, cls) => `<div class="card ${cls}" style="height:${h}px">`
    + `<div class="t">${t}</div><div class="s">${s}</div></div>`;
  let y = g.startY;
  const full = MODES_FULL.map((m) => {
    const el = w(m[0], m[1], g.cardH, 'full');
    y += g.cardH + g.gap;
    return el;
  }).join('');
  y += Math.round(g.gap * 0.4);
  const tiles = MODES_TILE.map((m) => w(m[0], m[1], g.tileH, 'tile')).join('');
  const rowsTop = y;
  const rest = g.H - (rowsTop + 2 * g.tileH + g.rowGap) - 20;
  return `<div class="col">
  <div class="cap">${cap}</div>
  <div class="phone" style="height:${g.H - 50}px">
    <div class="hdr"><div class="h">${title}</div></div>
    <div class="body" style="padding-top:${Math.round(g.startY - 96)}px">
      <div class="stack" style="gap:${g.gap}px;margin-bottom:${Math.round(g.gap * 0.4)}px">${full}</div>
      <div class="tiles" style="gap:${g.rowGap}px ${g.colGap}px;width:${g.cardW}px">
        ${tiles}
      </div>
      <div class="note">末卡底边 ≈ ${Math.round(g.startY + 4 * g.cardH + g.gap * 4.4 + 2 * g.tileH + g.rowGap)} / 820 · 余白 ${Math.max(0, Math.round(rest))}px</div>
    </div>
  </div>
</div>`;
}

const oldG = geom(91, 1.18, 8, 10, 812 * 0.205);
const newG = geom(84, 1.08, 9, 11, 812 * 0.15);

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>二级页高度对照</title>
<style>
body{margin:0;padding:20px 24px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
h1{font-size:17px;margin:0 0 6px;color:#374151;font-weight:600}
h2{font-size:12px;margin:0 0 16px;color:#9ca3af;font-weight:400}
.wrap{display:flex;gap:24px;align-items:flex-start}
.col{width:375px}
.cap{font-size:12px;color:#6b7280;margin:0 0 6px 2px}
.cap b{color:#b45309}
.phone{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:12px;box-sizing:border-box;
       box-shadow:0 2px 10px rgba(0,0,0,.08);display:flex;flex-direction:column;overflow:hidden}
.hdr{height:74px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px}
.h{font-size:26px;color:#5a2d00}
.body{padding:0 40px}
.stack{display:flex;flex-direction:column}
.tiles{display:grid;grid-template-columns:1fr 1fr;margin-top:0}
.card{background:#ff7a18;border-radius:16px;display:flex;flex-direction:column;justify-content:center;
      padding:0 20px;box-sizing:border-box;box-shadow:0 2px 6px rgba(200,90,10,.18)}
.card.tile{padding:0 14px}
.card .t{color:#fff;font-size:20px;line-height:1.15}
.card .s{color:#ffe6d0;font-size:12px;margin-top:4px}
.card.tile .t{font-size:17px}
.note{font-size:11px;color:#a58a6d;margin-top:10px}
</style></head><body>
<h1>二级页（选择练习模式）：卡片高度压缩</h1>
<h2>全宽卡 91 → 84，半宽小卡 108 → 91；八张卡整体轻一档，底部余白仍是可控的 20px 以内</h2>
<div class="wrap">
${phone('选择练习模式', `旧版：全宽 <b>91px</b> / 半宽 <b>108px</b>`, oldG)}
${phone('选择练习模式', `新版：全宽 <b>84px</b> / 半宽 <b>91px</b>`, newG)}
</div>
</body></html>`;

const out = path.join(__dirname, '..', 'docs', 'preview-modes.html');
fs.writeFileSync(out, html, 'utf8');
console.log('模式页预览 → docs/preview-modes.html  旧 ' + Math.round(oldG.cardH) + '/' + Math.round(oldG.tileH)
  + ' · 新 ' + Math.round(newG.cardH) + '/' + Math.round(newG.tileH));
