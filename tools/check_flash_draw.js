// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_flash_draw.js
// 闪卡页渲染自检（纯 Node）：用最小 Canvas / wx 桩把 game.js 跑起来，
// 直接进闪卡页画几帧、答几张卡，确认不抛错、词池非空、自评能推进。
// 运行：node tools/check_flash_draw.js

const path = require('path');
const assert = require('assert');

const store = {};
let rafCb = null;
let drawCalls = 0;

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillRect: () => { drawCalls += 1; },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}

const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
  toTempFilePathSync: () => ''
};

global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({
    windowWidth: 375, windowHeight: 812, pixelRatio: 2,
    safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 }
  }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({
    src: '', obeyMuteSwitch: true,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
  }),
  setInnerAudioOption: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game && game.__debug;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('暴露调试钩子（供离线自检）', () => {
  assert.ok(dbg, 'game.js 没有导出 __debug');
});

test('进入闪卡页：词池非空、状态正确', () => {
  dbg.startFlash();
  assert.strictEqual(dbg.state(), 'flash');
  const q = dbg.queue();
  assert.ok(q.length > 0, '闪卡词池为空');
  q.forEach((w) => assert.ok(w.en && w.cn, '词条缺字段: ' + JSON.stringify(w)));
});

test('画一帧不抛错', () => {
  drawCalls = 0;
  dbg.redraw();
  rafCb();
  assert.ok(drawCalls > 0, '没有触发重绘');
});

test('自评能推进并写记录', () => {
  const before = dbg.index();
  dbg.judge(true);
  assert.ok(dbg.index() === before + 1 || dbg.done(), '点了「认得了」没有翻页');
  assert.ok(store['letter_flash_v1'], '没有写入闪卡记录');
});

test('答完整轮进入总结页且不抛错', () => {
  let guard = 0;
  while (!dbg.done() && guard < 200) { dbg.judge(false); guard += 1; }
  assert.ok(dbg.done(), '没有进入总结页');
  drawCalls = 0;
  dbg.redraw();
  rafCb();
  assert.ok(drawCalls > 0, '总结页没有画出来');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'FLASH_DRAW_OK');
process.exit(failed ? 1 : 0);
