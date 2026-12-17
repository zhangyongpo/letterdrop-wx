// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_block_units.js
// 把 tools/grapheme/split-table.json 里「音图规则可切」的词转成运行时可用的块表：
//   data/block_units.js = { BLOCKS: { about: ["a","b","ou","t"], ... } }
//
// 只收「有意义分块」的词：块数 ≥2 且至少有一个多字母块。
// 纯单字母块的词（let = l|e|t、in = i|n）跟普通拼写逐字母一模一样，
// 收进来只会让「整体认读」和「单词拼写」重复，所以排除。
//
// 例外块（school 的 ch 读 /k/）只保留字母本身，`^` 标记不进运行数据——
// 认读模式不标例外色，孩子看到的就是一块一块的字母组合。
//
// 用法：node tools/gen_block_units.js

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const table = require(path.join(ROOT, 'tools/grapheme/split-table.json'));
const { READY } = require(path.join(ROOT, 'data/phoneme_audio'));
const READY_SET = new Set(READY.map((k) => String(k).toLowerCase()));

// 音素切分（GPC 对齐）结果：块界落在发音界上，是「整体认读」模块要的口径。
// 对不齐的词（friend / clothes / should 这类真不规则词）继续用原来的音图切分，
// 不硬凑——宁可切得粗，也不能切出错音的块。
let align = {};
try {
  align = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/align-table.json'), 'utf8'));
} catch (e) {
  console.log('没找到 align-table.json，先跑 node tools/grapheme/align.js --emit');
}

// 一块能不能出声：单字母 / 辅音双写 / 辅音+哑e 都复用字母音，其余要有音图音
function blockHasAudio(c) {
  const k = String(c).toLowerCase();
  if (k.length === 1) return true;
  if (k.length === 2 && k[0] === k[1] && !/[aeiou]/.test(k[0])) return true;
  if (['ce', 'ge', 'se', 'le'].indexOf(k) < 0 &&
      k.length >= 2 && k.endsWith('e') && /^[^aeiouy]+e$/.test(k)) return true;
  return READY_SET.has(k);
}

// 星期 / 月份：缩写与读音都不规则，认读模式下不拆（整词认）
const NO_SPLIT = new Set(['monday', 'tuesday', 'friday', 'saturday', 'january', 'february', 'august']);

const out = {};
const silentMap = {};
let kept = 0;
let skipped = 0;
let fromAlign = 0;

table.forEach((w) => {
  if (w.mode !== 'grapheme' && w.mode !== 'grapheme-exc') return;
  const en = String(w.en || '').toLowerCase();
  if (NO_SPLIT.has(en)) { skipped += 1; return; }
  let chunks = (w.chunks || []).map((c) => String(c).replace(/\^/g, ''));
  let silent = [];

  const a = align[en];
  if (a && a.ok && a.chunks &&
      a.chunks.join('') === en &&
      a.chunks.every((c, i) => (a.silent || []).indexOf(i) >= 0 || blockHasAudio(c))) {
    chunks = a.chunks.slice();
    silent = (a.silent || []).slice();
    fromAlign += 1;
  }

  if (!en || !chunks.length) return;
  const meaningful = chunks.length >= 2 && chunks.some((c) => c.length >= 2);
  if (!meaningful) { skipped += 1; return; }
  if (chunks.join('') !== en) {
    console.log('跳过（块拼回不等于原词）：' + en + ' = ' + chunks.join('|'));
    skipped += 1;
    return;
  }
  if (!out[en]) {
    out[en] = chunks;
    if (silent.length) silentMap[en] = silent;
    kept += 1;
  }
});

const lines = Object.keys(out).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(out[k]) + ',');
const silentLines = Object.keys(silentMap).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(silentMap[k]) + ',');
const body = `// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/block_units.js
// ⚠️ 自动生成，请勿手改：node tools/gen_block_units.js
// 「能分块」的词 → 读音块（${kept} 条，其中 ${fromAlign} 条按音素切分）。
// 用途：整体认读模式的词池底盘——这些词按读音块一块一块拼，和逐字母拼写区分开。
// 块界口径：优先用 tools/grapheme/align.js 的音素对齐结果（块界 = 发音界），
// 对不齐的词退回原来的音图切分，保证每块都能出声。
// SILENT：该词里「不发声」的块下标（should 的 l、guide 的 u、straight 的 gh…），
// 这些块在候选区单独隔离显示，点选不出声。

module.exports = {
  BLOCKS: {
${lines.join('\n')}
  },
  SILENT: {
${silentLines.join('\n')}
  }
};
`;

fs.writeFileSync(path.join(ROOT, 'data/block_units.js'), body, 'utf8');
console.log('已写入 data/block_units.js：' + kept + ' 条（排除纯单字母块 ' + skipped + ' 条）');
