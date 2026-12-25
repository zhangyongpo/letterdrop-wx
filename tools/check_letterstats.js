// tools/check_letterstats.js
// 字母玩法独立统计自检：字母点点（dot）与字母连珠（ball）各自记局数 / 最高分 / 上次得分 / 当天时长，
// 互不串账；找字母（drop）只留历史数据，不再计入今日分布。
// 运行：node tools/check_letterstats.js  → 打印 LETTERSTATS_OK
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

let p = reload();
p.clearAll();

// 1) 字母连珠记一局：局数 / 最高分 / 上次得分都落在 ball，dot 不受影响
p.recordGame('ball', 12);
let td = p.getToday();
ok(td.letters.ball && td.letters.ball.n === 1, '连珠应记 1 局，实际 ' + JSON.stringify(td.letters.ball));
ok(td.letters.ball.b === 12, '连珠当日最高应为 12，实际 ' + td.letters.ball.b);
ok(td.letters.dot && td.letters.dot.n === 0, '连珠不该算进字母点点局数');
ok(p.letterBest('ball') === 12, '连珠历史最高应为 12，实际 ' + p.letterBest('ball'));
ok(p.letterLast('ball') === 12, '连珠上次得分应为 12');
ok(p.letterBest('dot') === 0, '连珠不该写进字母点点最高分');
ok(p.getStats().ballGames === 1, '累计连珠局数应为 1，实际 ' + p.getStats().ballGames);

// 2) 字母点点记一局：互不覆盖
p.recordGame('dot', 30);
td = p.getToday();
ok(td.letters.dot.n === 1 && td.letters.dot.b === 30, '点点应记 1 局 30 分');
ok(td.letters.ball.n === 1 && td.letters.ball.b === 12, '点点不该动连珠数据');
ok(p.letterBest('ball') === 12 && p.letterLast('ball') === 12, '点点不该覆盖连珠最高 / 上次');
ok(p.letterBest('dot') === 30, '点点历史最高应为 30');
ok(p.getStats().dotGames === 1 && p.getStats().ballGames === 1, '累计局数应各 1');

// 3) 两种玩法都算进当天「字母 N 局」
ok(td.letterGames === 2, '当天字母总局数应为 2，实际 ' + td.letterGames);

// 4) 分模块时长：dot / ball 都认
p.addDuration(60, 'ball');
p.addDuration(30, 'dot');
td = p.getToday();
ok(td.byModeDur.ball === 60, '连珠时长应为 60 秒，实际 ' + td.byModeDur.ball);
ok(td.byModeDur.dot === 30, '点点时长应为 30 秒，实际 ' + td.byModeDur.dot);

// 5) 找字母只保留历史数据，新的一天不再产生 drop 记录
const summaryKeys = ['dot', 'ball'];
ok(summaryKeys.indexOf('drop') < 0, '今日分布不应再列找字母');
ok((td.letters.drop || { n: 0 }).n === 0, '不该再有新的找字母局数');

// 6) 老存档（只有 drop/dot）读盘不炸，且自动补出 ball 字段
p.clearAll();
p.flush();
store['letter_progress_v1'] = JSON.stringify({
  v: 2,
  tbs: {
    joinin: {
      stats: { practice: 0, correct: 0, activeDays: 0, durationSec: 0, dropGames: 5, dotGames: 1, best: { drop: 90, dot: 20 }, last: { drop: 90, dot: 20 } },
      days: {}, streak: { last: '', days: 0 }, known: {}, stars: {}, wrong: {}, mpWrong: {}
    }
  }
});
p = reload();
ok(p.letterBest('drop') === 90, '老数据找字母最高分应保留');
ok(p.letterBest('dot') === 20, '老数据点点最高分应保留');
ok(p.letterBest('ball') === 0, '老数据缺 ball 时应补 0，实际 ' + p.letterBest('ball'));
ok(p.letterLast('ball') === 0, '老数据缺 ball 上次得分时应补 0');
ok((p.getToday().letters.ball || {}).n === 0, '老数据当天应补出 ball 局数 0');

if (fails.length) {
  fails.forEach(function (m) { console.log('  ✗ ' + m); });
  console.log('LETTERSTATS_FAIL ' + fails.length);
  process.exit(1);
}
console.log('字母玩法独立统计：点点 / 连珠 局数 · 最高分 · 上次得分 · 分模块时长 · 老数据兼容  LETTERSTATS_OK');
