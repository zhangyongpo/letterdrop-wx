// tools/fetch_pep_words.js
// 抓人教 PEP（2024 修订版）六册同步词表 → tools/pep_words.json
// 来源：pinyingezi.cn 的同步词表页（单元 → 词 + 中文释义），页面结构稳定：
//   <h2>Unit 1 同步单词表（共 18 词）</h2> 之后是一串
//   <div class="tb-en-card"><span class="tb-en-card__en">word</span><span class="tb-en-card__cn">中文</span></div>
// 只做抓取与解析，不写进 data/，方便人工核对后再生成正式数据。
const https = require('https');
const fs = require('fs');
const path = require('path');

const PAGES = [
  { id: 'p3', key: '3-1', title: '三年级上册' },
  { id: 'p3b', key: '3-2', title: '三年级下册' },
  { id: 'p4', key: '4-1', title: '四年级上册' },
  { id: 'p4b', key: '4-2', title: '四年级下册' },
  { id: 'p5', key: '5-1', title: '五年级上册' },
  { id: 'p6', key: '6-1', title: '六年级上册' }
];

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'identity' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        get(res.headers.location).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode + ' ' + url)); return; }
      let buf = [];
      res.on('data', (c) => buf.push(c));
      res.on('end', () => resolve(Buffer.concat(buf).toString('utf8')));
    }).on('error', reject);
  });
}

function parse(html) {
  const units = [];
  const headRe = /<h2[^>]*>([^<]*?)同步单词表[^<]*?<\/h2>/g;
  const heads = [];
  let m;
  while ((m = headRe.exec(html))) heads.push({ title: m[1].trim(), at: m.index });
  heads.forEach((h, i) => {
    const from = h.at;
    const to = i + 1 < heads.length ? heads[i + 1].at : html.length;
    const seg = html.slice(from, to);
    const words = [];
    const wRe = /tb-en-card__en[^>]*>([^<]*)<\/span><span class="tb-en-card__cn"[^>]*>([^<]*)</g;
    let w;
    while ((w = wRe.exec(seg))) {
      const en = w[1].trim();
      const cn = w[2].trim();
      if (en) words.push({ en: en, cn: cn });
    }
    units.push({ title: h.title, words: words });
  });
  return units;
}

(async () => {
  const out = {};
  for (const p of PAGES) {
    const url = 'https://pinyingezi.cn/english-dictation/pep/' + p.key;
    const html = await get(url);
    const units = parse(html);
    const total = units.reduce((s, u) => s + u.words.length, 0);
    out[p.id] = { id: p.id, title: p.title, key: p.key, units: units };
    console.log(p.id + '  ' + p.title + '  单元 ' + units.length + '  词 ' + total);
    await new Promise((r) => setTimeout(r, 400));
  }
  const dst = path.join(__dirname, 'pep_words.json');
  fs.writeFileSync(dst, JSON.stringify(out, null, 1), 'utf8');
  console.log('WROTE ' + dst);
})();
