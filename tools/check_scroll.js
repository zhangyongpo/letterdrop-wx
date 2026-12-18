// tools/check_scroll.js
// 滚动惯性自检（纯 Node，不碰真实 canvas）：
//   1) 速度估算：方向对（手指上滑 = 内容上滚 = 正值）、单点/零时长返回 0、限幅生效
//   2) 衰减曲线：1 秒后剩 ~2%，滑行总距离 ≈ v·16/(1-damp)，符合「滑一段就停」
//   3) 边界：内容够长时能滑出去；上限小时撞边即停，不会越界
//   4) 启动阈值：轻点（v 很小）不该自己滑
// 运行：node tools/check_scroll.js → 打印 SCROLL_OK
'use strict';

const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');

// 小游戏 API 垫片（与 check_sentences.js 同一套，够 game.js 顶层跑起来即可）
const store = {};
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, {
    get(o, p) { return (p in o) ? o[p] : () => {}; },
    set(o, p, v) { o[p] = v; return true; }
  });
}
const canvasShim = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1 };
global.wx = {
  createCanvas: () => canvasShim,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({
    src: '', obeyMuteSwitch: true, volume: 1, playbackRate: 1,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}
  }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(root, 'game.js'));
const s = game.__debug.scroll;
assert.ok(s && typeof s.velocityOf === 'function', '拿不到 __debug.scroll');

// ---- 1) 速度估算：坐标系必须和 touchmove 传给 applyScrollDelta 的增量一致 ----
// 手指上滑：y 300→200，touchmove 会传 dy = -100；惯性速度必须也是负的，否则惯性朝反方向飞
const up = [{ t: 0, y: 300 }, { t: 50, y: 200 }];
const vUp = s.velocityOf(up);
const fingerDy = 200 - 300;
assert.ok(vUp < 0, '手指上滑时惯性速度应为负（同 touchmove 的 dy），实际 ' + vUp);
assert.ok(Math.abs(vUp - (-2)) < 1e-9, '100px / 50ms 应该正好 -2 px/ms，实际 ' + vUp);
assert.ok(vUp * fingerDy > 0, '惯性速度与拖拽增量必须同号，否则抬手就朝反方向滑');
const vDown = s.velocityOf([{ t: 0, y: 200 }, { t: 50, y: 300 }]);
assert.ok(vDown > 0, '手指下滑应该是正速度，实际 ' + vDown);
assert.strictEqual(s.velocityOf([{ t: 0, y: 100 }]), 0, '只有一个采样点应该返回 0');
assert.strictEqual(s.velocityOf([{ t: 100, y: 100 }, { t: 100, y: 200 }]), 0, '零时长应该返回 0');
assert.strictEqual(s.velocityOf([]), 0, '空采样应该返回 0');
const vFast = s.velocityOf([{ t: 0, y: 800 }, { t: 10, y: 0 }]);
assert.ok(Math.abs(vFast) <= s.maxV + 1e-9, '速度必须限幅在 ' + s.maxV + '，实际 ' + vFast);

// ---- 1b) 方向闭环：走真实入口，手指上滑 → 内容上移（scrollY 增大）----
const kind = 'chapter';
const before = s.read(kind);
s.apply(kind, -40);                       // 手指上滑 40px
const after = s.read(kind);
assert.ok(after > before,
  '手指上滑必须让内容上移（scrollY 变大）：before=' + before + ' after=' + after +
  '（若 after<before，说明 applyScrollDelta 与 velocityOf 符号相反）');
s.apply(kind, 40);                        // 滑回原位
assert.ok(Math.abs(s.read(kind) - before) < 1e-9, '反向滑回应该回到原位，实际 ' + s.read(kind));

// ---- 2) 衰减曲线 ----
const v0 = 1;
const after1s = s.decay(v0, 1000);
assert.ok(after1s / v0 > 0.01 && after1s / v0 < 0.04,
  '1 秒后应该只剩 1%~4%（手感「滑一下就停」），实际 ' + (after1s / v0 * 100).toFixed(1) + '%');
const sim = s.simulate(1, 1e9);
// 等比数列求和：v·16/(1-damp) = 1×16/0.06 ≈ 267px，允许 10% 误差
assert.ok(sim.dist > 230 && sim.dist < 300, '1 px/ms 的甩动应该滑 230~300px，实际 ' + Math.round(sim.dist));
assert.ok(sim.frames > 40 && sim.frames < 200, '滑行帧数应该 40~200 帧，实际 ' + sim.frames);
// 慢一点的甩动必须滑得更近（单调性）
const simSlow = s.simulate(0.5, 1e9);
assert.ok(simSlow.dist < sim.dist, '0.5 px/ms 应该比 1 px/ms 滑得近');

// ---- 3) 边界 ----
const simEdge = s.simulate(1, 100);
assert.ok(Math.abs(simEdge.dist - 100) < 1e-6, '上限 100 时应该正好停在 100，实际 ' + simEdge.dist);
const simZero = s.simulate(1, 0);
assert.strictEqual(simZero.dist, 0, '上限 0（内容不满一屏）时不该滑');

// ---- 4) 启动阈值 ----
assert.ok(s.start > 0, '启动阈值必须为正');
assert.ok(s.decay(0.9, 16) < 0.9, '一帧后速度必须下降');
assert.ok(s.min < s.start, '停止阈值要小于启动阈值，否则抬手后永远不滑');
const simTiny = s.simulate(s.start * 0.5, 1e9);
assert.ok(simTiny.dist < 20, '低于启动阈值的手速最多滑 ' + Math.round(simTiny.dist) + 'px，不该有明显位移');

console.log('SCROLL_OK damp=' + s.damp + ' start=' + s.start + ' maxV=' + s.maxV +
  ' glide1px=' + Math.round(sim.dist) + 'px/' + sim.frames + 'f');
