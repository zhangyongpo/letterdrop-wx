// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_preview_phoneme.js
// 生成 docs/preview-phoneme.html：56 条音图音一页试听（浏览器里直接点，不用进小游戏）。

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/split-table.json'), 'utf8'));
const { NEEDED } = require(path.join(ROOT, 'data/phoneme_list.js'));
const { READY } = require(path.join(ROOT, 'data/phoneme_audio.js'));
const readySet = new Set(READY);

const count = new Map();
const examples = new Map();
table.forEach((r) => {
  if (!r.chunks) return;
  const seen = new Set();
  r.chunks.forEach((c) => {
    const k = c.replace(/^\^/, '');
    if (k.length < 2) return;
    if (seen.has(k)) return;
    seen.add(k);
    count.set(k, (count.get(k) || 0) + 1);
    if (!examples.has(k)) examples.set(k, r.en);
  });
});

const items = NEEDED.map((k) => ({ k, n: count.get(k) || 0, ex: examples.get(k) || '', ready: readySet.has(k) }))
  .sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));

const rows = items.map((it) => `
  <div class="row${it.ready ? '' : ' miss'}">
    <div class="k">${it.k}</div>
    <div class="m">${it.n} 词 · ${it.ex}</div>
    ${it.ready ? `<button class="play" onclick="play('${it.k}', this)">▶</button>` : '<div class="na">缺音</div>'}
  </div>`).join('');

const missing = items.filter((i) => !i.ready).length;

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>音图音试听（${items.length} 条）</title>
<style>
  html,body{width:390px;box-sizing:border-box}
  body{margin:0;padding:16px 12px 36px;background:#fbfbf7;color:#1f2937;overflow-x:hidden;
       font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:19px;margin:0 0 6px}
  .sub{font-size:12.5px;color:#6b7280;line-height:1.7;margin-bottom:14px}
  .row{display:grid;grid-template-columns:52px minmax(0,1fr) 40px;align-items:center;column-gap:10px;
       box-sizing:border-box;width:100%;padding:7px 9px;border-radius:10px;background:#fff;
       box-shadow:0 1px 2px rgba(0,0,0,.05);margin-bottom:6px}
  .k{font:600 16px/1 ui-monospace,Consolas,monospace;color:#2e7d32;white-space:nowrap}
  .m{min-width:0;font-size:11.5px;color:#6b7280;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  button.play{width:40px;height:32px;padding:0;border:0;border-radius:16px;background:#2e7d32;color:#fff;
       font-size:13px;cursor:pointer;line-height:32px}
  button.play:active{transform:scale(.94)}
  button.play.on{background:#c2410c}
  .na{font-size:12px;color:#b45309}
  .miss{background:#fff7ed}
  .miss .k{color:#c2410c}
</style></head>
<body>
  <h1>音图音试听 · ${items.length} 条</h1>
  <div class="sub">
    点播放即可听单个音图；每条都是「这一块的音」而不是字母名（<code>ir</code> 是 /ɜːr/，不是 “I R”）。<br>
    已就位 ${items.length - missing} 条${missing ? `，缺 ${missing} 条` : ''}；生成：<code>python tools/audio/gen_phoneme_audio.py</code>
  </div>
  ${rows}
<script>
  var cur = null, el = null;
  function play(k, btn) {
    if (el) { el.pause(); }
    if (cur === k && btn.classList.contains('on')) { cur = null; return; }
    document.querySelectorAll('button.play.on').forEach(function (b) { b.classList.remove('on'); });
    el = new Audio('../assets/audio/phonemes/' + k + '.mp3');
    cur = k; btn.classList.add('on');
    el.onended = function () { btn.classList.remove('on'); cur = null; };
    el.play().catch(function () { btn.classList.remove('on'); cur = null; });
  }
</script>
</body></html>`;

fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/preview-phoneme.html'), html, 'utf8');
console.log('已写入 docs/preview-phoneme.html（' + items.length + ' 条，缺 ' + missing + '）');
