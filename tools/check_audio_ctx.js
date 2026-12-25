// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// tools/check_audio_ctx.js
// 自检 audio 层的资源与打断行为（纯 Node，不进代码包）：
//   1. 单词发音实例有 LRU 上限（默认 10），翻完一册词表也不会堆出上百个 InnerAudioContext；
//   2. stopAllAudio() 能把在途声音全部停下、单词实例全销毁清空（切后台用）；
//   3. 字母「念两遍」在 stopAllAudio() 之后不再补念第二遍。
// 运行：node tools/check_audio_ctx.js

const path = require('path');
const assert = require('assert');

// ---- 假 wx：把 InnerAudioContext 换成可计数、可手动触发事件的桩 ----
const live = new Set();       // 尚未 destroy 的实例
const all = [];               // 按创建顺序保存全部实例（取"最新一个"用）
const stats = { created: 0, play: 0, stop: 0, destroy: 0 };

function makeCtx() {
  const c = {
    src: '', loop: false, volume: 1, obeyMuteSwitch: true,
    _h: {},
    play() { stats.play += 1; if (this._h.play) this._h.play(); },
    stop() { stats.stop += 1; },
    pause() {},
    destroy() { stats.destroy += 1; live.delete(c); },
    onError(cb) { this._h.error = cb; },
    onEnded(cb) { this._h.ended = cb; },
    onPlay(cb) { this._h.play = cb; },
    onCanplay(cb) { this._h.canplay = cb; },
    onStop(cb) { this._h.stop = cb; },
    onSeeked() {},
    seek() {}
  };
  live.add(c);
  all.push(c);
  stats.created += 1;
  return c;
}

global.wx = {
  createInnerAudioContext: makeCtx,
  getStorageSync: () => '',
  setStorageSync: () => {},
  setInnerAudioOption: () => {},
  // 分包下载立即成功：readyMap[grade] = true，才走「播真实 mp3」的分支
  loadSubpackage: (o) => {
    if (o && typeof o.success === 'function') o.success();
    return { onProgressUpdate() {} };
  }
};

const ROOT = path.join(__dirname, '..');
const audio = require(path.join(ROOT, 'utils', 'audio'));
const { BOOKS, slug } = require(path.join(ROOT, 'data', 'book_index'));
const { WORD_AUDIO } = require(path.join(ROOT, 'data', 'word_audio'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wordCtxAlive = () => Array.from(live).filter((c) => String(c.src).indexOf('/audio/words/') >= 0).length;

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('✓ ' + name);
  } catch (e) {
    failed += 1;
    console.log('✗ ' + name + ' :: ' + (e && e.message));
  }
}

(async () => {
  // 解锁用静音素材：必须存在、且确实很小（不能拿字母音去顶，onPlay 延迟会漏出读音）
  await test('iOS 音频解锁播的是静音素材', () => {
    const fs = require('fs');
    const sil = path.join(ROOT, 'assets', 'audio', '_silence.mp3');
    assert.ok(fs.existsSync(sil), '缺少 assets/audio/_silence.mp3');
    assert.ok(fs.statSync(sil).size < 4096, '静音素材过大：' + fs.statSync(sil).size + ' 字节');
    const created = stats.created, stopped = stats.stop, destroyed = stats.destroy;
    audio.unlockAudio();
    assert.strictEqual(stats.created, created + 1, '解锁没有创建音频实例');
    const c = all[all.length - 1];
    assert.strictEqual(String(c.src), '/assets/audio/_silence.mp3', '解锁素材不是静音文件：' + c.src);
    assert.ok(stats.stop > stopped && stats.destroy > destroyed, '解锁后没有立刻停止并销毁实例');
  });

  // 准备：让 g3 分包处于「已就绪」，并准备 40 个真实词条
  audio.loadGradeAudio('g3', null, () => {}, () => {});
  assert(audio.isGradeReady('g3'), 'g3 分包未就绪，后续测不到真实 mp3 分支');

  const words = [];
  const seen = new Set();
  BOOKS.g3.chapters.forEach((ch) => {
    (ch.words || []).forEach((w) => {
      const s = slug(w.en);
      if (!seen.has(s) && (WORD_AUDIO.g3 || []).indexOf(s) >= 0) { seen.add(s); words.push(w.en); }
    });
  });
  const sample = words.slice(0, 40);

  await test('单词实例数不超过上限（LRU 生效）', () => {
    assert(sample.length >= 20, '样例词条太少：' + sample.length);
    let maxAlive = 0;
    sample.forEach((w) => {
      audio.speakWord(w);
      maxAlive = Math.max(maxAlive, wordCtxAlive());
    });
    assert(maxAlive <= 10, '同时存活单词实例 ' + maxAlive + ' 个，超过上限 10');
    assert(stats.created > 10, '没有发生复用/淘汰，LRU 分支未被覆盖');
  });

  await test('复用同一词条时不新建实例', () => {
    const before = wordCtxAlive();
    const createdBefore = stats.created;
    audio.speakWord(sample[sample.length - 1]);   // 刚播过，应命中缓存
    assert(wordCtxAlive() === before, '实例数发生变化：' + before + ' -> ' + wordCtxAlive());
    assert(stats.created === createdBefore, '同一词条重复创建了实例');
  });

  await test('stopAllAudio 清空单词实例与在途声音', () => {
    audio.stopAllAudio();
    assert(wordCtxAlive() === 0, '仍有 ' + wordCtxAlive() + ' 个单词实例存活');
    assert(live.size === 0 || Array.from(live).every((c) => String(c.src).indexOf('/assets/audio/') >= 0),
      '仍残留非字母类音频实例');
  });

  await test('stopAllAudio 之后字母不再补念第二遍', async () => {
    const before = stats.play;
    audio.announceLetter('B', 5);
    assert(stats.play === before + 1, '第一遍没有立刻播放');
    const c = all[all.length - 1];
    c._h.ended();              // 模拟第一遍自然播完
    audio.stopAllAudio();      // 立刻切后台
    await sleep(60);
    assert(stats.play === before + 1, '切后台后仍补念了第二遍（play ' + (stats.play - before) + ' 次）');
  });

  await test('逐字母拼读按顺序回调 onStep，结束时回调 -1', async () => {
    const steps = [];
    audio.announceWord('cab', 1, () => steps.push('done'), (i) => steps.push(i));
    for (let k = 0; k < 3; k++) {
      const c = all[all.length - 1];
      c._h.ended();          // 模拟一个字母播完
      await sleep(25);       // 等 gap 后播下一个
    }
    assert.deepStrictEqual(steps, [0, 1, 2, -1, 'done']);
  });

  await test('真实发音缺失时只提示界面，不再逐字母拼读', () => {
    const notes = [];
    audio.setFallbackNotifier((w) => notes.push(w));
    const beforePlay = stats.play;
    audio.speakWord('zzznotinbank');   // 清单里没有 → 走兜底
    assert.deepStrictEqual(notes, ['zzznotinbank'], '没有通知界面');
    assert.strictEqual(stats.play, beforePlay, '缺录音时不应该再发出声音（含逐字母拼读）');
  });

  await test('重复调用 stopAllAudio 不报错', () => {
    audio.stopAllAudio();
    audio.stopAllAudio();
  });

  console.log('\n共 ' + (failed ? failed + ' 项失败' : '全部通过') + '（创建实例 ' + stats.created + ' 个，当前存活 ' + live.size + ' 个）');
  process.exitCode = failed ? 1 : 0;
})();
