// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_block_silent.js
// 「哑音单独隔离」的自检（data/block_units.js 的 SILENT 表）：
//   1) 每条 SILENT 的词必须真的在 BLOCKS 里，且块拼回去等于原词
//   2) 哑块下标合法（不越界、不重复），哑块只能是单字母或 gh / mb 这类固定哑组合
//   3) 哑块不会出现在词尾哑 e 的位置（那种是并进前一块的，cake 的 ke 不算哑块）
//   4) 关键样本对齐教学口径：should=c|ou|l|d(l 哑)、guide=g|ui|de(u 哑)、
//      straight=s|tr|ai|gh|t(gh 哑；str 只把 s 单独拿出来，tr 成块)、cake 没有哑块
//   5) 星期 / 月份不参与分块（monday 等不在 BLOCKS 里）
// 运行：node tools/check_block_silent.js

const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const { BLOCKS, SILENT } = require(path.join(ROOT, 'data', 'block_units'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

const SILENT_OK = new Set(['l', 'u', 'h', 'w', 't', 'b', 'k', 'n', 'd', 'g', 's', 'a', 'o', 'i', 'e', 'gh', 'mb']);

test('SILENT 的词都在 BLOCKS 里，块拼回等于原词', () => {
  Object.keys(SILENT).forEach((w) => {
    const chunks = BLOCKS[w];
    assert.ok(Array.isArray(chunks), w + ' 有哑块却没进 BLOCKS');
    assert.strictEqual(chunks.join(''), w, w + ' 块拼回不等于原词：' + chunks.join('|'));
  });
});

test('哑块下标合法，且只落在真正的哑字母上', () => {
  Object.keys(SILENT).forEach((w) => {
    const chunks = BLOCKS[w];
    const idx = SILENT[w];
    assert.ok(Array.isArray(idx) && idx.length, w + ' 的 SILENT 为空');
    const seen = new Set();
    idx.forEach((i) => {
      assert.ok(i >= 0 && i < chunks.length, w + ' 哑块下标越界：' + i);
      assert.ok(!seen.has(i), w + ' 哑块下标重复：' + i);
      seen.add(i);
      const c = chunks[i];
      assert.ok(SILENT_OK.has(c), w + ' 的第 ' + i + ' 块「' + c + '」不是哑字母');
    });
  });
});

test('词尾哑 e 不当哑块（应该并进前一块）', () => {
  Object.keys(SILENT).forEach((w) => {
    const chunks = BLOCKS[w];
    SILENT[w].forEach((i) => {
      const c = chunks[i];
      assert.ok(!(c.length === 2 && c.endsWith('e')), w + ' 把词尾哑 e 的块「' + c + '」标成了哑块');
    });
  });
});

test('关键样本口径', () => {
  const S = (w) => (BLOCKS[w] || []).join('·');
  assert.strictEqual(S('should'), 'sh·ou·l·d');
  assert.deepStrictEqual(SILENT.should, [2]);
  assert.strictEqual(S('could'), 'c·ou·l·d');
  assert.strictEqual(S('guide'), 'g·ui·de');
  // guide = g|ui|de：u 与 i 同块，不单独成哑块（人工定稿值 122）
  assert.deepStrictEqual(SILENT.guide || [], []);
  assert.strictEqual(S('straight'), 's·tr·ai·gh·t');
  assert.deepStrictEqual(SILENT.straight, [3]);
  assert.strictEqual(BLOCKS.straight[SILENT.straight[0]], 'gh', 'straight 的哑块必须落在 gh 上');
  // 词尾「元音 + ng」整体成块（-ing / -ong / -ang 同一口径）
  assert.strictEqual(S('strong'), 's·tr·ong');
  assert.strictEqual(S('long'), 'l·ong');
  assert.strictEqual(S('hang'), 'h·ang');
  assert.strictEqual(S('sing'), 's·ing');
  // /ŋg/ 不是词尾韵，n|g 照旧分开
  assert.strictEqual(S('english'), 'en·g·li·sh'); // 2026-12-24 审核确认 english=2122
  assert.strictEqual(BLOCKS.wednesday.join(''), 'wednesday'); // 星期类只保证块能拼回
  assert.strictEqual(BLOCKS.cake.join('·'), 'ca·ke');
  assert.ok(!SILENT.cake, 'cake 不该有哑块（e 已并进 ke）');
});

test('星期 / 月份不拆', () => {
  ['monday', 'tuesday', 'friday', 'saturday', 'january', 'february', 'august'].forEach((w) => {
    assert.ok(!BLOCKS[w], w + ' 不该进分块池');
    assert.ok(!SILENT[w], w + ' 不该有哑块');
  });
});

test('A 组（英式拼写）已补音标，对齐成功', () => {
  const align = require(path.join(ROOT, 'tools', 'grapheme', 'align-table.json'));
  ['colour', 'colourful', 'yoghurt', 'maths', 'schoolbag', 'mooncake', 'zookeeper', 'dogsled', 'snorkelling']
    .forEach((w) => {
      assert.ok(align[w] && align[w].ok, w + ' 应靠手工音标对齐成功');
      assert.strictEqual(align[w].chunks.join(''), w, w + ' 块拼回不等于原词');
    });
  // dogsled = d|o|g|s|l|e|d 全是单字母块，按既有规则不进认读池（跟逐字母拼写没区别）
  assert.ok(BLOCKS.colour && BLOCKS.maths && BLOCKS.yoghurt, 'A 组至少这几条应进池');
});

if (failed) { console.log('BLOCK_SILENT_FAIL ' + failed); process.exit(1); }
console.log('BLOCK_SILENT_OK  ' + Object.keys(SILENT).length + ' 条哑块词');


