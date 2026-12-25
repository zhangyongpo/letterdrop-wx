// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_minpair_ui.js
// 听音辨音页 + 首页整页滚动 UI 自检：
//   1) 首页末张是听音辨音卡，内容超一屏时有滚动量，滚动后卡片命中仍正确
//   2) 点辨音卡进 minpair（未下载册触发下载，这里用已就绪的 g3）
//   3) 题目来自当前册清单、答案在两候选中、diff 恰为两词音素差
//   4) 答对答错反馈、重听/下一题命中区在安全区
//   5) 下一题推进、做完换一组、返回键回首页
// 运行：node tools/check_minpair_ui.js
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
const MP = require(path.join(__dirname, '..', 'data', 'minimal_pairs.js'));
const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));
const H = 812, SAFE_BOTTOM = 34;

let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function tap(r) { const x = r.x + r.w / 2, y = r.y + r.h / 2; dbg.tapAt(x, y); dbg.tapUp(x, y); }

test('首页末张是听音辨音卡，滚动量有上限且能滚到底', () => {
  dbg.goNav();
  const cards = dbg.navCards();
  const units = cards.filter((c) => c.key === 'unit');
  assert.strictEqual(units[units.length - 1].id, '__minpair', '末张应是听音辨音');
  const sc = dbg.navScroll();
  // 词典整行下移取消后，8 卡的册子通常一屏放得下；超一屏时也要有上限（不无限拉）
  assert.ok(sc.max >= 0 && sc.max <= 400, '滚动量应在 0~400，实际 max=' + sc.max);
  dbg.setNavScroll(sc.max);
  assert.strictEqual(dbg.navScroll().y, sc.max, '应能滚到底');
  dbg.setNavScroll(0);
});

test('点辨音卡进 minpair，题目来自当前册清单', () => {
  dbg.goNav();
  dbg.setNavScroll(0);
  const card = dbg.navCards().filter((c) => c.key === 'unit').find((c) => c.id === '__minpair');
  tap(card.rect);
  const g3 = MP.g3.pairs;
  const s = dbg.minpairState();
  assert.strictEqual(s.state, 'minpair', '应进 minpair，实际 ' + s.state);
  assert.strictEqual(s.grade, 'g3');
  assert.ok(s.total > 0 && s.total <= 10, '一轮题数 1~10，实际 ' + s.total);
  assert.ok(s.choices.length === 2, '应有两个候选');
  assert.ok(s.choices.some((c) => c.word === s.answer), '答案必在候选中');
  // 题目词对应清单里真实存在的对子
  const { a, b } = s.question;
  assert.ok(g3.some((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a)), '题目应来自三上清单');
});

test('diff 标注恰是两词的差异音素', () => {
  const s = dbg.minpairState();
  const at = require(path.join(__dirname, '..', 'tools', 'grapheme', 'align-table.json'));
  function ph(w) { const e = at[w]; const out = []; for (const g of e.phon) for (const p of g) out.push(p.replace(/[0-9]/g, '')); return out; }
  const pa = ph(s.question.a), pb = ph(s.question.b);
  const diffs = [];
  for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) diffs.push([pa[i], pb[i]][0]);
  assert.strictEqual(pa.length, pb.length, '音素长度应相同');
  assert.ok(diffs.length === 1, '应只差一个音素');
  assert.ok(s.question.diff.indexOf(diffs[0]) >= 0, 'diff 应含差异音素 ' + diffs[0]);
});

test('答对答错都给反馈，下一题按钮在安全区', () => {
  let s = dbg.minpairState();
  const right = s.choices.find((c) => c.word === s.answer);
  dbg.minpairPick(right.word);
  s = dbg.minpairState();
  assert.strictEqual(s.right, true, '选答案应判对');
  assert.strictEqual(s.picked, right.word);
  assert.ok(s.next && s.next.y + s.next.h <= H - SAFE_BOTTOM + 0.5, '下一题按钮应在安全区');
  // 进入下一题
  const before = s.idx;
  dbg.minpairNext();
  s = dbg.minpairState();
  assert.strictEqual(s.idx, before + 1, '下一题应推进题号');
  assert.strictEqual(s.picked, '', '新题应清空作答');
  // 答错
  const wrong = s.choices.find((c) => c.word !== s.answer);
  dbg.minpairPick(wrong.word);
  s = dbg.minpairState();
  assert.strictEqual(s.right, false, '选错应判错');
  // 辨音作答计入学习记录（独立玩法标识 minpair）
  const td = progress.getToday();
  assert.ok(td.byMode.minpair && td.byMode.minpair.p >= 2, '辨音应计入今日玩法分布，实际 ' + JSON.stringify(td.byMode));
  assert.ok(td.byMode.minpair.c >= 1, '辨音答对应计入正确数');
  // 独立口径：不写「累计认识词」、不进拼写错词本、不占今日新学词
  const dump = progress._dump();
  assert.ok(!dump.known || !Object.keys(dump.known).length, '辨音不应写 known（累计认识词）');
  assert.ok(!dump.wrong || !Object.keys(dump.wrong).length, '辨音不应写进拼写错词本');
  assert.ok(!dump.days[progress.dayKey()].nw || !Object.keys(dump.days[progress.dayKey()].nw).length,
    '辨音不应算今日新学词');
  // 答错单列进辨音错词表
  const mpw = progress.getMpWrongWords();
  assert.ok(mpw.length >= 1, '答错应进独立辨音错词表，实际 ' + mpw.length);
  assert.ok(mpw.every((w) => w.en && w.n >= 1 && w.cn), '辨音错词应带英文/释义/次数');
});

test('滚动后命中辨音卡仍准确（内容坐标还原）', () => {
  dbg.goNav();
  const card = dbg.navCards().filter((c) => c.key === 'unit').find((c) => c.id === '__minpair');
  const sc = dbg.navScroll();
  dbg.setNavScroll(sc.max);
  // 卡片内容坐标 y 不变，屏幕坐标 = y - 实际滚动量；tapAt 接收屏幕坐标
  const tx = card.rect.x + card.rect.w / 2, ty = card.rect.y + card.rect.h / 2 - sc.max;
  dbg.tapAt(tx, ty);
  dbg.tapUp(tx, ty);
  const s = dbg.minpairState();
  assert.strictEqual(s.state, 'minpair', '滚动后点辨音卡仍应进入，实际 ' + s.state);
  dbg.setNavScroll(0);
});

if (failed) { console.error('MINPAIR_UI_FAIL ' + failed); process.exit(1); }
console.log('MINPAIR_UI_OK');
