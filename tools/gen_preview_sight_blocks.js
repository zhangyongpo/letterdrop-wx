// tools/gen_preview_sight_blocks.js
// 「整体认读」候选块：音图切分（旧） vs 音素切分（新）对照图 → docs/preview-sight-blocks.html
// 数据全是真的：旧 = tools/grapheme/split-table.json，新 = data/block_units.js
// 用法：node tools/gen_preview_sight_blocks.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const table = require(path.join(ROOT, 'tools/grapheme/split-table.json'));
const { BLOCKS } = require(path.join(ROOT, 'data/block_units.js'));
const align = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/align-table.json'), 'utf8'));

const oldOf = new Map();
table.forEach((r) => {
  if (r.mode !== 'grapheme' && r.mode !== 'grapheme-exc') return;
  oldOf.set(String(r.en).toLowerCase(), (r.chunks || []).map((c) => String(c).replace(/\^/g, '')));
});

const PICKS = ['cake', 'table', 'apple', 'butterfly', 'little', 'people', 'noodles', 'goodbye'];

const blocksHtml = (arr, isNew) => arr.map((c) => {
  const cls = isNew ? 'blk new' : 'blk';
  return `<span class="${cls}">${c}</span>`;
}).join('');

const rows = PICKS.map((w) => {
  const oldB = oldOf.get(w) || [];
  const newB = BLOCKS[w] || [];
  const changed = oldB.join('') !== newB.join('') || oldB.length !== newB.length;
  const a = align[w];
  return `<div class="row${changed ? '' : ' same'}">
    <div class="head"><span class="word">${w}</span><span class="tag">${changed ? (a && a.ok ? '音素切分' : '未变（不规则词）') : '未变'}</span></div>
    <div class="line"><span class="lbl">旧</span>${blocksHtml(oldB, false)}<span class="n">${oldB.length} 块</span></div>
    <div class="line"><span class="lbl">新</span>${blocksHtml(newB, true)}<span class="n">${newB.length} 块</span></div>
  </div>`;
}).join('');

// 统计
const pool = Object.keys(BLOCKS);
let aligned = 0;
pool.forEach((w) => { if (align[w] && align[w].ok) aligned += 1; });
const oldTotal = pool.reduce((n, w) => n + (oldOf.get(w) || []).length, 0);
const newTotal = pool.reduce((n, w) => n + BLOCKS[w].length, 0);

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>认读块：音素切分</title>
<style>
  body{margin:0;padding:22px;background:#faf7f2;color:#2f2418;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:19px;margin:0 0 4px}
  .sub{font-size:12px;color:#8a7d6d;margin-bottom:14px;line-height:1.6}
  .stats{display:flex;gap:8px;margin-bottom:16px}
  .stat{background:#fff;border:1px solid #eadfd0;border-radius:10px;padding:8px 12px;font-size:12px;color:#6b5d4c}
  .stat b{display:block;font-size:17px;color:#b4571f;margin-bottom:2px}
  .row{background:#fff;border:1px solid #ece1d2;border-radius:12px;padding:12px 14px;margin-bottom:10px}
  .row.same{opacity:.62}
  .head{display:flex;align-items:baseline;gap:8px;margin-bottom:8px}
  .word{font:700 17px/1.2 "Andika","Segoe UI",sans-serif}
  .tag{font-size:11px;color:#a8998a;background:#f6efe4;border-radius:6px;padding:2px 6px}
  .line{display:flex;align-items:center;gap:6px;margin:5px 0;flex-wrap:wrap}
  .lbl{width:16px;font-size:11px;color:#9c8f7e;flex:none}
  .blk{display:inline-block;font:400 19px/1 "Andika","Segoe UI",sans-serif;color:#5a2d00;
       background:#fdf1e0;border:1.5px solid #f3d4ac;border-radius:9px;padding:6px 7px;margin-right:7px}
  .blk.new{background:#eef7ff;border-color:#b9d9f5;color:#1d4e79}
  .n{font-size:11px;color:#a8998a;margin-left:auto}
</style></head><body>
  <h1>「整体认读」候选块：音图切分 → 音素切分</h1>
  <div class="sub">块界改成「落在发音界上」：每块至少一个音、哑字母并入前块。<br>
  只改这一个模块，普通拼写、查词页、闪卡、结果弹框全部保持原样。</div>
  <div class="stats">
    <div class="stat"><b>${pool.length}</b>认读词池</div>
    <div class="stat"><b>${aligned}</b>按音素对齐</div>
    <div class="stat"><b>${oldTotal} → ${newTotal}</b>总块数</div>
  </div>
  ${rows}
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs/preview-sight-blocks.html'), html, 'utf8');
console.log('已写入 docs/preview-sight-blocks.html（池 ' + pool.length + '，对齐 ' + aligned + '，块 ' + oldTotal + ' → ' + newTotal + '）');
