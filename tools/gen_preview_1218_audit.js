const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// 真实几何（tools/_geo.js 在 375×812 下 dump 出来的 navCards）
const cards = [
  { key: 'today', label: '今日学习（细条）', x: 16, y: 112, h: 44, tone: 'soft' },
  { key: 'drop', label: '找字母', x: 16, y: 190, h: 65, tone: 'pill' },
  { key: 'dot', label: '字母点点', x: 193, y: 190, h: 65, tone: 'pill' },
  { key: 'chips', label: '册次 chips（6 册）', x: 16, y: 288, h: 34, tone: 'chip' },
  { key: 'u', label: '单元卡 2 列 × 5 行（welcome…u6 + 全部单元 + 听音辨音）', x: 16, y: 331, h: 369, tone: 'grid' },
  { key: 'dict', label: '词典', x: 16, y: 738, h: 65, tone: 'pill' }
];

const S = 0.74; // 812 → 601px
const px = (v) => Math.round(v * S);

const blocks = cards.map((c) => {
  const w = c.key === 'dot' ? 167 : 343;
  return `<div class="blk ${c.tone}" style="top:${px(c.y)}px;height:${px(c.h)}px;left:${px(c.x)}px;width:${px(w)}px">
    <span>${c.label}</span></div>`;
}).join('\n');

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1240px; padding: 34px 40px 40px;
    background: #fbf6ef; color: #4a2c11;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif; font-weight: 400;
  }
  h1 { font-size: 26px; font-weight: 400; letter-spacing: .3px; }
  h1 b { font-weight: 400; color: #e05c00; }
  .sub { margin-top: 8px; font-size: 14px; line-height: 1.7; color: #8a6647; max-width: 1080px; }
  .row { display: flex; gap: 34px; margin-top: 24px; align-items: flex-start; }

  .phone { position: relative; width: ${px(375)}px; height: ${px(812)}px;
    background: #fff; border: 1px solid #e6d5c0; border-radius: 12px; overflow: hidden; flex: none; }
  .blk { position: absolute; border-radius: 6px; display: flex; align-items: center;
    padding: 0 7px; font-size: 10px; line-height: 1.15; }
  .blk.soft { background: #fff3e0; border: 1px solid #ffca97; color: #a35a13; }
  .blk.pill { background: #ffe7cf; border: 1px solid #ffb573; color: #8a4a0c; }
  .blk.chip { background: #fff; border: 1px dashed #d8bb9c; color: #9a7a5c; }
  .blk.grid { background: #fff6ec; border: 1px solid #f3c69a; color: #8a5a2b; align-items: flex-start; padding-top: 6px; }

  .safe { position: absolute; left: 0; right: 0; border-top: 1px dashed #d9342b; }
  .safe span, .screen span, .titleline span { position: absolute; right: 4px; font-size: 9px; }
  .safe span { top: -12px; color: #d9342b; }
  .screen { position: absolute; left: 0; right: 0; bottom: 0; border-top: 1px solid #b9a48c; }
  .screen span { bottom: 1px; color: #8a7358; }
  .titleline { position: absolute; left: 0; right: 0; top: ${px(46)}px; border-top: 1px dotted #9ec6a0; }
  .titleline span { top: -10px; left: 5px; right: auto; color: #4a8a4e; }
  .over { position: absolute; left: 4px; top: ${px(778)}px; width: ${px(367)}px;
    height: ${px(25)}px; background: rgba(217,52,43,.14); border-radius: 3px; }

  .notes { flex: 1; }
  .card { background: #fff; border: 1px solid #ecdcc9; border-radius: 12px; padding: 15px 18px; margin-bottom: 14px; }
  .card h3 { font-size: 15px; font-weight: 400; color: #b35300; margin-bottom: 8px; }
  .card p, .card li { font-size: 13px; line-height: 1.75; color: #5a3a1c; }
  .card li { margin-left: 17px; }
  .k { color: #d9342b; }
  .ok { color: #3f7d3f; }
  table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #f0e4d6; }
  th { color: #a3826a; font-weight: 400; }
  td.num { color: #d9342b; }
  .foot { margin-top: 10px; font-size: 12px; color: #9b7a5c; }
  .legend { display: flex; gap: 14px; margin-top: 10px; font-size: 11px; color: #8a6647; }
  .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
</style></head><body>
<h1>12/18 新增功能体检：<b>3 个新模块</b>，首页被挤到压安全线</h1>
<div class="sub">左图是 375×812 下首页 9 张卡的真实纵坐标（tools/_geo.js 实测，非拍照估）。红虚线上方是 iPhone 底部安全区边界（778），屏幕底 812。
新增的「听音辨音」单元卡把单元区从 4 行撑到 5 行，词典卡下沿落到 803，<span class="k">越过安全线 25px</span>，页面只剩 9px 呼吸空间。</div>

<div class="row">
  <div>
    <div class="phone">
      <div class="titleline"><span>标题 90 / 副标 122</span></div>
      ${blocks}
      <div class="over"></div>
      <div class="safe" style="top:${px(778)}px"><span>安全区 778</span></div>
      <div class="screen"><span>812</span></div>
    </div>
    <div class="legend">
      <span><i style="background:#fff3e0;border:1px solid #ffca97"></i>今日学习</span>
      <span><i style="background:#ffe7cf;border:1px solid #ffb573"></i>按钮</span>
      <span><i style="background:#fff6ec;border:1px solid #f3c69a"></i>单元网格</span>
    </div>
  </div>

  <div class="notes">
    <div class="card">
      <h3>这轮新增了什么（3 个模块，都进了首页/设置）</h3>
      <li><b style="font-weight:400;color:#b35300">家长设置</b>：首页左上齿轮 → 音量 3 档 / 语速 3 档 / 拼读节奏 3 档 / 护眼配色 / 恢复默认；参数集中在 utils/settings.js，音频播放真的读它（volume / playbackRate / gapMs），护眼配色换背景渐变 —— 这一块接入是完整的。</li>
      <li><b style="font-weight:400;color:#b35300">听音辨音（最小对立对）</b>：单元网格末位一张「Ear / 听音辨音」卡，10 题一组，两词只差一个音素（wall / well），答后标绿红并提示差异音素；数据 data/minimal_pairs.js 34KB，六册离线生成。</li>
      <li><b style="font-weight:400;color:#b35300">学习记录扩展</b>：错词带间隔复习排期（1/2/4/7 天），今日页改成 3×3 九格，新增学习时长 / 玩法分布 / 字母玩法局数 / 本周时长。</li>
    </div>

    <div class="card">
      <h3>首页几何：新增一行，顶到底</h3>
      <table>
        <tr><th>块</th><th>y</th><th>高</th><th>累计到</th></tr>
        <tr><td>今日学习条</td><td>112</td><td>44</td><td>156</td></tr>
        <tr><td>找字母（2 卡一行）</td><td>190</td><td>65</td><td>255</td></tr>
        <tr><td>册次 chips</td><td>288</td><td>34</td><td>322</td></tr>
        <tr><td>单元网格 2×5</td><td>331</td><td>369</td><td>700</td></tr>
        <tr><td>词典</td><td>738</td><td>65</td><td class="num">803 ✗ 越线</td></tr>
      </table>
      <p style="margin-top:8px">单元卡原来 4 行（8 张），加「全部单元 + 听音辨音」变 9 张 → 5 行，多出 76px 正好把底部留白吃光。小屏（667）与 iPhone SE 上要滚更多。</p>
    </div>

    <div class="card">
      <h3>两个新页面各自装了一套样式</h3>
      <table>
        <tr><th>项</th><th>12/17 统一体系</th><th>设置页 / 辨音页实况</th></tr>
        <tr><td>页面标题</td><td>TYPE_T1 = 32，落在 TITLE_Y</td><td class="num">bold 20px，落在 TITLE_Y − 6</td></tr>
        <tr><td>副标</td><td>TYPE_T2 = 15，落在 SUB_Y</td><td class="num">12px，落在 TITLE_Y + 18</td></tr>
        <tr><td>卡片圆角</td><td>18（大卡）/ 14（小卡）</td><td class="num">16 / 20，选项 12</td></tr>
        <tr><td>卡片描边</td><td>2.5 / 2</td><td class="num">1.5</td></tr>
        <tr><td>卡内标题</td><td>28 / 22，常规字重</td><td class="num">bold 19，选项选中又加粗</td></tr>
      </table>
      <p style="margin-top:8px">tools/check_type.js 仍然 TYPE_OK —— 断言没覆盖这两个新页，所以没拦住。辨音页另有一处布局空档：候选卡底 428、下一题按钮底 540，下半屏 238px 全空。</p>
    </div>

    <div class="card">
      <h3>一个数据口径问题</h3>
      <p>辨音答对走的是 <code>progress.recordCorrect(..., 'minpair')</code>，和拼写、听写共用一条记录：答对就写进「累计认识词」、算「今日新学词」，并且会把该词在错词本里的复习间隔往后推一级。孩子只是听音选对了 wall / well，没拼过，统计上却当成"认识了"。</p>
    </div>
  </div>
</div>
<div class="foot">全部自检通过（TYPE_OK / SETTINGS_OK / SETTINGS_UI_OK / MINPAIR_UI_OK / LEARNING_EXT_OK / PROGRESS_RICH_OK / NAV_OK），BUILD_OK：主包 1.46 MiB（+0.09），分包 16.02，总 17.48 / 30 MiB。</div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-1218-audit.html'), html, 'utf8');
console.log('ok → docs/preview-1218-audit.html');
