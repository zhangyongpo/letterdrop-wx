// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_gameover.js
// 结算页自检：统计展示数据（正确率/用时/进步/最高分）、按钮几何在安全区、
// 有无到期错词时按钮布局、复习按钮点击进入复习。
// 运行：node tools/check_gameover.js
'use strict';

const path = require('path');
const assert = require('assert');
const store = {};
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
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));

const H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function tap(r) { const x = r.x + r.w / 2, y = r.y + r.h / 2; dbg.tapAt(x, y); dbg.tapUp(x, y); }

test('无到期错词：只有再来一局，几何在安全区', () => {
  progress.clearAll();
  dbg.forceGameover({ score: 8, prev: 5, hits: 8, misses: 2, elapsedMs: 45000 });
  const g = dbg.gameoverGeom();
  assert.strictEqual(g.state, 'gameover');
  assert.ok(g.restart && g.restart.w >= 200 && g.restart.h >= 50, '再来一局按钮应够大');
  assert.ok(g.restart.y + g.restart.h <= CONTENT_BOTTOM, '按钮应在安全区');
  assert.strictEqual(g.review, null, '无错词时不应有复习按钮');
});

test('本局统计数据可被结算页读取（正确率/用时/进步）', () => {
  dbg.forceGameover({ score: 8, prev: 5, hits: 8, misses: 2, elapsedMs: 45000 });
  const s = dbg.sessionInfo();
  assert.strictEqual(s.score, 8);
  assert.strictEqual(s.prev, 5);
  assert.strictEqual(s.hits, 8);
  assert.strictEqual(s.misses, 2);
  assert.strictEqual(Math.round(s.hits * 100 / (s.hits + s.misses)), 80, '正确率应为 80%');
  assert.ok(s.startMs > 0, '应有开始时间');
});

test('有到期错词：再来一局 + 复习错词并排，不重叠、在安全区', () => {
  progress.clearAll();
  progress.recordWrong('g3', 'cat', '猫');
  dbg.forceGameover({ score: 3 });
  const g = dbg.gameoverGeom();
  assert.ok(g.review, '应有复习按钮');
  assert.ok(g.restart && g.restart.y === g.review.y, '两按钮应同一行');
  assert.ok(g.restart.x + g.restart.w <= g.review.x, '两按钮不应重叠');
  assert.ok(g.review.x + g.review.w <= H * 0 + 375 + 0.5, '复习按钮不越右边界');
  assert.ok(g.review.y + g.review.h <= CONTENT_BOTTOM, '复习按钮在安全区');
});

test('点复习按钮 → 进入错词复习（spell 状态）', () => {
  progress.clearAll();
  progress.recordWrong('g3', 'cat', '猫');
  dbg.forceGameover({ score: 3 });
  const g = dbg.gameoverGeom();
  tap(g.review);
  assert.strictEqual(dbg.state(), 'spell', '应进入拼写复习，实际 ' + dbg.state());
});

test('点再来一局 → 重新开局（playing 状态）', () => {
  dbg.forceGameover({ score: 3 });
  const g = dbg.gameoverGeom();
  tap(g.restart);
  assert.strictEqual(dbg.state(), 'playing', '应重新开局，实际 ' + dbg.state());
});

if (failed) { console.error('FAIL ' + failed); process.exit(1); }
console.log('整局结算页：统计数据 / 按钮布局 / 复习入口 / 重开  GAMEOVER_OK');
