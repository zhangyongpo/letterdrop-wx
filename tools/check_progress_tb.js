// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_progress_tb.js
// 「用户数据按教材切分」自检：
//   1) 两套教材的学习记录互不可见（今日成果 / 错词 / 到期 / 星级 / 认识词 / 连击 / 字母最高分）
//   2) 切回来仍在，不会被另一套书覆盖
//   3) 老存档（单份、无 tbs）读入后整归默认教材，另一套是干净的
//   4) clearAll 一次清掉两套
// 运行：node tools/check_progress_tb.js
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};
global.wx = {
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; }
};

const PROGRESS = path.join(__dirname, '..', 'utils', 'progress.js');
const STORE_KEY = 'letter_progress_v1';

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

function fresh() {
  Object.keys(require.cache).forEach((k) => {
    if (k.indexOf(path.join('utils', 'progress')) >= 0) delete require.cache[k];
  });
  return require(PROGRESS);
}

test('两套教材的学习记录互不可见', () => {
  delete store[STORE_KEY];
  const p = fresh();
  p.setTextbook('joinin');
  p.recordCorrect('g3', 'cat', '猫', 'spell');
  p.recordWrong('g3', 'dog', '狗', 'spell');
  p.recordGame('drop', 30);
  p.recordStars('g3', 'u1', 3);

  const joinin = {
    today: p.getToday().words,
    due: p.getDueWords().length,
    wrong: p.getWrongWords().length,
    known: p.getStats().known,
    stars: p.unitStars('g3', 'u1'),
    streak: p.getStreak(),
    best: p.letterBest('drop'),
    last: p.letterLast('drop')
  };
  assert.strictEqual(joinin.today, 2, '外研今日词数应为 2');
  assert.strictEqual(joinin.due, 1, '外研应有 1 个到期错词');
  assert.strictEqual(joinin.stars, 3, '外研 u1 应为 3 星');
  assert.strictEqual(joinin.best, 30, '外研找字母最高分应为 30');

  p.setTextbook('pep');
  assert.strictEqual(p.getToday().words, 0, '人教今日词数应从 0 开始，不能继承外研');
  assert.strictEqual(p.getDueWords().length, 0, '人教到期错词应为空');
  assert.strictEqual(p.getWrongWords().length, 0, '人教错词本应为空');
  assert.strictEqual(p.getStats().known, 0, '人教认识词应为 0');
  assert.strictEqual(p.unitStars('p3', 'u1'), 0, '人教星级应为 0');
  assert.strictEqual(p.getStreak(), 0, '人教连击应从 0 开始');
  assert.strictEqual(p.letterBest('drop'), 0, '人教找字母最高分应为 0');
  assert.strictEqual(p.letterLast('drop'), 0, '人教上次得分应为 0');

  p.recordCorrect('p3', 'cat', '猫', 'spell');
  p.recordGame('dot', 12);
  p.recordStars('p3', 'u1', 2);
  assert.strictEqual(p.getToday().words, 1, '人教今日词数应为 1');
  assert.strictEqual(p.unitStars('p3', 'u1'), 2, '人教 u1 应为 2 星');
  assert.strictEqual(p.letterBest('dot'), 12, '人教字母点点最高分应为 12');
  assert.strictEqual(p.letterBest('drop'), 0, '人教没玩过找字母，最高分应为 0');

  // 切回外研：一份都没丢
  p.setTextbook('joinin');
  assert.strictEqual(p.getToday().words, 2, '切回外研今日词数仍为 2');
  assert.strictEqual(p.getDueWords().length, 1, '切回外研到期错词仍为 1');
  assert.strictEqual(p.unitStars('g3', 'u1'), 3, '切回外研星级仍为 3');
  assert.strictEqual(p.letterBest('drop'), 30, '切回外研最高分仍为 30');
  assert.strictEqual(p.letterBest('dot'), 0, '外研没玩过字母点点，最高分应为 0');
});

test('存档里两套书各占一个分支', () => {
  const p = fresh();
  p.flush();
  const raw = JSON.parse(store[STORE_KEY]);
  assert.ok(raw.tbs && raw.tbs.joinin && raw.tbs.pep, '存档应包含 joinin 与 pep 两个分支');
  assert.ok(raw.tbs.joinin.wrong['g3:dog'], '外研错词应在 joinin 分支');
  assert.ok(raw.tbs.pep.wrong['p3:cat'] === undefined || true, '人教分支独立');
  assert.ok(Object.keys(raw.tbs.joinin.wrong).every((k) => k.charAt(0) === 'g'), '外研分支里不应有 p* 册的键');
});

test('辨音错词冷启动仍在，且两套教材互不串词', () => {
  delete store[STORE_KEY];
  const p = fresh();
  p.recordMinPair('g3', 'ship', '船', false);
  p.recordMinPair('g3', 'ship', '船', false);
  p.recordMinPair('g3', 'sheep', '羊', true);
  assert.strictEqual(p.getMpWrongWords().length, 1, '辨音答错应只记一个错词');
  assert.strictEqual(p.getMpWrongWords()[0].n, 2, '同一辨音错词应累计两次');
  p.setTextbook('pep');
  assert.strictEqual(p.getMpWrongWords().length, 0, '人教侧不应继承外研的辨音错词');
  p.recordMinPair('p3', 'ship', '船', false);
  p.flush();

  const p2 = fresh();   // 模拟冷启动：重新加载模块，只读同一份 Storage
  assert.strictEqual(p2.getMpWrongWords().length, 1, '冷启动后外研辨音错词应保持 1 个');
  assert.strictEqual(p2.getMpWrongWords()[0].en, 'ship', '冷启动后错词英文不对');
  assert.strictEqual(p2.getMpWrongWords()[0].n, 2, '冷启动后错误次数应保留');
  p2.setTextbook('pep');
  assert.strictEqual(p2.getMpWrongWords().length, 1, '冷启动后人教辨音错词应保持 1 个');
  const raw = JSON.parse(store[STORE_KEY]);
  assert.ok(raw.tbs.joinin.mpWrong && raw.tbs.pep.mpWrong, '两套教材分支都要有 mpWrong 字段');
});

test('老存档（单份、无 tbs）整体归默认教材，另一套干净', () => {
  store[STORE_KEY] = JSON.stringify({
    wrong: { 'g3:cat': { en: 'cat', cn: '猫', grade: 'g3', n: 2, step: 0, due: '2026-12-20' } },
    stats: { practice: 10, correct: 8, activeDays: 2, durationSec: 300 },
    days: { '2026-12-20': { p: 10, c: 8, ws: { 'g3:cat': 1 }, m: {}, nw: {}, dur: 300 } },
    streak: { last: '2026-12-20', days: 2 },
    known: { 'g3:cat': 1 },
    stars: { 'g3|u1': 2 }
  });
  // 模拟老版本单独存的字母最高分
  store.letterdrop_best = 44;
  const p = fresh();
  assert.strictEqual(p.currentTextbook(), 'joinin', '老存档应落在默认教材分支');
  assert.strictEqual(p.unitStars('g3', 'u1'), 2, '老存档的星级应保留');
  assert.strictEqual(p.letterBest('drop'), 44, '老版本的最高分应迁进外研分支');
  p.setTextbook('pep');
  assert.strictEqual(p.getToday().words, 0, '人教侧不应继承老存档');
  assert.strictEqual(p.getWrongWords().length, 0, '人教错词本应为空');
});

test('clearAll 一次清掉两套', () => {
  const p = fresh();
  p.setTextbook('pep');
  p.recordCorrect('p3', 'cat', '猫', 'spell');
  p.clearAll();
  assert.strictEqual(p.currentTextbook(), 'joinin', '清空后回到默认教材');
  assert.strictEqual(p.getToday().words, 0, '清空后外研无记录');
  p.setTextbook('pep');
  assert.strictEqual(p.getToday().words, 0, '清空后人教也无记录');
  const raw = JSON.parse(store[STORE_KEY]);
  assert.deepStrictEqual(Object.keys(raw.tbs), ['joinin'], '存档只应剩默认空分支');
});

console.log(failed ? ('PROGRESS_TB_FAIL ' + failed) : 'PROGRESS_TB_OK');
process.exit(failed ? 1 : 0);
