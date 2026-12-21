// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_minimal_pairs.js
// 从 CMUdict 音素对齐表 + 各册词表，生成"最小对立对"清单（离线生成，运行时不比对）。
// 用法: node tools/gen_minimal_pairs.js  → 写出 data/minimal_pairs.js
//
// 规则:
//   - 题池 = 本册 + 上1册 + 上2册（同教材，只向上取已学过的册，绝不取下册）
//   - 本册相关对不足 MIN_OWN（20）时，继续扩大到该教材的全部低册（六年级的兜底）
//   - 两词音素序列长度相同、且只差一个音素
//   - 排除发音不规则词（align-fail-list.md 里的词本就没有 ok 音素，自动排除）
//   - 难度分级: phonCount<=3 为 easy, ==4 为 mid, >=5 为 hard
//   - 元音对立优先标记 vowel=true（教学价值最高）
//   - own=true 表示这一对里至少有一个词来自本册（运行时优先出这些题）
//   - gradeA / gradeB 是该词所属册，运行时按它取对应分包的音频
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const at = require(path.join(ROOT, 'tools/grapheme/align-table.json'));
const BI = require(path.join(ROOT, 'data/book_index.js'));
const BOOKS = BI.BOOKS;

const JOININ = ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6'];
const PEP = ['p3', 'p3b', 'p4', 'p4b', 'p5', 'p6'];
const MIN_OWN = 20;          // 本册相关对少于此数就扩到全部低册
const VOW = /^(IY|IH|EH|AE|AA|AO|UH|UW|ER|OW|AW|OY|AY|EY)/;

function phon(w) {
  const e = at[w];
  if (!e || !e.ok || !e.phon) return null;
  const s = [];
  for (const g of e.phon) for (const p of g) s.push(p.replace(/[0-9]/g, ''));
  return s;
}
function diffOne(a, b) {
  if (a.length !== b.length) return -1;
  let d = 0, pos = -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { d++; pos = i; if (d > 1) return -1; }
  return d === 1 ? pos : -1;
}
// 某册词条（按词去重，保留首见释义/单元）
function entriesOf(bookId) {
  const book = BOOKS[bookId];
  const out = [];
  const seen = new Set();
  (book.chapters || []).forEach((ch) => {
    (ch.words || []).forEach((o) => {
      if (!/^[a-zA-Z]+$/.test(o.en)) return;          // 跳过短语/标点
      const w = o.en.toLowerCase();
      if (seen.has(w)) return;
      if (!phon(w)) return;                          // 发音不规则/未收录，跳过
      seen.add(w);
      out.push({ w, cn: o.cn, unit: ch.id, grade: bookId });
    });
  });
  return out;
}

const ENTRIES = {};
Object.keys(BOOKS).forEach((b) => { ENTRIES[b] = entriesOf(b); });

function pairsOf(list) {
  const byLen = {};
  list.forEach((e) => { const p = phon(e.w); (byLen[p.length] = byLen[p.length] || []).push({ e, p }); });
  const pairs = [];
  Object.keys(byLen).forEach((Lk) => {
    const L = Number(Lk);
    const arr = byLen[Lk];
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        if (arr[i].e.w === arr[j].e.w) continue;
        const pos = diffOne(arr[i].p, arr[j].p);
        if (pos < 0) continue;
        const da = arr[i].p[pos], db = arr[j].p[pos];
        pairs.push({
          a: arr[i].e.w, b: arr[j].e.w,
          cnA: arr[i].e.cn, cnB: arr[j].e.cn,
          unitA: arr[i].e.unit, unitB: arr[j].e.unit,
          gradeA: arr[i].e.grade, gradeB: arr[j].e.grade,
          diff: [da, db],
          pos,
          vowel: VOW.test(da) && VOW.test(db),
          level: L <= 3 ? 'easy' : (L === 4 ? 'mid' : 'hard')
        });
      }
    }
  });
  return pairs;
}

const out = {};
const summary = [];
Object.keys(BOOKS).forEach((bookId) => {
  const order = /^p/.test(bookId) ? PEP : JOININ;
  const idx = order.indexOf(bookId);
  const up = [];
  for (let k = 1; k <= 2; k++) if (order[idx - k]) up.push(order[idx - k]);

  let poolIds = [bookId, ...up];
  let list = [];
  poolIds.forEach((b) => { list = list.concat(ENTRIES[b]); });
  let pairs = pairsOf(list).map((p) => Object.assign(p, { own: p.gradeA === bookId || p.gradeB === bookId }));

  // 本册相关太少 → 扩到该教材全部已学册（六年级兜底）
  if (pairs.filter((p) => p.own).length < MIN_OWN) {
    const low = order.slice(0, idx);           // 全部更低册
    let list2 = [...ENTRIES[bookId]];
    low.forEach((b) => { list2 = list2.concat(ENTRIES[b]); });
    pairs = pairsOf(list2).map((p) => Object.assign(p, { own: p.gradeA === bookId || p.gradeB === bookId }));
    poolIds = [bookId, ...low];
  }

  const lv = { easy: 0, mid: 1, hard: 2 };
  pairs.sort((x, y) => {
    if (x.own !== y.own) return x.own ? -1 : 1;
    if (lv[x.level] !== lv[y.level]) return lv[x.level] - lv[y.level];
    if (x.vowel !== y.vowel) return x.vowel ? -1 : 1;
    return x.a.localeCompare(y.a) || x.b.localeCompare(y.b);
  });

  out[bookId] = {
    title: ((/^p/.test(bookId) ? BI.GRADES_PEP : BI.GRADES_JOININ).find((g) => g.id === bookId) || {}).title || bookId,
    pool: poolIds,
    wordCount: (BOOKS[bookId].chapters || []).reduce((n, ch) => n + (ch.words || []).length, 0),
    pairs
  };
  summary.push([bookId, out[bookId].title, pairs.length, pairs.filter((p) => p.own).length,
    pairs.filter((p) => p.own && p.level === 'easy').length, pairs.filter((p) => p.own && p.vowel).length, poolIds.join('+')]);
});

const header = `// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/minimal_pairs.js
// ⚠️ 自动生成，请勿手改: node tools/gen_minimal_pairs.js
// 最小对立对清单：两词只差一个音素；题池 = 本册 + 上1册 + 上2册（同教材，只向上），
// 本册相关对不足 20 时扩到该教材全部已学册。
// level: easy(音素<=3) / mid(4) / hard(>=5)；vowel: 元音对立(教学价值最高)。
// own: 该对是否涉及本册词（运行时优先出）；gradeA/gradeB: 各词所属册（取音频用）。
// a/b=单词, cnA/cnB=中文释义, unitA/unitB=所属单元, diff=差异音素, pos=差异位置。
`;
fs.writeFileSync(path.join(ROOT, 'data/minimal_pairs.js'), header + 'module.exports = ' + JSON.stringify(out) + ';\n');
console.log('册次  名称        对数  其中本册  本册easy  本册元音  题池');
summary.forEach((r) => console.log(`${r[0].padEnd(4)} ${String(r[1]).padEnd(9)} ${String(r[2]).padStart(5)} ${String(r[3]).padStart(7)} ${String(r[4]).padStart(8)} ${String(r[5]).padStart(8)}  ${r[6]}`));
console.log('已写出 data/minimal_pairs.js');
