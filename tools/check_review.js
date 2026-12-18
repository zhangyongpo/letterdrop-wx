// tools/check_review.js
// 错词间隔复习自检：答错即到期、答对逐级推后、走完间隔毕业、只看到期词、老数据兼容
// 用法：node tools/check_review.js  → 打印 REVIEW_OK
'use strict';

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] || ''; },
  setStorageSync: function (k, v) { store[k] = v; }
};

const P = require.resolve('../utils/progress');
const AD = require.resolve('../platform/adapter');
function reload() {
  delete require.cache[P];
  delete require.cache[AD];
  return require('../utils/progress');
}
const fails = [];
function ok(c, m) { if (!c) fails.push(m); }
function setRaw(o) { store['letter_progress_v1'] = JSON.stringify(o); }
function todayKey(p) { return p.dayKey(); }
function shift(p, k, d) { return p.shiftDay(k, d); }

// 1) 答错 → 立即到期
delete store['letter_progress_v1'];
let p = reload();
p.recordWrong('g3', 'apple', '苹果');
let due = p.getDueWords();
ok(due.length === 1 && due[0].en === 'apple', '新错词应立即到期');
ok(due[0].step === 0 && due[0].due === todayKey(p), '新错词 step=0、due=今天');
ok(p.getReviewSummary().due === 1 && p.getReviewSummary().total === 1, '复习概览应为 1/1');

// 2) 答对一次 → 推后 1 天，不在今日到期列表
p.recordCorrect('g3', 'apple', '苹果');
ok(p.getDueWords().length === 0, '答对后 due 推到明天，今天不应到期');
let w = p.getWrongWords()[0];
ok(w.step === 1, '答对后 step 应=1，实际 ' + w.step);
ok(w.due === shift(p, todayKey(p), 1), '答对后 due 应为明天');
ok(w.n === 1, 'n 累计错误次数应保持 1');

// 3) 连续答对走完 REVIEW_STEPS → 毕业移除
// 第 2 步已答对 1 次（step=1）；再答对 steps 次后 step 达 len，第 steps+1 次毕业。
const steps = p.REVIEW_STEPS.length;   // 4
for (let i = 0; i < steps; i++) {
  // 把 due 手动挪到今天，模拟到了复习日再答对
  const dump = p._dump();
  const key = Object.keys(dump.wrong)[0];
  dump.wrong[key].due = todayKey(p);
  setRaw(dump);
  p = reload();
  p.recordCorrect('g3', 'apple', '苹果');
}
ok(p.getWrongWords().length === 0, '走完 ' + steps + ' 级应毕业移除，实际剩 ' + p.getWrongWords().length);

// 4) 答错重置进度：先推到 step=2，再答错回 step=0 且今天到期
setRaw({ wrong: { 'g3:bird': { en: 'bird', cn: '鸟', grade: 'g3', n: 3, step: 2, due: shift(p, todayKey(p), 4) } }, stats: { practice: 0, correct: 0 }, days: {}, streak: { last: '', days: 0 } });
p = reload();
ok(p.getDueWords().length === 0, '未到期的词不应出现在今日复习');
p.recordWrong('g3', 'bird', '鸟');
w = p.getWrongWords()[0];
ok(w.step === 0 && w.due === todayKey(p), '答错应重置 step=0、due=今天');
ok(w.n === 4, '答错应累加 n 到 4');
ok(p.getDueWords().length === 1, '答错后应回到今日到期列表');

// 5) 逾期词（due 早于今天）算到期
setRaw({ wrong: { 'g3:cat': { en: 'cat', cn: '猫', grade: 'g3', n: 1, step: 1, due: shift(p, todayKey(p), -3) } }, stats: { practice: 0, correct: 0 }, days: {}, streak: { last: '', days: 0 } });
p = reload();
ok(p.getDueWords().length === 1, '逾期 3 天的词应算到期');

// 6) 老数据（无 step/due）兼容：load 补 due=今天
setRaw({ wrong: { 'g3:dog': { en: 'dog', cn: '狗', grade: 'g3', n: 2 } }, stats: { practice: 5, correct: 3 } });
p = reload();
w = p.getWrongWords()[0];
ok(w.step === 0 && w.due === todayKey(p), '老错词应补 step=0、due=今天');
ok(p.getDueWords().length === 1, '老错词应默认到期');

if (fails.length) {
  console.error('FAIL:');
  fails.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('错词间隔复习：答错到期 / 答对推后 / 走完毕业 / 到期筛选 / 逾期 / 老数据  REVIEW_OK');
