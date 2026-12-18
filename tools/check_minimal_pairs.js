// tools/check_minimal_pairs.js
// 最小对立对清单自检：结构完整、音素确实只差一个、难度/元音标注正确、词表内可查。
// 用法：node tools/check_minimal_pairs.js  → 打印 MINPAIR_OK
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MP = require(path.join(ROOT, 'data/minimal_pairs.js'));
const at = require(path.join(ROOT, 'tools/grapheme/align-table.json'));
const VOW = /^(IY|IH|EH|AE|AA|AO|UH|UW|ER|OW|AW|OY|AY|EY)/;
function phon(w){const e=at[w];if(!e||!e.ok||!e.phon)return null;const s=[];for(const g of e.phon)for(const p of g)s.push(p.replace(/[0-9]/g,''));return s;}
const fails=[];
function ok(c,m){if(!c)fails.push(m);}
const GRADES=['g3','g3b','g4','g4b','g5','g6'];
ok(JSON.stringify(Object.keys(MP))===JSON.stringify(GRADES),'应含 6 个册次且顺序正确');
let total=0;
for(const g of GRADES){
  const d=MP[g];
  ok(!!d&&!!d.title&&Array.isArray(d.pairs),g+' 结构不完整');
  for(const p of d.pairs){
    total++;
    ok(p.a&&p.b&&p.cnA&&p.cnB,g+' 对子缺词或释义: '+JSON.stringify(p));
    const pa=phon(p.a),pb=phon(p.b);
    ok(pa&&pb,g+' 词无音素: '+p.a+'/'+p.b);
    if(!pa||!pb)continue;
    ok(pa.length===pb.length,g+' 音素长度不同: '+p.a+'/'+p.b);
    let diff=0,pos=-1;
    for(let i=0;i<pa.length;i++)if(pa[i]!==pb[i]){diff++;pos=i;}
    ok(diff===1,g+' 音素差不是1: '+p.a+'/'+p.b+' diff='+diff);
    ok(pos===p.pos,g+' pos 标注错误: '+p.a+'/'+p.b);
    ok(p.diff[0]===pa[p.pos]&&p.diff[1]===pb[p.pos],g+' diff 标注错误: '+p.a+'/'+p.b);
    const lv=pa.length<=3?'easy':(pa.length===4?'mid':'hard');
    ok(lv===p.level,g+' level 标注错误: '+p.a+' 应为 '+lv);
    ok(p.vowel===(VOW.test(pa[p.pos])&&VOW.test(pb[p.pos])),g+' vowel 标注错误: '+p.a+'/'+p.b);
    ok(p.unitA&&p.unitB,g+' 缺单元标记: '+p.a+'/'+p.b);
  }
}
// 三上应有足够的可玩对子
ok(MP.g3.pairs.filter(p=>p.level==='easy').length>=25,'三上 easy 对子应>=25');
ok(MP.g3b.pairs.filter(p=>p.vowel).length>=10,'三下元音对子应>=10');
if(fails.length){fails.slice(0,20).forEach(f=>console.error('FAIL:',f));console.error('MINPAIR_FAIL',fails.length);process.exit(1);}
console.log('MINPAIR_OK totalPairs='+total+' grades='+GRADES.length);
