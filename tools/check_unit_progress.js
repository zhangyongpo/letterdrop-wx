// tools/check_unit_progress.js
// 首页单元卡掌握度自检：
//   1) 每张单元卡都带 prog（听音辨音卡除外），total = 该单元去重词数、known 从 0 起
//   2) 答对一个词：该单元 known +1，「全部单元」合计同步 +1，别的单元不变
//   3) 掌握度只认 known（累计答对过），辨音作答不算（不经 recordMinPair 之外的口径）
//   4) 进度比例落在 0~1，进度条不出卡
//   5) 切册后按该册词表统计
// 运行：node tools/check_unit_progress.js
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
const { BOOKS } = require(path.join(__dirname, '..', 'data', 'book_index.js'));

let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function unitCards() { return dbg.navCards().filter((c) => c.key === 'unit'); }
function uniq(words) {
  const s = new Set((words || []).map((w) => String(w.en || w).toLowerCase()));
  return s.size;
}

test('每张单元卡都带 prog，total = 去重词数，初始 known 为 0', () => {
  progress._reset();
  dbg.goNav();
  const cards = unitCards();
  const book = BOOKS[dbg.navBook()];
  const byId = {};
  cards.forEach((c) => { byId[c.id] = c; });
  book.chapters.forEach((ch) => {
    const c = byId[ch.id];
    assert.ok(c, '缺单元卡 ' + ch.id);
    assert.ok(c.prog, ch.id + ' 应带 prog');
    assert.strictEqual(c.prog.total, uniq(ch.words), ch.id + ' 总数应是去重词数');
    assert.strictEqual(c.prog.known, 0, ch.id + ' 初始应为 0');
  });
  // 全部单元 = 整册去重词数
  const allWords = [];
  book.chapters.forEach((ch) => (ch.words || []).forEach((w) => allWords.push(w)));
  assert.strictEqual(byId.all.prog.total, uniq(allWords), '全部单元的 total 应是整册去重词数');
  assert.strictEqual(byId.all.prog.known, 0);
});

test('答对一个词：该单元 +1，全部单元同步 +1，其它单元不变', () => {
  progress._reset();
  const book = BOOKS[dbg.navBook()];
  const target = book.chapters[0];
  const w = target.words[0].en;
  progress.recordCorrect(book.id || dbg.navBook(), w, target.words[0].cn, 'spell');
  dbg.goNav();
  const byId = {};
  unitCards().forEach((c) => { byId[c.id] = c; });
  assert.strictEqual(byId[target.id].prog.known, 1, '目标单元应 +1');
  assert.strictEqual(byId.all.prog.known, 1, '全部单元应 +1');
  const others = book.chapters.slice(1);
  others.forEach((ch) => assert.strictEqual(byId[ch.id].prog.known, 0, ch.id + ' 不该变'));
});

test('听音辨音卡不带 prog（辨音不算拼写掌握）', () => {
  progress._reset();
  dbg.goNav();
  const mp = unitCards().find((c) => c.id === '__minpair');
  assert.ok(mp, '应有听音辨音卡');
  assert.ok(!mp.prog, '辨音卡不应带 prog');
});

test('重复词条不重复计数（同单元内 en 去重）', () => {
  const book = BOOKS[dbg.navBook()];
  const ch = book.chapters[0];
  const m = progress.unitMastery(book.id || dbg.navBook(), ch.words.concat([ch.words[0], ch.words[0]]));
  assert.strictEqual(m.total, uniq(ch.words), '重复词条不应抬高总数');
});

test('进度比例落在 0~1，进度条不出卡', () => {
  progress._reset();
  const book = BOOKS[dbg.navBook()];
  const ch = book.chapters[0];
  ch.words.slice(0, 3).forEach((w) => progress.recordCorrect(book.id || dbg.navBook(), w.en, w.cn, 'spell'));
  dbg.goNav();
  unitCards().forEach((c) => {
    if (!c.prog) return;
    const ratio = c.prog.known / c.prog.total;
    assert.ok(ratio >= 0 && ratio <= 1, c.id + ' 比例越界 ' + ratio);
    const barY = c.rect.y + c.rect.h - 7;      // 与 drawUnitCard 内的 barY 一致
    assert.ok(barY + 3 <= c.rect.y + c.rect.h, c.id + ' 进度条越出卡片下沿');
    assert.ok(barY >= c.rect.y, c.id + ' 进度条越出卡片上沿');
  });
});

test('切册后按该册词表统计', () => {
  progress._reset();
  const ids = Object.keys(BOOKS);
  const other = ids.find((id) => id !== dbg.navBook()) || ids[1];
  const chip = dbg.bookChips().find((c) => c.id === other);
  assert.ok(chip, '应有册次 chip ' + other);
  const cx = chip.rect.x + chip.rect.w / 2, cy = chip.rect.y + chip.rect.h / 2;
  dbg.tapAt(cx, cy); dbg.tapUp(cx, cy);
  assert.strictEqual(dbg.navBook(), other, '点 chip 应切到 ' + other);
  dbg.goNav();
  const book = BOOKS[other];
  const byId = {};
  unitCards().forEach((c) => { byId[c.id] = c; });
  book.chapters.forEach((ch) => {
    assert.strictEqual(byId[ch.id].prog.total, uniq(ch.words), other + '/' + ch.id + ' 总数不对');
  });
});

if (failed) { console.error('UNIT_PROGRESS_FAIL ' + failed); process.exit(1); }
console.log('UNIT_PROGRESS_OK');
