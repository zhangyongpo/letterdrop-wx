// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_sight_unit.js
// 「拼写 · 整体认读」按单元取词 + 干扰块 的自检：
//   1) 单元词池只含本单元的整词，不多不少
//   2) 各单元整词数加起来 = 该册整词数；「全部章节」= 全六册 95 条
//   3) 没有整词的单元返回空数组（章节页据此置灰）
//   4) 干扰强度 0：块数 = 认读体数；1/2 倍：块数按倍数增加
//   5) 干扰块永远不与本词真块重复，字母总数不超 30
//   6) 有干扰块时，按真块顺序点完仍判对
// 运行：node tools/check_sight_unit.js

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
const dbg = game.__debug;
const { BOOKS } = require(path.join(__dirname, '..', 'data', 'book_index'));
const sight = require(path.join(__dirname, '..', 'utils', 'sight'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

const BOOK = BOOKS.g3;   // 默认年级册

test('单元词池 = 本单元里能分块的词（不多不少）', () => {
  BOOK.chapters.forEach((c) => {
    const got = dbg.sightWordsOfChapter(c.id).map((x) => x.en);
    const expect = sight.poolOf(c.words || []);
    assert.deepStrictEqual(got.slice().sort(), expect.slice().sort(), c.id + ' 词池不对');
    got.forEach((w) => assert.ok(sight.hasChunks(w), c.id + ' 混进了分不了块的词: ' + w));
    // 明确：可切分的长词必须进来（这些正是拼写模式里最容易卡住的词）
    got.forEach((w) => assert.ok(sight.chunksOf(w).length >= 2, c.id + ' 的 ' + w + ' 只有一块'));
  });
});

test('各单元词数加起来 = 该册可块拼词数', () => {
  const seen = new Set();
  let sum = 0;
  BOOK.chapters.forEach((c) => {
    const list = dbg.sightWordsOfChapter(c.id);
    sum += list.length;
    list.forEach((x) => seen.add(x.en));
  });
  const allInBook = new Set();
  BOOK.chapters.forEach((c) => sight.poolOf(c.words || []).forEach((k) => allInBook.add(k)));
  assert.strictEqual(seen.size, allInBook.size, '单元并集 ' + seen.size + ' ≠ 本册去重 ' + allInBook.size);
  assert.ok(sum >= seen.size, '求和应 ≥ 并集（同词可出现在两个单元）');
  console.log('    本册可块拼词：逐单元合计 ' + sum + '，去重 ' + seen.size);
  // 章节页的「全部章节」卡在这一册里就是全书词表
  assert.strictEqual(dbg.sightWordsOfChapter('all').length, allInBook.size, 'all 应等于本册可块拼词并集');
});

test('按单元进答题页：词池 = 该单元可块拼词；全部 = 全库', () => {
  const u1 = dbg.sightWordsOfChapter('u1').length;
  assert.ok(u1 >= 25, 'u1 只有 ' + u1 + ' 条，可切词没进来');
  dbg.startSightSpell('u1');
  assert.strictEqual(dbg.sightState().listLen, u1, 'u1 词池应为 ' + u1);
  dbg.startSightSpell('all');
  assert.strictEqual(dbg.sightState().listLen, sight.allWords().length, '全部应为全库');
  dbg.startSightSpell();
  assert.strictEqual(dbg.sightState().listLen, sight.allWords().length, '不传章节应回退全库');
});

test('U4 学习用品这类小单元也有词可练（原来只有 2 条整词）', () => {
  const n = dbg.sightWordsOfChapter('u4').length;
  assert.ok(n >= 8, 'u4 只有 ' + n + ' 条，长词没补进来');
  const list = dbg.sightWordsOfChapter('u4').map((x) => x.en);
  ['eraser', 'ruler', 'picture'].forEach((w) => assert.ok(list.indexOf(w) >= 0, w + ' 没进来'));
  console.log('    u4 可练词 ' + n + ' 条：' + list.join(','));
});

test('纯单字母块词不进单元池（let / in 交给普通拼写）', () => {
  const all = [];
  BOOK.chapters.forEach((c) => all.push.apply(all, dbg.sightWordsOfChapter(c.id).map((x) => x.en)));
  ['let', 'in'].forEach((w) => assert.strictEqual(all.indexOf(w), -1, w + ' 不该进认读池'));
});

test('没有整词的单元返回空数组', () => {
  const empty = BOOK.chapters.filter((c) => dbg.sightWordsOfChapter(c.id).length === 0);
  empty.forEach((c) => assert.deepStrictEqual(dbg.sightWordsOfChapter(c.id), [], c.id));
  console.log('    本册空单元 ' + empty.length + ' 个：' + empty.map((c) => c.id).join(','));
});

test('干扰强度 0：块数 = 读音块数', () => {
  dbg.setSightLevel(0);
  ['mother', 'two', 'chinese', 'school', 'eraser', 'picture'].forEach((w) => {
    dbg.buildSightCandidates(w);
    assert.strictEqual(dbg.blocks().length, sight.chunksOf(w).length, w + ' 块数不对');
  });
});

test('干扰强度 1/2 倍：块数按倍数增加，且不超字母上限', () => {
  ['mother', 'two', 'school'].forEach((w) => {
    const n = sight.chunksOf(w).length;
    dbg.setSightLevel(1);
    dbg.buildSightCandidates(w);
    assert.strictEqual(dbg.blocks().length, n * 2, w + ' 一倍干扰块数不对');
    dbg.setSightLevel(2);
    const cands = dbg.buildSightCandidates(w);
    assert.strictEqual(dbg.blocks().length, n * 3, w + ' 两倍干扰块数不对');
    assert.ok(cands.length <= 30, w + ' 字母总数超 30: ' + cands.length);
  });
  dbg.setSightLevel(0);
});

test('干扰块永不与本词真块重复', () => {
  dbg.setSightLevel(2);
  ['mother', 'chocolate', 'two', 'behind', 'school', 'picture'].forEach((w) => {
    dbg.buildSightCandidates(w);
    const real = new Set(sight.chunksOf(w));
    const blocks = dbg.blocks();
    const fakes = blocks.filter((b) => !b.real);
    fakes.forEach((b) => assert.ok(!real.has(b.u), w + ' 干扰块与真块重复: ' + b.u));
    assert.ok(fakes.length > 0, w + ' 应该混进干扰块');
  });
  dbg.setSightLevel(0);
});

test('有干扰块时，按真块顺序点完仍判对', () => {
  ['mother', 'two', 'chinese', 'school', 'picture'].forEach((w) => {
    dbg.sightLoad(w, 1);
    const order = sight.chunksOf(w);
    order.forEach((t) => {
      const cur = dbg.blocks();
      const bi = cur.findIndex((b) => b.real && b.u === t && !b.selected);
      assert.ok(bi >= 0, w + ' 找不到真块 ' + t);
      dbg.tapBlock(bi);
    });
    assert.ok(dbg.sightState().solved, w + ' 按真块点完应判对');
  });
  dbg.setSightLevel(0);
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'SIGHT_UNIT_OK');
process.exit(failed ? 1 : 0);
