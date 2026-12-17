// tools/gen_preview_today2.js
// 「今日学习」改版预览：首页细条（未学 / 已学）+ 点开后的学习记录详情页
// 几何全部取自 game.js 实测（navCards / todayGeom），不手抄坐标，避免与代码漂移。
// → docs/preview-today2.html
// 用法：node tools/gen_preview_today2.js
'use strict';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

// ---------- 造一份「今天 6 词、连续 3 天」的学习记录 ----------
function dayKey(d) {
  const m = d.getMonth() + 1, dd = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
}
function back(n) { const t = new Date(); t.setDate(t.getDate() - n); return dayKey(t); }
const today = back(0);

const fake = {
  wrong: {
    'g3:x1': { en: 'butterfly', cn: '蝴蝶', grade: 'g3', n: 3 },
    'g3:x2': { en: 'dinosaur', cn: '恐龙', grade: 'g3', n: 1 }
  },
  stats: { practice: 96, correct: 84 },
  days: {
    [back(6)]: { p: 6, c: 5, ws: { 'g3:a1': 1, 'g3:a2': 1, 'g3:a3': 1 } },
    [back(4)]: { p: 10, c: 8, ws: { 'g3:b1': 1, 'g3:b2': 1, 'g3:b3': 1, 'g3:b4': 1, 'g3:b5': 1 } },
    [back(3)]: { p: 4, c: 4, ws: { 'g3:c1': 1, 'g3:c2': 1 } },
    [back(2)]: { p: 12, c: 11, ws: { 'g3:d1': 1, 'g3:d2': 1, 'g3:d3': 1, 'g3:d4': 1, 'g3:d5': 1, 'g3:d6': 1, 'g3:d7': 1 } },
    [back(1)]: { p: 9, c: 8, ws: { 'g3:e1': 1, 'g3:e2': 1, 'g3:e3': 1, 'g3:e4': 1 } },
    [today]: { p: 8, c: 6, ws: { 'g3:f1': 1, 'g3:f2': 1, 'g3:f3': 1, 'g3:f4': 1, 'g3:f5': 1, 'g3:f6': 1 } }
  },
  streak: { last: today, days: 3 }
};
const store = { letter_progress_v1: JSON.stringify(fake) };

// ---------- game.js 桩 ----------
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

const { BOOKS } = require(path.join(ROOT, 'data', 'book_index.js'));
const game = require(path.join(ROOT, 'game.js'));
const dbg = game.__debug;
const progress = require(path.join(ROOT, 'utils', 'progress.js'));

const W = 375, H = 812;
const bookId = dbg.navBook();
const book = BOOKS[bookId];

dbg.goNav();
const cards = dbg.navCards();
const byKey = (k) => cards.find((c) => c.key === k);
const drop = byKey('drop'), dot = byKey('dot'), dict = byKey('dict'), todayBar = byKey('today');
const unitCards = cards.filter((c) => c.key === 'unit');
const chips = dbg.bookChips();

const box = (r, extra) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;${extra || ''}`;
const pill = (r, main, sub, sm) => `<div class="pill" style="${box(r)}"><b${sm ? ' class="sm"' : ''}>${main}</b><i>${sub}</i></div>`;

// 单元卡文案：与 drawUnitCard 同口径（小标签 Unit N / All + 英文名大字）
// 英文名排版：按真机 canvas 的字宽估（英文约 0.48em/字、中文 1em），先在 maxPx 试一行，
// 放不下逐级 −1px，到 15px 还放不下才按词折两行。不能用 testing 桩的 9px/字——那是给中文的，英文会高估一倍。
function fitEn(text, inner, maxPx, minPx) {
  const cjk = (ch) => /[\u4e00-\u9fa5]/.test(ch);
  const wid = (t, px) => Array.from(t).reduce((a, ch) => a + (cjk(ch) ? px : px * 0.52), 0);
  for (let px = maxPx; px >= minPx; px--) {
    if (wid(text, px) <= inner) return { px: px, lines: [text] };
  }
  const ws = String(text).split(' ');
  for (let px = minPx; px >= 13; px--) {
    let cur = '', out = [];
    ws.forEach((w) => {
      const nxt = cur ? cur + ' ' + w : w;
      if (wid(nxt, px) <= inner || !cur) cur = nxt; else { out.push(cur); cur = w; }
    });
    if (cur) out.push(cur);
    if (out.length <= 2 && out.every((l) => wid(l, px) <= inner)) return { px: px, lines: out };
  }
  return { px: minPx, lines: [text] };
}

function unitCardHtml(r, ch) {
  if (ch.all) return `<div class="pill u" style="${box(r)}"><div class="tag">All</div><div class="nm" style="font-size:20px">全部单元</div></div>`;
  const m = /Unit\s*(\d+)/i.exec(ch.name || '');
  const tag = m ? ('Unit ' + m[1]) : (ch.en || '');
  const en = String(ch.en || ch.name || '');
  const inner = r.w - 24;
  const maxPx = Math.floor(Math.min(20, r.h * 0.28, r.w * 0.18));
  const fit = fitEn(en, inner, maxPx, 15);
  return `<div class="pill u" style="${box(r)}"><div class="tag">${tag}</div><div class="nm" style="font-size:${fit.px}px">${fit.lines.join('<br>')}</div></div>`;
}

function navPhone(barSub, cap) {
  const chs = chips.map((c, i) => `<b class="chip${c.id === bookId ? ' on' : ''}" style="${box(c.rect)}">${['三上', '三下', '四上', '四下', '五上', '六上'][i]}</b>`).join('');
  const units = unitCards.map((c) => {
    const ch = c.id === 'all' ? { all: true } : book.chapters.find((x) => x.id === c.id);
    return unitCardHtml(c.rect, ch || { en: '', name: '' });
  }).join('');
  return `<div class="phone">
  <div class="title" style="top:${H * 0.072}px">字母拼拼</div>
  <div class="subtitle" style="top:${H * 0.122}px">找字母 · 选单元拼单词</div>
  <div class="lab" style="top:${drop.rect.y - 24}px;width:${drop.rect.w * 2 + 10}px"><span>找字母</span><i>最高 0 / 0</i></div>
  ${pill(drop.rect, '字母掉落', '抢点')}
  ${pill(dot.rect, '字母点点', '清屏')}
  <div class="lab" style="top:${chips[0].rect.y - 24}px;width:${chips[0].rect.w * 6 + 25}px"><span>拼单词</span><i>${book.title}</i></div>
  ${chs}
  ${units}
  <div class="lab" style="top:${dict.rect.y - 24}px;width:${dict.rect.w}px"><span>查词典</span><i>共 957 词</i></div>
  ${pill(dict.rect, '词典', '中英都能搜')}
  <div class="soft" style="${box(todayBar.rect)}"><b>今日学习</b><i>${barSub}</i></div>
  ${cap ? `<div class="capnote">${cap}</div>` : ''}
</div>`;
}

// ---------- 学习记录详情页 ----------
dbg.enterToday();
const g = dbg.todayGeom();
const L = g.layout;
const td = progress.getToday();
const recent = progress.getRecent(7);
const st = progress.getStats();
let maxW = 5;
recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
const colW = (W - 32 - 32) / 7;   // 卡片内左右各留 16
const CARD_X = 16;                     // 卡片左边距：卡片是定位父级，柱条坐标要相对卡片
const chartTop = 42;                   // 相对卡片顶：标题 22 + 余量
const chartH = Math.max(40, L.c2h - 42 - 32);
const WD = ['日', '一', '二', '三', '四', '五', '六'];
const bars = recent.map((d, i) => {
  const cx = 16 + colW * i + colW / 2;
  const bw = Math.min(22, colW * 0.54);
  const bh = d.words > 0 ? Math.max(4, Math.round(chartH * d.words / maxW)) : 0;
  const last = i === recent.length - 1;
  const p = String(d.day).split('-');
  const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
  return (bh > 0 ? `<div class="bar${last ? ' on' : ''}" style="left:${cx - bw / 2}px;top:${chartTop + chartH - bh}px;width:${bw}px;height:${bh}px"></div>
  <div class="bnum${last ? ' on' : ''}" style="left:${cx - 12}px;top:${chartTop + chartH - bh - 20}px">${d.words}</div>` : '') +
  `<div class="wday${last ? ' on' : ''}" style="left:${cx - 12}px;top:${chartTop + chartH + 4}px">${WD[wd]}</div>`;
}).join('');

const todayPhone = `<div class="phone">
  <div class="back" style="${box(g.back)}">‹</div>
  <div class="title sm2" style="top:${46 + 44}px">学习记录</div>
  <div class="card" style="left:16px;top:${L.c1y}px;width:${W - 32}px;height:${L.c1h}px">
    <div class="lb">今天学了</div>
    <div class="bignum" style="top:${L.c1h * 0.64}px">${td.words}<span>词</span></div>
    <div class="r1" style="top:${L.c1h * 0.34}px">答对 ${td.correct} / ${td.practice}</div>
    <div class="r2" style="top:${L.c1h * 0.62}px">连续 ${td.streakDays} 天</div>
    <div class="r3" style="top:${L.c1h * 0.86}px">正确率 ${td.acc}%</div>
  </div>
  <div class="card" style="left:16px;top:${L.c2y}px;width:${W - 32}px;height:${L.c2h}px">
    <div class="lb" style="top:22px">近 7 天</div>
    ${bars}
  </div>
  <div class="sum" style="top:${L.c3y + 14}px">累计 ${st.practice} 次 · 答对 ${st.correct} 次 · 正确率 ${Math.round(st.correct * 100 / st.practice)}%</div>
  <div class="sum2" style="top:${L.c3y + 36}px">还有 ${st.wrongKinds} 个错词待复习</div>
  <div class="pill btn" style="${box(g.review)}"><b>查看错词本</b></div>
</div>`;

const code = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
const mToday = /key: 'today'/.test(code) && /drawSoftCard/.test(code);

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>今日学习</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 6px;font-weight:600}
  h2{font-size:12px;margin:0 0 14px;color:#9ca3af;font-weight:400}
  .wrap{display:flex;gap:18px;align-items:flex-start}
  .col{width:386px}
  .cap{font-size:11.5px;color:#6b7280;margin:0 0 6px 2px}
  .phone{position:relative;width:375px;height:790px;background:linear-gradient(#fff7ee,#ffe9d2);
         border-radius:20px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .phone .title{position:absolute;left:0;right:0;text-align:center;transform:translateY(-50%);
                font:400 36px/1.1 sans-serif;color:#5a2d00}
  .phone .title.sm2{font-size:30px}
  .phone .subtitle{position:absolute;left:0;right:0;text-align:center;transform:translateY(-50%);
                   font:400 15px/1.4 sans-serif;color:#8a5a2b}
  .lab{position:absolute;left:8px;display:flex;justify-content:space-between;align-items:center;height:24px}
  .lab span{font:400 13px/1 sans-serif;color:#a06a33}
  .lab i{font:400 12px/1 sans-serif;color:#b99274;font-style:normal}
  .pill{position:absolute;background:#ff7a18;border-radius:16px;border:2.5px solid rgba(255,255,255,.6);
        color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 13px;
        gap:6px;overflow:hidden;box-sizing:border-box}
  .pill b{font:400 22px/1 sans-serif;white-space:nowrap}
  .pill b.sm{font-size:14px}
  .pill i{font:400 13px/1 sans-serif;color:rgba(255,255,255,.9);font-style:normal;white-space:nowrap}
  .pill.u{flex-direction:column;justify-content:center;align-items:flex-start;gap:4px}
  .pill.u .tag{font:400 12px/1 sans-serif;color:rgba(255,255,255,.8)}
  .pill.u .nm{font-weight:400;line-height:1.1;white-space:nowrap;max-width:100%;overflow:hidden}
  .pill.u .nm.wrap{white-space:normal;word-break:break-word}
  .chip{position:absolute;text-align:center;font:400 13px/32px sans-serif;border-radius:9px;
           background:rgba(255,255,255,.82);color:#a06a33;border:1.5px solid rgba(255,122,24,.38);box-sizing:border-box}
  .chip.on{background:#ff7a18;color:#fff;border-color:#ff7a18}
  .soft{position:absolute;background:rgba(255,255,255,.92);border:1.5px solid rgba(255,122,24,.5);
        border-radius:12px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;padding:0 16px}
  .soft b{font:400 16px/1 sans-serif;color:#c85a0c}
  .soft i{font:400 14px/1 sans-serif;color:#a06a33;font-style:normal}
  .card{position:absolute;background:rgba(255,255,255,.94);border-radius:18px}
  .card .lb{position:absolute;left:18px;top:16px;font:400 14px/1 sans-serif;color:#a98261}
  .bignum{position:absolute;left:18px;transform:translateY(-50%);font:400 40px/1 sans-serif;color:#5a2d00}
  .bignum span{font-size:16px;color:#a06a33;margin-left:4px}
  .r1,.r2,.r3{position:absolute;right:18px;transform:translateY(-50%);font:400 15px/1 sans-serif;color:#8a5a2b}
  .r3{font-size:13px;color:#b99274}
  .bar{position:absolute;border-radius:5px;background:rgba(255,150,70,.5)}
  .bar.on{background:#ff7a18}
  .bnum{position:absolute;width:24px;text-align:center;font:400 12px/1 sans-serif;color:#a98261}
  .bnum.on{color:#c85a0c}
  .wday{position:absolute;width:24px;text-align:center;font:400 12px/1 sans-serif;color:#b99274}
  .wday.on{color:#c85a0c}
  .sum,.sum2{position:absolute;left:0;right:0;text-align:center;font:400 14px/1 sans-serif;color:#8a5a2b}
  .sum2{font-size:13px;color:#b99274}
  .pill.btn{justify-content:center}
  .back{position:absolute;display:flex;align-items:center;justify-content:center;
        border-radius:20px;background:rgba(255,255,255,.7);border:1.5px solid rgba(160,106,51,.35);
        color:#8a5a2b;font:400 22px/1 sans-serif}
  .capnote{position:absolute;left:0;right:0;bottom:-18px;text-align:center;font-size:10.5px;color:#a8998a}
</style></head><body>
  <h1>首页「今日学习」已上移到标题下方第一块：外层只放按钮 + 一句简要信息，点开看详情</h1>
  <h2>375×812 实测几何（navCards / todayGeom 直接读取，非手抄）· 今日学习条 44px 高，紧贴副标下方（y=${todayBar.rect.y.toFixed(0)}），内容底 ${(dbg.navCards().reduce((a, c) => Math.max(a, c.rect.y + c.rect.h), 0)).toFixed(0)}px / 安全区 778px${mToday ? '' : '（源码未命中）'}</h2>
  <div class="wrap">
    <div class="col">
      <p class="cap">首页 · 今天还没练：条上只写「还没开始」</p>
      ${navPhone('还没开始')}
    </div>
    <div class="col">
      <p class="cap">首页 · 今天练了 6 词、连续 3 天：一句「6 词 · 连续 3 天」</p>
      ${navPhone('6 词 · 连续 3 天')}
    </div>
    <div class="col">
      <p class="cap">点条进入：今日 / 近 7 天柱状 / 累计，底部直达错词本</p>
      ${todayPhone}
    </div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-today2.html'), html, 'utf8');
console.log('今日学习预览 → docs/preview-today2.html  条底 ' + (todayBar.rect.y + todayBar.rect.h).toFixed(0) +
  ' · 今日卡 ' + L.c1y + '+' + L.c1h + ' · 7天卡 ' + L.c2y + '+' + L.c2h + ' · 按钮 ' + L.reviewY + '+' + L.reviewH);
