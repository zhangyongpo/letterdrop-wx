// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/gen_table.js
// 把 split-table.json 压成游戏运行时可用的 data/grapheme_split.js。
// 只收录「切分与逐字母不同」的词：其余词直接按字母渲染，不必存。
// 值用 '|' 分隔的块串，例如 butterfly -> "b|u|tt|er|f|l|y"；
// 块前的 ^ 表示「这是不守规则的那一块」（school -> "s|^ch|oo|l"）。
//
// 用法：node tools/grapheme/split.js && node tools/grapheme/gen_table.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));

const map = {};
let n = 0;
let nWhole = 0;

// 音图块白名单：从可切分词里收集到的多字母块（ch/oo/igh/tion…）。
// 整体认读词走复合词逻辑时会切出 shelf / body / one 这种「词零件」，
// 它们不是读音块（也没有音图音），整条跳过，宁可逐字母渲染。
const GRAPHEME_KINDS = new Set();
rows.forEach(r => {
  if (r.mode !== 'grapheme' && r.mode !== 'grapheme-exc') return;
  (r.chunks || []).forEach(c => {
    const k = String(c).replace(/\^/g, '').toLowerCase();
    if (k.length > 1) GRAPHEME_KINDS.add(k);
  });
});
let nExc = 0;
rows.forEach(r => {
  // 只有「可拼读」的词进表：短语/缩写没有读音块，
  // 整体认读词也不进（它们在全站不做块隔离，只在认读模式的输入栏按认读体隔离）
  if (r.mode !== 'grapheme' && r.mode !== 'grapheme-exc') return;

  const letters = r.en.replace(/[^A-Za-z]/g, '').length;
  if (r.chunks.length === letters) return;           // 切了等于没切，不存
  const exc = r.exc || [];
  const val = r.chunks.map((c, i) => (exc[i] ? '^' + c : c)).join('|');
  map[r.en.toLowerCase()] = val;
  n += 1;
  if (r.mode === 'grapheme-exc') nExc += 1;
});

// 稳定排序，避免每次生成 diff 抖动
const keys = Object.keys(map).sort();
const lines = keys.map(k => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(map[k]));

const out = [
  '// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0',
  '// data/grapheme_split.js',
  '// ⚠️ 自动生成，请勿手改：node tools/grapheme/gen_table.js',
  '//',
  '// 音图切分表：只收录「切分与逐字母不同」的词条（' + n + ' 条，其中 ' + nExc + ' 条带例外块），',
  '// 整体认读词也在内：它们能按拼写边界切，只是块音不守规则，所以不标例外色。',
  '// 查不到的词按字母逐个渲染即可。值用 | 分隔块，块拼接后必须与原词完全一致。',
  '// 用途：查词页 / 拼写页按读音块渲染（b·ir·d），帮助孩子看出词的结构。',
  '',
  'module.exports = {',
  lines.join(',\n'),
  '};',
  ''
].join('\n');

fs.writeFileSync(path.join(ROOT, 'data/grapheme_split.js'), out, 'utf8');

// 整体认读词表：规则彻底失效、只能整词记的词（闪卡页用）
const whole = rows.filter(r => r.mode === 'whole').map(r => r.en.toLowerCase()).sort();
const wholeOut = [
  '// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0',
  '// data/whole_words.js',
  '// ⚠️ 自动生成，请勿手改：node tools/grapheme/gen_table.js',
  '//',
  '// 整体认读词表（' + whole.length + ' 条）：音图规则彻底失效，只能整词记忆。',
  '// 另有 ' + nExc + ' 条「能切但有一处例外」的词在 grapheme_split.js 里用 ^ 标记，闪卡页一并收录。',
  '',
  'module.exports = {',
  '  WHOLE: [' + whole.map(k => JSON.stringify(k)).join(', ') + ']',
  '};',
  ''
].join('\n');
fs.writeFileSync(path.join(ROOT, 'data/whole_words.js'), wholeOut, 'utf8');
console.log('已写入 data/whole_words.js：' + whole.length + ' 条');
console.log('已写入 data/grapheme_split.js：' + n + ' 条（带例外 ' + nExc + '，其中整体认读 ' + nWhole + ' 条按结构切分），' +
  (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1) + ' KB');
