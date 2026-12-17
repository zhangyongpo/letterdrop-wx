// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/progress.js
// 学习进度：错词本 + 累计统计 + 按天学习记录（今日成果 / 近 7 天 / 连续天数）。
// 数据全部存本地 Storage，单一 JSON key，纯逻辑不依赖 Canvas；可在 Node 下自检。
// 错词按「年级 + 英文小写」去重，记录错误次数与最近中文释义，供「错词复习」入口使用。
// 按天记录只保留最近 KEEP_DAYS 天，每天一格 {p:练习次数, c:答对次数, ws:{词键:1}}。

const adapter = require('../platform/adapter');

const STORE_KEY = 'letter_progress_v1';
const KEEP_DAYS = 14;     // 按天记录保留天数：够画近 7 天，再留几天回溯

// 内存态：{ wrong: { "g3:apple": { en, cn, grade, n } }, stats: { practice, correct },
//            days: { "2026-12-17": { p, c, ws } }, streak: { last: "2026-12-17", days: 3 } }
let data = load();

// ---------- 日期工具 ----------
function dayKey(d) {
  const t = d || new Date();
  const m = t.getMonth() + 1;
  const day = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

// 在 'YYYY-MM-DD' 上加减天数（跨月/跨年由 Date 处理）
function shiftDay(key, delta) {
  const p = String(key).split('-');
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  d.setDate(d.getDate() + (delta || 0));
  return dayKey(d);
}

function blankDay() {
  return { p: 0, c: 0, ws: {} };
}

function blank() {
  return { wrong: {}, stats: { practice: 0, correct: 0 }, days: {}, streak: { last: '', days: 0 } };
}

function load() {
  try {
    const raw = adapter.getStorageSync(STORE_KEY);
    if (!raw) return blank();
    const obj = (typeof raw === 'string') ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object') return blank();
    // 老版本没有 days / streak，这里补默认值即可，不需要迁移脚本
    const days = {};
    if (obj.days && typeof obj.days === 'object') {
      Object.keys(obj.days).forEach((k) => {
        const d = obj.days[k];
        if (!d || typeof d !== 'object') return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        days[k] = {
          p: Number(d.p) || 0,
          c: Number(d.c) || 0,
          ws: (d.ws && typeof d.ws === 'object') ? d.ws : {}
        };
      });
    }
    const st = obj.streak || {};
    return {
      wrong: (obj.wrong && typeof obj.wrong === 'object') ? obj.wrong : {},
      stats: {
        practice: Number(obj.stats && obj.stats.practice) || 0,
        correct: Number(obj.stats && obj.stats.correct) || 0
      },
      days: days,
      streak: { last: String(st.last || ''), days: Number(st.days) || 0 }
    };
  } catch (e) {
    return blank();
  }
}

function save() {
  try {
    adapter.setStorageSync(STORE_KEY, JSON.stringify(data));
  } catch (e) {
    // 存储失败不影响游戏进行，仅放弃持久化
  }
}

function keyOf(grade, en) {
  return String(grade || '') + ':' + String(en || '').toLowerCase();
}

// 取今天那格按天记录（不存在就建），并顺手裁掉过老的天
function touchDay() {
  const k = dayKey();
  if (!data.days[k]) {
    data.days[k] = blankDay();
    const keys = Object.keys(data.days).sort();
    while (keys.length > KEEP_DAYS) delete data.days[keys.shift()];
  }
  return data.days[k];
}

// 连续天数：今天第一次学时，昨天也学过 → +1，否则重置为 1；同一天重复学不再累加
function touchStreak() {
  const today = dayKey();
  if (data.streak.last === today) return;
  data.streak.days = (data.streak.last === shiftDay(today, -1)) ? (data.streak.days + 1) : 1;
  data.streak.last = today;
}

// 记录一次作答。correct=true 时：若该词在错词本中则降低权重（n-1，降到 0 移除），
// correct=false 时：加入/累加错词。practice 恒 +1，correct 按结果 +1。
function record(grade, en, cn, correct) {
  if (!en) return;
  const k = keyOf(grade, en);
  data.stats.practice += 1;
  if (correct) {
    data.stats.correct += 1;
    const w = data.wrong[k];
    if (w) {
      w.n -= 1;
      if (w.n <= 0) delete data.wrong[k];
    }
  } else {
    const w = data.wrong[k];
    if (w) {
      w.n += 1;
      if (cn) w.cn = cn;
    } else {
      data.wrong[k] = { en: String(en).toLowerCase(), cn: cn || en, grade: grade || '', n: 1 };
    }
  }
  // 按天记录：练过的词（不论对错）都计入今日词数去重集合
  const d = touchDay();
  d.p += 1;
  if (correct) d.c += 1;
  d.ws[k] = 1;
  touchStreak();
  save();
}

function recordCorrect(grade, en, cn) { record(grade, en, cn, true); }
function recordWrong(grade, en, cn) { record(grade, en, cn, false); }

// 返回错词本（按错误次数降序），元素 {en, cn, grade, n}
function getWrongWords() {
  return Object.keys(data.wrong)
    .map((k) => data.wrong[k])
    .sort((a, b) => b.n - a.n);
}

function getStats() {
  return {
    practice: data.stats.practice,
    correct: data.stats.correct,
    wrongKinds: Object.keys(data.wrong).length
  };
}

// 某一个日期那格的汇总
function daySummary(key) {
  const d = data.days[key];
  if (!d) return { day: key, words: 0, practice: 0, correct: 0, acc: 0 };
  return {
    day: key,
    words: Object.keys(d.ws || {}).length,
    practice: d.p || 0,
    correct: d.c || 0,
    acc: (d.p > 0) ? Math.round((d.c || 0) * 100 / d.p) : 0
  };
}

// 今日成果：今天没练过时全部为 0；streakDays 只在「今天学过」时才给值
function getToday() {
  const k = dayKey();
  const s = daySummary(k);
  s.streakDays = (data.streak.last === k) ? data.streak.days : 0;
  return s;
}

// 连续学习天数（今天或昨天学过都算还在连续中，断一天就归 0）
function getStreak() {
  const today = dayKey();
  if (data.streak.last === today) return data.streak.days;
  if (data.streak.last === shiftDay(today, -1)) return data.streak.days;
  return 0;
}

// 近 n 天（含今天，时间正序），没练过的自然补 0
function getRecent(n) {
  const cnt = Math.max(1, Math.min(KEEP_DAYS, n || 7));
  const out = [];
  const today = dayKey();
  for (let i = cnt - 1; i >= 0; i--) out.push(daySummary(shiftDay(today, -i)));
  return out;
}

function clearAll() {
  data = blank();
  save();
}

// 供自检/测试注入重置内存态（不写盘）
function _reset() { data = blank(); }
function _dump() { return JSON.parse(JSON.stringify(data)); }

module.exports = {
  record, recordCorrect, recordWrong, getWrongWords, getStats,
  getToday, getStreak, getRecent, daySummary,
  clearAll, _reset, _dump, dayKey, shiftDay,
  STORE_KEY, KEEP_DAYS
};
