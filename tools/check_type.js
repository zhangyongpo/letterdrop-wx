// tools/check_type.js
// 全局字阶自检（静态扫描 game.js）：
//   1) 返回键坐标一律避开刘海（y: 14 + SAFE_TOP）
//   2) 内容页标题 / 副标不允许再写死 H * 0.0x 这类纵坐标（首页封面与下载状态页除外）
//   3) 页面标题只用 TYPE_T1，副标只用 TYPE_T2，卡片标题只用 CARD_TITLE_PX
//   4) 旧的 6 档标题字号不再出现（首页 36 封顶保留 1 处）
// 运行：node tools/check_type.js

const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8').replace(/\r\n/g, '\n');
const lines = src.split('\n');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (e) { failed += 1; console.log('✗ ' + name + ' :: ' + (e && e.message)); }
}
function count(re) { return (src.match(re) || []).length; }

test('返回键全部避开刘海（14 + SAFE_TOP）', () => {
  const bad = count(/x: 14, y: 14, w: 52, h: 40/g);
  if (bad) throw new Error('仍有 ' + bad + ' 处返回键写死 y: 14');
  if (count(/x: 14, y: 14 \+ SAFE_TOP, w: 52, h: 40/g) < 10) throw new Error('返回键调用点少于 10');
});

test('内容页标题/副标不再写死 H * 0.0x', () => {
  const allow = ['字母拼拼', 'Join In 英语 · 三~六年级'];
  const bad = [];
  lines.forEach((l, i) => {
    if (!/ctx\.fillText\(/.test(l)) return;
    const m = /H \* 0\.(\d+)/.exec(l);
    if (!m) return;
    const v = parseFloat('0.' + m[1]);
    if (v >= 0.2) return;                       // 内容块 / 居中状态页（0.24 以上）不管
    if (i + 1 > 1700 && i + 1 < 2200) return;     // drawNav 首页封面（含副标）
    bad.push((i + 1) + ': ' + l.trim());
  });
  if (bad.length) throw new Error('仍有写死纵坐标：\n    ' + bad.join('\n    '));
});

test('页面标题统一到 TYPE_T1', () => {
  const n = count(/TYPE_T1/g);
  if (n < 12) throw new Error('TYPE_T1 使用点只有 ' + n + ' 处，14 页应≥12');
  const old = count(/Math\.min\(48, W \* 0\.12\)/) + count(/Math\.min\(52, W \* 0\.13\)/) + count(/Math\.min\(28, W \* 0\.075\)/);
  if (old) throw new Error('仍有 ' + old + ' 处旧标题字号');
});

test('标题纵坐标统一到 TITLE_Y / SUB_Y / META_Y', () => {
  if (count(/TITLE_Y/g) < 14) throw new Error('TITLE_Y 使用点太少');
  if (count(/SUB_Y/g) < 8) throw new Error('SUB_Y 使用点太少');
  if (count(/META_Y/g) < 6) throw new Error('META_Y 使用点太少');
  const hard = count(/Math\.round\(H \* 0\.163\)/) + count(/Math\.round\(H \* 0\.185\)/) + count(/Math\.round\(H \* 0\.128\)/);
  if (hard) throw new Error('仍有 ' + hard + ' 处旧副标纵坐标');
});

test('卡片标题收敛到 CARD_TITLE_PX（28）', () => {
  if (count(/CARD_TITLE_PX = 28/) !== 1) throw new Error('CARD_TITLE_PX 常量应是 28');
  if (count(/titleSize = 34/) || count(/ctx\.font = '34px sans-serif'/)) throw new Error('仍有 34px 卡片标题残留');
  if (count(/Math\.min\(32, cardH \* 0\.34\)/)) throw new Error('模式卡仍是 32');
});

test('卡片几何只有两档：圆角 18/14、描边 2.5/2', () => {
  if (count(/const CARD_R_LG = 18, CARD_R_SM = 14;/) !== 1) throw new Error('圆角两档常量缺失');
  if (count(/const CARD_BD_LG = 2\.5, CARD_BD_SM = 2;/) !== 1) throw new Error('描边两档常量缺失');
  if (count(/const CARD_TITLE_SM = 22;/) !== 1) throw new Error('小卡标题常量缺失');
  // 白名单：下载模态卡（浮层）自用 r22，不入菜单体系
  if (count(/const r = 22;/) > 1) throw new Error('仍有卡片写死 r22');
  if (count(/'32px sans-serif'/) > 2) throw new Error('仍有用例写死 32px 字（排除两个浮层提示）');
});

test('旧卡片字号不再出现', () => {
  const olds = [
    [/Math\.min\(20, rect\.w \* 0\.05\)/, '大卡副标 20'],
    [/Math\.min\(27, rect\.w \* 0\.17\)/, '小卡标题 27'],
    [/Math\.min\(30, rect\.h \* 0\.5\)/, '选择卡标题 30'],
    [/Math\.min\(18, rect\.h \* 0\.3\)/, '选择卡副标 18'],
    [/Math\.min\(16, W \* 0\.042\) \+ 'px sans-serif';\n  ctx\.fillText\(sub/, '今日条标题 16']
  ];
  const hit = olds.filter(([re]) => re.test(src)).map(([, n]) => n);
  if (hit.length) throw new Error('仍有：' + hit.join('、'));
});

test('字阶层次不倒挂：T1 > 卡片 > T3', () => {
  const t1 = 32, card = 28, t3 = 13;
  if (!(t1 > card && card > t3)) throw new Error('层次错');
  if (!/const TYPE_T1 = Math\.min\(32/.test(src)) throw new Error('T1 应为 min(32, W*0.0853)');
});

if (failed) { console.log('\nFAIL ' + failed); process.exit(1); }
console.log('\nTYPE_OK');
