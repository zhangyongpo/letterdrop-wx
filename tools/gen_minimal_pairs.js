// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_minimal_pairs.js
// 从 CMUdict 音素对齐表 + 各册词表，生成"最小对立对"清单（离线生成，运行时不比对）。
// 用法: node tools/gen_minimal_pairs.js  → 写出 data/minimal_pairs.js
// 规则:
//   - 只在同一册次内配对（不用跨册生词）
//   - 两词音素序列长度相同、且只差一个音素
//   - 排除发音不规则词（align-fail-list.md 里的词本就没有 ok 音素，自动排除）
//   - 难度分级: phonCount<=3 为 easy, ==4 为 mid, >=5 为 hard
//   - 元音对立优先标记 vowel=true（教学价值最高）
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const at = require(path.join(ROOT, 'tools/grapheme/align-table.json'));

const BOOKS = [
  { key: 'g3',  title: '三年级上册', book: require(path.join(ROOT,'data/words.js')).BOOK },
  { key: 'g3b', title: '三年级下册', book: require(path.join(ROOT,'data/words_b34.js')).G3B },
  { key: 'g4',  title: '四年级上册', book: require(path.join(ROOT,'data/words_g456.js')).G4 },
  { key: 'g4b', title: '四年级下册', book: require(path.join(ROOT,'data/words_b34.js')).G4B },
  { key: 'g5',  title: '五年级上册', book: require(path.join(ROOT,'data/words_g456.js')).G5 },
  { key: 'g6',  title: '六年级上册', book: require(path.join(ROOT,'data/words_g456.js')).G6 },
];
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

const out = {};
for (const { key, title, book } of BOOKS) {
  const meta = {};   // word -> {cn, unit}
  for (const ch of book.chapters) {
    for (const o of ch.words) {
      if (!/^[a-zA-Z]+$/.test(o.en)) continue; // 跳过短语/标点
      const w = o.en.toLowerCase();
      if (!meta[w]) meta[w] = { cn: o.cn, unit: ch.id };
    }
  }
  const words = Object.keys(meta).filter(w => phon(w));
  const byLen = {};
  for (const w of words) { const p = phon(w); (byLen[p.length] = byLen[p.length] || []).push({ w, p }); }
  const pairs = [];
  for (const Lk of Object.keys(byLen)) {
    const L = Number(Lk); // Object.keys 返回字符串，需转数字再做 === 比较
    const arr = byLen[Lk];
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const pos = diffOne(arr[i].p, arr[j].p);
      if (pos < 0) continue;
      const da = arr[i].p[pos], db = arr[j].p[pos];
      pairs.push({
        a: arr[i].w, b: arr[j].w,
        cnA: meta[arr[i].w].cn, cnB: meta[arr[j].w].cn,
        unitA: meta[arr[i].w].unit, unitB: meta[arr[j].w].unit,
        diff: [da, db],
        pos,
        vowel: VOW.test(da) && VOW.test(db),
        level: L <= 3 ? 'easy' : (L === 4 ? 'mid' : 'hard')
      });
    }
  }
  pairs.sort((x, y) => {
    const lv = { easy: 0, mid: 1, hard: 2 };
    if (lv[x.level] !== lv[y.level]) return lv[x.level] - lv[y.level];
    if (x.vowel !== y.vowel) return x.vowel ? -1 : 1;
    return x.a.localeCompare(y.a);
  });
  out[key] = { title, wordCount: Object.keys(meta).length, pairs };
}

const header = `// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/minimal_pairs.js
// ⚠️ 自动生成，请勿手改: node tools/gen_minimal_pairs.js
// 最小对立对清单：两词只差一个音素，同册次内配对，运行时直接使用。
// level: easy(音素<=3) / mid(4) / hard(>=5)；vowel: 元音对立(教学价值最高)。
// a/b=单词, cnA/cnB=中文释义, unitA/unitB=所属单元, diff=差异音素, pos=差异位置。
`;
fs.writeFileSync(path.join(ROOT, 'data/minimal_pairs.js'), header + 'module.exports = ' + JSON.stringify(out, null, 2) + ';\n');
for (const k of Object.keys(out)) {
  const p = out[k].pairs;
  console.log(k + ' (' + out[k].title + '): ' + p.length + ' 对 | easy=' + p.filter(x=>x.level==='easy').length +
    ' mid=' + p.filter(x=>x.level==='mid').length + ' hard=' + p.filter(x=>x.level==='hard').length +
    ' 元音=' + p.filter(x=>x.vowel).length);
}
console.log('已写出 data/minimal_pairs.js');
