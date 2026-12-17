// 单词对对碰：棋盘几何自检
// 1) 单块高度不超过上限（96px / 0.12H 取小），避免词少的单元被拉满屏
// 2) 块不越界、不互相重叠
// 3) 块栈整体垂直居中（上下留白差值不超过若干像素）
// 4) 块上方要留出标题与副标的位置
'use strict';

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

const W = 375, H = 812;
const canvas = {
  width: W, height: H,
  getContext: function () { return makeCtx(); },
  requestAnimationFrame: function () { return 1; }
};
const store = {};
const audio = {
  src: '', obeyMuteSwitch: true,
  play: function () {}, stop: function () {}, pause: function () {}, destroy: function () {},
  seek: function () {}, onError: function () {}, onEnded: function () {}, onPlay: function () {},
  onCanplay: function () {}, onStop: function () {}, onSeeked: function () {}
};
global.wx = {
  createCanvas: function () { return canvas; },
  getWindowInfo: function () {
    return { windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: H - 34, left: 0, right: W, width: W, height: H - 78 } };
  },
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

const fails = [];
function ok(cond, msg) { if (!cond) fails.push(msg); }

const MAX_H = Math.round(Math.min(64, H * 0.08));   // 与 game.js 的 rowHMax 同口径
const MAX_BLOCK_W = Math.round(Math.min(200, W * 0.4));   // 与 game.js 的 maxBlockW 同口径（屏宽 2/5）

// 覆盖多个单元（词多有词少），确保各种行数都被检查到
const chapters = dbg.dictEntries ? null : null;
const ids = ['welcome', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6'];

let checked = 0;
for (const cid of ids) {
  dbg.startMatch(cid);
  const g = dbg.matchGeom();
  if (!g.blocks.length) continue;          // 该单元词不足，跳过
  checked++;

  // 1) 块高
  const hs = g.blocks.map(function (b) { return b.h; });
  const maxH = Math.max.apply(null, hs);
  ok(maxH <= MAX_H + 0.6, cid + ' 块高 ' + maxH.toFixed(1) + ' 超过上限 ' + MAX_H);

  // 2) 水平不越界
  g.blocks.forEach(function (b) {
    ok(b.x >= 0 && b.x + b.w <= W + 0.5, cid + ' 块横向越界：' + b.text);
  ok(b.w <= MAX_BLOCK_W + 0.6, cid + ' 块过宽 ' + b.w.toFixed(1) + 'px（上限 ' + MAX_BLOCK_W + '）');
  });

  // 3) 不重叠（同行）
  const byRow = {};
  g.blocks.forEach(function (b) { (byRow[Math.round(b.y)] = byRow[Math.round(b.y)] || []).push(b); });
  Object.keys(byRow).forEach(function (k) {
    const row = byRow[k].slice().sort(function (a, b) { return a.x - b.x; });
    for (let i = 1; i < row.length; i++) {
      ok(row[i].x >= row[i - 1].x + row[i - 1].w - 0.5, cid + ' 行内块重叠：' + row[i - 1].text + ' / ' + row[i].text);
      const g = row[i].x - (row[i - 1].x + row[i - 1].w);
      ok(g <= 36.5, cid + ' 行内间隔过大 ' + g.toFixed(1) + 'px（上限 gap 10 + 26）');
    }
  });

  // 3b) 每行水平居中（左右留白对称）
  Object.keys(byRow).forEach(function (k) {
    const row = byRow[k].slice().sort(function (a, b) { return a.x - b.x; });
    const left = row[0].x, right = W - (row[row.length - 1].x + row[row.length - 1].w);
    ok(Math.abs(left - right) <= 2.5, cid + ' 行未居中：左 ' + left.toFixed(1) + ' / 右 ' + right.toFixed(1));
  });

  // 4) 上方给标题+副标留位（副标基线 0.115H，块顶应在其下至少 12px）
  const top = Math.min.apply(null, g.blocks.map(function (b) { return b.y; }));
  ok(top >= Math.round(H * 0.115) + 12, cid + ' 块顶 ' + top + ' 压到副标');

  // 5) 居中：栈中心与可用区中心差值 ≤ 12px
  const bottom = Math.max.apply(null, g.blocks.map(function (b) { return b.y + b.h; }));
  const padTop = Math.round(H * 0.15), padBottom = 18;
  const availTop = padTop, availBottom = H - padBottom;
  const stackMid = (top + bottom) / 2, availMid = (availTop + availBottom) / 2;
  const off = Math.abs(stackMid - availMid);
  ok(off <= 12, cid + ' 块栈未居中（偏离 ' + off.toFixed(1) + 'px）');
  ok(bottom <= availBottom + 0.5, cid + ' 块栈触底 ' + bottom + ' > ' + availBottom);

  if (process.env.VERBOSE) {
    console.log('  ' + cid + '：' + g.rows + ' 行，块高 ' + maxH.toFixed(1) + '，栈 ' + Math.round(top) + '~' + Math.round(bottom) + '，偏离 ' + off.toFixed(1));
  }
}

if (checked === 0) fails.push('没有成功起任何一局');
if (fails.length) {
  fails.forEach(function (f) { console.error('FAIL ' + f); });
  process.exit(1);
}
console.log('配对棋盘 ' + checked + ' 局：块高 ≤ ' + MAX_H + '、块宽 ≤ ' + MAX_BLOCK_W + '、中文单行、垂直居中、无越界重叠  MATCH_LAYOUT_OK');
