// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// utils/letterShape.js
// 形近字母表：字形相近、听音之外还要靠「看」来分辨的字母对。
// 单向书写，查表时按小写字母取；一个字幕可以有多个形近对手（b 的对手是 d/p/h）。
// 用途：
//   · 字母掉落 / 字母点点 的干扰项优先取目标的形近字母（难度靠辨认字形，而不是靠听音速度）
//   · 整体认读的形近干扰块（utils/sight.js 的字母级混淆替换）
const CONF_LETTER = {
  a: ['e', 'o'], b: ['d', 'p', 'h'], c: ['e', 'o', 's', 'k'], d: ['b', 'p', 'q'],
  e: ['c', 'a', 'o'], f: ['t', 'r'], g: ['q', 'j'], h: ['b', 'n', 'k'],
  i: ['l', 'j', 'y'], j: ['i', 'g', 'y'], k: ['c', 'h', 'x'], l: ['i', 't', 'r'],
  m: ['n', 'w', 'h'], n: ['m', 'h', 'r', 'u'], o: ['a', 'e', 'c', 'u'],
  p: ['q', 'b', 'd', 'r'], q: ['p', 'g', 'd'], r: ['n', 'f', 'l', 't'],
  s: ['c', 'z', 'g'], t: ['f', 'l', 'r', 'i'], u: ['v', 'n', 'o', 'y'],
  v: ['u', 'w', 'y'], w: ['v', 'm', 'u'], x: ['k', 's', 'z'], y: ['i', 'j', 'v', 'u'],
  z: ['s', 'x']
};

// 某字母的形近字母（小写返回，已去重）
function nearLetters(ch) {
  return (CONF_LETTER[String(ch || '').toLowerCase()] || []).slice();
}

// 两个字母是不是形近（双向判定）
function isNear(a, b) {
  const x = String(a || '').toLowerCase();
  const y = String(b || '').toLowerCase();
  if (!x || !y || x === y) return false;
  return (CONF_LETTER[x] || []).indexOf(y) >= 0 || (CONF_LETTER[y] || []).indexOf(x) >= 0;
}

module.exports = { CONF_LETTER, nearLetters, isNear };
