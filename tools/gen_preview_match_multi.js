// 多单元并排预览：看不同块高下「中文两行」到底挤不挤。
// 用法：node tools/gen_preview_match_multi.js  → docs/preview-match-multi.html / .png
'use strict';

const fs = require('fs');
const path = require('path');

const W = 375, H = 812;

function makeCtx() {
  const grad = { addColorStop: function () {} };
  const inner = {
    measureText: function (s) {
      const f = String(this.font || '10px');
      const mm = /(\d+(?:\.\d+)?)px/.exec(f);
      const px = mm ? parseFloat(mm[1]) : 10;
      let w = 0;
      for (const ch of String(s)) w += /[\u3000-\u303f\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? px : px * 0.55;
      return { width: w, actualBoundingBoxAscent: px * 0.36 };
    },
    fillText: function () {}, fillRect: function () {}, createLinearGradient: function () { return grad; },
    save: function () {}, restore: function () {}, beginPath: function () {}, moveTo: function () {},
    lineTo: function () {}, stroke: function () {}, closePath: function () {}, arcTo: function () {},
    translate: function () {}, scale: function () {}, rotate: function () {}, clip: function () {},
    setTransform: function () {}, drawImage: function () {}, clearRect: function () {}
  };
  return new Proxy(inner, {
    get: function (o, p) { return p in o ? o[p] : function () {}; },
    set: function (o, p, v) { o[p] = v; return true; }
  });
}

const canvas = { width: W, height: H, getContext: function () { return makeCtx(); }, requestAnimationFrame: function () { return 1; } };
const store = {};
const audio = {
  src: '', obeyMuteSwitch: true,
  play: function () {}, stop: function () {}, pause: function () {}, destroy: function () {},
  seek: function () {}, onError: function () {}, onEnded: function () {}, onPlay: function () {},
  onCanplay: function () {}, onStop: function () {}, onSeeked: function () {}
};
global.wx = {
  createCanvas: function () { return canvas; },
  getWindowInfo: function () { return { windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: H - 34, left: 0, right: W, width: W, height: H - 78 } }; },
  getSystemInfoSync: function () { return { windowWidth: W, windowHeight: H, pixelRatio: 2 }; },
  getStorageSync: function (k) { return store[k] || ''; },
  setStorageSync: function (k, v) { store[k] = v; },
  createInnerAudioContext: function () { return audio; },
  setInnerAudioOption: function () {},
  loadFont: function () { return 'Andika'; },
  loadSubpackage: function (o) { if (o && o.success) o.success(); return { onProgressUpdate: function () {} }; },
  onTouchStart: function () {}, onTouchMove: function () {}, onTouchEnd: function () {},
  onHide: function () {}, onShow: function () {},
  showShareMenu: function () {}, onShareAppMessage: function () {}, onShareTimeline: function () {},
  requestAnimationFrame: function () { return 1; }
};

const game = require('../game.js');
const dbg = game.__debug;

// 与 canvas 同口径：单行 + 中文标点窄化，字号受块高与块宽（内边距 28）双重约束
function shownText(b) {
  return b.type === 'en' ? b.text : (dbg.matchCnText ? dbg.matchCnText(b.text) : b.text);
}
function blockFs(b) {
  const isEn = b.type === 'en';
  const t = shownText(b);
  let em = 0;
  for (const ch of Array.from(t)) { em += (isEn || ch.charCodeAt(0) < 128) ? 0.55 : 1; }
  const byH = Math.min(b.h * 0.5, isEn ? 30 : 28);
  const byW = (b.w - 28) / em;
  return Math.max(11, Math.min(byH, byW));
}
function blockHtml(b) {
  const isEn = b.type === 'en';
  const fs2 = blockFs(b);
  return `<div class="block ${isEn ? 'en' : 'cn'}" style="left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px;font-size:${fs2.toFixed(1)}px"><span>${shownText(b)}</span></div>`;
}

// 覆盖块高最松与最挤的情况：先跑所有单元，按块高排序挑几张
const ids = ['welcome', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6'];
const runs = [];
for (const cid of ids) {
  dbg.startMatch(cid);
  const g = dbg.matchGeom();
  if (!g.blocks.length) continue;
  runs.push({ cid: cid, rows: g.rows, blocks: g.blocks, h: g.blocks[0].h, pairs: g.blocks.length / 2 });
}
runs.sort(function (a, b) { return a.h - b.h; });
const pick = runs.length > 4
  ? [runs[0], runs[Math.floor(runs.length / 2)], runs[runs.length - 2], runs[runs.length - 1]]
  : runs;

function phone(r) {
  const cns = r.blocks.filter(function (b) { return b.type === 'cn'; });
  const fss = cns.map(blockFs);
  const minFs = Math.min.apply(null, fss);
  const minBlock = cns[fss.indexOf(minFs)];
  const maxW = Math.max.apply(null, cns.map(function (b) { return b.w; }));
  return `<div class="col">
  <div class="cap">
    <b>${r.cid} · ${r.pairs} 对 ${r.blocks.length} 块</b>
    <span>块高 ${r.h.toFixed(1)}px · ${r.rows} 行 · 中文全部单行</span>
    <span>中文块宽 ${Math.min.apply(null, cns.map(function (b) { return b.w; })).toFixed(0)}~${maxW.toFixed(0)}px · 最小字号 ${minFs.toFixed(1)}px（「${minBlock.text}」）</span>
  </div>
  <div class="phone">
    <div class="title" style="top:${Math.round(H * 0.07) - 16}px">单词对对碰</div>
    <div class="sub" style="top:${Math.round(H * 0.115) - 8}px">点英文卡听发音 · 与中文卡配对消除</div>
    <div class="grid">${r.blocks.map(blockHtml).join('')}</div>
  </div>
</div>`;
}

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>单词对对碰 · 中文两行在不同块高下的观感</title>
<style>
body{margin:0;padding:18px 22px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
h1{font-size:18px;margin:0 0 6px}
.lead{font-size:13px;color:#6b7280;margin:0 0 14px;line-height:1.7}
.row{display:flex;gap:16px;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:6px}
.cap{display:flex;flex-direction:column;gap:1px;font-size:12px;color:#6b7280;line-height:1.5}
.cap b{font-size:13px;color:#b45309}
.phone{position:relative;width:${W}px;height:${H}px;border-radius:22px;overflow:hidden;
  background:linear-gradient(#fff7ee,#ffe9d2);box-shadow:0 6px 18px rgba(120,70,20,.14)}
.title{position:absolute;left:0;width:100%;text-align:center;font-size:30px;color:#5a2d00}
.sub{position:absolute;left:0;width:100%;text-align:center;font-size:13px;color:rgba(138,90,43,.75)}
.grid{position:absolute;inset:0}
.block{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;
  border-radius:14px;padding:0 10px;text-align:center;line-height:1.06;overflow:hidden;white-space:nowrap}
.block.en{background:#e3f2fd;color:#1565c0;border:2px solid rgba(21,101,192,.55);font-family:"Andika","Segoe UI",sans-serif}
.block.cn{background:#fff3e0;color:#8a5a2b;border:2px solid rgba(138,90,43,.55)}
</style></head>
<body>
<h1>中文一律单行 · 块宽封顶 + 超宽缩字号（同一套真机坐标）</h1>
<p class="lead">块宽上限 = 屏宽 × 2/5（360 窄屏约 150px，大屏封顶 200px）；中文一律单行不折，超出上限只把字号逐级缩小（下限 11px）。块内标点做了窄化显示：，；：（）、→ 半角、；→/、……→..（只是显示，词库原文不动）。</p>
<div class="row">${pick.map(phone).join('')}</div>
</body></html>`;

const out = path.join(__dirname, '..', 'docs', 'preview-match-multi.html');
fs.writeFileSync(out, html, 'utf8');
console.log('多单元预览 → docs/preview-match-multi.html');
pick.forEach(function (r) { console.log('  ' + r.cid + '：' + r.rows + ' 行 · 块高 ' + r.h.toFixed(1) + ' · ' + r.pairs + ' 对'); });
