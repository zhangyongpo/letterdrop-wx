// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/sfx.js
// 短音效：字母连珠的「消除」「失败」。
//
// 与 utils/audio.js（真人单词 / 字母 / 中文录音）分开建实例：
// 音效只在落子那一瞬响，不能去 stop 正在播的单词，否则连珠连对时的单词音会被掐断。
// 音量跟随设置里的音量档：静音档（0）直接不播，其余再乘 0.55，保证音效始终轻于真人发音。
// 资源是现场合成的极短 wav（22.05kHz 单声道，合计约 40KB），见 assets/audio/sfx/。

const adapter = require('../platform/adapter');
const settings = require('./settings');

const BASE = 'assets/audio/sfx/';
const FILES = {
  clear1: 'clear1.wav',
  clear2: 'clear2.wav',
  clear3: 'clear3.wav',
  clear4: 'clear4.wav',
  fail: 'fail.wav'
};

const VOLUME_SCALE = 0.55;   // 音效相对真人发音的响度
const pool = {};             // key -> InnerAudioContext（懒建，同类复用一份）
let enabled = true;

// 设置里的音量档：0 = 静音，0.6 = 轻，1 = 标准
function volumeNow() {
  let v = 1;
  try { v = settings.volume(); } catch (e) { v = 1; }
  if (typeof v !== 'number' || !isFinite(v)) v = 1;
  return Math.max(0, Math.min(1, v)) * VOLUME_SCALE;
}

// 包内路径候选：与 audio.js 同一套回退（部分 Web 容器会把前导斜杠当站点根）
function srcList(file) {
  const rel = (BASE + file).replace(/^\/+/, '');
  const list = adapter.audioSrcCandidates
    ? adapter.audioSrcCandidates(rel)
    : ['/' + rel, rel];
  return list.filter(function (p, i) { return list.indexOf(p) === i; });
}

function ctxOf(key) {
  if (pool[key]) return pool[key];
  if (typeof adapter.createInnerAudioContext !== 'function') return null;
  const file = FILES[key];
  if (!file) return null;
  const c = adapter.createInnerAudioContext();
  c.obeyMuteSwitch = false;   // 与真人发音一致：手机静音键不拦
  c.autoplay = false;
  c.loop = false;
  const list = srcList(file);
  let tryIdx = 0;
  c.src = list[0];
  c.onError(function () {
    // 相对路径兜底：换下一个候选，全部失败就静默放弃（音效不该打断玩法）
    tryIdx += 1;
    if (tryIdx < list.length) c.src = list[tryIdx];
    else pool[key] = null;
  });
  pool[key] = c;
  return c;
}

function playKey(key) {
  if (!enabled) return false;
  const v = volumeNow();
  if (v <= 0) return false;            // 静音档：音效一并静音
  const c = ctxOf(key);
  if (!c) return false;
  try {
    c.volume = v;
    c.stop();                          // 连击时同一档连着响，重头播而不是排长队
    c.play();
    return true;
  } catch (e) {
    return false;
  }
}

// 消除：按连击档（1~4）选音高，x1 → x8 越来越亮
function playClear(combo) {
  const lv = Math.max(1, Math.min(4, Math.round(combo || 1)));
  return playKey('clear' + lv);
}

// 失败：球墙压到顶 / 球落到最底行
function playFail() { return playKey('fail'); }

function setEnabled(on) { enabled = !!on; }
function isEnabled() { return enabled; }
function reset() {
  Object.keys(pool).forEach(function (k) {
    const c = pool[k];
    if (c && typeof c.destroy === 'function') { try { c.destroy(); } catch (e) {} }
    delete pool[k];
  });
}

module.exports = {
  playClear, playFail, setEnabled, isEnabled, reset,
  FILES, VOLUME_SCALE
};
