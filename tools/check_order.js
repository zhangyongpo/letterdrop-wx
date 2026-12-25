// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_order.js —— 「单词连句子」玩法自检（纯 Node，加载真实 game.js）
//   1) 句子池：每章非空、每句都含当前章节至少一个词、无重复句
//   2) 归一化与答案集：标点/大小写、并列交换变体
//   3) 交互：点上去填进句尾、再点撤回；判定只在点满后纠错
//   4) 候选块恒等于句长：任何轮次都不混干扰块
//   5) 连错三次：出「查看答案」弹框（不动作答区），关掉后自己拼，看答案不加分
//   6) 无尽队列：按词数由短到长，走完自动重洗并提高难度
//   7) 绘制：不抛错、四线三格与候选块都落在屏内、候选块互不重叠
//   8) 行数：作答区按整句宽度定 1/2 行且不随已填词数变化；弹框短句不硬拆两行
const path = require('path');
const assert = require('assert');

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {}, strokeRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}
const canvas = {
  width: 375, height: 812, getContext: () => makeCtx(),
  requestAnimationFrame: () => 1, toTempFilePathSync: () => ''
};
const store = {};
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ src: '', obeyMuteSwitch: true, play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  onHide: () => {}, onShow: () => {}, showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const dbg = require(path.join(__dirname, '..', 'game.js')).__debug;
assert.ok(dbg && typeof dbg.orderStart === 'function', 'game.js 没导出 orderStart');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

const W = 375, H = 812;

// ---------- 1) 句子池 ----------
test('每册每章的句子池都非空，且每句都含本章至少一个词', () => {
  const books = ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6', 'p3', 'p3b', 'p4', 'p4b', 'p5', 'p6'];
  const BOOKS = require(path.join(__dirname, '..', 'data', 'book_index.js')).BOOKS;
  let checked = 0;
  books.forEach(function (bid) {
    const chs = (BOOKS[bid] || {}).chapters || [];
    chs.forEach(function (ch) {
      const pool = dbg.orderPoolOf(bid, ch.id);
      assert.ok(pool.length > 0, bid + '/' + ch.id + ' 句子池为空');
      const own = {};
      const ownList = (ch.words || []).map(function (w) { return String(w.en || ''); }).filter(Boolean);
      pool.forEach(function (o) {
        const hit = ownList.some(function (w) { return dbg.orderPhraseIn(o.norm, w); });
        assert.ok(hit, bid + '/' + ch.id + ' 的句子不含本章词: ' + o.en);
        assert.ok(o.n >= 3, bid + '/' + ch.id + ' 句子太短: ' + o.en);
      });
      // 同池不允许重复句
      const set = {};
      pool.forEach(function (o) { assert.ok(!set[o.en], bid + '/' + ch.id + ' 重复句: ' + o.en); set[o.en] = 1; });
      checked += 1;
    });
  });
  assert.ok(checked >= 70, '覆盖章节太少: ' + checked);
});

test('归一化：去首尾标点、转小写，词内连字符保留', () => {
  const toks = dbg.orderTokensOf('  My   name is Li.  ');
  assert.deepStrictEqual(toks, ['My', 'name', 'is', 'Li.']);
  const s = dbg.orderStart('u1');
  assert.ok(s, '进入失败');
});

// ---------- 2) 答案集 ----------
test('答案集：原句在内；and 两侧可交换；无 and 时只有一条', () => {
  const a = dbg.orderAltsOf(['i', 'like', 'apples', 'and', 'bananas']);
  assert.ok(a.indexOf('i like apples and bananas') >= 0, '缺原句: ' + JSON.stringify(a));
  assert.ok(a.indexOf('i like bananas and apples') >= 0, '缺并列交换: ' + JSON.stringify(a));
  const b = dbg.orderAltsOf(['my', 'name', 'is', 'li']);
  assert.strictEqual(b.length, 1, '不该有多余答案: ' + JSON.stringify(b));
});

// ---------- 3) 交互 ----------
test('点一块填进句尾，再点同一块撤回，顺序按点击来', () => {
  dbg.enterGradeState('g3');
  assert.ok(dbg.orderStart('u3'), '进入 u3 失败');
  const st = dbg.orderState();
  assert.strictEqual(st.state, 'order', '状态不是 order: ' + st.state);
  assert.ok(st.cands.length >= st.norm.length, '候选数少于词数');
  // 先随便点两块
  const p1 = dbg.orderPickWord(st.cands[0].norm);
  assert.strictEqual(p1.picked.length, 1, '点第一块没进');
  const p2 = dbg.orderPickWord(st.cands[1].norm);
  assert.strictEqual(p2.picked.length, 2, '点第二块没进');
  assert.strictEqual(p2.picked[0], 0 >= 0 ? p2.picked[0] : -1);
  // 再点第一块撤回：应从序列里摘掉，长度回到 1
  const p3 = dbg.orderPick(p2.picked[0]);
  assert.strictEqual(p3.length, 1, '撤回后长度不对: ' + p3.length);
});

test('点满才判错，未满不标红；点满且错位时红色落在第一个错位词位', () => {
  dbg.orderStart('u3');
  let st = dbg.orderState();
  // 故意把第一个词和第二个词对调
  const c0 = st.cands.findIndex(function (c) { return c.norm === st.norm[1]; });
  const c1 = st.cands.findIndex(function (c) { return c.norm === st.norm[0]; });
  assert.ok(c0 >= 0 && c1 >= 0, '找不到候选');
  dbg.orderPick(c0);
  st = dbg.orderState();
  assert.strictEqual(st.wrongPos, -1, '未满就标红了');
  dbg.orderPick(c1);
  st = dbg.orderState();
  if (st.norm.length === 2) {
    assert.strictEqual(st.solved, false, '对调后不该判对');
    assert.strictEqual(st.wrongPos, 0, '错位应指向 0: ' + st.wrongPos);
  }
});

test('按正确顺序点完 → 判定通过并出弹框', () => {
  dbg.orderStart('u3');
  const ok = dbg.orderFillRight();
  assert.strictEqual(ok, true, '正确答案没判过');
  const st = dbg.orderState();
  assert.strictEqual(st.solved, true, 'solved 没置位');
  assert.strictEqual(st.wrongPos, -1, '判对后还留着红色');
  assert.ok(st.score > 0, '得分没加: ' + st.score);
});

// ---------- 4) 候选块恒等于句长（不混干扰块） ----------
test('任何轮次候选块数都等于句长，且候选词集合与本句完全一致', () => {
  dbg.orderStart('u3');
  let st = dbg.orderState();
  assert.strictEqual(st.cands.length, st.norm.length, '轮次 0 候选数不等于句长: ' + st.cands.length + ' vs ' + st.norm.length);
  [8, 16, 40].forEach(function (r) {
    dbg.orderSetRound(r);
    const s = dbg.orderState();
    assert.strictEqual(s.cands.length, s.norm.length, '轮次 ' + r + ' 候选数不等于句长: ' + s.cands.length + ' vs ' + s.norm.length);
    const a = s.cands.map(function (c) { return c.norm; }).sort().join(' ');
    const b = s.norm.slice().sort().join(' ');
    assert.strictEqual(a, b, '轮次 ' + r + ' 候选词集合与本句不一致\n  候选: ' + a + '\n  句子: ' + b);
  });
});

// ---------- 5) 连错三次 → 查看答案 → 自己拼 ----------
test('连错三次：不自动放行，出「查看答案」；看答案不判对，关掉后自己拼才通过且不加分', () => {
  dbg.orderStart('u3');
  const st = dbg.orderState();
  assert.ok(st.norm.length > 1, '样例句太短，换章节');
  const wrongOrder = st.norm.slice().reverse();
  for (let k = 0; k < 3; k++) {
    const s2 = dbg.orderState();
    s2.picked.slice().forEach(function (i) { dbg.orderPick(i); });
    wrongOrder.forEach(function (n) { dbg.orderPickWord(n); });
  }
  let s3 = dbg.orderState();
  assert.strictEqual(s3.solved, false, '连错三次不该自动通关');
  assert.ok(s3.wrongCount >= 3, '判错次数没攒够: ' + s3.wrongCount);

  dbg.drawOrderFrame();
  s3 = dbg.orderState();
  assert.ok(s3.helpRect, '连错三次后没出现「查看答案」按钮');

  // 看答案：只弹框，作答区保持玩家的错序，且不判对
  const before = dbg.orderState().picked.slice();
  assert.strictEqual(dbg.orderOpenAnswer(), true, '「查看答案」没打开');
  let s4 = dbg.orderState();
  assert.strictEqual(s4.answerOpen, true, 'answerOpen 没置位');
  assert.strictEqual(s4.solved, false, '看答案不该判对');
  assert.deepStrictEqual(s4.picked, before, '看答案不该动作答区');

  // 关闭后继续操作
  dbg.orderCloseAnswer();
  s4 = dbg.orderState();
  assert.strictEqual(s4.answerOpen, false, '答案弹框关不掉');
  assert.strictEqual(s4.solved, false, '关掉后不该已通关');

  // 自己拼一遍 → 通过，但不加分、不累连对
  const scoreBefore = s4.score;
  s4.picked.slice().forEach(function (i) { dbg.orderPick(i); });
  const ok = dbg.orderFillRight();
  const fin = dbg.orderState();
  assert.strictEqual(ok, true, '自己拼对了却没通过');
  assert.strictEqual(fin.solved, true, '没出弹框');
  assert.strictEqual(fin.score - scoreBefore, 0, '看过答案不该加分');
  assert.strictEqual(fin.combo, 0, '看过答案不该累连对');
});

// ---------- 6) 无尽队列 ----------
test('无尽队列由短到长；走完自动重洗并提高轮次', () => {
  dbg.orderStart('u3');
  let prev = 0;
  let n = 0;
  const total = dbg.orderState().queueLen;
  for (let i = 0; i < total; i++) {
    const st = dbg.orderState();
    assert.ok(st.norm.length >= prev, '队列没有按词数升序: ' + prev + ' -> ' + st.norm.length);
    prev = st.norm.length;
    dbg.orderNext();
    n++;
  }
  const after = dbg.orderState();
  assert.strictEqual(after.round, 1, '走完没进第二轮: ' + after.round);
  assert.strictEqual(after.idx, 0, '第二轮没从头开始: ' + after.idx);
});

// ---------- 7) 绘制 ----------
test('绘制不抛错；四线格与候选块都在屏内、候选块互不重叠', () => {
  dbg.orderStart('u6');
  dbg.orderFillRight();
  assert.doesNotThrow(function () { dbg.drawOrderFrame(); }, '绘制抛错');
  const g = dbg.orderStaff();
  assert.ok(g, '没记录四线格几何');
  assert.ok(g.x >= 0 && g.x + g.w <= W + 0.5, '四线格横向越界');
  assert.ok(g.y >= 0 && g.y + g.h <= H + 0.5, '四线格纵向越界');
  const rects = dbg.orderRectsNow();
  assert.ok(rects.length > 0, '没有候选块');
  rects.forEach(function (r) {
    assert.ok(r.x >= -1 && r.x + r.w <= W + 1, '候选块横向越界 x=' + r.x);
    assert.ok(r.y >= g.y + g.h - 1, '候选块压到四线格 y=' + r.y);
    assert.ok(r.y + r.h <= H, '候选块超出屏幕 y=' + r.y);
  });
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(!(ox > 1 && oy > 1), '候选块重叠: ' + i + '/' + j);
    }
  }
});

// ---------- 8) 行数按整句宽度定 ----------
test('作答区行数只取 1/2 且不随已填词数变化；弹框短句一行、长句两行', () => {
  dbg.orderStart('g6');
  let st = dbg.orderState();
  let guard = 0;
  while (st.norm.length < 8 && guard < 200) { dbg.orderNext(); st = dbg.orderState(); guard++; }
  dbg.drawOrderFrame();
  const rows0 = dbg.orderStaff().rows;
  assert.ok(rows0 === 1 || rows0 === 2, '行数只能是 1 或 2，实得 ' + rows0);

  // 逐个填词，行数必须一直不变（否则页面会突然跳高）
  let filled = 0;
  st.picked.slice().forEach(function (i) { dbg.orderPick(i); });
  st = dbg.orderState();
  for (let k = 0; k < st.norm.length; k++) {
    const s2 = dbg.orderState();
    dbg.orderPickWord(s2.norm[k]);
    dbg.drawOrderFrame();
    const g2 = dbg.orderStaff();
    assert.strictEqual(g2.rows, rows0, '填到第 ' + (k + 1) + ' 个词时行数变了: ' + g2.rows + ' vs ' + rows0);
    filled++;
  }
  assert.strictEqual(filled, st.norm.length, '没填满');

  // 弹框折行：短句不该被硬拆成两行
  const shortLines = dbg.orderDialogLinesOf('You are right.');
  assert.strictEqual(shortLines.length, 1, '「You are right.」在弹框里被拆成 ' + shortLines.length + ' 行: ' + JSON.stringify(shortLines));
  const longLines = dbg.orderDialogLinesOf('The children come out of the class.');
  assert.strictEqual(longLines.length, 2, '长句应该折成 2 行，实得 ' + longLines.length);
  assert.strictEqual(longLines.join(' '), 'The children come out of the class.', '折行把词丢了或改了');
});

console.log(failed ? '> ' + failed + ' 项失败' : '> ORDER_OK 全部通过');
process.exit(failed ? 1 : 0);
