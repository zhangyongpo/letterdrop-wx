// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_coldstart.js
// 冷启动对齐自检（每个用例跑在独立子进程里，模拟真实的「关掉再打开」）：
//   1) 上次存的是人教、但从没点过册次 chip → 进来当前册必须是人教三上，
//      不能出现「标题写人教、单元还列着外研三上」；
//   2) 上次存的是人教且记了 p4b → 进来要恢复到四下（139 词）；
//   3) 默认外研、没有历史 → 仍是 g3（回归保护）。
// 运行：node tools/check_coldstart.js  → 打印 COLDSTART_OK

'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const CASES = [
  {
    name: '存了人教但没选过册 → 落到人教三上',
    store: { letter_textbook_v1: 'pep' },
    want: { tb: 'pep', book: 'p3', words: 111 }
  },
  {
    name: '存了人教且记着四下 → 恢复 p4b',
    store: { letter_textbook_v1: 'pep', letterdrop_book: JSON.stringify({ pep: 'p4b' }) },
    want: { tb: 'pep', book: 'p4b', words: 139 }
  },
  {
    name: '默认外研无历史 → 仍是 g3',
    store: {},
    want: { tb: 'joinin', book: 'g3', words: 210 }
  }
];

// ---- 子进程模式：带预置存档 require 一次 game.js，打印结果 ----
if (process.argv[2] === '--run') {
  const seed = JSON.parse(process.env.COLDSTART_STORE || '{}');
  const store = Object.assign({}, seed);
  const grad = { addColorStop: () => {} };
  const makeCtx = () => {
    const target = {
      measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
      createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
    };
    return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
  };
  const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '' };
  global.wx = {
    createCanvas: () => canvas,
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
    getStorageSync: (k) => store[k] || '', setStorageSync: (k, v) => { store[k] = v; },
    createInnerAudioContext: () => ({ src: '', obeyMuteSwitch: true, volume: 1, playbackRate: 1,
      play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
      onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {} }),
    setInnerAudioOption: () => {}, loadFont: () => 'Andika',
    loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
    onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
    showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
  };
  const game = require(path.join(__dirname, '..', 'game.js'));
  const dbg = game.__debug;
  process.stdout.write(JSON.stringify({
    tb: dbg.currentTextbook(),
    book: dbg.currentBookId(),
    words: dbg.bookWordCount()
  }));
  process.exit(0);
}

// ---- 主进程：逐个用例起子进程 ----
let failed = 0;
CASES.forEach((c) => {
  const r = spawnSync(process.execPath, [__filename, '--run'], {
    env: Object.assign({}, process.env, { COLDSTART_STORE: JSON.stringify(c.store) }),
    encoding: 'utf8'
  });
  const out = (r.stdout || '').trim();
  let got = null;
  try { got = JSON.parse(out); } catch (e) { /* 下面统一报错 */ }
  const ok = got
    && got.tb === c.want.tb
    && got.book === c.want.book
    && got.words === c.want.words;
  if (ok) {
    console.log('✓ ' + c.name);
  } else {
    failed += 1;
    console.log('✗ ' + c.name + ' :: 期望 ' + JSON.stringify(c.want) + '，实际 ' + (got ? JSON.stringify(got) : ('输出异常：' + out + (r.stderr || ''))));
  }
});

console.log(failed ? ('\n' + failed + ' 项失败') : '\nCOLDSTART_OK');
process.exitCode = failed ? 1 : 0;
