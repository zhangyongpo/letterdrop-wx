// tools/check_progress_daily.js
// 学习记录（按天）自检：今日去重词数、跨天归零、连续天数 +1/断档、近 7 天补零、老数据兼容、按天裁剪
// 用法：node tools/check_progress_daily.js  → 打印 PROGRESS_DAILY_OK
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
function ok(cond, msg) { if (!cond) fails.push(msg); }

function setRaw(obj) { store['letter_progress_v1'] = JSON.stringify(obj); }

const today = (() => {
  const t = new Date();
  const m = t.getMonth() + 1, d = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
})();

function dayBack(n) {
  const t = new Date();
  t.setDate(t.getDate() - n);
  const m = t.getMonth() + 1, d = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
}

// ---------- 1) 全新安装：今日为空 ----------
delete store['letter_progress_v1'];
let p = reload();
let t0 = p.getToday();
ok(t0.words === 0 && t0.practice === 0 && t0.streakDays === 0, '新装：今日应为空，实际 ' + JSON.stringify(t0));
ok(p.getStreak() === 0, '新装：连续天数应为 0');
ok(p.getRecent(7).length === 7, '近 7 天长度应为 7');
ok(p.getRecent(7).every((d) => d.words === 0), '新装：近 7 天应全为 0');

// ---------- 2) 今日练词：去重词数 + 连续 1 天 ----------
p.recordCorrect('g3', 'apple', '苹果');
p.recordWrong('g3', 'apple', '苹果');      // 同一个词再来一次，今日词数不应变
p.recordCorrect('g3', 'bird', '鸟');
p.recordWrong('g3', 'cat', '猫');
t0 = p.getToday();
ok(t0.words === 3, '今日词数应为 3（apple/bird/cat 去重），实际 ' + t0.words);
ok(t0.practice === 4, '今日练习次数应为 4，实际 ' + t0.practice);
ok(t0.correct === 2, '今日答对应为 2，实际 ' + t0.correct);
ok(t0.acc === 50, '今日正确率应为 50%，实际 ' + t0.acc);
ok(t0.streakDays === 1, '首次学习连续天数应为 1，实际 ' + t0.streakDays);
ok(p.getRecent(7)[6].day === today && p.getRecent(7)[6].words === 3, '近 7 天最后一格应是今天 3 词');

// ---------- 3) 昨天也学过 → 今天再学，连续 +1 ----------
setRaw({
  wrong: {},
  stats: { practice: 10, correct: 8 },
  days: { [dayBack(1)]: { p: 5, c: 4, ws: { 'g3:apple': 1, 'g3:bird': 1 } } },
  streak: { last: dayBack(1), days: 3 }
});
p = reload();
ok(p.getStreak() === 3, '今天还没学时，昨天学过应仍算连续 3 天，实际 ' + p.getStreak());
ok(p.getToday().streakDays === 0, '今天还没学时今日连续标记应为 0');
ok(p.getRecent(7)[5].words === 2, '昨天那格应有 2 词，实际 ' + p.getRecent(7)[5].words);
p.recordCorrect('g3', 'dog', '狗');
ok(p.getToday().streakDays === 4, '昨天+今天应连续 4 天，实际 ' + p.getToday().streakDays);

// ---------- 4) 断档 → 连续归 1 ----------
setRaw({
  wrong: {},
  stats: { practice: 9, correct: 9 },
  days: { [dayBack(3)]: { p: 9, c: 9, ws: { 'g3:apple': 1 } } },
  streak: { last: dayBack(3), days: 5 }
});
p = reload();
ok(p.getStreak() === 0, '断了 3 天，连续应归 0，实际 ' + p.getStreak());
p.recordCorrect('g3', 'egg', '蛋');
ok(p.getToday().streakDays === 1, '断档后再学应从 1 开始，实际 ' + p.getToday().streakDays);

// ---------- 5) 老数据兼容（没有 days / streak） ----------
setRaw({ wrong: { 'g3:apple': { en: 'apple', cn: '苹果', grade: 'g3', n: 2 } }, stats: { practice: 20, correct: 15 } });
p = reload();
ok(p.getStats().practice === 20 && p.getStats().wrongKinds === 1, '老数据 stats / 错词应保留');
ok(p.getToday().words === 0, '老数据今日应为空');
p.recordCorrect('g3', 'apple', '苹果');
ok(p.getToday().words === 1, '老数据升级后能正常记今日');

// ---------- 6) 按天裁剪：超过 KEEP_DAYS 天只留最新 ----------
const many = {};
for (let i = 0; i < 20; i++) many[dayBack(20 - i)] = { p: 1, c: 1, ws: { ['g3:w' + i]: 1 } };
setRaw({ wrong: {}, stats: { practice: 20, correct: 20 }, days: many, streak: { last: dayBack(0), days: 1 } });
p = reload();
ok(Object.keys(p._dump().days).length === 20, '载入时不应丢历史天，实际 ' + Object.keys(p._dump().days).length);
p.recordCorrect('g3', 'new', '新');
ok(Object.keys(p._dump().days).length === p.KEEP_DAYS, '新增一天后仍应保持 ' + p.KEEP_DAYS + ' 天');

// ---------- 7) clearAll ----------
p.clearAll();
ok(p.getToday().words === 0 && p.getStats().practice === 0 && p.getWrongWords().length === 0, 'clearAll 应清空全部');

if (fails.length) {
  console.error('FAIL:');
  fails.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('学习记录：今日去重 / 跨天归零 / 连续 +1 与断档 / 近 7 天补零 / 老数据兼容 / 裁剪  PROGRESS_DAILY_OK');
