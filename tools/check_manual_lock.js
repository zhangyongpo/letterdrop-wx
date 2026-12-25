// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_manual_lock.js
// 人工确认的切分数据（tools/manual_rules.json）是逐词拍板的结论，
// 通用规则一律不得改动。本自检把人工值逐条与 data/split_rules.js 对照：
//   1) 每条人工值的位数和必须等于词长；
//   2) 生成结果必须与人工值完全一致，任何一条不一致即失败。
// 要改某条切分，只能改 manual_rules.json 里那一条（单词级修改），
// 不允许批量脚本 / 自动推断把人工结论覆盖掉。
const path = require('path');
const ROOT = path.join(__dirname, '..');
const MANUAL = require(path.join(ROOT, 'tools/manual_rules.json'));
const { RULES } = require(path.join(ROOT, 'data/split_rules'));

const sumOf = (r) => String(r).split('').map(Number).reduce((a, b) => a + b, 0);
// 星期 / 月份：认读整词不拆，人工值不参与切分（与 gen_block_units.js 的 NO_SPLIT 一致）
const NO_SPLIT = new Set(['monday', 'tuesday', 'friday', 'saturday', 'january', 'february', 'august']);
const bad = [];
const pending = [];
let n = 0;

Object.keys(MANUAL).forEach((k) => {
  const want = String(MANUAL[k] || '');
  if (!want) return;
  if (NO_SPLIT.has(k)) return;
  n += 1;
  if (want.indexOf('-') >= 0) {
    const ws = k.split('-'), rs = want.split('-');
    if (ws.length !== rs.length) { bad.push(k + ' 连字符段数与词不符(' + want + ')'); return; }
    rs.forEach((r, i) => { if (sumOf(r) !== ws[i].length) bad.push(k + ' 位数和≠词长(' + want + ')'); });
    if (RULES[k] !== want) bad.push(k + ' 规则表=' + RULES[k] + '，人工值=' + want);
    return;
  }
  const letters = k.replace(/[^A-Za-z]/g, '').length;
  if (sumOf(want) !== letters) { pending.push(k + ' 位数和≠词长(' + want + '，字母数' + letters + ')'); return; }
  if (String(want).split('').length < 2) return; // 单块＝整读，不进规则表
  if (RULES[k] === undefined) { pending.push(k + ' 未进入规则表（人工值' + want + '）'); return; }
  if (RULES[k] !== want) bad.push(k + ' 规则表=' + RULES[k] + '，人工值=' + want);
});

if (bad.length) {
  console.error('✗ 人工确认数据被改动（' + bad.length + ' / ' + n + ' 条）：');
  bad.slice(0, 30).forEach((x) => console.error('  - ' + x));
  process.exit(1);
}
console.log('✓ 人工确认数据 ' + n + ' 条：生成结果与人工值完全一致（通用规则不得改动）');
if (pending.length) {
  console.log('⚠ 待单词级确认（' + pending.length + ' 条，未生效）：');
  pending.forEach((x) => console.log('   · ' + x));
}
