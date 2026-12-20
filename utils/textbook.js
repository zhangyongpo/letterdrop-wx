// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// utils/textbook.js
// 当前教材版本：读写本地存储，缺省/坏数据都回退到外研 Join In。
// 只记版本 id，册次列表由 game.js 按 TEXTBOOKS 现算，避免把 GRADES 冗余写盘。

const adapter = require('../platform/adapter');
const { TEXTBOOKS, byId } = require('../data/textbook_index');

const STORE_KEY = 'letter_textbook_v1';
const DEFAULT_ID = 'joinin';

function load() {
  try {
    const v = adapter.getStorageSync(STORE_KEY);
    if (v && TEXTBOOKS.some((t) => t.id === v && t.ready)) return v;
  } catch (e) {}
  return DEFAULT_ID;
}

let cur = load();

function current() { return cur; }
function info() { return byId(cur); }

// 只有 ready 的版本能真正切过去；未就绪返回 false，由调用方给提示
function set(id) {
  const t = TEXTBOOKS.find((x) => x.id === id);
  if (!t || !t.ready) return false;
  cur = t.id;
  try { adapter.setStorageSync(STORE_KEY, cur); } catch (e) {}
  return true;
}

module.exports = { STORE_KEY, DEFAULT_ID, current, info, set, list: () => TEXTBOOKS };
