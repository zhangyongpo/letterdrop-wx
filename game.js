// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// game.js —— 微信小游戏版（原生 Canvas 2D，无 DOM / 无 WXML）
// 找字母含两种玩法：
//   ① 字母掉落：App 报出目标字母读音，屏幕上 6 个字母（3列×2排）掉落，
//      玩家在落地前点中正确字母消除；不区分大小写；点错（干扰项）扣分（不低于0）；
//      目标字母落地漏点扣 1 命；每 10 组速度 +1 档（无上限）；3 命结束。
//   ② 字母点点：屏幕铺满大小写字母（每次 10~20 种、每种个数随机），播报目标字母两遍后
//      给 5 秒倒计时，限时内点出屏幕上全部该字母即进入下一个目标，倒计时重新开始计；
//      超时扣 1 命，点错（非目标字母）扣分；3 命结束。
// 所有平台 API 统一经 platform/adapter.js 收口，本文件不直接引用 wx。

const {
  LETTERS, GROUP_SIZE, COLS, MAX_TARGET_COUNT, GROUPS_PER_LEVEL,
  MAX_LIVES, CORRECT_SCORE, WRONG_PENALTY, speedForLevel, FIND_LETTER_ENABLED,
  LINK_WORD_MIN, LINK_WORD_MAX, LINK_FILL_RATIO,
  LINK_GRID_COLS, LINK_GRID_ROWS, LINK_MAX_WORD_LEN, LINK_DEFAULT_LOWERCASE,
  DICT_INTERVALS, DICT_DEFAULT_INTERVAL_IDX, DICT_DEFAULT_MODE, DICT_GAP_MS,
  BALL_COLS, BALL_RADIUS_MAX, BALL_DEFAULT_CHAIN, BALL_CHAIN_OPTIONS,
  BALL_PRESS_OPTIONS, BALL_DEFAULT_PRESS, BALL_FILL_RATIO,
  BALL_MAX_BOUNCE, BALL_TOP_BOUNCE
} = require('./config/gameConfig');
const {
  announceLetter, announceWord, speakWord, unlockAudio,
  speakSequence, stopSpeakSequence, stopAllAudio, applyAudioSettings, setFallbackNotifier,
  setGrade, isGradeReady, loadGradeAudio,
  PACK_GRADES, PACK_MB, isPacked, packedList, packedMb, totalMb, setPackScope, packGrades
} = require('./utils/audio');
const adapter = require('./platform/adapter');
const { buildPath: linkBuildPath } = require('./utils/link');
const { buildDictParts, wrapIndex } = require('./utils/dictation');
const progress = require('./utils/progress');
const settings = require('./utils/settings');
const MIN_PAIRS = require('./data/minimal_pairs');
const IPA = require('./data/ipa');   // 查词典页第二排的英式音标（tools/gen_ipa.js 生成）   // 最小对立对清单（离线生成，按册次分组）

// 英文印刷体（Andika，SIL 出品，OFL 开源可商用），专为初学者识字设计，字母形态清晰规范，
// 小写 a/g 为课本标准双体结构，最贴近小学英语书写印刷体。用于拼单词页。
// 平台的 loadFont 在游戏启动时加载一次，Canvas 用返回的字族名即可，加载完成前自动回退 sans-serif。
const SPELL_FONT = (typeof adapter.loadFont === 'function')
  ? adapter.loadFont('assets/fonts/andika.ttf')
  : null;
const { BOOKS, GRADES: JOININ_GRADES } = require('./data/book_index');
const textbook = require('./utils/textbook');   // 当前词库版本（外研 Join In / 人教 PEP）

// ============ 网页版 / 微信版的能力差异 ============
// 知识工具站里的网页版是「精简版」：只放三年级上册前两个单元的单词内容，其余单元/册次
// 照常列出来（册次可以切、单元卡片能看到章节名），但单元卡置灰、点上去提示去微信小游戏玩。
// 微信小游戏版（adapter.PLATFORM !== 'web'）一律不受这些限制。
const IS_WEB = adapter.PLATFORM === 'web';
const WEB_OPEN_GRADES = { g3: 1, p3: 1 };
// 网页版每册只放开前两个单元（外研三上 = Welcome + Unit 1，人教三上 = Unit 1 + Unit 2）。
// 其余单元只显示不开放；对应音频也已在打包时裁掉。
const WEB_UNITS_PER_BOOK = 2;
// bookId -> { chapterId: 1 }：网页版真正能进的单元
const WEB_OPEN_CHAPTERS = {};
function chapterLocked(bookId, chapterId) {
  if (!IS_WEB) return false;
  if (!WEB_OPEN_GRADES[bookId]) return true;          // 整册都不开放
  const set = WEB_OPEN_CHAPTERS[bookId];
  return !set || !set[chapterId];
}
// 册次：网页版照常可切换（让用户能看到每册有哪些单元），只是里面的单元是灰的
function gradeLocked() { return false; }
function openGrades(list) { return IS_WEB ? list.filter((g) => WEB_OPEN_GRADES[g.id]) : list; }
// 开放范围内重算「全部单元」词表，过滤最小对立对；章节本身保留，供首页展示灰卡
function trimWebBooks() {
  if (!IS_WEB) return;
  Object.keys(WEB_OPEN_GRADES).forEach((id) => {
    const b = BOOKS[id];
    if (!b || !b.chapters) return;
    const open = b.chapters.slice(0, WEB_UNITS_PER_BOOK);
    WEB_OPEN_CHAPTERS[id] = {};
    open.forEach((c) => { WEB_OPEN_CHAPTERS[id][c.id] = 1; });
    if (b.all) {
      const words = [];
      b.chapters.forEach((c) => {
        if (!WEB_OPEN_CHAPTERS[id][c.id]) return;
        (c.words || []).forEach((w) => words.push(w));
      });
      b.all.words = words;
    }
    const mp = MIN_PAIRS[id];
    if (mp && mp.pairs) {
      mp.pairs = mp.pairs.filter((p) => WEB_OPEN_CHAPTERS[id][p.unitA] && WEB_OPEN_CHAPTERS[id][p.unitB]);
      mp.wordCount = mp.pairs.length;
    }
  });
}
trimWebBooks();
// 微信小游戏里搜得到的名字，弹窗引导用
const WX_GAME_NAME = '字母拼拼';

// 当前词库版本的册次列表：外研六册或人教六册，由 applyTextbook 重建。
// 其余代码一律读这个变量，不要直接读 book_index 的 GRADES。
let GRADES = JOININ_GRADES;   // 下方 initTextbook() 会按本地存储的版本覆盖一次

// 当前年级词库：六册词库（2024 审定外研剑桥 Join In 三起，三/四上+下册、五/六上）全部内置。
// 切换年级时由 setCurrentGrade 重算以下三个 let 变量，其余代码在运行时读取，无需改调用点。
let currentGradeId = 'g3';
let BOOK = BOOKS.g3;
let SPELL_CHAPTERS = BOOK.chapters.concat(BOOK.all);
// 六册发音 mp3 已全部生成并放入各册分包，所有章节（含 Plays）均开放，不再置灰。
let SPELL_OPEN = BOOK.chapters.filter((c) => !chapterLocked(currentGradeId, c.id)).map((c) => c.id);

// 记住首页选中的册（下次进来还是这本）。按词库分开记：外研记外研的册，人切记人教的册，
// 切回来仍是各自上次停的那本，不会串到另一套书的册次上。
function tbOfBookId(id) { return String(id || '').charAt(0) === 'p' ? 'pep' : 'joinin'; }
// 读「上次选中的册」：存的是 JSON 串（{joinin:'g4', pep:'p3'}），微信 storage 原样返回字符串，
// 这里统一解析；另外兼容更早的单值格式（直接存 'g3'）与理论上存在的对象形态。
// 注意：不解析的话拿到的是整串 JSON，既匹配不到册次，还会被当成 id 写回去把另一套书记录冲掉。
function readBookMap() {
  let saved = null;
  try { saved = adapter.getStorageSync('letterdrop_book'); } catch (e) { return {}; }
  if (saved && typeof saved === 'object') return saved;
  if (typeof saved !== 'string' || !saved) return {};
  try {
    const obj = JSON.parse(saved);
    if (obj && typeof obj === 'object') return obj;
  } catch (e) { /* 不是 JSON，按旧单值格式处理 */ }
  return BOOKS[saved] ? { [tbOfBookId(saved)]: saved } : {};
}
function saveBook() {
  const tb = textbook.current();
  const out = {};
  try {
    const old = readBookMap();
    Object.keys(old).forEach((k) => { if (old[k] && BOOKS[old[k]]) out[k] = old[k]; });
  } catch (e) {}
  if (navBookId && BOOKS[navBookId] && tbOfBookId(navBookId) === tb) out[tb] = navBookId;
  try { adapter.setStorageSync('letterdrop_book', JSON.stringify(out)); } catch (e) {}
}

function setCurrentGrade(id) {
  currentGradeId = BOOKS[id] ? id : 'g3';
  BOOK = BOOKS[currentGradeId];
  SPELL_CHAPTERS = BOOK.chapters.concat(BOOK.all);
  // 网页版只有前两个单元能进：SPELL_OPEN 决定「全部章节」合并范围和开放态
  SPELL_OPEN = BOOK.chapters.filter((c) => !chapterLocked(currentGradeId, c.id)).map((c) => c.id);
  chapterScrollY = 0;
  setGrade(currentGradeId); // 切换 audio.js 的发音查找年级
}

// 按 id 取词库版本（缺省回第一个），切版本时统一走这里拿卡片信息
function textbookById(id) {
  const list = textbook.list();
  return list.find((t) => t.id === id) || list[0];
}

// 按词库版本重建 GRADES：两套版本各六册，册次 id 前缀不同（外研 g / 人教 p）。
// 切版本是低频操作，但整整换一套书，首页年级条、年级页、离线音频页都要跟着变，
// 统一走这里，别在各处零散判断。
function gradesOfTextbook(id) {
  const t = textbookById(id);
  return t.grades ? t.grades : JOININ_GRADES;
}

function applyTextbook(id, silent) {
  const t = textbookById(id);
  if (!textbook.set(id)) {
    if (!silent) showToast(t.name + ' 词库整理中，下一版开放');
    return false;
  }
  GRADES = gradesOfTextbook(id);
  syncPackScope();
  // 换成另一套书 = 换成另一份学习记录（错词本、今日成果、连击、星级、字母最高分都各算各的）
  progress.setTextbook(textbook.current());
  best = progress.letterBest('drop');
  dotBest = progress.letterBest('dot');
  ballBest = progress.letterBest('ball');
  lastDropScore = progress.letterLast('drop');
  lastDotScore = progress.letterLast('dot');
  lastBallScore = progress.letterLast('ball');
  // 换词库等于换了一整套书：选中册回到第一册，年级条与首页滚动都归位
  // （网页版第一册就是三上，天然落在开放册里）
  navBookId = null;
  gradeScrollY = 0;
  navScrollY = 0;
  navBookScrollX = 0;
  const firstOpen = openGrades(GRADES)[0] || GRADES[0];
  const first = firstOpen ? firstOpen.id : 'g3';
  setCurrentGrade(first);
  saveBook();
  // 词典页的词表缓存是按「当前这套书」建的，换书必须作废，否则会继续显示上一套书的词
  lexAllCache = null;
  lexRows = [];
  lexQuery = '';
  return true;
}

// 家长设置里的「离线音频」只列当前词库真正有发音的册：
// 外研六册、人教六册现在都有配音，正常情况下列表就是全套；
// 过滤 noAudio 的逻辑保留着，将来某册临时缺音时不用再改这里。
function syncPackScope() {
  // 网页版只放三上的语音包，离线音频页也就只有这一册
  // （未开放册的分包没有下发，列出来点了只会「下载失败」）
  setPackScope(GRADES.filter((g) => !g.noAudio && !gradeLocked(g.id) && (!IS_WEB || WEB_OPEN_GRADES[g.id])).map((g) => g.id));
}

// 启动时对齐：上次选的若不是默认版本，把 GRADES 换过来
if (textbook.current() !== textbook.DEFAULT_ID) GRADES = gradesOfTextbook(textbook.current());
// 学习记录也按词库分支：外研 / 人教各一份，切版本就是切这份数据
progress.setTextbook(textbook.current());
syncPackScope();

// 字母徽标配色（彩色圆角方块，白字）
// 字母色盘：8 个色相，统一在同一明度（HSL l≈56%），避免有的刺眼有的发闷
const LETTER_COLORS = ['#ff7c1f', '#e93535', '#2a99f4', '#64b969', '#b45ac4', '#ffc71f', '#3fccde', '#eb3370'];

// iOS 音频会话解锁标记：首次用户触摸时激活，确保后续异步报音（字母掉落/拼词）在 iOS 出声
let touchUnlocked = false;

// 单调时钟：优先 performance.now（不受用户改系统时间 / 系统校时影响）；
// 小游戏环境若无 performance，则回退 Date.now，行为与改造前一致。
// 所有「时长 / 帧间隔」计算都必须走这里，不要直接调 Date.now。
const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
  ? () => performance.now()
  : () => Date.now();

// ---- 按需渲染（P1）----
// 静态页（导航 / 年级 / 章节 / 查词 / 统计 / 结算…）不再每帧重绘：
// 只有「状态变了、有触摸、或数据更新（分包进度等）」才画一帧。
// 动态页分两档：逐帧动画（掉落 / 对对碰翻牌 / 连连拖动）跑满帧；
// 只有倒计时与进度条在变的（点点 / 听写）30fps 足够，肉眼无差别。
const ANIM_FULL = { playing: 1, match: 1, link: 1 };
const ANIM_HALF = { dotMode: 1, dictation: 1 };
let needsDraw = true;      // 是否需要画下一帧
let marqueeDirty = false;  // 只有「文字跑马灯」在动：按 30fps 排队，不必满帧重绘
let lastDrawAt = 0;        // 上次绘制时刻（动态页节流用）
function markDirty() { needsDraw = true; }

// 文本测宽缓存：measureText 是每帧最贵的调用之一（查词页逐行 + 字号收缩循环）。
// key = 当前字体串 + 文本；拿不到字体串（个别基础库没有 font getter）时直接走原生，
// 宁可慢也不缓存错宽度。
// 容量：原来 800 条时「超了整表清空」。查词页 957 行、每行 1~2 次测量，滚一遍就要
// 1000~1900 条，缓存刚填满就被清光，随即全量重算——这是词典页发卡的直接原因。
// 现在放到 4000 条（够覆盖全站词表 × 常用字号），超限只淘汰最早的四分之一，
// 常用的页内字号与行文案始终留着，不再出现「清空 → 连锁重算」。
const TEXT_CACHE_MAX = 4000;
const textWidthCache = new Map();
// 命中率打点：整表清空式的旧实现会让 miss 暴涨，改完直接看这两个数就知道有没有效
let textCacheHit = 0;
let textCacheMiss = 0;
function measureTextCached(text) {
  const font = ctx.font;
  // 拿不到字体串时不要缓存（否则不同字号会共用一条宽度）
  if (typeof font !== 'string' || !font) return ctx.measureText(text).width;
  const key = font + '|' + text;
  let w = textWidthCache.get(key);
  if (w === undefined) {
    textCacheMiss += 1;
    if (textWidthCache.size >= TEXT_CACHE_MAX) {
      let n = 0;
      const drop = Math.floor(TEXT_CACHE_MAX / 4);
      for (const k of textWidthCache.keys()) {
        textWidthCache.delete(k);
        if (++n >= drop) break;
      }
    }
    w = ctx.measureText(text).width;
    textWidthCache.set(key, w);
  } else {
    textCacheHit += 1;
  }
  return w;
}

// ---- 音图切分（b·ir·d）---------------------------------------------------
// 纯逻辑在 utils/grapheme.js，数据在 data/grapheme_split.js（自动生成）。
// 这里只拿它决定绘制时的块间距；拼写判分、发音顺序、输入校验一律不变。
const { glyphUnits, chunkedWidth: measureChunkedWidth } =
  require('./utils/grapheme');

// ---- 认读闪卡 ------------------------------------------------------------
// 收录「音图规则失效、只能整词记」的词（data/whole_words.js）+「能切但有一处例外」的词。
// 记录在 utils/flash.js（独立 storage 键），只做自评，不影响错词本。
const flash = require('./utils/flash');
const phoneme = require('./utils/phoneme');
const sight = require('./utils/sight');
const ballLib = require('./utils/ballDrop');   // 字母连珠：网格格位 / 弹道 / 落点
const sfx = require('./utils/sfx');             // 短音效：连珠消除 / 失败（与单词录音分开的实例）
const { WHOLE: WHOLE_WORDS } = require('./data/whole_words');
const WHOLE_SET = new Set(WHOLE_WORDS);
const SENTENCES = require('./data/sentences');   // 每词一句真实用法句（只作题面，不朗读）

// 取某词在某册的例句。没有就返回 ''，界面按「没有这一行」处理，不留空位。
function sentenceOf(bookId, en) {
  const t = SENTENCES[bookId];
  if (!t) return '';
  const s = t[en];
  return typeof s === 'string' ? s : '';
}

// 册次 id → 词库版本 id（外研 joinin / 人教 pep）。两套书有同形词（orange、cold、coat），
// 「例句 N」必须按词库分开算，否则人教用户会看到外研的句子混进来。
let _bookTb = null;
function bookTextbook(bookId) {
  if (!_bookTb) {
    _bookTb = new Map();
    textbook.list().forEach((t) => {
      (t.grades || []).forEach((g) => _bookTb.set(g.id, t.id));
    });
  }
  return _bookTb.get(String(bookId || '')) || '';
}

// 反向索引：单词 → 用到它的句子（含它自己那句）。词典的「例句 N」和弹层都靠它。
// 一个词不只在自己那句里出现（bird 也出现在 draw 的句子里），这才是「看用法」的价值。
// 首次用到时建一次，1677 句 × 平均 8 词 ≈ 1.3 万条，之后常驻。
//
// 顺序必须显式排：低年级在前 → 词库章节在前 → 册内词表顺序。
// 不能靠「对象键顺序恰好等于词库顺序」——sentences.js 哪天按字母序重排，展层顺序就会
// 静默变成字母序，没有任何断言会响。所以每条都带 bookIdx / chapIdx，建完统一排一次。
let _sentIndex = null;
function sentIndex() {
  if (_sentIndex) return _sentIndex;
  const idx = new Map();
  const bookIds = Object.keys(BOOKS);

  Object.keys(SENTENCES).forEach((bookId) => {
    const table = SENTENCES[bookId];
    const book = BOOKS[bookId];
    const bi = bookIds.indexOf(bookId);
    const bookIdx = bi < 0 ? 99 : bi;      // 认不出的册次排最后，不参与词库序
    const tb = bookTextbook(bookId);       // 属于哪套词库，供「按词库分割」过滤

    // 词 → 所属章节：出处文案、章节序号、册内词序一次算好，弹层里不用再反查
    const chapOf = new Map();
    ((book && book.chapters) || []).forEach((ch, ci) => {
      const from = shortGrade(book.title) + ' · ' + chapterLabelEn(ch);
      (ch.words || []).forEach((w, wi) => {
        const k = String(w.en).toLowerCase();
        if (!chapOf.has(k)) chapOf.set(k, { chapIdx: ci, chId: ch.id, wordIdx: wi, from: from });
      });
    });

    Object.keys(table).forEach((head) => {
      const sent = table[head];
      if (typeof sent !== 'string') return;
      const meta = chapOf.get(String(head).toLowerCase()) ||
        { chapIdx: 99, wordIdx: 99, from: book ? shortGrade(book.title) : bookId };
      // 网页版：只把「开放的册 + 开放的单元」的句子放进反向索引，
      // 否则词典里点开一个词，靠「其他例句」还能翻到未开放单元的句子
      if (IS_WEB) {
        if (!WEB_OPEN_GRADES[bookId]) return;
        if (!meta.chId || chapterLocked(bookId, meta.chId)) return;
      }
      const toks = sent.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/);
      const seen = new Set();
      toks.forEach((tk) => {
        if (!tk || seen.has(tk)) return;      // 同一句里重复出现只记一次
        seen.add(tk);
        let arr = idx.get(tk);
        if (!arr) { arr = []; idx.set(tk, arr); }
        arr.push({
          bookId: bookId, tb: tb, head: head, sent: sent,
          bookIdx: bookIdx, chapIdx: meta.chapIdx, wordIdx: meta.wordIdx, from: meta.from
        });
      });
      // 词条本身也要能查到这句：带连字符/空格的词（T-shirt、ping-pong、two o'clock、
      // try sth on、Hong Kong-Zhuhai-Macao Bridge）分词后不是完整 token，只按句子切词建索引
      // 会让「例句 N」显示 0、点不开，明明有例句却查不到。这里补一条以词条为键的记录。
      const headKey = String(head || '').toLowerCase().trim();
      if (headKey && !seen.has(headKey)) {
        let arr = idx.get(headKey);
        if (!arr) { arr = []; idx.set(headKey, arr); }
        if (!arr.some((o) => o.bookId === bookId && o.sent === sent)) {
          arr.push({
            bookId: bookId, tb: tb, head: head, sent: sent,
            bookIdx: bookIdx, chapIdx: meta.chapIdx, wordIdx: meta.wordIdx, from: meta.from
          });
        }
      }
    });
  });

  // sort 在 V8 是稳定的；三级键排完，同章内就是词库词表顺序，与 sentences.js 的书写顺序无关
  idx.forEach((arr) => {
    arr.sort((a, b) => (a.bookIdx - b.bookIdx) ||
      (a.chapIdx - b.chapIdx) ||
      (a.wordIdx - b.wordIdx));
  });

  _sentIndex = idx;
  return idx;
}

// 用到某词的全部句子，只留同一套词库的（外研词不混人教句，反之亦然）。
// 不传 bookId 或认不出册次时退回全量，供自检按数据面核对。
function sentListFor(bookId, en) {
  const arr = sentIndex().get(String(en || '').toLowerCase()) || [];
  const tb = bookTextbook(bookId);
  return tb ? arr.filter((o) => o.tb === tb) : arr;
}

// 这个词在本词库一共出现在几句里。没例句的词返回 0，界面把药丸画成灰态。
function sentenceCountFor(bookId, en) {
  return sentListFor(bookId, en).length;
}

// 例句列表的顺序：以「学生当前在学的那册」为锚，越近的册越靠前。
// 六年级：6 → 5 → 4 → 3 → 2；四年级：4 → 3 → 5 → 2 → 6（同距离时低册的那本先，已学过更该复习）。
// 原来一律从三上往下排，六年级点开高频词先看到一堆一二年级句子的感觉正好相反。
function sentBookRank(bookId) {
  const i = GRADES.findIndex((g) => g.id === bookId);
  return i < 0 ? 99 : i;
}
function sortSentByNear(arr, anchorId) {
  const base = sentBookRank(anchorId || currentGradeId);
  return arr.slice().sort((a, b) => {
    const pa = sentBookRank(a.bookId);
    const pb = sentBookRank(b.bookId);
    const da = Math.abs(pa - base);
    const db = Math.abs(pb - base);
    if (da !== db) return da - db;
    if (pa !== pb) return pa - pb;         // 同距离：低册（已学过的）先
    if (a.chapIdx !== b.chapIdx) return a.chapIdx - b.chapIdx;
    return a.wordIdx - b.wordIdx;
  });
}

// 行尾「例句 N」药丸：橙描边 = 可点，和弹框里的「听发音」同一套视觉语言。
// N=0 时画灰态、不响应点击（这个词还没有例句）。
function drawSentPill(rect, n) {
  const on = n > 0;
  ctx.fillStyle = tone(on ? surface(0.98) : surface(0.82));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(on ? 1.6 : 1);
  ctx.strokeStyle = tone(on ? '#ff7a18' : 'rgba(138,90,43,0.22)');
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '13px sans-serif';
  ctx.fillStyle = tone(on ? '#ff7a18' : 'rgba(138,90,43,0.45)');
  ctx.fillText(on ? ('例句 ' + n) : '例句 —', rect.x + rect.w / 2, rect.y + rect.h / 2);
}

function chunkedWidth(units, gap) {
  return measureChunkedWidth(units, gap, measureTextCached);
}

// 不做块隔离：清掉块边界（chunkStart），保留字符与「例外块」的琥珀色。
// 全站除「整体认读 · 拼写输入栏」以外，一律用这个：词就是一行等距字母。
// 结果按词缓存：列表滚动时每帧、每行都要这份数组，不缓存等于每秒新建上千个对象，GC 会抖。
const flatUnitsCache = new Map();
function flatUnits(word) {
  const k = String(word);
  const hit = flatUnitsCache.get(k);
  if (hit) return hit;
  const v = glyphUnits(k).map((u) => ({ ch: u.ch, chunkStart: false, exc: u.exc }));
  if (flatUnitsCache.size >= 1600) flatUnitsCache.clear();
  flatUnitsCache.set(k, v);
  return v;
}

// 绘制圆角矩形路径（兼容各基础库，不依赖 ctx.roundRect）
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 返回打乱后的数组副本
function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 点是否落在矩形内（矩形以左上角 x,y 描述）
function hit(rect, px, py) {
  return rect && px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

// ---- 初始化画布 ----
const canvas = adapter.createCanvas();
const ctx = canvas.getContext('2d');
const sys = (adapter.getWindowInfo ? adapter.getWindowInfo() : adapter.getSystemInfoSync()) || adapter.getSystemInfoSync();
const dpr = sys.pixelRatio || 2;
const W = sys.windowWidth || sys.screenWidth || 320;
const H = sys.windowHeight || sys.screenHeight || 568;
// 全面屏安全区：底部小黑条(home indicator)与顶部状态栏/刘海的避让距离(逻辑像素)。
// 从 safeArea 推导（safeArea.bottom 是距屏幕顶部的安全区下沿，故底部 inset = H - bottom）。
// 部分基础库/模拟器不返回 safeArea，此时退化为 0，不改变旧有布局。
const SA = sys.safeArea || null;
const SAFE_TOP = SA && typeof SA.top === 'number' ? Math.max(0, SA.top) : 0;
const SAFE_BOTTOM = SA && typeof SA.bottom === 'number' ? Math.max(0, H - SA.bottom) : 0;
// 内容区上下沿：各页面贴边元素以这两个值为基准，避免被状态栏/小黑条遮挡。
const CONTENT_TOP = SAFE_TOP;
const CONTENT_BOTTOM = H - SAFE_BOTTOM;
// 滚动列表底部的统一留白（避开小黑条），draw 与 onTouchMove 共用，保证点击区与绘制一致。
const LIST_BOTTOM = CONTENT_BOTTOM - 20;

// ---- 全局标题体系（一次定义，各页共用）----
// T1 页面标题 / T2 副标题 / T3 分区标签；纵坐标统一从安全区往下推，切页不再上下跳。
// 首页是封面页，标题仍是品牌级 36，不参与这套（见 drawNav）。
const TYPE_T1 = Math.min(32, W * 0.0853);
const TYPE_T2 = Math.min(15, W * 0.0400);
const TYPE_T3 = Math.min(13, W * 0.0347);
const TITLE_Y = SAFE_TOP + 46;
const SUB_Y = TITLE_Y + 32;
const META_Y = TITLE_Y + 56;
const CARD_TITLE_PX = 28;          // 大卡标题（必须小于 T1，层级才不倒挂）
const CARD_TITLE_SM = 22;          // 小卡 / 扁卡标题（同一层级的卡必须同字号）
const CARD_R_LG = 18, CARD_R_SM = 14;      // 卡片圆角两档
const CARD_BD_LG = 2.5, CARD_BD_SM = 2;    // 卡片描边两档
canvas.width = W * dpr;
canvas.height = H * dpr;
ctx.scale(dpr, dpr);

// 背景渐变：每次切换配色模式都重建渐变对象。Canvas 的 addColorStop 是「追加」而非覆盖，
// 在同一个渐变上重复 addColorStop 同一偏移不会替换旧颜色（旧颜色仍生效），所以不能原地改色。
let bgGrad = null;
function applyEyeCare() {
  bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  if (settings.ink()) {
    // 黑白（墨水屏）：整屏一个纸色，不做渐变——真墨水屏底色是均匀的，出现渐变就露馅
    bgGrad.addColorStop(0, '#cdcac2');
    bgGrad.addColorStop(1, '#cdcac2');
  } else if (settings.eyeCare()) {
    // 护眼：低饱和豆沙绿，长时间看更柔和
    bgGrad.addColorStop(0, '#e2eed9');
    bgGrad.addColorStop(1, '#c7ddbb');
  } else {
    bgGrad.addColorStop(0, '#fff3e0');
    bgGrad.addColorStop(1, '#ffe0b2');
  }
}
applyEyeCare();

// 灰阶：把任意颜色按感知亮度压成墨水屏灰阶（黑白模式）。非黑白模式原样返回。
// 所有 ctx.fillStyle / strokeStyle / shadowColor 都经过这里，所以整屏（含渐变以外的色块、
// 文字、描边、图表）统一变成灰阶，而不是只换背景留一堆彩色卡。
//   映射：g = 36 + l * 0.714 → 纯白压到 218（纸白），纯黑抬到 36（纸墨）。
//   范围刻意比屏幕窄：真墨水屏对比只有 5:1 左右，压到 218/36 才不刺眼，
//   配合 inkCard/inkText 的排版语义，灰阶不会出现「中灰糊成一片」。
const TONE_BASE = 36, TONE_K = 0.714;
const _toneCache = {};
function tone(color) {
  if (!settings.ink()) return color;
  if (typeof color !== 'string') return color;          // CanvasGradient / Pattern 原样放过
  const hit = _toneCache[color];
  if (hit) return hit;
  let out = color;
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color);
  const r = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(color);
  let rr, gg, bb, aa;
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    rr = parseInt(h.slice(0, 2), 16); gg = parseInt(h.slice(2, 4), 16); bb = parseInt(h.slice(4, 6), 16);
    aa = 1;
  } else if (r) {
    rr = parseFloat(r[1]); gg = parseFloat(r[2]); bb = parseFloat(r[3]);
    aa = r[4] == null ? 1 : parseFloat(r[4]);
  } else {
    // 'white' / 'transparent' / hsl() 之类：不认识的交给浏览器，原样返回
    _toneCache[color] = color;
    return color;
  }
  const l = 0.299 * rr + 0.587 * gg + 0.114 * bb;
  const g = Math.max(0, Math.min(255, Math.round(TONE_BASE + l * TONE_K)));
  // 三通道各偏一点（R+3 / G+1 / B-4）：纯中性灰在屏幕上偏冷、发「金属灰」，
  // 轻微纸色偏移才有墨水屏那种暖白纸的观感；偏移量固定，所以仍是一条灰阶，不会串色。
  const cr = Math.max(0, Math.min(255, g + 3));
  const cg = Math.max(0, Math.min(255, g + 1));
  const cb = Math.max(0, Math.min(255, g - 4));
  out = aa >= 1 ? 'rgb(' + cr + ',' + cg + ',' + cb + ')' : 'rgba(' + cr + ',' + cg + ',' + cb + ',' + aa + ')';
  _toneCache[color] = out;
  return out;
}

// ── 黑白（墨水屏）的「排版语义」─────────────────────────────────────
// 真墨水屏上，实心色块并不印成深灰色块，而是「纸白底 + 墨线框 + 墨字」；
// 只有关键操作才反白（墨块 + 纸白字）。屏幕上模拟这个观感，光把橙转成中灰是做不到的，
// 所以黑白模式下这几类角色换成固定的纸/墨两色，再交给 tone() 落成灰阶：
//   纸 → '#ffffff' → 218，墨 → '#000000' → 36
// 关闭 / 护眼时这些函数一律原样返回入参，绘制结果与改造前逐像素一致。
function inkCard(color) { return settings.ink() ? '#ffffff' : color; }        // 块底（纸白）
function inkText(color) { return settings.ink() ? '#000000' : color; }        // 块上主字（墨）
function inkSub(color) { return settings.ink() ? 'rgba(0,0,0,0.72)' : color; } // 块上次字
// 第三级：出处、例句这类补充信息。比 inkSub 再淡一档，但仍明显深于纸白，
// 叠在 218 的纸上约落 112，和正文 36 / 次字 87 拉开三档层级又不会糊。
function inkSubSoft(color) { return settings.ink() ? 'rgba(0,0,0,0.58)' : color; }
function inkTrack(color) { return settings.ink() ? 'rgba(0,0,0,0.16)' : color; } // 块内轨道 / 底纹
function inkKey(color) { return settings.ink() ? '#000000' : color; }         // 关键操作块（反白）
function inkKeyText(color) { return settings.ink() ? '#ffffff' : color; }     // 反白块上的字
function inkLineWidth(w) { return settings.ink() ? Math.max(1.2, w * 0.55) : w; } // 纸上的线要细
// 页面主标题：纸上标题就是最黑那一档，而深棕 #5a2d00 转灰只落在 74，和正文 107 只差 33 级，
// 版面主次全靠字号硬撑。黑白模式把标题直接压到墨黑，正文保持原灰阶。
function inkTitle(color) { return settings.ink() ? '#000000' : color; }

// 表面色：所有「白底板」（卡片 / 行 / 浮层 / 按钮底）统一走 surface()，
// 护眼模式下换成暖绿白，避免只换背景、内容区还是一片纯白（那样绿底白卡反而更刺眼）。
// 黑白模式交给 tone() 统一转灰阶，这里仍返回白，保持单一职责。
// 三档：0.98 浮层与输入栏 / 0.95 内容卡与按钮 / 0.82 小控件（chip、返回键、轻条）
const SURFACE_NORMAL = [255, 255, 255];
const SURFACE_EYE = [237, 244, 230];
const SURFACE_ALPHA = { lg: 0.98, md: 0.95, sm: 0.82 };
const _surfaceCache = {};
function surface(level) {
  const a = typeof level === 'number' ? level : (SURFACE_ALPHA[level] || SURFACE_ALPHA.md);
  const eye = settings.eyeCare();
  const k = (eye ? 'e' : 'n') + a;
  let v = _surfaceCache[k];
  if (!v) {
    const c = eye ? SURFACE_EYE : SURFACE_NORMAL;
    v = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
    _surfaceCache[k] = v;
  }
  return v;
}
// ---- 游戏状态 ----
// state: 'nav' | 'playing' | 'dotMode' | 'gameover' | 'confirmExit'
//         | 'grade' | 'loading' | 'loadFail' | 'chapter' | 'spellMode'
//         | 'spellConfig' | 'spell' | 'wordList' | 'match' | 'link' | 'dictation' | 'meaning'
//         | 'dotConfig' | 'progress' | 'settings' | 'minpair'
//   progress    —— 错词本 + 学习统计（错词复习 / 清除记录）
//   settings    —— 家长设置（音量 / 语速 / 拼读节奏 / 护眼 / 恢复默认）
//   minpair     —— 听音辨音：最小对立对（两词只差一个音素），2 选 1 听音辨词
//   nav         —— 首页：三张卡直达（字母掉落 / 字母点点 / 拼单词），原「找字母」二级页已合并
//   playing     —— 找字母·字母掉落 游戏中
//   dotConfig   —— 字母点点二级页（选择单局用时：30 / 60 / 90 / 120 秒）
//   dotMode     —— 找字母·字母点点 游戏中（屏幕铺满字母，限时内清空整屏）
//   confirmExit —— 找字母游戏中点击“退出”后的二次确认弹框（游戏暂停）
//   grade       —— 拼单词：一级菜单（三~六年级共 6 册，卡片可上下滑动）
//   loading     —— 年级发音分包下载中（进度条）
//   loadFail    —— 分包下载失败（可重试 / 仍要进入，没录音的词只提示没录音）
//   chapter     —— 拼单词：二级菜单（具体章节 + 全部章节）
//   spellMode   —— 练习模式选择（拼一拼 / 拼一拼·整读 / 选一选 / 听—写 / 拼句子 / 全部单词 / 对对消 / 连一连）
//   meaning     —— 选一选（词义四选一）：英→中 / 听音→中 / 中→英 三个方向，10 题一轮
//   spellConfig —— 单词拼写的二级配置页（练习方式：听音拼单词 / 中文转单词；干扰强度：无 / 一倍 / 两倍）
//   spell       —— 拼单词：拼写练习（含答对后的弹框）
//   link        —— 连一连：字母网格拖动连线找词（含答对弹框与完成态）
//   dictation   —— 单词听写：按间隔自动翻词并循环，四种发音模式，可手动上/下一个
let state = 'nav';
// 是否处于「切到后台」状态：为 true 时主循环不推进逻辑、不重绘，音频已全部停止。
let appHidden = false;
// 最近一次 draw() 所绘制的状态。各页按钮矩形都由 draw 写入全局变量，
// 触摸前若发现 layoutState 与 state 不一致（状态刚切换、这一页还没画过），
// 就先补画一帧再判定命中，避免点到上一页残留的按钮区域。
let layoutState = null;
let best = progress.letterBest('drop');            // 找字母历史最高分（已下架，仅历史数据）
// 上一局得分（每种玩法分开存），结算页用来显示「比上次 ±N」的进步
let lastDropScore = progress.letterLast('drop');
let lastDotScore = progress.letterLast('dot');
let lastBallScore = progress.letterLast('ball');
let score = 0;
// 本局统计：开始时间、命中数、失误数（点错 + 漏掉），用于结算页正确率/用时
let sessionStartMs = 0;
let sessionHits = 0;
let sessionMisses = 0;
let sessionPrevScore = 0;   // 进入本局时的「上次得分」，用于结算页算进步（本局已结束也能对比）
let sessionRecorded = false; // 本局是否已写入学习记录（防 endGame 重复调用重复计数）
// 学习时长累计：只在真实练习页面计时，每 15 秒落盘一次，离开练习页/切后台时把零头也记上。
// 按「当前处在哪个玩法」分开累计（learnPend），落盘时写进当天的分模块时长。
let learnLastMs = 0;
let learnAccMs = 0;                 // 距上次落盘的毫秒总量（达到 15s 触发一次 flush）
let learnPend = {};                 // {mode: ms} 待落盘的分模块累计
let lives = MAX_LIVES;
let groupLevel = 1;
let groupsPlayed = 0;
let letters = [];
let target = '';                 // 当前要找的字母（大写）
let foundThisGroup = 0;
let totalTargetsThisGroup = 0;
let groupActive = false;
let spokenThisGroup = false;     // 本组是否已在第一排出现后播报过目标
let lastTime = nowMs();
let groupTimer = null;
let scoreBumpTimer = 0;          // 得分 +分 放大动画剩余时间(ms)
let restartBtn = null;           // 结束页“再来一局”按钮区域
let navCards = [];               // 首页十张菜单卡的可点击区域 [{rect, key}]
let navBookChips = [];           // 首页「拼单词」组的册次选择条 [{rect, id}]
let navBookId = (function () {          // 首页选中的册；null 表示跟随 currentGradeId
  const tb = textbook.current();
  try {
    const id = readBookMap()[tb] || '';
    // 只认当前词库的册次：另一套书的册 id（g3 / p3）不能拿来当这本书的选中项
    return (id && BOOKS[id] && tbOfBookId(id) === tb) ? id : null;
  } catch (e) {
    return null;
  }
})();
let navPendingChapter = null;    // 首页点了单元但该册发音还没下载：下载完直接进模式页
let navBookScrollX = 0;          // 册次 chip 行的横向滚动偏移（窄屏才有内容可滚）
let navChipRowRect = null;       // chip 行可视区，供拖动判定
let navChipMaxScroll = 0;        // chip 行最大可滚距离，0 表示一屏放得下
let navChipDrag = null;          // {x0, scroll0, moved, id}：从 chip 行起手的拖动/点击
let navScrollY = 0;              // 首页整页纵向滚动偏移
let navMaxScrollY = 0;           // 首页最大可滚距离（内容超过一屏才有）
let navTouchStartY = null;       // 首页整页滑动的起手 Y
let navScrollStartY = 0;         // 起手时的 navScrollY，拖动时据此算新偏移
let navTouchMoved = false;       // 首页是否发生了纵向滑动（防止滑动误触卡片）
let navPendingCard = null;       // 首页按下时命中的卡，抬手且未滑动才执行
let navPendingMinPair = false;   // 点辨音入口但该册发音未下载：下完自动进辨音页

// ---- 查词典（dict）页状态 ----
// 全量词条（六册 × 全部单元）扁平表，首次进词典页时构建一次，之后复用。
// 每行：{ en, cn, grade（三上）, unit（Unit 1 / Welcome unit） }
let lexAllCache = null;
let lexQuery = '';              // 搜索词（中英通用）
let lexRows = [];               // 当前命中结果（每帧重算，滚动上限也用它）
let lexScrollY = 0;
let lexTyping = false;          // 软键盘是否被本页唤起（用于「点空白处收起」）
let lexKeyboardBound = false;
let lexPageBack = null;          // 词典页左上返回（听写页另有一个 back 按钮，别撞名）
let lexSearchBox = null;        // 搜索框矩形（点它唤起键盘）
let lexClearBtn = null;         // 搜索框右侧 ✕
let lexListTop = 0;             // 列表可视区（draw 与 onTouchMove 共用）
let lexListBottom = 0;
let lexTouchStartY = 0;         // 按下点，用于判断是否在拖动列表
let lexTouchStartX = 0;         // 起手 x：与 y 一起判定「点」还是「滑」
// 按下只「记账」不执行：列表页上手指常从行内小喇叭/例句药丸上起手再滑走，
// 若按下即响应就会「点一下喇叭又顺手滑了一屏」。抬手且位移没超阈值才真正执行。
let lexTapAction = null;
let lexTapMoved = false;
let lexSpeakers = [];           // 每行小喇叭的可点区域 [{rect, word, bookId}]
// 词典一行：单词 / 中文 / 所属单元。例句不占行，走行尾「例句 N」药丸打开弹层。
// draw 与 onTouchMove 共用，避免两边各写一份导致滚动上限对不上。
const LEX_ROW_H = 86, LEX_ROW_GAP = 8;
let lexRowRects = [];           // 每行 {key, y, h}，点行定位与弹层打开位置
let lexSentBtns = [];           // 行尾「例句 N」药丸的可点区域 [{rect, en, cn, bookId, grade, unitEn, n}]
let lexSentPanel = null;        // 用法弹层 {en, cn, own, others[], scrollY}；null = 不显示
let lexSentDragY = null;        // 弹层内滚动的上一次手指 y
let lexAudioDl = null;          // 词典发音分包下载中 {gid, name, word, pct}
let lexDlGen = 0;               // 下载代号：换词/换册点击后，旧回调自行作废
let lexBookId = '';             // 章节筛选：'' = 全部章节；否则是册 id（g3/g3b/…）
let lexBookChips = [];          // 章节筛选 chip 的可点区域 [{id, rect}]
let lexMarquee = false;         // 本帧是否有「宽不下的单元标题」在滚动（需要持续重绘）


// 把「三年级上册」压成「三上」，给首页册次 chip 用
function shortGrade(title) {
  const t = String(title || '');
  const m = t.match(/^([三四五六])年级\s*([上下])册$/);
  return m ? m[1] + m[2] : t.slice(0, 3);
}

// 把「Unit 1 · 交友问候」「Welcome unit（起始单元）」拆成 主标题 + 副标
function splitUnitTitle(name) {
  const s = String(name || '');
  const i = s.indexOf(' · ');
  if (i > 0) return { main: s.slice(0, i), sub: s.slice(i + 3) };
  const m = s.match(/^(Welcome\s*unit)[（(]\s*(.+?)\s*[）)]$/i);
  if (m) return { main: 'Welcome', sub: m[2] };
  return { main: s, sub: '' };
}

// ============ 查词典（dict）============
// 全量词条扁平表：按「册（GRADES 顺序）→ 单元（词库原序）→ 词表原序」排。
// 同一个单词在不同单元/不同册重复出现时各留一条——每行的年级与单元都是真实出处，
// 孩子能顺着「三上 · Unit 1」直接找回课本位置。
function lexEntries() {
  if (lexAllCache) return lexAllCache;
  const out = [];
  GRADES.forEach((g) => {
    // 网页版词典只收三上开放的两个单元（其余册要点进微信小游戏才有）
    if (!WEB_OPEN_GRADES[g.id] && IS_WEB) return;
    const book = BOOKS[g.id];
    const chs = (book && book.chapters) || [];
    chs.forEach((ch) => {
      if (chapterLocked(g.id, ch.id)) return;
      const unit = String(ch.name || '');
      const unitEn = chapterLabelEn(ch);
      (ch.words || []).forEach((w) => {
        const en = String(w.en || '').trim();
        if (!en) return;
        out.push({
          en: en,
          cn: String(w.cn || '').trim(),
          grade: shortGrade(g.title),
          bookId: g.id,
          unit: unit,
          unitEn: unitEn
        });
      });
    });
  });
  lexAllCache = out;
  return out;
}

// 单元标题的英文：优先数据里的 en 字段（三上是补的意译，其余册本来就有英文），
// 没有就用「Unit 1 · Class rules」的后半段；后半段仍是中文的（如 Plays · 剧本词汇）保留前半段。
function chapterTitleEn(ch) {
  if (!ch) return '';
  if (ch.en) return String(ch.en);
  const parts = splitUnitTitle(ch.name);
  if (parts.sub && !/[\u4e00-\u9fa5]/.test(parts.sub)) return parts.main + ' · ' + parts.sub;
  return parts.main || String(ch.name || '');
}

// 单元卡的英文名：数据里的 en 字段优先（三上是补的意译）；否则取「Unit 1 · School things」
// 的后半段——但后半段仍是中文（如 Plays · 剧本词汇）就不硬凑，返回空串让卡片走单行。
function unitNameEn(ch) {
  if (!ch) return '';
  if (ch.en) return String(ch.en).trim();
  const t = splitUnitTitle(ch.name);
  const cand = (t.sub || '').trim();
  return cand && !/[\u4e00-\u9fa5]/.test(cand) ? cand : '';
}

// 页内章节标题统一走英文：「Unit 1 · Greetings」；Welcome 这种主标就是英文的只留一份，
// 「全部单元」保持中文（孩子要认得出这是整册合集）。
function chapterLabelEn(ch) {
  if (!ch) return '';
  if (ch.all || ch.id === 'all') return '全部单元';
  const t = splitUnitTitle(ch.name);
  const en = unitNameEn(ch);
  if (!en) return String(t.main || ch.name || '');
  return en.toLowerCase() === String(t.main).toLowerCase() ? en : t.main + ' · ' + en;
}

// 中英双通道检索 + 章节筛选，结果统一按英文首字母 A→Z 排（同词按词库顺序稳定）。
// 空查询返回当前章节范围的全部词。
// 筛选结果只跟「册 + 关键词」有关。列表页每帧都会问一次，
// 不缓存就等于每帧对 957 个词做一次 filter + sort，滚动和跑马灯都会明显发涩。
// 留最近几组（切册、改关键词来回跳时都能命中），最多 8 组，超了整体清空
const lexRowsCacheMap = new Map();
function lexFilter(query) {
  const q = String(query || '').trim().toLowerCase();
  const key = lexBookId + '|' + q;
  const hit = lexRowsCacheMap.get(key);
  if (hit) return hit;
  const all = lexEntries();
  let rows = lexBookId ? all.filter((it) => it.bookId === lexBookId) : all.slice();
  if (q) rows = rows.filter((it) => it.en.toLowerCase().indexOf(q) >= 0 || it.cn.toLowerCase().indexOf(q) >= 0);
  rows.sort((a, b) => {
    const x = a.en.toLowerCase(), y = b.en.toLowerCase();
    return x < y ? -1 : (x > y ? 1 : 0);
  });
  if (lexRowsCacheMap.size > 8) lexRowsCacheMap.clear();
  lexRowsCacheMap.set(key, rows);
  return rows;
}

// 当前册的词数（「命中 3 / 957 词」的分母）。同样每帧要，缓存住。
let lexScopedKey = null;
let lexScopedCount = 0;
function lexScopedTotal() {
  if (lexScopedKey === lexBookId) return lexScopedCount;
  const all = lexEntries();
  lexScopedCount = lexBookId ? all.filter((it) => it.bookId === lexBookId).length : all.length;
  lexScopedKey = lexBookId;
  return lexScopedCount;
}

// 唤起系统键盘（小游戏没有 DOM 输入控件，用平台的 showKeyboard + 输入事件自绘）。
// 自检 / PC 环境可能没有这些 API，缺 API 时静默降级为只读列表。
function lexStartTyping() {
  lexTyping = true;
  lexBindKeyboard();
  if (typeof adapter.showKeyboard === 'function') {
    try {
      adapter.showKeyboard({
        defaultValue: lexQuery,
        maxLength: 24,
        multiple: false,
        confirmHold: true,
        confirmType: 'search'
      });
    } catch (e) {}
  }
  markDirty();
}

function lexStopTyping() {
  if (!lexTyping) return;
  lexTyping = false;
  if (typeof adapter.hideKeyboard === 'function') {
    try { adapter.hideKeyboard(); } catch (e) {}
  }
  markDirty();
}

function lexBindKeyboard() {
  if (lexKeyboardBound) return;
  lexKeyboardBound = true;
  if (typeof adapter.onKeyboardInput === 'function') {
    adapter.onKeyboardInput((res) => {
      if (state !== 'lexicon') return;
      lexQuery = String((res && res.value) || '');
      lexScrollY = 0;
      markDirty();
    });
  }
  if (typeof adapter.onKeyboardConfirm === 'function') {
    adapter.onKeyboardConfirm((res) => {
      if (state !== 'lexicon') return;
      lexQuery = String((res && res.value) || '');
      lexScrollY = 0;
      markDirty();
    });
  }
}

// 词典里点小喇叭：词典是跨册浏览的，这个词可能属于还没下载发音的那一册。
// 先按词所属册静默补下载（不跳页），下完自动播；已下载则直接播。
const lexSpeakPending = {};      // 册 id -> true，避免连点重复触发

function lexSpeak(sp) {
  if (!sp || !sp.word) return;
  const gid = sp.bookId || currentGradeId;
  if (isGradeReady(gid)) { speakWord(sp.word, gid); return; }
  const g = GRADES.find((x) => x.id === gid);
  const name = (g && g.title) || '这册';
  // 同一册已经在下载：只把现有浮条点亮，不重复发起
  if (lexSpeakPending[gid] && lexAudioDl && lexAudioDl.gid === gid) {
    lexAudioDl.word = sp.word;      // 换词：下完播最后点的这个词
    markDirty();
    return;
  }
  lexSpeakPending[gid] = true;
  const gen = ++lexDlGen;
  lexAudioDl = { gid: gid, name: name, word: sp.word, pct: 0 };
  markDirty();
  // 弱网兜底：15 秒还没好就解锁，别把孩子锁在遮罩里（分包继续在后台下）
  setTimeout(() => {
    if (gen !== lexDlGen) return;
    lexSpeakPending[gid] = false;
    lexDlGen += 1;              // 作废这次的回调，下完也不再自动播
    lexAudioDl = null;
    showToast('网络有点慢，已转后台下载，下次进来就能听');
    markDirty();
  }, 15000);
  loadGradeAudio(
    gid,
    (p) => {
      if (gen !== lexDlGen || !lexAudioDl) return;
      lexAudioDl.pct = Math.max(0, Math.min(100, p || 0));
    },
    () => {
      lexSpeakPending[gid] = false;
      if (gen !== lexDlGen) return;          // 已被后来的点击取代
      const word = lexAudioDl ? lexAudioDl.word : sp.word;
      lexAudioDl = null;
      if (state === 'lexicon') speakWord(word, gid);
      markDirty();
    },
    () => {
      lexSpeakPending[gid] = false;
      if (gen !== lexDlGen) return;
      lexAudioDl = null;
      showToast('发音下载失败，检查网络后再点一次');
      markDirty();
    }
  );
}

// 词典「下载发音」：模态遮罩 + 居中卡片（转圈 / 册名 / 百分比 / 细进度条）。
// 下载期间整页锁死（触摸在 handleTouchStart 里就被吃掉），下完自动播并解锁。
function drawLexDownload() {
  const d = lexAudioDl;
  if (!d) return;
  const pct = d.pct || 0;

  // 遮罩：压暗整页，明确「现在别动」
  ctx.fillStyle = tone('rgba(58,32,8,0.34)');
  ctx.fillRect(0, 0, W, H);

  const w = Math.min(300, W - 56);
  const h = 132;
  const x = (W - w) / 2;
  const y = Math.round(H * 0.40);
  const r = 22;

  // 卡片
  ctx.save();
  ctx.shadowColor = tone('rgba(40,20,0,0.28)');
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  // 顶部转圈：260° 弧匀速旋转
  const cx = W / 2, cy = y + 40;
  const t = nowMs();
  const ang = (t % 900) / 900 * Math.PI * 2;
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = tone('rgba(255,122,24,0.18)');
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
  ctx.beginPath();
  ctx.arc(cx, cy, 13, ang, ang + Math.PI * 1.45);
  ctx.stroke();
  ctx.lineCap = 'butt';

  // 文案两行：正在下载 + 册名 / 百分比
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = '15px sans-serif';
  ctx.fillText('正在下载' + d.name + '发音', W / 2, y + 74);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = '12px sans-serif';
  ctx.fillText(Math.round(pct) + '% · 下完自动播放', W / 2, y + 96);

  // 细进度条（卡片底部内嵌）
  const barX = x + 26, barW = w - 52, barY = y + h - 22, barH = 6;
  ctx.fillStyle = tone(inkTrack('rgba(255,122,24,0.18)'));
  roundRectPath(ctx, barX, barY, barW, barH, 3);
  ctx.fill();
  if (pct > 0.5) {
  ctx.fillStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, barX, barY, Math.max(6, barW * pct / 100), barH, 3);
    ctx.fill();
  }
}

function openLexicon() {
  state = 'lexicon';
  lexScrollY = 0;
  lexTyping = false;
  markDirty();
}

let backBtn = null;              // 返回导航页按钮（主页/结束页左上角）
let exitBtn = null;              // 游戏中左上角“退出”按钮
let gameoverReviewBtn = null;    // 结算页「复习错词」按钮（有到期错词时出现）
let exitConfirmBtn = null;       // 退出确认弹框“确定退出”按钮
let exitCancelBtn = null;        // 退出确认弹框“继续游戏”按钮

// ---- 字母点点（dot）模式相关状态 ----
let dotLetters = [];            // 屏幕单元格 [{char, display, x, y, size, color, found}]
let dotTarget = '';             // 当前目标字母（大写）
let dotTargetRemaining = 0;     // 当前目标在屏幕上剩余未找出的数量
let dotActive = false;          // 是否正在计时（目标轮次进行中）
let dotCols = 0, dotRows = 0, dotCellSize = 0, dotGridTop = 0;
let dotExitBtn = null;          // 游戏中“退出”按钮
let dotBest = progress.letterBest('dot');
let ballBest = progress.letterBest('ball');   // 字母连珠历史最高分（按当前词库）
let lastMode = 'drop';          // 最近进入的字母玩法（'drop' | 'dot' | 'ball'），用于结束/确认退出时区分
// 当前玩法对应的统计 key：连珠 / 点点 / 掉落，各自记各自的局数与最高分
function letterKindOf() { return lastMode === 'ball' ? 'ball' : (lastMode === 'dot' ? 'dot' : 'drop'); }
// 字母点点二级页（dotConfig）：单局用时四选一 30/60/90/120 秒
let dotTimeSel = 30000;         // 选中的单局总用时（ms），默认 30 秒
let dotTimeLeft = 0;            // 本局剩余总用时（ms）
let dotConfigBack = null;       // 二级页返回按钮（左上角，回到 home）
let dotConfigOpts = [];         // 二级页时间选项卡片（{rect, ms}）
let dotConfigPickMs = 0;        // 本页刚进来不预选任何时长（0 = 未选），点哪个直接开局
let dotConfigStart = null;      // 二级页“开始”按钮
let dotWin = false;             // 本局是否成功（限时内清空整屏）
let dotEndReason = '';          // 结束原因：'win' | 'timeout' | 'dead' | ''

// ---- 拼单词模式相关状态/变量 ----
let gradeCards = [];             // 一级菜单各年级卡片 [{rect, id}]（仅可见卡片）
let gradeScrollY = 0;            // 一级菜单滚动偏移（册数变多后可上下滑动）
let gradePendingCard = null;     // 按下时命中的册 id，抬手且未拖动才真正进入
let gradeTouchStartY = 0;        // 按下时的 Y，用于区分点击与滑动
let gradeTouchMoved = false;     // 是否已判定为滑动

// ---- 章节列表触摸（沿用年级页「抬手未滑动才进入」，避免滑动误触跳页）----
let chapterPendingCard = null;   // 按下时命中的章节 id，抬手且未拖动才进入
let chapterTouchStartY = 0;      // 按下时的 Y
let chapterTouchMoved = false;   // 是否已判定为滑动

let pendingGradeId = 'g3';       // 正在下载 / 下载失败的年级
let loadingProgress = 0;         // 分包下载进度 0~100
let loadingGradeName = '';       // 正在下载的年级名
let loadingErrMsg = '';          // 下载失败原因
let loadFailBtns = null;         // 失败页「重试 / 仍要进入」按钮
let chapterCards = [];           // 二级菜单各章节卡片区域（数组）
let chapterScrollY = 0;          // 二级菜单列表滚动偏移
// 冷启动对齐：前面只把 GRADES 换成当前词库还不够——BOOK / currentGradeId 还停在外研三上，
// 于是「章节页标题写着人教版、下面列的还是外研三上的单元」（没点过册次 chip 时最明显）。
// 以首页选中册为准补齐；没有历史册就落到当前词库的第一册。
// 放在这里而不是更早，是因为 setCurrentGrade 会写 chapterScrollY，早于它声明会触发 TDZ。
// 网页版另加一道：以前在微信版存过的册可能是锁住的（四上等），冷启动直接回落到开放册。
if (navBookId && gradeLocked(navBookId)) {
  navBookId = null;
  saveBook();
}
if (navBookId) {
  if (navBookId !== currentGradeId) setCurrentGrade(navBookId);
} else if (gradeLocked(currentGradeId) || !GRADES.some((g) => g.id === currentGradeId)) {
  const firstOpen = openGrades(GRADES)[0] || GRADES[0];
  setCurrentGrade(firstOpen.id);
}
let lastTouchY = null;           // 触摸拖动时的上一个触点 Y（用于章节滚动）
let spellChapterName = '';       // 当前章节名（拼写页顶部显示）
let spellList = [];              // 当前章节的单词列表（已打乱）
let spellIndex = 0;              // 当前单词下标
let spellWord = '';              // 当前要拼的单词（小写）
let spellMeaning = '';           // 当前单词中文释义
let spellCandidates = [];        // 候选字母 [{ch, selected}]
let spellOrder = [];             // 已选字母对应的候选下标顺序
let spellSolved = false;         // 当前单词是否已拼对（显示弹框）
let spellWrongPos = -1;          // 输入已满但不匹配时，首个错位字母的位置（-1 表示无）；用于纠错高亮
let spellWrongRecorded = false;  // 本词是否已记入错词本（避免同一词重复累加）
let spellFromReview = false;     // 本次拼写是否为「错词复习」（结束后回错词本）
// 复习结束后回到哪：'progress'=错词本（从错词本/结算页发起）、'nav'=首页（从首页今日条的「复习 N」发起）
let reviewFrom = 'progress';
let spellBackBtn = null;         // 拼写页返回按钮（左上角）
let spellSpeakerBtn = null;      // 拼写页小喇叭按钮（底部）
let spellReadBtn = null;         // 拼写页「读字母」喇叭按钮（底部与听发音喇叭并排，逐字母拼读当前单词）
let spellCnBtn = null;           // 拼写页「看中文」按钮（底部，卡住时才点，点开在进度行下方淡入释义）
// 干扰强度（单词拼写配置页选择）：0=无干扰，1=一倍字母干扰，2=两倍字母干扰
let spellDistractLevel = 1;      // 普通拼写的干扰字母档位，默认一倍字母干扰
let sightDistractLevel = 0;      // 整词拼写的干扰块档位，默认无干扰（块本身少，先干净认块）
// 逐字母拼读的视觉同步：念到第几个字母就把哪个字母点亮（-1 表示没在念）。
// 没有这个高亮，a-p-p-l-e 那串音对孩子只是一串噪音，映射不到字形。
let spellReadIdx = -1;           // 拼写页：输入区第几个字母在念
let listReadKey = '';            // 查词页：哪一行正在拼读（单词小写）
let listReadIdx = -1;            // 查词页：该行第几个字母在念
// 轻提示（toast）：如「这个词暂时没有录音，先按字母拼读」，到点自动消失
let toastText = '';
let toastUntil = 0;
// 单词拼写配置页（spellConfig）：练习方式 + 干扰强度合并在一页，取代原先「进入前单独选难度」的第三层
let spellShowCn = false;          // 拼写页是否已点开中文释义（默认只听音，卡住才看）
let sightFlow = false;            // 当前是不是「拼写 · 整体认读」流程（决定章节页/配置页的文案与词源）
let sightSkipChapter = false;     // 整词流程是否跳过了「选单元」这一跳（此时配置页返回应回模式页）
let spellConfigOpts = [];        // 配置页可点击区域（{rect, kind:'mode'|'level', value}）
let spellConfigBack = null;      // 配置页返回按钮（左上角）
let spellConfigStart = null;     // 配置页“开始”按钮
let lastStaffGeom = null;        // 最近一次 drawStaffRow 的格子几何（自检用：确认基线落在第 3 条线）
let spellNextBtn = null;         // 答对弹框“下一个”按钮
let spellDialogSpeakBtn = null;  // 答对弹框“听发音”按钮

// 单词表（查阅）相关
let wordListChapterId = '';      // 来自哪个章节（返回时用）
let wordListName = '';           // 章节名（标题展示）
let wordListItems = [];          // 单词列表：{ en, cn }
let wordListScrollY = 0;         // 列表滚动偏移
let wordListBackBtn = null;      // 返回按钮（左上角）
let wordListSpeakers = [];       // 每行喇叭按钮：{ rect, word }
let wordListReadBtns = [];        // 每行「读字母」喇叭按钮：{ rect, word }
// 与词典页同一套规则：按下记账，抬手且未滑动才执行
let listTapAction = null;
let listTapMoved = false;
let listTouchStartX = 0;
let listTouchStartY = 0;
let spellTileRects = [];         // 候选字母方块的可点击区域（{x,y,w,h} 左上角）
let spellSightMode = false;      // 整词拼写：候选是「认读体块」，一块一块点
let spellBlocks = [];            // 认读体块 [{u, ipa, idxs, selected}]
let lastInputStarts = [];        // 输入栏（四线格作答区）上一次画的块边界下标，供自检
let spellBlockRects = [];        // 认读体块的可点击区域（{x,y,w,h,bi}）
let spellChapterId = '';         // 当前选中的章节 id（模式选择页进入时用）
let spellMode = 'listen';        // 拼写模式：'listen' 听音拼单词 / 'cn' 中文转单词
let spellModeCards = [];         // 模式选择页两张卡片区域（{rect, mode}）
let spellModeBackBtn = null;     // 模式选择页返回按钮（左上角）
let spellFirstTry = 0;           // 本局「一次就拼对」的词数（没进过纠错就算一次对）

// 一轮拼完的结算页（settle）：一次答对率 + 干扰档位 → 1~3 星，只记最好的一次
let settleStars = 0;             // 本局星级 0~3
let settleBest = 0;              // 历史最好星级
let settleIsBest = false;        // 本局是否破了记录
let settleFirst = 0;             // 本局一次答对词数
let settleTotal = 0;             // 本局总词数
let settleLevel = 0;             // 本局干扰档位（0/1/2）
let settleNext = 'chapter';      // 结算页「返回」去哪：chapter / spellMode / nav / progress
let settleBackBtn = null;
let settleAgainBtn = null;

// 认读闪卡页
let flashQueue = [];             // 本轮卡片：[{en, cn}]
let flashIndex = 0;              // 当前第几张（0 基）
let flashOkCount = 0;            // 本轮认得数
let flashNgCount = 0;            // 本轮不熟数
let flashDone = false;           // 本轮是否已结束（显示总结）
let flashBackBtn = null;
let flashSpeaker = null;         // 卡片上的喇叭按钮
let flashOkBtn = null;           // 「认得了」
let flashNgBtn = null;           // 「还不熟」
let flashAgainBtn = null;        // 总结页「再来一轮」
let flashChainBtn = null;        // 「分块读」按钮（按读音块逐块出声）

// 错词本 / 学习统计页
let progressBackBtn = null;      // 返回键
let progressFrom = 'spellMode';  // 错词本是从哪进来的：错词本返回键要回原路
const TODAY_BAR_H = 44;          // 首页「今日学习」条高度
let todayBackBtn = null;         // 学习记录返回键
let todayReviewBtn = null;       // 学习记录底部「查看错词本」
let todayFlashBtn = null;        // 学习记录页「认读闪卡」按钮
let todayShareBtn = null;        // 学习记录页「分享周报」按钮
let todayLayout = null;          // 学习记录各区块实测几何（供自检与预览脚本读取）
let todaySelDay = '';            // 学习记录页当前查看的日期（YYYY-MM-DD；空 = 今天）
let progressReviewBtn = null;    // “复习错词”按钮
let progressClearBtn = null;     // “清除记录”按钮

// 家长设置页（settings）
let settingsBackBtn = null;       // 返回键
let settingsRowsBtns = [];        // 各设置块几何 [{key, rect}]（供自检）
let settingsOptsBtns = [];        // 每个档位选项的可点区域 [{field, idx, rect}]
let settingsResetBtn = null;      // 「恢复默认」按钮
let settingsTbBtn = null;         // 设置页「词库版本」入口
// ---- 词库版本（首页「拼单词」行右侧 chip + 选择面板）----
let navTbChip = null;             // 首页版本 chip 的可点区域
let tbPanel = false;              // 版本选择面板是否打开
let tbPanelFrom = 'nav';          // 面板关闭后回到哪一页（nav / settings）
let tbPanelCards = [];            // 面板里每个版本卡的可点区域 [{id, rect}]
let tbPanelClose = null;          // 面板底部「取消」
// 首次进来自动弹一次：不选的话默认外研，之后仍在设置里可切换。
// 判据是「没选过版本、也没有任何学习记录」——老用户升级不该被弹窗打扰。
const TB_ASKED_KEY = 'letterdrop_tb_asked';
function isFirstRunForTextbook() {
  try {
    if (adapter.getStorageSync('letter_textbook_v1')) return false;   // 选过或切过
    if (adapter.getStorageSync(progress.STORE_KEY)) return false;     // 老用户已有学习记录
    if (adapter.getStorageSync(TB_ASKED_KEY)) return false;           // 已经问过一次（点了「先用默认」）
    return true;
  } catch (e) {
    return false;
  }
}
let tbPanelFirst = false;         // 本次面板是不是「首次引导」形态
// ---- 离线音频（家长设置 → 离线音频）----
// 音频按册打在分包里，微信会在首次 loadSubpackage 后自己缓存；这里只是把「提前下载」
// 做成家长能看见、能批量触发的地方：孩子出门前先备好，没网也能读。
let settingsAudioBtn = null;      // 设置页「离线音频」入口
let settingsReportBtn = null;     // 设置页「学习报告」入口
let reportBackBtn = null;         // 学习报告页返回键
let reportShareBtn = null;        // 学习报告页「分享给朋友」
let reportFrom = 'settings';      // 从哪进来（nav / settings），返回时回原路
let audioPackBackBtn = null;      // 离线音频页返回键
let audioPackRows = [];           // 每册一行 [{grade, rect, btn}]
let audioPackAllBtn = null;       // 「全部下载」
let audioPackDl = null;           // { grade, pct } 正在下载的册与进度
let audioPackQueue = [];          // 待下载队列（串行，避免并发抢带宽）
let settingsFrom = 'nav';         // 从哪进来（nav / today / spellMode），返回时回原路
let navSettingsBtn = null;        // 首页左上角「设置」入口按钮
let progressScrollY = 0;         // 错词列表滚动偏移
let progressListTop = 0, progressListBottom = 0;
let progressClearArmed = false;  // 清除需二次点击确认（防误触）

// ---- 对对消（match）相关状态 ----
let matchBlocks = [];            // 棋盘块：{x,y,w,h,text,type:'en'|'cn',pairId,word,removed}，word 为该卡对应英文词条
let matchCols = 0, matchRows = 0;
let matchSel = null;             // 当前选中的块（等待第二块）
let matchDone = false;           // 是否全部消除
let matchMsg = '';               // 临时提示（如“不匹配”）
let matchMsgTimer = 0;           // 提示剩余显示时间(ms)
let matchBackBtn = null;         // 返回按钮（左上角）
let matchChapterName = '';       // 章节名（标题展示）
let FLIP_DUR = 380;              // 配对成功翻转消失动画时长(ms)
// 对对碰块字号/内边距（测量宽度与绘制共用，保证宽度自适应下字体大小一致）
const MATCH_EN_FS = 30, MATCH_CN_FS = 28, MATCH_PAD = 14;
// 配对块最大宽度：中文一律单行，超宽只缩字号不折行；块宽封顶保证一行能排 3 块
const MATCH_BLOCK_MAXW_CAP = 200;         // 大屏封顶，避免块宽无限拉长
const MATCH_BLOCK_MAXW_RATIO = 0.4;        // 块宽上限 = 屏宽 × 2/5
// 配对块里的中文标点窄化：只改显示，词条原始数据不动（词典/弹框仍用规范全角）
// ，；：（）、。 换半角，…… 换两个半角点；「；」用「/」把两种译法分得更清楚
const MATCH_CN_MAP = { '，': ',', '；': '/', '：': ':', '（': '(', '）': ')', '、': ',', '。': '.' };
function matchCnText(t) {
  let s = String(t).replace(/…+/g, '..');
  return s.replace(/[，；：（）、。]/g, function (c) { return MATCH_CN_MAP[c]; });
}

// ---- 连一连（link）相关状态 ----
// 弹框复用 drawSpellDialog(opts)，按钮区域沿用 spellDialogSpeakBtn / spellNextBtn；
// 同一时刻只会有一种弹框，不会与拼写练习冲突。
let linkCols = LINK_GRID_COLS;     // 网格列数（每行几个字母）
let linkRows = LINK_GRID_ROWS;     // 网格行数（比早期版本多 2 行）
let linkGrid = [];                 // 网格字母（大写字符串数组）
let linkCellRects = [];            // 每格可点区域 {x,y,w,h}
let linkTargets = [];              // 目标词 [{en, cn, found, cells}]
let linkPath = [];                 // 本次拖动经过的格子下标
let linkDragging = false;          // 是否正在拖动连线
let linkLastPoint = null;          // 上一个触点（拖动插值用，避免快速划过漏格）
let linkSolved = false;            // 连对弹框是否显示
let linkDone = false;              // 是否全部找齐
let linkFoundWord = '';            // 刚连对的单词（弹框显示）
let linkFoundCn = '';              // 刚连对的中文释义（弹框显示）
let linkMsg = '';                  // 连错时的短暂提示
let linkMsgTimer = 0;              // 提示剩余显示时间(ms)
let linkBackBtn = null;            // 返回按钮（左上角）
let linkCaseBtn = null;            // 大小写版本切换按钮（返回键右侧，避开微信右上角胶囊按钮）
// 当前字母版本：false = 大写版(A~Z)，true = 小写英文版(a~z)。
// 仅控制网格字母的显示形态；linkGrid 内部始终存大写，判定统一转小写比较，互不影响。
// 不随 startLink() 重置，玩家切换一次后在本次游戏会话内保持。
let linkLowercase = LINK_DEFAULT_LOWERCASE;
let linkChapterName = '';          // 章节名（标题展示）
let linkListTop = 0;               // 底部释义列表可视区上沿
let linkListBottom = 0;            // 底部释义列表可视区下沿
let linkListContentH = 0;          // 释义列表内容总高（含折行）
let linkListScrollY = 0;           // 释义列表滚动偏移
let linkListDragging = false;      // 是否正在拖动释义列表（与网格连线互斥）
let linkListLastY = null;          // 拖动释义列表时的上一个触点 Y
let linkTargetSpeakers = [];       // 目标词行的小喇叭 [{rect, word}]，点击念该词（连线前听音输入）

// ---- 单词听写（dictation）相关状态 ----
// 按玩家选定的间隔自动翻词并循环；中文→英 / 只英文 / 英→中文 / 只中文四种模式只控制「发音内容与顺序」，
// 屏幕始终给出中文释义作为听写题目，英文默认遮住、点卡片可揭晓。
let dictWords = [];                // 当前章节词条 [{en, cn}]（含短语）
let dictIndex = 0;                 // 当前词条下标
let dictMode = DICT_DEFAULT_MODE;  // 'cn' 中文→英文 | 'en' 只英文 | 'both' 英文→中文 | 'cnOnly' 只中文
let dictIntervalIdx = DICT_DEFAULT_INTERVAL_IDX;  // DICT_INTERVALS 的下标
let dictTimerMs = 0;               // 距下一次自动翻词的剩余时间(ms)
let dictPlaying = true;            // 是否自动翻词（可暂停，手动切换仍可用）
let dictShowEn = false;            // 是否揭晓英文
let dictBackBtn = null;
let dictPrevBtn = null;
let dictNextBtn = null;
let dictPlayBtn = null;
let dictCardRect = null;
let dictAnswerTiles = [];          // 作答字母块 [{rect, ch, idx, selected}]
let dictAnswerOrder = [];          // 已选字母块下标顺序
let dictSolved = false;            // 本词是否已拼对
let dictWrongPos = -1;             // 首个错位位置（标红）
let dictWrongRecorded = false;     // 本词是否已记错词
let dictQuizOpen = false;          // 是否打开作答弹层
let dictQuizBtns = {};             // 作答弹层按钮区域 {speak, reveal, next, yes, no}
let dictModeBtns = [];             // [{rect, mode}]
let dictIntervalBtns = [];         // [{rect, idx}]
let dictChapterName = '';

// ---- 流程控制 ----
function startGame() {
  if (groupTimer) clearTimeout(groupTimer);
  score = 0;
  sessionStartMs = nowMs();
  sessionHits = 0;
  sessionMisses = 0;
  sessionPrevScore = lastDropScore;
  sessionRecorded = false;
  lives = MAX_LIVES;
  groupLevel = 1;
  groupsPlayed = 0;
  letters = [];
  groupActive = false;
  scoreBumpTimer = 0;
  lastTime = nowMs();
  lastMode = 'drop';
  state = 'playing';
  startGroup();
}

// 开始一组：生成 6 个字母（3列 × 2排），含 1~2 个目标字母，播报目标读音
function startGroup() {
  groupsPlayed += 1;
  groupLevel = 1 + Math.floor((groupsPlayed - 1) / GROUPS_PER_LEVEL);

  target = LETTERS[Math.floor(Math.random() * LETTERS.length)];
  const targetCount = Math.random() < 0.5 ? 1 : 2;   // 最多 2 个正确答案

  // 构造 6 个“字母身份”互不重复的字母（忽略大小写，即 'A' 与 'a' 视为不同）
  // 目标字母占 targetCount 个；若为 2 个则明确拆成 大写 + 小写，
  // 既满足“最多 2 个正确答案（大小写合计）”，又避免屏幕上出现两个一模一样的字母
  const groupLetters = [];
  if (targetCount === 2) {
    groupLetters.push({ char: target, display: target });                  // 大写目标
    groupLetters.push({ char: target, display: target.toLowerCase() });    // 小写目标
  } else {
    const tDisp = Math.random() < 0.5 ? target : target.toLowerCase();
    groupLetters.push({ char: target, display: tDisp });
  }
  // 干扰项：从其余 25 个字母随机取 (6 - targetCount) 个互不相同的，随机大小写
  const others = shuffled(LETTERS.filter((l) => l !== target));
  for (let k = 0; k < GROUP_SIZE - targetCount; k++) {
    const c = others[k];
    groupLetters.push({ char: c, display: Math.random() < 0.5 ? c : c.toLowerCase() });
  }

  const size = 34;                 // 徽标半边长
  const colW = W / COLS;
  const rowGap = size * 2.5;       // 两排之间的纵向间距（已调小到约一半）

  // 打乱这 6 个字母并分配到 3列 × 2排 的位置
  letters = [];
  shuffled(groupLetters).forEach((g, idx) => {
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const x = colW * (col + 0.5);
    const y = -size * 2 - row * rowGap;
    letters.push({
      char: g.char,
      display: g.display,
      x, y, size,
      row,
      color: LETTER_COLORS[idx % LETTER_COLORS.length]
    });
  });

  foundThisGroup = 0;
  totalTargetsThisGroup = targetCount;
  groupActive = true;
  spokenThisGroup = false; // 等第一排完全出现后再播报，避免字母还在屏幕外就念
}

function loseLife() {
  lives -= 1;
  sessionMisses += 1;   // 漏掉目标算一次失误（结算正确率用）
  if (lives <= 0) endGame();
}

function endGame() {
  groupActive = false;
  dotActive = false;
  if (groupTimer) clearTimeout(groupTimer);
  if (lastMode === 'ball') {
    ballBest = progress.touchLetterBest('ball', score);
    lastBallScore = score;
  } else if (lastMode === 'dot') {
    dotBest = progress.touchLetterBest('dot', score);   // 顺手记「上次得分」，都落在当前词库
    lastDotScore = score;
  } else {
    best = progress.touchLetterBest('drop', score);
    lastDropScore = score;
  }
  // 记一局字母玩法（字母点点 / 字母连珠）：与单词练习分开统计，同时算学习活跃
  if (!sessionRecorded) {
    sessionRecorded = true;
    progress.recordGame(letterKindOf(), score);
  }
  progress.flush();      // 结算页是最容易直接退出的地方，这局数据立刻落地
  stopAllAudio();        // 结算页不接着念字母：本局的第二遍播报到此为止
  state = 'gameover';
}

// ============ 拼单词模式 ============

// 生成候选字母：数量为单词长度的 2~3 倍（至少 6 个），全部小写。
// 必含该单词所需的全部字母（含重复），其余为随机干扰项。
// level: 0=无干扰（仅单词本身字母），1=一倍字母干扰（额外混入 1×词长 的字母），2=两倍字母干扰
function buildCandidates(word, level) {
  const need = word.split('');              // 已含单词内的重复字母
  const n = need.length;
  // 干扰字母数 = level × 词长；但候选总数封顶 30（5列×6行），
  // 超长词 + 两倍干扰时不让候选溢出屏幕（否则所需字母可能落在屏幕外导致该题无解）。
  const CAP = 30;
  const extra = Math.max(0, Math.min(n * level, CAP - n));
  const pool = need.slice();
  const alpha = 'abcdefghijklmnopqrstuvwxyz';
  let guard = 0;
  while (pool.length < n + extra && guard < 300) {
    pool.push(alpha[Math.floor(Math.random() * 26)]);
    guard++;
  }
  return shuffled(pool).map((ch) => ({ ch, selected: false }));
}

// 载入第 i 个单词（重置候选与选择）
function loadSpellWord(i) {
  const w = spellList[i];
  spellWord = w.en.toLowerCase();
  spellMeaning = w.cn;
  spellCandidates = spellSightMode ? buildSightCandidates(spellWord)
                                   : buildCandidates(spellWord, spellDistractLevel);
  spellOrder = [];
  spellSolved = false;
  spellWrongPos = -1;
  spellWrongRecorded = false;
  spellReadIdx = -1;          // 换词后清掉上一次的拼读高亮
  spellShowCn = false;        // 换词后释义重新藏起来，先靠听
}

// 进入某章节的拼写练习
function startSpellChapter(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return;
  spellFromReview = false;
  spellSightMode = false;
  spellChapterId = chapterId;
  spellChapterName = chapterLabelEn(ch);
  spellMode = 'listen';      // 只有一条练习线：先听音，卡住再点「看中文」
  let words;
  if (chapterId === 'all') {
    // “全部章节”合并所有已开放单元（welcome/u1-u5）的单词；未开放单元仍置灰不会进来
    words = [];
    SPELL_OPEN.forEach((id) => {
      const c = BOOK.chapters.find((x) => x.id === id);
      if (c) words.push(...c.words);
    });
  } else {
    words = ch.words;
  }
  // 过滤掉含空格的短语（不适合逐字母拼写），再打乱顺序
  spellList = shuffled(words.filter((w) => /^[a-z]+$/i.test(w.en)));
  spellIndex = 0;
  spellFirstTry = 0;
  loadSpellWord(0);
  state = 'spell';
  // 进入时默认播放一遍。
  // 延迟约 350ms：刚从菜单切换过来，立即 play 在微信小游戏里偶尔会被静默丢弃，
  // 延迟可避开页面切换瞬间的渲染抢占，确保首个单词一定能出声。
  // 走 scheduleSpellSpeak：只保留最后一个待播，快速切词不会叠加成连读。
  scheduleSpellSpeak(350);
}

// 拼写页的「延迟自动朗读」统一入口。
// 为什么要收口：延迟 350ms 是为了避开页面切换瞬间的渲染抢占，但以前每次都直接
// setTimeout，快速连点「下一个」会排下好几个待播回调，350ms 后同一词被念两三遍；
// 离开拼写页时这些回调也不会撤销（update() 里统一 cancel）。
// 这里只保留最后一个，并且回调里再校验一次「还是这个词」。
let spellSpeakTimer = null;
function scheduleSpellSpeak(delay) {
  cancelSpellSpeak();
  const word = spellWord;
  spellSpeakTimer = setTimeout(() => {
    spellSpeakTimer = null;
    if (state === 'spell' && !appHidden && word === spellWord) speakWord(spellWord);
  }, delay);
}
function cancelSpellSpeak() {
  if (spellSpeakTimer) { clearTimeout(spellSpeakTimer); spellSpeakTimer = null; }
}

// ============ 一轮拼完的结算（settle）============// 星级只看「一次答对率」，干扰档位给一点加成：无干扰 0 / 一倍 +0.06 / 两倍 +0.12。
// 好处是「全对必得三星」不会让人怀疑自己，同时敢开干扰的人更容易拿三星（0.83 就够）。
const STAR_BONUS = [0, 0.06, 0.12];
function calcStars(first, total, level) {
  if (!total || total < 1) return 0;
  const rate = Math.max(0, Math.min(1, first / total));
  const s = Math.min(1, rate + (STAR_BONUS[level] || 0));
  if (s >= 0.95) return 3;
  if (s >= 0.75) return 2;
  if (s >= 0.5) return 1;
  return 0;
}

function enterSettle() {
  settleFirst = spellFirstTry;
  settleTotal = spellList.length;
  settleLevel = spellSightMode ? sightDistractLevel : spellDistractLevel;
  settleStars = calcStars(settleFirst, settleTotal, settleLevel);
  settleBest = settleStars;
  settleIsBest = false;
  // 「返回」的去向：复习局回来源页，整体认读回模式页，普通拼写回章节页
  if (spellFromReview) settleNext = (reviewFrom === 'nav') ? 'nav' : 'progress';
  else if (spellSightMode) settleNext = 'spellMode';
  else settleNext = 'chapter';
  // 只有按单元的正式练习才记星级：复习局的词跨单元，归属不到任何一格
  if (!spellFromReview && spellChapterId) {
    const r = progress.recordStars(currentGradeId, spellChapterId, settleStars);
    settleBest = r.best;
    settleIsBest = r.isBest;
  }
  progress.flush();          // 评星后立刻落地：结算页是「看完就退」的地方
  state = 'settle';
}

// 再来一轮：按本局来源重开（复习局的到期词可能已被推后，没有就只是提示）
function settleReplay() {
  if (spellFromReview) { startReviewWrong(reviewFrom); return; }
  if (spellSightMode) { startSightSpell(spellChapterId); return; }
  if (spellChapterId) { startSpellChapter(spellChapterId); return; }
  state = 'chapter';
}

// 五角星路径（外径 r，内径 0.44r，尖朝上）
function starPath(cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = (i % 2 === 0) ? r : r * 0.44;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawSettle() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cardW = Math.min(360, W - 80);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText(spellFromReview ? '复习完成' : '这一轮拼完了', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  const rate = settleTotal ? Math.round(settleFirst / settleTotal * 100) : 0;
  ctx.fillText('一次答对 ' + settleFirst + ' / ' + settleTotal, W / 2, SUB_Y);

  // 三颗星：亮的实心橙，没亮的纸白 + 淡橙边（黑白模式走 tone 自动转灰度）
  const starR = Math.min(34, W * 0.09);
  const starGap = starR * 2 + 22;
  const starCy = Math.max(Math.round(H * 0.325), SUB_Y + 90);
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 + (i - 1) * starGap;
    const on = i < settleStars;
    starPath(cx, starCy, starR);
  ctx.fillStyle = tone(on ? inkKey('#ff7a18') : surface(0.9));
    ctx.fill();
    ctx.lineWidth = inkLineWidth(on ? 0 : 1.5);
    if (!on) {
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      starPath(cx, starCy, starR);
      ctx.stroke();
    }
  }

  // 百分比 + 最佳
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '30px sans-serif';
  ctx.fillText(rate + '%', W / 2, starCy + starR + 42);

  ctx.font = TYPE_T2 + 'px sans-serif';
  if (settleIsBest && settleStars > 0) {
  ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.fillText('新记录 · 最佳 ' + settleBest + ' 星', W / 2, starCy + starR + 78);
  } else if (settleFromGradeStars()) {
  ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.fillText('最佳 ' + settleBest + ' 星', W / 2, starCy + starR + 78);
  } else {
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.fillText(settleStars >= 3 ? '三星到手，换个单元试试' : '多对几个就能上三星', W / 2, starCy + starR + 78);
  }

  // 按钮：再来一轮 / 返回
  const btnY = starCy + starR + 118;
  const againH = 58;
  settleAgainBtn = { x: W / 2 - cardW / 2, y: btnY, w: cardW, h: againH };
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, settleAgainBtn.x, settleAgainBtn.y, settleAgainBtn.w, settleAgainBtn.h, 16);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.font = '26px sans-serif';
  ctx.fillText(spellFromReview ? '再练一轮' : '再来一轮', W / 2, btnY + againH / 2);

  const backH = 52;
  settleBackBtn = { x: W / 2 - cardW / 2, y: btnY + againH + 12, w: cardW, h: backH };
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, settleBackBtn.x, settleBackBtn.y, settleBackBtn.w, settleBackBtn.h, 16);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone(inkKey('rgba(255,122,24,0.45)'));
  roundRectPath(ctx, settleBackBtn.x, settleBackBtn.y, settleBackBtn.w, settleBackBtn.h, 16);
  ctx.stroke();
  ctx.fillStyle = tone(inkSub('#c85a0c'));
  ctx.font = '22px sans-serif';
  ctx.fillText(settleNextLabel(), W / 2, settleBackBtn.y + backH / 2);
}

// 结算页是否该显示「最佳 N 星」：只有按单元的正式练习才有历史可比
function settleFromGradeStars() {
  return !spellFromReview && !!spellChapterId && settleBest > 0;
}

function settleNextLabel() {
  if (settleNext === 'nav') return '回首页';
  if (settleNext === 'progress') return '回错词本';
  if (settleNext === 'spellMode') return '回模式页';
  return '回单元';
}

// 进入某章节的“全部单词”查阅页：列出该单元下所有单词（中英文 + 小喇叭）
function enterWordList(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return;
  wordListChapterId = chapterId;
  wordListName = chapterLabelEn(ch);
  let words;
  if (chapterId === 'all') {
    // “全部章节”合并所有已开放单元（与 startSpellChapter 实际合并范围一致）
    words = [];
    SPELL_OPEN.forEach((id) => {
      const c = BOOK.chapters.find((x) => x.id === id);
      if (c) words.push(...c.words);
    });
  } else {
    words = ch.words;
  }
  // 去重（按英文小写），避免 welcome 与单元重复词反复出现；保留首次出现的中文
  const seen = {};
  wordListItems = [];
  words.forEach((w) => {
    const k = w.en.toLowerCase();
    if (!seen[k]) { seen[k] = 1; wordListItems.push({ en: w.en, cn: w.cn, bookId: currentGradeId }); }
  });
  wordListScrollY = 0;
  state = 'wordList';
}

// 切换到下一个单词；列表结束则返回二级菜单
function nextSpellWord() {
  spellIndex += 1;
  if (spellIndex >= spellList.length) {
    // 一轮拼完 → 先给结算（星级），原来直接跳转的去向记在 settleNext，由结算页的返回键走
    enterSettle();
    return;
  }
  loadSpellWord(spellIndex);
  // 切到下一个单词后自动播放一遍，
  // 延迟 ~350ms 避开弹框消失/页面切换瞬间的渲染抢占，确保一定能出声。
  scheduleSpellSpeak(350);
}

// 判定当前输入：拼对 / 占满但错位 / 还没满
function judgeSpell() {
  const input = spellOrder.map((i) => spellCandidates[i].ch).join('');
  if (input === spellWord) {
    // 一次答对（中途没被纠错过）才计入星级统计；已判过就不再累加
    if (!spellSolved && !spellWrongRecorded) spellFirstTry += 1;
    spellSolved = true;
    spellWrongPos = -1;
    progress.recordCorrect(currentGradeId, spellWord, spellMeaning, spellFromReview ? 'review' : 'spell'); // 记录一次正确作答
    speakWord(spellWord); // 拼对后再播一遍真实发音强化记忆
  } else if (input.length === spellWord.length) {
    // 输入已占满但仍不匹配：高亮首个错位字母，并轻声念出「正确字母」作提示，避免盲试。
    let pos = -1;
    for (let i = 0; i < input.length; i++) {
      if (input[i] !== spellWord[i]) { pos = i; break; }
    }
    if (!spellWrongRecorded) {
      spellWrongRecorded = true;
      progress.recordWrong(currentGradeId, spellWord, spellMeaning, spellFromReview ? 'review' : 'spell'); // 本词首次拼错记入错词本
    }
    if (pos !== spellWrongPos) {
      spellWrongPos = pos;
      announceLetter(spellWord[pos], 500, () => state === 'spell'); // 念出该位置应有的字母，作为听觉提示
    }
  } else {
    spellWrongPos = -1;  // 未满时不纠错，允许继续调整
  }
}

// 点击候选字母：已选则取消（从输入框移除），未选则追加到末尾；每次点击后判断是否拼对
function toggleCandidate(idx) {
  const c = spellCandidates[idx];
  if (!c) return;
  if (spellReadIdx >= 0) { stopSpeakSequence(); }   // 正在拼读时点字母：立刻掐掉那串音
  spellReadIdx = -1;   // 输入一变，正在念的位置就失效了
  if (c.selected) {
    const oi = spellOrder.indexOf(idx);
    if (oi >= 0) spellOrder.splice(oi, 1);
    c.selected = false;
  } else {
    c.selected = true;
    spellOrder.push(idx);
  }
  judgeSpell();
}

// ============ 整词拼写（sight）：候选是「认读体块」 ============
// 和普通拼写的区别只在候选区：一个认读体 = 一块，块内字母连排，块与块之间留大空隙。
// 块与块的先后次序会打乱（要孩子自己判断先拼哪一块），块内字母次序保持原样。
// 判定、四线格输入、答完弹框全部复用普通拼写那一套。

let sightCnMap = null;
function sightCnOf(word) {
  if (!sightCnMap) {
    sightCnMap = {};
    // 走全库（六册 BOOKS），不能只看当前册的 BOOK，否则跨册的整词拿不到中文
    Object.keys(BOOKS || {}).forEach((gid) => {
      const bk = BOOKS[gid] || {};
      (bk.chapters || []).concat(bk.all || []).forEach((c) => (c.words || []).forEach((w) => {
        const k = String(w.en || '').toLowerCase();
        if (k && !sightCnMap[k]) sightCnMap[k] = w.cn || '';
      }));
    });
  }
  return sightCnMap[String(word || '').toLowerCase()] || '';
}

// 认读模式词池 = 「块拼得出来的词」：
//   95 条规则失效词（人工认读体）+ 528 条音图规则可切词（音图块），去重后 610 条。
// 所以整体认读不再只服务 95 条整词，本单元任何能分块的常见词都能一块一块拼。
// pool：只保留这个词集合里的（按单元练时传该单元的英文小写集合）；不传 = 全库
function sightWordList(pool) {
  const out = [];
  sight.allWords().forEach((k) => {
    if (pool && !pool.has(k)) return;
    out.push({ en: k, cn: sightCnOf(k) });
  });
  return out;
}

// 某个章节里的整词清单（按单元练用）：章节 id → [{en, cn}]
function sightWordsOfChapter(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return [];
  // 按单元原顺序取，只留能分块的词
  return sight.poolOf(ch.words || []).map((en) => ({ en: en, cn: sightCnOf(en) }));
}

// 干扰块池：认读体 + 音图块去重（164 条），长度 <= 3 且不是本词块的才拿来当迷惑项
let sightDistractPool = null;
function sightDistractBlocks(excludeSet) {
  if (!sightDistractPool) sightDistractPool = sight.blockPool();
  return sightDistractPool.filter((x) => !excludeSet.has(x.u));
}

// 候选：按认读体分块，块级打乱，块内保序
// level > 0 时额外混入「干扰块」：1 倍 = 和本词块数一样多，2 倍 = 两倍，
// 干扰块和真块一起参与打乱，所以孩子得自己判断哪些块是这个词的。
function buildSightCandidates(word, level) {
  // 统一取块：整词走人工认读体（块内不再拆），可切词走音图块
  const units = sight.unitsOf(word) || (sight.chunksOf(word) || []).map((t) => ({ t: t, ipa: '' })) || [];
  const sil = sight.silentSetOf ? sight.silentSetOf(word) : new Set();
  const descs = (units.length ? units : [{ t: String(word || ''), ipa: '' }])
    .map((u, i) => ({ u: u.t, ipa: u.ipa || '', real: true, silent: sil.has(i) }));
  const lv = Math.max(0, Math.min(2, level === undefined ? sightDistractLevel : level));
  if (lv > 0) {
    const realSet = new Set(descs.map((u) => u.u));
    // 干扰块两层：先造本词的「形近错块」（高度相似，但都不是本词的子串，拼不出答案），
    // 不够再补全库块——全库块同样要过「非子串」这一关，否则又能凑出正确答案。
    const queue = [];
    const used = new Set(realSet);
    sight.distractBlocksOf(word, realSet).forEach((d) => {
      if (used.has(d.u)) return;
      used.add(d.u);
      queue.push(d);
    });
    shuffled(sightDistractBlocks(realSet)).forEach((d) => {
      if (used.has(d.u)) return;
      if (sight.isSubstrOf(word, d.u)) return;
      used.add(d.u);
      queue.push(d);
    });
    const pool = queue;
    let room = Math.max(0, 30 - descs.reduce((n, u) => n + u.u.length, 0)); // 和普通模式一致：总字母封顶 30
    let need = lv * descs.length;
    for (let i = 0; i < pool.length && need > 0 && room > 0; i++) {
      const d = pool[i];
      if (d.u.length > room) continue;
      descs.push({ u: d.u, ipa: d.ipa || '', real: false });
      room -= d.u.length;
      need -= 1;
    }
  }
  const order = shuffled(descs);
  const blocks = [];
  const cands = [];
  order.forEach((d) => {
    const b = { u: d.u, ipa: d.ipa, real: d.real, silent: !!d.silent, idxs: [], selected: false };
    for (let i = 0; i < d.u.length; i++) {
      b.idxs.push(cands.length);
      cands.push({ ch: d.u[i], selected: false, block: blocks.length });
    }
    blocks.push(b);
  });
  spellBlocks = blocks;
  return cands;
}

// 点一整块：未选则把块内字母按顺序填进去，已选则整块撤回
function toggleBlock(bi) {
  const b = spellBlocks[bi];
  if (!b) return;
  if (spellReadIdx >= 0) { stopSpeakSequence(); }
  spellReadIdx = -1;
  if (b.selected) {
    b.selected = false;
    b.idxs.forEach((idx) => {
      spellCandidates[idx].selected = false;
      const oi = spellOrder.indexOf(idx);
      if (oi >= 0) spellOrder.splice(oi, 1);
    });
  } else {
    b.selected = true;
    b.idxs.forEach((idx) => { spellCandidates[idx].selected = true; spellOrder.push(idx); });
  }
  judgeSpell();
}

// 进入「拼写 · 整体认读」
// chapterId 有值时只练这个单元里的整词（严格对应课本顺序）；'all'/空 = 全六册 95 条
function startSightSpell(chapterId) {
  spellFromReview = false;
  spellSightMode = true;
  spellChapterId = chapterId || '';
  sightFlow = false;                       // 已经进到答题页，流程标志可以收了
  sightSkipChapter = false;
  spellMode = 'listen';
  const ch = (!chapterId || chapterId === 'all') ? null : SPELL_CHAPTERS.find((c) => c.id === chapterId);
  const list = ch ? sightWordsOfChapter(ch.id) : sightWordList();
  spellChapterName = ch ? ('整体认读 · ' + chapterLabelEn(ch)) : '整体认读';
  if (!list.length) {
    showToast(ch ? '这个单元没有能分块的词，换一个试试' : '词库为空');
    state = 'spellMode';
    return;
  }
  spellList = shuffled(list);
  spellIndex = 0;
  spellFirstTry = 0;
  loadSpellWord(0);
  state = 'spell';
  scheduleSpellSpeak(350);
}

// ---- 更新 ----
function update(dt) {
  // 自动朗读的延迟回调只属于「拼写页」：一旦离开就作废，
  // 否则快速切页/切词会堆下多个 350ms 定时器，回到拼写页时同一词被念两三遍。
  if (spellSpeakTimer && state !== 'spell') cancelSpellSpeak();
  // 同一道理：辨音页「等分包就绪再播」的定时器也只属于 minpair
  if (mpSpeakTimer && state !== 'minpair') cancelMpSpeak();
  if (state === 'dotMode') { updateDot(dt); return; }
  if (state === 'ballMode') { updateBall(dt); updateBallPops(); return; }
  if (state !== 'playing' || !groupActive) return;
  const speed = speedForLevel(groupLevel);
  const remaining = [];
  let missedTarget = false;

  for (const l of letters) {
    l.y += speed * dt;
    if (l.y + l.size > H) {
      if (l.char.toUpperCase() === target) missedTarget = true; // 漏掉目标字母 -> 扣命
      // 干扰项落地不扣分
    } else {
      remaining.push(l);
    }
  }
  letters = remaining;

  // 第一排字母完全滑入屏幕（整块可见）后，再播报目标读音两遍（每组仅一次）
  if (groupActive && !spokenThisGroup) {
    const firstRow = letters.filter((l) => l.row === 0);
    if (firstRow.length && firstRow.every((l) => l.y >= l.size)) {
      spokenThisGroup = true;
      announceLetter(target, 600, () => state === 'playing'); // 第一遍自然结束后间隔 600ms 再播第二遍
    }
  }

  if (missedTarget) loseLife();

  // 本组字母全部清空 -> 进入下一组
  if (groupActive && letters.length === 0) {
    groupActive = false;
    groupTimer = setTimeout(() => {
      if (state === 'playing') startGroup();
    }, 450);
  }
}

// ---- 点击判定 ----
function onTapLetter(px, py) {
  if (!groupActive) return;
  for (let i = letters.length - 1; i >= 0; i--) {
    const l = letters[i];
    if (Math.abs(l.x - px) < l.size && Math.abs(l.y - py) < l.size) {
      if (l.char.toUpperCase() === target) {
        letters.splice(i, 1);
        foundThisGroup += 1;
        score += CORRECT_SCORE;
        sessionHits += 1;
        scoreBumpTimer = 250;
        if (score > best) {
          best = progress.touchLetterBest('drop', score);
        }
        // 本组目标全部找到 -> 立即清场进入下一组
        if (foundThisGroup >= totalTargetsThisGroup) {
          letters = [];
          groupActive = false;
          groupTimer = setTimeout(() => {
            if (state === 'playing') startGroup();
          }, 300);
        }
      } else {
        // 点错（点到干扰项）-> 扣分并移除
        letters.splice(i, 1);
        score = Math.max(0, score - WRONG_PENALTY); // 扣分，不低于 0
        sessionMisses += 1;
      }
      break;
    }
  }
}

// ---- 绘制 ----
function drawLetter(l) {
  const s = l.size;
  const x = l.x - s;
  const y = l.y - s;
  const w = s * 2;
  const r = Math.min(14, s);
  // 黑白模式：彩色块变纸白格 + 墨字 + 墨框（字母本来就靠形状区分，颜色在灰阶下已失效）
  ctx.fillStyle = tone(inkCard(l.color));
  roundRectPath(ctx, x, y, w, w, r);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(3);
  ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.85)'));
  roundRectPath(ctx, x, y, w, w, r);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#ffffff'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '' + Math.round(s * 1.05) + 'px ' + (SPELL_FONT || 'sans-serif');
  ctx.fillText(l.display, l.x, l.y);
}

// ============ 字母点点（dot）模式 ============
// 屏幕铺满大小写字母（每次 10~20 种、每种个数随机）；进入后自动播报第一个目标字母两遍，
// 点完全部该字母即自动播报下一个字母；在二级页选定的单局总用时内清空整屏即闯关成功，
// 超时未清空或点错累计耗尽生命即失败；点错一次扣 1 生命。

// 进入字母点点：重置计分/生命，铺屏并开第一个目标
// ============================================================
// 字母连珠（ball）
// 玩法：底部小球由玩家拖方向发射 → 撞左右墙镜面回弹（虚线实时预览落点）
//       → 撞到已有球后吸附到相邻空格 → 拖一条「相切相邻」的球链，长度达门槛即消
// 规则：任意相邻球都能连（不要求同字母）；难度决定门槛（简单 2 / 一般 3 / 困难 4）
// ============================================================
let ballMinChain = BALL_DEFAULT_CHAIN;   // 门槛恒为 2（两颗字母顺序相邻即消）
let ballDifficulty = BALL_DEFAULT_PRESS;  // 难度索引：0 简单（不下压）/ 1 中等（1/8 球高·发）/ 2 困难（1/4 球高·发）
let ballPress = 0;                        // 球墙累计下压像素（0 ~ 2r，满 2r 整体降一行）
let ballBalls = [];            // { col, row, ch, x, y }
let ballOcc = new Set();       // "col,row"
let ballGeo = null;
let ballShooter = { x: 0, y: 0 };
let ballNextCh = 'a';
let ballAimCol = 3;          // 发射列（球只垂直向上发，左右滑动换列）
let ballAimX = 0;            // 该列的列心 x（发射点、瞄准竖线都在这条竖线上）
let ballAim = 0;             // 历史字段：保留 0，不再参与弹道
let ballAiming = false;
let ballPreview = null;        // { points, land, hit }
let ballShot = null;           // 飞行中的球 { points, land, ch, t, dur }
let ballChain = [];            // 连线路径 [{ col, row, x, y }]
let ballChaining = false;
let ballOver = false;
let ballFlash = '';
let ballFlashUntil = 0;
let ballExitBtn = null;
let ballConfigOpts = [];
let ballConfigStart = null;
let ballConfigPick = -1;            // 本页刚进来不预选任何档位（-1 = 未选），点哪档直接开局
let ballConfigBack = null;
let ballDragLast = null;
let ballAimStart = null;   // 空白处左右滑动的起点（相对调角）
let ballAimMoved = false;      // 这次瞄准到底滑过没有（只点了一下空白就抬手，不发射）
let ballChainSticky = false;   // 链没到门槛时保留，允许「点一下第一个球、再点相邻球」续连
let ballPops = [];             // 消除动画：[{ x, y, ch, start, dur }]
let ballCombo = 0;             // 连击：连续几次落子都有消；断了归零，分数按 1/2/4/8 倍递增

function ballKey(c, r) { return c + ',' + r; }
function ballRandCh() { return LETTERS[Math.floor(Math.random() * LETTERS.length)].toLowerCase(); }

// 棋盘几何：列数固定，半径按屏宽反算并封顶；行数按可用高度算
function ballLayout() {
  const cols = BALL_COLS;
  const topLimit = 150 + SAFE_TOP;
  const bottom = H - 152 - SAFE_BOTTOM;
  let r = Math.min(BALL_RADIUS_MAX, (W - 24) / (cols * 2));   // 网格：列距 2r
  r = Math.max(11, Math.floor(r));
  const gridW = (cols - 1) * 2 * r + 2 * r;
  const left = Math.round((W - gridW) / 2);
  const rows = Math.max(5, Math.floor((bottom - topLimit - 2 * r) / (2 * r)) + 1);
  ballGeo = { cols: cols, rows: rows, r: r, left: left, bottom: bottom, sink: ballPress || 0 };
  ballShooter = { x: Math.round(W / 2), y: Math.round(H - 52 - SAFE_BOTTOM) };
  if (ballAimCol < 0 || ballAimCol > cols - 1) ballAimCol = Math.floor(cols / 2);
  ballAim = 0;
  ballAimX = ballColX(ballAimCol);
}

// 某一列的列心 x（垂直弹道就沿这条竖线上去）
function ballColX(col) {
  if (!ballGeo) return Math.round(W / 2);
  return ballLib.cellCenter(col, 0, ballGeo).x;
}

function ballAdd(col, row, ch) {
  const p = ballLib.cellCenter(col, row, ballGeo);
  const b = { col: col, row: row, ch: ch, x: p.x, y: p.y };
  ballBalls.push(b);
  ballOcc.add(ballKey(col, row));
  return b;
}

function ballRemoveOne(b) {
  ballBalls = ballBalls.filter((x) => x !== b);
  ballOcc.delete(ballKey(b.col, b.row));
}

function ballMsg(text, ms) {
  ballFlash = text;
  ballFlashUntil = nowMs() + (ms || 1200);
  markDirty();
}

// ---------------- 重力补位 ----------------
// 球墙是吊在顶上的（开局从顶行往下铺，新球落在最下面一颗的下面）。
// 所以消除后留下的空档，要让上下的球**往上贴齐顶部**：
// 每列的球按行号从大到小重新落到 rows-1、rows-2…，中间不留空档。
// 好处是球墙一直密实、下沿被抬高，压到发射口要更多发，失败更靠后。
const BALL_FALL_MS = 220;
function ballDropY(b) {
  if (!b || b.fallT == null) return b ? b.y : 0;
  const k = Math.min(1, b.fallT / BALL_FALL_MS);
  const e = 1 - Math.pow(1 - k, 2);          // 缓出：先快后慢，像真的被吸上去
  return b.fallY + (b.y - b.fallY) * e;
}
function ballGravity() {
  if (!ballGeo) return 0;
  const top = ballGeo.rows - 1;
  let moved = 0;
  for (let c = 0; c < ballGeo.cols; c++) {
    const col = ballBalls.filter((b) => b.col === c).sort((a, b) => b.row - a.row);
    for (let i = 0; i < col.length; i++) {
      const b = col[i];
      const row = top - i;                    // 从顶行往下贴齐
      if (b.row === row) continue;
      ballOcc.delete(ballKey(b.col, b.row));
      b.fallY = ballDropY(b);                // 从当前视觉位置开始掉，不跳帧
      b.fallT = 0;
      b.row = row;
      ballOcc.add(ballKey(b.col, b.row));
      const p = ballLib.cellCenter(b.col, b.row, ballGeo);
      b.x = p.x;
      b.y = p.y;
      moved += 1;
    }
  }
  if (moved > 0) { ballUpdatePreview(); markDirty(); }
  return moved;
}

// ---------------- 消除动画 ----------------
// 球不是「啪」一下消失：先胀一下再缩没 + 一圈冲击环，字母跟着球缩掉。
// 每个球记一个 start，靠 nowMs() 推进，掉帧也不会错位。
const BALL_POP_MS = 360;
function ballPopAdd(b) {
  ballPops.push({ x: b.x, y: b.y, ch: b.ch, start: nowMs(), dur: BALL_POP_MS });
  markDirty();
}

// 清掉播完的；只要还有在播就持续请求重绘（渲染循环只在 needsDraw 时才画）
function updateBallPops() {
  if (!ballPops.length) return;
  const t = nowMs();
  const keep = [];
  for (let i = 0; i < ballPops.length; i++) {
    if (t - ballPops[i].start < ballPops[i].dur) keep.push(ballPops[i]);
  }
  ballPops = keep;
  markDirty();
}

function ballDrawPops(ctx) {
  if (!ballPops.length) return;
  const t = nowMs();
  const r = ballGeo ? ballGeo.r : 20;
  for (let i = 0; i < ballPops.length; i++) {
    const p = ballPops[i];
    let k = (t - p.start) / p.dur;
    if (k < 0) k = 0;
    if (k > 1) k = 1;
    const shrink = 1 - k * k;
    let rad = r * (0.5 + 0.5 * shrink);
    if (k < 0.2) rad = r * (1 + (0.2 - k) * 0.9);   // 起手先胀一下
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - k * 1.1);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, rad), 0, Math.PI * 2);
    ctx.fillStyle = tone(inkCard('#ffe1b8'));
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = tone(inkKey('#ff7a18'));
    ctx.stroke();
    if (rad > r * 0.55) {
      ctx.fillStyle = tone(inkText('#5a2d00'));
      ctx.font = Math.round(rad * 1.05) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.ch, p.x, p.y + 1);
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (1 + k * 1.1), 0, Math.PI * 2);
    ctx.globalAlpha = Math.max(0, 0.5 * (1 - k));
    ctx.lineWidth = Math.max(0.5, 3 * (1 - k));
    ctx.strokeStyle = tone(inkKey('#ff7a18'));
    ctx.stroke();
    ctx.restore();
  }
}

// 给开局铺块选字母：尽量不跟左/下/左上/右上邻居差 1，避免开局就成线
function ballPickSafeCh(col, row) {
  const dirs = [[-1, 0], [0, 1], [-1, 1], [1, 1]];   // 左、上一行、左上、右上（铺球是自上而下、自左而右）
  for (let t = 0; t < 12; t++) {
    const ch = ballRandCh();
    let bad = false;
    for (let k = 0; k < dirs.length; k++) {
      const nb = ballAtCell(col + dirs[k][0], row + dirs[k][1]);
      if (nb && Math.abs(ballOrdDiff(nb, { ch: ch })) === 1) { bad = true; break; }
    }
    if (!bad) return ch;
  }
  return ballRandCh();
}

function startBall() {
  if (groupTimer) clearTimeout(groupTimer);
  score = 0;
  sessionStartMs = nowMs();
  sessionHits = 0;
  sessionMisses = 0;
  sessionPrevScore = lastBallScore;
  sessionRecorded = false;
  lives = MAX_LIVES;
  lastMode = 'ball';
  ballOver = false;
  ballBalls = [];
  ballOcc = new Set();
  ballChain = [];
  ballChaining = false;
  ballAiming = false;
  ballShot = null;
  ballPreview = null;
  ballAim = 0;
  ballFlash = '';
  ballFlashUntil = 0;
  ballDragLast = null;
  ballAimStart = null;
  ballAimMoved = false;
  ballChainSticky = false;
  ballPops = [];
  ballCombo = 0;
  ballAimCol = -1;   // 交给 ballLayout 归位到中间列
  ballPress = 0;      // 每局从零开始下压
  ballLayout();
  ballUpdatePreview();
  // 开局从顶部往下铺一段实心块（约 1/3 屏高）：块里不留空洞，一行一行排满。
  // 铺球时避开「跟旁边那颗正好差 1」的字母，免得一开局就挂着一堆现成的顺序线。
  const fillRows = Math.max(2, Math.round(ballGeo.rows * BALL_FILL_RATIO));
  for (let i = 0; i < fillRows; i++) {
    const row = ballGeo.rows - 1 - i;
    for (let col = 0; col < ballGeo.cols; col++) {
      ballAdd(col, row, ballPickSafeCh(col, row));
    }
  }
  ballNextCh = ballRandCh();
  state = 'ballMode';
  ballUpdatePreview();
  markDirty();
}

function enterBallConfig() {
  ballConfigPick = -1;              // 进页面时三档都不高亮，避免「看着像已经选好、不知道要点」
  state = 'ballConfig';
  markDirty();
}

// ---------------- 难度下压 ----------------
// 每发射一颗球，整块球墙往下压固定像素：中等 1/8 球高、困难 1/4 球高（球高 = 2r），简单档不压。
// 压够一行（2r）就整体降一行；降到有球被挤出最底行（压住发射口）即结束。
function ballPressStep() {
  if (!ballGeo || ballDifficulty < 0 || ballDifficulty >= BALL_PRESS_OPTIONS.length) return 0;
  return ballGeo.r * 2 * BALL_PRESS_OPTIONS[ballDifficulty];
}

// HUD 里显示当前难度怎么下压
function ballPressHint() {
  const k = BALL_PRESS_OPTIONS[ballDifficulty];
  if (!k) return '球墙不下压';
  const frac = Math.abs(k - 0.125) < 1e-6 ? '1/8' : (Math.abs(k - 0.25) < 1e-6 ? '1/4' : String(k));
  return '每发下压 ' + frac + ' 球高';
}

// 把当前下压量应用到几何上，并重算所有球心（格子行号不变，只是整块往下挪）
function ballApplySink() {
  if (!ballGeo) return;
  ballGeo.sink = ballPress;
  for (let i = 0; i < ballBalls.length; i++) {
    const b = ballBalls[i];
    const p = ballLib.cellCenter(b.col, b.row, ballGeo);
    b.x = p.x;
    b.y = p.y;
  }
  ballUpdatePreview();
}

// 返回 true 表示这一压把球挤出了最底行（本局结束）
function ballPressDown() {
  const step = ballPressStep();
  if (!ballGeo || step <= 0) return false;
  const twoR = ballGeo.r * 2;
  ballPress += step;
  let crushed = false;
  while (ballPress >= twoR - 0.001) {
    ballPress -= twoR;
    for (let i = ballBalls.length - 1; i >= 0; i--) {
      const b = ballBalls[i];
      b.row -= 1;
      if (b.row < 0) {
        ballBalls.splice(i, 1);
        crushed = true;
      }
    }
    ballOcc = new Set(ballBalls.map((x) => ballKey(x.col, x.row)));
  }
  ballApplySink();
  return crushed;
}

// 弹道预览：与真发射共用 ballLib.simulate，保证「指哪落哪」
// 竖直弹道的落点：沿这一列从底部往上走，撞到第一颗实心球就停在它下面一格；
// 整列都没球就一路顶到最上端（最顶行）。底部已经被占死则这一列塞不进。
function ballColumnLand(col) {
  if (!ballGeo) return null;
  const rows = ballGeo.rows;
  for (let row = 0; row < rows; row++) {
    if (ballAtCell(col, row)) {
      if (row === 0) return null;
      const up = ballLib.cellCenter(col, row - 1, ballGeo);
      return { col: col, row: row - 1, x: up.x, y: up.y };
    }
  }
  const top = ballLib.cellCenter(col, rows - 1, ballGeo);
  return { col: col, row: rows - 1, x: top.x, y: top.y };
}
function ballUpdatePreview() {
  if (!ballGeo) return null;
  const x0 = ballAimX;
  const y0 = ballShooter.y - ballGeo.r * 1.2;
  const land = ballColumnLand(ballAimCol);
  const points = [{ x: x0, y: y0 }];
  if (land) points.push({ x: land.x, y: land.y });
  ballPreview = points.length > 1
    ? { points: points, land: land, bounces: 0, angle: 0 }
    : null;
  return ballPreview;
}

// 全屏左右滑动换列：手指横向走到哪一列，发射点就挪到那一列列心（球永远垂直向上发）
function ballDragAim(px) {
  if (!ballGeo) return;
  const step = ballGeo.r * 2;
  const x0 = ballGeo.left + ballGeo.r;
  let col = Math.round((px - x0) / step);
  if (col < 0) col = 0;
  if (col > ballGeo.cols - 1) col = ballGeo.cols - 1;
  ballAimMoved = true;
  if (col === ballAimCol) { markDirty(); return; }
  ballAimCol = col;
  ballAimX = ballColX(col);
  ballUpdatePreview();
  markDirty();
}

function ballFire() {
  if (ballShot) return;
  ballChain = [];
  ballChainSticky = false;
  ballChaining = false;
  if (!ballPreview) ballUpdatePreview();
  const res = ballPreview;
  if (!res || !res.land) { ballMsg('这一列落不下，往旁边挪一列'); return; }
  ballShot = {
    points: res.points,
    land: res.land,
    ch: ballNextCh,
    t: 0,
    dur: Math.max(180, res.points.length * 10)
  };
  ballAiming = false;
  ballPreview = null;
  markDirty();
}

// 飞行推进：走完折线后落到 land，之后立刻给下一颗球
function updateBall(dt) {
  // 下落动画推进（球墙补位）：只要还有球在掉就持续重绘
  let falling = false;
  for (let i = 0; i < ballBalls.length; i++) {
    const b = ballBalls[i];
    if (b.fallT == null) continue;
    b.fallT += dt;
    if (b.fallT >= BALL_FALL_MS) { b.fallT = null; b.fallY = b.y; }
    else falling = true;
  }
  if (falling) markDirty();
  if (!ballShot) return;
  ballShot.t += dt;
  if (ballShot.t < ballShot.dur) return;
  const shot = ballShot;
  ballShot = null;
  const land = shot.land;
  if (!land) { ballNextCh = ballRandCh(); return; }
  const b = ballAdd(land.col, land.row, shot.ch);
  ballNextCh = ballRandCh();
  // 发射即下压：难度决定这一发把球墙往下压多少（简单档不下压）
  const crushed = ballPressDown();
  // 落子结算：看落点这颗能连成几条字母顺序线，够门槛就自动消
  const cleared = ballAutoClear(land.col, land.row);
  if (crushed) { ballOver = true; lives = 0; sfx.playFail(); endGame(); return; }
  if (cleared > 0) { markDirty(); return; }
  ballCombo = 0;   // 这一发没消，连击断掉
  // 失败判定：球落到最底行（压到发射器门口）即结束
  if (land.row <= 0) {
    ballOver = true;
    lives = 0;
    sfx.playFail();
    endGame();
    return;
  }
  if (b) { /* 新球已就位 */ }
  ballUpdatePreview();
  markDirty();
}

function ballCellAt(px, py, tolScale) {
  // 按球的真实坐标找最近的一颗，而不是先找格心再比对：
  // 手指压在球上大概率会偏出球心几像素，阈值卡太紧会让「明明按在球上」被判成空白（于是变成了调方向，链根本没起来）
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < ballBalls.length; i++) {
    const b = ballBalls[i];
    const dx = px - b.x;
    const dy = py - b.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (!best) return null;
  const tol = ballGeo.r * (tolScale === undefined ? 1.2 : tolScale);
  if (bestD > tol) return null;
  return { col: best.col, row: best.row, x: best.x, y: best.y, d: bestD };
}

// ---------------- 自动消除 ----------------
// 判据：字母相同（不分大小写）+ 逻辑格相切相邻 → 连成一个块；
// 块大小达到门槛就整块消掉，然后**递归**再扫一遍全盘（消除后仍可能留下达标的块），直到没有为止。
// 字母的自然顺序：a→b→c…（相邻两球的字母序号必须正好差 1，方向要一路保持一致）
function ballLetterOrd(x) {
  return String(x.ch).toLowerCase().charCodeAt(0) - 96;
}

function ballOrdDiff(x, y) {
  return ballLetterOrd(y) - ballLetterOrd(x);
}

// 四个「直线轴」：水平 / 垂直 / 主对角 / 副对角（每轴双向延伸）
const BALL_AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];

function ballAtCell(col, row) {
  for (let i = 0; i < ballBalls.length; i++) {
    const b = ballBalls[i];
    if (b.col === col && b.row === row) return b;
  }
  return null;
}

// 消除判据 = 「字母按自然顺序连成一条线」：
// 沿某个轴一格一格挨着看，相邻两球的字母必须正好差 1（a-b-c 或 c-b-a 都行），
// 而且整条线必须一路递增或一路递减（a-b-a 这种走回头路的断掉）。
// 线长达到门槛就整条消。字母不相邻（a-c）、重复（b-b）、乱序（b-a-c）都不算。
// 八个方向（米字），两两成对：0↔1 横、2↔3 竖、4↔5 主对角、6↔7 副对角
const BALL_DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

// 单条射线：从落点沿一个方向直走，每步字母必须跟上一颗正好差 1，且一路同向（要么一路加、要么一路减）。
// 返回 { list: [...], sign: +1|-1|0 }，list 不含落点本身。
function ballRay(from, dc, dr) {
  const list = [];
  let sign = 0;
  let prev = from;
  let c = from.col + dc;
  let r = from.row + dr;
  for (;;) {
    const n = ballAtCell(c, r);
    if (!n) break;
    const d = ballOrdDiff(prev, n);
    if (Math.abs(d) !== 1) break;   // 差 0（重复）或跳号，射线到此为止
    const sg = d > 0 ? 1 : -1;
    if (sign === 0) sign = sg;
    else if (sg !== sign) break;    // 方向掉头，也停
    list.push(n);
    prev = n;
    c += dc;
    r += dr;
  }
  return { list: list, sign: sign };
}

// 消除判据：落点往 8 个方向各算一条最长顺序射线，再合并这 8 条的关系——
// 同一条轴上两条射线方向相反（左 a、右 c，落点 b）才能拼成一整条 a-b-c；
// 方向相同（左右都是 a）拼不成一条，就各自跟落点成线判断。达门槛的球全收进消除集合。
function ballLinesThrough(from) {
  const need = Math.max(2, ballMinChain);
  const put = new Map();
  const add = (arr) => {
    if (arr.length < need) return;
    arr.forEach((b) => put.set(ballKey(b.col, b.row), b));
  };
  for (let k = 0; k < BALL_DIRS8.length; k += 2) {
    const a = ballRay(from, BALL_DIRS8[k][0], BALL_DIRS8[k][1]);
    const b = ballRay(from, BALL_DIRS8[k + 1][0], BALL_DIRS8[k + 1][1]);
    if (a.list.length && b.list.length && a.sign !== b.sign) {
      add(b.list.slice().reverse().concat([from], a.list));   // 反方向 → 合成一条
    } else {
      if (a.list.length) add([from].concat(a.list));
      if (b.list.length) add([from].concat(b.list));
    }
  }
  const out = [];
  put.forEach((b) => out.push(b));
  return out;
}

function ballClearGroup(group) {
  const need = Math.max(2, ballMinChain);
  if (!group || group.length < need) return 0;
  const n = group.length;
  group.forEach((b) => {
    ballPopAdd(b);          // 先起飞消失动画，再从盘面摘掉
    ballRemoveOne(b);
  });
  // 连击：连续落子都成消就翻倍（x1 → x2 → x4 → x8 封顶），断了归零
  ballCombo = Math.min(ballCombo + 1, 4);
  const mult = Math.pow(2, ballCombo - 1);
  const perBall = n >= need + 2 ? 3 : 2;   // 块越大单价越高
  const gain = n * perBall * mult;
  score += gain;
  sessionHits += 1;
  scoreBumpTimer = 250;
  // 消完立刻重力补位（列内空档压实）：球墙保持密实，最高点不会被空档虚高
  ballGravity();
  if (score > ballBest) ballBest = progress.touchLetterBest('ball', score);
  sfx.playClear(ballCombo);   // 连击越高音越亮：x1 → x8 四档
  ballMsg('消 ' + n + ' 个 +' + gain + (mult > 1 ? '（连击 x' + mult + '）' : ''), 900);
  ballUpdatePreview();
  markDirty();
  return n;
}

// 落子结算：只看落点这颗能连成几条字母顺序线
// 落子结算：只看落点这颗能连成的字母顺序线，成线且达标就消（不做全盘扫）
function ballAutoClear(col, row) {
  const first = ballBalls.find((b) => b.col === col && b.row === row);
  if (!first) return 0;
  const g = ballLinesThrough(first);
  if (!g.length) return 0;
  return ballClearGroup(g);
}

// ---------------- 触摸：全屏左右滑动调方向，松手发射 ----------------
function ballOnDown(px, py) {
  if (ballOver) return;
  if (ballExitBtn && hit(ballExitBtn, px, py)) { stopAllAudio(); state = 'confirmExit'; return; }
  if (ballShot) return;
  // 屏幕任意位置按下都进入瞄准：左右滑动调整方向（球和空白都一样，不区分）
  ballAiming = true;
  ballAimStart = { x: px };
  markDirty();
}

function ballOnMove(px, py) {
  if (!ballAiming) return;
  ballDragAim(px);
}

function ballOnUp() {
  if (!ballAiming) return;
  ballAiming = false;
  ballAimStart = null;
  ballFire();   // 手指离开屏幕 = 发射
  markDirty();
}
// ---------------- 绘制 ----------------
function drawBall() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  const r = ballGeo.r;

  // 空位淡圈：让孩子看得出球该落在哪
  ctx.strokeStyle = tone('rgba(160,106,51,0.18)');
  ctx.lineWidth = 1;
  for (let c = 0; c < ballGeo.cols; c++) {
    for (let k = 0; k < ballGeo.rows; k++) {
      if (ballOcc.has(ballKey(c, k))) continue;
      const p = ballLib.cellCenter(c, k, ballGeo);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 已有球（下落中的按插值位置画，避免补位时瞬移）
  for (const b of ballBalls) {
    const by = ballDropY(b);
    ctx.beginPath();
    ctx.arc(b.x, by, r * 0.94, 0, Math.PI * 2);
    ctx.fillStyle = tone(inkCard('#ffcf87'));
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tone('rgba(176,110,40,0.45)');
    ctx.stroke();
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = Math.round(r * 1.05) + 'px sans-serif';
    ctx.fillText(b.ch, b.x, by + 1);
  }

  ballDrawPops(ctx);

  // 发射虚线 + 落点虚影
  if (ballPreview && ballPreview.points && ballPreview.points.length > 1) {
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = tone('rgba(255,122,24,0.9)');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ballPreview.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
    if (ballPreview.land) {
      ctx.beginPath();
      ctx.arc(ballPreview.land.x, ballPreview.land.y, r * 0.92, 0, Math.PI * 2);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = tone(inkKey('#ff7a18'));
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 飞行中的球
  if (ballShot) {
    const pts = ballShot.points;
    const idx = Math.min(pts.length - 1, Math.floor((ballShot.t / ballShot.dur) * (pts.length - 1)));
    const p = pts[idx];
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = tone(inkCard('#ffb457'));
    ctx.fill();
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = Math.round(r * 1.05) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ballShot.ch, p.x, p.y + 1);
  }

  // 发射器：圆形炮口 + 待发字
  ctx.beginPath();
  ctx.arc(ballAimX, ballShooter.y, r * 1.12, 0, Math.PI * 2);
  ctx.fillStyle = tone('rgba(255,255,255,0.9)');
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ballAimX, ballShooter.y, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = tone(inkCard('#ffcf87'));
  ctx.fill();
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.round(r * 1.05) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ballNextCh, ballAimX, ballShooter.y + 1);
  // 瞄准杆（没在拖时指向当前角度）
  ctx.beginPath();
  ctx.moveTo(ballAimX, ballShooter.y - r * 1.1);
  ctx.lineTo(ballAimX, ballShooter.y - r * 1.1 - r * 2.4);
  ctx.lineWidth = 3;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  ctx.stroke();

  // HUD：得分 / 生命 / 门槛 / 退出
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bump = scoreBumpTimer > 0 ? 1.22 : 1;
  ctx.save();
  ctx.translate(W / 2, 40 + SAFE_TOP);
  ctx.scale(bump, bump);
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '36px sans-serif';
  ctx.fillText('得分 ' + score, 0, 0);
  ctx.restore();
  drawHearts(W / 2, 76 + SAFE_TOP, lives);
  if (ballCombo >= 2) {
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    ctx.font = '22px sans-serif';
    ctx.fillText('连击 x' + Math.pow(2, ballCombo - 1), W - 62, 42 + SAFE_TOP);
  }
  const needTxt = Math.max(2, ballMinChain);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = '18px sans-serif';
  ctx.fillText('左右滑换列 · 松手发射 · 连 ' + needTxt + ' 个自动消', W / 2, 104 + SAFE_TOP);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = '16px sans-serif';
  ctx.fillText(ballPressHint(), W / 2, 126 + SAFE_TOP);
  if (ballFlash && nowMs() < ballFlashUntil) {
    ctx.fillStyle = tone(inkTitle('#5a2d00'));
    ctx.font = '20px sans-serif';
    ctx.fillText(ballFlash, W / 2, 150 + SAFE_TOP);
  }

  ballExitBtn = { x: 20, y: 16 + SAFE_TOP, w: 84, h: 44 };
  ctx.fillStyle = tone('rgba(255,255,255,0.85)');
  roundRectPath(ctx, ballExitBtn.x, ballExitBtn.y, ballExitBtn.w, ballExitBtn.h, 22);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(192,57,43,0.5)');
  roundRectPath(ctx, ballExitBtn.x, ballExitBtn.y, ballExitBtn.w, ballExitBtn.h, 22);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#c0392b'));
  ctx.font = '24px sans-serif';
  ctx.fillText('退出', ballExitBtn.x + ballExitBtn.w / 2, ballExitBtn.y + ballExitBtn.h / 2 + 1);
}

// 二级页：难度（三档都「连 2 个消」，只差球墙下压速度）
// 卡片上只写档位名（简单 / 中等 / 困难），具体规则不重复写在这里，玩法说明里已有
function drawBallConfig() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ballConfigBack = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(ballConfigBack);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('字母连珠', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText('左右滑换列 · 松手发射 · 字母顺序相连', W / 2, SUB_Y);

  const cardW = Math.min(360, W - 80);
  const opts = [
    { i: 0, title: '简单' },
    { i: 1, title: '中等' },
    { i: 2, title: '困难' }
  ];
  // 三档横排平铺：点哪档就直接开球，不再有「开始」按钮
  ballConfigOpts = [];
  const gGap = 12, mW = (cardW - 2 * gGap) / 3, mH = 86;
  const gx = W / 2 - cardW / 2;
  const gy = Math.max(SUB_Y + 60, (H - mH) / 2);
  const titleFs = Math.min(CARD_TITLE_SM, mH * 0.46);
  opts.forEach((o, i) => {
    const rect = { x: gx + i * (mW + gGap), y: gy, w: mW, h: mH };
    ballConfigOpts.push({ rect: rect, n: o.i });
    drawSelectCard(rect, o.title, '', ballConfigPick === o.i, titleFs);
  });
}

function startDot() {
  if (groupTimer) clearTimeout(groupTimer);
  score = 0;
  sessionStartMs = nowMs();
  sessionHits = 0;
  sessionMisses = 0;
  sessionPrevScore = lastDotScore;
  sessionRecorded = false;
  lives = MAX_LIVES;
  dotLetters = [];
  dotTarget = '';
  dotTargetRemaining = 0;
  dotActive = false;
  dotWin = false;
  dotEndReason = '';
  dotTimeLeft = dotTimeSel;     // 单局总计时（由二级页选择）
  scoreBumpTimer = 0;
  lastTime = nowMs();
  lastMode = 'dot';
  state = 'dotMode';
  dotFillScreen();
  dotNextTarget();
}

// 铺一屏字母：固定 5 列 × 6 行 = 30 格（不再按屏幕铺满，原来是 5~8 列 × 6~11 行、常见 40 格以上）。
// 选 K∈[8,14] 种字母，每种随机个数（合计铺满这 30 格），单元格大小写随机显示；
// 匹配按字母（不区分大小写，沿用掉落玩法规则）。
function dotFillScreen() {
  const topReserve = 158;        // 顶部留给得分 / 剩余时间 / 生命 / 进度条 / 退出与重听按钮（并避开微信胶囊）
  const bottomPad = 12;
  const availH = H - topReserve - bottomPad;
  const cols = 5;
  const rows = 6;
  // 格子按可用宽高取较小值，再收 6% 留边，避免贴边、也不让字母糊成一片
  const cell = Math.min((W * 0.94) / cols, (availH * 0.94) / rows);
  const total = cols * rows;
  const K = Math.min(total, 8 + Math.floor(Math.random() * 7)); // 8..14 种
  // 随机选 K 个不同字母
  const pool = shuffled(LETTERS.slice()).slice(0, K);
  const counts = pool.map(() => 1);            // 每种至少 1 个
  let rem = total - K;
  while (rem-- > 0) counts[Math.floor(Math.random() * K)]++;  // 剩余随机分配 -> 每种个数随机
  // 展开成单元格列表并打乱
  const flat = [];
  pool.forEach((ch, i) => { for (let c = 0; c < counts[i]; c++) flat.push(ch); });
  const cells = shuffled(flat);
  // 居中铺放
  const gridW = cols * cell;
  const offX = (W - gridW) / 2;
  const offY = topReserve + (availH - rows * cell) / 2;
  dotLetters = cells.map((ch, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      char: ch,
      display: Math.random() < 0.5 ? ch : ch.toLowerCase(),
      x: offX + col * cell + cell / 2,
      y: offY + row * cell + cell / 2,
      size: cell * 0.42,
      found: false
    };
  });
  dotCols = cols; dotRows = rows; dotCellSize = cell; dotGridTop = offY;
}

// 选出下一个目标字母：从屏幕上仍存在的种类里随机挑，播报两遍；
// 若整屏字母均已找到 -> 闯关成功（endGame）；否则开新一轮、播报新目标。
function dotNextTarget() {
  const present = {};
  for (const l of dotLetters) if (!l.found) present[l.char] = (present[l.char] || 0) + 1;
  const kinds = Object.keys(present);
  if (kinds.length === 0) { dotWin = true; dotEndReason = 'win'; endGame(); return; } // 整屏清空 -> 成功
  dotTarget = kinds[Math.floor(Math.random() * kinds.length)];
  dotTargetRemaining = present[dotTarget];
  dotActive = true;
  announceLetter(dotTarget, 600, () => state === 'dotMode');   // 第一遍自然结束后间隔 600ms 再播第二遍
}

// 帧更新：单局总计时递减；整屏清空即成功，超时即失败
function updateDot(dt) {
  if (!dotActive) return;
  dotTimeLeft -= dt;
  if (dotTargetRemaining <= 0) {
    dotActive = false;
    score += 5;                     // 找全一个字母的小奖励
    dotNextTarget();
    return;
  }
  if (dotTimeLeft <= 0) {
    dotActive = false;
    dotWin = false;
    dotEndReason = 'timeout';       // 超时未清空整屏 -> 失败
    endGame();
  }
}

// 点击判定：命中目标字母 -> 标记找到并计分；命中非目标 -> 扣 1 生命（耗尽则失败）；已找到的格子忽略
function onTapDot(px, py) {
  if (!dotActive) return;
  for (let i = dotLetters.length - 1; i >= 0; i--) {
    const l = dotLetters[i];
    if (l.found) continue;
    if (Math.abs(l.x - px) < l.size && Math.abs(l.y - py) < l.size) {
      if (l.char === dotTarget) {
        l.found = true;
        dotTargetRemaining -= 1;
        score += CORRECT_SCORE;
        sessionHits += 1;
        scoreBumpTimer = 250;
        if (score > dotBest) { dotBest = progress.touchLetterBest('dot', score); }
      } else {
        // 点错 -> 扣 1 生命，并锁定该格 1 秒：避免对同一格快速连点导致连锁扣命、瞬间掉光 3 条命。
        const now = nowMs();
        if (now >= (l.wrongLockUntil || 0)) {
          l.wrongLockUntil = now + 1000;
          l.wrongFlashUntil = now + 400;   // 视觉反馈：短暂标红
          dotWin = false;
          dotEndReason = 'dead';
          loseLife();
        }
      }
      return;
    }
  }
}

// 绘制字母点点画面
function drawDot() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of dotLetters) drawDotLetter(l);

  // 顶部得分（带 +分 放大动画）—— 居中，避开右上角微信胶囊
  const bump = scoreBumpTimer > 0 ? 1.3 : 1;
  ctx.save();
  ctx.translate(W / 2, 40 + SAFE_TOP);
  ctx.scale(bump, bump);
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '36px sans-serif';
  ctx.fillText('得分 ' + score, 0, 0);
  ctx.restore();

  // 剩余时间：移到居中、得分下方，彻底离开右上角胶囊区；不足 5 秒变红
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkText(dotTimeLeft < 5000 ? '#c0392b' : '#8a5a2b'));
  ctx.font = '22px sans-serif';
  ctx.fillText('剩余 ' + Math.ceil(dotTimeLeft / 1000) + ' 秒', W / 2, 80 + SAFE_TOP);

  // 生命值（爱心，居中）
  drawHearts(W / 2, 108 + SAFE_TOP, lives);

  // 单局总用时进度条（剩余比例；最后 20% 变红）
  const bw = W - 60, bx = 30, by = 134 + SAFE_TOP, bh = 10;
  // 白半透明轨在纸色背景上会彻底消失，黑白模式换成浅墨轨
  ctx.fillStyle = tone(inkTrack('rgba(255,255,255,0.5)'));
  roundRectPath(ctx, bx, by, bw, bh, bh / 2);
  ctx.fill();
  const frac = dotTimeSel > 0 ? Math.max(0, dotTimeLeft / dotTimeSel) : 0;
  ctx.fillStyle = tone(inkKey(frac < 0.2 ? '#c0392b' : '#ff7a18'));
  roundRectPath(ctx, bx, by, bw * frac, bh, bh / 2);
  ctx.fill();

  // 左上角“退出”按钮
  dotExitBtn = { x: 20, y: 16 + SAFE_TOP, w: 84, h: 44 };
  ctx.fillStyle = tone('rgba(255,255,255,0.85)');
  roundRectPath(ctx, dotExitBtn.x, dotExitBtn.y, dotExitBtn.w, dotExitBtn.h, 22);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(192,57,43,0.5)');
  roundRectPath(ctx, dotExitBtn.x, dotExitBtn.y, dotExitBtn.w, dotExitBtn.h, 22);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#c0392b'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '24px sans-serif';
  ctx.fillText('退出', dotExitBtn.x + dotExitBtn.w / 2, dotExitBtn.y + dotExitBtn.h / 2 + 1);
}

// 绘制生命值爱心：居中排布 MAX_LIVES 颗，剩余为红、耗尽为灰
function drawHearts(cx, cy, n) {
  const s = 9;
  const gap = s * 1.7;
  const total = MAX_LIVES * gap;
  let x = cx - total / 2 + gap / 2;
  for (let i = 0; i < MAX_LIVES; i++) {
    drawHeart(x, cy, s, i < n ? '#c0392b' : 'rgba(0,0,0,0.16)');
    x += gap;
  }
}

// 绘制单颗爱心（两弧 + 下尖三角）
function drawHeart(cx, cy, s, color) {
  ctx.fillStyle = tone(color);
  ctx.beginPath();
  ctx.arc(cx - s * 0.28, cy - s * 0.18, s * 0.34, 0, Math.PI * 2);
  ctx.arc(cx + s * 0.28, cy - s * 0.18, s * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.52, cy - s * 0.06);
  ctx.lineTo(cx + s * 0.52, cy - s * 0.06);
  ctx.lineTo(cx, cy + s * 0.6);
  ctx.closePath();
  ctx.fill();
}

// 绘制单个点点单元格（已找到的淡出；整体沿用「字母连连」的简约配色：白底 + 深棕字 + 浅棕描边）
function drawDotLetter(l) {
  const s = l.size;
  const x = l.x - s;
  const y = l.y - s;
  const w = s * 2;
  const r = Math.min(14, s);
  const flashing = (l.wrongFlashUntil || 0) > nowMs();
  ctx.globalAlpha = l.found ? 0.25 : 1;
  ctx.fillStyle = tone(settings.ink() ? (flashing ? '#d4d4d4' : '#ffffff') : (flashing ? '#ffe0dc' : '#ffffff'));
  roundRectPath(ctx, x, y, w, w, r);
  ctx.fill();
  ctx.lineWidth = flashing ? 3 : 2;
  ctx.strokeStyle = tone(flashing ? '#c0392b' : 'rgba(120,80,40,0.18)');
  roundRectPath(ctx, x, y, w, w, r);
  ctx.stroke();
  ctx.fillStyle = tone(inkText(flashing ? '#c0392b' : '#5a2d00'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '' + Math.round(s * 1.05) + 'px ' + (SPELL_FONT || 'sans-serif');
  ctx.fillText(l.display, l.x, l.y);
  ctx.globalAlpha = 1;
}

// 拼单词候选字母方块：复用“找字母”掉落字母的同款视觉
// （彩色圆角方块 + 白字 + 白色描边），保证两处风格统一。
function drawSpellTile(x, y, size, ch, selected, idx) {
  const r = Math.min(14, size / 2);
  ctx.fillStyle = tone(inkCard(LETTER_COLORS[idx % LETTER_COLORS.length]));
  roundRectPath(ctx, x, y, size, size, r);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(selected ? 5 : 3);
  ctx.strokeStyle = tone(inkText(selected ? '#5a2d00' : 'rgba(255,255,255,0.85)'));
  roundRectPath(ctx, x, y, size, size, r);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#ffffff'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = Math.round(size * 0.5) + 'px ' + (SPELL_FONT || 'sans-serif');
  ctx.fillText(ch, x + size / 2, y + size / 2);

  // 选中：右上角绿色对勾徽标
  if (selected) {
    const bx = x + size - 4;
    const by = y + 4;
    const br = size * 0.18;
    ctx.fillStyle = tone(inkKey('#2e7d32'));
    ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = tone(inkKeyText('#ffffff'));
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(bx - br * 0.4, by);
    ctx.lineTo(bx - br * 0.1, by + br * 0.35);
    ctx.lineTo(bx + br * 0.45, by - br * 0.4);
    ctx.stroke();
  }
}

function drawButton(rect, label) {
  const r = CARD_R_LG;
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, r);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '24px sans-serif';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
}

// 左上角“返回”按钮：圆形半透明底 + 主题橙描边 + 橙色 chevron 箭头，
// 整体更柔和、与暖色橙主题一致，避免原先四方白盒与画面割裂
function drawBackButton(rect) {
  ctx.save();
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const radius = Math.min(rect.w, rect.h) / 2;

  // 圆形半透明底衬（暖白），在彩色/游戏背景上均清晰
  ctx.fillStyle = tone(surface(0.82));
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  // 主题橙细描边，呼应选中卡片 / “开始”按钮的橙色
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // 左向 chevron（橙色、圆头），与主题统一；以圆中心为基准居中
  const a = radius * 0.40;            // 箭头半长
  const ax = cx;                     // 箭头水平中心与圆中心对齐
  ctx.strokeStyle = tone(inkText('#ff7a18'));
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ax + a * 0.5, cy - a);
  ctx.lineTo(ax - a * 0.5, cy);
  ctx.lineTo(ax + a * 0.5, cy + a);
  ctx.stroke();
  ctx.restore();
}

// 齿轮图标（首页设置入口）：8 颗圆角齿牙 + 圆环，中间镂空透出底色。
function drawGearIcon(cx, cy, r, color) {
  ctx.save();
  ctx.fillStyle = tone(color);
  ctx.strokeStyle = tone(color);
  const teeth = 8;
  for (let i = 0; i < teeth; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((Math.PI * 2 * i) / teeth);
    roundRectPath(ctx, -r * 0.21, -r * 1.02, r * 0.42, r * 0.44, r * 0.1);
    ctx.fill();
    ctx.restore();
  }
  ctx.lineWidth = r * 0.36;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}


// 绘制导航页 = 首页：三个玩法直接并排（字母掉落 / 字母点点 / 拼单词）
// 原来「找字母」下面还套一层「字母掉落 / 点点」的二级页，纯粹中转一下；
// 现在一二级合并，首页就是全部入口，点哪张卡都直达。
// 首页扁按钮：标题在左、副标在右，高度矮（和「字母点点」同高）
function drawPillCard(rect, title, sub, enabled) {
  ctx.fillStyle = tone(inkCard(enabled ? '#ff7a18' : '#cfcfcf'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_LG);
  ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();

  const pad = 12;
  const cy = rect.y + rect.h / 2;
  ctx.textBaseline = 'middle';

  // 标题（左）
  ctx.textAlign = 'left';
  let ts = Math.min(CARD_TITLE_SM, rect.h * 0.36, rect.w * 0.18);
  let subBudget = sub ? Math.min(104, rect.w * 0.40) : 0;
  let titleMax = rect.w - pad * 2 - subBudget - (sub ? 6 : 0);
  ctx.font = Math.floor(ts) + 'px sans-serif';
  let tw = measureTextCached(title);
  if (sub && tw > titleMax) {
    // 标题放不下时先让副标让位（截断副标），别把标题缩成蚂蚁字，两行字才不会一大一小
    subBudget = Math.max(34, Math.min(subBudget, rect.w * 0.24));
    titleMax = rect.w - pad * 2 - subBudget - 6;
  }
  if (tw > titleMax) {
    ts = Math.max(15, Math.floor(ts * titleMax / tw));
    ctx.font = ts + 'px sans-serif';
  }
  ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : '#6f6f6f'));
  ctx.fillText(title, rect.x + pad, cy);

  // 副标（右），宽度不够就省略，不缩成蚂蚁字
  if (sub) {
    let ss = Math.min(TYPE_T3, rect.h * 0.22);
    ctx.font = ss + 'px sans-serif';
    const subMax = subBudget - 4;                    // 标题占掉预算后，副标只在自己的预算里截断
    let text = sub;
    while (text.length > 1 && measureTextCached(text) > subMax - 4) text = text.slice(0, -1);
    if (text !== sub && text.length > 1) text = text.slice(0, -1) + '…';
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSub(enabled ? 'rgba(255,255,255,0.88)' : '#6f6f6f'));
    ctx.fillText(text, rect.x + rect.w - pad, cy);
  }
}

// 单元卡：主次和普通卡相反——「Unit 1 / Welcome」当小标签放上面，单元名当大字。
// 只给首页单元卡用；其余（字母掉落/字母点点/词典）仍是标题大字 + 副标小字。
// prog：{ known, total } 掌握度（不传则不画）。只表现在「累计答对过的词 / 单元总词数」，
// 底部一条 3px 进度，右上角 n/N 小字；辨音卡（听音辨音）不传，避免把辨音算进拼写掌握。
function drawUnitCard(rect, tag, big, enabled, prog, stars) {
  // 实心橙：和首页的主按钮、年级 chip 同一套观感，单元卡不跟内容卡走白底/浅底
  ctx.fillStyle = tone(inkCard(enabled ? '#ff7a18' : '#cfcfcf'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_LG);
  ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();

  const pad = 12;
  const inner = rect.w - pad * 2;
  // 有星级时右侧留出三颗小星的位置，文字一律收在这个宽度内，绝不与星重叠
  const starW = 34;
  const textW = inner - ((stars > 0) ? starW : 0);
  const cy = rect.y + rect.h / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // 掌握度：底部进度条（3px，贴卡内下沿，不占文字空间）
  const barW = inner;
  const barY = rect.y + rect.h - 7;
  const ratio = (prog && prog.total > 0) ? Math.max(0, Math.min(1, prog.known / prog.total)) : 0;
  if (prog && prog.total > 0) {
    ctx.fillStyle = tone(inkTrack('rgba(255,255,255,0.30)'));
    roundRectPath(ctx, rect.x + pad, barY, barW, 3, 1.5);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : 'rgba(255,255,255,0.85)'));
      roundRectPath(ctx, rect.x + pad, barY, Math.max(3, barW * ratio), 3, 1.5);
      ctx.fill();
    }
  }
  // 掌握度数字：右对齐一行「8/24」，与左上小标签同一行，太宽就不画（防撞）
  const masteryText = (prog && prog.total > 0) ? (prog.known + '/' + prog.total) : '';
  const drawMasteryText = (lineY) => {
    if (!masteryText) return;
    ctx.font = '10px sans-serif';
    if (measureTextCached(masteryText) > inner * 0.42) return;
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSub(enabled ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.78)'));
    ctx.fillText(masteryText, rect.x + rect.w - pad, lineY);
    ctx.textAlign = 'left';
  };

  // 没有单元名（数据里只有「Unit 1」这种）就退回单行大字，别出现上下两行都是同一句
  if (!big) {
    let ts = Math.min(CARD_TITLE_SM, rect.h * 0.30, rect.w * 0.18);
    ctx.font = Math.floor(ts) + 'px sans-serif';
    const tw = measureTextCached(tag);
    if (tw > textW) ts = Math.max(14, Math.floor(ts * textW / tw));
    ctx.font = ts + 'px sans-serif';
    ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : '#6f6f6f'));
    ctx.fillText(tag, rect.x + pad, cy);
    drawMasteryText(rect.y + 12);
    drawUnitStars(rect, pad, stars);
    return;
  }

  // 小标签（Unit 1）
  let tagSize = Math.min(12, Math.max(10, rect.h * 0.15));
  ctx.font = Math.floor(tagSize) + 'px sans-serif';
  let tagText = tag;
  while (tagText.length > 1 && measureTextCached(tagText) > textW) tagText = tagText.slice(0, -1);

  // 大字（单元名）：中文名一行就够；英文名很长（School events are fun!）先缩字号，
  // 缩到 15 还放不下才按词折成两行，折两行仍放不下就把第二行截断加省略号。
  // 按钮压到 73 后，两行英文名要给足上下留白，上限从 22 收到 20
  const bigPx0 = Math.min(20, rect.h * 0.28, rect.w * 0.18);
  const fit = fitUnitName(big, textW, Math.floor(bigPx0), 15);
  const bigPx = fit.px;
  const lines = fit.lines;
  const lineGap = 1;

  // 整体在按钮里居中：小标签在上、大字（1~2 行）在下
  const gap = 3;
  const blockH = lines.length * bigPx + (lines.length - 1) * lineGap;
  const total = Math.floor(tagSize) + gap + blockH;
  const top = cy - total / 2;

  ctx.font = Math.floor(tagSize) + 'px sans-serif';   // fitUnitName 里改过 font，这里要重设回来
  ctx.fillStyle = tone(inkSub(enabled ? 'rgba(255,255,255,0.78)' : '#6f6f6f'));
  ctx.fillText(tagText, rect.x + pad, top + Math.floor(tagSize) / 2);
  drawMasteryText(top + Math.floor(tagSize) / 2);

  ctx.font = bigPx + 'px sans-serif';
  ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : '#6f6f6f'));
  const blockTop = top + Math.floor(tagSize) + gap;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], rect.x + pad, blockTop + i * (bigPx + lineGap) + bigPx / 2);
  }
  drawUnitStars(rect, pad, stars);
}

// 单元卡右下角的三颗小星：亮的实心（橙底上用纸白），没亮的空心描边。
// 只给「单元 / 全部单元」画——听音辨音不参与评星，传 0 就不画。
function drawUnitStars(rect, pad, stars) {
  if (!stars || stars < 1) return;
  const r = 4.4;
  const step = r * 2 + 2;
  // 垂直放在卡片中线偏下：与进度条（贴底 7px）保持距离，不与文字同高抢视觉
  const sy = rect.y + rect.h / 2 + 2;
  const rightMost = rect.x + rect.w - pad - r;
  for (let i = 0; i < 3; i++) {
    const cx = rightMost - (2 - i) * step;
    if (i < stars) {
      starPath(cx, sy, r);
      ctx.fillStyle = tone(inkText('#ffffff'));
      ctx.fill();
    } else {
      starPath(cx, sy, r);
      ctx.lineWidth = 1;
      ctx.strokeStyle = tone(inkSub('rgba(255,255,255,0.45)'));
      ctx.stroke();
    }
  }
}

// 单元名排版：返回 { px, lines }。
// 英文长名不用「缩成蚂蚁字」，而是**保留大字号折成两行**（18px 起步，向大找），
// 两行都塞不下才退成单行缩字号（下限 minPx），最后才截断加省略号。
function fitUnitName(text, maxW, wantPx, minPx) {
  const widthAt = (t, px) => {
    ctx.font = px + 'px sans-serif';
    return measureTextCached(t);
  };
  if (widthAt(text, wantPx) <= maxW) return { px: wantPx, lines: [text] };

  // 折两行：按空格贪心塞第一行，剩余的词做第二行
  const words = String(text).split(/\s+/).filter((w) => w);
  if (words.length > 1) {
    for (let px = wantPx; px >= Math.max(18, minPx + 3); px -= 1) {
      let first = words[0];
      let i = 1;
      while (i < words.length && widthAt(first + ' ' + words[i], px) <= maxW) { first += ' ' + words[i]; i += 1; }
      if (i >= words.length) continue;                 // 这一号已经能单行，说明两行没必要，往更小试没意义
      const second = words.slice(i).join(' ');
      if (widthAt(second, px) <= maxW) return { px: px, lines: [first, second] };
    }
  }

  // 兜底一：单行缩字号
  let px = wantPx;
  while (px > minPx && widthAt(text, px) > maxW) px -= 1;
  if (widthAt(text, px) <= maxW) return { px: px, lines: [text] };

  // 兜底二：两行 + 截断（超长词汇）
  if (words.length > 1) {
    let first = words[0];
    let i = 1;
    while (i < words.length && widthAt(first + ' ' + words[i], px) <= maxW) { first += ' ' + words[i]; i += 1; }
    let second = words.slice(i).join(' ');
    while (second.length > 1 && widthAt(second + '…', px) > maxW) second = second.slice(0, -1);
    second = second.replace(/[\s,]$/, '') + '…';
    return { px: px, lines: [first, second] };
  }

  // 没有空格（超长中文）→ 直接截断
  let cut = text;
  while (cut.length > 1 && widthAt(cut + '…', px) > maxW) cut = cut.slice(0, -1);
  return { px: px, lines: [cut + '…'] };
}

// 册次 chip 右上角的小锁（网页版里非三上的册：入口保留，点开提示去微信）
function drawChipLock(rect) {
  const w = 9, h = 7;
  const x = rect.x + rect.w - w - 5;
  const y = rect.y + 5;
  ctx.fillStyle = tone('#b08a63');
  roundRectPath(ctx, x, y, w, h, 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + w / 2, y - 0.6, w * 0.3, Math.PI, 0);
  ctx.strokeStyle = tone('#b08a63');
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawNav() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  // 整页纵向滚动：背景先铺满（不滚），之后所有内容整体上下平移。
  // 卡片矩形仍按"内容坐标"写入全局变量，命中判定统一用 py + navScrollY 还原，故命中无需逐个改。
  ctx.save();
  ctx.translate(0, -navScrollY);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 左上角「设置」入口：首页无返回键，此位空置；右上角留给微信胶囊，故放左侧。
  navSettingsBtn = { x: 14, y: 14 + SAFE_TOP, w: 42, h: 42 };
  ctx.fillStyle = tone(surface(0.82));
  roundRectPath(ctx, navSettingsBtn.x, navSettingsBtn.y, navSettingsBtn.w, navSettingsBtn.h, 21);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, navSettingsBtn.x, navSettingsBtn.y, navSettingsBtn.w, navSettingsBtn.h, 21);
  ctx.stroke();
  drawGearIcon(navSettingsBtn.x + navSettingsBtn.w / 2, navSettingsBtn.y + navSettingsBtn.h / 2, 10.5, '#ff7a18');

  // 标题：随屏宽自适应
  let titleSize = Math.min(36, W * 0.095);
  ctx.font = '' + titleSize + 'px sans-serif';
  let tW = measureTextCached('字母拼拼');
  if (tW > W * 0.92) titleSize = Math.floor(titleSize * (W * 0.92) / tW);
  ctx.font = '' + titleSize + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText('字母拼拼', W / 2, H * 0.072);

  const navBidNow = navBookId || currentGradeId;
  const sub = IS_WEB
    ? (WEB_OPEN_GRADES[navBidNow] ? '三上前两单元 · 选单元拼单词' : '本册在微信小游戏里 · 单元可预览')
    : '找字母 · 趣味拼单词';
  let subSize = Math.min(15, W * 0.040);
  ctx.font = subSize + 'px sans-serif';
  let sW = measureTextCached(sub);
  if (sW > W * 0.9) subSize = Math.floor(subSize * (W * 0.9) / sW);
  ctx.font = subSize + 'px sans-serif';
  ctx.fillStyle = tone('#8a5a2b');
  ctx.fillText(sub, W / 2, H * 0.122);

  const cardW = Math.min(360, W - 32);
  const colGap = 10;
  const tileW = (cardW - colGap) / 2;
  const rowGap = 8;
  const labelH = 24;
  const chipH = 32;
  const chipGap = 6;
  // 三类按钮统一用一个「舒适固定高」：不再为铺满底部反解撑大（首页不要求铺满）
  const findH = Math.max(46, Math.min(76, Math.round(H * 0.08)));   // 812 屏 → 65（去年那版 58 太窄，回填一点）
  const unitGap = 11;
  const leftX = W / 2 - cardW / 2

  const book = BOOKS[navBookId || currentGradeId] || BOOK;
  // 「全部单元」排在最后：把整册的词合在一起练（chapterId = 'all'，数据里本来就有这一章）
  // 其后追加「听音辨音」卡（第 9 格）：按当前册出最小对立对，两词只差一个音素。
  const units = (book.chapters || []).concat([
    { id: 'all', name: '全部单元', all: true },
    { id: '__minpair', name: '听音辨音', minpair: true }
  ]);
  const unitRows = Math.max(1, Math.ceil(units.length / 2));

  // 掌握度数据：整册词摊平一次（「全部单元」卡用），各单元卡各取自己的词表
  const navBid = navBookId || currentGradeId;
  // 「全部单元」只合并能进的单元：网页版没放开的单元不参与，否则会把整册都算进去
  const bookWords = [];
  (book.chapters || []).forEach((c) => {
    if (chapterLocked(navBid, c.id)) return;
    (c.words || []).forEach((w) => bookWords.push(w));
  });

  // 先量出整页内容高，再决定起点：整体略偏上居中，底部自然留白
  // （以前是反解按钮高度把页面撑到底，现在按钮高度固定，空白留在页面底部而不是塞进按钮里）
  const yTop = H * 0.138;
  const gridH = unitRows * findH + (unitRows - 1) * unitGap;
  const contentH = labelH + findH + 12 + labelH + chipH + 8 + gridH;
  let y = Math.round(yTop);   // 直接从标题下方排，不再整体下移（标题与菜单之间不要空一大截）

  function groupLabel(text, right) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '' + Math.min(13, W * 0.034) + 'px sans-serif';
  ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.fillText(text, leftX + 4, y + labelH / 2);
    if (right) {
      ctx.textAlign = 'right';
      ctx.font = Math.min(12, W * 0.031) + 'px sans-serif';
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
      ctx.fillText(right, leftX + cardW - 4, y + labelH / 2);
    }
    y += labelH;
  }

  // 找字母两卡：字母点点（限时清屏，进 dotConfig 选单局时长）+ 字母连珠（连消）
  // 「字母掉落」已下架：卡片撤掉，代码保留不删，历史成绩仍按 drop 记
  const findModes = [
    { key: 'dot', title: '字母点点', sub: '点消', enabled: FIND_LETTER_ENABLED },
    { key: 'ball', title: '字母连珠', sub: '连消', enabled: FIND_LETTER_ENABLED }
  ];

  navCards = [];

  // 今日学习：放在标题下方第一块——每天打开第一眼就看到今天练了多少、连着几天，
  // 页面上的按钮样式（白底橙字）与橙色实心的练习主按钮区分开。详情点开才是完整记录。
  const td = progress.getToday();
  const rv = progress.getReviewSummary();
  // 右侧两行：上行今天练了多少 / 新学几个，下行连续天数（更小号），避免一行挤不下被压到标题上
  let todaySub = '还没开始';
  let todayStreak = '';
  if (td.words > 0) {
    todaySub = td.words + ' 词';
    if (td.newWords > 0) todaySub += ' / 新学 ' + td.newWords;
  } else if (td.letterGames > 0) {
    todaySub = '字母游戏 ' + td.letterGames + ' 局';
  } else if (td.duration > 0) {
    todaySub = '学习 ' + fmtDuration(td.duration);
  }
  if (td.streakDays > 1) todayStreak = '连续 ' + td.streakDays + ' 天';
  // 到期复习数不再写进副标题：右侧「复习 N」pill 已经表达，副标题留位置显示今天练了多少
  // 到期复习给一枚可直接开练的「复习 N」pill：
  // push 在 today 之前，点击优先落在 pill 上（整条卡仍是进详情的入口）。
  let todayPill = null;
  if (rv.due > 0) {
    // 胶囊宽度按「复习 N」实测文字宽 + 左右各 10px 内边距算（原来固定 74 太占地方）
    const ph = 26;
    ctx.font = '13px sans-serif';
    const pillW = Math.min(72, Math.max(46, Math.round(measureTextCached('复习 ' + rv.due)) + 20));
    todayPill = { x: leftX + cardW - 12 - pillW, y: y + (TODAY_BAR_H - ph) / 2, w: pillW, h: ph };
    navCards.push({ rect: todayPill, key: 'review' });
  }
  // 词典：左上角窄按钮（56×44），与今日学习条并排，不再在网格下方占一整行。
  // 词库没开放（网页版非三上）时压暗 + 小锁，点开仍是引导去微信那套。
  const bookOpen = !IS_WEB || !!WEB_OPEN_GRADES[navBid];
  const DICT_W = 56;
  const navDictRect = { x: leftX, y: y, w: DICT_W, h: TODAY_BAR_H };
  const dictLocked = IS_WEB && !bookOpen;
  drawDictChip(navDictRect, dictLocked);
  navCards.push({ rect: navDictRect, key: 'dict', locked: dictLocked });
  const todayRect = { x: leftX + DICT_W + 8, y: y, w: cardW - DICT_W - 8, h: TODAY_BAR_H };
  navCards.push({ rect: todayRect, key: 'today' });
  drawSoftCard(todayRect, '今日学习', todaySub, todayPill ? todayPill.w + 18 : 0, todayStreak);
  if (todayPill) drawReviewPill(todayPill, rv.due);
  y += TODAY_BAR_H + 8;

  // 错词本 / 认读闪卡不再占首页位置：首页只留「今日学习」一条，
  // 右侧 pill 直接开练到期错词，两个清单入口都收进学习记录页底部（避免同一个
  // 「复习」概念在首页出现两次，也把首屏高度还给单元网格）。

  // 累计里程碑提示条：一辈子就十几次（1/5/10/20/50/100 小时），只在到达后出现，
  // 点一次进报告即消失——不弹窗、不打断，也不做「分享才给奖励」那套（违规）。
  const msHit = reportPending();
  if (msHit > 0) {
    const barH = 30;
    const msRect = { x: leftX, y: y, w: cardW, h: barH };
    navCards.push({ rect: msRect, key: 'report' });
    // 轻提示条：不描边（首页按钮已经一堆框，再加框就吵），只靠淡底 + 橘字分层
    ctx.fillStyle = tone(surface(0.85));
    roundRectPath(ctx, msRect.x, msRect.y, msRect.w, msRect.h, 10);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = tone(inkText('#c85a0c'));
    ctx.font = Math.min(13, W * 0.0347) + 'px sans-serif';
    ctx.fillText('累计学满 ' + msHit + ' 小时 · 看学习报告', msRect.x + 14, msRect.y + barH / 2 + 1);
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.fillText('›', msRect.x + msRect.w - 14, msRect.y + barH / 2 + 1);
    ctx.textAlign = 'center';
    y += barH + 10;
  }

  // 字母类玩法（字母掉落 / 字母点点）网页版同样开放：字母音已经内置，不依赖册次数据
  groupLabel('找字母', '最高 ' + dotBest + ' / ' + ballBest);
  findModes.forEach((m, i) => {
    const rect = { x: leftX + i * (tileW + colGap), y: y, w: tileW, h: findH };
    navCards.push({ rect: rect, key: m.key });
    drawPillCard(rect, m.title, m.enabled ? m.sub : '暂未开放', m.enabled);
  });
  y += findH + 12;

  // 「拼单词」行右侧原本写册次（如“三上”），下面 chip 行已经标了，这里改成词库版本入口：
  // 版本 → 年级 → 单元 三级自上而下，用户一眼能看出自己在学哪套书。
  const tbLabelY = y;
  groupLabel('拼单词', '');
  navTbChip = drawTextbookChip(leftX + cardW - 2, tbLabelY + labelH / 2);

  // 册次选择条：年级放在首页，选完直接在下面点单元。
  // 窄屏（W < ~360）6 格均分会缩到 40 出头、点着太挤，这时固定最小宽并允许左右滑动。
  const chipMinW = 52;               // 375 屏均分正好 52，保持不滚动；更窄的屏才启用横向滑动
  const chipFitW = (cardW - chipGap * (GRADES.length - 1)) / GRADES.length;
  const chipW = chipFitW >= chipMinW ? chipFitW : chipMinW;
  const chipContentW = GRADES.length * chipW + (GRADES.length - 1) * chipGap;
  const chipMaxScroll = Math.max(0, chipContentW - cardW);
  if (navBookScrollX > chipMaxScroll) navBookScrollX = chipMaxScroll;
  if (navBookScrollX < 0) navBookScrollX = 0;
  navChipRowRect = { x: leftX, y: y + 2, w: cardW, h: chipH };
  navChipMaxScroll = chipMaxScroll;

  navBookChips = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.beginPath();
  ctx.rect(leftX, y + 2, cardW, chipH);      // 横向滚动时把超出的 chip 裁掉
  ctx.clip();
  GRADES.forEach((g, i) => {
    const rect = { x: leftX + i * (chipW + chipGap) - navBookScrollX, y: y + 2, w: chipW, h: chipH };
    navBookChips.push({ rect: rect, id: g.id, locked: gradeLocked(g.id) });
    const on = g.id === (navBookId || currentGradeId);
    // 网页版：非三上的册照样列出来（入口保留），但画成半透明 + 右上角小锁，点上去引导去微信
    const locked = gradeLocked(g.id);
    if (locked) ctx.globalAlpha = 0.45;
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    if (on) {
      ctx.fillStyle = tone(inkCard('#ff7a18'));
      ctx.fill();
      if (settings.ink()) {
        // 黑白模式：选中的年级 chip 是纸白块，补墨线才和背景分得开
        ctx.lineWidth = inkLineWidth(1.5);
        ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = tone(surface(0.82));
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
    }
    ctx.fillStyle = tone(on ? inkText('#ffffff') : '#a06a33');
    let cs = Math.min(13, chipW * 0.34);
    ctx.font = '' + Math.floor(cs) + 'px sans-serif';
    const cw = measureTextCached(shortGrade(g.title));
    if (cw > rect.w - 10) {
      cs = Math.max(10, Math.floor(cs * (rect.w - 10) / cw));
      ctx.font = '' + cs + 'px sans-serif';
    }
    ctx.fillText(shortGrade(g.title), rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
    if (locked) {
      ctx.globalAlpha = 1;
      drawChipLock(rect);
    }
  });
  ctx.restore();
  y += chipH + 8;

  // 单元卡：点进去才是八种练习模式。高度和「字母点点」一致（扁按钮）
  const unitH = findH;
  const gridTop = y;                                // 顺序流式排布：单元区紧接册次条

  units.forEach((ch, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const rect = {
      x: leftX + col * (tileW + colGap),
      y: gridTop + row * (unitH + unitGap),
      w: tileW,
      h: unitH
    };
    const chunk = ch.all ? bookWords : (ch.words || []);
    const prog = ch.minpair ? null : progress.unitMastery(navBid, chunk);
    // 网页版：只有开放册的前两个单元可进，其余单元照样画出来（让用户看到章节名），但置灰+
    // 小锁，点了弹「去微信小游戏玩」
    const locked = IS_WEB && (ch.minpair ? true : (ch.all ? !bookOpen : chapterLocked(navBid, ch.id)));
    navCards.push({ rect: rect, key: 'unit', id: ch.id, enabled: !locked, locked: locked, prog: prog });
    const chStars = ch.minpair ? 0 : progress.unitStars(navBid, ch.id);
    if (locked) ctx.globalAlpha = 0.42;
    if (ch.minpair) {
      drawUnitCard(rect, 'Ear', '听音辨音', true);     // 最小对立对辨音：两词只差一个音素（不算拼写掌握）
    } else if (ch.all) {
      drawUnitCard(rect, 'All', '全部单元', true, prog, chStars);   // 整册合并练：标签用 All，主标题中文
    } else {
      // 单元名一律显示英文（Greetings / School things / Family…），没有英文名就退回单行「Unit 1」
      const t = splitUnitTitle(ch.name);
      const en = unitNameEn(ch);
      const big = en && en.toLowerCase() !== String(t.main).toLowerCase() ? en : '';
      drawUnitCard(rect, t.main, big, true, prog, chStars);
    }
    if (locked) {
      ctx.globalAlpha = 1;
      drawChipLock(rect);
    }
  });

  // 整页可滚动：内容底部（最后一行单元卡下沿）超过可视区时，允许滚这么多，底部留一点透气。
  const contentBottom = gridTop + gridH;
  const bottomBreath = 24;
  navMaxScrollY = Math.max(0, contentBottom + bottomBreath - H);
  if (navScrollY > navMaxScrollY) navScrollY = navMaxScrollY;
  if (navScrollY < 0) navScrollY = 0;
  ctx.restore();  // 结束 -navScrollY 平移
}

// ============ 词库版本 ============

// 首页「拼单词」行右侧的小胶囊：显示当前词库版本，点击打开选择面板。
// 尺寸刻意小于卡片按钮（高 24），它是一学期用一次的入口，不该跟练习按钮抢注意力。
function drawTextbookChip(right, cy) {
  const t = textbook.info();
  const label = t.name;
  const fs = Math.min(12.5, W * 0.033);
  ctx.font = fs + 'px sans-serif';
  const tw = measureTextCached(label);
  const arrowW = 10;
  const w = Math.round(tw + 16 + arrowW);
  const h = 24;
  const rect = { x: Math.round(right - w), y: Math.round(cy - h / 2), w: w, h: h };

  ctx.fillStyle = tone(surface(0.9));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = fs + 'px sans-serif';
  ctx.fillStyle = tone(inkSub('#c85a0c'));
  ctx.fillText(label, rect.x + 8, cy + 1);

  // 下三角（不用 ▾ 字符，避免部分机型字体缺字形）
  const ax = rect.x + rect.w - 6 - arrowW / 2;
  const ay = cy + 3;
  ctx.fillStyle = tone('#c85a0c');
  ctx.beginPath();
  ctx.moveTo(ax - 3.5, ay - 2);
  ctx.lineTo(ax + 3.5, ay - 2);
  ctx.lineTo(ax, ay + 2.6);
  ctx.closePath();
  ctx.fill();
  return rect;
}

// 版本选择面板：半透明遮罩 + 两张版本卡。做成覆盖层而不是独立页，
// 是因为它只是首页的一个选择动作，关掉就该回到原来的地方（首页或设置页）。
function drawTextbookPanel() {
  const cur = textbook.current();

  ctx.fillStyle = tone('rgba(40,20,0,0.45)');
  ctx.fillRect(0, 0, W, H);

  const cardW = Math.min(340, W - 40);
  const cardH = 92;
  const gap = 12;
  const headH = 54;
  const footH = 76;   // 取消按钮 40 + 底部一行免责说明
  const list = textbook.list();
  const panelH = headH + list.length * cardH + (list.length - 1) * gap + footH;
  const px = W / 2 - cardW / 2;
  const py = Math.max(SAFE_TOP + 20, (H - panelH) / 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(surface(0.98));
  roundRectPath(ctx, px - 10, py - 10, cardW + 20, panelH + 20, 20);
  ctx.fill();

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + Math.min(20, W * 0.052) + 'px sans-serif';
  ctx.fillText(tbPanelFirst ? '先选孩子用的词库' : '选择词库来源', W / 2, py + 16);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(tbPanelFirst ? '选学校发的那套，之后可在设置里切换' : '换词库后年级与单元列表会跟着变', W / 2, py + 38);

  tbPanelCards = [];
  list.forEach((t, i) => {
    const y = py + headH + i * (cardH + gap);
    const rect = { x: px, y: y, w: cardW, h: cardH };
    const on = t.id === cur;
    tbPanelCards.push({ id: t.id, rect: rect, ready: t.ready });

  ctx.fillStyle = tone(on ? inkCard('#ff7a18') : surface(0.92));
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.fill();
    ctx.lineWidth = on ? 0 : 1.5;
    if (!on) {
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
      ctx.stroke();
    }

    ctx.textAlign = 'left';
  ctx.fillStyle = tone(on ? inkText('#ffffff') : inkText('#5a2d00'));
    ctx.font = CARD_TITLE_SM + 'px sans-serif';
    ctx.fillText(t.name, rect.x + 16, rect.y + 28);

  ctx.fillStyle = tone(on ? inkText('rgba(255,255,255,0.86)') : inkSubSoft('#b99274'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText(t.desc, rect.x + 16, rect.y + 52);
    ctx.fillText(t.region, rect.x + 16, rect.y + 72);

    // 右上角状态：当前使用 / 即将开放（首次引导时不标「正在使用」，免得看着像已经选好了）
    ctx.textAlign = 'right';
    ctx.font = Math.min(12, W * 0.031) + 'px sans-serif';
    if (on && !tbPanelFirst) {
      ctx.fillStyle = tone(inkText('rgba(255,255,255,0.9)'));
      ctx.fillText('正在使用', rect.x + rect.w - 14, rect.y + 28);
    } else if (!t.ready) {
  ctx.fillStyle = tone(on ? inkText('#ffffff') : inkSubSoft('#b0b0b0'));
      ctx.fillText('即将开放', rect.x + rect.w - 14, rect.y + 28);
    }
  });

  const closeY = py + headH + list.length * cardH + (list.length - 1) * gap + 10;
  tbPanelClose = { x: px, y: closeY, w: cardW, h: 40 };
  ctx.textAlign = 'center';
  ctx.fillStyle = tone(surface(0.92));
  roundRectPath(ctx, tbPanelClose.x, tbPanelClose.y, tbPanelClose.w, tbPanelClose.h, CARD_R_LG);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(120,80,40,0.3)');
  roundRectPath(ctx, tbPanelClose.x, tbPanelClose.y, tbPanelClose.w, tbPanelClose.h, CARD_R_LG);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText(tbPanelFirst ? '先用外研 Join In' : '取消', W / 2, tbPanelClose.y + tbPanelClose.h / 2);

  // 底部一行免责：版本名只用于帮用户认出所用课本，明示与出版机构无关联
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(10.5, W * 0.027) + 'px sans-serif';
  ctx.fillText('独立开发的单词练习工具，与出版机构无关联', W / 2, tbPanelClose.y + tbPanelClose.h + 15);
}

function openTextbookPanel(from) {
  tbPanel = true;
  tbPanelFrom = from || 'nav';
  markDirty();
}

function closeTextbookPanel() {
  // 首次引导关掉就算「问过了」：不再重复弹，默认保持外研，设置里随时能换
  if (tbPanelFirst) {
    tbPanelFirst = false;
    try { adapter.setStorageSync(TB_ASKED_KEY, 1); } catch (e) {}
  }
  tbPanel = false;
  tbPanelCards = [];
  tbPanelClose = null;
  if (tbPanelFrom === 'settings') state = 'settings';
  else state = 'nav';
  markDirty();
}

// 面板里的点击：先判两张版本卡，再判取消，点遮罩空白也当取消
function handleTextbookPanelTap(px, py) {
  for (const c of tbPanelCards) {
    if (!hit(c.rect, px, py)) continue;
    if (!c.ready) { showToast('该版本词库整理中，下一版开放'); return; }
    if (c.id === textbook.current()) { closeTextbookPanel(); return; }
    applyTextbook(c.id);
    closeTextbookPanel();
    showToast('已切换到 ' + textbook.info().name + ' · 学习记录独立');
    return;
  }
  if (tbPanelClose && hit(tbPanelClose, px, py)) { closeTextbookPanel(); return; }
  closeTextbookPanel();
}

// 浅色描边条（首页「今日学习」）：白底 + 橙字，与橙色实心的主按钮区分开
// rightPad：右侧还要放别的控件时（首页今日条上的「复习 N」pill），副标题得让出这块宽度
function drawSoftCard(rect, title, sub, rightPad, sub2) {
  const rp = rightPad || 0;
  // 黑白模式：和下面的菜单卡同一套纸白 + 墨框，否则整屏就它一个中灰底 + 灰字，像没改完
  ctx.fillStyle = tone(inkCard(surface(0.95)));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_SM);
  ctx.strokeStyle = tone(inkText('rgba(255,122,24,0.45)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#c85a0c'));
  ctx.font = '' + CARD_TITLE_SM + 'px sans-serif';
  ctx.fillText(title, rect.x + 16, rect.y + rect.h / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = tone(inkSub('#a06a33'));
  // 右侧副标题放不下时按比例缩字号，绝不压到左侧标题上（今日学习条文案会随数据变长）
  const titleW = measureTextCached(title);
  const availW = rect.w - 16 - 14 - titleW - 10 - rp;
  // 有第二行时：上行主文案 + 下行更小号的补充（如今日学习条的「连续 N 天」）
  if (sub2) {
    let fs1 = TYPE_T3;
    let fs2 = fs1;                         // 上行下行同一个字号，只靠行距分行
    ctx.font = fs1 + 'px sans-serif';
    const w1 = measureTextCached(sub);
    ctx.font = fs2 + 'px sans-serif';
    const w2 = measureTextCached(sub2);
    const widest = Math.max(w1, w2);
    if (widest > availW && availW > 0) {
      const k = availW / widest;
      fs1 = Math.max(10, Math.floor(fs1 * k));
      fs2 = fs1;                            // 缩字号时两行仍保持一致
    }
    const cy = rect.y + rect.h / 2;
    const rightX = rect.x + rect.w - 14 - rp;
    // 两行作为一个整块竖直居中：行高 = 两行字号之和 + 2px 行距，再换算成两条基线的位置
    const gap = 2;
    const blockH = fs1 + gap + fs2;
    const top = cy - blockH / 2;
    const y1 = top + fs1 / 2;
    const y2 = top + fs1 + gap + fs2 / 2;
    ctx.font = fs1 + 'px sans-serif';
    ctx.fillText(sub, rightX, y1);
    ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.font = fs2 + 'px sans-serif';
    ctx.fillText(sub2, rightX, y2);
    ctx.textAlign = 'center';
    return;
  }
  let subFs = TYPE_T3;
  ctx.font = subFs + 'px sans-serif';
  const subW = measureTextCached(sub);
  if (subW > availW && availW > 0) {
    subFs = Math.max(10, Math.floor(subFs * availW / subW));
    ctx.font = subFs + 'px sans-serif';
  }
  ctx.fillText(sub, rect.x + rect.w - 14 - rp, rect.y + rect.h / 2);
  ctx.textAlign = 'center';
}

// 首页左上角的「词典」窄按钮（56×44）：和今日学习条并排，白底橙字，尺寸刻意小于练习主按钮
// ——一学期才点几次的查词入口，不该占一整行、跟练习抢注意力。
// 词库没开放（网页版非三上）时压暗 + 右上角小锁，点了由点击逻辑引导去微信。
function drawDictChip(rect, locked) {
  ctx.globalAlpha = locked ? 0.42 : 1;
  ctx.fillStyle = tone(inkCard(surface(0.95)));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_SM);
  ctx.strokeStyle = tone(inkText('rgba(255,122,24,0.45)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkText('#c85a0c'));
  let fs = Math.min(15, rect.w * 0.28);
  ctx.font = fs + 'px sans-serif';
  const tw = measureTextCached('词典');
  if (tw > rect.w - 10) {
    fs = Math.max(10, Math.floor(fs * (rect.w - 10) / tw));
    ctx.font = fs + 'px sans-serif';
  }
  ctx.fillText('词典', rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
  if (locked) drawChipLock(rect);
}

// 首页今日条上的「复习 N」入口：间隔复习的每日落点。
// 错词本的 due/step 数据早就在算，缺的是每天打开第一眼就能点到、一键开练的口子。
// 关键操作 → 实心橙块白字；黑白模式走 inkKey/inkKeyText（墨块 + 纸白字），与其它关键按钮一致。
function drawReviewPill(rect, n) {
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  const txt = '复习 ' + n;
  let fs = Math.min(13, rect.h * 0.5);
  ctx.font = Math.floor(fs) + 'px sans-serif';
  let w = measureTextCached(txt);
  const maxW = rect.w - 14;
  if (w > maxW) {
    fs = Math.max(10, Math.floor(fs * maxW / w));
    ctx.font = Math.floor(fs) + 'px sans-serif';
  }
  ctx.fillText(txt, rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.textAlign = 'left';
}

// 绘制一张菜单卡片（enabled=false 时置灰并显示“即将到来”标签）
// 半宽小卡（模式页后四张两两成排）：标题 + 一行小副标居中，不放箭头
function drawTileCard(rect, title, sub, enabled) {
  // 与 drawMenuCard（前四张全宽卡）同一套配色：黑白模式下也是纸白块 + 墨框 + 墨字，
  // 否则同一屏里前四张是纸白、后四张是中灰，样式会打架
  ctx.fillStyle = tone(inkCard(enabled ? '#ff7a18' : '#cfcfcf'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_SM);
  ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();

  // 文字左对齐：和上面几张全宽卡（drawMenuCard）同一套起笔位置，两行字都从同一条竖线开始，
  // 八张卡排下来不会一半居中一半靠左。窄卡留白收窄到 16，副标才有地方放。
  const pad = 16;
  const maxTW = rect.w - pad * 2;
  const bx = rect.x + pad;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  let ts = Math.min(CARD_TITLE_SM, rect.w * 0.17);
  ctx.font = Math.floor(ts) + 'px sans-serif';
  let tw = measureTextCached(title);
  if (tw > maxTW) {
    ts = Math.max(14, Math.floor(ts * maxTW / tw));
    ctx.font = ts + 'px sans-serif';
  }
  ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : '#6f6f6f'));
  ctx.fillText(title, bx, rect.y + rect.h * 0.40);

  if (sub) {
    let ss = Math.min(TYPE_T3, rect.w * 0.085);
    ctx.font = ss + 'px sans-serif';
    const sw = measureTextCached(sub);
    if (sw > maxTW) {
      ss = Math.max(9, Math.floor(ss * maxTW / sw));
      ctx.font = ss + 'px sans-serif';
    }
    let text = sub;
    while (text.length > 1 && measureTextCached(text) > maxTW) text = text.slice(0, -1);
    if (text !== sub && text.length > 1) text = text.slice(0, -1) + '…';
    ctx.fillStyle = tone(inkSub(enabled ? 'rgba(255,255,255,0.92)' : 'rgba(80,80,80,0.85)'));
    ctx.fillText(text, bx, rect.y + rect.h * 0.68);
  }
  ctx.textAlign = 'center';
}

function drawMenuCard(rect, title, sub, enabled, titleSize) {
  const r = CARD_R_LG;
  ctx.fillStyle = tone(inkCard(enabled ? '#ff7a18' : '#cfcfcf'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, r);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_LG);
  ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, r);
  ctx.stroke();

  if (!titleSize || titleSize < 12) titleSize = CARD_TITLE_PX;  // 未指定时沿用统一卡片标题字号
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // 置灰卡片底色是浅灰 #cfcfcf，文字改用深灰，避免白字压浅底看不清
  ctx.fillStyle = tone(inkText(enabled ? '#ffffff' : '#6f6f6f'));
  ctx.font = '' + titleSize + 'px sans-serif';
  // 标题过长时仅在统一字号仍放不下时才缩小（避免各卡片字号不一致）
  let tw = measureTextCached(title);
  const maxTW = rect.w - 92;
  if (tw > maxTW) ctx.font = '' + Math.floor(titleSize * maxTW / tw) + 'px sans-serif';
  ctx.fillText(title, rect.x + 32, rect.y + rect.h / 2 - 16);

  ctx.font = '' + TYPE_T2 + 'px sans-serif';
  ctx.fillStyle = tone(inkSub(enabled ? 'rgba(255,255,255,0.92)' : 'rgba(80,80,80,0.85)'));
  ctx.fillText(sub, rect.x + 32, rect.y + rect.h / 2 + 22);

  if (enabled) {
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSub('rgba(255,255,255,0.9)'));
    ctx.font = '24px sans-serif';
    ctx.fillText('›', rect.x + rect.w - 28, rect.y + rect.h / 2);
  } else {
    const tag = '即将到来';
    ctx.font = TYPE_T3 + 'px sans-serif';
    const tw = measureTextCached(tag) + 18;
    const th = 24;
    const tx = rect.x + rect.w - tw - 18;
    const ty = rect.y + rect.h / 2 - th / 2;
    // 黑白模式：灰底白字只有 2:1，改成浅墨底 + 墨字，符合纸上「淡标签」的分量
    ctx.fillStyle = tone(settings.ink() ? inkTrack('rgba(120,120,120,0.9)') : 'rgba(120,120,120,0.9)');
    roundRectPath(ctx, tx, ty, tw, th, 12);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = tone(inkText('#ffffff'));
    ctx.fillText(tag, tx + tw / 2, rect.y + rect.h / 2);
  }
  ctx.textAlign = 'center'; // 复位，避免影响其它绘制
}

function drawPlaying() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of letters) drawLetter(l);

  // 顶部仅显示得分（带 +分 放大动画）
  const bump = scoreBumpTimer > 0 ? 1.3 : 1;
  ctx.save();
  ctx.translate(W / 2, 56 + SAFE_TOP);
  ctx.scale(bump, bump);
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '44px sans-serif';
  ctx.fillText('得分 ' + score, 0, 0);
  ctx.restore();

  // 左上角“退出”按钮：游戏中可发起退出（弹框二次确认）
  exitBtn = { x: 20, y: 20 + SAFE_TOP, w: 84, h: 44 };
  ctx.fillStyle = tone(surface(0.82));
  roundRectPath(ctx, exitBtn.x, exitBtn.y, exitBtn.w, exitBtn.h, 22);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(192,57,43,0.5)');
  roundRectPath(ctx, exitBtn.x, exitBtn.y, exitBtn.w, exitBtn.h, 22);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#c0392b'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '24px sans-serif';
  ctx.fillText('退出', exitBtn.x + exitBtn.w / 2, exitBtn.y + exitBtn.h / 2 + 1);
}

// 游戏中“退出”确认弹框（底层先画一次 playing 场景，叠半透明遮罩 + 对话框）
function drawExitConfirm() {
  ctx.fillStyle = tone('rgba(0,0,0,0.5)');
  ctx.fillRect(0, 0, W, H);

  const cardW = Math.min(320, W - 60);
  const cardH = 230;
  const cardX = W / 2 - cardW / 2;
  const cardY = H / 2 - cardH / 2;
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '32px sans-serif';
  ctx.fillText('退出当前游戏？', W / 2, cardY + 56);

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = '24px sans-serif';
  ctx.fillText('当前得分 ' + score, W / 2, cardY + 104);

  const btnW = (cardW - 60) / 2;
  const btnH = 60;
  const btnY = cardY + cardH - 84;
  // 继续游戏（取消）
  exitCancelBtn = { x: cardX + 20, y: btnY, w: btnW, h: btnH };
  // #eeeeee 在纸色屏上比纸还亮，会成一个「发光白块」；黑白模式改成纸白 + 墨框
  ctx.fillStyle = tone(inkCard('#eeeeee'));
  roundRectPath(ctx, exitCancelBtn.x, exitCancelBtn.y, exitCancelBtn.w, exitCancelBtn.h, 16);
  ctx.fill();
  if (settings.ink()) {
    ctx.lineWidth = inkLineWidth(2);
    ctx.strokeStyle = tone(inkText('#eeeeee'));
    roundRectPath(ctx, exitCancelBtn.x, exitCancelBtn.y, exitCancelBtn.w, exitCancelBtn.h, 16);
    ctx.stroke();
  }
  ctx.fillStyle = tone(inkText('#6f6f6f'));
  ctx.font = '26px sans-serif';
  ctx.fillText('继续', exitCancelBtn.x + btnW / 2, exitCancelBtn.y + btnH / 2);

  // 确定退出（确认）
  exitConfirmBtn = { x: cardX + 40 + btnW, y: btnY, w: btnW, h: btnH };
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, exitConfirmBtn.x, exitConfirmBtn.y, exitConfirmBtn.w, exitConfirmBtn.h, 16);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.font = '26px sans-serif';
  ctx.fillText('退出', exitConfirmBtn.x + btnW / 2, exitConfirmBtn.y + btnH / 2);
}

function drawGameOver() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  // 半透明遮罩
  ctx.fillStyle = tone('rgba(0,0,0,0.35)');
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 标题：字号随屏宽自适应，保证不超出屏宽
  let overTitle = (lastMode === 'dot')
    ? (dotEndReason === 'win' ? '闯关成功' : (dotEndReason === 'timeout' ? '时间到' : '游戏结束'))
    : '游戏结束';
  let overTitleSize = Math.min(48, W * 0.13);
  ctx.font = '' + overTitleSize + 'px sans-serif';
  let otW = measureTextCached(overTitle);
  if (otW > W * 0.92) overTitleSize = Math.floor(overTitleSize * (W * 0.92) / otW);
  ctx.font = '' + overTitleSize + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText(overTitle, W / 2, H * 0.3);

  // 本局得分（大字）
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('本局得分 ' + score, W / 2, H * 0.40);

  // 与上一局对比：进步 / 退步 / 持平 / 首次
  const diff = score - sessionPrevScore;
  let diffTxt = '', diffColor = '#b99274';
  if (sessionPrevScore === 0 && diff === 0) {
    diffTxt = '第一局，继续加油';
  } else if (diff > 0) {
    diffTxt = '比上次 +' + diff; diffColor = '#2e7d32';
  } else if (diff < 0) {
    diffTxt = '比上次 ' + diff; diffColor = '#c0392b';
  } else {
    diffTxt = '与上次持平';
  }
  ctx.fillStyle = tone(inkText(diffColor));
  ctx.font = '17px sans-serif';
  ctx.fillText(diffTxt, W / 2, H * 0.455);

  // 三格数据卡：正确率 / 用时 / 最高分
  const attempts = sessionHits + sessionMisses;
  const accTxt = attempts > 0 ? Math.round(sessionHits * 100 / attempts) + '%' : '—';
  const secs = sessionStartMs > 0 ? Math.max(0, Math.round((nowMs() - sessionStartMs) / 1000)) : 0;
  const timeTxt = secs < 60 ? (secs + 's') : (Math.floor(secs / 60) + 'm' + (secs % 60) + 's');
  const hiTxt = String(lastMode === 'ball' ? ballBest : (lastMode === 'dot' ? dotBest : best));
  const cells = [
    { label: '正确率', val: accTxt },
    { label: '用时', val: timeTxt },
    { label: '最高分', val: hiTxt }
  ];
  const cardW = Math.min(330, W - 48);
  const cellW = cardW / 3;
  const cardY = H * 0.505;
  const cardH = 66;
  const cx0 = W / 2 - cardW / 2;
  ctx.fillStyle = tone(surface(0.98));
  roundRectPath(ctx, cx0, cardY, cardW, cardH, 14);
  ctx.fill();
  cells.forEach((c, i) => {
    const ccx = cx0 + cellW * (i + 0.5);
  ctx.fillStyle = tone(inkSub('#b99274'));
    ctx.font = '12px sans-serif';
    ctx.fillText(c.label, ccx, cardY + 18);
  ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(c.val, ccx, cardY + 43);
    if (i > 0) {
      ctx.strokeStyle = tone('rgba(160,130,100,0.25)');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx0 + cellW * i, cardY + 12);
      ctx.lineTo(cx0 + cellW * i, cardY + cardH - 12);
      ctx.stroke();
    }
  });

  // 操作按钮：有到期错词 → 「再来一局」+「复习错词」并排；否则「再来一局」独占
  const rv = progress.getReviewSummary();
  const btnY = Math.min(H * 0.66, cardY + cardH + 30);
  const btnH = 64;
  const bw = Math.min(160, (W - 56) / 2);
  if (rv.due > 0) {
    restartBtn = { x: W / 2 - bw - 5, y: btnY, w: bw, h: btnH };
    gameoverReviewBtn = { x: W / 2 + 5, y: btnY, w: bw, h: btnH };
    drawButton(restartBtn, '再来一局');
    // 复习按钮用白底橙字，与主按钮区分
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, gameoverReviewBtn.x, gameoverReviewBtn.y, gameoverReviewBtn.w, gameoverReviewBtn.h, 20);
    ctx.fill();
    ctx.lineWidth = 2;
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, gameoverReviewBtn.x, gameoverReviewBtn.y, gameoverReviewBtn.w, gameoverReviewBtn.h, 20);
    ctx.stroke();
  ctx.fillStyle = tone(inkText('#ff7a18'));
    ctx.font = '19px sans-serif';
    ctx.fillText('复习 ' + rv.due + ' 个错词', gameoverReviewBtn.x + bw / 2, btnY + btnH / 2);
  } else {
    const fullW = Math.min(320, W - 48);
    restartBtn = { x: W / 2 - fullW / 2, y: btnY, w: fullW, h: btnH };
    gameoverReviewBtn = null;
    drawButton(restartBtn, '再来一局');
  }

  // 左上角返回按钮：回到模式选择导航页
  backBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(backBtn);
}

// 绘制小喇叭按钮（橙色圆 + 白色喇叭 + 声波）
function drawSpeaker(rect) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const r = Math.min(rect.w, rect.h) / 2;
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  const bw = r * 0.42;
  const bh = r * 0.5;
  const bx = cx - bw * 0.9;
  const by = cy - bh / 2;
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.fillRect(bx, by, bw * 0.55, bh);                 // 喇叭主体
  ctx.beginPath();                                      // 喇叭锥
  ctx.moveTo(bx + bw * 0.55, by);
  ctx.lineTo(bx + bw * 1.15, by - bh * 0.35);
  ctx.lineTo(bx + bw * 1.15, by + bh * 1.35);
  ctx.lineTo(bx + bw * 0.55, by + bh);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = tone(inkKeyText('#ffffff'));               // 声波
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx + r * 0.15, cy, r * 0.5, -Math.PI / 3.2, Math.PI / 3.2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + r * 0.15, cy, r * 0.78, -Math.PI / 3.2, Math.PI / 3.2); ctx.stroke();
}

// 「读字母」按钮：与橙色听发音喇叭刻意区分——蓝色圆角方块 + 白色 ABC。
// 它念的是字母名（a-p-p-l-e），用途是核对拼写，不表示这个单词怎么读。
function drawSpeakerAbc(rect) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const s = Math.min(rect.w, rect.h);
  // 黑白模式：蓝块与橙块在灰阶下会撞成同一个灰，这里改纸白格 + 墨框 + 墨字，
  // 与「听发音」的墨块反白形成一浅一深两种样式，功能区分保住
  ctx.fillStyle = tone(inkCard('#1e88e5'));
  roundRectPath(ctx, cx - s / 2, cy - s / 2, s, s, s * 0.28);
  ctx.fill();
  if (settings.ink()) {
    ctx.lineWidth = inkLineWidth(2);
    ctx.strokeStyle = tone(inkText('#1e88e5'));
    roundRectPath(ctx, cx - s / 2, cy - s / 2, s, s, s * 0.28);
    ctx.stroke();
  }
  ctx.fillStyle = tone(inkText('#ffffff'));
  ctx.font = '' + (s * 0.32) + 'px ' + (SPELL_FONT || 'sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ABC', cx, cy + 1);
  ctx.textAlign = 'center'; // 恢复默认
}

// 逐字母拼读 + 逐字点亮：拼写页用它把「正在念的字母」标出来，
// 让 a-p-p-l-e 这串音和屏幕上的字形一一对上。
function readLettersHere() {
  spellReadIdx = -1;
  markDirty();
  announceWord(spellWord, 120, () => { spellReadIdx = -1; markDirty(); },
    (i) => { spellReadIdx = i; markDirty(); });
}

// 查词页同款：点亮某一行的当前字母
function readLettersInList(word) {
  listReadKey = word;
  listReadIdx = -1;
  markDirty();
  announceWord(word, 120, () => { listReadKey = ''; listReadIdx = -1; markDirty(); },
    (i) => { listReadIdx = i; markDirty(); });
}

// 轻提示：画在所有页面之上，2 秒后自动消失（不需要用户点确认）
function showToast(text, ms) {
  toastText = text;
  toastUntil = nowMs() + (ms || 2000);
  markDirty();
}

function drawToast() {
  const h = 36;
  ctx.font = '15px sans-serif';
  const tw = measureTextCached(toastText);
  const w = Math.min(W - 48, tw + 32);
  const x = W / 2 - w / 2;
  const y = CONTENT_BOTTOM - h - 48;
  ctx.fillStyle = tone('rgba(60,40,20,0.88)');
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.fillStyle = tone('#ffffff');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(toastText, W / 2, y + h / 2 + 1, w - 32);
}

// 网页版引流弹窗：其余十册只在首页留入口，点上去提示去微信小游戏玩。
// 这块不做二维码（Canvas 里画码要额外解码器），只给「微信里搜名字」这一条最省事的路径。
let promoOpen = false;
let promoReason = 'book';   // 'book' = 整册未开放；'minpair' = 听音辨音只在微信里
let promoBtn = null;

function showWxPromo(reason) {
  promoReason = reason || 'book';
  promoOpen = true;
  markDirty();
}

// 引流弹层里的小程序码：只有网页版会走到这里，用浏览器 Image 加载，加载完重绘一次
let promoQr = null;
let promoQrTried = false;
function getPromoQr() {
  if (promoQrTried) return promoQr;
  promoQrTried = true;
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.onload = function () { promoQr = img; markDirty(); };
  img.onerror = function () { promoQr = null; };
  img.src = 'assets/letterdrop-miniapp-qr.png';
  return null;
}

function drawWxPromo() {
  const qrImg = getPromoQr();
  const qrSize = 96;
  const cw = Math.min(320, W - 44);
  const ch = 310;
  const cx = W / 2 - cw / 2;
  const cy = H / 2 - ch / 2;
  // 遮罩
  ctx.fillStyle = tone('rgba(30,18,6,0.42)');
  ctx.fillRect(0, 0, W, H);
  // 卡片
  ctx.fillStyle = tone(surface(0.99));
  roundRectPath(ctx, cx, cy, cw, ch, 18);
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, cx, cy, cw, ch, 18);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '19px sans-serif';
  ctx.fillText(promoReason === 'minpair' ? '听音辨音在微信小游戏里' : '这一册在微信小游戏里', W / 2, cy + 34);

  ctx.fillStyle = tone(inkCard('#ff7a18'));
  ctx.font = '15px sans-serif';
  ctx.fillText('微信里免费 · 十二册全部开放', W / 2, cy + 62);

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = '13px sans-serif';
  ctx.fillText('网页版是轻量试玩版（只放三上前两单元）', W / 2, cy + 86);

  const qrX = W / 2 - qrSize / 2;
  const qrY = cy + 102;
  ctx.fillStyle = tone('rgba(255,255,255,0.97)');
  roundRectPath(ctx, qrX - 7, qrY - 7, qrSize + 14, qrSize + 14, 12);
  ctx.fill();
  if (qrImg) {
    try { ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize); } catch (e) { /* 忽略 */ }
  } else {
    ctx.fillStyle = tone(inkSubSoft('#a06a33'));
    ctx.font = '12px sans-serif';
    ctx.fillText('小程序码', W / 2, qrY + qrSize / 2);
  }

  ctx.fillStyle = tone(inkSubSoft('#a06a33'));
  ctx.font = '12.5px sans-serif';
  ctx.fillText('不用下载，离线也能听', W / 2, cy + 210);
  ctx.font = '12px sans-serif';
  ctx.fillText('扫码或搜小游戏「' + WX_GAME_NAME + '」', W / 2, cy + 230);

  const bw = Math.min(200, cw - 56);
  const bh = 40;
  const bx = W / 2 - bw / 2;
  const by = cy + ch - bh - 18;
  promoBtn = { x: bx, y: by, w: bw, h: bh };
  ctx.fillStyle = tone(inkCard('#ff7a18'));
  roundRectPath(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.fillStyle = tone(inkText('#ffffff'));
  ctx.font = '15px sans-serif';
  ctx.fillText('知道了', W / 2, by + bh / 2 + 1);
}

// 一级菜单：选择年级/册次（三~六年级共 6 册，卡片超出屏幕时可上下滑动）
function drawGrade() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  backBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(backBtn);

  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText('选择年级', W / 2, TITLE_Y);

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText('Join In 英语 · 三~六年级（' + GRADES.length + ' 册）', W / 2, SUB_Y);

  const cardW = Math.min(360, W - 80);
  const topY = Math.max(Math.round(H * 0.20), SUB_Y + 40);
  const gap = 12;
  const listH = LIST_BOTTOM - topY;
  const cardH = Math.max(62, Math.min(88, (listH - gap * (GRADES.length - 1)) / GRADES.length));
  const contentH = GRADES.length * cardH + gap * (GRADES.length - 1);
  const maxScroll = Math.max(0, contentH - listH);
  if (gradeScrollY < 0) gradeScrollY = 0;
  if (gradeScrollY > maxScroll) gradeScrollY = maxScroll;

  gradeCards = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, topY, W, listH);
  ctx.clip();
  GRADES.forEach((g, i) => {
    const y = topY + i * (cardH + gap) - gradeScrollY;
    if (y + cardH < topY || y > topY + listH) return; // 不可见的卡片不参与命中判定
    const rect = { x: W / 2 - cardW / 2, y, w: cardW, h: cardH };
    gradeCards.push({ rect, id: g.id });
    const closedOnWeb = IS_WEB && !WEB_OPEN_GRADES[g.id];
    const sub = closedOnWeb
      ? '可进去看单元 · 练习在微信小游戏里'
      : (isGradeReady(g.id) ? '已下载 · 点击进入' : (g.sub + ' · 点此下载发音'));
    drawMenuCard(rect, g.title, sub, true, Math.min(CARD_TITLE_PX, cardH * 0.32));
  });
  ctx.restore();

  if (maxScroll > 0) {
  ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.font = '13px sans-serif';
    ctx.fillText('上下滑动查看更多册次', W / 2, CONTENT_BOTTOM - 10);
  }
}

// 这一册是否还需要先下分包：已缓存就不用；本轮没配发音的册（noAudio）也没得下。
// 首页点单元 / 点辨音、年级页点册，都要先过这一关，否则会进「下载失败」页。
function needGradeDownload(id) {
  if (isGradeReady(id)) return false;
  const g = GRADES.find((x) => x.id === id);
  return !(g && g.noAudio);
}

// 进入某年级：已加载则直接进章节页，否则先下载该年级的发音分包
// 例外：该册本轮没配发音（GRADES 里 noAudio；现在 12 册全有配音，此分支只为将来留口），
// 没有分包可下，直接进册，喇叭由 audio.js 回退成逐字母拼读。
function enterGrade(id) {
  navBookId = id;                 // 首页册次 chip 跟着记一下，回来还是这本
  saveBook();
  // 网页版不进分包下载流程：没放开的册没有音频包，进去只是看灰掉的单元列表
  if (!needGradeDownload(id) || IS_WEB) {
    setCurrentGrade(id);
    chapterScrollY = 0;
    state = 'chapter';
    return;
  }
  startGradeLoad(id);
}

function startGradeLoad(id) {
  const g = GRADES.find((x) => x.id === id) || GRADES[0];
  pendingGradeId = g.id;
  loadingGradeName = g.title;
  loadingProgress = 0;
  loadingErrMsg = '';
  state = 'loading';
  loadGradeAudio(
    g.id,
    (p) => { loadingProgress = p || 0; markDirty(); },
    () => {
      setCurrentGrade(g.id);
      chapterScrollY = 0;
      if (navPendingMinPair) {
        navPendingMinPair = false;
        enterMinPair(g.id);
        return;
      }
      if (navPendingChapter) {
        spellChapterId = navPendingChapter;
        navPendingChapter = null;
        sightFlow = false;
        state = 'spellMode';
        return;
      }
      state = 'chapter';
    },
    (msg) => {
      loadingErrMsg = msg || '下载失败';
      state = 'loadFail';
    }
  );
}

// 分包下载中：显示进度条（下载后由微信本地缓存，之后进入无需再等）
function drawLoading() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '' + Math.min(36, W * 0.095) + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText('正在准备发音', W / 2, H * 0.32);
  ctx.font = Math.min(20, W * 0.05) + 'px sans-serif';
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.fillText(loadingGradeName + ' · 首次进入需下载', W / 2, H * 0.40);

  const bw = Math.min(280, W - 80), bx = W / 2 - bw / 2, by = H * 0.48, bh = 16;
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, bx, by, bw, bh, 8);
  ctx.fill();
  const p = Math.max(0, Math.min(100, loadingProgress));
  const fw = Math.max(2, bw * p / 100);
  if (p > 0) {
  ctx.fillStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, bx, by, Math.min(fw, bw), bh, Math.min(8, fw / 2));
    ctx.fill();
  }
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = '16px sans-serif';
  ctx.fillText(Math.round(p) + '%', W / 2, H * 0.56);
  ctx.font = '14px sans-serif';
  ctx.fillText('下载后本地缓存，之后无需联网', W / 2, H * 0.63);
}

// 下载失败：可重试，也可直接进入（发音自动回退为逐字母拼读，不阻塞玩法）
function drawLoadFail() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '' + Math.min(34, W * 0.09) + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText('发音下载失败', W / 2, H * 0.24);
  ctx.font = Math.min(16, W * 0.042) + 'px sans-serif';
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.fillText(loadingErrMsg, W / 2, H * 0.32);
  ctx.fillText('可重试，或先进入（没有录音的词只听不到发音）', W / 2, H * 0.38);

  const cardW = Math.min(340, W - 70), cardH = 92, gap = 18;
  const y = H * 0.46;
  const retry = { x: W / 2 - cardW / 2, y, w: cardW, h: cardH };
  const fallback = { x: retry.x, y: y + cardH + gap, w: cardW, h: cardH };
  loadFailBtns = { retry, fallback };
  drawMenuCard(retry, '重试下载', '重新下载该年级发音', true, 28);
  drawMenuCard(fallback, '仍要进入', '暂不下载，继续玩拼词', true, 28);
}

// 二级菜单：选择章节（含“全部章节”），列表支持上下拖动滚动
function drawChapter() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  backBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(backBtn);

  let titleSize = TYPE_T1;
  ctx.font = '' + titleSize + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText(BOOK.title, W / 2, TITLE_Y);

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText(sightFlow ? '选择单元：只练这个单元里能分块的词' : '选择章节开始练习', W / 2, SUB_Y);

  const startY = Math.max(Math.round(H * 0.205), SUB_Y + 44);
  const rowH = 72;
  const gap = 16;
  const listTop = startY;
  const listBottom = CONTENT_BOTTOM - 24;
  const listH = listBottom - listTop;
  const contentH = SPELL_CHAPTERS.length * (rowH + gap);
  const maxScroll = Math.max(0, contentH - listH);
  if (chapterScrollY > maxScroll) chapterScrollY = maxScroll;

  chapterCards = [];
  // 网页版：没放开的册 / 单元同样列出来，只是置灰加锁，点了提示去微信小游戏
  const bookOpenHere = !IS_WEB || !!WEB_OPEN_GRADES[currentGradeId];
  // 先算出能容纳最长单元名的统一标题字号，保证所有单元按钮字号一致（不再各自缩放）
  const chMaxTW = (W - 40) - 92;
  let uniTitleSize = CARD_TITLE_PX;
  SPELL_CHAPTERS.forEach((ch) => {
    ctx.font = CARD_TITLE_PX + 'px sans-serif';
    const w = measureTextCached(ch.name);
    if (w > chMaxTW) {
      const s = Math.floor(CARD_TITLE_PX * chMaxTW / w);
      if (s < uniTitleSize) uniTitleSize = s;
    }
  });
  SPELL_CHAPTERS.forEach((ch, i) => {
    const y = startY + i * (rowH + gap) - chapterScrollY;
    const rect = { x: 20, y, w: W - 40, h: rowH };
    // 已开放章节（含“全部章节”）可点击进入；“全部章节”合并所有已开放单元单词且已打乱顺序
    const openOk = (ch.id === 'all') || (SPELL_OPEN.indexOf(ch.id) >= 0);
    // 认读流程：本单元没有能分块的词就直接置灰，避免进去是一局空题
    const sightOk = !sightFlow || ch.id === 'all' || sightWordsOfChapter(ch.id).length > 0;
    const locked = IS_WEB && (ch.id === 'all' ? !bookOpenHere : chapterLocked(currentGradeId, ch.id));
    const enabled = openOk && sightOk && !locked;
    chapterCards.push({ rect, id: ch.id, enabled, locked });
    // 仅绘制落在可视区域内的卡片
    if (y + rowH >= listTop - 4 && y <= listBottom + 4) {
      let sub;
      if (sightFlow) {
        // 整词流程：显示这一单元有多少整词（“全部章节”= 全六册 95 条）
        const n = (ch.id === 'all') ? sightWordList().length : sightWordsOfChapter(ch.id).length;
        sub = (ch.id === 'all') ? '全六册 ' + n + ' 个词' : n + ' 个词';
      } else {
        let count;
        if (ch.id === 'all') {
          // “全部章节”只统计已开放单元的单词（与 startSpellChapter 实际合并的范围一致）
          count = SPELL_OPEN.reduce((s, id) => {
            const c = BOOK.chapters.find((x) => x.id === id);
            return s + (c ? c.words.filter((w) => /^[a-z]+$/i.test(w.en)).length : 0);
          }, 0);
        } else {
          count = ch.words.filter((w) => /^[a-z]+$/i.test(w.en)).length;
        }
        sub = count + ' 个单词';
      }
      drawMenuCard(rect, ch.name, sub, enabled, uniTitleSize);
      if (locked) {
        ctx.globalAlpha = 1;
        drawChipLock(rect);
      }
    }
  });
}

// 模式选择页：单元点击后先到本页，再选「拼一拼 / 拼一拼·整读 / 选一选 / 听—写 / 拼句子 / 全部单词 / 对对消 / 连一连」
// 其中「单词拼写」进入二级配置页（spellConfig），内嵌练习方式与干扰强度选择
// 统一入口：按模式名进入具体玩法。首页十张卡（选完单元后）与模式页共用。
function enterMode(mode, chapterId) {
  const cid = chapterId || spellChapterId;
  if (mode === 'spell') { enterSpellConfig(); return; }
  if (mode === 'words') { enterWordList(cid); return; }
  if (mode === 'match') { startMatch(cid); return; }
  if (mode === 'link') { startLink(cid); return; }
  if (mode === 'dict') { startDictation(cid); return; }
  if (mode === 'meaning') { startMeaning(cid); return; }
  if (mode === 'progress') { enterProgress(); return; }
  if (mode === 'flash') { startFlash(); return; }
  if (mode === 'order') { startOrder(cid); return; }
  if (mode === 'sight') {
    // 单元已经选定了，不再让他重选一遍；只有当前单元一个能分块的词都没有时才回单元页换。
    sightFlow = true;
    const unitOk = cid === 'all'
      ? sightWordList().length > 0
      : (cid ? sightWordsOfChapter(cid).length > 0 : false);
    if (unitOk) { sightSkipChapter = true; state = 'spellConfig'; return; }
    sightSkipChapter = false;
    chapterScrollY = 0;
    state = 'chapter';
    return;
  }
}

function drawSpellMode() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 左上角返回按钮：回到章节选择
  spellModeBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(spellModeBackBtn);

  // 标题
  let titleSize = TYPE_T1;
  ctx.font = '' + titleSize + 'px sans-serif';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.fillText('选择练习模式', W / 2, TITLE_Y);

  // 模式卡片：第 1–3 行全宽一条一条排（主流程：拼写 / 整体认读 / 选义），
  // 第 4 行起两两成排（半宽小卡），其中第 5 行由「全部单词」独占一条。
  const cardW = Math.min(360, W - 80);
  // 网页版不下放「字母连连」（字母级玩法），微信版照旧
  const modes = [
    { mode: 'spell', title: '拼一拼', sub: '听音 / 看中文，拼出来' },
    { mode: 'sight', title: '拼一拼 · 整读', sub: '一段一段拼，不拆字母' },
    { mode: 'meaning', title: '选一选', sub: '英↔中四选一' },
    { mode: 'dict', title: '听—写', sub: '听发音，写下来' },
    { mode: 'order', title: '拼句子', sub: '点词块，排成一句话' },
    { mode: 'words', title: '全部', sub: '浏览本单元所有单词' },
    { mode: 'match', title: '对对消', sub: '英中配对消除' },
    { mode: 'link', title: '连一连', sub: '拖字母，连成词' },
  ];
  const topY = Math.max(H * 0.15, TITLE_Y + 34);
  const bottomPad = 20;
  const gap = 9;         // 行与行之间
  const colGap = 12;     // 同一行左右两张之间
  // 布局按行描述：一行 1 张（全宽卡）或 2 张（半宽小卡）。
  // 第 4 行右半给「拼句子」，第 5 行「全部单词」独占一条，浏览入口不再和玩法挤在一起。
  // 错词本是全局错词库、认读闪卡按整册取词，都不吃 chapterId，已收到首页「今日学习」下方。
  const modeRows = [
    ['spell'],
    ['sight'],
    ['meaning'],
    ['dict', 'order'],
    ['words'],
    ['match', 'link']
  ];
  const byMode = {};
  modes.forEach((m) => { byMode[m.mode] = m; });
  const nFullRows = modeRows.filter((r) => r.length === 1).length;
  const nHalfRows = modeRows.length - nFullRows;
  // 全宽卡高 h、半宽卡高 1.08h；按可用高度反解 h，小屏也不溢出。
  // 上限 92：八张卡 6 行正好填满一屏，多出来的高度交给下面的 startY 居中。
  const avail = H - topY - bottomPad;
  const fixedGap = gap * (modeRows.length - 1);
  const cardH = Math.max(48, Math.min(92, (avail - fixedGap) / (nFullRows + nHalfRows * 1.08)));
  const tileH = cardH * 1.08;
  const stackH = nFullRows * cardH + nHalfRows * tileH + fixedGap;
  const startY = topY + Math.max(0, Math.floor((avail - stackH) * 0.15));

  spellModeCards = [];
  let y = startY;
  modeRows.forEach((row) => {
    const full = row.length === 1;
    const h = full ? cardH : tileH;
    const w = full ? cardW : (cardW - colGap) / 2;
    row.forEach((modeKey, i) => {
      const m = byMode[modeKey];
      const rect = { x: W / 2 - cardW / 2 + i * (w + colGap), y: y, w: w, h: h };
      spellModeCards.push({ rect, mode: m.mode });
      if (full) drawMenuCard(rect, m.title, m.sub, true, Math.min(CARD_TITLE_PX, cardH * 0.34));
      else drawTileCard(rect, m.title, m.sub, true);
    });
    y += h + gap;
  });
}

// ============ 听音辨音（minpair）============
// 最小对立对：两个词只差一个音素（如 hat/hot）。听一个词的发音，2 选 1 选出听到的词。
// 题目来自 data/minimal_pairs.js（离线生成，按册分组）；全部词都在该册发音表内，可播真实音频。
let mpGrade = 'g3';              // 当前辨音册次
let mpQueue = [];                // 本轮题目 [{a,b,cnA,cnB,diff,vowel,answer}]
let mpIdx = 0;                   // 当前题号
let mpAnswer = null;             // 当前题的正确答案词
let mpAnswerGrade = '';          // 当前答案词所属册（题池跨册，播放要用它自己的音频）
let mpSpeakTimer = null;         // 等分包就绪再播的定时器（换题/退出即作废）
let mpPicked = '';               // 本已选的词（'' 未选）
let mpRight = false;             // 本是否答对
let mpChoiceRects = [];          // 两个候选按钮命中区 [{rect, word}]
let mpBackBtn = null;
let mpReplayBtn = null;          // 重听按钮
let mpNextBtn = null;            // 下一题 / 换一组

function shuffleMP(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// 一轮 10 题里，本册相关的题至少占多少（其余用上 1/上 2 册的复习词补满）
// 8 : 2 —— 复习只是调剂，别让六年级整轮都在做四年级词
const MP_OWN_QUOTA = 8;
const MP_ROUND = 10;

// 一次取 n 题：从 pool 里随机抽，抽过的词记下来，避免同一轮里同一个词反复出现
function mpTake(pool, n, used) {
  const bag = shuffleMP(pool);
  const out = [];
  for (let i = 0; i < bag.length && out.length < n; i++) {
    const p = bag[i];
    const ka = p.a + '|' + p.b, kb = p.b + '|' + p.a;
    if (used.has(ka) || used.has(kb)) continue;
    used.add(ka);
    out.push(p);
  }
  return out;
}

function enterMinPair(gid) {
  mpGrade = BOOKS[gid] ? gid : 'g3';
  const data = MIN_PAIRS[mpGrade];
  if (!data || !(data.pairs || []).length) {
    // 理论上 12 册都已生成；真遇到没数据的册次，宁可提示也不要给一张空白题页
    mpQueue = [];
    state = 'minpair';
    showToast('这一册的辨音题还在准备，先换别的册试试');
    markDirty();
    return;
  }
  const pairs = data.pairs;
  // 分三档：本册 easy → 本册其它 → 其它册（复习）。每档内部仍是「元音对立优先」。
  const ownEasy = pairs.filter((p) => p.own && p.level === 'easy');
  const ownAll = pairs.filter((p) => p.own);
  const restEasy = pairs.filter((p) => !p.own && p.level === 'easy');
  const rest = pairs.filter((p) => !p.own);
  const used = new Set();
  let picked = mpTake(ownEasy, MP_OWN_QUOTA, used);
  if (picked.length < MP_OWN_QUOTA) picked = picked.concat(mpTake(ownAll, MP_OWN_QUOTA - picked.length, used));
  if (picked.length < MP_OWN_QUOTA) picked = picked.concat(mpTake(restEasy, MP_OWN_QUOTA - picked.length, used));
  if (picked.length < MP_OWN_QUOTA) picked = picked.concat(mpTake(rest, MP_OWN_QUOTA - picked.length, used));
  if (picked.length < MP_ROUND) picked = picked.concat(mpTake(restEasy, MP_ROUND - picked.length, used));
  if (picked.length < MP_ROUND) picked = picked.concat(mpTake(rest, MP_ROUND - picked.length, used));
  // 只剩「题池本身凑不满一轮」时才允许重题（用同一个 used，绝不提前放行重复）
  if (picked.length < MP_ROUND) picked = picked.concat(mpTake(pairs, MP_ROUND - picked.length, used));
  if (picked.length < MP_ROUND) picked = picked.concat(mpTake(pairs, MP_ROUND - picked.length, new Set()));

  // 题池跨册：先把用到的册次发音备好，否则跨册词只能逐字母拼读
  (data.pool || [mpGrade]).forEach((g) => {
    if (g === mpGrade || isGradeReady(g) || !needGradeDownload(g)) return;
    loadGradeAudio(g, () => {}, () => {}, () => {});
  });

  mpQueue = shuffleMP(picked).map((p) => {
    const flip = Math.random() < 0.5;   // 随机决定 a/b 谁当答案，避免位置固定
    return {
      a: p.a, b: p.b, cnA: p.cnA, cnB: p.cnB,
      diff: p.diff, vowel: p.vowel, own: p.own,
      // 答案落在哪一边，就记那边的册次：跨册题必须用词自己那册的发音
      answer: flip ? p.b : p.a,
      answerGrade: flip ? (p.gradeB || mpGrade) : (p.gradeA || mpGrade),
      cnAnswer: flip ? p.cnB : p.cnA
    };
  });
  mpIdx = 0;
  state = 'minpair';
  mpDeal();
}

function mpDeal() {
  mpPicked = '';
  mpRight = false;
  const q = mpQueue[mpIdx];
  if (!q) return;
  mpAnswer = q.answer;
  mpAnswerGrade = q.answerGrade || mpGrade;
  // 跨册题：答案词所在册还没下好时，先别用字母拼读糊弄过去（这是听音题，念字母等于给错音），
  // 提示一句并等分包就绪后自动再播（最多等 8 秒，够一次分包下载）。
  if (mpAnswerGrade !== mpGrade && !isGradeReady(mpAnswerGrade) && needGradeDownload(mpAnswerGrade)) {
    showToast('正在准备这一册的发音…');
    mpSpeakWithRetry(mpAnswer, mpAnswerGrade, 10);
    return;
  }
  // 进题播一次即可：speakWord 内部已有 onCanplay 兜底处理首帧静默
  speakWord(mpAnswer, mpAnswerGrade);
}

// 等分包就绪再播：每 800ms 复查一次，换题/离开页面立刻作废
function mpSpeakWithRetry(word, grade, tries) {
  cancelMpSpeak();
  mpSpeakTimer = setTimeout(() => {
    mpSpeakTimer = null;
    if (state !== 'minpair' || appHidden || word !== mpAnswer) return;
    if (isGradeReady(grade) || !needGradeDownload(grade) || tries <= 0) {
      speakWord(word, grade);
      return;
    }
    mpSpeakWithRetry(word, grade, tries - 1);
  }, 800);
}
function cancelMpSpeak() {
  if (mpSpeakTimer) { clearTimeout(mpSpeakTimer); mpSpeakTimer = null; }
}

function mpPick(word) {
  if (mpPicked) return;           // 已答，等下一题
  mpPicked = word;
  mpRight = (word === mpAnswer);
  const q = mpQueue[mpIdx];
  const cn = q ? (q.cnAnswer || '') : '';
  // 独立口径：只记辨音对错（玩法分布 + 今日词数），不动「累计认识词」和错词复习排期，
  // 答错进独立的辨音错词表，混不进拼写错词本。
  progress.recordMinPair(mpGrade, mpAnswer, cn, mpRight);
  markDirty();
}

function mpNext() {
  cancelMpSpeak();                 // 换题：上一题「等分包再播」的定时器作废，避免串音
  if (mpIdx + 1 >= mpQueue.length) {
    mpQueue = shuffleMP(mpQueue); // 一轮做完，洗牌再来一组
    mpIdx = 0;
  } else {
    mpIdx += 1;
  }
  mpDeal();
  markDirty();
}

function drawMinPair() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  mpBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(mpBackBtn);

  const gradeTitle = (MIN_PAIRS[mpGrade] && MIN_PAIRS[mpGrade].title) || '听音辨音';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('听音辨音', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText(gradeTitle + ' · 选出你听到的单词', W / 2, SUB_Y);

  const q = mpQueue[mpIdx];
  if (!q) {
    // 空态兜底：不该出现，但不能让孩子盯着一张只有标题的空白页
    ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.font = TYPE_T2 + 'px sans-serif';
    ctx.fillText('这一册暂时没有辨音题', W / 2, H * 0.42);
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText('回首页换一册再试', W / 2, H * 0.42 + 30);
    return;
  }

  // 进度点
  const dotY = META_Y + 6;
  const total = mpQueue.length;
  const dw = Math.min(11, (W - 60) / total - 3);
  const gapD = dw + 4;
  const startX = W / 2 - (total * gapD - 4) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    // 进度点：黑白下 绿 102 / 橙 144 / 未做 196 三档太接近纸白，
    // 改成「已做墨 / 当前中墨 / 未做淡墨」，靠明度读进度
    ctx.fillStyle = tone(settings.ink()
      ? (i < mpIdx ? '#000000' : (i === mpIdx ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.18)'))
      : (i < mpIdx ? '#2e7d32' : (i === mpIdx ? '#ff7a18' : 'rgba(160,90,51,0.25)')));
    ctx.arc(startX + i * gapD + dw / 2, dotY, dw / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = tone(inkSubSoft('#a06a33'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText('第 ' + (mpIdx + 1) + ' / ' + total + ' 题', W / 2, dotY + 22);

  const cardW = Math.min(360, W - 40);
  const leftX = W / 2 - cardW / 2;

  // 中间：大喇叭重听按钮。整块（喇叭 + 候选 + 反馈位 + 按钮位）在进度行以下垂直居中；
  // 反馈区与按钮区高度预先计入，答完前后位置不跳。
  const speakerSize = 92;
  const tileH = 116;
  const blockH = speakerSize + 18 + 44 + tileH + 88 + 46;
  const usableTop = dotY + 34;
  const usableH = (H - SAFE_BOTTOM) - usableTop;
  const speakerY = usableTop + Math.max(0, (usableH - blockH) / 2);
  mpReplayBtn = { x: W / 2 - speakerSize / 2, y: speakerY, w: speakerSize, h: speakerSize };
  drawSpeaker(mpReplayBtn);
  ctx.fillStyle = tone(inkSubSoft('#a06a33'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText('点喇叭再听一遍', W / 2, speakerY + speakerSize + 18);

  // 两个候选卡（并排）；答完后正确绿、错误红，并标出差异音
  const tileGap = 12;
  const tileW = (cardW - tileGap) / 2;
  const tileY = speakerY + speakerSize + 44;
  mpChoiceRects = [];
  const opts = [q.a, q.b];
  opts.forEach((word, i) => {
    const rect = { x: leftX + i * (tileW + tileGap), y: tileY, w: tileW, h: tileH };
    let bg = surface(0.95), bd = 'rgba(255,122,24,0.45)';
    if (mpPicked) {
      if (word === q.answer) { bg = 'rgba(198,240,200,0.96)'; bd = '#2e7d32'; }
      else if (word === mpPicked) { bg = 'rgba(255,205,205,0.96)'; bd = '#c0392b'; }
    }
    // 黑白下 浅绿 216 / 浅粉 224 和纸白 218 几乎同色，答对答错完全看不出来。
    // 换成「答对＝纸白＋墨框，答错＝中墨底＋墨框」，再配合下面的 ✓ / ✗ 反馈文字。
    if (settings.ink() && mpPicked) {
      if (word === q.answer) { bg = '#ffffff'; bd = '#000000'; }
      else if (word === mpPicked) { bg = '#c2c2c2'; bd = '#000000'; }
    }
    ctx.fillStyle = tone(bg);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.fill();
    ctx.lineWidth = mpPicked && word === mpAnswer ? 3 : 2;
    ctx.strokeStyle = tone(bd);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.stroke();
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = '26px ' + (SPELL_FONT || 'sans-serif');
    ctx.fillText(word, rect.x + rect.w / 2, rect.y + rect.h * 0.38);
    ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText((i === 0 ? q.cnA : q.cnB) || '', rect.x + rect.w / 2, rect.y + rect.h * 0.68);
    mpChoiceRects.push({ rect: rect, word: word });
  });

  // 答完后的反馈条 + 下一题按钮
  if (mpPicked) {
    const fbY = tileY + tileH + 26;
    if (mpRight) {
      ctx.fillStyle = tone(inkText('#2e7d32'));
      ctx.font = '16px sans-serif';
      ctx.fillText('✓ 答对了', W / 2, fbY);
    } else {
      ctx.fillStyle = tone(inkText('#c0392b'));
      ctx.font = '16px sans-serif';
      ctx.fillText('✗ 是 ' + q.answer, W / 2, fbY);
      ctx.fillStyle = tone(inkSub('#8a5a2b'));
      ctx.font = TYPE_T3 + 'px sans-serif';
      ctx.fillText('两词只差 ' + (q.diff ? q.diff.join(' / ') : '一个音'), W / 2, fbY + 24);
    }
    const btnW = 160, btnH = 44;
    const btnY = Math.min(H - SAFE_BOTTOM - btnH - 12, fbY + 42);
    mpNextBtn = { x: W / 2 - btnW / 2, y: btnY, w: btnW, h: btnH };
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, mpNextBtn.x, mpNextBtn.y, mpNextBtn.w, mpNextBtn.h, CARD_R_LG);
    ctx.fill();
    ctx.fillStyle = tone(inkKeyText('#ffffff'));
    ctx.font = CARD_TITLE_SM + 'px sans-serif';
    ctx.fillText(mpIdx + 1 >= mpQueue.length ? '换一组' : '下一题', W / 2, btnY + btnH / 2);
  } else {
    mpNextBtn = null;
  }
}

// 次级入口条（白底橙字、高 36）：轻量入口的通用画法。
// 错词本 / 认读闪卡曾用它挂在「今日学习」下方，现已收进学习记录页底部按钮，
// 首页只留一条「今日学习」——这里保留实现，供后续清单类轻入口复用。
function drawSideChip(rect, title, sub, enabled) {
  const r = Math.min(CARD_R_SM, rect.h / 2);
  ctx.fillStyle = tone(surface(enabled ? 0.86 : 0.55));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, r);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(1.2);
  ctx.strokeStyle = tone(enabled ? 'rgba(255,122,24,0.45)' : 'rgba(160,106,51,0.22)');
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, r);
  ctx.stroke();
  const pad = 12;
  const cy = rect.y + rect.h / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = Math.floor(Math.min(14, rect.h * 0.40)) + 'px sans-serif';
  ctx.fillStyle = tone(inkText(enabled ? '#c85a0c' : '#a8927c'));
  ctx.fillText(title, rect.x + pad, cy);
  if (sub) {
    ctx.textAlign = 'right';
    ctx.font = Math.floor(Math.min(12, rect.h * 0.33)) + 'px sans-serif';
    ctx.fillStyle = tone(inkSubSoft(enabled ? '#b99274' : '#b9a898'));
    ctx.fillText(sub, rect.x + rect.w - pad, cy);
  }
}

// ============ 选一选（meaning，词义四选一）============
// 词义的四选一，补上「认词义」这一环（拼写 / 听写练的是音与形，对对碰是配对，闪卡是自评）。
// 三种模式：英→中（看英文选中文）/ 听音→中（听发音选中文）/ 中→英（看中文选英文单词）。
// 题源与干扰项都取自当前单元词表，和拼写 / 对对碰同源，不会冒超纲词。
const MN_ROUND = 10;                // 一轮最多 10 题（单元词更少时按词数）
const MN_MAX_CHOICES = 4;           // 四选一；单元词太少时自动降到 3 选 / 2 选
let mnChapter = '';                 // 当前单元 id
let mnPool = [];                    // 本单元可用词（en + cn，中文去重）
let mnQueue = [];                   // 本轮题目
let mnIdx = 0;
let mnMode = 'read';                // 'read' = 英→中 / 'listen' = 听音→中 / 'cnen' = 中→英
let mnChoices = [];                 // 本题候选 [{text, right}]
let mnPicked = -1;                  // 已选下标（-1 = 未答）
let mnRight = false;
let mnOk = 0, mnNg = 0;
let mnDone = false;
let mnBackBtn = null, mnNextBtn = null, mnSpeaker = null, mnAgainBtn = null;
let mnTabs = [];
let mnChoiceRects = [];

// 候选侧的「答案语言」：英→中/听音→中 选中文释义，中→英 选英文单词
function mnAnswerKey() { return mnMode === 'cnen' ? 'en' : 'cn'; }   // 候选字段

// 取本单元可出题的词：与 getChapterWordsPlain 同源（跳过短语与重复词），
// 再按中文释义去重——两个词一个意思（如 hi / hello 都叫「你好」）会让题目出现两个正确答案。
function mnPoolOf(chapterId) {
  const all = getChapterWordsPlain(chapterId);
  const seen = new Set();
  const out = [];
  all.forEach((w) => {
    const cn = (w.cn || '').trim();
    if (!w.en || !cn) return;
    const k = cn.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ en: w.en, cn: cn });
  });
  return out;
}

function startMeaning(chapterId) {
  const cid = chapterId || spellChapterId;
  const pool = mnPoolOf(cid);
  if (pool.length < 2) {
    showToast('这个单元的词太少，换个单元试试');
    state = 'spellMode';
    return;
  }
  // 曾在分包下载失败时选「仍要进入」的，这里静默补下载，保证「听音选义 / 答后朗读」有真发音
  if (!isGradeReady(currentGradeId)) loadGradeAudio(currentGradeId);
  mnChapter = cid;
  mnPool = pool;
  const rounds = Math.min(MN_ROUND, pool.length);
  mnQueue = shuffleMP(pool).slice(0, rounds);
  mnIdx = 0;
  mnOk = 0;
  mnNg = 0;
  mnDone = false;
  state = 'meaning';
  mnDeal();
}

// 出当前题：正确答案 + 3 个同单元干扰项，打乱后铺开
function mnDeal() {
  mnPicked = -1;
  mnRight = false;
  mnNextBtn = null;
  const w = mnQueue[mnIdx];
  if (!w) { mnChoices = []; return; }
  const key = mnAnswerKey();
  // 干扰项按「被选的那一侧」去重：中→英时比英文，英→中时比中文
  const seen = new Set([String(w[key]).toLowerCase()]);
  const others = [];
  shuffleMP(mnPool).forEach((p) => {
    if (p.en === w.en) return;
    const k = String(p[key]).toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    others.push(p);
  });
  const picked = others.slice(0, Math.min(MN_MAX_CHOICES - 1, others.length));
  const items = picked.map((p) => ({ text: p[key], right: false }));
  items.push({ text: w[key], right: true });
  mnChoices = shuffleMP(items);
  // 听音→中：进题就念一次（这是唯一线索）；英→中 / 中→英 不念，答完再念
  if (mnMode === 'listen') speakWord(w.en);
  markDirty();
}

function mnPick(i) {
  if (mnPicked >= 0) return;                  // 已答，等下一题
  const w = mnQueue[mnIdx];
  if (!w || !mnChoices[i]) return;
  mnPicked = i;
  mnRight = !!mnChoices[i].right;
  if (mnRight) mnOk += 1; else mnNg += 1;
  // 与对对碰 / 听写同一口径：答对推进错词复习、答错进错词本（选义答错说明还不认得这个词）
  if (mnRight) progress.recordCorrect(currentGradeId, w.en, w.cn, 'meaning');
  else progress.recordWrong(currentGradeId, w.en, w.cn, 'meaning');
  speakWord(w.en);                            // 答完念一遍，把字形/字音/字义连起来
  markDirty();
}

function mnNext() {
  if (!mnQueue.length) return;
  if (mnIdx + 1 >= mnQueue.length) { mnDone = true; markDirty(); return; }
  mnIdx += 1;
  mnDeal();
}

function mnSetMode(mode) {
  // 已作答/结算后不能再换方向重铺当前题：否则同一个词能再答一次，
  // recordCorrect / recordWrong 会重复累计。要先点「下一题」，再换方向。
  if (mnMode === mode || mnDone || mnPicked >= 0) return false;
  mnMode = mode;
  mnDeal();                                   // 换模式重新铺当前题（听音模式会自动念一次）
  return true;
}

function drawMeaning() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  mnBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(mnBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('选一选', W / 2, TITLE_Y);

  const ch = SPELL_CHAPTERS.find((c) => c.id === mnChapter);
  const chName = mnChapter === 'all' ? '全部单元' : (ch ? chapterLabelEn(ch) : '');
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText(chName + ' · ' + (mnMode === 'cnen' ? '看中文，选出英文单词' : '看英文，选出中文意思'), W / 2, SUB_Y);

  // ---- 三个方向的分段切换：英→中 / 听音→中 / 中→英
  const tabW = 96, tabH = 34, tabGap = 8;
  const tabY = SUB_Y + 16;
  const tabX0 = W / 2 - (tabW * 3 + tabGap * 2) / 2;
  mnTabs = [];
  [
    { mode: 'read', label: '英→中' },
    { mode: 'listen', label: '听音→中' },
    { mode: 'cnen', label: '中→英' }
  ].forEach((t, i) => {
    const rect = { x: tabX0 + i * (tabW + tabGap), y: tabY, w: tabW, h: tabH };
    const on = mnMode === t.mode;
    ctx.fillStyle = tone(on ? inkKey('#ff7a18') : surface(0.95));
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.fill();
    ctx.fillStyle = tone(on ? inkKeyText('#ffffff') : inkSub('#8a5a2b'));
    ctx.font = '15px sans-serif';
    ctx.fillText(t.label, rect.x + rect.w / 2, rect.y + rect.h / 2);
    mnTabs.push({ mode: t.mode, rect: rect });
  });

  // ---- 结算页
  if (mnDone) {
    const n = mnQueue.length;
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '17px sans-serif';
    ctx.fillText('这一轮 ' + n + ' 题', W / 2, H * 0.26);

    ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.font = '46px sans-serif';
    ctx.fillText(String(mnOk), W / 2 - W * 0.18, H * 0.38);
    ctx.fillStyle = tone(inkText('#c85a0c'));
    ctx.fillText(String(mnNg), W / 2 + W * 0.18, H * 0.38);
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '15px sans-serif';
    ctx.fillText('答对', W / 2 - W * 0.18, H * 0.38 + 40);
    ctx.fillText('答错', W / 2 + W * 0.18, H * 0.38 + 40);

    ctx.font = '15px sans-serif';
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.fillText(n ? ('正确率 ' + Math.round((mnOk / n) * 100) + '%') : '', W / 2, H * 0.56);

    mnAgainBtn = { x: W / 2 - 90, y: H * 0.64, w: 180, h: 56 };
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, mnAgainBtn.x, mnAgainBtn.y, mnAgainBtn.w, mnAgainBtn.h, CARD_R_LG);
    ctx.fill();
    ctx.fillStyle = tone(inkKeyText('#ffffff'));
    ctx.font = '24px sans-serif';
    ctx.fillText('再来一轮', mnAgainBtn.x + mnAgainBtn.w / 2, mnAgainBtn.y + mnAgainBtn.h / 2);
    return;
  }

  const w = mnQueue[mnIdx];
  if (!w) {
    // 空态兜底：不该出现，但别让孩子盯着一张只有标题的空白页
    ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.font = TYPE_T2 + 'px sans-serif';
    ctx.fillText('这个单元暂时没题', W / 2, H * 0.42);
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText('回上一页换个单元再试', W / 2, H * 0.42 + 30);
    return;
  }

  // ---- 进度点（与听音辨音同一套读法：已做墨 / 当前中墨 / 未做淡墨）
  const dotY = tabY + tabH + 20;
  const total = mnQueue.length;
  const dw = Math.min(11, (W - 60) / total - 3);
  const gapD = dw + 4;
  const startX = W / 2 - (total * gapD - 4) / 2;
  for (let i = 0; i < total; i++) {
    ctx.beginPath();
    ctx.fillStyle = tone(settings.ink()
      ? (i < mnIdx ? '#000000' : (i === mnIdx ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.18)'))
      : (i < mnIdx ? '#2e7d32' : (i === mnIdx ? '#ff7a18' : 'rgba(160,90,51,0.25)')));
    ctx.arc(startX + i * gapD + dw / 2, dotY, dw / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = tone(inkSubSoft('#a06a33'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText('第 ' + (mnIdx + 1) + ' / ' + total + ' 题', W / 2, dotY + 20);

  const cardW = Math.min(360, W - 40);
  const leftX = W / 2 - cardW / 2;

  // 整块（题干卡 + 候选 + 反馈/下一页留白）在进度行以下垂直居中：
  // 选项高度固定，答完不跳动；小屏也不会挤到底部安全区。
  const optH = 56, optGap = 10, tailH = 64;
  const areaTop = dotY + 36;
  const areaBottom = CONTENT_BOTTOM - 8;
  const groupH = 108 + 16 + mnChoices.length * optH + (mnChoices.length - 1) * optGap + tailH;
  const gTop = areaTop + Math.max(0, (areaBottom - areaTop - groupH) / 2);

  // ---- 题干卡：英→中显示英文单词，听音→中只给喇叭，中→英显示中文释义
  const qCard = { x: leftX, y: gTop, w: cardW, h: 108 };
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, qCard.x, qCard.y, qCard.w, qCard.h, 22);
  ctx.fill();

  if (mnMode === 'listen') {
    mnSpeaker = { x: W / 2 - 36, y: qCard.y + qCard.h / 2 - 36, w: 72, h: 72 };
    drawSpeaker(mnSpeaker);
    // 答完后把单词亮出来，否则孩子永远不知道刚才听的是哪个词
    if (mnPicked >= 0) {
      ctx.fillStyle = tone(inkText('#5a2d00'));
      ctx.font = '20px ' + (SPELL_FONT || 'sans-serif');
      ctx.fillText(w.en, W / 2, qCard.y + qCard.h - 16);
    }
  } else if (mnMode === 'cnen') {
    // 中→英：题干是中文释义（可能较长），按宽度缩字号，最多缩到 17px
    mnSpeaker = null;
    let fz = 30;
    const maxW = qCard.w - 44;
    ctx.font = fz + 'px sans-serif';
    while (fz > 17 && ctx.measureText(w.cn).width > maxW) {
      fz -= 1;
      ctx.font = fz + 'px sans-serif';
    }
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.fillText(w.cn, W / 2, qCard.y + qCard.h / 2);
  } else {
    mnSpeaker = null;
    let fz = 38;
    const maxW = qCard.w - 44;
    ctx.font = fz + 'px ' + (SPELL_FONT || 'sans-serif');
    while (fz > 20 && ctx.measureText(w.en).width > maxW) {
      fz -= 1;
      ctx.font = fz + 'px ' + (SPELL_FONT || 'sans-serif');
    }
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.fillText(w.en, W / 2, qCard.y + qCard.h / 2);
  }

  // ---- 四个候选（竖排整条）；英→中/听音→中 是中文释义，中→英 是英文单词
  const isEn = mnMode === 'cnen';
  const optY0 = qCard.y + qCard.h + 16;
  mnChoiceRects = [];
  mnChoices.forEach((c, i) => {
    const rect = { x: leftX, y: optY0 + i * (optH + optGap), w: cardW, h: optH };
    let bg = surface(0.95), bd = 'rgba(255,122,24,0.45)';
    if (mnPicked >= 0) {
      if (c.right) { bg = 'rgba(198,240,200,0.96)'; bd = '#2e7d32'; }
      else if (i === mnPicked) { bg = 'rgba(255,205,205,0.96)'; bd = '#c0392b'; }
    }
    // 黑白模式：浅绿 / 浅粉和纸白几乎同色，改成「答对＝纸白＋墨框、答错＝中墨底」，再配 ✓ / ✗
    if (settings.ink() && mnPicked >= 0) {
      if (c.right) { bg = '#ffffff'; bd = '#000000'; }
      else if (i === mnPicked) { bg = '#c2c2c2'; bd = '#000000'; }
    }
    ctx.fillStyle = tone(bg);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.fill();
    ctx.lineWidth = (mnPicked >= 0 && c.right) ? 3 : 2;
    ctx.strokeStyle = tone(bd);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
    ctx.stroke();

    // 选项标号 + 文本：按可用宽度缩字号，避免长释义被裁掉
    ctx.textAlign = 'left';
    ctx.fillStyle = tone(inkSubSoft('#a06a33'));
    ctx.font = '15px sans-serif';
    ctx.fillText('ABCD'[i] + '', rect.x + 16, rect.y + rect.h / 2);
    const textX = rect.x + 16 + 22;
    const textW = rect.w - (textX - rect.x) - 18;
    let fz = isEn ? 21 : 19;
    const fontOf = isEn ? (fz + 'px ' + (SPELL_FONT || 'sans-serif')) : (fz + 'px sans-serif');
    ctx.font = fontOf;
    while (fz > 13 && ctx.measureText(c.text).width > textW) {
      fz -= 1;
      ctx.font = isEn ? (fz + 'px ' + (SPELL_FONT || 'sans-serif')) : (fz + 'px sans-serif');
    }
    ctx.fillStyle = tone(inkText('#3a2410'));
    ctx.fillText(c.text, textX, rect.y + rect.h / 2);
    ctx.textAlign = 'center';
    mnChoiceRects.push({ rect: rect, idx: i });
  });

  // ---- 答后反馈 + 下一题
  const fbY = optY0 + mnChoices.length * (optH + optGap) + 12;
  if (mnPicked >= 0) {
    if (mnRight) {
      ctx.fillStyle = tone(inkText('#2e7d32'));
      ctx.font = '16px sans-serif';
      ctx.fillText('✓ 答对了', W / 2, fbY);
    } else {
      ctx.fillStyle = tone(inkText('#c0392b'));
      ctx.font = '16px sans-serif';
      ctx.fillText('✗ 正确答案是「' + ((mnChoices.find((c) => c.right) || {}).text || '') + '」', W / 2, fbY);
    }
    const btnW = 160, btnH = 44;
    const btnY = Math.min(CONTENT_BOTTOM - btnH - 12, fbY + 20);
    mnNextBtn = { x: W / 2 - btnW / 2, y: btnY, w: btnW, h: btnH };
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, mnNextBtn.x, mnNextBtn.y, mnNextBtn.w, mnNextBtn.h, CARD_R_LG);
    ctx.fill();
    ctx.fillStyle = tone(inkKeyText('#ffffff'));
    ctx.font = CARD_TITLE_SM + 'px sans-serif';
    ctx.fillText(mnIdx + 1 >= mnQueue.length ? '看结果' : '下一题', W / 2, btnY + btnH / 2);
  } else {
    mnNextBtn = null;
    ctx.fillStyle = tone(inkSubSoft('#a06a33'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText(mnMode === 'listen' ? '点喇叭可再听一遍'
      : (mnMode === 'cnen' ? '选出和这个意思对应的英文单词' : '选出这个单词的中文意思'), W / 2, fbY + 6);
  }
}

// ============ 学习记录（today）============
// 首页「今日学习」条点进来的详情页：今日 / 近 7 天 / 累计，底部一键去错词本。
// 只读展示，不在这里做任何写操作，避免误触改数据。
function enterToday() {
  todaySelDay = progress.dayKey();     // 每次进来都先看今天，不做跨次记忆
  state = 'today';
}

// 学习记录页当前查看那天的数据（byMode / byModeDur / duration 都是那天的）
function todaySrc() {
  const key = todaySelDay || progress.dayKey();
  const s = progress.daySummary(key);
  s.isToday = (key === progress.dayKey());
  s.streakDays = s.isToday ? (progress.getToday().streakDays || 0) : 0;
  return s;
}

// 分模块时长用的短格式：45秒 / 3分 / 1时20分（格子里放得下）
function fmtDurShort(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '';
  if (s < 60) return s + '秒';
  const m = Math.round(s / 60);
  if (m < 60) return m + '分';
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return h + '时' + (mm > 0 ? mm + '分' : '');
}

// 学习时长展示：<60 秒按秒、<1 小时按分钟、否则小时+分
function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return s + ' 秒';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return h + ' 小时' + (mm > 0 ? ' ' + mm + ' 分' : '');
}

function drawToday() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  todayBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(todayBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('学习记录', W / 2, TITLE_Y);

  const td = todaySrc();
  const cardX = 16;
  const cardW2 = W - 32;

  // 今日卡：左边大数字 + 今日新学，右边答对 / 连续 / 正确率
  // 在「近 7 天」里点了别的日子，这张卡就整体切成那天（标题带上日期）
  const c1y = 76 + SAFE_TOP;
  const c1h = (H >= 700) ? 108 : 90;
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c1y, cardW2, c1h, 18);
  ctx.fill();

  let dayLabel = '今天学了';
  if (!td.isToday) {
    const pp = td.day.split('-');
    dayLabel = Number(pp[1]) + '月' + Number(pp[2]) + '日学了';
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(td.isToday ? inkSubSoft('#b99274') : inkText('#c85a0c'));
  ctx.font = '' + Math.min(14, W * 0.037) + 'px sans-serif';
  ctx.fillText(dayLabel, cardX + 18, c1y + 24);

  const numFs = Math.min(40, W * 0.11);
  ctx.fillStyle = tone(td.words > 0 ? inkText('#5a2d00') : inkSubSoft('#b99274'));
  ctx.font = '' + numFs + 'px sans-serif';
  const wTxt = String(td.words);
  ctx.fillText(wTxt, cardX + 18, c1y + c1h * 0.56);
  const numW = measureTextCached(wTxt);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = '' + Math.min(16, W * 0.042) + 'px sans-serif';
  ctx.fillText('词', cardX + 22 + numW, c1y + c1h * 0.61);
  // 今日新答对过的词数（第一次答对才算新学）+ 今日学习时长
  ctx.fillStyle = tone((td.newWords > 0 || td.duration > 0) ? inkSub('#c85a0c') : inkSubSoft('#b99274'));
  ctx.font = Math.min(12.5, W * 0.033) + 'px sans-serif';
  let learnedLine = '新学 ' + (td.newWords || 0) + ' 词';
  if (td.duration > 0) learnedLine += ' · 学习 ' + fmtDuration(td.duration);
  ctx.fillText(learnedLine, cardX + 18, c1y + c1h - 14);


  ctx.textAlign = 'right';
  ctx.fillStyle = tone(inkText('#8a5a2b'));
  ctx.font = '' + Math.min(15, W * 0.04) + 'px sans-serif';
  ctx.fillText(td.practice > 0 ? ('答对 ' + td.correct + ' / ' + td.practice) : (td.isToday ? '今天还没练' : '那天没练'), cardX + cardW2 - 18, c1y + c1h * 0.28);
  // 第二行：今天看连续天数，历史日看那天的学习时长
  if (td.isToday) {
    const streakTxt = td.streakDays > 0 ? ('连续 ' + td.streakDays + ' 天') : '连续 0 天';
    ctx.fillText(streakTxt, cardX + cardW2 - 18, c1y + c1h * 0.55);
  } else {
    ctx.fillText(td.duration > 0 ? ('学习 ' + fmtDuration(td.duration)) : '没有记录', cardX + cardW2 - 18, c1y + c1h * 0.55);
  }
  if (td.practice > 0) {
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = '' + Math.min(13, W * 0.034) + 'px sans-serif';
    ctx.fillText('正确率 ' + td.acc + '%', cardX + cardW2 - 18, c1y + c1h * 0.80);
  }

  // 底部按钮：先占位，中间依次排「近 7 天 / 今日练习分布 / 累计」三块卡
  const reviewH = 46;
  const reviewY = CONTENT_BOTTOM - reviewH - 6;
  const c4h = 70;                  // 累计卡三行：练习/正确率、认识词/天数/时长、复习提醒
  const c4y = reviewY - 8 - c4h;
  const c2y = c1y + c1h + 10;
  const availMid = c4y - 10 - c2y; // 「近 7 天 + 间隙 + 练习分布」可用总高
  let c3h = Math.min(258, availMid - 10 - 112);   // 练习分布优先给够 9 格（3×3）
  if (c3h < 150) c3h = Math.max(120, availMid - 110);
  const c2h = Math.max(96, availMid - 10 - c3h);
  const c3y = c2y + c2h + 10;
  todayLayout = {
    c1y: c1y, c1h: c1h, c2y: c2y, c2h: c2h, c3y: c3y, c3h: c3h,
    c4y: c4y, c4h: c4h, reviewY: reviewY, reviewH: reviewH
  };

  // 近 7 天柱状图
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c2y, cardW2, c2h, 18);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#b99274'));
  ctx.font = '' + Math.min(14, W * 0.037) + 'px sans-serif';
  ctx.fillText('近 7 天', cardX + 18, c2y + 22);

  const recent = progress.getRecent(7);
  const innerTop = c2y + 40;
  const chartH = Math.max(34, c2h - 40 - 42);   // 底部留一行放「点柱子」提示，不与柱顶数字打架
  const colW = (cardW2 - 32) / 7;
  let maxW = 5;
  recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const selKey = td.day;
  recent.forEach((d, i) => {
    const cx = cardX + 16 + colW * i + colW / 2;
    const bw2 = Math.min(22, colW * 0.54);
    const isToday = (i === recent.length - 1);
    const isSel = (d.day === selKey);
    const bh = d.words > 0 ? Math.max(4, Math.round(chartH * d.words / maxW)) : 0;
    if (isSel) {   // 选中列底色，让点中的那天一眼可辨
      ctx.fillStyle = tone(settings.ink() ? 'rgba(0,0,0,0.10)' : 'rgba(255,122,24,0.18)');
      roundRectPath(ctx, cx - colW / 2 + 2, innerTop - 12, colW - 4, chartH + 30, 10);
      ctx.fill();
    }
    if (bh > 0) {
      // 黑白下三档橙（144 / 176 / 190）挤在一起，柱高已能表达大小，
      // 柱色改成「选中墨 / 今天中墨 / 其他浅墨」
      ctx.fillStyle = tone(settings.ink()
        ? (isSel ? '#000000' : (isToday ? 'rgba(0,0,0,0.62)' : 'rgba(0,0,0,0.38)'))
        : (isSel ? '#ff7a18' : (isToday ? 'rgba(255,150,70,0.85)' : 'rgba(255,150,70,0.5)')));
      roundRectPath(ctx, cx - bw2 / 2, innerTop + chartH - bh, bw2, bh, 5);
      ctx.fill();
      ctx.fillStyle = tone(isSel ? inkText('#c85a0c') : inkSub('#b99274'));
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(d.words), cx, innerTop + chartH - bh - 9);
    }
    const p = String(d.day).split('-');
    const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
    ctx.fillStyle = tone(isSel ? inkText('#c85a0c') : inkSub('#b99274'));
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(WD[wd], cx, innerTop + chartH + 15);
  });
  // 柱状图命中区：整列可点（含留白），点击后切换到那天
  // 底部一行小字说明可点（放这里不会和最右侧高柱子的数字重叠）
  ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkSubSoft('#c9ab90'));
  ctx.font = Math.min(10.5, W * 0.028) + 'px sans-serif';
  ctx.fillText(td.isToday ? '点柱子可看那天的记录' : '点最右一根回到今天',
    cardX + cardW2 / 2, c2y + c2h - 6);
  ctx.textAlign = 'left';
  todayLayout.chart = {
    x0: cardX + 16, colW: colW, top: innerTop - 12, h: chartH + 30,
    days: recent.map((d) => d.day)
  };

  // 今日练习分布：六种玩法铺开成 2 列 × 3 行小卡，显示次数与正确率（未练也占位，方便对照）
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c3y, cardW2, c3h, 18);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#b99274'));
  ctx.font = Math.min(14, W * 0.037) + 'px sans-serif';
  ctx.fillText(td.isToday ? '今日练习分布' : '当天练习分布', cardX + 18, c3y + 20);
  ctx.textAlign = 'right';
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(12.5, W * 0.033) + 'px sans-serif';
  const otherDur = (td.byModeDur && td.byModeDur.other) || 0;
  ctx.fillText('单词 ' + td.practice + ' 次 · 字母 ' + td.letterGames + ' 局' +
    (otherDur > 0 ? ' · 其它 ' + fmtDurShort(otherDur) : ''), cardX + cardW2 - 18, c3y + 20);

  // 今日练习分布：九种单词玩法 + 字母点点 / 字母连珠，共 11 格（4 列 × 3 行，末排居中）；
  // 单词玩法显示次数与正确率，字母玩法显示局数与当日最高分；每格第三行是该模块当天用时
  //（格子太矮时退回两行，时长不显示，避免挤成一团）；未练也占位，方便对照
  const byMode = td.byMode || {};
  const durOf = td.byModeDur || {};
  const cells = progress.MODE_ORDER.filter((m) => m !== 'other').map((m) => {
    const info = byMode[m] || { p: 0, c: 0, acc: 0 };
    return {
      key: m, name: progress.MODES[m], used: (info.p > 0) || (durOf[m] > 0),
      val: info.p > 0 ? (info.p + '次 ' + info.acc + '%') : ((durOf[m] > 0) ? '未答' : '未练'),
      dur: fmtDurShort(durOf[m] || 0)
    };
  });
  const lg = td.letters || {};
  ['dot', 'ball'].forEach((kind) => {
    const x = lg[kind] || { n: 0, s: 0, b: 0 };
    cells.push({
      key: kind, name: progress.LETTER_GAMES[kind], used: (x.n > 0) || (durOf[kind] > 0),
      val: x.n > 0 ? (x.n + '局 ' + x.b + '分') : ((durOf[kind] > 0) ? '没玩完' : '未玩'),
      dur: fmtDurShort(durOf[kind] || 0)
    });
  });
  // 今日练习分布：九种单词玩法 + 字母点点 / 字母连珠，共 11 格。
  // 10 格用 3 列会剩一格落单，改成 4 列 × 3 行：8 个单词玩法正好两排，底排是两种字母玩法（居中）。
  // 格数 ≤9 时仍走原来的 3 列，老布局不回退。
  const cols = cells.length > 9 ? 4 : 3;
  const rowsM = Math.ceil(cells.length / cols);
  const gridPad = 14, gridGapX = 8, gridGapY = 8;
  const cellW = (cardW2 - gridPad * 2 - gridGapX * (cols - 1)) / cols;
  const availGridH = c3h - 34 - 12;
  const cellH = Math.min(58, Math.max(30, Math.floor((availGridH - gridGapY * (rowsM - 1)) / rowsM)));
  const showDur = cellH >= 42;      // 42 以下三行会挤，直接不显示时长行
  const gridTotalH = rowsM * cellH + gridGapY * (rowsM - 1);
  const gridTop = c3y + 34 + Math.max(0, Math.floor((availGridH - gridTotalH) / 2));
  // 末排不满时整排居中，避免右边空一大块
  const lastRowN = cells.length - (rowsM - 1) * cols;
  const lastRowDx = lastRowN < cols ? ((cols - lastRowN) * (cellW + gridGapX)) / 2 : 0;
  if (todayLayout) {
    todayLayout.grid = {
      cols: cols, rows: rowsM, count: cells.length, showDur: showDur,
      cellW: cellW, cellH: cellH, top: gridTop, gapX: gridGapX, gapY: gridGapY, pad: gridPad,
      lastRowDx: lastRowDx
    };
  }
  cells.forEach((cell, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = cardX + gridPad + col * (cellW + gridGapX) + (row === rowsM - 1 ? lastRowDx : 0);
    const y = gridTop + row * (cellH + gridGapY);
    // 黑白下「练过 / 没练」的两种浅橙底都落在 210 上下、跟卡片底分不开，
    // 改成「练过＝纸白＋淡墨框，没练＝更暗一档＋无框」；名字与数值按墨 / 次字分档
    ctx.fillStyle = tone(settings.ink()
      ? (cell.used ? '#ffffff' : 'rgba(0,0,0,0.06)')
      : (cell.used ? 'rgba(255,244,232,0.95)' : 'rgba(255,249,242,0.7)'));
    roundRectPath(ctx, x, y, cellW, cellH, 10);
    ctx.fill();
    if (cell.used) {
      ctx.lineWidth = inkLineWidth(1.2);
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      roundRectPath(ctx, x, y, cellW, cellH, 10);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    const nameY = showDur ? y + cellH * 0.28 : y + cellH * 0.36;
    ctx.fillStyle = tone(cell.used ? inkText('#5a2d00') : inkSubSoft('#b99274'));
    ctx.font = 'bold ' + Math.min(12.5, W * 0.033) + 'px sans-serif';
    ctx.fillText(cell.name, x + cellW / 2, nameY);
    ctx.fillStyle = tone(cell.used ? inkSub('#c85a0c') : inkSubSoft('#cdb6a0'));
    ctx.font = Math.min(11.5, W * 0.031) + 'px sans-serif';
    if (showDur) {
      ctx.fillText(cell.val, x + cellW / 2, y + cellH * 0.58);
      if (cell.dur) {
        ctx.fillStyle = tone(inkSubSoft('#b99274'));
        ctx.font = Math.min(11, W * 0.03) + 'px sans-serif';
        ctx.fillText(cell.dur, x + cellW / 2, y + cellH * 0.83);
      }
    } else {
      ctx.fillText(cell.val, x + cellW / 2, y + cellH * 0.68);
    }
  });

  // 累计卡：练习总量 / 累计认识词数 / 累计学习天数与时长 / 到期复习
  const st = progress.getStats();
  const rvNow = progress.getReviewSummary();
  const rate = st.practice > 0 ? Math.round(st.correct * 100 / st.practice) : 0;
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c4y, cardW2, c4h, 16);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkText('#8a5a2b'));
  ctx.font = '' + Math.min(14, W * 0.037) + 'px sans-serif';
  ctx.fillText('累计 ' + st.practice + ' 次 · 答对 ' + st.correct + ' 次 · 正确率 ' + rate + '%', W / 2, c4y + 16);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = '' + Math.min(12.5, W * 0.033) + 'px sans-serif';
  ctx.fillText('累计认识 ' + (st.known || 0) + ' 词 · 学习 ' + (st.activeDays || 0) + ' 天 · 时长 ' + fmtDuration(st.durationSec || 0), W / 2, c4y + 35);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.fillText(rvNow.due > 0 ? ('今日 ' + rvNow.due + ' 个错词到期复习') : (st.wrongKinds > 0 ? '错词还没到复习日' : '暂时没有错词'), W / 2, c4y + 54);

  // 底部三颗等宽按钮：错词本（主）/ 认读闪卡 / 分享周报。
  // 错词本与闪卡都是全局池、不吃 chapterId，所以入口挂在学习记录页而不是单元模式页。
  const btnGap = 8;
  const btnW3 = (cardW2 - btnGap * 2) / 3;
  todayReviewBtn = { x: cardX, y: reviewY, w: btnW3, h: reviewH };
  todayFlashBtn = { x: cardX + btnW3 + btnGap, y: reviewY, w: btnW3, h: reviewH };
  todayShareBtn = { x: cardX + (btnW3 + btnGap) * 2, y: reviewY, w: btnW3, h: reviewH };
  // 有错词就去错词本（复习按钮在那里按到期筛选）；一件错词都没有才引导去练习
  drawButton(todayReviewBtn, st.wrongKinds > 0 ? '错词本' : '去选一选');
  // 认读闪卡：本册没有需要整词记的词时置灰不可点
  const flashN = flashPoolCount();
  const fsz = Math.floor(Math.min(18, btnW3 * 0.17));
  ctx.fillStyle = tone(flashN ? surface(0.95) : surface(0.5));
  roundRectPath(ctx, todayFlashBtn.x, todayFlashBtn.y, todayFlashBtn.w, todayFlashBtn.h, 20);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(flashN ? inkKey('#ff7a18') : 'rgba(160,106,51,0.22)');
  roundRectPath(ctx, todayFlashBtn.x, todayFlashBtn.y, todayFlashBtn.w, todayFlashBtn.h, 20);
  ctx.stroke();
  ctx.fillStyle = tone(inkText(flashN ? '#ff7a18' : '#a8927c'));
  ctx.font = '' + fsz + 'px sans-serif';
  ctx.fillText('认读闪卡', todayFlashBtn.x + todayFlashBtn.w / 2, reviewY + reviewH / 2);
  // 分享按钮用白底橙字，与主按钮区分
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, todayShareBtn.x, todayShareBtn.y, todayShareBtn.w, todayShareBtn.h, 20);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, todayShareBtn.x, todayShareBtn.y, todayShareBtn.w, todayShareBtn.h, 20);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '' + fsz + 'px sans-serif';
  ctx.fillText('分享周报', todayShareBtn.x + todayShareBtn.w / 2, reviewY + reviewH / 2);
}

// ============ 错词本 / 学习统计（progress）============
function enterProgress(from) {
  progressFrom = from || 'spellMode';
  progressScrollY = 0;
  progressClearArmed = false;
  state = 'progress';
}

// 从错词本 / 首页今日条进入复习：只复习「今天到期」的错词（间隔重复），复用拼写流程。
// 没有到期词时不进入（用 toast 告知），避免把还没到复习日的词提前反复练。
// from: 'nav'=首页（练完回首页）/'progress'=错词本及其它（练完回错词本）
const REVIEW_MAX = 20;   // 一局最多 20 个：到期多时不至于一次练十几分钟，剩下的明天还在
function startReviewWrong(from) {
  const due = progress.getDueWords();
  if (!due.length) {
    showToast('今天没有到期的错词');
    return;
  }
  reviewFrom = (from === 'nav') ? 'nav' : 'progress';
  const wrong = due.slice(0, REVIEW_MAX);
  if (due.length > REVIEW_MAX) showToast('到期 ' + due.length + ' 个，先练这 ' + REVIEW_MAX + ' 个');
  spellList = shuffled(wrong.map((w) => ({ en: w.en, cn: w.cn })));
  spellChapterName = '错词复习';
  spellFromReview = true;
  spellSightMode = false;
  spellIndex = 0;
  spellFirstTry = 0;
  loadSpellWord(0);
  state = 'spell';
  if (spellMode === 'listen') {
    scheduleSpellSpeak(350);
  }
}

function drawProgress() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  progressBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(progressBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('错词本', W / 2, TITLE_Y);

  const st = progress.getStats();
  const rate = st.practice > 0 ? Math.round(st.correct * 100 / st.practice) : 0;
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = Math.min(15, W * 0.04) + 'px sans-serif';
  ctx.fillText('练习 ' + st.practice + ' 次 · 答对 ' + st.correct + ' 次 · 正确率 ' + rate + '%', W / 2, SUB_Y);

  const wrong = progress.getWrongWords();
  const review = progress.getReviewSummary();
  ctx.font = Math.min(13, W * 0.034) + 'px sans-serif';
  let metaLine = '共 ' + review.total + ' 个错词 · 今日到期 ' + review.due + ' 个';
  const mpWrongN = progress.getMpWrongWords().length;
  if (mpWrongN) metaLine += ' · 辨音错词 ' + mpWrongN + ' 个';
  ctx.fillText(metaLine, W / 2, META_Y);

  // 两个操作按钮：复习今日到期 / 清除
  const bw = Math.min(150, (W - 60) / 2);
  const by = 126 + SAFE_TOP;
  progressReviewBtn = { x: W / 2 - bw - 6, y: by, w: bw, h: 44 };
  progressClearBtn = { x: W / 2 + 6, y: by, w: bw, h: 44 };
  drawButton(progressReviewBtn, review.due ? ('复习 ' + review.due + ' 个') : '暂无到期');
  ctx.fillStyle = tone(progressClearArmed ? (settings.ink() ? '#cccccc' : '#fff3e0') : surface(0.95));
  roundRectPath(ctx, progressClearBtn.x, progressClearBtn.y, progressClearBtn.w, progressClearBtn.h, 20);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(progressClearArmed ? '#c0392b' : 'rgba(120,80,40,0.35)');
  roundRectPath(ctx, progressClearBtn.x, progressClearBtn.y, progressClearBtn.w, progressClearBtn.h, 20);
  ctx.stroke();
  ctx.fillStyle = tone(inkSub(progressClearArmed ? '#c0392b' : '#8a5a2b'));
  ctx.font = '17px sans-serif';
  ctx.fillText(progressClearArmed ? '再点一次确认' : '清除记录',
    progressClearBtn.x + progressClearBtn.w / 2, progressClearBtn.y + progressClearBtn.h / 2);

  // 错词列表（可上下滑动）
  progressListTop = by + 58;
  progressListBottom = CONTENT_BOTTOM - 16;
  const listH = Math.max(0, progressListBottom - progressListTop);
  const rowH = 52;
  const contentH = wrong.length * rowH;
  const maxScroll = Math.max(0, contentH - listH);
  if (progressScrollY < 0) progressScrollY = 0;
  if (progressScrollY > maxScroll) progressScrollY = maxScroll;

  if (!wrong.length) {
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.min(15, W * 0.04) + 'px sans-serif';
    ctx.fillText('还没有错词，继续练习吧！', W / 2, progressListTop + 40);
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, progressListTop, W, listH);
  ctx.clip();
  const todayKeyNow = progress.dayKey();
  wrong.forEach((w, i) => {
    const x = 20, y = progressListTop + i * rowH - progressScrollY;
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, x, y + 4, W - 40, rowH - 8, 12);
    ctx.fill();
    // 到期词左侧橙色小圆点，未到期灰色：让家长一眼看出今天该复习哪些
    const isDue = !w.due || w.due <= todayKeyNow;
    ctx.fillStyle = tone(isDue ? '#ff7a18' : 'rgba(160,130,100,0.35)');
    ctx.beginPath();
    ctx.arc(x + 12, y + rowH / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = '20px ' + (SPELL_FONT || 'sans-serif');
    ctx.fillText(w.en, x + 24, y + rowH / 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = Math.min(16, W * 0.042) + 'px sans-serif';
    const cn = String(w.cn).slice(0, 8);
    ctx.fillText(cn + ' ×' + w.n, W - 36, y + rowH / 2);
    ctx.textAlign = 'center';
  });
  ctx.restore();
}

// ============ 家长设置（settings）============
// 音量 / 语速 / 拼读节奏 / 护眼配色 / 恢复默认。所有档位来自 utils/settings，点对行即循环切档。
function enterSettings(from) {
  settingsFrom = from || 'nav';
  state = 'settings';
}

function drawSettings() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  settingsBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(settingsBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('家长设置', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText('点选项直接生效', W / 2, SUB_Y);

  const g = settings.get();
  const blocks = [
    { key: 'volumeIdx', name: '音量', hint: '读字母与单词的声音大小', labels: settings.LABELS.volume, cur: g.volumeIdx },
    { key: 'rateIdx', name: '语速', hint: '发音快慢', labels: settings.LABELS.rate, cur: g.rateIdx },
    { key: 'gapIdx', name: '拼读节奏', hint: '逐字母拼读时字母间的停顿', labels: settings.LABELS.gap, cur: g.gapIdx },
    { key: 'theme', name: '护眼模式', hint: '护眼柔绿，黑白如纸', labels: settings.THEME_LABELS, cur: g.theme }
  ];

  const cardX = 16;
  const cardW = W - 32;
  const cardH = 112;
  const cardGap = 14;
  const optH = 40;
  const top = Math.max(TITLE_Y + 52, 96 + SAFE_TOP);
  settingsRowsBtns = [];
  settingsOptsBtns = [];
  blocks.forEach((b, i) => {
    const y = top + i * (cardH + cardGap);
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, cardX, y, cardW, cardH, CARD_R_SM);
    ctx.fill();
    ctx.lineWidth = CARD_BD_SM;
    ctx.strokeStyle = tone('rgba(255,122,24,0.18)');
    roundRectPath(ctx, cardX, y, cardW, cardH, CARD_R_SM);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = CARD_TITLE_SM + 'px sans-serif';
    ctx.fillText(b.name, cardX + 16, y + 26);
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText(b.hint, cardX + 16, y + 48);

    // 选项全部铺开：选中橙色实心，未选浅底描边
    const labels = b.labels;
    const padX = 14, gapX = 8;
    const innerW = cardW - padX * 2;
    const optW = (innerW - gapX * (labels.length - 1)) / labels.length;
    const optY = y + cardH - 12 - optH;
    labels.forEach((lb, j) => {
      const rect = { x: cardX + padX + j * (optW + gapX), y: optY, w: optW, h: optH };
      const on = j === b.cur;
      ctx.fillStyle = tone(on ? inkCard('#ff7a18') : 'rgba(255,243,230,0.96)');
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.fill();
      if (!on) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.stroke();
      } else if (settings.ink()) {
        // 黑白模式：选中档是纸白块，必须补一圈墨线才不跟卡片底糊在一起
        ctx.lineWidth = inkLineWidth(1.5);
        ctx.strokeStyle = tone(inkText('rgba(255,255,255,0.6)'));
        roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.stroke();
      }
      ctx.fillStyle = tone(on ? inkText('#ffffff') : inkSub('#8a5a2b'));
      ctx.font = TYPE_T2 + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lb, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
      settingsOptsBtns.push({ field: b.key, idx: j, rect: rect });
    });
    settingsRowsBtns.push({ key: b.key, rect: { x: cardX, y: y, w: cardW, h: cardH } });
  });

  // 词库版本 + 离线音频：并排两个半宽胶囊。
  // 单列塞两个整行会把「恢复默认」顶出安全区，并排后高度只相当于原来一行。
  // 顺序上词库在前——换词库决定了"要下哪几册音频"。
  const tbY = top + blocks.length * cardH + (blocks.length - 1) * cardGap + 12;
  const halfW = (cardW - 10) / 2;
  const entryH = 52;
  const entryRects = [
    { x: cardX, y: tbY, w: halfW, h: entryH },
    { x: cardX + halfW + 10, y: tbY, w: halfW, h: entryH }
  ];
  ctx.fillStyle = tone(surface(0.95));
  entryRects.forEach((r) => {
    roundRectPath(ctx, r.x, r.y, r.w, r.h, CARD_R_LG);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
    roundRectPath(ctx, r.x, r.y, r.w, r.h, CARD_R_LG);
    ctx.stroke();
  });

  settingsTbBtn = entryRects[0];
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.min(CARD_TITLE_SM, 16) + 'px sans-serif';
  ctx.fillText('词库来源', entryRects[0].x + 14, tbY + 19);
  ctx.fillStyle = tone(inkText('#c85a0c'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(textbook.info().name + '  ›', entryRects[0].x + 14, tbY + 38);

  // 离线音频入口：音频按册走分包，微信自动缓存，这里给家长一个「提前下载」的地方
  settingsAudioBtn = entryRects[1];
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.min(CARD_TITLE_SM, 16) + 'px sans-serif';
  ctx.fillText('离线音频', entryRects[1].x + 14, tbY + 19);
  const nPacked = packedList().length;
  ctx.fillStyle = tone((IS_WEB || nPacked > 0) ? inkText('#c85a0c') : inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(IS_WEB ? ('随页面加载 ' + packGrades().length + ' 册')
    : (nPacked > 0 ? ('已缓存 ' + nPacked + ' / ' + packGrades().length + ' 册') : '未缓存 · 建议下载'),
    entryRects[1].x + 14, tbY + 38);

  // 底部一行并排：左「学习报告」（家长看累计时长的入口），右「恢复默认」。
  // 上下叠两行会把「恢复默认」顶出安全区，所以学习报告复用这一行的一半宽度。
  const resetY = tbY + entryH + 10;
  const footH = 52;
  const footW = (cardW - 10) / 2;
  settingsReportBtn = { x: cardX, y: resetY, w: footW, h: footH };
  settingsResetBtn = { x: cardX + footW + 10, y: resetY, w: footW, h: footH };

  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, settingsReportBtn.x, settingsReportBtn.y, settingsReportBtn.w, settingsReportBtn.h, CARD_R_LG);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, settingsReportBtn.x, settingsReportBtn.y, settingsReportBtn.w, settingsReportBtn.h, CARD_R_LG);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.min(CARD_TITLE_SM, 16) + 'px sans-serif';
  ctx.fillText('学习报告', settingsReportBtn.x + 14, resetY + 19);
  const repSec = progress.getStats().durationSec;
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(repSec > 0 ? ('累计 ' + fmtDurShort(repSec)) : '还没有记录', settingsReportBtn.x + 14, resetY + 38);
  // 里程碑没被看过：右上角一枚墨点，不弹窗、不打扰，点开即消
  if (reportPending() > 0) {
    ctx.beginPath();
    ctx.arc(settingsReportBtn.x + settingsReportBtn.w - 16, resetY + 16, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    ctx.fill();
  }

  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, settingsResetBtn.x, settingsResetBtn.y, settingsResetBtn.w, settingsResetBtn.h, CARD_R_LG);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone('rgba(120,80,40,0.35)');
  roundRectPath(ctx, settingsResetBtn.x, settingsResetBtn.y, settingsResetBtn.w, settingsResetBtn.h, CARD_R_LG);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#8a5a2b'));
  ctx.font = CARD_TITLE_SM + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('恢复默认', settingsResetBtn.x + settingsResetBtn.w / 2, settingsResetBtn.y + settingsResetBtn.h / 2);
}

// ============ 离线音频（audioPack）============
// 单词发音按册打在分包里（subpackages/g3…g6），首次 loadSubpackage 成功后由微信缓存到本机。
// 这个页只做两件事：把「哪几册已经在手机上了」显示出来，让家长能一次性把剩下的下好。
// 登记落在 utils/audio 的 letterdrop_audio_pack，所以自动/手动下载共用同一份状态，不会重复下。
function enterAudioPack() {
  audioPackQueue = [];
  audioPackDl = null;
  state = 'audioPack';
}

function audioPackName(g) {
  const it = GRADES.find((x) => x.id === g);
  return it ? it.title : g;
}

function audioPackNext() {
  if (audioPackDl) return;
  const g = audioPackQueue.shift();
  if (g) startPackDownload(g);
}

function startPackDownload(grade) {
  if (IS_WEB) {                            // 网页版没有分包，发音随页面一起加载
    showToast('网页版发音已随页面加载，无需下载');
    return;
  }
  if (audioPackDl) {                       // 串行：正在下的先下完，避免并发抢带宽
    if (audioPackQueue.indexOf(grade) < 0 && audioPackDl.grade !== grade) audioPackQueue.push(grade);
    return;
  }
  audioPackDl = { grade: grade, pct: 0 };
  markDirty();
  loadGradeAudio(grade, (pct) => {
    if (audioPackDl && audioPackDl.grade === grade) {
      audioPackDl.pct = pct || 0;
      markDirty();
    }
  }, () => {
    audioPackDl = null;
    markDirty();
    audioPackNext();
  }, () => {
    const g = grade;
    audioPackDl = null;
    audioPackQueue = [];                   // 失败就停下，别让后面的排队白等
    markDirty();
    showToast('「' + audioPackName(g) + '」下载失败，检查网络后重试');
  });
}

function startPackAll() {
  const todo = packGrades().filter((g) => !isPacked(g));
  if (!todo.length) {
    showToast(packGrades().length + ' 册都已缓存');
    return;
  }
  audioPackQueue = todo.slice();
  audioPackNext();
}

function drawAudioPack() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  audioPackBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(audioPackBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('离线音频', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(IS_WEB ? '发音已随页面加载，打开即用' : '提前下载，没网也能读', W / 2, SUB_Y);

  const cardX = 16;
  const cardW = W - 32;
  const sumY = Math.max(TITLE_Y + 52, 96 + SAFE_TOP);
  const sumH = 56;

  // 汇总：已缓存几册 / 占多少
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, sumY, cardW, sumH, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = CARD_BD_SM;
  ctx.strokeStyle = tone('rgba(255,122,24,0.18)');
  roundRectPath(ctx, cardX, sumY, cardW, sumH, CARD_R_SM);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.min(17, W * 0.045) + 'px sans-serif';
  const packedN = IS_WEB ? packGrades().length : packedList().length;
  ctx.fillText('已缓存 ' + packedN + ' / ' + packGrades().length + ' 册', cardX + 16, sumY + sumH / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(IS_WEB ? '随页面加载，无需下载'
    : ('约 ' + packedMb().toFixed(1) + ' MB / 共 ' + totalMb().toFixed(1) + ' MB'),
    cardX + cardW - 16, sumY + sumH / 2);

  // 六册逐行
  const rowY0 = sumY + sumH + 12;
  const rowH = 54;
  const rowGap = 8;
  const btnW = 88;
  const btnH = 32;
  audioPackRows = [];
  packGrades().forEach((g, i) => {
    const y = rowY0 + i * (rowH + rowGap);
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, cardX, y, cardW, rowH, CARD_R_SM);
    ctx.fill();
    ctx.lineWidth = CARD_BD_SM;
    ctx.strokeStyle = tone('rgba(255,122,24,0.18)');
    roundRectPath(ctx, cardX, y, cardW, rowH, CARD_R_SM);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = Math.min(17, W * 0.045) + 'px sans-serif';
    // 名字宽度必须用「画名字时的字号」量，否则后面 11.5px 量出来偏短，MB 会压到册名上
    const nameW = measureTextCached(audioPackName(g));
    ctx.fillText(audioPackName(g), cardX + 16, y + rowH / 2);
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.min(11.5, W * 0.031) + 'px sans-serif';
    ctx.fillText(IS_WEB ? '已随页面加载' : ('约 ' + (PACK_MB[g] || 0).toFixed(1) + ' MB'), cardX + 16 + nameW + 10, y + rowH / 2 + 1);

    const btn = { x: cardX + cardW - 12 - btnW, y: y + (rowH - btnH) / 2, w: btnW, h: btnH };
    const downloading = !!(audioPackDl && audioPackDl.grade === g);
    const done = isPacked(g) || IS_WEB;   // 网页版的发音随页面一起下发，永远算已就绪
    if (downloading) {
      // 下载中：浅底 + 百分比，不可再点
      ctx.fillStyle = tone('rgba(255,243,230,0.96)');
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.stroke();
    ctx.fillStyle = tone(inkText('#c85a0c'));
      ctx.font = TYPE_T3 + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(audioPackDl.pct) + '%', btn.x + btn.w / 2, btn.y + btn.h / 2);
    } else if (done) {
      // 已缓存：浅底橙字，点一下重新校验一次（换包后缓存丢了能自己发现）
    ctx.fillStyle = tone(surface(0.95));
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.stroke();
    ctx.fillStyle = tone(inkSubSoft('#c85a0c'));
      ctx.font = TYPE_T3 + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('已缓存', btn.x + btn.w / 2, btn.y + btn.h / 2);
    } else {
      // 未缓存：关键操作 → 橙实心（黑白模式反白）
      ctx.fillStyle = tone(inkKey('#ff7a18'));
      roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.fill();
      ctx.fillStyle = tone(inkKeyText('#ffffff'));
      ctx.font = TYPE_T3 + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('下载', btn.x + btn.w / 2, btn.y + btn.h / 2);
    }
    audioPackRows.push({ grade: g, rect: { x: cardX, y: y, w: cardW, h: rowH }, btn: btn });
  });

  // 全部下载
  const allY = rowY0 + packGrades().length * (rowH + rowGap) + 4;
  audioPackAllBtn = { x: cardX, y: allY, w: cardW, h: 48 };
  const allDone = IS_WEB || packedList().length >= packGrades().length;
  ctx.fillStyle = tone(allDone ? surface(0.9) : inkKey('#ff7a18'));
  roundRectPath(ctx, audioPackAllBtn.x, audioPackAllBtn.y, audioPackAllBtn.w, audioPackAllBtn.h, CARD_R_LG);
  ctx.fill();
  if (allDone) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tone('rgba(120,80,40,0.35)');
    roundRectPath(ctx, audioPackAllBtn.x, audioPackAllBtn.y, audioPackAllBtn.w, audioPackAllBtn.h, CARD_R_LG);
    ctx.stroke();
  }
  ctx.fillStyle = tone(allDone ? inkSub('#a06a33') : inkKeyText('#ffffff'));
  ctx.font = CARD_TITLE_SM + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(audioPackDl ? ('下载中 ' + Math.round(audioPackDl.pct) + '%') : (allDone ? '全部已缓存' : '全部下载'),
    audioPackAllBtn.x + audioPackAllBtn.w / 2, audioPackAllBtn.y + audioPackAllBtn.h / 2);

  // 说明：为什么是分包、什么时候要重下
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(11.5, W * 0.031) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(IS_WEB ? '网页版的发音随页面一起下载，打开就能听，不用再等进度条' : (packGrades().length + ' 册共约 ' + totalMb().toFixed(1) + ' MB，建议在 Wi-Fi 下下载'), W / 2, allY + 48 + 20);
  ctx.fillText(IS_WEB ? '其余册的发音在微信小游戏「' + WX_GAME_NAME + '」里' : '微信清理缓存或版本更新后，可能需要重新下载', W / 2, allY + 48 + 40);
}


// 单词拼写配置页（spellConfig）：练习方式（听音拼单词 / 中文转单词）+ 干扰强度（无 / 一倍 / 两倍）
// 合并在二级页，取代原先「进入前单独选难度」的第三层页面。
function enterSpellConfig() {
  state = 'spellConfig';
}

// 字母点点二级页（dotConfig）：选择单局总用时 30 / 60 / 90 / 120 秒后进入游戏
function enterDotConfig() {
  dotConfigPickMs = 0;            // 进页面时四档都不高亮，避免「看着像已经选好、不知道要点」
  state = 'dotConfig';
}

// 字母点点二级页：2×2 时间选项 + 开始按钮（沿用配置页单选卡片与开始按钮的同族视觉）
function drawDotConfig() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 左上角返回按钮：回到找字母主页
  dotConfigBack = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(dotConfigBack);

  // 标题
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('字母点点', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText('选择单局用时，限时内清空整屏字母', W / 2, SUB_Y);

  const cardW = Math.min(360, W - 80);
  dotConfigOpts = [];

  // 2×2 时间选项（30 / 60 / 90 / 120 秒），选中态橙色实心
  const times = [
    { ms: 30000, title: '30 秒', sub: '高难度' },
    { ms: 60000, title: '60 秒', sub: '中等' },
    { ms: 90000, title: '90 秒', sub: '轻松' },
    { ms: 120000, title: '120 秒', sub: '休闲' },
  ];
  const gGap = 16, mW = (cardW - gGap) / 2, mH = 84;
  // 统一字号：以较窄的时间为基准计算，保证四张卡字号一致
  let titleFs = Math.min(CARD_TITLE_SM, mH * 0.42);
  ctx.font = '' + titleFs + 'px sans-serif';
  const maxModeW = mW - 28;
  const widestMode = measureTextCached('120 秒');
  if (widestMode > maxModeW) titleFs = Math.floor(titleFs * maxModeW / widestMode);
  const gx = W / 2 - cardW / 2, gy = Math.max(SUB_Y + 60, (H - (2 * mH + gGap)) / 2);
  times.forEach((t, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const rect = { x: gx + col * (mW + gGap), y: gy + row * (mH + gGap), w: mW, h: mH };
    dotConfigOpts.push({ rect, ms: t.ms });
    drawSelectCard(rect, t.title, t.sub, dotConfigPickMs === t.ms, titleFs);
  });

  // 不再有「开始」按钮：点哪个时长就直接开局
}

// 单选卡片：选中态橙色实心 + 右侧对勾；未选中态白底橙边
function drawSelectCard(rect, title, sub, active, titleFs) {
  ctx.fillStyle = tone(active ? inkCard('#ff7a18') : surface(0.98));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  ctx.lineWidth = inkLineWidth(CARD_BD_SM);
  ctx.strokeStyle = tone(active ? inkText('rgba(255,255,255,0.6)') : 'rgba(255,122,24,0.45)');
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(active ? inkText('#ffffff') : '#5a2d00');
  // 标题字号：未传入时按卡片高估算；传入则统一用页面级 titleFs，保证上下两排字号一致
  let fs = (titleFs !== undefined) ? titleFs : Math.min(CARD_TITLE_SM, rect.h * 0.5);
  ctx.font = '' + fs + 'px sans-serif';
  const maxTitleW = rect.w - 28;
  const tw = measureTextCached(title);
  if (tw > maxTitleW) {
    fs = Math.floor(fs * maxTitleW / tw);
    ctx.font = '' + fs + 'px sans-serif';
  }
  if (sub) {
    const titleY = rect.y + rect.h / 2 - rect.h * 0.13;
    ctx.fillText(title, rect.x + rect.w / 2, titleY);
    ctx.fillStyle = tone(active ? 'rgba(255,255,255,0.92)' : '#a06a33');
    const subFs = TYPE_T3;
    ctx.font = subFs + 'px sans-serif';
    ctx.fillText(sub, rect.x + rect.w / 2, rect.y + rect.h / 2 + rect.h * 0.2);
  } else {
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + rect.h / 2);
  }
}

function drawSpellConfig() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 左上角返回按钮：回到模式选择页
  spellConfigBack = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(spellConfigBack);

  // 标题
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText(sightFlow ? '拼一拼 · 整读' : '拼一拼', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText(sightFlow ? '不是一个个字母，而是一段一段拼' : '先听音拼，卡住再点「看中文」', W / 2, SUB_Y);

  const cardW = Math.min(360, W - 80);
  spellConfigOpts = [];

  // 干扰强度：三张上下卡片（无干扰 / 一倍字母干扰 / 两倍字母干扰）
  const titleFs = Math.min(CARD_TITLE_SM, 64 * 0.46);
  ctx.textAlign = 'left';
  ctx.fillStyle = tone('#8a5a2b');
  ctx.font = '' + TYPE_T3 + 'px sans-serif';
  ctx.fillText('干扰强度', 14 + (W - cardW) / 2, META_Y);
  ctx.textAlign = 'center';
  const dY = Math.max(H * 0.245, META_Y + 30), dH = 64, dGap = 12;
  // 普通拼写混的是「字母」，整体认读混的是「认读块」，文案跟着模式走
  const diffs = sightFlow
    ? [
      { level: 0, title: '无干扰', sub: '只放这个词的认读体' },
      { level: 1, title: '一倍干扰块', sub: '额外混入 1×块数 的假块' },
      { level: 2, title: '两倍干扰块', sub: '额外混入 2×块数 的假块' },
    ]
    : [
      { level: 0, title: '无干扰', sub: '只用单词本身字母' },
      { level: 1, title: '一倍字母干扰', sub: '额外混入 1×词长 的字母' },
      { level: 2, title: '两倍字母干扰', sub: '额外混入 2×词长 的字母' },
    ];
  const curLevel = sightFlow ? sightDistractLevel : spellDistractLevel;
  diffs.forEach((o, i) => {
    const rect = { x: W / 2 - cardW / 2, y: dY + i * (dH + dGap), w: cardW, h: dH };
    spellConfigOpts.push({ rect, kind: 'level', value: o.level });
    drawSelectCard(rect, o.title, o.sub, curLevel === o.level, titleFs);
  });

  // 开始按钮：与上方选项同族（圆角 16、实心橙、白字居中），作为进入动作的确认
  const btnH = 58;
  spellConfigStart = { x: W / 2 - cardW / 2, y: dY + 3 * (dH + dGap) + 18, w: cardW, h: btnH };
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, spellConfigStart.x, spellConfigStart.y, spellConfigStart.w, spellConfigStart.h, 16);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '30px sans-serif';
  ctx.fillText('开始', spellConfigStart.x + spellConfigStart.w / 2, spellConfigStart.y + spellConfigStart.h / 2);
}

// 单词表查阅页：列出该单元（或全部章节）下的所有单词，提供中英文与发音喇叭
function drawWordList() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 返回按钮（回到模式选择页）
  wordListBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(wordListBackBtn);

  // 标题（英文单元名比中文长，按宽度收字号，别顶出屏幕）
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  const wlTitle = wordListName + ' · 全部单词';
  let wlPx = TYPE_T1;
  ctx.font = '' + wlPx + 'px sans-serif';
  while (wlPx > 15 && measureTextCached(wlTitle) > W - 40) {
    wlPx -= 1;
    ctx.font = '' + wlPx + 'px sans-serif';
  }
  ctx.fillText(wlTitle, W / 2, TITLE_Y);

  // 列表区域（与 onTouchMove 滚动参数保持一致）
  const listTop = Math.max(Math.round(H * 0.155), TITLE_Y + 36);
  const listBottom = LIST_BOTTOM;
  const listH = listBottom - listTop;
  const rowH = 84, gap = 8;      // 三排：单词 / 中文 / 例句（例句占整行，喇叭上靠）
  const contentH = wordListItems.length * (rowH + gap);
  const maxScroll = Math.max(0, contentH - listH);
  if (wordListScrollY > maxScroll) wordListScrollY = maxScroll;

  wordListSpeakers = [];
  wordListReadBtns = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, listTop, W, listH);
  ctx.clip();

  wordListItems.forEach((it, i) => {
    const y = listTop + i * (rowH + gap) - wordListScrollY;
    if (y + rowH < listTop || y > listBottom) return; // 不可见行跳过
    const rx = 16, rw = W - 32;
    // 行背景卡片
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, rx, y, rw, rowH, 14);
    ctx.fill();
    // 英文（粗体）——右侧留出两个喇叭的宽度，避免长单词压到喇叭
    const btnSize = 34, btnGap = 12;
    const textRight = W - 32 - (btnSize * 2 + btnGap + 8);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tone(inkText('#2e7d32'));
    const units = flatUnits(it.en);
    const maxTextW = textRight - (rx + 16);
    let enFont = Math.min(24, W * 0.062);
    ctx.font = '' + enFont + 'px sans-serif';
    while (enFont > 14 && chunkedWidth(units, Math.max(2, enFont * 0.22)) > maxTextW) {
      enFont -= 1;
      ctx.font = '' + enFont + 'px sans-serif';
    }
    const enKey = it.en.toLowerCase();
    // 逐字符绘制（本来就为「读字母」高亮这么做），顺带按音图块留白 + 淡点分隔
    let chunkGap = Math.max(2, enFont * 0.22);
    // 兜底：极窄屏 + 超长词时，宁可不留块间距，也不能压到右侧喇叭
    if (chunkedWidth(units, chunkGap) > maxTextW) chunkGap = 0;
    let cx2 = rx + 16;
    let letterPos = 0;   // 拼读只念字母（跳过连字符），所以用「第几个字母」而不是字符下标对齐
    for (let k = 0; k < units.length; k++) {
      const ch = units[k].ch;
      const isLetter = /[a-z]/i.test(ch);
      if (units[k].chunkStart && k > 0) {
        cx2 += chunkGap;
        ctx.fillStyle = tone('rgba(46,125,50,0.22)');
        ctx.beginPath();
        ctx.arc(cx2 - chunkGap / 2, y + 19 + enFont * 0.30, Math.max(1.2, enFont * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
      const cw = measureTextCached(ch);
      if (listReadKey === enKey && listReadIdx >= 0 && isLetter && letterPos === listReadIdx) {
      ctx.fillStyle = tone(settings.ink() ? 'rgba(0,0,0,0.20)' : 'rgba(30,136,229,0.16)');
        roundRectPath(ctx, cx2 - 1, y + 19 - enFont * 0.62, cw + 2, enFont * 1.24, 4);
        ctx.fill();
        ctx.fillStyle = tone(inkText('#1565c0'));
      } else {
        // 例外块（school 的 ch 读 /k/）换琥珀色：孩子一眼看到「这一块特殊」
        ctx.fillStyle = tone(inkText(units[k].exc ? '#c85a0c' : '#2e7d32'));
      }
      if (isLetter) letterPos += 1;
      ctx.fillText(ch, cx2, y + 19);
      cx2 += cw;
    }
    // 中文释义（小一号）
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '18px sans-serif';
    ctx.fillText(it.cn, rx + 16, y + 47, textRight - (rx + 16));

    // 第三行：例句。喇叭已经上靠到第一行的高度，这一行可以用满整行宽度。
    // 15px + 数据限长 40 字符 = 最宽约 300px，311px 的列宽里稳定放得下，
    // 不会再因为系统字体略宽就顶出卡片；while 只是兜底，正常不触发。
    const sent = sentenceOf(it.bookId, it.en);
    if (sent) {
      const sentLeft = rx + 16;
      const sentW = rw - 32;
      let sFont = Math.min(15, W * 0.041);
      ctx.font = Math.floor(sFont) + 'px sans-serif';
      while (sFont > 12 && measureTextCached(sent) > sentW) {
        sFont -= 1;
        ctx.font = Math.floor(sFont) + 'px sans-serif';
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = tone(inkSub('#6b4a2a'));
      ctx.fillText(sent, sentLeft, y + 69);
      ctx.textAlign = 'left';
    }
    // 右侧两个同款圆喇叭并排：听发音（声波）+ 读字母（abc）——上靠到单词/中文那一带
    const btnY = y + 6;
    const readRect = { x: W - 32 - btnSize, y: btnY, w: btnSize, h: btnSize };
    const speakRect = { x: readRect.x - btnGap - btnSize, y: btnY, w: btnSize, h: btnSize };
    drawSpeaker(speakRect);
    drawSpeakerAbc(readRect);
    wordListSpeakers.push({ rect: speakRect, word: it.en.toLowerCase() });
    wordListReadBtns.push({ rect: readRect, word: it.en.toLowerCase() });
  });

  ctx.restore();

  // 滚动到底提示
  if (maxScroll > 0) {
    ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkSubSoft('rgba(138,90,43,0.6)'));
    ctx.font = '14px sans-serif';
    ctx.fillText('上滑查看更多', W / 2, CONTENT_BOTTOM - 8);
  }
}

// ============ 查词典（dict）============
// 一页到底：返回 + 标题 + 搜索框 + 全量词条平铺列表。
// 每行左侧「英文 / 中文」，右侧「三上 · Unit 1」这样的出处标签；列表上下拖动滚动。
const LEX_CHIP_H = 32;           // 章节筛选 chip 的高度（和首页册次条一致）

// 章节筛选条：第 1 格「全部章节」占两格宽，后面 6 格是六册。
// 一律均分、不横滑——最多 7 格，320 屏也放得下（每格约 32px）。
function drawLexChips(y) {
  const books = openGrades(GRADES);         // 网页版只有三上，筛选项也就一格
  const x0 = 16, avail = W - 32, gap = 5;
  const slots = 2 + books.length;           // 「全部章节」固定占 2 格，其余每册 1 格
  const cw = (avail - (slots - 1) * gap) / slots;
  const firstW = cw * 2 + gap;
  const labels = [{ id: '', text: '全部章节', w: firstW }];
  books.forEach((g) => labels.push({ id: g.id, text: shortGrade(g.title), w: cw }));

  lexBookChips = [];
  let x = x0;
  const r = 10;
  labels.forEach((it) => {
    const on = (lexBookId || '') === it.id;
    ctx.fillStyle = tone(on ? inkCard('#ff7a18') : surface(0.82));
    roundRectPath(ctx, x, y, it.w, LEX_CHIP_H, r);
    ctx.fill();
    ctx.lineWidth = inkLineWidth(1.6);
    ctx.strokeStyle = tone(on ? inkText('#ff7a18') : 'rgba(255,122,24,0.45)');
    roundRectPath(ctx, x, y, it.w, LEX_CHIP_H, r);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = Math.floor(Math.min(13, it.w / (it.text.length * 0.72), 15));
    ctx.font = Math.max(9, fs) + 'px sans-serif';
  ctx.fillStyle = tone(on ? inkText('#ffffff') : inkSub('#a06a33'));
    ctx.fillText(it.text, x + it.w / 2, y + LEX_CHIP_H / 2);

    lexBookChips.push({ id: it.id, rect: { x: x, y: y, w: it.w, h: LEX_CHIP_H } });
    x += it.w + gap;
  });
}

// 右对齐的单行文字：放得下就正常右对齐；放不下就剪进标签框里跑马灯（循环）。
// 返回是否发生了滚动（调用方据此让主循环持续重绘）。
function drawMarqueeRight(text, rightX, centerY, maxW, fontPx, color) {
  ctx.font = fontPx + 'px sans-serif';
  const tw = measureTextCached(text);
  if (tw <= maxW) {
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(color);
    ctx.fillText(text, rightX, centerY);
    return false;
  }
  const left = rightX - maxW;
  const speed = 26;                       // px/s，慢一点方便跟读
  const span = tw + 20;                   // 滚完停留的间隙
  const off = (nowMs() * speed / 1000) % span;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 2, centerY - 10, maxW + 4, 20);
  ctx.clip();
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(color);
  ctx.fillText(text, left - off, centerY);
  ctx.fillText(text, left - off + span, centerY);
  ctx.restore();
  return true;
}

// 左对齐的单元标题：放不下时先停 1.2s，再整体左移循环（读起来比一直动更省力）
function drawMarqueeLeft(text, leftX, centerY, maxW, fontPx, color) {
  ctx.font = fontPx + 'px sans-serif';
  const tw = measureTextCached(text);
  ctx.textAlign = 'left';
  ctx.fillStyle = tone(color);
  if (tw <= maxW) { ctx.fillText(text, leftX, centerY); return false; }
  const speed = 24;                        // px/s
  const hold = 1200;                       // 先停一会儿让人看清开头
  const span = tw + 24;
  const travel = (span / speed) * 1000;
  const t = nowMs() % (hold + travel);
  const off = t < hold ? 0 : ((t - hold) / 1000) * speed;
  ctx.save();
  ctx.beginPath();
  ctx.rect(leftX - 2, centerY - 10, maxW + 4, 20);
  ctx.clip();
  ctx.fillText(text, leftX - off, centerY);
  ctx.fillText(text, leftX - off + span, centerY);
  ctx.restore();
  return true;
}

function drawLexicon() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  lexMarquee = false;          // 有标题要滚动时，下面会重新置 true 并申请下一帧

  lexPageBack = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(lexPageBack);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('词典', W / 2, TITLE_Y);

  // ---- 搜索框 ----
  const boxX = 16, boxW = W - 32, boxH = 46;
  const boxY = Math.max(Math.round(H * 0.115), TITLE_Y + 40);
  lexSearchBox = { x: boxX, y: boxY, w: boxW, h: boxH };
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 14);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(lexTyping ? 'rgba(255,122,24,0.9)' : 'rgba(255,122,24,0.18)');
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 14);
  ctx.stroke();

  // 放大镜
  const magX = boxX + 22, magY = boxY + boxH / 2;
  ctx.strokeStyle = tone('#b99274');
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(magX, magY - 1.5, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(magX + 5, magY + 3.5);
  ctx.lineTo(magX + 11, magY + 9.5);
  ctx.stroke();

  // 文本 / 占位提示
  const textX = magX + 20;
  const textRight = boxX + boxW - 40;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (lexQuery) {
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.font = Math.floor(Math.min(20, W * 0.052)) + 'px sans-serif';
    let q = lexQuery;
    while (q.length > 1 && measureTextCached(q) > textRight - textX) q = q.slice(0, -1);
    if (q !== lexQuery) q = q.slice(0, -1) + '…';
    ctx.fillText(q, textX, magY);
  } else {
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.floor(Math.min(18, W * 0.047)) + 'px sans-serif';
    ctx.fillText('输入中文或英文查找', textX, magY);
  }

  // 清空 ✕（有内容才出现）
  lexClearBtn = null;
  if (lexQuery) {
    const r = 15;
    const bx = boxX + boxW - 26, by = magY;
    ctx.fillStyle = tone('rgba(160,106,51,0.14)');
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = tone('#a06a33');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - 5, by - 5); ctx.lineTo(bx + 5, by + 5);
    ctx.moveTo(bx + 5, by - 5); ctx.lineTo(bx - 5, by + 5);
    ctx.stroke();
    lexClearBtn = { x: bx - r - 6, y: by - r - 6, w: r * 2 + 12, h: r * 2 + 12 };
  }

  // ---- 章节筛选：全部章节 / 六册（选中册后列表只留这册的词）----
  const chipY = boxY + boxH + 10;
  drawLexChips(chipY);

  // ---- 计数 ----
  lexRows = lexFilter(lexQuery);
  const countY = chipY + LEX_CHIP_H + 16;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = Math.floor(Math.min(13, W * 0.034)) + 'px sans-serif';
  ctx.fillStyle = tone('#b99274');
  const scopeDefault = IS_WEB ? '三上全部单元' : '六册全部单元';
  const scope = lexBookId ? shortGrade((GRADES.find((g) => g.id === lexBookId) || {}).title || '') : scopeDefault;
  const countText = lexQuery
    ? '命中 ' + lexRows.length + ' / ' + lexScopedTotal() + ' 词 · 按首字母'
    : '共 ' + lexRows.length + ' 词 · ' + scope + ' · 按首字母';
  ctx.fillText(countText, 20, countY);

  // ---- 列表 ----
  lexListTop = countY + 16;
  lexListBottom = LIST_BOTTOM;   // 下载改成全屏遮罩后，列表不用再让位（遮罩盖住整页）
  const listH = Math.max(0, lexListBottom - lexListTop);
  const rowH = LEX_ROW_H, gap = LEX_ROW_GAP;       // 一行四排：单词 / 中文 / 所属单元 / 例句
  const contentH = lexRows.length * (rowH + gap);
  const maxScroll = Math.max(0, contentH - listH);
  if (lexScrollY > maxScroll) lexScrollY = maxScroll;
  if (lexScrollY < 0) lexScrollY = 0;

  if (!lexRows.length) {
    ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkSubSoft('rgba(138,90,43,0.75)'));
    ctx.font = Math.floor(Math.min(16, W * 0.042)) + 'px sans-serif';
    ctx.fillText('没找到「' + lexQuery + '」，换个词试试', W / 2, lexListTop + 60);
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, lexListTop, W, listH);
  ctx.clip();

  const rx = 16, rw = W - 32;
  const spkS = 30;                                  // 右侧竖列上：小喇叭（点它读这个单词）
  const pillW = 76, pillH = 28;                     // 右侧竖列下：「例句 N」药丸
  const pillX = rx + rw - 12 - pillW;
  const spkX = pillX + (pillW - spkS) / 2;          // 喇叭与药丸上下对齐成一条竖列
  const listTextRight = pillX - 12;                 // 三行文字区的右边界
  const rowLeft = rx + 14;
  const maxW = listTextRight - rowLeft;
  lexSpeakers = [];
  lexRowRects = [];
  lexSentBtns = [];

  lexRows.forEach((it, i) => {
    const y = lexListTop + i * (rowH + gap) - lexScrollY;
    if (y + rowH < lexListTop || y > lexListBottom) return;   // 不可见行直接跳过
    ctx.fillStyle = tone(surface(0.95));
    roundRectPath(ctx, rx, y, rw, rowH, 14);
    ctx.fill();

    // 右侧竖列：上喇叭、下「例句 N」药丸，两者共用一条右对齐线，不挤压左侧文字
    const spkY = y + 10;
    drawSpeaker({ x: spkX, y: spkY, w: spkS, h: spkS });
    lexSpeakers.push({ rect: { x: spkX - 8, y: spkY - 8, w: spkS + 16, h: spkS + 16 }, word: it.en, bookId: it.bookId });

    // 「例句 N」：N 是这个单词一共出现在几句话里（含它自己那句），
    // 数字直接把「点开能看到几条」告诉用户，不用猜按钮是干什么的。
    const sentN = sentenceCountFor(it.bookId, it.en);
    const pillRect = { x: pillX, y: spkY + spkS + 4, w: pillW, h: pillH };
    drawSentPill(pillRect, sentN);
    lexSentBtns.push({ rect: pillRect, en: it.en, cn: it.cn, bookId: it.bookId, grade: it.grade, unitEn: it.unitEn, n: sentN });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // 三行整体按卡片中心对称：末行字小，往下多让一点，视觉上才不偏上
    const cyRow = y + rowH / 2;

    // 第一行：单词（长词按可用宽缩字号，绝不压到右侧）
    let enFont = Math.min(21, W * 0.055);
    ctx.font = Math.floor(enFont) + 'px sans-serif';
    while (enFont > 12 && measureTextCached(it.en) > maxW) {
      enFont -= 1;
      ctx.font = Math.floor(enFont) + 'px sans-serif';
    }
    ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.fillText(it.en, rowLeft, cyRow - 20);

    // 第二行：音标 + 中文释义（音标在前，小一号的灰字；中文紧接在后面，宽不够先缩中文）
    const ipa = IPA[String(it.en).toLowerCase()] || '';
    let cnX = rowLeft;
    if (ipa) {
      const ipaFont = Math.floor(Math.min(13, W * 0.034));
      ctx.font = ipaFont + 'px sans-serif';
      ctx.fillStyle = tone(inkSubSoft('#b99274'));
      const ipaW = measureTextCached(ipa);
      ctx.fillText(ipa, rowLeft, cyRow + 5);
      cnX = rowLeft + ipaW + 8;
    }
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = Math.floor(Math.min(15, W * 0.039)) + 'px sans-serif';
    let cn = it.cn || '—';
    const cnMax = Math.max(48, listTextRight - cnX);
    while (cn.length > 1 && measureTextCached(cn) > cnMax) cn = cn.slice(0, -1);
    if (cn !== (it.cn || '—')) cn = cn.slice(0, -1) + '…';
    ctx.fillText(cn, cnX, cyRow + 5);

    // 第三行：出处（年级 + 单元英文标题）。原来年级单挂在喇叭边，现在右边让给了
    // 「例句」药丸，两者并成一句「三上 · Unit 1」更整齐，放不下就在这一行跑马灯。
    const unitFont = Math.floor(Math.min(12, W * 0.031));
    const from = it.grade ? (it.grade + ' · ' + (it.unitEn || '')) : (it.unitEn || '');
    if (drawMarqueeLeft(from, rowLeft, cyRow + 25, maxW, unitFont, inkSubSoft('#b99274'))) lexMarquee = true;

    lexRowRects.push({ key: it.bookId + '|' + it.en, y: y, h: rowH });
  });

  ctx.restore();

  // 滚动条（内容超过一屏才画）
  if (maxScroll > 0) {
    const barH = Math.max(24, listH * listH / contentH);
    const barY = lexListTop + (listH - barH) * (lexScrollY / maxScroll);
    ctx.fillStyle = tone('rgba(160,106,51,0.22)');
    roundRectPath(ctx, W - 6, barY, 3, barH, 1.5);
    ctx.fill();
  }

  // 有单元标题在跑马灯：登记「还有动画」，由 loop 按 30fps 排队重绘
  // （以前直接 markDirty 会把这页顶到 60fps 全量重绘，是词典页发卡的直接原因）
  if (lexMarquee) marqueeDirty = true;

  drawLexDownload();
}

// ---- 词典「用法」弹层：一个词自己的例句 + 其他句子里用到它的地方 ----
let lexSentClose = null;

// 按宽度折行（英文按空格切，超长单词独占一行）
function wrapLines(text, maxW, fontPx) {
  ctx.font = fontPx + 'px sans-serif';
  const words = String(text || '').split(' ');
  const lines = [];
  let cur = '';
  words.forEach((w) => {
    const t = cur ? (cur + ' ' + w) : w;
    if (cur && measureTextCached(t) > maxW) { lines.push(cur); cur = w; }
    else cur = t;
  });
  if (cur) lines.push(cur);
  return lines;
}

// 点「例句 N」打开：自己那句放最上面，下面列出其他用到这个词的句子，全量铺开、内部滚动。
// 高频词（is 427 / the 338 / my 293）会有两三百条，但不截断也扛得住：排版只在打开时做一次
// （layoutKey 缓存），绘制按可见区裁（见 drawLexSentPanel 里的 forEach），滚动时每帧真正
// fillText 的只有一屏。原先只列前 40 条并写「还有 N 条，换个词看更清楚」，既没必要也像劝退。

function openLexSent(btn) {
  const all = sentListFor(btn.bookId, btn.en);
  const own = sentenceOf(btn.bookId, btn.en);
  // 其他句子按「离当前册的距离」排：近的册在前、同距低册在前（见 sortSentByNear）
  const allOthers = sortSentByNear(
    all.filter((o) => !(o.head === btn.en && o.bookId === btn.bookId))
  ).map((o) => ({ sent: o.sent, from: o.from }));
  lexSentPanel = {
    en: btn.en, cn: btn.cn || '', own: own,
    others: allOthers,
    scrollY: 0
  };
}

// 弹层「其他句子」块的三组数字。句子 15/22，出处 11px 贴在最后一行基线下 16，
// 块高 = 行数 × 22 + 26 → 句子底到出处顶 4px、出处底到下一句顶 19px：成组，又分得开。
// 出处一旦贴得离下一句更近，视觉上就会被读成「下一句的来源」。
const LEX_OTH = { fs: 15, lh: 22, fromFs: 11, fromDrop: 16, pad: 26, firstBase: 14 };

function drawLexSentPanel() {
  const p = lexSentPanel;
  if (!p) return;
  ctx.fillStyle = tone('rgba(0,0,0,0.45)');
  ctx.fillRect(0, 0, W, H);

  const cardW = Math.min(340, W - 36);
  const cardH = Math.min(520, H * 0.72);
  const cardX = W / 2 - cardW / 2;
  const cardY = (H - cardH) / 2;
  ctx.fillStyle = tone(surface(0.98));
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 22);
  ctx.fill();

  // 标题：单词 + 中文
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '26px sans-serif';
  ctx.fillStyle = tone(inkText('#2e7d32'));
  ctx.fillText(p.en, cardX + 20, cardY + 38);
  const wW = measureTextCached(p.en);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.fillText(p.cn, cardX + 20 + wW + 10, cardY + 40);

  // 关闭
  lexSentClose = { x: cardX + cardW - 50, y: cardY + 12, w: 38, h: 38 };
  ctx.strokeStyle = tone('rgba(138,90,43,0.4)');
  ctx.lineWidth = inkLineWidth(1.6);
  ctx.beginPath();
  ctx.arc(lexSentClose.x + 19, lexSentClose.y + 19, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(lexSentClose.x + 13, lexSentClose.y + 13);
  ctx.lineTo(lexSentClose.x + 25, lexSentClose.y + 25);
  ctx.moveTo(lexSentClose.x + 25, lexSentClose.y + 13);
  ctx.lineTo(lexSentClose.x + 13, lexSentClose.y + 25);
  ctx.stroke();

  const listTop = cardY + 66;
  const listBottom = cardY + cardH - 14;
  const listH = Math.max(0, listBottom - listTop);
  const left = cardX + 20;
  const textW = cardW - 40;

  // 先排版（内容可能几十条），再按滚动画可见部分。
  // 排版结果按「词 + 文案宽度」缓存：滚动时只改 scrollY，不重排。
  // 原来每帧对 60+ 条句子重新 wrapLines（每条都调 measureText），是弹层一滚就卡的直接原因。
  const layoutKey = p.en + '|' + Math.round(textW) + '|' + Math.round(listH) + '|' + p.others.length;
  let laid, cy;
  if (p._key === layoutKey && p._laid) {
    laid = p._laid;
    cy = p._cy;
  } else {
    cy = 0;
    laid = [];
    if (p.own) {
      laid.push({ kind: 'label', text: '这个词的例句', y: cy, h: 24 });
      cy += 24;
      const fs = 18, lh = 26;
      const lines = wrapLines(p.own, textW, fs);
      const h = lines.length * lh + 14;
      laid.push({ kind: 'own', y: cy, h: h, lines: lines, fs: fs, lh: lh });
      cy += h;
    }
    if (p.others.length) {
      laid.push({ kind: 'label', text: '其他句子里用到它 · ' + p.others.length + ' 条', y: cy, h: 28 });
      cy += 28;
      p.others.forEach((o) => {
        const fs = LEX_OTH.fs, lh = LEX_OTH.lh;
        const lines = wrapLines(o.sent, textW, fs);
        // 句子 + 出处是一组：块底留够，出处贴自己那句、远离下一句。
        // 原来 h 只加 18、出处贴在句子下 11px 处，结果出处离下一句只剩 2px，视觉上归错了组。
        const h = lines.length * lh + LEX_OTH.pad;
        laid.push({ kind: 'other', y: cy, h: h, lines: lines, fs: fs, lh: lh, from: o.from });
        cy += h;
      });
    }
    p._key = layoutKey;
    p._laid = laid;
    p._cy = cy;
  }
  const maxScroll = Math.max(0, cy - listH);
  lexSentMaxScroll = maxScroll;    // 惯性滚动要读同一个上限
  if (p.scrollY > maxScroll) p.scrollY = maxScroll;
  if (p.scrollY < 0) p.scrollY = 0;

  if (!p.own && !p.others.length) {
    ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkSubSoft('rgba(138,90,43,0.6)'));
    ctx.font = '15px sans-serif';
    ctx.fillText('这个词还没有例句', W / 2, listTop + 40);
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(cardX, listTop, cardW, listH);
  ctx.clip();
  laid.forEach((b) => {
    const y = listTop + b.y - p.scrollY;
    if (y + b.h < listTop || y > listBottom) return;
    ctx.textAlign = 'left';
    if (b.kind === 'label') {
      ctx.font = '12px sans-serif';
  ctx.fillStyle = tone(inkSubSoft('rgba(138,90,43,0.62)'));
      ctx.fillText(b.text, left, y + 12);
      return;
    }
    ctx.font = b.fs + 'px sans-serif';
    ctx.fillStyle = tone(inkText(b.kind === 'own' ? '#5a2d00' : '#6b4a2a'));
    b.lines.forEach((ln, k) => ctx.fillText(ln, left, y + 14 + k * b.lh));
    if (b.kind === 'other') {
      // 出处贴着自己那句：最后一行基线 + fromDrop（11px 字的字顶因此离句子底 4px）
      ctx.font = LEX_OTH.fromFs + 'px sans-serif';
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
      ctx.fillText(b.from, left,
        y + LEX_OTH.firstBase + (b.lines.length - 1) * b.lh + LEX_OTH.fromDrop);
    }
  });
  ctx.restore();

  // 滚动条
  if (maxScroll > 0) {
    const barH = Math.max(24, listH * listH / cy);
    const barY = listTop + (listH - barH) * (p.scrollY / maxScroll);
    ctx.fillStyle = tone('rgba(160,106,51,0.22)');
    roundRectPath(ctx, cardX + cardW - 8, barY, 3, barH, 1.5);
    ctx.fill();
  }
}

// ============ 认读闪卡（flash）============
// 服务两类词：① data/whole_words.js 里规则彻底失效的 95 条；② grapheme_split 里带 ^ 例外块的 38 条。
// 玩法极轻：看词读出来 → 自评「认得了 / 还不熟」→ 下一张；不熟的下一轮先出。
// 目的不是考拼写（那是拼写页的事），而是让这些「没法拼」的词靠高频见面记住。

const FLASH_ROUND = 12;          // 一轮最多几张，避免小孩一次翻太多

// 闪卡的来路：'spellMode'=单元模式页（返回回模式页）/'nav'=首页（返回回首页）
let flashFrom = 'spellMode';     // 'nav'=首页（已无入口，留兼容）/ 'today'=学习记录页 / 'spellMode'=单元模式页
// 首页卡片上的「本册待整读数」：按年级缓存，别每次重画都整册扫一遍
let flashPoolCache = { key: '', n: 0 };
function flashPoolCount() {
  const key = (currentGradeId || '') + '|' + SPELL_CHAPTERS.length;
  if (flashPoolCache.key !== key) flashPoolCache = { key: key, n: flashPoolOfGrade().length };
  return flashPoolCache.n;
}

// 该年级需要「整词记」的词：[{en, cn}]
function flashPoolOfGrade() {
  const seen = new Set();
  const out = [];
  SPELL_CHAPTERS.forEach((ch) => {
    (ch.words || []).forEach((w) => {
      const en = String(w.en || '').trim();
      if (!en || /\s/.test(en)) return;
      const k = en.toLowerCase();
      if (seen.has(k)) return;
      const halfExc = isExcWord(en);
      if (!WHOLE_SET.has(k) && !halfExc) return;
      seen.add(k);
      out.push({ en: en, cn: w.cn || '' });
    });
  });
  return out;
}

function isExcWord(en) {
  const units = glyphUnits(en);
  return units.some((u) => u.exc);
}

function startFlash(from) {
  flashFrom = (from === 'nav' || from === 'today') ? from : 'spellMode';
  const pool = flashPoolOfGrade();
  if (!pool.length) { showToast('这个年级没有需要整词记的词'); state = 'spellMode'; return; }
  flashQueue = flash.orderWords(pool, currentGradeId).slice(0, FLASH_ROUND);
  flashIndex = 0;
  flashOkCount = 0;
  flashNgCount = 0;
  flashDone = false;
  state = 'flash';
  const cur = flashQueue[0];
  if (cur) speakWord(cur.en);   // 点击手势链内播一次，满足首次解锁
}

function flashJudge(ok) {
  const cur = flashQueue[flashIndex];
  if (!cur) return;
  flash.bump(cur.en, currentGradeId, ok);
  // 计入学习记录（今日词数 / 练习分布 / 累计认识）；自评不动错词本
  progress.recordFlash(currentGradeId, cur.en, cur.cn, ok);
  if (ok) flashOkCount += 1; else flashNgCount += 1;
  flashIndex += 1;
  if (flashIndex >= flashQueue.length) { flashDone = true; return; }
  speakWord(flashQueue[flashIndex].en);
}

// 分块读：能全出声就「块→块→整词」，缺音的先提示缺哪几条，再只播能播的块
function flashReadChunks() {
  const cur = flashQueue[flashIndex];
  if (!cur) return;
  const miss = phoneme.missing(cur.en);
  if (miss.length) {
    // 缺音时宁可不播半个词（只播 b、d 会误导），直接播整词并如实提示缺哪条
    showToast('音图音还差 ' + miss.length + ' 条：' + miss.slice(0, 3).join('/') + (miss.length > 3 ? '…' : ''));
    speakWord(cur.en);
    return;
  }
  speakChunks(cur.en, 200, () => {
    speakWord(cur.en);
  });
}

// 按读音块居中绘制一个词；例外块用琥珀色
function drawFlashWord(en, cx, cy) {
  let fz = 54;
  const maxW = W - 110;
  let units = flatUnits(en);
  ctx.font = '' + fz + 'px sans-serif';
  while (fz > 26 && chunkedWidth(units, Math.max(2, fz * 0.15)) > maxW) {
    fz -= 2;
    ctx.font = '' + fz + 'px sans-serif';
  }
  units = flatUnits(en);
  const gap = Math.max(2, fz * 0.22);
  const total = chunkedWidth(units, gap);
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < units.length; i++) {
    if (units[i].chunkStart && i > 0) {
      x += gap;
      ctx.fillStyle = tone('rgba(46,125,50,0.30)');
      ctx.beginPath();
      ctx.arc(x - gap / 2, cy + fz * 0.30, Math.max(1.2, fz * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = tone(inkText(units[i].exc ? '#c85a0c' : '#2e7d32'));
    ctx.fillText(units[i].ch, x, cy);
    x += measureTextCached(units[i].ch);
  }
}

function drawPill(rect, label, bg, fg, fsz) {
  ctx.fillStyle = tone(bg);
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.h / 2);
  ctx.fill();
  ctx.fillStyle = tone(fg);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '' + (fsz || 22) + 'px sans-serif';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
}

function drawFlash() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  flashBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(flashBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('认读闪卡', W / 2, TITLE_Y);

  // ---- 总结页
  if (flashDone) {
    const n = flashQueue.length;
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '17px sans-serif';
    ctx.fillText('这一轮 ' + n + ' 张', W / 2, H * 0.20);

    ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.font = '46px sans-serif';
    ctx.fillText(String(flashOkCount), W / 2 - W * 0.18, H * 0.32);
    ctx.fillStyle = tone(inkText('#c85a0c'));
    ctx.fillText(String(flashNgCount), W / 2 + W * 0.18, H * 0.32);
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '15px sans-serif';
    ctx.fillText('认得了', W / 2 - W * 0.18, H * 0.32 + 40);
    ctx.fillText('还不熟', W / 2 + W * 0.18, H * 0.32 + 40);

    ctx.font = '15px sans-serif';
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.fillText(flashNgCount ? '不熟的词下一轮会先出现' : '全部认得，很棒！', W / 2, H * 0.50);

    flashAgainBtn = { x: W / 2 - 90, y: H * 0.58, w: 180, h: 56 };
    drawPill(flashAgainBtn, '再来一轮', '#ff7a18', '#ffffff', 24);
    return;
  }

  const cur = flashQueue[flashIndex];
  if (!cur) return;

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText((flashIndex + 1) + ' / ' + flashQueue.length, W / 2, SUB_Y);

  // ---- 卡片
  const card = { x: 22, y: Math.max(H * 0.17, SUB_Y + 34), w: W - 44, h: H * 0.30 };
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, card.x, card.y, card.w, card.h, 22);
  ctx.fill();

  drawFlashWord(cur.en, W / 2, card.y + card.h * 0.40);

  ctx.textAlign = 'center';
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = '20px sans-serif';
  ctx.fillText(cur.cn, W / 2, card.y + card.h * 0.75, card.w - 40);

  flashSpeaker = { x: card.x + card.w - 60, y: card.y + card.h - 58, w: 44, h: 44 };
  drawSpeaker(flashSpeaker);

  // ---- 自评按钮
  const btnW = (W - 44 - 14) / 2;
  const btnH = Math.min(62, H * 0.095);
  const by = H * 0.57;
  flashNgBtn = { x: 22, y: by, w: btnW, h: btnH };
  flashOkBtn = { x: 22 + btnW + 14, y: by, w: btnW, h: btnH };
  drawPill(flashNgBtn, '还不熟', surface(0.95), inkText('#c85a0c'), 22);
  drawPill(flashOkBtn, '认得了', inkKey('#2e7d32'), inkKeyText('#ffffff'), 22);

  ctx.fillStyle = tone(inkSubSoft('#a06a33'));
  ctx.font = '14px sans-serif';
  ctx.fillText('先看词读出来，再点按钮自评', W / 2, by + btnH + 26);
}

function getChapterWordsPlain(chapterId) {
  let words;
  if (chapterId === 'all') {
    words = [];
    SPELL_OPEN.forEach((id) => {
      const c = BOOK.chapters.find((x) => x.id === id);
      if (c) words.push(...c.words);
    });
  } else {
    const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
    words = ch ? ch.words : [];
  }
  const seen = new Set();
  const res = [];
  words.forEach((w) => {
    const en = (w.en || '').trim();
    if (!en || /\s/.test(en)) return;            // 跳过含空格短语（不适合单块展示）
    const key = en.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    res.push({ en, cn: w.cn || '' });
  });
  return res;
}

// 进入“单词对对碰”：根据屏幕尺寸自动计算能铺满的网格，随机取词，生成英文/中文块
function startMatch(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  matchChapterName = ch ? chapterLabelEn(ch) : '';
  const words = getChapterWordsPlain(chapterId);
  if (words.length === 0) { state = 'spellMode'; return; }

  // 若用户曾在分包下载失败时选了「仍要进入」，这里静默补下载：
  // 下载完成后后续点击即可听到真实单词发音（此前会回退逐字母拼读）。
  if (!isGradeReady(currentGradeId)) loadGradeAudio(currentGradeId);

  const padX = 14;
  const padTop = Math.max(Math.round(H * 0.15), SUB_Y + 16);           // 顶部标题区高度（副标到首块约 30px）
  const padBottom = 18;
  const gap = 10;                                // 块最小间距
  const availW = W - padX * 2;
  const availH = H - padTop - padBottom;
  const rowHMax = Math.round(Math.min(64, H * 0.08));   // 单行最大高度约原来 4/5，省下的高度换成更多块
  const enFam = SPELL_FONT || 'sans-serif';
  // 块宽上限：屏宽的 2/5（大屏再封顶 200）。块宽大些能让长释义少缩字，代价是最宽的一组只能排 2 块一行
  const maxBlockW = Math.round(Math.min(MATCH_BLOCK_MAXW_CAP, W * MATCH_BLOCK_MAXW_RATIO));
  const tightCap = Math.round(Math.min(MATCH_BLOCK_MAXW_CAP, (availW - gap * 2) / 3));   // 一行正好 3 块的紧凑宽度

  // 按内容估算单块宽度：中英文一律单行，宽度封顶 maxBlockW，超出的靠缩字号解决
  // （折行会出现「的 / 话」这类孤字行，且两行字更小，反而不如一行大字好读）
  function blockPlan(text, type) {
    const pad = MATCH_PAD * 2;
    let shown = text;
    if (type === 'en') {
      ctx.font = MATCH_EN_FS + 'px ' + enFam;
    } else {
      shown = matchCnText(text);              // 中文按窄化后的标点算宽，长释义不再被全角标点撑宽
      ctx.font = MATCH_CN_FS + 'px sans-serif';
    }
    const tw = measureTextCached(shown);
    // 先按「一行 3 块」的紧凑宽度试：能撑住 16px 字号就用它，撑不住才放宽到屏宽 2/5
    // （所有块都用 2/5 会让长块把整行挤成 2 块、行数暴涨，块高反而更矮）
    const em = type === 'en' ? tw / MATCH_EN_FS : tw / MATCH_CN_FS;
    const cap = ((tightCap - pad) / em >= 16) ? tightCap : maxBlockW;
    return { w: Math.max(64, Math.min(cap, tw + pad)), lines: [shown] };
  }

  // 流式换行布局 + 行高铺满垂直方向
  function layout(blocks) {
    blocks.forEach((b) => { const p = blockPlan(b.text, b.type); b._w = p.w; b._lines = p.lines; });
    const rows = [];
    let cur = [];
    let curW = 0;
    for (const b of blocks) {
      const add = cur.length === 0 ? b._w : b._w + gap;
      if (curW + add > availW && cur.length > 0) { rows.push(cur); cur = []; curW = 0; }
      cur.push(b);
      curW += (cur.length === 1 ? b._w : b._w + gap);
    }
    if (cur.length) rows.push(cur);
    // 行高铺满会让词少的单元块被拉得很高（字居中、四周空），故设上限，剩余空间整体居中
    const rawRowH = (availH - gap * (rows.length - 1)) / rows.length;
    const rowH = Math.min(rawRowH, rowHMax);
    return { rows, rowH, rawRowH };
  }

  // 随机选词 + 自适应单词对数（行高保持在合理范围）
  let need = Math.min(words.length, 16);   // 块变矮后能多放几对：先按 16 抽，行高过挤再回退
  let rows = [], rowH = 0;
  for (let attempt = 0; attempt < 16; attempt++) {   // 块宽上限放宽后排列更挑，多试几次更容易凑到 12 行内、保住 16 对
    const chosen = shuffled(words).slice(0, need);
    const blocks = [];
    chosen.forEach((w, i) => {
      // word 统一保存该卡对应的英文词条；当前只有英文卡用它点读发音，中文卡仅作数据记录
      blocks.push({ text: w.en, type: 'en', pairId: i, word: w.en });
      blocks.push({ text: w.cn, type: 'cn', pairId: i, word: w.en });
    });
    const sh = shuffled(blocks);
    const res = layout(sh);
    rows = res.rows; rowH = res.rowH;
    if (res.rawRowH < 44) { need = Math.max(4, Math.floor(need * 0.7)); continue; }
    if (res.rawRowH > 120 && need < words.length) { need = Math.min(words.length, need + 3); continue; }
    break;
  }
  matchCols = 0;
  matchRows = rows.length;

  // 计算坐标：每行水平铺满（间距自适应补齐），垂直按行高分布
  matchBlocks = [];
  const stackH = rows.length * rowH + (rows.length - 1) * gap;
  let y = padTop + Math.max(0, Math.round((availH - stackH) / 2));   // 块栈整体垂直居中，不再逐行拉满
  for (const row of rows) {
    const sumW = row.reduce((s, b) => s + b._w, 0);
    if (row.length > 1) {
      // 剩余空间平分到各间隔（已含基础 gap），使整行左右贴边
      const extra = Math.max(0, (availW - sumW - gap * (row.length - 1)) / (row.length - 1));
      const step = gap + Math.min(extra, 26);           // 间隔有上限，块少时不会拉出大缝
      const rowTotal = sumW + step * (row.length - 1);
      let x = padX + (availW - rowTotal) / 2;           // 整行水平居中
      for (const b of row) {
        b.x = x; b.y = y; b.w = b._w; b.h = rowH;
        b.removed = false; b.flip = -1;
        matchBlocks.push(b);
        x += b._w + step;
      }
    } else {
      const b = row[0];
      b.x = padX + (availW - sumW) / 2;   // 单行单块时居中
      b.y = y; b.w = b._w; b.h = rowH;
      b.removed = false; b.flip = -1;
      matchBlocks.push(b);
    }
    y += rowH + gap;
  }
  matchSel = null;
  matchDone = false;
  matchMsg = '';
  matchMsgTimer = 0;
  state = 'match';
}

// 单词对对碰：渲染棋盘
function drawMatch() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 返回按钮（回到模式选择页）
  matchBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(matchBackBtn);

  // 标题
  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('对对消', W / 2, TITLE_Y);
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillStyle = tone(inkSubSoft('rgba(138,90,43,0.75)'));
  ctx.fillText('点英文卡听发音 · 与中文卡配对消除', W / 2, SUB_Y);

  // 块
  for (const b of matchBlocks) {
    if (b.removed) continue;
    drawMatchBlock(b);
  }

  // 完成态
  if (matchDone) {
    ctx.save();
    ctx.fillStyle = tone(surface(0.95));
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.font = '38px sans-serif';
    ctx.fillText('全部消除！', W / 2, H / 2 - 22);
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '18px sans-serif';
    ctx.fillText('点击任意处返回', W / 2, H / 2 + 24);
    ctx.restore();
  } else if (matchMsgTimer > 0) {
    ctx.fillStyle = tone('#c0392b');
    ctx.font = '17px sans-serif';
    ctx.fillText(matchMsg, W / 2, CONTENT_BOTTOM - 22);
  }
}

// 颜色插值（用于翻转时原色 -> 成功绿）
function hexToRgb(h) {
  h = h.replace('#', '');
  return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
}
function lerpColor(a, b, t) {
  t = Math.max(0, Math.min(1, t));
  const pa = hexToRgb(a), pb = hexToRgb(b);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  return 'rgb(' + r + ',' + g + ',' + bl + ')';
}

// 渲染单个块（英文浅蓝、中文浅橙；选中高亮；配对成功翻转消失）
function drawMatchBlock(b) {
  const r = Math.min(18, b.w * 0.12, b.h * 0.12);
  const flipping = (b.flip !== undefined && b.flip >= 0 && !b.removed);
  let sx = 1, alpha = 1, showFront = true;
  let bg = b.type === 'en' ? '#e3f2fd' : '#fff3e0';
  if (flipping) {
    const t = b.flip / FLIP_DUR;
    if (t < 0.5) {
      sx = 1 - 2 * t;                                   // 1 -> 0（翻到侧面）
      bg = lerpColor(b.type === 'en' ? '#e3f2fd' : '#fff3e0', '#2e7d32', t * 2);
    } else {
      sx = -(2 * t - 1);                                // 0 -> -1（翻到背面）
      alpha = Math.max(0, 1 - (t - 0.5) * 2);           // 1 -> 0（淡出）
      bg = '#2e7d32';
      showFront = false;                                // 背面显示对勾，不显示原文字
    }
  }
  const isSel = (matchSel === b) && !flipping;
  // 黑白模式：浅蓝 / 浅橙转灰后分别落 206 / 210，几乎等于纸白 218 —— 两类卡就分不出了。
  // 改成「纸白卡 vs 灰卡」靠明度区分，文字一律墨黑；翻转动画期间仍用原色插值（过程短，不看色）。
  if (settings.ink() && !flipping) bg = (b.type === 'en' ? '#ffffff' : '#c7c7c7');
  ctx.save();
  ctx.globalAlpha = alpha;
  if (sx !== 1) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.translate(cx, cy);
    ctx.scale(sx, 1);
    ctx.translate(-cx, -cy);
  }
  // 背景
  ctx.fillStyle = tone(bg);
  roundRectPath(ctx, b.x, b.y, b.w, b.h, r);
  ctx.fill();
  // 边框
  ctx.lineWidth = isSel ? 4 : 2;
  ctx.strokeStyle = tone(isSel
    ? inkText('#ff7a18')
    : (b.type === 'en' ? 'rgba(21,101,192,0.55)' : 'rgba(138,90,43,0.55)'));
  roundRectPath(ctx, b.x, b.y, b.w, b.h, r);
  ctx.stroke();

  if (showFront) {
    const maxW = b.w - MATCH_PAD * 2;
    if (b.type === 'en') {
      ctx.fillStyle = tone(inkText('#1565c0'));
      let fs = Math.min(MATCH_EN_FS, b.h * 0.5);
      const fam = (SPELL_FONT || 'sans-serif');
      ctx.font = '' + fs + 'px ' + fam;
      while (measureTextCached(b.text) > maxW && fs > 10) {
        fs -= 1; ctx.font = '' + fs + 'px ' + fam;
      }
      ctx.fillText(b.text, b.x + b.w / 2, b.y + b.h / 2);
    } else {
      ctx.fillStyle = tone(inkText('#8a5a2b'));
      const shown = matchCnText(b.text);
      let fs = Math.min(MATCH_CN_FS, b.h * 0.5);
      ctx.font = fs + 'px sans-serif';
      // 单行兜底：块宽已封顶，这里只在极端长释义时逐级缩字，11px 为可读下限
      while (measureTextCached(shown) > maxW && fs > 11) { fs -= 1; ctx.font = fs + 'px sans-serif'; }
      ctx.fillText(shown, b.x + b.w / 2, b.y + b.h / 2);
    }
  } else {
    // 背面：白色对勾（抵消镜像使正立）
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.save();
    if (sx < 0) { ctx.translate(cx, cy); ctx.scale(-1, 1); ctx.translate(-cx, -cy); }
    const s = Math.min(b.w, b.h) * 0.3;
    ctx.strokeStyle = tone('#ffffff');
    ctx.lineWidth = Math.max(3, s * 0.22);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.5, cy);
    ctx.lineTo(cx - s * 0.1, cy + s * 0.35);
    ctx.lineTo(cx + s * 0.55, cy - s * 0.4);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// 点击某块：只有英文卡播放该词读音（中文卡保持安静，避免一按中文就提前念出英文、
// 削弱配对练习），再执行选中 / 配对判定。点中正在翻转消失的块不响应。
function onMatchTap(b) {
  if (b.flip !== undefined && b.flip >= 0 && !b.removed) return;  // 正在翻转消失，忽略
  if (b.type === 'en') speakWord(b.word || b.text);
  if (!matchSel) { matchSel = b; return; }
  if (matchSel === b) { matchSel = null; return; }   // 再次点同一块则取消
  const a = matchSel;
  if (a.type !== b.type && a.pairId === b.pairId) {
    a.flip = 0; b.flip = 0;            // 进入翻转消失动画（由主循环推进后移除）
    matchSel = null;
    matchMsg = ''; matchMsgTimer = 0;
    const enCard = a.type === 'en' ? a : b;
    const cnCard = a.type === 'cn' ? a : b;
    progress.recordCorrect(currentGradeId, enCard.word || enCard.text, cnCard.text, 'match');
  } else {
    matchSel = null;
    // 纠错：依次念出两张卡对应的英文单词，帮孩子建立音—义对应（中文卡平时保持安静）。
    const wa = a.word || a.text, wb = b.word || b.text;
    const parts = [];
    if (wa) parts.push({ type: 'en', en: wa });
    if (wb && wb !== wa) parts.push({ type: 'en', en: wb });
    if (parts.length) speakSequence(parts, 320);
    // 记错词：以这次错配里「中文卡对应的正确英文词」为准（而非孩子点的那张卡）
    if (a.type === 'cn' && a.word) progress.recordWrong(currentGradeId, a.word, a.text, 'match');
    else if (b.type === 'cn' && b.word) progress.recordWrong(currentGradeId, b.word, b.text, 'match');
    matchMsg = '不匹配，再试试～';
    matchMsgTimer = 1400;
  }
}

// 拼单词练习页
function drawSpell() {
  lastInputStarts = [];          // 每次重画都从「没有块边界」开始，非整词模式保持为空
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 返回按钮（回到模式选择页）
  spellBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(spellBackBtn);

  // 顶部：仅保留进度提示（不再显示字母数量），整体下移使画面更居中
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = (Math.min(20, W * 0.055)) + 'px sans-serif';
  ctx.fillText('第 ' + (spellIndex + 1) + ' / ' + spellList.length + ' 个', W / 2, 96);

  // 输入框：英文书写四线三格（统一字号、字母按书写规范紧凑连续书写，像字帖）
  const boxW = Math.min(360, W - 60);
  const lineGap = 22;            // 相邻横线间距（即中格高度）
  const pad = 16;
  const boxH = lineGap * 3 + pad * 2;
  const boxX = W / 2 - boxW / 2;
  const boxY = 152;

  // 白底圆角卡片
  ctx.fillStyle = tone(surface(0.98));
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 20);
  ctx.stroke();

  // 四线三格的四条横线（中格两条线稍淡，像英语本）
  const lineY = [];
  for (let k = 0; k < 4; k++) lineY.push(boxY + pad + k * lineGap);
  const innerL = boxX + 10, innerR = boxX + boxW - 10;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(innerL, lineY[k]);
    ctx.lineTo(innerR, lineY[k]);
    ctx.lineWidth = (k === 1 || k === 2) ? 1 : 1.5;
    ctx.strokeStyle = tone((k === 1 || k === 2) ? 'rgba(90,150,210,0.35)' : 'rgba(90,150,210,0.6)');
    ctx.stroke();
  }

  const input = spellOrder.map((i) => spellCandidates[i].ch).join('');
  if (input.length === 0) {
    ctx.fillStyle = tone(settings.ink() ? inkSub('#cfcfcf') : '#cfcfcf');
    ctx.font = (Math.min(20, boxW * 0.05)) + 'px ' + (SPELL_FONT || 'sans-serif');
    ctx.fillText(spellSightMode ? '点下面的一块一块，拼出听到的词'
                                : '点击下方字母，拼出听到的单词', W / 2, (lineY[1] + lineY[2]) / 2);
  } else {
    // 所有字母统一字号，以“书写基线”对齐四线格的基线 lineY[2]，按字体自身度量自然落位：
    // 中格字母正好落在中格、上伸字母自然上伸、下伸字母自然下伸，不会踩线。
    // 先用小写 'x' 的实际字高（x-height）校准字号，使 x-height 正好等于中格高度 lineGap。
    const family = SPELL_FONT || 'sans-serif';
    let fz = lineGap * 2;
    ctx.font = fz + 'px ' + family;
    const m0 = ctx.measureText('x');
    const xh = m0.actualBoundingBoxAscent || (fz * 0.5);
    fz = fz * (lineGap / xh);                // 校准：x-height => lineGap
    ctx.font = fz + 'px ' + family;
    ctx.textBaseline = 'alphabetic';          // 基线对齐 lineY[2]
    // 块边界只有两种口径：
    //   · 整体认读模式：按「已点进来的块」隔离——同一块的字母连排，换块时留白 + 淡点
    //     作答时看得见切分，答对后弹框里是整体一个词，正好对比
    //   · 其它所有模式：不隔离，字母等距
    // 边界跟着实际点击顺序走（先点了后面的块也不会把边界标在半块中间）。
    const starts = new Set();
    if (spellSightMode && spellCandidates.length) {
      let pos = 0, lastBi = -1;
      spellOrder.forEach((idx) => {
        const bi = spellCandidates[idx] ? spellCandidates[idx].block : -1;
        if (lastBi >= 0 && bi !== lastBi) starts.add(pos);
        lastBi = bi;
        pos += 1;
      });
    }
    lastInputStarts = Array.from(starts);
    const adv = [];
    let lettersW = 0;
    let sepCount = 0;
    for (let i = 0; i < input.length; i++) {
      const w = measureTextCached(input[i]);
      adv.push(w);
      lettersW += w;
      if (i > 0 && starts.has(i)) sepCount += 1;
    }
    // 两档间距：普通字母步距 + 音图块之间额外留白；超宽时按比例压缩，
    // 保证 grandmother 这种 11 字母长词也不会顶出四线格。
    let stepGap = fz * 0.12;
    let sepGap = fz * 0.30;
    const avail = boxW - 20;
    const rawGaps = stepGap * Math.max(0, input.length - 1) + sepGap * sepCount;
    if (lettersW + rawGaps > avail && rawGaps > 0) {
      const k = Math.max(0, (avail - lettersW) / rawGaps);
      stepGap *= k;
      sepGap *= k;
    }
    let totalW = lettersW + stepGap * Math.max(0, input.length - 1) + sepGap * sepCount;
    let x = W / 2 - totalW / 2;              // 左起光标（字母左边缘）
    let letterPos = 0;                        // 拼读只念字母，连字符不占位
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      const isLetter = /[a-z]/i.test(ch);
      const reading = (isLetter && letterPos === spellReadIdx);
      if (isLetter) letterPos += 1;
      // 正在拼读的字母优先显示为蓝色并加下划线；其次才是首个错位字母的红色提示
      ctx.fillStyle = tone(reading ? '#1e88e5' : ((i === spellWrongPos) ? '#c0392b' : '#5a2d00'));
      ctx.fillText(ch, x + adv[i] / 2, lineY[2]);
      if (reading) {
        ctx.fillRect(x, lineY[2] + 3, adv[i], 2);
      }
      const gapAfter = stepGap + (starts.has(i + 1) ? sepGap : 0);
      if (starts.has(i + 1) && sepGap > 2) {
        // 块之间一个很淡的点：看得出「b / ir / d」三段，又不会挡字
        ctx.fillStyle = tone('rgba(90,45,0,0.20)');
        ctx.beginPath();
        ctx.arc(x + adv[i] + gapAfter / 2, (lineY[1] + lineY[2]) / 2, Math.max(1.5, fz * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      x += adv[i] + gapAfter;
    }
    ctx.fillStyle = tone('#5a2d00');
    ctx.textBaseline = 'middle';              // 恢复，避免影响后续绘制
  }

  // 候选区：普通模式是 5 列散字母；整词模式是「认读体块」（块内连排、块间留大空隙）
  const sideMargin = 18;
  const areaTop = boxY + boxH + 26;
  const footTop = CONTENT_BOTTOM - 116;    // 底部小喇叭/中文卡上沿（避开全面屏小黑条）
  const areaBottom = footTop - 14;
  const areaW = W - sideMargin * 2;
  spellTileRects = [];
  spellBlockRects = [];

  if (spellSightMode) {
    // 一个认读体 = 一个整体：字母连写在一个圆角长条里，不再切成几个方块。
    // 长条宽度跟着字母走（mo 窄、ther 宽），块与块之间留大空隙。
    const blockGap = 22, rowGap = 18, innerPad = 14, letterGap = 2;
    const fontOf = (sz) => Math.round(sz * 0.46) + 'px sans-serif';
    const widthOf = (b, sz) => {
      ctx.font = fontOf(sz);
      let lw = 0;
      for (let i = 0; i < b.u.length; i++) lw += ctx.measureText(b.u[i]).width;
      return Math.max(sz, lw + innerPad * 2 + letterGap * (b.u.length - 1));
    };
    let size = 58;
    let rows = [];
    for (let guard = 0; guard < 14; guard++) {
      rows = [];
      let cur = [], curW = 0;
      spellBlocks.forEach((b, bi) => {
        const bw = widthOf(b, size);
        if (cur.length && curW + blockGap + bw > areaW) { rows.push({ items: cur, w: curW }); cur = []; curW = 0; }
        curW = cur.length ? curW + blockGap + bw : bw;
        cur.push({ bi: bi, bw: bw });
      });
      if (cur.length) rows.push({ items: cur, w: curW });
      if (rows.length * size + (rows.length - 1) * rowGap <= areaBottom - areaTop) break;
      if (size <= 38) break;
      size -= 4;
    }
    const totalH = rows.length * size + (rows.length - 1) * rowGap;
    let ry = areaTop + Math.max(0, (areaBottom - areaTop - totalH) / 2);
    rows.forEach((row) => {
      let rx = W / 2 - row.w / 2;
      row.items.forEach((it) => {
        const b = spellBlocks[it.bi];
        // 底板：平时按字母色轮取色（和散字母方块同一套色），选中换成琥珀 + 深棕描边
        // 哑块（should 的 l、guide 的 u）：灰底 + 虚线描边 + 淡色字，一眼看出「这块不发声」
        if (b.silent && !b.selected) {
          ctx.save();
          ctx.fillStyle = tone('rgba(120,113,108,0.10)');
          roundRectPath(ctx, rx, ry, it.bw, size, Math.min(18, size / 3));
          ctx.fill();
          ctx.setLineDash([7, 5]);
          ctx.lineWidth = 3;
          ctx.strokeStyle = tone('rgba(120,113,108,0.55)');
          roundRectPath(ctx, rx, ry, it.bw, size, Math.min(18, size / 3));
          ctx.stroke();
          ctx.restore();
        } else {
          // 黑白模式：与拼词候选格同一套样式（纸白格 + 墨字），选中靠加粗墨框区分
          ctx.fillStyle = tone(b.selected ? inkCard('rgba(194,65,12,0.16)') : inkCard(LETTER_COLORS[it.bi % LETTER_COLORS.length]));
          roundRectPath(ctx, rx, ry, it.bw, size, Math.min(18, size / 3));
          ctx.fill();
          ctx.lineWidth = inkLineWidth(b.selected ? 5 : 3);
          ctx.strokeStyle = tone(inkText(b.selected ? '#5a2d00' : 'rgba(255,255,255,0.85)'));
          roundRectPath(ctx, rx, ry, it.bw, size, Math.min(18, size / 3));
          ctx.stroke();
        }

        // 块内字母：连续写在一起，字距只有 2px，看起来是一个整体
        const fz = Math.round(size * 0.46);
        ctx.font = '' + fz + 'px sans-serif';
        const adv = [];
        let lw = 0;
        for (let i = 0; i < b.u.length; i++) {
          const aw = ctx.measureText(b.u[i]).width;
          adv.push(aw);
          lw += aw;
        }
        const textW = lw + letterGap * (b.u.length - 1);
        let cx = rx + (it.bw - textW) / 2;
        for (let i = 0; i < b.u.length; i++) {
          ctx.fillStyle = tone(inkText(b.silent ? '#a8a29e' : '#5a2d00'));
          ctx.fillText(b.u[i], cx + adv[i] / 2, ry + size / 2 + 1);
          cx += adv[i] + letterGap;
        }
        // 哑块右上角：一个小小的「静音」斜杠，告诉孩子这块不出声
        if (b.silent) {
          const sx = rx + it.bw - 13, sy = ry + 13;
          ctx.save();
          ctx.strokeStyle = tone('rgba(120,113,108,0.85)');
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(sx, sy, 7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sx - 5, sy + 5);
          ctx.lineTo(sx + 5, sy - 5);
          ctx.stroke();
          ctx.restore();
        }
        spellBlockRects.push({ x: rx - 4, y: ry - 4, w: it.bw + 8, h: size + 8, bi: it.bi });
        rx += it.bw + blockGap;
      });
      ry += size + rowGap;
    });
  } else {
    const cols = 5;
    const gap = 12;                          // 方块间距（含行间距），紧凑排布
    const cellW = areaW / cols;
    const count = spellCandidates.length;
    // 按「实际需要的行数」分配高度，而不是固定 6 行：候选少时字母更大、矮屏不再被压成小点。
    const rows = Math.max(1, Math.ceil(count / cols));
    const byH = (areaBottom - areaTop - (rows - 1) * gap) / rows;
    let size = Math.min(cellW - gap, byH);
    if (size > 76) size = 76;                // 上限，避免过大
    if (size < 30) size = 30;                // 下限，保证幼儿可看清、可点准
    const gridW = cols * cellW;
    const startX = sideMargin + (areaW - gridW) / 2 + cellW / 2;
    const startY = areaTop + size / 2 + 4;
    spellCandidates.forEach((c, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = startX + col * cellW;
      const cy = startY + row * (size + gap);
      const x = cx - size / 2;
      const y = cy - size / 2;
      spellTileRects.push({ x, y, w: size, h: size, idx: i });
      drawSpellTile(x, y, size, c.ch, c.selected, i);
    });
  }

  // 底部区域：左「听发音」喇叭（拼错后多一个「读字母」），右「看中文」按钮。
  // 释义默认藏着——先靠听；卡住了点一下才出现，避免孩子一上来就瞄中文。
  const footH = 116;
  const spkSize = 84, spkGap = 14;
  const cnW = Math.min(136, W * 0.35), cnH = 54;
  // 「读字母」只在拼错一次之后出现：它逐字母报出的就是答案，
  // 默认摆在旁边等于把答案放在手边；拼错后再给，才是提示而不是作弊。
  const showRead = (spellWrongRecorded && !spellSolved);
  const spkCount = showRead ? 2 : 1;
  const grpW = spkSize * spkCount + spkGap * spkCount + cnW;
  const gx = W / 2 - grpW / 2;
  const spkY = footTop + (footH - spkSize) / 2;
  spellSpeakerBtn = { x: gx, y: spkY, w: spkSize, h: spkSize };
  drawSpeaker(spellSpeakerBtn);
  let nx = gx + spkSize + spkGap;
  if (showRead) {
    spellReadBtn = { x: nx, y: spkY, w: spkSize, h: spkSize };
    drawSpeakerAbc(spellReadBtn);
    nx += spkSize + spkGap;
  } else {
    spellReadBtn = null;   // 未拼错前不给入口，显式置空避免残留点击区
  }
  // 「看中文」/「收起中文」：同一个按钮切换，位置固定不跳
  spellCnBtn = { x: nx, y: footTop + (footH - cnH) / 2, w: cnW, h: cnH };
  ctx.fillStyle = tone(spellShowCn ? 'rgba(255,122,24,0.18)' : '#ffffff');
  roundRectPath(ctx, spellCnBtn.x, spellCnBtn.y, cnW, cnH, 16);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, spellCnBtn.x, spellCnBtn.y, cnW, cnH, 16);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '' + Math.min(24, cnW * 0.19) + 'px sans-serif';
  ctx.fillText(spellShowCn ? '收起中文' : '看中文', spellCnBtn.x + cnW / 2, spellCnBtn.y + cnH / 2);

  // 释义：点开后才出现，就摆在「看中文」按钮正上方那一排——离按钮最近，一眼对得上。
  // 按钮在 footer 里垂直居中，上方本身有 30px 空档，释义正好落进去，不压候选块
  if (spellShowCn && spellMeaning) {
    let mfs = Math.min(19, W * 0.052);
    ctx.font = mfs + 'px sans-serif';
    const maxW = W - 40;
    const mw = ctx.measureText(spellMeaning).width;
    if (mw > maxW) {                      // 长释义按比例缩到放得下，不换行
      mfs = Math.max(12, mfs * maxW / mw);
      ctx.font = mfs + 'px sans-serif';
    }
    ctx.fillStyle = tone(inkText('#a06a33'));
    ctx.textBaseline = 'middle';
    ctx.fillText(spellMeaning, W / 2, spellCnBtn.y - 14);   // 按钮上沿上方一排
  }

  // 答对弹框
  if (spellSolved) drawSpellDialog();
}

// ============ 单词连句子（order）============
// 手感与「单词拼写」完全一致：上面是英文书写四线三格作答区，下面是候选块；
// 点一块→填进下一个词位，再点同一块→撤回；点满且语序正确 → 复用拼写弹框。
// 唯一区别是单位：拼写填「字母」，这里填「单词块」。
// 数据源 data/sentences.js 的「每词一句」，按本章词表取句，
// 因此每一句天然都含至少一个当前章节的单词（句子的所属词本身就在本章）。

let orderChapterId = '';        // 当前章节 id（'all' 表示整册）
let orderChapterName = '';      // 章节英文名（顶栏展示）
let orderPool = [];             // 本局句子池（已按「含本章词」过滤）
let orderQueue = [];            // 按词数由短到长排好的无尽队列
let orderIdx = 0;               // 当前第几句（队列内下标）
let orderRound = 0;             // 已重洗几轮（队列走完就 +1）
let orderSentence = '';         // 当前句原文
let orderFocus = null;          // 本句的「当前章节重点词」{ en, cn }
let orderTokens = [];           // 显示用词序列（保留原文大小写与标点）
let orderNorm = [];             // 判定用词序列（小写、去首尾标点）
let orderAlts = [];             // 可接受答案（归一化整串），含并列交换变体
let orderCands = [];            // 候选词块 [{ word, norm, selected }]（已打乱）
let orderPicked = [];           // 已点入的候选下标，按点击顺序 = 玩家排出的语序
let orderSolved = false;        // 当前句是否已排对（显示弹框）
let orderWrongPos = -1;         // 首个错位的「词位」下标
let orderWrongCount = 0;        // 本句累计判错次数
let orderScore = 0;             // 本局得分
let orderCombo = 0;             // 连对句数
let orderRects = [];            // 候选块命中区
let orderBackBtn = null;        // 返回按钮
let orderSpkBtn = null;         // 底部「听一遍」按钮
let orderHelpBtn = null;        // 底部「查看答案」按钮（连错三次后出现）
let orderAnswerOpen = false;    // 答案弹框是否打开（打开时不判定，关掉继续拼）
let orderHelpUsed = false;      // 本句是否看过答案（看过不加分、不累连对）
let orderStaffGeom = null;      // 四线三格作答区几何，供自检读取

// 句子原样切成词序列（保留标点，仅压缩空白）
function orderTokensOf(sent) {
  return String(sent || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
}
// 判定用归一化：小写 + 去掉词首尾的非字母数字（句号 / 逗号 / 问号 / 引号）
function orderNormOf(tok) {
  return String(tok || '').toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}
// 可接受答案集合：原句一条，外加「X and Y → Y and X」的并列交换变体。
// 只放这一条硬规则：名词/形容词并列互换语义完全等价，是小学句里唯一常见的真多解。
// 其余（状语前置、副词移位）词库不这么写，一律不给，判错后靠「我没错」兜底。
function orderAltsOf(norm) {
  const out = [norm.join(' ')];
  for (let i = 1; i < norm.length - 1; i++) {
    if (norm[i] !== 'and') continue;
    const a = norm[i - 1], b = norm[i + 1];
    if (!a || !b) continue;
    const v = norm.slice();
    v[i - 1] = b; v[i + 1] = a;
    const str = v.join(' ');
    if (out.indexOf(str) < 0) out.push(str);
  }
  return out;
}

// 句子里是否出现过某个词条（兼容「of course」这类带空格的短语词条）：
// 把词条也按词切、归一化，再在句子的词序列里找连续子序列。
function orderPhraseIn(norm, phrase) {
  const pw = String(phrase || '').trim().split(/\s+/).map(orderNormOf).filter(Boolean);
  if (!pw.length) return false;
  for (let i = 0; i + pw.length <= norm.length; i++) {
    let hit = true;
    for (let k = 0; k < pw.length; k++) {
      if (norm[i + k] !== pw[k]) { hit = false; break; }
    }
    if (hit) return true;
  }
  return false;
}
// 本局句子池：本章每个词的一句（严格满足「含本章词」），
// 再加同册更早章节里「恰好含本章某个词」的句子（同样满足约束，用来把池子撑大）。
function orderPoolOf(bookId, chapterId) {
  const table = SENTENCES[bookId] || {};
  const bk = BOOKS[bookId] || {};
  const chapters = bk.chapters || [];
  if (!chapters.length) return [];
  let own = null, ownIdx = -1;
  if (chapterId && chapterId !== 'all') {
    ownIdx = chapters.findIndex(function (c) { return c.id === chapterId; });
    if (ownIdx >= 0) own = chapters[ownIdx];
  }
  const ownWords = [];
  (own ? own.words || [] : []).forEach(function (w) {
    const en = String(w.en || '');
    if (en) ownWords.push({ en: en, cn: w.cn || '' });
  });
  const focusSet = {};
  ownWords.forEach(function (w) { focusSet[w.en.toLowerCase()] = w; });

  const pool = [];
  const seen = {};
  function push(en, focusEn, focusCn) {
    const sent = table[en];
    if (!sent) return;
    const key = String(sent);
    if (seen[key]) return;          // 同一句只为第一个词出题，避免同句反复
    seen[key] = 1;
    const tokens = orderTokensOf(sent);
    const norm = tokens.map(orderNormOf).filter(Boolean);
    if (norm.length < 3) return;    // 太短的句子排不起来，直接跳过
    pool.push({ en: String(sent), focusEn: focusEn, focusCn: focusCn, tokens: tokens, norm: norm });
  }

  if (chapterId === 'all' || ownIdx < 0) {
    // 整册 / 找不到章节：全册所有词都算，focus 就是句子自己的词
    chapters.forEach(function (c) {
      (c.words || []).forEach(function (w) { push(String(w.en || ''), String(w.en || ''), w.cn || ''); });
    });
    return pool;
  }

  // 1) 本章自己的句子（最重要的部分）
  ownWords.forEach(function (w) { push(w.en, w.en, w.cn); });
  if (!ownWords.length) return pool;

  // 2) 同册更早章节里含本章词的句子（仍满足「每句至少含一个本章词」）
  for (let k = 0; k < ownIdx; k++) {
    ((chapters[k] || {}).words || []).forEach(function (w) {
      const en = String(w.en || '');
      const sent = table[en];
      if (!sent) return;
      const toks = orderTokensOf(sent).map(orderNormOf);
      let fw = null;
      for (let q = 0; q < ownWords.length; q++) {
        if (orderPhraseIn(toks, ownWords[q].en)) { fw = ownWords[q]; break; }
      }
      if (!fw) return;
      push(en, fw.en, fw.cn);
    });
  }
  return pool;
}

// 无尽队列：按词数由短到长（同词数内随机），保证开局是短句、后面越来越长
function orderShuffleSorted(pool) {
  const arr = pool.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  arr.sort(function (a, b) { return a.norm.length - b.norm.length; });
  return arr;
}

// 候选词块：恒等于本句词数，一块一个词，不混干扰块。
// 判定是「点满即判」，多选一块会立刻判错；作答区又只有 n 个词位，
// 没有「这些块要跳过」的视觉提示，干扰块在这里只是陷阱，不是难度。
function orderBuildCands(item) {
  const list = [];
  item.norm.forEach(function (w, i) {
    // 块面去掉首尾标点（course, -> course），但保留词库原大小写，看着才像词卡
    const face = String(item.tokens[i] || w).replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '') || w;
    list.push({ word: face, norm: w, selected: false });
  });
  // 打乱候选顺序
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = list[i]; list[i] = list[j]; list[j] = t;
  }
  return list;
}

// 载入无尽队列里的第 i 句；队列用完就重洗一轮
function loadOrderSentence(i) {
  if (!orderPool.length) return false;
  if (i >= orderQueue.length) {
    orderRound += 1;
    orderQueue = orderShuffleSorted(orderPool);
    i = 0;
  }
  orderIdx = i;
  const item = orderQueue[i];
  orderSentence = item.en;
  orderFocus = { en: item.focusEn, cn: item.focusCn };
  orderTokens = item.tokens.slice();
  orderNorm = item.norm.slice();
  orderAlts = orderAltsOf(orderNorm);
  orderCands = orderBuildCands(item);
  orderPicked = [];
  orderSolved = false;
  orderWrongPos = -1;
  orderWrongCount = 0;
  orderAnswerOpen = false;
  orderHelpUsed = false;
  orderHelpBtn = null;
  return true;
}

// 进入「单词连句子」：按章节建池 → 排序 → 载入第一句
function startOrder(chapterId) {
  const cid = chapterId || spellChapterId || 'all';
  const bk = BOOKS[currentGradeId] || {};
  const chapters = bk.chapters || [];
  const ch = chapters.find(function (c) { return c.id === cid; });
  orderChapterId = cid;
  orderChapterName = ch ? (ch.en || ch.name || '') : '';
  orderPool = orderPoolOf(currentGradeId, cid);
  orderScore = 0;
  orderCombo = 0;
  orderRound = 0;
  orderQueue = orderShuffleSorted(orderPool);
  if (!orderPool.length) { showToast('这一单元还没有可排的句子'); return; }
  loadOrderSentence(0);
  state = 'order';
  markDirty();
  return true;
}

// 点候选块：未选→追加到句尾；已选→从序列里摘掉（后面的词位自动前移补齐）
function toggleOrderWord(idx) {
  const c = orderCands[idx];
  if (!c || orderSolved) return;
  const oi = orderPicked.indexOf(idx);
  if (oi >= 0) {
    orderPicked.splice(oi, 1);
    c.selected = false;
  } else {
    c.selected = true;
    orderPicked.push(idx);
  }
  orderWrongPos = -1;      // 一动就清掉红色标记，允许继续调整
  judgeOrder();
  markDirty();
}

// 判定：点满（或点超）才纠错，未满不判——与单词拼写同一口径
function judgeOrder() {
  if (!orderNorm.length) return orderSolved;
  if (orderAnswerOpen) return orderSolved;   // 答案弹框开着：不判定，关掉后玩家自己拼
  const seq = orderPicked.map(function (i) { return orderCands[i].norm; });
  const input = seq.join(' ');
  if (orderAlts.indexOf(input) >= 0 && seq.length === orderNorm.length) {
    if (!orderSolved) {
      orderSolved = true;
      orderWrongPos = -1;
      if (orderHelpUsed) {
        orderCombo = 0;                               // 看过答案：不累连对、不加分
      } else {
        orderCombo += 1;
        orderScore += 10 * Math.min(8, orderCombo);   // 连对递增，封顶 ×8
      }
      // 排对后不再自动读音：拼句子页全程静默，要听自己点喇叭（页面底部 / 弹框「听发音」）
      progress.recordCorrect(currentGradeId, orderFocus ? orderFocus.en : '', orderFocus ? orderFocus.cn : '', 'order');
    }
    return true;
  }
  if (seq.length >= orderNorm.length) {
    let pos = -1;
    for (let i = 0; i < orderNorm.length; i++) {
      if (seq[i] !== orderNorm[i]) { pos = i; break; }
    }
    orderWrongPos = pos;
    if (!orderWrongCount) {
      progress.recordWrong(currentGradeId, orderFocus ? orderFocus.en : '', orderFocus ? orderFocus.cn : '', 'order');
    }
    orderWrongCount += 1;
    orderCombo = 0;
  } else {
    orderWrongPos = -1;
  }
  return false;
}

// 下一句（无尽模式：队列走完自动重洗一轮）
function nextOrderSentence() {
  loadOrderSentence(orderIdx + 1);
  markDirty();
}

// 整句在弹框里折行：按实测宽度贪心折（能一行就一行），最多 maxLines 行；
// 最后一行超宽由 drawStaffRow 压缩字距兜底。
function orderDialogLines(sent, maxLines) {
  const toks = orderTokensOf(sent);
  if (!toks.length) return [];
  const max = Math.max(1, maxLines || 2);
  const family = SPELL_FONT || 'sans-serif';
  const gridH = 78;
  const pad = 8;
  const lineGap = (gridH - pad * 2) / 3;
  let fz = lineGap * 2;
  ctx.font = fz + 'px ' + family;
  const xh = (ctx.measureText('x').actualBoundingBoxAscent) || (fz * 0.5);
  fz = Math.min(54, fz * (lineGap / xh));
  ctx.font = fz + 'px ' + family;
  const avail = Math.min(340, W - 50) - 44 - 26;   // 与 drawSpellDialog 的 gridW 同一口径
  function lineW(t) {
    const wd = t.split(/\s+/).filter(function (s) { return s.length; });
    let sum = 0;
    for (let i = 0; i < wd.length; i++) {
      for (let j = 0; j < wd[i].length; j++) sum += ctx.measureText(wd[i][j]).width;
      sum += fz * STAFF_LETTER_GAP_K * Math.max(0, wd[i].length - 1);
    }
    return sum + fz * STAFF_WORD_GAP_K * Math.max(0, wd.length - 1);
  }
  const rows = [];
  let cur = '';
  toks.forEach(function (t) {
    if (!cur) { cur = t; return; }
    const cand = cur + ' ' + t;
    if (rows.length < max - 1 && lineW(cand) > avail) { rows.push(cur); cur = t; }
    else cur = cand;
  });
  if (cur) rows.push(cur);
  return rows;
}

// 绘制「单词连句子」：与单词拼写同一套视觉（暖色背景、四线三格、底部喇叭）
// 候选块是否为这一句的重点词（喇叭读的那个）。只比英文小写，忽略大小写与标点。
function isOrderFocusWord(c) {
  if (!c || !orderFocus || !orderFocus.en) return false;
  const norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z']/g, ''); };
  return norm(c.word) === norm(orderFocus.en);
}

function drawOrder() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  orderBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(orderBackBtn);

  // 顶栏：进度（第几句 / 几个词）+ 连对得分
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = (Math.min(19, W * 0.052)) + 'px sans-serif';
  ctx.fillText('第 ' + (orderIdx + 1) + ' 句 · ' + orderNorm.length + ' 个词', W / 2, 96);
  if (orderCombo > 1) {
    ctx.fillStyle = tone(inkKey('#ff7a18'));
    ctx.font = (Math.min(17, W * 0.046)) + 'px sans-serif';
    ctx.fillText('连对 ' + orderCombo + ' 句 · ' + orderScore + ' 分', W / 2, 120);
  }

  // ---- 作答区：两行英文书写四线三格（像英语作业本）----
  const boxW = Math.min(360, W - 52);
  const pad = 14;
  const lineGap = 21;
  const rowH = lineGap * 3 + pad * 2;
  const rowGap = 8;
  const staffX = W / 2 - boxW / 2;
  const staffY = 132;
  const family = SPELL_FONT || 'sans-serif';

  const seq = orderPicked.map(function (i) { return orderCands[i]; }).filter(Boolean);

  // 以「小写 x 的字高 = 中格高度」校准字号，与拼写页完全一致
  let fz0 = lineGap * 2;
  ctx.font = fz0 + 'px ' + family;
  const xh0 = (ctx.measureText('x').actualBoundingBoxAscent) || (fz0 * 0.5);
  fz0 = fz0 * (lineGap / xh0);

  const availW = boxW - 24;   // 与四线格实际内宽一致（左右各留 12），不再多扣 16px 空气
  function orderLayout(fz) {
    ctx.font = fz + 'px ' + family;
    const wordGap = fz * 0.62;
    const rows = [];
    let cur = [], curW = 0;
    seq.forEach(function (c, k) {
      let w = 0;
      for (let i = 0; i < c.word.length; i++) w += ctx.measureText(c.word[i]).width;
      w += fz * STAFF_LETTER_GAP_K * Math.max(0, c.word.length - 1);
      if (cur.length && curW + wordGap + w > availW) { rows.push({ items: cur, w: curW }); cur = []; curW = 0; }
      curW = cur.length ? curW + wordGap + w : w;
      cur.push({ c: c, k: k, w: w });
    });
    if (cur.length) rows.push({ items: cur, w: curW });
    return { rows: rows, gap: wordGap };
  }

  // 整句需要几行：拿「全部候选词」的宽度和比一次，与填了几个词无关，
  // 这样作答区高度从进入这一句起就是稳定的，不会填到一半突然跳高。
  function orderRowCountOf(fz, words) {
    ctx.font = fz + 'px ' + family;
    const wordGap = fz * 0.62;
    let rows = 1, curW = 0;
    words.forEach(function (wd) {
      let w = 0;
      for (let i = 0; i < wd.length; i++) w += ctx.measureText(wd[i]).width;
      w += fz * STAFF_LETTER_GAP_K * Math.max(0, wd.length - 1);
      if (curW && curW + wordGap + w > availW) { rows += 1; curW = w; }
      else curW = curW ? curW + wordGap + w : w;
    });
    return Math.min(2, Math.max(1, rows));
  }

  let fz = fz0, lay = orderLayout(fz);
  for (let g = 0; g < 14 && lay.rows.length > 2 && fz > 11; g++) { fz -= 2; lay = orderLayout(fz); }
  const rowCount = orderRowCountOf(fz, orderCands.map(function (c) { return c.word; }));
  orderStaffGeom = { x: staffX, y: staffY, w: boxW, h: rowH * rowCount + rowGap * (rowCount - 1), lineGap: lineGap, pad: pad, fz: fz, rows: rowCount, words: [] };

  for (let r = 0; r < rowCount; r++) {
    const ry = staffY + r * (rowH + rowGap);
    ctx.fillStyle = tone(surface(0.98));
    roundRectPath(ctx, staffX, ry, boxW, rowH, 18);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
    roundRectPath(ctx, staffX, ry, boxW, rowH, 18);
    ctx.stroke();
    const innerL = staffX + 10, innerR = staffX + boxW - 10;
    for (let k = 0; k < 4; k++) {
      const ly = ry + pad + k * lineGap;
      ctx.beginPath();
      ctx.moveTo(innerL, ly);
      ctx.lineTo(innerR, ly);
      ctx.lineWidth = (k === 1 || k === 2) ? 1 : 1.5;
      ctx.strokeStyle = tone((k === 1 || k === 2) ? 'rgba(90,150,210,0.35)' : 'rgba(90,150,210,0.6)');
      ctx.stroke();
    }
    const rowInfo = lay.rows[r];
    const baseY = ry + pad + lineGap * 2;      // 基线落在第三条线
    if (!rowInfo) continue;
    let x = W / 2 - rowInfo.w / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    rowInfo.items.forEach(function (it) {
      const wrong = (orderWrongPos === it.k);
      const slotX = x;
      ctx.font = fz + 'px ' + family;
      const letterGap = fz * STAFF_LETTER_GAP_K;
      for (let i = 0; i < it.c.word.length; i++) {
        const aw = ctx.measureText(it.c.word[i]).width;
        ctx.fillStyle = tone(wrong ? '#c0392b' : '#5a2d00');
        ctx.fillText(it.c.word[i], x, baseY);
        x += aw + (i === it.c.word.length - 1 ? 0 : letterGap);
      }
      x += lay.gap;
      orderStaffGeom.words.push({ text: it.c.word, x: slotX, y: baseY, w: it.w, wrong: wrong, row: r });
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  // 一句没写时的引导语
  if (!seq.length) {
    ctx.fillStyle = tone(settings.ink() ? inkSub('#cfcfcf') : '#cfcfcf');
    ctx.font = (Math.min(19, boxW * 0.048)) + 'px ' + family;
    ctx.fillText('点下面的单词，按顺序排成一句话', W / 2, staffY + pad + lineGap * 1.5);
  }

  // ---- 候选词块：宽度随词长（短的窄、长的宽），一行排不下自动换行 ----
  const areaTop = staffY + rowH * rowCount + rowGap * (rowCount - 1) + 18;
  const footTop = CONTENT_BOTTOM - 116;
  const areaBottom = footTop - 14;
  const sideMargin = 18;
  const areaW = W - sideMargin * 2;
  orderRects = [];

  const blkH = 54, blkGap = 10, blkRowGap = 12, innerPad = 16;
  const blkFont = Math.round(blkH * 0.46) + 'px sans-serif';
  ctx.font = blkFont;
  function blkWidth(w) {
    return Math.max(blkH, ctx.measureText(w).width + innerPad * 2);
  }
  const rows2 = [];
  let cur2 = [], curW2 = 0;
  orderCands.forEach(function (c, ci) {
    const bw = blkWidth(c.word);
    if (cur2.length && curW2 + blkGap + bw > areaW) { rows2.push({ items: cur2, w: curW2 }); cur2 = []; curW2 = 0; }
    curW2 = cur2.length ? curW2 + blkGap + bw : bw;
    cur2.push({ ci: ci, bw: bw });
  });
  if (cur2.length) rows2.push({ items: cur2, w: curW2 });

  const totalH2 = rows2.length * blkH + Math.max(0, rows2.length - 1) * blkRowGap;
  let ry2 = areaTop + Math.max(0, (areaBottom - areaTop - totalH2) / 2);
  rows2.forEach(function (row) {
    let rx = W / 2 - row.w / 2;
    row.items.forEach(function (it) {
      const c = orderCands[it.ci];
      ctx.fillStyle = tone(c.selected ? inkCard('rgba(194,65,12,0.16)') : inkCard(LETTER_COLORS[it.ci % LETTER_COLORS.length]));
      roundRectPath(ctx, rx, ry2, it.bw, blkH, 16);
      ctx.fill();
      ctx.lineWidth = inkLineWidth(c.selected ? 5 : 3);
      ctx.strokeStyle = tone(inkText(c.selected ? '#5a2d00' : 'rgba(255,255,255,0.85)'));
      roundRectPath(ctx, rx, ry2, it.bw, blkH, 16);
      ctx.stroke();
      ctx.font = blkFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = tone(inkText(c.selected ? 'rgba(90,45,0,0.5)' : '#5a2d00'));
      ctx.fillText(c.word, rx + it.bw / 2, ry2 + blkH / 2 + 1);
      // 本单元重点词：右上角一颗小橙点（喇叭读的就是它），和普通词块区分开
      if (isOrderFocusWord(c)) {
        // 白圈垫底 + 深棕点：块底色五花八门（橙/红/蓝/绿），只有带白圈才各省色上都看得见
        ctx.beginPath();
        ctx.arc(rx + it.bw - 9, ry2 + 9, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = tone("#ffffff");
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rx + it.bw - 9, ry2 + 9, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = tone(inkTitle('#5a2d00'));
        ctx.fill();
      }
      orderRects.push({ x: rx - 4, y: ry2 - 4, w: it.bw + 8, h: blkH + 8, idx: it.ci });
      rx += it.bw + blkGap;
    });
    ry2 += blkH + blkRowGap;
  });

  // 底部整组压成一行：喇叭 + 「hello · 你好」+ 查看答案（连错三次才出现）。
  // 这个页面用户基本只盯句子，底部留两行纯属浪费，横排一行、整组居中，且全部落在安全区内。
  const spkSize = 72;
  const helpW = 112;
  const gapX = 12;
  const rowY = footTop + Math.round((CONTENT_BOTTOM - footTop - spkSize) / 2);
  const showHelp = orderWrongCount >= 3 && !orderSolved && !orderAnswerOpen;
  const cn2 = String((orderFocus && orderFocus.cn) || '').split(/[；;，,/]/)[0] || '';
  let infoTxt = (orderFocus && orderFocus.en) ? (orderFocus.en + (cn2 ? ' · ' + cn2 : '')) : '';
  // 文字宽了先缩字号（14→11），还不够才截中文，保证一行放得下、不挤到按钮
  let infoFs = 14;
  let infoW = 0;
  if (infoTxt) {
    const room = W - 32 - spkSize - gapX - (showHelp ? helpW + gapX : 0);
    ctx.font = infoFs + 'px sans-serif';
    infoW = measureTextCached(infoTxt);
    while (infoFs > 11 && infoW > room) {
      infoFs -= 1;
      ctx.font = infoFs + 'px sans-serif';
      infoW = measureTextCached(infoTxt);
    }
    const minLen = (orderFocus.en || '').length + 1;
    while (infoTxt.length > minLen && infoW > room) {
      infoTxt = infoTxt.slice(0, -1);
      infoW = measureTextCached(infoTxt);
    }
  }
  const groupW = spkSize + (infoTxt ? gapX + infoW : 0) + (showHelp ? gapX + helpW : 0);
  const gx = Math.max(16, W / 2 - groupW / 2);
  const rowCy = rowY + spkSize / 2;
  orderSpkBtn = { x: gx, y: rowY, w: spkSize, h: spkSize };
  drawSpeaker(orderSpkBtn);
  if (infoTxt) {
    ctx.font = infoFs + 'px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tone(inkSub('#a06a33'));
    ctx.fillText(infoTxt, gx + spkSize + gapX, rowCy);
  }
  orderHelpBtn = null;
  if (showHelp) {
    const hb = { x: gx + spkSize + (infoTxt ? gapX + infoW : 0) + gapX, y: rowY, w: helpW, h: spkSize };
    orderHelpBtn = hb;
    ctx.fillStyle = tone('#ffffff');
    roundRectPath(ctx, hb.x, hb.y, hb.w, hb.h, 18);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = tone(inkKey('#ff7a18'));
    roundRectPath(ctx, hb.x, hb.y, hb.w, hb.h, 18);
    ctx.stroke();
    ctx.fillStyle = tone(inkText('#ff7a18'));
    ctx.font = '21px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('查看答案', hb.x + hb.w / 2, hb.y + hb.h / 2);
  }

  // 排对 → 复用拼写弹框（整句折两行写进四线格）
  if (orderSolved) {
    drawSpellDialog({
      title: '排对啦！',
      lines: orderDialogLines(orderSentence, 2),
      meaning: orderFocus
        ? (String(orderFocus.cn || '').split(/[；;，,/]/)[0] || orderFocus.en).slice(0, 10)
        : '',
      nextLabel: '下一句'
    });
  }

  // 连错三次 → 弹框看答案（不动作答区，关掉继续自己拼）
  if (orderAnswerOpen && !orderSolved) {
    drawSpellDialog({
      title: '这就是答案',
      lines: orderDialogLines(orderSentence, 2),
      meaning: orderFocus
        ? (String(orderFocus.cn || '').split(/[；;，,/]/)[0] || orderFocus.en).slice(0, 10)
        : '',
      nextLabel: '继续拼'
    });
  }
}

// ============ 字母连连（link）============
// 玩法：从章节词库抽词，把每个词的字母按「横 / 竖 / 一次转弯的 L 形」路径摆进 N×N 网格，
// 剩余格子填干扰字母；玩家按住拖动经过上下左右相邻的格子，松手时把路径字母拼成字符串，
// 命中未找到的目标词即判定连对（正向、反向都算，允许从词尾往回连）。
// 字母版本：返回键右侧按钮可在「大写版 A~Z」与「小写英文版 a~z」间切换，
// 只改网格字母（含干扰字母）的显示形态与连对弹框里的单词；
// 内部 linkGrid 恒为大写、判定恒转小写比较，底部中文提示始终显示中文。

// 路径生成算法抽到 utils/link.js（纯函数，不依赖平台 API，可单独校验）

// 进入「字母连连」：抽词 → 放置路径 → 填干扰字母 → 计算网格坐标
function startLink(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  linkChapterName = ch ? chapterLabelEn(ch) : '';
  const words = getChapterWordsPlain(chapterId).filter((w) =>
    /^[a-z]+$/i.test(w.en) && w.en.length >= 2 && w.en.length <= LINK_MAX_WORD_LEN
  );
  if (words.length === 0) { state = 'spellMode'; return; }

  // 与对对碰一致：若此前分包下载失败选了「仍要进入」，这里静默补下载
  if (!isGradeReady(currentGradeId)) loadGradeAudio(currentGradeId);

  const cols = LINK_GRID_COLS;
  const rows = LINK_GRID_ROWS;
  linkCols = cols;
  linkRows = rows;
  linkGrid = new Array(cols * rows).fill('');
  const occupied = new Set();
  linkTargets = [];

  // 目标词数量按单词长度动态决定：短词多放、长词少放。
  // 收手条件 = 已占用格数达到网格容量的 LINK_FILL_RATIO（其余留作干扰字母），
  // 同时保证不少于 LINK_WORD_MIN 个、不多于 LINK_WORD_MAX 个；
  // 后期网格拥挤时个别词放不下会自动跳过，用后面的候选补上。
  const cellBudget = Math.round(cols * rows * LINK_FILL_RATIO);
  const candidates = shuffled(words);
  // 候选上限跟随章节实际词数（大章节不因固定次数被截断），但设 120 封顶防极端耗时
  const maxTries = Math.min(candidates.length, 120);
  let tries = 0;
  for (const w of candidates) {
    if (linkTargets.length >= LINK_WORD_MAX) break;
    if (linkTargets.length >= LINK_WORD_MIN && occupied.size >= cellBudget) break;
    if (++tries > maxTries) break;
    const upper = w.en.toUpperCase();
    const path = linkBuildPath(cols, rows, upper.length, occupied);
    if (!path) continue;                         // 放不下就跳过该词
    for (let k = 0; k < upper.length; k++) linkGrid[path[k]] = upper[k];
    path.forEach((i) => occupied.add(i));
    linkTargets.push({ en: w.en.toLowerCase(), cn: w.cn || '', found: false, cells: [] });
  }
  if (linkTargets.length === 0) { state = 'spellMode'; return; }

  // 干扰字母：七成取自目标词字母池（更像真词），三成取随机字母
  const pool = linkTargets.map((t) => t.en.toUpperCase()).join('').split('');
  for (let i = 0; i < linkGrid.length; i++) {
    if (linkGrid[i]) continue;
    linkGrid[i] = (pool.length && Math.random() < 0.7)
      ? pool[Math.floor(Math.random() * pool.length)]
      : LETTERS[Math.floor(Math.random() * LETTERS.length)];
  }

  // 网格布局：rows 行 × cols 列（行数比列数多），底部为释义列表预留固定空间；
  // 格子同时受可用宽、高约束，行再加多也不会把中文挤出屏幕（超出部分可滑动）。
  const padX = 16;
  const gap = 6;
  const gridTop = Math.max(Math.round(H * 0.195), META_Y + 18);   // 副标/章节名三行紧排，网格紧接章节名（原 0.22 会在标题下空出约 80px）
  const bottomReserve = Math.min(120, H * 0.20);
  const availW = W - padX * 2;
  const availH = Math.max(120, H - gridTop - bottomReserve - 12);
  const cell = Math.max(24, Math.min(
    (availW - gap * (cols - 1)) / cols,
    (availH - gap * (rows - 1)) / rows
  ));
  const gridW = cols * cell + gap * (cols - 1);
  const gridX = W / 2 - gridW / 2;
  linkCellRects = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      linkCellRects.push({
        x: gridX + c * (cell + gap),
        y: gridTop + r * (cell + gap),
        w: cell, h: cell
      });
    }
  }

  linkPath = [];
  linkDragging = false;
  linkLastPoint = null;
  linkListScrollY = 0;
  linkListDragging = false;
  linkListLastY = null;
  linkSolved = false;
  linkDone = false;
  linkMsg = '';
  linkMsgTimer = 0;
  state = 'link';
}

function linkCellIndexAt(px, py) {
  // 向外放宽 3px：手指划过格子间隙时不中断连线（间隙本身只有 6px）
  const PAD = 3;
  for (let i = 0; i < linkCellRects.length; i++) {
    const r = linkCellRects[i];
    if (px >= r.x - PAD && px <= r.x + r.w + PAD &&
        py >= r.y - PAD && py <= r.y + r.h + PAD) return i;
  }
  return -1;
}

// 只允许上下左右相邻，不允许斜连
function linkAdjacent(a, b) {
  const ra = Math.floor(a / linkCols), ca = a % linkCols;
  const rb = Math.floor(b / linkCols), cb = b % linkCols;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

function linkExtendPath(idx) {
  if (linkPath.length === 0) { linkPath.push(idx); return; }
  const last = linkPath[linkPath.length - 1];
  if (idx === last) return;
  if (linkPath.length >= 2 && idx === linkPath[linkPath.length - 2]) {
    linkPath.pop();                            // 往回划 = 撤销上一格
    return;
  }
  if (linkPath.indexOf(idx) >= 0) return;     // 路径不自交
  if (linkAdjacent(last, idx)) linkPath.push(idx);
}

// 松手结算：路径字母拼成单词，命中未找到的目标词则连对
function resolveLinkPath() {
  const cells = linkPath.slice();
  linkPath = [];
  if (cells.length < 2) return;
  const s = cells.map((i) => linkGrid[i]).join('').toLowerCase();
  const rev = s.split('').reverse().join('');
  const t = linkTargets.find((x) => !x.found && (x.en === s || x.en === rev));
  if (!t) {
    linkMsg = '再试试';
    linkMsgTimer = 1100;
    return;
  }
  progress.recordCorrect(currentGradeId, t.en, t.cn, 'link');   // 记录一次正确作答
  t.found = true;
  t.cells = cells;
  // 连对后列表会重排（未找到的顶到前面），顺手回到顶部，省掉一次手动滑回
  linkListScrollY = 0;
  linkFoundWord = t.en;
  linkFoundCn = t.cn;
  linkSolved = true;
  linkDone = linkTargets.every((x) => x.found);
  speakWord(t.en);                             // 连对即播一遍真实发音
}

function drawLink() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  linkBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(linkBackBtn);

  // 返回键右侧：字母版本切换（原置右上角会与微信系统胶囊按钮重合，故移到左上与返回键相邻）。只改网格字母显示（大写 A~Z / 小写 a~z），
  // 底部中文提示与连线判定都不受影响；切换后不重置本局进度，可随时来回切。
  linkCaseBtn = { x: 14 + 52 + 8, y: 14, w: 84, h: 40 };  // 返回键（x:14,w:52）右侧 8px，避开微信右上角胶囊
  const cb = linkCaseBtn;
  ctx.fillStyle = tone(linkLowercase ? 'rgba(255,204,128,0.95)' : surface(0.95));
  roundRectPath(ctx, cb.x, cb.y, cb.w, cb.h, 10);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = tone('rgba(90,45,0,0.22)');
  roundRectPath(ctx, cb.x, cb.y, cb.w, cb.h, 10);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = '17px ' + (SPELL_FONT || 'sans-serif');
  ctx.fillText(linkLowercase ? 'aa' : 'Aa', cb.x + cb.w * 0.26, cb.y + cb.h / 2);
  ctx.font = '13px sans-serif';
  ctx.fillText(linkLowercase ? '小写版' : '大写版', cb.x + cb.w * 0.68, cb.y + cb.h / 2);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('连一连', W / 2 + 30, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText('拖动连成单词 · 横 / 竖 / 转弯 · 释义可滑动', W / 2 + 30, SUB_Y);
  // 连错提示与章节名共用该行，避免文字叠在一起
  if (linkMsgTimer > 0 && linkMsg) {
    ctx.fillStyle = tone(inkText('#c85a0c'));
    ctx.font = '' + TYPE_T2 + 'px sans-serif';
    ctx.fillText(linkMsg, W / 2 + 30, META_Y);
  } else if (linkChapterName) {
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText(linkChapterName, W / 2 + 30, META_Y);
  }

  const cellW = linkCellRects.length ? linkCellRects[0].w : 40;
  const radius = Math.min(12, cellW * 0.22);

  // 画一条路径连线（已找到的用浅绿，正在拖的用橙色）
  function drawPathLine(cells, color) {
    if (!cells || cells.length < 2) return;
    ctx.beginPath();
    cells.forEach((idx, k) => {
      const r = linkCellRects[idx];
      if (!r) return;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      if (k === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.lineWidth = Math.max(8, cellW * 0.24);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tone(color);
    ctx.stroke();
  }

  const foundSet = new Set();
  linkTargets.forEach((t) => { if (t.found) t.cells.forEach((i) => foundSet.add(i)); });
  const pathSet = new Set(linkPath);

  // 1) 格子底色与边框
  // 黑白模式：白 / 浅绿 / 浅橙转灰后是 218 / 195 / 190，三个几乎贴在一起，「已连过」和
  // 「正在连」都看不出来。改用纸白 / 浅墨 / 中墨三档明度，靠深浅区分状态。
  const INK_CELL = { normal: '#ffffff', found: '#d9d9d9', path: '#c2c2c2' };
  linkCellRects.forEach((r, i) => {
    let fill = '#ffffff';
    if (foundSet.has(i)) fill = '#c8e6c9';
    if (pathSet.has(i)) fill = '#ffcc80';
    if (settings.ink()) {
      fill = pathSet.has(i) ? INK_CELL.path : (foundSet.has(i) ? INK_CELL.found : INK_CELL.normal);
    }
    ctx.fillStyle = tone(fill);
    roundRectPath(ctx, r.x, r.y, r.w, r.h, radius);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tone(foundSet.has(i) ? '#2e7d32'
      : (pathSet.has(i) ? '#ff7a18' : 'rgba(120,80,40,0.18)'));
    roundRectPath(ctx, r.x, r.y, r.w, r.h, radius);
    ctx.stroke();
  });

  // 2) 连线（在格子之上、字母之下）
  linkTargets.forEach((t) => { if (t.found) drawPathLine(t.cells, 'rgba(56,142,60,0.45)'); });
  drawPathLine(linkPath, 'rgba(255,122,24,0.45)');

  // 3) 字母：linkGrid 内部一律存大写，这里只按当前版本决定显示形态
  ctx.font = '' + Math.min(30, cellW * 0.56) + 'px ' + (SPELL_FONT || 'sans-serif');
  ctx.fillStyle = tone(inkText('#5a2d00'));
  linkCellRects.forEach((r, i) => {
    const ch = linkLowercase ? linkGrid[i].toLowerCase() : linkGrid[i];
    ctx.fillText(ch, r.x + r.w / 2, r.y + r.h / 2);
  });

  // 4) 底部目标词提示：仍为 2 列、每行几个与文案截断逻辑不变，但按「未找到在前、
  //    已找到沉底」动态排序，让用户视线固定在最上面几行，尽量少滑动。
  //    词数按词长动态变化，行高/字号跟着自适应，尽量让全部中文一屏放下；
  //    仅这一块区域可上下拖动（网格区拖动作连线），真放不下时才「滑出来」。
  const lastCell = linkCellRects[linkCellRects.length - 1];
  linkListTop = (lastCell ? lastCell.y + cellW + 12 : Math.round(H * 0.70));
  linkListBottom = CONTENT_BOTTOM - 12;
  const listCols = 2;
  const listColW = (W - 32) / listCols;
  const listH = Math.max(0, linkListBottom - linkListTop);
  const listRows = Math.max(1, Math.ceil(linkTargets.length / listCols));
  const listRowH = Math.max(24, Math.min(34, listH / listRows));
  const listFont = Math.max(13, Math.min(19, W * 0.048, listRowH * 0.62));
  linkListContentH = listRows * listRowH;

  const linkMaxScroll = Math.max(0, linkListContentH - listH);
  if (linkListScrollY < 0) linkListScrollY = 0;
  if (linkListScrollY > linkMaxScroll) linkListScrollY = linkMaxScroll;

  // 需要滚动时给释义区一块浅底，提示「这一块可以上下滑」（纸色底上白 0.22 看不出，黑白模式改浅墨）
  if (linkMaxScroll > 0 && listH > 0) {
    ctx.fillStyle = tone(settings.ink() ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.22)');
    roundRectPath(ctx, 8, linkListTop, W - 16, listH, 10);
    ctx.fill();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, linkListTop, W, listH);
  ctx.clip();
  ctx.font = listFont + 'px sans-serif';
  // 动态排序：未找到的顶到前面，连对过的自动沉到末尾。
  // 只改显示顺序，不动 linkTargets 原数组（结算与已找到连线仍按原数组）。
  const shownTargets = linkTargets
    .filter((t) => !t.found)
    .concat(linkTargets.filter((t) => t.found));
  linkTargetSpeakers = [];
  shownTargets.forEach((t, i) => {
    const col = i % listCols;
    const cellX = 16 + col * listColW;
    const cy = linkListTop + Math.floor(i / listCols) * listRowH + listRowH / 2 - linkListScrollY;
    // 每行右侧一个小喇叭：点击念该词英文，补上「先听音再连线」的输入环节。
    const spR = Math.min(13, listRowH * 0.36);
    const spX = cellX + listColW - spR - 6;
    linkTargetSpeakers.push({ rect: { x: spX - spR, y: cy - spR, w: spR * 2, h: spR * 2 }, word: t.en });
    // 小喇叭：黑白下橙色转灰落在 120，压在纸底上不够醒目，改成墨块反白
    ctx.fillStyle = tone(t.found ? 'rgba(46,125,50,0.55)' : inkKey('#ff7a18'));
    ctx.beginPath();
    ctx.arc(spX, cy, spR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tone('#ffffff');
    const bw = spR * 0.5, bh = spR * 0.62;
    ctx.fillRect(spX - spR * 0.62, cy - bh / 2, bw * 0.6, bh);
    ctx.beginPath();
    ctx.moveTo(spX - spR * 0.62 + bw * 0.6, cy - bh / 2);
    ctx.lineTo(spX - spR * 0.62 + bw * 1.2, cy - bh * 0.85);
    ctx.lineTo(spX - spR * 0.62 + bw * 1.2, cy + bh * 0.85);
    ctx.lineTo(spX - spR * 0.62 + bw * 0.6, cy + bh / 2);
    ctx.closePath();
    ctx.fill();
    // 文字占据喇叭左侧空间，截断到 5 字避免重叠；连对后仍显示中文并打勾。
    ctx.fillStyle = tone(t.found ? inkSubSoft('#2e7d32') : inkText('#8a5a2b'));
    const hint = String(t.cn || t.en).slice(0, 5);
    const textCx = cellX + (listColW - spR * 2 - 12) / 2;
    ctx.fillText(t.found ? '✓' + hint : hint + '（' + t.en.length + '）', textCx, cy);
  });
  ctx.restore();

  // 内容超出可视区时画细滚动条，提示「还能往下滑」
  if (linkMaxScroll > 0 && listH > 0) {
    const barH = Math.max(24, listH * listH / linkListContentH);
    const barY = linkListTop + (listH - barH) * (linkListScrollY / linkMaxScroll);
    ctx.fillStyle = tone('rgba(120,80,40,0.28)');
    roundRectPath(ctx, W - 7, barY, 3, barH, 2);
    ctx.fill();
  }

  // 全部找齐后的完成态（弹框关闭后显示）
  if (linkDone && !linkSolved) {
    ctx.fillStyle = tone('rgba(0,0,0,0.45)');
    ctx.fillRect(0, 0, W, H);
    const cw = Math.min(320, W - 50), chh = 180;
    const cx = W / 2 - cw / 2, cy = H / 2 - chh / 2;
    ctx.fillStyle = tone('#ffffff');
    roundRectPath(ctx, cx, cy, cw, chh, 24);
    ctx.fill();
    ctx.fillStyle = tone(inkText('#2e7d32'));
    ctx.font = '32px sans-serif';
    ctx.fillText('全部找齐！', W / 2, cy + 66);
    ctx.fillStyle = tone(inkSub('#8a5a2b'));
    ctx.font = '22px sans-serif';
    ctx.fillText('点击任意处返回', W / 2, cy + 124);
  }

  // 连对弹框：复用拼写练习的弹框，仅标题 / 内容 / 按钮文案不同。
  // 弹框里的单词跟随当前字母版本显示（大写版 CAT / 小写版 cat），
  // 发音仍按词库原始小写 en 查找音频文件。
  if (linkSolved) {
    drawSpellDialog({
      title: '连对啦！',
      word: linkLowercase ? linkFoundWord.toLowerCase() : linkFoundWord.toUpperCase(),
      meaning: linkFoundCn,
      nextLabel: '继续'
    });
  }
}

// 画一条四线三格，并把一行字母居中写进格子（baseline 对齐第 3 条线）。
//   一律等距排开，不做音图块隔离（结果弹框不分块、不点、不换色）。
// 四线格里的排字口径：词内字距只留一点点（近乎自然排字），词与词之间才明显拉开。
// 两个比例都乘字号；改这里会同时影响作答区与答案弹框，保证两处看起来是同一套。
const STAFF_LETTER_GAP_K = 0.015;   // 词内字距（原来是 0.10，整句被均匀撑开显得松散）
const STAFF_WORD_GAP_K = 0.36;      // 词间间隔（弹框用；作答区另有大一档）

function drawStaffRow(x, y, w, h, text, color) {
  const pad = 8;
  const lineGap = (h - pad * 2) / 3;
  lastStaffGeom = { x: x, y: y, w: w, h: h, pad: pad, lineGap: lineGap };
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = tone('rgba(90,150,210,0.45)');
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.stroke();
  for (let k = 0; k < 4; k++) {
    const ly = y + pad + k * lineGap;
    ctx.beginPath();
    ctx.moveTo(x + 10, ly);
    ctx.lineTo(x + w - 10, ly);
    ctx.lineWidth = (k === 1 || k === 2) ? 1 : 1.4;
    ctx.strokeStyle = tone((k === 1 || k === 2) ? 'rgba(90,150,210,0.26)' : 'rgba(90,150,210,0.50)');
    ctx.stroke();
  }

  const t = String(text || '');
  if (!t) return;
  const family = SPELL_FONT || 'sans-serif';
  // 先用 x 的实际字高校准：让 x-height 正好等于中格高度
  let fz = lineGap * 2;
  ctx.font = fz + 'px ' + family;
  const xh = (ctx.measureText('x').actualBoundingBoxAscent) || (fz * 0.5);
  fz = Math.min(54, fz * (lineGap / xh));

  // 按词切：词内紧排、词间留气口，空格本身不画；所有字母共用一条字符基线，不会上下错行。
  const words = t.split(/s+/).filter(function (s) { return s.length; });
  const glyphs = [];
  let lettersW = 0;
  for (let wi = 0; wi < words.length; wi++) {
    const wd = words[wi];
    for (let i = 0; i < wd.length; i++) {
      ctx.font = fz + 'px ' + family;
      const aw = ctx.measureText(wd[i]).width;
      glyphs.push(aw);
      lettersW += aw;
    }
  }
  const nInner = Math.max(0, glyphs.length - words.length);
  const nWord = Math.max(0, words.length - 1);
  let innerGap = fz * STAFF_LETTER_GAP_K;
  let wordGap = fz * STAFF_WORD_GAP_K;
  const avail = w - 26;
  const gapsW = innerGap * nInner + wordGap * nWord;
  if (gapsW > 0 && lettersW + gapsW > avail) {
    const k = Math.max(0, (avail - lettersW) / gapsW);
    innerGap *= k;
    wordGap *= k;
  }
  const totalW = lettersW + innerGap * nInner + wordGap * nWord;

  ctx.font = fz + 'px ' + family;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // baseline 对齐第 3 条线（lineY[2]）：中格放 x-height，上伸字母进上格、下伸字母进下格；
  // 曾经的 3 * lineGap 是第 4 条线（格子最下面），整行字会贴底，已修正。
  const baseY = y + pad + 2 * lineGap;
  let cx = x + w / 2 - totalW / 2;
  let gi = 0;
  for (let wi = 0; wi < words.length; wi++) {
    const wd = words[wi];
    for (let i = 0; i < wd.length; i++) {
      ctx.fillStyle = tone(color);
      ctx.fillText(wd[i], cx, baseY);
      cx += glyphs[gi];
      gi += 1;
      if (i === wd.length - 1) {
        if (wi < words.length - 1) cx += wordGap;
      } else {
        cx += innerGap;
      }
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

// 答对后的弹框：显示单词与中文释义，附“下一个”按钮
// opts 可选：{title, word, meaning, nextLabel}，不传时保持拼写练习原行为
// 拼对弹框里例句的排版：20px 最多两行，真遇到更长的先降到 18px，仍超才截到两行。
// 抽成函数是为了让 tools/check_sentences.js 能直接问「这句在弹框里几行」，
// 不必再复制一份算法（两处算法一分叉，几何断言就失效了）。
function dialogSentLayout(word) {
  const cardW = Math.min(340, W - 50);
  const gridW = cardW - 44;
  const sentText = sentenceOf(currentGradeId, word);
  let fs = 20;
  let lines = sentText ? wrapLines(sentText, gridW, 20) : [];
  if (lines.length > 2) {
    fs = 18;
    lines = wrapLines(sentText, gridW, 18);
  }
  if (lines.length > 2) lines = lines.slice(0, 2);
  return { text: sentText, fs: fs, lines: lines, cardW: cardW, gridW: gridW };
}

function drawSpellDialog(opts) {
  const o = opts || {};
  const word = (o.word !== undefined) ? o.word : spellWord;
  const meaning = (o.meaning !== undefined) ? o.meaning : spellMeaning;
  const title = o.title || '拼对啦！';
  const nextLabel = o.nextLabel || '下一个';
  ctx.fillStyle = tone('rgba(0,0,0,0.45)');
  ctx.fillRect(0, 0, W, H);

  // o.lines 给「单词连句子」用：整句分两行写进四线格；不传则仍是原来的一行
  const staffLines = (o.lines && o.lines.length) ? o.lines.slice() : [word];
  const lay = dialogSentLayout(word);
  const sentText = lay.text;
  const sentFs = lay.fs;
  const sentLines = lay.lines;
  const cardW = lay.cardW;
  const gridH = 78;
  const gridGapV = 10;
  const staffBlockH = staffLines.length * gridH + (staffLines.length - 1) * gridGapV;
  const gridW = lay.gridW;
  const cardH = (sentText ? (sentLines.length > 1 ? 392 : 364) : 336) + (staffBlockH - gridH);
  const cardX = W / 2 - cardW / 2;
  const cardY = H / 2 - cardH / 2;
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkText('#2e7d32'));
  ctx.font = '30px sans-serif';
  ctx.fillText(title, W / 2, cardY + 42);

  const gridX = cardX + 22;
  // 原来的单格样式：一个四线三格放正确单词，下面释义，再下面两个按钮。
  // 孩子拼错的过程不在这里回放。
  staffLines.forEach(function (ln, k) {
    drawStaffRow(gridX, cardY + 90 + k * (gridH + gridGapV), gridW, gridH, ln, inkText('#5a2d00'));
  });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 中文压到格框下方 40px：四线格的基线在第三条线上，down-stroke（g / y / p）往下
  // 还要走十来像素，原来 194 只有 26px 的净空，goodbye 这类词会顶到中文字头上。
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = '24px sans-serif';
  ctx.fillText(meaning, W / 2, cardY + 90 + staffBlockH + 40);

  // 例句：贴着中文下面，字号比中文小一档，颜色随正文棕
  if (sentLines.length) {
    ctx.font = sentFs + 'px sans-serif';
    ctx.fillStyle = tone(inkSubSoft('#6b4a2a'));
    const baseY = 90 + staffBlockH + (sentLines.length > 1 ? 78 : 76);
    sentLines.forEach((ln, k) => ctx.fillText(ln, W / 2, cardY + baseY + k * 26));
  }

  // 底部两个并排按钮：左“听发音”（白底橙框），右“下一个”（橙底白字）
  const btnH = 64;
  const btnY = cardY + cardH - 84;
  const gap = 14;
  const totalW = cardW - 80;
  const btnW = (totalW - gap) / 2;
  const leftX = W / 2 - totalW / 2;
  const rightX = leftX + btnW + gap;

  // 左侧：听发音（两种模式都可用，弹框里再听一遍真实发音）
  spellDialogSpeakBtn = { x: leftX, y: btnY, w: btnW, h: btnH };
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, leftX, btnY, btnW, btnH, 18);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, leftX, btnY, btnW, btnH, 18);
  ctx.stroke();
  ctx.fillStyle = tone(inkText('#ff7a18'));
  ctx.font = '28px sans-serif';
  ctx.fillText('听发音', leftX + btnW / 2, btnY + btnH / 2);

  // 右侧：下一个
  spellNextBtn = { x: rightX, y: btnY, w: btnW, h: btnH };
  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, rightX, btnY, btnW, btnH, 18);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.font = '28px sans-serif';
  ctx.fillText(nextLabel, rightX + btnW / 2, btnY + btnH / 2);
}

// 绘制耗时统计：draw() 每次结算，供 __debug.drawStats() 读取
const drawStat = { last: 0, max: 0, sum: 0, n: 0 };
let _drawT0 = 0;

function draw() {
  _drawT0 = nowMs();
  if (state === 'nav') drawNav();
  else if (state === 'playing') drawPlaying();
  else if (state === 'dotMode') drawDot();
  else if (state === 'ballMode') drawBall();
  else if (state === 'ballConfig') drawBallConfig();
  else if (state === 'confirmExit') { if (lastMode === 'dot') drawDot(); else if (lastMode === 'ball') drawBall(); else drawPlaying(); drawExitConfirm(); }
  else if (state === 'gameover') drawGameOver();
  else if (state === 'grade') drawGrade();
  else if (state === 'loading') drawLoading();
  else if (state === 'loadFail') drawLoadFail();
  else if (state === 'chapter') drawChapter();
  else if (state === 'spellMode') drawSpellMode();
  else if (state === 'spellConfig') drawSpellConfig();
  else if (state === 'dotConfig') drawDotConfig();
  else if (state === 'spell') drawSpell();
  else if (state === 'order') drawOrder();
  else if (state === 'wordList') drawWordList();
  else if (state === 'flash') drawFlash();
  else if (state === 'match') drawMatch();
  else if (state === 'link') drawLink();
  else if (state === 'dictation') drawDictation();
  else if (state === 'meaning') drawMeaning();
  else if (state === 'progress') drawProgress();
  else if (state === 'today') drawToday();
  else if (state === 'settings') drawSettings();
  else if (state === 'audioPack') drawAudioPack();
  else if (state === 'report') drawReport();
  else if (state === 'settle') drawSettle();
  else if (state === 'minpair') drawMinPair();
  else if (state === 'lexicon') { drawLexicon(); drawLexSentPanel(); }
  if (tbPanel) drawTextbookPanel();         // 词库版本面板：盖在首页/设置页之上
  if (promoOpen) drawWxPromo();              // 网页版引流弹窗，盖在当前页之上
  if (toastUntil > nowMs()) drawToast();   // 轻提示浮在所有页面之上
  // 记录「这份命中区属于哪个状态」：各页的按钮矩形都是在 draw 里写出来的，
  // 触摸前用它保证「即将点到的矩形确实属于当前页」，见 onTouchStart 开头的补画逻辑。
  layoutState = state;
  // 单帧绘制耗时打点（供 __debug.drawStats 读取）：滚动词典或拼词时看 max 就知道卡在哪
  const _cost = nowMs() - _drawT0;
  drawStat.last = Math.round(_cost * 100) / 100;
  drawStat.sum += _cost;
  drawStat.n += 1;
  if (_cost > drawStat.max) drawStat.max = Math.round(_cost * 100) / 100;
}

// ============ 单词听写（dictation）============
// 与拼单词的其它练习同级，位于模式选择页第 6 张卡。
// 屏幕始终给出中文释义作题目，英文默认遮住（点卡片揭晓）；
// 四种模式只决定「发音内容与顺序」：cn=中文→英文，en=只英文，both=英文→中文，cnOnly=只中文。
// 到点自动翻下一个词并循环；上一个/下一个/暂停由玩家随时干预，手动操作后重新计时。

function startDictation(chapterId) {
  const ch = SPELL_CHAPTERS.find((c) => c.id === chapterId);
  dictChapterName = ch ? chapterLabelEn(ch) : '';
  dictWords = shuffled(getChapterWordsPlain(chapterId));   // 已按英文去重、打乱顺序，避免按书本章节顺序背出
  if (!dictWords.length) { state = 'spellMode'; return; }
  if (!isGradeReady(currentGradeId)) loadGradeAudio(currentGradeId); // 静默补下载音频分包
  dictIndex = 0;
  dictTimerMs = DICT_INTERVALS[dictIntervalIdx];
  dictPlaying = true;
  dictLoadAnswer();
  dictQuizOpen = false;
  state = 'dictation';
  dictPlayCurrent();  // 在点击手势链内播第一词，满足 iOS 首次发音解锁要求
}

// 该题是否可用「字母块作答」：仅纯字母、长度 2~10 的单词；短语/超长词降级为「揭晓+自评」。
function dictCanAnswer(word) {
  return /^[a-z]+$/i.test(word) && word.length >= 2 && word.length <= 10;
}

// 载入当前词的作答字母块（打乱的字母，无干扰项；听写重点在「听音拼写」而非辨形干扰）。
function dictLoadAnswer() {
  const w = dictWords[dictIndex];
  dictAnswerTiles = [];
  dictAnswerOrder = [];
  dictSolved = false;
  dictShowEn = false;
  dictWrongPos = -1;
  dictWrongRecorded = false;
  if (!w || !dictCanAnswer(w.en)) return;
  const letters = w.en.toLowerCase().split('');
  shuffled(letters).forEach((ch, idx) => {
    dictAnswerTiles.push({ ch, idx, selected: false });
  });
}

// 按当前模式构造发音序列并播放
function dictPlayCurrent() {
  const w = dictWords[dictIndex];
  if (!w) return;
  speakSequence(buildDictParts(dictMode, w.en), DICT_GAP_MS);
}

// 点击作答字母块：与拼写页一致，选中追加、再点取消；拼对判对并播发音，拼错纠错+记错词。
function dictTapTile(idx) {
  const tile = dictAnswerTiles[idx];
  if (!tile || dictSolved) return;
  if (tile.selected) {
    const oi = dictAnswerOrder.indexOf(idx);
    if (oi >= 0) dictAnswerOrder.splice(oi, 1);
    tile.selected = false;
  } else {
    tile.selected = true;
    dictAnswerOrder.push(idx);
  }
  const w = dictWords[dictIndex];
  if (!w) return;
  const target = w.en.toLowerCase();
  const input = dictAnswerOrder.map((i) => dictAnswerTiles[i].ch).join('');
  if (input === target) {
    dictSolved = true;
    dictWrongPos = -1;
    dictShowEn = true;
    progress.recordCorrect(currentGradeId, w.en, w.cn, 'dictation');
    speakWord(w.en);
  } else if (input.length === target.length) {
    let pos = -1;
    for (let i = 0; i < input.length; i++) { if (input[i] !== target[i]) { pos = i; break; } }
    if (!dictWrongRecorded) {
      dictWrongRecorded = true;
      progress.recordWrong(currentGradeId, w.en, w.cn, 'dictation');
    }
    if (pos !== dictWrongPos) { dictWrongPos = pos; announceLetter(target[pos], 500, () => state === 'dictation' && !dictQuizOpen); }
  } else {
    dictWrongPos = -1;
  }
}

// delta=1 下一个、-1 上一个、0 重播当前；到头/到尾循环
function dictGoto(delta) {
  const n = dictWords.length;
  if (!n) return;
  dictIndex = wrapIndex(dictIndex, delta, n);
  dictTimerMs = DICT_INTERVALS[dictIntervalIdx];  // 手动切换后重新计时
  dictLoadAnswer();
  dictQuizOpen = false;
  dictPlayCurrent();
}

// 听写页通用小按钮
function dictDrawButton(rect, label, active, size) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(active ? inkCard('#ff7a18') : surface(0.95));
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.fill();
  // 黑白下选中 / 未选都是纸白底，只能靠边框粗细和文字深浅区分
  ctx.lineWidth = settings.ink() ? (active ? 2.6 : 1.1) : 2;
  ctx.strokeStyle = tone(active ? inkText('rgba(255,255,255,0.72)') : 'rgba(255,122,24,0.45)');
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, CARD_R_SM);
  ctx.stroke();
  ctx.fillStyle = tone(active ? inkText('#ffffff') : inkSub('#8a5a2b'));
  ctx.font = '' + (size || 16) + 'px sans-serif';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2);
}

// 听写输入框内按「英文书写规范」绘制字母串：与中文拼单词输入框同款——
// 用小写 x 的实际字高校准字号使 x-height 等于中格高度，以书写基线对齐，字母紧凑连续。
// wrongPos>=0 时该位置标红；baselineY 为四线格基线，lineGap 为中格高度。
function drawDictWritingText(text, centerX, baselineY, lineGap, wrongPos, color) {
  const family = SPELL_FONT || 'sans-serif';
  let fz = lineGap * 2;
  ctx.font = fz + 'px ' + family;
  const xh = ctx.measureText('x').actualBoundingBoxAscent || (fz * 0.5);
  fz = fz * (lineGap / xh);
  ctx.font = fz + 'px ' + family;
  ctx.textBaseline = 'alphabetic';
  const stepGap = fz * 0.12;
  const adv = [];
  let totalW = 0;
  for (let i = 0; i < text.length; i++) {
    const cw = measureTextCached(text[i]);
    adv.push(cw);
    totalW += cw + (i < text.length - 1 ? stepGap : 0);
  }
  let x = centerX - totalW / 2;
  for (let i = 0; i < text.length; i++) {
    ctx.fillStyle = tone((i === wrongPos) ? '#c0392b' : color);
    ctx.fillText(text[i], x + adv[i] / 2, baselineY);
    x += adv[i] + stepGap;
  }
  ctx.textBaseline = 'middle'; // 恢复，避免影响后续绘制
}

// 听写作答弹层：可作答词显示字母块，短语/超长词显示「记住了/没记住」自评。
function drawDictQuiz() {
  const w = dictWords[dictIndex];
  if (!w) return;
  ctx.fillStyle = tone('rgba(0,0,0,0.5)');
  ctx.fillRect(0, 0, W, H);

  const cardW = Math.min(360, W - 40);
  const cardH = Math.min(430, H - 60);
  const cardX = W / 2 - cardW / 2;
  const cardY = H / 2 - cardH / 2;
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = '' + Math.min(26, W * 0.07) + 'px sans-serif';
  ctx.fillText('听写作答', W / 2, cardY + 34);

  // 中文题面
  const cn = w.cn || w.en;
  let cnSize = Math.min(30, W * 0.078);
  ctx.font = '' + cnSize + 'px sans-serif';
  while (measureTextCached(cn) > cardW - 40 && cnSize > 15) {
    cnSize -= 2; ctx.font = '' + cnSize + 'px sans-serif';
  }
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.fillText(cn, W / 2, cardY + 76);

  dictQuizBtns = {};

  if (dictCanAnswer(w.en)) {
    // 已选字母的输入行：复用中文拼单词的「英文书写四线三格」样式
    const input = dictAnswerOrder.map((i) => dictAnswerTiles[i].ch).join('');
    const lineGap = 16, pad = 9;
    const boxW = cardW - 48;
    const boxH = lineGap * 3 + pad * 2;
    const boxX = cardX + 24;
    const boxY = cardY + 96;

    // 白底圆角卡片
    ctx.fillStyle = tone('rgba(240,248,255,0.9)');
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fill();
    ctx.strokeStyle = tone('rgba(90,150,210,0.5)'); ctx.lineWidth = 1.5;
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.stroke();

    // 四线三格的四条横线（中格两条稍淡，像英语本）
    const lineY = [];
    for (let k = 0; k < 4; k++) lineY.push(boxY + pad + k * lineGap);
    const innerL = boxX + 10, innerR = boxX + boxW - 10;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(innerL, lineY[k]);
      ctx.lineTo(innerR, lineY[k]);
      ctx.lineWidth = (k === 1 || k === 2) ? 1 : 1.5;
      ctx.strokeStyle = tone((k === 1 || k === 2) ? 'rgba(90,150,210,0.35)' : 'rgba(90,150,210,0.6)');
      ctx.stroke();
    }

    ctx.textBaseline = 'middle';
    if (dictSolved) {
      // 拼对/揭晓：整词按书写规范展示，绿色
      drawDictWritingText(w.en, W / 2, lineY[2], lineGap, -1, '#2e7d32');
    } else {
      let disp = '';
      for (let i = 0; i < dictAnswerOrder.length; i++) {
        disp += (i === dictWrongPos) ? '·' : dictAnswerTiles[dictAnswerOrder[i]].ch;
      }
      if (disp) {
        drawDictWritingText(disp, W / 2, lineY[2], lineGap, dictWrongPos, '#5a2d00');
      } else {
        // 空输入时的内置占位提示：灰色小字（#cfcfcf 在纸白上只有 1.8:1，黑白模式改用淡墨）
        ctx.fillStyle = tone(settings.ink() ? inkSub('#cfcfcf') : '#cfcfcf');
        ctx.font = Math.min(20, boxW * 0.05) + 'px ' + (SPELL_FONT || 'sans-serif');
        ctx.fillText('拼出单词', W / 2, (lineY[1] + lineY[2]) / 2);
      }
    }

    // 字母块网格（5 列）
    const cols = 5, gap = 8, side = 24;
    const availW = cardW - side * 2;
    const cell = (availW - gap * (cols - 1)) / cols;
    const size = Math.min(cell, 52);
    const rows = Math.ceil(dictAnswerTiles.length / cols);
    const gridTop = boxY + boxH + 4;
    dictAnswerTiles.forEach((tile, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cx = cardX + side + cell / 2 + col * (cell + gap);
      const cy = gridTop + size / 2 + row * (size + gap);
      const x = cx - size / 2, y = cy - size / 2;
      tile.rect = { x, y, w: size, h: size };
      ctx.globalAlpha = tile.selected ? 0.35 : 1;
      ctx.fillStyle = tone(inkCard(LETTER_COLORS[i % LETTER_COLORS.length]));
      roundRectPath(ctx, x, y, size, size, 12);
      ctx.fill();
      ctx.globalAlpha = 1;
      // 黑白模式补一圈墨框，和拼词候选格同一套「纸白格 + 墨框」语法
      if (settings.ink()) {
        ctx.lineWidth = inkLineWidth(2);
        ctx.strokeStyle = tone(inkText('#ffffff'));
        roundRectPath(ctx, x, y, size, size, 12);
        ctx.stroke();
      }
      ctx.fillStyle = tone(inkText('#ffffff'));
      ctx.font = '' + Math.round(size * 0.5) + 'px ' + (SPELL_FONT || 'sans-serif');
      ctx.fillText(tile.ch, cx, cy);
    });

    // 底部按钮行：重听 / 看答案 / 下一个（未拼对时“下一个”禁用显示）
    const btnY = cardY + cardH - 74;
    const gapB = 8;
    const bw = (cardW - 48 - gapB * 2) / 3;
    const bx = cardX + 24;
    dictQuizBtns.speak = { x: bx, y: btnY, w: bw, h: 52 };
    dictQuizBtns.reveal = { x: bx + bw + gapB, y: btnY, w: bw, h: 52 };
    dictQuizBtns.next = { x: bx + (bw + gapB) * 2, y: btnY, w: bw, h: 52 };
    dictDrawButton(dictQuizBtns.speak, '重听', false, 16);
    dictDrawButton(dictQuizBtns.reveal, '看答案', false, 16);
    // 黑白下灰色禁用底和白卡同色、白字直接消失，改成「禁用＝浅墨底＋次字，可用＝墨块白字」
    ctx.fillStyle = tone(settings.ink()
      ? (dictSolved ? inkKey('#ff7a18') : 'rgba(0,0,0,0.14)')
      : (dictSolved ? '#ff7a18' : 'rgba(200,200,200,0.8)'));
    roundRectPath(ctx, dictQuizBtns.next.x, btnY, bw, 52, 14);
    ctx.fill();
    ctx.fillStyle = tone(settings.ink() && !dictSolved ? inkSub('#ffffff') : inkKeyText('#ffffff'));
    ctx.font = '17px sans-serif';
    ctx.fillText('下一个', dictQuizBtns.next.x + bw / 2, btnY + 26);
    if (dictShowEn && !dictSolved) {
      ctx.fillStyle = tone(inkText('#c0392b'));
      ctx.font = '20px ' + (SPELL_FONT || 'sans-serif');
      ctx.fillText(w.en, W / 2, gridTop + rows * (size + gap) + 6);
    }
  } else {
    // 短语/超长词：直接揭晓英文 + 自评
    ctx.fillStyle = tone(inkText('#2e7d32'));
    let enSize = Math.min(28, W * 0.07);
    ctx.font = '' + enSize + 'px ' + (SPELL_FONT || 'sans-serif');
    while (measureTextCached(w.en) > cardW - 40 && enSize > 13) {
      enSize -= 2; ctx.font = '' + enSize + 'px ' + (SPELL_FONT || 'sans-serif');
    }
    ctx.fillText(w.en, W / 2, cardY + 150);
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.min(15, W * 0.04) + 'px sans-serif';
    ctx.fillText('会拼写这个单词吗？', W / 2, cardY + 196);

    const btnY = cardY + cardH - 110;
    const gapB = 10;
    const bw = (cardW - 48 - gapB) / 2;
    const bx = cardX + 24;
    dictQuizBtns.yes = { x: bx, y: btnY, w: bw, h: 52 };
    dictQuizBtns.no = { x: bx + bw + gapB, y: btnY, w: bw, h: 52 };
    // 黑白下绿底 102 / 红底 103 两个按钮几乎一样，「记住了」用墨块反白，「没记住」用纸白＋墨框
    ctx.fillStyle = tone(inkKey('#2e7d32'));
    roundRectPath(ctx, dictQuizBtns.yes.x, btnY, bw, 52, 14); ctx.fill();
    ctx.fillStyle = tone(settings.ink() ? inkCard('#c0392b') : '#c0392b');
    roundRectPath(ctx, dictQuizBtns.no.x, btnY, bw, 52, 14); ctx.fill();
    if (settings.ink()) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = tone('#000000');
      roundRectPath(ctx, dictQuizBtns.no.x, btnY, bw, 52, 14); ctx.stroke();
    }
    ctx.fillStyle = tone(inkKeyText('#ffffff'));
    ctx.font = '18px sans-serif';
    ctx.fillText('记住了', dictQuizBtns.yes.x + bw / 2, btnY + 26);
    ctx.fillStyle = tone(settings.ink() ? '#000000' : '#ffffff');
    ctx.fillText('没记住', dictQuizBtns.no.x + bw / 2, btnY + 26);
    dictQuizBtns.next = { x: cardX + 24, y: btnY + 64, w: cardW - 48, h: 44 };
    dictDrawButton(dictQuizBtns.next, '下一个', false, 17);
  }
}

function drawDictation() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  dictBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(dictBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('听—写', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = TYPE_T2 + 'px sans-serif';
  ctx.fillText('听发音，点卡片作答 · 可手动翻词', W / 2, SUB_Y);
  if (dictChapterName) {
    ctx.font = TYPE_T3 + 'px sans-serif';
    ctx.fillText(dictChapterName, W / 2, META_Y);
  }

  const w = dictWords[dictIndex];
  ctx.fillStyle = tone(inkSubSoft('#8a5a2b'));
  ctx.font = '' + Math.min(16, W * 0.042) + 'px sans-serif';
  ctx.fillText('第 ' + (dictIndex + 1) + ' / ' + dictWords.length + ' 个', W / 2, META_Y + 28);

  // 主卡片：中文释义（题目）+ 可揭晓的英文
  const padX = 24;
  const cardW = W - padX * 2;
  const cardY = Math.round(H * 0.26);
  const cardH = Math.round(Math.min(H * 0.23, 220));
  dictCardRect = { x: padX, y: cardY, w: cardW, h: cardH };
  ctx.fillStyle = tone('#ffffff');
  roundRectPath(ctx, padX, cardY, cardW, cardH, 22);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = tone('rgba(255,122,24,0.45)');
  roundRectPath(ctx, padX, cardY, cardW, cardH, 22);
  ctx.stroke();

  if (w) {
    const cn = w.cn || w.en;
    let cnSize = Math.min(38, W * 0.095);
    ctx.font = '' + cnSize + 'px sans-serif';
    while (measureTextCached(cn) > cardW - 36 && cnSize > 18) {
      cnSize -= 2;
      ctx.font = '' + cnSize + 'px sans-serif';
    }
    ctx.fillStyle = tone(inkText('#5a2d00'));
    ctx.fillText(cn, W / 2, cardY + cardH * 0.38);

    if (dictShowEn) {
      let enSize = Math.min(30, W * 0.075);
      ctx.font = '' + enSize + 'px ' + (SPELL_FONT || 'sans-serif');
      while (measureTextCached(w.en) > cardW - 36 && enSize > 14) {
        enSize -= 2;
        ctx.font = '' + enSize + 'px ' + (SPELL_FONT || 'sans-serif');
      }
      ctx.fillStyle = tone(inkText('#2e7d32'));
      ctx.fillText(w.en, W / 2, cardY + cardH * 0.70);
    } else {
      ctx.fillStyle = tone(inkSubSoft('#b99274'));
      ctx.font = Math.min(16, W * 0.042) + 'px sans-serif';
      ctx.fillText('点一下卡片看英文', W / 2, cardY + cardH * 0.70);
    }
  }

  // 倒计时进度条：暂停时清空，提示「不在自动翻页」
  const barY = cardY + cardH + 12;
  ctx.fillStyle = tone(inkTrack('rgba(255,255,255,0.55)'));
  roundRectPath(ctx, padX, barY, cardW, 7, 4);
  ctx.fill();
  const ratio = dictPlaying
    ? Math.max(0, Math.min(1, dictTimerMs / DICT_INTERVALS[dictIntervalIdx])) : 0;
  if (ratio > 0) {
    ctx.fillStyle = tone(inkText('#ff7a18'));
    roundRectPath(ctx, padX, barY, Math.max(6, cardW * ratio), 7, 4);
    ctx.fill();
  }

  // 发音模式（4 档）
  let y = barY + 26;
  ctx.fillStyle = tone(inkSubSoft('#8a5a2b'));
  ctx.font = Math.min(14, W * 0.036) + 'px sans-serif';
  ctx.fillText('发音模式', W / 2, y);
  const modeDefs = [
    { mode: 'cn', label: '中文→英' },
    { mode: 'en', label: '只英文' },
    { mode: 'both', label: '英→中文' },
    { mode: 'cnOnly', label: '只中文' }
  ];
  const mGap = 6, mH = 42, mW = (W - 32 - mGap * 3) / 4, mY = y + 12;
  dictModeBtns = [];
  modeDefs.forEach((m, i) => {
    const rect = { x: 16 + i * (mW + mGap), y: mY, w: mW, h: mH };
    dictModeBtns.push({ rect, mode: m.mode });
    // 4 个中文标签挤在一行，字号按宽度收敛，避免最窄机型溢出
    dictDrawButton(rect, m.label, dictMode === m.mode, Math.min(15, W * 0.037));
  });

  // 时间间隔（5 / 10 / 15 / 30 秒）
  y = mY + mH + 18;
  ctx.fillStyle = tone(inkSubSoft('#8a5a2b'));
  ctx.font = Math.min(14, W * 0.036) + 'px sans-serif';
  ctx.fillText('每词间隔', W / 2, y);
  const iGap = 6, iH = 38, iW = (W - 32 - iGap * 3) / 4, iY = y + 12;
  dictIntervalBtns = [];
  DICT_INTERVALS.forEach((ms, i) => {
    const rect = { x: 16 + i * (iW + iGap), y: iY, w: iW, h: iH };
    dictIntervalBtns.push({ rect, idx: i });
    dictDrawButton(rect, (ms / 1000) + '秒', dictIntervalIdx === i, Math.min(16, W * 0.042));
  });

  // 上一个 / 暂停·继续 / 下一个
  const cY = iY + iH + 18, cH = 54, cGap = 10, cW = (W - 32 - cGap * 2) / 3;
  dictPrevBtn = { x: 16, y: cY, w: cW, h: cH };
  dictPlayBtn = { x: 16 + cW + cGap, y: cY, w: cW, h: cH };
  dictNextBtn = { x: 16 + (cW + cGap) * 2, y: cY, w: cW, h: cH };
  dictDrawButton(dictPrevBtn, '上一个', false, 17);
  dictDrawButton(dictPlayBtn, dictPlaying ? '暂停' : '继续', true, 17);
  dictDrawButton(dictNextBtn, '下一个', false, 17);

  // 操作提示（按钮文案「中文→英 / 只英文 / 英→中文 / 只中文」已直接表达发音内容，不再重复一行）
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(13, W * 0.034) + 'px sans-serif';
  ctx.fillText('到点自动下一个并循环 · 手动切换会重新计时', W / 2, cY + cH + 26);

  if (dictQuizOpen) drawDictQuiz();
}

// 小游戏渲染循环：优先用 canvas.requestAnimationFrame（Canvas 2D 节点方法，官方推荐）
// 该环境（基础库 3.17.6 / 模拟器）下全局与平台 raf 均未注入，故挂在 canvas 上最稳
function raf(cb) {
  if (typeof canvas !== 'undefined' && typeof canvas.requestAnimationFrame === 'function') {
    return canvas.requestAnimationFrame(cb);
  }
  if (typeof adapter.requestAnimationFrame === 'function') {
    return adapter.requestAnimationFrame(cb);
  }
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(cb);
  }
  return setTimeout(cb, 16); // 兜底：用定时器模拟约 60fps，保证任何环境都能跑
}

// ---- 前后台生命周期 ----
// 之前完全没有 onHide / onShow：切后台、接电话时音频不会停（obeyMuteSwitch=false 仍会出声），
// 掉落模式「开下一组」的 setTimeout 也在跑，回来时可能已经扣完命、直接进了结算页。
// 这里统一收口：后台 → 停声音 + 清定时器；前台 → 重置时钟、补齐被打断的那一组、
// 听写重新计满一轮并重播当前词（避免刚切回来就被翻到下一个词）。
// ---- 学习时长跟踪 ----
// 只在真正练习的页面计时（首页/菜单/设置/学习记录/结算页不算）；
// 每累计 15 秒落盘一次，离开练习页、切后台时把不足 15 秒的零头也按秒记上。
// 当前页面归属哪个玩法（用于分模块学习时长）；不在练习页返回 ''
function learnModeOf() {
  if (state === 'playing') return 'drop';
  if (state === 'dotMode') return 'dot';
  if (state === 'ballMode') return 'ball';
  if (state === 'spell') return spellFromReview ? 'review' : 'spell';
  if (state === 'order') return 'order';
  if (state === 'wordList') return 'other';        // 浏览词表也算学习，归「其它」
  if (state === 'match' || state === 'link' || state === 'dictation' ||
    state === 'flash' || state === 'minpair' || state === 'meaning') return state;
  return '';
}
function learnActive() { return learnModeOf() !== ''; }
// final=true：离开练习页/切后台，把不足 1 秒的零头也按四舍五入结算；否则只结算整秒、余数留着
function flushLearnTime(final) {
  const map = {};
  let any = false;
  Object.keys(learnPend).forEach((k) => {
    const ms = learnPend[k] || 0;
    let sec = Math.floor(ms / 1000);
    if (final && ms - sec * 1000 >= 500) sec += 1;
    learnPend[k] = final ? 0 : ms - sec * 1000;
    if (sec > 0) { map[k] = sec; any = true; }
  });
  learnAccMs = 0;
  if (any) progress.addDurations(map);
}
function learnTick(now) {
  const mode = learnModeOf();
  if (appHidden || !mode) {
    if (learnLastMs) { learnLastMs = 0; flushLearnTime(true); }
    return;
  }
  if (!learnLastMs) { learnLastMs = now; return; }
  const step = Math.max(0, Math.min(1000, now - learnLastMs));   // 单帧上限 1s，防卡顿/恢复时巨跳
  learnLastMs = now;
  learnPend[mode] = (learnPend[mode] || 0) + step;
  learnAccMs += step;
  if (learnAccMs >= 15000) flushLearnTime(false);
}

function handleHide() {
  if (appHidden) return;
  appHidden = true;
  learnLastMs = 0;
  flushLearnTime(true);     // 切后台前把已练的零头时长落盘
  progress.flush();        // 学习记录不再每题同步写盘，切后台这一下必须落地
  stopAllAudio();          // 立即静音：字母两遍播报 / 拼读链 / 听写序列 / 单词缓存实例
  if (groupTimer) { clearTimeout(groupTimer); groupTimer = null; }
  cancelMpSpeak();         // 切后台：辨音的「等分包再播」也不再排着
  // 清掉可能残留的拖动中间态与拼读高亮，回来时不会出现「手指还在拖」的错觉
  linkListDragging = false;
  linkListLastY = null;
  linkDragging = false;
  linkLastPoint = null;
  gradePendingCard = null;
  chapterPendingCard = null;
  lastTouchY = null;
  spellReadIdx = -1;
  listReadKey = '';
  listReadIdx = -1;
}

function handleShow() {
  if (!appHidden) return;
  appHidden = false;
  lastTime = nowMs();      // 丢弃后台停留时长，避免回来后 dt 巨跳
  learnLastMs = 0;
  markDirty();             // 回来第一帧无条件重绘，防止停在后台时的旧画面
  // 掉落模式：若离开时正卡在「两组之间」的等待窗口，定时器已被清掉，
  // 不补开一组就会永久停在无字母的空白画面（与退出确认里修过的死锁同理）。
  if (state === 'playing' && !groupActive && letters.length === 0) startGroup();
  if (state === 'dictation') {
    dictTimerMs = DICT_INTERVALS[dictIntervalIdx];
    if (dictPlaying && !dictQuizOpen) dictPlayCurrent();
  }
}

// ---- 主循环 ----
function loop() {
  const now = nowMs();
  const dt = Math.min(now - lastTime, 50); // 防止后台切回时巨跳
  lastTime = now;
  // 切到后台：既不推进逻辑也不重绘，避免「看不见的时候还在扣命 / 倒计时」。
  // 回到前台由 handleShow() 恢复节奏，届时 lastTime 已被重置，不会出现巨跳。
  if (appHidden) { raf(loop); return; }
  learnTick(now);          // 学习时长累计（只在练习页面）
  if (toastUntil && now > toastUntil) { toastUntil = 0; toastText = ''; markDirty(); }
  if (scoreBumpTimer > 0) scoreBumpTimer -= dt;
  if (matchMsgTimer > 0) matchMsgTimer -= dt;
  if (linkMsgTimer > 0) linkMsgTimer -= dt;
  // 单词听写：到点自动翻下一个词并循环；暂停或手动切换后重新计时
  if (state === 'dictation' && dictPlaying && dictWords.length && !dictQuizOpen) {
    dictTimerMs -= dt;
    if (dictTimerMs <= 0) dictGoto(1);
  }
  if (state === 'match') {
    let allGone = true;
    for (const b of matchBlocks) {
      if (b.flip !== undefined && b.flip >= 0 && !b.removed) {
        b.flip += dt;
        if (b.flip >= FLIP_DUR) b.removed = true;
      }
      if (!b.removed) allGone = false;
    }
    if (allGone) matchDone = true;
  }
  update(dt);   // 物理与计时永远按 dt 推进，与绘制帧率解耦（跳过绘制不会让字母停住）
  // 滚动惯性在绘制判定之前推进：它自己会 markDirty，所以滑行期间每帧都会重绘
  stepMomentum(now);
  // 是否需要画这一帧：有脏标记 / 状态刚切换（命中区必须重算）/ 动态页到点
  const full = !!ANIM_FULL[state];
  const half = !!ANIM_HALF[state];
  // 跑马灯这种「慢慢挪」的动画 30fps 足够（24px/s 每帧不到 1px），省一半绘制开销
  const marqueeDue = marqueeDirty && now - lastDrawAt >= 33;
  const dlDue = !!lexAudioDl && now - lastDrawAt >= 33;   // 下载浮条在转圈
  const due = needsDraw || state !== layoutState || full || (half && now - lastDrawAt >= 33) || marqueeDue || dlDue;
  if (due) {
    needsDraw = false;
    marqueeDirty = false;   // 先清再画：draw 里会把「还在跑」的重新置位
    draw();
    lastDrawAt = now;
  }
  raf(loop);
}

// ---- 桌面浏览器：鼠标滚轮 ----
// 微信小游戏没有滚轮，网页版（platform/adapter.js）会把 wheel 的默认行为拦掉，
// 所以这里把滚轮换算成「手指位移」交给同一个 applyScrollDelta，滚动上限与惯性完全一致。
function wheelScrollKind() {
  if (state === 'lexicon') return lexSentPanel ? 'lexSent' : 'lexicon';
  if (state === 'link') return 'linkList';
  if (state === 'nav' || state === 'grade' || state === 'chapter' ||
      state === 'wordList' || state === 'progress') return state;
  return '';
}

function onWheelScroll(deltaY) {
  const kind = wheelScrollKind();
  if (!kind) return false;
  // 一格滚轮约 100（像素模式）或 3（行模式，DeltaMode=1）；夹在 24~140，免得一格飞一屏
  let d = Math.abs(Number(deltaY) || 0);
  if (!d) return false;
  d = Math.min(140, Math.max(24, d));
  applyScrollDelta(kind, deltaY > 0 ? -d : d);   // 往下滚 = 内容上移 = 手指往上滑
  return true;
}

// ---- 滚动：统一入口 + 惯性 ----
// 微信小游戏的 touchmove 到抬手就断，列表「抬起来就死」，没有系统那种滑行手感。
// 这里做两件事：
//   1) 把六处分散的 scrollY ± dy + clamp 收成一个 applyScrollDelta，draw 与触摸共用同一套上限；
//   2) 按最近 90ms 的位移估速度，抬手后继续滚，每 16ms × MOM_DAMP 衰减，撞边 / 触摸即停。
const MOM_DAMP = 0.94;        // 每 16ms 保留的比例
const MOM_MIN = 0.03;         // px/ms，低于这个直接停
const MOM_START = 0.18;       // px/ms，抬手速度太小就不滑（避免轻点后内容自己抖）
const MOM_SAMPLE_MS = 90;
const MOM_MAX_V = 3.2;        // px/ms 上限，防止甩一下飞出好几屏

let lastScrollKind = '';      // 最近一次滚的是哪个列表
let scrollSamples = [];       // [{t, y}] 最近 90ms 的触点
let mom = null;               // { kind, v, t } 惯性进行中
let lexSentMaxScroll = 0;     // 弹层上限，drawLexSentPanel 每帧写，惯性要读

function scrollStateOf(kind) {
  if (kind === 'lexSent') return 'lexicon';
  if (kind === 'linkList') return 'link';
  return kind;
}

// 唯一的滚动写入口。dy 是「手指位移增量」：正 = 手指往下滑，内容随之下移。
// 统一成手指坐标系后，触摸和惯性（mom.v）传进来的数就是同一个意思，不会反。
function applyScrollDelta(kind, dy) {
  dy = Number(dy) || 0;
  if (!dy) return;
  if (kind === 'grade') {
    gradeScrollY -= dy;
    const topY = Math.max(Math.round(H * 0.20), SUB_Y + 40);
    const gap = 12;
    const listH = LIST_BOTTOM - topY;
    const cardH = Math.max(62, Math.min(88, (listH - gap * (GRADES.length - 1)) / GRADES.length));
    const contentH = GRADES.length * cardH + gap * (GRADES.length - 1);
    const maxScroll = Math.max(0, contentH - listH);
    if (gradeScrollY < 0) gradeScrollY = 0;
    if (gradeScrollY > maxScroll) gradeScrollY = maxScroll;
  } else if (kind === 'chapter') {
    chapterScrollY -= dy;
    const startY = Math.max(Math.round(H * 0.205), SUB_Y + 44);
    const rowH = 72, gap = 16;
    const listH = (CONTENT_BOTTOM - 24) - startY;
    const contentH = SPELL_CHAPTERS.length * (rowH + gap);
    const maxScroll = Math.max(0, contentH - listH);
    if (chapterScrollY < 0) chapterScrollY = 0;
    if (chapterScrollY > maxScroll) chapterScrollY = maxScroll;
  } else if (kind === 'wordList') {
    wordListScrollY -= dy;
    const listTop = Math.max(Math.round(H * 0.155), TITLE_Y + 36);
    const listH = LIST_BOTTOM - listTop;
    const contentH = wordListItems.length * (84 + 8);   // 与 drawWordList 的 rowH / gap 同步
    const maxScroll = Math.max(0, contentH - listH);
    if (wordListScrollY < 0) wordListScrollY = 0;
    if (wordListScrollY > maxScroll) wordListScrollY = maxScroll;
  } else if (kind === 'lexicon') {
    lexScrollY -= dy;
    const listH = Math.max(0, lexListBottom - lexListTop);
    const contentH = lexRows.length * (LEX_ROW_H + LEX_ROW_GAP);
    const maxScroll = Math.max(0, contentH - listH);
    if (lexScrollY < 0) lexScrollY = 0;
    if (lexScrollY > maxScroll) lexScrollY = maxScroll;
  } else if (kind === 'progress') {
    progressScrollY -= dy;
    const listH = Math.max(0, progressListBottom - progressListTop);
    const contentH = progress.getWrongWords().length * 52;
    const maxScroll = Math.max(0, contentH - listH);
    if (progressScrollY < 0) progressScrollY = 0;
    if (progressScrollY > maxScroll) progressScrollY = maxScroll;
  } else if (kind === 'nav') {
    navScrollY -= dy;
    if (navScrollY < 0) navScrollY = 0;
    if (navScrollY > navMaxScrollY) navScrollY = navMaxScrollY;
  } else if (kind === 'linkList') {
    linkListScrollY -= dy;
    const listH = Math.max(0, linkListBottom - linkListTop);
    const maxScroll = Math.max(0, linkListContentH - listH);
    if (linkListScrollY < 0) linkListScrollY = 0;
    if (linkListScrollY > maxScroll) linkListScrollY = maxScroll;
  } else if (kind === 'lexSent') {
    if (!lexSentPanel) return;
    lexSentPanel.scrollY -= dy;
    if (lexSentPanel.scrollY < 0) lexSentPanel.scrollY = 0;
    if (lexSentPanel.scrollY > lexSentMaxScroll) lexSentPanel.scrollY = lexSentMaxScroll;
  } else {
    return;
  }
  lastScrollKind = kind;
  markDirty();
}

function readScrollY(kind) {
  if (kind === 'grade') return gradeScrollY;
  if (kind === 'chapter') return chapterScrollY;
  if (kind === 'wordList') return wordListScrollY;
  if (kind === 'lexicon') return lexScrollY;
  if (kind === 'progress') return progressScrollY;
  if (kind === 'nav') return navScrollY;
  if (kind === 'linkList') return linkListScrollY;
  if (kind === 'lexSent') return lexSentPanel ? lexSentPanel.scrollY : 0;
  return 0;
}

// 采样触点，抬手时用「最近 90ms 的位移 / 时间」当速度（比相邻两帧稳，抗抖动）
function sampleScroll(y) {
  const t = nowMs();
  scrollSamples.push({ t: t, y: y });
  while (scrollSamples.length > 2 && t - scrollSamples[0].t > MOM_SAMPLE_MS) scrollSamples.shift();
  if (scrollSamples.length > 12) scrollSamples.shift();
}

// 手指滑动速度（px/ms），坐标系与 applyScrollDelta 的 dy 一致：
// 手指上滑 → y 变小 → 返回负值；手指下滑 → 正值。
// 惯性直接喂这个数，方向和拖拽必然同向。
function velocityOf(pts) {
  const n = pts ? pts.length : 0;
  if (n < 2) return 0;
  const a = pts[0], b = pts[n - 1];
  const dt = b.t - a.t;
  if (dt <= 0) return 0;
  let v = (b.y - a.y) / dt;
  if (v > MOM_MAX_V) v = MOM_MAX_V;
  if (v < -MOM_MAX_V) v = -MOM_MAX_V;
  return v;
}

function takeScrollVelocity() {
  const v = velocityOf(scrollSamples);
  scrollSamples = [];
  return v;
}

function startMomentum(kind, v) {
  if (!kind || Math.abs(v) < MOM_START) return;
  if (scrollStateOf(kind) !== state) return;   // 抬手瞬间页面已经切走就别滑了
  mom = { kind: kind, v: v, t: nowMs() };
}

// 每帧推进一步；返回是否还在滑（调用方据此保持重绘）
function stepMomentum(now) {
  if (!mom) return false;
  if (scrollStateOf(mom.kind) !== state) { mom = null; return false; }
  const dt = Math.min(Math.max(now - mom.t, 0), 32);
  mom.t = now;
  if (dt <= 0) return true;
  const before = readScrollY(mom.kind);
  applyScrollDelta(mom.kind, mom.v * dt);
  const after = readScrollY(mom.kind);
  // 撞到顶 / 底：立刻停，别让它继续空转
  if (after === before) { mom = null; return false; }
  mom.v *= Math.pow(MOM_DAMP, dt / 16);
  if (Math.abs(mom.v) < MOM_MIN) { mom = null; return false; }
  return true;
}

function stopMomentum() {
  mom = null;
  scrollSamples = [];
}

// ---- 触摸输入 ----
// 统一取出触点坐标（不同基础库字段名不一致：优先 clientX，回退 x / pageX）
function getPoint(e) {
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!t) return null;
  const x = (t.clientX !== undefined) ? t.clientX
    : (t.x !== undefined) ? t.x
    : (t.pageX || 0);
  const y = (t.clientY !== undefined) ? t.clientY
    : (t.y !== undefined) ? t.y
    : (t.pageY || 0);
  return { x, y };
}

function handleTouchStart(e) {
  const p = getPoint(e);
  if (!p) return;
  const px = p.x, py = p.y;

  // 一碰就停：手指按下的瞬间，上一段惯性必须立刻让位给手指
  stopMomentum();
  sampleScroll(py);   // 把起手点作为第一个速度样本，快速短拨也能甩出去

  // 各页按钮矩形是 draw 时写入的全局变量。若这一页还没画过（状态刚切换，
  // 或未来做了按需渲染跳过了某些帧），先补画一帧再判定命中，杜绝「点到上一页按钮」。
  if (layoutState !== state) draw();
  markDirty();   // 触摸可能改动高亮/开弹层/切大小写，下一帧统一重绘一次

  // iOS 音频解锁：首次触摸时激活 AudioSession（高版本 iOS 必须，否则异步报音被静默），
  // 并全局关闭静音开关，避免 iPhone 静音键/系统策略导致无声音。
  if (!touchUnlocked) {
    touchUnlocked = true;
    if (adapter.setInnerAudioOption) {
      try { adapter.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true }); } catch (e) {}
    }
    unlockAudio();
  }

  // 词库版本面板：打开时独占触摸，任何点击只归面板（含点空白关闭）
  if (tbPanel) { handleTextbookPanelTap(px, py); return; }
  // 网页版引流弹窗：点哪儿都关掉，不往下透
  if (promoOpen) { promoOpen = false; markDirty(); return; }

  if (state === 'nav') {
    const cy = py + navScrollY;   // 命中判定用内容坐标（绘制时页面上移了 navScrollY）
    // 整页滚动：记录起手，拖动由 onTouchMove 处理；单元卡改"抬手且未滑"才进，避免滑动误触
    navTouchStartY = py;
    navScrollStartY = navScrollY;
    navTouchMoved = false;
    navPendingCard = null;
    if (navSettingsBtn && hit(navSettingsBtn, px, cy)) { enterSettings('nav'); return; }
    // 词库版本 chip：打开版本选择面板
    if (navTbChip && hit(navTbChip, px, cy)) { openTextbookPanel('nav'); return; }
    // 册次 chip 行：只有窄屏（一屏放不下 6 格）才需要横向滑，按下先记账，等抬手再决定「切册 / 滑走」
    if (navChipRowRect && hit(navChipRowRect, px, cy)) {
      let id = null;
      for (const ch of navBookChips) {
        if (hit(ch.rect, px, cy)) { id = ch.id; break; }
      }
      navChipDrag = { x0: px, scroll0: navBookScrollX, moved: false, id: id };
    }
    // 听音两卡直接开；单元/辨音卡先记下，抬手未滑动才进（见 handleTouchEnd）
    for (const c of navCards) {
      if (!hit(c.rect, px, cy)) continue;
      // 「复习 N」pill 排在 today 之前，所以先命中它；复习结束回首页（reviewFrom='nav'）
      if (c.key === 'review') { startReviewWrong('nav'); return; }
      if (c.key === 'dot') { if (FIND_LETTER_ENABLED) enterDotConfig(); return; }
      if (c.key === 'ball') { if (FIND_LETTER_ENABLED) enterBallConfig(); return; }
      if (c.key === 'unit') {
        if (c.locked) { showWxPromo(c.id === '__minpair' ? 'minpair' : 'book'); return; }
        navPendingCard = { id: c.id }; return;
      }
      if (c.key === 'dict') { if (c.locked) { showWxPromo(c.id === '__minpair' ? 'minpair' : 'book'); return; } openLexicon(); return; }
      if (c.key === 'today') { enterToday(); return; }
      if (c.key === 'report') { enterReport('nav'); return; }
    }
  } else if (state === 'lexicon') {
    // 每次按下先清掉上一次的待办，并重记起手点：本次到底是「点」还是「滑」到抬手才结算
    lexTapAction = null;
    lexTapMoved = false;
    lexTouchStartX = px;
    lexTouchStartY = py;
    lastTouchY = py;   // 初始化滚动锚点，第一个 touchMove 就能判定「点 or 滑」
    // 发音分包下载中：模态锁定，任何触摸都不响应（含返回），下完/失败/超时自动解除
    if (lexAudioDl) { lexStopTyping(); return; }
    // 「用法」弹层打开时，触摸只归弹层：关掉就返回，别透到下面的列表
    if (lexSentPanel) {
      if (lexSentClose && hit(lexSentClose, px, py)) { lexSentPanel = null; markDirty(); return; }
      const cw = Math.min(340, W - 36), ch = Math.min(520, H * 0.72);
      const cx = W / 2 - cw / 2, cy0 = (H - ch) / 2;
      if (px < cx || px > cx + cw || py < cy0 || py > cy0 + ch) { lexSentPanel = null; markDirty(); return; }
      lexSentDragY = py;
      lastTouchY = py;
      return;
    }
    if (hit(lexPageBack, px, py)) {
      lexTapAction = () => { lexQuery = ''; lexBookId = ''; lexScrollY = 0; lexAudioDl = null; lexDlGen += 1; state = 'nav'; };
      return;
    }
    if (lexClearBtn && hit(lexClearBtn, px, py)) { lexQuery = ''; lexScrollY = 0; lexStartTyping(); return; }
    if (lexSearchBox && hit(lexSearchBox, px, py)) { lexStartTyping(); return; }
    for (const chip of lexBookChips) {
      if (hit(chip.rect, px, py)) {
        const id = chip.id;
        lexTapAction = () => { lexStopTyping(); lexBookId = id; lexScrollY = 0; markDirty(); };
        return;
      }
    }
    for (const sp of lexSpeakers) {
      if (hit(sp.rect, px, py)) {          // 行内小喇叭：读这个单词
        lexTapAction = () => { lexStopTyping(); lexSpeak(sp); };
        return;
      }
    }
    // 行尾「例句 N」：打开用法弹层（N=0 的灰态不响应）
    for (const b of lexSentBtns) {
      if (b.n > 0 && hit(b.rect, px, py)) {
        lexTapAction = () => { lexStopTyping(); openLexSent(b); markDirty(); };
        return;
      }
    }
    lexStopTyping();                    // 点列表空白处收起键盘，方便看全屏
    lastTouchY = py;
  } else if (state === 'grade') {
    if (hit(backBtn, px, py)) { state = 'nav'; return; }
    // 册数较多时列表可滚动：按下先记录命中卡片，抬手且未判定为滑动才真正进入，
    // 避免上下滑动时误触卡片直接跳页。
    gradePendingCard = null;
    gradeTouchStartY = py;
    gradeTouchMoved = false;
    lastTouchY = py;   // 初始化滚动锚点，保证第一个 touchMove 就能判定滑动
    for (const c of gradeCards) {
      if (hit(c.rect, px, py)) { gradePendingCard = c.id; break; }
    }
  } else if (state === 'loading') {
    // 下载中不响应操作，等分包回调切页
  } else if (state === 'loadFail') {
    if (!loadFailBtns) return;
    if (hit(loadFailBtns.retry, px, py)) { startGradeLoad(pendingGradeId); return; }
    if (hit(loadFailBtns.fallback, px, py)) {
      setCurrentGrade(pendingGradeId);
      chapterScrollY = 0;
      state = 'chapter';
      return;
    }
  } else if (state === 'chapter') {
    if (hit(backBtn, px, py)) { state = 'grade'; return; }
    // 与年级页一致：按下先记录命中卡片，抬手且未判定为滑动才真正进入，避免滑动误触跳页。
    chapterPendingCard = null;
    chapterTouchStartY = py;
    chapterTouchMoved = false;
    lastTouchY = py;   // 初始化滚动锚点，保证第一个 touchMove 就能判定滑动
    for (const item of chapterCards) {
      if (hit(item.rect, px, py)) { if (item.enabled) chapterPendingCard = item.id; break; }
    }
  } else if (state === 'spellMode') {
    if (hit(spellModeBackBtn, px, py)) { state = 'nav'; chapterScrollY = 0; return; }   // 首页直达单元页，返回到首页
    for (const item of spellModeCards) {
      if (hit(item.rect, px, py)) { enterMode(item.mode, spellChapterId); return; }
    }
  } else if (state === 'spellConfig') {
    if (hit(spellConfigBack, px, py)) { state = (sightFlow && !sightSkipChapter) ? 'chapter' : 'spellMode'; return; }
    for (const opt of spellConfigOpts) {
      if (hit(opt.rect, px, py)) {
        if (sightFlow) sightDistractLevel = opt.value;
      else spellDistractLevel = opt.value;
        return;
      }
    }
    if (spellConfigStart && hit(spellConfigStart, px, py)) {
      if (sightFlow) startSightSpell(spellChapterId);
      else startSpellChapter(spellChapterId);
      return;
    }
  } else if (state === 'today') {
    if (hit(todayBackBtn, px, py)) { state = 'nav'; markDirty(); return; }   // 回首页要重画，否则今日数字是旧的
    if (todayReviewBtn && hit(todayReviewBtn, px, py)) {
      if (progress.getWrongWords().length) enterProgress('today');
      else { state = 'nav'; markDirty(); }
      return;
    }
    if (todayFlashBtn && hit(todayFlashBtn, px, py)) {
      if (flashPoolCount()) startFlash('today');
      else showToast('这个年级没有需要整词记的词');
      return;
    }
    if (todayShareBtn && hit(todayShareBtn, px, py)) { shareWeekly(); return; }
    // 近 7 天柱子：点哪根就把整页切到那天（点今天的柱子即回到今天）
    const ch = todayLayout && todayLayout.chart;
    if (ch && px >= ch.x0 && px <= ch.x0 + ch.colW * ch.days.length &&
      py >= ch.top && py <= ch.top + ch.h) {
      const i = Math.floor((px - ch.x0) / ch.colW);
      if (i >= 0 && i < ch.days.length && ch.days[i] !== todaySelDay) {
        todaySelDay = ch.days[i];
        markDirty();
      }
      return;
    }
    return;
  } else if (state === 'progress') {
    lastTouchY = py;   // 初始化滚动锚点，避免进入本页首帧跳动
    if (hit(progressBackBtn, px, py)) {
      state = (progressFrom === 'today') ? 'today' : (progressFrom === 'nav' ? 'nav' : 'spellMode');
      if (state === 'nav') markDirty();
      return;
    }
    if (hit(progressReviewBtn, px, py)) { startReviewWrong(); return; }
    if (hit(progressClearBtn, px, py)) {
      if (progressClearArmed) { progress.clearAll(); progressClearArmed = false; }
      else progressClearArmed = true;
      return;
    }
    return;
  } else if (state === 'dotConfig') {
    if (hit(dotConfigBack, px, py)) { state = 'nav'; return; } // 返回找字母主页
    for (const opt of dotConfigOpts) {
      if (hit(opt.rect, px, py)) { dotConfigPickMs = opt.ms; dotTimeSel = opt.ms; startDot(); return; } // 点时长即开局
    }
  } else if (state === 'match') {
    if (hit(matchBackBtn, px, py)) { state = 'spellMode'; return; }
    if (matchDone) { state = 'spellMode'; return; }   // 完成态点任意处返回
    for (const b of matchBlocks) {
      if (b.removed) continue;
      if (hit(b, px, py)) { onMatchTap(b); return; }
    }
  } else if (state === 'link') {
    // 连对弹框优先响应（按钮区域由 drawSpellDialog 写入，与拼写练习共用）
    if (linkSolved) {
      linkDragging = false;
      linkLastPoint = null;
      if (hit(spellDialogSpeakBtn, px, py)) { speakWord(linkFoundWord); return; }
      if (hit(spellNextBtn, px, py)) { linkSolved = false; return; }
      return;
    }
    if (hit(linkBackBtn, px, py)) { state = 'spellMode'; return; }
    if (linkDone) { state = 'spellMode'; return; }   // 完成态点任意处返回
    // 大小写版本切换：只翻显示标志，本局网格数据、进度、中文提示都不变
    if (hit(linkCaseBtn, px, py)) { linkLowercase = !linkLowercase; return; }
    // 目标行小喇叭：点击念该词（连线前听音）；仅在释义可视区内才响应。
    if (py >= linkListTop && py <= linkListBottom) {
      for (const sp of linkTargetSpeakers) {
        if (sp.rect.y >= linkListTop - sp.rect.h && hit(sp.rect, px, py)) { speakWord(sp.word); return; }
      }
    }
    // 底部释义区按下 = 滚动列表（与网格连线互斥，避免一边滑一边连线）
    if (linkListTop > 0 && py >= linkListTop && py <= linkListBottom && linkListContentH > 0) {
      linkListDragging = true;
      linkListLastY = py;
      linkDragging = false;
      linkLastPoint = null;
      return;
    }
    const idx = linkCellIndexAt(px, py);
    if (idx >= 0) {
      linkDragging = true;
      linkPath = [idx];
      linkLastPoint = { x: px, y: py };
    }
  } else if (state === 'dictation') {
    // 作答弹层优先响应
    if (dictQuizOpen) {
      const w = dictWords[dictIndex];
      if (dictCanAnswer(w.en)) {
        if (dictQuizBtns.speak && hit(dictQuizBtns.speak, px, py)) { speakWord(w.en); return; }
        if (dictQuizBtns.reveal && hit(dictQuizBtns.reveal, px, py)) {
          // 看答案：未拼对则记一次错词并揭晓；置 solved 仅为放行「下一个」按钮（不计正确）
          if (!dictSolved) { progress.recordWrong(currentGradeId, w.en, w.cn, 'dictation'); speakWord(w.en); }
          dictShowEn = true;
          dictSolved = true;
          return;
        }
        if (dictQuizBtns.next && dictSolved && hit(dictQuizBtns.next, px, py)) { dictGoto(1); return; }
        for (const tile of dictAnswerTiles) {
          if (tile.rect && hit(tile.rect, px, py)) { dictTapTile(tile.idx); return; }
        }
      } else {
        if (dictQuizBtns.yes && hit(dictQuizBtns.yes, px, py)) {
          progress.recordCorrect(currentGradeId, w.en, w.cn, 'dictation'); dictGoto(1); return;
        }
        if (dictQuizBtns.no && hit(dictQuizBtns.no, px, py)) {
          progress.recordWrong(currentGradeId, w.en, w.cn, 'dictation'); dictGoto(1); return;
        }
        if (dictQuizBtns.next && hit(dictQuizBtns.next, px, py)) { dictGoto(1); return; }
      }
      return;   // 弹层期间不响应底层按钮
    }
    if (hit(dictBackBtn, px, py)) { stopSpeakSequence(); state = 'spellMode'; return; }
    if (hit(dictPrevBtn, px, py)) { dictGoto(-1); return; }    if (hit(dictNextBtn, px, py)) { dictGoto(1); return; }
    if (hit(dictPlayBtn, px, py)) {
      dictPlaying = !dictPlaying;
      if (dictPlaying) {
        dictTimerMs = DICT_INTERVALS[dictIntervalIdx];
        dictPlayCurrent();
      } else {
        stopSpeakSequence();
      }
      return;
    }
    for (const b of dictModeBtns) {
      if (hit(b.rect, px, py)) { dictMode = b.mode; dictGoto(0); return; }
    }
    for (const b of dictIntervalBtns) {
      // 只调整节奏，不打断正在念的片段
      if (hit(b.rect, px, py)) {
        dictIntervalIdx = b.idx;
        dictTimerMs = DICT_INTERVALS[b.idx];
        return;
      }
    }
    if (hit(dictCardRect, px, py)) { dictQuizOpen = true; return; } // 点卡片打开作答弹层
    return;
  } else if (state === 'flash') {
    if (hit(flashBackBtn, px, py)) { state = flashFrom; if (flashFrom === 'nav') markDirty(); return; }   // 回学习记录页时该页每帧重算，不用缓存失效
    if (flashDone) {
      if (hit(flashAgainBtn, px, py)) startFlash(flashFrom);
      return;
    }
    if (hit(flashSpeaker, px, py)) { speakWord(flashQueue[flashIndex].en); return; }
    if (hit(flashChainBtn, px, py)) { flashReadChunks(); return; }
    if (hit(flashOkBtn, px, py)) { flashJudge(true); return; }
    if (hit(flashNgBtn, px, py)) { flashJudge(false); return; }
    return;
  } else if (state === 'meaning') {
    if (hit(mnBackBtn, px, py)) { state = 'spellMode'; markDirty(); return; }
    if (mnDone) {
      if (hit(mnAgainBtn, px, py)) startMeaning(mnChapter);
      return;
    }
    // 模式切换：作答前可切（重铺当前题，进度不丢）；作答后锁定，
    // 防止同一词换方向再答一次、重复记分。
    for (const t of mnTabs) {
      if (hit(t.rect, px, py)) {
        if (mnPicked >= 0) { showToast('先点下一题，再换方向'); return; }
        mnSetMode(t.mode); return;
      }
    }
    if (mnSpeaker && hit(mnSpeaker, px, py)) { speakWord(mnQueue[mnIdx].en); return; }
    if (mnNextBtn && hit(mnNextBtn, px, py)) { mnNext(); return; }
    for (const c of mnChoiceRects) {
      if (hit(c.rect, px, py)) { mnPick(c.idx); return; }
    }
    return;
  } else if (state === 'wordList') {
    // 与词典页一致：按下记账，抬手且未滑动才执行，避免顺手上滑时误点喇叭
    listTapAction = null;
    listTapMoved = false;
    listTouchStartX = px;
    listTouchStartY = py;
    lastTouchY = py;   // 初始化滚动锚点，第一个 touchMove 就能判定「点 or 滑」
    if (hit(wordListBackBtn, px, py)) {
      listTapAction = () => { listReadKey = ''; listReadIdx = -1; state = 'spellMode'; };
      return;
    }
    for (const sp of wordListReadBtns) {
      if (hit(sp.rect, px, py)) { listTapAction = () => readLettersInList(sp.word); return; }
    }
    for (const sp of wordListSpeakers) {
      if (hit(sp.rect, px, py)) { listTapAction = () => speakWord(sp.word); return; }
    }
  } else if (state === 'gameover') {
    if (hit(backBtn, px, py)) { stopAllAudio(); state = 'nav'; return; }
    if (gameoverReviewBtn && hit(gameoverReviewBtn, px, py)) { startReviewWrong(); return; }
    if (hit(restartBtn, px, py)) {
      if (lastMode === 'ball') startBall();
      else if (lastMode === 'dot') startDot();
      else startGame();
    }
  } else if (state === 'minpair') {
    if (hit(mpBackBtn, px, py)) { stopAllAudio(); state = 'nav'; navScrollY = 0; markDirty(); return; }
    if (hit(mpReplayBtn, px, py)) { speakWord(mpAnswer, mpAnswerGrade || mpGrade); return; }
    if (mpNextBtn && hit(mpNextBtn, px, py)) { mpNext(); return; }
    for (const c of mpChoiceRects) {
      if (hit(c.rect, px, py)) { mpPick(c.word); return; }
    }
    return;
  } else if (state === 'settings') {
    if (hit(settingsBackBtn, px, py)) { state = settingsFrom; return; }
    // 词库版本入口（面板里换完会回到这一页）
    if (settingsTbBtn && hit(settingsTbBtn, px, py)) { openTextbookPanel('settings'); return; }
    // 离线音频入口
    if (settingsAudioBtn && hit(settingsAudioBtn, px, py)) { enterAudioPack(); markDirty(); return; }
    // 学习报告入口（累计口径；进来一次就把里程碑标成已庆祝）
    if (settingsReportBtn && hit(settingsReportBtn, px, py)) { enterReport('settings'); markDirty(); return; }
    for (const o of settingsOptsBtns) {
      if (hit(o.rect, px, py)) {
        settings.set(o.field, o.idx);
        applyAudioSettings();   // 音量/语速即时生效（新建实例也会读设置）
        applyEyeCare();         // 护眼配色覆盖背景渐变
        markDirty();
        return;
      }
    }
    if (hit(settingsResetBtn, px, py)) {
      settings.reset();
      applyAudioSettings();
      applyEyeCare();
      showToast('已恢复默认设置');
      return;
    }
  } else if (state === 'report') {
    if (hit(reportBackBtn, px, py)) { state = reportFrom; markDirty(); return; }
    if (reportShareBtn && hit(reportShareBtn, px, py)) { shareReport(); return; }
  } else if (state === 'audioPack') {
    if (hit(audioPackBackBtn, px, py)) { state = 'settings'; markDirty(); return; }
    // 单册：未缓存 → 下载；已缓存 → 再校验一次（分包被清掉时能把状态纠正回来）
    for (const r of audioPackRows) {
      if (hit(r.btn, px, py)) {
        if (!audioPackDl) startPackDownload(r.grade);
        return;
      }
    }
    if (audioPackAllBtn && hit(audioPackAllBtn, px, py)) { startPackAll(); return; }
  } else if (state === 'settle') {
    if (settleAgainBtn && hit(settleAgainBtn, px, py)) { settleReplay(); return; }
    if (settleBackBtn && hit(settleBackBtn, px, py)) {
      if (settleNext === 'progress') progressClearArmed = false;
      if (settleNext === 'chapter') chapterScrollY = 0;
      state = settleNext;
      return;
    }
  } else if (state === 'playing') {
    if (hit(exitBtn, px, py)) { stopAllAudio(); state = 'confirmExit'; return; } // 发起退出 -> 弹框确认（先静音，别让字母第二遍念在弹框上）
    onTapLetter(px, py);
  } else if (state === 'ballMode') {
    ballOnDown(px, py);
  } else if (state === 'ballConfig') {
    if (ballConfigBack && hit(ballConfigBack, px, py)) { state = 'nav'; return; }
    if (ballConfigOpts) {
      for (const o of ballConfigOpts) {
        if (hit(o.rect, px, py)) { ballConfigPick = o.n; ballDifficulty = o.n; ballMinChain = BALL_DEFAULT_CHAIN; markDirty(); startBall(); return; } // 点档位即开局
      }
    }
  } else if (state === 'dotMode') {
    if (hit(dotExitBtn, px, py)) { stopAllAudio(); state = 'confirmExit'; return; } // 发起退出 -> 弹框确认（同上，先静音）
    onTapDot(px, py);
  } else if (state === 'confirmExit') {
    if (hit(exitConfirmBtn, px, py)) {
      // 确定退出：保存最高分与上次得分，返回导航页（不进结算页，但数据保持连续）
      if (lastMode === 'ball') {
        ballBest = progress.touchLetterBest('ball', score);
        lastBallScore = score;
      } else if (lastMode === 'dot') {
        dotBest = progress.touchLetterBest('dot', score);
        lastDotScore = score;
      } else {
        best = progress.touchLetterBest('drop', score);
        lastDropScore = score;
      }
      state = 'nav';
      return;
    }
    if (hit(exitCancelBtn, px, py)) {
      // 继续游戏：解除暂停（恢复到对应玩法）
      state = (lastMode === 'dot') ? 'dotMode' : (lastMode === 'ball' ? 'ballMode' : 'playing');
      lastTime = nowMs();
      // 修复死锁：掉落玩法在「本组清空→定时器开下一组」的窗口内退出时，
      // 定时器回调若在 confirmExit 状态下触发会被 state 判断吞掉，回来后 groupActive=false
      // 且再无定时器，屏幕永久无字母。取消时若正处于该窗口，主动清掉旧定时器并补开一组。
      if (lastMode !== 'dot' && !groupActive) {
        if (groupTimer) { clearTimeout(groupTimer); groupTimer = null; }
        startGroup();
      }
      return;
    }
  } else if (state === 'spell') {
    // 返回：复习时按来源回（首页 / 错词本），普通拼写回模式页
    if (hit(spellBackBtn, px, py)) { stopAllAudio(); state = spellFromReview ? (reviewFrom === 'nav' ? 'nav' : 'progress') : 'spellMode'; return; }
    if (spellSolved) {
      if (hit(spellDialogSpeakBtn, px, py)) { speakWord(spellWord); return; } // 答对弹框：再听一遍发音
      if (hit(spellNextBtn, px, py)) nextSpellWord(); // 答对弹框：下一个
      return;
    }
    if (spellSpeakerBtn && hit(spellSpeakerBtn, px, py)) { speakWord(spellWord); return; } // 重听单词
    if (spellReadBtn && hit(spellReadBtn, px, py)) { readLettersHere(); return; } // 读字母：逐字母念出当前单词（拼错后才出现）
    if (spellCnBtn && hit(spellCnBtn, px, py)) { spellShowCn = !spellShowCn; markDirty(); return; } // 看中文 / 收起中文
    if (spellSightMode) {
      for (const blk of spellBlockRects) {
        if (hit(blk, px, py)) { toggleBlock(blk.bi); return; }
      }
      return;
    }
    for (const tile of spellTileRects) {
      if (hit(tile, px, py)) { toggleCandidate(tile.idx); return; }
    }
  } else if (state === 'order') {
    if (orderBackBtn && hit(orderBackBtn, px, py)) { stopAllAudio(); state = 'spellMode'; return; }
    if (orderSolved) {
      if (hit(spellDialogSpeakBtn, px, py)) { speakWord(orderFocus ? orderFocus.en : ''); return; }
      if (hit(spellNextBtn, px, py)) { nextOrderSentence(); return; }
      return;
    }
    if (orderAnswerOpen) {
      if (spellDialogSpeakBtn && hit(spellDialogSpeakBtn, px, py)) { speakWord(orderFocus ? orderFocus.en : ''); return; }
      if (spellNextBtn && hit(spellNextBtn, px, py)) { orderAnswerOpen = false; markDirty(); return; }
      return;
    }
    if (orderHelpBtn && hit(orderHelpBtn, px, py)) { orderAnswerOpen = true; orderHelpUsed = true; markDirty(); return; }
    if (orderSpkBtn && hit(orderSpkBtn, px, py)) { speakWord(orderFocus ? orderFocus.en : ''); return; }
    for (const b of orderRects) {
      if (hit(b, px, py)) { toggleOrderWord(b.idx); return; }
    }
  }
}
adapter.onTouchStart(handleTouchStart);

// 列表上下拖动滚动（grade / chapter / wordList 三个状态生效）
const handleTouchMove = (e) => {
  const pMove = getPoint(e);
  if (pMove) sampleScroll(pMove.y);    // 给抬手惯性攒速度样本
  markDirty();   // 滚动 / 连线 / 拖动都会改画面，下一帧重绘
  if (state === 'ballMode') { const pb = getPoint(e); if (pb) ballOnMove(pb.x, pb.y); lastTouchY = null; return; }
  // 字母连连：拖动经过相邻格子时延长连线路径
  if (state === 'link') {
    // 释义列表滚动优先：手指上下拖时把剩余中文滑进可视区
    if (linkListDragging) {
      const p = getPoint(e);
      if (p) {
        if (linkListLastY !== null) applyScrollDelta('linkList', p.y - linkListLastY);
        linkListLastY = p.y;
      }
      lastTouchY = null;
      return;
    }
    if (linkDragging && !linkSolved && !linkDone) {
      const p = getPoint(e);
      if (p) {
        const from = linkLastPoint || p;
        const dx = p.x - from.x, dy = p.y - from.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // 按 8px 步长插值：手指快速划过时补齐中间格子，
        // 否则 touchMove 采样稀疏，会因「必须四邻接」而中途断线。
        const steps = Math.min(80, Math.max(1, Math.ceil(dist / 8)));
        for (let s = 1; s <= steps; s++) {
          const x = from.x + dx * s / steps;
          const y = from.y + dy * s / steps;
          const idx = linkCellIndexAt(x, y);
          if (idx >= 0) linkExtendPath(idx);
        }
        linkLastPoint = { x: p.x, y: p.y };
      }
    } else {
      linkLastPoint = null;
    }
    lastTouchY = null;
    return;
  }
  // 首页：整页纵向滑动 + 册次 chip 行横向滑动（两者互不干扰）
  if (state === 'nav') {
    const p0 = getPoint(e);
    if (!p0) return;
    // 册次 chip 行：窄屏时可左右拖着滑
    if (navChipDrag) {
      const dx = p0.x - navChipDrag.x0;
      if (Math.abs(dx) > 6 && navChipMaxScroll > 0) navChipDrag.moved = true;
      if (navChipDrag.moved) {
        navBookScrollX = Math.max(0, Math.min(navChipMaxScroll, navChipDrag.scroll0 - dx));
        navChipDrag.id = null;                  // 划走了就不算点中某一册
      }
    }
    // 整页纵向滑动：超过阈值即判定为滑动，取消待点的单元卡
    if (navTouchStartY !== null) {
      const dy = p0.y - navTouchStartY;
      if (Math.abs(dy) > 8) navTouchMoved = true;
      if (navTouchMoved) {
        // dy 是相对起手的累计位移 → 先算目标偏移，再折成增量交给统一入口
        // （直接传目标值会被 applyScrollDelta 再取反一次，形成 2 倍速度 + 漂移）
        const target = Math.max(0, Math.min(navMaxScrollY, navScrollStartY - dy));
        applyScrollDelta('nav', navScrollY - target);
        navPendingCard = null;
        navChipDrag = null;
      }
    }
    lastTouchY = null;
    return;
  }
  // 词典「用法」弹层：只滚弹层，底下的列表一动不动
  if (state === 'lexicon' && lexSentPanel) {
    const pp = getPoint(e);
    if (pp && lexSentDragY !== null) {
      applyScrollDelta('lexSent', pp.y - lexSentDragY);
      lexSentDragY = pp.y;
    }
    lastTouchY = null;
    return;
  }
  if (state !== 'grade' && state !== 'chapter' && state !== 'wordList' && state !== 'progress' && state !== 'lexicon') { lastTouchY = null; return; }
  const p = getPoint(e);
  if (!p) return;
  if (lastTouchY !== null) {
    const dy = p.y - lastTouchY;
    if (state === 'grade') {
      if (Math.abs(p.y - gradeTouchStartY) > 8) gradeTouchMoved = true;
      applyScrollDelta('grade', dy);
    } else if (state === 'chapter') {
      if (Math.abs(p.y - chapterTouchStartY) > 8) chapterTouchMoved = true;
      applyScrollDelta('chapter', dy);
    } else if (state === 'wordList') {
      // 位移一超阈值就认定是滑动：本次起手记下的点击作废
      if (Math.abs(p.y - listTouchStartY) > 8 || Math.abs(p.x - listTouchStartX) > 8) {
        listTapMoved = true;
        listTapAction = null;
      }
      applyScrollDelta('wordList', dy);
    } else if (state === 'lexicon') {
      if (lexAudioDl) return;                                     // 下载遮罩期间不滚动
      // 横竖任一方向超阈值都算滑动（列表也有横向手势），点击作废，别「点了又滑」
      if (Math.abs(p.y - lexTouchStartY) > 6 || Math.abs(p.x - lexTouchStartX) > 6) {
        lexTapMoved = true;
        lexTapAction = null;
      }
      if (Math.abs(p.y - lexTouchStartY) > 6) lexStopTyping();    // 一拖动就收键盘，别挡视线
      applyScrollDelta('lexicon', dy);
    } else if (state === 'progress') {
      applyScrollDelta('progress', dy);
    }
  }
  lastTouchY = p.y;
};
adapter.onTouchMove(handleTouchMove);

function handleTouchEnd() {
  markDirty();   // 抬手后可能结算连线 / 进入下一页，静态页也要重绘一次
  if (state === 'ballMode') { ballOnUp(); markDirty(); }
  // 抬手带着速度就让它再滑一段（惯性）；轻点没有位移样本，v≈0 直接跳过
  const vEnd = takeScrollVelocity();
  if (lastScrollKind) {
    startMomentum(lastScrollKind, vEnd);
    lastScrollKind = '';
  }
  lexSentDragY = null;
  // 列表页（词典 / 全部单词）：按下记下的动作，只有「抬手且全程没滑」才执行
  // 放在最前面，因为它可能切页，后面的状态分支要看到最新的 state
  if (lexTapAction) {
    const fn = lexTapAction;
    lexTapAction = null;
    lexTapMoved = false;
    fn();
    markDirty();
  } else {
    lexTapAction = null;
    lexTapMoved = false;
  }
  if (listTapAction) {
    const fn = listTapAction;
    listTapAction = null;
    listTapMoved = false;
    fn();
    markDirty();
  } else {
    listTapAction = null;
    listTapMoved = false;
  }
  // 释义列表拖动结束（无论当前什么状态都清掉，避免残留）
  linkListDragging = false;
  linkListLastY = null;
  // 首页册次 chip：抬手且没划走，才算点中这一册
  if (navChipDrag) {
    const d = navChipDrag;
    navChipDrag = null;
    // 网页版：锁住的册不切，只弹「去微信小游戏玩」
    if (!d.moved && d.id && gradeLocked(d.id)) { showWxPromo(); }
    else if (!d.moved && d.id) { navBookId = d.id; saveBook(); markDirty(); }
  }
  // 首页单元/辨音卡：抬手且没滑动才进入（滑动手势已在 onTouchMove 里清空 pending）
  if (state === 'nav' && !navTouchMoved && navPendingCard) {
    const cid = navPendingCard.id;
    navPendingCard = null;
    navTouchStartY = null;
    if (cid === '__minpair') {
      const bid = navBookId || currentGradeId;
      if (!needGradeDownload(bid)) {
        setCurrentGrade(bid);
        enterMinPair(bid);
      } else {
        navPendingMinPair = true;
        startGradeLoad(bid);   // 先下该册发音，回调里进辨音页
      }
    } else {
      const bid = navBookId || currentGradeId;
      setCurrentGrade(bid);
      spellChapterId = cid;
      sightFlow = false;
      chapterScrollY = 0;
      if (!needGradeDownload(bid)) {
        state = 'spellMode';
      } else {
        navPendingChapter = cid;
        startGradeLoad(bid);
      }
    }
  }
  navPendingCard = null;
  navTouchStartY = null;
  if (state === 'grade' && !gradeTouchMoved && gradePendingCard) {
    const id = gradePendingCard;
    gradePendingCard = null;
    enterGrade(id);
  }
  if (state === 'chapter' && !chapterTouchMoved && chapterPendingCard) {
    const id = chapterPendingCard;
    chapterPendingCard = null;
    spellChapterId = id;
    state = sightFlow ? 'spellConfig' : 'spellMode';
  }
  // 字母连连：抬手结算本次连线
  if (state === 'link' && linkDragging) {
    linkDragging = false;
    linkLastPoint = null;
    resolveLinkPath();
  }
  gradePendingCard = null;
  lastTouchY = null;
}
adapter.onTouchEnd(handleTouchEnd);

// ============ 转发分享 ============
// 微信小游戏的「转发给朋友 / 分享到朋友圈」菜单默认置灰、不可点击，必须由游戏代码
// 主动调用 showShareMenu 打开；否则即使正式版+已认证，右上角这两个图标仍是灰的。
// 认证/发布只给「使用资格」，开关本身要代码来开。全部经 adapter 收口，不直接碰 wx。
const SHARE_TITLE = '字母拼拼 · 听音辨形，边玩边学英语字母和单词';
const SHARE_QUERY = 'from=share';
let shareImagePath = '';  // 5:4 转发图临时路径；生成失败则留空，回退微信默认 logo

// 用离屏 Canvas 现画一张 5:4 转发卡片图，导出为临时文件路径。
// 不指定 imageUrl 时微信会用后台配置的小游戏 logo，故生成失败不影响分享可用性。
function buildShareImage() {
  if (typeof adapter.createCanvas !== 'function') return;
  try {
    const sc = adapter.createCanvas();           // 第二次调用返回离屏画布
    const sw = 500, sh = 400;                    // 官方推荐 5:4
    sc.width = sw;
    sc.height = sh;
    const c = sc.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0, '#fff3e0');
    g.addColorStop(1, '#ffd28a');
    c.fillStyle = g;
    c.fillRect(0, 0, sw, sh);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#5a2d00';
    c.font = '76px sans-serif';
    c.fillText('字母拼拼', sw / 2, sh / 2 - 46);
    c.fillStyle = '#8a5a2b';
    c.font = '34px sans-serif';
    c.fillText('听音辨形 · 拼词启蒙', sw / 2, sh / 2 + 38);
    c.font = '26px sans-serif';
    c.fillStyle = '#a06a33';
    c.fillText('点开一起学英语', sw / 2, sh / 2 + 96);
    if (typeof sc.toTempFilePathSync === 'function') {
      shareImagePath = sc.toTempFilePathSync({
        x: 0, y: 0, width: sw, height: sh, destWidth: sw, destHeight: sh
      }) || '';
    }
  } catch (e) {
    shareImagePath = '';  // 任何异常都回退默认 logo，不影响分享
  }
}

// 组装自定义转发卡片；图片仅在成功生成时带上。
function shareCard() {
  const card = { title: SHARE_TITLE, query: SHARE_QUERY };
  if (shareImagePath) card.imageUrl = shareImagePath;
  return card;
}

// ===== 学习周报 =====
// 用近 7 天真实数据画一张周卡（离屏画布，5:4），供「分享周报」主动转发。
// 生成失败时返回空串，调用方仍能分享纯文案卡片，不影响使用。
function buildWeeklyImage() {
  if (typeof adapter.createCanvas !== 'function') return '';
  try {
    const sc = adapter.createCanvas();          // 第二次调用返回离屏画布
    const sw = 500, sh = 400;
    sc.width = sw; sc.height = sh;
    const c = sc.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0, '#fff6e8'); g.addColorStop(1, '#ffdfae');
    c.fillStyle = g; c.fillRect(0, 0, sw, sh);
    c.textAlign = 'center'; c.textBaseline = 'middle';

    const recent = progress.getRecent(7);
    const streak = progress.getStreak();
    const weekWords = recent.reduce((a, d) => a + d.words, 0);
    const weekDur = recent.reduce((a, d) => a + (d.duration || 0), 0);
    const weekGames = recent.reduce((a, d) => a + (d.letterGames || 0), 0);
    let wp = 0, wc = 0;
    recent.forEach((d) => { wp += d.practice; wc += d.correct; });
    const acc = wp > 0 ? Math.round(wc * 100 / wp) : 0;

    c.fillStyle = '#5a2d00'; c.font = 'bold 40px sans-serif';
    c.fillText('我的英语周报', sw / 2, 46);
    c.fillStyle = '#b99274'; c.font = '20px sans-serif';
    c.fillText('字母拼拼 · 最近 7 天', sw / 2, 80);

    // 三个关键数字
    const stats = [
      { v: String(weekWords), l: '本周学了' },
      { v: acc + '%', l: '正确率' },
      { v: String(streak), l: '连续天数' }
    ];
    stats.forEach((s, i) => {
      const cx = sw * (0.22 + i * 0.28);
      c.fillStyle = '#ff7a18'; c.font = 'bold 38px sans-serif';
      c.fillText(s.v, cx, 132);
      c.fillStyle = '#8a5a2b'; c.font = '19px sans-serif';
      c.fillText(s.l, cx, 168);
    });

    // 7 天柱状图
    const chartTop = 206, chartH = 102;
    const barW = 34, gap = (sw - 80 - barW * 7) / 6;
    let maxW = 5;
    recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
    const WD = ['日', '一', '二', '三', '四', '五', '六'];
    recent.forEach((d, i) => {
      const x = 40 + i * (barW + gap) + barW / 2;
      const bh = d.words > 0 ? Math.max(6, Math.round(chartH * d.words / maxW)) : 0;
      if (bh > 0) {
        c.fillStyle = (i === recent.length - 1) ? '#ff7a18' : 'rgba(255,150,70,0.65)';
        c.fillRect(x - barW / 2, chartTop + chartH - bh, barW, bh);
        c.fillStyle = '#c85a0c'; c.font = '15px sans-serif';
        c.fillText(String(d.words), x, chartTop + chartH - bh - 12);
      }
      const p = String(d.day).split('-');
      const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
      c.fillStyle = '#b99274'; c.font = '16px sans-serif';
      c.fillText(WD[wd], x, chartTop + chartH + 18);
    });

    c.fillStyle = '#a06a33'; c.font = '18px sans-serif';
    c.fillText('本周学习 ' + fmtDuration(weekDur) + ' · 字母游戏 ' + weekGames + ' 局', sw / 2, sh - 48);
    c.fillStyle = '#b99274'; c.font = '16px sans-serif';
    c.fillText('每天一点，进步看得见', sw / 2, sh - 22);

    if (typeof sc.toTempFilePathSync === 'function') {
      return sc.toTempFilePathSync({ x: 0, y: 0, width: sw, height: sh, destWidth: sw, destHeight: sh }) || '';
    }
    return '';
  } catch (e) {
    return '';
  }
}

// 主动分享周报：生成周卡并调起转发面板；无图也能分享文案。
function shareWeekly() {
  const img = buildWeeklyImage();
  const title = '我在「字母拼拼」连续学了 ' + progress.getStreak() + ' 天，一起加入吧';
  try {
    if (typeof adapter.shareAppMessage === 'function') {
      adapter.shareAppMessage(Object.assign({ title: title, query: SHARE_QUERY }, img ? { imageUrl: img } : {}));
    } else {
      showToast('周报已生成，可从右上角菜单转发');
    }
  } catch (e) {
    showToast('分享暂不可用，请稍后再试');
  }
}

// 初始化分享能力：打开右上角菜单、设置被动/朋友圈卡片、预生成转发图。
function initShare() {
  if (typeof adapter.showShareMenu === 'function') {
    try { adapter.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }); } catch (e) {}
  }
  if (typeof adapter.onShareAppMessage === 'function') {
    try { adapter.onShareAppMessage(shareCard); } catch (e) {}
  }
  if (typeof adapter.onShareTimeline === 'function') {
    // 朋友圈为 beta、仅 Android；不指定 imageUrl 时用默认 logo，标题用同一句
    try { adapter.onShareTimeline(() => ({ title: SHARE_TITLE, query: SHARE_QUERY })); } catch (e) {}
  }
  buildShareImage();
}

initShare();

// ============ 学习报告（累计口径）============
// 和「学习周报」分工：「周报」看最近 7 天这个窗口，会掉出、断更就空；
// 「报告」看这本词库从第一天到现在的累计（stats.durationSec / known / activeDays），
// 只有涨不会掉，才有资格当家长的成长凭证。
// 累计达成里程碑（1/5/10/20/50/100 小时）只在首页给一条提示条 + 设置页一枚小点，
// 看过即消，不弹窗、不重复——主动分享一年也就十几次。
const REPORT_MS_KEY = 'letter_report_ms_v1';
const REPORT_MS = [1, 5, 10, 20, 50, 100];   // 小时

function reportCelebrated() {
  try { return Number(adapter.getStorageSync(REPORT_MS_KEY)) || 0; } catch (e) { return 0; }
}

function markReportCelebrated(h) {
  try { adapter.setStorageSync(REPORT_MS_KEY, String(h)); } catch (e) {}
}

// 累计秒数已经达成的最高里程碑（小时），0 = 还没学满 1 小时
function reportMilestone(sec) {
  const s = Math.max(0, Number(sec) || 0);
  let hit = 0;
  for (let i = 0; i < REPORT_MS.length; i++) {
    if (s >= REPORT_MS[i] * 3600) hit = REPORT_MS[i];
  }
  return hit;
}

// 有没庆祝过的里程碑就返回那个小时数（首页提示条 / 设置页小点用），否则 0
function reportPending() {
  const ms = reportMilestone(progress.getStats().durationSec);
  return ms > reportCelebrated() ? ms : 0;
}

function enterReport(from) {
  reportFrom = from || 'settings';
  state = 'report';
  const ms = reportMilestone(progress.getStats().durationSec);
  if (ms > 0) markReportCelebrated(ms);   // 看过就算庆祝过，不再提示
}

function reportBookLabel() {
  const g = GRADES.find((x) => x.id === currentGradeId);
  return textbook.info().name + (g ? ' · ' + g.title : '');
}

// 5:4 报告卡：累计时长当大数字，7 天柱状图当佐证，比「周报」更适合晒成长
function buildReportImage() {
  if (typeof adapter.createCanvas !== 'function') return '';
  try {
    const sc = adapter.createCanvas();
    const sw = 500, sh = 400;
    sc.width = sw; sc.height = sh;
    const c = sc.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, sh);
    g.addColorStop(0, '#fff6e8'); g.addColorStop(1, '#ffdfae');
    c.fillStyle = g; c.fillRect(0, 0, sw, sh);
    c.textAlign = 'center'; c.textBaseline = 'middle';

    const st = progress.getStats();
    c.fillStyle = '#5a2d00'; c.font = 'bold 34px sans-serif';
    c.fillText('我的英语学习报告', sw / 2, 46);
    c.fillStyle = '#b99274'; c.font = '18px sans-serif';
    c.fillText(reportBookLabel(), sw / 2, 78);

    c.fillStyle = '#ff7a18'; c.font = 'bold 54px sans-serif';
    c.fillText(st.durationSec > 0 ? fmtDuration(st.durationSec) : '刚刚开始', sw / 2, 136);
    c.fillStyle = '#a06a33'; c.font = '18px sans-serif';
    c.fillText('累计学习时长', sw / 2, 178);

    const acc = st.practice > 0 ? Math.round(st.correct * 100 / st.practice) : 0;
    const stats = [
      { v: String(st.known), l: '认识单词' },
      { v: String(st.activeDays), l: '学习天数' },
      { v: acc + '%', l: '正确率' }
    ];
    stats.forEach((s, i) => {
      const cx = sw * (0.22 + i * 0.28);
      c.fillStyle = '#5a2d00'; c.font = 'bold 32px sans-serif';
      c.fillText(s.v, cx, 224);
      c.fillStyle = '#8a5a2b'; c.font = '17px sans-serif';
      c.fillText(s.l, cx, 254);
    });

    // 近 7 天小柱图：给累计数字一个“最近还在坚持”的佐证
    const recent = progress.getRecent(7);
    const chartTop = 292, chartH = 62;
    const barW = 26, gap = (sw - 90 - barW * 7) / 6;
    let maxW = 4;
    recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
    const WD = ['日', '一', '二', '三', '四', '五', '六'];
    recent.forEach((d, i) => {
      const x = 45 + i * (barW + gap) + barW / 2;
      const bh = d.words > 0 ? Math.max(5, Math.round(chartH * d.words / maxW)) : 0;
      if (bh > 0) {
        c.fillStyle = (i === recent.length - 1) ? '#ff7a18' : 'rgba(255,150,70,0.65)';
        c.fillRect(x - barW / 2, chartTop + chartH - bh, barW, bh);
      }
      const p = String(d.day).split('-');
      const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
      c.fillStyle = '#b99274'; c.font = '15px sans-serif';
      c.fillText(WD[wd], x, chartTop + chartH + 16);
    });

    c.fillStyle = '#a06a33'; c.font = '17px sans-serif';
    c.fillText('连续 ' + progress.getStreak() + ' 天 · 每天一点，进步看得见', sw / 2, sh - 22);

    if (typeof sc.toTempFilePathSync === 'function') {
      return sc.toTempFilePathSync({ x: 0, y: 0, width: sw, height: sh, destWidth: sw, destHeight: sh }) || '';
    }
    return '';
  } catch (e) {
    return '';
  }
}

function shareReport() {
  const img = buildReportImage();
  const st = progress.getStats();
  const title = st.durationSec > 0
    ? ('我在「字母拼拼」累计学了 ' + fmtDuration(st.durationSec) + '，认识 ' + st.known + ' 个单词')
    : '我在「字母拼拼」开始学英语啦，一起加入吧';
  try {
    if (typeof adapter.shareAppMessage === 'function') {
      adapter.shareAppMessage(Object.assign({ title: title, query: SHARE_QUERY }, img ? { imageUrl: img } : {}));
    } else {
      showToast('报告已生成，可从右上角菜单转发');
    }
  } catch (e) {
    showToast('分享暂不可用，请稍后再试');
  }
}

function drawReport() {
  ctx.fillStyle = tone(bgGrad);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  reportBackBtn = { x: 14, y: 14 + SAFE_TOP, w: 52, h: 40 };
  drawBackButton(reportBackBtn);

  ctx.fillStyle = tone(inkTitle('#5a2d00'));
  ctx.font = '' + TYPE_T1 + 'px sans-serif';
  ctx.fillText('学习报告', W / 2, TITLE_Y);
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = TYPE_T3 + 'px sans-serif';
  ctx.fillText(reportBookLabel(), W / 2, SUB_Y);

  const st = progress.getStats();
  const cardX = 16, cardW2 = W - 32;

  // 分享按钮先定位（吸底），两卡的高度与位置在它上面的空间里居中排
  const btnH = 52;
  const btnY = CONTENT_BOTTOM - btnH - 10;
  reportShareBtn = { x: cardX, y: btnY, w: cardW2, h: btnH };

  const c1h = 132;
  const availTop = SUB_Y + 22;
  const availBottom = btnY - 30;              // 给「口径说明」留一行
  // 图表卡吃掉一部分余量，别让页面下半截空着
  const spare = Math.max(0, availBottom - availTop - (c1h + 14 + 236));
  const c2h = 236 + Math.min(84, spare * 0.55);
  const extra = Math.max(0, availBottom - availTop - (c1h + 14 + c2h));
  const c1y = availTop + Math.min(28, extra * 0.4);   // 顶部略偏上，重心不飘
  const c2y = c1y + c1h + 14 + Math.min(16, extra * 0.3);

  // 主卡：累计时长（全页唯一的大数字）
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c1y, cardW2, c1h, 18);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkSub('#a06a33'));
  ctx.font = Math.min(13, W * 0.035) + 'px sans-serif';
  ctx.fillText('累计学习', cardX + 18, c1y + 24);
  if (st.practice > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.fillText('正确率 ' + Math.round(st.correct * 100 / st.practice) + '%', cardX + cardW2 - 18, c1y + 24);
    ctx.textAlign = 'left';
  }

  const durTxt = st.durationSec > 0 ? fmtDuration(st.durationSec) : '还没开始';
  let durFs = Math.min(38, W * 0.10);
  ctx.font = durFs + 'px sans-serif';
  // 「10 小时 20 分」这种长文案按宽度降字号，绝不让它顶出卡片
  while (measureTextCached(durTxt) > cardW2 - 40 && durFs > 20) {
    durFs -= 2;
    ctx.font = durFs + 'px sans-serif';
  }
  ctx.fillStyle = tone(st.durationSec > 0 ? inkText('#5a2d00') : inkSubSoft('#b99274'));
  ctx.fillText(durTxt, cardX + 18, c1y + 66);

  ctx.fillStyle = tone(inkSub('#8a5a2b'));
  ctx.font = Math.min(13.5, W * 0.036) + 'px sans-serif';
  ctx.fillText('认识 ' + st.known + ' 词 · 学习 ' + st.activeDays + ' 天 · 连续 ' + progress.getStreak() + ' 天',
    cardX + 18, c1y + c1h - 26);

  // 近 7 天：只做趋势佐证，全空就给一句提示，别让家长看到一排空柱子
  ctx.fillStyle = tone(surface(0.95));
  roundRectPath(ctx, cardX, c2y, cardW2, c2h, 18);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = tone(inkText('#5a2d00'));
  ctx.font = Math.min(16, W * 0.043) + 'px sans-serif';
  ctx.fillText('近 7 天', cardX + 18, c2y + 24);

  const recent = progress.getRecent(7);
  const weekWords = recent.reduce((a, d) => a + d.words, 0);
  const weekDur = recent.reduce((a, d) => a + (d.duration || 0), 0);
  ctx.textAlign = 'right';
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(13, W * 0.035) + 'px sans-serif';
  ctx.fillText(weekWords > 0 ? (weekWords + ' 词 · ' + fmtDurShort(weekDur)) : '本周还没练', cardX + cardW2 - 18, c2y + 24);

  const chartTop = c2y + 46;
  const chartH = Math.max(48, c2h - 46 - 24);
  const innerX = cardX + 18;
  const innerW = cardW2 - 36;
  const barW = Math.min(30, innerW / 9);
  const slot = innerW / 7;
  let maxW = 4;
  recent.forEach((d) => { if (d.words > maxW) maxW = d.words; });
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  recent.forEach((d, i) => {
    const cx = innerX + slot * i + slot / 2;
    const bh = d.words > 0 ? Math.max(6, Math.round((chartH - 16) * d.words / maxW)) : 0;
    if (bh > 0) {
      ctx.fillStyle = tone(i === recent.length - 1 ? inkKey('#ff7a18') : inkCard('#ff7a18'));
      roundRectPath(ctx, cx - barW / 2, chartTop + chartH - bh, barW, bh, 5);
      ctx.fill();
      ctx.fillStyle = tone(inkSub('#c85a0c'));
      ctx.font = Math.min(12, W * 0.032) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(d.words), cx, chartTop + chartH - bh - 10);
    } else {
      // 没练的那天：一根极浅的底座，保持七列视觉连续
      ctx.fillStyle = tone(inkTrack());
      roundRectPath(ctx, cx - barW / 2, chartTop + chartH - 4, barW, 4, 2);
      ctx.fill();
    }
    const p = String(d.day).split('-');
    const wd = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay();
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.min(12, W * 0.032) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(WD[wd], cx, chartTop + chartH + 13);
  });
  // 整周空着：图表区中间给一句人话，别让家长对着一片空底座发愣
  if (weekWords <= 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = tone(inkSubSoft('#b99274'));
    ctx.font = Math.min(13, W * 0.035) + 'px sans-serif';
    ctx.fillText('这周还没开始，今天练一个词试试', W / 2, chartTop + chartH * 0.5);
  }
  ctx.textAlign = 'left';

  // 口径说明：紧跟图表卡（它解释的是这套数字从哪来），页脚空白留给吸底按钮
  ctx.fillStyle = tone(inkSubSoft('#b99274'));
  ctx.font = Math.min(11.5, W * 0.03) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('数据统计于当前词库，换词库后单独累计', W / 2, Math.min(btnY - 18, c2y + c2h + 20));

  ctx.fillStyle = tone(inkKey('#ff7a18'));
  roundRectPath(ctx, reportShareBtn.x, reportShareBtn.y, reportShareBtn.w, reportShareBtn.h, 16);
  ctx.fill();
  ctx.fillStyle = tone(inkKeyText('#ffffff'));
  ctx.font = '26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('分享给朋友', W / 2, btnY + btnH / 2);
}

// 真实单词发音取不到时（分包未就绪 / 清单缺条 / 播放失败），
// 音频层会静默改念字母；这里补一句提示，免得家长以为「这词就读成这样」。
// 本轮没配发音的册（人教三下 / 四下 / 五上 / 六上）单独说清楚，别让家长以为是坏词。
setFallbackNotifier(() => {
  const g = GRADES.find((x) => x.id === currentGradeId);
  if (g && g.noAudio) showToast('本册配音准备中，暂时没有发音');
  else showToast('这个词暂时没有录音');
});

// ---- 注册前后台生命周期（缺 API 的老基础库静默跳过，不影响游戏）----
if (typeof adapter.onHide === 'function') {
  try { adapter.onHide(handleHide); } catch (e) { console.log('[life] onHide 注册失败', e); }
}
if (typeof adapter.onShow === 'function') {
  try { adapter.onShow(handleShow); } catch (e) { console.log('[life] onShow 注册失败', e); }
}

// 首次进来先问一句用哪套词库：入口藏在首页角落和设置页里，很多人根本不会去点，
// 结果拿错书学一学期。点「先用外研 Join In」也算答过，之后不再弹。
// 自检脚本跑在 Node 里（有 process.versions.node，且不是小游戏运行时），默认不弹，
// 否则每个用例都会被这层遮罩拦住；check_tb_first.js 会用 global.__LETTERDROP_FIRSTRUN__ 打开它。
const NODE_TEST_ENV = (typeof process !== 'undefined' && process.versions && !!process.versions.node);
const firstRunEnabled = !NODE_TEST_ENV ||
  (typeof global !== 'undefined' && !!global.__LETTERDROP_FIRSTRUN__);
if (firstRunEnabled && isFirstRunForTextbook()) {
  tbPanel = true;
  tbPanelFirst = true;
  tbPanelFrom = 'nav';
}

// 启动渲染循环
raf(loop);

// 仅给离线自检用（tools/check_flash_draw.js）：小程序运行时不会读这个导出。
if (typeof module !== 'undefined') {
  module.exports = {
    __debug: {
      // 词库版本：切换、册次、离线音频范围（供 tools/check_textbook.js 校验）
      textbooks: function () {
        return textbook.list().map(function (t) {
          return { id: t.id, name: t.name, ready: !!t.ready, count: t.count };
        });
      },
      currentTextbook: function () { return textbook.current(); },
      setTextbook: function (id) { return applyTextbook(id, true); },
      tbPanelState: function () {
        draw();
        return {
          open: !!tbPanel,
          first: !!tbPanelFirst,
          cards: tbPanelCards.map(function (c) { return { id: c.id, ready: !!c.ready, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }),
          close: tbPanelClose ? { x: tbPanelClose.x, y: tbPanelClose.y, w: tbPanelClose.w, h: tbPanelClose.h } : null
        };
      },
      openTbPanel: function (from) { openTextbookPanel(from); return tbPanel; },
      grades: function () {
        return GRADES.map(function (g) {
          return { id: g.id, title: g.title, noAudio: !!g.noAudio, pkg: g.pkg || null };
        });
      },
      packGrades: function () { return packGrades(); },
      enterGradeState: function (id) { enterGrade(id); return state; },
      bookWordCount: function () { return (BOOK && BOOK.all && BOOK.all.words.length) || 0; },
      currentBookId: function () { return currentGradeId; },
      sentOrder: function (en) {
        // 例句弹层实际用的顺序（以当前册为锚），自检直接看这个，不用在脚本里复刻算法
        const arr = sentListFor(currentGradeId, en);
        return sortSentByNear(arr).map(function (o) {
          return { bookId: o.bookId, chapIdx: o.chapIdx, wordIdx: o.wordIdx, from: o.from };
        });
      },
      // 例句：数据规则、反向索引、弹框排版都由 tools/check_sentences.js 校验
      sentenceOf: function (bookId, en) { return sentenceOf(bookId, en); },
      sentenceCountFor: function (bookId, en) { return sentenceCountFor(bookId, en); },
      sentList: function (en, bookId) {
        const arr = bookId ? sentListFor(bookId, en) : (sentIndex().get(String(en).toLowerCase()) || []);
        // 传了 bookId：按弹层同序（以当前册为锚，近的册在前）。
        // 没传：跨词库全量，按册序 → 章节 → 词序排，先跨词库看东西时用。
        const list = bookId ? sortSentByNear(arr) : arr.slice().sort(function (a, b) {
          return (a.bookIdx - b.bookIdx) || (a.chapIdx - b.chapIdx) || (a.wordIdx - b.wordIdx);
        });
        return list.map(function (o) {
          return {
            bookId: o.bookId, tb: o.tb, head: o.head, sent: o.sent, from: o.from,
            bookIdx: o.bookIdx, chapIdx: o.chapIdx, wordIdx: o.wordIdx
          };
        });
      },
      dialogSent: function (word) {
        const r = dialogSentLayout(word);
        return { text: r.text, fs: r.fs, lines: r.lines, cardW: r.cardW, gridW: r.gridW };
      },
      // 单词连句子：池子 / 判定 / 点选 / 绘制（供 tools/check_order.js 校验）
      orderStart: function (chapterId) { return startOrder(chapterId); },
      orderPoolOf: function (gradeId, chapterId) {
        return orderPoolOf(gradeId, chapterId).map(function (o) {
          return { en: o.en, focusEn: o.focusEn, norm: o.norm.slice(), n: o.norm.length };
        });
      },
      orderAltsOf: function (arr) { return orderAltsOf(arr).slice(); },
      orderPhraseIn: function (norm, phrase) { return orderPhraseIn(norm, phrase); },
      orderTokensOf: function (sent) { return orderTokensOf(sent); },
      orderState: function () {
        return {
          state: state, chapter: orderChapterId, idx: orderIdx, round: orderRound,
          sentence: orderSentence,
          focus: orderFocus ? { en: orderFocus.en, cn: orderFocus.cn } : null,
          tokens: orderTokens.slice(), norm: orderNorm.slice(), alts: orderAlts.slice(),
          cands: orderCands.map(function (c) { return { word: c.word, norm: c.norm, selected: !!c.selected }; }),
          picked: orderPicked.slice(), solved: orderSolved, wrongPos: orderWrongPos,
          wrongCount: orderWrongCount, score: orderScore, combo: orderCombo,
          answerOpen: orderAnswerOpen, helpUsed: orderHelpUsed,
          helpRect: orderHelpBtn ? { x: orderHelpBtn.x, y: orderHelpBtn.y, w: orderHelpBtn.w, h: orderHelpBtn.h } : null,
          poolSize: orderPool.length, queueLen: orderQueue.length
        };
      },
      orderPick: function (idx) { toggleOrderWord(idx); return orderPicked.slice(); },
      orderPickWord: function (word) {
        const i = orderCands.findIndex(function (c) { return c.norm === word || c.word === word; });
        if (i >= 0) toggleOrderWord(i);
        return { picked: orderPicked.slice(), solved: orderSolved };
      },
      orderFillRight: function () {
        orderPicked = [];
        orderCands.forEach(function (c) { c.selected = false; });
        const used = {};
        orderNorm.forEach(function (n) {
          for (let i = 0; i < orderCands.length; i++) {
            if (!used[i] && orderCands[i].norm === n) { used[i] = 1; orderCands[i].selected = true; orderPicked.push(i); return; }
          }
        });
        judgeOrder();
        return orderSolved;
      },
      orderOpenAnswer: function () {
        if (orderWrongCount < 3) return false;
        orderAnswerOpen = true; orderHelpUsed = true; drawOrder();
        return orderAnswerOpen;
      },
      orderCloseAnswer: function () { orderAnswerOpen = false; drawOrder(); return true; },
      orderDialogLinesOf: function (sent) { return orderDialogLines(sent, 2); },
      orderNext: function () { nextOrderSentence(); return orderIdx; },
      orderSetRound: function (n) { orderRound = n; loadOrderSentence(0); return orderRound; },
      orderStaff: function () { return orderStaffGeom; },
      orderRectsNow: function () { return orderRects.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h, idx: r.idx }; }); },
      drawOrderFrame: function () { drawOrder(); return true; },
      // 弹层「其他句子」块的排版参数，供 tools/check_sentences.js 校验出处与上下句的净空
      lexOth: function () { return LEX_OTH; },
      // 滚动惯性（供 tools/check_scroll.js 校验速度估算与衰减曲线）
      scroll: {
        damp: MOM_DAMP, min: MOM_MIN, start: MOM_START, maxV: MOM_MAX_V, sampleMs: MOM_SAMPLE_MS,
        velocityOf: velocityOf,
        apply: applyScrollDelta,   // 与触摸同一条入口，方向回归测试用
        read: readScrollY,
        decay: function (v, dt) { return v * Math.pow(MOM_DAMP, dt / 16); },
        // 干跑一段惯性：只算「能滑多远 / 几帧停下」，与方向无关，传速度大小即可
        simulate: function (v, maxScroll) {
          let y = 0, frames = 0, cur = Math.abs(v);
          const dt = 16;
          while (cur >= MOM_MIN && frames < 400) {
            const ny = Math.min(maxScroll, Math.max(0, y + cur * dt));
            if (ny === y) break;                 // 撞边
            y = ny;
            cur = cur * Math.pow(MOM_DAMP, dt / 16);
            frames += 1;
          }
          return { dist: Math.abs(y), frames: frames };
        }
      },
      startFlash: startFlash,
      startSightSpell: startSightSpell,
      // 字母点点：铺一屏并返回网格形态，供 tools/check_dot.js 校验密度与命中区
      dotStart: function (sec) { dotTimeSel = sec || 30000; startDot(); },
      // ---- 字母连珠（ball）自检钩子 ----
      ballStart: function (chain) { ballMinChain = chain || BALL_DEFAULT_CHAIN; startBall(); return state; },
      ballState: function () {
        return {
          state: state, cols: ballGeo ? ballGeo.cols : 0, rows: ballGeo ? ballGeo.rows : 0,
          r: ballGeo ? ballGeo.r : 0, left: ballGeo ? ballGeo.left : 0, bottom: ballGeo ? ballGeo.bottom : 0,
          shooter: { x: ballShooter.x, y: ballShooter.y },
          minChain: ballMinChain, score: score, next: ballNextCh,
          difficulty: ballDifficulty, press: ballPress, pressStep: ballPressStep(), sink: ballGeo ? (ballGeo.sink || 0) : 0,
          balls: ballBalls.map((b) => ({ col: b.col, row: b.row, ch: b.ch, x: b.x, y: b.y })),
          preview: ballPreview ? { land: ballPreview.land, hit: !!ballPreview.hit, n: ballPreview.points.length, points: ballPreview.points } : null
        };
      },
      ballDifficultySet: function (i) {
        const k = Math.round(Number(i));
        ballDifficulty = (k >= 0 && k < BALL_PRESS_OPTIONS.length) ? k : 0;
        return ballDifficulty;
      },
      drawBallFrame: function () { drawBall(); return true; },
      drawBallConfigFrame: function () { drawBallConfig(); return true; },
      ballPressNow: function () { return { press: ballPress, step: ballPressStep(), sink: ballGeo ? (ballGeo.sink || 0) : 0 }; },
      ballFireAndSettle: function () { ballFire(); if (ballShot) { updateBall(ballShot.dur + 1); } return { press: ballPress, balls: ballBalls.length, over: ballOver }; },
      ballClearBoard: function () { ballBalls = []; ballOcc = new Set(); ballUpdatePreview(); },
      ballPut: function (list) {
        (list || []).forEach((it) => ballAdd(it[0], it[1], it[2] || "a"));
        ballUpdatePreview();
      },
      ballAimColSet: function (col) {
        if (!ballGeo) return ballAimCol;
        let c = Math.round(Number(col));
        if (c < 0) c = 0;
        if (c > ballGeo.cols - 1) c = ballGeo.cols - 1;
        ballAimCol = c;
        ballAimX = ballColX(c);
        ballUpdatePreview();
        return ballAimCol;
      },
      // 兼容旧用例：现在只按列瞄准，角度参数不再有意义
      ballAimDeg: function () { ballUpdatePreview(); return ballPreview; },
      ballTouch: function (x, y) { ballOnDown(x, y); return { col: ballAimCol, aiming: ballAiming, chaining: ballChaining }; },
      ballTouchMove: function (x, y) { ballOnMove(x, y); return ballAimCol; },
      ballTouchUp: function () { ballOnUp(); return { col: ballAimCol, aiming: ballAiming, chaining: ballChaining, shot: !!ballShot }; },
      ballAimNow: function () { return ballAimCol; },
      ballAdvance: function (ms) { updateBall(ms == null ? 999999 : ms); return !!ballShot; },
      ballFireSettle: function () {
        ballFire();
        if (!ballShot) return { fired: false };
        const land = ballShot.land;
        updateBall(999999);
        return { fired: true, land: land, n: ballBalls.length, score: score, state: state };
      },
      ballChainJudge: function (list) {
        // 兼容旧用例：直接对落点做一次自动结算（忽略入参路径）
        const it = (list && list[0]) || [-1, -1];
        const before = ballBalls.length;
        const n = ballAutoClear(it[0], it[1]);
        return { removed: n, left: ballBalls.length, score: score, before: before };
      },
      ballAutoClearAt: function (col, row) { return ballAutoClear(col, row); },
      ballPopsCount: function () { return ballPops.length; },
      ballComboNow: function () { return ballCombo; },
      ballPopsTick: function () { updateBallPops(); return ballPops.length; },
      ballGroupOf: function (col, row) {
        const b = ballBalls.find((x) => x.col === col && x.row === row);
        if (!b) return [];
        return ballLinesThrough(b).map((x) => [x.col, x.row, x.ch]);
      },
      dotState: function () {
        const kinds = {};
        for (const l of dotLetters) kinds[l.char] = (kinds[l.char] || 0) + 1;
        return {
          cols: dotCols, rows: dotRows, cell: dotCellSize, top: dotGridTop,
          n: dotLetters.length,
          kinds: Object.keys(kinds).length,
          counts: Object.assign({}, kinds),
          target: dotTarget,
          targetLeft: dotTargetRemaining,
          letters: dotLetters.map(function (l) { return { char: l.char, x: l.x, y: l.y, size: l.size, found: l.found }; })
        };
      },
  sightFlow: function () { return sightFlow; },
  setSightFlow: function (v) { sightFlow = !!v; },
  sightWordsOfChapter: function (cid) { return sightWordsOfChapter(cid); },
  buildSightCandidates: function (w, lv) { return buildSightCandidates(w, lv); },
  blocks: function () { return spellBlocks; },
  setSightLevel: function (v) { sightDistractLevel = v; },
  sightLoad: function (word, level) {
    if (level !== undefined) sightDistractLevel = level;
    spellSightMode = true;
    spellWord = String(word).toLowerCase();
    spellMeaning = sightCnOf(spellWord) || '释义';
    spellCandidates = buildSightCandidates(spellWord);
    spellOrder = [];
    spellSolved = false;
    spellWrongPos = -1;
    spellWrongRecorded = false;
    spellShowCn = false;
    return spellCandidates;
  },
  sightLevel: function () { return sightDistractLevel; },
      sightState: function () {
        return {
          word: spellWord,
          meaning: spellMeaning,
          listLen: spellList.length,
          blocks: spellBlocks.map(function (b) { return { u: b.u, idxs: b.idxs.slice(), selected: b.selected, silent: !!b.silent }; }),
          order: spellOrder.slice(),
          solved: spellSolved,
          sightMode: spellSightMode
        };
      },
      tapBlock: function (bi) { toggleBlock(bi); },
      inputStarts: function () { return lastInputStarts.slice(); },
      blockRects: function () { return spellBlockRects.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h, bi: r.bi }; }); },
      drawSpellNow: function () { drawSpell(); },
      nextWord: function () { nextSpellWord(); },
      startChapterSpell: function (id) { startSpellChapter(id); },
  cnState: function () { return { show: spellShowCn, btn: spellCnBtn, meaning: spellMeaning }; },
  configOpts: function () { return spellConfigOpts; },
  speakerRect: function () { return spellSpeakerBtn; },
  drawConfigNow: function () { drawSpellConfig(); },
  toggleCn: function () { spellShowCn = !spellShowCn; return spellShowCn; },
      sightWords: function () { return sightWordList(); },
      judge: flashJudge,
      queue: function () { return flashQueue; },
      index: function () { return flashIndex; },
      done: function () { return flashDone; },
      state: function () { return state; },
      // 首页（导航页）三张卡：先重画一帧拿到最新命中区
      navCards: function () { drawNav(); return navCards.map(function (c) { return { key: c.key, id: c.id, enabled: c.enabled, locked: c.locked, stage: c.stage, level: c.level, prog: c.prog ? { known: c.prog.known, total: c.prog.total } : null, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }); },
      goNav: function () { state = 'nav'; navScrollY = 0; navTouchStartY = null; navTouchMoved = false; navPendingCard = null; navChipDrag = null; },
      // 家长设置：几何、进入、当前档位（供 check_settings_ui.js 校验）
      navSettingsRect: function () { drawNav(); return navSettingsBtn; },
      enterSettings: function () { enterSettings('nav'); },
      settingsGeom: function () {
        drawSettings();
        return {
          back: settingsBackBtn,
          rows: settingsRowsBtns.map(function (r) { return { key: r.key, rect: { x: r.rect.x, y: r.rect.y, w: r.rect.w, h: r.rect.h } }; }),
          opts: settingsOptsBtns.map(function (o) { return { field: o.field, idx: o.idx, rect: { x: o.rect.x, y: o.rect.y, w: o.rect.w, h: o.rect.h } }; }),
          reset: settingsResetBtn,
          audio: settingsAudioBtn,
          report: settingsReportBtn
        };
      },
      // 离线音频页：几何 + 每册状态（供 check_audio_pack.js 校验）
      enterAudioPack: function () { enterAudioPack(); drawAudioPack(); },
      // 学习报告：入口 / 几何 / 里程碑判定，供 check_report.js 与截图探针用
      enterReport: function (from) { enterReport(from || 'settings'); draw(); },
      reportGeom: function () {
        draw();
        return {
          back: reportBackBtn, share: reportShareBtn,
          pending: reportPending(), celebrated: reportCelebrated(),
          milestone: reportMilestone(progress.getStats().durationSec)
        };
      },
      reportMilestoneAt: function (sec) { return reportMilestone(sec); },
      reportAddSec: function (sec) { progress.addDuration(sec, 'spell'); },
      reportDurSec: function () { return progress.getStats().durationSec; },
      audioPackGeom: function () {
        drawAudioPack();
        return {
          back: audioPackBackBtn,
          all: audioPackAllBtn,
          rows: audioPackRows.map(function (r) {
            return { grade: r.grade, rect: { x: r.rect.x, y: r.rect.y, w: r.rect.w, h: r.rect.h }, btn: { x: r.btn.x, y: r.btn.y, w: r.btn.w, h: r.btn.h } };
          }),
          dl: audioPackDl ? { grade: audioPackDl.grade, pct: audioPackDl.pct } : null,
          queue: audioPackQueue.slice(),
          packed: packedList()
        };
      },
      settingsGet: function () { return settings.get(); },
      // 闯关星级：算法 + 单元最佳星级 + 结算页几何（供 check_stars.js 校验）
      calcStars: function (f, t, lv) { return calcStars(f, t, lv); },
      starsOf: function (grade, cid) { return progress.unitStars(grade, cid); },
      setFirstTry: function (n) { spellFirstTry = Math.max(0, Math.floor(Number(n) || 0)); return spellFirstTry; },
      firstTry: function () { return spellFirstTry; },
      judgeNow: function () { judgeSpell(); return { solved: spellSolved, firstTry: spellFirstTry }; },
      // 测试用：从候选块里按原词顺序把正确的块依次点掉（跳过干扰块），返回是否拼对
      solveSight: function () {
        const w = spellWord;
        let pos = 0;
        while (pos < w.length) {
          let found = -1;
          for (let bi = 0; bi < spellBlocks.length; bi++) {
            const b = spellBlocks[bi];
            if (!b || b.selected) continue;
            const txt = b.idxs.map(function (i) { return spellCandidates[i].ch; }).join('').toLowerCase();
            if (txt && txt.length <= w.length - pos && w.indexOf(txt, pos) === pos) { found = bi; break; }
          }
          if (found < 0) return false;
          toggleBlock(found);
          pos += spellBlocks[found].idxs.length;
        }
        return spellSolved;
      },
      spellListLen: function () { return spellList.length; },
      lastWord: function () {
        // 把游标推到最后一个词，下一次 nextWord 就会进结算
        if (!spellList.length) return -1;
        spellIndex = spellList.length - 1;
        return spellIndex;
      },
      settleGeom: function () {
        drawSettle();
        return {
          state: state,
          stars: settleStars,
          best: settleBest,
          isBest: settleIsBest,
          first: settleFirst,
          total: settleTotal,
          level: settleLevel,
          next: settleNext,
          rate: settleTotal ? Math.round(settleFirst / settleTotal * 100) : 0,
          again: settleAgainBtn,
          back: settleBackBtn
        };
      },
      settleReplay: function () { settleReplay(); },
      startReview: function (from) { startReviewWrong(from); },
      // 性能打点：单帧绘制耗时（last 最近一帧 / max 峰值 / avg 均值，毫秒）与测宽缓存命中率
      drawStats: function () {
        const cache = { size: textWidthCache.size, hit: textCacheHit, miss: textCacheMiss, max: TEXT_CACHE_MAX };
        cache.rate = (textCacheHit + textCacheMiss) ? Math.round(textCacheHit / (textCacheHit + textCacheMiss) * 1000) / 10 : 0;
        return { last: drawStat.last, max: drawStat.max, avg: drawStat.n ? Math.round(drawStat.sum / drawStat.n * 100) / 100 : 0, frames: drawStat.n, text: cache, save: progress.saveStats() };
      },
      drawStatsReset: function () { drawStat.last = 0; drawStat.max = 0; drawStat.sum = 0; drawStat.n = 0; textCacheHit = 0; textCacheMiss = 0; },
      settingsActual: function () { return { volume: settings.volume(), rate: settings.rate(), gap: settings.gapMs(), theme: settings.theme(), eyeCare: settings.eyeCare(), ink: settings.ink() }; },
      // 模拟点击：走真实的命中判定入口（拼单词 → grade、点点 → dotConfig、掉落 → playing）
      tapAt: function (x, y) { handleTouchStart({ touches: [{ clientX: x, clientY: y }] }); },
      tapUp: function (x, y) { handleTouchEnd({ changedTouches: [{ clientX: x, clientY: y }] }); },      touchMoveAt: function (x, y) { handleTouchMove({ touches: [{ clientX: x, clientY: y }] }); },
      touchStartAt: function (x, y) { handleTouchStart({ touches: [{ clientX: x, clientY: y }] }); },
      touchEndAt: function (x, y) { handleTouchEnd({ changedTouches: [{ clientX: x, clientY: y }] }); },
      gradeCards: function () { if (state !== 'grade') state = 'grade'; drawGrade(); return gradeCards.map(function (c) { return { id: c.id, enabled: c.enabled, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }); },
      chapterCards: function () { drawChapter(); return chapterCards.map(function (c) { return { id: c.id, enabled: c.enabled, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }); },
      pendingChapter: function () { return navPendingChapter; },
      spellChapter: function () { return spellChapterId; },
      // 查词典：整体开启 / 全量词条 / 搜索 / 当前命中结果 / 列表几何
      dictOpen: function () { openLexicon(); drawLexicon(); },
      dictEntries: function () { return lexEntries(); },
      dictSetQuery: function (q) {
        state = 'lexicon';
        lexQuery = String(q == null ? '' : q);
        lexScrollY = 0;
        drawLexicon();
        return lexRows.map(function (r) { return { en: r.en, cn: r.cn, grade: r.grade, unit: r.unit }; });
      },
      dictRows: function () {
        drawLexicon();
        return lexRows.map(function (r, i) {
          return { en: r.en, cn: r.cn, grade: r.grade, unit: r.unit, unitEn: r.unitEn, rowTop: lexListTop + i * 94 - lexScrollY };
        });
      },
      dictGeom: function () {
        drawLexicon();
        return { search: lexSearchBox, back: lexPageBack, clear: lexClearBtn, listTop: lexListTop, listBottom: lexListBottom };
      },
      dictScroll: function (dy) { lexScrollY = Math.max(0, lexScrollY + (dy || 0)); drawLexicon(); return lexScrollY; },
      lexScroll: function () { drawLexicon(); return lexScrollY; },
      lexChips: function () {
        drawLexicon();
        return lexBookChips.map(function (c) { return { id: c.id, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; });
      },
      lexBook: function () { return lexBookId; },
      lexMarquee: function () { drawLexicon(); return lexMarquee; },
  // 性能相关：列表缓存与「跑马灯排队」状态（供 tools/check_perf.js 断言）
  lexRowsRef: function () { drawLexicon(); return lexRows; },
  marqueePending: function () { return marqueeDirty; },
  needsDrawNow: function () { return needsDraw; },
  clearDirty: function () { needsDraw = false; marqueeDirty = false; },
      lexDebug: function () { return { state: state, typing: lexTyping, bound: lexKeyboardBound, query: lexQuery, rows: lexRows.length }; },
      lexSpeakers: function () {
        drawLexicon();
        return lexSpeakers.map(function (s) { return { word: s.word, bookId: s.bookId, rect: { x: s.rect.x, y: s.rect.y, w: s.rect.w, h: s.rect.h } }; });
      },
      lexSpeak: function (sp) { lexSpeak(sp); },
      // 行尾「例句 N」药丸的可点区域与弹层开合（供 tools/check_dict_touch.js 断言「滑动不误触」）
      lexSentBtns: function () {
        drawLexicon();
        return lexSentBtns.map(function (b) {
          return { en: b.en, n: b.n, rect: { x: b.rect.x, y: b.rect.y, w: b.rect.w, h: b.rect.h } };
        });
      },
      lexSentOpen: function () { return !!lexSentPanel; },
      closeLexSent: function () { lexSentPanel = null; markDirty(); },
      lexDownload: function () { return lexAudioDl ? { gid: lexAudioDl.gid, name: lexAudioDl.name, word: lexAudioDl.word, pct: lexAudioDl.pct } : null; },
      gradeReady: function (g) { return isGradeReady(g); },
      goDict: function () { return lexQuery; },
      // 鼠标滚轮（仅网页版接线，见 index.html）：返回 true 表示当前页吃掉了这次滚动
      wheel: function (deltaY) { return onWheelScroll(deltaY); },
      spellModeCards: function () { drawSpellMode(); return spellModeCards.map(function (c) { return { mode: c.mode, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }); },      // 单词对对碰：真实起一局并回读棋盘几何（供 tools/check_match_layout.js 校验块高与居中）
      // 全部单词列表（拼单词 → 全部单词）：几何 + 滚动（供 check_all_unit.js 校验「滑动不误触」）
      wordListGeom: function () {
        drawWordList();
        return {
          state: state,
          scroll: wordListScrollY,
          back: wordListBackBtn,
          count: wordListItems.length,
          speakers: wordListSpeakers.map(function (s) { return { word: s.word, rect: { x: s.rect.x, y: s.rect.y, w: s.rect.w, h: s.rect.h } }; }),
          readBtns: wordListReadBtns.map(function (s) { return { word: s.word, rect: { x: s.rect.x, y: s.rect.y, w: s.rect.w, h: s.rect.h } }; })
        };
      },
      // 直接进「全部单词」页（跳过首页／模式页点击，也跳过音频分包下载），供自检与网页版联调
      openWordList: function (cid) { enterWordList(cid || 'all'); return wordListItems.length; },
      startMatch: function (cid) { startMatch(cid || SPELL_CHAPTERS[0].id); return matchBlocks.length; },
      // 截图 / 自检用：进字母连连、错词本（原来只能走 UI 点击）
      startLink: function (cid) { startLink(cid || SPELL_CHAPTERS[0].id); return { state: state, cells: linkCellRects.length }; },
      enterProgress: function (from) { enterProgress(from); return state; },
      startDictation: function (cid) { startDictation(cid || SPELL_CHAPTERS[0].id); return state; },
      matchCnText: matchCnText,
      todayGeom: function () { drawToday(); return { state: state, back: todayBackBtn, review: todayReviewBtn, flash: todayFlashBtn, share: todayShareBtn, layout: todayLayout, selDay: todaySelDay }; },
      todayPickDay: function (i) {   // 自检用：等价于点第 i 根柱子（0=最早，6=今天）
        const ch = todayLayout && todayLayout.chart;
        if (!ch) return '';
        if (i < 0 || i >= ch.days.length) return todaySelDay;
        todaySelDay = ch.days[i];
        return todaySelDay;
      },
      buildWeeklyImage: buildWeeklyImage,
      // 结算页：几何与本局统计（供 check_gameover.js 校验）
      gameoverGeom: function () { drawGameOver(); return { back: backBtn, restart: restartBtn, review: gameoverReviewBtn, state: state }; },
      sessionInfo: function () { return { score: score, prev: sessionPrevScore, hits: sessionHits, misses: sessionMisses, startMs: sessionStartMs }; },
      // 结束一局字母玩法（找字母 / 字母点点）：真实走 endGame（写最高分 + 记入学习记录）
      finishGame: function (mode, sc) {
        lastMode = (mode === 'dot') ? 'dot' : 'drop';
        score = Number(sc) || 0;
        sessionRecorded = false;
        endGame();
      },
      endGameNow: function () { endGame(); },
      // 学习时长累计：自检可直接喂时间戳（真实运行由主循环调用）
      learnTick: function (t) { learnTick(t); },
      learnAcc: function () { return learnAccMs; },
      learnFlush: function () { flushLearnTime(true); },
      forceGameover: function (opts) {
        opts = opts || {};
        state = 'gameover';
        lastMode = opts.dot ? 'dot' : 'drop';
        score = opts.score != null ? opts.score : 0;
        sessionPrevScore = opts.prev != null ? opts.prev : 0;
        sessionHits = opts.hits != null ? opts.hits : 0;
        sessionMisses = opts.misses != null ? opts.misses : 0;
        sessionStartMs = opts.elapsedMs ? Math.max(1, nowMs() - opts.elapsedMs) : nowMs();
      },
      enterToday: function () { enterToday(); },
      // 听音辨音：进入 / 读当前题目 / 作答 / 下一题 / 命中几何
      enterMinPair: function (gid) { enterMinPair(gid || currentGradeId); },
      minpairState: function () {
        drawMinPair();
        const q = mpQueue[mpIdx];
        return {
          state: state, grade: mpGrade, idx: mpIdx, total: mpQueue.length,
          answer: mpAnswer, picked: mpPicked, right: mpRight,
          question: q ? { a: q.a, b: q.b, diff: q.diff, own: !!q.own, answerGrade: mpAnswerGrade } : null,
          own: q ? !!q.own : false,
          pool: (MIN_PAIRS[mpGrade] && MIN_PAIRS[mpGrade].pool) || [],
          choices: mpChoiceRects.map(function (c) { return { word: c.word, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }),
          replay: mpReplayBtn, next: mpNextBtn, back: mpBackBtn
        };
      },
      minpairPick: function (word) { mpPick(word); },
      minpairNext: function () { mpNext(); },
      // 单词选义：进入 / 读当前题目 / 作答 / 下一题 / 切模式 / 命中几何
      enterMeaning: function (cid, gid) {
        if (gid && BOOKS[gid] && gid !== currentGradeId) setCurrentGrade(gid);
        startMeaning(cid || SPELL_CHAPTERS[0].id);
      },
      meaningState: function () {
        drawMeaning();
        const w = mnQueue[mnIdx];
        return {
          state: state, chapter: mnChapter, mode: mnMode, idx: mnIdx, total: mnQueue.length,
          done: mnDone, ok: mnOk, ng: mnNg, picked: mnPicked, right: mnRight,
          word: w ? w.en : '', cn: w ? w.cn : '',
          choices: mnChoices.map(function (c) { return c.text; }),
          rightText: (mnChoices.find(function (c) { return c.right; }) || {}).text || '',
          rects: mnChoiceRects.map(function (c) { return { idx: c.idx, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }),
          tabs: mnTabs.map(function (t) { return { mode: t.mode, rect: t.rect }; }),
          speaker: mnSpeaker, next: mnNextBtn, back: mnBackBtn, again: mnAgainBtn
        };
      },
      meaningPick: function (i) { mnPick(i); },
      meaningNext: function () { mnNext(); },
      meaningSetMode: function (m) { mnSetMode(m); },
      // 首页整页滚动：读取当前偏移与最大可滚
      navScroll: function () { drawNav(); return { y: navScrollY, max: navMaxScrollY }; },
      setNavScroll: function (y) { navScrollY = y; },
      matchGeom: function () {
        return {
          rows: matchRows,
          blocks: matchBlocks.map(function (b) { return { text: b.text, type: b.type, x: b.x, y: b.y, w: b.w, h: b.h, lines: (b._lines || [b.text]).slice() }; })
        };
      },
      bookChips: function () { drawNav(); return navBookChips.map(function (c) { return { id: c.id, rect: { x: c.rect.x, y: c.rect.y, w: c.rect.w, h: c.rect.h } }; }); },
      chipScroll: function () { drawNav(); return { x: navBookScrollX, max: navChipMaxScroll }; },
      fitUnitName: fitUnitName,
      navBook: function () { return navBookId || currentGradeId; },
      goBack: function () {
        draw();                                   // 刚切过来时按钮矩形还没写，先画一帧
        let btn = null;
        if (state === 'dotConfig') btn = dotConfigBack;
        else if (state === 'ballConfig') btn = ballConfigBack;
        else if (state === 'progress') btn = progressBackBtn;
        else if (state === 'flash') btn = flashBackBtn;
        else if (state === 'today') btn = todayBackBtn;
        else if (state === 'audioPack') btn = audioPackBackBtn;
        else if (state === 'report') btn = reportBackBtn;
        else return;
        if (!btn) return;
        handleTouchStart({ touches: [{ clientX: btn.x + 4, clientY: btn.y + 4 }] });
      },
      redraw: function () { markDirty(); },
      spellDialog: function (opts) { drawSpellDialog(opts); },
      staffGeom: function () { return lastStaffGeom; },
      // 造一个「已拼完」的现场：word 是答案，typed 是孩子拼出来的字符串
      setSpell: function (word, typed) {
        spellWord = word;
        spellMeaning = '释义';
        spellShowCn = false;   // 和 loadSpellWord 一致：换词后释义重新藏起来
        spellCandidates = String(word).split('').map(function (ch) { return { ch: ch, selected: false }; });
        spellOrder = [];
        String(typed || '').split('').forEach(function (ch) {
          var hit = -1;
          for (var i = 0; i < spellCandidates.length; i++) {
            if (spellCandidates[i].ch === ch && spellOrder.indexOf(i) < 0) { hit = i; break; }
          }
          if (hit >= 0) spellOrder.push(hit);
        });
      }
    }
  };
}



