// tools/check_audio_pack.js
// 离线音频自检（家长设置 → 离线音频）：
//   1) 设置页有「离线音频」入口，在最后一块下方、恢复默认上方、且在安全区内
//   2) 点入口进 audioPack：六册按 GRADES 顺序排列、互不重叠、都在安全区
//   3) 点某册「下载」→ 触发该册分包加载 → 成功后登记「已缓存」、写盘、按钮变状态
//   4) 下载是串行的：一次只有一册在下载
//   5) 全部下载 → 依次下完剩余册；全部已缓存时不再触发加载
//   6) 返回键回设置页
// 运行：node tools/check_audio_pack.js  → 打印 AUDIO_PACK_OK
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};
const subCalls = [];
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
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
  loadSubpackage: (o) => {
    subCalls.push(o && o.name);
    if (o && o.success) o.success();
    return { onProgressUpdate() {} };
  },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const audio = require(path.join(__dirname, '..', 'utils', 'audio.js'));
const settings = require(path.join(__dirname, '..', 'utils', 'settings.js'));

const W = 375, H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function tap(r) { const x = r.x + r.w / 2, y = r.y + r.h / 2; dbg.tapAt(x, y); dbg.tapUp(x, y); }
function clearPack() { audio._resetPackReg(); }

test('设置页有「离线音频」入口：最后一块下方、恢复默认上方、在安全区内', () => {
  settings.reset();
  clearPack();
  dbg.enterSettings();
  const g = dbg.settingsGeom();
  const a = g.audio;
  assert.ok(a, '设置页应有「离线音频」入口');
  assert.ok(a.y >= g.rows[3].rect.y + g.rows[3].rect.h, '入口应在第四块下方');
  assert.ok(g.reset.y >= a.y + a.h, '恢复默认应排在入口下方');
  assert.ok(a.y + a.h <= CONTENT_BOTTOM, '入口应在安全区内，底部 ' + (a.y + a.h).toFixed(1));
  assert.ok(g.reset.y + g.reset.h <= CONTENT_BOTTOM + 0.5, '恢复默认仍要留在安全区');
});

test('点入口进离线音频页：六册按册序排列、不重叠、都在安全区', () => {
  dbg.enterSettings();
  tap(dbg.settingsGeom().audio);
  assert.strictEqual(dbg.state(), 'audioPack', '应进 audioPack，实际 ' + dbg.state());
  const g = dbg.audioPackGeom();
  assert.deepStrictEqual(g.rows.map((r) => r.grade), ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6'], '六册顺序应与 GRADES 一致');
  g.rows.forEach((r, i) => {
    assert.ok(r.rect.x >= 0 && r.rect.x + r.rect.w <= W, r.grade + ' 横向出界');
    assert.ok(r.rect.y + r.rect.h <= CONTENT_BOTTOM, r.grade + ' 超出安全区');
    assert.ok(r.btn.x > r.rect.x && r.btn.x + r.btn.w <= r.rect.x + r.rect.w, r.grade + ' 按钮应在行内');
    if (i > 0) assert.ok(r.rect.y >= g.rows[i - 1].rect.y + g.rows[i - 1].rect.h, r.grade + ' 与上一行重叠');
  });
  assert.ok(g.all && g.all.y + g.all.h <= CONTENT_BOTTOM, '「全部下载」应在安全区内');
});

test('点某册下载：触发该册分包、成功后登记已缓存并写盘', () => {
  clearPack();
  dbg.enterAudioPack();
  let g = dbg.audioPackGeom();
  subCalls.length = 0;
  tap(g.rows.find((r) => r.grade === 'g4').btn);
  assert.deepStrictEqual(subCalls, ['g4'], '应只加载 g4，实际 ' + subCalls.join(','));
  assert.ok(audio.isPacked('g4'), 'g4 应登记为已缓存');
  assert.ok(JSON.parse(store['letterdrop_audio_pack']).g.g4, '登记应落盘');
  g = dbg.audioPackGeom();
  assert.ok(g.packed.indexOf('g4') >= 0, '页面应读到 g4 已缓存');
  assert.strictEqual(g.dl, null, '下完不应还挂在「下载中」');
});

test('全部下载：只下未缓存的册，全部已缓存时不再触发', () => {
  clearPack();
  dbg.enterAudioPack();
  subCalls.length = 0;
  tap(dbg.audioPackGeom().all);
  assert.strictEqual(subCalls.length, 6, '应依次下 6 册，实际 ' + subCalls.join(','));
  assert.deepStrictEqual(subCalls, ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6'], '顺序应与册序一致');
  assert.strictEqual(audio.packedList().length, 6, '六册都应登记');
  // 再点一次：全部已缓存，不该再触发加载
  subCalls.length = 0;
  tap(dbg.audioPackGeom().all);
  assert.strictEqual(subCalls.length, 0, '全部已缓存时不应再下载');
});

test('已缓存册再点一次：本次运行已加载过，直接确认，不会重复下载', () => {
  dbg.enterAudioPack();
  subCalls.length = 0;
  tap(dbg.audioPackGeom().rows.find((r) => r.grade === 'g5').btn);
  assert.strictEqual(subCalls.length, 0, '进程内已就绪的册不该再打网络');
  assert.ok(audio.isPacked('g5'), '校验后仍保持已缓存');
});

test('返回键回设置页', () => {
  dbg.enterAudioPack();
  dbg.goBack();
  assert.strictEqual(dbg.state(), 'settings', '返回应回设置页，实际 ' + dbg.state());
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'AUDIO_PACK_OK');
process.exit(failed ? 1 : 0);
