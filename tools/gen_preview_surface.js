const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const S = 0.52;

// 一台 375×812 的首页示意图；card = 卡片底色
function phone(bg1, bg2, card, label, note, tint) {
  const unit = (tag, name) => `<div class="unit"><span class="t">${tag}</span><span class="b">${name}</span>
    <i class="bar"></i></div>`;
  return `<div class="col">
    <div class="ph" style="background:linear-gradient(180deg,${bg1},${bg2})">
      <div class="inner" style="transform:scale(${S})">
        <div class="h1">字母拼拼</div>
        <div class="sub">Join In 英语 · 三~六年级</div>
        <div class="today" style="background:${card}">
          <span class="tt">今日学习</span><span class="ts">12 词（新学 4）· 连续 3 天</span>
        </div>
        <div class="find">
          <div class="pill" style="background:${card}">找字母</div>
          <div class="pill" style="background:${card}">字母点点</div>
        </div>
        <div class="chips"><i class="on">三上</i><i style="background:${card}">三下</i><i style="background:${card}">四上</i></div>
        <div class="grid">
          ${unit('Unit 1', 'Greetings')}${unit('Unit 2', 'School things')}
          ${unit('Unit 3', 'Colours')}${unit('All', '全部单元')}
        </div>
        <div class="dict" style="background:${card}">词典</div>
      </div>
    </div>
    <div class="lab">${label}</div>
    <div class="note ${tint}">${note}</div>
  </div>`;
}

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width: 1080px; padding: 30px 34px 32px; background:#faf7f4; color:#4a2c11;
    font-family:"Microsoft YaHei","PingFang SC",sans-serif; font-weight:400; }
  h1 { font-size:23px; font-weight:400; }
  h1 b { font-weight:400; color:#e05c00; }
  .lead { font-size:13px; color:#8a6647; margin-top:8px; line-height:1.7; max-width:1020px; }
  .row { display:flex; gap:26px; margin-top:20px; }
  .col { width:${Math.round(375 * S) + 2}px; }
  .ph { width:${Math.round(375 * S)}px; height:${Math.round(812 * S)}px; border-radius:10px; overflow:hidden;
    border:1px solid rgba(0,0,0,.08); }
  .inner { width:375px; height:812px; transform-origin:0 0; position:relative; }
  .h1 { position:absolute; left:0; right:0; top:56px; text-align:center; font-size:36px; color:#5a2d00; }
  .sub { position:absolute; left:0; right:0; top:106px; text-align:center; font-size:15px; color:#8a5a2b; }
  .today { position:absolute; left:16px; top:112px; width:343px; height:44px; border-radius:14px;
    border:2px solid rgba(255,255,255,.75); }
  .today .tt { position:absolute; left:16px; top:11px; font-size:22px; color:#b35300; }
  .today .ts { position:absolute; right:14px; top:15px; font-size:13px; color:#a98261; }
  .find { position:absolute; left:16px; top:190px; width:343px; display:flex; gap:10px; }
  .pill { width:167px; height:65px; border-radius:14px; border:2.5px solid rgba(255,255,255,.6);
    display:flex; align-items:center; padding-left:14px; font-size:22px; color:#8a4a0c; }
  .chips { position:absolute; left:16px; top:290px; display:flex; gap:6px; }
  .chips i { width:52px; height:32px; border-radius:12px; display:flex; align-items:center;
    justify-content:center; font-size:13px; color:#a06a33; border:1.5px solid rgba(255,122,24,.38); font-style:normal; }
  .chips i.on { background:#ff7a18; color:#fff; border-color:#ff7a18; }
  .grid { position:absolute; left:16px; top:331px; width:343px; display:flex; flex-wrap:wrap; gap:11px 9px; }
  .unit { position:relative; width:167px; height:65px; border-radius:14px; background:#ff7a18;
    border:2.5px solid rgba(255,255,255,.6); }
  .unit .t { position:absolute; left:12px; top:12px; font-size:12px; color:rgba(255,255,255,.78); }
  .unit .b { position:absolute; left:12px; top:28px; font-size:19px; color:#fff; }
  .unit .bar { position:absolute; left:12px; bottom:4px; width:143px; height:3px; border-radius:1.5px;
    background:rgba(255,255,255,.30); }
  .dict { position:absolute; left:16px; bottom:36px; width:343px; height:65px; border-radius:14px;
    border:2.5px solid rgba(255,255,255,.6); display:flex; align-items:center; padding-left:14px;
    font-size:22px; color:#8a4a0c; }
  .lab { margin-top:9px; font-size:13px; color:#5a3a1c; }
  .note { font-size:11.5px; line-height:1.6; margin-top:3px; padding:5px 7px; border-radius:6px; }
  .note.bad { background:rgba(217,52,43,.09); color:#c0392b; border:1px solid rgba(217,52,43,.28); }
  .note.ok { background:rgba(63,125,63,.09); color:#3f7d3f; border:1px solid rgba(63,125,63,.28); }
  .note.plain { background:#fff; color:#8a6647; border:1px solid #ecdcc9; }

  table { border-collapse:collapse; width:100%; margin-top:22px; font-size:12.5px; }
  th,td { text-align:left; padding:7px 9px; border-bottom:1px solid #f0e4d6; }
  th { color:#a3826a; font-weight:400; }
  td.n { color:#b35300; }
  td.b { color:#c0392b; }
  td.a { color:#3f7d3f; }
  .two { display:flex; gap:26px; margin-top:18px; }
  .box { flex:1; background:#fff; border:1px solid #ecdcc9; border-radius:10px; padding:13px 16px; }
  .box h3 { font-size:13.5px; color:#b35300; font-weight:400; margin-bottom:7px; }
  .box p, .box li { font-size:12.5px; line-height:1.75; color:#5a3a1c; }
  .box li { margin-left:16px; }
  .tag { display:inline-block; font-size:11px; padding:1px 5px; border-radius:4px; margin-left:4px;
    background:rgba(217,52,43,.1); color:#c0392b; }
</style></head><body>
<h1>白底板体检：<b>底色本身没问题，护眼模式漏了它</b></h1>
<div class="lead">页面 60~80% 的面积是白卡片，护眼开关目前只换了背景渐变，卡片仍是纯白 —— 绿底白卡反而把对比拉硬了。下图三栏为 375×812 首页示意，第三栏是"卡片跟随护眼"的效果。</div>

<div class="row">
  ${phone('#fff3e0', '#ffe0b2', 'rgba(255,255,255,0.94)', '正常模式（现状）', '背景 244.4 · 卡面 254.4 · 差 <b style="font-weight:400">9.9</b>，层次柔和', 'plain')}
  ${phone('#e2eed9', '#c7ddbb', 'rgba(255,255,255,0.94)', '护眼开（现状）', '背景 232.0 · 卡面 <b style="font-weight:400">253.6</b> · 差 <b style="font-weight:400">21.6</b>：卡片跳出来，纯白刺眼', 'bad')}
  ${phone('#e2eed9', '#c7ddbb', 'rgba(237,244,230,0.94)', '护眼开（卡片跟随）', '背景 232.0 · 卡面 239.9 · 差 <b style="font-weight:400">7.9</b>：与正常模式同一档', 'ok')}
</div>

<table>
  <tr><th>模式</th><th>背景顶亮度</th><th>卡片亮度</th><th>亮度差</th><th>结论</th></tr>
  <tr><td class="n">正常（白 0.94）</td><td>244.4</td><td>254.4</td><td>9.9</td><td>正常，卡片只比背景亮一点点</td></tr>
  <tr><td class="n">护眼现状（白 0.94）</td><td>232.0</td><td>253.6</td><td class="b">21.6</td><td>差是正常的两倍，白卡成了页面里最亮的东西</td></tr>
  <tr><td class="n">护眼 + 表面色（237,244,230）</td><td>232.0</td><td>239.9</td><td class="a">7.9</td><td>接近正常模式（9.9），绿调统一</td></tr>
</table>

<div class="two">
  <div class="box">
    <h3>问题一：白色有 17 档透明度 <span class="tag">和字号那轮同一个病</span></h3>
    <p>game.js 里 <code>rgba(255,255,255,…)</code> 共 51 处，透明度散成 0.22 / 0.30 / 0.50 / 0.55 / 0.60 / 0.72 / 0.78 / 0.82 / 0.85 / 0.86 / 0.88 / 0.90 / 0.92 / 0.94 / 0.95 / 0.96 / 0.97 —— 视觉上"白"有七八个深浅，切页面时卡片底色会微跳。</p>
    <p>集中的地方：单元卡 6、今日学习 5、菜单/选择/小卡各 3、其余每页 1~2。</p>
  </div>
  <div class="box">
    <h3>问题二：护眼只护了背景（占 20~40%）</h3>
    <p>护眼开关做的事只有 <code>applyEyeCare()</code> 换 <code>bgGrad</code> 两端色（#e2eed9 → #c7ddbb）。所有卡片、行、浮层仍是纯白，于是护眼态下最亮的区域从背景变成了内容区。</p>
    <p>同理白描边（<code>rgba(255,255,255,.6)</code>）在绿底上会显得发亮，卡片边缘像描了一圈高光。</p>
  </div>
</div>

<div class="box" style="margin-top:14px">
  <h3>建议：加一层"表面色"（surface），顺手把 17 档收成 3 档</h3>
  <p>① 新增 <code>surface(a)</code>：正常模式 = <code>rgba(255,255,255,a)</code>（视觉零变化）；护眼模式 = <code>rgba(237,244,230,a)</code>（暖绿白）。51 处白底全部走它。</p>
  <p>② 底板只留三档：<b style="font-weight:400">0.95 内容卡</b>（词典行、错词行、设置块）/ <b style="font-weight:400">0.82 轻条</b>（今日学习条、置灰态）/ <b style="font-weight:400">0.98 浮层</b>（下载模态、确认框）。0.22 / 0.30 / 0.50 这些属于遮罩与描边，不算底板，单独归"线/罩"。</p>
  <p>③ 白描边同理走 <code>surface(0.6)</code>，护眼时自动降一档，不再发亮。</p>
  <p>④ 加静态断言：game.js 里不得直接写 <code>rgba(255,255,255</code>（除 surface 定义与遮罩），防止以后又散回去。</p>
</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-surface.html'), html, 'utf8');
console.log('ok');
