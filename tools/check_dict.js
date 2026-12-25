// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_dict.js
// 查词典页自检：
//   1) 首页有且只有一个「词典」入口，点它进 lexicon 页
//   2) 词条覆盖六册全部词（= 各册词表条数之和），每行都带年级与单元
//   3) 英文搜索：不分大小写、包含匹配
//   4) 中文搜索：包含匹配
//   5) 空查询 = 全量；无命中有明确空态（返回空数组，不抛错）
//   6) 列表几何：可视区在屏内、行高与滚动上限一致
//   7) 滚动不会越界，也不能滚成负数
//   8) 返回键回首页；环境没有软键盘 API 时点搜索框不崩
//   9) 词典页状态取值与听写页（dictation）不冲突
// 运行：node tools/check_dict.js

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

// 注意：故意不提供 showKeyboard / onKeyboardInput —— 校验缺软键盘 API 时的降级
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

const { BOOKS, GRADES } = require(path.join(__dirname, '..', 'data', 'book_index.js'));
const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;

const W = 375, H = 812;
let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

function tapRect(rect) {
  const x = rect.x + rect.w * 0.35;
  const y = rect.y + rect.h / 2;
  dbg.tapAt(x, y);
  dbg.tapUp(x, y);
}

test('首页有且只有一个「词典」入口，点它进 lexicon 页', () => {
  dbg.goNav();
  const dicts = dbg.navCards().filter((c) => c.key === 'dict');
  assert.strictEqual(dicts.length, 1, '首页应恰有 1 个词典入口');
  const r = dicts[0].rect;
  // 词典已弱化成今日学习条左侧的窄按钮：够大能点即可，不再要求整行大按钮
  assert.ok(r.h >= 40 && r.h <= 52, '词典按钮应是与今日条同高的细条：' + JSON.stringify(r));
  assert.ok(r.w >= 48 && r.w <= 64, '词典按钮应为窄按钮：' + JSON.stringify(r));
  assert.ok(r.y < H * 0.2, '词典按钮应在页面顶部（今日学习同行），实际 y=' + r.y.toFixed(0) + '）');
  tapRect(r);
  assert.strictEqual(dbg.state(), 'lexicon', '点词典应进 lexicon，实际 ' + dbg.state());
});

test('词条覆盖六册全部词，每行都带年级与单元', () => {
  const all = dbg.dictEntries();
  let expect = 0;
  GRADES.forEach((g) => {
    const book = BOOKS[g.id];
    (book.chapters || []).forEach((ch) => {
      (ch.words || []).forEach((w) => { if (String(w.en || '').trim()) expect += 1; });
    });
  });

  assert.strictEqual(all.length, expect, '词条数应等于六册词条总数 ' + expect + '，实际 ' + all.length);
  const grades = new Set(GRADES.map((g) => g.title));
  all.forEach((it) => {
    assert.ok(it.en && it.cn, '词条缺字段：' + JSON.stringify(it));
    assert.ok(it.grade && it.grade.length <= 3, '年级缩写异常：' + it.grade);
    assert.ok(it.unit && it.unit.length > 0, '单元为空：' + it.en);
  });
  assert.ok(grades.size === 6, '六册都应在索引里');
});

test('英文搜索不分大小写、包含匹配', () => {
  const rows = dbg.dictSetQuery('BUTTER');
  assert.ok(rows.length > 0, '应有命中');
  rows.forEach((r) => assert.ok(r.en.toLowerCase().indexOf('butter') >= 0, r.en + ' 不该命中'));
  const like = dbg.dictSetQuery('ly');
  assert.ok(like.length > 0 && like.every((r) => r.en.toLowerCase().indexOf('ly') >= 0 || r.cn.indexOf('ly') >= 0));
});

test('中文搜索包含匹配', () => {
  const rows = dbg.dictSetQuery('蝴蝶');
  assert.ok(rows.length > 0, '「蝴蝶」应有命中');
  rows.forEach((r) => assert.ok(r.cn.indexOf('蝴蝶') >= 0, r.en + ' 不该命中'));
});

test('空查询返回全量，无命中返回空并给出空态', () => {
  const all = dbg.dictEntries().length;
  assert.strictEqual(dbg.dictSetQuery('').length, all, '空查询应返回全量');
  assert.strictEqual(dbg.dictSetQuery('   ').length, all, '纯空格按空查询处理');
  const none = dbg.dictSetQuery('zzzzqqq');
  assert.strictEqual(none.length, 0, '乱码不该命中');
  const g = dbg.dictGeom();
  assert.ok(g.listTop > g.search.y + g.search.h, '列表应在搜索框下方');
});

test('列表几何：可视区在屏内，行不重叠', () => {
  dbg.dictSetQuery('');
  const g = dbg.dictGeom();
  assert.ok(g.listTop >= 0 && g.listBottom <= H, '列表区出界');
  assert.ok(g.listBottom - g.listTop > 200, '列表可视区太矮：' + (g.listBottom - g.listTop));
  const rows = dbg.dictRows();
  assert.ok(rows.length > 5, '应有足够行');
  for (let i = 1; i < Math.min(rows.length, 8); i++) {
    assert.strictEqual(rows[i].rowTop - rows[i - 1].rowTop, 94, '行距应统一为 86+8（一行三排）');
  }
});

test('滚动不越界', () => {
  dbg.dictSetQuery('');
  const g = dbg.dictGeom();
  const listH = g.listBottom - g.listTop;
  const contentH = dbg.dictRows().length * 94;
  const maxScroll = Math.max(0, contentH - listH);
  assert.ok(maxScroll > 0, '全量列表应超过一屏');
  assert.strictEqual(dbg.dictScroll(-500), 0, '不能滚成负数');
  assert.strictEqual(dbg.dictScroll(999999), maxScroll, '不能超过最大值 ' + maxScroll);
  dbg.dictScroll(-999999);
});

test('返回键回首页', () => {
  dbg.dictSetQuery('apple');
  const g = dbg.dictGeom();
  tapRect(g.back);
  assert.strictEqual(dbg.state(), 'nav', '返回应回首页，实际 ' + dbg.state());
  assert.strictEqual(dbg.goDict(), '', '返回后应清空搜索词');
});

test('缺软键盘 API 时点搜索框不崩', () => {
  dbg.goNav();
  tapRect(dbg.navCards().filter((c) => c.key === 'dict')[0].rect);
  const g = dbg.dictGeom();
  tapRect(g.search);                       // 环境没有 showKeyboard，应静默降级
  assert.strictEqual(dbg.state(), 'lexicon', '仍应留在词典页');
  dbg.tapAt(g.listTop + 40, g.listTop + 120);   // 点空白处
  dbg.tapUp(g.listTop + 40, g.listTop + 120);
  assert.strictEqual(dbg.state(), 'lexicon', '点列表不应跳页');
});

test('状态名与听写页不冲突', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  assert.ok(/state === 'lexicon'/.test(src), '应有 lexicon 状态分支');
  assert.ok(/state === 'dictation'/.test(src), '听写页状态应保持 dictation');
  assert.ok(!/state === 'dict'/.test(src), '不应把词典写成 dict，会和听写变量混在一起');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'DICT_OK');
process.exit(failed ? 1 : 0);



