const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// 真实参数（375 屏）：tileW=167、h=65、pad=12、tag 12px、big 20px、进度条 3px、数字 10px
function unitCard(o) {
  const barW = 143;
  const ratio = o.prog ? Math.max(0, Math.min(1, o.known / o.total)) : 0;
  const bar = o.prog ? `
    <div class="bar" style="left:12px;top:58px;width:${barW}px"></div>
    ${ratio > 0 ? `<div class="barfill" style="left:12px;top:58px;width:${Math.max(3, barW * ratio)}px"></div>` : ''}` : '';
  // 数字与 tag 同行右侧
  const numInline = o.prog ? `<div class="numi" style="right:12px;top:15px">${o.known}/${o.total}</div>` : '';
  return `<div class="card">
    <div class="tag" style="left:12px;top:${o.oneLine ? 24 : 15}px">${o.tag}</div>
    ${numInline}
    <div class="big ${o.small ? 'sm' : ''}" style="left:12px;top:${o.oneLine ? 22 : 30}px">${o.big}</div>
    ${bar}
  </div>`;
}

const before = [
  { tag: 'Unit 1', big: 'Greetings' },
  { tag: 'Unit 2', big: 'School things' },
  { tag: 'All', big: '全部单元' }
];
const after = [
  { tag: 'Unit 1', big: 'Greetings', prog: 1, known: 8, total: 24 },
  { tag: 'Unit 2', big: 'School things', prog: 1, known: 24, total: 24 },
  { tag: 'All', big: '全部单元', prog: 1, known: 47, total: 195 }
];

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1180px; padding: 30px 34px 34px; background: #fbf6ef; color: #4a2c11;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif; font-weight: 400; }
  h1 { font-size: 24px; font-weight: 400; }
  h1 b { font-weight: 400; color: #e05c00; }
  .lead { font-size: 13px; color: #8a6647; margin-top: 8px; line-height: 1.7; }
  h2 { font-size: 13px; font-weight: 400; color: #a06a33; margin: 22px 0 10px; }
  .row { display: flex; gap: 18px; }
  .wrap { transform: scale(1.55); transform-origin: 0 0; width: 167px; height: 65px; }
  .cell { width: 259px; height: 118px; }
  .card { position: relative; width: 167px; height: 65px; background: #ff7a18; border-radius: 14px;
    border: 2.5px solid rgba(255,255,255,.6); overflow: hidden; }
  .tag { position: absolute; font-size: 12px; color: rgba(255,255,255,.78); line-height: 1; }
  .numi { position: absolute; font-size: 10px; color: rgba(255,255,255,.86); line-height: 1; }
  .big { position: absolute; font-size: 20px; color: #fff; line-height: 1; white-space: nowrap; }
  .big.sm { font-size: 16px; }
  .bar { position: absolute; height: 3px; border-radius: 1.5px; background: rgba(255,255,255,.30); }
  .barfill { position: absolute; height: 3px; border-radius: 1.5px; background: #fff; }
  .num { position: absolute; font-size: 10px; color: rgba(255,255,255,.9); top: 48px !important; }
  .cap { font-size: 11.5px; color: #8a6647; margin-top: 4px; }

  table { border-collapse: collapse; width: 100%; margin-top: 18px; font-size: 12.5px; }
  th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid #f0e4d6; vertical-align: top; }
  th { color: #a3826a; font-weight: 400; }
  td.k { color: #b35300; white-space: nowrap; }
  .note { font-size: 11.5px; color: #9b7a5c; margin-top: 10px; line-height: 1.7; }
</style></head><body>
<h1>首页单元卡加掌握度：<b>底部 3px 进度 + 右上 n/N</b></h1>
<div class="lead">375 屏真实尺寸（167×65，圆角 14、描边 2.5），下图整体放大 1.55 倍便于看清。掌握度 = 该单元「累计答对过的词 / 去重总词数」，来自已有 learning 数据，不新增存储。</div>

<h2>改前 · 只有英文单元名</h2>
<div class="row">${before.map((o) => `<div class="cell"><div class="wrap">${unitCard(o)}</div></div>`).join('')}</div>

<h2>改后 · 学会几个词一眼可见（8/24 · 24/24 满格 · 整册 47/195）</h2>
<div class="row">${after.map((o) => `<div class="cell"><div class="wrap">${unitCard(o)}</div></div>`).join('')}</div>
<div class="cap">未开始：只显示 0/24 与空轨道；全部学会：轨道满格、数字 24/24。</div>

<table>
  <tr><th>项</th><th>做法</th></tr>
  <tr><td class="k">分母</td><td>该单元词表按英文去重后的条数（单元里偶有重复词条，不会把分母抬高）</td></tr>
  <tr><td class="k">分子</td><td>累计答对过的词（拼写 / 听写 / 配对 / 连连 / 闪卡自评「熟」都写入），与「学习记录」里的认识词同一口径</td></tr>
  <tr><td class="k">全部单元</td><td>整册所有单元词去重合计，如 47/195</td></tr>
  <tr><td class="k">听音辨音卡</td><td>不显示掌握度——辨音选对不等于会拼，刻意不进拼写成绩</td></tr>
  <tr><td class="k">绘制</td><td>底部 3px 通栏轨道（白 30%）+ 实心白条；n/N 与小标签同行右对齐，字号 10px 白 86%，不动卡片高度、不占字的宽度</td></tr>
  <tr><td class="k">性能</td><td>progress.unitMastery() 只读查表，首页每次重绘算 8~9 次、每次几十个词，无额外存储</td></tr>
</table>
<div class="note">自检 tools/check_unit_progress.js 6 条：卡片都带 prog、答对 +1 且全部单元同步、辨音卡不带、重复词条不重复计数、比例 0~1 且进度条不出卡、切册按该册词表统计。</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-unit-progress.html'), html, 'utf8');
console.log('ok');
