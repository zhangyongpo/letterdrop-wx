// tools/check_progress_rich.js
// 学习记录增强自检：玩法分布（byMode）、今日新学（newWords）、累计认识（known）、
// 累计学习天数（activeDays）、老数据兼容、清空重置。
// 运行：node tools/check_progress_rich.js  → 打印 PROGRESS_RICH_OK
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
function setRaw(obj) { store['letter_progress_v1'] = JSON.stringify(obj); }
const fails = [];
function ok(cond, msg) { if (!cond) fails.push(msg); }

function dayBack(n) {
  const t = new Date();
  t.setDate(t.getDate() - n);
  const m = t.getMonth() + 1, d = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
}

// ---------- 1) 玩法分布 / 今日新学 / 累计认识 / 累计天数 ----------
delete store['letter_progress_v1'];
let p = reload();
let st = p.getStats();
ok(st.practice === 0 && st.correct === 0 && st.known === 0 && st.activeDays === 0, '新装统计应全 0，实际 ' + JSON.stringify(st));
ok(Object.keys(p.getToday().byMode).length === 0 && p.getToday().newWords === 0, '新装今日分布应为空');

p.recordCorrect('g3', 'apple', '苹果', 'spell');
p.recordWrong('g3', 'apple', '苹果', 'spell');
p.recordCorrect('g3', 'bird', '鸟', 'match');
p.recordWrong('g3', 'cat', '猫', 'link');
let td = p.getToday();
ok(td.practice === 4 && td.correct === 2 && td.words === 3, '今日总量应 4 练 2 对 3 词，实际 ' + JSON.stringify(td));
ok(td.newWords === 2, '今日新学应为 2（apple/bird 首次答对），实际 ' + td.newWords);
ok(td.byMode.spell && td.byMode.spell.p === 2 && td.byMode.spell.c === 1 && td.byMode.spell.acc === 50, '拼单词分布错误 ' + JSON.stringify(td.byMode.spell));
ok(td.byMode.match && td.byMode.match.p === 1 && td.byMode.match.c === 1, '配对分布错误');
ok(td.byMode.link && td.byMode.link.p === 1 && td.byMode.link.c === 0 && td.byMode.link.acc === 0, '连连分布错误');
st = p.getStats();
ok(st.known === 2, '累计认识应为 2 词，实际 ' + st.known);
ok(st.activeDays === 1, '累计学习天数应为 1，实际 ' + st.activeDays);

// 同词再次答对：不重复算新学 / 认识
p.recordCorrect('g3', 'apple', '苹果', 'review');
td = p.getToday();
st = p.getStats();
ok(td.newWords === 2, '重复答对不应增加新学，实际 ' + td.newWords);
ok(st.known === 2, '重复答对不应增加累计认识，实际 ' + st.known);
ok(td.byMode.review && td.byMode.review.p === 1 && td.byMode.review.c === 1, '错词复习应单独统计');
ok(td.byMode.spell.p === 2, '旧玩法计数不应被覆盖');

// ---------- 2) 跨天：activeDays +1，新学按当天重新算 ----------
setRaw({
  wrong: {}, stats: { practice: 5, correct: 4, activeDays: 3 },
  days: { [dayBack(1)]: { p: 5, c: 4, ws: { 'g3:apple': 1 }, m: { spell: { p: 5, c: 4 } }, nw: { 'g3:apple': 1 } } },
  streak: { last: dayBack(1), days: 2 },
  known: { 'g3:apple': 1 }
});
p = reload();
st = p.getStats();
ok(st.known === 1 && st.activeDays === 3, '重载应保留累计认识与学习天数，实际 ' + JSON.stringify(st));
ok(p.getToday().newWords === 0 && p.getToday().practice === 0, '今天还没练');
p.recordCorrect('g3', 'bird', '鸟', 'match');
td = p.getToday();
st = p.getStats();
ok(st.activeDays === 4, '今天首次学习，累计天数应 +1 到 4，实际 ' + st.activeDays);
ok(st.known === 2, '累计认识应 +1 到 2，实际 ' + st.known);
ok(td.newWords === 1 && td.byMode.match.p === 1, '当天新学与玩法应独立统计');

// 同一天继续练：activeDays 不再加
p.recordCorrect('g3', 'egg', '蛋', 'match');
ok(p.getStats().activeDays === 4, '同一天再练不应重复加学习天数');
ok(p.getToday().newWords === 2, '当天第二词应计入新学');

// ---------- 3) 老数据兼容（缺 m / nw / known / activeDays） ----------
setRaw({
  wrong: {},
  stats: { practice: 9, correct: 7 },
  days: { [dayBack(0)]: { p: 9, c: 7, ws: { 'g3:apple': 1 } } },
  streak: { last: dayBack(0), days: 1 }
});
p = reload();
td = p.getToday();
st = p.getStats();
ok(td.byMode && Object.keys(td.byMode).length === 0, '老数据无玩法分布应为空对象');
ok(td.newWords === 0, '老数据今日新学应为 0');
ok(st.known === 0, '老数据累计认识应为 0');
ok(st.activeDays === 1, '老数据缺 activeDays 时用已有按天记录数兜底，实际 ' + st.activeDays);
p.recordCorrect('g3', 'apple', '苹果', 'spell');
td = p.getToday();
ok(td.byMode.spell.p === 1 && td.newWords === 1 && p.getStats().known === 1,
  '老数据升级后继续记录应正常写入新字段');

// ---------- 4) clearAll 一并重置新增字段 ----------
p.clearAll();
st = p.getStats();
ok(st.known === 0 && st.activeDays === 0 && st.practice === 0, 'clearAll 应重置累计认识/天数/练习');
ok(p.getToday().newWords === 0 && Object.keys(p.getToday().byMode).length === 0, 'clearAll 应清空今日分布');

if (fails.length) {
  console.error('FAIL:');
  fails.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('学习记录增强：玩法分布 / 今日新学 / 累计认识 / 学习天数 / 跨天 / 老数据兼容 / 清空  PROGRESS_RICH_OK');
