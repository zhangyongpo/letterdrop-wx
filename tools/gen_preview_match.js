// 生成「单词对对碰」棋盘预览（iOS 812 屏），同时并列「旧版拉满行高」做对照。
// 用法：node tools/gen_preview_match.js  → docs/preview-match.html / .png
'use strict';

const fs = require('fs');
const path = require('path');

const W = 375, H = 812;

function makeCtx() {
  const grad = { addColorStop: function () {} };
  const inner = {
    // 近似真实 canvas 测宽：解析当前 ctx.font 的字号，中文按 1.0em、ASCII 按 0.55em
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

dbg.startMatch('u1');
const g = dbg.matchGeom();
const blocks = g.blocks;
const rows = g.rows;
const rowH = blocks[0].h;
const gap = 10;
const padTop = Math.round(H * 0.15), padBottom = 18;
const availTop = padTop, availBottom = H - padBottom;

function blockHtml(b) {
  const isEn = b.type === 'en';
  const lines = b.lines && b.lines.length ? b.lines : [b.text];
  const maxChars = Math.max.apply(null, lines.map(function (l) { return Array.from(l).length; }));
  // 与 canvas 同口径：字号受块高与块宽双重约束
  const byH = Math.min(b.h * (lines.length > 1 ? 0.40 : 0.5), isEn ? 30 : 28);
  const byW = (b.w - 20) / (isEn ? maxChars * 0.55 : maxChars);
  const fs2 = Math.max(9, Math.min(byH, byW));
  const inner = lines.map(function (l) { return '<span>' + l + '</span>'; }).join('');
  return `<div class="block ${isEn ? 'en' : 'cn'}" style="left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px;font-size:${fs2.toFixed(1)}px">${inner}</div>`;
}

function phone(title, note, blocksHtml) {
  return `<div class="col">
  <div class="cap"><b>${title}</b><span>${note}</span></div>
  <div class="phone">
    <div class="title" style="top:${Math.round(H * 0.07) - 16}px">单词对对碰</div>
    <div class="sub" style="top:${Math.round(H * 0.115) - 8}px">点英文卡听发音 · 与中文卡配对消除</div>
    <div class="grid">${blocksHtml.join('')}</div>
  </div>
</div>`;
}

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>单词对对碰 · 块矮一档、块数更多</title>
<style>
body{margin:0;padding:20px 24px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
h1{font-size:19px;margin:0 0 6px}
.lead{font-size:13px;color:#6b7280;margin:0 0 16px;line-height:1.7}
.row{display:flex;gap:22px;align-items:flex-start}
.col{display:flex;flex-direction:column;gap:8px}
.cap{display:flex;flex-direction:column;gap:2px;font-size:13px;color:#6b7280}
.cap b{font-size:14px;color:#b45309}
.phone{position:relative;width:${W}px;height:${H}px;border-radius:22px;overflow:hidden;
  background:linear-gradient(#fff7ee,#ffe9d2);box-shadow:0 6px 18px rgba(120,70,20,.14)}
.title{position:absolute;left:0;width:100%;text-align:center;font-size:30px;color:#5a2d00}
.sub{position:absolute;left:0;width:100%;text-align:center;font-size:13px;color:rgba(138,90,43,.75)}
.grid{position:absolute;inset:0}
.block{position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box;
  border-radius:14px;padding:0 10px;text-align:center;line-height:1.06;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;white-space:nowrap}
.block.en{background:#e3f2fd;color:#1565c0;border:2px solid rgba(21,101,192,.55);font-family:"Andika","Segoe UI",sans-serif}
.block.cn{background:#fff3e0;color:#8a5a2b;border:2px solid rgba(138,90,43,.55)}
</style></head>
<body>
<h1>单词对对碰：块高降到 4/5，省下的高度换更多块</h1>
<p class="lead">三上 Unit 1，812 屏实测：块高上限 80 → 64（4/5），实际 ${rowH.toFixed(1)}px · ${rows} 行 · ${blocks.length / 2} 对 ${blocks.length} 块。<br>
块宽下限 64px（一行 3~4 块），块栈在标题与底部之间整体垂直居中；块内文字仍按块宽自动缩字号，长中文不换行、不溢出。</p>
<div class="row">
  ${phone('新版：块矮一档 / 块数更多', '块高 ' + rowH.toFixed(1) + 'px · ' + rows + ' 行 · ' + (blocks.length / 2) + ' 对', blocks.map(blockHtml))}
</div>
</body></html>`;

const out = path.join(__dirname, '..', 'docs', 'preview-match.html');
fs.writeFileSync(out, html, 'utf8');
console.log('预览 → docs/preview-match.html  ' + rows + ' 行 · 块高 ' + rowH.toFixed(1) + ' · ' + (blocks.length / 2) + ' 对');
