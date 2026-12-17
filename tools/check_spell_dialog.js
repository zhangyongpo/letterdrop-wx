// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_spell_dialog.js
// 「答对了」弹框自检（纯 Node）：回到原来的单格样式——
//   一个四线三格放正确单词（可拼词在本词里的音图块打淡点）+ 中文释义 + 两个按钮。
//   孩子拼错的过程不在这里回放，也不分认读体（认读体只在拼写页候选区出现）。
// 运行：node tools/check_spell_dialog.js

const path = require('path');
const assert = require('assert');

const store = {};

// 记录每一次 fillText：文本 + 当时的颜色 + 字号 + 位置
let painted = [];
let color = '';
let font = '';

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: (t, x, y) => { painted.push({ t: String(t), color: color, font: font, x: x, y: y }); },
    fillRect: () => {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) {
      if (prop === 'fillStyle') color = val;
      if (prop === 'font') font = val;
      obj[prop] = val;
      return true;
    }
  });
}

const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: () => 1,
  toTempFilePathSync: () => ''
};

global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({
    windowWidth: 375, windowHeight: 812, pixelRatio: 2,
    safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 }
  }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({
    src: '', obeyMuteSwitch: true,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
  }),
  setInnerAudioOption: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game && game.__debug;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

// 拼写页：word=答案，typed=孩子拼出来的（现在只用来模拟场景，弹框不看它）
function paintSpell(word, typed) {
  dbg.setSpell(word, typed);
  painted = []; color = ''; font = '';
  dbg.spellDialog();
  return painted.slice();
}

// 连对啦等入口：只给 word
function paintOther(word) {
  painted = []; color = ''; font = '';
  dbg.spellDialog({ title: '连对啦！', word: word, meaning: '释义', nextLabel: '继续' });
  return painted.slice();
}

// 字母：用书写字体 SPELL_FONT（Andika）画；标题/按钮/释义：其它
const isLetter = (p) => /Andika/i.test(String(p.font));
const letters = (p) => p.filter(isLetter);
const texts = (p) => p.map((x) => x.t);

test('暴露弹框调试钩子', () => {
  assert.ok(dbg && typeof dbg.spellDialog === 'function', 'game.js 没导出 spellDialog');
  assert.ok(typeof dbg.setSpell === 'function', 'game.js 没导出 setSpell');
});

test('只有一个四线格，放的是正确单词', () => {
  const p = paintSpell('bird', 'brid');
  assert.strictEqual(letters(p).map((x) => x.t).join(''), 'bird', '应只画正确词');
});

test('不回放孩子拼的字（brid 不出现）', () => {
  const p = paintSpell('bird', 'brid');
  assert.ok(!letters(p).some((x) => x.t === 'b' && x.y > 500 && x.t === 'brid'), '不该有第二格');
  const ys = letters(p).map((x) => Math.round(x.y));
  const uniq = Array.from(new Set(ys));
  assert.strictEqual(uniq.length, 1, '所有字母应在同一行的基线上，实际 y: ' + uniq.join('/'));
});

test('字母基线落在四线格第 3 条线（不是最下面一条）', () => {
  ['bird', 'butterfly', 'two', 'chocolate'].forEach((w) => {
    const p = paintSpell(w, w);
    const g = dbg.staffGeom();
    assert.ok(g && typeof g.lineGap === 'number', '没拿到四线格几何');
    const expect = g.y + g.pad + 2 * g.lineGap;      // 第 3 条线
    const bottom = g.y + g.pad + 3 * g.lineGap;      // 第 4 条线（最下面一条）
    const ys = letters(p).map((x) => x.y);
    ys.forEach((y) => {
      assert.ok(Math.abs(y - expect) < 0.5,
        w + ' 的字母基线 y=' + y.toFixed(1) + '，应贴第 3 条线 ' + expect.toFixed(1));
      assert.ok(y < bottom - 1,
        w + ' 的字母落到了第 4 条线 y=' + y.toFixed(1) + '（最下面一条）');
    });
  });
});

test('没有「你拼的 / 正确的」这类行标签', () => {
  const p = paintSpell('bird', 'brid');
  const t = texts(p).join('|');
  assert.ok(t.indexOf('你拼的') < 0, '不该再有「你拼的」');
  assert.ok(t.indexOf('正确的') < 0, '不该再有「正确的」');
});

test('字母是深棕，不分认读体、不换色', () => {
  paintSpell('two', 'two').forEach((x) => {
    if (isLetter(x)) assert.strictEqual(x.color, '#5a2d00', '字母应深棕');
  });
  paintSpell('bird', 'bird').forEach((x) => {
    if (isLetter(x)) assert.strictEqual(x.color, '#5a2d00', '字母应深棕');
  });
});

test('two 的字母间距均匀（整词不再打认读体分块）', () => {
  const ls = letters(paintSpell('two', 'two'));
  assert.strictEqual(ls.length, 3);
  const g1 = ls[1].x - ls[0].x;
  const g2 = ls[2].x - ls[1].x;
  assert.ok(Math.abs(g1 - g2) < 2, 'two 不该有块间距: ' + g1 + ' vs ' + g2);
});

test('标题、释义、两个按钮都在', () => {
  const p = paintSpell('bird', 'brid');
  const t = texts(p);
  assert.ok(t.indexOf('拼对啦！') >= 0, '缺标题');
  assert.ok(t.filter((x) => x === '听发音').length === 1, '缺听发音按钮');
  assert.ok(t.filter((x) => x === '下一个').length === 1, '缺下一个按钮');
  const meaning = dbg.spellDialog && t.some((x) => /[\u4e00-\u9fa5]/.test(x) && x !== '拼对啦！' && x !== '听发音' && x !== '下一个');
  assert.ok(meaning, '缺中文释义');
});

test('连对啦入口：同样一格，按钮是「继续」', () => {
  const p = paintOther('cat');
  assert.strictEqual(letters(p).map((x) => x.t).join(''), 'cat');
  assert.ok(texts(p).indexOf('连对啦！') >= 0, '缺标题');
  assert.ok(texts(p).indexOf('继续') >= 0, '缺继续按钮');
});

test('9 字母长词不出格（字号有上限、字母不被吞）', () => {
  const ls = letters(paintSpell('chocolate', 'chocolate'));
  assert.strictEqual(ls.length, 9, '9 个字母应全部画出');
  const size = parseInt(String(ls[0].font).replace(/[^0-9]/g, ''), 10);
  assert.ok(size > 0 && size <= 54, '字号越界: ' + ls[0].font);
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'SPELL_DIALOG_OK');
process.exit(failed ? 1 : 0);
