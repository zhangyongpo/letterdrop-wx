// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_learning_ext.js
// 学习记录扩展自检（学习时长 / 认读闪卡 / 找字母 / 字母点点）：
//   A. 数据层：recordFlash 不动错词本、recordGame 局数/得分/当日最高、addDuration 每日与累计、
//      老数据兼容、clearAll 重置；
//   B. 游戏接入：闪卡自评写入进度、endGame 记一局字母玩法且不重复计、主循环计时只在练习页累计；
//   C. 展示：学习记录页 9 格（7 单词玩法 + 2 字母玩法）不重叠在安全区、今日卡/累计卡显示时长、
//      首页今日条兼容「只玩字母游戏 / 只计时长」，周报含本周时长与字母游戏局数。
// 运行：node tools/check_learning_ext.js  → 打印 LEARNING_EXT_OK
'use strict';

const path = require('path');
const assert = require('assert');

// ============ A. 数据层（独立存储桩，不加载 game.js） ============
const rawStore = {};
global.wx = {
  getStorageSync: (k) => rawStore[k] || '',
  setStorageSync: (k, v) => { rawStore[k] = v; }
};

const AD = require.resolve('../platform/adapter');
const P = require.resolve('../utils/progress');
// 落盘改成 800ms 合并写之后，换实例前必须先丢掉上一个实例挂着的定时器，
// 否则它会在之后把旧快照写回 rawStore，污染后面的用例（真实运行只有单实例，不存在此问题）。
let lastProgress = null;
function reloadProgress() {
  if (lastProgress && typeof lastProgress._discard === 'function') lastProgress._discard();
  delete require.cache[P];
  delete require.cache[AD];
  lastProgress = require('../utils/progress');
  return lastProgress;
}
function dayBack(n) {
  const t = new Date();
  t.setDate(t.getDate() - n);
  const m = t.getMonth() + 1, d = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
}
let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('A1 新装：时长 / 字母玩法 / 闪卡分布默认全 0', () => {
  delete rawStore['letter_progress_v1'];
  const p = reloadProgress();
  const st = p.getStats();
  const td = p.getToday();
  assert.strictEqual(st.durationSec, 0);
  assert.strictEqual(st.dropGames, 0);
  assert.strictEqual(st.dotGames, 0);
  assert.strictEqual(td.duration, 0);
  assert.strictEqual(td.letterGames, 0);
  assert.deepStrictEqual(td.letters.drop, { n: 0, s: 0, b: 0 });
  assert.deepStrictEqual(td.letters.dot, { n: 0, s: 0, b: 0 });
  assert.strictEqual(p.MODES.flash, '认读闪卡');
  assert.ok(p.MODE_ORDER.indexOf('flash') >= 0 && p.MODE_ORDER.indexOf('flash') < p.MODE_ORDER.indexOf('other'));
});

test('A2 recordFlash 计入练习分布/今日词数/认识词，但不进错词本也不推进错词排期', () => {
  delete rawStore['letter_progress_v1'];
  const p = reloadProgress();
  p.recordWrong('g3', 'cat', '猫', 'spell');          // 错词本现有 1 条，step=0 due=今天
  const before = p.getWrongWords()[0];
  assert.strictEqual(before.en, 'cat');
  p.recordFlash('g3', 'cat', '猫', true);             // 闪卡自评「认得」：不应推进复习排期
  assert.strictEqual(p.getWrongWords().length, 1, '闪卡不应改动错词本');
  assert.strictEqual(p.getWrongWords()[0].step, 0, '闪卡「认得」不应推进错词 step');
  assert.strictEqual(p.getWrongWords()[0].due, before.due, '闪卡「认得」不应改错词 due');
  p.recordFlash('g3', 'dog', '狗', false);            // 闪卡自评「还不熟」：不应加入错词本
  assert.strictEqual(p.getWrongWords().length, 1, '闪卡「还不熟」不应新增错词');
  const td = p.getToday();
  assert.strictEqual(td.byMode.flash.p, 2, '闪卡练习应计 2 次');
  assert.strictEqual(td.byMode.flash.c, 1, '闪卡答对 1 次');
  assert.strictEqual(td.byMode.flash.acc, 50, '闪卡正确率 50%');
  assert.strictEqual(td.words, 2, '闪卡词计入今日词数');
  assert.strictEqual(td.newWords, 1, '仅「认得」的 cat 计今日新学');
  assert.ok(p.getStats().known >= 1, '「认得」计入累计认识');
});

test('A3 recordGame：局数 / 总分 / 当日最高 / 累计局数 / 活跃与连续', () => {
  delete rawStore['letter_progress_v1'];
  const p = reloadProgress();
  p.recordGame('drop', 12);
  p.recordGame('dot', 30);
  p.recordGame('dot', 10);
  assert.strictEqual(p.recordGame('other', 99), null, '未知玩法应忽略');
  const td = p.getToday();
  assert.deepStrictEqual(td.letters.drop, { n: 1, s: 12, b: 12 });
  assert.deepStrictEqual(td.letters.dot, { n: 2, s: 40, b: 30 }, '两局点点：总分 40、最高 30');
  assert.strictEqual(td.letterGames, 3);
  const st = p.getStats();
  assert.strictEqual(st.dropGames, 1);
  assert.strictEqual(st.dotGames, 2);
  assert.strictEqual(st.practice, 0, '字母玩法不混入单词练习次数');
  assert.strictEqual(st.activeDays, 1, '玩字母游戏也算当天学习');
  assert.strictEqual(p.getToday().streakDays, 1, '连续天数应为 1');
});

test('A4 addDuration：按秒累加每日与累计，非法值忽略', () => {
  delete rawStore['letter_progress_v1'];
  const p = reloadProgress();
  p.addDuration(45);
  p.addDuration(90);
  p.addDuration(0); p.addDuration(-5); p.addDuration('x'); p.addDuration(NaN);
  const td = p.getToday();
  assert.strictEqual(td.duration, 135);
  assert.strictEqual(p.getStats().durationSec, 135);
  assert.strictEqual(p.getToday().streakDays, 1);
});

test('A5 老数据兼容：缺 dur / lg / 新统计字段时补 0，升级后可继续写入', () => {
  rawStore['letter_progress_v1'] = JSON.stringify({
    wrong: {},
    stats: { practice: 9, correct: 7 },
    days: { [dayBack(0)]: { p: 9, c: 7, ws: { 'g3:apple': 1 } } },
    streak: { last: dayBack(0), days: 1 }
  });
  const p = reloadProgress();
  const td0 = p.getToday();
  assert.strictEqual(td0.duration, 0);
  assert.strictEqual(td0.letterGames, 0);
  assert.deepStrictEqual(td0.letters.drop, { n: 0, s: 0, b: 0 });
  const st0 = p.getStats();
  assert.strictEqual(st0.durationSec, 0);
  assert.strictEqual(st0.dropGames, 0);
  p.recordGame('drop', 7);
  p.addDuration(30);
  const td = p.getToday();
  assert.strictEqual(td.duration, 30);
  assert.strictEqual(td.letters.drop.n, 1);
  assert.strictEqual(p.getStats().durationSec, 30);
  // 重载后仍在：落盘改成 800ms 合并写，重载前必须先 flush（真实运行由切后台/结算触发）
  p.flush();
  const p2 = reloadProgress();
  assert.strictEqual(p2.getToday().duration, 30);
  assert.strictEqual(p2.getToday().letters.drop.b, 7);
});

test('A7 落盘节流：连点答题只写一次盘，flush 后立刻落盘', () => {
  const p = reloadProgress();
  const before = p.saveStats().count;
  const games0 = p.getStats().dropGames;
  const dur0 = p.getToday().duration;
  p.recordGame('drop', 3);
  p.recordGame('drop', 4);
  p.recordGame('drop', 5);
  p.addDuration(12);
  assert.strictEqual(p.saveStats().count, before, '合并窗口内不应写盘');
  assert.strictEqual(p.saveStats().dirty, true, '应挂起脏标记');
  // 内存里已经是新值（界面读的是内存，不受写盘延迟影响）
  assert.strictEqual(p.getStats().dropGames, games0 + 3);
  p.flush();
  assert.strictEqual(p.saveStats().count, before + 1, 'flush 只写一次');
  assert.strictEqual(p.saveStats().dirty, false);
  const p2 = reloadProgress();
  assert.strictEqual(p2.getStats().dropGames, games0 + 3);
  assert.strictEqual(p2.getToday().duration, dur0 + 12);
});

test('A6 clearAll 一并重置时长与字母玩法', () => {
  const p = reloadProgress();
  p.recordGame('dot', 20);
  p.addDuration(60);
  p.clearAll();
  const st = p.getStats();
  const td = p.getToday();
  assert.strictEqual(st.durationSec, 0);
  assert.strictEqual(st.dropGames, 0);
  assert.strictEqual(st.dotGames, 0);
  assert.strictEqual(td.duration, 0);
  assert.strictEqual(td.letterGames, 0);
});

// ============ B/C. 加载 game.js（独立存储桩，捕获绘制文本） ============
const store = {};
const texts = [];
function makeCtx() {
  const grad = { addColorStop: () => {} };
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
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}
const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: () => 1,
  toTempFilePathSync: () => '/tmp/weekly-ext.png'
};
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({
    src: '', obeyMuteSwitch: true, volume: 1, playbackRate: 1,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
  }),
  setInnerAudioOption: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  shareAppMessage: () => {},
  requestAnimationFrame: () => 1
};

// A 部分用的是精简存储桩（无 createCanvas），加载 game.js 前先清掉 adapter/wiki 模块缓存
delete require.cache[AD];
delete require.cache[P];

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));

const W = 375, H = 812, CONTENT_BOTTOM = H - 34;

test('B1 闪卡自评写入学习记录，且不进错词本', () => {
  progress.clearAll();
  dbg.startFlash();
  const before = progress.getToday();
  dbg.judge(true);
  let td = progress.getToday();
  assert.strictEqual(td.practice, before.practice + 1, '闪卡自评应计一次练习');
  assert.strictEqual(td.byMode.flash.p, 1, '闪卡玩法应计 1 次');
  assert.strictEqual(td.byMode.flash.c, 1, '「认得了」计答对');
  assert.strictEqual(progress.getStats().wrongKinds, 0, '闪卡不应新增错词');
  dbg.judge(false);
  td = progress.getToday();
  assert.strictEqual(td.byMode.flash.p, 2, '闪卡累计 2 次');
  assert.strictEqual(td.byMode.flash.c, 1, '其中答对 1 次');
  assert.strictEqual(td.byMode.flash.acc, 50);
  assert.strictEqual(progress.getStats().wrongKinds, 0, '「还不熟」也不进错词本');
});

test('B2 endGame 记一局字母玩法（找字母/字母点点），重复调用不重复计数', () => {
  progress.clearAll();
  dbg.finishGame('drop', 9);
  let td = progress.getToday();
  assert.deepStrictEqual(td.letters.drop, { n: 1, s: 9, b: 9 });
  dbg.endGameNow();    // 同一局再调一次 endGame：应被 sessionRecorded 拦住
  td = progress.getToday();
  assert.strictEqual(td.letters.drop.n, 1, '同一局不应重复计数');
  dbg.finishGame('dot', 23);
  td = progress.getToday();
  assert.deepStrictEqual(td.letters.dot, { n: 1, s: 23, b: 23 });
  assert.strictEqual(td.letterGames, 2);
  const st = progress.getStats();
  assert.strictEqual(st.dropGames, 1);
  assert.strictEqual(st.dotGames, 1);
  assert.strictEqual(st.practice, 0, '字母玩法不污染单词练习次数');
  assert.strictEqual(dbg.state(), 'gameover');
});

test('B3 学习时长只在练习页面累计，离开时结算零头', () => {
  progress.clearAll();
  dbg.goNav();
  dbg.learnTick(0);          // 首页不计时（此时 learnLastMs 未锚定）
  dbg.startFlash();          // 进入练习页（flash）
  dbg.learnTick(1000);       // 锚定
  dbg.learnTick(3000);       // 单帧上限 1s -> 记 1s
  assert.strictEqual(progress.getToday().duration, 0, '未到结算点不落盘');
  dbg.goNav();               // 离开练习页
  dbg.learnTick(4000);       // 结算零头 1s
  assert.strictEqual(progress.getToday().duration, 1, '离开练习页应结算 1 秒');
  // 连续练满 15 秒自动落盘
  dbg.startFlash();
  dbg.learnTick(5000);       // 锚定
  for (let t = 6000; t <= 20000; t += 1000) dbg.learnTick(t);   // 15 个 1s
  assert.strictEqual(progress.getToday().duration, 16, '满 15 秒应落盘，合计 16 秒');
  assert.strictEqual(progress.getStats().durationSec, 16);
  // 回到首页再久也不涨
  dbg.goNav();
  dbg.learnTick(21000);
  dbg.learnTick(31000);
  assert.strictEqual(progress.getToday().duration, 16, '首页不应累计时长');
  // 切后台不计时：通过隐藏态由主循环跳过（这里验证 learnFlush 幂等）
  dbg.learnFlush();
  assert.strictEqual(progress.getToday().duration, 16);
});

test('C1 学习记录页：10 格 4×3 不重叠，今日卡/累计卡显示学习时长', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果', 'spell');
  progress.recordFlash('g3', 'school', '学校', true);
  progress.recordGame('drop', 12);
  progress.addDuration(125);
  texts.length = 0;
  dbg.enterToday();
  const g = dbg.todayGeom();
  const L = g.layout;
  assert.ok(L.c1y + L.c1h < L.c2y && L.c2y + L.c2h < L.c3y && L.c3y + L.c3h < L.c4y && L.c4y + L.c4h < L.reviewY,
    '四块卡应自上而下不重叠');
  assert.ok(L.c4y + L.c4h <= CONTENT_BOTTOM + 0.5, '累计卡在安全区内');
  assert.ok(L.c3h >= 200, '练习分布卡应足够高放下 4×3');
  const gr = L.grid;
  assert.ok(gr && gr.count === 10 && gr.cols === 4 && gr.rows === 3, '应有 10 格（8 单词玩法 + 2 字母玩法）');
  const rects = [];
  for (let i = 0; i < gr.count; i++) {
    const col = i % gr.cols, row = Math.floor(i / gr.cols);
    const r = {
      x: 16 + gr.pad + col * (gr.cellW + gr.gapX) + (row === gr.rows - 1 ? (gr.lastRowDx || 0) : 0),
      y: gr.top + row * (gr.cellH + gr.gapY),
      w: gr.cellW, h: gr.cellH
    };
    assert.ok(r.x >= 16 && r.x + r.w <= W - 16 + 0.5, '格 ' + i + ' 横向应在卡片内');
    assert.ok(r.y >= L.c3y + 30 && r.y + r.h <= L.c3y + L.c3h + 0.5, '格 ' + i + ' 纵向应在练习分布卡内');
    for (const o of rects) {
      const overlap = !(r.x + r.w <= o.x + 0.5 || o.x + o.w <= r.x + 0.5 || r.y + r.h <= o.y + 0.5 || o.y + o.h <= r.y + 0.5);
      assert.ok(!overlap, '格 ' + i + ' 与其他格重叠');
    }
    rects.push(r);
  }
  assert.ok(gr.cellH >= 40, '格子高度应够两行字，实际 ' + gr.cellH);
  assert.ok(texts.some((t) => t.indexOf('认读闪卡') >= 0), '应显示 认读闪卡 格');
  assert.ok(texts.some((t) => t === '找字母' || t === '字母点点'), '应显示字母玩法格');
  assert.ok(texts.some((t) => t.indexOf('新学') >= 0 && t.indexOf('学习') >= 0 && t.indexOf('分钟') >= 0),
    '今日卡应显示学习时长');
  assert.ok(texts.some((t) => t.indexOf('时长') >= 0 && t.indexOf('分钟') >= 0), '累计卡应显示累计时长');
  assert.ok(texts.some((t) => t.indexOf('字母') >= 0 && t.indexOf('局') >= 0), '分布卡头应显示字母游戏局数');
});

test('C2 首页今日条：只玩字母游戏 / 只计时长 也有对应文案', () => {
  progress.clearAll();
  progress.recordGame('dot', 30);
  texts.length = 0;
  dbg.goNav();
  dbg.navCards();            // 重画首页（捕获今日条文案）
  assert.ok(texts.some((t) => t === '字母游戏 1 局'), '只有字母游戏时应显示局数，实际: ' + texts.filter((x) => /字母|还没/.test(x)).join(' / '));
  progress.clearAll();
  progress.addDuration(600);
  texts.length = 0;
  dbg.goNav();
  dbg.navCards();
  assert.ok(texts.some((t) => t === '学习 10 分钟'), '只有时长时应显示时长，实际: ' + texts.filter((x) => /学习|还没/.test(x)).join(' / '));
  progress.clearAll();
  texts.length = 0;
  dbg.goNav();
  dbg.navCards();
  assert.ok(texts.some((t) => t === '还没开始'), '什么都没做仍显示还没开始');
});

test('C3 周报图包含本周学习时长与字母游戏局数', () => {
  progress.clearAll();
  progress.recordCorrect('g3', 'apple', '苹果', 'spell');
  progress.recordGame('drop', 8);
  progress.addDuration(300);
  texts.length = 0;
  dbg.buildWeeklyImage();
  assert.ok(texts.some((t) => t.indexOf('本周学习') >= 0 && t.indexOf('5 分钟') >= 0), '周报应含本周学习时长');
  assert.ok(texts.some((t) => t.indexOf('字母游戏 1 局') >= 0), '周报应含字母游戏局数');
});

if (failed) {
  console.error('FAIL ' + failed);
  process.exit(1);
}
console.log('学习记录扩展：闪卡 / 字母玩法 / 学习时长 / 今日页 3×3 / 首页条 / 周报  LEARNING_EXT_OK');
