// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// data/block_units.js
// 派生层，勿手改（改切分去 data/split_rules.js 或跑 node tools/gen_block_units.js）。
// 由 RULES 里的「块长规则」把单词字母切开还原成块：232 → ['to','ge','ther']。
// 认读模式取块、生成干扰块都用这里的 sliceByRule / ruleOf / 邻近似规则。

const { RULES, SILENT } = require('./split_rules');

// 按规则切；切不出来（数字和 ≠ 字母数）返回 null，调用方自行退回整读
function sliceByRule(word, rule) {
  // 连字符词：t-shirt + '1-221' → ['t','-','sh','ir','t']
  if (String(rule || '').indexOf('-') >= 0) {
    var ws = String(word || '').toLowerCase().split('-');
    var rs = String(rule).split('-');
    if (ws.length !== rs.length) return null;
    var all = [];
    for (var si = 0; si < ws.length; si++) {
      var sub = sliceByRule(ws[si], rs[si]);
      if (!sub) return null;
      if (si) all.push('-');
      all = all.concat(sub);
    }
    return all;
  }
  const letters = String(word || '').replace(/[^A-Za-z]/g, '');
  const sizes = String(rule || '').split('').map(function (c) { return Number(c); });
  if (!sizes.length || sizes.some(function (n) { return !(n > 0); })) return null;
  var sum = 0;
  for (var i = 0; i < sizes.length; i++) sum += sizes[i];
  if (sum !== letters.length) return null;
  var out = [];
  var p = 0;
  for (var j = 0; j < sizes.length; j++) {
    out.push(letters.slice(p, p + sizes[j]));
    p += sizes[j];
  }
  return out;
}

var BLOCKS = {};
Object.keys(RULES).forEach(function (k) {
  var b = sliceByRule(k, RULES[k]);
  if (b && b.length >= 2) BLOCKS[k] = b;
});

// 词的切分规则（没有就是整读）
function ruleOf(word) {
  var k = String(word || '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(RULES, k) ? RULES[k] : '';
}

// 邻近似规则：把相邻两位合并或把一位拆成两位，用来生成认读的干扰块
function nearRules(word, rule) {
  var r = String(rule || ruleOf(word) || '');
  var letters = String(word || '').replace(/[^A-Za-z]/g, '');
  var out = [];
  var add = function (s) {
    if (s && s !== r && out.indexOf(s) < 0 && /^[1-9]+$/.test(s)) {
      var sum = 0;
      for (var i = 0; i < s.length; i++) sum += Number(s[i]);
      if (sum === letters.length) out.push(s);
    }
  };
  for (var i = 0; i + 1 < r.length; i++) {
    var a = Number(r[i]);
    var b = Number(r[i + 1]);
    add(r.slice(0, i) + String(a + b) + r.slice(i + 2));
  }
  for (var j = 0; j < r.length; j++) {
    var n = Number(r[j]);
    if (n >= 2) add(r.slice(0, j) + '1' + String(n - 1) + r.slice(j + 1));
    else add(r.slice(0, j) + '1' + '1' + r.slice(j + 1));
  }
  return out;
}

module.exports = { BLOCKS: BLOCKS, SILENT: SILENT, RULES: RULES, sliceByRule: sliceByRule, ruleOf: ruleOf, nearRules: nearRules };
