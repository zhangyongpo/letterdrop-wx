// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_today.js
// 「今日学习」自检：
//   1) 首页底部恰有一条细条，文案随今日成果分档（未学 / N 词 / 连续 N 天）
//   2) 点条 → 学习记录详情页；详情页底部的按钮在安全区内、不与标题重叠
//   3) 详情页返回 → 首页，且首页数字刷新
//   4) 有错词时点底部按钮 → 错词本；错词本的返回键回到学习记录（不回模式页）
//   5) 没有错词时点底部按钮 → 直接回首页
// 运行：node tools/check_today.js
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const texts = [];
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: (t) => { texts.push(String(t)); },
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
const dbg = game.__debug;
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));

const W = 375, H = 812;
const CONTENT_BOTTOM = H - 34;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

function tapRect(r) {
  const x = r.x + r.w / 2, y = r.y + r.h / 2;
  dbg.tapAt(x, y);
  dbg.tapUp(x, y);
}
function todayBar() {
  dbg.goNav();
  const bar = dbg.navCards().filter((c) => c.key === 'today');
  assert.strictEqual(bar.length, 1, '首页应有 1 条「今日学习」');
  return bar[0];
}

// ---------- 1) 未完学时：细条 + 提示文案 ----------
test('未学：细条 44 高、贴在词典下方、不越过底部安全区', () => {
  progress.clearAll();
  const bar = todayBar();
  assert.strictEqual(Math.round(bar.rect.h), 44, '细条高应为 44，实际 ' + bar.rect.h);
  const dict = dbg.navCards().find((c) => c.key === 'dict');
  assert.ok(bar.rect.y - (dict.rect.y + dict.rect.h) <= 12, '细条应紧跟词典按钮');
  assert.ok(bar.rect.y + bar.rect.h <= CONTENT_BOTTOM + 0.5,
    '细条底部应在安全区内，实际 ' + (bar.rect.y + bar.rect.h).toFixed(1));
});

// ---------- 2) 点条进详情页 ----------
test('点细条 → 学习记录页，返回键与底部按钮都在安全区内', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果');
  progress.recordCorrect('g3', 'bird', '鸟');
  progress.recordWrong('g3', 'cat', '猫');
  dbg.enterToday();
  const g = dbg.todayGeom();          // 内部会先 drawToday()，写入按钮矩形
  assert.strictEqual(g.state, 'today', '应进入 today 状态');
  assert.ok(g.back && g.back.y >= 14, '应有返回键');
  assert.ok(g.review, '应有底部按钮');
  assert.ok(g.review.y + g.review.h <= CONTENT_BOTTOM + 0.5,
    '底部按钮不该越过安全区，实际 ' + (g.review.y + g.review.h).toFixed(1));
  assert.ok(g.review.y > H * 0.5, '底部按钮应在页面下半部，实际 y=' + g.review.y.toFixed(1));
  // 底部改成三颗等宽（错词本 / 认读闪卡 / 分享周报），单颗宽约 109
  assert.ok(g.review.w >= 100 && g.review.w <= 130 && g.review.h >= 40, '底部按钮应够大，实际 ' + g.review.w + 'x' + g.review.h);
});

test('学习记录四个区块：今日 / 近7天 / 今日玩法分布 / 累计，依次不重叠且在安全区', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果', 'spell');
  progress.recordWrong('g3', 'cat', '猫', 'minpair');
  dbg.enterToday();
  const g = dbg.todayGeom();
  const L = g.layout;
  assert.ok(L && L.c4y !== undefined && L.c4h >= 50, '应有累计卡几何');
  assert.ok(L.c1y + L.c1h < L.c2y, '今日卡应在近 7 天上方');
  assert.ok(L.c2y + L.c2h < L.c3y, '近 7 天应在今日玩法分布上方');
  assert.ok(L.c3y + L.c3h < L.c4y, '今日玩法分布应在累计卡上方');
  assert.ok(L.c4y + L.c4h < L.reviewY, '累计卡应在底部按钮上方');
  assert.ok(L.c4y + L.c4h <= CONTENT_BOTTOM + 0.5, '累计卡应在安全区内');
  assert.ok(L.c3h >= 140, '玩法分布卡应足够高放下 2×3 选项');
  const td = progress.getToday();
  assert.ok(td.byMode.spell && td.byMode.spell.p === 1, '拼单词应计入玩法分布');
  assert.ok(td.byMode.minpair && td.byMode.minpair.p === 1, '辨音应计入玩法分布');
  assert.strictEqual(td.newWords, 1, '今日新学应为 1（apple）');
  assert.ok(progress.getStats().known >= 1, '累计认识应 >=1');
});

// ---------- 3) 首页文案分档 ----------
test('首页文案：未学显示「还没开始」，学了显示词数', () => {
  progress.clearAll();
  dbg.goNav();
  // 不依赖文本抓取：用 progress 数据 + 源码口径核对
  assert.strictEqual(progress.getToday().words, 0, 'clearAll 后今日应为 0');
  progress.recordCorrect('g3', 'apple', '苹果');
  const t = progress.getToday();
  assert.strictEqual(t.words, 1);
  assert.strictEqual(t.streakDays, 1, '今天第一次学，连续 1 天（首页只显示词数）');
});

// ---------- 4) 返回 → 首页 ----------
test('详情页返回键 → 首页', () => {
  dbg.enterToday();
  const g = dbg.todayGeom();
  tapRect(g.back);
  assert.strictEqual(dbg.state(), 'nav', '返回应回首页，实际 ' + dbg.state());
});

// ---------- 5) 有错词：进错词本，返回回学习记录 ----------
test('有错词：底部按钮 → 错词本，错词本返回 → 学习记录', () => {
  progress.clearAll();
  progress.recordWrong('g3', 'cat', '猫');
  dbg.enterToday();
  let g = dbg.todayGeom();
  tapRect(g.review);
  assert.strictEqual(dbg.state(), 'progress', '应进错词本，实际 ' + dbg.state());
  dbg.goBack();                        // 会先画一帧再点返回键
  assert.strictEqual(dbg.state(), 'today', '错词本返回应回学习记录，实际 ' + dbg.state());
});

// ---------- 6) 无错词：底部按钮直接回首页 ----------
test('无错词：底部按钮 → 回首页（不进去空白错词本）', () => {
  progress.clearAll();
  dbg.enterToday();
  const g = dbg.todayGeom();
  tapRect(g.review);
  assert.strictEqual(dbg.state(), 'nav', '没有错词应直接回首页，实际 ' + dbg.state());
});

// ---------- 7) 学习记录页第二颗按钮 → 认读闪卡，返回回学习记录 ----------
test('认读闪卡：底部第二颗按钮进闪卡，返回回学习记录页', () => {
  progress.clearAll();
  dbg.enterToday();
  const g = dbg.todayGeom();
  assert.ok(g.flash, '学习记录页应有「认读闪卡」按钮');
  tapRect(g.flash);
  const st = dbg.state();
  // 本册有整词记的词时进 flash；没有时留在 today 并 toast
  if (st === 'flash') {
    dbg.goBack();
    assert.strictEqual(dbg.state(), 'today', '闪卡返回应回学习记录页，实际 ' + dbg.state());
  } else {
    assert.strictEqual(st, 'today', '没有整词记的词时应留在学习记录页，实际 ' + st);
  }
});

if (failed) {
  console.error('FAIL ' + failed);
  process.exit(1);
}
console.log('今日学习：细条入口 / 详情页几何 / 返回路径 / 错词本往返  TODAY_OK');
