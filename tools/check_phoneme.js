// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_phoneme.js
// 「分块读」自检（纯 Node）：清单与磁盘是否一致、单字母/双写能否复用字母音、覆盖率多少。
// 运行：node tools/audio/gen_phoneme_list.js && node tools/check_phoneme.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const phoneme = require(path.join(ROOT, 'utils/phoneme'));
const { NEEDED } = require(path.join(ROOT, 'data/phoneme_list'));
const { READY } = require(path.join(ROOT, 'data/phoneme_audio'));
const SPLIT = require(path.join(ROOT, 'data/grapheme_split'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('清单无重复、无单字母、无双写', () => {
  const set = new Set(NEEDED);
  assert.strictEqual(set.size, NEEDED.length, 'NEEDED 有重复项');
  NEEDED.forEach((k) => {
    assert.ok(k.length >= 2, '出现单字母: ' + k);
    // 只有「辅音双写」能复用字母音；元音双写（ee / oo）读的不是字母名，必须自己录
    assert.ok(!(k.length === 2 && k[0] === k[1] && !/[aeiou]/.test(k[0])), '出现辅音双写: ' + k);
    assert.ok(/^[a-z]+$/.test(k), '含非字母: ' + k);
  });
});

test('已就位清单是 NEEDED 的子集', () => {
  const set = new Set(NEEDED);
  READY.forEach((k) => assert.ok(set.has(k), 'READY 里有清单外的块: ' + k));
});

test('已就位清单与磁盘一致', () => {
  const dir = path.join(ROOT, 'assets/audio/phonemes');
  let disk = [];
  try {
    disk = fs.readdirSync(dir).filter((f) => /\.mp3$/i.test(f)).map((f) => f.replace(/\.mp3$/i, '').toLowerCase());
  } catch (e) { disk = []; }
  const inList = disk.filter((k) => NEEDED.indexOf(k) >= 0).sort();
  assert.deepStrictEqual(READY.slice().sort(), inList, 'data/phoneme_audio.js 与磁盘不一致，请重跑 gen_phoneme_list.js');
});

test('单字母与双写直接复用字母音', () => {
  assert.ok(phoneme.has('b'), '单字母应可用');
  assert.ok(phoneme.has('ll'), '双写应可用');
  assert.ok(!phoneme.has('ir') || READY.indexOf('ir') >= 0, 'ir 的可用性只取决于有没有录音');
});

test('切分表的块都在清单里（多字母块）', () => {
  // 复用字母音的块不进清单：辅音双写（ll / ss）与「辅音 + 哑 e」（cake 的 ke、safe 的 fe）。
  // 但 ce / ge / se / le 例外——c/g 在 e 前变音、-le 是成音节，必须有自己的音。
  const SOFT = ['ce', 'ge', 'se', 'le'];
  const reuse = (c) => {
    if (c.length === 2 && c[0] === c[1] && !/[aeiou]/.test(c[0])) return true;
    if (SOFT.indexOf(c) < 0 && c.length >= 2 && c.endsWith('e') && /^[^aeiouy]+e$/.test(c)) return true;
    return false;
  };
  const miss = [];
  Object.keys(SPLIT).forEach((w) => {
    phoneme.chunksOf(w).forEach((c) => {
      if (c.length >= 2 && !reuse(c) && NEEDED.indexOf(c) < 0) miss.push(c);
    });
  });
  assert.strictEqual(miss.filter((v, i) => miss.indexOf(v) === i).length, 0, '清单漏了: ' + miss.slice(0, 5).join(','));
});

test('play 计划路径形态正确', () => {
  const plan = phoneme.plan('bird');
  assert.deepStrictEqual(plan.map((p) => p.c), ['b', 'ir', 'd']);
  assert.strictEqual(plan[0].src, '/assets/audio/B.mp3');
  assert.strictEqual(plan[1].src, '/assets/audio/phonemes/ir.mp3');
});

test('例外块不出声（不按通用音教错）', () => {
  const plan = phoneme.plan('school');           // s · ch · oo · l，ch 读 /k/
  assert.deepStrictEqual(plan.map((p) => p.c), ['s', 'ch', 'oo', 'l']);
  const ch = plan.filter((p) => p.c === 'ch')[0];
  assert.strictEqual(ch.kind, 'exc', 'ch 应为例外块');
  assert.strictEqual(ch.src, null, '例外块不应有音频');
  // 例外块不算缺音，不会触发「缺音」提示
  assert.deepStrictEqual(phoneme.missing('school'), []);
  // 正常块照旧出声
  const p2 = phoneme.plan('bird');
  assert.strictEqual(p2[1].kind, 'phoneme');
  assert.strictEqual(p2[1].src, '/assets/audio/phonemes/ir.mp3');
});

test('覆盖率：能完整连读的词有多少', () => {
  const words = Object.keys(SPLIT);
  const ok = words.filter((w) => phoneme.canChain(w));
  const total = words.length;
  const pct = (ok.length / total * 100).toFixed(1);
  console.log('   分块读覆盖：' + ok.length + ' / ' + total + '（' + pct + '%），待录音图音 ' +
    (NEEDED.length - READY.length) + ' / ' + NEEDED.length);
  // 覆盖率不设硬门槛（取决于录音进度），但不能是负数/超界
  assert.ok(ok.length <= total);
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'PHONEME_OK');
process.exit(failed ? 1 : 0);
