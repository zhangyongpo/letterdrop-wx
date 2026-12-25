// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/progress.js
// 学习进度：错词本 + 累计统计 + 按天学习记录（今日成果 / 近 7 天 / 连续天数）。
// 数据全部存本地 Storage，单一 JSON key，纯逻辑不依赖 Canvas；可在 Node 下自检。
// 错词按「年级 + 英文小写」去重，记录错误次数与最近中文释义，供「错词复习」入口使用。
// 错词带间隔复习排期：答对逐级推后到期日（REVIEW_STEPS 天），答错回到第一级；
// 到期（due <= 今天）的词才进入「今日复习」，未到期的不用重复练。
// 按天记录只保留最近 KEEP_DAYS 天，每天一格
// {p:练习次数, c:答对次数, ws:{词键:1}, m:{玩法:{p,c}}, nw:{今日新答对的词:1},
//  dur:学习秒数, lg:{drop:{n,s,b}, dot:{n,s,b}}（找字母/字母点点：局数/总分/当日最高）}。
// 另记：known（累计答对过的词去重集合）、stats.activeDays（累计学习天数）、
// stats.durationSec（累计学习秒数）、stats.dropGames / dotGames（字母玩法总局数）、
// mpWrong（辨音错词，独立于拼写错词本）。

const adapter = require('../platform/adapter');

const STORE_KEY = 'letter_progress_v1';
const KEEP_DAYS = 14;     // 按天记录保留天数：够画近 7 天，再留几天回溯
// 间隔复习：step 表示第 n 次答对后距下次复习的天数；走完仍答对则毕业（从错词本移除）。
const REVIEW_STEPS = [1, 2, 4, 7];

// 练习玩法标识与展示名（按天分布统计用）。未知玩法归入 other，不影响旧数据。
const MODES = {
  spell: '拼一拼',
  review: '错词复习',
  match: '对对消',
  link: '连一连',
  dictation: '听—写',
  meaning: '选一选',
  minpair: '听音辨音',
  flash: '认读闪卡',
  order: '拼句子',
  other: '其它'
};
const MODE_ORDER = ['spell', 'review', 'match', 'link', 'dictation', 'meaning', 'minpair', 'flash', 'order', 'other'];

// 字母级玩法标识（不按单词记，单独统计局数与得分）
// drop（找字母）已下架，key 保留只为兼容历史数据；现在在用的两种是 dot / ball
const LETTER_GAMES = { drop: '找字母', dot: '字母点点', ball: '字母连珠' };

// 分模块学习时长只认已知标识（单词玩法 8 种 + 字母玩法 2 种），其它一律只算进总时长
function modeKey(mode) {
  const k = String(mode || '');
  return (MODES[k] || LETTER_GAMES[k]) ? k : '';
}

// 内存态分两层：
//   root = { v:2, tbs:{ joinin:{...}, pep:{...} } }   落盘的就是它
//   data = root.tbs[curTb]                            当前教材那一份，下面所有函数只认 data
// 这样切教材只是换一次 data 的引用，读写逻辑一行都不用改。
let root = loadRoot();
let curTb = 'joinin';
let data = root.tbs[curTb];

// 切教材：先把待写内容落盘，再换到另一套书的记录（没有就建空分支）。
function setTextbook(tb) {
  const k = String(tb || '').trim() || 'joinin';
  if (k === curTb) return curTb;
  flush();
  if (!root.tbs[k]) root.tbs[k] = blankBranch();
  curTb = k;
  data = root.tbs[k];
  return curTb;
}

function currentTextbook() { return curTb; }

// 老版本把字母玩法的最高分/上次得分单独存了 4 个键（不分教材）。这里一次性搬进
// joinin 分支（老用户都是外研），之后只认 progress 里的 best / last。
(function migrateLetterScores() {
  const b = root.tbs.joinin.stats;
  [['drop', 'letterdrop_best', 'letterdrop_last'], ['dot', 'letterdot_best', 'letterdot_last']]
    .forEach(function (pair) {
      const kind = pair[0];
      try {
        const bv = Number(adapter.getStorageSync(pair[1]) || 0);
        const lv = Number(adapter.getStorageSync(pair[2]) || 0);
        if (!b.best[kind] && bv > 0) b.best[kind] = bv;
        if (!b.last[kind] && lv > 0) b.last[kind] = lv;
      } catch (e) {}
    });
})();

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

function blankLetters() {
  return { drop: { n: 0, s: 0, b: 0 }, dot: { n: 0, s: 0, b: 0 }, ball: { n: 0, s: 0, b: 0 } };
}

function blankDay() {
  return { p: 0, c: 0, ws: {}, m: {}, nw: {}, dur: 0, dm: {}, lg: blankLetters() };
}

// 一套教材的学习记录分支。全部用户数据都以「教材」为最高维度：
// 外研 Join In 与人教 PEP 各存一份，切教材就是切分支，互不影响（正常用户只学一套，
// 切过去看到的是自己在那套书里的进度，而不是把两套书混在一起算）。
function blankBranch() {
  return {
    wrong: {},
    stats: {
      practice: 0, correct: 0, activeDays: 0, durationSec: 0, dropGames: 0, dotGames: 0, ballGames: 0,
      best: { drop: 0, dot: 0, ball: 0 },   // 字母玩法历史最高分（dot=字母点点 / ball=字母连珠）
      last: { drop: 0, dot: 0, ball: 0 }    // 上一局得分，结算页显示「比上次 ±N」
    },
    days: {}, streak: { last: '', days: 0 }, known: {},
    stars: {},                // 单元最佳星级：'g3|u1' → 1..3（0/缺失 = 还没评过）
    mpWrong: {}               // 辨音错词（独立于拼写错词本）：key → {en, cn, grade, n, day}
  };
}

// 落盘根：{ v:2, tbs:{ joinin:{...}, pep:{...} } }
function blankRoot() {
  return { v: 2, tbs: { joinin: blankBranch() } };
}

// 把一盘旧格式/半损坏的分支对象洗成合法结构（老数据缺字段一律补默认，不写迁移脚本）
function normalizeBranch(obj) {
  if (!obj || typeof obj !== 'object') return blankBranch();
  const days = {};
  if (obj.days && typeof obj.days === 'object') {
    Object.keys(obj.days).forEach((k) => {
      const d = obj.days[k];
      if (!d || typeof d !== 'object') return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      const m = {};
      if (d.m && typeof d.m === 'object') {
        Object.keys(d.m).forEach((mode) => {
          const mm = d.m[mode];
          if (!mm || typeof mm !== 'object') return;
          m[mode] = { p: Number(mm.p) || 0, c: Number(mm.c) || 0 };
        });
      }
      const lgRaw = d.lg && typeof d.lg === 'object' ? d.lg : {};
      const lg = {};
      Object.keys(LETTER_GAMES).forEach((kind) => {
        const x = lgRaw[kind];
        if (!x || typeof x !== 'object') return;
        lg[kind] = { n: Number(x.n) || 0, s: Number(x.s) || 0, b: Number(x.b) || 0 };
      });
      // 分模块学习时长（秒）：{spell:120, match:60, drop:45 ...}；老数据没有，补空对象
      const dm = {};
      if (d.dm && typeof d.dm === 'object') {
        Object.keys(d.dm).forEach((mode) => {
          const v = Math.round(Number(d.dm[mode]) || 0);
          if (v > 0) dm[mode] = v;
        });
      }
      days[k] = {
        p: Number(d.p) || 0,
        c: Number(d.c) || 0,
        ws: (d.ws && typeof d.ws === 'object') ? d.ws : {},
        m: m,
        nw: (d.nw && typeof d.nw === 'object') ? d.nw : {},
        dur: Number(d.dur) || 0,
        dm: dm,
        lg: lg
      };
    });
  }
  const known = {};
  if (obj.known && typeof obj.known === 'object') {
    Object.keys(obj.known).forEach((k) => { known[k] = 1; });
  }
  const st = obj.streak || {};
  // 错词兼容：老数据没有 due / step，补默认（due=今天=立即可复习，step=0）。
  const wrong = {};
  if (obj.wrong && typeof obj.wrong === 'object') {
    Object.keys(obj.wrong).forEach((k) => {
      const w = obj.wrong[k];
      if (!w || typeof w !== 'object') return;
      wrong[k] = {
        en: String(w.en || ''),
        cn: String(w.cn || w.en || ''),
        grade: String(w.grade || ''),
        n: Number(w.n) || 1,
        // 允许 step == len：表示全部间隔已走完、下次答对即毕业；夹到 len-1 会永远无法毕业
        step: Math.max(0, Math.min(REVIEW_STEPS.length, Number(w.step) || 0)),
        due: /^\d{4}-\d{2}-\d{2}$/.test(w.due) ? w.due : dayKey()
      };
    });
  }
  // 辨音错词：与 wrong 分开存，读盘同样要洗出来，否则冷启动一次就全丢
  const mpWrong = {};
  if (obj.mpWrong && typeof obj.mpWrong === 'object') {
    Object.keys(obj.mpWrong).forEach((k) => {
      const w = obj.mpWrong[k];
      if (!w || typeof w !== 'object' || !w.en) return;
      mpWrong[k] = {
        en: String(w.en).toLowerCase(),
        cn: String(w.cn || w.en || ''),
        grade: String(w.grade || ''),
        n: Math.max(1, Number(w.n) || 1),
        day: /^\d{4}-\d{2}-\d{2}$/.test(w.day) ? w.day : dayKey()
      };
    });
  }
  const statObj = obj.stats || {};
  const activeDays = (statObj.activeDays != null)
    ? (Number(statObj.activeDays) || 0)
    : Object.keys(days).length;   // 老数据没有该字段：先用已有按天记录天数兜底
  // 星级：老版本没有这个字段，补空对象即可
  const stars = {};
  if (obj.stars && typeof obj.stars === 'object') {
    Object.keys(obj.stars).forEach((k) => {
      const v = Math.floor(Number(obj.stars[k]) || 0);
      if (v >= 1 && v <= 3) stars[k] = v;
    });
  }
  const bestObj = (statObj.best && typeof statObj.best === 'object') ? statObj.best : {};
  const lastObj = (statObj.last && typeof statObj.last === 'object') ? statObj.last : {};
  return {
    wrong: wrong,
    stats: {
      practice: Number(statObj.practice) || 0,
      correct: Number(statObj.correct) || 0,
      activeDays: activeDays,
      durationSec: Number(statObj.durationSec) || 0,
      dropGames: Number(statObj.dropGames) || 0,
      dotGames: Number(statObj.dotGames) || 0,
      ballGames: Number(statObj.ballGames) || 0,
      best: { drop: Number(bestObj.drop) || 0, dot: Number(bestObj.dot) || 0, ball: Number(bestObj.ball) || 0 },
      last: { drop: Number(lastObj.drop) || 0, dot: Number(lastObj.dot) || 0, ball: Number(lastObj.ball) || 0 }
    },
    days: days,
    streak: { last: String(st.last || ''), days: Number(st.days) || 0 },
    known: known,
    stars: stars,
    mpWrong: mpWrong
  };
}

// 读盘。根里没有 tbs（老版本只有一份记录）→ 整体归入默认教材 joinin。
function loadRoot() {
  let obj = null;
  try {
    const raw = adapter.getStorageSync(STORE_KEY);
    obj = raw ? ((typeof raw === 'string') ? JSON.parse(raw) : raw) : null;
  } catch (e) {
    obj = null;
  }
  if (!obj || typeof obj !== 'object') return blankRoot();
  const root = { v: 2, tbs: {} };
  if (obj.tbs && typeof obj.tbs === 'object') {
    Object.keys(obj.tbs).forEach((k) => { root.tbs[k] = normalizeBranch(obj.tbs[k]); });
  } else {
    root.tbs.joinin = normalizeBranch(obj);
  }
  if (!root.tbs.joinin) root.tbs.joinin = blankBranch();
  return root;
}


// ---- 落盘 ----
// 原来每次记录都 JSON.stringify(data) + setStorageSync：后者是同步阻塞 API，
// 而 data 里存着全部答对过的词、按天记录与错词表（几十到上百 KB），
// 拼词连点时等于每几秒卡一次 JS 线程。
// 现在改成「脏标记 + 合并写」：记录只置脏并排一个 800ms 的定时器，
// 同一窗口内的多次答题合成一次序列化 + 一次写盘。
// 退出/切后台/结算这些「可能不再回来」的时刻由 game.js 调 flush() 立刻落盘，数据不会丢。
const SAVE_DELAY = 800;
let saveDirty = false;
let saveTimer = null;
let saveCount = 0;          // 实际写盘次数，给 __debug 用（对比优化前后）

function writeNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  saveCount += 1;
  try {
    adapter.setStorageSync(STORE_KEY, JSON.stringify(root));
    saveDirty = false;
  } catch (e) {
    // 存储失败不影响游戏进行：保留脏标记，下一次记录会重新排一次写盘
  }
}

function save() {
  saveDirty = true;
  if (saveTimer) return;    // 已有待写窗口，合并进去
  saveTimer = setTimeout(() => { saveTimer = null; if (saveDirty) writeNow(); }, SAVE_DELAY);
}

// 立即落盘（切后台 / 退出练习 / 进结算 / 重置记录）
function flush() {
  if (saveDirty) writeNow();
}

function saveStats() {
  return { count: saveCount, dirty: saveDirty };
}

// 仅供自检/测试：丢弃未落盘的合并写（不写盘）。
// 测试里换实例前调用，避免旧实例的定时器把旧快照写回 storage 污染后续用例。
function _discard() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  saveDirty = false;
}

function keyOf(grade, en) {
  return String(grade || '') + ':' + String(en || '').toLowerCase();
}

// 取今天那格按天记录（不存在就建），并顺手裁掉过老的天
function touchDay() {
  const k = dayKey();
  if (!data.days[k]) {
    data.days[k] = blankDay();
    data.stats.activeDays = (Number(data.stats.activeDays) || 0) + 1;   // 首次在这天练习：累计学习天数 +1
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

// 记录一次作答。correct=false 时加入/累加错词并重置复习进度（今天即到期）；
// correct=true 时若词在错词本则推进一级复习步骤、把到期日推后，走完 REVIEW_STEPS 才毕业移除。
// n 是累计错误次数（只增不减，供错词本排序展示），不参与毕业判定。
// practice 恒 +1，correct 按结果 +1。
// mode 为玩法标识（见 MODES），缺省归 other。opts.noWrong=true 时不动错词本
// （认读闪卡自评用：自评「还不熟」不该被当成拼写错词）。返回当天记录（供测试/统计使用）。
function record(grade, en, cn, correct, mode, opts) {
  if (!en) return;
  const k = keyOf(grade, en);
  const md = MODES[mode] ? mode : 'other';
  const noWrong = !!(opts && opts.noWrong);
  data.stats.practice += 1;
  const today = dayKey();
  if (correct) {
    data.stats.correct += 1;
    if (!noWrong) {
      const w = data.wrong[k];
      if (w) {
        const step = Math.max(0, Number(w.step) || 0);
        if (step >= REVIEW_STEPS.length) {
          delete data.wrong[k];   // 全部间隔都答对过 → 掌握，毕业移除
        } else {
          // 用当前阶段的间隔推后到期日，再进入下一阶段：
          // step0 答对 → 1 天后 → step1 → 2 天后 → step2 → 4 天后 → step3 → 7 天后 → step4 → 再答对毕业
          w.due = shiftDay(today, REVIEW_STEPS[step]);
          w.step = step + 1;
          if (cn) w.cn = cn;
        }
      }
    }
  } else if (!noWrong) {
    const w = data.wrong[k];
    if (w) {
      w.n += 1;
      w.step = 0;
      w.due = today;            // 答错 → 回到第一级，今天即到期可再复习
      if (cn) w.cn = cn;
    } else {
      data.wrong[k] = {
        en: String(en).toLowerCase(), cn: cn || en, grade: grade || '',
        n: 1, step: 0, due: today
      };
    }
  }
  // 按天记录：练过的词（不论对错）都计入今日词数去重集合；另记玩法分布与今日新答对的词
  const d = touchDay();
  d.p += 1;
  if (correct) d.c += 1;
  d.ws[k] = 1;
  if (!d.m) d.m = {};
  const mm = d.m[md] || (d.m[md] = { p: 0, c: 0 });
  mm.p += 1;
  if (correct) mm.c += 1;
  if (correct && !data.known[k]) {
    data.known[k] = 1;          // 累计答对过的词（认识）
    if (!d.nw) d.nw = {};
    d.nw[k] = 1;                // 今天第一次答对的词（今日新学）
  }
  touchStreak();
  save();
  return d;
}

function recordCorrect(grade, en, cn, mode) { return record(grade, en, cn, true, mode); }
function recordWrong(grade, en, cn, mode) { return record(grade, en, cn, false, mode); }
// 认读闪卡自评：计入今日词数 / 练习分布 / 累计认识，但不动错词本
function recordFlash(grade, en, cn, ok) { return record(grade, en, cn, !!ok, 'flash', { noWrong: true }); }

// 听音辨音（最小对立对）作答：独立口径，不污染拼写统计。
//   - 计入今日练习/正确数、今日词数、玩法分布 minpair；
//   - 不动 known（累计认识词）、不算今日新学词、不推进错词复习排期
//     （听音选对不等于会拼，不能顶替拼写成绩）；
//   - 答错写入独立的辨音错词表 data.mpWrong，混不进拼写错词本。
function recordMinPair(grade, en, cn, correct) {
  if (!en) return null;
  const k = keyOf(grade, en);
  data.stats.practice += 1;
  if (correct) data.stats.correct += 1;
  const d = touchDay();
  d.p += 1;
  if (correct) d.c += 1;
  d.ws[k] = 1;
  if (!d.m) d.m = {};
  const mm = d.m.minpair || (d.m.minpair = { p: 0, c: 0 });
  mm.p += 1;
  if (correct) mm.c += 1;
  else {
    if (!data.mpWrong) data.mpWrong = {};
    const w = data.mpWrong[k];
    if (w) {
      w.n = (Number(w.n) || 0) + 1;
      w.day = dayKey();
      if (cn) w.cn = cn;
    } else {
      data.mpWrong[k] = { en: String(en).toLowerCase(), cn: cn || en, grade: grade || '', n: 1, day: dayKey() };
    }
  }
  touchStreak();
  save();
  return d;
}

// 单元掌握度：给一个单元的词表（[{en}] 或 ['en']），返回 { known, total }。
// total 按英文去重（同一单元里偶有重复词条），known = 累计答对过的词（拼写/听写/配对等写入的 known）。
// 只读，不改数据；首页单元卡每帧取一次。
function unitMastery(grade, words) {
  const seen = {};
  let total = 0;
  let known = 0;
  if (words) {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const en = typeof w === 'string' ? w : (w && w.en);
      if (!en) continue;
      const k = keyOf(grade, en);
      if (seen[k]) continue;
      seen[k] = 1;
      total += 1;
      if (data.known[k]) known += 1;
    }
  }
  return { known: known, total: total };
}

// 辨音错词（按错误次数降序），与拼写错词分开：{en, cn, grade, n, day}
function getMpWrongWords() {
  if (!data.mpWrong) return [];
  return Object.keys(data.mpWrong)
    .map((key) => data.mpWrong[key])
    .sort((a, b) => (Number(b.n) || 0) - (Number(a.n) || 0));
}

// 字母级玩法（找字母 / 字母点点）记一局：today.lg[kind] 局数+1、总分累加、当日最高取大；
// stats 同步累计局数。同时算作当天学习（活跃天数 / 连续天数）。
function recordGame(kind, score) {
  const kd = LETTER_GAMES[kind] ? kind : '';
  if (!kd) return null;
  const sc = Math.max(0, Math.round(Number(score) || 0));
  const d = touchDay();
  if (!d.lg) d.lg = blankLetters();
  const g = d.lg[kd] || (d.lg[kd] = { n: 0, s: 0, b: 0 });
  g.n += 1;
  g.s += sc;
  if (sc > (g.b || 0)) g.b = sc;
  touchLetterBest(kd, sc, true);
  if (kd === 'drop') data.stats.dropGames = (Number(data.stats.dropGames) || 0) + 1;
  else if (kd === 'ball') data.stats.ballGames = (Number(data.stats.ballGames) || 0) + 1;
  else data.stats.dotGames = (Number(data.stats.dotGames) || 0) + 1;
  touchStreak();
  save();
  return d;
}

// 字母玩法的历史最高分 / 上一局得分（都只看当前教材这一份记录）
function letterBest(kind) {
  const kd = LETTER_GAMES[kind] ? kind : 'drop';
  const b = data.stats && data.stats.best;
  return Number((b && b[kd]) || 0) || 0;
}

function letterLast(kind) {
  const kd = LETTER_GAMES[kind] ? kind : 'drop';
  const l = data.stats && data.stats.last;
  return Number((l && l[kd]) || 0) || 0;
}

// 局内破纪录就立刻刷新（不等结算）：只写最高分，不动局数与当天统计。
// writeNow=true 时由调用方负责落盘（recordGame 已统一 save()）。
function touchLetterBest(kind, score, skipSave) {
  const kd = LETTER_GAMES[kind] ? kind : 'drop';
  const sc = Math.max(0, Math.round(Number(score) || 0));
  if (!data.stats.best) data.stats.best = { drop: 0, dot: 0, ball: 0 };
  if (!data.stats.last) data.stats.last = { drop: 0, dot: 0, ball: 0 };
  if (sc > (Number(data.stats.best[kd]) || 0)) data.stats.best[kd] = sc;
  data.stats.last[kd] = sc;
  if (!skipSave) save();
  return data.stats.best[kd];
}

// 累加学习时长（秒，按秒取整；调用方负责只在实际练习时累计）。
// 超过 0 秒才算一次学习活动：会建当天记录、推进连续天数并写盘。
// mode 可选：给了合法玩法标识（MODES / LETTER_GAMES 里的 key）时，同时记进当天的分模块时长。
// 返回当天总秒数（与老调用一致，不改返回值语义）。
function addDuration(sec, mode) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return 0;
  const d = touchDay();
  d.dur = (Number(d.dur) || 0) + s;
  data.stats.durationSec = (Number(data.stats.durationSec) || 0) + s;
  const k = modeKey(mode);
  if (k) {
    if (!d.dm || typeof d.dm !== 'object') d.dm = {};
    d.dm[k] = (Number(d.dm[k]) || 0) + s;
  }
  touchStreak();
  save();
  return d.dur;
}

// 批量累加：map = {spell:12, match:3}，一次写盘（离开练习页时把多个模块的零头一起结算）
function addDurations(map) {
  if (!map || typeof map !== 'object') return 0;
  const keys = Object.keys(map).filter((k) => Math.round(Number(map[k]) || 0) > 0);
  if (!keys.length) return 0;
  const d = touchDay();
  if (!d.dm || typeof d.dm !== 'object') d.dm = {};
  let sum = 0;
  keys.forEach((mode) => {
    const s = Math.max(0, Math.round(Number(map[mode]) || 0));
    if (!s) return;
    sum += s;
    d.dur = (Number(d.dur) || 0) + s;
    data.stats.durationSec = (Number(data.stats.durationSec) || 0) + s;
    const k = modeKey(mode);
    if (k) d.dm[k] = (Number(d.dm[k]) || 0) + s;
  });
  if (!sum) return 0;
  touchStreak();
  save();
  return d.dur;
}

// 返回错词本（按错误次数降序），元素 {en, cn, grade, n, step, due}
function getWrongWords() {
  return Object.keys(data.wrong)
    .map((k) => data.wrong[k])
    .sort((a, b) => b.n - a.n);
}

// 今天到期的错词（due <= 今天），供「今日复习」只练该练的。
// 日期是 YYYY-MM-DD，字典序即时间序，可直接字符串比较。
function getDueWords() {
  const today = dayKey();
  return Object.keys(data.wrong)
    .map((k) => data.wrong[k])
    .filter((w) => !w.due || w.due <= today)
    .sort((a, b) => b.n - a.n);
}

// 复习概览：到期数 / 错词总数 / 距离今天的天数（负数=已逾期天数，0=今天到期，正数=未到期）
function getReviewSummary() {
  const today = dayKey();
  let due = 0;
  Object.keys(data.wrong).forEach((k) => {
    const w = data.wrong[k];
    if (!w.due || w.due <= today) due += 1;
  });
  return { due: due, total: Object.keys(data.wrong).length };
}

function getStats() {
  return {
    practice: data.stats.practice,
    correct: data.stats.correct,
    wrongKinds: Object.keys(data.wrong).length,
    known: Object.keys(data.known).length,
    activeDays: Number(data.stats.activeDays) || 0,
    durationSec: Number(data.stats.durationSec) || 0,
    dropGames: Number(data.stats.dropGames) || 0,
    dotGames: Number(data.stats.dotGames) || 0,
    ballGames: Number(data.stats.ballGames) || 0
  };
}

// 某天的字母玩法汇总（缺省补 0）
function lettersOfDay(d) {
  const out = blankLetters();
  const lg = (d && d.lg) || {};
  Object.keys(LETTER_GAMES).forEach((kind) => {
    const x = lg[kind];
    if (!x || typeof x !== 'object') return;
    out[kind] = { n: Number(x.n) || 0, s: Number(x.s) || 0, b: Number(x.b) || 0 };
  });
  return out;
}

// 某一个日期那格的汇总（byMode 为各类玩法练习次数/正确率，byModeDur 为各类玩法学习秒数，
// newWords 为当日新答对的词数，duration 为学习秒数，letters 为字母玩法局数/得分，
// letterGames 为当日字母玩法总局数）
function daySummary(key) {
  const d = data.days[key];
  if (!d) {
    return {
      day: key, words: 0, practice: 0, correct: 0, acc: 0, newWords: 0, byMode: {}, byModeDur: {},
      duration: 0, letters: blankLetters(), letterGames: 0
    };
  }
  const byMode = {};
  const m = d.m || {};
  Object.keys(m).forEach((k) => {
    const x = m[k] || {};
    const p = Number(x.p) || 0;
    const c = Number(x.c) || 0;
    byMode[k] = { p: p, c: c, acc: p > 0 ? Math.round(c * 100 / p) : 0 };
  });
  const byModeDur = {};
  const dm = d.dm || {};
  Object.keys(dm).forEach((k) => {
    const v = Math.round(Number(dm[k]) || 0);
    if (v > 0) byModeDur[k] = v;
  });
  const letters = lettersOfDay(d);
  return {
    day: key,
    words: Object.keys(d.ws || {}).length,
    practice: d.p || 0,
    correct: d.c || 0,
    acc: (d.p > 0) ? Math.round((d.c || 0) * 100 / d.p) : 0,
    newWords: Object.keys(d.nw || {}).length,
    byMode: byMode,
    byModeDur: byModeDur,
    duration: Number(d.dur) || 0,
    letters: letters,
    letterGames: letters.drop.n + letters.dot.n + (letters.ball ? letters.ball.n : 0)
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

// ---- 单元星级（一轮拼完的评星，只记最好的一次）----
function starsKey(grade, chapterId) {
  return String(grade || '') + '|' + String(chapterId || '');
}

// 读某单元的最佳星级：0 = 还没评过
function unitStars(grade, chapterId) {
  if (!data.stars) return 0;
  return Number(data.stars[starsKey(grade, chapterId)]) || 0;
}

// 记一次评星：只升不降。返回 { stars: 本次, best: 历史最好, isBest: 本次是否破记录 }
function recordStars(grade, chapterId, stars) {
  const s = Math.max(0, Math.min(3, Math.floor(Number(stars) || 0)));
  if (!data.stars) data.stars = {};
  const k = starsKey(grade, chapterId);
  const prev = Number(data.stars[k]) || 0;
  const best = Math.max(prev, s);
  if (best > prev) {
    data.stars[k] = best;
    save();
  }
  return { stars: s, best: best, isBest: best > prev };
}

function clearAll() {
  // 清掉每一套教材的记录：家长点「清除学习记录」期望的是全部清空
  root = blankRoot();
  curTb = 'joinin';
  data = root.tbs.joinin;
  // 重置必须立刻落盘：若走 800ms 合并窗口，期间杀进程会「清了又回来」
  saveDirty = true;
  writeNow();
}

// 供自检/测试注入重置内存态（不写盘）：只重置当前教材分支
function _reset() { root.tbs[curTb] = blankBranch(); data = root.tbs[curTb]; }
function _dump() { return JSON.parse(JSON.stringify(data)); }
function _dumpRoot() { return JSON.parse(JSON.stringify(root)); }

module.exports = {
  record, recordCorrect, recordWrong, recordFlash, recordMinPair, recordGame, addDuration, addDurations,
  getWrongWords, getMpWrongWords, getDueWords, getReviewSummary, getStats, unitMastery,
  getToday, getStreak, getRecent, daySummary,
  unitStars, recordStars,
  letterBest, letterLast, touchLetterBest,
  setTextbook, currentTextbook,
  clearAll, flush, saveStats, _discard, _reset, _dump, _dumpRoot, dayKey, shiftDay,
  STORE_KEY, KEEP_DAYS, REVIEW_STEPS, MODES, MODE_ORDER, LETTER_GAMES
};
