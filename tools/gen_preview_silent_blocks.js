// tools/gen_preview_silent_blocks.js
// 「哑音单独隔离」候选区预览 → docs/preview-silent-blocks.html
// 数据全是真的：data/block_units.js 的 BLOCKS + SILENT
// 用法：node tools/gen_preview_silent_blocks.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { BLOCKS, SILENT } = require(path.join(ROOT, 'data/block_units.js'));

const PICKS = ['should', 'could', 'guide', 'straight', 'wednesday', 'clothes', 'cake', 'butterfly'];

const COLORS = ['#fde7d3', '#e6f1fb', '#e9f6e7', '#fbe9ea', '#f3ecfb', '#fdf5d9'];

const card = (w) => {
  const chunks = BLOCKS[w] || [];
  const sil = new Set(SILENT[w] || []);
  const blocks = chunks.map((c, i) => {
    const on = sil.has(i);
    return `<span class="blk${on ? ' silent' : ''}" style="background:${on ? 'rgba(120,113,108,.10)' : COLORS[i % COLORS.length]}">
      ${c}${on ? '<i class="mute"></i>' : ''}</span>`;
  }).join('');
  return `<div class="card">
    <div class="hd"><span class="word">${w}</span>
      <span class="tag">${chunks.length} 块${sil.size ? ' · ' + sil.size + ' 个哑块' : ''}</span></div>
    <div class="cands">${blocks}</div>
  </div>`;
};

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>哑块隔离</title>
<style>
  body{margin:0;padding:20px;background:#faf7f2;color:#2f2418;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:18px;margin:0 0 4px}
  .sub{font-size:12px;color:#8a7d6d;margin-bottom:14px;line-height:1.6}
  .card{background:#fff;border:1px solid #ece1d2;border-radius:12px;padding:12px 12px 14px;margin-bottom:10px}
  .hd{display:flex;align-items:baseline;gap:8px;margin-bottom:10px}
  .word{font:700 17px/1.2 "Andika","Segoe UI",sans-serif}
  .tag{font-size:11px;color:#a8998a;background:#f6efe4;border-radius:6px;padding:2px 6px}
  .cands{display:flex;flex-wrap:wrap;gap:12px}
  .blk{position:relative;display:inline-flex;align-items:center;justify-content:center;
       min-width:52px;height:52px;padding:0 12px;border-radius:16px;
       border:2px solid rgba(255,255,255,.85);
       font:700 24px/1 "Andika","Segoe UI",sans-serif;color:#3d2b1f}
  .blk.silent{border:2px dashed rgba(120,113,108,.55);color:#a8a29e}
  .mute{position:absolute;right:9px;top:9px;width:14px;height:14px;border-radius:50%;
        border:1.6px solid rgba(120,113,108,.85);box-sizing:border-box}
  .mute:after{content:"";position:absolute;left:2px;top:5.4px;width:8px;height:1.6px;background:rgba(120,113,108,.85);transform:rotate(-45deg)}
</style></head><body>
  <h1>「拼写 · 整体认读」候选区：哑音单独隔离</h1>
  <div class="sub">哑字母不再并进前一块，而是自己占一块，用灰底 + 虚线 + 右上静音标记标出来。<br>
  点它照样把字母填进四线格，只是这块不出声——孩子能看见「这里有个不发音的字母」。</div>
  ${PICKS.map(card).join('')}
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-silent-blocks.html'), html, 'utf8');
console.log('已写入 docs/preview-silent-blocks.html（哑块词 ' + Object.keys(SILENT).length + ' 条 / 词池 ' + Object.keys(BLOCKS).length + '）');
