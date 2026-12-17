// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/check_split.js
// 切分表自检：保证「块拼起来 = 原词」「没有空块」「每个例外都有理由」。
// 用法：node tools/grapheme/split.js && node tools/grapheme/check_split.js

const fs = require('fs');
const path = require('path');

const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));
const fails = [];
const ok = (name, cond, detail) => {
  console.log((cond ? '✓ ' : '✗ ') + name + (detail ? '  ' + detail : ''));
  if (!cond) fails.push(name);
};

// 1. 块拼接必须与原词字母完全一致（唯一硬约束）
let badJoin = 0;
rows.forEach(r => {
  if (r.mode !== 'grapheme') return;
  const joined = r.chunks.join('').replace(/-/g, '');
  const src = r.en.toLowerCase().replace(/[^a-z]/g, '');
  if (joined !== src) { badJoin++; if (badJoin <= 3) console.log('   !', r.en, r.chunks.join('·')); }
});
ok('块拼接 = 原词（' + (rows.filter(r => r.mode === 'grapheme').length) + ' 条）', badJoin === 0, '不一致 ' + badJoin);

// 2. 没有空块 / 没有超长块（>5 只可能是复合词尾）
const badChunk = rows.filter(r => r.mode === 'grapheme' && (r.chunks || []).some(g => !g || g.length > 5));
ok('无空块、无超长块', badChunk.length === 0, badChunk.slice(0, 3).map(r => r.en).join(','));

// 3. 每个「整体认读」都要有理由
const noReason = rows.filter(r => r.mode === 'whole' && !r.reason);
ok('整体认读均有理由', noReason.length === 0, noReason.map(r => r.en).join(','));

// 4. 词条不重复
const seen = new Set();
let dup = 0;
rows.forEach(r => { const k = r.en.toLowerCase(); if (seen.has(k)) dup++; seen.add(k); });
ok('词条无重复', dup === 0, '重复 ' + dup);

// 5. 短语不能进 grapheme 模式（拼读练习不支持空格/连字符）
const phraseInGraph = rows.filter(r => r.mode === 'grapheme' && !/^[a-z]+$/.test(r.en.toLowerCase()));
ok('短语未进切分模式', phraseInGraph.length === 0, phraseInGraph.map(r => r.en).join(','));

// 6. 分类齐全：每条都必须是五种模式之一（grapheme-exc = 能切但有一处不守规则）
const valid = new Set(['grapheme', 'grapheme-exc', 'whole', 'phrase', 'abbr']);
const badMode = rows.filter(r => !valid.has(r.mode));
ok('模式取值合法', badMode.length === 0, badMode.slice(0, 3).map(r => r.en + ':' + r.mode).join(','));

console.log('');
console.log(fails.length ? 'FAIL ' + fails.length : 'SPLIT_OK  (' + rows.length + ' 条)');
process.exit(fails.length ? 1 : 0);
