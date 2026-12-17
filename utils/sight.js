// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/sight.js
// 「认读体」模块：整体认读的 95 个词按认读体切开，和字母音 / 音图音并列的一层。
//   unitsOf('chocolate') → [{t:'cho',ipa:'tʃɒ'},{t:'co',ipa:'kə'},{t:'late',ipa:'lət'}]
//   plan('two')          → [{t:'t',...},{t:'wo',...}]  分块读时逐块高亮
// 认读体不按通用音念（two 的 wo 读 /uː/），所以 src 留给音频层；没音频时为 null，
// 调用方据此静音，绝不按字母硬拼，避免教错。不碰平台 API，可在 Node 下自检。

const { SPLIT } = require('../data/sight_units');
const { BLOCKS, SILENT } = require('../data/block_units');

const WORDS = Object.keys(SPLIT);
const WORD_SET = new Set(WORDS);
const BLOCK_WORDS = Object.keys(BLOCKS);

function has(word) {
  return WORD_SET.has(String(word || '').toLowerCase());
}

// 词 → [{ t, ipa }]；不是认读词时返回 null（调用方走原来的音图切分）
function unitsOf(word) {
  const w = String(word || '').toLowerCase();
  const u = SPLIT[w];
  if (!u) return null;
  return u.map((p) => ({ t: p[0], ipa: p[1] || '' }));
}

// 块边界下标（渲染用：第 i 个字母之前要不要留块间距）
function unitStartSet(word) {
  const u = unitsOf(word);
  if (!u) return null;
  const out = new Set();
  let i = 0;
  u.forEach((x, k) => {
    if (k > 0) out.add(i);
    i += x.t.length;
  });
  return out;
}

// 播放计划；src 为 null 表示这条认读体还没有自己的音
function plan(word) {
  const u = unitsOf(word);
  if (!u) return null;
  return u.map((x) => ({ c: x.t, ipa: x.ipa, kind: 'sight', src: null }));
}

// 去重后的认读体清单：同一条认读体在不同词里读音相同才算同一条
function index() {
  const map = new Map();
  WORDS.forEach((w) => {
    SPLIT[w].forEach((p) => {
      const key = p[0] + '|' + (p[1] || '');
      if (!map.has(key)) map.set(key, { u: p[0], ipa: p[1] || '', words: [] });
      map.get(key).words.push(w);
    });
  });
  return Array.from(map.values());
}

// ---------- 统一分块（整体认读模式的词池底盘）----------
// 两层数据合并成一个入口：
//   1) 95 条「规则失效」词 → 人工认读体（块内不再拆：mother = mo/th/er）
//   2) 528 条「音图规则可切」词 → 音图块（school = s/ch/oo/l）
// 认读模式的词池 = 两者并集，所以任何本单元的常见词都能一块一块拼，
// 不再只有 95 条整词可练。

// 词 → 读音块数组（string[]）；无块可用时返回 null
function chunksOf(word) {
  const u = unitsOf(word);
  if (u) return u.map((x) => x.t);
  const b = BLOCKS[String(word || '').toLowerCase()];
  return b ? b.slice() : null;
}

// 这个词能不能在整体认读里练（有两块以上，且至少有个多字母块）
function hasChunks(word) {
  const c = chunksOf(word);
  return !!c && c.length >= 2 && c.some((x) => x.length >= 2);
}

// 词池过滤：给一批英文词，返回其中能在认读里练的（去重、小写、保序）
function poolOf(words) {
  const seen = new Set();
  const out = [];
  (words || []).forEach((w) => {
    const k = String(w.en || w || '').toLowerCase();
    if (!k || seen.has(k) || !/^[a-z]+$/.test(k)) return;
    if (!hasChunks(k)) return;
    seen.add(k);
    out.push(k);
  });
  return out;
}

// 全库词池：95 条认读体词 + 528 条音图可切词
function allWords() {
  const seen = new Set();
  const out = [];
  WORDS.concat(BLOCK_WORDS).forEach((w) => {
    const k = String(w).toLowerCase();
    if (seen.has(k) || !hasChunks(k)) return;
    seen.add(k);
    out.push(k);
  });
  return out;
}

// 干扰块池：认读体（带 IPA）+ 音图块，去重后只留长度 ≤3 的
function blockPool() {
  const map = new Map();
  index().forEach((x) => { if (x.u) map.set(x.u, x.ipa || ''); });
  BLOCK_WORDS.forEach((w) => {
    BLOCKS[w].forEach((c) => { if (c && !map.has(c)) map.set(c, ''); });
  });
  return Array.from(map.entries())
    .filter(([u]) => u.length <= 3)
    .map(([u, ipa]) => ({ u, ipa }));
}

// 哑块（不发声的块）下标集合：should 的 l、guide 的 u、straight 的 gh…
// 这类块单独隔离显示，点它不读音，只是把字母填进去。
function silentSetOf(word) {
  const k = String(word || '').toLowerCase();
  const s = SILENT[k];
  return new Set(Array.isArray(s) ? s : []);
}

// 这个词有没有哑块（渲染时据此决定要不要画哑块样式）
function hasSilent(word) {
  return silentSetOf(word).size > 0;
}

module.exports = {
  WORDS, has, unitsOf, unitStartSet, plan, index,
  BLOCK_WORDS, chunksOf, hasChunks, poolOf, allWords, blockPool,
  silentSetOf, hasSilent
};
