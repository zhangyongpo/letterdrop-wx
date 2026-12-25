// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_split_rules.js
// 切分规则自检（data/split_rules.js + data/block_units.js 派生）：
//   1) 每条规则的每位数字都 ≥1，且各位之和 = 单词字母数
//   2) 规则至少两块（一块的词不进认读池）
//   3) 按规则切出来的块拼回去 = 原词（大小写不敏感）
//   4) SILENT 的下标都在块范围内
//   5) 抽样口径：together 224 / lesson 232? / father 224? / skateboarding 规则与块一致
// 运行：node tools/check_split_rules.js

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { RULES, SILENT } = require(path.join(ROOT, 'data/split_rules.js'));
const units = require(path.join(ROOT, 'data/block_units.js'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + e.message); }
}

test('规则格式：每位 ≥1，各位和 = 字母数', () => {
  Object.keys(RULES).forEach((w) => {
    const rule = String(RULES[w]);
    if (w.indexOf('-') >= 0) {
      // 连字符词：每段各自校验（t-shirt → 1-221）
      const ws = w.split('-');
      const rs = rule.split('-');
      assert.strictEqual(rs.length, ws.length, w + ' 分段数与连字符不符：' + rule);
      rs.forEach((r, i) => {
        assert.ok(/^[1-9][0-9]*$/.test(r), '规则应为纯数字：' + w + ' → ' + rule);
        const sum = r.split('').reduce((a, c) => a + Number(c), 0);
        assert.strictEqual(sum, ws[i].length, w + ' 第' + (i + 1) + '段规则和 ' + sum + ' ≠ 字母数 ' + ws[i].length);
      });
      return;
    }
    assert.ok(/^[1-9][0-9]*$/.test(rule), '规则应为纯数字：' + w + ' → ' + rule);
    const letters = w.replace(/[^A-Za-z]/g, '').length;
    const sum = rule.split('').reduce((a, c) => a + Number(c), 0);
    assert.strictEqual(sum, letters, w + ' 规则和 ' + sum + ' ≠ 字母数 ' + letters);
  });
});

test('规则至少两块', () => {
  Object.keys(RULES).forEach((w) => {
    const digits = String(RULES[w]).replace(/-/g, '');
    assert.ok(digits.length >= 2, w + ' 只有一块，不该进规则表');
  });
});

test('按规则切出块拼回原词', () => {
  Object.keys(RULES).forEach((w) => {
    const b = units.sliceByRule(w, RULES[w]);
    assert.ok(b, '切不出来：' + w + ' → ' + RULES[w]);
    assert.strictEqual(b.join('').toLowerCase(), w.replace(/[^A-Za-z-]/g, '').toLowerCase(), '拼回不等于原词：' + w);
    assert.deepStrictEqual(units.BLOCKS[w], b, '派生块与规则不一致：' + w);
  });
});

test('SILENT 下标在块范围内', () => {
  Object.keys(SILENT).forEach((w) => {
    const n = (units.BLOCKS[w] || []).length || String(RULES[w] || '').length;
    assert.ok(n > 0, 'SILENT 的词没有规则：' + w);
    SILENT[w].forEach((i) => assert.ok(i >= 0 && i < n, w + ' 的哑块下标 ' + i + ' 越界（共 ' + n + ' 块）'));
  });
});

test('抽样口径', () => {
  const cases = {
    together: '224',
    lesson: '33',
    purple: '33',
    father: '24',
    skateboarding: '553',
    music: '221',
    musical: '223',
    english: '2122',
    here: '13',
    worry: '32',
    robot: '221',
    bird: '121',
    desk: '211',
    playground: null
  };
  Object.keys(cases).forEach((w) => {
    if (cases[w] === null) return;
    assert.strictEqual(RULES[w], cases[w], w + ' 规则应为 ' + cases[w] + '，实际 ' + RULES[w]);
  });
  assert.strictEqual(units.BLOCKS.together.join('|'), 'to|ge|ther');
});

test('干扰规则：相邻合并 / 一位拆两位，且都能切', () => {
  const near = units.nearRules('together');
  assert.ok(near.length > 0, 'together 应能生成干扰规则');
  near.forEach((r) => {
    const b = units.sliceByRule('together', r);
    assert.ok(b && b.join('') === 'together', '干扰规则切不出来：' + r);
  });
});

if (failed) {
  console.log('\nSPLIT_RULES_FAIL ' + failed);
  process.exit(1);
}
console.log('\nSPLIT_RULES_OK ' + Object.keys(RULES).length + ' 条规则');





