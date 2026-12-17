// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_sight.js
// 生成 docs/preview-sight.html：认读体切分的样子（整词 → 认读体 → 读音）。
// 纯 HTML/CSS 复刻，只用于对样式，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');
const sight = require(path.join(__dirname, '..', 'utils', 'sight.js'));

const ROOT = path.join(__dirname, '..');

const WORDS = [
  ['two', '二'], ['one', '一'], ['what', '什么'], ['mother', '妈妈'],
  ['sure', '确定的'], ['listen', '听'], ['climb', '爬'], ['island', '岛'],
  ['bookshelf', '书架'], ['chocolate', '巧克力'], ['favourite', '最喜欢的'],
  ['scientist', '科学家'], ['everybody', '每个人'], ['orange', '橙子'],
  ['money', '钱'], ['tiger', '老虎']
];

const row = (w, cn) => {
  const u = sight.unitsOf(w);
  const cells = u.map((x, i) => `
      <div class="u">
        <div class="t">${x.t}</div>
        <div class="i">${x.ipa || '·'}</div>
      </div>${i < u.length - 1 ? '<div class="dot"></div>' : ''}`).join('');
  return `
  <div class="row">
    <div class="units">${cells}</div>
    <div class="cn">${cn}</div>
    <div class="n">${u.length} 块</div>
  </div>`;
};

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>认读体切分预览</title>
<style>
  html,body{width:390px;box-sizing:border-box;margin:0}
  body{padding:16px 14px 24px;background:#f3f1ea;color:#1f2937;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:15px;margin:0 0 4px;color:#374151;font-weight:700}
  .sub{font-size:11.5px;color:#9ca3af;margin:0 0 14px;line-height:1.55}
  .row{background:#fff;border-radius:14px;box-shadow:0 1px 6px rgba(0,0,0,.07);
       padding:10px 14px;margin-bottom:10px;display:flex;align-items:center;gap:10px}
  .units{display:flex;align-items:flex-end;flex:1}
  .u{display:flex;flex-direction:column;align-items:center}
  .t{font:400 27px/1.1 "Andika","Segoe UI",sans-serif;color:#c2410c;letter-spacing:.5px}
  .i{font:400 11px/1.4 "Segoe UI",sans-serif;color:#9ca3af;margin-top:2px}
  .dot{width:5px;height:5px;border-radius:50%;background:rgba(90,45,0,.22);margin:0 7px 13px}
  .cn{font-size:12px;color:#8a5a2b;white-space:nowrap}
  .n{font-size:11px;color:#c9c3b8;white-space:nowrap}
</style></head>
<body>
  <h1>整体认读 · 认读体切分</h1>
  <p class="sub">整词不再是一整团：按「一眼认下来」的认读体切开，块下是该块在这个词里的读音。块本身不按字母硬拼，避免教错。</p>
  ${WORDS.map(([w, cn]) => row(w, cn)).join('')}
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-sight.html'), html, 'utf8');
console.log('已写入 docs/preview-sight.html');
