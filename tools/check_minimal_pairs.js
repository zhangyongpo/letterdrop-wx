// tools/check_minimal_pairs.js
// 最小对立对清单自检：12 册齐全、结构完整、音素确实只差一个、难度/元音标注正确、
// 题池只含本册与更低册（绝不出现下册词）、本册相关题量够开一轮。
// 用法：node tools/check_minimal_pairs.js  → 打印 MINPAIR_OK
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MP = require(path.join(ROOT, 'data/minimal_pairs.js'));
const BI = require(path.join(ROOT, 'data/book_index.js'));
const at = require(path.join(ROOT, 'tools/grapheme/align-table.json'));
const VOW = /^(IY|IH|EH|AE|AA|AO|UH|UW|ER|OW|AW|OY|AY|EY)/;
function phon(w) { const e = at[w]; if (!e || !e.ok || !e.phon) return null; const s = []; for (const g of e.phon) for (const p of g) s.push(p.replace(/[0-9]/g, '')); return s; }
const JO = ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6'];
const PE = ['p3', 'p3b', 'p4', 'p4b', 'p5', 'p6'];
const ALL = [...JO, ...PE];
const fails = [];
function ok(c, m) { if (!c) fails.push(m); }

ok(JSON.stringify(Object.keys(MP)) === JSON.stringify(ALL), '应含 12 个册次且顺序正确：' + Object.keys(MP).join(','));
let total = 0;
for (const g of ALL) {
  const d = MP[g];
  const order = /^p/.test(g) ? PE : JO;
  const idx = order.indexOf(g);
  const allowed = order.slice(0, idx + 1);                      // 本册 + 全部更低册
  ok(!!d && !!d.title && Array.isArray(d.pairs), g + ' 结构不完整');
  if (!d) continue;
  ok(Array.isArray(d.pool) && d.pool[0] === g, g + ' 题池第一项必须是本册');
  (d.pool || []).forEach((b) => ok(allowed.indexOf(b) >= 0, g + ' 题池混入了不该有的册次：' + b));
  ok((d.pairs || []).length >= 10, g + ' 对数不足 10：' + (d.pairs || []).length);
  ok(d.pairs.filter((p) => p.own).length >= 10, g + ' 本册相关对不足 10');
  for (const p of d.pairs) {
    total++;
    ok(p.a && p.b && p.cnA && p.cnB, g + ' 对子缺词或释义: ' + JSON.stringify(p));
    ok(p.a !== p.b, g + ' 同词成对: ' + p.a);
    ok(allowed.indexOf(p.gradeA) >= 0 && allowed.indexOf(p.gradeB) >= 0,
      g + ' 配对词来自不该出现的册次: ' + p.a + '@' + p.gradeA + ' / ' + p.b + '@' + p.gradeB);
    ok(p.own === (p.gradeA === g || p.gradeB === g), g + ' own 标注错误: ' + p.a + '/' + p.b);
    const pa = phon(p.a), pb = phon(p.b);
    ok(pa && pb, g + ' 词无音素: ' + p.a + '/' + p.b);
    if (!pa || !pb) continue;
    ok(pa.length === pb.length, g + ' 音素长度不同: ' + p.a + '/' + p.b);
    let diff = 0, pos = -1;
    for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) { diff++; pos = i; }
    ok(diff === 1, g + ' 音素差不是1: ' + p.a + '/' + p.b + ' diff=' + diff);
    ok(pos === p.pos, g + ' pos 标注错误: ' + p.a + '/' + p.b);
    ok(p.diff[0] === pa[p.pos] && p.diff[1] === pb[p.pos], g + ' diff 标注错误: ' + p.a + '/' + p.b);
    const lv = pa.length <= 3 ? 'easy' : (pa.length === 4 ? 'mid' : 'hard');
    ok(lv === p.level, g + ' level 标注错误: ' + p.a + ' 应为 ' + lv);
    ok(p.vowel === (VOW.test(pa[p.pos]) && VOW.test(pb[p.pos])), g + ' vowel 标注错误: ' + p.a + '/' + p.b);
    ok(p.unitA && p.unitB, g + ' 缺单元标记: ' + p.a + '/' + p.b);
  }
}
if (fails.length) {
  fails.slice(0, 20).forEach((f) => console.error('FAIL:', f));
  console.error('MINPAIR_FAIL', fails.length);
  process.exit(1);
}
console.log('MINPAIR_OK totalPairs=' + total + ' grades=' + ALL.length);
