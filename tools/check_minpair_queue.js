// tools/check_minpair_queue.js
// 出题队列自检：12 册都能开出满一轮、本册相关题占比达标、答案册次正确、不重题。
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const store = {};
const W = 375, H = 812;
function mc() {
  const g = { addColorStop: () => {} };
  const t = { measureText: (s) => ({ width: String(s).length * 8, actualBoundingBoxAscent: 6 }), createLinearGradient: () => g, createRadialGradient: () => g, createPattern: () => ({}) };
  return new Proxy(t, { get(o, k) { return (k in o) ? o[k] : () => {}; }, set(o, k, v) { o[k] = v; return true; } });
}
let raf = null;
const canvas = { width: W, height: H, getContext: () => mc(), requestAnimationFrame: (cb) => { raf = cb; return 1; } };
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: W, width: W, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '', setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'x',
  loadSubpackage: (o) => { if (o && o.success) setTimeout(o.success, 1); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: (cb) => { raf = cb; return 1; }
};
const game = require(path.join(ROOT, 'game.js'));
const dbg = game.__debug;
const MP = require(path.join(ROOT, 'data/minimal_pairs.js'));
let t = 0;
function frames(n) { for (let i = 0; i < (n || 1); i++) { t += 16; if (raf) { const cb = raf; raf = null; cb(t); } } }
const fails = [];
function ok(c, m) { if (!c) fails.push(m); }

const ALL = Object.keys(MP);
ALL.forEach((g) => {
  dbg.setTextbook(/^p/.test(g) ? 'pep' : 'joinin');
  for (let round = 0; round < 3; round++) {
    dbg.enterMinPair(g);
    frames(3);
    const s = dbg.minpairState();
    ok(s.state === 'minpair', g + ' 没进辨音页');
    ok(s.grade === g, g + ' 册次错位：' + s.grade);
    const q = s.question;
    ok(!!q, g + ' 第 ' + round + ' 轮没有题目（空白题页）');
    if (!q) continue;
    ok(s.total >= 8, g + ' 一轮只有 ' + s.total + ' 题');
    ok(s.choices.length === 2, g + ' 候选不是 2 个');
    const twin = s.choices.find((c) => c.word === s.answer);
    ok(!!twin, g + ' 候选里没有正确答案：' + s.answer);
    // 走完整轮：不重题 + 答案都落在候选里
    const seen = new Set();
    let ownCount = 0;
    for (let i = 0; i < s.total; i++) {
      const st = dbg.minpairState();
      const key = st.choices.map((c) => c.word).sort().join('|');
      ok(!seen.has(key), g + ' 同一轮出现重复题：' + key);
      seen.add(key);
      if (st.own) ownCount++;
      ok(st.choices.some((c) => c.word === st.answer), g + ' 答案不在候选里');
      dbg.minpairNext();
      frames(2);
    }
    ok(ownCount >= Math.min(6, s.total), g + ' 本册相关题只有 ' + ownCount + '/' + s.total);
    dbg.goNav();
    frames(2);
  }
});

if (fails.length) {
  fails.slice(0, 20).forEach((f) => console.error('FAIL:', f));
  console.error('MINPAIR_QUEUE_FAIL', fails.length);
  process.exit(1);
}
console.log('MINPAIR_QUEUE_OK grades=' + ALL.length);
