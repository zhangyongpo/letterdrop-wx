// tools/check_settings.js
// 家长设置自检：默认值、循环切档、实际取值映射、持久化、坏数据回退、恢复默认
// 用法：node tools/check_settings.js  → 打印 SETTINGS_OK
'use strict';

const store = {};
global.wx = {
  getStorageSync: function (k) { return store[k] || ''; },
  setStorageSync: function (k, v) { store[k] = v; }
};

const P = require.resolve('../utils/settings');
const AD = require.resolve('../platform/adapter');
function reload() {
  delete require.cache[P];
  delete require.cache[AD];
  return require('../utils/settings');
}

const fails = [];
function ok(cond, msg) { if (!cond) fails.push(msg); }
function setRaw(v) { store['letter_settings_v1'] = v; }

// 1) 新装默认：标准音量 / 标准语速 / 标准间隔 / 不护眼
delete store['letter_settings_v1'];
let s = reload();
let g = s.get();
ok(g.volumeIdx === 2 && g.rateIdx === 1 && g.gapIdx === 1, '新装应为标准档，实际 ' + JSON.stringify(g));
ok(g.theme === 0 && g.themeLabel === '关', '新装配色模式应关闭');
ok(s.volume() === 1 && s.rate() === 1 && s.gapMs() === 120, '新装实际取值应为 1/1/120，实际 ' + [s.volume(), s.rate(), s.gapMs()].join('/'));
ok(g.volumeLabel === '标准' && g.rateLabel === '标准' && g.gapLabel === '标准', '标签应为标准');

// 2) 循环切档：音量 标准→静音→轻→标准
s.cycle('volumeIdx');
ok(s.get().volumeIdx === 0 && s.volume() === 0, '音量标准→应静音');
s.cycle('volumeIdx');
ok(s.get().volumeIdx === 1 && s.volume() === 0.6, '音量应到轻档 0.6');
s.cycle('volumeIdx');
ok(s.get().volumeIdx === 2 && s.volume() === 1, '音量应回到标准');

// 3) 配色模式三档循环：关 → 护眼 → 黑白 → 关
s.cycle('theme');
ok(s.get().theme === 1 && s.eyeCare() === true && s.ink() === false, '应切到护眼');
s.cycle('theme');
ok(s.get().theme === 2 && s.eyeCare() === false && s.ink() === true, '应切到黑白');
s.cycle('theme');
ok(s.get().theme === 0 && s.eyeCare() === false && s.ink() === false, '应回到关');

// 3.5) 直接选档 set：铺开选项点击用，越界自动夹取
s.reset();
s.set('volumeIdx', 1);
ok(s.get().volumeIdx === 1 && s.volume() === 0.6, 'set 音量应到轻档 0.6');
s.set('rateIdx', 0);
ok(s.get().rateIdx === 0 && s.rate() === 0.85, 'set 语速应到慢档 0.85');
s.set('gapIdx', 2);
ok(s.get().gapIdx === 2 && s.gapMs() === 70, 'set 间隔应到紧凑 70ms');
s.set('theme', 1);
ok(s.get().theme === 1 && s.eyeCare() === true, 'set 应切到护眼');
s.set('theme', 2);
ok(s.get().theme === 2 && s.ink() === true, 'set 应切到黑白');
s.set('theme', 0);
ok(s.get().theme === 0, 'set 应回到关');
s.set('volumeIdx', 99);
ok(s.get().volumeIdx === 2, 'set 越界应夹到右端');
s.set('gapIdx', -3);
ok(s.get().gapIdx === 0, 'set 越界应夹到左端');
ok(JSON.parse(store['letter_settings_v1']).gapIdx === 0, 'set 应写盘');
s.reset();

// 4) 持久化：切档后重载应保留
s.cycle('rateIdx');       // 标准→快
ok(s.get().rateIdx === 2 && s.rate() === 1.15, '语速应到快档 1.15');
const dumped = s._dump();
ok(store['letter_settings_v1'] && JSON.parse(store['letter_settings_v1']).rateIdx === 2, '切档应写盘');
s = reload();
ok(s.get().rateIdx === 2 && s.theme() === 0, '重载应保留已存的档位');

// 5) 坏数据 / 越界回退
setRaw('not json');
s = reload();
ok(s.get().volumeIdx === 2, '坏 JSON 应回退默认');
setRaw(JSON.stringify({ volumeIdx: 99, rateIdx: -5, gapIdx: 3, theme: 9 }));
s = reload();
ok(s.get().volumeIdx === 2, '越界音量应夹到右端 2');
ok(s.get().rateIdx === 0, '越界语速应夹到左端 0');
ok(s.get().gapIdx === 2, '越界间隔应夹到右端 2');
ok(s.get().theme === 2, '越界配色应夹到右端 2');

// 5.5) 老数据兼容：eyeCare 布尔字段升级为 theme
setRaw(JSON.stringify({ volumeIdx: 2, rateIdx: 1, gapIdx: 1, eyeCare: true }));
ok(reload().get().theme === 1, '老档 eyeCare:true 应迁移成护眼档');
setRaw(JSON.stringify({ volumeIdx: 2, rateIdx: 1, gapIdx: 1, eyeCare: false }));
ok(reload().get().theme === 0, '老档 eyeCare:false 应迁移成关');
// theme 优先于老 eyeCare 字段
setRaw(JSON.stringify({ theme: 2, eyeCare: false }));
ok(reload().get().theme === 2, 'theme 存在时应优先于 eyeCare');

// 6) 恢复默认
s.reset();
g = s.get();
ok(g.volumeIdx === 2 && g.rateIdx === 1 && g.gapIdx === 1 && g.theme === 0, '恢复默认应回到出厂档');
ok(s.gapMs() === 120, '恢复默认后间隔应 120ms');

if (fails.length) {
  console.error('FAIL:');
  fails.forEach((f) => console.error('  - ' + f));
  process.exit(1);
}
console.log('家长设置：默认值 / 循环切档 / 取值映射 / 持久化 / 坏数据回退 / 恢复默认  SETTINGS_OK');
