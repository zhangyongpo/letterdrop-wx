// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_lexdl.js
// 词典「下载发音」模态卡预览：0% / 63% / 完成后解锁，三栏并排（样式按 drawLexDownload 复刻）
// 运行：node tools/gen_preview_lexdl.js   → docs/preview-lexdl.html

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const W = 375, H = 812;
const CARD_W = Math.min(300, W - 56);
const CARD_H = 132;
const CARD_Y = Math.round(H * 0.40);

function spinner(pct, size, r, stroke) {
  const c = size / 2;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(255,122,24,.20)" stroke-width="${stroke}"/>
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#ff7a18" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${(2 * Math.PI * r * 1.45 / 2).toFixed(1)} ${(2 * Math.PI * r).toFixed(1)}"
      transform="rotate(${-90 + pct * 3.6} ${c} ${c})"/>
  </svg>`;
}

function modal(pct, name) {
  const barX = 26, barW = CARD_W - 52, barY = CARD_H - 22, barH = 6;
  return `<div class="mask"></div>
  <div class="card" style="width:${CARD_W}px;height:${CARD_H}px;top:${CARD_Y}px">
    <div class="spin">${spinner(pct, 44, 13, 4)}</div>
    <div class="t1">正在下载${name}发音</div>
    <div class="t2">${Math.round(pct)}% · 下完自动播放</div>
    <div class="bar" style="left:${barX}px;width:${barW}px;top:${barY}px;height:${barH}px">
      <div class="fill" style="width:${pct > 0.5 ? Math.max(6, barW * pct / 100) : 0}px;height:${barH}px"></div>
    </div>
  </div>`;
}

function phone(inner, caption) {
  return `<div class="col"><p class="cap">${caption}</p>
    <div class="phone" style="width:${W}px;height:${H}px">
      <div class="title">词典</div>
      <div class="search">🔍&nbsp;&nbsp;搜索中文或英文</div>
      <div class="rows">
        ${['butterfly　蝴蝶　G3 · Unit 3', 'orange　橙子　G3 · Unit 3', 'believe　相信　G5 · Unit 2',
      'dinosaur　恐龙　G4 · Unit 5', 'library　图书馆　G4 · Unit 1', 'weekend　周末　G6 · Unit 3']
      .map((t) => `<div class="row2"><span>${t}</span><span class="spk">🔈</span></div>`).join('')}
      </div>
      ${inner}
    </div>
  </div>`;
}

const html = `<!doctype html><meta charset="utf-8">
<style>
  body{margin:0;padding:26px 30px 40px;background:#fbf6ef;
       font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#3f2a12}
  h1{font-size:17px;margin:0 0 6px;font-weight:600}
  h2{font-size:12.5px;margin:0 0 20px;font-weight:400;color:#8a6a48}
  .wrap{display:flex;gap:26px;align-items:flex-start}
  .col{width:${W}px}
  .cap{font-size:12px;color:#7a5a38;margin:0 0 8px;text-align:center}
  .phone{position:relative;background:#fdf1e3;border-radius:26px;overflow:hidden;
         box-shadow:0 6px 22px rgba(120,70,20,.13)}
  .title{position:absolute;top:52px;left:0;right:0;text-align:center;font-size:26px;color:#5a2d00}
  .search{position:absolute;top:92px;left:16px;right:16px;height:46px;background:#fff;border-radius:14px;
          border:2px solid rgba(255,122,24,.28);color:#b99274;font-size:14px;
          display:flex;align-items:center;padding-left:18px;box-sizing:border-box}
  .rows{position:absolute;top:152px;left:16px;right:16px;display:flex;flex-direction:column;gap:8px}
  .row2{height:86px;background:rgba(255,255,255,.95);border-radius:14px;display:flex;
        align-items:center;justify-content:space-between;padding:0 14px;font-size:13px;color:#5a4326}
  .spk{font-size:16px;color:#ff7a18}
  .mask{position:absolute;inset:0;background:rgba(58,32,8,.34)}
  .card{position:absolute;left:${(W - CARD_W) / 2}px;background:#fff;border-radius:22px;
        box-shadow:0 8px 22px rgba(40,20,0,.28)}
  .spin{position:absolute;top:18px;left:50%;transform:translateX(-50%)}
  .t1{position:absolute;top:70px;left:0;right:0;text-align:center;font-size:15px;color:#5a2d00}
  .t2{position:absolute;top:92px;left:0;right:0;text-align:center;font-size:12px;color:#a06a33}
  .bar{position:absolute;background:rgba(255,122,24,.16);border-radius:3px;overflow:hidden}
  .fill{position:absolute;left:0;top:0;background:#ff7a18;border-radius:3px}
  .note{margin-top:22px;font-size:12px;color:#8a6a48;line-height:1.7}
</style>
<h1>词典点陌生册的单词：整页压暗 + 居中「下载中」，期间不许点，下完自动播并解锁</h1>
<h2>遮罩 rgba(58,32,8,.34) 盖满全屏 · 卡片 ${CARD_W}×${CARD_H}px 居中（y=${CARD_Y}）· 触摸在 handleTouchStart 就被吃掉，滚动也挡</h2>
<div class="wrap">
  ${phone(modal(0, '三下'), '刚点 → 0%：环起转，进度条还没长')}
  ${phone(modal(63, '五上'), '下载中 → 63%：数字与进度条同步走')}
  ${phone('', '下完 → 遮罩撤掉、列表恢复可点，并自动播这个词')}
</div>
<p class="note">兜底：15 秒还没下完会自动解锁（分包转后台继续下，这次不自动播），避免弱网把孩子锁在遮罩里。<br>
下载失败同样解锁并提示「检查网络后再点一次」；返回键在遮罩期间不可用，和解锁后一致。</p>
`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-lexdl.html'), html, 'utf8');
console.log('lexdl preview → docs/preview-lexdl.html  卡片 ' + CARD_W + '×' + CARD_H + ' @ y=' + CARD_Y);
