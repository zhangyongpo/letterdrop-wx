// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/flash.js
// 认读闪卡的记录与排序：哪些词「认得」、哪些「还不熟」，下一轮先出最不熟的。
// 只管数据，不碰 Canvas；存储键独立（letter_flash_v1），不影响错词本。
//
// 记录粒度：年级 + 英文小写，例如 "g3:school": { ok: 2, ng: 1, ts: 1699999999999 }

const adapter = require('../platform/adapter');

const STORE_KEY = 'letter_flash_v1';

let data = load();

function load() {
  try {
    const raw = adapter.getStorageSync(STORE_KEY);
    if (!raw) return {};
    const obj = (typeof raw === 'string') ? JSON.parse(raw) : raw;
    return (obj && typeof obj === 'object') ? obj : {};
  } catch (e) {
    return {};
  }
}

function save() {
  try {
    adapter.setStorageSync(STORE_KEY, JSON.stringify(data));
  } catch (e) {
    // 存不了就只保留内存态，不影响本轮练习
  }
}

function keyOf(word, grade) {
  return String(grade || '') + ':' + String(word || '').toLowerCase();
}

// { ok, ng, ts }：认得次数 / 不熟次数 / 最近一次时间
function stat(word, grade) {
  const s = data[keyOf(word, grade)];
  return {
    ok: Number(s && s.ok) || 0,
    ng: Number(s && s.ng) || 0,
    ts: Number(s && s.ts) || 0
  };
}

// ok=true 记「认得」，false 记「还不熟」
function bump(word, grade, ok) {
  const k = keyOf(word, grade);
  const s = stat(word, grade);
  if (ok) s.ok += 1; else s.ng += 1;
  s.ts = Date.now();
  data[k] = s;
  save();
  return s;
}

// 排序：越不熟越靠前（ng-ok 大的先来），同分时很久没看的先来
function orderWords(list, grade) {
  return list.slice().sort((a, b) => {
    const A = stat(a.en, grade);
    const B = stat(b.en, grade);
    const da = A.ng - A.ok;
    const db = B.ng - B.ok;
    if (db !== da) return db - da;
    return A.ts - B.ts;
  });
}

// 该年级里「还不熟」的词有多少（用于模式卡副标题）
function countRough(list, grade) {
  return list.filter((w) => {
    const s = stat(w.en, grade);
    return s.ng > s.ok;
  }).length;
}

function reset() {
  data = {};
  save();
}

module.exports = { stat, bump, orderWords, countRough, reset, keyOf };
