// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_flash.js
// 生成「认读闪卡」离线预览页（docs/preview-flash.html）：四张卡竖排，核对排版与例外块配色。
// 用法：
//   node tools/grapheme/split.js && node tools/grapheme/gen_table.js && node tools/gen_preview_flash.js
//   & "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --hide-scrollbars `
//     --screenshot="docs/preview-flash.png" --window-size=375,2668 --force-device-scale-factor=1 `
//     "file:///D:/code/letterdrop-wx/docs/preview-flash.html"

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SPLIT = require(path.join(ROOT, 'data/grapheme_split'));

// 预览用的几张卡：例外块（school / nice）、纯音图（bird）、整体认读（the）
const CARDS = [
  { en: 'school', cn: '学校' },
  { en: 'nice', cn: '美好的' },
  { en: 'bird', cn: '鸟' },
  { en: 'the', cn: '这（那）个' }
];

const data = {};
CARDS.forEach(function (c) {
  const v = SPLIT[c.en.toLowerCase()];
  if (v) data[c.en.toLowerCase()] = { chunks: String(v).split('|') };
});

const PAGE_JS = [
  'var W = 375, H = 667;',
  'var ctx = document.getElementById("c").getContext("2d");',
  'var DATA = __DATA__;',
  'var CARDS = __CARDS__;',
  'function unitsOf(word) {',
  '  var d = DATA[word.toLowerCase()];',
  '  var chunks = d ? d.chunks : null;',
  '  var plain = chunks ? chunks.map(function (c) { return c.replace("^", ""); }).join("") : null;',
  '  if (!chunks || plain !== word.toLowerCase()) {',
  '    return word.split("").map(function (ch) { return { ch: ch, chunkStart: false, exc: false }; });',
  '  }',
  '  var out = [], p = 0;',
  '  chunks.forEach(function (ck, ci) {',
  '    var exc = ck.charAt(0) === "^";',
  '    var t = exc ? ck.slice(1) : ck;',
  '    var prev = ci > 0 ? chunks[ci - 1].replace("^", "") : "";',
  '    var flag = ci > 0 && (t.length > 1 || prev.length > 1);',
  '    for (var i = 0; i < t.length; i++) { out.push({ ch: word.charAt(p), chunkStart: i === 0 && flag, exc: exc }); p++; }',
  '  });',
  '  return out;',
  '}',
  'function roundRect(x, y, w, h, r) {',
  '  ctx.beginPath(); ctx.moveTo(x + r, y);',
  '  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);',
  '  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();',
  '}',
  'function pill(x, y, w, h, bg, fg, label, fz) {',
  '  ctx.fillStyle = bg; roundRect(x, y, w, h, h / 2); ctx.fill();',
  '  ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle";',
  '  ctx.font = "bold " + fz + "px sans-serif"; ctx.fillText(label, x + w / 2, y + h / 2);',
  '}',
  'function speaker(x, y, s) {',
  '  ctx.fillStyle = "#ff7a18"; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); ctx.fill();',
  '  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.16, 0, Math.PI * 2); ctx.fill();',
  '}',
  'function card(en, cn) {',
  '  ctx.fillStyle = "#fdf1e0"; ctx.fillRect(0, 0, W, H);',
  '  ctx.textBaseline = "middle"; ctx.textAlign = "center";',
  '  ctx.fillStyle = "#5a2d00"; ctx.font = "bold 30px sans-serif"; ctx.fillText("认读闪卡", W / 2, 56);',
  '  ctx.fillStyle = "#8a5a2b"; ctx.font = "16px sans-serif"; ctx.fillText("1 / 12", W / 2, 84);',
  '  var c = { x: 22, y: 113, w: W - 44, h: 200 };',
  '  ctx.fillStyle = "rgba(255,255,255,0.96)"; roundRect(c.x, c.y, c.w, c.h, 22); ctx.fill();',
  '  var fz = 54, maxW = W - 110, units = unitsOf(en);',
  '  function widthOf(u, g) {',
  '    var w = 0, gaps = 0;',
  '    u.forEach(function (x) { w += ctx.measureText(x.ch).width; if (x.chunkStart) gaps++; });',
  '    return w + gaps * g;',
  '  }',
  '  ctx.font = "bold " + fz + "px sans-serif";',
  '  while (fz > 26 && widthOf(units, fz * 0.15) > maxW) { fz -= 2; ctx.font = "bold " + fz + "px sans-serif"; }',
  '  var gap = Math.max(2, fz * 0.15), x = W / 2 - widthOf(units, gap) / 2, cy = c.y + c.h * 0.40;',
  '  ctx.textAlign = "left";',
  '  units.forEach(function (u, i) {',
  '    if (u.chunkStart && i > 0) {',
  '      x += gap;',
  '      ctx.fillStyle = "rgba(46,125,50,0.30)";',
  '      ctx.beginPath(); ctx.arc(x - gap / 2, cy + fz * 0.30, Math.max(1.2, fz * 0.07), 0, Math.PI * 2); ctx.fill();',
  '    }',
  '    ctx.fillStyle = u.exc ? "#c2410c" : "#2e7d32";',
  '    ctx.fillText(u.ch, x, cy);',
  '    x += ctx.measureText(u.ch).width;',
  '  });',
  '  ctx.textAlign = "center"; ctx.fillStyle = "#8a5a2b"; ctx.font = "20px sans-serif";',
  '  ctx.fillText(cn, W / 2, c.y + c.h * 0.75);',
  '  speaker(c.x + c.w - 60, c.y + c.h - 58, 44);',
  '  pill(W / 2 - 78, 330, 156, 40, "rgba(255,255,255,0.92)", "#2e7d32", "分块读", 18);',
  '  var bw = (W - 44 - 14) / 2, bh = 62, by = 390;',
  '  pill(22, by, bw, bh, "rgba(255,255,255,0.92)", "#b45309", "还不熟", 22);',
  '  pill(22 + bw + 14, by, bw, bh, "#2e9d4f", "#ffffff", "认得了", 22);',
  '  ctx.fillStyle = "#a3764a"; ctx.font = "14px sans-serif";',
  '  ctx.fillText("先看词读出来，再点按钮自评", W / 2, by + bh + 26);',
  '}',
  'CARDS.forEach(function (c, i) { ctx.save(); ctx.translate(0, i * H); card(c.en, c.cn); ctx.restore(); });'
].join('\n');

const page = [
  '<!doctype html>',
  '<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fdf1e0}canvas{display:block}</style></head>',
  '<body>',
  '<canvas id="c" width="375" height="' + (667 * CARDS.length) + '" style="width:375px;height:' + (667 * CARDS.length) + 'px"></canvas>',
  '<script>',
  PAGE_JS.replace('__DATA__', JSON.stringify(data)).replace('__CARDS__', JSON.stringify(CARDS)),
  '<' + '/script>',
  '</body></html>'
].join('\n');

fs.writeFileSync(path.join(ROOT, 'docs/preview-flash.html'), page, 'utf8');
console.log('已写入 docs/preview-flash.html（' + CARDS.length + ' 张卡，' + (667 * CARDS.length) + 'px 高）');
