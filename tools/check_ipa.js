// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_ipa.js
// 查词典音标自检（data/ipa.js 由 tools/gen_ipa.js 生成）：
//   1) 词表里每个词都有音标，没有多余键
//   2) 一律 /.../ 包起来，不出现空串、双空格
//   3) 单音节词不标重音；多音节词必须有 ˈ
//   4) 短语必须带 ˈ，且 of 用弱读 /əv/（不能是 /ʌv/）
//   5) 常见词抽检：a lot / good job / police station 这类短语的重音落在实词上
// 运行：node tools/check_ipa.js

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const IPA = require(path.join(ROOT, 'data/ipa.js'));
const { BOOKS, GRADES_JOININ, GRADES_PEP } = require(path.join(ROOT, 'data/book_index.js'));

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + e.message); }
}

// 词表去重（小写）
const words = new Set();
GRADES_JOININ.concat(GRADES_PEP).forEach((g) => {
  const b = BOOKS[g.id];
  ((b && b.chapters) || []).forEach((ch) => (ch.words || []).forEach((w) => {
    const t = String(w.en || '').trim();
    if (t) words.add(t.toLowerCase());
  }));
});

function nuclei(s) {
  const str = String(s).replace(/[ˈˌ]/g, '').replace(/aʊə|əʊə|aɪə|ɔɪə/g, 'V');
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    if (!/[ɑæʌɔɒeiouɜəɪʊ]/.test(str[i])) continue;
    n += 1;
    if (/^(eɪ|aɪ|ɔɪ|əʊ|aʊ|ɪə|eə|ʊə)$/.test(str[i] + (str[i + 1] || ''))) i += 1;
  }
  return n;
}

test('词表里每个词都有音标', () => {
  const miss = [];
  words.forEach((w) => { if (!IPA[w]) miss.push(w); });
  assert.deepStrictEqual(miss, [], '缺音标：' + miss.slice(0, 10).join(' / '));
});

test('没有多余键', () => {
  const extra = Object.keys(IPA).filter((k) => !words.has(k));
  assert.deepStrictEqual(extra, [], '多余键：' + extra.slice(0, 10).join(' / '));
});

test('格式统一 /.../，无空串与双空格', () => {
  Object.keys(IPA).forEach((k) => {
    const v = IPA[k];
    assert.ok(/^\/.+\/$/.test(v), '格式不对：' + k + ' → ' + v);
    assert.ok(v.indexOf('  ') < 0, '有双空格：' + k);
    assert.ok(v.indexOf('/ /') < 0, '空音标：' + k);
  });
});

test('单音节不标重音，多音节必须标', () => {
  Object.keys(IPA).forEach((k) => {
    const v = IPA[k].slice(1, -1);
    if (/\s/.test(v)) return;   // 短语单独测
    const n = nuclei(v);
    if (n <= 1) assert.ok(v.indexOf('ˈ') < 0, '单音节不该标重音：' + k + ' → ' + IPA[k]);
    else assert.ok(v.indexOf('ˈ') >= 0, '多音节缺重音：' + k + ' → ' + IPA[k]);
  });
});

test('短语必须带主重音，of 走弱读', () => {
  Object.keys(IPA).filter((k) => /\s/.test(k)).forEach((k) => {
    const v = IPA[k];
    assert.ok(v.indexOf('ˈ') >= 0, '短语缺重音：' + k + ' → ' + v);
    assert.ok(v.indexOf('ʌv') < 0, 'of 应弱读为 əv：' + k + ' → ' + v);
  });
});

test('常见词与短语抽检', () => {
  const cases = {
    'a lot': '/ə ˈlɒt/',
    'a lot of': '/ə ˈlɒt əv/',
    'good job': '/ɡʊd ˈdʒɒb/',
    'police station': '/pəˈliːs ˈsteɪʃən/',
    'ice cream': '/aɪs ˈkriːm/',
    'wake up': '/weɪk ˈʌp/',
    'father': '/ˈfɑːðə/',
    'together': '/təˈɡeðə/',
    'colour': '/ˈkʌlə/',
    'class': '/klɑːs/',
    'on': '/ɒn/',
    'cake': '/keɪk/'
  };
  Object.keys(cases).forEach((k) => {
    assert.strictEqual(IPA[k], cases[k], k + ' 期望 ' + cases[k] + '，实际 ' + IPA[k]);
  });
});

if (failed) {
  console.log('\nIPA_FAIL ' + failed);
  process.exit(1);
}
console.log('\nIPA_OK ' + Object.keys(IPA).length + ' 条');

