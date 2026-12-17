// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_spell_dialog.js
// 生成 docs/preview-spell-dialog.html：答对弹框（原来的单格样式）
//   ① 拼写页答对：一格四线三格放正确词（可拼词在本词里的音图块打淡点）+ 释义 + 两按钮
//   ② 整词认读答对：长得和可拼词一样，不打认读体分块
//   ③ 连对啦：同样一格，按钮是「继续」
// 纯 HTML/CSS 复刻，只用于对样式，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// 一格四线三格；字母按普通文本流排开，天然共用一条基线（不会上下错行）
const staff = (text, color) => `
  <div class="staff">
    ${[0, 1, 2, 3].map((k) => `<i class="ln l${k}"></i>`).join('')}
    <div class="letters" style="color:${color}">${String(text).split('').map((ch) => `<span>${ch}</span>`).join('')}</div>
  </div>`;

const card = (o) => `
  <div class="card">
    <div class="title">${o.title || '拼对啦！'}</div>
    ${staff(o.word, '#5a2d00')}
    <div class="meaning">${o.meaning}</div>
    <div class="btns">
      <div class="btn ghost">听发音</div>
      <div class="btn solid">${o.next || '下一个'}</div>
    </div>
  </div>`;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>答对弹框样式预览</title>
<style>
  html,body{width:390px;box-sizing:border-box;margin:0}
  body{padding:16px 14px 26px;background:#f3f1ea;color:#1f2937;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:15px;margin:0 0 12px;color:#6b7280;font-weight:600}
  .wrap{display:flex;flex-direction:column;gap:16px}
  .card{position:relative;width:100%;box-sizing:border-box;border-radius:20px;background:#fff;
        box-shadow:0 2px 10px rgba(0,0,0,.10);padding:18px 22px 16px}
  .title{text-align:center;font:700 26px/1 sans-serif;color:#2e7d32;margin-bottom:16px}
  .staff{position:relative;height:70px;border:1.4px solid rgba(90,150,210,.45);border-radius:10px}
  .ln{position:absolute;left:8px;right:8px;height:1px;background:rgba(90,150,210,.50)}
  .ln.l1,.ln.l2{background:rgba(90,150,210,.26)}
  .ln.l0{top:7px} .ln.l1{top:24.6px} .ln.l2{top:42.2px} .ln.l3{top:59.8px}
  /* 字母基线对齐第 3 条线（top:42.2px）：盒子底边 = 基线 + 字体下伸部（约 0.2em），故 bottom = 70 - (42.2 + 7.2) ≈ 20.6 */
  .letters{position:absolute;left:10px;right:10px;bottom:20.6px;text-align:center;white-space:nowrap;
           font:400 36px/1 "Andika","Segoe UI",sans-serif}
  .letters span{display:inline}
  .meaning{text-align:center;font:400 20px/1 sans-serif;color:#8a5a2b;margin:16px 0 0}
  .btns{display:flex;gap:12px;margin-top:18px}
  .btn{flex:1;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;
       font:700 15px/1 sans-serif}
  .ghost{background:#fff;border:2px solid #ff7a18;color:#ff7a18}
  .solid{background:#ff7a18;color:#fff}
  .cap{font-size:11.5px;color:#9ca3af;margin-top:6px;text-align:center}
</style></head>
<body>
  <h1>答对弹框（单格，回到原来的样式）</h1>
  <div class="wrap">
    <div>
      ${card({ word: 'butterfly', meaning: '蝴蝶' })}
      <div class="cap">字母坐在第 3 条线上（中格底），不再贴最下面一条线</div>
    </div>
    <div>
      ${card({ word: 'two', meaning: '二' })}
      <div class="cap">整词认读：和可拼词长得一模一样</div>
    </div>
    <div>
      ${card({ word: 'chocolate', meaning: '巧克力' })}
      <div class="cap">9 字母长词：字号自动收小，不出格</div>
    </div>
    <div>
      ${card({ title: '连对啦！', word: 'cat', meaning: '猫', next: '继续' })}
      <div class="cap">连对啦：同样一格，按钮是「继续」</div>
    </div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-spell-dialog.html'), html, 'utf8');
console.log('已写入 docs/preview-spell-dialog.html');
