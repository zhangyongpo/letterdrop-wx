// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/sight.js
// 「认读体」模块：整体认读的 95 个词按认读体切开，和字母音 / 音图音并列的一层。
//   unitsOf('chocolate') → [{t:'cho',ipa:'tʃɒ'},{t:'co',ipa:'kə'},{t:'late',ipa:'lət'}]
//   plan('two')          → [{t:'t',...},{t:'wo',...}]  分块读时逐块高亮
// 认读体不按通用音念（two 的 wo 读 /uː/），所以 src 留给音频层；没音频时为 null，
// 调用方据此静音，绝不按字母硬拼，避免教错。不碰平台 API，可在 Node 下自检。

const { SPLIT, SILENT: SIGHT_SILENT } = require('../data/sight_units');
const { BLOCKS, SILENT, RULES } = require('../data/block_units');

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

// 这个词能不能在整体认读里练：有两块以上就能练。
// 不要求「必须有多字母块」——sun = s|u|n、ten = t|e|n 这类全单字母块的入门词也要能练。
function hasChunks(word) {
  const c = chunksOf(word);
  return !!c && c.length >= 2;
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

// 全库词池：人工认读体词 + 音图/读音块可切词（data/block_units.js，含全单字母块的入门词）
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

// ---------- 干扰块：高度相似，但拼不出答案 ----------
// 判据：干扰块不能是本词的任何连续子串。
//   拼出来的串是按位对齐的定长串，某一块若在任何位置都至少有一位字母对不上，
//   整体就不可能等于本词，所以「非子串」是「用它能拼出答案」的充分且必要条件。
// 相似度靠三条「最小改动」路线保证（改得越少越像）：
//   1) 单字母混淆替换：b/d、p/q、m/n、a/e、i/l…
//   2) 整块混淆替换：sh/ch/th、oo/oa/oe、ee/ea、ou/ow、ck/k…
//   3) 相邻换位、双写与单写互转（ll→l、oo→o、l→ll）
// 单字母块只走路线 1；路线 2 只对整块生效。
const CONF_LETTER = {
  a: ['e', 'o'], b: ['d', 'p', 'h'], c: ['e', 'o', 's', 'k'], d: ['b', 'p', 'q'],
  e: ['c', 'a', 'o'], f: ['t', 'r'], g: ['q', 'j'], h: ['b', 'n', 'k'],
  i: ['l', 'j', 'y'], j: ['i', 'g', 'y'], k: ['c', 'h', 'x'], l: ['i', 't', 'r'],
  m: ['n', 'w', 'h'], n: ['m', 'h', 'r', 'u'], o: ['a', 'e', 'c', 'u'],
  p: ['q', 'b', 'd', 'r'], q: ['p', 'g', 'd'], r: ['n', 'f', 'l', 't'],
  s: ['c', 'z', 'g'], t: ['f', 'l', 'r', 'i'], u: ['v', 'n', 'o', 'y'],
  v: ['u', 'w', 'y'], w: ['v', 'm', 'u'], x: ['k', 's', 'z'], y: ['i', 'j', 'v', 'u'],
  z: ['s', 'x']
};
const CONF_BLOCK = {
  sh: ['ch', 'th'], ch: ['sh', 'th'], th: ['sh', 'ch'], ck: ['k'], k: ['ck'],
  oo: ['oa', 'oe'], oa: ['oo', 'oe'], oe: ['oo', 'oa'], ee: ['ea'], ea: ['ee'],
  ai: ['ay'], ay: ['ai'], ou: ['ow'], ow: ['ou'], au: ['aw'], aw: ['au'],
  ei: ['ie'], ie: ['ei'], ng: ['nk'], nk: ['ng'], ir: ['ur'], ur: ['ir'],
  oi: ['oy'], oy: ['oi']
};

// u 是不是 s 的连续子串
function isSubstrOf(s, u) {
  const str = String(s || '').toLowerCase();
  const sub = String(u || '').toLowerCase();
  if (!sub || sub.length > str.length) return false;
  for (let i = 0; i + sub.length <= str.length; i++) {
    if (str.substr(i, sub.length) === sub) return true;
  }
  return false;
}

// 单个真块 → 候选干扰块（带相似度分），已去重
//   cap：这个块允许的最大长度（默认 4；长块的形近错块可以跟着长）
//   分越高越像：单字母替换 > 整块混淆替换 > 相邻换位 > 双写互转；
//   同一个块里改得越少越像，块越长（保留的上下文越多）越难分辨。
function distortOf(block, cap) {
  const b = String(block || '').toLowerCase();
  if (!b) return [];
  const limit = Math.max(4, cap || 4, b.length);
  const ctx = 3 * Math.min(3, b.length - 1);   // 长块加分：room→noom 比 c→k 更像块
  const out = [];
  const push = (u, score) => {
    if (!u || u === b || u.length > limit) return;
    if (out.some((x) => x.u === u)) return;
    out.push({ u: u, score: score + ctx });
  };
  // 1) 单字母混淆替换（最像：同长，只差一个字母）
  for (let i = 0; i < b.length; i++) {
    (CONF_LETTER[b[i]] || []).forEach((ch) => {
      push(b.slice(0, i) + ch + b.slice(i + 1), 6);
    });
  }
  // 2) 整块混淆替换（sh/ch/th、oo/oa…）
  if (b.length > 1) {
    (CONF_BLOCK[b] || []).forEach((u) => push(u, 5));
  }
  // 3) 相邻换位 / 双写互转（视觉极近，读音也容易混）
  for (let i = 0; i + 1 < b.length; i++) {
    if (b[i] === b[i + 1]) continue;
    push(b.slice(0, i) + b[i + 1] + b[i] + b.slice(i + 2), 4);
  }
  for (let i = 0; i < b.length; i++) {
    push(b.slice(0, i) + b[i] + b.slice(i), 3);                 // 单写 → 双写
    if (i + 1 < b.length && b[i] === b[i + 1]) {
      push(b.slice(0, i) + b.slice(i + 1), 3);                  // 双写 → 单写
    }
  }
  out.sort((x, y) => y.score - x.score);
  return out;
}

// 本词的干扰块：逐个真块造「看着像的错块」，再过滤掉能拼出答案的
//   excludeSet：本词真块（撞上的不要）
//   返回顺序按「轮转」给出：先每个真块各出一个最像的对手，再各出第二个……
//   这样孩子手上的每一块都有一个长得很像的假块，难度才上得去。
function distractBlocksOf(word, excludeSet) {
  const k = String(word || '').toLowerCase();
  const skip = excludeSet instanceof Set ? excludeSet : new Set(excludeSet || []);
  const blocks = Array.from(skip);
  const cap = blocks.reduce((n, b) => Math.max(n, String(b).length), 4);
  const seen = new Set(skip);
  const lists = blocks.map((b) => distortOf(b, cap).filter((x) => !seen.has(x.u) && !isSubstrOf(k, x.u)));
  const out = [];
  const maxLen = lists.reduce((n, l) => Math.max(n, l.length), 0);
  for (let round = 0; round < maxLen; round++) {
    for (let i = 0; i < lists.length; i++) {
      const x = lists[i][round];
      if (!x || seen.has(x.u)) continue;
      seen.add(x.u);
      out.push({ u: x.u, ipa: '', score: x.score });
    }
  }
  return out;
}


// 哑块（不发声的块）下标集合：should 的 l、guide 的 u、straight 的 gh…
// 这类块单独隔离显示，点它不读音，只是把字母填进去。
function silentSetOf(word) {
  const k = String(word || '').toLowerCase();
  const out = new Set();
  // 两张表各管一半：人工认读体词在 sight_units，音图可切词在 block_units
  const a = SIGHT_SILENT[k];
  if (Array.isArray(a)) a.forEach((i) => out.add(i));
  const b = SILENT[k];
  if (Array.isArray(b)) b.forEach((i) => out.add(i));
  return out;
}

// 这个词有没有哑块（渲染时据此决定要不要画哑块样式）
function hasSilent(word) {
  return silentSetOf(word).size > 0;
}

module.exports = {
  WORDS, has, unitsOf, unitStartSet, plan, index,
  BLOCK_WORDS, chunksOf, hasChunks, poolOf, allWords, blockPool,
  isSubstrOf, distortOf, distractBlocksOf,
  silentSetOf, hasSilent
};


