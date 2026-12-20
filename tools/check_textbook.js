// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_textbook.js
// 教材版本自检（外研 Join In / 人教 PEP 双版本）：
//   1) 两版本都已就绪，册数各 6
//   2) 切到人教：GRADES 换成 p3…p6，首页仍能正常出图
//   3) 人教六册全部有配音（无 noAudio 册），三下进册会走自己的分包
//   4) 有配音册走分包，下载成功后进章节页
//   5) 离线音频范围跟着教材走：外研 6 册 / 人教 6 册
//   6) 切回来能恢复外研，且写进本地存储
// 运行：node tools/check_textbook.js  → 打印 TEXTBOOK_OK
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};
const subCalls = [];
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '' };
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '', setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ src: '', obeyMuteSwitch: true, volume: 1, playbackRate: 1,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => {
    subCalls.push(o && o.name);
    if (o && o.success) o.success();
    return { onProgressUpdate() {} };
  },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;

let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }

test('两版本都已就绪，各 6 册', () => {
  const ts = dbg.textbooks();
  assert.strictEqual(ts.length, 2, '应有 2 个版本');
  ts.forEach((t) => {
    assert.ok(t.ready, t.id + ' 应已就绪');
    assert.strictEqual(t.count, '6 册', t.id + ' 应标 6 册，实际 ' + t.count);
  });
});

test('默认外研：六册 g 前缀，离线音频 6 册', () => {
  assert.strictEqual(dbg.currentTextbook(), 'joinin');
  const ids = dbg.grades().map((g) => g.id);
  assert.deepStrictEqual(ids, ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6']);
  assert.strictEqual(dbg.packGrades().length, 6, '外研应有 6 册可下载');
});

test('切到人教：册次换成 p 前缀，首页仍能出图', () => {
  assert.ok(dbg.setTextbook('pep'), '切人教应成功');
  assert.strictEqual(dbg.currentTextbook(), 'pep');
  const gs = dbg.grades();
  assert.deepStrictEqual(gs.map((g) => g.id), ['p3', 'p3b', 'p4', 'p4b', 'p5', 'p6']);
  assert.deepStrictEqual(gs.filter((g) => g.noAudio).map((g) => g.id), [], '人教六册已全部有配音');
  const cards = dbg.navCards();
  assert.ok(cards.length >= 3, '首页应能正常渲染出卡片');
  assert.strictEqual(dbg.bookWordCount(), 111, '当前册应切到人教三上（111 词）');
});

test('三下也有配音，进册要走 p3b 分包', () => {
  subCalls.length = 0;
  const st = dbg.enterGradeState('p3b');
  assert.strictEqual(st, 'chapter', '下载成功后应进章节页，实际 ' + st);
  assert.deepStrictEqual(subCalls, ['p3b'], '三下应加载自己的分包');
  assert.strictEqual(dbg.bookWordCount(), 114, '三下应 114 词');
});

test('有配音册走分包，下完进章节页', () => {
  subCalls.length = 0;
  const st = dbg.enterGradeState('p4');
  assert.strictEqual(st, 'chapter', '下载成功后应进章节页，实际 ' + st);
  assert.deepStrictEqual(subCalls, ['p4'], '应只加载 p4 分包');
  assert.strictEqual(dbg.bookWordCount(), 110, '四上应 110 词');
});

test('离线音频范围跟着教材走：人教六册全部有声', () => {
  assert.deepStrictEqual(dbg.packGrades(), ['p3', 'p3b', 'p4', 'p4b', 'p5', 'p6']);
});

test('切回外研能恢复，且写进本地存储', () => {
  assert.ok(dbg.setTextbook('joinin'));
  assert.strictEqual(dbg.currentTextbook(), 'joinin');
  assert.strictEqual(store['letter_textbook_v1'], 'joinin', '切换应落盘');
  assert.strictEqual(dbg.packGrades().length, 6);
  assert.strictEqual(dbg.bookWordCount(), 210, '外研三上应回到 210 词');
});

console.log('检查项        : ' + (7 - failed));
if (failed) { console.log('TEXTBOOK_FAIL ' + failed); process.exit(1); }
console.log('TEXTBOOK_OK');
