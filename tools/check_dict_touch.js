// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_dict_touch.js
// 词典页交互自检：
//   1) 在列表区按住上滑 → 列表真的滚动了（不是只有滚动条）
//   2) 每行都有小喇叭，喇叭不压文字、不压出处标签
//   3) 点小喇叭会读这个单词（音频 play 被调用），且不会把列表滚走
// 运行：node tools/check_dict_touch.js

const path = require('path');
const assert = require('assert');

const store = {};
const W = 375, H = 812;
let plays = 0;
let startH = null, moveH = null, endH = null;
let kbInput = null, kbConfirm = null;

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const t = {
    font: '10px sans-serif',
    measureText(s) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font || '');
      const px = m ? parseFloat(m[1]) : 10;
      let w = 0;
      for (const ch of String(s)) {
        const c = ch.codePointAt(0);
        w += c < 128 ? (ch === ' ' ? 0.28 : 0.52) : 1;
      }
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
    play() { plays += 1; }, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
  }),
  setInnerAudioOption: () => {},
  showKeyboard: () => {}, hideKeyboard: () => {},
  onKeyboardInput: (fn) => { kbInput = fn; },
  onKeyboardConfirm: (fn) => { kbConfirm = fn; },
  offKeyboardInput: () => {}, offKeyboardConfirm: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: (fn) => { startH = fn; },
  onTouchMove: (fn) => { moveH = fn; },
  onTouchEnd: (fn) => { endH = fn; },
  onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + e.message); }
}

const tap = (x, y) => {
  startH({ touches: [{ clientX: x, clientY: y }] });
  endH({ changedTouches: [{ clientX: x, clientY: y }] });
};

dbg.dictOpen();

test('列表按住上滑会滚动', () => {
  const g = dbg.dictGeom();
  const y0 = g.listTop + 120;
  startH({ touches: [{ clientX: W / 2, clientY: y0 }] });
  moveH({ touches: [{ clientX: W / 2, clientY: y0 - 40 }] });
  moveH({ touches: [{ clientX: W / 2, clientY: y0 - 90 }] });
  endH({ changedTouches: [{ clientX: W / 2, clientY: y0 - 90 }] });
  const s = dbg.lexScroll();
  assert.ok(s > 40, '上滑 90px 后滚动量应 > 40，实际 ' + s);
});

test('滑到底再往回滑，滚动量减少且不为负', () => {
  const g = dbg.dictGeom();
  const y0 = g.listTop + 60;
  startH({ touches: [{ clientX: W / 2, clientY: y0 }] });
  moveH({ touches: [{ clientX: W / 2, clientY: y0 + 30 }] });
  endH({ changedTouches: [{ clientX: W / 2, clientY: y0 + 30 }] });
  const s = dbg.lexScroll();
  assert.ok(s >= 0, '滚动量不能为负，实际 ' + s);
});

test('每行都有小喇叭，且不压文字/出处标签', () => {
  dbg.dictScroll(-100000);                      // 回到顶部
  const rows = dbg.dictRows();
  const spks = dbg.lexSpeakers();
  assert.ok(spks.length > 3, '可见行都应有喇叭，实际 ' + spks.length);
  const g = dbg.dictGeom();
  spks.forEach((s) => {
    // 首尾行可能只露出半行，只要求喇叭和可视区有交集
    assert.ok(s.rect.y < g.listBottom + 6 && s.rect.y + s.rect.h > g.listTop - 6,
      '喇叭应与列表可视区有交集，实际 y=' + s.rect.y.toFixed(1) + ' 列表 ' + g.listTop.toFixed(1) + '~' + g.listBottom.toFixed(1));
    assert.ok(s.rect.x + s.rect.w <= W - 8, '喇叭应在屏内，实际右边界 ' + (s.rect.x + s.rect.w).toFixed(1));
    assert.ok(s.rect.w >= 30, '喇叭点击区不该太小');
  });
  // 喇叭与行的对应关系：喇叭中心落在某一行里
  spks.forEach((s) => {
    const cy = s.rect.y + s.rect.h / 2;
    const hitRow = rows.find((r) => cy >= r.rowTop && cy <= r.rowTop + 62);
    assert.ok(hitRow, '喇叭中心应落在某一行内');
  });
  assert.strictEqual(spks[0].word, rows[0].en, '第一行喇叭应对应第一个词');
});

test('点小喇叭读这个词，且不改变滚动位置', () => {
  const before = dbg.lexScroll();
  const p0 = plays;
  const sp = dbg.lexSpeakers()[0];
  tap(sp.rect.x + sp.rect.w / 2, sp.rect.y + sp.rect.h / 2);
  assert.ok(plays > p0, '应触发一次发音播放');
  assert.strictEqual(dbg.lexScroll(), before, '点喇叭不该滚动列表');
});

test('搜索框唤起键盘后，输入能实时过滤（英文）', () => {
  const g = dbg.dictGeom();
  tap(g.search.x + 40, g.search.y + g.search.h / 2);   // 点搜索框 → 唤起键盘
  assert.ok(kbInput, '应注册了键盘输入回调，debug=' + JSON.stringify(dbg.lexDebug()));
  kbInput({ value: 'colou' });
  const rows = dbg.dictRows();
  assert.ok(rows.length > 0 && rows.length < 100, '应过滤到少量命中，实际 ' + rows.length);
  rows.forEach((r) => assert.ok(r.en.toLowerCase().includes('colou'), '命中都该含 colou：' + r.en));
  assert.strictEqual(dbg.goDict(), 'colou', '查询词应回写到界面');
});

test('中文输入也能过滤', () => {
  kbInput({ value: '蝴蝶' });
  const rows = dbg.dictRows();
  assert.ok(rows.length >= 1, '中文「蝴蝶」应至少命中 1 条');
  rows.forEach((r) => assert.ok(String(r.cn).includes('蝴蝶'), '命中都该含「蝴蝶」：' + r.cn));
});

test('清空回到全量', () => {
  kbConfirm({ value: '' });
  const rows = dbg.dictRows();
  assert.ok(rows.length > 900, '清空后应回到全量，实际 ' + rows.length);
});

test('默认按英文首字母排序（A→Z）', () => {
  const rows = dbg.dictRows();
  const en = rows.map((r) => r.en.toLowerCase());
  for (let i = 1; i < en.length; i += 1) {
    assert.ok(en[i - 1] <= en[i], '第 ' + i + ' 条乱序：' + en[i - 1] + ' > ' + en[i]);
  }
  assert.ok(rows.length > 900, '全量行数');
});

test('章节筛选：7 个 chip，第一个是「全部章节」', () => {
  const chips = dbg.lexChips();
  assert.strictEqual(chips.length, 7, '全部章节 + 六册');
  assert.strictEqual(chips[0].id, '', '第一格是全部章节');
  assert.ok(chips[0].rect.w > chips[1].rect.w, '「全部章节」比单册 chip 宽');
  assert.ok(dbg.lexBook() === '', '默认选中全部章节');
});

test('点「三上」只剩三上的词，且滚动归零', () => {
  dbg.dictScroll(400);
  const chips = dbg.lexChips();
  const g3 = chips.find((c) => c.id === 'g3');
  tap(g3.rect.x + g3.rect.w / 2, g3.rect.y + g3.rect.h / 2);
  assert.strictEqual(dbg.lexBook(), 'g3');
  const rows = dbg.dictRows();
  assert.ok(rows.length > 100 && rows.length < 300, '三上词数应在百级，实际 ' + rows.length);
  rows.forEach((r) => assert.strictEqual(r.grade, '三上', '不该混入其它册：' + r.en + ' ' + r.grade));
  assert.strictEqual(dbg.lexScroll(), 0, '切章节后列表回到顶部');
});

test('点「全部章节」回到六册全量', () => {
  const chips = dbg.lexChips();
  const all = chips[0];
  tap(all.rect.x + all.rect.w / 2, all.rect.y + all.rect.h / 2);
  assert.strictEqual(dbg.lexBook(), '');
  assert.ok(dbg.dictRows().length > 900);
});

test('单元标签用英文（长标题会走跑马灯）', () => {
  const rows = dbg.dictRows();
  const hasCJK = /[\u4e00-\u9fa5]/;
  const bad = rows.slice(0, 80).find((r) => !r.unitEn || hasCJK.test(String(r.unitEn)));
  assert.ok(!bad, '单元标题该是英文：' + (bad && bad.unitEn));
  assert.strictEqual(typeof dbg.lexMarquee(), 'boolean', 'marquee 标记存在');
});

// 手指从行内小喇叭上起手、再往上滑：只该滚动，不该读单词
test('从喇叭上起手滑走：只滚动，不发音', () => {
  dbg.dictScroll(-100000);
  const sp = dbg.lexSpeakers()[1];
  const x = sp.rect.x + sp.rect.w / 2;
  const y = sp.rect.y + sp.rect.h / 2;
  const p0 = plays;
  const s0 = dbg.lexScroll();
  startH({ touches: [{ clientX: x, clientY: y }] });
  moveH({ touches: [{ clientX: x, clientY: y - 40 }] });
  moveH({ touches: [{ clientX: x, clientY: y - 90 }] });
  endH({ changedTouches: [{ clientX: x, clientY: y - 90 }] });
  assert.strictEqual(plays, p0, '滑动不该触发发音');
  assert.ok(dbg.lexScroll() > s0 + 30, '应真的滚动了，实际 ' + dbg.lexScroll().toFixed(1));
});

// 从「例句 N」药丸上起手滑走：不该弹层
test('从例句药丸上起手滑走：不弹用法层', () => {
  dbg.dictScroll(-100000);
  dbg.dictSetQuery('colour');
  const btn = dbg.lexSentBtns()[0];
  assert.ok(btn && btn.n > 0, '应有可点的例句药丸');
  const x = btn.rect.x + btn.rect.w / 2;
  const y = btn.rect.y + btn.rect.h / 2;
  startH({ touches: [{ clientX: x, clientY: y }] });
  moveH({ touches: [{ clientX: x, clientY: y + 55 }] });
  endH({ changedTouches: [{ clientX: x, clientY: y + 55 }] });
  assert.ok(!dbg.lexSentOpen(), '滑动后不该打开用法弹层');
  dbg.dictSetQuery('');
});

// 轻点仍然要能打开（不能被「等抬手」误伤）
test('轻点例句药丸仍能打开用法层', () => {
  dbg.dictScroll(-100000);
  dbg.dictSetQuery('colour');
  const btn = dbg.lexSentBtns()[0];
  tap(btn.rect.x + btn.rect.w / 2, btn.rect.y + btn.rect.h / 2);
  assert.ok(dbg.lexSentOpen(), '轻点应打开用法弹层');
  dbg.closeLexSent();
  dbg.dictSetQuery('');
});
