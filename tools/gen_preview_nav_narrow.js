// tools/gen_preview_nav_narrow.js
// 窄屏（320×568）首页册次条横滑示意：→ docs/preview-nav-narrow.html
// 按真机反解高度：cardH = (568 - 86 - 148 - 30) / 6 ≈ 50，所以按钮不是 80 而是 50
// 用法：node tools/gen_preview_nav_narrow.js

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const BOOKS = ['三上', '三下', '四上', '四下', '五上', '六上'];
const chip = (t, on) => `<b class="${on ? 'on' : ''}">${t}</b>`;
const pills = (list) => list.map(([m, s]) => `<div class="pill"><b>${m}</b><i>${s}</i></div>`).join('');
const ucard = (tag, nm) => `<div class="pill u"><div class="tag">${tag}</div><div class="nm">${nm}</div></div>`;
const ucards = (list) => list.map(([a, b]) => ucard(a, b)).join('');
const row = (off) => `<div class="chipclip"><div class="chips" style="margin-left:${-off}px">${BOOKS.map((b, i) => chip(b, i === 0)).join('')}</div></div>`;

const UNITS = [
  ['Welcome', '起始单元'], ['Unit 1', '交友问候'],
  ['Unit 2', '颜色世界'], ['Unit 3', '数字动物'],
  ['Unit 4', '学习用品'], ['Unit 5', '教室方位'],
  ['Unit 6', '家庭成员']
];

const phone = (off, cap) => `<div class="phone">
  <div class="cap2">${cap}</div>
  <div class="h">字母拼拼</div>
  <div class="st">找字母 · 选单元拼单词</div>
  <div class="lab"><span>找字母</span><i>最高 0 / 0</i></div>
  <div class="grid tight">${pills([['字母掉落', '抢点'], ['字母点点', '清屏']])}</div>
  <div class="lab"><span>拼单词</span><i>三上</i></div>
  ${row(off)}
  <div class="grid units">${ucards(UNITS)}</div>
  <div class="grow"></div>
  <div class="lab"><span>查词典</span><i>共 957 词</i></div>
  ${pills([['词典', '中英都能搜']])}
</div>`;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>窄屏册次横滑</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;
       font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 12px;color:#6b7280;font-weight:600}
  .wrap{display:flex;gap:22px;align-items:flex-start}
  .phone{width:300px;background:linear-gradient(#fff7ee,#ffe9d2);border-radius:20px;padding:10px;
         box-shadow:0 2px 10px rgba(0,0,0,.08);display:flex;flex-direction:column;
         height:540px;box-sizing:border-box}
  .cap2{font-size:11px;color:#b99274;text-align:center;margin:2px 0 4px}
  .h{text-align:center;font:700 23px/1.1 sans-serif;color:#5a2d00;margin:2px 0 3px}
  .st{text-align:center;font:400 11.5px/1.4 sans-serif;color:#8a5a2b;margin-bottom:6px}
  .lab{display:flex;justify-content:space-between;align-items:center;padding:4px}
  .lab span{font:700 11px/1 sans-serif;color:#a06a33}
  .lab i{font:400 10px/1 sans-serif;color:#b99274;font-style:normal}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .grid.units{gap:10px;margin-top:8px}
  .chipclip{width:280px;overflow:hidden;padding:2px 0}
  .chips{display:flex;gap:6px;width:max-content}
  .chips b{display:block;width:52px;text-align:center;font:700 11px/26px sans-serif;border-radius:9px;
           background:rgba(255,255,255,.78);color:#a06a33;border:1.5px solid rgba(255,122,24,.38);flex:0 0 auto}
  .chips b.on{background:#ff7a18;color:#fff;border-color:#ff7a18}
  .pill{background:#ff7a18;border-radius:12px;border:2.5px solid rgba(255,255,255,.6);
        height:50px;color:#fff;display:flex;align-items:center;justify-content:space-between;
        padding:0 10px;gap:4px;overflow:hidden}
  .pill.u{flex-direction:column;justify-content:center;align-items:flex-start;gap:2px;line-height:1}
  .pill.u .tag{font:400 11px/1 sans-serif;color:rgba(255,255,255,.78)}
  .pill.u .nm{font:700 16px/1.05 sans-serif}
  .pill b{font:700 14px/1 sans-serif;white-space:nowrap}
  .pill i{font:400 9.5px/1 sans-serif;color:rgba(255,255,255,.88);font-style:normal;white-space:nowrap}
  .grow{flex:1}
</style></head><body>
  <h1>窄屏（320×568）：册次条 6 格放不下 → 一行内左右滑动；按钮高度按屏反解成 50</h1>
  <div class="wrap">
    ${phone(0, '初始：露出「三上～五上」，五上右边还有半格')}
    ${phone(54, '左划到底：六上完整露出，点它就切到六上')}
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-nav-narrow.html'), html, 'utf8');
console.log('已写入 docs/preview-nav-narrow.html');
