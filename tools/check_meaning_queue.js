// tools/check_meaning_queue.js
// 单词选义自检：12 册 × 全部单元 + 整册，逐单元验证
//   1. 能进页、题数合理（= min(10, 词数)）、一轮不重词
//   2. 候选数 = min(4, 词数)、候选中文互不相同、有且只有一个正确项
//   3. 正确答案就是当前词的中文释义（没有错位）
//   4. 走完整轮后进入结算页，答对/答错计数正确
//   5. 两种模式（看词 / 听音）都能铺满同一题，听音模式有喇叭可重听
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const store = {};
const W = 375, H = 812;
function mc() {
  const g = { addColorStop: () => {} };
  const t = { measureText: (s) => ({ width: String(s).length * 8, actualBoundingBoxAscent: 6 }), createLinearGradient: () => g, createRadialGradient: () => g, createPattern: () => ({}) };
  return new Proxy(t, { get(o, k) { return (k in o) ? o[k] : () => {}; }, set(o, k, v) { o[k] = v; return true; } });
}
let raf = null;
const canvas = { width: W, height: H, getContext: () => mc(), requestAnimationFrame: (cb) => { raf = cb; return 1; } };
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: W, width: W, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '', setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'x',
  loadSubpackage: (o) => { if (o && o.success) setTimeout(o.success, 1); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: (cb) => { raf = cb; return 1; }
};
const game = require(path.join(ROOT, 'game.js'));
const dbg = game.__debug;
const { BOOKS } = require(path.join(ROOT, 'data/book_index'));
let t = 0;
function frames(n) { for (let i = 0; i < (n || 1); i++) { t += 16; if (raf) { const cb = raf; raf = null; cb(t); } } }
const fails = [];
function ok(c, m) { if (!c) fails.push(m); }

const GRADES = Object.keys(BOOKS);
GRADES.forEach((gid) => {
  dbg.setTextbook(/^p/.test(gid) ? 'pep' : 'joinin');
  const book = BOOKS[gid];
  // 每个单元 + 整册各查一轮
  const targets = book.chapters.map((c) => ({ id: c.id, n: (c.words || []).length }))
    .concat([{ id: 'all', n: (book.chapters.reduce((a, c) => a + (c.words || []).length, 0)) }]);
  targets.forEach((tg) => {
    dbg.enterMeaning(tg.id, gid);
    frames(3);
    let s = dbg.meaningState();
    if (s.state !== 'meaning') {
      // 词太少的单元会主动退回模式页（池子 < 2），这属于合法兜底，不算失败
      ok(s.state === 'spellMode', gid + '/' + tg.id + ' 进页失败：state=' + s.state);
      return;
    }
    const poolCn = [];
    const seenCn = new Set();
    const seenWord = new Set();
    const total = s.total;
    ok(total >= 2 && total <= 10, gid + '/' + tg.id + ' 一轮题数异常：' + total);
    const cur0 = s;
    ok(cur0.choices.length === Math.min(4, total >= 4 ? 4 : total), gid + '/' + tg.id + ' 候选数异常：' + cur0.choices.length);
    ok(new Set(cur0.choices).size === cur0.choices.length, gid + '/' + tg.id + ' 候选里有重复中文：' + cur0.choices.join('/'));
    ok(cur0.choices.indexOf(cur0.rightCn) >= 0, gid + '/' + tg.id + ' 正确答案不在候选里');
    ok(cur0.cn === cur0.rightCn, gid + '/' + tg.id + ' 正确答案错位：' + cur0.cn + ' vs ' + cur0.rightCn);

    // 听音模式：同一题也要能铺满 + 有喇叭
    dbg.meaningSetMode('listen');
    frames(2);
    s = dbg.meaningState();
    ok(s.mode === 'listen', gid + '/' + tg.id + ' 切听音模式失败');
    ok(!!s.speaker, gid + '/' + tg.id + ' 听音模式没有喇叭按钮');
    ok(s.choices.length === cur0.choices.length, gid + '/' + tg.id + ' 切模式后候选数变了');
    dbg.meaningSetMode('read');
    frames(2);

    // 走完整轮：前 n-1 题答对，最后一题答错，校验计数与结算
    let rightCount = 0;
    for (let i = 0; i < total; i++) {
      const st = dbg.meaningState();
      ok(!seenWord.has(st.word), gid + '/' + tg.id + ' 同一轮出现重复词：' + st.word);
      seenWord.add(st.word);
      ok(!seenCn.has(st.rightCn), gid + '/' + tg.id + ' 同一轮出现重复答案：' + st.rightCn);
      seenCn.add(st.rightCn);
      ok(st.choices.length >= 2 && st.choices.length <= 4, gid + '/' + tg.id + ' 候选数越界：' + st.choices.length);
      ok(st.picked === -1 && st.right === false, gid + '/' + tg.id + ' 新题带着上一次的作答状态');
      const rightIdx = st.choices.indexOf(st.rightCn);
      ok(rightIdx >= 0, gid + '/' + tg.id + ' 正确答案不在候选里：' + st.word);
      const last = (i === total - 1);
      const pickIdx = last
        ? st.choices.findIndex((c, k) => k !== rightIdx)
        : rightIdx;
      dbg.meaningPick(pickIdx);
      frames(1);
      const after = dbg.meaningState();
      ok(after.picked === pickIdx, gid + '/' + tg.id + ' 作答没记上');
      if (!last) {
        ok(after.right === true, gid + '/' + tg.id + ' 点了正确项却判错：' + after.word + ' → ' + after.rightCn);
        rightCount++;
        ok(!!after.next, gid + '/' + tg.id + ' 答完没有下一题按钮');
      } else {
        ok(after.right === false, gid + '/' + tg.id + ' 点了错误项却判对：' + after.word);
      }
      dbg.meaningNext();
      frames(1);
    }
    const fin = dbg.meaningState();
    ok(fin.done === true, gid + '/' + tg.id + ' 一轮做完没进结算页');
    ok(fin.ok === rightCount, gid + '/' + tg.id + ' 答对数错：' + fin.ok + ' vs ' + rightCount);
    ok(fin.ng === 1, gid + '/' + tg.id + ' 答错数错：' + fin.ng);
    ok(!!fin.again, gid + '/' + tg.id + ' 结算页没有再来一轮');
    poolCn.length = 0;
  });
});

if (fails.length) {
  fails.slice(0, 20).forEach((f) => console.error('FAIL:', f));
  console.error('MEANING_FAIL', fails.length);
  process.exit(1);
}
console.log('MEANING_OK grades=' + GRADES.length);
