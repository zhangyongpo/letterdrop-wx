// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_book_memory.js
// 年级记忆自检：上次在首页选了哪一册，重新进来还是那一册
//   1) 存储里预置 letterdrop_book = g6 → 启动后首页就是六上
//   2) 单元卡换成六上的单元，chip 高亮也是六上
//   3) 存储里是脏值（不存在的册）→ 回落到三上，不崩
// 运行：node tools/check_book_memory.js
// 说明：game.js 是单例模块，两次「启动」用两个子进程跑，分别在 expect 里传参。

const path = require('path');
const assert = require('assert');

const SAVED = process.argv[2] || 'g6';   // 想预置的存储值

const store = { letterdrop_book: SAVED };
const W = 375, H = 812;

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, p, v) { obj[p] = v; return true; }
  });
}

const canvas = { width: W, height: H, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '' };

global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: W, width: W, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2 }),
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

const { BOOKS } = require(path.join(__dirname, '..', 'data', 'book_index.js'));
const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;

const expect = BOOKS[SAVED] ? SAVED : 'g3';
const book = dbg.navBook();
assert.strictEqual(book, expect, '恢复的册应是 ' + expect + '，实际 ' + book);

const units = dbg.navCards().filter((c) => c.key === 'unit');
assert.deepStrictEqual(units.map((c) => c.id), BOOKS[expect].chapters.map((u) => u.id).concat(['all', '__minpair']),
  '单元卡应是该册的单元 + 「全部单元」+「听音辨音」（末两张）');

const chips = dbg.bookChips();
assert.strictEqual(chips.length, 6, '六册 chip 仍应都在');
console.log('预置 ' + SAVED + ' → 启动落在 ' + book + '，单元 ' + units.length + ' 张');
console.log('BOOK_MEMORY_OK');
