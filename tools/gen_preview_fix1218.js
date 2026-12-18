const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const S = 0.72;

function card(y, h, title, hint, opts, cur, r, bd, titleFs, hintFs, optFs, optBold) {
  const o = opts.map((lb, i) => {
    const w = (343 - 28 - 8 * (opts.length - 1)) / opts.length;
    const on = i === cur;
    return `<div class="opt" style="left:${14 + i * (w + 8)}px;width:${w}px;top:${h - 52}px;
      background:${on ? '#ff7a18' : 'rgba(255,243,230,.96)'};
      color:${on ? '#fff' : '#8a5a2b'};font-size:${optFs}px;font-weight:${on && optBold ? 700 : 400};
      ${on ? '' : 'border:1.5px solid rgba(255,122,24,.35)'}">${lb}</div>`;
  }).join('');
  return `<div class="setcard" style="top:${y}px;height:${h}px;border-radius:${r}px;border-width:${bd}px">
    <div class="t" style="font-size:${titleFs}px;font-weight:${titleFs === 22 ? 400 : 700}">${title}</div>
    <div class="h" style="font-size:${hintFs}px">${hint}</div>${o}</div>`;
}

function settings(v) {
  const before = v === 'before';
  return `<div class="page">
    <div class="back"></div>
    <div class="h1" style="font-size:${before ? 20 : 32}px;${before ? 'font-weight:700;' : ''}top:${before ? 84 : 90}px">家长设置</div>
    <div class="sub" style="font-size:${before ? 13 : 15}px;top:${before ? 120 : 122}px">点选项直接生效</div>
    ${card(142, 120, '音量', '读字母与单词的声音大小', ['静音', '轻', '标准'], 2, before ? 16 : 14, before ? 1.5 : 2, before ? 19 : 22, before ? 12.5 : 13, before ? 16 : 15, before)}
    ${card(276, 120, '语速', '发音快慢', ['慢', '标准', '快'], 1, before ? 16 : 14, before ? 1.5 : 2, before ? 19 : 22, before ? 12.5 : 13, before ? 16 : 15, before)}
    ${card(410, 120, '拼读节奏', '逐字母拼读时字母间的停顿', ['舒缓', '标准', '紧凑'], 1, before ? 16 : 14, before ? 1.5 : 2, before ? 19 : 22, before ? 12.5 : 13, before ? 16 : 15, before)}
    ${card(544, 120, '护眼配色', '柔和的豆沙绿背景', ['关', '开'], 0, before ? 16 : 14, before ? 1.5 : 2, before ? 19 : 22, before ? 12.5 : 13, before ? 16 : 15, before)}
    <div class="reset" style="top:678px;border-radius:${before ? 20 : 18}px;font-size:${before ? 18 : 22}px">恢复默认</div>
    ${before ? '<div class="mark bad" style="top:58px;left:70px">标题 bold 20 / 副标 13</div><div class="mark bad" style="top:250px;right:6px">圆角 16 · 描边 1.5<br>卡内 bold 19</div><div class="mark bad" style="top:700px;left:96px">r20 · 18px</div>' : '<div class="mark ok" style="top:58px;left:70px">标题 32 @TITLE_Y / 副标 15 @SUB_Y</div><div class="mark ok" style="top:250px;right:6px">圆角 14 · 描边 2<br>卡内 22 常规</div><div class="mark ok" style="top:700px;left:96px">r18 · 22px</div>'}
  </div>`;
}

function minpair(v) {
  const before = v === 'before';
  const T = {
    h1: before ? 84 : 90, h1fs: before ? 20 : 32, h1b: before ? 700 : 400,
    sub: before ? 108 : 122, subfs: before ? 12 : 15,
    dot: before ? 138 : 152, dotfs: before ? 12 : 13,
    spk: before ? 196 : 280,
    cap: before ? 306 : 390, capfs: before ? 12 : 13,
    tile: before ? 332 : 416, tileH: before ? 96 : 116, wordFs: before ? 24 : 26,
    btn: before ? 496 : 600, btnFs: before ? 16 : 22, btnR: before ? 22 : 18
  };
  return `<div class="page">
    <div class="back"></div>
    <div class="h1" style="font-size:${T.h1fs}px;font-weight:${T.h1b};top:${T.h1}px">听音辨音</div>
    <div class="sub" style="font-size:${T.subfs}px;top:${T.sub}px">三年级上册 · 选出你听到的单词</div>
    <div class="dots" style="top:${T.dot}px">${[...Array(10)].map((_, i) => `<i style="background:${i === 0 ? '#ff7a18' : 'rgba(160,90,51,.25)'}"></i>`).join('')}</div>
    <div class="cnt" style="top:${T.dot + 16}px;font-size:${T.dotfs}px">第 1 / 10 题</div>
    <div class="spk" style="top:${T.spk}px;left:${375 / 2 - 46}px"></div>
    <div class="cap" style="top:${T.cap}px;font-size:${T.capfs}px">点喇叭再听一遍</div>
    <div class="tile" style="top:${T.tile}px;left:${375 / 2 - 167}px;width:161px;height:${T.tileH}px;border-radius:14px">
      <div class="w" style="font-size:${T.wordFs}px;font-weight:${before ? 700 : 400};top:${T.tileH * 0.24}px">wall</div>
      <div class="c" style="top:${T.tileH * 0.6}px">墙</div></div>
    <div class="tile" style="top:${T.tile}px;left:${375 / 2 + 6}px;width:161px;height:${T.tileH}px;border-radius:14px">
      <div class="w" style="font-size:${T.wordFs}px;font-weight:${before ? 700 : 400};top:${T.tileH * 0.24}px">well</div>
      <div class="c" style="top:${T.tileH * 0.6}px">井</div></div>
    <div class="next" style="top:${T.btn}px;border-radius:${T.btnR}px;font-size:${T.btnFs}px;font-weight:${before ? 700 : 400}">下一题</div>
    ${before ? '<div class="mark bad" style="top:60px;left:86px">标题 bold 20 @ −6</div><div class="mark bad" style="top:600px;left:64px">下半屏 238px 全空</div>' : '<div class="mark ok" style="top:60px;left:86px">标题 32 @TITLE_Y</div><div class="mark ok" style="top:640px;left:64px">整块垂直居中，词 26 常规</div>'}
  </div>`;
}

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1300px; padding: 30px 34px 34px; background: #fbf6ef; color: #4a2c11;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif; font-weight: 400; }
  h1 { font-size: 25px; font-weight: 400; }
  h1 b { font-weight: 400; color: #e05c00; }
  .lead { font-size: 13.5px; color: #8a6647; margin-top: 8px; line-height: 1.7; }
  .grid { display: flex; gap: 26px; margin-top: 20px; }
  .col { flex: 1; }
  .colhead { font-size: 13px; margin-bottom: 8px; }
  .colhead.bad { color: #c0392b; }
  .colhead.ok { color: #3f7d3f; }
  .pair { display: flex; gap: 12px; }

  .phone { width: ${Math.round(375 * S)}px; height: ${Math.round(812 * S)}px; position: relative;
    background: #fff; border: 1px solid #e6d5c0; border-radius: 14px; overflow: hidden; }
  .innerwrap { width: 375px; height: 812px; transform: scale(${S}); transform-origin: 0 0; position: relative; }
  .page { position: absolute; inset: 0; background: linear-gradient(180deg, #fff6ec, #f7e6d2); }

  .back { position: absolute; left: 14px; top: 58px; width: 52px; height: 40px; border-radius: 12px;
    border: 1.5px solid rgba(255,122,24,.5); background: rgba(255,255,255,.8); }
  .back::after { content: '‹'; position: absolute; left: 16px; top: 2px; font-size: 26px; color: #c96a12; }
  .h1 { position: absolute; left: 0; right: 0; text-align: center; }
  .sub { position: absolute; left: 0; right: 0; text-align: center; color: #a98261; }

  .setcard { position: absolute; left: 16px; width: 343px; background: rgba(255,255,255,.94);
    border: 1px solid rgba(255,122,24,.28); }
  .setcard .t { position: absolute; left: 16px; top: 14px; color: #5a2d00; line-height: 1.1; }
  .setcard .h { position: absolute; left: 16px; top: 42px; color: #b99274; line-height: 1.1; }
  .opt { position: absolute; height: 40px; border-radius: 12px; display: flex; align-items: center;
    justify-content: center; }
  .reset { position: absolute; left: 16px; width: 343px; height: 46px; background: rgba(255,255,255,.9);
    border: 2px solid rgba(120,80,40,.35); color: #8a5a2b; display: flex; align-items: center; justify-content: center; }

  .dots { position: absolute; left: 0; right: 0; display: flex; justify-content: center; gap: 4px; }
  .dots i { width: 11px; height: 11px; border-radius: 50%; }
  .cnt { position: absolute; left: 0; right: 0; text-align: center; color: #a06a33; }
  .spk { position: absolute; width: 92px; height: 92px; border-radius: 50%; background: #ff7a18;
    box-shadow: inset 0 0 0 6px rgba(255,255,255,.25); }
  .spk::after { content: '🔊'; position: absolute; left: 27px; top: 26px; font-size: 40px; color: #fff; }
  .cap { position: absolute; left: 0; right: 0; text-align: center; color: #a06a33; }
  .tile { position: absolute; background: rgba(255,255,255,.94); border: 2px solid rgba(255,122,24,.5); }
  .tile .w { position: absolute; left: 0; right: 0; text-align: center; color: #5a2d00; }
  .tile .c { position: absolute; left: 0; right: 0; text-align: center; color: #a06a33; font-size: 13px; }
  .next { position: absolute; left: 107px; width: 160px; height: 44px; background: #ff7a18; color: #fff;
    display: flex; align-items: center; justify-content: center; }

  .mark { position: absolute; font-size: 10px; line-height: 1.4; padding: 2px 5px; border-radius: 4px; max-width: 200px; }
  .mark.bad { background: rgba(217,52,43,.12); color: #c0392b; border: 1px solid rgba(217,52,43,.35); }
  .mark.ok { background: rgba(63,125,63,.12); color: #3f7d3f; border: 1px solid rgba(63,125,63,.35); }
  table { border-collapse: collapse; width: 100%; margin-top: 22px; font-size: 12.5px; }
  th, td { border-bottom: 1px solid #f0e4d6; padding: 7px 9px; text-align: left; }
  th { color: #a3826a; font-weight: 400; }
  td.b { color: #c0392b; }
  td.a { color: #3f7d3f; }
  .foot { margin-top: 12px; font-size: 12px; color: #9b7a5c; }
</style></head><body>
<h1>两个新页面并入统一体系：<b>字号 / 圆角 / 描边 / 字重</b>对齐</h1>
<div class="lead">左为 12/18 新增时的原样，右为改后。375×812 真实参数，未缩放字号（图示按 0.72 缩放整体）。</div>

<div class="grid">
  <div class="col">
    <div class="colhead">家长设置 · 改前 → 改后</div>
    <div class="pair">
      <div class="phone"><div class="innerwrap">${settings('before')}</div></div>
      <div class="phone"><div class="innerwrap">${settings('after')}</div></div>
    </div>
  </div>
  <div class="col">
    <div class="colhead">听音辨音 · 改前 → 改后</div>
    <div class="pair">
      <div class="phone"><div class="innerwrap">${minpair('before')}</div></div>
      <div class="phone"><div class="innerwrap">${minpair('after')}</div></div>
    </div>
  </div>
</div>

<table>
  <tr><th>项</th><th>改前</th><th>改后</th><th>依据</th></tr>
  <tr><td>页面标题</td><td class="b">设置页 TYPE_T1（已合规）/ 辨音页 bold 20 @ TITLE_Y−6</td><td class="a">两页统一 32 @ TITLE_Y</td><td>TYPE_T1 / TITLE_Y</td></tr>
  <tr><td>副标</td><td class="b">13 与 12，纵坐标 TITLE_Y+30 / +18</td><td class="a">15 @ SUB_Y</td><td>TYPE_T2 / SUB_Y</td></tr>
  <tr><td>卡片圆角 / 描边</td><td class="b">16 / 1.5</td><td class="a">14 / 2</td><td>CARD_R_SM / CARD_BD_SM</td></tr>
  <tr><td>卡内标题</td><td class="b">bold 19，选项选中再加粗</td><td class="a">22 常规，选项 15 常规</td><td>CARD_TITLE_SM / TYPE_T2</td></tr>
  <tr><td>恢复默认按钮</td><td class="b">圆角 20、18px</td><td class="a">18 / 22</td><td>CARD_R_LG / CARD_TITLE_SM</td></tr>
  <tr><td>辨音页布局</td><td class="b">内容全挤在上半屏，540 以下空 238px</td><td class="a">整块垂直居中（喇叭 280、候选 416、按钮 600）</td><td>反馈区高度预留在块内，答完前后不跳</td></tr>
  <tr><td>辨音统计</td><td class="b">recordCorrect/Wrong：写累计认识词、算今日新学、推进错词复习排期</td><td class="a">recordMinPair：只记今日练习/正确与玩法分布，答错进独立辨音错词表</td><td>不污染拼写口径</td></tr>
</table>
<div class="foot">自检：TYPE_OK（新增"新页面必须用 T1/TITLE_Y/SUB_Y、禁加粗、禁非体系圆角"断言）、MINPAIR_UI_OK（新增口径断言）、SETTINGS_UI_OK，全量 CHECKS_DONE，BUILD_OK 主包 1.46 MiB。</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-fix1218.html'), html, 'utf8');
console.log('ok → docs/preview-fix1218.html');
