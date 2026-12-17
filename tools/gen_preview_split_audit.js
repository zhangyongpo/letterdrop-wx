// tools/gen_preview_split_audit.js
// 分词体检预览：把 split-table.json 里「现在的切法」与「按三条新规则修正后的切法」并排画出来。
// 只生成 docs/preview-split-audit.html，不参与小游戏运行。
// 用法：node tools/gen_preview_split_audit.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/split-table.json'), 'utf8'));
const byWord = new Map(rows.map((r) => [r.en.toLowerCase(), r]));

// ---- 三条候选修正规则（与 split.js 里待落地的逻辑一致） ----
const isVowelChunk = (c) => /^[aeiouy]+$/.test(c);

function fixChunks(chunks) {
  const out = chunks.slice();
  const notes = [];
  // 1) 词尾哑 e：并进前一块（cake → c·a·ke）
  if (out.length >= 2 && out[out.length - 1] === 'e' && /^[^aeiouy]e$/.test(out[out.length - 2] + 'e')) {
    out[out.length - 2] = out[out.length - 2] + out[out.length - 1];
    out.pop();
    notes.push('哑 e 并入前块');
  }
  // 2) 成音节 -le：l 与 e 合成一块（table → t·a·ble）
  if (out.length >= 2 && out[out.length - 1] === 'e' && out[out.length - 2] === 'l') {
    out[out.length - 2] = 'le';
    out.pop();
    notes.push('-le 合成一块');
  }
  return { chunks: out, notes };
}

const PICKS = [
  ['cake', '哑 e 不该单独占一块（e 不发音，孩子会去点一个没声音的块）'],
  ['time', '同上：i_e 的哑 e 被当成独立块'],
  ['write', '同上：wr 已合，末尾 e 又单列'],
  ['name', '同上'],
  ['table', '成音节 -le 被拆成 l·e，读不出 /l/'],
  ['apple', '同上：app·le 是一块音'],
  ['little', '同上'],
  ['circle', '同上'],
  ['yes', '词首 y 是辅音 /j/，却被标成元音块'],
  ['year', '词首 y 同样是辅音（切法没错，标注错了）'],
  ['lion', '两块都是元音，但分属两个音节——不算错，缺的是音节分隔'],
  ['piano', '同上：pi·a·no 三块都是元音，正常'],
];

const cell = (chunks, kinds) => chunks.map((c, i) => {
  const bad = kinds && kinds[i] === 'bad';
  return `<span class="chunk${bad ? ' bad' : ''}">${c}</span>`;
}).join('<span class="dot">·</span>');

const rowsHtml = PICKS.map(([w, why]) => {
  const r = byWord.get(w);
  if (!r) return '';
  const now = r.chunks.slice();
  const fixed = fixChunks(now);
  const changed = fixed.chunks.join('') !== now.join('');
  const nowKinds = now.map((c) => (c === 'e' && now.indexOf('e') === now.length - 1 ? 'bad' : ''));
  const fixedKinds = fixed.chunks.map(() => '');
  return `<div class="row">
    <div class="word">${r.en}</div>
    <div class="col">
      <div class="lbl">现在的切法</div>
      <div class="line">${cell(now, nowKinds)}</div>
      <div class="note">${changed ? '有问题' : '切法本身没问题'}</div>
    </div>
    <div class="col">
      <div class="lbl">修正后</div>
      <div class="line">${cell(fixed.chunks, fixedKinds)}</div>
      <div class="note">${fixed.notes.length ? fixed.notes.join('；') : '保持不变'}</div>
    </div>
    <div class="why">${why}</div>
  </div>`;
}).join('');

// 覆盖率：这三条规则各影响多少词
const graph = rows.filter((r) => r.mode === 'grapheme' || r.mode === 'grapheme-exc');
const nSilent = graph.filter((r) => r.chunks.length >= 2 && /[^aeiouy]e$/.test(r.en.toLowerCase()) &&
  r.chunks[r.chunks.length - 1] === 'e').length;
const nLe = graph.filter((r) => /[^aeiouy]le$/.test(r.en.toLowerCase()) &&
  r.chunks[r.chunks.length - 1] === 'e' && r.chunks[r.chunks.length - 2] === 'l').length;
const nY = graph.filter((r) => /^y/.test(r.en.toLowerCase()) && r.chunks[0] === 'y').length;
const nVowelPair = graph.filter((r) => r.chunks.some((c, i) => i > 0 && isVowelChunk(c) && isVowelChunk(r.chunks[i - 1]))).length;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>分词体检</title>
<style>
  body{margin:0;padding:22px 22px 30px;background:#faf7f2;color:#2f2418;
       font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:19px;margin:0 0 4px}
  .sub{font-size:12px;color:#8a7d6d;margin-bottom:16px}
  .stats{display:flex;gap:8px;margin-bottom:18px;flex-wrap:wrap}
  .stat{background:#fff;border:1px solid #eadfd0;border-radius:10px;padding:8px 12px;font-size:12px;color:#6b5d4c}
  .stat b{display:block;font-size:17px;color:#c0392b;margin-bottom:2px}
  .row{background:#fff;border:1px solid #ece1d2;border-radius:12px;padding:12px 14px;margin-bottom:10px}
  .word{font:700 17px/1.2 "Andika","Segoe UI",sans-serif;color:#2f2418;margin-bottom:8px}
  .col{display:flex;align-items:baseline;gap:8px;margin:3px 0}
  .lbl{width:70px;font-size:11px;color:#9c8f7e;flex:none}
  .line{font:400 21px/1.3 "Andika","Segoe UI",sans-serif;letter-spacing:.5px}
  .chunk{padding:0 1px;border-bottom:2px solid #f0d9bb}
  .chunk.bad{border-bottom-color:#e74c3c;color:#c0392b;background:#fdecea}
  .dot{color:#c9b79c;margin:0 3px}
  .note{font-size:11px;color:#a8998a}
  .why{font-size:11.5px;color:#8a7d6d;margin-top:7px;padding-top:7px;border-top:1px dashed #f0e6d8}
</style></head><body>
  <h1>分词体检：现在的切法 vs 修正后</h1>
  <div class="sub">数据源 tools/grapheme/split-table.json（${graph.length} 条可切分词）；下面是按三条候选规则重算的结果</div>
  <div class="stats">
    <div class="stat"><b>${nSilent}</b>哑 e 单独成块</div>
    <div class="stat"><b>${nLe}</b>词尾 -le 被拆成 l·e</div>
    <div class="stat"><b>${nY}</b>词首 y 标成元音</div>
    <div class="stat"><b>${nVowelPair}</b>相邻两块都是元音</div>
  </div>
  ${rowsHtml}
</body></html>`;

const out = path.join(ROOT, 'docs/preview-split-audit.html');
fs.writeFileSync(out, html, 'utf8');
console.log('已写入 docs/preview-split-audit.html');
