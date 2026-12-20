// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_sentences_pep.js
// 人教 PEP 例句自检（纯 Node），规则与外研 data/sentences.js 完全一致：
//   1) 数据规则：必含目标词（原形）/ 4–9 词（入门章 3 起）/ 零超纲 / 单句 / 逗号 ≤1 / ≤40 字符
//   2) 近似句：任意两句词集合 Jaccard < 0.6
//   3) 覆盖：已锁定册的每个词都必须有例句（分册推进，未锁的册不强求）
//   4) 反向索引与弹框排版：交给 game.js 侧的通用逻辑，这里只校数据
// 运行：node tools/check_sentences_pep.js            → 检查已锁定的册
//       node tools/check_sentences_pep.js p3 p3b     → 只检查指定册（该册必须已全覆盖）
'use strict';

const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const SENT = require(path.join(root, 'data', 'sentences_pep.js'));
const { BOOKS, GRADES_PEP } = require(path.join(root, 'data', 'book_index.js'));

// 与外研同一份基础功能词白名单
const BASE = new Set([
  'i', 'a', 'an', 'is', 'am', 'are', 'not', 'the', 'and', 'to', 'in', 'on', 'at', 'of',
  'do', 'my', 'your', 'me', 'you', 'it', 'this', 'that', 'can', 'you', 'we', 'he', 'she',
  'ms', 'li'
]);

// 人教六册的推进顺序（与外研各算各的，不能混着累计，否则三上会被外研六册的词「放水」）
const ORDER = GRADES_PEP.map((g) => g.id);

// 人教三上 U1 / U2 是入门章：3 词起，换「只用本册词」，不借后面册的词
const ENTRY_CHAPTERS = { p3: ['u1', 'u2'] };

function vocabUpTo(bookId) {
  const set = new Set();
  const upto = ORDER.indexOf(bookId);
  ORDER.slice(0, upto + 1).forEach((id) => {
    const bk = BOOKS[id];
    if (!bk) return;
    (bk.chapters || []).forEach((c) => (c.words || []).forEach((w) => {
      const en = String(w.en).toLowerCase();
      set.add(en);
      if (en.indexOf(' ') >= 0) en.split(/\s+/).forEach((x) => set.add(x));
    }));
  });
  return set;
}

const HEAD_CH = {};
ORDER.forEach((b) => {
  const bk = BOOKS[b];
  if (!bk) return;
  (bk.chapters || []).forEach((c) => (c.words || []).forEach((w) => {
    const k = b + '|' + String(w.en).toLowerCase();
    if (!HEAD_CH[k]) HEAD_CH[k] = c.id;
  }));
});
function minWords(bookId, head) {
  const ch = HEAD_CH[bookId + '|' + String(head).toLowerCase()];
  return (ENTRY_CHAPTERS[bookId] || []).indexOf(ch) >= 0 ? 3 : 4;
}

function tokens(s) {
  return String(s).toLowerCase().replace(/[^a-z'\- ]/g, ' ').split(/\s+/).filter(Boolean);
}

function headRe(head) {
  const parts = String(head).toLowerCase().split(/\s+/).map((p) => {
    if (p === 'sth') return "[a-z']+(?:\\s+[a-z']+)*";
    return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp('(^|[^a-z])' + parts.join('\\s+') + '([^a-z]|$)');
}

function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  let inter = 0;
  A.forEach((x) => { if (B.has(x)) inter += 1; });
  const uni = A.size + B.size - inter;
  return uni ? inter / uni : 0;
}

const only = process.argv.slice(2).filter((x) => x.charAt(0) !== '-');

// 只查命令行点名的册；否则查「已经有内容的册」，并要求这些册全覆盖
const books = only.length ? only : ORDER.filter((b) => SENT[b] && Object.keys(SENT[b]).length);
assert.ok(books.length, '没有可检查的册（data/sentences_pep.js 为空？）');

let checked = 0;
const all = [];

for (const bookId of books) {
  assert.ok(BOOKS[bookId], bookId + '：data/book_index.js 里没有这一册');
  const table = SENT[bookId] || {};
  const vocab = vocabUpTo(bookId);

  // 覆盖优先查：缺词先报，省得逐句报一堆
  const words = [];
  (BOOKS[bookId].chapters || []).forEach((c) => (c.words || []).forEach((w) => words.push(w.en)));
  const missing = words.filter((en) => typeof table[en] !== 'string');
  assert.strictEqual(missing.length, 0,
    bookId + ' 缺例句（' + missing.length + '/' + words.length + '）：' + missing.join(', '));

  for (const head of Object.keys(table)) {
    const sent = table[head];
    const where = bookId + '/' + head;
    assert.strictEqual(typeof sent, 'string', where + '：例句必须是字符串');

    const lower = sent.toLowerCase();
    assert.ok(headRe(head).test(lower), where + '：句子里没有这个词 → ' + sent);

    const tk = tokens(sent);
    const lo = minWords(bookId, head);
    assert.ok(tk.length >= lo && tk.length <= 9, where + '：词数 ' + tk.length + ' 不在 ' + lo + '–9 → ' + sent);

    const body = sent.slice(0, -1);
    assert.ok(/[.!?]$/.test(sent), where + '：句末要有标点 → ' + sent);
    assert.ok(!/[.!?]/.test(body), where + '：只能是一句（句中不能再有 . ! ?）→ ' + sent);
    assert.strictEqual((sent.match(/[.!?]/g) || []).length, 1, where + '：句末标点只能有 1 个 → ' + sent);

    const commas = (sent.match(/,/g) || []).length;
    assert.ok(commas <= 1, where + '：逗号最多 1 个（现在 ' + commas + '）→ ' + sent);

    assert.ok(sent.length <= 40, where + '：' + sent.length + ' 字符，超过 40 → ' + sent);

    tk.forEach((w) => {
      assert.ok(vocab.has(w) || BASE.has(w), where + '：超纲词「' + w + '」→ ' + sent);
    });

    all.push({ where: where, sent: sent, tk: tk });
    checked += 1;
  }
}

for (let i = 0; i < all.length; i++) {
  for (let j = i + 1; j < all.length; j++) {
    const r = jaccard(all[i].tk, all[j].tk);
    assert.ok(r < 0.6, '两句太像（' + r.toFixed(2) + '）：\n  ' + all[i].where + ' ' + all[i].sent + '\n  ' + all[j].where + ' ' + all[j].sent);
  }
}

console.log('检查册次      : ' + books.join(' '));
console.log('例句条数      : ' + checked);
console.log('SENTENCES_PEP_OK');
