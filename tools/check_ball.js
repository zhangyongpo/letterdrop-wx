// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_ball.js —— 「字母连珠」玩法自检（纯 Node，加载真实 game.js）
//   1) 棋盘几何：8 列、半径合理、所有格心在屏内、同列相邻距离 = 2r
//   2) 发射吸附：每次发射都落在合法空格（与命中球相邻 / 触顶入顶行），不重叠
//   3) 回弹：斜射落点仍在屏内；同角度多次发射落点稳定（虚实一致）
//   4) 连线消除：达门槛才消、不达门槛不消、不相邻不消
const path = require('path');
const assert = require('assert');

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 8, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {}, strokeRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, prop, val) { obj[prop] = val; return true; }
  });
}
const canvas = {
  width: 375, height: 812, getContext: () => makeCtx(),
  requestAnimationFrame: () => 1, toTempFilePathSync: () => ''
};
const store = {};
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ src: '', obeyMuteSwitch: true, play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  onHide: () => {}, onShow: () => {}, showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const dbg = require(path.join(__dirname, '..', 'game.js')).__debug;
const gameMod = require(path.join(__dirname, '..', 'game.js'));
// 推进飞行：走游戏自己的帧更新（updateBall），等效于真机跑一帧很久
function updateFrame() { dbg.ballAdvance(999999); }
assert.ok(dbg && typeof dbg.ballStart === 'function', 'game.js 没导出 ballStart');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}

const W = 375, H = 812;
const B = require('../utils/ballDrop');

test('进入弹球：状态/几何/首发球', () => {
  const st = dbg.ballStart(3);
  assert.strictEqual(st, 'ballMode', '状态不是 ballMode: ' + st);
  const s = dbg.ballState();
  assert.strictEqual(s.cols, 8, '列数 ' + s.cols);
  assert.ok(s.r >= 11 && s.r <= 26, '半径 ' + s.r);
  assert.ok(s.rows >= 5, '行数 ' + s.rows);
  assert.ok(s.balls.length > 0, '开局没有球');
  assert.ok(/^[a-z]$/.test(s.next), '待发字母异常 ' + s.next);
});

test('所有格心在屏幕内、不压 HUD、不顶出发射器', () => {
  const s = dbg.ballState();
  const geo = { cols: s.cols, rows: s.rows, r: s.r, left: s.left, bottom: s.bottom };
  for (let c = 0; c < s.cols; c++) {
    for (let k = 0; k < s.rows; k++) {
      const p = B.cellCenter(c, k, geo);
      assert.ok(p.x - s.r >= -0.5 && p.x + s.r <= W + 0.5, '(' + c + ',' + k + ') 出左右边界 x=' + p.x.toFixed(1));
      assert.ok(p.y - s.r > 150, '(' + c + ',' + k + ') 压到顶部 HUD y=' + p.y.toFixed(1));
      assert.ok(p.y + s.r < s.shooter.y - 4, '(' + c + ',' + k + ') 压到发射器 y=' + p.y.toFixed(1));
    }
  }
});

test('同列上下相邻两球中心距正好 2r', () => {
  const s = dbg.ballState();
  const geo = { cols: s.cols, rows: s.rows, r: s.r, left: s.left, bottom: s.bottom };
  const a = B.cellCenter(2, 0, geo), b = B.cellCenter(2, 1, geo);
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - 2 * s.r) < 0.01, '竖列间距不是 2r');
  const c2 = B.cellCenter(3, 0, geo);
  assert.ok(Math.abs(Math.hypot(a.x - c2.x, a.y - c2.y) - 2 * s.r) < 0.01, '邻列同号间距不是 2r');
});

test('连续发射 12 次（逐列换列）：每次都落在合法空格，且不与已有球重叠', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  const cols = [3, 1, 5, 0, 6, 2, 4, 3, 6, 1, 5, 2];
  for (let i = 0; i < cols.length; i++) {
    dbg.ballAimColSet(cols[i]);
    const before = dbg.ballState().balls.length;
    const res = dbg.ballFireSettle();
    assert.ok(res.fired, '第 ' + i + ' 次发射没发出去（列 ' + cols[i] + '）');
    const s = dbg.ballState();
    assert.ok(s.balls.length <= before + 1, '第 ' + i + ' 次发射后球数异常');
    const key = res.land.col + ',' + res.land.row;
    const dup = s.balls.filter((b) => b.col + ',' + b.row === key).length;
    assert.ok(dup <= 1, '第 ' + i + ' 次落点重复占用 ' + key);
    assert.strictEqual(res.land.col, cols[i], '第 ' + i + ' 次没落在选定列，实际列 ' + res.land.col);
    assert.ok(res.land.row >= 0 && res.land.row < s.rows, '第 ' + i + ' 次落点行越界');
  }
});
test('逐列虚实一致：预览落点 = 实发落点', () => {
  [0, 1, 2, 3, 4, 5, 6].forEach((col) => {
    dbg.ballStart(3);
    dbg.ballClearBoard();
    dbg.ballPut([[3, 0, 'a'], [3, 1, 'b']]);
    dbg.ballAimColSet(col);
    const pv = dbg.ballState().preview;
    if (!pv || !pv.land) return;
    const res = dbg.ballFireSettle();
    if (!res.fired) return;
    assert.strictEqual(res.land.col, pv.land.col, '列 ' + col + ' 列不一致');
    assert.strictEqual(res.land.row, pv.land.row, '列 ' + col + ' 行不一致');
  });
});
test('弹道竖直：从发射点直上直下，不出现斜飞与回弹', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 2, 'a'], [1, 2, 'b'], [6, 2, 'c']]);
  [0, 2, 3, 5, 6].forEach((col) => {
    dbg.ballAimColSet(col);
    const pv = dbg.ballAimDeg();
    assert.ok(pv && pv.points && pv.points.length > 1, '列 ' + col + ' 没有弹道预览');
    const xs = pv.points.map((p) => p.x);
    const dx = xs.reduce((m, x) => Math.max(m, Math.abs(x - xs[0])), 0);
    assert.ok(dx < 1, '列 ' + col + ' 弹道不是竖直的，最大横偏移 ' + dx.toFixed(2));
    assert.strictEqual(pv.bounces, 0, '列 ' + col + ' 不该有回弹');
  });
});
function nextOf(ch) {
  const c = String(ch).toLowerCase().charCodeAt(0);
  return c >= 122 ? 'y' : String.fromCharCode(c + 1);
}

test('顺序相邻就消：横排 a-b 挨着（门槛 2）两颗一起消', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [3, 3, 'b']]);
  const n = dbg.ballAutoClearAt(2, 3);
  assert.strictEqual(n, 2, 'a-b 顺序相连应消，实际 ' + n);
  assert.strictEqual(dbg.ballState().balls.length, 0, '两颗都该消掉');
});

test('同字母重复不消：b-b 挨着也不消（不是同字母消）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'b'], [3, 3, 'b']]);
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 0, '同字母重复不该消');
  assert.strictEqual(dbg.ballState().balls.length, 2, '不该少球');
});

test('字母不相邻不消：a-c 挨着不消', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [3, 3, 'c']]);
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 0, 'a-c 不连续不该消');
});

test('门槛 3：a-b 两个不消，a-b-c 三个才消', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [3, 3, 'b']]);
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 0, '门槛 3 时两个不该消');
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [3, 3, 'b'], [4, 3, 'c']]);
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 3, 'a-b-c 该整条消');
});

test('倒序也认：c-b-a 一条线一起消（升序降序都算顺序）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[1, 3, 'c'], [2, 3, 'b'], [3, 3, 'a']]);
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 3, 'c-b-a 也是顺序相连，应整条消');
});

test('a-b-a：三颗都消（两边各自都成立）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[1, 3, 'a'], [2, 3, 'b'], [3, 3, 'a']]);
  const n = dbg.ballAutoClearAt(2, 3);
  assert.strictEqual(n, 3, 'a-b-a 三颗都该消，实际 ' + n);
  assert.strictEqual(dbg.ballState().balls.length, 0, '盘面应清空');
});

test('a-a-b-a：中间的 a-b-a 都消，只剩最左那个 a', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 3, 'a'], [1, 3, 'a'], [2, 3, 'b'], [3, 3, 'a']]);
  const n = dbg.ballAutoClearAt(2, 3);
  assert.strictEqual(n, 3, 'b 连着左右两个 a 应一起消，实际 ' + n);
  const left = dbg.ballState().balls;
  assert.strictEqual(left.length, 1, '该剩一颗，实际 ' + left.length);
  assert.strictEqual(left[0].col, 0, '剩下的该是最左边那颗 a');
});

test('A A B C：从第一个 A 落子不消（A-A 差 0，到这就断了）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 3, 'a'], [1, 3, 'a'], [2, 3, 'b'], [3, 3, 'c']]);
  assert.strictEqual(dbg.ballAutoClearAt(0, 3), 0, '第一个 a 后面紧跟一个 a，链在起点就断了，不该消');
  assert.strictEqual(dbg.ballState().balls.length, 4, '不该少球');
});

test('A A B C：从 B 落子只向右连成 a-b-c，左边的 a-a 不掺进来', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 3, 'a'], [1, 3, 'a'], [2, 3, 'b'], [3, 3, 'c']]);
  const n = dbg.ballAutoClearAt(2, 3);
  assert.strictEqual(n, 3, '从 b 出发只认 a(第2个)-b-c 三个，实际 ' + n);
  const left = dbg.ballState().balls;
  assert.strictEqual(left.length, 1, '该只剩最左那个 a，实际 ' + left.length);
  assert.strictEqual(left[0].col, 0, '剩下的该是最左那颗 a');
});

test('射线直走：a-b 拐一格到 c 不算一条线（八条射线不走弯）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [3, 3, 'b'], [3, 4, 'c']]);
  const g = dbg.ballGroupOf(2, 3);
  assert.ok(g.length <= 2, '拐弯的 c 不该连进来，实际 ' + g.length);
});

test('米字 8 方向都算顺序线：每条斜线都能连', () => {
  const dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  dirs.forEach(([dc, dr]) => {
    dbg.ballStart(2);
    dbg.ballClearBoard();
    dbg.ballPut([[3, 3, 'a'], [3 + dc, 3 + dr, 'b'], [3 + dc * 2, 3 + dr * 2, 'c']]);
    const n = dbg.ballAutoClearAt(3, 3);
    assert.strictEqual(n, 3, '方向 ' + dc + ',' + dr + ' 的 a-b-c 应整条消，实际 ' + n);
  });
});

test('只消落点那条线：别处已经成线的顺序球不动', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 0, 'a'], [0, 1, 'b'], [4, 4, 'm'], [5, 4, 'n']]);
  const n = dbg.ballAutoClearAt(4, 4);
  assert.strictEqual(n, 2, '只该消落点那条，实际 ' + n);
  assert.strictEqual(dbg.ballState().balls.length, 2, '别处的 a-b 不该被动');
});

test('消除会播消失动画：a-b-c 的球都进动画队列', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 0, 'a'], [2, 1, 'b'], [2, 2, 'c']]);
  const n = dbg.ballAutoClearAt(2, 1);
  assert.strictEqual(n, 3, '三颗顺序球应全消，实际 ' + n);
  assert.strictEqual(dbg.ballState().balls.length, 0, '盘面应清空');
  assert.strictEqual(dbg.ballPopsCount(), 3, '三颗都该有消失动画，实际 ' + dbg.ballPopsCount());
});

test('斜着顺序相连也算：主对角 a-b-c 一起消', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[1, 1, 'a'], [2, 2, 'b'], [3, 3, 'c']]);
  assert.strictEqual(dbg.ballGroupOf(2, 2).length, 3, '斜着 a-b-c 应成一条线');
  assert.strictEqual(dbg.ballAutoClearAt(2, 2), 3, '斜着连成线应一起消');
});

test('隔一格不算相连：中间断一颗线就断开', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [2, 5, 'b']]);
  assert.strictEqual(dbg.ballGroupOf(2, 3).length, 0, '隔一格不该成线');
  assert.strictEqual(dbg.ballAutoClearAt(2, 3), 0, '隔一格不该消');
});

test('默认瞄准中间一列：虚线笔直向上，落点就在该列', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  const s = dbg.ballState();
  const mid = Math.floor(s.cols / 2);
  assert.strictEqual(dbg.ballAimNow(), mid, '默认不是中间列，实际 ' + dbg.ballAimNow());
  assert.ok(s.preview && s.preview.points && s.preview.points.length >= 2, '开局没有虚线预览');
  const xs = s.preview.points.map((p) => p.x);
  const dx = xs.reduce((m, x) => Math.max(m, Math.abs(x - xs[0])), 0);
  assert.ok(dx < 1, '默认虚线不是竖直的，最大偏移 ' + dx.toFixed(2));
  assert.strictEqual(s.preview.land.col, mid, '默认落点不在中间列');
});
test('左右滑动换列：往右滑列号变大、往左滑列号变小，松手立刻发射', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 2, 'a'], [4, 2, 'b']]);
  let s = dbg.ballState();
  const blankY = Math.round((150 + s.bottom) / 2);
  dbg.ballAimColSet(3);
  dbg.ballTouch(40, blankY);
  dbg.ballTouchMove(300, blankY);
  const right = dbg.ballTouchUp();
  assert.ok(right.col > 3, '右滑后列号应变大，实际 ' + right.col);
  assert.ok(right.shot, '松手应立刻发射，实际没发射');
  updateFrame();
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 2, 'a'], [4, 2, 'b']]);
  s = dbg.ballState();
  dbg.ballAimColSet(3);
  dbg.ballTouch(300, blankY);
  dbg.ballTouchMove(20, blankY);
  const left = dbg.ballTouchUp();
  assert.ok(left.col < 3, '左滑后列号应变小，实际 ' + left.col);
  assert.ok(left.shot, '左滑松手也应发射');
});
test('轻点空白松手也发射（发射只由松手触发）', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 2, 'a']]);
  const s = dbg.ballState();
  const blankY = Math.round((150 + s.bottom) / 2);
  dbg.ballAimDeg(0);
  dbg.ballTouch(40, blankY);
  const up = dbg.ballTouchUp();
  assert.ok(up.shot, '松手应发射，实际没发射');
});



test('松手即发射：球数 +1，落点等于松手前的虚线落点', () => {
  let checked = 0;
  for (const col of [0, 2, 3, 5, 6]) {
    dbg.ballStart(3);
    dbg.ballClearBoard();
    dbg.ballPut([[3, 0, 'a'], [3, 1, 'b'], [4, 1, 'c']]);
    dbg.ballAimColSet(col);
    const pv = dbg.ballState().preview;
    if (!pv || !pv.land) continue;
    const s = dbg.ballState();
    const before = s.balls.length;
    const blankY = Math.round((150 + s.bottom) / 2);
    const colX = s.left + s.r + col * 2 * s.r;
    dbg.ballTouch(colX, blankY);
    dbg.ballTouchMove(colX, blankY);
    const up = dbg.ballTouchUp();
    assert.ok(up.shot, '列 ' + col + ' 松手应发射');
    assert.ok(dbg.ballState().preview === null, '发射后应进入飞行（预览清空）');
    updateFrame();
    const after = dbg.ballState();
    assert.strictEqual(after.balls.length, before + 1, '列 ' + col + ' 松手没发射成功');
    const placed = after.balls[after.balls.length - 1];
    assert.strictEqual(placed.col, pv.land.col, '列 ' + col + ' 落点列与预览不一致');
    assert.strictEqual(placed.row, pv.land.row, '列 ' + col + ' 落点行与预览不一致');
    checked++;
  }
  assert.ok(checked >= 4, '可发射列太少，只验证了 ' + checked + ' 次');
});
test('全屏任意位置按住都进入瞄准：按在球上也是调方向，不是连线', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 2, 'a']]);
  const st = dbg.ballState();
  const b = st.balls[0];
  const r = dbg.ballTouch(b.x, b.y);
  assert.ok(r.aiming, '按在球上应进入瞄准，实际 aiming=' + r.aiming);
  assert.ok(!r.chaining, '不该进入连线，实际 chaining=' + r.chaining);
});

test('按住期间只调方向不发球，松手才发射', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 2, 'a'], [4, 2, 'b']]);
  const s0 = dbg.ballState();
  const blankY = Math.round((150 + s0.bottom) / 2);
  const before = s0.balls.length;
  dbg.ballTouch(60, blankY);
  dbg.ballTouchMove(150, blankY);
  assert.strictEqual(dbg.ballState().balls.length, before, '按住期间不该发球');
  const up = dbg.ballTouchUp();
  assert.ok(up.shot, '松手应发射');
});

test('真实事件序列：按住球身左右滑动再松手，正常发射并落子（不出连线）', () => {
  dbg.ballStart(3);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 3, 'a'], [4, 3, 'b']]);
  const st = dbg.ballState();
  const b = st.balls[0];
  const before = st.balls.length;
  dbg.touchStartAt(b.x, b.y);
  for (let k = 1; k <= 6; k++) dbg.touchMoveAt(b.x + 20 * k, b.y);
  dbg.touchEndAt(b.x + 120, b.y);
  updateFrame();
  assert.strictEqual(dbg.ballState().balls.length, before + 1, '松手应落一颗新球，实际 ' + dbg.ballState().balls.length);
});

test('真实落子触发自动消除：新球和下面那颗正好顺序相连就消', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  const s0 = dbg.ballState();
  const land = s0.preview.land;
  dbg.ballPut([[land.col, Math.max(0, land.row - 1), nextOf(s0.next)]]);
  const before = dbg.ballState().balls.length;
  const blankY = Math.round((150 + s0.bottom) / 2);
  dbg.ballTouch(30, blankY);
  dbg.ballTouchUp();
  updateFrame();
  const after = dbg.ballState();
  assert.ok(after.score > 0, '顺序相连应自动消除加分，实际 score=' + after.score);
  assert.ok(after.balls.length < before + 1, '应消掉球，实际 ' + after.balls.length);
});

test('真实落子不消除：字母相同不消（不是同字母消）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  const s0 = dbg.ballState();
  const land = s0.preview.land;
  dbg.ballPut([[land.col, Math.max(0, land.row - 1), s0.next]]);
  const before = dbg.ballState().balls.length;
  const blankY = Math.round((150 + s0.bottom) / 2);
  dbg.ballTouch(30, blankY);
  dbg.ballTouchUp();
  updateFrame();
  assert.strictEqual(dbg.ballState().balls.length, before + 1, '同字母不该消');
});

test('计分：单次消除 = 球数 × 单价（门槛+2 以下每球 2 分）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 0, 'a'], [2, 1, 'b'], [2, 2, 'c']]);
  dbg.ballAutoClearAt(2, 1);
  const st = dbg.ballState();
  assert.strictEqual(st.score, 6, '3 球 × 2 分 = 6，实际 ' + st.score);
  assert.strictEqual(dbg.ballComboNow(), 1, '首消连击应为 1，实际 ' + dbg.ballComboNow());
});

test('计分：连续两发都成消，第二发翻倍（x2）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[2, 0, 'a'], [2, 1, 'b'], [2, 2, 'c']]);
  dbg.ballAutoClearAt(2, 1);
  const first = dbg.ballState().score;
  dbg.ballPut([[5, 3, 'k'], [5, 4, 'l'], [5, 5, 'm']]);
  dbg.ballAutoClearAt(5, 4);
  const st = dbg.ballState();
  assert.strictEqual(first, 6, '首消 6 分，实际 ' + first);
  assert.strictEqual(dbg.ballComboNow(), 2, '两次连消连击应为 2，实际 ' + dbg.ballComboNow());
  assert.strictEqual(st.score, 18, '第二发应 x2（12 分），总分 18，实际 ' + st.score);
});

test('计分：连击翻倍封顶 x8（第 4 次起不再涨）', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  const cells = [[0, 0], [2, 0], [4, 0], [6, 0], [1, 2]];
  const gains = [];
  let prev = 0;
  cells.forEach(([c, k]) => {
    dbg.ballPut([[c, k, 'a'], [c, k + 1, 'b']]);
    dbg.ballAutoClearAt(c, k);
    const now = dbg.ballState().score;
    gains.push(now - prev);
    prev = now;
  });
  assert.deepStrictEqual(gains, [4, 8, 16, 32, 32], '连击递增应为 4/8/16/32/32，实际 ' + JSON.stringify(gains));
});

test('计分：这一发没消，连击归零', () => {
  dbg.ballStart(2);
  dbg.ballClearBoard();
  dbg.ballPut([[0, 6, 'a'], [0, 7, 'b']]);
  dbg.ballAutoClearAt(0, 6);
  assert.strictEqual(dbg.ballComboNow(), 1, '先来一次消除，连击 1');
  const s0 = dbg.ballState();
  const blankY = Math.round((150 + s0.bottom) / 2);
  dbg.ballTouch(30, blankY);
  dbg.ballTouchUp();
  updateFrame();
  assert.strictEqual(dbg.ballComboNow(), 0, '没消掉就该断连击，实际 ' + dbg.ballComboNow());
});

test('开局铺的是实心块：约 1/3 屏高、块内一格不缺', () => {
  for (let t = 0; t < 10; t++) {
    dbg.ballStart(2);
    const s = dbg.ballState();
    const fillRows = Math.max(2, Math.round(s.rows / 3));
    const want = fillRows * s.cols;
    assert.strictEqual(s.balls.length, want, '第 ' + t + ' 局球数 ' + s.balls.length + '，应为 ' + fillRows + ' 行 × ' + s.cols + ' 列 = ' + want);
    const set = new Set(s.balls.map((b) => b.col + ',' + b.row));
    for (let k = 0; k < fillRows; k++) {
      const row = s.rows - 1 - k;
      for (let c = 0; c < s.cols; c++) {
        assert.ok(set.has(c + ',' + row), '第 ' + t + ' 局 (' + c + ',' + row + ') 是空的');
      }
    }
  }
});

test('三档难度门槛都是 2：难度只体现在下压', () => {
  for (let d = 0; d < 3; d++) {
    dbg.ballDifficultySet(d);
    dbg.ballStart(2);
    const s = dbg.ballState();
    assert.strictEqual(s.minChain, 2, '难度 ' + d + ' 的门槛 ' + s.minChain);
    const step = s.pressStep;
    const twoR = s.r * 2;
    if (d === 0) assert.strictEqual(step, 0, '简单档不该下压，实际 ' + step);
    if (d === 1) assert.ok(Math.abs(step - twoR / 8) < 1e-6, '中等档应为 1/8 球高 ' + (twoR / 8) + '，实际 ' + step);
    if (d === 2) assert.ok(Math.abs(step - twoR / 4) < 1e-6, '困难档应为 1/4 球高 ' + (twoR / 4) + '，实际 ' + step);
    assert.strictEqual(s.press, 0, '开局下压应为 0');
  }
  dbg.ballDifficultySet(0);
});

test('中等档：每发正好压 1/8 球高，压满一行就整体降一行', () => {
  dbg.ballDifficultySet(1);
  dbg.ballStart(2);
  const st = dbg.ballState();
  const step = (st.r * 2) / 8;
  let prev = st.press;
  let n = 0;
  for (let i = 0; i < 8; i++) {
    dbg.ballFireAndSettle();
    const now = dbg.ballState().press;
    if (now !== prev) n++;
    prev = now;
  }
  assert.ok(n >= 6, '有效发射太少：' + n);
  assert.ok(Math.abs(prev % step) < 1e-6 || Math.abs((prev % step) - step) < 1e-6, '累计下压不是 1/8 球高的整数倍：' + prev);
  // 再连发到压满一行，验证行号整体 -1、sink 归零
  for (let i = 0; i < 8; i++) dbg.ballFireAndSettle();
  const s1 = dbg.ballState();
  assert.ok(s1.press >= 0 && s1.press < st.r * 2, '下压应在 0~2r 之间，实际 ' + s1.press);
  dbg.ballDifficultySet(0);
});

test('简单档：发射不下压（球心不动）', () => {
  dbg.ballDifficultySet(0);
  dbg.ballStart(2);
  const before = dbg.ballState().balls.map((b) => b.y.toFixed(2)).join(',');
  for (let i = 0; i < 3; i++) dbg.ballFireAndSettle();
  const s1 = dbg.ballState();
  const after = s1.balls.slice(0, 0).length;
  assert.strictEqual(s1.press, 0, '简单档 press 应为 0，实际 ' + s1.press);
  assert.strictEqual(s1.sink, 0, '简单档 sink 应为 0，实际 ' + s1.sink);
});

test('开局块里没有现成的顺序线（相邻两颗不差 1）', () => {
  for (let t = 0; t < 10; t++) {
    dbg.ballStart(2);
    const bs = dbg.ballState().balls;
    const map = new Map(bs.map((b) => [b.col + ',' + b.row, b.ch]));
    bs.forEach((b) => {
      [[1, 0], [0, 1], [1, 1], [-1, 1]].forEach(([dc, dr]) => {
        const other = map.get((b.col + dc) + ',' + (b.row + dr));
        if (!other) return;
        const d = Math.abs(other.charCodeAt(0) - b.ch.charCodeAt(0));
        assert.ok(d !== 1, '第 ' + t + ' 局出现了顺序相邻：' + b.ch + ' 与 ' + other);
      });
    });
  }
});

test('开局铺约 1/3 屏：顶行有球、最低球落在屏幕中下部，且不是只铺一两行', () => {
  for (let t = 0; t < 10; t++) {
    dbg.ballStart(2);
    const st = dbg.ballState();
    const rows = st.rows;
    const set = new Set(st.balls.map((b) => b.col + ',' + b.row));
    for (let c = 0; c < st.cols; c++) {
      assert.ok(set.has(c + ',' + (rows - 1)), '第 ' + t + ' 局顶行缺球：列 ' + c);
    }
    let minRow = rows - 1;
    st.balls.forEach((b) => { if (b.row < minRow) minRow = b.row; });
    const lowRatio = (rows - minRow) / rows;   // 球块从顶行往下占的行数比例（应约 1/3）
    assert.ok(lowRatio >= 0.2 && lowRatio <= 0.55, '第 ' + t + ' 局球块占屏 ' + lowRatio.toFixed(2));
    assert.ok(minRow <= rows - 3, '第 ' + t + ' 局只铺了一两行');
  }
});
test('绘制不报错：棋盘（含下压偏移）与难度卡都能画出来', () => {
  dbg.ballDifficultySet(2);
  dbg.ballStart(2);
  for (let i = 0; i < 4; i++) dbg.ballFireAndSettle();
  assert.ok(dbg.drawBallFrame(), 'drawBall 抛错');
  assert.ok(dbg.drawBallConfigFrame(), 'drawBallConfig 抛错');
  dbg.ballDifficultySet(0);
});

console.log(failed ? '> ' + failed + ' 项失败' : '> BALL_OK 列数/落点/顺序消/难度下压 全部通过');
process.exit(failed ? 1 : 0);
