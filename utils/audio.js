// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/audio.js
// 播放字母 A~Z 的读音（主包 /assets/audio/<字母>.mp3）与单词真实发音（年级分包内 mp3）。
// 全部资源随包分发、下载后由客户端本地缓存，完全离线，无网络请求 / 无后端。
//
// 分包结构见各端 game.json：g3/g3b/g4/g4b/g5/g6 各自只放该册的单词发音 mp3，
// 主包保留字体与 A~Z.mp3（找字母模式首启必需）。进入某册前由
// game.js 调用 loadGradeAudio() 触发平台分包加载，成功后才能播放该册音频。

const { WORD_AUDIO } = require('../data/word_audio');
const { CN_AUDIO } = require('../data/cn_audio');
const { slug, packageRoot, cnPackageRoot } = require('../data/book_index');
const adapter = require('../platform/adapter');
const phoneme = require('./phoneme');
const settings = require('./settings');

const ctxMap = {};

// 逐字母拼读时，相邻两个字母之间的停顿（毫秒）。
// 默认值改由家长设置收口（settings.gapMs()），标准档 = 120ms，与升级前一致。
const LETTER_SPELL_GAP_MS = 120;

// 当前正在播放的单词音频：快速连点不同卡片时先停上一条，避免多个发音叠在一起
let activeWordCtx = null;
// 逐字母拼读回退链的代号：新的一次点读会让旧链自行终止。
// 同时用于打断「字母念两遍」的第二次播放（切后台 / 换词后不再补念）。
let fallbackGen = 0;

// 统一创建音频上下文：优先 '/assets/...'（历史行为不变），加载失败时自动换
// 不带前导斜杠的相对路径重试（部分环境如 PC 模拟器会把前导斜杠当成站点根 URL 而 404）。
// 全部候选失败才回调 onFinalError。每次失败都会打印实际尝试的路径，便于在开发者工具 Console 里定位。
function createCtx(pkgPath, onFinalError) {
  const c = adapter.createInnerAudioContext();
  const candidates = adapter.audioSrcCandidates
    ? adapter.audioSrcCandidates(pkgPath)
    : [pkgPath];
  let idx = 0;
  c.src = candidates[0];
  c.obeyMuteSwitch = false; // 静音模式下也播报，方便孩子使用
  // 家长设置：音量与语速。标准档仍是音量 1 / 语速 1，与升级前一致。
  // playbackRate 在个别老基础库缺失，赋值失败时静默忽略，不影响播放。
  try { c.volume = settings.volume(); } catch (e) {}
  try { c.playbackRate = settings.rate(); } catch (e) {}
  c.onError((res) => {
    console.log('[audio] 路径加载失败', candidates[idx], res && (res.errMsg || res.errCode));
    idx += 1;
    if (idx < candidates.length) {
      try {
        c.stop();
        c.src = candidates[idx];
        c.play();
      } catch (e) {}
      return;
    }
    if (onFinalError) {
      try { onFinalError(res, c); } catch (e) { console.log('[audio] 失败回调异常', e); }
    }
  });
  return c;
}

function letterSrc(up) { return '/assets/audio/' + up + '.mp3'; }

function getCtx(letter) {
  const up = String(letter).toUpperCase();
  if (!ctxMap[up]) {
    ctxMap[up] = createCtx(letterSrc(up));
  }
  return ctxMap[up];
}

// 播报某个字母的读音
function speakLetter(letter) {
  try {
    const c = getCtx(letter);
    c.stop();   // 先停止，避免快速连播叠加
    c.play();
  } catch (e) {
    console.log('[audio] speakLetter 异常', e);
  }
}

// 播报两遍：第一遍自然结束后，间隔 gapMs 再播第二遍。
// 每遍使用独立的临时 InnerAudioContext，避免复用 stop/play 截断上一遍。
// 代号 guard：期间若发生「切后台 / 点读别的词」（fallbackGen 变化），第二遍直接放弃，
// 否则用户切走或已经点了新词，上一组字母还会再念一遍。
// alive：可选的页面校验（如 () => state === 'playing'）。页面已经切走时连第一遍都不开、
// 第二遍也不再续，避免「点别的菜单时突然读一个字母」——切页不一定会走到停音，这个守卫兜底。
function announceLetter(letter, gapMs, alive) {
  const up = String(letter).toUpperCase();
  const gap = typeof gapMs === 'number' ? gapMs : 600;
  const gen = fallbackGen;
  const stillHere = () => gen === fallbackGen && (!alive || alive());
  let played = 0;
  const playOne = () => {
    if (!stillHere()) return;
    try {
      const c = createCtx(letterSrc(up), (res, ctx) => {
        try { ctx.destroy(); } catch (e) {}
      });
      c.onEnded(() => {
        played += 1;
        c.destroy();
        if (played < 2) setTimeout(playOne, gap); // 间隔后播第二遍
      });
      c.play();
    } catch (e) {
      console.log('[audio] announceLetter 异常', e);
    }
  };
  playOne();
}

// 逐字母拼读：跳过空格/连字符，只念字母名（短语也能有声音反馈）。
// 这是「读字母 / 拼写核对」动作，不是自然拼读（音素），别拿来教发音。
// 可选 onDone 供「听写」的发音序列知道英文这一片段何时结束，再接下一段；
// 可选 onStep(i, ch) 在每个字母念出前回调（i=-1 表示整串结束），供界面逐字母点亮。
function announceWord(word, gapMs, onDone, onStep) {
  // 新的一次点读先终止上一条尚未播完的拼读链，避免连点时字母音叠加
  const gen = ++fallbackGen;
  if (activeWordCtx) {
    try { activeWordCtx.stop(); } catch (e) {}
    activeWordCtx = null;
  }
  const letters = String(word).toLowerCase().replace(/[^a-z]/g, '').split('');
  const gap = typeof gapMs === 'number' ? gapMs : settings.gapMs();
  let i = 0;
  const step = (idx) => {
    if (typeof onStep !== 'function') return;
    try { onStep(idx, idx >= 0 ? (letters[idx] || '') : ''); } catch (e) {}
  };
  const playNext = () => {
    // 被打断时不再回调 onStep(-1)：新的调用方会立刻 step(0)，
    // 旧链再发一次「结束」会把新一次的高亮清掉。
    if (gen !== fallbackGen) return;
    if (i >= letters.length) {
      step(-1);
      if (typeof onDone === 'function') onDone();
      return;
    }
    const up = letters[i].toUpperCase();
    step(i);          // 先点亮，再出声
    i += 1;
    try {
      const c = createCtx(letterSrc(up), (res, ctx) => {
        try { ctx.destroy(); } catch (e) {}
        setTimeout(playNext, gap);
      });
      c.onEnded(() => { c.destroy(); setTimeout(playNext, gap); });
      c.play();
    } catch (e) {
      setTimeout(playNext, gap);
    }
  };
  playNext();
}

// 兜底提示：真实单词发音取不到时（分包未就绪 / 清单缺条 / 播放失败），
// 之前是静默改念字母，家长会以为「这词就读成这样」。现在把这件事告诉界面。
let fallbackNotifier = null;
function setFallbackNotifier(fn) { fallbackNotifier = fn || null; }
function notifyFallback(word) {
  if (!fallbackNotifier) return;
  try { fallbackNotifier(word); } catch (e) {}
}

// ---- 离线音频（分包）登记 ----
// 微信没有「这个分包还在不在本机」的查询接口，所以只在 loadSubpackage 成功那一刻记一笔，
// 家长设置页据此显示「已缓存」。AUDIO_PACK_V 变动（重新打了音频）时旧登记整批作废，
// 免得升级后拿着「已缓存」去读一份已经换掉的音频。
const PACK_KEY = 'letterdrop_audio_pack';
// v3：全站音频重编码为 32kHz/32kbps（体积约减半），并补齐三下/四下——旧登记一律作废重下。
const AUDIO_PACK_V = 3;
const PACK_GRADES = ['g3', 'g3b', 'g4', 'g4b', 'g5', 'g6', 'p3', 'p3b', 'p4', 'p4b', 'p5', 'p6'];
// 每册分包的实际体积（MiB，2026-12 全量重编码 32k/32k 后实测），只用于设置页的「约 X MB」
const PACK_MB = {
  g3: 1.80, g3b: 1.87, g4: 1.79, g4b: 0.95, g5: 1.30, g6: 1.22,
  p3: 0.99, p3b: 1.05, p4: 1.06, p4b: 1.31, p5: 1.13, p6: 1.42
};
let packReg = null;

function readPackReg() {
  try {
    const raw = adapter.getStorageSync(PACK_KEY);
    const o = raw && JSON.parse(raw);
    if (o && o.v === AUDIO_PACK_V && o.g && typeof o.g === 'object') return o.g;
  } catch (e) {}
  return {};
}
function regGet() {
  if (!packReg) packReg = readPackReg();
  return packReg;
}
function writeReg() {
  try { adapter.setStorageSync(PACK_KEY, JSON.stringify({ v: AUDIO_PACK_V, g: regGet() })); } catch (e) {}
}
function markPacked(grade) {
  if (PACK_GRADES.indexOf(grade) < 0) return;
  regGet()[grade] = Date.now();
  writeReg();
}
// 当前教材下「有发音的册」：设置页的离线音频只列这些（外研六册 / 人教目前三上四上）。
// 切教材时由 game.js 调 setPackScope 同步；未设置时退回全部白名单。
let packScope = null;
function setPackScope(list) { packScope = (list && list.length) ? list.slice() : null; }
function packGrades() { return packScope || PACK_GRADES; }
function isPacked(grade) { return !!regGet()[grade]; }
function packedList() {
  const r = regGet();
  return packGrades().filter((g) => !!r[g]);
}
function packedMb() {
  const r = regGet();
  let n = 0;
  packGrades().forEach((g) => { if (r[g]) n += PACK_MB[g] || 0; });
  return Math.round(n * 10) / 10;
}
function totalMb() {
  let n = 0;
  packGrades().forEach((g) => { n += PACK_MB[g] || 0; });
  return Math.round(n * 10) / 10;
}
// 换包 / 清缓存后的自证：重新触发一次加载，失败就把这册的登记撤掉
function forgetPacked(grade) {
  const r = regGet();
  if (r[grade]) { delete r[grade]; writeReg(); }
  delete readyMap[grade];
}

// 仅供自检：把「已缓存」登记连同内存就绪状态一起清空（模拟新装 / 清了微信缓存）
function _resetPackReg() {
  packReg = {};
  PACK_GRADES.forEach((g) => { delete readyMap[g]; });
  writeReg();
}

// ---- 年级分包状态 ----
let currentGrade = 'g3';
const readyMap = {};     // grade -> 是否已加载完成
const loadingMap = {};   // grade -> 等待中的回调数组（避免重复触发下载）

function setGrade(g) { currentGrade = g || 'g3'; }
function getGrade() { return currentGrade; }
function isGradeReady(g) { return !!readyMap[g || currentGrade]; }

// 触发某年级音频分包下载；已加载则立即成功。
// onProgress(percent) / onSuccess() / onFail(errMsg) 均为可选回调。
function loadGradeAudio(g, onProgress, onSuccess, onFail) {
  const grade = g || currentGrade;
  const cb = { onProgress, onSuccess, onFail };
  if (readyMap[grade]) { if (onSuccess) onSuccess(); return; }

  // 客户端不支持分包加载时（老版本基础库）：后台会下发整包兼容版，
  // 目录结构保持不变，直接按路径播放即可。
  if (typeof adapter.loadSubpackage !== 'function') {
    readyMap[grade] = true;
    if (onSuccess) onSuccess();
    return;
  }

  if (loadingMap[grade]) { loadingMap[grade].push(cb); return; }
  const cbs = [cb];
  loadingMap[grade] = cbs;

  const finish = (ok, errMsg) => {
    const list = loadingMap[grade] || [];
    delete loadingMap[grade];
    if (ok) { readyMap[grade] = true; markPacked(grade); }
    list.forEach((c) => {
      try {
        if (ok) {
          if (c.onProgress) c.onProgress(100);
          if (c.onSuccess) c.onSuccess();
        } else if (c.onFail) {
          c.onFail(errMsg || '下载失败');
        }
      } catch (e) { console.log('[audio] 分包回调异常', e); }
    });
  };

  try {
    const task = adapter.loadSubpackage({
      name: grade,
      success: () => finish(true),
      fail: (res) => finish(false, (res && res.errMsg) || '下载失败')
    });
    if (task && task.onProgressUpdate) {
      task.onProgressUpdate((res) => {
        (loadingMap[grade] || []).forEach((c) => {
          try { if (c.onProgress) c.onProgress(res.progress || 0); } catch (e) {}
        });
      });
    }
  } catch (e) {
    finish(false, String(e));
  }
}

// ---- 发音序列（听写模式）----
// 支持「中文释义 → 英文单词」「只英文」「英文单词 → 中文释义」「只中文释义」四种顺序。
// 每个片段用独立 InnerAudioContext（不入 wordCtxMap 缓存），播完即销毁；
// 用代号 seqGen 打断旧序列，手动切词 / 切模式 / 切间隔时上一条会立刻停住，不会叠音。
let seqGen = 0;
let seqTimer = null;
// 当前正在播放的「序列片段」上下文（与 speakWord 的缓存 ctx 分开管理，互不误伤）
let seqCtx = null;

function stopSpeakSequence() {
  seqGen += 1;                       // 让所有在途片段的回调因代号失配而自行作废
  fallbackGen += 1;                 // 同时掐掉英文片段可能正在回退的逐字母拼读链，避免叠音
  if (seqTimer) { clearTimeout(seqTimer); seqTimer = null; }
  if (seqCtx) {
    try { seqCtx.stop(); } catch (e) {}
    try { seqCtx.destroy(); } catch (e) {}
    seqCtx = null;
  }
}

// 内部：单片段播放。onEnded(ok) 只回调一次；失败时可按调用方选择是否回退拼读。
function playPart(src, onEnded, onFail) {
  let settled = false;
  const finish = (ok) => { if (!settled) { settled = true; onEnded(ok); } };
  try {
    const c = createCtx(src, (res, ctx) => {
      try { ctx.destroy(); } catch (e) {}
      if (seqCtx === ctx) seqCtx = null;
      if (onFail) onFail(); else finish(false);
    });
    // 刚切页 / 文件未缓存时首次 play 偶尔被静默丢弃，用 onCanplay 补一次
    let started = false;
    c.onPlay(() => { started = true; });
    c.onCanplay(() => { if (!started) c.play(); });
    c.onEnded(() => {
      try { c.destroy(); } catch (e) {}
      if (seqCtx === c) seqCtx = null;
      finish(true);
    });
    seqCtx = c;
    c.play();
  } catch (e) {
    if (onFail) onFail(); else finish(false);
  }
}

// 英文片段：分包未就绪 / 清单未覆盖 / 播放失败时回退为逐字母拼读，保证仍有声音
function playEnPart(en, onEnded) {
  const f = slug(en);
  const list = (WORD_AUDIO && WORD_AUDIO[currentGrade]) || [];
  if (list.indexOf(f) < 0 || !readyMap[currentGrade]) {
    notifyFallback(en);
    announceWord(en, LETTER_SPELL_GAP_MS, () => onEnded(true));
    return;
  }
  playPart(packageRoot(currentGrade) + f + '.mp3', onEnded,
    () => { notifyFallback(en); announceWord(en, LETTER_SPELL_GAP_MS, () => onEnded(true)); });
}

// 中文片段：中文音频未就绪时直接跳过（不逐字拼读中文），由序列立即接下一段
function playCnPart(en, onEnded) {
  const f = slug(en);
  const list = (CN_AUDIO && CN_AUDIO[currentGrade]) || [];
  if (list.indexOf(f) < 0 || !readyMap[currentGrade]) { onEnded(false); return; }
  playPart(cnPackageRoot(currentGrade) + f + '.mp3', onEnded);
}

// parts: [{type:'cn'|'en', en:'词条英文'}]；gapMs: 片段之间的停顿
function speakSequence(parts, gapMs) {
  stopSpeakSequence();
  const gen = seqGen;
  const gap = typeof gapMs === 'number' ? gapMs : 650;
  let i = 0;
  const next = () => {
    if (gen !== seqGen || i >= parts.length) return;
    const part = parts[i++];
    const after = (ok) => {
      if (gen !== seqGen) return;
      seqTimer = setTimeout(next, ok ? gap : 0); // 被跳过的片段（如中文未就绪）不占位
    };
    if (part.type === 'cn') playCnPart(part.en, after);
    else playEnPart(part.en, after);
  };
  next();
}

// 单词真实发音上下文缓存：按「年级 + 词条」复用，反复调用时先 stop 再 play。
// 微信对同时存在的 InnerAudioContext 实例有约束（社区常见上限约 10 个），
// 而一个学期有 900+ 词条，之前无上限缓存会在「把全部单词翻一遍」后堆出上百个实例，
// 表现为后面的喇叭点了不出声、内存持续上涨。因此做 LRU：只保留最近用过的 N 个，
// 超出时销毁最久未用的一个；正在播放的那个永不淘汰。
const wordCtxMap = {};
const wordCtxOrder = [];        // LRU 顺序：最近使用的排在末尾
const WORD_CTX_CAP = 10;

function dropWordCtx(key) {
  const c = wordCtxMap[key];
  if (!c) return;
  try { c.stop(); } catch (e) {}
  try { c.destroy(); } catch (e) {}
  delete wordCtxMap[key];
  const i = wordCtxOrder.indexOf(key);
  if (i >= 0) wordCtxOrder.splice(i, 1);
}

function touchWordCtx(key) {
  const i = wordCtxOrder.indexOf(key);
  if (i >= 0) wordCtxOrder.splice(i, 1);
  wordCtxOrder.push(key);
  // 淘汰最久未用；若恰好是当前在播的实例，把它挪回队尾，继续看下一个
  let guard = wordCtxOrder.length + 1;
  while (wordCtxOrder.length > WORD_CTX_CAP && guard-- > 0) {
    const old = wordCtxOrder.shift();
    if (wordCtxMap[old] && wordCtxMap[old] === activeWordCtx) { wordCtxOrder.push(old); continue; }
    dropWordCtx(old);
  }
}

// 播放单词真实发音：优先播分包内 edge-tts 预生成的 mp3；
// 分包未加载 / 清单未覆盖 / 播放失败时回退为逐字母拼读。
function speakWord(word, grade) {
  // 普通点读与听写序列互斥：离开听写页去点读单词时，先停掉可能还在念的序列
  // grade：指定用哪一册的发音（词典跨册浏览时传词所属册），省略则用当前册
  stopSpeakSequence();
  const g = grade || currentGrade;
  const f = slug(word);
  const list = (WORD_AUDIO && WORD_AUDIO[g]) || [];
  if (list.indexOf(f) < 0 || !readyMap[g]) {
    notifyFallback(word);
    announceWord(word);
    return;
  }
  const key = g + ':' + f;
  try {
    let c = wordCtxMap[key];
    if (!c) {
      c = createCtx(packageRoot(g) + f + '.mp3', (res, ctx) => {
        console.log('[audio] 单词发音所有路径均失败，回退拼读', f, res && res.errMsg);
        if (wordCtxMap[key] === ctx) {
          if (activeWordCtx === ctx) activeWordCtx = null;
          dropWordCtx(key);
        }
        notifyFallback(word);
        announceWord(word);
      });
      // 首次播放在「刚切页 / 文件未缓存」时偶尔被静默丢弃；
      // 用 onCanplay 兜底：若加载完成后仍未开始播放，再补一次 play。
      let started = false;
      c.onPlay(() => { started = true; });
      c.onCanplay(() => { if (!started) c.play(); });
      wordCtxMap[key] = c;
    }
    // 切到不同单词时先停掉上一条；同一单词则是重播（配对成功时完整念一遍）
    if (activeWordCtx && activeWordCtx !== c) {
      try { activeWordCtx.stop(); } catch (e) {}
    }
    activeWordCtx = c;
    touchWordCtx(key);   // 复用也算一次使用，刷新 LRU 顺序并淘汰超额实例
    c.stop();
    c.play();
  } catch (e) {
    notifyFallback(word);
    announceWord(word);
  }
}

// 家长设置变更后调用：把新的音量/语速应用到所有已缓存的音频实例，
// 让设置页切档后立刻生效，不必等实例重建。新建的实例在 createCtx 里已读取设置。
function applyAudioSettings() {
  const v = settings.volume();
  const r = settings.rate();
  const apply = (c) => {
    if (!c) return;
    try { c.volume = v; } catch (e) {}
    try { c.playbackRate = r; } catch (e) {}
  };
  Object.keys(ctxMap).forEach((k) => apply(ctxMap[k]));
  Object.keys(wordCtxMap).forEach((k) => apply(wordCtxMap[k]));
}

// 一次性停掉所有在途声音：切后台 / 退出游戏时调用。
// 包括：字母两遍播报、逐字母拼读链、听写发音序列、单词与字母的缓存实例。
// 只停不删字母实例（最多 26 个，重建成本高）；单词实例直接销毁并清空缓存，
// 既立刻静音，也把「切后台期间挂着一堆音频实例」的占用一起释放。
function stopAllAudio() {
  fallbackGen += 1;      // 作废在途的拼读链与「念第二遍」
  stopSpeakSequence();   // 内部再自增 gen、清序列定时器并销毁当前片段
  if (activeWordCtx) {
    try { activeWordCtx.stop(); } catch (e) {}
    activeWordCtx = null;
  }
  Object.keys(wordCtxMap).forEach((k) => dropWordCtx(k));
  wordCtxOrder.length = 0;
  Object.keys(ctxMap).forEach((k) => {
    try { ctxMap[k].stop(); } catch (e) {}
  });
}

// iOS 微信小游戏（尤其高版本 iOS / 新版微信）要求音频的「首次播放」必须在用户手势链内触发，
// 否则会被系统静默拦截——表现为低版本 iOS 能出声、高版本 iOS 完全没声、安卓正常。
// 在首次用户触摸时真实播放一次，激活 AudioSession。
//
// ⚠️ 这次播放必须「听不见」：以前这里播的是字母 A.mp3，靠 onPlay 回调立刻 stop 来掐断，
// 但 onPlay 回调有几十到几百毫秒延迟（机型/缓存不同），stop 赶不及时就会漏出半声「A」，
// 表现为「刚进小程序、随手点一下就莫名念一个字母」，且时有时无。
// 现在改用 assets/audio/_silence.mp3（0.15 秒纯静音，957 字节）：音频管线照常被激活，
// 但无论 stop 早到晚到，用户都听不到任何声音。
const UNLOCK_SRC = '/assets/audio/_silence.mp3';
let audioUnlocked = false;
function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true; // 只在首次用户手势内调用一次
  try {
    const c = createCtx(UNLOCK_SRC);
    try {
      c.volume = settings.volume(); // 静音素材，音量随便给，保持与其他实例一致
      c.playbackRate = 1;           // 解锁不做加速，避免个别机型变速触发重采样异常
    } catch (e) {}
    let done = false;
    const kill = () => {
      if (done) return;
      done = true;
      try { c.stop(); } catch (e) {}
      try { c.destroy(); } catch (e) {}
    };
    c.onPlay(kill);          // 正常路径：一开播就收
    c.play();
    setTimeout(kill, 600);   // 兜底：onPlay 迟迟不来也别把实例留着
  } catch (e) {}
}

// 「分块读」：按读音块逐块出声（b · ir · d），最后接整词。
// 缺音的块直接跳过（不假装播过），由调用方决定要不要先提示。
function speakChunks(word, gapMs, onDone) {
  stopSpeakSequence();
  const gen = seqGen;
  const gap = typeof gapMs === 'number' ? gapMs : 180;
  const parts = phoneme.plan(word).filter((p) => p.src && phoneme.has(p.c));
  let i = 0;
  const next = () => {
    if (gen !== seqGen) return;
    if (i >= parts.length) { if (onDone) onDone(); return; }
    const p = parts[i++];
    playPart(p.src,
      (ok) => { if (gen !== seqGen) return; seqTimer = setTimeout(next, ok ? gap : 0); },
      () => { if (gen !== seqGen) return; seqTimer = setTimeout(next, 0); });
  };
  next();
}

module.exports = {
  speakLetter, announceLetter, announceWord, speakWord, unlockAudio,
  speakSequence, speakChunks, stopSpeakSequence, stopAllAudio, applyAudioSettings,
  setFallbackNotifier,
  setGrade, getGrade, isGradeReady, loadGradeAudio,
  PACK_GRADES, PACK_MB, isPacked, packedList, packedMb, totalMb, markPacked, forgetPacked, _resetPackReg,
  setPackScope, packGrades
};
