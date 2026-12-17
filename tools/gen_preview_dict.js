// tools/gen_preview_dict.js
// 「查词典」模块预览：首页底部词典入口 + 词典页（全部章节 / 按首字母 A-Z / 英文单元标题）
// → docs/preview-dict.html
// 用法：node tools/gen_preview_dict.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { GRADES, BOOKS } = require('../data/book_index');

const pill = (t, s) => `<div class="pill"><b>${t}</b><i>${s}</i></div>`;
const ucard = (tag, nm) => nm
  ? `<div class="pill u"><div class="tag">${tag}</div><div class="nm">${nm}</div></div>`
  : `<div class="pill u solo"><div class="solo1">${tag}</div></div>`;

// ---- 真机数据：六册全部词条，按英文首字母排 ----
function shortGrade(t) {
  const m = /^([三四五六])年级\s*([上下])册$/.exec(String(t || ''));
  return m ? m[1] + m[2] : String(t || '').slice(0, 3);
}
function splitUnitTitle(name) {
  const s = String(name || '');
  const i = s.indexOf(' · ');
  if (i > 0) return { main: s.slice(0, i), sub: s.slice(i + 3) };
  const m = s.match(/^(Welcome\s*unit)[（(]\s*(.+?)\s*[）)]$/i);
  if (m) return { main: 'Welcome', sub: m[2] };
  return { main: s, sub: '' };
}
function unitEn(ch) {
  const p = splitUnitTitle(ch.name);
  if (ch.en) {
    const en = String(ch.en);
    return en.toLowerCase() === String(p.main).toLowerCase() ? en : p.main + ' · ' + en;
  }
  if (p.sub && !/[\u4e00-\u9fa5]/.test(p.sub)) return p.main + ' · ' + p.sub;
  return p.main || String(ch.name || '');
}
const ALL = [];
GRADES.forEach((g) => {
  ((BOOKS[g.id] || {}).chapters || []).forEach((ch) => {
    (ch.words || []).forEach((w) => {
      const en = String(w.en || '').trim();
      if (en) ALL.push({ en, cn: String(w.cn || '').trim(), grade: shortGrade(g.title), unitEn: unitEn(ch) });
    });
  });
});
ALL.sort((a, b) => (a.en.toLowerCase() < b.en.toLowerCase() ? -1 : a.en.toLowerCase() > b.en.toLowerCase() ? 1 : 0));

// 首页：拼单词组 + 贴底的查词典组
const navPhone = `<div class="phone tall">
  <div class="h">字母拼拼</div>
  <div class="st">找字母 · 选单元拼单词</div>
  <div class="lab"><span>找字母</span><i>最高 0 / 0</i></div>
  <div class="grid tight">${pill('字母掉落', '抢点')}${pill('字母点点', '清屏')}</div>
  <div class="lab"><span>拼单词</span><i>三上</i></div>
  <div class="chips"><b class="on">三上</b><b>三下</b><b>四上</b><b>四下</b><b>五上</b><b>六上</b></div>
  <div class="grid units">
    ${ucard('Welcome', '')}${ucard('Unit 1', 'Greetings')}
    ${ucard('Unit 2', 'Colours')}${ucard('Unit 3', 'Numbers and animals')}
    ${ucard('Unit 4', 'School things')}${ucard('Unit 5', 'In the classroom')}
    ${ucard('Unit 6', 'Family')}${ucard('All', '全部单元')}
  </div>
  <div class="lab"><span>查词典</span><i>共 957 词</i></div>
  ${pill('词典', '中英都能搜')}
</div>`;

const SPK = '<svg class="spk" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#c05a10" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5H4z" fill="#ffd9b3"/><path d="M16 8.5a5 5 0 010 7"/></svg>';

const row = (it) => {
  const long = it.unitEn.length > 17;
  return `<div class="row"><div class="l"><b>${it.en}</b><i>${it.cn || '—'}</i>`
    + `<em class="${long ? 'long' : ''}">${it.unitEn}</em></div>`
    + `<div class="r"><span>${it.grade}</span>${SPK}</div></div>`;
};

const lexChips = (on) => {
  const ids = [['', '全部章节']].concat(GRADES.map((g) => [g.id, shortGrade(g.title)]));
  return `<div class="lexchips">${ids.map(([id, t]) => `<b${id === on ? ' class="on"' : ''}>${t}</b>`).join('')}</div>`;
};

const dictPhone = (query, count, rows, chipOn) => `<div class="phone">
  <div class="nav"><span class="back">‹</span><span class="h2">词典</span></div>
  <div class="search ${query ? 'on' : ''}">
    <span class="mag"></span>
    ${query ? `<span class="q">${query}</span><span class="x">✕</span>`
            : `<span class="ph">输入中文或英文查找</span>`}
  </div>
  ${lexChips(chipOn)}
  <div class="cnt">${count}</div>
  <div class="list">${rows}</div>
</div>`;

const listAll = ALL.slice(0, 6).map(row).join('');
const hits = ALL.filter((it) => it.en.toLowerCase().indexOf('colour') >= 0).slice(0, 4);
const listHit = hits.map(row).join('');
const g3Rows = ALL.filter((it) => it.grade === '三上').slice(0, 5).map(row).join('');
const g3Count = ALL.filter((it) => it.grade === '三上').length;

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>查词典</title>
<style>
  body{margin:0;padding:20px;background:#f3f1ea;color:#1f2937;
       font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
  h1{font-size:17px;margin:0 0 6px;color:#374151;font-weight:600}
  h2{font-size:12px;margin:0 0 14px;color:#9ca3af;font-weight:400}
  .wrap{display:flex;gap:18px;align-items:flex-start}
  .col{width:352px}
  .cap{font-size:11.5px;color:#6b7280;margin:0 0 6px 2px;line-height:1.5}
  .phone{background:linear-gradient(#fff7ee,#ffe9d2);border-radius:22px;padding:12px;
         box-shadow:0 2px 10px rgba(0,0,0,.08);display:flex;flex-direction:column;
         min-height:600px;box-sizing:border-box}
  .phone.tall{height:762px}
  .h{text-align:center;font:400 28px/1.1 sans-serif;color:#5a2d00}
  .st{text-align:center;font:400 13px/1.4 sans-serif;color:#8a5a2b;margin:6px 0 10px}
  .lab{display:flex;justify-content:space-between;align-items:center;height:24px;padding:0 4px}
  .lab span{font:400 11.5px/1 sans-serif;color:#a06a33}
  .lab i{font:400 10.5px/1 sans-serif;color:#b99274;font-style:normal}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .grid.tight .pill{height:79px}
  .grid.units{gap:15px;margin-top:6px}
  .chips{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;margin:0 0 8px}
  .chips b{display:block;text-align:center;font:400 10.5px/26px sans-serif;border-radius:9px;
           background:rgba(255,255,255,.78);color:#a06a33;border:1.5px solid rgba(255,122,24,.38)}
  .chips b.on{background:#ff7a18;color:#fff;border-color:#ff7a18;font-weight:400}
  .pill{background:#ff7a18;border-radius:14px;border:2.5px solid rgba(255,255,255,.6);
        height:79px;color:#fff;display:flex;align-items:center;justify-content:space-between;
        padding:0 12px;gap:6px;overflow:hidden}
  .pill.u{flex-direction:column;justify-content:center;align-items:flex-start;gap:3px;line-height:1}
  .pill.u .tag{font:400 13px/1 sans-serif;color:rgba(255,255,255,.78)}
  .pill.u .nm{font:400 22px/1.05 sans-serif}
  .pill.u.solo{justify-content:center}
  .pill.u .solo1{font:400 22px/1.05 sans-serif}
  .pill b{font:400 22px/1 sans-serif;white-space:nowrap}
  .pill b.sm{font-size:17px}
  .pill i{font:400 12.5px/1 sans-serif;color:rgba(255,255,255,.88);font-style:normal;white-space:nowrap}
  .nav{display:flex;align-items:center;height:34px;margin:2px 0 6px;position:relative}
  .back{width:34px;height:30px;border-radius:15px;background:rgba(255,255,255,.75);
        border:2px solid rgba(255,122,24,.5);color:#c05a10;font:400 18px/26px sans-serif;text-align:center}
  .h2{position:absolute;left:0;right:0;text-align:center;font:400 22px/1 sans-serif;color:#5a2d00}
  .search{height:46px;border-radius:14px;background:#fff;border:2px solid rgba(255,122,24,.28);
          display:flex;align-items:center;padding:0 12px;gap:8px;position:relative}
  .search.on{border-color:rgba(255,122,24,.9)}
  .mag{width:13px;height:13px;border:2px solid #b99274;border-radius:50%;position:relative;flex:0 0 auto}
  .mag:after{content:"";position:absolute;right:-5px;bottom:-5px;width:7px;height:2px;
             background:#b99274;transform:rotate(45deg)}
  .ph{font:400 13px/1 sans-serif;color:#c0a486}
  .q{font:400 14px/1 sans-serif;color:#4a2a0a}
  .x{margin-left:auto;width:26px;height:26px;border-radius:50%;background:rgba(160,106,51,.14);
     color:#a06a33;font:400 12px/26px sans-serif;text-align:center}
  .lexchips{display:flex;gap:5px;margin:10px 0 0}
  .lexchips b{flex:1;text-align:center;height:32px;border-radius:10px;
              background:rgba(255,255,255,.82);color:#a06a33;border:1.6px solid rgba(255,122,24,.35);
              font:400 10.5px/29px sans-serif;white-space:nowrap;overflow:hidden}
  .lexchips b:first-child{flex:2;font-size:11px}
  .lexchips b.on{background:#ff7a18;border-color:#ff7a18;color:#fff;font-weight:400}
  .cnt{font:400 10.5px/1 sans-serif;color:#b99274;margin:16px 0 8px 4px}
  .list{display:flex;flex-direction:column;gap:8px;overflow:hidden}
  .row{height:86px;background:rgba(255,255,255,.95);border-radius:14px;display:flex;
       align-items:center;justify-content:space-between;padding:0 14px;gap:8px}
  .row .l{min-width:0;flex:1 1 auto;overflow:hidden;display:flex;flex-direction:column;gap:2px}
  .row .l b{display:block;font:400 17px/1.1 sans-serif;color:#2e7d32;white-space:nowrap;
            overflow:hidden;text-overflow:ellipsis}
  .row .l i{display:block;font:400 12.5px/1.3 sans-serif;color:#8a5a2b;font-style:normal;
            white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .row .l em{display:block;font:400 10px/1.3 sans-serif;color:#a8917a;font-style:normal;
            white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .row .r{flex:0 0 auto;display:flex;align-items:center;gap:6px;overflow:hidden}
  .row .r span{font:400 11px/1 sans-serif;color:#b99274}
  .row .l em.long{-webkit-mask-image:linear-gradient(90deg,#000 78%,transparent 100%);
                 mask-image:linear-gradient(90deg,#000 78%,transparent 100%)}
  .row .spk{flex:0 0 auto;width:30px;height:30px;margin-left:2px}
</style></head><body>
  <h1>查词典：章节筛选（含「全部章节」）+ 默认按首字母 A–Z + 单元标题用英文</h1>
  <h2>单元英文标题超出宽度时右侧淡出并横向滚动（预览为静态帧，真机循环滚动）</h2>
  <div class="wrap">
    <div class="col">
      <p class="cap">① 首页底部新增一组「查词典」，整行一个按钮</p>
      ${navPhone}
    </div>
    <div class="col">
      <p class="cap">② 默认态：「全部章节」+ 六册，共 957 词，按首字母 A→Z</p>
      ${dictPhone('', '共 957 词 · 六册全部单元 · 按首字母', listAll, '')}
    </div>
    <div class="col">
      <p class="cap">③ 选中「三上」只看这册（${g3Count} 词）；搜索仍可按中英过滤</p>
      ${dictPhone('', '共 ' + g3Count + ' 词 · 三上 · 按首字母', g3Rows, 'g3')}
    </div>
    <div class="col">
      <p class="cap">④ 搜索态：输入 colour 在全部章节里命中 ${hits.length}+ 条，长单元名淡出滚动</p>
      ${dictPhone('colour', '命中 ' + hits.length + ' / 957 词 · 按首字母', listHit, '')}
    </div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(ROOT, 'docs', 'preview-dict.html'), html, 'utf8');
console.log('词典预览 → docs/preview-dict.html  共 ' + ALL.length + ' 词，三上 ' + g3Count + ' 词');
