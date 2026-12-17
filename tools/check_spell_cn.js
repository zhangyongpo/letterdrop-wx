// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_spell_cn.js
// 「听音拼 + 看中文」合并后的自检：
//   1) 配置页只剩「干扰强度」三项，不再有练习方式两张卡
//   2) 拼写页底部有「看中文」按钮，默认不显示释义
//   3) 点开后显示释义、按钮变「收起中文」，再点收起
//   4) 换词后释义自动收起（每词都要重新靠听）
//   5) 按钮不与「听发音」喇叭重叠，释义落在进度行与四线格之间
// 运行：node tools/check_spell_cn.js

const path = require('path');
const assert = require('assert');

const store = {};
let painted = [];
let color = '';
let font = '';
let lastX = 0, lastY = 0;

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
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

// 换一个词（会重置释义显隐）并画一帧
const paintSpell = (word) => {
  dbg.setSpell(word, '');
  return redraw();
};
// 不换词、只重画（用来观察开关后的界面）
const redraw = () => {
  painted = []; color = ''; font = '';
  dbg.drawSpellNow();
  return painted.slice();
};

test('配置页只剩干扰强度三项，没有练习方式', () => {
  dbg.drawConfigNow();
  const opts = dbg.configOpts ? dbg.configOpts() : null;
  assert.ok(opts, '没导出 configOpts');
  assert.strictEqual(opts.length, 3, '应只有 3 张干扰强度卡，实际 ' + opts.length);
  assert.ok(opts.every((o) => o.kind === 'level'), '不该再有 mode 项');
});

test('底部有「看中文」按钮，默认不显示释义', () => {
  const p = paintSpell('bird');
  const st = dbg.cnState();
  assert.ok(st.btn && st.btn.w > 40 && st.btn.h > 30, '看中文按钮矩形不对');
  assert.strictEqual(st.show, false, '默认应藏起来');
  assert.ok(p.some((x) => x.t === '看中文'), '按钮上应写「看中文」');
});

test('点开后显示释义，按钮变「收起中文」', () => {
  paintSpell('bird');
  dbg.toggleCn();
  const p = redraw();
  const st = dbg.cnState();
  assert.strictEqual(st.show, true);
  assert.ok(p.some((x) => x.t === '收起中文'), '应变成「收起中文」');
  assert.ok(p.some((x) => x.t === st.meaning && x.t !== '看中文'), '应画出中文释义');
  dbg.toggleCn();
});

test('释义就摆在「看中文」按钮正上方一排', () => {
  paintSpell('bird');
  dbg.toggleCn();
  const p = redraw();
  const st = dbg.cnState();
  const m = p.find((x) => x.t === st.meaning);
  assert.ok(m, '没画释义');
  assert.ok(m.y < st.btn.y, '释义应在按钮上方，实际 y=' + m.y + ' 按钮 y=' + st.btn.y);
  assert.ok(st.btn.y - m.y <= 34, '释义应紧贴按钮上方（一排之内），实际差 ' + (st.btn.y - m.y));
  dbg.toggleCn();
});

test('换词后释义自动收起', () => {
  paintSpell('bird');
  dbg.toggleCn();
  assert.strictEqual(dbg.cnState().show, true);
  paintSpell('cat');
  assert.strictEqual(dbg.cnState().show, false, '换词应重新藏起来');
});

test('看中文按钮不与喇叭重叠', () => {
  paintSpell('bird');
  const st = dbg.cnState();
  const spk = dbg.speakerRect ? dbg.speakerRect() : null;
  assert.ok(spk, '没导出 speakerRect');
  assert.ok(st.btn.x >= spk.x + spk.w, '按钮左边缘应在喇叭右侧，实际 ' + st.btn.x + ' vs ' + (spk.x + spk.w));
  assert.ok(st.btn.x + st.btn.w <= 375 - 8, '按钮不应顶出屏幕右侧');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'SPELL_CN_OK');
process.exit(failed ? 1 : 0);
