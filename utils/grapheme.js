// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/grapheme.js
// 音图切分的纯逻辑：把词拆成「读音块」供绘制使用（b·ir·d）。
// 无平台 API，可在 Node 下自检（tools/grapheme/check_glyphs.js）。
//
// 数据：data/grapheme_split.js（自动生成，只含切分与逐字母不同的词）。
// 铁律：块拼起来必须与原词完全一致；数据对不上宁可退回逐字母，也不能少画字母。

const SPLIT = require('../data/grapheme_split');

// 返回块数组 [{ t: 文本, exc: 是否例外块 }]，没有登记（或含非字母字符）时返回 null。
// 数据里块前的 ^ 表示这一块不守基本规则（school 的 ch 读 /k/）。
function wordChunksOf(word) {
  const w = String(word || '').toLowerCase();
  if (!/^[a-z]+$/.test(w)) return null;
  const s = SPLIT[w];
  if (!s) return null;
  const chunks = s.split('|').map((c) => (c.charAt(0) === '^'
    ? { t: c.slice(1), exc: true }
    : { t: c, exc: false }));
  return chunks.map((c) => c.t).join('') === w ? chunks : null;
}

// 每个块的「是否要在它前面留白/打点」。
// 只在边界两侧至少有一边是多字母音图时才标记：全是单字母的相邻块不需要分隔，
// 否则 grandmother 会被打成 g·r·a·n·d·m·o·th·er 八个点，全是噪音。
function boundaryFlags(chunks) {
  return chunks.map((c, ci) => ci > 0 && (c.t.length > 1 || chunks[ci - 1].t.length > 1));
}

// 绘制单元：每项一个字符；chunkStart 表示这里是需要留白的块边界。
// 字符一律取原词（保留大小写，Monday 不能画成 monday），块长只用来决定边界。
// 切分结果只跟单词本身有关，而单词列表每帧都要按行取一次，缓存后滚动才不抖
const glyphUnitCache = new Map();
function glyphUnits(word) {
  const w = String(word || '');
  const hit = glyphUnitCache.get(w);
  if (hit) return hit;
  const units = glyphUnitsRaw(w);
  if (glyphUnitCache.size > 1500) glyphUnitCache.clear();
  glyphUnitCache.set(w, units);
  return units;
}

function glyphUnitsRaw(w) {
  const chunks = wordChunksOf(w);
  const units = [];
  if (!chunks) {
    for (let i = 0; i < w.length; i++) units.push({ ch: w[i], chunkStart: false, exc: false });
    return units;
  }
  const flags = boundaryFlags(chunks);
  let pos = 0;
  chunks.forEach((c, ci) => {
    for (let i = 0; i < c.t.length; i++) {
      units.push({ ch: w[pos], chunkStart: i === 0 && flags[ci], exc: c.exc });
      pos += 1;
    }
  });
  return units;
}

// 块起始字符的下标集合（拼写页按「已输入的前缀」定位块边界）
function chunkStartSet(word) {
  const w = String(word || '').toLowerCase();
  const chunks = wordChunksOf(w);
  const set = new Set();
  if (!chunks) return set;
  const flags = boundaryFlags(chunks);
  let idx = 0;
  for (let ci = 0; ci < chunks.length; ci++) {
    if (flags[ci]) set.add(idx);
    idx += chunks[ci].t.length;
  }
  return set;
}

// 带块间距的整词宽度：measure(ch) 由调用方注入（游戏里是带缓存的测宽）
function chunkedWidth(units, gap, measure) {
  let w = 0, gaps = 0;
  for (let i = 0; i < units.length; i++) {
    w += measure(units[i].ch);
    if (units[i].chunkStart) gaps += 1;
  }
  return w + gaps * gap;
}

// 这块是否属于「例外块」（绘制时换色提示）
function isExcAt(word, index) {
  const w = String(word || '');
  const chunks = wordChunksOf(w);
  if (!chunks) return false;
  let pos = 0;
  for (let ci = 0; ci < chunks.length; ci++) {
    const len = chunks[ci].t.length;
    if (index >= pos && index < pos + len) return chunks[ci].exc;
    pos += len;
  }
  return false;
}

module.exports = { wordChunksOf, glyphUnits, chunkStartSet, chunkedWidth, isExcAt };
