// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_settings_ui.js
// 家长设置页 UI 自检：首页入口、进入设置、四行+恢复默认几何在安全区、点行切档生效并持久化、
// 护眼切换不抛错、返回路径。
// 运行：node tools/check_settings_ui.js
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};
const grads = [];
function makeGrad() {
  const g = { stops: [], addColorStop: function (o, c) { this.stops.push([o, c]); } };
  grads.push(g);
  return g;
}
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => makeGrad(), createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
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
const settings = require(path.join(__dirname, '..', 'utils', 'settings.js'));

const H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function tap(r) { const x = r.x + r.w / 2, y = r.y + r.h / 2; dbg.tapAt(x, y); dbg.tapUp(x, y); }

settings.reset();

test('首页左上角有设置入口，且不在右上胶囊区', () => {
  dbg.goNav();
  const r = dbg.navSettingsRect();
  assert.ok(r && r.w >= 36 && r.h >= 36, '设置按钮应够大');
  assert.ok(r.x < 60, '设置入口应在左上角，实际 x=' + r.x);
});

test('点设置入口 → 进入设置页', () => {
  dbg.goNav();
  tap(dbg.navSettingsRect());
  assert.strictEqual(dbg.state(), 'settings', '应进设置页，实际 ' + dbg.state());
});

test('四个设置块 + 全部档位选项 + 恢复默认都在安全区内', () => {
  const g = dbg.settingsGeom();
  assert.strictEqual(g.rows.length, 4, '应有 4 个设置块');
  assert.ok(g.back && g.back.y >= 14, '应有返回键');
  const keys = g.rows.map((r) => r.key);
  assert.deepStrictEqual(keys, ['volumeIdx', 'rateIdx', 'gapIdx', 'theme'], '块顺序应固定');
  g.rows.forEach((r) => {
    assert.ok(r.rect.y >= 0 && r.rect.y + r.rect.h <= CONTENT_BOTTOM + 0.5, '设置块应在安全区: ' + r.key);
  });
  // 选项铺开：每块选项数 = 3/3/3/3（配色模式为 关 / 护眼 / 黑白），且全部在安全区、不重叠
  const expectCounts = { volumeIdx: 3, rateIdx: 3, gapIdx: 3, theme: 3 };
  for (const k of keys) {
    const opts = g.opts.filter((o) => o.field === k);
    assert.strictEqual(opts.length, expectCounts[k], k + ' 应铺开 ' + expectCounts[k] + ' 个选项');
    opts.forEach((o, j) => {
      assert.ok(o.rect.y >= 0 && o.rect.y + o.rect.h <= CONTENT_BOTTOM + 0.5, '选项应在安全区: ' + k + '#' + j);
      assert.ok(o.rect.y >= 0 && o.rect.x >= 0 && o.rect.x + o.rect.w <= 375, '选项应在屏内: ' + k + '#' + j);
      if (j > 0) assert.ok(o.rect.x >= opts[j - 1].rect.x + opts[j - 1].rect.w, '选项不应重叠: ' + k);
    });
  }
  assert.ok(g.reset.y + g.reset.h <= CONTENT_BOTTOM + 0.5, '恢复默认按钮应在安全区');
  assert.ok(g.reset.y > g.rows[3].rect.y + g.rows[3].rect.h, '恢复默认应在最后一块下方');
});

test('点音量选项直接选中该档：档位与持久化同步', () => {
  settings.reset();
  dbg.enterSettings();
  const opt = dbg.settingsGeom().opts.find((o) => o.field === 'volumeIdx' && o.idx === 0);
  assert.ok(opt, '应有音量-静音选项');
  tap(opt.rect);
  assert.strictEqual(dbg.settingsGet().volumeIdx, 0, '点静音应直接选中 0 档');
  assert.strictEqual(JSON.parse(store['letter_settings_v1']).volumeIdx, 0, '选档应写盘');
  // 再点另一档，直接跳过去（不依赖循环）
  const opt2 = dbg.settingsGeom().opts.find((o) => o.field === 'volumeIdx' && o.idx === 1);
  tap(opt2.rect);
  assert.strictEqual(dbg.settingsGet().volumeIdx, 1, '点轻应直接选中 1 档');
});

test('点配色模式选项：关 / 护眼 / 黑白 三档都能选，背景渐变真的换色', () => {
  dbg.enterSettings();
  let beforeN = grads.length;
  const eye = dbg.settingsGeom().opts.find((o) => o.field === 'theme' && o.idx === 1);
  tap(eye.rect);
  assert.strictEqual(dbg.settingsActual().theme, 1, '点「护眼」应切到 theme 1');
  assert.strictEqual(dbg.settingsActual().eyeCare, true, 'theme 1 时 eyeCare 应为 true');
  assert.ok(grads.length > beforeN, '切护眼应重建背景渐变（不能只往旧渐变追加色标）');
  assert.deepStrictEqual(grads[grads.length - 1].stops.map((s) => s[1]), ['#e2eed9', '#c7ddbb'], '护眼渐变应为豆沙绿');

  dbg.enterSettings();
  beforeN = grads.length;
  const ink = dbg.settingsGeom().opts.find((o) => o.field === 'theme' && o.idx === 2);
  tap(ink.rect);
  assert.strictEqual(dbg.settingsActual().theme, 2, '点「黑白」应切到 theme 2');
  assert.strictEqual(dbg.settingsActual().ink, true, 'theme 2 时 ink 应为 true');
  assert.strictEqual(dbg.settingsActual().eyeCare, false, '黑白模式不属于护眼模式');
  assert.ok(grads.length > beforeN, '切黑白应重建背景渐变');
  assert.deepStrictEqual(grads[grads.length - 1].stops.map((s) => s[1]), ['#cdcac2', '#cdcac2'], '黑白模式应为均匀纸色（不做渐变）');

  dbg.enterSettings();
  const off = dbg.settingsGeom().opts.find((o) => o.field === 'theme' && o.idx === 0);
  tap(off.rect);
  assert.strictEqual(dbg.settingsActual().theme, 0, '点「关」应回 theme 0');
  assert.strictEqual(dbg.settingsActual().ink, false, '关档不应是黑白');
  assert.deepStrictEqual(grads[grads.length - 1].stops.map((s) => s[1]), ['#fff3e0', '#ffe0b2'], '关闭配色模式应回暖橙渐变');
  dbg.settingsGeom();  // 重绘不抛错
});

test('恢复默认：回到出厂档', () => {
  dbg.enterSettings();
  settings.cycle('volumeIdx'); settings.cycle('rateIdx'); settings.cycle('theme');
  dbg.enterSettings();
  tap(dbg.settingsGeom().reset);
  const a = dbg.settingsActual();
  assert.strictEqual(a.volume, 1, '音量应回标准');
  assert.strictEqual(a.rate, 1, '语速应回标准');
  assert.strictEqual(a.gap, 120, '拼读间隔应回 120ms');
  assert.strictEqual(a.theme, 0, '配色模式应回「关」');
  assert.strictEqual(a.ink, false, '恢复默认不应是黑白');
});

test('返回键 → 回首页', () => {
  dbg.enterSettings();
  tap(dbg.settingsGeom().back);
  assert.strictEqual(dbg.state(), 'nav', '应回首页，实际 ' + dbg.state());
});

if (failed) { console.error('FAIL ' + failed); process.exit(1); }
console.log('家长设置页：入口 / 几何 / 切档持久化 / 护眼 / 恢复默认 / 返回  SETTINGS_UI_OK');
