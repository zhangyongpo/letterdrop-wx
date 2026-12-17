// tools/gen_preview_nav.js
// 首页（字母拼拼）改版预览：一页多入口 + 按钮高度随单元数自适应（不再留大块空白）
// → docs/preview-nav.html
// 几何与 game.js 的 drawNav 一致：以 812 屏（安全区 bottom 34）为基准算，预览机身 762 = 778 - 16。
// 用法：node tools/gen_preview_nav.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const wide = (t, s) => `<div class="wide"><div class="tt">${t}</div><div class="ts">${s}</div><div class="arrow">›</div></div>`;

const oldPhone = `<div class="phone old">
  <div class="h">字母拼拼</div>
  <div class="st">选择一个模式开始吧</div>
  <div class="sec">${wide('找字母', '听音找字母')}${wide('拼单词', '按序拼单词')}</div>
  <div class="best">最高分　掉落 0　·　点点 0</div>
  <div class="note">点「找字母」还要再进一层，才看到字母掉落 / 字母点点</div>
</div>`;

// ===== 与 game.js 反解同一套算法 =====
const H = 812, SAFE_BOTTOM = 34, CONTENT_BOTTOM = H - SAFE_BOTTOM;   // 778
const Y_TOP = H * 0.152;                                            // 123.4
const LABEL_H = 24, CHIP_H = 32, BOTTOM_PAD = 12;
const FIXED_H = LABEL_H + 12 + LABEL_H + CHIP_H + 8 + 12 + LABEL_H + BOTTOM_PAD;  // 148
const UNIT_TOP = 302;      // navCards 实测：第一行单元卡 y（含标题/副标/lab/chip 之后）

function findH(rows) {
  const slots = 1 + rows + 1;
  const gridGapTotal = (rows - 1) * 10;
  const raw = (CONTENT_BOTTOM - Y_TOP - FIXED_H - gridGapTotal) / slots;
  return Math.round(Math.max(40, Math.min(112, raw)));
}

// 行距：真机先给 10，再把富余最多 +8 分给行距，剩下的才上下居中（这里取居中前的一半）
function unitGap(rows, h) {
  const avail = CONTENT_BOTTOM - BOTTOM_PAD - (LABEL_H + h) - (LABEL_H + 12 + h * (rows - 1) + 10 * (rows - 1)); // 不够精确，直接用实测口径
  void avail;
  const need = CONTENT_BOTTOM - UNIT_TOP - LABEL_H - h - BOTTOM_PAD;   // 单元区可用高
  const slack = need - rows * h;
  const gap = rows > 1 ? 10 + Math.max(0, Math.min(8, Math.floor(slack / (rows + 2)))) : 0;
  return { gap, total: rows * h + (rows - 1) * gap };
}

const pill = (main, sub, sm, h) => `<div class="pill" style="height:${h}px"><b${sm ? ' class="sm"' : ''}>${main}</b><i>${sub}</i></div>`;
// 单元名排版：与 game.js 的 fitUnitName 同口径——先在 26px 试两行折词，放不下再缩字号
const MW = 0.68;   // 预览用 CSS sans-serif，比 canvas 实测宽一点，取保守值
const mw = (t, px) => t.length * MW * px;
function wrapName(name, inner, px) {
  const ws = String(name).split(' ');
  const lines = [];
  let cur = '';
  ws.forEach((w) => {
    const nxt = cur ? cur + ' ' + w : w;
    if (mw(nxt, px) <= inner || !cur) cur = nxt; else { lines.push(cur); cur = w; }
  });
  if (cur) lines.push(cur);
  return lines;
}
function fitName(name, inner, maxPx, minPx) {
  for (let px = maxPx; px >= minPx; px--) {
    const ls = wrapName(name, inner, px);
    if (ls.length <= 2 && ls.every((l) => mw(l, px) <= inner)) return { px, lines: ls };
  }
  return { px: minPx, lines: [name] };
}
const CARD_W = 360, TILE_W = (CARD_W - 10) / 2, INNER_W = TILE_W - 24;
const ucard = (tag, nm, h) => {
  if (!nm) return `<div class="pill u solo" style="height:${h}px"><div class="solo1">${tag}</div></div>`;
  const f = fitName(nm, INNER_W, 22, 15);
  return `<div class="pill u" style="height:${h}px"><div class="tag">${tag}</div><div class="nm" style="font-size:${f.px}px">${f.lines.join('<br>')}</div></div>`;
};

function phone(book, bookIdx, units, h, gap, unitTop) {
  const rows = Math.ceil(units.length / 2);
  const g = { gap: gap, total: rows * h + (rows - 1) * gap };
  const chips = ['三上', '三下', '四上', '四下', '五上', '六上']
    .map((c, i) => `<b${i === bookIdx ? ' class="on"' : ''}>${c}</b>`).join('');
  const cards = units.map((u) => ucard(u[0], u[1], h)).join('');
  return {
    h, gap: g.gap,
    html: `<div class="phone" style="--ph:${h}px">
  <div class="hdr" style="height:${unitTop - 12}px">
    <div class="h">字母拼拼</div>
    <div class="st">找字母 · 选单元拼单词</div>
    <div class="lab"><span>找字母</span><i>最高 0 / 0</i></div>
    <div class="grid tight">${pill('字母掉落', '抢点', false, h)}${pill('字母点点', '清屏', false, h)}</div>
    <div class="lab"><span>拼单词</span><i>${book}</i></div>
    <div class="chips">${chips}</div>
  </div>
  <div class="mid" style="height:${g.total}px">
    <div class="grid units" style="gap:${g.gap}px">${cards}</div>
  </div>
  <div class="tail">
    <div class="lab"><span>查词典</span><i>共 957 词</i></div>
    ${pill('词典', '中英都能搜', false, h)}
  </div>
</div>`
  };
}

const a = phone('三上', 0, [
  ['Welcome', ''],
  ['Unit 1', 'Greetings'], ['Unit 2', 'Colours'],
  ['Unit 3', 'Numbers and animals'], ['Unit 4', 'School things'],
  ['Unit 5', 'In the classroom'], ['Unit 6', 'Family'],
  ['All', '全部单元']
], 79, 15, 302);

const b = phone('三下', 1, [
  ['Unit 1', 'School things'], ['Unit 2', 'My body'],
  ['Unit 3', 'Family'], ['Unit 4', 'Food'],
  ['Unit 5', 'Toys'], ['Unit 6', 'Party'],
  ['All', '全部单元']
], 79, 15, 302);

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>首页改版</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;
       font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 6px;color:#374151;font-weight:600}
  h2{font-size:12px;margin:0 0 14px;color:#9ca3af;font-weight:400}
  .wrap{display:flex;gap:18px;align-items:flex-start}
  .col{width:352px}
  .cap{font-size:11.5px;color:#6b7280;margin:0 0 6px 2px;line-height:1.5}
  .cap b{color:#b45309}
  .phone{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:12px;
         box-shadow:0 2px 10px rgba(0,0,0,.08);display:flex;flex-direction:column;
         height:762px;box-sizing:border-box}
  .phone.old{height:auto}
  .hdr{display:flex;flex-direction:column;justify-content:space-between}
  .h{text-align:center;font:400 36px/1.1 sans-serif;color:#5a2d00}
  .st{text-align:center;font:400 15px/1.4 sans-serif;color:#8a5a2b}
  .sec{display:flex;flex-direction:column;gap:12px;margin-top:6px}
  .wide{position:relative;background:#ff7a18;border-radius:16px;border:3px solid rgba(255,255,255,.6);
        padding:12px 14px;color:#fff}
  .wide .tt{font:400 22px/1.2 sans-serif}
  .wide .ts{font:400 11.5px/1.4 sans-serif;color:rgba(255,255,255,.92);margin-top:2px}
  .wide .arrow{position:absolute;right:14px;top:50%;transform:translateY(-50%);font:400 22px/1 sans-serif;opacity:.85}
  .lab{display:flex;justify-content:space-between;align-items:center;height:24px;padding:0 4px}
  .lab span{font:400 13px/1 sans-serif;color:#a06a33}
  .lab i{font:400 12px/1 sans-serif;color:#b99274;font-style:normal}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .chips{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
  .chips b{display:block;text-align:center;font:400 13px/26px sans-serif;border-radius:9px;
           background:rgba(255,255,255,.78);color:#a06a33;border:1.5px solid rgba(255,122,24,.38)}
  .chips b.on{background:#ff7a18;color:#fff;border-color:#ff7a18}
  .mid{display:flex;flex-direction:column;justify-content:center}
  .grid.units{gap:10px}
  .tail{margin-top:auto}
  .pill{background:#ff7a18;border-radius:14px;border:2.5px solid rgba(255,255,255,.6);
        color:#fff;display:flex;align-items:center;justify-content:space-between;
        padding:0 12px;gap:6px;overflow:hidden;box-sizing:border-box}
  .pill.u{flex-direction:column;justify-content:center;align-items:flex-start;gap:3px;line-height:1}
  .pill.u .tag{font:400 12px/1 sans-serif;color:rgba(255,255,255,.78)}
  .pill.u .nm{font-weight:400;line-height:1.05;white-space:nowrap}
.pill.u.solo{justify-content:center}
.pill.u .solo1{font:400 22px/1.05 sans-serif}
  .pill b{font:400 22px/1 sans-serif;white-space:nowrap}
  .pill b.sm{font-size:14px}
  .pill i{font:400 13px/1 sans-serif;color:rgba(255,255,255,.88);font-style:normal;
          white-space:nowrap}
  .best{text-align:center;font:400 13px/1 sans-serif;color:#b06a2b;margin:12px 0 2px}
  .note{font-size:10.5px;color:#a8998a;line-height:1.6;margin-top:8px}
</style></head><body>
  <h1>首页：一页直达 + 按钮高度随单元数自适应（不再模块内留白）</h1>
  <h2>按 iPhone 812 屏实测几何复刻：每册最后一张是「全部单元」（整册合并练），卡片数 7~8 张 → 都是 4 行 ${a.h}px</h2>
  <div class="wrap">
    <div class="col">
      <p class="cap">改前：一级只有 2 张卡，点「找字母」再进一层</p>
      ${oldPhone}
    </div>
    <div class="col">
      <p class="cap">三上 7 单元 + 全部单元 = 8 张 → 4 行，按钮 <b>${a.h}px</b>，全部单元在右下</p>
      ${a.html}
    </div>
    <div class="col">
      <p class="cap">三下 6 单元 + 全部单元 = 7 张 → 4 行，同样 <b>${b.h}px</b>，全部单元在末格</p>
      ${b.html}
    </div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-nav.html'), html, 'utf8');
console.log('nav 预览 → docs/preview-nav.html  三上 ' + a.h + 'px/gap ' + a.gap + ' · 三下 ' + b.h + 'px/gap ' + b.gap);
