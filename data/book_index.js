// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// data/book_index.js
// 词库总索引：把 12 册教材（外研剑桥 Join In 六册 + 人教 PEP 六册，均为三年级起点）
// 统一编号，供 game.js 做年级切换、供 tools/dump_audio_words.js 生成发音清单。
//
// 每册对应一个音频分包（见 game.json 的 subpackages）：
//   g3  -> /subpackages/g3/audio/words/<slug>.mp3    三上
//   g3b -> /subpackages/g3b/audio/words/<slug>.mp3   三下
//   g4  ... g6 同理；人教用 p 前缀：p3 / p3b / p4 / p4b / p5 / p6
// 分包只放发音 mp3（32kHz / 32kbps 单声道 MPEG-1 Layer III）；
// 词表 JS 体积极小，留在主包，保证首启即可显示章节列表。
//
// ⚠️ 五下/六下（2027 春新版）教材词汇表尚未公开，暂未收录；
//    网上流传的五下/六下词表均属 2013 审定旧版，已单独存于
//    data/words_b56_legacy.js（不接入游戏），切勿直接加进 BOOKS/GRADES。

const { BOOK } = require('./words');
const { BOOKS_456 } = require('./words_g456');
const { BOOKS_B34 } = require('./words_b34');
const { BOOKS_PEP } = require('./words_pep');   // 人教 PEP 六册（2024 修订版）

const BOOKS = {
  g3: BOOK,
  g3b: BOOKS_B34.g3b,
  g4: BOOKS_456.g4,
  g4b: BOOKS_B34.g4b,
  g5: BOOKS_456.g5,
  g6: BOOKS_456.g6,
  // 人教 PEP：id 用 p 前缀，避免与上面六册撞名
  p3: BOOKS_PEP.p3,
  p3b: BOOKS_PEP.p3b,
  p4: BOOKS_PEP.p4,
  p4b: BOOKS_PEP.p4b,
  p5: BOOKS_PEP.p5,
  p6: BOOKS_PEP.p6
};

// 年级卡片顺序、显示名与分包名（name 必须与 game.json 的 subpackages.name 一致）
const GRADES_JOININ = [
  { id: 'g3',  title: '三年级上册', sub: 'Join In · 2024 秋版', pkg: 'g3' },
  { id: 'g3b', title: '三年级下册', sub: 'Join In · 2025 春版', pkg: 'g3b' },
  { id: 'g4',  title: '四年级上册', sub: 'Join In · 2025 秋版', pkg: 'g4' },
  { id: 'g4b', title: '四年级下册', sub: 'Join In · 2026 春版', pkg: 'g4b' },
  { id: 'g5',  title: '五年级上册', sub: 'Join In · 2026 秋版', pkg: 'g5' },
  { id: 'g6',  title: '六年级上册', sub: 'Join In · 2026 秋版', pkg: 'g6' }
];

// 人教 PEP 六册：新版按 2024 秋（三上）起逐年推进，五下 / 六下新版尚未公布。
// 本版只给三上 / 四上配了发音，其余四册 noAudio:true —— 不建分包、进册不下载，
// 喇叭走逐字母拼读兜底（audio.js → notifyFallback），词表与词典照常可用。
const GRADES_PEP = [
  { id: 'p3',  title: '三年级上册', sub: 'PEP · 2024 秋版', pkg: 'p3' },
  { id: 'p3b', title: '三年级下册', sub: 'PEP · 2025 春版', pkg: 'p3b' },
  { id: 'p4',  title: '四年级上册', sub: 'PEP · 2025 秋版', pkg: 'p4' },
  { id: 'p4b', title: '四年级下册', sub: 'PEP · 2026 春版', pkg: 'p4b' },
  { id: 'p5',  title: '五年级上册', sub: 'PEP · 2026 秋版', pkg: 'p5' },
  { id: 'p6',  title: '六年级上册', sub: 'PEP · 2027 秋版', pkg: 'p6' }
];

const GRADES = GRADES_JOININ;

// 词条 -> 音频文件名。纯单词保持小写；空格转下划线、撇号去掉
// （如 two o'clock -> two_oclock，避免包内路径出现特殊字符）；
// 连字符（如 ping-pong / T-shirt -> t-shirt）保留。
function slug(word) {
  return String(word || '')
    .trim()
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/\s+/g, '_');
}

// 某册需要发音的全部词条：{ slug: 原始英文文本 }
// 包含短语（查阅页小喇叭用），拼写练习仍由 game.js 过滤掉含非字母的词条。
function audioWordsFor(gradeId) {
  const book = BOOKS[gradeId];
  const map = {};
  if (!book) return map;
  book.chapters.forEach((ch) => {
    ch.words.forEach((w) => { map[slug(w.en)] = w.en; });
  });
  return map;
}

function audioWordsAll() {
  // 两套教材的全部册次（外研六册 + 人教六册）都要出清单：
  // 人教当前只给三上 / 四上配音，但清单是全量的，缺音频的册由 audio.js 走回退。
  const out = {};
  GRADES_JOININ.forEach((g) => { out[g.id] = audioWordsFor(g.id); });
  GRADES_PEP.forEach((g) => { out[g.id] = audioWordsFor(g.id); });
  return out;
}

function packageRoot(gradeId) {
  return '/subpackages/' + gradeId + '/audio/words/';
}

// 中文释义发音与英文同 slug，但单独放在 audio/cn/ 下，避免与英文清单混在一起
function cnPackageRoot(gradeId) {
  return '/subpackages/' + gradeId + '/audio/cn/';
}

module.exports = {
  BOOKS, GRADES, GRADES_JOININ, GRADES_PEP,
  slug, audioWordsFor, audioWordsAll, packageRoot, cnPackageRoot
};
