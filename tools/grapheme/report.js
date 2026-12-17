// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/report.js
// 读 split-table.json，生成 docs/grapheme-report.md（人读的教学分析报告）。
// 用法：node tools/grapheme/split.js && node tools/grapheme/report.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'split-table.json'), 'utf8'));

const graph = rows.filter(r => r.mode === 'grapheme');
const whole = rows.filter(r => r.mode === 'whole');
const excRows = rows.filter(r => r.mode === 'grapheme-exc');   // 能切，但有一处不守规则
const phrase = rows.filter(r => r.mode === 'phrase');
const abbr = rows.filter(r => r.mode === 'abbr');
const single = rows.filter(r => r.mode !== 'phrase');

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const isMultiGraph = g => g.length > 1;
// 双写与词尾不是"要另教另录的音图"：双写复用单字母音，词尾靠整词录音
const DBL = new Set(['ll','ss','ff','zz','tt','pp','mm','nn','dd','bb','gg','rr','cc']);
const SFX = new Set(['ing','ed','s','ly','ful','tion','sion','ment','ness','less']);
// 补齐派生字段（split-table.json 只存了 chunks）
rows.forEach(r => {
  r.nLetters = r.en.replace(/[^A-Za-z]/g,'').length;
  r.nChunks = r.chunks.length;
});

// ---- 长度分档
const BANDS = [
  { name: '2–3 字母', test: n => n <= 3 },
  { name: '4–5 字母', test: n => n >= 4 && n <= 5 },
  { name: '6–7 字母', test: n => n >= 6 && n <= 7 },
  { name: '8+ 字母', test: n => n >= 8 }
];

// ---- 音图卡频次（含单字母，用于解锁曲线）
const freq = {};
graph.forEach(r => r.chunks.forEach((g, i) => {
  if ((r.kinds || [])[i] === 'head') return;   // 复合词尾（board/thing）不是音图
  freq[g] = (freq[g] || 0) + 1;
}));
const multiCards = Object.keys(freq).filter(isMultiGraph).sort((a, b) => freq[b] - freq[a]);
const coreCards = multiCards.filter(g => !DBL.has(g) && !SFX.has(g));
const dblCards = multiCards.filter(g => DBL.has(g));
const sfxCards = multiCards.filter(g => SFX.has(g));

// 每张卡能"完全覆盖"多少词：词的每个块都已被学会（复合词尾拆回字母算）
function unitsOf(r) {
  const out = [];
  r.chunks.forEach((g, i) => {
    if ((r.kinds || [])[i] === 'head') out.push.apply(out, g.split(''));
    else out.push(g);
  });
  return out;
}
function coverage(cards) {
  const set = new Set(cards.concat(LETTERS).concat(dblCards)); // 双写=单字母音，免费
  let full = 0;
  graph.forEach(r => { if (unitsOf(r).every(g => set.has(g))) full++; });
  return full;
}

// 贪心解锁曲线
const curve = [];
const picked = [];
const order = coreCards.slice();
while (order.length) {
  let best = null, bestGain = 0;
  order.forEach(g => {
    const gain = coverage(picked.concat([g])) - coverage(picked);
    if (gain > bestGain) { bestGain = gain; best = g; }
  });
  if (!best) break;
  picked.push(best);
  order.splice(order.indexOf(best), 1);
  curve.push({ g: best, n: picked.length, full: coverage(picked), gain: bestGain });
}

const pct = (a, b) => (a / b * 100).toFixed(0) + '%';
const md = [];
const P = s => md.push(s);

P('# 音图切分与拼读覆盖报告');
P('');
P('> 生成方式：`node tools/grapheme/split.js && node tools/grapheme/report.js`  ');
P('> 数据源：`data/book_index.js`（2024 审定外研剑桥 Join In，六册）；切分逻辑见 `tools/grapheme/split.js`。  ');
P('> 本报告是离线教学分析产物，不参与小游戏运行，也不进包。');
P('');
P('## 0. 先看结论');
P('');
P('- 单字 **' + single.length + '** 条中，**' + graph.length + '** 条（' + pct(graph.length, single.length) + '）可以按音图切块拼读；**' + excRows.length + '** 条能切但有一处不守规则（school = s·ch·oo·l，ch 读 /k/），合计可拆 ' + (graph.length + excRows.length) + ' 条（' + pct(graph.length + excRows.length, single.length) + '）；剩下 **' + whole.length + '** 条（' + pct(whole.length, single.length) + '）规则彻底失效，只能整体认读。');
const BASE = coverage([]);   // 只认识 26 个单字母音时的基线

P('- 切块后平均 **' + (graph.reduce((s, r) => s + r.nLetters, 0) / graph.length).toFixed(2) +
  ' 字母 → ' + (graph.reduce((s, r) => s + r.nChunks, 0) / graph.length).toFixed(2) + ' 块**，只省 ' +
  (100 - (graph.reduce((s, r) => s + r.nChunks, 0) / graph.length) /
    (graph.reduce((s, r) => s + r.nLetters, 0) / graph.length) * 100).toFixed(0) + '%。');
P('- 只靠 26 个单字母音就能完整拼出的词：**' + BASE + '** 条（' + pct(BASE, graph.length) + '）。' +
  '教完 ' + coreCards.length + ' 张多字母音图卡后涨到 **' + coverage(coreCards) + '** 条（' + pct(coverage(coreCards), graph.length) + '）。');
P('- 也就是说：**音图的价值是' + (coverage(coreCards) - BASE) + ' 条词的解锁，不是"块数变少"**。');
P('- 真需要新录音的素材：**' + (26 + coreCards.length) + ' 条**（26 个单字母音 + ' + coreCards.length + ' 个多字母音图）。' +
  '另 ' + dblCards.length + ' 个双写辅音可复用单字母音，' + sfxCards.length + ' 个词尾（ing/ed/s/ly…）靠整词录音即可，不必单独录。');
P('');

P('## 1. 词条构成');
P('');
P('| 类别 | 条数 | 说明 |');
P('|---|---|---|');
P('| 单字（纯字母） | ' + single.length + ' | 可进拼读练习 |');
P('| 短语/含空格·连字符·撇号 | ' + phrase.length + ' | 只播整词，不拆 |');
P('| 缩写/非英语词 | ' + abbr.length + ' | ' + abbr.map(r => r.en).join('、') + ' |');
P('| 合计 | ' + rows.length + ' | |');
P('');
P('单字里：可切分 **' + graph.length + '**（其中复合词 ' + graph.filter(r => r.labels.join('').includes('复合词')).length + '），可切分+例外 **' + excRows.length + '**，整体认读 **' + whole.length + '**。');
P('');

P('## 2. 按词长看收益');
P('');
P('| 词长 | 词数 | 平均字母 | 平均块数 | 完全可拼 | 整体认读 |');
P('|---|---|---|---|---|---|');
BANDS.forEach(b => {
  const g = graph.filter(r => b.test(r.nLetters));
  const w = whole.filter(r => b.test(r.nLetters));
  if (!g.length && !w.length) return;
  const avgL = g.length ? (g.reduce((s, r) => s + r.nLetters, 0) / g.length).toFixed(2) : '-';
  const avgC = g.length ? (g.reduce((s, r) => s + r.nChunks, 0) / g.length).toFixed(2) : '-';
  P('| ' + b.name + ' | ' + (g.length + w.length) + ' | ' + avgL + ' | ' + avgC + ' | ' + g.length + ' | ' + w.length + ' |');
});
P('');
P('短词（≤5 字母）切完几乎和字母数一样，收益主要在 6 字母以上。');
P('');

P('## 3. 音图卡清单（按出现词数排序）');
P('');
P('| 音图 | 出现在多少词里 | 例词 |');
P('|---|---|---|');
multiCards.slice(0, 26).forEach(g => {
  const ex = graph.filter(r => r.chunks.includes(g)).slice(0, 3)
    .map(r => r.en + '(' + r.chunks.join('·') + ')').join('、');
  const tag = DBL.has(g) ? '（双写）' : (SFX.has(g) ? '（词尾）' : '');
  P('| `' + g + '`' + tag + ' | ' + freq[g] + ' | ' + ex + ' |');
});
P('');
P('全部多字母块共 **' + multiCards.length + '** 个 = 待教音图卡 **' + coreCards.length + '** + 双写 ' + dblCards.length + ' + 词尾 ' + sfxCards.length + '。');
P('');
P('- 待录音图卡（' + coreCards.length + '）：' + coreCards.map(g => '`' + g + '`').join(' '));
P('- 双写（复用单字母音）：' + dblCards.map(g => '`' + g + '`').join(' '));
P('- 词尾（不单独录）：' + sfxCards.map(g => '`' + g + '`').join(' '));
P('');

P('## 4. 学卡顺序（贪心：每次挑能新解锁最多词的卡）');
P('');
P('| 步 | 音图 | 累计卡数 | 已能完全拼读 | 本步新增 |');
P('|---|---|---|---|---|');
curve.slice(0, 24).forEach(c => {
  P('| ' + c.n + ' | `' + c.g + '` | ' + c.n + ' | ' + c.full + ' | +' + c.gain + ' |');
});
P('');
P('第 10 张卡时能完全拼读 **' + (curve[9] ? curve[9].full : 0) + '** 条，第 20 张 **' +
  (curve[19] ? curve[19].full : 0) + '** 条，全部 ' + coreCards.length + ' 张 **' + coverage(coreCards) + '** 条（基线 ' + BASE + ' 条）。');
P('');

P('## 5. 可切分 + 一处例外 ' + excRows.length + ' 条（照样能拆，例外块单独标色）');
P('');
P('这类词原算「整体认读」，其实只有一个块不按基本规则读，其余都能拼。渲染时例外块换成琥珀色（数据里用 ^ 前缀标记），孩子看得见哪一块特殊。');
P('');
P('| 词 | 切分（加粗=例外块） | 例外原因 |');
P('| --- | --- | --- |');
excRows.forEach(r => {
  const exc = r.exc || [];
  const shown = r.chunks.map((c, i) => (exc[i] ? '**' + c + '**' : c)).join(' · ');
  P('| ' + r.en + ' | ' + shown + ' | ' + (r.reason || '') + ' |');
});
P('');
P('## 6. 整体认读 ' + whole.length + ' 条（不该拆的词）');
P('');
const groups = {};
whole.forEach(r => {
  let g = '其他例外';
  if (/视觉词|半规则/.test(r.reason)) g = '视觉词 / 半规则高频词';
  else if (/ea 读 \/e\//.test(r.reason)) g = 'ea 读 /e/ 家族';
  else if (/oo 读 \/ʊ\//.test(r.reason)) g = 'oo 读 /ʊ/ 家族';
  else if (/ou 读 \/ʌ\//.test(r.reason)) g = 'ou 读 /ʌ/ 家族';
  else if (/o 读 \/ʌ\//.test(r.reason)) g = 'o 读 /ʌ/ 家族';
  else if (/ind|ild/.test(r.reason)) g = 'ind / ild 例外';
  else if (/old/.test(r.reason)) g = 'old 例外';
  else if (/不发音/.test(r.reason)) g = '含不发音字母';
  (groups[g] = groups[g] || []).push(r);
});
Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length).forEach(k => {
  P('### ' + k + '（' + groups[k].length + '）');
  P('');
  P(groups[k].map(r => '`' + r.en + '`').join(' ') + '  ');
  P('');
});
P('');

P('## 7. 待人工核（切块数 ≥ 6 的多音节词）');
P('');
const heavy = graph.filter(r => r.nLetters >= 8 && r.nChunks >= 8)
  .sort((a, b) => (b.nChunks - a.nChunks) || (b.nLetters - a.nLetters));
const mid = graph.filter(r => r.nChunks >= 6 && r.nChunks < 8).length;
P('这些词即使按音图拆，块数也太多，逐块拼读对小学生不现实，建议走"整词听读 + 首音提示"或"缺字母填空"。');
P('');
P('≥8 字母且 ≥8 块的有 **' + heavy.length + '** 条（下面全列）；另有 ' + mid + ' 条是 6–7 块的，属"可拆但偏累"，可按需处理。');
P('');
heavy.forEach(r => P('- `' + r.en + '` → ' + r.chunks.join('·') + '（' + r.nLetters + ' 字母 / ' + r.nChunks + ' 块）'));
P('');

P('## 8. 口径与局限（重要）');
P('');
P('1. **切分 ≠ 读音正确。** 本表保证块拼接后与单词字母完全一致，并标注了所需规则；但每个块的真实读音未做词典校验。');
P('2. 例外判定基于人工维护的 `WHOLE` 表（' + Object.keys(require('./split.js').WHOLE).length + ' 条），不是语音词典自动比对，**可能漏判**。');
P('3. 英式/美式差异未区分（教材为英式 Join In，`colour`、`favourite` 等按英式处理）。');
P('4. 缩写（`PE` `TV` `Mr`）、拼音词（`yuan`）、短语不进拼读练习，已在表里单列。');
P('');

// ---- 紧凑表体积（进小程序包时的真实增重）
const compact = {};
graph.forEach(r => {
  const L = r.nLetters;
  if (r.nChunks !== L) compact[r.en] = r.chunks.join('|');   // 只存"切分与字母不同"的词
});
const compactBytes = Buffer.byteLength(JSON.stringify(compact), 'utf8');
const compactCount = Object.keys(compact).length;

P('## 9. 怎么接到小游戏里');
P('');
P('三条路彼此独立，可分批上：');
P('');
P('**方案 A｜视觉切分（零新素材）**  ');
P('- 查词页/拼写页按块渲染，块间留 2px 空隙 + 淡灰分隔点；喇叭仍播整词，点某块只高亮不出声。  ');
P('- 数据：只存「切分与字母不同」的 ' + compactCount + ' 条，压成 `{词: "b|ir|d"}` 写进一个 JS，主包增重约 **' + (compactBytes / 1024).toFixed(1) + ' KB**（未 gzip，其余按原样逐字母渲染即可）。  ');
P('- 效果：长词从"一坨字母"变成 3–5 块，结构一眼可见。');
P('');
P('**方案 B｜音图拼合（要录 73 条短音）**  ');
P('- 素材：26 个单字母音 + ' + coreCards.length + ' 个音图音，放 `assets/audio/graphemes/`，文件名就用块本身（`ir.mp3`、`sh.mp3`），每条 0.3–0.5s；开头别留静音，可复用 `tools/shorten_letter_audio.py` 的裁剪逻辑。  ');
P('- 交互：b → ir → d → bird 四步一链；拼错再退到 ABC 单字母兜底（现有逻辑）。  ');
P('- 收益：' + coreCards.length + ' 张卡学完可完全拼读 **' + coverage(coreCards) + '/' + graph.length + '** 条；第 10 张就到 **' + (curve[9] ? curve[9].full : 0) + '** 条。');
P('');
P('**方案 C｜整体认读闪卡（服务那 ' + whole.length + ' 条例外）**  ');
P('- 不拆不拼，整词听读 + 间隔复习，复用现有 944 条整词录音和错词本，零新素材。  ');
P('- 这些词本来就不该拿拼读去为难孩子。');
P('');
P('建议顺序：**A 先上** → **C 并行** → **B 单独排期**（唯一需要录音、也最吃产品设计的一步）。');
P('');

fs.writeFileSync(path.join(ROOT, 'docs/grapheme-report.md'), md.join('\n'), 'utf8');
console.log('报告已写入 docs/grapheme-report.md');
console.log('音图卡（多字母）:', coreCards.length, '→ 需录音频', 26 + coreCards.length, '条');
console.log('可完全拼读(学完全部卡):', coverage(coreCards), '/', graph.length);
