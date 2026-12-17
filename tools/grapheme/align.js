// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/grapheme/align.js
// 音素切分（GPC 对齐）——把词的拼写与 CMUdict 音标对齐，让「块界 = 发音界」。
//
// 与 split.js 的区别：split.js 只看字母组合像不像某个音图（cake → c·a·k·e），
// 完全不看这个词怎么读；本文件反过来——先拿音素串，再把字母切到音素上去，
// 保证每块至少有一个音、每个音都有块接着。
//
// 约束（也是本轮口径）：
//   1) 块必须落在「已有音频的 85 个发声单元」里（26 单字母 + data/phoneme_list.js 的 59 条），
//      这样分块读不用再补音频；
//   2) 一块可对 1–3 个音素，但必须是该单元在这个词里的真实读音；
//   3) 零音字母只能出现在词尾 e（magic-e），并且并入前一块，绝不单独成块。
//
// 用法：node tools/grapheme/align.js            # 统计覆盖
//       node tools/grapheme/align.js --list     # 列出失败词

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

// 块 → 可能读音（ARPAbet，去重音数字）
const G2P = {
  a: [['AE'], ['AH'], ['EY'], ['AA'], ['AO'], ['EH']],
  b: [['B']],
  c: [['K'], ['S']],
  d: [['D'], ['JH']],
  e: [['EH'], ['IY'], ['AH'], ['IH'], ['AY']],
  f: [['F']],
  g: [['G'], ['JH']],
  h: [['HH']],
  i: [['IH'], ['AY'], ['IY'], ['AH'], ['Y']],
  j: [['JH']],
  k: [['K']],
  l: [['L']],
  m: [['M']],
  n: [['N'], ['NG']],                                   // n 在 k/g 前读 /ŋ/：think / pink
  o: [['AA'], ['OW'], ['AO'], ['AH'], ['UW'], ['UH'], ['W']],
  p: [['P']],
  q: [['K']],
  r: [['R']],
  s: [['S'], ['Z'], ['SH'], ['ZH']],
  t: [['T'], ['SH'], ['CH']],
  u: [['AH'], ['UW'], ['YUW'], ['UH'], ['Y']],
  v: [['V']],
  w: [['W']],
  x: [['K', 'S'], ['Z']],
  y: [['IY'], ['AY'], ['IH'], ['Y']],
  z: [['Z']],

  // 双写辅音：一个音，播放复用单字母音（utils/phoneme.js 的 isDouble 分支）
  ll: [['L']], ss: [['S']], pp: [['P']], tt: [['T']], ff: [['F']], zz: [['Z']],
  mm: [['M']], nn: [['N']], dd: [['D']], bb: [['B']], gg: [['G']], rr: [['R']], cc: [['K']],

  // 基础元音组合（ee / oo 目前没有独立音频，见 tools/audio/gen_phoneme_list.js）
  ee: [['IY']],
  oo: [['UW'], ['UH']],
  // 成音节 -le（table 的 ble、apple 的 ple）：/əl/ 一个音节
  le: [['AH', 'L']],

  er: [['ER']],
  ea: [['IY'], ['EH'], ['EY'], ['IY', 'AH']],
  th: [['TH'], ['DH']],
  ar: [['AA', 'R']],
  sh: [['SH']],
  or: [['AO', 'R'], ['ER']],
  ch: [['CH'], ['K'], ['SH']],
  ow: [['OW'], ['AW']],
  ng: [['NG']],
  ou: [['AW'], ['AH'], ['UW'], ['OW'], ['AO']],
  ay: [['EY']],
  ck: [['K']],
  ing: [['IH', 'NG']],
  ai: [['EY'], ['EH'], ['AH']],
  ir: [['ER']],
  ear: [['IH', 'R'], ['ER'], ['EH', 'R']],
  ur: [['ER']],
  ie: [['IY'], ['AY'], ['IH']],
  ly: [['L', 'IY']],
  au: [['AO']],
  mb: [['M']],
  oi: [['OY']],
  ful: [['F', 'AH', 'L']],
  oa: [['OW']],
  our: [['AO', 'R'], ['AH', 'R'], ['ER'], ['UH', 'R']],
  wh: [['W'], ['HH', 'W']],
  air: [['EH', 'R']],
  ed: [['D'], ['T'], ['IH', 'D'], ['AH', 'D']],
  ight: [['AY', 'T']],
  tch: [['CH']],
  tion: [['SH', 'AH', 'N']],
  ue: [['UW'], ['Y', 'UW']],
  ui: [['UW'], ['Y', 'UW'], ['IH']],
  wr: [['R']],
  aw: [['AO']],
  ce: [['S']],
  eigh: [['EY']],
  ph: [['F']],
  al: [['AO', 'L']],
  ew: [['UW'], ['Y', 'UW']],
  ey: [['EY'], ['IY']],
  gh: [['G']],
  kn: [['N']],
  oor: [['AO', 'R']],
  oy: [['OY']],
  qu: [['K', 'W']],
  ure: [['Y', 'UH', 'R'], ['UH', 'R'], ['ER']],
  augh: [['AO']],
  board: [['B', 'AO', 'R', 'D']],
  de: [['D']],
  eau: [['Y', 'UW']],
  ei: [['EY'], ['AY']],
  eo: [['IY']],
  la: [['L', 'AH']],
  ment: [['M', 'AH', 'N', 'T']],
  oe: [['OW']],
  ough: [['AO'], ['UW'], ['AW'], ['OW'], ['AH', 'F']],
  rh: [['R']]
};

// 额外可发声单元（不在 59 条音频里，但字母本身有音，允许出现在块里）
// 说明：这里只放宽「字母组合」的候选，不引入没有音频的块。
const NO_AUDIO = new Set(['dge', 'igh', 'sion', 'eer', 'gn']);

const BLOCK_MAXLEN = 5;

// 哑字母词的人工切分（A/B 组口径：哑音单独成块并标出来，块内保持字母顺序）
// silent 里的数字是该词的块下标。写死是为了避免 DP 在读音不规则处乱找"合法解"
// （实测 should 会被切成 sh·o·u·l·d，o 当哑块、u 读 /ʊ/）。
const MANUAL_SPLIT = {
  should: { chunks: ['sh', 'ou', 'l', 'd'], silent: [2] },
  could: { chunks: ['c', 'ou', 'l', 'd'], silent: [2] },
  would: { chunks: ['w', 'ou', 'l', 'd'], silent: [2] },
  walk: { chunks: ['w', 'a', 'l', 'k'], silent: [2] },
  talk: { chunks: ['t', 'a', 'l', 'k'], silent: [2] },
  aunt: { chunks: ['au', 'n', 't'], silent: [] },
  auntie: { chunks: ['au', 'n', 't', 'ie'], silent: [] },
  guide: { chunks: ['g', 'u', 'i', 'de'], silent: [1] },
  biscuit: { chunks: ['b', 'i', 's', 'c', 'u', 'i', 't'], silent: [4] },
  grandma: { chunks: ['g', 'r', 'a', 'n', 'd', 'm', 'a'], silent: [4] },
  wednesday: { chunks: ['w', 'e', 'd', 'n', 'e', 's', 'd', 'ay'], silent: [2, 4] },
  lovely: { chunks: ['l', 'o', 'v', 'e', 'ly'], silent: [3] },
  leopard: { chunks: ['l', 'e', 'o', 'p', 'ar', 'd'], silent: [2] },
  skateboard: { chunks: ['s', 'k', 'a', 'te', 'b', 'oar', 'd'], silent: [] },
  something: { chunks: ['s', 'o', 'm', 'e', 'th', 'ing'], silent: [3] },
  vegetable: { chunks: ['v', 'e', 'ge', 't', 'a', 'ble'], silent: [] },
  evening: { chunks: ['e', 'v', 'e', 'n', 'ing'], silent: [2] },
  nineteen: { chunks: ['n', 'i', 'n', 'e', 't', 'ee', 'n'], silent: [3] },
  mountain: { chunks: ['m', 'ou', 'n', 't', 'ai', 'n'], silent: [] },
  straight: { chunks: ['s', 't', 'r', 'ai', 'gh', 't'], silent: [4] },
  clothes: { chunks: ['c', 'l', 'o', 'th', 'e', 's'], silent: [4] },
  interesting: { chunks: ['i', 'n', 't', 'e', 'r', 'e', 's', 't', 'ing'], silent: [3] }
};

const SILENT_TAIL = new Set(['e']);

// 允许单独成块、标成「不发声」的哑字母（should 的 l、guide 的 u、straight 的 gh…）
// 只收英语里真会不发音的字母，避免 DP 拿"哑块"去掩盖读音不规则
const SILENT_LETTERS = new Set(['l', 'u', 'h', 'w', 't', 'b', 'k', 'n', 'd', 'g', 's', 'a', 'o', 'i', 'e', 'gh', 'mb']);

// CMUdict 是美音词典，这 9 条英式拼写 / 复合词查不到，手工补音标（ARPAbet）
const MANUAL_PHON = {
  colour: 'K AH1 L ER0',
  colourful: 'K AH1 L ER0 F AH L',
  yoghurt: 'Y OW1 G ER0 T',
  maths: 'M AE1 TH S',
  schoolbag: 'S K UW1 L B AE2 G',
  mooncake: 'M UW1 N K EY2 K',
  zookeeper: 'Z UW1 K IY2 P ER0',
  dogsled: 'D AO1 G S L EH2 D',
  snorkelling: 'S N AO1 R K AH0 L IH0 NG'
};

function loadCmu() {
  const file = path.join(__dirname, 'cmudict.0.7a');
  const map = new Map();
  fs.readFileSync(file, 'utf8').split('\n').forEach((l) => {
    if (!l || l[0] === '#') return;
    const p = l.split('  ');
    if (p.length < 2) return;
    const w = p[0].toLowerCase().replace(/\(\d\)$/, '');
    if (!map.has(w)) map.set(w, p[1].trim().split(/\s+/));
  });
  return map;
}

const strip = (ph) => ph.replace(/\d/g, '');

// 主对齐：返回 { chunks, phon, silent } 或 { error }
function align(word, phones) {
  const w = String(word || '').toLowerCase();

  // 人工表优先（哑字母词，DP 容易给出"合法但离谱"的解）
  const man = MANUAL_SPLIT[w];
  if (man) {
    const silentSet = new Set(man.silent || []);
    return {
      chunks: man.chunks.slice(),
      parts: man.chunks.map((s, i) => ({ s, ph: silentSet.has(i) ? [] : null, silent: silentSet.has(i) })),
      silent: (man.silent || []).slice(),
      manual: true
    };
  }

  const P = phones.map(strip);
  const n = w.length;
  const m = P.length;

  // 候选块：正常块（一块对齐一段音素）+ 词尾哑 e（零音，并入前一块）
  const cands = [];
  for (let i = 0; i < n; i++) {
    for (let len = 1; len <= BLOCK_MAXLEN && i + len <= n; len++) {
      const s = w.slice(i, i + len);
      const seqs = G2P[s];
      if (!seqs) continue;
      if (NO_AUDIO.has(s)) continue;
      seqs.forEach((ph) => cands.push({ i, len, s, ph, cost: 1, silent: false }));
    }
    // 词尾哑 e：并入前块
    if (SILENT_TAIL.has(w[i]) && i === n - 1 && i > 0) {
      cands.push({ i, len: 1, s: 'e', ph: [], cost: 1, silent: true, tail: true });
    }
  }

  // dp[i][j] = 最小代价；回溯用 prev
  const INF = 1e9;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
  const prev = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  dp[0][0] = 0;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= m; j++) {
      if (dp[i][j] === INF) continue;
      cands.forEach((c) => {
        if (c.i !== i) return;
        if (j + c.ph.length > m) return;
        let ok = true;
        for (let k = 0; k < c.ph.length; k++) {
          if (P[j + k] !== c.ph[k]) { ok = false; break; }
        }
        if (!ok) return;
        const ni = i + c.len;
        const nj = j + c.ph.length;
        const cost = dp[i][j] + c.cost;
        if (cost < dp[ni][nj]) {
          dp[ni][nj] = cost;
          prev[ni][nj] = { i, j, s: c.s, ph: c.ph, silent: !!c.silent, tail: !!c.tail };
        }
      });
    }
  }

  if (dp[n][m] === INF) return { error: '音素对不齐' };

  const parts = [];
  let ci = n, cj = m;
  while (ci > 0 || cj > 0) {
    const p = prev[ci][cj];
    if (!p) return { error: '回溯失败' };
    parts.unshift({ s: p.s, ph: p.ph, silent: p.silent, tail: p.tail });
    ci = p.i; cj = p.j;
  }

  // 词尾哑 e 并进前一块（保持 cake → c·a·ke）；其余哑字母单独成块并标 silent
  const merged = [];
  parts.forEach((p) => {
    if (p.silent && p.tail && merged.length) {
      merged[merged.length - 1].s += p.s;
      return;                                  // 词尾哑 e 并进去就好，整块仍然发声（cake 的 ke）
    }
    merged.push({ s: p.s, ph: p.ph, silent: !!p.silent });
  });

  return {
    chunks: merged.map((x) => x.s),
    parts: merged,
    silent: merged.map((x, i) => (x.silent ? i : -1)).filter((i) => i >= 0)
  };
}

module.exports = { align, G2P };

// ---------------- CLI ----------------
if (require.main === module) {
  const cmu = loadCmu();
  const phonesOf = (w) => {
    const p = cmu.get(w);
    if (p) return p;
    const man = MANUAL_PHON[w];
    return man ? man.split(/\s+/) : null;
  };
  const table = require(path.join(ROOT, 'tools/grapheme/split-table.json'));
  const target = table.filter((r) => r.mode === 'grapheme' || r.mode === 'grapheme-exc');

  let ok = 0, noCmu = 0, fail = 0;
  const fails = [];
  const changed = [];
  target.forEach((r) => {
    const en = String(r.en || '').toLowerCase();
    const ph = phonesOf(en);
    if (!ph) { noCmu += 1; fails.push(en + ' :: 无音标'); return; }
    const a = align(en, ph);
    if (a.error) { fail += 1; fails.push(en + ' :: ' + a.error + '  [' + ph.join(' ') + ']  旧=' + r.chunks.join('·')); return; }
    ok += 1;
    if (a.chunks.join('·') !== r.chunks.join('·')) changed.push(en + ': ' + r.chunks.join('·') + ' → ' + a.chunks.join('·'));
  });

  console.log('可切分词      :', target.length);
  console.log('  对齐成功    :', ok, '(' + (ok / target.length * 100).toFixed(1) + '%)');
  console.log('  无音标      :', noCmu);
  console.log('  对不齐      :', fail);
  console.log('  切法与旧版不同:', changed.length);

  if (process.argv.includes('--emit')) {
    const out = {};
    target.forEach((r) => {
      const en = String(r.en || '').toLowerCase();
      const ph = phonesOf(en);
      if (!ph) { out[en] = { ok: false, why: '无音标', chunks: r.chunks }; return; }
      const a = align(en, ph);
      if (a.error) { out[en] = { ok: false, why: a.error, chunks: r.chunks }; return; }
      out[en] = { ok: true, chunks: a.chunks, phon: a.parts.map((p) => p.ph || []), silent: a.silent, manual: !!a.manual };
    });
    const p = path.join(__dirname, 'align-table.json');
    fs.writeFileSync(p, JSON.stringify(out, null, 0), 'utf8');

    // 统计新切分里出现的多字母块，看哪些还没有音频
    const { READY } = require(path.join(ROOT, 'data/phoneme_audio'));
    const ready = new Set(READY.map((x) => String(x).toLowerCase()));
    const need = new Set();
    Object.keys(out).forEach((w) => {
      if (!out[w].ok) return;
      out[w].chunks.forEach((c) => {
        if (c.length === 1) return;
        if (c[0] === c[1] && c.length === 2) return;      // 双写复用字母音
        if (!ready.has(c)) need.add(c);
      });
    });
    console.log('  新切分缺音频块:', Array.from(need).sort().join(' ') || '(无)');
    console.log('  已写入 tools/grapheme/align-table.json');
  }
  if (process.argv.includes('--list')) {
    console.log('\n--- 对不齐 ---');
    fails.slice(0, 120).forEach((x) => console.log('  ' + x));
    console.log('\n--- 有变化（前 80）---');
    changed.slice(0, 80).forEach((x) => console.log('  ' + x));
  }
}
