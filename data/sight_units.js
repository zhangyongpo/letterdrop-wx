// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/sight_units.js
// 「认读体」切分表：整体认读的 97 个词，每个词切成 1–4 个认读体。
// 认读体不是音素，也不是普通音节，而是「一眼认下来、整块记住」的字母组：
//   two  → t + wo         （wo 读 /uː/，只有这个词这样，只能整块记）
//   what → wh + at        （wh 在这里读 /w/，不是 /hw/）
//   chocolate → cho + co + late
// 结构和字母表/音图表并列：一条认读体 = 一块字母 + 它在这个词里的读音（IPA）。
// 纯数据，不碰平台 API；tools/check_sight.js 会核对「拼回去等于原词」。

const SPLIT = {
  another: [['a', 'ə'], ['no', 'nʌ'], ['ther', 'ðə']],
  answer: [['an', 'ɑːn'], ['sw', 's'], ['er', 'ə']],
  any: [['a', 'e'], ['ny', 'ni']],
  autumn: [['au', 'ɔː'], ['tu', 'tə'], ['mn', 'm']],
  be: [['b', 'b'], ['e', 'iː']],
  behind: [['be', 'bɪ'], ['hind', 'haɪnd']],
  bookshelf: [['book', 'bʊk'], ['shelf', 'ʃelf']],
  bookshop: [['book', 'bʊk'], ['shop', 'ʃɒp']],
  brother: [['bro', 'brʌ'], ['ther', 'ðə']],
  busy: [['bu', 'bɪ'], ['sy', 'zi']],
  children: [['chil', 'tʃɪl'], ['dren', 'drən']],
  chinese: [['chi', 'tʃaɪ'], ['ne', 'niː'], ['se', 'z']],
  chocolate: [['cho', 'tʃɒ'], ['co', 'kə'], ['la', 'lə'], ['te', 't']],
  cinema: [['ci', 'sɪ'], ['ne', 'nə'], ['ma', 'mə']],
  city: [['ci', 'sɪ'], ['ty', 'ti']],
  climb: [['cli', 'klaɪ'], ['mb', 'm']],
  cold: [['co', 'kəʊ'], ['ld', 'ld']],
  come: [['co', 'kʌ'], ['me', 'm']],
  do: [['d', 'd'], ['o', 'uː']],
  every: [['ev', 'ev'], ['ery', 'ri']],
  buy: [['buy', 'baɪ']],
  guy: [['guy', 'ɡaɪ']],
  everybody: [['ev', 'ev'], ['ery', 'əri'], ['bo', 'bɒ'], ['dy', 'di']],
  everyone: [['ev', 'ev'], ['ery', 'ri'], ['one', 'wʌn']],
  eye: [['eye', 'aɪ']],
  favourite: [['fa', 'feɪ'], ['vou', 'və'], ['ri', 'rɪ'], ['te', 't']],
  find: [['fi', 'faɪ'], ['nd', 'nd']],
  front: [['fro', 'frʌ'], ['nt', 'nt']],
  go: [['g', 'ɡ'], ['o', 'əʊ']],
  gold: [['go', 'ɡəʊ'], ['ld', 'ld']],
  guess: [['gue', 'ɡe'], ['ss', 's']],
  half: [['ha', 'hɑː'], ['lf', 'f']],
  have: [['ha', 'hæ'], ['ve', 'v']],
  he: [['h', 'h'], ['e', 'iː']],
  here: [['he', 'hɪə'], ['re', '']],
  hi: [['h', 'h'], ['i', 'aɪ']],
  hold: [['ho', 'həʊ'], ['ld', 'ld']],
  hour: [['hou', 'aʊə'], ['r', '']],
  how: [['ho', 'haʊ'], ['w', '']],
  ice: [['i', 'aɪ'], ['ce', 's']],
  island: [['is', 'aɪ'], ['land', 'lənd']],
  kind: [['ki', 'kaɪ'], ['nd', 'nd']],
  listen: [['li', 'lɪ'], ['sten', 'sən']],
  love: [['lo', 'lʌ'], ['ve', 'v']],
  magic: [['ma', 'mæ'], ['gic', 'dʒɪk']],
  many: [['ma', 'me'], ['ny', 'ni']],
  me: [['m', 'm'], ['e', 'iː']],
  money: [['mo', 'mʌ'], ['ney', 'ni']],
  monkey: [['mon', 'mʌŋ'], ['key', 'ki']],
  month: [['mon', 'mʌn'], ['th', 'θ']],
  mother: [['mo', 'mʌ'], ['ther', 'ðə']],
  my: [['m', 'm'], ['y', 'aɪ']],
  no: [['n', 'n'], ['o', 'əʊ']],
  number: [['num', 'nʌm'], ['ber', 'bə']],
  of: [['o', 'ɒ'], ['f', 'v']],
  often: [['of', 'ɒf'], ['ten', 'ən']],
  old: [['o', 'əʊ'], ['ld', 'ld']],
  one: [['one', 'wʌn']],
  orange: [['or', 'ɒr'], ['an', 'æn'], ['ge', 'dʒ']],
  other: [['o', 'ʌ'], ['ther', 'ðə']],
  pencil: [['pen', 'pen'], ['cil', 'sl']],
  please: [['plea', 'pliː'], ['se', 'z']],
  science: [['sci', 'saɪ'], ['en', 'en'], ['ce', 's']],
  scientist: [['sci', 'saɪ'], ['en', 'ən'], ['tist', 'tɪst']],
  she: [['sh', 'ʃ'], ['e', 'iː']],
  so: [['s', 's'], ['o', 'əʊ']],
  some: [['so', 'sʌ'], ['me', 'm']],
  sugar: [['su', 'ʃʊ'], ['gar', 'ɡə']],
  sure: [['su', 'ʃʊə'], ['re', '']],
  that: [['th', 'ð'], ['at', 'æt']],
  the: [['th', 'ð'], ['e', 'ə']],
  their: [['th', 'ð'], ['eir', 'eə']],
  them: [['th', 'ð'], ['em', 'em']],
  there: [['th', 'ð'], ['ere', 'eə']],
  these: [['th', 'ð'], ['e', 'iː'], ['se', 'z']],
  they: [['th', 'ð'], ['ey', 'eɪ']],
  this: [['th', 'ð'], ['is', 'ɪs']],
  tiger: [['ti', 'taɪ'], ['ger', 'ɡə']],
  to: [['t', 't'], ['o', 'uː']],
  two: [['t', 't'], ['wo', 'uː']],
  very: [['ve', 've'], ['ry', 'ri']],
  want: [['wan', 'wɒn'], ['t', 't']],
  wash: [['wa', 'wɒ'], ['sh', 'ʃ']],
  watch: [['wa', 'wɒ'], ['tch', 'tʃ']],
  water: [['wa', 'wɔː'], ['ter', 'tə']],
  we: [['w', 'w'], ['e', 'iː']],
  what: [['wh', 'w'], ['at', 'ɒt']],
  when: [['wh', 'w'], ['en', 'en']],
  where: [['wh', 'w'], ['ere', 'eə']],
  who: [['wh', 'h'], ['o', 'uː']],
  whose: [['wh', 'h'], ['o', 'uː'], ['se', 'z']],
  why: [['wh', 'w'], ['y', 'aɪ']],
  wind: [['wi', 'wɪ'], ['nd', 'nd']],
  woman: [['wo', 'wʊ'], ['man', 'mən']],
  you: [['y', 'j'], ['ou', 'uː']],
  your: [['y', 'j'], ['our', 'ɔː']],
  yours: [['y', 'j'], ['ours', 'ɔːz']]
};

// 哑块：该词里「不发声」的块下标（认读模式下单独隔离显示，点它不播音）。
// 这里只收人工表里的词；音图可切词的哑块由 tools/gen_block_units.js 写进 data/block_units.js。
const SILENT = {
  here: [1],
  hour: [1],
  how: [1],
  sure: [1],
};

module.exports = { SPLIT, SILENT };




