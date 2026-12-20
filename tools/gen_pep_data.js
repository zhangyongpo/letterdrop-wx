// tools/gen_pep_data.js
// 把 tools/pep_words.json（抓取结果）生成 data/words_pep.js。
// 结构对齐 data/words.js：每册 { title, chapters: [{id,name,en,words}], all }。
// 单元英文名取自人教社官网 xypep 目录页（pep.com.cn/zslth/yyptzy/xypep/<册>/），
// 与抓到的词表逐单元校对过（单元主题词都能对上）。
const fs = require('fs');
const path = require('path');

const RAW = require('./pep_words.json');

// 单元英文名（人教社官网 2024 修订版目录）
const UNIT_EN = {
  p3: ['Making friends', 'Different families', 'Amazing animals', 'Plants around us', 'The colourful world', 'Useful numbers'],
  p3b: ['Meeting new people', 'Expressing yourself', 'Learning better', 'Healthy food', 'Old toys', 'Numbers in life'],
  p4: ['Helping at home', 'My friends', 'Places we live in', 'Helping in the community', 'The weather and us', 'Changing for the seasons'],
  p4b: ['Numbers', 'Class rules', 'Family rules', 'Time for school', 'Going shopping', 'Farms and us', 'From farm to table'],
  p5: ['Different friends', 'My feelings', 'Work and play', 'Healthy habits', 'Food we eat', 'Nature and us'],
  p6: ['Amazing places', 'Getting together', 'Healthy life', 'Managing money well', 'Exploring space', 'Energy, nature and us']
};

// 各册出版信息（新版进度：三上 2024 秋 → 六上 2027 秋）
const META = {
  p3: 'PEP · 2024 秋版',
  p3b: 'PEP · 2025 春版',
  p4: 'PEP · 2025 秋版',
  p4b: 'PEP · 2026 春版',
  p5: 'PEP · 2026 秋版',
  p6: 'PEP · 2027 秋版'
};

// 四下的 Numbers 是正式单元前的复习页（数字 1–100），单独成一章，id 用 pre
// 四下第一个是 Numbers 复习块（不放 Unit 序号），其后才是 Unit 1…6；
// 其余五册都是 Unit 1…6。cid 与单元号严格对齐，跟外研的 u1…u6 保持一致。
function unitNoOf(bookId, index) {
  return bookId === 'p4b' ? index : index + 1;
}
function chapterId(bookId, index) {
  if (bookId === 'p4b' && index === 0) return 'pre';
  return 'u' + unitNoOf(bookId, index);
}

function esc(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// 抓取页面的文本里会残留 HTML 实体（如 o&#39;clock），入库前统一解码，
// 否则音频 slug、拼写判定、例句匹配全都会对不上。
function unent(s) {
  return String(s)
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

const out = [];
out.push('// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0');
out.push('// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。');
out.push('// data/words_pep.js');
out.push('// 人教 PEP（2024 修订版）六册单词表，按单元整理，含中文释义。');
out.push('// 词表来源：pinyingezi.cn 同步词表页（逐单元抓取，共 737 词），单元英文名取自人教社官网目录页。');
out.push('// 注意：五下 / 六下新版（2027 春起陆续启用）尚未公布，暂未收录；网上流传的两册词表均为 2013 旧版，');
out.push('//       与本文件的 2024 体系不是同一套，切勿直接并入。');
out.push('// 含空格的短语（如 good morning）不参与逐字母拼写，由 game.js 过滤，但释义保留供查词。');
out.push('');
out.push('const BOOKS_PEP = {};');
out.push('');

const ids = ['p3', 'p3b', 'p4', 'p4b', 'p5', 'p6'];
let grand = 0;
for (const id of ids) {
  const raw = RAW[id];
  const ens = UNIT_EN[id];
  if (!raw || !raw.units.length) throw new Error('missing ' + id);
  if (raw.units.length !== ens.length) throw new Error(id + ' 单元数不符: 抓取 ' + raw.units.length + ' / 命名 ' + ens.length);

  const chapNames = [];
  raw.units.forEach((u, i) => {
    const cid = chapterId(id, i, u.title);
    const varName = 'PEP_' + id.toUpperCase() + '_' + cid.toUpperCase();
    const isPre = cid === 'pre';
    const label = isPre ? 'Numbers（数字复习）' : ('Unit ' + unitNoOf(id, i) + ' · ' + ens[i]);
    out.push('const ' + varName + ' = [');
    let line = '  ';
    u.words.forEach((w, j) => {
      const item = "{ en: '" + esc(unent(w.en)) + "', cn: '" + esc(unent(w.cn)) + "' }";
      const piece = (j ? ', ' : '') + item;
      if (line.length + piece.length > 98) { out.push(line + ','); line = '  ' + item; }
      else line += piece;
    });
    if (line.trim()) out.push(line);
    out.push('];');
    out.push('');
    chapNames.push({ cid: cid, varName: varName, en: isPre ? 'Numbers' : ens[i], label: label, n: u.words.length });
    grand += u.words.length;
  });

  out.push('BOOKS_PEP.' + id + ' = {');
  out.push("  title: '" + raw.title + "',");
  out.push("  sub: '" + META[id] + "',");
  out.push('  chapters: [');
  chapNames.forEach((c) => {
    out.push("    { id: '" + c.cid + "', name: '" + esc(c.label) + "', en: '" + esc(c.en) + "', words: " + c.varName + ' },');
  });
  out.push('  ],');
  out.push("  all: { id: 'all', name: '全部单元', words: [].concat(" + chapNames.map((c) => c.varName).join(', ') + ') }');
  out.push('};');
  out.push('');
  console.log(id + '  ' + raw.title + '  单元 ' + raw.units.length + '  词 ' + raw.units.reduce((s, u) => s + u.words.length, 0));
}

out.push('module.exports = { BOOKS_PEP };');
out.push('');

fs.writeFileSync(path.join(__dirname, '..', 'data', 'words_pep.js'), out.join('\n'), 'utf8');
console.log('TOTAL ' + grand + ' 词  → data/words_pep.js');
