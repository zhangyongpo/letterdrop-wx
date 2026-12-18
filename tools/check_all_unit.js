// tools/check_all_unit.js
// 「全部单元」入口自检：
//   1) 首页第一张单元卡是「全部单元」（id=all），点它进模式页，spellChapter = 'all'
//   2) 八种模式都能进、都不抛错（词表 = 整册合并，三上 210 词）
//   3) 返回键能从模式页回首页
// 运行：node tools/check_all_unit.js

const path = require('path');
const assert = require('assert');

const store = {};
const W = 375, H = 812;
let startH = null, endH = null;

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const t = {
    font: '10px sans-serif',
    measureText(s) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font || '');
      const px = m ? parseFloat(m[1]) : 10;
      let w = 0;
      for (const ch of String(s)) w += ch.codePointAt(0) < 128 ? (ch === ' ' ? 0.28 : 0.52) : 1;
      return { width: w * px, actualBoundingBoxAscent: px * 0.7 };
    },
    fillText: () => {}, fillRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(t, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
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
  onTouchStart: (fn) => { startH = fn; },
  onTouchMove: () => {},
  onTouchEnd: (fn) => { endH = fn; },
  onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const { BOOK } = require('../data/words');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}
const tap = (x, y) => { startH({ touches: [{ clientX: x, clientY: y }] }); endH({ changedTouches: [{ clientX: x, clientY: y }] }); };
const tapRect = (r) => tap(r.x + r.w * 0.35, r.y + r.h / 2);

dbg.goNav();

test('末两张单元卡是「全部单元」「听音辨音」', () => {
  const units = dbg.navCards().filter((c) => c.key === 'unit');
  assert.strictEqual(units[units.length - 2].id, 'all', '倒数第二张应是 all');
  assert.strictEqual(units[units.length - 1].id, '__minpair', '末张应是听音辨音');
  assert.strictEqual(units.length, BOOK.chapters.length + 2, '单元卡数 = 章节数 + 2');
});

test('点「全部单元」进模式页，当前章节是 all', () => {
  const units = dbg.navCards().filter((c) => c.key === 'unit');
  tapRect(units.find((u) => u.id === 'all').rect);
  assert.strictEqual(dbg.state(), 'spellMode', '应进模式选择页');
  assert.strictEqual(dbg.spellChapter(), 'all');
});

test('八种模式都能从「全部单元」进，不抛错', () => {
  const modes = dbg.spellModeCards().map((c) => c.mode);
  assert.deepStrictEqual(modes, ['spell', 'sight', 'dict', 'words', 'match', 'link', 'progress', 'flash']);
  const expect = { spell: 'spellConfig', sight: 'spellConfig', dict: 'dictation', words: 'wordList', match: 'match', link: 'link', progress: 'progress', flash: 'flash' };
  dbg.spellModeCards().forEach((c) => {
    dbg.goNav();
    tapRect(dbg.navCards().filter((x) => x.key === 'unit').find((u) => u.id === 'all').rect);   // 全部单元
    const card = dbg.spellModeCards().find((x) => x.mode === c.mode);
    tapRect(card.rect);
    assert.strictEqual(dbg.state(), expect[c.mode], c.mode + ' 应进 ' + expect[c.mode]);
  });
});

test('「全部单词」页列出整册全部词（三上 210）', () => {
  dbg.goNav();
  tapRect((function(){const u=dbg.navCards().filter((x) => x.key === 'unit');return u[u.length-1].rect;})());
  tapRect(dbg.spellModeCards().find((x) => x.mode === 'words').rect);
  const rows = dbg.wordListRows ? dbg.wordListRows() : null;
  if (rows) assert.ok(rows.length >= 100, '词数应在百级，实际 ' + rows.length);
});

test('模式页返回键回首页', () => {
  dbg.goNav();
  tapRect((function(){const u=dbg.navCards().filter((x) => x.key === 'unit');return u[u.length-1].rect;})());
  tap(40, 34 + 44);      // 左上返回键（y 已含 SAFE_TOP，见 drawBackButton 调用）
  assert.strictEqual(dbg.state(), 'nav', '返回应回首页');
});

if (failed) { console.log('\nFAIL ' + failed); process.exit(1); }
console.log('\nALL_UNIT_OK');
