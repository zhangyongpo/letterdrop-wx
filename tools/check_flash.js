// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_flash.js
// 认读闪卡自检（纯 Node）：记录排序、认得/不熟计数、以及闪卡词池的规模。
// 运行：node tools/check_flash.js

const path = require('path');
const assert = require('assert');

// ---- 用一个内存 Storage 桩加载 adapter（utils/flash.js 只依赖 adapter 的存取）
const store = {};
global.wx = {
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; }
};

const flash = require(path.join(__dirname, '..', 'utils/flash'));
const SPLIT = require(path.join(__dirname, '..', 'data/grapheme_split'));
const { WHOLE } = require(path.join(__dirname, '..', 'data/whole_words'));
const rows = require(path.join(__dirname, 'grapheme/split-table.json'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('初始状态：没有记录', () => {
  const s = flash.stat('school', 'g3');
  assert.strictEqual(s.ok, 0);
  assert.strictEqual(s.ng, 0);
});

test('bump 记 ok / ng 并落盘', () => {
  flash.bump('school', 'g3', false);
  flash.bump('school', 'g3', true);
  flash.bump('school', 'g3', true);
  const s = flash.stat('school', 'g3');
  assert.strictEqual(s.ok, 2);
  assert.strictEqual(s.ng, 1);
  assert.ok(store['letter_flash_v1'], '没有写入 storage');
});

test('不同年级互不影响', () => {
  assert.strictEqual(flash.stat('school', 'g4').ng, 0);
});

test('排序：最不熟的排最前', () => {
  flash.reset();
  flash.bump('a', 'g3', true);
  flash.bump('b', 'g3', false);
  flash.bump('b', 'g3', false);
  const list = [{ en: 'a' }, { en: 'b' }, { en: 'c' }];
  const ordered = flash.orderWords(list, 'g3').map((w) => w.en);
  assert.strictEqual(ordered[0], 'b', '最不熟的 b 应该排第一: ' + ordered.join(','));
  assert.strictEqual(ordered[2], 'a', '认得的 a 应该排最后: ' + ordered.join(','));
});

test('countRough 只数「不熟多于认得」的词', () => {
  flash.reset();
  flash.bump('a', 'g3', true);
  flash.bump('b', 'g3', false);
  const list = [{ en: 'a' }, { en: 'b' }, { en: 'c' }];
  assert.strictEqual(flash.countRough(list, 'g3'), 1);
});

test('词池规模：97 整体 + 38 带例外 = 135', () => {
  const exc = Object.keys(SPLIT).filter((k) => SPLIT[k].split('|').some((c) => c.charAt(0) === '^'));
  assert.strictEqual(WHOLE.length, 97, '整体认读词数变了：' + WHOLE.length);
  assert.strictEqual(exc.length, 38, '带例外块的词数变了：' + exc.length);
  assert.strictEqual(WHOLE.length + exc.length, 135);
});

test('词池里的词都能被 glyphUnits 正确渲染（不丢字母）', () => {
  const SPLIT_MOD = require(path.join(__dirname, '..', 'utils/grapheme'));
  WHOLE.concat(Object.keys(SPLIT)).forEach((w) => {
    const units = SPLIT_MOD.glyphUnits(w);
    assert.strictEqual(units.map((u) => u.ch).join(''), w, '渲染丢字母: ' + w);
  });
});

test('split-table 与 WHOLE 表一致（防止手改漂移）', () => {
  const fromTable = rows.filter((r) => r.mode === 'whole').map((r) => r.en.toLowerCase()).sort();
  assert.deepStrictEqual(WHOLE.slice().sort(), fromTable, 'whole_words.js 与 split-table.json 不一致');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'FLASH_OK');
process.exit(failed ? 1 : 0);
