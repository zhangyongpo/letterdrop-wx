// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/check_gpc.js
// 用 CMUdict 反向校验切分表（不是拿来切，是拿来验）。
//
// 思路：CMUdict 给的是每个词的音素序列（ARPAbet，如 bird = B ER1 D）。
// 音图切分的定义是「一块 = 一个音核（元音）+ 它的边」，
// 所以把 923 条的块序列和音素序列做最优对齐（DP），就能查出：
//   ① 含元音字母的块却对到 0 个或 2 个以上元音音素（元音错位，切错了）
//   ② 纯辅音块却分到元音音素（辅音块吃音核，切错了）
//   ③ 整词（95 条）里其实有 2 个以上音核 → 它并不是「只能整词记」，可降级为可切
// 哑 e 特判：块以 e 结尾、不是首块、对到 0 音核 → 合法（nice 的 ce、orange 的 ge）。
//
// 音标口径：CMUdict 是美音（ir = ER），英音是 /ɜː/。这里只判「是不是同一个音位」，
// 不拿它当音标来源，所以美英差异不影响结论。
//
// 用法：node tools/grapheme/check_gpc.js [--out docs/gpc-check.md]

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DICT_PATH = path.join(ROOT, 'tools', 'grapheme', 'cmudict.0.7a');
const TABLE = require(path.join(ROOT, 'tools', 'grapheme', 'split-table.json'));
const SIGHT = require(path.join(ROOT, 'data', 'sight_units.js')).SPLIT;

const VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);
const VOWEL_LETTER = /[aeiou]/;

// 块里有没有「会发音的元音字母」
//   y 只在词尾算元音（happy / lovely / family 的 ly），词首的 y 是辅音（yes / yellow）
function hasVowelLetter(chunk, idx, total) {
  // qu 的 u 不发音（square = S K W EH R），这块其实是纯辅音
  if (/^qu/.test(chunk) && !/[aeiou]/.test(chunk.slice(2))) return false;
  if (VOWEL_LETTER.test(chunk)) return true;
  // y 单独成块时基本都读元音（happy 的 y、storyteller 的 y、buy 的 y）
  // y 单独成块：词首读 /j/ 是辅音（yes / yummy / year），其余位置读元音（happy / buy）
  if (chunk === 'y') return idx > 0;
  if (idx === total - 1 && /y$/.test(chunk)) return true;
  return false;
}

// 哑 e：块里除 e 之外没有别的元音字母，e 本身不发音（write 的 e、nice 的 ce、clothes 的 es）
function isSilentE(chunk, idx) {
  if (idx === 0) return false;
  if (!/e/.test(chunk)) return false;
  return !/[aiou]/.test(chunk);
}

// ---------- 读 CMUdict ----------
function loadDict() {
  const map = new Map();
  if (!fs.existsSync(DICT_PATH)) {
    console.log('缺少 tools/grapheme/cmudict.0.7a，先下载：');
    console.log('  npm pack cmudict@1.0.2 && tar -xzf cmudict-1.0.2.tgz');
    console.log('  然后复制 package/lib/cmu/cmudict.0.7a 到 tools/grapheme/');
    process.exit(2);
  }
  fs.readFileSync(DICT_PATH, 'utf8').split(/\r?\n/).forEach((line) => {
    if (!line || line.slice(0, 3) === ';;;') return;
    const sp = line.indexOf(' ');
    if (sp < 0) return;
    const w = line.slice(0, sp).toLowerCase().replace(/\(\d+\)$/, '');
    const ph = line.slice(sp + 1).trim().split(/\s+/).filter(Boolean).map((p) => p.replace(/\d/g, ''));
    if (!ph.length) return;
    if (!map.has(w)) map.set(w, []);
    map.get(w).push(ph);
  });
  return map;
}

// ---------- DP 对齐：块序列 ↔ 音素序列 ----------
// 每块允许吃掉 0–3 个音素；块里有没有元音字母，就该对到几个元音音素。
function align(chunks, phones) {
  const n = chunks.length;
  const m = phones.length;
  const NEG = -1e9;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(NEG));
  const bk = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  dp[0][0] = 0;

  for (let i = 1; i <= n; i++) {
    const c = chunks[i - 1];
    const vLetter = hasVowelLetter(c, i - 1, n);
    const muteE = isSilentE(c, i - 1);
    for (let j = 0; j <= m; j++) {
      for (let k = 0; k <= 3; k++) {
        const pj = j - k;
        if (pj < 0 || dp[i - 1][pj] === NEG) continue;
        const seg = phones.slice(pj, j);
        const vc = seg.filter((p) => VOWELS.has(p)).length;
        let s = dp[i - 1][pj];
        if (vLetter) {
          if (vc === 1) s += 6;
          else if (vc === 0 && muteE) s += 2;   // 哑 e 合法
          else s -= 8;
        } else {
          if (vc === 0) s += 5;
          else s -= 9;
        }
        s -= 0.4 * Math.abs(k - 1);   // 一块对一个音素最好
        s -= 0.5;
        if (s > dp[i][j]) { dp[i][j] = s; bk[i][j] = k; }
      }
    }
  }

  // 回溯
  const segs = [];
  let j = m;
  for (let i = n; i >= 1; i--) {
    const k = bk[i][j];
    const from = j - k;
    segs.unshift({ i: i, chunk: chunks[i - 1], phones: phones.slice(from, j) });
    j = from;
  }
  return { score: dp[n][m], covered: j === 0, segs: segs };
}

// ---------- 逐块体检 ----------
function inspect(word, chunks) {
  const prons = DICT.get(word);
  if (!prons || !prons.length) return { skipped: '词典未收录' };

  let best = null;
  prons.forEach((ph) => {
    const r = align(chunks, ph);
    if (!r.covered) return;
    if (!best || r.score > best.score) best = r;
  });
  if (!best) return { problems: [{ type: '对齐失败', detail: '音素没被块序列覆盖' }] };

  const problems = [];
  best.segs.forEach((s, idx) => {
    const vc = s.phones.filter((p) => VOWELS.has(p)).length;
    const vLetter = hasVowelLetter(s.chunk, idx, best.segs.length);
    const muteE = isSilentE(s.chunk, idx);
    if (vLetter) {
      if (vc === 0 && !muteE) {
        problems.push({ type: '元音块没读到音', detail: '块「' + s.chunk + '」→ 无声' });
      } else if (vc >= 2) {
        problems.push({ type: '一块吃掉两个元音', detail: '块「' + s.chunk + '」→ ' + s.phones.join(' ') });
      }
    } else if (vc > 0) {
      problems.push({ type: '辅音块吃到元音', detail: '块「' + s.chunk + '」→ ' + s.phones.join(' ') });
    }
  });

  const nuclei = best.segs.reduce((k, s) => k + s.phones.filter((p) => VOWELS.has(p)).length, 0);
  return { score: best.score / chunks.length, nuclei: nuclei, silhouettes: best.segs, problems: problems };
}

// ---------- 跑全表 ----------
const DICT = loadDict();
const rows = [];
let covered = 0;
let clean = 0;
let missing = 0;

TABLE.forEach((w) => {
  const en = String(w.en || '').toLowerCase();
  if (w.mode !== 'grapheme' && w.mode !== 'grapheme-exc') return;
  const chunks = (w.chunks || []).map((c) => String(c).replace(/\^/g, ''));
  const r = inspect(en, chunks);
  if (r.skipped) { missing += 1; rows.push({ en: en, chunks: chunks, skip: r.skipped }); return; }
  covered += 1;
  if (!r.problems.length) { clean += 1; return; }
  rows.push({ en: en, chunks: chunks, problems: r.problems, score: r.score });
});

// 整词：认读体的块数应当等于音核数（a·no·th·er 对 3 个音核）
const wholeRows = [];
let wholeChecked = 0;
Object.keys(SIGHT).forEach((en) => {
  const chunks = SIGHT[en].map((p) => String(p[0]).replace(/\^/g, ''));
  const r = inspect(en, chunks);
  if (r.skipped) return;
  wholeChecked += 1;
  // 认读体允许「两块合一个音核」（t·wo 只有 1 个音核），但绝不能比音核还少
  if (chunks.length < r.nuclei) wholeRows.push({ en: en, chunks: chunks, nuclei: r.nuclei });
});

// ---------- 报告 ----------
const bad = rows.filter((r) => !r.skip);
const pick = (t) => bad.filter((r) => r.problems.some((p) => p.type === t));

const L = [];
L.push('# 切分表体检（CMUdict 反向校验）');
L.push('');
L.push('自动生成：`node tools/grapheme/check_gpc.js`。词典为 CMUdict 0.7a（美音，只用于判断音位是否一致）。');
L.push('');
L.push('## 总览');
L.push('');
L.push('| 项 | 数 |');
L.push('|---|---|');
L.push('| 可切分词条 | ' + (covered + missing) + ' |');
L.push('| 词典覆盖 | ' + covered + ' |');
L.push('| 对齐后无异常 | ' + clean + ' |');
L.push('| 存疑（下面分类） | ' + bad.length + ' |');
L.push('| 词典未收录（未检） | ' + missing + ' |');
L.push('');
[['元音块没读到音', '块里有元音字母，但对齐不到任何元音音素（不是哑 e 就说明切错了）'],
 ['一块吃掉两个元音', '一个块对到了两个元音音素，通常说明这里本该切两下'],
 ['辅音块吃到元音', '纯辅音块分到了元音音素，说明元音被划给了错的块'],
 ['对齐失败', '音素序列无法被现有块序列覆盖']].forEach(([t, desc]) => {
  const list = pick(t);
  L.push('## ' + t + '（' + list.length + ' 条）');
  L.push('');
  L.push('> ' + desc);
  L.push('');
  if (!list.length) L.push('无。');
  else {
    L.push('| 词 | 现在的切法 | 冲突块 |');
    L.push('|---|---|---|');
    list.slice(0, 60).forEach((r) => {
      const d = r.problems.filter((p) => p.type === t).map((p) => p.detail).join('；');
      L.push('| ' + r.en + ' | ' + r.chunks.join('·') + ' | ' + d + ' |');
    });
    if (list.length > 60) L.push('| … | 还有 ' + (list.length - 60) + ' 条 | |');
  }
  L.push('');
});

L.push('## 认读体块数少于音核数（' + wholeRows.length + ' / ' + wholeChecked + ' 条）');
L.push('');
L.push('> 认读体允许「两块共用一个音核」（`t·wo` 只有 1 个音核），但块数比音核少就一定有人吞了元音，那是切错。');
L.push('');
if (!wholeRows.length) L.push('无。');
else {
  L.push('| 词 | 当前认读体 | 块数 | 音核数 |');
  L.push('|---|---|---|---|');
  wholeRows.forEach((r) => L.push('| ' + r.en + ' | ' + r.chunks.join('·') + ' | ' + r.chunks.length + ' | ' + r.nuclei + ' |'));
}
L.push('');

if (missing) {
  L.push('## 词典未收录（' + missing + ' 条）');
  L.push('');
  L.push(missing <= 60 ? rows.filter((r) => r.skip).map((r) => r.en).join('、') : rows.filter((r) => r.skip).slice(0, 60).map((r) => r.en).join('、') + ' …');
  L.push('');
}

const outIdx = process.argv.indexOf('--out');
const outPath = outIdx > 0 ? process.argv[outIdx + 1] : path.join(ROOT, 'docs', 'gpc-check.md');
fs.writeFileSync(outPath, L.join('\n'), 'utf8');

console.log('可切分词条 ' + (covered + missing) + '，词典覆盖 ' + covered + '，无异常 ' + clean + '，存疑 ' + bad.length + '，未收录 ' + missing);
['元音块没读到音', '一块吃掉两个元音', '辅音块吃到元音', '对齐失败'].forEach((t) => {
  console.log('  ' + t + '：' + pick(t).length);
});
console.log('认读体块数少于音核数：' + wholeRows.length + ' / ' + wholeChecked);
console.log('报告：' + outPath);
process.exit(0);
