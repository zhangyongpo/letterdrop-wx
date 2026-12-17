// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/phoneme.js
// 「分块读」的纯逻辑：把词拆成读音块，判断哪些块现在就能出声。
//   单字母  → 复用已有 26 条字母音（assets/audio/A.mp3…）
//   双写    → 复用同一个字母音（ll 就用 L.mp3）
//   多字母  → assets/audio/phonemes/<块>.mp3，缺的块会被跳过并如实提示
//   例外块  → 不出声。这类块的读音是「这个词自己的」，按通用音念会教错
//             （school 的 ch 读 /k/，按 tʃ 念就是在教错的）。
// 不碰平台 API，可在 Node 下自检（tools/check_phoneme.js）。

const grapheme = require('./grapheme');
const { READY } = require('../data/phoneme_audio');

const READY_SET = new Set((READY || []).map((k) => String(k).toLowerCase()));

function letterSrc(c) {
  return '/assets/audio/' + String(c).toUpperCase() + '.mp3';
}

function phonemeSrc(c) {
  return '/assets/audio/phonemes/' + String(c).toLowerCase() + '.mp3';
}

function isDouble(c) {
  // 只认辅音双写（ll / ss / tt …）——它们读一个辅音音，复用该字母的字母音。
  // 元音双写（ee / oo）不能这么算：ee 读 /iː/ 恰好同字母名，但 oo 读 /uː/、/ʊ/，
  // 用字母 O 的音去念 oo 会教错，所以元音双写走自己的音图音。
  return c.length === 2 && c[0] === c[1] && !/[aeiou]/.test(c[0]);
}

// 「辅音 + 不发音的 e」的词尾块：cake 的 ke、safe 的 fe、coffee 的 ffe。
// 这一块里只有前面的辅音出声，直接复用那个字母（或双写）的字母音。
// 例外（这四个不能复用，c/g/s 在 e 前会变音、-le 是成音节 /əl/）：ce ge se le。
const SOFT_CE_GE = new Set(['ce', 'ge', 'se', 'le']);
function isSilentE(c) {
  if (SOFT_CE_GE.has(c)) return false;
  return c.length >= 2 && c[c.length - 1] === 'e' && /^[^aeiouy]+e$/.test(c);
}

// 词 → [{ c, exc }]。切分表里没有的词按字母切开，与渲染一致。
function blocksOf(word) {
  const chunks = grapheme.wordChunksOf(word);
  if (chunks && chunks.length) {
    return chunks.map((ch) => ({ c: String(ch.t).toLowerCase(), exc: !!ch.exc }));
  }
  return String(word || '').toLowerCase().replace(/[^a-z]/g, '').split('').map((c) => ({ c: c, exc: false }));
}

// 词 → 读音块（小写，含例外块），给渲染/统计用
function chunksOf(word) {
  return blocksOf(word).map((b) => b.c);
}

// 这一块现在能不能出声（例外块也算「有音」，只是不按通用音念）
function has(chunk) {
  const c = String(chunk || '').toLowerCase();
  if (!c) return false;
  if (c.length === 1) return true;          // 字母音已有
  if (isDouble(c)) return true;             // 辅音双写复用字母音
  if (isSilentE(c)) return true;            // 辅音 + 哑 e，复用辅音音
  return READY_SET.has(c);
}

// 该词还缺哪些块的音（按出现顺序，去重）；例外块不算缺音，它本来就不念
function missing(word) {
  const out = [];
  blocksOf(word).forEach((b) => {
    if (b.exc) return;
    if (!has(b.c) && out.indexOf(b.c) < 0) out.push(b.c);
  });
  return out;
}

// 播放计划：[{ c, kind: 'letter'|'double'|'phoneme'|'exc', src }]
//   exc 的 src 为 null —— 调用方据此跳过，不发音
function plan(word) {
  return blocksOf(word).map((b) => {
    const c = b.c;
    if (b.exc) return { c: c, kind: 'exc', src: null };
    if (c.length === 1) return { c: c, kind: 'letter', src: letterSrc(c) };
    if (isDouble(c)) return { c: c, kind: 'double', src: letterSrc(c[0]) };
    if (isSilentE(c)) return { c: c, kind: 'double', src: letterSrc(c[0]) };
    return { c: c, kind: 'phoneme', src: phonemeSrc(c) };
  });
}

// 全词都能出声？能才走「块 → 块 → 整词」的连读
function canChain(word) {
  return missing(word).length === 0;
}

module.exports = { blocksOf, chunksOf, has, missing, plan, canChain, READY };
