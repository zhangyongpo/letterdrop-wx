// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_spell_cn.js
// 生成 docs/preview-spell-cn.html：练习方式合并后的三屏预览
//   ① 配置页：只剩「干扰强度」（原来那一排「听音拼单词 / 中文转单词」已删）
//   ② 拼写页默认：只有四线格 + 候选字母 + 底部「听发音」和「看中文」
//   ③ 点开「看中文」：释义出现在进度行下面，按钮变「收起中文」
// 纯 HTML/CSS 复刻，只用于对样式，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const staff = (letters, hint) => `
  <div class="staff">
    ${[0, 1, 2, 3].map((k) => `<i class="ln l${k}"></i>`).join('')}
    ${letters ? `<div class="letters">${letters.map((c) => `<span>${c}</span>`).join('')}</div>`
              : `<div class="hint">点击下方字母，拼出听到的单词</div>`}
  </div>`;

const tile = (ch, i) => `<div class="tile c${i % 4}">${ch}</div>`;

const screen = (o) => `
  <div class="screen">
    <div class="topbar"><div class="back">‹</div></div>
    <div class="prog">第 1 / 12 个</div>
    ${staff(o.typed)}
    <div class="cands">${(o.cands || []).map(tile).join('')}</div>
    <div class="foot">
      <div class="cnline">${o.meaning ? o.meaning : ''}</div>
      <div class="btns">
        <div class="spk">🔊</div>
        <div class="cn ${o.meaning ? 'on' : ''}">${o.meaning ? '收起中文' : '看中文'}</div>
      </div>
    </div>
  </div>`;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>听音拼 + 看中文 · 界面预览</title>
<style>
  html,body{width:390px;box-sizing:border-box;margin:0}
  body{background:#f3f1ea;color:#1f2937;padding:14px;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  .cap{font-size:11.5px;color:#9ca3af;margin:0 0 8px 2px}
  h1{font-size:15px;margin:0 0 10px;color:#6b7280;font-weight:600}
  .screen{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:14px 12px 18px;
          margin-bottom:16px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .topbar{height:26px}.back{font:700 22px/26px sans-serif;color:#8a5a2b}
  .prog{text-align:center;font:400 19px/1 sans-serif;color:#b06a2b;margin:2px 0 4px}
  .meaning{text-align:center;font:400 17px/1.2 sans-serif;color:#b06a2b;margin:2px 0 6px}
  .staff{position:relative;height:98px;border:2px solid rgba(255,122,24,.5);border-radius:18px;
         background:rgba(255,255,255,.97);margin:6px 0 16px}
  .ln{position:absolute;left:10px;right:10px;height:1px;background:rgba(90,150,210,.6)}
  .ln.l1,.ln.l2{background:rgba(90,150,210,.35)}
  .ln.l0{top:15px}.ln.l1{top:37px}.ln.l2{top:59px}.ln.l3{top:81px}
  .letters{position:absolute;left:0;right:0;top:15px;height:44px;display:flex;align-items:flex-end;
           justify-content:center;font:400 40px/1 "Andika","Segoe UI",sans-serif;color:#5a2d00}
  .letters span{margin:0 3px}
  .hint{position:absolute;left:0;right:0;top:44px;text-align:center;
        font:400 15px/1.4 sans-serif;color:#bbb}
  .cands{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:14px}
  .tile{height:52px;border-radius:14px;display:flex;align-items:center;justify-content:center;
        font:700 26px/1 "Andika","Segoe UI",sans-serif;color:#3d2b1f;
        border:3px solid rgba(255,255,255,.85);background:#ffd7a8;box-shadow:0 1px 2px rgba(0,0,0,.06)}
  .tile.c1{background:#c9e7ff}.tile.c2{background:#d8f3d0}.tile.c3{background:#ffe3ef}
  .foot{display:flex;flex-direction:column;justify-content:center;height:132px}
  .cnline{height:26px;line-height:26px;text-align:center;font:400 18px/26px sans-serif;color:#b06a2b}
  .btns{display:flex;align-items:center;justify-content:center;gap:14px;height:96px}
  .spk{width:84px;height:84px;border-radius:50%;background:#ff7a18;color:#fff;
       display:flex;align-items:center;justify-content:center;font-size:32px}
  .cn{width:136px;height:54px;border-radius:16px;background:#fff;border:2px solid #ff7a18;
      color:#ff7a18;display:flex;align-items:center;justify-content:center;font:700 20px/1 sans-serif}
  .cn.on{background:rgba(255,122,24,.14)}
  .cfg{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:18px 12px 20px;
       margin-bottom:16px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .cfg h2{text-align:center;font:700 26px/1 sans-serif;color:#5a2d00;margin:2px 0 8px}
  .cfg .sub{text-align:center;font:400 14px/1 sans-serif;color:#b06a2b;margin-bottom:18px}
  .cfg .lab{font:700 14px/1 sans-serif;color:#8a5a2b;margin:0 0 8px 8px}
  .card{background:#fff;border:2px solid rgba(255,122,24,.35);border-radius:16px;padding:10px 14px;
        margin-bottom:10px;color:#5a2d00}
  .card b{display:block;font:700 18px/1.2 sans-serif}
  .card i{display:block;font:400 12px/1.4 sans-serif;color:#b06a2b;font-style:normal;margin-top:2px}
  .card.sel{background:#fff3e3;border-color:#ff7a18}
  .start{margin-top:14px;height:56px;border-radius:16px;background:#ff7a18;color:#fff;
         display:flex;align-items:center;justify-content:center;font:700 24px/1 sans-serif}
</style></head>
<body>
  <h1>练习方式合并：「听音拼单词 + 中文转单词」→ 一条线 + 「看中文」按钮</h1>

  <p class="cap">① 配置页：练习方式那一排没了，只剩干扰强度</p>
  <div class="cfg">
    <h2>单词拼写</h2>
    <div class="sub">先听音拼，卡住再点「看中文」</div>
    <div class="lab">干扰强度</div>
    <div class="card sel"><b>无干扰</b><i>只用单词本身字母</i></div>
    <div class="card"><b>一倍字母干扰</b><i>额外混入 1×词长 的字母</i></div>
    <div class="card"><b>两倍字母干扰</b><i>额外混入 2×词长 的字母</i></div>
    <div class="start">开始</div>
  </div>

  <p class="cap">② 拼写页默认：只听音，释义藏着；底部「听发音」+「看中文」</p>
  ${screen({ typed: ['b'], cands: ['b', 'r', 'i', 'd', 'a', 't', 'o', 'n', 'e', 's'] })}

  <p class="cap">③ 卡住点「看中文」：释义就出现在按钮正上方一排，抬头就能对上（原来看在进度行下面，离得太远）</p>
  ${screen({ typed: ['b'], cands: ['b', 'r', 'i', 'd', 'a', 't', 'o', 'n', 'e', 's'], meaning: '鸟' })}
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-spell-cn.html'), html, 'utf8');
console.log('已写入 docs/preview-spell-cn.html');
