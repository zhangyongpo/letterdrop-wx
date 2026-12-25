// check_balldrop.js —— 字母弹球几何/弹道/落点/连线自检（纯逻辑，不依赖 canvas）
const B = require('../utils/ballDrop');
const bad = [];
const geo = { cols: 7, rows: 9, r: 22, left: 10, bottom: 620 };
const W = 360, H = 640;

// 1) 网格邻接：内部球恰有 8 个邻居（上下左右 + 斜对角），距离 = 2r 或 2√2r
[[1, 2], [2, 3], [3, 2], [4, 4], [5, 3]].forEach(([c, k]) => {
  const p = B.cellCenter(c, k, geo);
  let n = 0;
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -2; dr <= 2; dr++) {
      if (!dc && !dr) continue;
      const cc = c + dc, rr = k + dr;
      if (cc < 0 || cc >= geo.cols || rr < 0 || rr >= geo.rows) continue;
      const q = B.cellCenter(cc, rr, geo);
      if (B.isAdjacent(p, q, geo.r)) {
        n++;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        const okD = Math.abs(d - 2 * geo.r) < 0.01 || Math.abs(d - 2 * Math.SQRT2 * geo.r) < 0.01;
        if (!okD) bad.push('(' + c + ',' + k + ')→(' + cc + ',' + rr + ') 距离 ' + d.toFixed(2) + ' 既不是 2r 也不是 2√2r');
      }
    }
  }
  if (n !== 8) bad.push('(' + c + ',' + k + ') 邻居数 ' + n + '，应为 8');
});

// 2) 链合法性
const mk = (c, k) => { const p = B.cellCenter(c, k, geo); return { col: c, row: k, x: p.x, y: p.y }; };
if (!B.chainValid([mk(2, 0), mk(2, 1)], 2, geo.r)) bad.push('同列上下相邻两球应可成链');
if (!B.chainValid([mk(2, 1), mk(3, 1)], 2, geo.r)) bad.push('邻列相切两球应可成链');
if (B.chainValid([mk(2, 0), mk(4, 0)], 2, geo.r)) bad.push('隔列远球不该成链');
if (B.chainValid([mk(2, 0), mk(2, 0)], 2, geo.r)) bad.push('同一球重复不该成链');
if (B.chainValid([mk(2, 0), mk(2, 1)], 3, geo.r)) bad.push('长度 2 低于门槛 3 不该通过');
if (!B.chainValid([mk(2, 0), mk(2, 1), mk(3, 1)], 3, geo.r)) bad.push('三连相邻应通过门槛 3');
if (B.chainValid([mk(2, 0), mk(2, 1), mk(4, 0)], 3, geo.r)) bad.push('中间断链不该通过');

// 3) 空盘竖射：不越界、触顶停靠
const shot0 = B.simulate({ x0: W / 2, y0: H - 40, angle: 0, W: W, topY: 90, H: H, bottomY: H, balls: [], occupied: new Set(), geo: geo, topBounce: false });
shot0.points.forEach((p) => { if (p.x < geo.r - 0.01 || p.x > W - geo.r + 0.01) bad.push('竖射越界 x=' + p.x.toFixed(2)); });
if (!shot0.ceiling) bad.push('空盘竖射应触顶停靠');

// 4) 斜射：必回弹，且全程界内
const shot1 = B.simulate({ x0: W / 2, y0: H - 40, angle: 0.6, W: W, topY: 90, H: H, bottomY: H, balls: [], occupied: new Set(), geo: geo, topBounce: false });
shot1.points.forEach((p) => { if (p.x < geo.r - 0.01 || p.x > W - geo.r + 0.01) bad.push('斜射越界 x=' + p.x.toFixed(2)); });
if (!(shot1.bounces >= 1)) bad.push('0.6 弧度斜射应至少回弹一次，实为 ' + shot1.bounces);

// 5) 撞球落点：命中球相邻、未占用
const t = B.cellCenter(3, 3, geo);
const balls = [{ col: 3, row: 3, x: t.x, y: t.y }];
const occ = new Set(['3,3']);
const shot2 = B.simulate({ x0: t.x, y0: H - 40, angle: 0, W: W, topY: 90, H: H, bottomY: H, balls: balls, occupied: occ, geo: geo, topBounce: false });
if (!shot2.hit) bad.push('正对球竖射应命中');
if (!shot2.land) bad.push('命中后应有落点');
if (shot2.land) {
  if (occ.has(shot2.land.col + ',' + shot2.land.row)) bad.push('落点撞已占格');
  if (!B.isAdjacent(shot2.land, t, geo.r)) bad.push('落点与命中球不相邻');
  if (Math.abs(B.cellCenter(shot2.land.col, shot2.land.row, geo).x - shot2.land.x) > 0.01) bad.push('落点坐标与格心不一致');
}

// 6) 落点唯一性：被 6 邻居包住时无落点（应作废）
const t2 = B.cellCenter(3, 4, geo);
const ring = [];
for (let dc = -1; dc <= 1; dc++) for (let dr = -2; dr <= 2; dr++) {
  const cc = 3 + dc, rr = 4 + dr;
  if (cc < 0 || cc >= geo.cols || rr < 0 || rr >= geo.rows) continue;
  const q = B.cellCenter(cc, rr, geo);
  if (B.isAdjacent(q, t2, geo.r)) ring.push({ col: cc, row: rr, x: q.x, y: q.y });
}
const occ2 = new Set(ring.map((b) => b.col + ',' + b.row));
occ2.add('3,4');
const shot3 = B.simulate({ x0: t2.x, y0: H - 40, angle: 0, W: W, topY: 90, H: H, bottomY: H, balls: [{ col: 3, row: 4, x: t2.x, y: t2.y }], occupied: occ2, geo: geo, topBounce: false });
if (shot3.land) bad.push('四周被占死时不该有落点');

// 7) 不许穿过其他球：同列铺满，竖射只能停在该列最下面那颗球的下面
const colBalls = [];
const colOcc = new Set();
for (let k = 2; k < 8; k++) {
  const pb = B.cellCenter(3, k, geo);
  colBalls.push({ col: 3, row: k, x: pb.x, y: pb.y });
  colOcc.add('3,' + k);
}
const shot4 = B.simulate({ x0: colBalls[0].x, y0: H - 40, angle: 0, W: W, topY: 90, H: H, bottomY: H, balls: colBalls, occupied: colOcc, geo: geo, topBounce: false });
if (!shot4.hit) bad.push('密集竖列竖射应命中，不该穿过去');
else {
  if (shot4.hit.row !== 2) bad.push('竖射应命中该列最下面那颗(row 2)，实为 row ' + shot4.hit.row);
  const gap = shot4.stop.y - shot4.hit.y;
  if (gap < -0.6) bad.push('停点跑到命中球上方了，穿过去了');
  if (Math.abs(gap - 2 * geo.r) > 1.5) bad.push('停点与命中球贴面距离异常 ' + gap.toFixed(2));
  if (shot4.land && !B.isAdjacent(shot4.land, shot4.hit, geo.r)) bad.push('落点与命中球不相邻');
}

// 8) 不许穿过其他球：密集块多角度扫射，任何角度都要在「贴面」处停住，且落点合法
const blk = [];
const blkOcc = new Set();
for (let c = 2; c <= 4; c++) {
  for (let k = 4; k <= 7; k++) {
    const pb = B.cellCenter(c, k, geo);
    blk.push({ col: c, row: k, x: pb.x, y: pb.y });
    blkOcc.add(c + ',' + k);
  }
}
for (let a = -0.5; a <= 0.5001; a += 0.05) {
  const sh = B.simulate({ x0: W / 2, y0: H - 40, angle: a, W: W, topY: 90, H: H, bottomY: H, balls: blk, occupied: blkOcc, geo: geo, topBounce: false });
  if (!sh.hit) {
    // 允许从块的两侧绕上去（撞顶停靠），但不允许「从块中间穿过去」
    if (!sh.ceiling) bad.push('角度 ' + a.toFixed(2) + ' 既没命中也没撞顶，弹道异常');
    continue;
  }
  let dmin = Infinity;
  blk.forEach((b2) => { const d = Math.hypot(sh.stop.x - b2.x, sh.stop.y - b2.y); if (d < dmin) dmin = d; });
  if (dmin < 2 * geo.r - 0.6) bad.push('角度 ' + a.toFixed(2) + ' 停点插进了球体 d=' + dmin.toFixed(2));
  if (sh.land && !B.isAdjacent(sh.land, sh.hit, geo.r)) bad.push('角度 ' + a.toFixed(2) + ' 落点与命中球不相邻');
}

// 9) 落子只认「来的一侧」：命中球下方被占死时，不许把新球丢到它上方那一格（等于穿过去）
const h1 = B.cellCenter(3, 5, geo);
const below = [];
for (let dc = -1; dc <= 1; dc++) for (let dr = -2; dr <= 2; dr++) {
  const cc = 3 + dc, rr = 5 + dr;
  if (cc < 0 || cc >= geo.cols || rr < 0 || rr >= geo.rows) continue;
  const q = B.cellCenter(cc, rr, geo);
  if (B.isAdjacent(q, h1, geo.r) && q.y >= h1.y) below.push({ col: cc, row: rr, x: q.x, y: q.y });
}
const occ9 = new Set(below.map((p3) => p3.col + ',' + p3.row));
occ9.add('3,5');
const shot9 = B.simulate({ x0: h1.x, y0: H - 40, angle: 0, W: W, topY: 90, H: H, bottomY: H, balls: [{ col: 3, row: 5, x: h1.x, y: h1.y }], occupied: occ9, geo: geo, topBounce: false });
if (shot9.land && shot9.land.y < h1.y - 0.01) bad.push('落点跑到了命中球上方，等于穿过去（row ' + shot9.land.row + '）');

if (bad.length) { bad.forEach((s) => console.log('✗ ' + s)); console.log('BALLDROP_FAIL ' + bad.length); process.exit(1); }
console.log('BALLDROP_OK 邻居=8/距离=2r|2√2r 弹道不越界 回弹正常 落点合法 死格无落点');
