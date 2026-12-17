// tools/gen_preview_input_vs_dialog.js
// 整体认读：作答输入栏（按块隔离） vs 答对弹框（整体一个词） 对照图
// → docs/preview-input-vs-dialog.html
// 用法：node tools/gen_preview_input_vs_dialog.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { BLOCKS } = require(path.join(ROOT, 'data', 'block_units.js'));
const { SPLIT } = require(path.join(ROOT, 'data', 'sight_units.js'));

const PICKS = ['should', 'butterfly', 'cake', 'wednesday', 'guide'];

function chunksOf(w) {
  if (SPLIT[w]) return SPLIT[w].map((p) => p[0]);
  return BLOCKS[w] || [w];
}

// 输入栏：四线三格 + 按块隔离（块间淡点）
function inputHtml(w) {
  const cs = chunksOf(w);
  const letters = [];
  cs.forEach((c, ci) => {
    for (let i = 0; i < c.length; i++) letters.push({ ch: c[i], end: i === c.length - 1 && ci < cs.length - 1 });
  });
  const spans = letters.map((l) => `<span class="ch${l.end ? ' sep' : ''}">${l.ch}</span>`).join('');
  const fz = letters.length > 10 ? 26 : (letters.length > 8 ? 30 : (letters.length > 6 ? 34 : 40));
  return `<div class="staff" style="--fz:${fz}px"><div class="l l1"></div><div class="l l2"></div><div class="l l3"></div><div class="l l4"></div>
    <div class="row">${spans}</div></div>`;
}

// 弹框：整体一个词，字母等距
function dialogHtml(w, cn) {
  const spans = String(w).split('').map((c) => `<span class="ch">${c}</span>`).join('');
  return `<div class="dialog">
    <div class="ok">拼对啦！</div>
    <div class="staff dialogStaff"><div class="l l1"></div><div class="l l2"></div><div class="l l3"></div><div class="l l4"></div>
      <div class="row">${spans}</div></div>
    <div class="cn">${cn || ''}</div>
  </div>`;
}

const CN = { should: '应该', butterfly: '蝴蝶', cake: '蛋糕', wednesday: '星期三', guide: '导游' };

const cards = PICKS.map((w) => {
  const cs = chunksOf(w);
  return `<div class="card">
    <div class="hd"><span class="word">${w}</span><span class="tag">${cs.join(' · ')}</span></div>
    <div class="sub">① 作答中：输入栏按块隔开（块间一个淡点）</div>
    ${inputHtml(w)}
    <div class="sub">② 答对后：弹框里是整体一个词</div>
    ${dialogHtml(w, CN[w])}
  </div>`;
}).join('');

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>输入栏 vs 弹框</title>
<style>
  body{margin:0;padding:20px;background:#faf7f2;color:#2f2418;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:18px;margin:0 0 4px}
  .intro{font-size:12px;color:#8a7d6d;margin-bottom:14px;line-height:1.6}
  .card{background:#fff;border:1px solid #ece1d2;border-radius:14px;padding:14px;margin-bottom:12px}
  .hd{display:flex;align-items:baseline;gap:8px;margin-bottom:10px}
  .word{font:700 17px/1.2 "Andika","Segoe UI",sans-serif}
  .tag{font-size:11px;color:#a8998a;background:#f6efe4;border-radius:6px;padding:2px 6px;font-family:"Andika",monospace}
  .sub{font-size:11px;color:#a8998a;margin:12px 0 6px}
  /* 四线三格：四条线，中格两条淡 */
  .staff{position:relative;height:104px;border:2px solid #d9b48f;border-radius:12px;background:#fdf9f3;overflow:hidden}
  .staff .l{position:absolute;left:12px;right:12px;height:1px}
  .staff .l1{top:18px;background:rgba(90,150,210,.6)}
  .staff .l2{top:44px;background:rgba(90,150,210,.35)}
  .staff .l3{top:70px;background:rgba(90,150,210,.35)}
  .staff .l4{top:96px;background:rgba(90,150,210,.6)}
  .row{position:absolute;left:0;right:0;top:0;height:100%;display:flex;align-items:baseline;justify-content:center;padding-top:0}
  .ch{font:400 40px/1 "Andika","Segoe UI",sans-serif;color:#5a2d00;position:relative;top:calc(0px + var(--fz, 40px) * .45);font-size:var(--fz,40px);margin:0 1.5px}
  /* 块间淡点 */
  .ch.sep::after{content:"";position:absolute;right:-9px;top:-8px;width:5px;height:5px;border-radius:50%;background:rgba(90,45,0,.20)}
  /* 弹框 */
  .dialog{border:1px solid #f0e2d0;border-radius:16px;padding:14px 12px 12px;background:#fff}
  .ok{text-align:center;font:700 20px/1.2 sans-serif;color:#2e9e4f;margin-bottom:10px}
  .dialogStaff{height:96px;border-color:#c9dcf0;background:#fff}
  .dialogStaff .l1{top:16px}.dialogStaff .l2{top:40px}.dialogStaff .l3{top:64px}.dialogStaff .l4{top:88px}
  .dialogStaff .ch{top:53px;font-size:36px;margin:0 1px}
  .cn{text-align:center;font-size:13px;color:#8a7d6d;margin-top:8px}
</style></head><body>
  <h1>整体认读：作答输入栏 vs 答对弹框</h1>
  <div class="intro">输入栏按读音块隔开（块与块之间一个淡点），孩子拼的时候就看得见「这个词是几块」；<br>
  答对后弹框里回到整体一个词。两处并排一看，正好把「一块一块拼」和「整体读」对上。</div>
  ${cards}
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-input-vs-dialog.html'), html, 'utf8');
console.log('已写入 docs/preview-input-vs-dialog.html');
