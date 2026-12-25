// check_sight_distract.js
// 整体认读 / 整词拼写的干扰块口径自检：
//   1) 干扰块不是本词的任何连续子串（否则把干扰块按顺序点完就能拼出答案）
//   2) 干扰块不等于本词真块，长度 1~4
//   3) 穷举验证：用「真块 + 干扰块」的任何组合，只要含一个干扰块，都拼不出本词
//   4) 覆盖面：本词形近干扰块至少给得出几个（全单字母块的入门词允许靠全库块兜底）
const sight = require('../utils/sight');

let bad = [];
let total = 0, withOne = 0, withTwo = 0, poolOnly = 0;
let scoreSum = 0, scoreCnt = 0;
const multiLetterWords = [];

const poolAll = sight.blockPool();

sight.allWords().forEach((w) => {
  const real = sight.chunksOf(w) || [];
  if (real.length < 2) return;
  total++;
  const realSet = new Set(real);
  const own = sight.distractBlocksOf(w, realSet);
  const sup = poolAll
    .filter((x) => !realSet.has(x.u) && !sight.isSubstrOf(w, x.u))
    .map((x) => ({ u: x.u, ipa: x.ipa }));

  const all = own.concat(sup);
  // 1/2 结构校验
  all.forEach((d) => {
    if (realSet.has(d.u)) bad.push(w + ' 干扰块撞真块: ' + d.u);
    if (sight.isSubstrOf(w, d.u)) bad.push(w + ' 干扰块是本词子串: ' + d.u);
    if (!d.u || d.u.length > Math.max(4, Math.max.apply(null, real.map(function (x) { return x.length; })))) bad.push(w + ' 干扰块长度非法: ' + d.u);
  });

  // 3 穷举：真块 + 干扰块 能否含干扰地拼出本词
  const blocks = real.map((u) => ({ u: u, real: true })).concat(all.map((d) => ({ u: d.u, real: false })));
  const used = new Array(blocks.length).fill(false);
  const dfs = (pos, usedFake) => {
    if (pos === w.length) return usedFake;
    for (let i = 0; i < blocks.length; i++) {
      if (used[i]) continue;
      const u = blocks[i].u;
      if (w.substr(pos, u.length) !== u) continue;
      used[i] = true;
      if (dfs(pos + u.length, usedFake || !blocks[i].real)) { used[i] = false; return true; }
      used[i] = false;
    }
    return false;
  };
  if (dfs(0, false)) bad.push(w + ' 能用干扰块拼出答案');

  // 4 覆盖
  const hasMulti = real.some((x) => x.length > 1);
  if (hasMulti) multiLetterWords.push(w);
  if (own.length >= 1) withOne++;
  if (own.length >= 2) withTwo++;
  if (!own.length) poolOnly++;
  if (own.length) { scoreSum += own[0].score; scoreCnt++; }
});

const pct = (n) => (n / total * 100).toFixed(1) + '%';
console.log('可练词 ' + total);
console.log('本词形近干扰块 ≥1 个: ' + withOne + ' (' + pct(withOne) + ') ｜ ≥2 个: ' + withTwo + ' (' + pct(withTwo) + ')');
console.log('只能靠全库块兜底: ' + poolOnly + ' (' + pct(poolOnly) + ')');
console.log('首位干扰块平均相似分: ' + (scoreCnt ? (scoreSum / scoreCnt).toFixed(2) : '0'));
console.log('多字母块词数: ' + multiLetterWords.length);

if (bad.length) {
  bad.slice(0, 20).forEach((s) => console.log('✗ ' + s));
  console.log('SIGHT_DISTRACT_FAIL ' + bad.length);
  process.exit(1);
}
console.log('SIGHT_DISTRACT_OK');

