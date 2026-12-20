// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_tb_first.js
// 「首次进来先选教材」自检：
//   1) 全新用户（没选过版本、没有任何学习记录）启动后自动弹出选择面板（引导形态）
//   2) 点「先用外研 Join In」→ 关闭、记一笔，重进不再弹
//   3) 直接点人教卡 → 切到人教、写进存储、学习记录也跟着切到人教
//   4) 老用户（已有学习记录）升级不弹
// 运行：node tools/check_tb_first.js
'use strict';

const path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: () => {},
    fillRect: () => {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, p, v) { obj[p] = v; return true; }
  });
}

const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: () => 1,
  toTempFilePathSync: () => ''
};

let store = {};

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

// 重新加载整个小游戏（模拟冷启动），storage 由外部 store 决定
function boot() {
  global.__LETTERDROP_FIRSTRUN__ = true;   // 自检里强制开启首次引导
  Object.keys(require.cache).forEach((k) => { if (k.indexOf(ROOT) === 0) delete require.cache[k]; });
  const game = require(path.join(ROOT, 'game.js'));
  return game.__debug;
}

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('全新用户启动就弹教材选择（引导形态）', () => {
  store = {};
  const dbg = boot();
  const st = dbg.tbPanelState();
  assert.ok(st.open, '首次启动应自动打开教材面板');
  assert.ok(st.first, '应是引导形态（不是普通切换面板）');
  const ids = st.cards.map((c) => c.id);
  assert.deepStrictEqual(ids, ['joinin', 'pep'], '应给出两套可选教材');
  assert.ok(st.close && st.close.h > 0, '引导形态要有底部按钮');
});

test('点「先用外研 Join In」→ 关闭、记一笔，重进不再弹', () => {
  const dbg = boot();
  const st = dbg.tbPanelState();
  const c = st.close;
  dbg.tapAt(c.x + c.w / 2, c.y + c.h / 2);
  dbg.tapUp(c.x + c.w / 2, c.y + c.h / 2);
  assert.strictEqual(dbg.tbPanelState().open, false, '点了应关闭面板');
  assert.ok(store.letterdrop_tb_asked, '应记住已经问过');
  assert.strictEqual(dbg.currentTextbook(), 'joinin', '不选就保持默认外研');

  const again = boot();
  assert.strictEqual(again.tbPanelState().open, false, '第二次启动不该再弹');
  assert.strictEqual(again.currentTextbook(), 'joinin');
});

test('首次直接点人教卡 → 切到人教并写进存储', () => {
  store = {};
  const dbg = boot();
  const st = dbg.tbPanelState();
  const card = st.cards.find((c) => c.id === 'pep');
  assert.ok(card, '应有人教卡');
  dbg.tapAt(card.rect.x + card.rect.w / 2, card.rect.y + card.rect.h / 2);
  dbg.tapUp(card.rect.x + card.rect.w / 2, card.rect.y + card.rect.h / 2);
  assert.strictEqual(dbg.currentTextbook(), 'pep', '应切到人教 PEP');
  assert.strictEqual(store.letter_textbook_v1, 'pep', '要写进存储，下次进来还是人教');
  assert.strictEqual(dbg.tbPanelState().open, false, '选完应关闭面板');
  assert.strictEqual(dbg.grades()[0].id, 'p3', '年级列表应换成人教的');
});

test('老用户（已有学习记录）升级不弹', () => {
  store = {
    letter_progress_v1: JSON.stringify({
      wrong: { 'g3:cat': { en: 'cat', cn: '猫', grade: 'g3', n: 1, step: 0, due: '2026-12-20' } },
      stats: { practice: 3, correct: 2, activeDays: 1, durationSec: 60 },
      days: {}, streak: { last: '', days: 0 }, known: { 'g3:cat': 1 }, stars: {}
    })
  };
  const dbg = boot();
  assert.strictEqual(dbg.tbPanelState().open, false, '有学习记录的老用户不该被弹窗打扰');
  assert.strictEqual(dbg.currentTextbook(), 'joinin', '老用户维持外研');
});

test('手动打开（设置/首页 chip）不是引导形态', () => {
  store = { letterdrop_tb_asked: 1 };
  const dbg = boot();
  dbg.openTbPanel('settings');
  const st = dbg.tbPanelState();
  assert.ok(st.open, '手动打开应显示');
  assert.strictEqual(st.first, false, '手动打开不是引导形态');
});

console.log(failed ? ('TB_FIRST_FAIL ' + failed) : 'TB_FIRST_OK');
process.exit(failed ? 1 : 0);
