// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_lex_audio.js
// 词典（lexicon）跨册发音自检：喇叭要能读到「不属于当前册」的词
//   1) 词典每行喇叭带 bookId（词所属册）
//   2) 点未下载册的词 → 出现「下载中」浮条（带册名/进度），并触发该册分包下载
//   3) 进度回调能推进浮条百分比；下载中连点同一册不重复发起，换词只更新待播词
//   4) 下完浮条消失、自动用该册音频播放；已就绪后再点不重复触发下载
//   5) 下载失败 → 浮条收起、提示可重试，再点会重新发起
// 运行：node tools/check_lex_audio.js

const path = require('path');
const assert = require('assert');

const store = {};
const audioSrcs = [];       // 记录所有被播放/加载的音频路径
const subCalls = [];        // 记录 loadSubpackage 调用
let subFailNext = false;    // 下一次分包下载是否失败
let progressCb = null;      // 最近一次分包任务的进度回调

function makeCtx() {
  const grad = { addColorStop: () => {} };
  const target = {
    measureText: (t) => ({ width: String(t).length * 9, actualBoundingBoxAscent: 6 }),
    fillText: () => {}, fillRect: () => {},
    createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => ({})
  };
  return new Proxy(target, {
    get(obj, prop) { return (prop in obj) ? obj[prop] : () => {}; },
    set(obj, p, v) { obj[p] = v; return true; }
  });
}

const canvas = {
  width: 375, height: 812,
  getContext: () => makeCtx(),
  requestAnimationFrame: () => 1,
  toTempFilePathSync: () => ''
};

function makeAudio() {
  const ctx = {
    _src: '', obeyMuteSwitch: true,
    play() {}, stop() {}, pause() {}, destroy() {}, seek() {},
    onError() {}, onEnded() {}, onPlay() {}, onCanplay() {}, onStop() {}, onSeeked() {}
  };
  Object.defineProperty(ctx, 'src', {
    get() { return this._src; },
    set(v) { this._src = v; audioSrcs.push(v); }
  });
  return ctx;
}

global.wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({
    windowWidth: 375, windowHeight: 812, pixelRatio: 2,
    safeArea: { top: 44, bottom: 778, left: 0, right: 375, width: 375, height: 734 }
  }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  getStorageSync: (k) => store[k] || '',
  setStorageSync: (k, v) => { store[k] = v; },
  createInnerAudioContext: makeAudio,
  setInnerAudioOption: () => {},
  loadFont: () => 'Andika',
  loadSubpackage: (o) => {
    subCalls.push(o && o.name);
    setTimeout(() => {
      if (subFailNext) { subFailNext = false; if (o && o.fail) o.fail({ errMsg: 'mock fail' }); }
      else if (o && o.success) o.success();
    }, 0);
    return { onProgressUpdate(cb) { progressCb = cb; } };
  },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {},
  onHide: () => {}, onShow: () => {},
  showShareMenu: () => {}, onShareAppMessage: () => {}, onShareTimeline: () => {},
  requestAnimationFrame: () => 1
};

const game = require(path.join(__dirname, '..', 'game.js'));
const dbg = game.__debug;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

assert.ok(dbg && dbg.lexSpeakers && dbg.lexSpeak && dbg.lexDownload, '应导出 lexSpeakers / lexSpeak / lexDownload');

dbg.dictOpen();
const sps = dbg.lexSpeakers();
assert.ok(sps.length > 3, '词典应有可见行');
sps.forEach((s) => assert.ok(s.bookId, '每个喇叭应带 bookId：' + s.word));

const other = sps.find((s) => s.bookId !== 'g3');
assert.ok(other, '应能找到一个非当前册的词');
assert.strictEqual(dbg.gradeReady(other.bookId), false, '测试前提：该册还没下载');

// ---- 2. 未下载 → 立刻出现下载浮条，并触发该册分包 ----
const before = subCalls.length;
dbg.lexSpeak(other);
assert.strictEqual(subCalls.length, before + 1, '点未下载册的词应触发一次分包下载');
assert.strictEqual(subCalls[subCalls.length - 1], other.bookId, '下载的应是词所属那册');
let dl = dbg.lexDownload();
assert.ok(dl, '下载中应出现浮条状态');
assert.strictEqual(dl.gid, other.bookId, '浮条上应是对应册');
assert.strictEqual(dl.word, other.word, '浮条记录待播词');
assert.ok(dl.pct === 0, '刚发起时进度应为 0');

// 进度回调推进百分比
progressCb({ progress: 63 });
assert.strictEqual(dbg.lexDownload().pct, 63, '进度回调应推进浮条百分比');

// ---- 2.1 遮罩期间：任何触摸都不响应（点返回、点别的喇叭都无效）----
const stateBefore = dbg.state();
dbg.tapAt(38, 34);        // 左上返回键
dbg.tapUp(38, 34);
assert.strictEqual(dbg.state(), stateBefore, '下载遮罩期间点返回不应生效');
assert.ok(dbg.lexDownload(), '点返回不应把下载状态清掉');
const someOther = sps.find((s) => s.bookId !== other.bookId);
if (someOther) {
  dbg.tapAt(someOther.rect.x + someOther.rect.w / 2, someOther.rect.y + someOther.rect.h / 2);
  dbg.tapUp(someOther.rect.x + someOther.rect.w / 2, someOther.rect.y + someOther.rect.h / 2);
  assert.strictEqual(dbg.lexDownload().gid, other.bookId, '遮罩期间点别的册喇叭也不应改下载目标');
}

// 下载中换词：不重复下载，只更新待播词
const sameBookOther = sps.find((s) => s.bookId === other.bookId && s.word !== other.word);
if (sameBookOther) {
  const b = subCalls.length;
  dbg.lexSpeak(sameBookOther);
  assert.strictEqual(subCalls.length, b, '同一册下载中连点不应重复下载');
  assert.strictEqual(dbg.lexDownload().word, sameBookOther.word, '换词应更新为最后点的词');
}

wait(10).then(() => {
  assert.strictEqual(dbg.gradeReady(other.bookId), true, '回调后该册应就绪');
  assert.strictEqual(dbg.lexDownload(), null, '下完浮条应收起');
  const hitSrc = audioSrcs.some((s) => s.indexOf('/subpackages/' + other.bookId + '/audio/words/') === 0);
  assert.ok(hitSrc, '应使用词所属册的音频路径，实际：' + audioSrcs.slice(-3).join(' | '));

  // ---- 4. 再点不重复下载 ----
  const b2 = subCalls.length;
  dbg.lexSpeak(other);
  assert.strictEqual(subCalls.length, b2, '已就绪后点喇叭不应再触发下载');
  assert.strictEqual(dbg.lexDownload(), null, '已就绪不该出浮条');

  // ---- 5. 失败可重试 ----
  const third = sps.find((s) => s.bookId !== 'g3' && s.bookId !== other.bookId);
  if (!third) return console.log('LEX_AUDIO_OK');
  subFailNext = true;
  const b3 = subCalls.length;
  dbg.lexSpeak(third);
  assert.strictEqual(subCalls.length, b3 + 1, '失败场景应先发起一次下载');
  assert.ok(dbg.lexDownload(), '失败前浮条应在');
  return wait(10).then(() => {
    assert.strictEqual(dbg.gradeReady(third.bookId), false, '失败后不应标记就绪');
    assert.strictEqual(dbg.lexDownload(), null, '失败后浮条应收起');
    dbg.lexSpeak(third);
    assert.strictEqual(subCalls.length, b3 + 2, '失败后再点应重新下载');
    console.log('LEX_AUDIO_OK');
  });
}).catch((e) => { console.error('✗ ' + e.message); process.exit(1); });
