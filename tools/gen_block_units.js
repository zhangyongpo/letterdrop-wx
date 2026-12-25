// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_block_units.js
// 把 tools/grapheme/split-table.json 里「音图规则可切」的词转成运行时可用的块表：
//   data/block_units.js = { BLOCKS: { about: ["a","b","ou","t"], ... } }
//
// 只收块数 ≥2 的词（一块的词没法拼块）。
// 全单字母块的词（let = l|e|t、in = i|n）也收：认读是按单元整册练的，
// 入门单元里这些词就是主力，不能因为「拼起来和拼写一样」而被挡在外面。
//
// 例外块（school 的 ch 读 /k/）只保留字母本身，`^` 标记不进运行数据——
// 认读模式不标例外色，孩子看到的就是一块一块的字母组合。
//
// 用法：node tools/gen_block_units.js

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const table = require(path.join(ROOT, 'tools/grapheme/split-table.json'));
// 审核结论（人工标注 + 预填建议）：即使自动判为整读，也强制按这里切
const EXTRA = (() => {
  try { return require(path.join(ROOT, 'tools/manual_rules.json')); } catch (e) { return {}; }
})();
const { READY } = require(path.join(ROOT, 'data/phoneme_audio'));
const READY_SET = new Set(READY.map((k) => String(k).toLowerCase()));

// 音素切分（GPC 对齐）结果：块界落在发音界上，是「整体认读」模块要的口径。
// 对不齐的词（friend / clothes / should 这类真不规则词）继续用原来的音图切分，
// 不硬凑——宁可切得粗，也不能切出错音的块。
let align = {};
try {
  align = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/align-table.json'), 'utf8'));
} catch (e) {
  console.log('没找到 align-table.json，先跑 node tools/grapheme/align.js --emit');
}

// 元音音素（用来数一个词有几个音节核）
const VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);

const DIG = new Set(['ch', 'sh', 'th', 'ph', 'wh', 'gh', 'ck', 'ng', 'qu']);
const BLEND = new Set(['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr', 'tw',
  'thr', 'str', 'spr', 'scr', 'spl', 'shr', 'sw', 'dw']);
const GEM = new Set(['bb', 'cc', 'dd', 'ff', 'gg', 'kk', 'll', 'mm', 'nn', 'pp', 'rr', 'ss', 'tt', 'zz']);

// 多音节词按音节切：每个音节一块（to|ge|ther、les|son、pur|ple、fa|ther）。
// 切点落在两个元音核之间的辅音群上：双写切在两字母之间，连缀/双辅音归后一个音节。
function syllabify(rawChunks, phon) {
  const cs = [];
  const fl = [];
  rawChunks.forEach((c, i) => {
    const l = String(c).toLowerCase();
    if (GEM.has(l) && c.length === 2) { cs.push(c[0], c[1]); fl.push(false, false); }
    else { cs.push(c); fl.push(((phon || [])[i] || []).some((x) => VOWELS.has(x))); }
  });
  const vIdx = [];
  fl.forEach((v, i) => { if (v) vIdx.push(i); });
  if (vIdx.length <= 1) return [cs.join('')];
  const parts = [];
  let start = 0;
  for (let k = 0; k + 1 < vIdx.length; k++) {
    const a = vIdx[k], b = vIdx[k + 1];
    const run = [];
    for (let i = a + 1; i <= b - 1; i++) run.push(cs[i]);
    let cut;
    if (run.length === 0) cut = 0;
    else if (run.length === 1) {
      // 单个辅音一般做下一个音节的首音（V-CV），但 ng / ck / gh / x 不能起头，留给前一个音节
      const s = String(run[0]).toLowerCase();
      cut = (s === 'ng' || s === 'ck' || s === 'gh' || s === 'x') ? 0 : 1;
    } else {
      const tail = (run.slice(-2).join('') || '').toLowerCase();
      const head = (run.slice(0, 2).join('') || '').toLowerCase();
      if (String(run[0]).toLowerCase() === 'n' && /^g/.test(String(run[1]).toLowerCase())) cut = 1; // /ŋɡ/：english = eng|lish
      else if (DIG.has(tail)) cut = 2;
      else if (BLEND.has(tail)) cut = 2;
      else if (BLEND.has(head)) cut = Math.min(3, run.length);
      else cut = 1;
    }
    let bound = b - cut;
    if (run.length === 0 && /^[^aeiou]/i.test(cs[b] || '')) bound = b + 1;
    const seg = cs.slice(start, bound).join('');
    if (seg) parts.push(seg);
    start = bound;
  }
  const tailSeg = cs.slice(start).join('');
  if (tailSeg) parts.push(tailSeg);
  if (parts.length > 1 && parts[0].length === 1) { parts[1] = parts[0] + parts[1]; parts.shift(); }
  for (let i = parts.length - 1; i > 0; i--) if (parts[i].length === 1) { parts[i - 1] += parts[i]; parts.splice(i, 1); }
  return parts;
}

// 一块能不能出声：单字母 / 辅音双写 / 辅音+哑e 都复用字母音，其余要有音图音
function blockHasAudio(c) {
  const k = String(c).toLowerCase();
  if (k.length === 1) return true;
  if (k.length === 2 && k[0] === k[1] && !/[aeiou]/.test(k[0])) return true;
  if (['ce', 'ge', 'se', 'le'].indexOf(k) < 0 &&
      k.length >= 2 && k.endsWith('e') && /^[^aeiouy]+e$/.test(k)) return true;
  return READY_SET.has(k);
}

// 星期 / 月份：缩写与读音都不规则，认读模式下不拆（整词认）
const NO_SPLIT = new Set(['monday', 'tuesday', 'friday', 'saturday', 'january', 'february', 'august']);

const out = {};
const silentMap = {};
let kept = 0;
let skipped = 0;
let fromAlign = 0;
let fromExtra = 0;

// 审核定稿的「整读」词（人工过审、值就是整读）：自动切成 grapheme 也要挡住
const MANUAL_WHOLE = (() => {
  try { return new Set(require(path.join(ROOT, 'tools/manual_whole.json'))); } catch (e) { return new Set(); }
})();

table.forEach((w) => {
  const en0 = String(w.en || '').toLowerCase();
  const forced = !!(EXTRA && EXTRA[en0]);
  if (!forced && MANUAL_WHOLE.has(en0)) { skipped += 1; return; }
  if (!forced && w.mode !== 'grapheme' && w.mode !== 'grapheme-exc') return;
  const en = en0;
  if (NO_SPLIT.has(en)) { skipped += 1; return; }
  let chunks = (w.chunks || []).map((c) => String(c).replace(/\^/g, ''));
  let silent = [];

  const a = align[en];
  if (a && a.ok && a.chunks &&
      a.chunks.join('') === en &&
      a.chunks.every((c, i) => (a.silent || []).indexOf(i) >= 0 || blockHasAudio(c))) {
    chunks = a.chunks.slice();
    silent = (a.silent || []).slice();
    fromAlign += 1;
  }

  // 把 chunks[i]、chunks[i+1] 并成一块，同时把哑块下标跟着挪位（否则后面的哑字母会指错块）
  const mergeAt = (i) => {
    chunks = chunks.slice(0, i).concat([chunks[i] + chunks[i + 1]], chunks.slice(i + 2));
    silent = silent.map((s) => (s > i + 1 ? s - 1 : s));
  };

  // dr / tr 并成一块：/dr/、/tr/ 实际读起来带塞擦（tree ≈ "chree"），
  // 孩子把它当一个音记，拆成 d|r、t|r 两块反而对不上。词首、词中同一条规则。
  // 两种情况不并：
  //   1) d 收尾前一个音节（bedroom = bed|room，合了音节就切错）
  //   2) 词尾 tre 不是 /tr/（centre /ˈsentə/，t 和 r 不同音）
  // 注意 str：只把 s 单独拿出来，tr 照样成块（street = s|tr|ee|t），
  // 下面的循环从 i=1 起就自然得到这个结果，不需要额外例外。
  const KEEP_DR_TR_APART = new Set(['bedroom']);
  if (!KEEP_DR_TR_APART.has(en) && !/tre$/.test(en)) {
    for (let i = 0; i + 1 < chunks.length; i++) {
      if (chunks[i].length !== 1 || chunks[i + 1].length !== 1) continue;
      if (silent.indexOf(i) >= 0 || silent.indexOf(i + 1) >= 0) continue;
      const head = (chunks[i] + chunks[i + 1]).toLowerCase();
      if (head !== 'dr' && head !== 'tr') continue;
      mergeAt(i);
      break;
    }
  }

  // 词尾「元音 + ng」并成一块：-ing / -ong / -ang / -ung / -eng 在词尾读作一个韵尾，
  // 孩子听读音找块时，尾音是一整块（strong = s|tr|ong，long = l|ong），
  // 与 -ing 后缀整块（sing = s|ing）保持同一口径。
  // 只处理词尾：/ŋg/（english、triangle）里的 n|g 照旧分开。
  if (/ng$/.test(en) && chunks.length >= 2) {
    const i = chunks.length - 2;
    if (chunks[i].length === 1 && /^[aeiou]$/.test(chunks[i]) && chunks[i + 1] === 'ng' &&
        silent.indexOf(i) < 0 && silent.indexOf(i + 1) < 0) {
      mergeAt(i);
    }
  }

  // 词尾「辅音 + le」并成一块：-ble / -ple / -cle / -dle / -tle / -gle 是弱读音节，
  // 孩子读书面就是一块（table = t|a|ble，uncle = u|n|cle），拆成 b|le 反而多一个空格。
  if (chunks.length >= 3 && chunks[chunks.length - 1] === 'le' &&
      chunks[chunks.length - 2].length === 1 && !/^[aeiou]$/.test(chunks[chunks.length - 2]) &&
      silent.indexOf(chunks.length - 1) < 0) {
    mergeAt(chunks.length - 2);
  }

  // 词尾「弱读元音 + n」并成一块：-en / -on / -in / -an 这类第二个音节读 /ə/（schwa），
  // 对齐表把该元音标成 AH 时就并（chicken = ch|i|ck|en，garden = g|ar|d|en）。
  // 重读元音不并：then 的 e 是 EH、snowman 的 a 是 AE，都得单独占一块。
  {
    const a2 = align[en];
    if (a2 && a2.ok && a2.chunks && a2.phon && a2.chunks.length >= 3 &&
        chunks.length >= 3 && chunks[chunks.length - 1] === 'n') {
      const L = a2.chunks.length;
      const prevC = a2.chunks[L - 2];
      const ph = a2.phon[L - 2];
      if (prevC && prevC.length === 1 && /^[aeiou]$/.test(prevC) &&
          ph && ph.length === 1 && ph[0] === 'AH' &&
          chunks[chunks.length - 2] === prevC &&
          silent.indexOf(chunks.length - 1) < 0 && silent.indexOf(chunks.length - 2) < 0 &&
          // 只在多音节词里并：sun / run / fun 的 u 也是 AH（/ʌ/），但那是重读的整个音节，
          // 前面没有别的元音块，合并会把 CVC 三段式压成两块。
          chunks.slice(0, chunks.length - 2).some((c) => /[aeiouy]/.test(c))) {
        mergeAt(chunks.length - 2);
      }
    }
  }

  // 词尾「-ther」并成一块：mother / father / weather / together 的 th + er 读 /ðə/，
  // 是一个弱读音节，与 -en / -le 同一条逻辑，拆成 th|er 会多一个空格。
  if (chunks.length >= 3 && chunks[chunks.length - 2] === 'th' && chunks[chunks.length - 1] === 'er' &&
      silent.indexOf(chunks.length - 1) < 0 && silent.indexOf(chunks.length - 2) < 0) {
    mergeAt(chunks.length - 2);
  }

  // 音节口径分两层：
  //   多音节词 → 一个音节一块（to|ge|ther、les|son、pur|ple、fa|ther）；
  //   单音节词 → 首块带上元音、每个尾辅音各一块（be|d、de|s|k、boo|k），
  //             合并后只剩一块的（car、see）就是整读，块数不够两块自然不进池。
  // 单音节里 -ing / -ong / -ang 这类韵尾词保持「首辅音 + 韵」（sing = s|ing）。
  {
    const a3 = align[en];
    const nuclei = a3 && a3.ok && a3.phon
      ? a3.phon.filter((p) => p.some((x) => VOWELS.has(x))).length : 0;
    if (nuclei >= 2 && a3 && a3.chunks && a3.chunks.join('') === en) {
      const parts = syllabify(a3.chunks, a3.phon);
      if (parts.length >= 2 && parts.join('') === en) {
        // 哑块下标跟着重切后的块走：哑字母正好自成一整块才保留标记，
        // 被并进大块里（interesting 的弱读 e）就不标了。
        const bounds = [];
        let off = 0;
        parts.forEach((p) => { bounds.push([off, off + p.length]); off += p.length; });
        const keptSilent = [];
        let ao = 0;
        a3.chunks.forEach((c, i) => {
          const start = ao;
          ao += c.length;
          if (silent.indexOf(i) < 0) return;
          const pi = bounds.findIndex(([s, e]) => s === start && e === ao);
          if (pi >= 0) keptSilent.push(pi);
        });
        chunks = parts;
        silent = keptSilent;
      }
    } else if (nuclei === 1 && !/ng$/.test(String(chunks[chunks.length - 1]).toLowerCase())) {
      const vi = chunks.findIndex((c) => /[aeiouy]/.test(c));
      if (vi > 0 && chunks[vi - 1].length === 1 && !/[aeiouy]/.test(chunks[vi - 1]) &&
          silent.indexOf(vi - 1) < 0 && silent.indexOf(vi) < 0) {
        mergeAt(vi - 1);
      }
    }
  }

  // 复合词里被拆散的哑 e：skate + board 单独出现时是 sk|a|te，进了复合词却变成 ...|t|e|...，
  // 与「哑 e 并进前一块」（cake = c|a|ke）的既有口径冲突，这里按词兜一下。
  const COMPOUND_SILENT_E = new Set(['skateboard', 'skateboarding']);
  if (COMPOUND_SILENT_E.has(en)) {
    for (let i = 1; i + 1 < chunks.length; i++) {
      if (chunks[i] !== 'e') continue;
      if (silent.indexOf(i) >= 0 || silent.indexOf(i - 1) >= 0) continue;
      mergeAt(i - 1);
      break;
    }
  }


  // 人工拍板的规则（审核过的结论直接钉死，不被上面的自动分档覆盖）。
  // 数字 = 每块字母数连写；silent 只保留「哑字母自成一整块」的下标。
  const MANUAL = {
    cute: '22',       // cu|te
    talk: '211',      // t|a|lk
    music: '221',     // mu|si|c
    thanks: '2211',   // th|an|k|s
    computer: '323',  // com|pu|ter
    mountain: '44',   // moun|tain
    interesting: '2333', // in|ter|est|ing
    skateboarding: '553', // skate|board|ing
    musical: '223',   // mu|si|cal
    grandma: '1312',  // g|ran|d|ma
    biscuit: '214',   // b|is|cu|it
    wildfire: '2114', // w|il|d|fire
    fire: '13',       // f|ire
    skin: '13',       // s|kin
    walk: '211',      // wa|l|k
    taxi: '22',       // ta|xi
    cola: '22',       // co|la
    plan: '112'       // p|l|an
  };
  // 审核批次的结论已由文件级 EXTRA 覆盖进来
  Object.keys(EXTRA).forEach((k) => { MANUAL[k] = EXTRA[k]; });
  if (MANUAL[en] && String(MANUAL[en]).indexOf('-') >= 0) {
    // 连字符词：按 - 分段，每段用自己的数字规则，- 自成一格
    const segs = en.split('-');
    const rules = String(MANUAL[en]).split('-');
    if (segs.length === rules.length) {
      const parts = [];
      let bad = false;
      segs.forEach((seg, si) => {
        let p2 = 0;
        rules[si].split('').map(Number).forEach((n) => { parts.push(seg.slice(p2, p2 + n)); p2 += n; });
        if (p2 !== seg.length) bad = true;
        if (si < segs.length - 1) parts.push('-');
      });
      if (!bad && parts.every((x) => x) && parts.join('') === en) {
        out[en] = parts;
        if (silent.length) silentMap[en] = silent.filter((i) => i < parts.length);
        kept += 1;
        return;
      }
    }
  }
  if (MANUAL[en]) {
    const sizes = MANUAL[en].split('').map(Number);
    const parts = [];
    let p = 0;
    sizes.forEach((n) => { parts.push(en.slice(p, p + n)); p += n; });
    if (p === en.length && parts.every((x) => x)) {
      const offs = [];
      let o = 0;
      chunks.forEach((c) => { offs.push(o); o += c.length; });
      const silAt = silent.map((i) => offs[i]);
      const bounds = [];
      let po = 0;
      parts.forEach((x) => { bounds.push([po, po + x.length]); po += x.length; });
      chunks = parts;
      silent = silAt.map((s) => bounds.findIndex(([x, y]) => x === s && y === s + 1)).filter((i) => i >= 0);
    }
  }

  if (!en || !chunks.length) return;
  // 入池口径：只要块数 >= 2 就收，不再要求「至少有一个多字母块」。
  // 认读是「按单元整册练」的，sun = s|u|n、ten = t|e|n 这类全单字母块的高频词
  // 也必须能在认读里出现（虽然拼起来和拼写一样，但带发音、按单元出词更符合入门使用）。
  if (chunks.length < 2) { skipped += 1; return; }
  if (chunks.join('') !== en) {
    console.log('跳过（块拼回不等于原词）：' + en + ' = ' + chunks.join('|'));
    skipped += 1;
    return;
  }
  if (!out[en]) {
    out[en] = chunks;
    if (silent.length) silentMap[en] = silent;
    kept += 1;
  }
});

// 人工确认过、但切分表里没有的词（多是三上入门短词：dog / if / air …）。
// 这些词当初自动判成「整读」所以没进 split-table.json，但用户已逐条拍板给了切分，
// 人工值不能被静默丢弃：这里按人工值直接补进块表。
{
  const added = [];
  Object.keys(EXTRA).forEach((k) => {
    if (out[k] || NO_SPLIT.has(k)) return;
    const want = String(EXTRA[k] || '');
    if (!want) return;
    if (want.indexOf('-') >= 0) {
      // 连字符词：按段各切各的，'-' 自成一格（hard-working = 4-43）
      const ws = k.split('-'), rs = want.split('-');
      if (ws.length !== rs.length) { added.push(k + ' 连字符段数与词不符'); return; }
      const parts = [];
      let ok = true;
      ws.forEach((seg, si) => {
        let q = 0;
        rs[si].split('').map(Number).forEach((n) => { parts.push(seg.slice(q, q + n)); q += n; });
        if (q !== seg.length) ok = false;
        if (si < ws.length - 1) parts.push('-');
      });
      if (ok && parts.every((x) => x) && parts.join('') === k && parts.length >= 2) {
        out[k] = parts; kept += 1; fromExtra += 1;
      } else added.push(k + ' 位数和≠词长');
      return;
    }
    const sizes = want.split('').map(Number);
    if (sizes.some((n) => !(n > 0))) { added.push(k + ' 规则非法'); return; }
    if (sizes.reduce((a, b) => a + b, 0) !== k.length) { added.push(k + ' 位数和≠词长'); return; }
    const parts = [];
    let p = 0;
    sizes.forEach((n) => { parts.push(k.slice(p, p + n)); p += n; });
    if (parts.join('') !== k || parts.length < 2) return;
    out[k] = parts;
    kept += 1;
    fromExtra += 1;
  });
  if (fromExtra) console.log('按人工值补进块表（切分表里没有的词）：' + fromExtra + ' 条');
  added.forEach((x) => console.log('  跳过：' + x));
}

// 人工钉死的哑块（规则改动后自动推断会丢，这里兜底）
const MANUAL_SILENT = (() => {
  try { return require(path.join(ROOT, 'tools/manual_silent.json')); } catch (e) { return {}; }
})();
Object.keys(MANUAL_SILENT).forEach((k) => {
  const n = (out[k] || []).length;
  const idx = MANUAL_SILENT[k].filter((i) => i >= 0 && i < n);
  if (n && idx.length) silentMap[k] = idx;
});

const objLines = (o) => Object.keys(o).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(o[k]) + ',');

// 只存「切分规则」：词 → 每块字母数连写（232 = 2+3+2 三块）。
// 块内容不进数据文件，运行时按规则切字母还原（见 data/block_units.js）。
const ruleOf = {};
Object.keys(out).forEach((k) => {
  if (out[k].indexOf('-') >= 0) {
    // 连字符词：分段写回，如 ['t','-','sh','ir','t'] → '1-221'
    const segRules = [];
    let cur = '';
    out[k].forEach((c) => {
      if (c === '-') { segRules.push(cur); cur = ''; } else cur += c.length;
    });
    segRules.push(cur);
    ruleOf[k] = segRules.join('-');
  } else {
    ruleOf[k] = out[k].map((c) => c.length).join('');
  }
});

// ── 人工确认数据的锁 ────────────────────────────────────────────
// tools/manual_rules.json 里每一条都是逐词人工拍板的结论，
// 通用规则（对齐表 / 分档 / 并块）一律不得改动它们。
// 这里在生成末尾逐条回读：只要有一个人工值与生成值不一致，就让生成直接失败，
// 不允许「自动规则悄悄覆盖人工结论」。要改只能改 manual_rules.json 里那一条。
const LOCKED = Object.keys(EXTRA || {});
const lockBad = [];
// 人工值本身不合法（位数和≠词长）或找不到词：不改、不中止，列出来等单词级确认
const lockPending = [];
const sumOf = (r) => r.split('').map(Number).reduce((a, b) => a + b, 0);
LOCKED.forEach((k) => {
  const want = String(EXTRA[k] || '');
  if (!want) return;
  if (NO_SPLIT.has(k)) return; // 星期/月份整词认，不参与切分
  const got = ruleOf[k];
  if (want.indexOf('-') >= 0) {
    const ws = k.split('-'), rs = want.split('-');
    if (ws.length !== rs.length) lockBad.push(k + ' 连字符段数与词不符(' + want + ')');
    else if (rs.some((r, i) => sumOf(r) !== ws[i].length)) { lockPending.push(k + ' 位数和≠词长(' + want + ')'); return; }
    else if (got !== want) lockBad.push(k + ' 生成值' + got + ' ≠ 人工值' + want);
    return;
  }
  if (sumOf(want) !== k.replace(/[^A-Za-z]/g, '').length) { lockPending.push(k + ' 位数和≠词长(' + want + '，字母数' + k.replace(/[^A-Za-z]/g, '').length + ')'); return; }
  if (!got) { lockPending.push(k + ' 未进入规则表(人工值' + want + ')'); return; }
  else if (got !== want) lockBad.push(k + ' 生成值' + got + ' ≠ 人工值' + want);
  else if (got !== want) lockBad.push(k + ' 生成值' + got + ' ≠ 人工值' + want);
});
if (lockBad.length) {
  console.error('✗ 人工确认数据被改动（' + lockBad.length + ' 条），生成中止：');
  lockBad.slice(0, 30).forEach((x) => console.error('  - ' + x));
  process.exit(1);
}
console.log('✓ 人工确认数据锁：' + LOCKED.length + ' 条人工值与生成结果一致（通用规则不改动任何一条）');
if (lockPending.length) {
  console.log('⚠ 待单词级确认（' + lockPending.length + ' 条，本次未生效）：');
  lockPending.forEach((x) => console.log('   · ' + x));
}

// 落表前最后一道校验：规则位数和必须等于「只算字母」的词长（o'clock 这类带撇号的词，
// 运行时 sliceByRule 只认字母，位数和对不上就切不出来 → 不写进规则表，退回整读）。
const RULE_DROP = [];
{
  const letterLen = (k) => k.replace(/[^A-Za-z]/g, '').length;
  Object.keys(ruleOf).forEach((k) => {
    const r = String(ruleOf[k]);
    if (r.indexOf('-') >= 0) return;
    const sum = r.split('').map(Number).reduce((a, b) => a + b, 0);
    if (sum !== letterLen(k)) { RULE_DROP.push(k + '=' + r + '（字母数' + letterLen(k) + '）'); delete ruleOf[k]; }
  });
  if (RULE_DROP.length) console.log('未写入规则表（位数和≠字母数）：' + RULE_DROP.join('，'));
}

const rulesBody = `// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/split_rules.js
// ⚠️ 由 node tools/gen_block_units.js 生成；改切分优先直接改这里的数字（或写 tools/grapheme 的规则再生成）。
// RULES：词 → 切分规则。数字串每一位是「这一块占几个字母」，从左往右依次取：s|k|a|te|board|ing = 111253。
// SILENT：该词里不发声的块下标（从 0 数）：should 的 l、guide 的 u、straight 的 gh。
// 规则必须满足：各位数字之和 = 单词字母数（自检见 tools/check_split_rules.js）。

module.exports = {
  RULES: {
${objLines(ruleOf).join('\n')}
  },
  SILENT: {
${objLines(silentMap).join('\n')}
  }
};
`;
fs.writeFileSync(path.join(ROOT, 'data/split_rules.js'), rulesBody, 'utf8');

// data/block_units.js 是派生层：按规则切字母还原块，不再存块内容。
const unitsBody = `// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/block_units.js
// 派生层，勿手改（改切分去 data/split_rules.js 或跑 node tools/gen_block_units.js）。
// 由 RULES 里的「块长规则」把单词字母切开还原成块：232 → ['to','ge','ther']。
// 认读模式取块、生成干扰块都用这里的 sliceByRule / ruleOf / 邻近似规则。

const { RULES, SILENT } = require('./split_rules');

// 按规则切；切不出来（数字和 ≠ 字母数）返回 null，调用方自行退回整读
function sliceByRule(word, rule) {
  // 连字符词：t-shirt + '1-221' → ['t','-','sh','ir','t']
  if (String(rule || '').indexOf('-') >= 0) {
    var ws = String(word || '').toLowerCase().split('-');
    var rs = String(rule).split('-');
    if (ws.length !== rs.length) return null;
    var all = [];
    for (var si = 0; si < ws.length; si++) {
      var sub = sliceByRule(ws[si], rs[si]);
      if (!sub) return null;
      if (si) all.push('-');
      all = all.concat(sub);
    }
    return all;
  }
  const letters = String(word || '').replace(/[^A-Za-z]/g, '');
  const sizes = String(rule || '').split('').map(function (c) { return Number(c); });
  if (!sizes.length || sizes.some(function (n) { return !(n > 0); })) return null;
  var sum = 0;
  for (var i = 0; i < sizes.length; i++) sum += sizes[i];
  if (sum !== letters.length) return null;
  var out = [];
  var p = 0;
  for (var j = 0; j < sizes.length; j++) {
    out.push(letters.slice(p, p + sizes[j]));
    p += sizes[j];
  }
  return out;
}

var BLOCKS = {};
Object.keys(RULES).forEach(function (k) {
  var b = sliceByRule(k, RULES[k]);
  if (b && b.length >= 2) BLOCKS[k] = b;
});

// 词的切分规则（没有就是整读）
function ruleOf(word) {
  var k = String(word || '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(RULES, k) ? RULES[k] : '';
}

// 邻近似规则：把相邻两位合并或把一位拆成两位，用来生成认读的干扰块
function nearRules(word, rule) {
  var r = String(rule || ruleOf(word) || '');
  var letters = String(word || '').replace(/[^A-Za-z]/g, '');
  var out = [];
  var add = function (s) {
    if (s && s !== r && out.indexOf(s) < 0 && /^[1-9]+$/.test(s)) {
      var sum = 0;
      for (var i = 0; i < s.length; i++) sum += Number(s[i]);
      if (sum === letters.length) out.push(s);
    }
  };
  for (var i = 0; i + 1 < r.length; i++) {
    var a = Number(r[i]);
    var b = Number(r[i + 1]);
    add(r.slice(0, i) + String(a + b) + r.slice(i + 2));
  }
  for (var j = 0; j < r.length; j++) {
    var n = Number(r[j]);
    if (n >= 2) add(r.slice(0, j) + '1' + String(n - 1) + r.slice(j + 1));
    else add(r.slice(0, j) + '1' + '1' + r.slice(j + 1));
  }
  return out;
}

module.exports = { BLOCKS: BLOCKS, SILENT: SILENT, RULES: RULES, sliceByRule: sliceByRule, ruleOf: ruleOf, nearRules: nearRules };
`;
fs.writeFileSync(path.join(ROOT, 'data/block_units.js'), unitsBody, 'utf8');

console.log('已写入 data/split_rules.js：' + kept + ' 条规则（排除单块词 ' + skipped + ' 条）');










