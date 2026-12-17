// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_type.js
// 全局字体/版式审计图：14 个页面的「标题字号 · 副标字号 · 返回键 y · 标题 y」实测对照 + 建议字阶
// 数据来自 game.js 各 draw* 函数的实际表达式（按 375×812 换算），运行：node tools/gen_preview_type.js

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// 375×812 实测
const rows = [
  ['首页', 'drawNav', 35.6, 15.0, null, 58.5],
  ['选册', 'drawGrade', 48.8, 18.8, 14, 89.3],
  ['单元列表', 'drawChapter', 48.8, 18.8, 14, 81.2],
  ['模式选择', 'drawSpellMode', 35.6, null, 14, 97.4],
  ['字母点点·配置', 'drawDotConfig', 31.9, 18.0, 14, 81.2],
  ['单词拼写·配置', 'drawSpellConfig', 31.9, 18.0, 14, 81.2],
  ['单词列表', 'drawWordList', 30.0, 14.0, 14, 73.1],
  ['词典', 'drawLexicon', 28.1, 15.8, 14, 60.9],
  ['学习记录', 'drawToday', 30.0, 13.9, 58, 90.0],
  ['错词本', 'drawProgress', 30.0, 15.0, 58, 90.0],
  ['认读闪卡', 'drawFlash', 30.0, 17.0, 14, 69.0],
  ['单词对对碰', 'drawMatch', 30.0, 13.0, 14, 56.8],
  ['字母连连', 'drawLink', 30.0, 15.8, 14, 73.1],
  ['单词听写', 'drawDictation', 30.0, 15.8, 14, 73.1]
];

const MAXP = 52;
const bar = (v, color, label) => v == null
  ? '<span class="none">—</span>'
  : `<span class="bar" style="width:${(v / MAXP * 210).toFixed(1)}px;background:${color}"></span><b>${label}</b>`;

const titleColor = (v) => (v >= 46 ? '#d84315' : v >= 34 ? '#e8890c' : v <= 28.5 ? '#3f7d20' : '#c85a0c');

const lines = rows.map(([name, fn, t, s, by, ty]) => `
  <tr>
    <td class="nm">${name}</td>
    <td class="fn">${fn}</td>
    <td class="barcell">${bar(t, titleColor(t), t.toFixed(1))}</td>
    <td class="num">${s == null ? '—' : s.toFixed(1)}</td>
    <td class="num ${by === 14 ? 'bad' : by === 58 ? 'good' : ''}">${by == null ? '—' : by}</td>
    <td class="num">${ty.toFixed(0)}</td>
  </tr>`).join('');

const html = `<!doctype html><meta charset="utf-8">
<style>
  body{margin:0;padding:26px 30px 40px;background:#fbf6ef;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#3f2a12}
  h1{font-size:18px;margin:0 0 6px}
  h2{font-size:12.5px;margin:0 0 18px;font-weight:400;color:#8a6a48}
  table{border-collapse:collapse;font-size:12.5px;background:#fff;border-radius:12px;overflow:hidden;
        box-shadow:0 3px 14px rgba(120,70,20,.10)}
  th{background:#fff2e2;color:#8a5a2b;font-weight:500;text-align:left;padding:8px 10px;font-size:12px}
  td{padding:7px 10px;border-top:1px solid #f4ece2;vertical-align:middle}
  .nm{font-weight:500;color:#5a2d00}
  .fn{color:#a8917a;font-size:11px;font-family:ui-monospace,Consolas,monospace}
  .barcell{width:290px}
  .bar{display:inline-block;height:12px;border-radius:3px;vertical-align:middle;margin-right:8px}
  .none{color:#c9b9a6}
  .num{text-align:center;color:#5a4326;font-variant-numeric:tabular-nums}
  .bad{color:#d84315;font-weight:600}
  .good{color:#3f7d20;font-weight:600}
  .cols{display:flex;gap:26px;align-items:flex-start;margin-top:26px}
  .card{background:#fff;border-radius:14px;padding:16px 18px;box-shadow:0 3px 14px rgba(120,70,20,.10);width:430px}
  .card h3{margin:0 0 10px;font-size:14px;color:#5a2d00}
  .card p{margin:0 0 8px;font-size:12.5px;line-height:1.75;color:#6b4c2c}
  .scale{display:flex;align-items:baseline;gap:10px;margin:6px 0 12px}
  .scale .k{width:78px;font-size:11.5px;color:#a8917a}
  .scale .v{color:#5a2d00}
  .tag{display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;margin-left:6px}
  .warn{background:#fdece4;color:#d84315}
  .ok{background:#eaf4e2;color:#3f7d20}
</style>
<h1>全局字体审计：14 个页面的标题 / 副标 / 返回键位置（375×812 实测，非拍照估）</h1>
<h2>标题字号跨 6 档（28 ~ 48.8）· 副标跨 5 档（13 ~ 18.8）· 返回键纵坐标两套（14 与 58）· 标题纵坐标跨 40px</h2>

<table>
  <tr><th>页面</th><th>绘制函数</th><th>标题字号（条形长度即字号）</th><th>副标</th><th>返回键 y</th><th>标题 y</th></tr>
  ${lines}
</table>

<div class="cols">
  <div class="card">
    <h3>三个真问题</h3>
    <p><b>1. 标题字号与层级倒挂。</b>选册 / 单元列表用 48.8，比首页 35.6 还大；再往里模式选择 35.6、配置 31.9、列表 30、词典 28.1 一路缩。同一次点击里字号忽大忽小，跳一次页"字号跳一下"。<span class="tag warn">6 档</span></p>
    <p><b>2. 返回键有两套纵坐标。</b>12 个页面写死 <code>y=14</code>，只有学习记录 / 错词本用 <code>14 + SAFE_TOP</code>。刘海机上前者会贴到状态栏里。<span class="tag warn">隐患</span></p>
    <p><b>3. 标题纵坐标跨 40px。</b>从 56.8（对对碰）到 97.4（模式选择），加上详情页的 90，来回切页标题上下跳。</p>
  </div>
  <div class="card">
    <h3>建议：收敛成 4 级字阶（375 基准）</h3>
    <div class="scale"><span class="k">T1 页面标题</span><span class="v" style="font-size:32px">32</span></div>
    <div class="scale"><span class="k">T2 副标题</span><span class="v" style="font-size:15px">15</span></div>
    <div class="scale"><span class="k">T3 区块标签</span><span class="v" style="font-size:13px">13</span></div>
    <div class="scale"><span class="k">T4 辅助说明</span><span class="v" style="font-size:12px">12</span></div>
    <p>全部按 <code>min(基准, W×系数)</code> 写，窄屏等比缩，不再有 14px 与 18.8px 并存的局面。</p>
    <p>标题统一落在 <code>SAFE_TOP + 46</code>、副标 <code>SAFE_TOP + 78</code>、返回键 <code>14 + SAFE_TOP</code>——<span class="tag ok">切页不跳</span><span class="tag ok">刘海安全</span></p>
  </div>
</div>
`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-type.html'), html, 'utf8');
console.log('type audit → docs/preview-type.html  ' + rows.length + ' 页');
