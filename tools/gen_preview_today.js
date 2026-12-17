// tools/gen_preview_today.js
// 首页「今日学习成果」方案预览：现状 / 形态A 底部细条 / 形态B 目标进度条
// 几何按 375×812 真机逻辑坐标绝对定位（与 drawNav 的 yTop 0.138、findH 73、unitGap 11 一致）
// 用法：node tools/gen_preview_today.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const W = 375, H = 812;

// ===== 与 drawNav 对齐的纵向坐标 =====
const Y_TITLE = Math.round(H * 0.072);      // 58  标题基线（middle）
const Y_SUB = Math.round(H * 0.122);        // 99  副标
const Y_TOP = Math.round(H * 0.138);        // 112 内容起点
const LABEL_H = 24, FIND_H = 73, UNIT_GAP = 11, CHIP_H = 32;
const CARD_W = W - 32, TILE_W = (CARD_W - 10) / 2;

const yFind = Y_TOP + LABEL_H;                       // 136
const ySpellLabel = yFind + FIND_H + 12;             // 221
const yChips = ySpellLabel + LABEL_H;                // 245
const yGrid = yChips + CHIP_H + 8;                   // 285
const GRID_ROWS = 4;
const gridH = GRID_ROWS * FIND_H + (GRID_ROWS - 1) * UNIT_GAP;
const yDictLabel = yGrid + gridH + 14;
const yDict = yDictLabel + LABEL_H;
const yToday = yDict + FIND_H + 10;                  // 成果条顶部
const TODAY_H = 46;

const UNITS = [
  ['Welcome', ''], ['Unit 1', 'Greetings'], ['Unit 2', 'Colours'],
  ['Unit 3', 'Numbers and animals'], ['Unit 4', 'School things'],
  ['Unit 5', 'In the classroom'], ['Unit 6', 'Family'], ['All', '全部单元']
];

function unitCard(u, i) {
  const col = i % 2, row = Math.floor(i / 2);
  const x = 16 + col * (TILE_W + 10), y = yGrid + row * (FIND_H + UNIT_GAP);
  const base = `position:absolute;left:${x}px;top:${y}px;width:${TILE_W}px;height:${FIND_H}px`;
  if (!u[1]) {
    return `<div class="ucard solo" style="${base}"><div class="solo1">${u[0]}</div></div>`;
  }
  const fs2 = u[1].length > 20 ? 15 : u[1].length > 14 ? 17 : 19;
  return `<div class="ucard" style="${base}"><div class="tag">${u[0]}</div><div class="nm" style="font-size:${fs2}px">${u[1]}</div></div>`;
}

const label = (t, r, y) => `<div class="lab" style="top:${y}px"><span>${t}</span><i>${r}</i></div>`;

// 形态 A：底部细条（信息条）
const todayA = `<div class="today" style="top:${yToday}px;height:${TODAY_H}px">
  <div class="t1">今日学习</div><div class="t2">8 词 · 答对 7 · 连续 3 天</div><div class="t3">›</div></div>`;

// 形态 B：目标进度条
const TODAY_B_H = 62;
const todayB = `<div class="todayB" style="top:${yDict + FIND_H + 10}px;height:${TODAY_B_H}px">
  <div class="row1"><span class="t1">今日目标</span><span class="num">8 / 15 词</span></div>
  <div class="bar"><i style="width:53%"></i></div>
  <div class="row2"><span>答对 7 · 连续 3 天</span><span class="star">☆ ☆ ☆</span></div></div>`;

function phone(extra, cap) {
  return `<div class="col"><p class="cap">${cap}</p>
  <div class="phone">
    <div class="title" style="top:${Y_TITLE}px">字母拼拼</div>
    <div class="sub" style="top:${Y_SUB}px">找字母 · 选单元拼单词</div>
    ${label('找字母', '最高 0 / 0', Y_TOP)}
    <div class="pill" style="top:${yFind}px;left:16px;width:${TILE_W}px;height:${FIND_H}px"><b>字母掉落</b><i>抢点</i></div>
    <div class="pill" style="top:${yFind}px;left:${16 + TILE_W + 10}px;width:${TILE_W}px;height:${FIND_H}px"><b>字母点点</b><i>清屏</i></div>
    ${label('拼单词', '三上', ySpellLabel)}
    <div class="chips" style="top:${yChips}px">
      ${['三上', '三下', '四上', '四下', '五上', '六上'].map((c, i) => `<b class="${i === 0 ? 'on' : ''}">${c}</b>`).join('')}
    </div>
    ${UNITS.map(unitCard).join('')}
    ${label('查词典', '共 957 词', yDictLabel)}
    <div class="pill" style="top:${yDict}px;left:16px;width:${CARD_W}px;height:${FIND_H}px"><b>词典</b><i>中英都能搜</i></div>
    ${extra}
  </div></div>`;
}

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>首页 · 今日学习成果方案</title>
<style>
body{margin:0;padding:18px 20px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
h1{font-size:18px;margin:0 0 6px;font-weight:600}
.lead{font-size:12.5px;color:#6b7280;margin:0 0 14px;line-height:1.7}
.wrap{display:flex;gap:18px;align-items:flex-start}
.col{width:${W}px}
.cap{font-size:12px;color:#6b7280;margin:0 0 6px 2px}
.cap b{color:#b45309}
.phone{position:relative;width:${W}px;height:${H}px;border-radius:22px;overflow:hidden;
  background:linear-gradient(#fff7ee,#ffe9d2);box-shadow:0 6px 18px rgba(120,70,20,.14)}
.title{position:absolute;left:0;width:100%;text-align:center;font:400 34px/1 sans-serif;color:#5a2d00;transform:translateY(-50%)}
.sub{position:absolute;left:0;width:100%;text-align:center;font:400 14px/1 sans-serif;color:#8a5a2b;transform:translateY(-50%)}
.lab{position:absolute;left:16px;width:${CARD_W}px;height:${LABEL_H}px;display:flex;align-items:center;justify-content:space-between;padding:0 4px;box-sizing:border-box}
.lab span{font:400 13px/1 sans-serif;color:#a06a33}
.lab i{font:400 12px/1 sans-serif;color:#b99274;font-style:normal}
.pill{position:absolute;background:#ff7a18;border-radius:14px;border:2.5px solid rgba(255,255,255,.6);
  box-sizing:border-box;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 12px}
.pill b{font:400 21px/1 sans-serif;white-space:nowrap}
.pill i{font:400 12.5px/1 sans-serif;color:rgba(255,255,255,.9);font-style:normal;white-space:nowrap}
.ucard{position:absolute;background:#ff7a18;border-radius:14px;border:2.5px solid rgba(255,255,255,.6);
  box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:3px;padding:0 10px;color:#fff;overflow:hidden}
.ucard .tag{font:400 11px/1 sans-serif;color:rgba(255,255,255,.8)}
.ucard .nm{font-weight:400;line-height:1.06}
.ucard.solo{align-items:center}
.ucard .solo1{font:400 20px/1 sans-serif}
.chips{position:absolute;left:16px;width:${CARD_W}px;display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.chips b{display:block;text-align:center;font:400 13px/30px sans-serif;border-radius:12px;
  background:rgba(255,255,255,.78);color:#a06a33;border:1.5px solid rgba(255,122,24,.38)}
.chips b.on{background:#ff7a18;color:#fff;border-color:#ff7a18}
/* 形态 A */
.today{position:absolute;left:16px;width:${CARD_W}px;box-sizing:border-box;display:flex;align-items:center;
  background:rgba(255,255,255,.72);border:1.5px solid rgba(255,122,24,.35);border-radius:14px;padding:0 14px}
.today .t1{font:400 12.5px/1 sans-serif;color:#a06a33;white-space:nowrap}
.today .t2{flex:1;text-align:right;font:400 13.5px/1 sans-serif;color:#8a5a2b;white-space:nowrap}
.today .t3{margin-left:6px;font:400 18px/1 sans-serif;color:rgba(255,122,24,.75)}
/* 形态 B */
.todayB{position:absolute;left:16px;width:${CARD_W}px;box-sizing:border-box;
  background:rgba(255,255,255,.78);border:1.5px solid rgba(255,122,24,.35);border-radius:14px;padding:8px 14px}
.todayB .row1{display:flex;justify-content:space-between;align-items:baseline}
.todayB .t1{font:400 12.5px/1 sans-serif;color:#a06a33}
.todayB .num{font:400 14px/1 sans-serif;color:#c2410c}
.todayB .bar{height:7px;border-radius:4px;background:rgba(255,122,24,.16);margin:7px 0 6px;overflow:hidden}
.todayB .bar i{display:block;height:100%;border-radius:4px;background:#ff7a18}
.todayB .row2{display:flex;justify-content:space-between;font:400 11.5px/1 sans-serif;color:#b99274}
.todayB .star{color:#ff9a3d;letter-spacing:3px}
</style></head><body>
<h1>首页「今日学习成果」：三种落位</h1>
<p class="lead">几何按 375×812 真机坐标：内容起点 y=112、单元卡 73/行距 11、词典按钮底 723。形态 A 条高 46 + 间距 10，正好落进底部安全区之上（779 / 778）。</p>
<div class="wrap">
  ${phone('', '现状：底部只剩一条窄留白，没有任何「学了多少」的反馈')}
  ${phone(todayA, '<b>形态 A</b>　46px 细条：一行读完，点进错题本 / 统计页')}
  ${phone(todayB, '<b>形态 B</b>　62px 目标条：带今日目标进度与星星，需要先做目标设定')}
</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-today.html'), html, 'utf8');
console.log('今日成果方案预览 → docs/preview-today.html  成果条 y=' + yToday + ' 底=' + (yToday + TODAY_H));
