// tools/check_report.js
// 学习报告（累计口径）自检：
//   1) 里程碑判定：1/5/10/20/50/100 小时，边界取整、越界不崩
//   2) 未庆祝 → 首页出现提示条，点进去即标记已庆祝，不再提示
//   3) 报告页几何：返回键、分享键都在安全区内，且不压主卡
//   4) 设置页新增「学习报告」入口与「恢复默认」并排，都在安全区内、互不重叠
//   5) 累计按教材分支：换教材后单独累计（不串账）
// 运行：node tools/check_report.js → 打印 REPORT_OK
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

const W = 375, H = 812, CONTENT_BOTTOM = H - 34;
let failed = 0;
function test(name, fn) { try { fn(); console.log('✓ ' + name); } catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); } }
function fresh() {
  progress._reset();
  store[progress.STORE_KEY] = '';
  store['letter_report_ms_v1'] = '';
}

test('里程碑判定：边界取整，越界不崩', () => {
  assert.strictEqual(dbg.reportMilestoneAt(0), 0, '0 秒应是 0');
  assert.strictEqual(dbg.reportMilestoneAt(3599), 0, '差 1 秒不到 1 小时');
  assert.strictEqual(dbg.reportMilestoneAt(3600), 1, '整 1 小时');
  assert.strictEqual(dbg.reportMilestoneAt(5 * 3600 - 1), 1, '差 1 秒不到 5 小时');
  assert.strictEqual(dbg.reportMilestoneAt(5 * 3600), 5, '整 5 小时');
  assert.strictEqual(dbg.reportMilestoneAt(20 * 3600), 20, '整 20 小时');
  assert.strictEqual(dbg.reportMilestoneAt(50 * 3600 + 600), 50, '50 小时零 10 分');
  assert.strictEqual(dbg.reportMilestoneAt(100 * 3600), 100, '整 100 小时');
  assert.strictEqual(dbg.reportMilestoneAt(999 * 3600), 100, '再往上只封顶 100');
  assert.strictEqual(dbg.reportMilestoneAt(NaN), 0, '脏数据当 0');
  assert.strictEqual(dbg.reportMilestoneAt(-100), 0, '负数当 0');
});

test('未庆祝的里程碑：首页出现提示条，点进去即消', () => {
  fresh();
  dbg.goNav();
  dbg.reportAddSec(2 * 3600 + 60);            // 刚过 1 小时
  const cards = dbg.navCards();
  assert.ok(cards.some((c) => c.key === 'report'), '首页应有里程碑提示条');
  const bar = cards.find((c) => c.key === 'report').rect;
  assert.ok(bar.y + bar.h <= CONTENT_BOTTOM, '提示条不能压到安全区外：' + (bar.y + bar.h));
  // 点提示条 → 进报告页，同时标记已庆祝
  dbg.tapAt(bar.x + bar.w / 2, bar.y + bar.h / 2);
  dbg.tapUp(bar.x + bar.w / 2, bar.y + bar.h / 2);
  assert.strictEqual(dbg.state(), 'report', '应进学习报告页，实际 ' + dbg.state());
  assert.strictEqual(dbg.reportGeom().celebrated, 1, '进来即标记 1 小时已庆祝');
  // 回首页：提示条应当消失
  dbg.goNav();
  const after = dbg.navCards();
  assert.ok(!after.some((c) => c.key === 'report'), '已庆祝过就不该再提示');
});

test('里程碑递进：学到 5 小时会重新提示', () => {
  dbg.reportAddSec(3 * 3600);                  // 累计约 5 小时零 1 分
  dbg.goNav();
  const cards = dbg.navCards();
  assert.ok(cards.some((c) => c.key === 'report'), '到 5 小时应重新提示');
  const bar = cards.find((c) => c.key === 'report').rect;
  dbg.tapAt(bar.x + bar.w / 2, bar.y + bar.h / 2);
  dbg.tapUp(bar.x + bar.w / 2, bar.y + bar.h / 2);
  assert.strictEqual(dbg.reportGeom().celebrated, 5, '应记到 5 小时');
});

test('报告页几何：返回键与分享键在安全区内、不压主卡', () => {
  const g = dbg.reportGeom();
  assert.ok(g.back.y >= 0 && g.back.y + g.back.h <= CONTENT_BOTTOM, '返回键在屏内');
  assert.ok(g.share.y + g.share.h <= CONTENT_BOTTOM, '分享键不能压安全区：' + (g.share.y + g.share.h));
  assert.ok(g.share.x >= 0 && g.share.x + g.share.w <= W, '分享键横向出界');
  assert.ok(g.share.y > g.back.y + g.back.h + 200, '分享键应在下方，不能贴住返回键');
});

test('设置页：学习报告与恢复默认并排、都在安全区内', () => {
  dbg.enterSettings();
  const g = dbg.settingsGeom();
  const rep = g.report, rs = g.reset;
  assert.ok(rep && rs, '两个按钮都应存在');
  assert.ok(rep.y + rep.h <= CONTENT_BOTTOM, '学习报告压安全区：' + (rep.y + rep.h));
  assert.ok(rs.y + rs.h <= CONTENT_BOTTOM, '恢复默认压安全区：' + (rs.y + rs.h));
  assert.strictEqual(rep.y, rs.y, '应并排同一行');
  assert.ok(rep.x + rep.w <= rs.x, '两个按钮不能重叠');
  assert.ok(Math.abs(rep.w - rs.w) <= 1, '两个按钮应等宽');
});

test('累计按教材分支：换教材后单独累计', () => {
  fresh();
  dbg.reportAddSec(2 * 3600);
  const joinin = dbg.reportDurSec();
  assert.ok(joinin >= 2 * 3600, '外研分支应记到 2 小时');
  dbg.setTextbook('pep');
  assert.strictEqual(dbg.reportDurSec(), 0, '换人教后应是另一本账（0）');
  dbg.reportAddSec(3600);
  assert.strictEqual(dbg.reportMilestoneAt(dbg.reportDurSec()), 1, '人教分支到 1 小时');
  dbg.setTextbook('joinin');
  assert.ok(dbg.reportDurSec() >= 2 * 3600, '切回外研，累计还在');
});

test('返回键回原路：设置进来的回设置、首页进来的回首页', () => {
  fresh();
  dbg.reportAddSec(3600 + 10);
  dbg.goNav();
  const bar = dbg.navCards().find((c) => c.key === 'report').rect;
  dbg.tapAt(bar.x + bar.w / 2, bar.y + bar.h / 2);
  dbg.tapUp(bar.x + bar.w / 2, bar.y + bar.h / 2);
  dbg.goBack();
  assert.strictEqual(dbg.state(), 'nav', '首页进来应回首页，实际 ' + dbg.state());

  dbg.enterSettings();
  const rep = dbg.settingsGeom().report;
  dbg.tapAt(rep.x + rep.w / 2, rep.y + rep.h / 2);
  dbg.tapUp(rep.x + rep.w / 2, rep.y + rep.h / 2);
  assert.strictEqual(dbg.state(), 'report', '设置页点入口应进报告，实际 ' + dbg.state());
  dbg.goBack();
  assert.strictEqual(dbg.state(), 'settings', '设置进来应回设置，实际 ' + dbg.state());
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'REPORT_OK');
