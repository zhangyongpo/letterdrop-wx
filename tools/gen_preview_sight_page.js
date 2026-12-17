// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_sight_page.js
// 生成 docs/preview-sight-page.html：两屏预览
//   ① 模式选择页：多了第 8 张卡「拼写 · 整体认读」
//   ② 整词拼写页：候选是认读体块（块内连排、块间大空隙），点中的块垫琥珀底板
// 纯 HTML/CSS 复刻，只用于对样式，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');
const sight = require(path.join(__dirname, '..', 'utils', 'sight.js'));

const ROOT = path.join(__dirname, '..');

const FULL = [
  ['单词拼写', '听音 / 看中文，拼出单词'],
  ['拼写 · 整体认读', '拼不出来的词，按认读体一块一块拼'],
  ['单词听写', '按节奏听发音，写单词'],
  ['全部单词', '浏览本单元所有单词']
];
const TILES = [
  ['单词对对碰', '英中配对消除'],
  ['字母连连', '拖动字母连成词'],
  ['错词本', '错的词集中练'],
  ['认读闪卡', '整词多见面']
];

const menu = FULL.map(([t, s], i) => `
    <div class="mcard ${i === 1 ? 'hot' : ''}">
      <div class="mt">${t}</div>
      <div class="ms">${s}</div>
    </div>`).join('') + `
    <div class="tiles">${TILES.map(([t, s]) => `
      <div class="tcard"><div class="tt">${t}</div><div class="ts">${s}</div></div>`).join('')}
    </div>`;

// 拼写页：已经点了 mo 这一块
const WORD = 'mother';
const units = sight.unitsOf(WORD);
const typed = 'mo';

const block = (u, on, k) => `<div class="blk c${k} ${on ? 'on' : ''}">${u}</div>`;
// 打乱展示顺序：点中的那块排最后
const shown = units.slice(1).concat(units.slice(0, 1));
const candHtml = shown.map((x, i) => block(x.t, i === shown.length - 1, i % 2)).join('');

const spell = `
  <div class="topbar"><div class="back">‹</div></div>
  <div class="prog">第 1 / 95 个</div>
  <div class="hint">拼不出来的词，按认读体一块一块拼</div>
  <div class="staffbox">
    <i class="ln l0"></i><i class="ln l1"></i><i class="ln l2"></i><i class="ln l3"></i>
    <div class="typed">${typed}</div>
  </div>
  <div class="cands">${candHtml}</div>
  <div class="foot"><div class="spk">🔊</div></div>`;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>整体认读拼写 · 界面预览</title>
<style>
  html,body{width:390px;box-sizing:border-box;margin:0}
  body{background:#f3f1ea;color:#1f2937;padding:14px;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .cap{font-size:11.5px;color:#9ca3af;margin:0 0 8px 2px}
  .screen{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:14px 12px 18px;
          margin-bottom:16px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .mcard{background:#ff7a18;border:3px solid rgba(255,255,255,.6);border-radius:22px;
         padding:10px 16px;margin-bottom:8px;color:#fff}
  .mcard.hot{box-shadow:0 0 0 4px rgba(194,65,12,.18), 0 3px 10px rgba(0,0,0,.12)}
  .tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-top:11px}
  .tcard{height:108px;background:#ff7a18;border:3px solid rgba(255,255,255,.6);border-radius:18px;
         color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
  .tt{font:700 25px/1.1 sans-serif}
  .ts{font:400 13px/1 sans-serif;opacity:.92}
  .mt{font:700 20px/1.25 sans-serif}
  .ms{font:400 11px/1.4 sans-serif;opacity:.92;margin-top:2px}
  .topbar{height:26px}.back{font:700 22px/26px sans-serif;color:#8a5a2b}
  .prog{text-align:center;font:400 19px/1 sans-serif;color:#b06a2b;margin:6px 0 2px}
  .hint{text-align:center;font:400 12px/1.4 sans-serif;color:#c99a6a;margin-bottom:10px}
  .staffbox{position:relative;height:98px;border:2px solid rgba(255,122,24,.5);border-radius:18px;
            background:rgba(255,255,255,.97);margin-bottom:16px}
  .ln{position:absolute;left:10px;right:10px;height:1px;background:rgba(90,150,210,.6)}
  .ln.l1,.ln.l2{background:rgba(90,150,210,.35)}
  .ln.l0{top:15px}.ln.l1{top:37px}.ln.l2{top:59px}.ln.l3{top:81px}
  .typed{position:absolute;left:0;right:0;top:15px;height:44px;display:flex;align-items:flex-end;
         justify-content:center;font:400 40px/1 "Andika","Segoe UI",sans-serif;color:#5a2d00}
  .cands{display:flex;flex-wrap:wrap;gap:22px;justify-content:center}
  .blk{height:58px;padding:0 14px;border-radius:18px;display:flex;align-items:center;justify-content:center;
       font:700 27px/1 sans-serif;color:#3d2b1f;background:#ffd7a8;border:3px solid rgba(255,255,255,.85)}
  .blk.c1{background:#c9e7ff}
  .blk.on{background:rgba(194,65,12,.16);border-color:#5a2d00;border-width:5px}
  .foot{display:flex;justify-content:center;margin-top:18px}
  .spk{width:74px;height:74px;border-radius:50%;background:#ff7a18;color:#fff;
       display:flex;align-items:center;justify-content:center;font-size:30px}
</style></head>
<body>
  <p class="cap">① 模式选择页：前 4 张全宽（「拼写 · 整体认读」第 2 位），后 4 张两两成排</p>
  <div class="screen">${menu}</div>

  <p class="cap">② 整词拼写页：每个认读体是一个整体（mother 现在切成 mo / th / er 三个长条），点中整块填进四线格</p>
  <div class="screen">${spell}</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-sight-page.html'), html, 'utf8');
console.log('已写入 docs/preview-sight-page.html');
