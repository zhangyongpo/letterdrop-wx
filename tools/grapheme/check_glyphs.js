// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/check_glyphs.js
// 音图渲染逻辑自检：数据一致 + 拆分保真 + 降级安全。
// 用法：node tools/grapheme/split.js && node tools/grapheme/gen_table.js && node tools/grapheme/check_glyphs.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SPLIT = require(path.join(ROOT, 'utils/grapheme'));
const TABLE = require(path.join(ROOT, 'data/grapheme_split'));
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));

const fails = [];
const ok = (name, cond, detail) => {
  console.log((cond ? '✓ ' : '✗ ') + name + (detail ? '  ' + detail : ''));
  if (!cond) fails.push(name);
};

// 1. 每条数据块拼接 = 键本身（唯一硬约束）
const plain = v => v.split('|').map(c => (c.charAt(0) === '^' ? c.slice(1) : c)).join('');
let badJoin = 0;
Object.keys(TABLE).forEach(k => {
  if (plain(TABLE[k]) !== k) {
    badJoin++;
    if (badJoin <= 3) console.log('   !', k, TABLE[k]);
  }
});
ok('数据块拼接 = 原词（' + Object.keys(TABLE).length + ' 条）', badJoin === 0, '不一致 ' + badJoin);

// 2. 数据与 split-table.json 不漂移（防止手改或忘记重生成）
let drift = 0;
rows.filter(r => r.mode === 'grapheme' || r.mode === 'grapheme-exc').forEach(r => {
  const k = r.en.toLowerCase();
  const letters = r.en.replace(/[^A-Za-z]/g, '').length;
  const shouldStore = r.chunks.length !== letters;
  const stored = !!TABLE[k];
  const exc = r.exc || [];
  const want = r.chunks.map((c, i) => (exc[i] ? '^' + c : c)).join('|');
  if (shouldStore !== stored || (stored && TABLE[k] !== want)) {
    drift++;
    if (drift <= 3) console.log('   !', k, 'store=' + stored, TABLE[k], '| table=' + want);
  }
});
ok('与 split-table.json 一致', drift === 0, '漂移 ' + drift);

// 3. 不含非字母词（短语/连字符不许进表）
const badKeys = Object.keys(TABLE).filter(k => !/^[a-z]+$/.test(k));
ok('表内全是纯字母词', badKeys.length === 0, badKeys.join(','));

// 3b. 表里的多字母块必须都是真音图（不能把 shelf / body / one 这种词零件当块）
const KINDS = new Set();
rows.forEach(r => {
  if (r.mode !== 'grapheme' && r.mode !== 'grapheme-exc') return;
  (r.chunks || []).forEach(c => {
    const k = String(c).replace(/\^/g, '').toLowerCase();
    if (k.length > 1) KINDS.add(k);
  });
});
const fakeChunks = [];
Object.keys(TABLE).forEach(k => {
  TABLE[k].split('|').map(c => (c.charAt(0) === '^' ? c.slice(1) : c)).forEach(c => {
    if (c.length > 1 && !KINDS.has(c)) fakeChunks.push(k + ':' + c);
  });
});
ok('多字母块都在音图表里', fakeChunks.length === 0, fakeChunks.slice(0, 5).join(','));

// 3c. 整体认读词不标例外色（读音例外属整词，不归咎某一块）
const wholeWithExc = rows.filter(r => r.mode === 'whole' && TABLE[r.en.toLowerCase()] &&
  TABLE[r.en.toLowerCase()].split('|').some(c => c.charAt(0) === '^')).map(r => r.en);
ok('整体认读词无例外色', wholeWithExc.length === 0, wholeWithExc.join(','));

// 4. glyphUnits：字符数不变、拼接不变
// 分隔点只在「边界两侧至少一边是多字母音图」时出现（全是单字母的相邻块不打点）
let badUnits = 0;
Object.keys(TABLE).forEach(k => {
  const chunks = TABLE[k].split('|').map(c => (c.charAt(0) === '^' ? c.slice(1) : c));
  const units = SPLIT.glyphUnits(k);
  const joined = units.map(u => u.ch).join('');
  const expect = chunks.filter((c, ci) => ci > 0 && (c.length > 1 || chunks[ci - 1].length > 1)).length;
  const actual = units.filter(u => u.chunkStart).length;
  if (joined !== k || actual !== expect) {
    badUnits++;
    if (badUnits <= 3) console.log('   !', k, joined, actual + '≠' + expect);
  }
});
ok('glyphUnits 保真且分隔点位置正确', badUnits === 0, '异常 ' + badUnits);

// 5. chunkStartSet 与 glyphUnits 的块首位置一致
let badSet = 0;
Object.keys(TABLE).forEach(k => {
  const set = SPLIT.chunkStartSet(k);
  const fromUnits = new Set();
  SPLIT.glyphUnits(k).forEach((u, i) => { if (u.chunkStart) fromUnits.add(i); });
  const same = set.size === fromUnits.size && Array.from(set).every(i => fromUnits.has(i));
  if (!same) { badSet++; if (badSet <= 3) console.log('   !', k, Array.from(set), Array.from(fromUnits)); }
});
ok('chunkStartSet 与 glyphUnits 对齐', badSet === 0, '异常 ' + badSet);

// 6. 降级：未登记的词 / 短语 / 含连字符 —— 一律逐字母，且块首为空
['zzznotaword', 'T-shirt', 'two o\'clock', '', 'ok'].forEach(w => {
  const units = SPLIT.glyphUnits(w);
  const joined = units.map(u => u.ch).join('');
  ok('降级安全：' + (w || '(空串)'),
    joined === w && units.every(u => !u.chunkStart),
    joined === w ? '' : '拼接=' + joined);
});

// 6.5 例外块：^ 标记数量 = 1~2，且拼回去仍是原词
let badExc = 0;
Object.keys(TABLE).forEach(k => {
  const excCount = TABLE[k].split('|').filter(c => c.charAt(0) === '^').length;
  if (excCount > 2) { badExc++; if (badExc <= 3) console.log('   !', k, TABLE[k]); }
});
ok('例外块不超过 2 处', badExc === 0, '异常 ' + badExc);
ok('school 的例外块是 ch', TABLE['school'] === 's|^ch|oo|l', TABLE['school']);
ok('nice 的例外块是 ce', TABLE['nice'] === 'n|i|^ce', TABLE['nice']);
ok('people 的例外块是 eo', TABLE['people'] === 'p|^eo|p|l|e', TABLE['people']);


// 7. 抽检几条典型切分
[['bird', 'b|ir|d'], ['thirteen', 'th|ir|t|ee|n'], ['butterfly', 'b|u|tt|er|f|l|y'],
 ['classroom', 'c|l|a|ss|r|oo|m'], ['apple', 'a|pp|l|e']].forEach(pair => {
  ok('抽检 ' + pair[0], TABLE[pair[0]] === pair[1], TABLE[pair[0]]);
});

// 8. 大小写必须原样保留（Monday 不能画成 monday）
['Monday', 'Wednesday', 'Chinese', 'English', 'PE'].forEach(w => {
  const units = SPLIT.glyphUnits(w);
  ok('保留大小写：' + w, units.map(u => u.ch).join('') === w, units.map(u => u.ch).join(''));
});

// 9. chunkedWidth：等宽字体假设下宽度 = 字母数 + 块间隙
const fake = ch => 10;
const units = SPLIT.glyphUnits('bird');
const w = SPLIT.chunkedWidth(units, 5, fake);
ok('chunkedWidth 计入块间距', w === 4 * 10 + 2 * 5, '得到 ' + w);

console.log('');
console.log(fails.length ? 'FAIL ' + fails.length : 'GLYPH_OK');
process.exit(fails.length ? 1 : 0);
