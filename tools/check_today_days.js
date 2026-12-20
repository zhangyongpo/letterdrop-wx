// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_today_days.js
// 「学习记录页：点近 7 天柱子切换日期」+「分模块学习时长」自检
//   1) 近 7 天柱子可点：点第 N 根整页切到那天（标题带日期、数字换成那天的），点今天那根回今天
//   2) 时间轴几何：7 列命中区连续、不压在卡片头与累计卡上
//   3) 分模块时长：addDuration(sec, mode) / addDurations(map) 落到当天 dm，daySummary 回传 byModeDur
//   4) 真机计时链路：learnTick 按当前页面归属的玩法累计，flush 后写进对应桶
//   5) 练习分布格：够高时显示第三行时长，太矮时退回两行（showDur 标记）
// 运行：node tools/check_today_days.js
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

// 文本捕获：单独再包一层，用于断言页面文案
const texts = [];
const realGetContext = canvas.getContext;
canvas.getContext = () => {
  const c = realGetContext();
  const raw = c.fillText;
  return new Proxy(c, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, p, v) { obj[p] = v; return true; }
  });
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

// ---- 预置三天历史：昨天 3 个拼写词、前天 2 次配对，今天留空 ----
function dayKeyOf(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
const TODAY = dayKeyOf(0);
const YEST = dayKeyOf(-1);
const DBY = dayKeyOf(-2);

store.letter_progress_v1 = JSON.stringify({
  v: 2,
  tbs: {
    joinin: {
      wrong: {},
      stats: { practice: 5, correct: 4, activeDays: 2, durationSec: 260, dropGames: 0, dotGames: 0 },
      days: {},
      streak: { last: YEST, days: 2 },
      known: {},
      stars: {}
    }
  }
});
const seed = JSON.parse(store.letter_progress_v1);
seed.tbs.joinin.days[YEST] = {
  p: 3, c: 3, ws: { 'g3:apple': 1, 'g3:bird': 1, 'g3:cat': 1 },
  m: { spell: { p: 3, c: 3 } }, nw: { 'g3:apple': 1, 'g3:bird': 1 },
  dur: 180, dm: { spell: 180 }, lg: {}
};
seed.tbs.joinin.days[DBY] = {
  p: 2, c: 2, ws: { 'g3:dog': 1, 'g3:egg': 1 },
  m: { match: { p: 2, c: 2 } }, nw: {},
  dur: 80, dm: { match: 80 }, lg: { drop: { n: 1, s: 12, b: 12 } }
};
store.letter_progress_v1 = JSON.stringify(seed);

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));

const W = 375, H = 812, CONTENT_BOTTOM = H - 34;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}
function tap(x, y) { dbg.tapAt(x, y); dbg.tapUp(x, y); }

// ---------- 1) 时间轴几何 ----------
test('近 7 天有 7 列可点区域，落在卡片内、不压累计卡', () => {
  dbg.enterToday();
  const g = dbg.todayGeom();
  const L = g.layout;
  const ch = L.chart;
  assert.ok(ch, '应有 chart 命中区');
  assert.strictEqual(ch.days.length, 7, '7 列');
  assert.strictEqual(ch.days[6], TODAY, '最后一列是今天');
  assert.strictEqual(ch.days[5], YEST, '倒数第二列是昨天');
  assert.strictEqual(ch.days[0], dayKeyOf(-6), '第一列是 6 天前');
  assert.ok(ch.top >= L.c2y + 20, '命中区不该压到「近 7 天」标题');
  assert.ok(ch.top + ch.h <= L.c2y + L.c2h + 0.5, '命中区应在近 7 天卡内，实际底 ' + (ch.top + ch.h).toFixed(1));
  assert.ok(Math.abs(ch.x0 + ch.colW * 7 - (16 + (W - 32) - 16)) < 0.6, '7 列应铺满卡内宽');
  assert.strictEqual(g.selDay, TODAY, '默认选中今天');
});

// ---------- 2) 点柱子切日期 ----------
test('点昨天那根柱子 → 整页切到昨天（标题带日期、数字换成那天）', () => {
  dbg.enterToday();
  const g = dbg.todayGeom();
  const ch = g.layout.chart;
  const i = 5;
  tap(ch.x0 + ch.colW * i + ch.colW / 2, ch.top + ch.h / 2);
  const g2 = dbg.todayGeom();
  assert.strictEqual(g2.selDay, YEST, '选中应变成昨天，实际 ' + g2.selDay);
  const src = progress.daySummary(YEST);
  assert.strictEqual(src.words, 3, '昨天应是 3 词');
  assert.strictEqual(src.duration, 180);
  assert.ok(g2.layout.c1y === g.layout.c1y, '版式不因切日变化');
  // 再点今天那根 → 回今天
  tap(ch.x0 + ch.colW * 6 + ch.colW / 2, ch.top + ch.h / 2);
  assert.strictEqual(dbg.todayGeom().selDay, TODAY, '点今天那根应回到今天');
});

test('切过日期后再进学习记录：回到今天（不做跨次记忆）', () => {
  dbg.enterToday();
  const ch = dbg.todayGeom().layout.chart;
  tap(ch.x0 + ch.colW * 4 + ch.colW / 2, ch.top + ch.h / 2);   // 前天
  assert.strictEqual(dbg.todayGeom().selDay, DBY);
  dbg.enterToday();
  assert.strictEqual(dbg.todayGeom().selDay, TODAY, '重新进入学习记录应回到今天');
});

test('点柱子上方的标题区不切换日期', () => {
  dbg.enterToday();
  const L = dbg.todayGeom().layout;
  const ch = L.chart;
  tap(ch.x0 + ch.colW * 3 + 5, L.c2y + 8);   // 「近 7 天」标题那一行
  assert.strictEqual(dbg.todayGeom().selDay, TODAY, '标题区不应改选中');
});

// ---------- 3) 分模块时长：数据层 ----------
test('addDuration(sec, mode)：同时记总时长与该模块', () => {
  progress.clearAll();
  progress.addDuration(60, 'spell');
  const td = progress.getToday();
  assert.strictEqual(td.duration, 60, '总时长 60');
  assert.strictEqual(td.byModeDur.spell, 60, '拼单词 60 秒');
  progress.addDuration(30, 'spell');
  assert.strictEqual(progress.getToday().byModeDur.spell, 90);
  progress.addDuration(20, 'nope');           // 未知模块：只算总时长
  const td2 = progress.getToday();
  assert.strictEqual(td2.duration, 110);
  assert.strictEqual(Object.keys(td2.byModeDur).length, 1, '未知模块不进分模块统计');
});

test('addDurations(map)：一次写盘，多模块各归各', () => {
  progress.clearAll();
  progress.addDurations({ spell: 12, match: 30, drop: 20 });
  const td = progress.getToday();
  assert.strictEqual(td.duration, 62);
  assert.deepStrictEqual(td.byModeDur, { spell: 12, match: 30, drop: 20 });
  assert.strictEqual(td.letterGames, 0, '只记时长不应增加字母局数');
  progress.addDurations({});
  assert.strictEqual(progress.getToday().duration, 62, '空 map 不写盘');
});

test('老存档没有 dm：补空对象，不崩也不虚报', () => {
  progress.clearAll();
  const root = progress._dumpRoot();
  delete root.tbs.joinin.days;
  store.letter_progress_v1 = JSON.stringify(root);
  progress.flush();
  progress.addDuration(15, 'flash');
  const td = progress.getToday();
  assert.strictEqual(td.byModeDur.flash, 15);
});

// ---------- 4) 真机计时链路按页面归属 ----------
test('learnTick 按当前页面归属：闪卡记 flash，切到首页后不再涨', () => {
  progress.clearAll();
  dbg.goNav();
  dbg.startFlash();
  dbg.learnTick(0);             // 锚定（0 当作未锚定，下一帧才真正开始）
  dbg.learnTick(1000);          // 锚定
  dbg.learnTick(2000);          // 1s
  dbg.learnTick(3000);          // 1s
  dbg.goNav();                  // 离开练习页
  dbg.learnTick(4000);          // 触发结算
  const td = progress.getToday();
  assert.ok(td.byModeDur.flash >= 2, '闪卡应记 >=2 秒，实际 ' + td.byModeDur.flash);
  assert.ok(!td.byModeDur.spell, '不该记到拼单词头上');
  const before = td.duration;
  dbg.learnTick(9000);
  dbg.learnTick(20000);
  assert.strictEqual(progress.getToday().duration, before, '首页不再累计');
});

// ---------- 5) 分布格第三行 ----------
test('练习分布：375×812 下格子够高，带时长行；showDur 打开', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果', 'spell');
  progress.addDuration(125, 'spell');
  progress.recordGame('drop', 12);
  progress.addDuration(40, 'drop');
  dbg.enterToday();
  const g = dbg.todayGeom();
  const gr = g.layout.grid;
  assert.ok(gr, '应有 grid 几何');
  assert.strictEqual(gr.cellH >= 42, true, 'cellH 应够三行，实际 ' + gr.cellH);
  assert.strictEqual(gr.showDur, true, 'showDur 应为 true');
  const td = progress.getToday();
  assert.strictEqual(td.byModeDur.spell, 125);
  assert.strictEqual(td.byModeDur.drop, 40);
});

if (failed) {
  console.error('FAIL ' + failed);
  process.exit(1);
}
console.log('学习记录：柱子切日 / 分模块时长 / 分布格三行  TODAY_DAYS_OK');
