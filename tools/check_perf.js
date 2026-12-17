// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_perf.js
// 渲染性能自检（防回退）：
//   1) 词典词条表只构建一次，重复取用同一份引用（不再每帧重建 957 个对象）
//   2) 列表筛选结果按「册 + 关键词」缓存，重复取用同一份引用
//   3) 音图切分结果按单词缓存，重复取用同一份引用，且内容与逐字符一致
//   4) 长单元标题在跑马灯时，不再把整页顶成 60fps：needsDraw 保持 false，
//      只登记 marqueeDirty，由主循环按 30fps 排队
//   5) 列表行几何不随缓存变化（三排 86px / 行距 94 的既有约束仍在）
// 运行：node tools/check_perf.js

const path = require('path');
const assert = require('assert');

const store = {};

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {},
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
const grapheme = require(path.join(__dirname, '..', 'utils', 'grapheme.js'));
const dbg = game.__debug;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('词条表只构建一次（重复取用同一份引用）', () => {
  const a = dbg.dictEntries();
  const b = dbg.dictEntries();
  assert.ok(a.length > 900, '词条数异常：' + a.length);
  assert.strictEqual(a, b, 'dictEntries 每次都在重建数组');
});

test('筛选结果按「册 + 关键词」缓存', () => {
  dbg.goNav();
  dbg.goDict();
  dbg.dictSetQuery('a');
  const r1 = dbg.lexRowsRef();
  const r2 = dbg.lexRowsRef();
  assert.strictEqual(r1, r2, '同一关键词两次取列表不是同一份（每帧都在 filter + sort）');
  assert.ok(r1.length > 0 && r1.length < 957, '关键词 a 的命中数异常：' + r1.length);
  // 关键词变了必须换一份，且结果确实不同
  dbg.dictSetQuery('colour');
  const r3 = dbg.lexRowsRef();
  assert.notStrictEqual(r3, r1, '换关键词后仍在用旧结果');
  assert.ok(r3.length < r1.length, '换关键词后命中数应变少');
  // 换回原关键词可以复用旧数组（缓存命中，不是重新算）
  dbg.dictSetQuery('a');
  assert.strictEqual(dbg.lexRowsRef(), r1, '回到原关键词应复用已算好的那份');
});

test('音图切分按单词缓存，内容与逐字符一致', () => {
  const w1 = grapheme.glyphUnits('butterfly');
  const w2 = grapheme.glyphUnits('butterfly');
  assert.strictEqual(w1, w2, 'glyphUnits 每次都在重跑正则切分');
  assert.strictEqual(w1.map((u) => u.ch).join(''), 'butterfly', '切分后字符拼接应与原词一致');
  const a1 = grapheme.glyphUnits('Apple');
  const a2 = grapheme.glyphUnits('Apple');
  assert.strictEqual(a1, a2, '大小写不同的词也各自缓存（同一个词重复调用应命中）');
  assert.strictEqual(a1.map((u) => u.ch).join(''), 'Apple', '保留原大小写');
});

test('跑马灯不再把整页顶成 60fps（只登记排队标记）', () => {
  dbg.goNav();
  dbg.goDict();
  dbg.dictSetQuery('');
  dbg.clearDirty();
  const marquee = dbg.lexMarquee();
  assert.strictEqual(typeof marquee, 'boolean', 'lexMarquee 应返回布尔');
  if (!marquee) {
    console.log('  （当前屏宽下没有标题溢出，跳过 60fps 断言）');
    return;
  }
  assert.strictEqual(dbg.marqueePending(), true, '有标题在滚时应登记 marqueeDirty 交由主循环排队');
  assert.strictEqual(dbg.needsDrawNow(), false, '跑马灯不应再直接 markDirty（会满帧重绘整页）');
});

test('列表行几何未受缓存影响（三排 86px / 行距 94）', () => {
  dbg.dictScroll(0);
  const rows = dbg.dictRows();
  assert.ok(rows.length >= 2, '可视行数异常');
  const d = rows[1].rowTop - rows[0].rowTop;
  assert.strictEqual(Math.round(d), 94, '行距应为 94，实际 ' + d);
});

if (failed) {
  console.log('\n' + failed + ' 项失败');
  process.exit(1);
}
console.log('PERF_OK');
