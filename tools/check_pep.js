// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_pep.js
// 人教 PEP 词库 / 分包自检（数据层，不跑 canvas）：
//   1) 六册结构完整：单元数、每单元非空、en/cn 都不缺
//   2) 单元名是英文标题（Unit N · Xxx 或 Numbers），不是中文主题
//   3) 册次 id 与 game.json 分包一致；有音频的册必须有分包目录和 mp3
//   4) 发音清单与词条对齐：p3 / p4 / p5 / p6 全量覆盖，三下与四下为空（暂无配音）
//   5) 同册内 slug 不重复（重复会让发音串词）
// 运行：node tools/check_pep.js  → 打印 PEP_OK
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { BOOKS, GRADES_PEP, slug } = require('../data/book_index');
const { WORD_AUDIO } = require('../data/word_audio');
const { CN_AUDIO } = require('../data/cn_audio');
const gameJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.json'), 'utf8'));

let checks = 0;
function ok(cond, msg) {
  if (!cond) { console.error('✗ ' + msg); process.exit(1); }
  checks++;
}

// 1) 结构
const EXPECT_CHAPTERS = { p3: 6, p3b: 6, p4: 6, p4b: 7, p5: 6, p6: 6 };
let totalWords = 0;
GRADES_PEP.forEach((g) => {
  const bk = BOOKS[g.id];
  ok(!!bk, g.id + ' 应有词表');
  ok(bk.chapters.length === EXPECT_CHAPTERS[g.id], g.id + ' 单元数应为 ' + EXPECT_CHAPTERS[g.id] + '，实际 ' + bk.chapters.length);
  let n = 0;
  bk.chapters.forEach((ch) => {
    ok(ch.words.length > 0, g.id + '/' + ch.id + ' 单元不应为空');
    ch.words.forEach((w) => {
      ok(w.en && String(w.en).trim(), g.id + '/' + ch.id + ' 有词缺英文');
      ok(w.cn && String(w.cn).trim(), g.id + '/' + ch.id + '/' + w.en + ' 缺中文');
    });
    n += ch.words.length;
  });
  ok(bk.all.words.length === n, g.id + ' 全部单元词数应等于各单元之和');
  totalWords += n;
});
ok(totalWords === 737, '六册合计应为 737 词，实际 ' + totalWords);

// 2) 单元名是英文标题
GRADES_PEP.forEach((g) => {
  BOOKS[g.id].chapters.forEach((ch) => {
    const latin = (ch.name.match(/[A-Za-z]/g) || []).length;
    ok(latin >= 4, g.id + '/' + ch.id + ' 单元名应为英文，实际「' + ch.name + '」');
    ok(/^Unit \d+ · |^Numbers/.test(ch.name), g.id + '/' + ch.id + ' 单元名格式应为「Unit N · Xxx」，实际「' + ch.name + '」');
    // 单元号必须从 1 起连续（四下的 Numbers 复习块除外），cid 也要对上
    const m = ch.name.match(/^Unit (\d+)/);
    const expectNo = (g.id === 'p4b' ? BOOKS[g.id].chapters.indexOf(ch) : BOOKS[g.id].chapters.indexOf(ch) + 1);
    if (m) {
      ok(Number(m[1]) === expectNo, g.id + '/' + ch.id + ' 单元号应为 ' + expectNo + '，实际 ' + m[1]);
      ok(ch.id === 'u' + m[1], g.id + '/' + ch.id + ' cid 应与单元号一致，实际 ' + ch.id);
    } else {
      ok(ch.id === 'pre' && g.id === 'p4b', g.id + '/' + ch.id + ' 只有四下的 Numbers 可以不带单元号');
    }
  });
});

// 3) 分包与 game.json 对齐
const subNames = gameJson.subpackages.map((s) => s.name);
GRADES_PEP.forEach((g) => {
  if (g.noAudio) {
    ok(!g.pkg, g.id + ' 无配音册不应声明 pkg');
    return;
  }
  ok(!!g.pkg, g.id + ' 有配音册要声明 pkg');
  ok(subNames.indexOf(g.pkg) >= 0, 'game.json 缺少分包 ' + g.pkg);
  const dir = path.join(ROOT, 'subpackages', g.pkg, 'audio', 'words');
  ok(fs.existsSync(dir), '缺少发音目录 subpackages/' + g.pkg + '/audio/words');
});

// 4) 发音清单对齐
GRADES_PEP.forEach((g) => {
  const want = new Set();
  BOOKS[g.id].chapters.forEach((ch) => ch.words.forEach((w) => want.add(slug(w.en))));
  const en = WORD_AUDIO[g.id] || [];
  const cn = CN_AUDIO[g.id] || [];
  if (g.noAudio) {
    ok(en.length === 0, g.id + ' 本版不应有英文发音清单，实际 ' + en.length + ' 条');
    ok(cn.length === 0, g.id + ' 本版不应有中文发音清单，实际 ' + cn.length + ' 条');
    return;
  }
  ok(en.length === want.size, g.id + ' 英文发音应覆盖 ' + want.size + ' 条，实际 ' + en.length);
  ok(cn.length === want.size, g.id + ' 中文发音应覆盖 ' + want.size + ' 条，实际 ' + cn.length);
  const enSet = new Set(en);
  const cnSet = new Set(cn);
  want.forEach((k) => {
    ok(enSet.has(k), g.id + ' 缺英文发音 ' + k);
    ok(cnSet.has(k), g.id + ' 缺中文发音 ' + k);
  });
  // mp3 真的在包内
  const dir = path.join(ROOT, 'subpackages', g.pkg, 'audio', 'words');
  const cnDir = path.join(ROOT, 'subpackages', g.pkg, 'audio', 'cn');
  en.forEach((k) => {
    ok(fs.existsSync(path.join(dir, k + '.mp3')), g.id + ' 缺文件 audio/words/' + k + '.mp3');
    ok(fs.existsSync(path.join(cnDir, k + '.mp3')), g.id + ' 缺文件 audio/cn/' + k + '.mp3');
  });
});

// 5) 同册 slug 去重（同 slug 不同写法，发音会串）
GRADES_PEP.forEach((g) => {
  const seen = {};
  let dup = 0;
  BOOKS[g.id].chapters.forEach((ch) => ch.words.forEach((w) => {
    const k = slug(w.en);
    if (seen[k] && seen[k] !== w.en) dup++;
    seen[k] = w.en;
  }));
  ok(dup === 0, g.id + ' 有 ' + dup + ' 组不同写法撞同一 slug');
});

console.log('人教 PEP 六册 ' + totalWords + ' 词，单元 ' + GRADES_PEP.reduce((n, g) => n + BOOKS[g.id].chapters.length, 0) + ' 个');
console.log('配音：' + GRADES_PEP.filter((g) => !g.noAudio).map((g) => g.id).join(' / ') + '；其余册无配音（喇叭走拼读兜底）');
console.log('检查项        : ' + checks);
console.log('PEP_OK');
