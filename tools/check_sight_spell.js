// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_sight_spell.js
// 「拼写 · 整体认读」自检（纯 Node）：
//   词池 = 610 条「块拼得出来的词」（95 条规则失效词 + 528 条音图可切词），都有中文；
//   候选按读音块分块（块内保序、块级打乱）；按块点完能拼对；再点一次能撤回；点错顺序不崩。
// 运行：node tools/check_sight_spell.js

const path = require('path');
const assert = require('assert');

const store = {};
let painted = [];

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: (t, x, y) => { painted.push({ t: String(t), x: x, y: y }); },
    fillRect: () => {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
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
  showShareMenu: () => {}, onShareMenu() {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const sight = require(path.join(__dirname, '..', 'utils', 'sight.js'));
const ALL = sight.allWords();

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

test('入口存在，词池 = 全库可块拼词', () => {
  assert.ok(typeof dbg.startSightSpell === 'function', 'game.js 没导出 startSightSpell');
  dbg.startSightSpell();
  const st = dbg.sightState();
  assert.strictEqual(st.sightMode, true, '没进认读模式');
  assert.strictEqual(st.listLen, ALL.length, '词池应为 ' + ALL.length + ' 条，实际 ' + st.listLen);
  assert.ok(ALL.length > 600, '词池太小，音图可切词没并进来：' + ALL.length);
});

test('词池里的词都有中文释义（弹框不会空）', () => {
  const list = dbg.sightWords();
  assert.strictEqual(list.length, ALL.length, '词表长度不对');
  const miss = list.filter((w) => !w.cn).map((w) => w.en);
  assert.deepStrictEqual(miss, [], '缺中文: ' + miss.join(','));
});

test('可切词也进了词池（school / eraser / picture / classroom）', () => {
  const set = new Set(ALL);
  ['school', 'eraser', 'picture', 'classroom'].forEach((w) => {
    assert.ok(set.has(w), w + ' 没进认读词池');
    assert.ok(sight.chunksOf(w), w + ' 取不到读音块');
    assert.ok(!sight.has(w), w + ' 不该同时是整词（两层数据重叠）');
  });
  assert.deepStrictEqual(sight.chunksOf('school'), ['s', 'ch', 'oo', 'l'], 'school 块不对');
  assert.deepStrictEqual(sight.chunksOf('mother'), ['mo', 'ther'], 'mother 应走人工认读体');
});

test('全单字母块的词也能进认读池（按单元练，let / in 要能练）', () => {
  assert.ok(sight.hasChunks('let'), 'let 应进池');
  assert.ok(sight.hasChunks('in'), 'in 应进池');
  assert.deepStrictEqual(sight.chunksOf('let'), ['le', 't'], 'let 应按逐字母分块');
  assert.ok(new Set(ALL).has('let'), 'let 应出现在词池里');
});

test('候选按读音块分块，块内字母保序、下标连续', () => {
  dbg.startSightSpell();
  dbg.setSightLevel(0);
  let checked = 0;
  for (let n = 0; n < ALL.length; n++) {
    const st = dbg.sightState();
    if (!st.sightMode) break;
    const chunks = sight.chunksOf(st.word);
    assert.ok(chunks, st.word + ' 取不到读音块');
    assert.strictEqual(st.blocks.length, chunks.length, st.word + ' 块数不对');
    const pool = st.blocks.map((b) => b.u).slice().sort().join('|');
    const want = chunks.slice().sort().join('|');
    assert.strictEqual(pool, want, st.word + ' 块内容与切分表不一致');
    st.blocks.forEach((b) => {
      for (let i = 1; i < b.idxs.length; i++) {
        assert.strictEqual(b.idxs[i], b.idxs[i - 1] + 1, st.word + ' 块 ' + b.u + ' 下标不连续');
      }
    });
    checked += 1;
    dbg.nextWord();
  }
  assert.strictEqual(checked, ALL.length, '只检查到 ' + checked + ' 个词');
});

test('按词序点块能拼对', () => {
  dbg.startSightSpell();
  dbg.setSightLevel(0);
  let ok = 0;
  const n = Math.min(40, ALL.length);
  for (let i = 0; i < n; i++) {
    const st = dbg.sightState();
    if (!st.sightMode) break;
    const chunks = sight.chunksOf(st.word);
    chunks.forEach((t) => {
      // 每步都重新取快照：同一个词可能有重复块（restaurant = r|e|s|t|au|r|a|n|t）
      const cur = dbg.sightState();
      const bi = cur.blocks.findIndex((b) => b.u === t && !b.selected);
      assert.ok(bi >= 0, st.word + ' 找不到块 ' + t);
      dbg.tapBlock(bi);
    });
    assert.strictEqual(dbg.sightState().solved, true, st.word + ' 按序点完没拼对');
    ok += 1;
    dbg.nextWord();
  }
  assert.strictEqual(ok, n, '只验证了 ' + ok + ' 个词');
});

test('再点一次同一块 = 整块撤回', () => {
  dbg.startSightSpell();
  dbg.tapBlock(0);
  assert.ok(dbg.sightState().order.length > 0, '点块没填进去');
  dbg.tapBlock(0);
  const back = dbg.sightState();
  assert.strictEqual(back.order.length, 0, '再点没撤回');
  assert.strictEqual(back.blocks[0].selected, false, '块没取消选中');
});

test('先点最后一块不会误判为拼对', () => {
  dbg.startSightSpell();
  dbg.setSightLevel(0);
  let tested = 0;
  for (let n = 0; n < 30 && tested < 5; n++) {
    const st = dbg.sightState();
    if (!st.sightMode) break;
    if (st.blocks.length >= 2) {
      dbg.tapBlock(st.blocks.length - 1);
      assert.strictEqual(dbg.sightState().solved, false, st.word + ' 顺序错了却判对');
      tested += 1;
    }
    dbg.nextWord();
  }
  assert.ok(tested > 0, '没找到多块词做验证');
});

test('普通章节拼写不走块模式', () => {
  dbg.startSightSpell();
  assert.strictEqual(dbg.sightState().sightMode, true, '前置状态不对');
  dbg.startChapterSpell('all', 'listen');
  assert.strictEqual(dbg.sightState().sightMode, false, '普通拼写被带进了认读模式');
});

test('多字母的读音块画成一个整体（字母都落在同一块矩形里）', () => {
  dbg.startSightSpell();
  dbg.setSightLevel(0);
  let tested = 0;
  for (let n = 0; n < 40 && tested < 5; n++) {
    const st = dbg.sightState();
    if (!st.sightMode) break;
    const multi = st.blocks.filter((b) => b.u.length > 1);
    if (multi.length) {
      painted = [];
      dbg.drawSpellNow();
      const rects = dbg.blockRects();
      assert.strictEqual(rects.length, st.blocks.length, st.word + ' 块矩形数量不对');
      rects.forEach((r) => {
        const b = st.blocks[r.bi];
        const lettersIn = painted.filter((p) => p.t.length === 1 && b.u.indexOf(p.t) >= 0 &&
          p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
        assert.ok(lettersIn.length >= b.u.length, st.word + ' 块 ' + b.u + ' 的字母没画在同一块里');
      });
      const r0 = rects.find((r) => st.blocks[r.bi].u.length > 1);
      const b0 = st.blocks[r0.bi];
      // 只在 r0 这块矩形内部取字母，并按 x 排序——同一个字母（如 e）在别的块里也出现，不能用全局 find
      const inBox = painted
        .filter((p) => p.t.length === 1 && p.x >= r0.x && p.x <= r0.x + r0.w && p.y >= r0.y && p.y <= r0.y + r0.h)
        .sort((a, b) => a.x - b.x);
      assert.strictEqual(inBox.length, b0.u.length, st.word + ' 块 ' + b0.u + ' 内部字母数不对：' + inBox.map((p) => p.t).join(''));
      const xs = inBox.map((p) => p.x);
      for (let i = 1; i < xs.length; i++) {
        assert.ok(Math.abs(xs[i] - xs[i - 1]) < r0.h, st.word + ' 块 ' + b0.u + ' 的字母没连在一起');
      }
      tested += 1;
    }
    dbg.nextWord();
  }
  assert.ok(tested > 0, '没找到多字母块');
});

test('输入栏（四线格作答区）按块隔离：答对前看得见切分', () => {
  // 挑一个块数 >= 3 的词，按块顺序点满两块，看边界是否落在块与块之间
  let picked = null;
  for (let n = 0; n < 40; n++) {
    const st = dbg.sightState();
    if (!st.sightMode) break;
    if (st.blocks.length >= 3) { picked = st; break; }
    dbg.nextWord();
  }
  assert.ok(picked, '没找到块数 >= 3 的词');
  dbg.setSightLevel(0);
  const st0 = dbg.sightState();
  const b0 = st0.blocks[0];
  const b1 = st0.blocks[1];
  dbg.tapBlock(0);
  dbg.tapBlock(1);
  dbg.drawSpellNow();
  const starts = dbg.inputStarts();
  const expect = b0.u.length;          // 第 1 块最后一个字母之后，就是第 2 块的起点
  assert.deepStrictEqual(starts, [expect],
    st0.word + ' 输入栏块边界不对：期望 ' + expect + '，实际 ' + JSON.stringify(starts) +
    '（' + b0.u + '·' + b1.u + '）');
});

test('普通拼写模式的输入栏不隔离', () => {
  dbg.startChapterSpell('u1');          // 普通拼写（不走块模式）
  const st = dbg.sightState();
  assert.ok(!st.sightMode, '应进入普通拼写模式');
  dbg.tapBlock(0);
  dbg.drawSpellNow();
  assert.deepStrictEqual(dbg.inputStarts(), [], '普通拼写不该有块边界');
});

test('点开中文后，释义在按钮上方一排，且不压候选块', () => {
  dbg.startSightSpell();
  dbg.setSightLevel(1);
  dbg.toggleCn && dbg.toggleCn();
  painted = [];
  dbg.drawSpellNow();
  const st = dbg.cnState();
  assert.ok(st.show, '中文应已展开');
  const m = painted.find((p) => p.t === st.meaning);
  assert.ok(m, '没画释义');
  assert.ok(m.y < st.btn.y, '释义应在按钮上方');
  assert.ok(st.btn.y - m.y <= 34, '释义应紧贴按钮上方一排，实际差 ' + (st.btn.y - m.y));
  const rects = dbg.blockRects();
  const lowest = rects.reduce((a, r) => Math.max(a, r.y + r.h), 0);
  assert.ok(m.y - 12 > lowest, '释义压到候选块了：释义 y=' + m.y + '，块最低边 ' + lowest);
  dbg.toggleCn && dbg.toggleCn();
});

console.log('');
console.log(failed ? 'FAIL ' + failed : 'SIGHT_SPELL_OK');
process.exit(failed ? 1 : 0);


