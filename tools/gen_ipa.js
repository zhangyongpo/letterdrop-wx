// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/gen_ipa.js
// 从 tools/grapheme/cmudict.0.7a（ARPAbet 美音）转出英式音标，生成 data/ipa.js。
// 只给「查词典」页显示用，不参与拼读判定。
//
//   node tools/gen_ipa.js            生成 data/ipa.js
//   node tools/gen_ipa.js --miss     只打印没转出来的词（写 tools/ipa_overrides.json 用）
//
// 转换口径（英式，教材音标风格）：
//   · /ɒ/ 由 AA/AA0 在闭音节给（cmudict 本身分不出 ɑː/ɒ，多数教材词 AA→ɒ，father/class 类走 overrides）
//   · 词尾 r 脱落（father → /ˈfɑːðə/），r 后接元音时保留（hero → /ˈhɪərəʊ/）
//   · ER1→ɜː、ER0→ə；IH+r→ɪə；EH+r→eə；UH+r→ʊə；AA+r→ɑː；AO+r→ɔː
//   · 重音：1→ˈ、2→ˌ，标在音节前
//   · AH1→ʌ、AH0→ə、OW→əʊ、EH→e（教材写法，不用 ɛ）

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CMU = path.join(ROOT, 'tools/grapheme/cmudict.0.7a');
const OUT = path.join(ROOT, 'data/ipa.js');
const OVER = path.join(ROOT, 'tools/ipa_overrides.json');

const VOWEL = {
  AA: 'ɑː', AE: 'æ', AH: 'ʌ', AO: 'ɔː', AW: 'aʊ', AY: 'aɪ',
  EH: 'e', ER: 'ɜː', EY: 'eɪ', IH: 'ɪ', IY: 'iː', OW: 'əʊ',
  OY: 'ɔɪ', UH: 'ʊ', UW: 'uː'
};
const CONS = {
  B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'dʒ',
  K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'r', S: 's',
  SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ'
};
// 可以作为音节首的双辅音（保簇），其余两个辅音之间切开
const ONSET2 = new Set([
  'pl', 'pr', 'bl', 'br', 'tr', 'dr', 'kl', 'kr', 'ɡl', 'ɡr', 'fl', 'fr',
  'θr', 'ʃr', 'sp', 'st', 'sk', 'sm', 'sn', 'sl', 'sw', 'tw', 'kw', 'dj',
  'hj', 'pj', 'bj', 'kj', 'ɡw', 'pl', 'kj'
]);
// 短语里的弱读形式（教材音标写法）
const WEAK = {
  a: 'ə', an: 'ən', the: 'ðə', of: 'əv', to: 'tə', and: 'ənd', or: 'ə',
  for: 'fə', from: 'frəm', at: 'ət', as: 'əz', than: 'ðən', me: 'mi',
  be: 'bi', is: 'ɪz', are: 'ə', am: 'əm', was: 'wəz', were: 'wə',
  you: 'ju', your: 'jə', can: 'kən', some: 'səm', us: 'əs', them: 'ðəm'
};

// 短语里不承载主重音的功能词
const FUNCTION = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'from', 'with', 'and', 'or', 'but',
  'my', 'your', 'his', 'her', 'its', 'our', 'their', 'me', 'you', 'him', 'them', 'us',
  'is', 'are', 'am', 'be', 'was', 'were', 'can', 'could', 'do', 'does', 'did', 'will', 'would',
  'have', 'has', 'not', 'this', 'that', 'these', 'those', 'as', 'than', 'so', 'some', 'any', 'very'
]);

// 英式拼写 → cmudict 的美式拼写
const SPELL = {
  colour: 'color', colours: 'colors', colourful: 'colorful', favourite: 'favorite', favourites: 'favorites',
  centre: 'center', theatre: 'theater', metre: 'meter', litre: 'liter', programme: 'program',
  realise: 'realize', practise: 'practice', organise: 'organize', apologise: 'apologize',
  travelling: 'traveling', travelled: 'traveled', jewellery: 'jewelry', neighbour: 'neighbor',
  neighbours: 'neighbors', neighbourhood: 'neighborhood', behaviour: 'behavior', labour: 'labor',
  honour: 'honor', mum: 'mum', grey: 'gray', aeroplane: 'airplane', pyjamas: 'pajamas',
  dialogue: 'dialog', catalogue: 'catalog', cheque: 'check', kerb: 'curb', tyre: 'tire',
  litre2: 'liter', math: 'math', maths: 'math', kilogramme: 'kilogram', kilometre: 'kilometer',
  centimetre: 'centimeter', millimetre: 'millimeter', moustache: 'mustache'
};

function loadDict() {
  const map = new Map();
  const lines = fs.readFileSync(CMU, 'utf8').split(/\r?\n/);
  lines.forEach((line) => {
    if (!line || line.startsWith(';;;')) return;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) return;
    const raw = parts[0].replace(/\(\d+\)$/, '').toLowerCase();
    if (!/^[a-z'.-]+$/.test(raw)) return;
    if (map.has(raw)) return; // 只取第一个读音（常用读法）
    map.set(raw, parts.slice(1));
  });
  return map;
}

// ARPAbet 音素 → { sym, stress, vowel }
function toTokens(phons) {
  const out = [];
  phons.forEach((p) => {
    const m = /^([A-Z]+)([012])?$/.exec(p);
    if (!m) return;
    const base = m[1];
    const stress = m[2] === undefined ? -1 : Number(m[2]);
    if (VOWEL[base]) out.push({ sym: VOWEL[base], vowel: true, stress: stress, base: base });
    else if (CONS[base]) out.push({ sym: CONS[base], vowel: false, stress: -1, base: base });
  });
  return out;
}

// 元音 + 词尾 r 的英式化（r 脱落 / 变双元音）
function britishize(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t.vowel) { out.push(t); continue; }
    const next = tokens[i + 1];
    const nextIsVowel = next && next.vowel;
    if (t.base === 'ER') {
      t.sym = t.stress === 0 ? 'ə' : 'ɜː';
      // ER 后接元音时补一个 r 做下一音节首音（hero /ˈhɪərəʊ/）
      out.push(t);
      if (nextIsVowel) out.push({ sym: 'r', vowel: false, stress: -1, base: 'R' });
      continue;
    }
    if (next && !next.vowel && next.base === 'R') {
      const after = tokens[i + 2];
      const rIsCoda = !(after && after.vowel);
      if (after && after.vowel) {   // 元音之间的 r 仍做下一音节首音，本元音走短音（orange /ˈɒrɪndʒ/、sorry /ˈsɒri/）
        if (t.base === 'AO' || t.base === 'AA') { t.sym = 'ɒ'; t.mergedR = true; }
      }
      if (rIsCoda) {
        const pair = t.base + '+R';
        if (pair === 'AA+R') t.sym = 'ɑː';
        else if (pair === 'AO+R') t.sym = 'ɔː';
        else if (pair === 'IH+R' || pair === 'IY+R') t.sym = 'ɪə';
        else if (pair === 'EH+R') t.sym = 'eə';
        else if (pair === 'UH+R') t.sym = 'ʊə';
        else if (pair === 'AH+R') { t.sym = t.stress === 0 ? 'ə' : 'ɜː'; }
        else if (pair === 'AW+R') t.sym = 'aʊə';
        else if (pair === 'OY+R') t.sym = 'ɔɪə';
        t.mergedR = true;   // 已按「元音+r」定好音值，后面不再按闭音节改
        out.push(t);
        i++; // 吃掉被并掉的 r
        continue;
      }
    }
    if (t.base === 'AH' && t.stress === 0) t.sym = 'ə';
    if (t.base === 'ER' && t.stress !== 0 && next && next.vowel) { t.sym = 'ʌ'; t.mergedR = true; }  // hurry /ˈhʌri/
    // 英式 ɑː / ɒ / ɔː：看元音后面紧跟的那个辅音，跟音节边界无关
    if (!t.mergedR && (t.base === 'AA' || t.base === 'AO')) {
      const nx = next && !next.vowel ? next.sym : '';
      if (t.base === 'AA') t.sym = (!nx || /^(r|f|θ|ð|n)/.test(nx)) ? 'ɑː' : 'ɒ';
      else t.sym = (!nx || nx === 'l' || nx === 'r') ? 'ɔː' : 'ɒ';
    }
    out.push(t);
  }
  return out;
}

function syllabify(tokens) {
  const vIdx = [];
  tokens.forEach((t, i) => { if (t.vowel) vIdx.push(i); });
  if (!vIdx.length) return [tokens];
  const syls = [];
  let start = 0;
  for (let k = 0; k < vIdx.length; k++) {
    const v = vIdx[k];
    const nextV = k + 1 < vIdx.length ? vIdx[k + 1] : tokens.length;
    // 本音节范围 [start, end)：到下一个元音前的辅音群为止
    let end;
    if (k + 1 < vIdx.length) {
      const run = tokens.slice(v + 1, nextV); // 元音后的辅音群
      let take = 1;                            // 默认咬一个辅音给下个音节
      if (run.length === 0) take = 0;
      else if (run.length === 1) take = 1;
      else {
        const two = (run[run.length - 2].sym + run[run.length - 1].sym);
        if (ONSET2.has(two)) take = 2;
        else take = 1;
      }
      end = nextV - take;
      if (end <= v) end = v + 1;
    } else {
      end = tokens.length;
    }
    syls.push(tokens.slice(start, end));
    start = end;
  }
  if (start < tokens.length) syls[syls.length - 1] = syls[syls.length - 1].concat(tokens.slice(start));
  return syls;
}

function toIpa(phons) {
  const syls = syllabify(britishize(toTokens(phons)));
  let s = '';
  syls.forEach((syl) => {
    const v = syl.find((t) => t.vowel);
    if (v && v.base === 'IY' && v.stress === 0) v.sym = 'i'; // happy 的 -y / -i 读短 i
    // 只标主重音；单音节词在 finalize 里再去掉
    const mark = v && v.stress === 1 ? 'ˈ' : '';
    s += mark + syl.map((t) => t.sym).join('');
  });
  return s;
}

const NUCLEI = /[ɑæʌɔɒeiouɜəɪʊ]|eɪ|aɪ|ɔɪ|əʊ|aʊ|ɪə|eə|ʊə/g;
function nucleiCount(s) {
  const str = String(s).replace(/[ˈˌ]/g, '').replace(/aʊə|əʊə|aɪə|ɔɪə/g, 'V');
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (!/[ɑæʌɔɒeiouɜəɪʊ]/.test(c)) continue;
    n++;
    if (/^(eɪ|aɪ|ɔɪ|əʊ|aʊ|ɪə|eə|ʊə)$/.test(c + (str[i + 1] || ''))) i++;
  }
  return n;
}

// 单音节不标重音；多音节必须有一个 ˈ（没有就补在开头）
function finalize(ipa) {
  let s = String(ipa).replace(/ˌ/g, '');
  const n = nucleiCount(s);
  if (n <= 1) return s.replace(/ˈ/g, '');
  if (s.indexOf('ˈ') < 0) s = 'ˈ' + s;
  return s;
}

function lookup(word, dict) {
  const w = word.toLowerCase();
  if (dict.has(w)) return toIpa(dict.get(w));
  const alt = SPELL[w];
  if (alt && dict.has(alt)) return toIpa(dict.get(alt));
  // 常见变形：复数 / 过去式 / ing
  const cands = [];
  if (w.endsWith('ies')) cands.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) cands.push(w.slice(0, -2));
  if (w.endsWith('s')) cands.push(w.slice(0, -1));
  if (w.endsWith('ing')) cands.push(w.slice(0, -3), w.slice(0, -3) + 'e');
  if (w.endsWith('ed')) cands.push(w.slice(0, -2), w.slice(0, -1));
  if (/([bcdfgklmnprstvz])\1/.test(w)) cands.push(w.replace(/([bcdfgklmnprstvz])\1/, '$1'));
  for (const c of cands) {
    if (dict.has(c)) return toIpa(dict.get(c));
  }
  return null;
}

function convert(text, dict, overrides) {
  const key = text.toLowerCase();
  if (overrides[key]) return overrides[key];
  // 短语：逐词转，空格保留
  const parts = String(text).split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    const out = [];
    for (const p of parts) {
      let r = token(p, dict, overrides);
      if (r === null) return null;
      const w = p.toLowerCase().replace(/[^a-z']/g, '');
      if (WEAK[w]) r = WEAK[w];            // 短语里 a / the / of / to 这些走弱读
      out.push(r.replace(/ˌ/g, ''));
    }
    // 主重音落在最后一个实词上；多音节词保留自己的重音，单音节实词在这里补 ˈ
    let at = -1;
    for (let i = 0; i < parts.length; i++) {
      const w = parts[i].toLowerCase().replace(/[^a-z'-]/g, '');
      if (!FUNCTION.has(w)) at = i;
    }
    if (at < 0) at = parts.length - 1;
    if (out[at].indexOf('ˈ') < 0) out[at] = 'ˈ' + out[at];
    return out.join(' ');
  }
  return token(parts[0] || '', dict, overrides);
}

function token(t, dict, overrides) {
  const low = t.toLowerCase();
  if (overrides[low]) return overrides[low];
  if (dict.has(low)) return finalize(toIpa(dict.get(low)));
  // 连字符：T-shirt → tiː-ʃɜːt
  if (low.includes('-')) {
    const segs = low.split('-');
    const ipa = segs.map((s) => token(s, dict, overrides));
    if (ipa.some((x) => x === null)) return null;
    return finalize(ipa.join('-'));
  }
  const direct = lookup(low, dict);
  if (direct) return finalize(direct);
  // 合成词：从长到短找两段都能转的切点（schoolbag / zookeeper / playground）
  for (let i = low.length - 2; i >= 2; i--) {
    const a = low.slice(0, i), b = low.slice(i);
    const ia = lookup(a, dict), ib = lookup(b, dict);
    if (ia && ib) return finalize(ia + ib.replace(/[ˈˌ]/g, ''));
  }
  return null;
}

function main() {
  const dict = loadDict();
  const overrides = fs.existsSync(OVER) ? JSON.parse(fs.readFileSync(OVER, 'utf8')) : {};
  const { BOOKS, GRADES_JOININ, GRADES_PEP } = require(path.join(ROOT, 'data/book_index.js'));
  const { BOOKS_PEP } = require(path.join(ROOT, 'data/words_pep.js'));

  const words = [];
  const seen = new Set();
  const push = (b) => {
    (b.chapters || []).forEach((c) => (c.words || []).forEach((w) => {
      const t = String(w.en || '').trim();
      if (!t) return;
      const k = t.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      words.push(t);
    }));
  };
  GRADES_JOININ.forEach((g) => { if (BOOKS[g.id]) push(BOOKS[g.id]); });
  GRADES_PEP.forEach((g) => { if (BOOKS_PEP[g.id]) push(BOOKS_PEP[g.id]); });

  const IPA = {};
  const miss = [];
  words.forEach((w) => {
    const ipa = convert(w, dict, overrides);
    if (!ipa) { miss.push(w); return; }
    IPA[w.toLowerCase()] = '/' + ipa + '/';
  });

  if (process.argv.includes('--miss')) {
    console.log('共 ' + words.length + ' 词，未转出 ' + miss.length + ' 条：');
    console.log(miss.join('\n'));
    return;
  }

  const head = '// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0\n' +
    '// data/ipa.js\n' +
    '// ⚠️ 自动生成，请勿手改：node tools/gen_ipa.js（人工修正写 tools/ipa_overrides.json）\n' +
    '// 英式音标，仅查词典页展示用；键为小写词条。' +
    '共 ' + Object.keys(IPA).length + ' 条，未覆盖 ' + miss.length + ' 条。\n';
  const body = 'module.exports = ' + JSON.stringify(IPA, null, 0) + ';\n';
  fs.writeFileSync(OUT, head + body, 'utf8');
  console.log('已写入 data/ipa.js：' + Object.keys(IPA).length + ' 条（未覆盖 ' + miss.length + ' 条）');
  if (miss.length) console.log('未覆盖：' + miss.join(' | '));
}

main();











