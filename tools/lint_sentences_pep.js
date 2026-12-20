// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/lint_sentences_pep.js
// 人教 PEP 例句「一次性体检」：规则与 tools/check_sentences_pep.js 相同，
// 但不 fail-fast，而是把所有问题列出来，方便一轮改完。
// 校验门禁仍以 check_sentences_pep.js 为准（SENTENCES_PEP_OK）。
// 运行：node tools/lint_sentences_pep.js p3 p3b
'use strict';

const path = require('path');
const root = path.join(__dirname, '..');
const SENT = require(path.join(root, 'data', 'sentences_pep.js'));
const { BOOKS, GRADES_PEP } = require(path.join(root, 'data', 'book_index.js'));

const BASE = new Set(['i', 'a', 'an', 'is', 'am', 'are', 'not', 'the', 'and', 'to', 'in', 'on', 'at', 'of',
  'do', 'my', 'your', 'me', 'you', 'it', 'this', 'that', 'can', 'we', 'he', 'she', 'ms', 'li']);
const ORDER = GRADES_PEP.map((g) => g.id);
const ENTRY_CHAPTERS = { p3: ['u1', 'u2'] };

function vocabUpTo(bookId) {
  const set = new Set();
  ORDER.slice(0, ORDER.indexOf(bookId) + 1).forEach((id) => {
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

const books = process.argv.slice(2).filter((x) => x.charAt(0) !== '-');
const list = books.length ? books : ORDER.filter((b) => SENT[b] && Object.keys(SENT[b]).length);

const errs = [];
const all = [];
let checked = 0;

list.forEach((bookId) => {
  const table = SENT[bookId] || {};
  const vocab = vocabUpTo(bookId);
  const words = [];
  (BOOKS[bookId].chapters || []).forEach((c) => (c.words || []).forEach((w) => words.push(w.en)));
  const missing = words.filter((en) => typeof table[en] !== 'string');
  if (missing.length) errs.push(bookId + ' 缺例句 ' + missing.length + ' 条：' + missing.join(', '));

  // 表里多出来的键（词表里没有）也报一下，防止拼错
  const wset = new Set(words);
  Object.keys(table).forEach((k) => { if (!wset.has(k)) errs.push(bookId + ' 多出词条（词表里没有）：' + k); });

  Object.keys(table).forEach((head) => {
    const sent = table[head];
    const where = bookId + '/' + head;
    if (typeof sent !== 'string') { errs.push(where + ' 不是字符串'); return; }
    if (!headRe(head).test(sent.toLowerCase())) errs.push(where + ' 句中没有该词 → ' + sent);
    const tk = tokens(sent);
    const lo = minWords(bookId, head);
    if (tk.length < lo || tk.length > 9) errs.push(where + ' 词数 ' + tk.length + '（应 ' + lo + '–9）→ ' + sent);
    if (!/[.!?]$/.test(sent)) errs.push(where + ' 句末无标点 → ' + sent);
    if (/[.!?]/.test(sent.slice(0, -1))) errs.push(where + ' 不止一句 → ' + sent);
    if ((sent.match(/,/g) || []).length > 1) errs.push(where + ' 逗号 >1 → ' + sent);
    if (sent.length > 40) errs.push(where + ' 长度 ' + sent.length + ' >40 → ' + sent);
    tk.forEach((w) => { if (!vocab.has(w) && !BASE.has(w)) errs.push(where + ' 超纲词「' + w + '」→ ' + sent); });
    all.push({ where, sent, tk });
    checked += 1;
  });
});

let dupPairs = 0;
for (let i = 0; i < all.length; i++) {
  for (let j = i + 1; j < all.length; j++) {
    const r = jaccard(all[i].tk, all[j].tk);
    if (r >= 0.6) {
      dupPairs += 1;
      if (dupPairs <= 40) errs.push('太像(' + r.toFixed(2) + ')：' + all[i].where + ' ' + all[i].sent + '  ↔  ' + all[j].where + ' ' + all[j].sent);
    }
  }
}

console.log('册次 ' + list.join(' ') + '，例句 ' + checked + ' 条，问题 ' + errs.length + ' 个（相似对 ' + dupPairs + '）');
errs.forEach((e) => console.log('  · ' + e));
process.exit(errs.length ? 1 : 0);
