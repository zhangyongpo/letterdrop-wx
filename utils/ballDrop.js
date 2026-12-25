// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/ballDrop.js
// 「字母连珠」核心几何与弹道逻辑（纯函数，不碰平台 API，可在 Node 下自检）
//   棋盘：正方形网格。列距 2r、行距 2r、行列对齐（不交错）；相邻按「周围 8 个」算。
//   发射：给定起点与角度，逐步推进；左右墙（以及可选的天花板）镜面回弹；
//         撞到已有球即停，落点在「与被撞球相邻的空格」里取离触点最近的一个。
//   消除：玩家拖过一串相邻的球（任意字母），长度 ≥ 难度门槛即消。
// 重要约定：虚线预览与真发射调用同一个 simulate()，保证「指哪落哪」。

const SQ3 = Math.sqrt(3);

// 格心坐标：第 col 列、第 row 行（row 从底部 0 起）
// 正方形网格：列距 2r、行距 2r、行列对齐（横竖间距完全一样，不交错）。
// 相连按「周围 8 个」算：上下左右 2r，斜对角 2√2·r，一共 8 个邻居。
function cellCenter(col, row, geo) {
  const r = geo.r;
  const x = geo.left + r + col * 2 * r;
  const y = geo.bottom - r - row * 2 * r + (geo.sink || 0);   // sink：球墙整块下压的像素偏移
  return { x: x, y: y };
}

// 从屏幕坐标反推最近的格（给「手指点在哪一格」用）
function nearestCell(x, y, geo) {
  let best = null;
  let bestD = Infinity;
  for (let c = 0; c < geo.cols; c++) {
    for (let k = 0; k < geo.rows; k++) {
      const p = cellCenter(c, k, geo);
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) { bestD = d; best = { col: c, row: k, x: p.x, y: p.y, d: Math.sqrt(d) }; }
    }
  }
  return best;
}

// 两个球是否相邻：按「周围 8 个」算——上下左右距离正好 2r，斜对角 2√2r≈2.83r，
// 再远一格（同行隔一个 4r）就不算。留 8% 容差吃像素误差。
function isAdjacent(a, b, r) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  return d > 0 && d <= 2 * Math.SQRT2 * r * 1.08;
}

// 链是否合法：逐个相邻、无重复、长度达标
function chainValid(list, minLen, r) {
  if (!Array.isArray(list) || list.length < Math.max(2, minLen)) return false;
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const key = list[i].col + ',' + list[i].row;
    if (seen.has(key)) return false;
    seen.add(key);
    if (i > 0 && !isAdjacent(list[i - 1], list[i], r)) return false;
  }
  return true;
}

// 与被撞球相邻的空格候选（扫一小片窗口，几何判定，避免依赖邻接表的奇偶分支）
function landCandidates(hit, occupied, geo) {
  const out = [];
  for (let dc = -1; dc <= 1; dc++) {
    const col = hit.col + dc;
    if (col < 0 || col >= geo.cols) continue;
    for (let row = hit.row - 2; row <= hit.row + 2; row++) {
      if (row < 0 || row >= geo.rows) continue;
      if (dc === 0 && row === hit.row) continue;
      const key = col + ',' + row;
      if (occupied.has(key)) continue;
      const p = cellCenter(col, row, geo);
      if (!isAdjacent(p, hit, geo.r)) continue;
      out.push({ col: col, row: row, x: p.x, y: p.y });
    }
  }
  return out;
}

// 触顶时的落格：顶行（该列最高行）里离触点最近的空格
function ceilingCandidates(x, occupied, geo) {
  const out = [];
  for (let c = 0; c < geo.cols; c++) {
    // 找该列最上面能放的那一格：从顶行往下第一格空格
    for (let row = geo.rows - 1; row >= 0; row--) {
      const key = c + ',' + row;
      if (occupied.has(key)) continue;
      const p = cellCenter(c, row, geo);
      out.push({ col: c, row: row, x: p.x, y: p.y });
      break;
    }
  }
  return out;
}

function nearestOf(list, x, y) {
  let best = null;
  let bestD = Infinity;
  list.forEach((p) => {
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  });
  return best;
}

// 弹道模拟：返回折线（画虚线用）+ 命中球 + 落点格
//   opt: {x0,y0,angle,r,W,topY,bottomY,balls,occupied,geo,maxBounce,topBounce}
//   angle: 0 = 正上方，正数向右偏（弧度）
function simulate(opt) {
  const geo = opt.geo;
  const r = geo.r;
  const step = Math.max(2, r * 0.45);        // 步长小于半径，杜绝穿透
  const maxBounce = opt.maxBounce === undefined ? 5 : opt.maxBounce;
  const topLimit = opt.topY + r;
  let x = opt.x0;
  let y = opt.y0;
  let vx = Math.sin(opt.angle);
  let vy = -Math.cos(opt.angle);
  const points = [{ x: x, y: y }];
  let bounces = 0;
  const maxSteps = Math.ceil((opt.H * 3) / step);

  let px = x;
  let py = y;

  for (let i = 0; i < maxSteps; i++) {
    px = x;
    py = y;
    x += vx * step;
    y += vy * step;

    // 左右墙：镜面反射
    if (x < r) { x = 2 * r - x; vx = -vx; bounces++; points.push({ x: x, y: y }); }
    else if (x > opt.W - r) { x = 2 * (opt.W - r) - x; vx = -vx; bounces++; points.push({ x: x, y: y }); }

    // 天花板：可回弹，也可当作「停靠面」（topBounce = false 时命中即吸附到顶行）
    if (y < topLimit) {
      if (opt.topBounce) {
        y = 2 * topLimit - y; vy = -vy; bounces++;
        points.push({ x: x, y: y });
      } else {
        points.push({ x: x, y: y });
        const land = nearestOf(ceilingCandidates(x, opt.occupied, geo), x, y);
        return { points: points, hit: null, land: land, stop: { x: x, y: y }, ceiling: true, bounces: bounces };
      }
    }

    // 撞球：用「上一采样点 → 当前点」的线段做扫掠检测。
    // 只认「贴着停」，不许从两颗相切球的缝里、或球的边缘擦过去（原来的逐点采样会在极限情况下漏检）。
    const touch = 2 * r + 1;
    const ex = x - px;
    const ey = y - py;
    const segA = ex * ex + ey * ey;
    let hit = null;
    let hitX = x;
    let hitY = y;
    let bestT = 2;
    for (let j = 0; j < opt.balls.length; j++) {
      const b = opt.balls[j];
      // 解「射线与圆(touch)第一次相交」，取进入点，不是最近点，保证停在球面上而不是插进球里
      const fx = px - b.x;
      const fy = py - b.y;
      const c0 = fx * fx + fy * fy - touch * touch;
      let t = null;
      if (c0 <= 0) {
        t = 0;
      } else if (segA > 0) {
        const bq = 2 * (fx * ex + fy * ey);
        const disc = bq * bq - 4 * segA * c0;
        if (disc >= 0) {
          const t1 = (-bq - Math.sqrt(disc)) / (2 * segA);
          if (t1 >= 0 && t1 <= 1) t = t1;
        }
      }
      if (t !== null && t < bestT) {
        bestT = t;
        hit = b;
        hitX = px + ex * t;
        hitY = py + ey * t;
      }
    }
    if (hit) {
      points.push({ x: hitX, y: hitY });
      const cand = landCandidates(hit, opt.occupied, geo);
      // 只认「来的一侧」的格子：从下面打上去就只能落在命中球下方/侧面，
      // 不能凭空落到命中球的上方那一格（那等于穿过这颗球）
      const near = cand.filter((c) => (c.x - hit.x) * vx + (c.y - hit.y) * vy <= 0.01);
      // 来的一侧全被占死 → 这个角度就是落不下，本发作废，绝不把球丢到球的另一侧
      const land2 = near.length ? nearestOf(near, hitX, hitY) : null;
      return { points: points, hit: hit, land: land2, stop: { x: hitX, y: hitY }, ceiling: false, bounces: bounces };
    }

    if (bounces > maxBounce) { points.push({ x: x, y: y }); break; }
    if (y > opt.bottomY + r) { points.push({ x: x, y: y }); break; }
    if (i % 2 === 0) points.push({ x: x, y: y });
  }
  return { points: points, hit: null, land: null, stop: { x: x, y: y }, ceiling: false, lost: true, bounces: bounces };
}

module.exports = {
  SQ3, cellCenter, nearestCell, isAdjacent, chainValid,
  landCandidates, ceilingCandidates, nearestOf, simulate
};
