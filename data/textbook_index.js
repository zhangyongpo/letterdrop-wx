// Copyright (c) 2026 zhangyongpo. SPDX-License-Identifier: Apache-2.0
// 本文件为 letterdrop-wx 项目独立开发源码；许可证见 LICENSE，第三方资产声明见 NOTICE.md。
// data/textbook_index.js
// 教材版本清单：卡片文案、可选册次、可用状态集中在这里。
// 两套都已就绪：外研剑桥 Join In（武汉及湖北部分地区）、人教 PEP（全国多数地区）。
// grades 直接引用 data/book_index.js 里的册次数组，避免两处维护。
//
// 进度说明：人教新版按 2024 秋（三上）起逐年推进，目前公开到六上；
//           五下 / 六下（2027 春起）尚未公布，等公布后加进 words_pep 与 GRADES_PEP 即可。
// 音频：PEP 六册（三上 / 三下 / 四上 / 四下 / 五上 / 六上）全部有配音，
//       与 Join In 六册一样各占一个音频分包。

const { GRADES_JOININ, GRADES_PEP } = require('./book_index');

const TEXTBOOKS = [
  {
    id: 'joinin',
    name: '外研 Join In',
    short: 'Join In',
    region: '武汉及湖北部分地区',
    desc: '剑桥 Join In 三年级起点 · 六册',
    count: '6 册',
    ready: true,
    grades: GRADES_JOININ
  },
  {
    id: 'pep',
    name: '人教 PEP',
    short: 'PEP',
    region: '全国多数地区',
    desc: '人教 PEP 三年级起点 · 六册',
    count: '6 册',
    ready: true,
    grades: GRADES_PEP
  }
];

function byId(id) {
  return TEXTBOOKS.find((t) => t.id === id) || TEXTBOOKS[0];
}

module.exports = { TEXTBOOKS, byId };
