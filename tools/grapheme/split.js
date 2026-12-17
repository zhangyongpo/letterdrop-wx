// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/split.js
// 音图（grapheme）切分表生成器 —— 离线教学分析工具，不参与小游戏运行，也不进包
// （tools 已在 project.config.json 的 packOptions.ignore 里）。
//
// 目的：把 data/book_index.js 的词条按「读音块」切开，回答两个问题
//   1) 哪些词能靠音图规则拼出来（b·ir·d）
//   2) 哪些词规则失效，只能整体认读（one / friend / favourite）
//
// 输出：
//   tools/grapheme/split-table.json   逐词切分结果 + 规则标签
//   docs/grapheme-report.md           人读的报告
//
// 用法：node tools/grapheme/split.js             # 生成摘要
//       node tools/grapheme/split.js --list-whole
//       node tools/grapheme/split.js --dump      # 导出 tmp 全量对照表

const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '../..');
const { BOOKS } = require(path.join(ROOT, 'data/book_index'));

// ---------------------------------------------------------------- 音图表
// 优先级由数组顺序决定（同样长度下先出现的先匹配）
const G = {
  // 4 字母
  long4: ['ough', 'augh', 'eigh', 'tion', 'sion', 'ight'],
  // 3 字母
  long3: ['igh', 'tch', 'dge', 'air', 'ear', 'eer', 'oor', 'our', 'ure'],
  // 双写辅音：必须早于元音组合与 r 控制（否则 hurry 会被切成 h·ur·r·y）
  dbl: ['ll', 'ss', 'ff', 'zz', 'tt', 'pp', 'mm', 'nn', 'dd', 'bb', 'gg', 'rr', 'cc'],
  // 辅音连缀
  cons: ['sh', 'ch', 'th', 'ph', 'wh', 'ck', 'ng', 'qu', 'kn', 'wr', 'mb', 'rh', 'gh', 'gn'],
  // 元音组合
  vowel: ['ee', 'ea', 'oo', 'ai', 'ay', 'oa', 'ow', 'ou', 'oi', 'oy', 'au', 'aw',
    'ew', 'ie', 'ue', 'ui', 'oe', 'ey', 'ei'],
  // r 控制元音
  rctl: ['ar', 'er', 'ir', 'ur', 'or']
};
const SINGLE = 'abcdefghijklmnopqrstuvwxyz'.split('');
const VOWEL_LETTER = new Set(['a', 'e', 'i', 'o', 'u']);
const AMBIGUOUS_TEAM = { ea: 'ea 可读 /iː/ 或 /e/', oo: 'oo 可读 /uː/ 或 /ʊ/',
  ou: 'ou 可读 /aʊ/ 或 /ʌ/', ow: 'ow 可读 /aʊ/ 或 /əʊ/', ie: 'ie 可读 /iː/ 或 /aɪ/',
  ey: 'ey 可读 /eɪ/ 或 /i/', ear: 'ear 可读 /ɪə/ 或 /ɜː/', our: 'our 可读 /ɔː/ 或 /ə/',
  ei: 'ei 可读 /eɪ/ 或 /aɪ/' };

// ---------------------------------------------------------------- 整体认读词表
// key 必须小写。只收「音图规则失效」的词，不收规则词。
const WHOLE = {
  // ---- 视觉词：不靠拼，直接认
  the: '视觉词', a: '视觉词', an: '视觉词', is: '视觉词', are: '视觉词', am: '视觉词',
  of: '视觉词', to: '视觉词', do: '视觉词', does: '视觉词', did: '视觉词',
  was: '视觉词', were: '视觉词', has: '视觉词', have: '视觉词', had: '视觉词',
  he: '视觉词', she: '视觉词', we: '视觉词', me: '视觉词', be: '视觉词',
  my: '视觉词', by: '视觉词', so: '视觉词', no: '视觉词', go: '视觉词', hi: '视觉词',
  you: '视觉词', your: '视觉词', yours: '视觉词', they: '视觉词', their: '视觉词',
  them: '视觉词', this: '视觉词', that: '视觉词', these: '视觉词', those: '视觉词',
  there: '视觉词（ere 不规则）', here: '例外：ere 读 /ɪə/',
  who: '视觉词', whose: '视觉词', whom: '视觉词', why: '视觉词', how: '视觉词',
  when: '视觉词', what: '视觉词（a 读 /ɒ/）', where: '视觉词',
  // ---- 规则失效的实词
  one: '例外：o 读 /wʌ/，拼写不透明', once: '例外：o 读 /wʌ/',
  two: '例外：w 不发音', eye: '例外：整体认',
  come: '例外：o 读 /ʌ/ + 哑 e', some: '例外：o 读 /ʌ/ + 哑 e',
  done: '例外：o 读 /ʌ/', none: '例外：o 读 /ʌ/',
  love: '例外：o 读 /ʌ/', above: '例外：o 读 /ʌ/', glove: '例外：o 读 /ʌ/',
  mother: '例外：o 读 /ʌ/', brother: '例外：o 读 /ʌ/', other: '例外：o 读 /ʌ/',
  another: '例外：o 读 /ʌ/', money: '例外：o 读 /ʌ/', monkey: '例外：o 读 /ʌ/',
  son: '例外：o 读 /ʌ/', month: '例外：o 读 /ʌ/', front: '例外：o 读 /ʌ/',
  colour: '例外：ou 读 /ʌ/', colorful: '例外：ou 读 /ʌ/', colourful: '例外：ou 读 /ʌ/',
  young: '例外：ou 读 /ʌ/', country: '例外：ou 读 /ʌ/', cousin: '例外：ou 读 /ʌ/',
  double: '例外：ou 读 /ʌ/', trouble: '例外：ou 读 /ʌ/', touch: '例外：ou 读 /ʌ/',
  enough: '例外：ou 读 /ʌ/ + gh 读 /f/', rough: '例外：ou 读 /ʌ/ + gh 读 /f/',
  friend: '例外：ie 读 /e/', friends: '例外：ie 读 /e/',
  people: '例外：eo 读 /iː/', beautiful: '例外：eau 读 /juː/',
  busy: '例外：u 读 /ɪ/', women: '例外：o 读 /ɪ/',
  answer: '例外：w 不发音', listen: '例外：t 不发音', often: '例外：t 可哑',
  half: '例外：l 不发音', talk: '例外：al 读 /ɔː/', walk: '例外：al 读 /ɔː/',
  water: '例外：a 读 /ɔː/', want: '例外：a 读 /ɒ/', wash: '例外：a 读 /ɒ/',
  watch: '例外：a 读 /ɒ/', washroom: '例外：a 读 /ɒ/',
  favourite: '例外：our 弱读 /ə/ + 哑 e', favorite: '例外：our 弱读 /ə/',
  orange: '例外：o 读 /ɒ/ + ge 读 /dʒ/',
  please: '半规则：ea /iː/ + 哑 e', pleased: '半规则',
  bread: '例外：ea 读 /e/', head: '例外：ea 读 /e/', ready: '例外：ea 读 /e/',
  weather: '例外：ea 读 /e/', health: '例外：ea 读 /e/', healthy: '例外：ea 读 /e/',
  unhealthy: '例外：ea 读 /e/', heavy: '例外：ea 读 /e/',
  breakfast: '例外：ea 读 /e/', sweater: '例外：ea 读 /e/',
  already: '例外：ea 读 /e/', instead: '例外：ea 读 /e/',
  dead: '例外：ea 读 /e/', deaf: '例外：ea 读 /e/', breath: '例外：ea 读 /e/',
  great: '例外：ea 读 /eɪ/', break: '例外：ea 读 /eɪ/',
  book: '例外：oo 读 /ʊ/', books: '例外：oo 读 /ʊ/', look: '例外：oo 读 /ʊ/',
  good: '例外：oo 读 /ʊ/', foot: '例外：oo 读 /ʊ/', cook: '例外：oo 读 /ʊ/',
  wood: '例外：oo 读 /ʊ/', wool: '例外：oo 读 /ʊ/', stood: '例外：oo 读 /ʊ/',
  goodbye: '例外：oo 读 /ʊ/ + 哑 e 前的 y 读 /aɪ/',
  notebook: '例外：含 oo /ʊ/', bookshop: '例外：含 oo /ʊ/',
  bookshelf: '例外：含 oo /ʊ/', schoolbag: '例外：ch 读 /k/', school: '例外：ch 读 /k/',
  christmas: '例外：ch 读 /k/ + t 不发音', chinese: '例外：ch + 重音不规则',
  find: '例外：ind 读 /aɪnd/', kind: '例外：ind 读 /aɪnd/',
  behind: '例外：ind 读 /aɪnd/', mind: '例外：ind 读 /aɪnd/',
  wind: '例外：名 /wɪnd/ 动 /waɪnd/', child: '例外：ild 读 /aɪld/',
  children: '例外：ild 读 /aɪld/', wild: '例外：ild 读 /aɪld/',
  old: '半规则：old 读 /əʊld/', cold: '半规则：old 读 /əʊld/',
  gold: '半规则：old 读 /əʊld/', hold: '半规则：old 读 /əʊld/',
  told: '半规则：old 读 /əʊld/', sold: '半规则：old 读 /əʊld/',
  cinema: '例外：c 读 /s/ + 重音', city: '半规则：c 前 i 读 /s/',
  pencil: '半规则：c 前 i 读 /s/', rice: '半规则：ce 读 /s/',
  ice: '半规则：ce 读 /s/', nice: '半规则：ce 读 /s/', mice: '半规则：ce 读 /s/',
  juice: '半规则：ce 读 /s/', science: '例外：sce 读 /saɪəns/',
  scientist: '例外：sce', physical: '例外：y 读 /ɪ/',
  sugar: '例外：s 读 /ʃ/', sure: '例外：s 读 /ʃ/',
  says: '例外：ay 读 /e/', said: '例外：ai 读 /e/', again: '例外：ai 读 /e/',
  any: '例外：a 读 /e/', many: '例外：a 读 /e/', anyone: '例外：a 读 /e/',
  anything: '例外：a 读 /e/', everybody: '半规则：e 弱读',
  every: '半规则：e 弱读', everyone: '半规则：e 弱读',
  everything: '半规则：e 弱读', very: '半规则：y 读 /i/',
  because: '例外：au 读 /ɒ/', hour: '例外：h 不发音',
  island: '例外：s 不发音', stomach: '例外：ch 读 /k/',
  clothes: '例外：th 读 /ð/ + 哑 e',
  guess: '例外：gu 读 /g/ + 哑 ue',
  machine: '例外：ch 读 /ʃ/ + 重音', chocolate: '例外：重音与哑 o',
  restaurant: '例外：au 读 /ɒ/ + 哑 e',
  autumn: '例外：n 不发音', climb: '半规则：mb 中 b 不发音',
  number: '半规则：mb 中 b 不发音',
  woman: '例外：o 读 /ʊ/', women2: '例外：o 读 /ɪ/',
  tiger: '半规则：g 读 /g/', magic: '半规则：g 读 /dʒ/'
};

// 缩写 / 非英文词：不参与拼读教学
const ABBR = new Set(['ok', 'pe', 'tv', 'ms', 'mr', 'mrs', 'kcal', 'yuan', 'cm', 'kg']);

// ---------------------------------------------------------------- 复合词
// 拼合词按「词头 + 词尾」拆，显示时更接近真实音节（basket·ball）
const HEADS = ['room', 'ball', 'board', 'book', 'shop', 'time', 'bag', 'case', 'cake',
  'man', 'men', 'day', 'night', 'work', 'ground', 'house', 'side', 'land', 'storm',
  'shine', 'card', 'berry', 'shelf', 'chair', 'keeper', 'fighter', 'writer', 'boat',
  'sled', 'stick', 'light', 'fall', 'thing', 'body', 'one', 'where', 'more', 'paper',
  'mother', 'father', 'child', 'noon', 'bow', 'ship', 'teller', 'fisher', 'market',
  'fire', 'friend', 'fast', 'cake'];

// ---------------------------------------------------------------- 词尾
// 只在安全情况下剥离：词干必须含元音、长度够、且不在黑名单里
const ED_AS_ROOT = new Set(['hundred', 'dogsled', 'naked', 'wicked', 'sacred', 'indeed',
  'bed', 'red', 'shed', 'sled', 'need', 'feed', 'seed', 'speed', 'weed', 'hundreds']);
const SUFFIXES = [
  { s: 'tion', min: 3 }, { s: 'sion', min: 3 },
  { s: 'ing', min: 3 }, { s: 'ed', min: 3 },
  { s: 'ness', min: 4 }, { s: 'less', min: 4 }, { s: 'ment', min: 4 },
  { s: 'ful', min: 3 }, { s: 'ly', min: 4 }
];
const NO_PLURAL = new Set(['is', 'his', 'this', 'was', 'yes', 'bus', 'gas', 'glass', 'class',
  'dress', 'grass', 'address', 'always', 'news', 'less', 'cross', 'kiss', 'miss', 'pass',
  'chess', 'guess', 'whose', 'these', 'those', 'sometimes', 'us', 'plus', 'circus',
  'christmas', 'physics', 'maths', 'thanks', 'clothes', 'trousers', 'jeans', 'shorts']);

const hasVowel = s => /[aeiouy]/.test(s);

// ---------------------------------------------------------------- 切分核心
function splitChunks(s, depth) {
  depth = depth || 0;
  const out = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let hit = null;

    // 1) 词尾在复合词表里（只在一层做，避免递归过深）
    if (depth === 0 && i >= 3) {
      for (const h of HEADS) {
        if (rest === h) { hit = { g: h, kind: 'head', note: '复合词尾' }; break; }
      }
    }
    // 2) 长音图
    if (!hit) {
      for (const g of G.long4.concat(G.long3)) {
        if (rest.startsWith(g)) { hit = { g, kind: 'long' }; break; }
      }
    }
    // 3) 双写辅音
    if (!hit) {
      for (const g of G.dbl) {
        if (rest.startsWith(g)) { hit = { g, kind: 'dbl', note: '双写=一个音' }; break; }
      }
    }
    // 4) 辅音连缀
    if (!hit) {
      for (const g of G.cons) {
        if (rest.startsWith(g)) { hit = { g, kind: 'cons', note: '一图一音' }; break; }
      }
    }
    // 5) 元音组合
    if (!hit) {
      for (const g of G.vowel) {
        if (rest.startsWith(g)) { hit = { g, kind: 'team' }; break; }
      }
    }
    // 6) r 控制：r 后面跟元音字母或再加一个 r 时，不合并（e·ra·ser / c·a·rr·o·t）
    if (!hit) {
      for (const g of G.rctl) {
        if (!rest.startsWith(g)) continue;
        const after = s[i + 2];
        const after2 = s[i + 3];
        if (after && VOWEL_LETTER.has(after) && after2 && VOWEL_LETTER.has(after2)) break;
        if (after && VOWEL_LETTER.has(after) && i + 2 >= s.length - 0 && false) break;
        if (after && VOWEL_LETTER.has(after)) break;   // e·ra·ser, o·range
        if (after === 'r') break;                       // c·a·rr·o·t
        hit = { g, kind: 'rctl', note: 'r 控制元音' };
        break;
      }
    }
    // 7) 单字母
    if (!hit) {
      const c = s[i];
      hit = { g: c, kind: VOWEL_LETTER.has(c) ? 'v' : (c === 'y' ? 'v' : 'c') };
    }
    out.push(hit);
    i += hit.g.length;
  }
  return out;
}


// ---------------------------------------------------------------- 例外切分
// 整体认读词里有一大类其实是「只有一处不守规则」，其余都能拼（school = s·ch·oo·l，ch 读 /k/）。
// 这类词降级成 grapheme-exc：照样切块，但把不守规则的那块单独标出来，孩子能看见「哪一块特殊」。
// 只认多字母例外（ea/oo/ou/ind/ild/old/ch/ce...）；单字母例外（o 读 /ʌ/、t 不发音）仍走整体认读，
// 因为把一个字母标成「例外」等于在教一条伪规则。

// 从 reason 里抠出例外字母组合：按 + 分段，每段取第一个「X 读 /…/ | 不发音 | 可哑」的 X（至少 2 字母）
function excTokens(reason) {
  const out = [];
  String(reason || '').split('+').forEach((part) => {
    const m = part.match(/([a-z]{2,4})\s*(?:读|不发音|可哑)/);
    if (m && out.indexOf(m[1]) < 0) out.push(m[1]);
  });
  return out;
}

function partialFromWhole(low) {
  const reason = WHOLE[low];
  const toks = excTokens(reason);
  if (!toks.length) return null;
  const base = analyze(low, { skipWhole: true });
  if (!base || base.mode !== 'grapheme' || base.chunks.length < 2) return null;

  // 每个块在词里的字符区间
  const spans = [];
  let pos = 0;
  base.chunks.forEach((c) => { spans.push([pos, pos + c.length]); pos += c.length; });
  if (pos !== low.length) return null;

  // 例外字母落在哪些块上（跨块的部分整块算进去）
  const marked = new Set();
  toks.forEach((t) => {
    const at = low.indexOf(t);
    if (at < 0) return;
    const a = at, b = at + t.length;
    spans.forEach((sp, ci) => { if (sp[1] > a && sp[0] < b) marked.add(ci); });
  });
  if (!marked.size || marked.size > 2) return null;         // 例外最多两处，否则不如整体认读
  // 被吞进例外的块必须「本身没意义」：单字母，或是例外串的一部分（orange 的 ng 不能被吞成 nge）
  const swallowBad = Array.from(marked).some((ci) => {
    const c = base.chunks[ci];
    if (c.length === 1) return false;
    return !toks.some((t) => t.indexOf(c) >= 0 || c.indexOf(t) >= 0);
  });
  if (swallowBad) return null;
  const markedLetters = Array.from(marked).reduce((s, ci) => s + base.chunks[ci].length, 0);
  if (markedLetters * 2 > low.length) return null;           // 例外占了半个词就不值得拆

  // 合并相邻的例外块
  const out = [];
  for (let ci = 0; ci < base.chunks.length; ci++) {
    if (marked.has(ci)) {
      let t = base.chunks[ci];
      while (marked.has(ci + 1)) { ci += 1; t += base.chunks[ci]; }
      out.push({ t: t, exc: true });
    } else {
      out.push({ t: base.chunks[ci], exc: false });
    }
  }
  const nExc = out.filter((c) => c.exc).length;
  return {
    mode: 'grapheme-exc',
    chunks: out.map((c) => c.t),
    kinds: out.map((c) => (c.exc ? 'exc' : 'g')),
    exc: out.map((c) => !!c.exc),
    labels: ['可切分 + ' + nExc + ' 处例外'],
    reason: reason
  };
}

// ---------------------------------------------------------------- 分析单个词
function analyze(rawEn, opts) {
  const en = String(rawEn).trim();
  const low = en.toLowerCase();

  // 短语 / 连字符 / 撇号：不拆
  if (!/^[a-z]+$/.test(low)) {
    return { en, mode: 'phrase', chunks: [low], labels: ['非单字：只播整词，不进拼读'],
      reason: '短语或含符号，进不了逐字母/音图练习' };
  }
  if (ABBR.has(low)) {
    return { en, mode: 'abbr', chunks: [low], labels: ['缩写/非英语词：不教拼读'],
      reason: '缩写或非英语词' };
  }
  if (WHOLE[low] && !(opts && opts.skipWhole)) {
    // 能「切出来 + 只标一处例外」的，降级成 grapheme-exc（比整体认读多一层信息）
    const p = partialFromWhole(low);
    if (p) { p.en = en; return p; }
    return { en, mode: 'whole', chunks: [low], labels: ['整体认读'], reason: WHOLE[low] };
  }

  // 复合词：左右两半各自能切，就按复合拆
  for (const h of HEADS) {
    if (low.length - h.length >= 3 && low.endsWith(h) && low !== h) {
      const left = low.slice(0, low.length - h.length);
      if (hasVowel(left)) {
        const L = splitChunks(left, 1);
        const R = splitChunks(h, 1);
        const all = L.concat(R);
        return { en, mode: 'grapheme', chunks: all.map(c => c.g),
          kinds: all.map(c => c.kind), breaks: [L.length],
          labels: ['复合词（' + left + '+' + h + '）'], compound: true };
      }
    }
  }

  // 剥词尾：最多两层（carefully -> care + ful + ly）
  let stem = low;
  const tails = [];
  for (let pass = 0; pass < 2; pass++) {
    let cut = null;
    for (const suf of SUFFIXES) {
      if (stem.length - suf.s.length < suf.min) continue;
      if (!stem.endsWith(suf.s)) continue;
      const cand = stem.slice(0, -suf.s.length);
      if (!hasVowel(cand)) continue;
      if (suf.s === 'ed' && (ED_AS_ROOT.has(stem) || /(ee|ae|ie|oe|ue|ye)d$/.test(stem))) continue;
      if (suf.s === 'ly' && /(fly|ply)$/.test(stem)) continue;   // butterfly / reply
      if (suf.s === 'ly' && cand.length < 4) continue;
      cut = suf.s;
      break;
    }
    if (!cut) break;
    stem = stem.slice(0, -cut.length);
    tails.unshift(cut);
  }
  if (!tails.length && low.length >= 4 && low.endsWith('s') && !NO_PLURAL.has(low) &&
      !/(ss|us|is|os|sh|ch)$/.test(low)) {
    stem = low.slice(0, -1);
    tails.push('s');
  }

  const chunks = splitChunks(stem, 0);
  tails.forEach(t => chunks.push({ g: t, kind: 'sfx', note: '词尾' }));
  const tail = tails.length ? tails.join('+') : null;

  // ---- 规则标签
  const labels = [];
  const gs = chunks.map(c => c.g);
  const set = new Set(gs);
  if (/[a-z]*[aeiou][b-df-hj-np-tv-xz]e$/.test(low)) labels.push('magic-e');
  if (gs.some(g => G.rctl.includes(g))) labels.push('r 控制');
  if (gs.some(g => G.dbl.includes(g))) labels.push('双写');
  if (set.has('kn') || set.has('wr') || set.has('mb') || set.has('gh') || set.has('rh')) labels.push('哑音字母');
  const amb = gs.filter(g => AMBIGUOUS_TEAM[g]).map(g => g);
  if (amb.length) labels.push('两读:' + amb.join('/'));
  if (tail) labels.push('词尾:' + tail);
  if (/[^aeiou]le$/.test(low)) labels.push('成音节 le');
  if (/c(e|i|y)/.test(low) && !/ch/.test(low)) labels.push('软 c');
  const vCount = chunks.filter(c => c.kind === 'v' || c.kind === 'team' || c.kind === 'rctl').length;
  if (vCount >= 3) labels.push('多音节:' + vCount);

  return { en, mode: 'grapheme', chunks: gs, kinds: chunks.map(c => c.kind), labels, vowels: vCount };
}

// ---------------------------------------------------------------- 汇总
function collectWords() {
  const seen = new Map();
  Object.keys(BOOKS).forEach(g => {
    const book = BOOKS[g];
    const chapters = (book.chapters || []).concat(book.all ? [book.all] : []);
    chapters.forEach(ch => {
      (ch.words || []).forEach(w => {
        const en = String(w.en || '').trim();
        if (!en) return;
        const key = en.toLowerCase();
        if (seen.has(key)) seen.get(key).grades.add(g);
        else seen.set(key, { en, grades: new Set([g]), cn: w.cn || '' });
      });
    });
  });
  return Array.from(seen.values());
}

function main() {
  const rows = collectWords().map(w => {
    const r = analyze(w.en);
    r.grades = Array.from(w.grades).sort();
    r.cn = w.cn;
    r.nLetters = w.en.replace(/[^A-Za-z]/g, '').length;
    r.nChunks = r.chunks.length;
    return r;
  });

  // 人工修正（由 check_gpc.js 用 CMUdict 体检后确认的切错条目）
  const ovrPath = path.join(__dirname, 'overrides.json');
  if (fs.existsSync(ovrPath)) {
    const ovr = JSON.parse(fs.readFileSync(ovrPath, 'utf8'));
    const kindOf = c => (c.length === 1 ? (/[aeiou]/.test(c) ? 'v' : 'c') : 'team');
    rows.forEach(r => {
      const o = ovr[r.en.toLowerCase()];
      if (!o || !o.chunks) return;
      if (o.chunks.join('') !== r.en.toLowerCase().replace(/[^a-z]/g, '')) {
        throw new Error('overrides 拼不回原词：' + r.en);
      }
      if (o.mode) r.mode = o.mode;
      r.chunks = o.chunks.slice();
      r.nChunks = r.chunks.length;
      r.kinds = r.chunks.map(kindOf);
      r.vowels = r.kinds.filter(k => k !== 'c').length;
      r.labels = (r.labels || []).concat(['人工修正']);
      r.reason = (r.reason ? r.reason + '；' : '') + (o.note || '');
    });
  }

  // 结构切分：只由拼写边界决定，不看读音是否守规则。
  // 拼读模式用它排版，例外/整词不因为它改变「能不能切」。
  const structOf = (en) => {
    try {
      const r = splitChunks(String(en).toLowerCase());
      return r ? r.map(c => c.g) : null;
    } catch (e) { return null; }
  };
  rows.forEach(r => {
    if (r.mode === 'grapheme' || r.mode === 'grapheme-exc') r.splits = r.chunks.map(c => c.replace(/\^/g, ''));
    else r.splits = structOf(r.en);
  });

  const by = m => rows.filter(r => r.mode === m);
  const single = rows.filter(r => r.mode !== 'phrase');
  const graph = by('grapheme');
  const whole = by('whole');
  const excMode = by('grapheme-exc');

  fs.writeFileSync(path.join(__dirname, 'split-table.json'), JSON.stringify(rows.map(r => ({
    en: r.en, cn: r.cn, grades: r.grades, mode: r.mode,
    chunks: r.chunks, splits: r.splits || null, kinds: r.kinds || [], exc: r.exc || [],
    labels: r.labels, reason: r.reason || ''
  })), null, 1), 'utf8');

  console.log('词条总数        :', rows.length);
  console.log('  短语/含符号   :', by('phrase').length);
  console.log('  缩写/非英语   :', by('abbr').length);
  console.log('  单字合计      :', single.length);
  console.log('    可切分+例外  :', excMode.length, '（' + excMode.length + ' 条从整体认读降级而来）');
  console.log('    可切分(音图):', graph.length, '(' + (graph.length / single.length * 100).toFixed(0) + '%)');
  console.log('    整体认读    :', whole.length, '(' + (whole.length / single.length * 100).toFixed(0) + '%)');
  console.log('  复合词        :', graph.filter(r => r.compound).length);
  console.log('  多音节(≥3元音块):', graph.filter(r => r.vowels >= 3).length);
  const avgL = graph.concat(excMode).reduce((s, r) => s + r.nLetters, 0) / graph.length;
  const avgC = graph.concat(excMode).reduce((s, r) => s + r.nChunks, 0) / graph.length;
  console.log('  可切分词 字母/块:', avgL.toFixed(2), '/', avgC.toFixed(2),
    '（省 ' + (100 - avgC / avgL * 100).toFixed(0) + '%）');

  if (process.argv.includes('--list-whole')) {
    whole.forEach(r => console.log('  ' + r.en + '  |  ' + r.reason));
  }
  if (process.argv.includes('--dump')) {
    const p = path.join(os.tmpdir(), 'ld_split_dump.txt');
    fs.writeFileSync(p, graph.map(r => r.en + ' -> ' + r.chunks.join('·') +
      '   [' + r.labels.join('|') + ']').join('\n'), 'utf8');
    console.log('  dump:', p);
  }
}

if (require.main === module) main();
module.exports = { analyze, splitChunks, WHOLE };
