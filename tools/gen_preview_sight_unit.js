// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_sight_unit.js
// 生成 docs/preview-sight-unit.html：认读流程加了「选单元 + 干扰强度 + 音图可切词」后的三屏预览
//   ① 章节页：每张卡显示本单元有多少整词，0 个整词的单元置灰
//   ② 配置页：和普通拼写共用同一页，只保留干扰强度（这次的干扰项是「干扰块」）
//   ③ 拼写页：一倍干扰——3 个真块 + 3 个干扰块，块级打乱，孩子要自己挑
// 纯 HTML/CSS 复刻，只用于对样式，不参与游戏逻辑。

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

const chapter = (o) => `
  <div class="ch ${o.off ? 'off' : ''}">
    <div class="chn">${o.name}</div>
    <div class="chs">${o.sub}</div>
  </div>`;

const blk = (u, i, on) => `<div class="blk c${i % 4} ${on ? 'on' : ''}">${u}</div>`;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>整体认读 · 选单元 + 干扰强度</title>
<style>
  html,body{width:390px;box-sizing:border-box;margin:0}
  body{background:#f3f1ea;color:#1f2937;padding:14px;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:14px;margin:0 0 10px;color:#6b7280;font-weight:600}
  .cap{font-size:11.5px;color:#9ca3af;margin:0 0 8px 2px}
  .screen{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:16px 14px 18px;
          margin-bottom:16px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
  .title{text-align:center;font:700 28px/1.2 sans-serif;color:#5a2d00}
  .sub{text-align:center;font:400 14px/1.4 sans-serif;color:#8a5a2b;margin:6px 0 14px}
  .ch{background:#ff7a18;border:3px solid rgba(255,255,255,.6);border-radius:18px;
      padding:9px 16px;margin-bottom:9px;color:#fff}
  .chn{font:700 18px/1.25 sans-serif}
  .chs{font:400 11.5px/1.4 sans-serif;opacity:.92;margin-top:1px}
  .ch.off{background:#e8dccd;color:#a89a89;border-color:rgba(255,255,255,.4)}
  .lab{font:700 14px/1 sans-serif;color:#8a5a2b;margin:0 0 8px 6px}
  .card{background:#fff;border:2px solid rgba(255,122,24,.35);border-radius:16px;
        padding:10px 14px;margin-bottom:10px;color:#5a2d00}
  .card b{display:block;font:700 18px/1.2 sans-serif}
  .card i{display:block;font:400 12px/1.4 sans-serif;color:#b06a2b;font-style:normal;margin-top:2px}
  .card.sel{background:#fff3e3;border-color:#ff7a18}
  .start{margin-top:12px;height:54px;border-radius:16px;background:#ff7a18;color:#fff;
         display:flex;align-items:center;justify-content:center;font:700 24px/1 sans-serif}
  .prog{text-align:center;font:400 18px/1 sans-serif;color:#b06a2b;margin:2px 0 10px}
  .cands{display:flex;flex-wrap:wrap;gap:16px 14px;justify-content:center;padding:6px 0 2px}
  .blk{height:56px;padding:0 13px;border-radius:16px;display:flex;align-items:center;
       justify-content:center;font:700 24px/1 "Andika","Segoe UI",sans-serif;color:#3d2b1f;
       border:3px solid rgba(255,255,255,.85);background:#ffd7a8}
  .blk.c1{background:#c9e7ff}.blk.c2{background:#d8f3d0}.blk.c3{background:#ffe3ef}
  .blk.on{background:rgba(194,65,12,.16);border-color:#5a2d00;border-width:5px}
  .note{font-size:11px;color:#9ca3af;margin:8px 2px 0;line-height:1.5}
</style></head>
<body>
  <h1>整体认读：只练本单元的词（含音图可切词）+ 干扰块</h1>

  <p class="cap">① 章节页：每张卡写「N 个词」（= 本单元能分块的词），没有可练词的单元置灰</p>
  <div class="screen">
    <div class="title">三年级上册</div>
    <div class="sub">选择单元：只练这个单元里能分块的词</div>
    ${chapter({ name: 'Welcome unit（起始单元）', sub: '18 个词' })}
    ${chapter({ name: 'Unit 1 · 交友问候', sub: '29 个词' })}
    ${chapter({ name: 'Unit 2 · 颜色世界', sub: '25 个词' })}
    ${chapter({ name: 'Unit 3 · 数字动物', sub: '20 个词' })}
    ${chapter({ name: 'Unit 4 · 学习用品', sub: '11 个词' })}
    ${chapter({ name: 'Unit 5 · 教室方位', sub: '20 个词' })}
    ${chapter({ name: 'Unit 6 · 家庭成员', sub: '20 个词' })}
    ${chapter({ name: '全书词表', sub: '全六册 610 个词' })}
  </div>
  <p class="note">△ 一个可练词都没有的单元才会像灰色卡那样点不动（绝大多数单元都能练）。全书词表那张汇总六册 610 条。</p>

  <p class="cap">② 配置页：标题换成「拼写 · 整体认读」，干扰项是「干扰块」</p>
  <div class="screen">
    <div class="title">拼写 · 整体认读</div>
    <div class="sub">按读音块一块一块拼，长词也拆得开</div>
    <div class="lab">干扰强度</div>
    <div class="card sel"><b>无干扰</b><i>只放这个词的读音块</i></div>
    <div class="card"><b>一倍干扰块</b><i>额外混入 1×块数 的假块</i></div>
    <div class="card"><b>两倍干扰块</b><i>额外混入 2×块数 的假块</i></div>
    <div class="start">开始</div>
  </div>

  <p class="cap">③ 拼写页（无干扰 · school）：音图可切词也按读音块拼，s / ch / oo / l</p>
  <div class="screen">
    <div class="prog">第 4 / 11 个</div>
    <div class="cands">
      ${blk('oo', 0, true)}
      ${blk('ch', 1)}
      ${blk('l', 2)}
      ${blk('s', 3)}
    </div>
    <p class="note">点中的块变琥珀色，字母按序填进四线格。整词（mother = mo/th/er）走人工认读体，可切词（school = s/ch/oo/l）走音图块，两者共用这一套候选区。</p>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-sight-unit.html'), html, 'utf8');
console.log('已写入 docs/preview-sight-unit.html');
