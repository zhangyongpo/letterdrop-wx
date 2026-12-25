// 生成「单词连句子」三种状态预览（375×812），输出 docs/preview-order.html
// 用法：node tools/gen_preview_order.js
const path = require('path');
const fs2 = require('fs');
const W = 375, H = 812;
function makeCtx() {
  const grad = { addColorStop: function () {} };
  const inner = {
    measureText: function (s) {
      const f = String(this.font || '10px');
      const mm = /(\d+(?:\.\d+)?)px/.exec(f);
      const px = mm ? parseFloat(mm[1]) : 10;
      let w = 0;
      for (const ch of String(s)) w += /[\u3000-\u303f\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? px : px * 0.55;
      return { width: w, actualBoundingBoxAscent: px * 0.36 };
    },
    fillText: function () {}, fillRect: function () {}, strokeRect: function () {}, createLinearGradient: function () { return grad; },
    save: function () {}, restore: function () {}, beginPath: function () {}, moveTo: function () {}, lineTo: function () {},
    stroke: function () {}, fill: function () {}, closePath: function () {}, arc: function () {}, arcTo: function () {},
    translate: function () {}, scale: function () {}, rotate: function () {}, clip: function () {}, rect: function () {},
    setTransform: function () {}, drawImage: function () {}, clearRect: function () {}, setLineDash: function () {}
  };
  return new Proxy(inner, { get: function (o, p) { return p in o ? o[p] : function () {}; }, set: function (o, p, v) { o[p] = v; return true; } });
}
const canvas = { width: W, height: H, getContext: function () { return makeCtx(); }, requestAnimationFrame: function () { return 1; }, toTempFilePathSync: function () { return ''; } };
const store = {};
const audio = { src: '', obeyMuteSwitch: true, play: function () {}, stop: function () {}, pause: function () {}, destroy: function () {}, seek: function () {}, onError: function () {}, onEnded: function () {}, onPlay: function () {}, onCanplay: function () {}, onStop: function () {}, onSeeked: function () {} };
global.wx = {
  createCanvas: function () { return canvas; },
  getWindowInfo: function () { return { windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: 778, left: 0, width: W, height: 734 } }; },
  getSystemInfoSync: function () { return { windowWidth: W, windowHeight: H, pixelRatio: 2 }; },
  getStorageSync: function (k) { return store[k] || ''; }, setStorageSync: function (k, v) { store[k] = v; },
  createInnerAudioContext: function () { return audio; }, setInnerAudioOption: function () {}, loadFont: function () { return 'Andika'; },
  loadSubpackage: function (o) { if (o && o.success) o.success(); return { onProgressUpdate: function () {} }; },
  onTouchStart: function () {}, onTouchMove: function () {}, onTouchEnd: function () {},
  onHide: function () {}, onShow: function () {}, showShareMenu: function () {}, onShareAppMessage: function () {}, onShareTimeline: function () {}, requestAnimationFrame: function () { return 1; }
};
const dbg = require(path.join(__dirname, '..', 'game.js')).__debug;

const COLORS = ['#ffe0b2', '#ffecb3', '#c8e6c9', '#bbdefb', '#f8bbd0', '#e1bee7'];

function shot(setup) {
  setup();
  dbg.drawOrderFrame();
  return { st: dbg.orderState(), g: dbg.orderStaff(), rects: dbg.orderRectsNow(), cands: dbg.orderState().cands };
}

dbg.enterGradeState('g3');
const base = shot(function () { dbg.orderStart('u3'); });
const want = base.st.sentence;
function sameSentence() {
  for (let i = 0; i < 40; i++) {
    dbg.orderStart('u3');
    if (dbg.orderState().sentence === want) return true;
  }
  return false;
}

const empty = shot(function () { sameSentence(); });
const half = shot(function () {
  sameSentence();
  const s = dbg.orderState();
  dbg.orderPickWord(s.norm[0]);
  dbg.orderPickWord(s.norm[1]);
});
const wrong = shot(function () {
  sameSentence();
  const s = dbg.orderState();
  s.norm.slice().reverse().forEach(function (n) { dbg.orderPickWord(n); });
});

function wordsHtml(sc) {
  const g = sc.g;
  return (g.words || []).map(function (w) {
    const top = w.y - g.fz * 0.78;
    const color = w.wrong ? '#c0392b' : '#5a2d00';
    return '<span class="w" style="left:' + w.x.toFixed(1) + 'px;top:' + top.toFixed(1) + 'px;font-size:' + g.fz.toFixed(1) + 'px;color:' + color + '">' + w.text + '</span>';
  }).join('');
}
function staffHtml(sc) {
  const g = sc.g;
  const rowH = g.lineGap * 3 + g.pad * 2;
  const rowGap = 8;
  let out = '';
  for (let r = 0; r < 2; r++) {
    const ry = g.y + r * (rowH + rowGap);
    out += '<div class="card" style="left:' + g.x + 'px;top:' + ry + 'px;width:' + g.w + 'px;height:' + rowH + 'px">';
    for (let k = 0; k < 4; k++) {
      const ly = g.pad + k * g.lineGap;
      const strong = (k === 0 || k === 3);
      out += '<i class="line' + (strong ? ' strong' : '') + '" style="top:' + ly + 'px"></i>';
    }
    out += '</div>';
  }
  return out;
}
function candsHtml(sc) {
  return sc.rects.map(function (r) {
    const c = sc.cands[r.idx];
    const bg = c.selected ? 'rgba(194,65,12,0.16)' : COLORS[r.idx % COLORS.length];
    const bd = c.selected ? '3px solid #5a2d00' : '3px solid rgba(255,255,255,.85)';
    const fg = c.selected ? 'rgba(90,45,0,.5)' : '#5a2d00';
    return '<div class="blk" style="left:' + (r.x + 4).toFixed(1) + 'px;top:' + (r.y + 4).toFixed(1) + 'px;width:' + (r.w - 8).toFixed(1) + 'px;height:' + (r.h - 8).toFixed(1) + 'px;background:' + bg + ';border:' + bd + ';color:' + fg + '">' + c.word + '</div>';
  }).join('');
}
function phone(sc, title, note) {
  const st = sc.st;
  const blank = (st.picked.length === 0)
    ? '<span class="hint" style="top:' + (sc.g.y + sc.g.pad + sc.g.lineGap * 1.5) + 'px">点下面的单词，按顺序排成一句话</span>'
    : '';
  const prog = '第 ' + (st.idx + 1) + ' 句 · ' + st.norm.length + ' 个词';
  return '<div class="col">' +
    '<div class="cap"><b>' + title + '</b><span>' + note + '</span></div>' +
    '<div class="phone">' +
    '<div class="prog" style="top:88px">' + prog + '</div>' +
    '<div class="back">‹</div>' +
    staffHtml(sc) + wordsHtml(sc) + blank + candsHtml(sc) +
    '<div class="spk" style="left:' + (W / 2 - 42) + 'px;top:' + (H - 24 - 116 + 16) + 'px"></div>' +
    '<div class="cn" style="top:' + (H - 24 - 116 + 16 + 84 + 14) + 'px">' + ((st.focus && st.focus.cn) || '') + '</div>' +
    '</div></div>';
}

const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
 '<title>单词连句子 · 预览</title><style>' +
 'body{margin:0;padding:20px 24px;background:#f3f1ea;color:#1f2937;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}' +
 'h1{font-size:19px;margin:0 0 6px}.lead{font-size:13px;color:#6b7280;margin:0 0 16px;line-height:1.7}' +
 '.row{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}' +
 '.col{display:flex;flex-direction:column;gap:8px}.cap{display:flex;flex-direction:column;gap:2px;font-size:13px;color:#6b7280}.cap b{font-size:14px;color:#b45309}' +
 '.phone{position:relative;width:375px;height:812px;border-radius:22px;overflow:hidden;background:linear-gradient(#fff7ee,#ffe9d2);box-shadow:0 6px 18px rgba(120,70,20,.14)}' +
 '.prog{position:absolute;left:0;width:100%;text-align:center;font-size:19px;color:#a06a33}' +
 '.back{position:absolute;left:14px;top:58px;width:52px;height:40px;border-radius:12px;background:rgba(255,255,255,.85);color:#ff7a18;font-size:24px;display:flex;align-items:center;justify-content:center}' +
 '.card{position:absolute;border-radius:18px;background:rgba(255,255,255,.98);border:2px solid rgba(255,122,24,.45)}' +
 '.line{position:absolute;left:10px;right:10px;height:1px;background:rgba(90,150,210,.35)}.line.strong{height:1.5px;background:rgba(90,150,210,.6)}' +
 '.w{position:absolute;font-family:"Andika","Segoe UI",sans-serif;white-space:nowrap;line-height:1}' +
 '.hint{position:absolute;left:0;width:100%;text-align:center;font-size:18px;color:#cfcfcf}' +
 '.blk{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:16px;box-sizing:border-box;font-size:25px;font-family:"Andika","Segoe UI",sans-serif;white-space:nowrap}' +
 '.spk{position:absolute;width:84px;height:84px;border-radius:50%;background:#ffcf87;border:3px solid rgba(255,255,255,.85)}' +
 '.cn{position:absolute;left:0;width:100%;text-align:center;font-size:16px;color:#a06a33}' +
 '</style></head><body>' +
 '<h1>单词连句子：两行四线三格 + 词块点选，手感与单词拼写一致</h1>' +
 '<p class="lead">三上 Unit 3 实测同一句（' + want + '）：点词块填进下一个词位，再点一次撤回；点满且语序正确才弹框。<br>' +
 '句长按词数由短到长推进，8 句后混 1 个本章干扰词、16 句后混 2 个；连错三次自动填正确答案放行。</p>' +
 '<div class="row">' + phone(empty, '① 初始：空作答区', '只有引导语，候选块打乱') +
 phone(half, '② 填了一半', '词按点击顺序左起排，越界自动换行') +
 phone(wrong, '③ 排错：整句红标', '红色落在第一个错位的词位') + '</div>' +
 '</body></html>';

const out = path.join(__dirname, '..', 'docs', 'preview-order.html');
fs2.writeFileSync(out, html, 'utf8');
console.log('预览 → docs/preview-order.html  句子: ' + want);
