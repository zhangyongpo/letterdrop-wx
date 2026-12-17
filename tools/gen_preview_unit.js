// tools/gen_preview_unit.js
// 单元卡主次对照：小标签（Unit N）+ 大字单元名；英文长名保留大字号折两行
// → docs/preview-unit-card.html
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const ucard = (tag, nm) => `<div class="pill u"><div class="tag">${tag}</div><div class="nm">${nm}</div></div>`;

const CN = [['Welcome', '起始单元'], ['Unit 1', '交友问候'], ['Unit 2', '颜色世界'], ['Unit 3', '数字动物'], ['Unit 4', '学习用品'], ['Unit 5', '教室方位'], ['Unit 6', '家庭成员']];
const EN = [['Unit 1', 'All about<br>feelings'], ['Unit 2', 'From head<br>to toe'], ['Unit 3', 'Looking<br>good!'], ['Unit 4', 'Rain or<br>shine'], ['Unit 5', 'Days of the<br>week'], ['Unit 6', 'Time to eat!']];
const EN2 = [['Unit 1', 'Good food,<br>good health'], ['Unit 2', "Let's<br>travel!"], ['Unit 3', 'Call of the<br>wild'], ['Unit 4', 'Time flies!'], ['Unit 5', 'Powerful<br>earth'], ['Unit 6', 'Winter fun']];

const phone = (title, note, list) => `<div class="phone">
  <div class="cap">${title}</div>
  <div class="note">${note}</div>
  <div class="grid">${list.map(([a, b]) => ucard(a, b)).join('')}</div>
</div>`;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>单元卡主次</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 14px;color:#6b7280;font-weight:600}
  .wrap{display:flex;gap:24px;align-items:flex-start}
  .phone{width:353px;background:linear-gradient(#fff7ee,#ffe9d2);border-radius:20px;padding:14px 0;
         box-shadow:0 2px 10px rgba(0,0,0,.08);box-sizing:border-box}
  .cap{font:700 14px/1.2 sans-serif;color:#5a2d00;text-align:center}
  .note{font:400 11.5px/1.5 sans-serif;color:#a0714a;text-align:center;margin:6px 12px 12px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 5px}
  .pill{background:#ff7a18;border-radius:14px;border:2.5px solid rgba(255,255,255,.6);height:80px;color:#fff;
        display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:3px;
        padding:0 12px;box-sizing:border-box;line-height:1;overflow:hidden}
  .tag{font:400 13px/1 sans-serif;color:rgba(255,255,255,.78)}
  .nm{font:700 23px/1.06 sans-serif}
</style></head><body>
  <h1>单元卡主次调换：「Unit N」当小标签，<b>单元名当大字</b>；英文长名不缩成蚂蚁字，保留 23px 折两行</h1>
  <div class="wrap">
    ${phone('三上（中文单元名）', '单元名 4 字，23px 单行', CN)}
    ${phone('三下（英文单元名）', '两行 23px，只有超长的「School events are fun!」降到 21px', EN)}
    ${phone('六上（英文单元名）', '同样两行，Unit 4 / 6 一行就够', EN2)}
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-unit-card.html'), html, 'utf8');
console.log('已写入 docs/preview-unit-card.html');
