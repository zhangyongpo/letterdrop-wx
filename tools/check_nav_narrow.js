// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_nav_narrow.js
// 窄屏（320x568）首页自检：册次 chip 一屏放不下时可横向滑动
//   1) 320 屏 chipScroll.max > 0（6 格放不下，启用横滑）
//   2) 从 chip 上横划只滚动、不切册
//   3) 滚到最右端后能点中最后一册（六上）
// 运行：node tools/check_nav_narrow.js

const path = require('path');
const assert = require('assert');

const store = {};
const W = 320, H = 568;
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: W, height: H, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '' };
let moveH = null, endH = null;
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 20, bottom: H - 10, left: 0, right: W, width: W, height: H - 30 } }),
  getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ src: '', play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: (fn) => { moveH = fn; }, onTouchEnd: (fn) => { endH = fn; },
  onHide: () => {}, onShow: () => {}, showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
dbg.goNav();

const scroll0 = dbg.chipScroll();
console.log('320 屏 chipScroll =', JSON.stringify(scroll0));
assert.ok(scroll0.max > 0, '320 屏应当有横向滚动量');

const chips = dbg.bookChips();
const first = chips[0];
const cy = first.rect.y + first.rect.h / 2;
const cx = first.rect.x + first.rect.w / 2;

// 从第一个 chip 上横划 70px：应滚动、不应切册
dbg.tapAt(cx, cy);
moveH({ touches: [{ clientX: cx - 70, clientY: cy }] });
endH({ changedTouches: [{ clientX: cx - 70, clientY: cy }] });
const after = dbg.chipScroll();
console.log('拖动后 scroll =', JSON.stringify(after), 'book =', dbg.navBook());
assert.ok(after.x > 0, '拖动后应产生滚动偏移');
assert.strictEqual(dbg.navBook(), 'g3', '划走不该切册');

// 滚到底再点最后一册：应能点中（chip 已在可视区内）
dbg.tapAt(cx, cy);
moveH({ touches: [{ clientX: cx - 400, clientY: cy }] });
endH({ changedTouches: [{ clientX: cx - 400, clientY: cy }] });
const end = dbg.chipScroll();
assert.strictEqual(end.x, end.max, '应滚到最右端');

const last = dbg.bookChips()[5];
dbg.tapAt(last.rect.x + last.rect.w / 2, last.rect.y + last.rect.h / 2);
dbg.tapUp(last.rect.x + last.rect.w / 2, last.rect.y + last.rect.h / 2);
console.log('点最后一册后 book =', dbg.navBook());
assert.strictEqual(dbg.navBook(), 'g6', '应切到六上');

console.log('NARROW_OK');
