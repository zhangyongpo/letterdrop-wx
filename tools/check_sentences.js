// tools/check_sentences.js
// 例句自检（纯 Node）：
//   1) 数据规则：必含目标词（原形）/ 4–9 词 / 零超纲 / 单句 / 逗号 ≤1 / ≤40 字符
//   2) 近似句：任意两句的词集合 Jaccard 不能 ≥0.6（避免整批句子像套模板）
//   3) 覆盖：三上全册 210 个词都必须有例句，不能漏
//   4) 反向索引：一个词出现在几句里要对得上（bird 同时出现在 bird 和 draw 的句子里）
//   5) 弹框排版：每个词的例句在弹框里最多两行（20px，实在放不下降到 18px）
// 运行：node tools/check_sentences.js → 打印 SENTENCES_OK
'use strict';

const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const SENT = require(path.join(root, 'data', 'sentences.js'));
const { BOOKS } = require(path.join(root, 'data', 'book_index.js'));

// 只做人称/系动词/冠词这类功能词的白名单（教材词表里本来也有，列出来是兜底）
const BASE = new Set([
  'i', 'a', 'an', 'is', 'am', 'are', 'not', 'the', 'and', 'to', 'in', 'on', 'at', 'of',
  'do', 'my', 'your', 'me', 'you', 'it', 'this', 'that', 'can', 'you', 'we', 'he', 'she',
  // Ms Li 的 Li 是姓，不是教材外的词
  'ms', 'li'
]);

function vocabUpTo(bookId) {
  const set = new Set();
  for (const k of Object.keys(BOOKS)) {
    (BOOKS[k].chapters || []).forEach((c) => {
      (c.words || []).forEach((w) => {
        const en = String(w.en).toLowerCase();
        set.add(en);
        // 短语词条（sports day / good job）按整词收录，同时拆出组成词，
        // 否则句子里用 "Sports day is fun" 会被误判 sports 超纲
        if (en.indexOf(' ') >= 0) en.split(/\s+/).forEach((x) => set.add(x));
      });
    });
    if (k === bookId) break;
  }
  return set;
}

// 入门三章（三上 Welcome / Unit 1 / Unit 2）：孩子刚接触英语，句子允许 3 词起，
// 换取「只用本章及之前学过的词」，不为凑长度硬塞后面单元的名词。
const ENTRY_CHAPTERS = { g3: ['welcome', 'u1', 'u2'] };
const HEAD_CH = {};
for (const b of Object.keys(BOOKS)) {
  (BOOKS[b].chapters || []).forEach((c) => {
    (c.words || []).forEach((w) => {
      const k = b + '|' + String(w.en).toLowerCase();
      if (!HEAD_CH[k]) HEAD_CH[k] = c.id;
    });
  });
}
function minWords(bookId, head) {
  const ch = HEAD_CH[bookId + '|' + String(head).toLowerCase()];
  return (ENTRY_CHAPTERS[bookId] || []).indexOf(ch) >= 0 ? 3 : 4;
}

function tokens(s) {
  // 连字符保留在单词内部：「T-shirt」算一个 token，否则会被拆成 t / shirt，t 判超纲
  return String(s).toLowerCase().replace(/[^a-z'\- ]/g, ' ').split(/\s+/).filter(Boolean);
}

// 目标词正则。词表里的 sth 是占位符（try sth on），通配任意一个词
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

// ---- 1) 逐条数据规则 ----
// 只查外研六册：人教 PEP 六册由 tools/check_sentences_pep.js 独立把关（词表与零超前各算各的）。
// SENT 现在已合并两套教材，不筛册次会把跨教材的相似句也算进外研门禁。
let checked = 0;
const allSentences = [];
for (const bookId of Object.keys(SENT)) {
  if (String(bookId).charAt(0) === 'p') continue;   // p3/p3b/p4/p4b/p5/p6 = 人教 PEP
  const table = SENT[bookId];
  const vocab = vocabUpTo(bookId);
  for (const head of Object.keys(table)) {
    const sent = table[head];
    const where = bookId + '/' + head;
    assert.strictEqual(typeof sent, 'string', where + '：例句必须是字符串');

    // 必含目标词。允许首字母大写，但只认原形（不放过 -s/-ing/-ed）
    const lower = sent.toLowerCase();
    const re = headRe(head);
    assert.ok(re.test(lower), where + '：句子里没有这个词 → ' + sent);

    // 4–9 个词（入门三章 3 词起）
    const tk = tokens(sent);
    const lo = minWords(bookId, head);
    assert.ok(tk.length >= lo && tk.length <= 9, where + '：词数 ' + tk.length + ' 不在 ' + lo + '–9 → ' + sent);

    // 单句：句末只能有一个标点，句中不能出现 . ! ?
    const body = sent.slice(0, -1);
    assert.ok(/[.!?]$/.test(sent), where + '：句末要有标点 → ' + sent);
    assert.ok(!/[.!?]/.test(body), where + '：只能是一句（句中不能再有 . ! ?）→ ' + sent);
    const marks = (sent.match(/[.!?]/g) || []).length;
    assert.strictEqual(marks, 1, where + '：句末标点只能有 1 个 → ' + sent);

    // 逗号 ≤1
    const commas = (sent.match(/,/g) || []).length;
    assert.ok(commas <= 1, where + '：逗号最多 1 个（现在 ' + commas + '）→ ' + sent);

    // ≤40 字符：词表 15px 单行铺满 311px 的最坏情况（含空格），也是一行放得下的上限
    assert.ok(sent.length <= 40, where + '：' + sent.length + ' 字符，超过 40 → ' + sent);

    // 零超纲：每个词都要在该册及之前册的累计词表或白名单里
    tk.forEach((w) => {
      const ok = vocab.has(w) || BASE.has(w);
      assert.ok(ok, where + '：超纲词「' + w + '」→ ' + sent);
    });

    allSentences.push({ where: where, sent: sent, tk: tk });
    checked += 1;
  }
}

// ---- 2) 近似句 ----
for (let i = 0; i < allSentences.length; i++) {
  for (let j = i + 1; j < allSentences.length; j++) {
    const r = jaccard(allSentences[i].tk, allSentences[j].tk);
    assert.ok(r < 0.6, '两句太像（' + r.toFixed(2) + '）：\n  ' + allSentences[i].sent + '\n  ' + allSentences[j].sent);
  }
}

// ---- 3) 覆盖：凡是有例句的册，该册每个词都必须有，一个不能漏 ----
// （分册推进时先锁已完成的册，避免还没写到的册一直报缺）
assert.ok(SENT.g3, '三上必须有例句');
Object.keys(SENT).forEach((bookId) => {
  assert.ok(BOOKS[bookId], bookId + '：data/book_index.js 里没有这一册');
  const words = [];
  (BOOKS[bookId].chapters || []).forEach((c) => (c.words || []).forEach((w) => words.push(w.en)));
  const missing = words.filter((en) => typeof SENT[bookId][en] !== 'string');
  assert.strictEqual(missing.length, 0,
    bookId + ' 缺例句（' + missing.length + '/' + words.length + '）：' + missing.join(', '));
});

// ---- 4) 反向索引 + 5) 弹框排版（需要把 game.js 跑起来）----
const store = {};
function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, {
    get(o, p) { return (p in o) ? o[p] : () => {}; },
    set(o, p, v) { o[p] = v; return true; }
  });
}
const canvas = { width: 375, height: 812, getContext: () => makeCtx(), requestAnimationFrame: () => 1 };
global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: () => ({
    src: '', obeyMuteSwitch: true, volume: 1, playbackRate: 1,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}
  }),
  setInnerAudioOption: () => {}, loadFont: () => 'Andika',
  loadSubpackage: (o) => { if (o && o.success) o.success(); return { onProgressUpdate() {} }; },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {}, requestAnimationFrame: () => 1
};

const game = require(path.join(root, 'game.js'));
const dbg = game.__debug;

// 反向索引：一个词应该能被「别的词的例句」命中。
// 示例换用动态找的一对（不再固定 bird/draw——入门章短句后 draw 的句子里没有 bird 了）。
let revPair = null;
outer:
for (const b of Object.keys(SENT)) {
  const heads = Object.keys(SENT[b]);
  const lowered = heads.map((h) => h.toLowerCase());
  for (const h1 of heads) {
    const tks = new Set(tokens(SENT[b][h1]));
    for (const h2 of lowered) {
      if (h2 !== h1.toLowerCase() && tks.has(h2)) { revPair = [b, h1, h2]; break outer; }
    }
  }
}
assert.ok(revPair, '应该存在「A 的例句里用到 B」这种词，否则反向索引没法验');
const revList = dbg.sentList(revPair[2], revPair[0]);
assert.ok(revList.some((o) => String(o.head).toLowerCase() === revPair[1].toLowerCase()),
  revPair[1] + ' 的句子应该能被 ' + revPair[2] + ' 反向命中');
assert.strictEqual(dbg.sentenceCountFor(revPair[0], revPair[2]), revList.length, '「例句 N」的数字要和索引条数一致');

// 按教材分割：两套书有同形词（orange / cold / coat），「例句 N」只数本教材的句子，
// 弹层也不许混进另一套书的出处（人教用户不该看到外研的 Unit 标号）。
const sameWord = [];
Object.keys(SENT).filter((b) => b.charAt(0) === 'p').forEach((pb) => {
  Object.keys(SENT[pb]).forEach((k) => {
    const gb = Object.keys(SENT).find((b) => b.charAt(0) === 'g' && SENT[b][k]);
    if (gb) sameWord.push([pb, gb, k]);
  });
});
assert.ok(sameWord.length > 0, '两套教材应该有同形词，否则这条校验没意义');
sameWord.slice(0, 40).forEach(([pb, gb, k]) => {
  const pList = dbg.sentList(k, pb) || [];
  const gList = dbg.sentList(k, gb) || [];
  const all = dbg.sentList(k) || [];
  assert.ok(pList.length > 0 && gList.length > 0, k + ' 两侧都应有例句');
  assert.ok(pList.every((o) => o.tb === 'pep'), k + ' 的人教计数里混进了 ' + pList.map((o) => o.bookId).join(','));
  assert.ok(gList.every((o) => o.tb === 'joinin'), k + ' 的外研计数里混进了 ' + gList.map((o) => o.bookId).join(','));
  assert.strictEqual(dbg.sentenceCountFor(pb, k), pList.length, k + ' 人教侧计数应与本教材索引一致');
  assert.strictEqual(dbg.sentenceCountFor(gb, k), gList.length, k + ' 外研侧计数应与本教材索引一致');
  assert.ok(all.length >= pList.length, k + ' 全量索引不应少于单教材索引');
});

// 弹层顺序：以「学生当前在学的那册」为锚，越近的册越靠前；同距离时低册（已学过）在前；
// 同一册内再按章节 → 册内词表顺序。级联键都要排，不能靠 sentences.js 的书写顺序。
const gradeIds = dbg.grades().map((g) => g.id);
const baseRank = Math.max(0, gradeIds.indexOf(dbg.currentBookId() || gradeIds[0]));
function rankOf(bookId) { return gradeIds.indexOf(bookId); }
['my', 'picture', 'children', 'love', 'the', 'a'].forEach((k) => {
  const arr = dbg.sentList(k, dbg.currentBookId()) || [];
  for (let i = 1; i < arr.length; i++) {
    const p = arr[i - 1];
    const c = arr[i];
    const rp = rankOf(p.bookId);
    const rc = rankOf(c.bookId);
    const dp = Math.abs(rp - baseRank);
    const dc = Math.abs(rc - baseRank);
    const cmp = (dp - dc) || (rp - rc) ||
      ((p.chapIdx || 0) - (c.chapIdx || 0)) ||
      ((p.wordIdx || 0) - (c.wordIdx || 0));
    assert.ok(cmp <= 0, '「' + k + '」的顺序不对：' + p.bookId + '(' + p.chapIdx + '/' + p.wordIdx +
      ') 排在 ' + c.bookId + '(' + c.chapIdx + '/' + c.wordIdx + ') 前面');
  }
});

// 具体到两个典型年级：
//   六年级（末册）：6 → 5 → 4 → 3 → 2（离当前册从近到远）
//   四年级（第三册）：4 → 3 → 5 → 2 → 6（近的先，同距低册先）
dbg.enterGradeState(gradeIds[gradeIds.length - 1]);
const s6 = dbg.sentOrder('my') || [];
assert.ok(s6.length > 0, '六年级应收 to 到例句');
const seen6 = [];
s6.forEach((o) => { if (seen6[seen6.length - 1] !== o.bookId) seen6.push(o.bookId); });
assert.strictEqual(seen6[0], gradeIds[gradeIds.length - 1], '六年级的第一批应是本册（' + gradeIds[gradeIds.length - 1] + '），实际 ' + seen6[0]);
const d6 = seen6.map((b) => Math.abs(rankOf(b) - (gradeIds.length - 1)));
for (let i = 1; i < d6.length; i++) assert.ok(d6[i] >= d6[i - 1], '六年级应按离本册由近到远排，实际 ' + seen6.join(','));

dbg.enterGradeState(gradeIds[2]);
const s4 = dbg.sentOrder('my') || [];
const seen4 = [];
s4.forEach((o) => { if (seen4[seen4.length - 1] !== o.bookId) seen4.push(o.bookId); });
assert.strictEqual(seen4[0], gradeIds[2], '四年级第一批应是本册，实际 ' + seen4[0]);
const d4 = seen4.map((b) => Math.abs(rankOf(b) - 2));
for (let i = 1; i < d4.length; i++) assert.ok(d4[i] >= d4[i - 1], '四年级应按离本册由近到远排，实际 ' + seen4.join(','));
// 同距离时低册在前：四年级的 3 必须在 5 之前（若两者都有）
const i3 = seen4.indexOf(gradeIds[1]);
const i5 = seen4.indexOf(gradeIds[4]);
if (i3 >= 0 && i5 >= 0) assert.ok(i3 < i5, '四年级应把「' + gradeIds[1] + '」排在「' + gradeIds[4] + '」前面，实际 ' + seen4.join(','));

// 弹层出处和词典第三行用同一套写法（都走 shortGrade + chapterLabelEn）：三上 · Unit 1 Greetings
// 例句已覆盖多册，出处要跟着词所属的册走（三下 / 四上 …），不能统一写成三上
['bird', 'draw', 'my'].forEach((k) => {
  (dbg.sentList(k) || []).forEach((o) => {
    assert.ok(/^[三四五六][上下] · /.test(o.from || ''), '弹层出处要写年级，实际「' + o.from + '」');
  });
});
assert.ok(dbg.sentList('bird').some((o) => o.head === 'bird' && /Unit 1/.test(o.from || '')),
  'bird 自己那条的出处应该是 Unit 1');

// my 在 39 条里出现多次，弹层会列出十几条
assert.ok(dbg.sentenceCountFor('g3', 'my') >= 8, 'my 的共现句数应该 ≥8，实际 ' + dbg.sentenceCountFor('g3', 'my'));

// 没有例句的词返回 0（药丸画灰态）
assert.strictEqual(dbg.sentenceCountFor('g6', 'zzzz'), 0, '没有例句的词应该是 0 条');

// 弹框排版：每个有例句的词最多两行，字号不低于 18
const allWords = [];
Object.keys(SENT).forEach((bookId) => {
  (BOOKS[bookId].chapters || []).forEach((c) => (c.words || []).forEach((w) => {
    if (typeof SENT[bookId][w.en] === 'string') allWords.push([bookId, w.en]);
  }));
});
allWords.forEach((pair) => {
  const r = dbg.dialogSent(pair[1]);
  assert.ok(r.lines.length <= 2, pair[1] + ' 在弹框里排了 ' + r.lines.length + ' 行，超过两行');
  assert.ok(r.fs >= 18, pair[1] + ' 的字号降到 ' + r.fs + 'px 了，源数据该限长');
});

// 弹框几何：四线格基线在第三条线上，down-stroke 还要往下走一截，中文不能被压到；
// 例句也不能压到按钮。数值与 drawSpellDialog 保持一致。
(function checkDialogGeo() {
  const H = 812;
  const staffTop = 90, staffH = 78, padY = 8;
  const lineGap = (staffH - padY * 2) / 3;
  [[1, 364], [2, 392]].forEach((pair) => {
    const lines = pair[0], cardH = pair[1];
    const cardY = H / 2 - cardH / 2;
    const descender = cardY + staffTop + padY + 2 * lineGap + 12;   // 下伸笔画最远点
    const meaningTop = cardY + 208 - 12;
    const sentBottom = cardY + (lines > 1 ? 272 : 244) + 10;
    const btnTop = cardY + cardH - 84;
    assert.ok(meaningTop - descender >= 24, lines + ' 行时中文离下伸字母只有 ' + Math.round(meaningTop - descender) + 'px，会贴在一起');
    assert.ok(btnTop - sentBottom >= 20, lines + ' 行时例句压到按钮（间距 ' + Math.round(btnTop - sentBottom) + 'px）');
    assert.ok(cardY >= 44, lines + ' 行时卡片顶进状态栏（cardY=' + Math.round(cardY) + '）');
  });
})();

// 弹层「其他句子」块：出处必须贴着自己那句，而不是离下一句更近。
// 11px 字 ascent≈8 / descender≈2，15px 字 ascent≈11 / descender≈4，块顶到首行基线 14。
(function checkLexOthGeo() {
  const m = dbg.lexOth();
  assert.ok(m && m.lh > 0, '拿不到弹层排版参数 __debug.lexOth()');
  [1, 2, 3].forEach((n) => {
    const lastBase = m.firstBase + (n - 1) * m.lh;          // 最后一行句子基线
    const fromBase = lastBase + m.fromDrop;                  // 出处基线
    const blockH = n * m.lh + m.pad;
    const gapUp = (fromBase - 8) - (lastBase + 4);           // 句子底 → 出处顶
    const gapDown = (blockH + 3) - (fromBase + 2);           // 出处底 → 下一条句子顶
    assert.ok(gapUp >= 2 && gapUp <= 8,
      n + ' 行时出处离自己那句 ' + gapUp + 'px，成组关系不明显');
    assert.ok(gapDown >= 12,
      n + ' 行时出处离下一句只有 ' + gapDown + 'px，会被读成下一句的来源');
    assert.ok(gapDown - gapUp >= 8,
      n + ' 行时上下净空差太小（上 ' + gapUp + ' / 下 ' + gapDown + '），归组会混乱');
  });
})();

console.log('SENTENCES_OK total=' + checked + ' units=' + Object.keys(SENT).filter(function (b) { return String(b).charAt(0) !== 'p'; }).length);
