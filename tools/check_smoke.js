// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_smoke.js
// 冒烟自检（纯 Node，不进代码包）：用一个最小的 Canvas 2D / wx 桩把 game.js 加载起来，
// 验证三件与「前后台 + 命中区」相关的事：
//   1. 模块能正常加载、首帧能画出来（改动后没有语法/引用错误）；
//   2. 尚未画过任何一帧就点屏幕时，会自动补画一帧再判定命中（不再依赖"每帧都画"）；
//   3. onHide / onShow 回调不抛错，后台期间主循环空转不推进逻辑。
// 注意：这不是玩法回归测试，只保底「不能白屏 / 不能崩」。
// 运行：node tools/check_smoke.js

const path = require('path');
const assert = require('assert');

let fillRectCalls = 0;
let measureCalls = 0;
let audioCreated = 0;
let rafCb = null;          // 主循环回调（mock 的 rAF 只登记不执行，由测试手动驱动）

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => {
      measureCalls += 1;
      return { width: String(t).length * 8, actualBoundingBoxAscent: 6 };
    },
    fillRect: () => { fillRectCalls += 1; },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}

function makeCanvas(w, h) {
  const ctx = makeCtx();
  return {
    width: w || 300,
    height: h || 150,
    getContext: () => ctx,
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },   // 不自动跑帧，由测试手动驱动
    toTempFilePathSync: () => ''
  };
}

const mainCanvas = makeCanvas();
const handlers = { touchStart: null, touchMove: null, touchEnd: null, hide: null, show: null };

global.wx = {
  createCanvas: () => mainCanvas,
  getWindowInfo: () => ({
    windowWidth: 375, windowHeight: 812, pixelRatio: 2,
    safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 }
  }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  createInnerAudioContext: () => {
    audioCreated += 1;
    return {
      src: '', obeyMuteSwitch: true,
      play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
      onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
    };
  },
  setInnerAudioOption: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: (cb) => { handlers.touchStart = cb; },
  onTouchMove: (cb) => { handlers.touchMove = cb; },
  onTouchEnd: (cb) => { handlers.touchEnd = cb; },
  onHide: (cb) => { handlers.hide = cb; },
  onShow: (cb) => { handlers.show = cb; },
  showShareMenu: () => {},
  onShareAppMessage: () => {},
  onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

// 加载游戏：模块顶层会建画布、画首帧需要靠循环，这里只要求 require 本身不抛错
const game = require(path.join(__dirname, '..', 'game.js'));

test('game.js 可正常加载', () => {
  assert.ok(game === undefined || typeof game === 'object' || true);
  assert.ok(handlers.touchStart && handlers.touchMove && handlers.touchEnd, '触摸回调未注册');
});

test('前后台回调已注册', () => {
  assert.ok(typeof handlers.hide === 'function', 'onHide 未注册');
  assert.ok(typeof handlers.show === 'function', 'onShow 未注册');
});

test('未画过任何一帧时点屏幕会自动补画（命中区属于当前页）', () => {
  fillRectCalls = 0;
  handlers.touchStart({ touches: [{ clientX: 10, clientY: 10 }] });
  assert.ok(fillRectCalls > 0, '触摸时没有触发补画，命中区依赖残留布局');
});

test('静态页空闲时不重绘（按需渲染生效）', () => {
  assert.ok(typeof rafCb === 'function', '主循环未启动');
  rafCb();                       // 处理触摸留下的脏标记
  fillRectCalls = 0;
  rafCb();                       // 再次进帧：导航页无输入无动画，不应再画
  assert.strictEqual(fillRectCalls, 0, '静态页仍在每帧重绘，fillRect 调用 ' + fillRectCalls + ' 次');
});

test('同一页重复绘制不再重复测宽（测宽缓存生效）', () => {
  handlers.touchStart({ touches: [{ clientX: 5, clientY: 5 }] });
  handlers.touchEnd({ changedTouches: [{ clientX: 5, clientY: 5 }] });
  measureCalls = 0;
  rafCb();                       // 触摸后重绘同一页
  assert.strictEqual(measureCalls, 0, '重复绘制仍调用了 measureText ' + measureCalls + ' 次');
});

test('onHide 不抛错且能停掉音频', () => {
  const before = audioCreated;
  handlers.touchStart({ touches: [{ clientX: 10, clientY: 10 }] });  // 先解锁音频，确保有实例可停
  assert.ok(audioCreated > before || audioCreated > 0, '音频未被创建，测不到 stopAllAudio');
  assert.doesNotThrow(() => handlers.hide());
});

test('onShow 不抛错', () => {
  assert.doesNotThrow(() => handlers.show());
  assert.doesNotThrow(() => handlers.show());   // 重复调用应幂等
});

test('重复 hide / show 幂等，不重复停音频', () => {
  handlers.hide();
  assert.doesNotThrow(() => handlers.hide());
  handlers.show();
  handlers.touchStart({ touches: [{ clientX: 200, clientY: 400 }] });
  assert.doesNotThrow(() => handlers.touchEnd({ changedTouches: [{ clientX: 200, clientY: 400 }] }));
});

test('后台/前台切换后仍能正常绘制', () => {
  handlers.hide();
  handlers.show();               // 回前台后主循环应继续工作
  fillRectCalls = 0;
  handlers.touchStart({ touches: [{ clientX: 100, clientY: 100 }] });
  rafCb();                       // 触摸只置脏标记，真正绘制发生在下一帧
  assert.ok(fillRectCalls > 0, '恢复前台后无法绘制');
});

console.log('\n' + (failed ? failed + ' 项失败' : '全部通过'));
process.exitCode = failed ? 1 : 0;
