// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/settings.js
// 家长设置：音量、语速、拼读节奏、配色模式（关闭 / 护眼 / 黑白墨水屏）。单一本地存储键，纯逻辑不依赖 Canvas，可在 Node 下自检。
//
// 设计原则：所有"写死在代码里的参数"集中到这里，由设置页收口；老用户首次进入自动取默认值，
// 缺字段/坏数据都回退默认，不抛错、不影响游戏进行。

const adapter = require('../platform/adapter');

const STORE_KEY = 'letter_settings_v1';

// 各档位的真实取值。音量 0~1、语速/拼读间隔为倍率与毫秒。
const VOLUME_LEVELS = [0, 0.6, 1];       // 静音 / 轻 / 标准
const RATE_LEVELS = [0.85, 1, 1.15];     // 慢 / 标准 / 快（InnerAudioContext.playbackRate）
const GAP_LEVELS = [220, 120, 70];       // 拼读间隔：舒缓 / 标准 / 紧凑（毫秒，对应慢/中/快语感）

const LABELS = {
  volume: ['静音', '轻', '标准'],
  rate: ['慢', '标准', '快'],
  gap: ['舒缓', '标准', '紧凑']
};

// 配色模式三档：0 关闭 / 1 护眼（豆沙绿）/ 2 黑白（墨水屏，全站颜色按亮度转灰阶）
const THEME_LABELS = ['关', '护眼', '黑白'];
const THEME_OFF = 0, THEME_EYE = 1, THEME_INK = 2;

function defaults() {
  return {
    volumeIdx: 2,   // 标准音量
    rateIdx: 1,     // 标准语速
    gapIdx: 1,      // 标准拼读间隔（与当前线上 120ms 一致，升级后听感不变）
    theme: 0        // 配色模式，默认关闭
  };
}

function clampIdx(v, len) {
  const n = Number(v);
  if (!isFinite(n)) return 1;
  return Math.max(0, Math.min(len - 1, Math.round(n)));
}

function load() {
  const d = defaults();
  try {
    const raw = adapter.getStorageSync(STORE_KEY);
    if (!raw) return d;
    const o = (typeof raw === 'string') ? JSON.parse(raw) : raw;
    if (!o || typeof o !== 'object') return d;
    return {
      volumeIdx: clampIdx(o.volumeIdx != null ? o.volumeIdx : d.volumeIdx, VOLUME_LEVELS.length),
      rateIdx: clampIdx(o.rateIdx != null ? o.rateIdx : d.rateIdx, RATE_LEVELS.length),
      gapIdx: clampIdx(o.gapIdx != null ? o.gapIdx : d.gapIdx, GAP_LEVELS.length),
      // 老档只有 eyeCare 布尔：true 视为护眼档，false 或缺失视为关闭
      theme: clampIdx(o.theme != null ? o.theme : (o.eyeCare ? THEME_EYE : THEME_OFF), THEME_LABELS.length)
    };
  } catch (e) {
    return d;
  }
}

let data = load();

function save() {
  try { adapter.setStorageSync(STORE_KEY, JSON.stringify(data)); } catch (e) {}
}

// 读实际生效值，供音频层 / 绘制层使用
function volume() { return VOLUME_LEVELS[data.volumeIdx]; }
function rate() { return RATE_LEVELS[data.rateIdx]; }
function gapMs() { return GAP_LEVELS[data.gapIdx]; }
function theme() { return data.theme; }
function eyeCare() { return data.theme === THEME_EYE; }
function ink() { return data.theme === THEME_INK; }

// 读档位与文案，供设置页绘制
function get() {
  return {
    volumeIdx: data.volumeIdx,
    rateIdx: data.rateIdx,
    gapIdx: data.gapIdx,
    theme: data.theme,
    themeLabel: THEME_LABELS[data.theme],
    volumeLabel: LABELS.volume[data.volumeIdx],
    rateLabel: LABELS.rate[data.rateIdx],
    gapLabel: LABELS.gap[data.gapIdx]
  };
}

// 循环切换某档位（设置页点一行即 next），返回切换后的档位
function cycle(field) {
  if (field === 'volumeIdx') data.volumeIdx = (data.volumeIdx + 1) % VOLUME_LEVELS.length;
  else if (field === 'rateIdx') data.rateIdx = (data.rateIdx + 1) % RATE_LEVELS.length;
  else if (field === 'gapIdx') data.gapIdx = (data.gapIdx + 1) % GAP_LEVELS.length;
  else if (field === 'theme') data.theme = (data.theme + 1) % THEME_LABELS.length;
  else return get();
  save();
  return get();
}

// 直接选中某一档（设置页铺开选项后点击即设），越界自动夹取
function set(field, idx) {
  if (field === 'volumeIdx') data.volumeIdx = clampIdx(idx, VOLUME_LEVELS.length);
  else if (field === 'rateIdx') data.rateIdx = clampIdx(idx, RATE_LEVELS.length);
  else if (field === 'gapIdx') data.gapIdx = clampIdx(idx, GAP_LEVELS.length);
  else if (field === 'theme') data.theme = clampIdx(idx, THEME_LABELS.length);
  else return get();
  save();
  return get();
}

// 恢复到出厂默认（设置页「恢复默认」用）
function reset() {
  data = defaults();
  save();
  return get();
}

// 测试用：重置内存态不写盘
function _reset() { data = defaults(); }
function _dump() { return JSON.parse(JSON.stringify(data)); }

module.exports = {
  STORE_KEY, VOLUME_LEVELS, RATE_LEVELS, GAP_LEVELS, LABELS, THEME_LABELS,
  THEME_OFF, THEME_EYE, THEME_INK,
  volume, rate, gapMs, theme, eyeCare, ink, get, cycle, set, reset,
  _reset, _dump
};
