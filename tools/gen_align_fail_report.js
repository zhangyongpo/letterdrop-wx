// tools/gen_align_fail_report.js
// 生成「音素切分对不齐」的完整清单 → docs/align-fail-list.md
// 数据源：tools/grapheme/align-table.json（哪些没对上）、cmudict（音标）、data/block_units.js（是否在认读池）
// 用法：node tools/gen_align_fail_report.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const align = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/grapheme/align-table.json'), 'utf8'));
const { BLOCKS } = require(path.join(ROOT, 'data/block_units.js'));

const cmu = new Map();
fs.readFileSync(path.join(__dirname, 'grapheme/cmudict.0.7a'), 'utf8').split('\n').forEach((l) => {
  if (!l || l[0] === '#') return;
  const p = l.split('  ');
  if (p.length < 2) return;
  const w = p[0].toLowerCase().replace(/\(\d\)$/, '');
  if (!cmu.has(w)) cmu.set(w, p[1].trim());
});

// 归类与原因（人工判定，按「卡在哪」分组）
const GROUP = {
  'A 无音标': {
    colour: '英式拼写，CMUdict（美音）未收',
    colourful: '英式拼写 -our',
    yoghurt: '英式拼写',
    maths: '英式缩写',
    schoolbag: '复合词，词典未收',
    mooncake: '复合词，词典未收',
    zookeeper: '复合词，词典未收',
    dogsled: '复合词，词典未收',
    snorkelling: '英式双写，词典未收'
  },
  'B 哑字母（该字母不发音）': {
    should: 'l 不发音（ou 还读 /ʊ/）',
    could: 'l 不发音（ou 还读 /ʊ/）',
    walk: 'l 不发音，al 读 /ɔː/',
    talk: 'l 不发音，al 读 /ɔː/',
    aunt: 'u 不发音，au 读 /æ/',
    auntie: 'u 不发音',
    guide: 'u 不发音',
    biscuit: 'u 不发音，s 后 ui 读 /ɪ/',
    grandma: 'd 不发音（gran·ma）',
    wednesday: '中间 d、e 都不发音',
    lovely: '词中 e 不发音',
    leopard: 'o 不发音',
    skateboard: '词中 e 不发音',
    something: '词中 e 不发音',
    vegetable: '词中 e 不发音，a 弱读',
    evening: '第二个 e 不发音',
    nineteen: 'nine 变 nin，e 不发音',
    mountain: 'ai 弱读成 /ə/，i 基本不发音',
    straight: 'gh 不发音',
    clothes: 'e 不发音，th 读浊音 /ð/',
    hurricane: '末尾 a 不发音',
    interesting: '词中 e 不发音',
    restaurant: 'au 读 /ɒ/，末尾 a 不发音'
  },
  'C 读音不规则（字母在，音不对）': {
    blood: 'oo 读 /ʌ/',
    flood: 'oo 读 /ʌ/',
    friend: 'ie 读 /e/',
    friendly: 'ie 读 /e/',
    friendship: 'ie 读 /e/，sh 后连读',
    ocean: 'o 读 /oʊ/，cea 合成 /ʃə/',
    really: 'ea 读 /ɪə/',
    our: '整块读 /aʊər/，两个音压成一块',
    music: 'u 读 /juː/，s 读 /z/',
    musical: 'u 读 /juː/，s 读 /z/',
    museum: 'u 读 /juː/，s 读 /z/',
    cute: 'u 读 /juː/',
    use: 'u 读 /juː/，se 读 /s/',
    reuse: 're + use，u 读 /juː/',
    excited: 'x 读 /ks/，ed 读 /ɪd/ 还多一个 /ə/',
    excitedly: '同上，再加 -ly',
    question: 'tion 读 /tʃən/（不是 /ʃən/）',
    astronaut: '8 块 8 音但对不齐，au 读 /ɔː/',
    kangaroo: 'ng 读 /ŋg/，oo 读 /uː/',
    penguin: 'ng 读 /ŋg/，ui 读 /w/',
    sugary: 's 读 /ʃ/',
    usually: 's 读 /ʒ/，ua 弱读',
    centre: 'c 读 /s/，re 读 /ər/',
    thirty: 't 变闪音 /d/',
    diary: 'ar 读 /aɪər/',
    tired: 'ir 读 /aɪər/',
    fire: 're 读 /ər/',
    wildfire: 're 读 /ər/',
    firework: 're 读 /ər/',
    firefighter: 'fire 读 /faɪər/，跨块',
    hurry: 'u 读 /ɜːr/，rr 前不分音',
    worry: 'o 读 /ɜːr/',
    worried: 'o 读 /ɜːr/',
    arrive: 'a 读 /ə/，rr',
    around: 'a 读 /ə/',
    lunar: 'ar 弱读成 /ər/',
    polar: 'ar 弱读成 /ər/',
    carefully: 'care + ful + ly，音多一块',
    skateboarding: 'skate + board + ing，音多一块',
    laugh: 'augh 读 /æ/（不是 /ɔː/），gh 读 /f/',
    computer: 'u 读 /juː/，末尾 er 弱读',
    heart: 'ear 读 /ɑːr/（不是 /ɪə/）'
  },
  'D 星期与月份（弱读 + 重音）': {
    monday: '-day 弱读 /di/',
    tuesday: '-day 弱读 /di/，s 读 /z/',
    friday: '-day 弱读 /di/',
    saturday: '-day 弱读 /di/，中间 u 弱读',
    january: '重音 + ua 连读 /juːə/',
    february: 'r 脱落（/febjuəri/）',
    august: 'au 读 /ɔː/，u 读 /ə/'
  }
};

const rows = [];
Object.keys(GROUP).forEach((g) => {
  Object.keys(GROUP[g]).forEach((w) => {
    const a = align[w];
    if (!a || a.ok) return;
    rows.push({ g, w, why: GROUP[g][w], old: (a.chunks || []).join('·'), phon: cmu.get(w) || '—', pool: !!BLOCKS[w] });
  });
});

const fails = Object.keys(align).filter((w) => !align[w].ok);
const missing = fails.filter((w) => !rows.some((r) => r.w === w));
if (missing.length) console.log('还没归类的：' + missing.join(' '));

const md = [];
md.push('# 音素切分对不齐的词（' + fails.length + ' 条）');
md.push('');
md.push('> 由 `node tools/gen_align_fail_report.js` 生成；数据来自 `tools/grapheme/align-table.json` + CMUdict。');
md.push('> 「池」= 是否在「拼写 · 整体认读」词池里。这 ' + fails.length + ' 条**保留原来的音图切分**，没有被音素切分替换。');
md.push('');
Object.keys(GROUP).forEach((g) => {
  const list = rows.filter((r) => r.g === g);
  if (!list.length) return;
  md.push('## ' + g + '（' + list.length + '）');
  md.push('');
  md.push('| 词 | 现在的切法 | 音标 | 卡在哪 | 池 |');
  md.push('| --- | --- | --- | --- | --- |');
  list.forEach((r) => {
    md.push('| `' + r.w + '` | ' + r.old + ' | ' + r.phon + ' | ' + r.why + ' | ' + (r.pool ? '是' : '否') + ' |');
  });
  md.push('');
});

fs.writeFileSync(path.join(ROOT, 'docs/align-fail-list.md'), md.join('\n'), 'utf8');
console.log('已写入 docs/align-fail-list.md：' + rows.length + ' 条 / 共 ' + fails.length + ' 条未对齐');
