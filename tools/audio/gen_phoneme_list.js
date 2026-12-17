// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/audio/gen_phoneme_list.js
// 从 split-table.json 汇总「拼读要用到的所有读音块」，生成：
//   data/phoneme_list.js        需要录音的多字母音图清单（单字母已有字母音，不重复列）
//   data/phoneme_audio.js       已就位的音图音（扫 assets/audio/phonemes/*.mp3）
//   docs/phoneme-record-list.md 给录音用的人读清单（块 / 例词 / 建议念法）
//
// 用法：node tools/grapheme/split.js && node tools/audio/gen_phoneme_list.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/split-table.json'), 'utf8'));
const PH_DIR = path.join(ROOT, 'assets/audio/phonemes');

// 建议念法：念「块 + 一个短元音」再截，只留块本身的音。单字母不在此表（已有 26 条字母音）。
const HINT = {
  er: 'ɜːr（bird 里的 ir 同音）', ir: 'ɜːr', ur: 'ɜːr', ar: 'ɑːr', or: 'ɔːr',
  ee: 'iː', ea: 'iː', oo: 'uː', ai: 'eɪ', ay: 'eɪ', oa: 'əʊ', ow: 'aʊ', ou: 'aʊ',
  oi: 'ɔɪ', oy: 'ɔɪ', au: 'ɔː', aw: 'ɔː', ew: 'juː', ie: 'aɪ', ue: 'juː', ui: 'uː',
  oe: 'əʊ', ey: 'eɪ', ei: 'eɪ', igh: 'aɪ', ear: 'ɪə', eer: 'ɪə', air: 'eə', oor: 'ɔːr',
  our: 'aʊə', ure: 'jʊə', ough: 'ɔː', augh: 'ɔː', eigh: 'eɪ', tion: 'ʃn', sion: 'ʒn',
  sh: 'ʃ', ch: 'tʃ', th: 'θ', ph: 'f', wh: 'w', ck: 'k', ng: 'ŋ', qu: 'kw',
  kn: 'n', wr: 'r', mb: 'm', gh: 'f', gn: 'n', rh: 'r', tch: 'tʃ', dge: 'dʒ',
  ing: 'ɪŋ', ed: 'd', tion2: 'ʃn', ful: 'fʊl', ly: 'li', ment: 'mənt', ness: 'nəs', less: 'ləs'
};

// 1) 统计所有多字母块（含带例外块里的多字母块，例如 school 的 ch）
//    两个来源：普通拼写的 split-table，和「整体认读」用的音素切分 align-table。
//    以下两类不用另录，播放时复用字母音（utils/phoneme.js 的 isDouble / isSilentE）：
//      · 辅音双写 ll/ss/tt…（读一个辅音音）
//      · 辅音 + 哑 e：cake 的 ke、safe 的 fe、coffee 的 ffe
const count = new Map();
const examples = new Map();
const isConsDouble = (k) => k.length === 2 && k[0] === k[1] && !/[aeiou]/.test(k[0]);
const SOFT_CE_GE = new Set(['ce', 'ge', 'se', 'le']);
const isSilentE = (k) => !SOFT_CE_GE.has(k) && k.length >= 2 && k.endsWith('e') && /^[^aeiouy]+e$/.test(k);
const collect = (word, chunks) => {
  (chunks || []).forEach((c) => {
    const k = String(c).toLowerCase();
    if (k.length < 2 || !/^[a-z]+$/.test(k)) return;
    if (isConsDouble(k) || isSilentE(k)) return;
    count.set(k, (count.get(k) || 0) + 1);
    if (!examples.has(k)) examples.set(k, word);
  });
};
rows.forEach((r) => {
  if (r.mode !== 'grapheme' && r.mode !== 'grapheme-exc') return;
  collect(r.en, r.chunks);
});
try {
  const align = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/align-table.json'), 'utf8'));
  Object.keys(align).forEach((w) => {
    const a = align[w];
    if (a && a.ok) collect(w, a.chunks);
  });
} catch (e) { /* 还没生成对齐表就只统计普通拼写 */ }

const needed = Array.from(count.keys()).sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b));

// 2) 磁盘上已经存在的音图音
let ready = [];
try {
  ready = fs.readdirSync(PH_DIR)
    .filter((f) => /\.mp3$/i.test(f))
    .map((f) => f.replace(/\.mp3$/i, '').toLowerCase())
    .filter((k) => needed.indexOf(k) >= 0)
    .sort();
} catch (e) {
  ready = [];
}

// 3) 写 data/phoneme_list.js
const listOut = [
  '// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0',
  '// data/phoneme_list.js',
  '// ⚠️ 自动生成，请勿手改：node tools/audio/gen_phoneme_list.js',
  '//',
  '// 拼读需要的多字母音图（' + needed.length + ' 条）。单字母不列在这里：',
  '// 26 条字母音已在 assets/audio/A.mp3 … Z.mp3，可直接复用。',
  '// 每条音放在 assets/audio/phonemes/<块>.mp3，0.3–0.5s，开头别留静音。',
  '',
  'module.exports = {',
  '  NEEDED: [' + needed.map((k) => JSON.stringify(k)).join(', ') + ']',
  '};',
  ''
].join('\n');
fs.writeFileSync(path.join(ROOT, 'data/phoneme_list.js'), listOut, 'utf8');

// 4) 写 data/phoneme_audio.js（已就位）
const readyOut = [
  '// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0',
  '// data/phoneme_audio.js',
  '// ⚠️ 自动生成，请勿手改：node tools/audio/gen_phoneme_list.js',
  '//',
  '// 已就位的音图音（当前 ' + ready.length + ' / ' + needed.length + ' 条）。',
  '// 缺的块在拼读时会跳过该块（并提示缺哪条），不会假装播过。',
  '',
  'module.exports = {',
  '  READY: [' + ready.map((k) => JSON.stringify(k)).join(', ') + ']',
  '};',
  ''
].join('\n');
fs.writeFileSync(path.join(ROOT, 'data/phoneme_audio.js'), readyOut, 'utf8');

// 5) 写录音清单
const md = [];
md.push('# 音图音录音清单（' + needed.length + ' 条）');
md.push('');
md.push('> 生成方式：`node tools/grapheme/split.js && node tools/audio/gen_phoneme_list.js`  ');
md.push('> 进度：已就位 **' + ready.length + ' / ' + needed.length + '**。');
md.push('');
md.push('当前 56 条**已用开源 TTS 合成**（`python tools/audio/gen_phoneme_audio.py`，Piper + en_US-amy-medium，按 IPA 合成而非念字母），');
md.push('规格为 44100Hz / 单声道 / MPEG-1 Layer3 / 64kbps，时长 0.27–0.47 秒，开头无静音。');
md.push('要换成真人录音：直接把同名 mp3 覆盖到 `assets/audio/phonemes/`，再重跑本脚本即可，代码不用动。');
md.push('试听全部 56 条：`node tools/gen_preview_phoneme.js` → `docs/preview-phoneme.html`。');
md.push('');
md.push('| 块 | 出现词数 | 例词 | 建议念法 |');
md.push('| --- | --- | --- | --- |');
needed.forEach((k) => {
  md.push('| `' + k + '` | ' + count.get(k) + ' | ' + (examples.get(k) || '') + ' | ' + (HINT[k] || '—') + ' |');
});
md.push('');
md.push('## 单字母音（已有，无需重录）');
md.push('');
md.push('`assets/audio/A.mp3` … `Z.mp3` 共 26 条已在包内，拼读时直接按字母音播。');
md.push('');
fs.writeFileSync(path.join(ROOT, 'docs/phoneme-record-list.md'), md.join('\n'), 'utf8');

console.log('音图音：需要 ' + needed.length + ' 条，已就位 ' + ready.length + ' 条');
console.log('已写入 data/phoneme_list.js、data/phoneme_audio.js、docs/phoneme-record-list.md');
