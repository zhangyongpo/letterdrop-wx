// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_sight.js
// 认读体表自检：95 条整词全覆盖、切成认读体后拼回去必须等于原词、边界下标正确。
// 运行：node tools/check_sight.js

const path = require('path');
const assert = require('assert');

const sight = require(path.join(__dirname, '..', 'utils', 'sight.js'));
const { WHOLE } = require(path.join(__dirname, '..', 'data', 'whole_words.js'));

const whole = (Array.isArray(WHOLE) ? WHOLE : Object.keys(WHOLE)).map((w) => String(w).toLowerCase());

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('95 条整词全部有认读体切分（不多不少）', () => {
  const extra = sight.WORDS.filter((w) => whole.indexOf(w) < 0);
  const lost = whole.filter((w) => !sight.has(w));
  assert.strictEqual(extra.length, 0, '表里多了不存在的词: ' + extra.join(','));
  assert.strictEqual(lost.length, 0, '这些整词还没有切分: ' + lost.join(','));
  assert.strictEqual(sight.WORDS.length, whole.length, '数量不一致');
});

test('认读体拼回去等于原词', () => {
  const bad = sight.WORDS.filter((w) => sight.unitsOf(w).map((x) => x.t).join('') !== w);
  assert.strictEqual(bad.length, 0, '拼不回原词: ' + bad.join(','));
});

test('每条认读体都是小写字母、不为空', () => {
  const bad = sight.index().filter((x) => !/^[a-z]+$/.test(x.u));
  assert.strictEqual(bad.length, 0, '异常认读体: ' + bad.map((x) => x.u).join(','));
});

test('块边界下标与实际字母索引一致', () => {
  const steps = { one: ['two'], two: ['another', 'brother', 'mother'], three: ['chocolate', 'cinema', 'scientist'] };
  assert.deepStrictEqual(Array.from(sight.unitStartSet('two')), [1]);
  assert.deepStrictEqual(Array.from(sight.unitStartSet('another')), [1, 3]);
  assert.deepStrictEqual(Array.from(sight.unitStartSet('chocolate')), [3, 5, 7]);
  assert.strictEqual(sight.unitStartSet('bird'), null, '可拼词应返回 null');
  assert.ok(steps);
});

test('每个词 1–4 个认读体（不超过 4 段，孩子才跟得上）', () => {
  const bad = sight.WORDS.filter((w) => {
    const n = sight.unitsOf(w).length;
    return n < 1 || n > 4;
  });
  assert.strictEqual(bad.length, 0, '段数越界: ' + bad.join(','));
});

test('认读体表规模（去重后条数）', () => {
  const idx = sight.index();
  assert.ok(idx.length > 100, '去重后只有 ' + idx.length + ' 条，偏少');
  console.log('    认读体 ' + idx.length + ' 条 / 覆盖 ' + sight.WORDS.length + ' 词');
});

test('plan 给的是 sight 类型、暂无音源', () => {
  const p = sight.plan('no');
  assert.strictEqual(p.length, 2);
  p.forEach((x) => {
    assert.strictEqual(x.kind, 'sight');
    assert.strictEqual(x.src, null);
  });
  assert.strictEqual(sight.plan('bird'), null, '可拼词不该走认读体');
});

test('人工表 SILENT：here / hour / how / sure 的末块是哑块', () => {
  ['here', 'hour', 'how', 'sure'].forEach((w) => {
    assert.deepStrictEqual(Array.from(sight.silentSetOf(w)), [1], w + ' 的哑块下标不对');
  });
  assert.deepStrictEqual(Array.from(sight.silentSetOf('should')), [2], 'block_units 的哑块要照旧读得到');
  assert.deepStrictEqual(Array.from(sight.silentSetOf('school')), [], '正常词不该有哑块');
});

test('three 字母单音节词整读（one）', () => {
  assert.deepStrictEqual(sight.chunksOf('one'), ['one'], 'one 应整读一块');
  assert.strictEqual(sight.hasChunks('one'), false, 'one 不该进认读池');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'SIGHT_OK');
process.exit(failed ? 1 : 0);



