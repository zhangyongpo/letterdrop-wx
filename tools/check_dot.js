// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_dot.js —— 「找字母 · 字母点点」网格密度自检（纯 Node）
// 校验：
//   1) 网格固定 5 列 × 6 行 = 30 格（不再按屏幕铺满）；
//   2) 字母种类 8~14 种、每种至少 1 个、合计正好铺满 30 格；
//   3) 格子互不重叠、都在顶部 HUD 之下的可视区内；
//   4) 目标字母必定存在于屏幕上的剩余字母里。
// 运行：node tools/check_dot.js

const path = require('path');
const assert = require('assert');

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: () => {},
    fillRect: () => {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}

const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: () => 1,
  toTempFilePathSync: () => ''
};

const store = {};
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({
    windowWidth: 375, windowHeight: 812, pixelRatio: 2,
    safeArea: { top: 44, bottom: 778, left: 0, width: 375, height: 734 }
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

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

const dbg = require(path.join(__dirname, '..', 'game.js')).__debug;
assert.ok(dbg && typeof dbg.dotStart === 'function', 'game.js 没导出 dotStart');

// 多铺几局，随机性下也要稳
const rounds = [];
for (let i = 0; i < 40; i++) {
  const d = dbg.dotStart(120000);
  rounds.push(dbg.dotState());
}

test('网格固定 5 列 × 6 行 = 30 格', () => {
  rounds.forEach((s, i) => {
    assert.strictEqual(s.cols, 5, '第 ' + i + ' 局列数 ' + s.cols);
    assert.strictEqual(s.rows, 6, '第 ' + i + ' 局行数 ' + s.rows);
    assert.strictEqual(s.n, 30, '第 ' + i + ' 局格子数 ' + s.n);
  });
});

test('字母种类 8~14，每种至少 1 个，合计 30', () => {
  rounds.forEach((s, i) => {
    assert.ok(s.kinds >= 8 && s.kinds <= 14, '第 ' + i + ' 局种类 ' + s.kinds);
    const sum = Object.keys(s.counts).reduce((a, k) => a + s.counts[k], 0);
    assert.strictEqual(sum, 30, '第 ' + i + ' 局计数合计 ' + sum);
    Object.keys(s.counts).forEach((k) => {
      assert.ok(s.counts[k] >= 1, '字母 ' + k + ' 个数为 0');
    });
  });
});

test('格子互不重叠且都在 HUD 之下、屏幕之内', () => {
  rounds.forEach((s, i) => {
    const cell = s.cell;
    assert.ok(cell > 40, '第 ' + i + ' 局格子只有 ' + cell.toFixed(1) + 'px');
    const seen = new Set();
    for (const l of s.letters) {
      const key = Math.round(l.x / cell) + ',' + Math.round(l.y / cell);
      assert.ok(!seen.has(key), '第 ' + i + ' 局格子重叠于 ' + key);
      seen.add(key);
      assert.ok(l.y - l.size > 158, '第 ' + i + ' 局格子压到顶部 HUD');
      assert.ok(l.x - l.size > 0 && l.x + l.size < 375, '第 ' + i + ' 局格子出左右边界');
      assert.ok(l.y + l.size < 812, '第 ' + i + ' 局格子出下边界');
    }
  });
});

test('目标字母一定在屏幕剩余字母里', () => {
  rounds.forEach((s, i) => {
    const rest = s.letters.filter((l) => !l.found && l.char === s.target).length;
    assert.ok(rest > 0, '第 ' + i + ' 局目标 ' + s.target + ' 一个都没有');
    assert.strictEqual(rest, s.targetLeft, '第 ' + i + ' 局剩余数与目标不符');
  });
});

console.log(failed === 0 ? '\nDOT_OK' : '\n' + failed + ' 项失败');
process.exitCode = failed ? 1 : 0;
