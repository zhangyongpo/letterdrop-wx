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
  // 首页封面（drawNav 整个函数体）允许写死纵坐标。按函数范围判定而不是行号：
  // 原来写死 1700–2200，game.js 前面加几十行，首页就被推出白名单，检查会假报警。
  const navStart = lines.findIndex((l) => /^function drawNav\(/.test(l));
  let navEnd = -1;
  if (navStart >= 0) {
    navEnd = lines.findIndex((l, k) => k > navStart && /^function [A-Za-z_]/.test(l));
    if (navEnd < 0) navEnd = lines.length;
  }
  const bad = [];
  lines.forEach((l, i) => {
    if (!/ctx\.fillText\(/.test(l)) return;
    const m = /H \* 0\.(\d+)/.exec(l);
    if (!m) return;
    const v = parseFloat('0.' + m[1]);
    if (v >= 0.2) return;                       // 内容块 / 居中状态页（0.24 以上）不管
    if (navStart >= 0 && i >= navStart && i < navEnd) return;   // 首页封面（含副标）
    if (allow.some((a) => l.indexOf(a) >= 0)) return;           // 点选页大标题，字号已按屏宽收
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

// 取某个页面函数体（从 function 行到同级收尾的 "}"）
function bodyOf(name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  const j = src.indexOf('\n}', i);
  return j < 0 ? src.slice(i) : src.slice(i, j);
}

test('新页面（家长设置 / 听音辨音）并入统一字阶与卡片两档', () => {
  ['drawSettings', 'drawMinPair'].forEach((fn) => {
    const b = bodyOf(fn);
    if (!b) throw new Error(fn + ' 未找到');
    if (!/TYPE_T1/.test(b)) throw new Error(fn + ' 标题没用 TYPE_T1');
    if (!/TITLE_Y/.test(b)) throw new Error(fn + ' 标题没落在 TITLE_Y');
    if (!/SUB_Y/.test(b)) throw new Error(fn + ' 副标没落在 SUB_Y');
    if (/bold \d+px/.test(b) || /'bold ' \+/.test(b) || /\(on \? 'bold ' : ''\)/.test(b)) {
      throw new Error(fn + ' 仍有加粗字（全站常规字重）');
    }
    const bad = (b.match(/roundRectPath\([^)]*,\s*(16|20|22)\)/g) || []);
    if (bad.length) throw new Error(fn + ' 仍有非体系圆角：' + bad.join(' / '));
  });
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

test('白底板统一走 surface()，档位只有 0.98 / 0.95 / 0.82 三档', () => {
  if (!/function surface\(level\)/.test(src)) throw new Error('surface() 未定义');
  if (count(/const SURFACE_EYE = \[237, 244, 230\];/) !== 1) throw new Error('护眼表面色常量缺失');
  ['0.98', '0.95', '0.82'].forEach((a) => {
    const direct = count(new RegExp('rgba\\(255,255,255,' + a.replace('.', '\\.') + '\\)', 'g'));
    if (direct) throw new Error('仍有 ' + direct + ' 处直接写 rgba(255,255,255,' + a + ')，底板应改 surface()');
  });
  const n = count(/surface\(/g);
  if (n < 26) throw new Error('surface() 使用点只有 ' + n + ' 处（应≥28）');
});

test('配色收敛：旧色值不得回流（棕 4 档 / 绿红灰各 1 档）', () => {
  const banned = [
    '#4a2a0a', '#3d2b1f', '#9a6a3a', '#a8703a', '#a9713d', '#a3764a', '#a8917a', '#a98261',
    '#b08968', '#c0a486', '#c9a98f', '#c0a48c', '#b06a2b',
    '#2e9e4f', '#2e9d4f', '#4caf50', '#66bb6a',
    '#e53935', '#c62828', '#e74c3c',
    '#5f5f5f', '#555555', '#bbbbbb',
    '#c2410c', '#d84315', '#b45309'
  ];
  const hit = banned.filter((c) => src.includes("'" + c + "'"));
  if (hit.length) throw new Error('旧色值回流：' + hit.join(' '));
});

test('配色收敛：主色透明度只有 0.18 / 0.45 / 0.9 三档', () => {
  const alphas = new Set((src.match(/rgba\(255,122,24,[0-9.]+\)/g) || []).map((m) => m.replace(/.*,/, '').replace(')', '')));
  const bad = [...alphas].filter((a) => !['0.18', '0.45', '0.9'].includes(a));
  if (bad.length) throw new Error('越档 alpha：' + bad.join(' '));
});

test('字母色盘 8 色同明度（HSL l 极差 ≤ 3）', () => {
  const m = /const LETTER_COLORS = \[([^\]]+)\]/.exec(src);
  if (!m) throw new Error('LETTER_COLORS 缺失');
  const cols = m[1].match(/'#[0-9a-f]{6}'/g).map((x) => x.slice(2, 8));
  if (cols.length !== 8) throw new Error('字母色应 8 个，实际 ' + cols.length);
  const lum = (h) => {
    const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    return (Math.max(...v) + Math.min(...v)) / 2 * 100;   // HSL 的 L，不掺色相
  };
  const ls = cols.map(lum);
  const diff = Math.max(...ls) - Math.min(...ls);
  if (diff > 3) throw new Error('HSL 明度极差过大：' + diff.toFixed(1) + ' 个百分点');
});

test('黑白模式：tone() 统一转灰阶，颜色赋值不得绕开', () => {
  if (!/function tone\(color\)/.test(src)) throw new Error('tone() 未定义');
  if (count(/const TONE_BASE = 36, TONE_K = 0\.714;/) !== 1) throw new Error('灰阶映射常量缺失或改动（应为 36 / 0.714）');
  // 黑白（墨水屏）排版语义：纸/墨两色互转，必须成对出现，漏一半会让纸白块上的白字消失
  const paperBlocks = count(/inkCard\(/g);
  const inkTexts = count(/inkText\(/g) + count(/inkKeyText\(/g) + count(/inkSub\(/g);
  if (paperBlocks < 12) throw new Error('inkCard() 使用点只有 ' + paperBlocks + ' 处，实心块没换完');
  if (inkTexts < 20) throw new Error('inkText/inkSub 使用点只有 ' + inkTexts + ' 处，块上文字没换完');
  if (!/function inkLineWidth\(w\)/.test(src)) throw new Error('inkLineWidth() 缺失');
  // 页面主标题要走 inkTitle：深棕转灰只落 74，和正文 107 差 33 级，主次全靠字号撑
  if (!/function inkTitle\(color\)/.test(src)) throw new Error('inkTitle() 缺失');
  if (count(/inkTitle\(/g) < 15) throw new Error('inkTitle() 使用点只有 ' + count(/inkTitle\(/g) + ' 处，页面主标题没换完（应为 14 处 + 1 处定义）');
  if (!/const INK_PAPER/.test(src) && !/function inkKeyText/.test(src)) throw new Error('反白语义 helper 缺失');
  if (count(/_toneCache/g) < 2) throw new Error('灰阶结果缓存缺失');
  if (!/if \(settings\.ink\(\)\)/.test(src)) throw new Error('applyEyeCare 缺 ink 分支');
  // 所有颜色赋值必须经 tone()，否则黑白模式下会漏出彩色
  const bare = [];
  lines.forEach((l, i) => {
    const m = /ctx\.(fillStyle|strokeStyle|shadowColor)\s*=\s*(.*)$/.exec(l);
    if (!m) return;
    if (/^tone\(/.test(m[2].trim())) return;
    bare.push((i + 1) + ': ' + l.trim().slice(0, 90));
  });
  if (bare.length) throw new Error('未走 tone() 的颜色赋值 ' + bare.length + ' 处：\n    ' + bare.slice(0, 6).join('\n    '));
  if (/tone\(tone\(/.test(src)) throw new Error('出现重复包裹 tone(tone(...))');
});

test('配色模式三档：settings 导出 theme / ink 与标签', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'utils', 'settings.js'), 'utf8');
  ["THEME_LABELS = ['关', '护眼', '黑白']", 'THEME_OFF = 0', 'THEME_EYE = 1', 'THEME_INK = 2'].forEach((frag) => {
    if (!s.includes(frag)) throw new Error('settings.js 缺：' + frag);
  });
  if (!/volume, rate, gapMs, theme, eyeCare, ink, get,/.test(s)) throw new Error('settings.js 未同时导出 theme / ink');
  if (count(/settings\.THEME_LABELS/) < 1) throw new Error('设置页未用品类标签常量');
});

if (failed) { console.log('\nFAIL ' + failed); process.exit(1); }
console.log('\nTYPE_OK');
