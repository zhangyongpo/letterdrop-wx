// tools/check_meaning_queue.js
// 练一练（单词选义）自检：12 册 × 每个单元 + 整册，逐单元验证
//   1. 能进页、题数合理（= min(10, 词数)）、一轮不重词
//   2. 候选数 = min(4, 词数)、候选文本互不相同、有且只有一个正确项
//   3. 三种方向都对位：英→中 / 听音→中 的候选是中文且答案是该词的 cn；中→英 的候选是英文且答案是该词的 en
//   4. 走完整轮后进入结算页，答对/答错计数正确
//   5. 听音→中 有喇叭可重听；中→英 题干是中文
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

const MODES = [
  { id: 'read', label: '英→中', en: false },
  { id: 'listen', label: '听音→中', en: false },
  { id: 'cnen', label: '中→英', en: true }
];
const GRADES = Object.keys(BOOKS);
GRADES.forEach((gid) => {
  dbg.setTextbook(/^p/.test(gid) ? 'pep' : 'joinin');
  const book = BOOKS[gid];
  const targets = book.chapters.map((c) => c.id).concat(['all']);
  targets.forEach((cid) => {
    dbg.enterMeaning(cid, gid);
    frames(3);
    let s = dbg.meaningState();
    if (s.state !== 'meaning') {
      // 词太少的单元会主动退回模式页（池子 < 2），这属于合法兜底，不算失败
      ok(s.state === 'spellMode', gid + '/' + cid + ' 进页失败：state=' + s.state);
      return;
    }
    const total = s.total;
    ok(total >= 2 && total <= 10, gid + '/' + cid + ' 一轮题数异常：' + total);
    const seenWord = new Set();

    MODES.forEach((M) => {
      dbg.meaningSetMode(M.id);
      frames(2);
      s = dbg.meaningState();
      ok(s.mode === M.id, gid + '/' + cid + ' 切 ' + M.label + ' 失败：' + s.mode);
      ok(s.choices.length >= 2 && s.choices.length <= 4, gid + '/' + cid + '/' + M.label + ' 候选数异常：' + s.choices.length);
      ok(new Set(s.choices).size === s.choices.length, gid + '/' + cid + '/' + M.label + ' 候选有重复：' + s.choices.join('/'));
      ok(s.choices.indexOf(s.rightText) >= 0, gid + '/' + cid + '/' + M.label + ' 正确答案不在候选里');
      if (M.en) {
        // 中→英：题干是中文，候选与答案都是英文单词
        ok(s.rightText === s.word, gid + '/' + cid + '/中→英 答案不是英文单词：' + s.rightText + ' vs ' + s.word);
        ok(/[\u4e00-\u9fa5]/.test(s.cn), gid + '/' + cid + '/中→英 题干不是中文：' + s.cn);
      } else {
        // 英→中 / 听音→中：答案必须是这个词的中文释义
        ok(s.rightText === s.cn, gid + '/' + cid + '/' + M.label + ' 答案不是该词的中文释义：' + s.rightText + ' vs ' + s.cn);
      }
      ok(M.id === 'listen' ? !!s.speaker : true, gid + '/' + cid + '/听音→中 没有喇叭按钮');
    });

    // 回到英→中，走完整轮：前 n-1 题答对，最后一题答错
    dbg.meaningSetMode('read');
    frames(2);
    let rightCount = 0;
    for (let i = 0; i < total; i++) {
      const st = dbg.meaningState();
      ok(!seenWord.has(st.word), gid + '/' + cid + ' 同一轮出现重复词：' + st.word);
      seenWord.add(st.word);
      ok(st.picked === -1 && st.right === false, gid + '/' + cid + ' 新题带着上一次的作答状态');
      const rightIdx = st.choices.indexOf(st.rightText);
      ok(rightIdx >= 0, gid + '/' + cid + ' 正确答案不在候选里：' + st.word);
      const last = (i === total - 1);
      const pickIdx = last ? st.choices.findIndex((c, k) => k !== rightIdx) : rightIdx;
      dbg.meaningPick(pickIdx);
      frames(1);
      const after = dbg.meaningState();
      ok(after.picked === pickIdx, gid + '/' + cid + ' 作答没记上');
      if (!last) {
        ok(after.right === true, gid + '/' + cid + ' 点了正确项却判错：' + after.word + ' → ' + after.rightText);
        rightCount++;
        ok(!!after.next, gid + '/' + cid + ' 答完没有下一题按钮');
      } else {
        ok(after.right === false, gid + '/' + cid + ' 点了错误项却判对：' + after.word);
      }
      dbg.meaningNext();
      frames(1);
    }
    const fin = dbg.meaningState();
    ok(fin.done === true, gid + '/' + cid + ' 一轮做完没进结算页');
    ok(fin.ok === rightCount, gid + '/' + cid + ' 答对数错：' + fin.ok + ' vs ' + rightCount);
    ok(fin.ng === 1, gid + '/' + cid + ' 答错数错：' + fin.ng);
    ok(!!fin.again, gid + '/' + cid + ' 结算页没有再来一轮');
  });
});

// P0 回归：作答后切方向不得重铺当前题、不得把同一个词再记一次分
dbg.setTextbook('joinin');
dbg.enterMeaning('all', 'g3');
frames(2);
let s = dbg.meaningState();
ok(s.state === 'meaning', '回归用例进页失败：' + s.state);
if (s.state === 'meaning') {
  if (s.mode !== 'read') { dbg.meaningSetMode('read'); frames(1); s = dbg.meaningState(); }
  const rightIdx = s.choices.indexOf(s.rightText);
  ok(rightIdx >= 0, '回归用例没有正确答案');
  dbg.meaningPick(rightIdx);
  frames(1);
  const picked = dbg.meaningState();
  ok(picked.picked >= 0 && picked.ok === 1, '回归用例作答没记上');
  dbg.meaningSetMode('cnen');
  frames(1);
  const locked = dbg.meaningState();
  ok(locked.mode === 'read', '作答后切方向仍生效');
  ok(locked.idx === picked.idx && locked.word === picked.word, '作答后切方向重铺了当前题');
  ok(locked.picked === picked.picked && locked.ok === picked.ok && locked.ng === picked.ng, '作答后切方向重复计分');
  dbg.meaningNext();
  frames(1);
  dbg.meaningSetMode('cnen');
  frames(1);
  const next = dbg.meaningState();
  ok(next.mode === 'cnen', '下一题后切方向失败');
  ok(next.ok === picked.ok && next.ng === picked.ng, '切方向额外改动了计数');
}

if (fails.length) {
  fails.slice(0, 20).forEach((f) => console.error('FAIL:', f));
  console.error('MEANING_FAIL', fails.length);
  process.exit(1);
}
console.log('MEANING_OK grades=' + GRADES.length + ' modes=' + MODES.length);
