// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_nav.js
// 首页（导航页）自检：听音两玩 + 年级册次 + 单元标题一页直达，点单元才进八种练习
//   1) 首页卡片 = 字母掉落 / 字母连珠 + 当前册的全部单元，顺序与册数据一致
//   2) 卡片互不重叠、都在屏内、不压标题与副标
//   3) 6 个册次 chip 顺序正确、在单元卡上方
//   4) 点 chip 只切册不跳页，单元卡随之换成该册的单元
//   5) 点单元 → 进入该单元的「选择练习模式」页（spellMode）
//   6) 模式页里点「单词拼写」→ spellConfig，选单元这套流程没被改坏
//   7) 点「字母连珠」到 ballConfig，返回键回首页
// 运行：node tools/check_nav.js

const path = require('path');
const assert = require('assert');

// 这里测的是「已经用起来的老用户」的首页：预置「教材已问过」，避免首次引导弹层挡住点击。
const store = { letterdrop_tb_asked: 1 };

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

const { BOOKS } = require(path.join(__dirname, '..', 'data', 'book_index.js'));
const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;

assert.ok(dbg, 'game.js 应导出 __debug');
assert.ok(dbg.navCards, '应导出 __debug.navCards()');
assert.ok(dbg.bookChips, '应导出 __debug.bookChips()');

const W = 375, H = 812;
const BOOK_IDS = ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6'];

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

function tapRect(rect) {
  const x = rect.x + rect.w * 0.35;
  const y = rect.y + rect.h / 2;
  dbg.tapAt(x, y);
  dbg.tapUp(x, y);
}

test('首页 = 听音两卡 + 全部单元 + 当前册各单元 + 左上词典窄按钮', () => {
  dbg.goNav();
  const cards = dbg.navCards();
  const units = BOOKS[dbg.navBook()].chapters;
  const practice = cards.filter((c) => c.key !== 'dict' && c.key !== 'today');
  assert.strictEqual(practice.length, 2 + units.length + 2, '应 ' + (2 + units.length + 2) + ' 张练习卡（含全部单元+听音辨音），实际 ' + practice.length);
  assert.deepStrictEqual(practice.slice(0, 2).map((c) => c.key), ['dot', 'ball']);
  assert.deepStrictEqual(practice.slice(2).map((c) => c.id), units.map((u) => u.id).concat(['all', '__minpair']),
    '单元顺序 = 册数据顺序 + 全部单元 + 听音辨音（末两张）');
  assert.ok(practice.slice(2).every((c) => c.key === 'unit'), '后端卡片都应是单元卡');
  const dicts = cards.filter((c) => c.key === 'dict');
  assert.strictEqual(dicts.length, 1, '首页应恰有 1 个词典入口');
  const todayBars = cards.filter((c) => c.key === 'today');
  assert.strictEqual(todayBars.length, 1, '首页应恰有 1 个「今日学习」条');
  assert.ok(Math.abs(todayBars[0].rect.y - dicts[0].rect.y) <= 1, '词典按钮应与今日学习条同一行');
  assert.ok(dicts[0].rect.x + dicts[0].rect.w <= todayBars[0].rect.x, '词典应在今日学习条左侧');
  assert.ok(dicts[0].rect.h >= 40 && dicts[0].rect.h <= 52, '词典按钮高应与今日条一致（细条高），实际 ' + dicts[0].rect.h);
  assert.ok(dicts[0].rect.w >= 48 && dicts[0].rect.w <= 64, '词典应为窄按钮，实际 ' + dicts[0].rect.w);
  assert.ok(todayBars[0].rect.y <= Math.min.apply(null, cards.map((c) => c.rect.y)) + 0.5, '今日学习条应是页面第一块（紧跟标题副标）');
  assert.ok(todayBars[0].rect.h >= 40 && todayBars[0].rect.h <= 52, '今日学习条应为细条 40~52，实际 ' + todayBars[0].rect.h);
  const maxUnitBottom = Math.max(...practice.map((c) => c.rect.y + c.rect.h));
  assert.ok(todayBars[0].rect.y >= H * 0.13, '今日条应在标题副标下方');
  assert.ok(dicts[0].rect.y + dicts[0].rect.h <= Math.min(...practice.map((c) => c.rect.y)), '练习卡都应排在这条下方');
});

test('按钮等高：找字母 / 单元同一高度，且高度随单元行数反解', () => {
  dbg.goNav();
  const cards = dbg.navCards();
  const hs = cards.filter((c) => c.key !== 'today' && c.key !== 'dict')
    .map((c) => Math.round(c.rect.h));   // 今日条与词典窄按钮不参与「按钮等高」
  assert.ok(hs.every((h) => h === hs[0]), '三类按钮应等高，实际 ' + hs.join('/'));
  assert.ok(hs[0] >= 40 && hs[0] <= 112, '按钮高应在 40~112，实际 ' + hs[0]);
  const chips = dbg.bookChips();
  chips.forEach((c) => assert.ok(Math.round(c.rect.h) < hs[0], '年级 chip 不该跟着变高'));
  // 词典窄按钮与今日条并排、互不重叠
  const dictR = cards.find((c) => c.key === 'dict').rect;
  const todayR = cards.find((c) => c.key === 'today').rect;
  assert.ok(dictR.x + dictR.w <= todayR.x, '词典与今日条不该重叠');
  // 页面要按单元数量撑满：加了「全部单元」后每册都是 7~8 张卡（4 行），两颗册都该铺到底
  const h7 = hs[0];
  const chip = dbg.bookChips()[1];               // 三下
  dbg.tapAt(chip.rect.x + chip.rect.w / 2, chip.rect.y + chip.rect.h / 2);
  dbg.tapUp(chip.rect.x + chip.rect.w / 2, chip.rect.y + chip.rect.h / 2);
  const h6 = dbg.navCards().filter((c) => c.key !== 'today' && c.key !== 'dict')[0].rect.h;
  assert.ok(Math.abs(h6 - h7) <= 2, '两册都是 4 行（含全部单元），按钮高度应基本一致（' + h6 + ' vs ' + h7 + '）');
  const bottom = Math.max(...dbg.navCards().map((c) => c.rect.y + c.rect.h));
  // 首页不再「反解按钮高度撑满到底」：按钮是固定舒适高，空白留在页面底部。
  // 首页最底下是「今日学习」条：内容可以一直排到安全区上沿，但绝不能越界。
  const gapBottom = H - bottom;
  // 词典窄按钮上移到今日条左侧后，网格下方不再有整行按钮，底部留白会大一些（不越界即可）
  assert.ok(gapBottom >= 0 && gapBottom <= 230,
    '底部留白应在 0~230（不越界），实际 ' + gapBottom.toFixed(1) + 'px');
  assert.ok(bottom <= H - 34 + 0.5, '今日学习条不该越过底部安全区（CONTENT_BOTTOM = H-34），实际 bottom ' + bottom.toFixed(1));
  const firstBtn = dbg.navCards().filter((c) => c.key !== 'today' && c.key !== 'dict')[0];
  assert.ok(firstBtn.rect.h <= 76, '按钮不该再被反解撑大（>76），实际 ' + firstBtn.rect.h);
});

test('卡片互不重叠、都在屏内、不压标题与副标', () => {
  const cards = dbg.navCards();
  cards.forEach((c) => {
    const tag = c.id || c.key;
    assert.ok(c.rect.x >= 0 && c.rect.x + c.rect.w <= W + 0.01, tag + ' 横向出界');
    // 副标在 0.122H，今日条紧贴其下（0.138H 起），其余卡都在它下面
    assert.ok(c.rect.y > H * 0.13, tag + ' 压到标题或副标（y=' + c.rect.y.toFixed(1) + '）');
    assert.ok(c.rect.y + c.rect.h <= H * 0.985, tag + ' 竖向出界（bottom=' + (c.rect.y + c.rect.h).toFixed(1) + '）');
    assert.ok(c.rect.w > (c.key === 'dict' ? 48 : 60) && c.rect.h >= 36, tag + ' 卡太小，点不中');
  });
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i].rect, b = cards[j].rect;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!overlap, (cards[i].id || cards[i].key) + ' 与 ' + (cards[j].id || cards[j].key) + ' 重叠');
    }
  }
});

// 错词本 / 认读闪卡都不吃 chapterId，入口统一收在学习记录页底部，首页不再各占一条次级条：
// 首页只有「今日学习」一条（右侧嵌「复习 N」pill），同一个「复习」概念不重复出现。
test('首页不再有错词本 / 认读闪卡次级条，入口收进学习记录页', () => {
  dbg.goNav();
  const cards = dbg.navCards();
  assert.strictEqual(cards.filter((c) => c.key === 'progress').length, 0, '首页不应再有错词本次级条');
  assert.strictEqual(cards.filter((c) => c.key === 'flash').length, 0, '首页不应再有认读闪卡次级条');
  assert.strictEqual(cards.filter((c) => c.key === 'today').length, 1, '首页应恰有 1 个「今日学习」条');
  // 今日条下面紧接着就是「找字母」行，不再插一排次级条
  const today = cards.find((c) => c.key === 'today');
  const firstFind = Math.min.apply(null, cards.filter((c) => c.key === 'dot' || c.key === 'unit').map((c) => c.rect.y));
  assert.ok(firstFind - (today.rect.y + today.rect.h) <= 40,
    '今日条与「找字母」行之间不该再夹一排入口，实际间隔 ' + (firstFind - (today.rect.y + today.rect.h)).toFixed(1));
  // 学习记录页底部三颗按钮：错词本 / 认读闪卡 / 分享周报
  dbg.enterToday();
  const g = dbg.todayGeom();
  assert.ok(g.review && g.flash && g.share, '学习记录页底部应有三颗按钮');
  assert.ok(g.review.x + g.review.w <= g.flash.x + 0.5, '错词本在左、闪卡居中');
  assert.ok(g.flash.x + g.flash.w <= g.share.x + 0.5, '闪卡在分享周报左侧');
  assert.ok(Math.abs(g.review.w - g.flash.w) <= 0.5 && Math.abs(g.flash.w - g.share.w) <= 0.5, '三颗按钮应等宽');
  dbg.goNav();
});


test('6 个册次 chip 顺序正确、在单元卡上方', () => {
  const chips = dbg.bookChips();
  assert.strictEqual(chips.length, 6, '应 6 个 chip，实际 ' + chips.length);
  assert.deepStrictEqual(chips.map((c) => c.id), BOOK_IDS, '册次顺序：' + chips.map((c) => c.id).join(','));
  chips.forEach((c) => assert.ok(c.rect.h >= 26, c.id + ' chip 太矮'));
  for (let i = 1; i < chips.length; i++) {
    assert.ok(chips[i].rect.x >= chips[i - 1].rect.x + chips[i - 1].rect.w, 'chip 重叠');
  }
  const firstUnit = dbg.navCards().find((c) => c.key === 'unit');
  assert.ok(chips[0].rect.y + chips[0].rect.h <= firstUnit.rect.y, 'chip 应排在单元卡上方');
});

test('点 chip 只切册不跳页，单元卡换成该册的单元', () => {
  dbg.goNav();
  const chips = dbg.bookChips();
  const target = chips[3];                       // 四年级下册：6 个单元
  dbg.tapAt(target.rect.x + target.rect.w / 2, target.rect.y + target.rect.h / 2);
  dbg.tapUp(target.rect.x + target.rect.w / 2, target.rect.y + target.rect.h / 2);
  assert.strictEqual(dbg.state(), 'nav', '点 chip 不应跳页，实际 ' + dbg.state());
  assert.strictEqual(dbg.navBook(), target.id, '册次应切到 ' + target.id);
  const units = dbg.navCards().filter((c) => c.key === 'unit');
  assert.deepStrictEqual(units.map((c) => c.id), BOOKS[target.id].chapters.map((u) => u.id).concat(['all', '__minpair']),
    '单元卡应换成新册的单元（末两张是全部单元、听音辨音）');
  // 存储按教材分开记：{ joinin: 'g3', pep: 'p3' }
  const bkRaw = store.letterdrop_book;
  const bkObj = (typeof bkRaw === 'string') ? JSON.parse(bkRaw || '{}') : (bkRaw || {});
  const bkVal = (bkObj && typeof bkObj === 'object') ? (bkObj[target.id.charAt(0) === 'p' ? 'pep' : 'joinin'] || bkObj.joinin) : bkObj;
  assert.strictEqual(bkVal, target.id, '切册应写进本地存储，下次进来还是这本');
});

test('375 屏册次一屏放得下（不滚动），窄屏才允许横滑', () => {
  dbg.goNav();
  const chips = dbg.bookChips();
  assert.strictEqual(chips.length, 6);
  chips.forEach((c, i) => {
    assert.ok(c.rect.x >= 0 && c.rect.x + c.rect.w <= W + 0.01, '第 ' + i + ' 个 chip 出屏：' + c.rect.x.toFixed(1));
  });
  const scroll = dbg.chipScroll();
  assert.strictEqual(scroll.max, 0, '375 屏不应产生滚动量，实际 ' + scroll.max);
  assert.strictEqual(scroll.x, 0);
});

test('点单元进入该单元的练习模式页', () => {
  dbg.goNav();
  const chips = dbg.bookChips();
  dbg.tapAt(chips[0].rect.x + chips[0].rect.w / 2, chips[0].rect.y + chips[0].rect.h / 2); // 三上（内置，不依赖分包）
  const unit = dbg.navCards().find((c) => c.key === 'unit');
  tapRect(unit.rect);
  assert.strictEqual(dbg.state(), 'spellMode', '点单元应进 spellMode，实际 ' + dbg.state());
  assert.strictEqual(dbg.spellChapter(), unit.id, '当前单元应是 ' + unit.id + '，实际 ' + dbg.spellChapter());
});

test('模式页里点「单词拼写」仍进 spellConfig', () => {
  dbg.goNav();
  const chips = dbg.bookChips();
  dbg.tapAt(chips[0].rect.x + chips[0].rect.w / 2, chips[0].rect.y + chips[0].rect.h / 2);
  const unit = dbg.navCards().find((c) => c.key === 'unit');
  tapRect(unit.rect);
  assert.strictEqual(dbg.state(), 'spellMode');
  const card = dbg.spellModeCards().find((c) => c.mode === 'spell');
  assert.ok(card, '模式页应有「单词拼写」卡');
  tapRect(card.rect);
  assert.strictEqual(dbg.state(), 'spellConfig', '应进 spellConfig，实际 ' + dbg.state());
});

test('点「字母点点」到 dotConfig，返回键回首页，选时长能开局', () => {
  dbg.goNav();
  const d = dbg.navCards().find((x) => x.key === 'dot');
  assert.ok(d, '首页应有「字母点点」卡');
  dbg.tapAt(d.rect.x + d.rect.w / 2, d.rect.y + d.rect.h / 2);
  assert.strictEqual(dbg.state(), 'dotConfig', '应到 dotConfig，实际 ' + dbg.state());
  dbg.goBack();
  assert.strictEqual(dbg.state(), 'nav', '返回应回首页，实际 ' + dbg.state());
  dbg.dotStart(30000);
  assert.strictEqual(dbg.state(), 'dotMode', '选时长开始后应进 dotMode，实际 ' + dbg.state());
  const st = dbg.dotState();
  assert.ok(st && st.n > 0, '开局屏幕应有字母，实际 ' + (st && st.n));
  dbg.goNav();
});
test('点「字母连珠」到 ballConfig，其返回键回首页', () => {
  dbg.goNav();
  const d = dbg.navCards().find((x) => x.key === 'ball');
  dbg.tapAt(d.rect.x + d.rect.w / 2, d.rect.y + d.rect.h / 2);
  assert.strictEqual(dbg.state(), 'ballConfig', '应到 ballConfig，实际 ' + dbg.state());
  dbg.goBack();
  assert.strictEqual(dbg.state(), 'nav', '返回应回首页，实际 ' + dbg.state());
});

test('源码里不再有「找字母」中转页', () => {
  const src = require('fs').readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  assert.ok(!/function drawHome/.test(src), 'drawHome 应已删除');
  assert.ok(!/state === 'home/.test(src), '不应再有 home 状态分支');
});

// 每日复习闭环：到期错词在首页今日条右侧出现「复习 N」入口，点一下直接开练，练完回首页
test('到期错词：今日条出现「复习 N」pill，点击直达复习，练完回首页', () => {
  const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));
  progress.clearAll();                                   // 从干净状态起，避免受别的用例影响
  progress.recordWrong('g3', 'apple', '苹果');
  progress.recordWrong('g3', 'bird', '鸟');
  dbg.goNav();
  const cards = dbg.navCards();
  const pill = cards.find((c) => c.key === 'review');
  const today = cards.find((c) => c.key === 'today');
  assert.ok(pill, '有到期错词时首页应有「复习 N」pill');
  assert.ok(today, '今日学习条应始终存在');
  // pill 落在今日条内（整条仍是进详情的入口，pill 是条内嵌的关键按钮）
  assert.ok(pill.rect.x >= today.rect.x && pill.rect.x + pill.rect.w <= today.rect.x + today.rect.w,
    'pill 应横向落在今日条内');
  assert.ok(pill.rect.y >= today.rect.y && pill.rect.y + pill.rect.h <= today.rect.y + today.rect.h,
    'pill 应纵向落在今日条内');
  assert.ok(pill.rect.h >= 22 && pill.rect.h <= today.rect.h, 'pill 高度应小于今日条，实际 ' + pill.rect.h);
  // 点 pill 直接进复习，而不是进今日详情
  tapRect(pill.rect);
  assert.strictEqual(dbg.state(), 'spell', '点 pill 应直接进复习（spell），实际 ' + dbg.state());
  assert.strictEqual(dbg.sightState().listLen, 2, '复习词数应等于到期错词数');
  // 两个词都练完 → 先进结算页（星级），点「返回」才回首页（reviewFrom='nav'）
  dbg.nextWord();
  dbg.nextWord();
  assert.strictEqual(dbg.state(), 'settle', '复习练完应先进结算页，实际 ' + dbg.state());
  const sg = dbg.settleGeom();
  assert.strictEqual(sg.next, 'nav', '首页进的复习，结算页返回应回首页');
  tapRect(sg.back);
  assert.strictEqual(dbg.state(), 'nav', '结算页返回应回首页，实际 ' + dbg.state());
  progress.clearAll();                                   // 收尾，别把错词留给后面的用例
});

// 没有到期错词时不该出现复习入口（避免 0 个词的死按钮）
test('没有到期错词：首页不出现「复习」pill', () => {
  const progress = require(path.join(__dirname, '..', 'utils', 'progress.js'));
  progress.clearAll();
  dbg.goNav();
  const pill = dbg.navCards().find((c) => c.key === 'review');
  assert.ok(!pill, '没有到期错词时不应显示复习 pill');
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'NAV_OK');
process.exit(failed ? 1 : 0);

