// tools/check_stars.js
// 闯关星级自检（纯 Node）：
//   1) 星级算法：答对率 + 干扰档位加成，全对必三星，两倍干扰 83% 就够三星
//   2) 单元最佳星级只升不降，且立刻落盘（结算页是最容易直接退出的地方）
//   3) 一轮拼完进结算页：几何在屏内，两颗按钮不重叠
//   4) 结算页「返回」按来源回到章节页，并保留章节滚动位置重置
//   5) 复习局不写单元星级（词跨单元，归属不到任何一格）
//   6) 老存档没有 stars 字段也能正常读
// 运行：node tools/check_stars.js → 打印 STARS_OK
'use strict';

const path = require('path');
const assert = require('assert');

const store = {};
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1 };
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

const root = path.join(__dirname, '..');
const game = require(path.join(root, 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(root, 'utils', 'progress.js'));
const settings = require(path.join(root, 'utils', 'settings.js'));

const W = 375, H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }

test('星级算法：全对必三星，与档位无关', () => {
  assert.strictEqual(dbg.calcStars(10, 10, 0), 3, '无干扰全对应三星');
  assert.strictEqual(dbg.calcStars(10, 10, 1), 3, '一倍干扰全对应三星');
  assert.strictEqual(dbg.calcStars(6, 6, 2), 3, '两倍干扰全对应三星');
});

test('星级算法：干扰档位给加成（83% 两倍干扰即可三星）', () => {
  assert.strictEqual(dbg.calcStars(8, 10, 0), 2, '无干扰 80% 应两星');
  assert.strictEqual(dbg.calcStars(8, 10, 1), 2, '一倍干扰 80% → 0.86，两星');
  assert.strictEqual(dbg.calcStars(8, 10, 2), 2, '两倍干扰 80% → 0.92，还是两星');
  assert.strictEqual(dbg.calcStars(83, 100, 2), 3, '两倍干扰 83% → 0.95，够三星');
  assert.strictEqual(dbg.calcStars(83, 100, 0), 2, '无干扰 83% 仍两星');
});

test('星级算法：低分与空局边界', () => {
  assert.strictEqual(dbg.calcStars(5, 10, 0), 1, '50% 应一星');
  assert.strictEqual(dbg.calcStars(4, 10, 0), 0, '40% 应零星');
  assert.strictEqual(dbg.calcStars(0, 0, 0), 0, '空局应零星');
  assert.strictEqual(dbg.calcStars(3, 10, 3), 0, '越界档位不加成、不该崩');
});

test('单元最佳星级：只升不降，且立刻落盘', () => {
  progress._reset();
  store[progress.STORE_KEY] = '';
  const a = progress.recordStars('g3', 'u1', 2);
  assert.deepStrictEqual({ s: a.stars, b: a.best, isBest: a.isBest }, { s: 2, b: 2, isBest: true }, '首次 2 星应是新记录');
  const b = progress.recordStars('g3', 'u1', 1);
  assert.strictEqual(b.best, 2, '再打 1 星不能覆盖 2 星');
  assert.strictEqual(b.isBest, false, '打低了不算新记录');
  assert.strictEqual(progress.unitStars('g3', 'u1'), 2, '读回最佳应为 2');
  const c = progress.recordStars('g3', 'u1', 3);
  assert.strictEqual(c.best, 3, '打高了应更新');
  assert.strictEqual(c.isBest, true, '打高了算新记录');
  // 落盘：直接看 storage（recordStars 内部已排 save，flush 前先看内容）
  progress.flush();
  const raw = JSON.parse(store[progress.STORE_KEY]);
  // 存档按教材分分支：默认教材 joinin
  const branch = (raw.tbs && raw.tbs.joinin) ? raw.tbs.joinin : raw;
  assert.strictEqual(branch.stars['g3|u1'], 3, '星级应写进存档');
});

test('老存档没有 stars 字段：读进来不崩，星级从 0 起', () => {
  store[progress.STORE_KEY] = JSON.stringify({ wrong: {}, stats: {}, days: {}, known: {} });
  progress._discard();
  const p = require(path.join(root, 'utils', 'progress.js'));
  assert.strictEqual(p.unitStars('g3', 'u5'), 0, '老存档读星级应是 0');
  const r = p.recordStars('g3', 'u5', 2);
  assert.strictEqual(r.best, 2, '老存档也能记新星级');
  p.flush();
});

test('一轮拼完进结算页：几何在屏内、两按钮不重叠', () => {
  settings.reset();
  progress._reset();
  store[progress.STORE_KEY] = '';
  dbg.startChapterSpell('u1');
  const n = dbg.spellListLen();
  assert.ok(n > 2, '本单元应有多个词，实际 ' + n);
  dbg.setFirstTry(n);
  dbg.lastWord();
  dbg.nextWord();                  // 走到末尾 → enterSettle
  assert.strictEqual(dbg.state(), 'settle', '应进结算页，实际 ' + dbg.state());
  const g = dbg.settleGeom();
  assert.strictEqual(g.stars, 3, '全对应三星，实际 ' + g.stars);
  assert.strictEqual(g.total, n, '总词数应等于本轮词数');
  assert.strictEqual(g.rate, 100, '全对率应 100%');
  assert.ok(g.again.y + g.again.h <= CONTENT_BOTTOM, '「再来一轮」超出安全区：' + (g.again.y + g.again.h));
  assert.ok(g.back.y >= g.again.y + g.again.h, '「返回」应排在「再来一轮」下方');
  assert.ok(g.back.y + g.back.h <= CONTENT_BOTTOM, '「返回」超出安全区');
  assert.ok(g.again.x >= 0 && g.again.x + g.again.w <= W, '按钮横向出界');
});

test('结算页「返回」回章节页', () => {
  dbg.tapAt(0, 0); dbg.tapUp(0, 0);          // 清掉挂起的触摸
  const g = dbg.settleGeom();
  dbg.tapAt(g.back.x + g.back.w / 2, g.back.y + g.back.h / 2);
  dbg.tapUp(g.back.x + g.back.w / 2, g.back.y + g.back.h / 2);
  assert.strictEqual(dbg.state(), 'chapter', '应回章节页，实际 ' + dbg.state());
});

test('星级写进单元：打过一轮后 unitStars 能读到 3 星', () => {
  assert.strictEqual(progress.unitStars('g3', 'u1'), 3, 'u1 应记下 3 星');
});

test('结算页「再来一轮」重开本单元', () => {
  progress._reset();
  store[progress.STORE_KEY] = '';
  dbg.startChapterSpell('u1');
  dbg.setFirstTry(0);
  dbg.lastWord();
  dbg.nextWord();
  assert.strictEqual(dbg.state(), 'settle', '应进结算页');
  const g = dbg.settleGeom();
  dbg.tapAt(g.again.x + g.again.w / 2, g.again.y + g.again.h / 2);
  dbg.tapUp(g.again.x + g.again.w / 2, g.again.y + g.again.h / 2);
  assert.strictEqual(dbg.state(), 'spell', '应回到答题页，实际 ' + dbg.state());
});

test('复习局不写单元星级，且返回回首页', () => {
  progress._reset();
  store[progress.STORE_KEY] = '';
  const p = require(path.join(root, 'utils', 'progress.js'));
  p.recordWrong('g3', 'cat', '猫', 'spell');
  p.recordWrong('g3', 'dog', '狗', 'spell');
  assert.ok(p.getDueWords().length >= 2, '应有两个到期错词');
  dbg.goNav();
  dbg.startReview('nav');
  assert.strictEqual(dbg.state(), 'spell', '应进答题页，实际 ' + dbg.state());
  dbg.setFirstTry(dbg.spellListLen());
  dbg.lastWord();
  dbg.nextWord();
  const g = dbg.settleGeom();
  assert.strictEqual(dbg.state(), 'settle', '应进结算页');
  assert.strictEqual(g.next, 'nav', '首页进的复习，结算页返回应回首页');
  assert.strictEqual(g.best, g.stars, '复习局不参与单元最佳记录');
  assert.strictEqual(p.unitStars('g3', 'u1'), 0, '复习局不该写任何单元星级');
});

test('一次答对计数：拼对 +1，重复判定不再累加', () => {
  progress._reset();
  store[progress.STORE_KEY] = '';
  dbg.sightLoad('bird', 0);
  dbg.setFirstTry(0);
  assert.strictEqual(dbg.solveSight(), true, '按正确块点完应拼对');
  assert.strictEqual(dbg.firstTry(), 1, '一次答对计数应为 1，实际 ' + dbg.firstTry());
  dbg.judgeNow();                            // 已判对后再判一次
  assert.strictEqual(dbg.firstTry(), 1, '重复判定不该累加，实际 ' + dbg.firstTry());
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'STARS_OK');
process.exit(failed ? 1 : 0);
