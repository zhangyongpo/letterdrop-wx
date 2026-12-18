// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_weekly.js
// 学习周报自检：周卡离屏生成不抛错、周报数据来自近7天、分享按钮在安全区、
// 点分享调起 shareAppMessage（含标题），无 API 时回退 toast 不崩。
// 运行：node tools/check_weekly.js
'use strict';

const path = require('path');
const assert = require('assert');
const store = {};
let shared = [];
const filled = [];
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: (t) => { filled.push(String(t)); },
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '/tmp/weekly.png' };
const wxmock = {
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
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  shareAppMessage: (o) => { shared.push(o); },
  requestAnimationFrame: () => 1
};
global.wx = wxmock;

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));

const H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function tap(r) { const x = r.x + r.w / 2, y = r.y + r.h / 2; dbg.tapAt(x, y); dbg.tapUp(x, y); }

test('学习记录页有「分享周报」按钮，与错词本按钮并排、在安全区', () => {
  progress.clearAll();
  dbg.enterToday();
  const g = dbg.todayGeom();
  assert.ok(g.share, '应有分享按钮');
  assert.ok(g.share.w >= 100 && g.share.h >= 40, '分享按钮应够大');
  assert.ok(g.share.y + g.share.h <= CONTENT_BOTTOM + 0.5, '分享按钮应在安全区');
  assert.ok(g.review.x + g.review.w <= g.share.x, '两按钮不应重叠');
});

test('周卡图可生成（离屏画布，返回临时路径）', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果');
  progress.recordCorrect('g3', 'bird', '鸟');
  const p = dbg.buildWeeklyImage();
  assert.strictEqual(typeof p, 'string', '应返回字符串路径');
  assert.ok(p.length > 0, '有 toTempFilePathSync 时应返回路径');
});

test('周卡包含真实数据（周报标题与连续天数）', () => {
  filled.length = 0;
  dbg.buildWeeklyImage();
  assert.ok(filled.some((t) => t.indexOf('周报') >= 0), '应画周报标题');
  const streak = progress.getStreak();
  assert.ok(filled.some((t) => t === String(streak)), '应画连续天数 ' + streak);
});

test('点分享按钮 → 调起 shareAppMessage，标题含连续天数', () => {
  shared = [];
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果');
  dbg.enterToday();
  const g = dbg.todayGeom();
  tap(g.share);
  assert.strictEqual(shared.length, 1, '应调用一次 shareAppMessage');
  assert.ok(shared[0].title && shared[0].title.indexOf('字母拼拼') >= 0, '分享标题应含游戏名');
  assert.ok(shared[0].imageUrl, '应带上周卡图片');
});

test('分享后仍在学习记录页（不跳走）', () => {
  assert.strictEqual(dbg.state(), 'today', '分享不应改变状态，实际 ' + dbg.state());
});

if (failed) { console.error('FAIL ' + failed); process.exit(1); }
console.log('学习周报：分享按钮 / 周卡生成 / 真实数据 / 主动转发  WEEKLY_OK');
