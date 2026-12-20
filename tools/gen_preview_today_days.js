// tools/gen_preview_today_days.js
// 「学习记录页」预览：默认看今天 / 点了昨天那根柱子
// 几何全部取自 game.js 实测（todayGeom.layout），不手抄坐标。
// → docs/preview-today-days.html
// 用法：node tools/gen_preview_today_days.js
'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

function dayKeyOf(off) {
  const d = new Date();
  d.setDate(d.getDate() + off);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
const TODAY = dayKeyOf(0), YEST = dayKeyOf(-1), DBY = dayKeyOf(-2);

const seed = {
  v: 2,
  tbs: {
    joinin: {
      wrong: { 'g3:w1': { en: 'butterfly', cn: '蝴蝶', grade: 'g3', n: 3, step: 0, due: TODAY } },
      stats: { practice: 128, correct: 109, activeDays: 11, durationSec: 4260, dropGames: 9, dotGames: 4, best: {}, last: {} },
      days: {},
      streak: { last: TODAY, days: 4 },
      known: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1, h: 1, i: 1, j: 1, k: 1 },
      stars: {}
    }
  }
};
const days = seed.tbs.joinin.days;
days[dayKeyOf(-6)] = { p: 6, c: 5, ws: { 'a1': 1, 'a2': 1 }, m: { spell: { p: 6, c: 5 } }, nw: {}, dur: 120, dm: { spell: 120 }, lg: {} };
days[dayKeyOf(-4)] = { p: 10, c: 8, ws: { 'b1': 1, 'b2': 1, 'b3': 1 }, m: { match: { p: 6, c: 5 }, dictation: { p: 4, c: 3 } }, nw: {}, dur: 300, dm: { match: 180, dictation: 120 }, lg: {} };
days[DBY] = { p: 6, c: 5, ws: { 'd1': 1, 'd2': 1, 'd3': 1, 'd4': 1 }, m: { match: { p: 6, c: 5 } }, nw: { 'd1': 1, 'd2': 1 }, dur: 240, dm: { match: 240 }, lg: {} };
days[YEST] = {
  p: 8, c: 7, ws: { 'e1': 1, 'e2': 1, 'e3': 1, 'e4': 1, 'e5': 1 },
  m: { spell: { p: 3, c: 3 }, minpair: { p: 5, c: 4 } }, nw: { 'e1': 1, 'e2': 1 },
  dur: 240, dm: { spell: 180, minpair: 60 }, lg: {}
};
days[TODAY] = {
  p: 18, c: 15, ws: { 'f1': 1, 'f2': 1, 'f3': 1, 'f4': 1, 'f5': 1, 'f6': 1, 'f7': 1, 'f8': 1 },
  m: { spell: { p: 12, c: 10 }, match: { p: 4, c: 4 }, flash: { p: 2, c: 1 } },
  nw: { 'f1': 1, 'f2': 1, 'f3': 1 },
  dur: 225, dm: { spell: 130, match: 45, flash: 30, drop: 20 }, lg: { drop: { n: 2, s: 120, b: 60 } }
};
const store = { letter_progress_v1: JSON.stringify(seed) };

function makeCtx() {
  const grad = { addColorStop: () => {} };
  return new Proxy({
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  }, { get(o, p) { return (p in o) ? o[p] : () => {}; }, set(o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1, toTempFilePathSync: () => '' };
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({ src: '', obeyMuteSwitch: true, play() {}, stop() {}, pause() {}, destroy() {}, seek() {}, onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {} }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(ROOT, 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(ROOT, 'utils', 'progress.js'));

const W = 375, H = 812;
dbg.enterToday();
const g0 = dbg.todayGeom();
const L = g0.layout;
const GR = L.grid;
const CH = L.chart;

const box = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;`;
const WD = ['日', '一', '二', '三', '四', '五', '六'];
function fmtDur(sec) {
  const s = Math.round(sec || 0);
  if (s < 60) return s + ' 秒';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' 分钟';
  return Math.floor(s / 3600) + ' 小时' + (Math.floor((s % 3600) / 60) || '') + ' 分';
}
function fmtShort(sec) {
  const s = Math.round(sec || 0);
  if (!s) return '';
  if (s < 60) return s + '秒';
  const m = Math.round(s / 60);
  if (m < 60) return m + '分';
  return Math.floor(s / 3600) + '时' + (Math.floor((s % 3600) / 60) ? Math.floor((s % 3600) / 60) + '分' : '');
}

function phone(selKey, cap) {
  const src = progress.daySummary(selKey);
  const isToday = selKey === TODAY;
  const recent = progress.getRecent(7);
  let maxW = 5;
  recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
  const bars = recent.map((d, i) => {
    const cx = CH.x0 + CH.colW * i + CH.colW / 2 - 16;   // 相对卡片
    const bw = Math.min(22, CH.colW * 0.54);
    const chartH = CH.h - 30;
    const topInCard = CH.top - L.c2y + 12;
    const bh = d.words > 0 ? Math.max(4, Math.round(chartH * d.words / maxW)) : 0;
    const isSel = d.day === selKey;
    const p = String(d.day).split('-');
    const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
    return `<div class="selcol${isSel ? ' on' : ''}" style="left:${cx - CH.colW / 2 + 2}px;top:${topInCard - 14}px;width:${CH.colW - 4}px;height:${chartH + 30}px"></div>` +
      (bh > 0 ? `<div class="bar${isSel ? ' on' : ''}" style="left:${cx - bw / 2}px;top:${topInCard + chartH - bh}px;width:${bw}px;height:${bh}px"></div>
      <div class="bnum${isSel ? ' on' : ''}" style="left:${cx - 12}px;top:${topInCard + chartH - bh - 18}px">${d.words}</div>` : '') +
      `<div class="wday${isSel ? ' on' : ''}" style="left:${cx - 12}px;top:${topInCard + chartH + 4}px">${WD[wd]}</div>`;
  }).join('');

  const MODE_ORDER = progress.MODE_ORDER.filter((m) => m !== 'other');
  const cells = MODE_ORDER.map((m) => {
    const info = (src.byMode || {})[m] || { p: 0, acc: 0 };
    const dur = (src.byModeDur || {})[m] || 0;
    return { name: progress.MODES[m], used: info.p > 0 || dur > 0, val: info.p > 0 ? (info.p + '次 ' + info.acc + '%') : (dur > 0 ? '未答' : '未练'), dur: fmtShort(dur) };
  });
  ['drop', 'dot'].forEach((k) => {
    const x = (src.letters || {})[k] || { n: 0, b: 0 };
    const dur = (src.byModeDur || {})[k] || 0;
    cells.push({ name: progress.LETTER_GAMES[k], used: x.n > 0 || dur > 0, val: x.n > 0 ? (x.n + '局 ' + x.b + '分') : (dur > 0 ? '没玩完' : '未玩'), dur: fmtShort(dur) });
  });
  const cellHtml = cells.map((c, i) => {
    const col = i % GR.cols, row = Math.floor(i / GR.cols);
    return `<div class="cell${c.used ? ' on' : ''}" style="left:${GR.pad + col * (GR.cellW + GR.gapX)}px;top:${GR.top - L.c3y + row * (GR.cellH + GR.gapY)}px;width:${GR.cellW}px;height:${GR.cellH}px">
      <b>${c.name}</b><i>${c.val}</i>${c.dur ? `<u>${c.dur}</u>` : ''}</div>`;
  }).join('');

  const otherDur = (src.byModeDur || {}).other || 0;
  const st = progress.getStats();
  const label = isToday ? '今天学了' : (Number(selKey.split('-')[1]) + '月' + Number(selKey.split('-')[2]) + '日学了');
  return `<div class="phone">
  <div class="back" style="${box(g0.back)}">‹</div>
  <div class="title" style="top:46px">学习记录</div>
  <div class="card" style="left:16px;top:${L.c1y}px;width:${W - 32}px;height:${L.c1h}px">
    <div class="lb${isToday ? '' : ' hl'}">${label}</div>
    <div class="bignum" style="top:${L.c1h * 0.62}px">${src.words}<span>词</span></div>
    <div class="sub" style="top:${L.c1h - 16}px">新学 ${src.newWords} 词${src.duration ? ' · 学习 ' + fmtDur(src.duration) : ''}</div>
    <div class="r1" style="top:${L.c1h * 0.30}px">${src.practice > 0 ? '答对 ' + src.correct + ' / ' + src.practice : (isToday ? '今天还没练' : '那天没练')}</div>
    <div class="r2" style="top:${L.c1h * 0.57}px">${isToday ? '连续 ' + (progress.getToday().streakDays || 0) + ' 天' : (src.duration ? '学习 ' + fmtDur(src.duration) : '没有记录')}</div>
    ${src.practice > 0 ? `<div class="r3" style="top:${L.c1h * 0.82}px">正确率 ${src.acc}%</div>` : ''}
  </div>
  <div class="card" style="left:16px;top:${L.c2y}px;width:${W - 32}px;height:${L.c2h}px">
    <div class="lb">近 7 天</div><div class="hint">${isToday ? '点柱子可看那天的记录' : '点最右一根回到今天'}</div>
    ${bars}
  </div>
  <div class="card" style="left:16px;top:${L.c3y}px;width:${W - 32}px;height:${L.c3h}px">
    <div class="lb">${isToday ? '今日练习分布' : '当天练习分布'}</div>
    <div class="tip">单词 ${src.practice} 次 · 字母 ${src.letterGames} 局${otherDur ? ' · 其它 ' + fmtShort(otherDur) : ''}</div>
    ${cellHtml}
  </div>
  <div class="card cum" style="left:16px;top:${L.c4y}px;width:${W - 32}px;height:${L.c4h}px">
    <div style="top:16px">累计 ${st.practice} 次 · 答对 ${st.correct} 次 · 正确率 ${Math.round(st.correct * 100 / st.practice)}%</div>
    <div class="d2" style="top:35px">累计认识 ${st.known || 0} 词 · 学习 ${st.activeDays || 0} 天 · 时长 ${fmtDur(st.durationSec || 0)}</div>
    <div class="d3" style="top:54px">今日 ${progress.getReviewSummary().due} 个错词到期复习</div>
  </div>
  <div class="btn main" style="${box(g0.review)}">查看错词本</div>
  <div class="btn ghost" style="left:${g0.share.x}px;top:${g0.share.y}px;width:${g0.share.w}px;height:${g0.share.h}px">分享周报</div>
  <div class="capnote">${cap}</div>
</div>`;
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>学习记录 · 点柱切日 + 分模块时长</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 6px;font-weight:400}
  h2{font-size:12px;margin:0 0 16px;color:#9ca3af;font-weight:400}
  .wrap{display:flex;gap:20px;align-items:flex-start}
  .col{width:386px}
  .cap{font-size:11.5px;color:#6b7280;margin:0 0 6px 2px}
  .phone{position:relative;width:375px;height:800px;background:linear-gradient(#fff7ee,#ffe9d2);
         border-radius:20px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .title{position:absolute;left:0;right:0;text-align:center;transform:translateY(-50%);font:400 30px/1.1 sans-serif;color:#5a2d00}
  .back{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:20px;
        background:rgba(255,255,255,.7);border:1.5px solid rgba(160,106,51,.35);color:#8a5a2b;font:400 22px/1 sans-serif}
  .card{position:absolute;background:rgba(255,255,255,.95);border-radius:18px}
  .card .lb{position:absolute;left:18px;top:16px;font:400 14px/1 sans-serif;color:#a98261}
  .card .lb.hl{color:#c85a0c}
  .tip{position:absolute;right:18px;top:16px;font:400 11.5px/1 sans-serif;color:#b99274}
  .hint{position:absolute;left:0;right:0;bottom:4px;text-align:center;font:400 10.5px/1 sans-serif;color:#c9ab90}
  .bignum{position:absolute;left:18px;transform:translateY(-50%);font:400 40px/1 sans-serif;color:#5a2d00}
  .bignum span{font-size:16px;color:#a06a33;margin-left:4px}
  .sub{position:absolute;left:18px;transform:translateY(-50%);font:400 12.5px/1 sans-serif;color:#c85a0c}
  .r1,.r2,.r3{position:absolute;right:18px;transform:translateY(-50%);font:400 15px/1 sans-serif;color:#8a5a2b}
  .r3{font-size:13px;color:#b99274}
  .selcol{position:absolute;border-radius:10px}
  .selcol.on{background:rgba(255,122,24,.18)}
  .bar{position:absolute;border-radius:5px;background:rgba(255,150,70,.5)}
  .bar.on{background:#ff7a18}
  .bnum{position:absolute;width:24px;text-align:center;font:400 12px/1 sans-serif;color:#a98261}
  .bnum.on{color:#c85a0c}
  .wday{position:absolute;width:24px;text-align:center;font:400 12px/1 sans-serif;color:#b99274}
  .wday.on{color:#c85a0c}
  .cell{position:absolute;box-sizing:border-box;border-radius:10px;background:rgba(255,249,242,.7);
        display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden}
  .cell.on{background:rgba(255,244,232,.95);border:1.2px solid rgba(255,122,24,.45)}
  .cell b{font:400 12.5px/1 sans-serif;color:#b99274}
  .cell.on b{color:#5a2d00}
  .cell i{font:400 11.5px/1 sans-serif;font-style:normal;color:#cdb6a0;margin-top:${Math.round(GR.cellH * 0.14)}px}
  .cell.on i{color:#c85a0c}
  .cell u{font:400 11px/1 sans-serif;text-decoration:none;color:#b99274;margin-top:${Math.round(GR.cellH * 0.12)}px}
  .cum div{position:absolute;left:0;right:0;text-align:center;font:400 14px/1 sans-serif;color:#8a5a2b}
  .cum .d2{font-size:12.5px;color:#a06a33}
  .cum .d3{font-size:12.5px;color:#b99274}
  .btn{position:absolute;border-radius:20px;display:flex;align-items:center;justify-content:center;font:400 20px/1 sans-serif}
  .btn.main{background:#ff7a18;color:#fff;border:2.5px solid rgba(255,255,255,.6);box-sizing:border-box}
  .btn.ghost{background:rgba(255,255,255,.95);color:#ff7a18;border:2px solid #ff7a18;box-sizing:border-box}
  .capnote{position:absolute;left:0;right:0;bottom:6px;text-align:center;font-size:10.5px;color:#a8998a}
</style></head><body>
  <h1>学习记录页：点「近 7 天」柱子切到那天 + 每格记录该模块的学习时长</h1>
  <h2>375×812 实测几何（todayGeom · 柱状图命中区 ${CH.days.length} 列 × ${CH.colW.toFixed(1)}px · 格子 ${GR.cellW.toFixed(0)}×${GR.cellH} · 三行时长${GR.showDur ? '已开启' : '已收起'}）</h2>
  <div class="wrap">
    <div class="col">
      <p class="cap">默认进来：看今天，最右一列高亮；九格第三行是各玩法今天用了多久</p>
      ${phone(TODAY, '今天：拼单词 12次 83% · 2分；配对 4次 100% · 45秒')}
    </div>
    <div class="col">
      <p class="cap">点左边第二根柱子：整页切到昨天（标题带日期、数字全换），再点最右一根回今天</p>
      ${phone(YEST, '昨天：拼单词 3次 100% · 3分；辨音 5次 80% · 1分')}
    </div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-today-days.html'), html, 'utf8');
console.log('学习记录预览 → docs/preview-today-days.html  列宽 ' + CH.colW.toFixed(1) + ' · 格子 ' +
  GR.cellW.toFixed(0) + 'x' + GR.cellH + ' · showDur ' + GR.showDur);
