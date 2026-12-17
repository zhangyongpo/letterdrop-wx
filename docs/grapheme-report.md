# 音图切分与拼读覆盖报告

> 生成方式：`node tools/grapheme/split.js && node tools/grapheme/report.js`  
> 数据源：`data/book_index.js`（2024 审定外研剑桥 Join In，六册）；切分逻辑见 `tools/grapheme/split.js`。  
> 本报告是离线教学分析产物，不参与小游戏运行，也不进包。

## 0. 先看结论

- 单字 **883** 条中，**740** 条（84%）可以按音图切块拼读；**38** 条能切但有一处不守规则（school = s·ch·oo·l，ch 读 /k/），合计可拆 778 条（88%）；剩下 **97** 条（11%）规则彻底失效，只能整体认读。
- 切块后平均 **5.29 字母 → 4.32 块**，只省 18%。
- 只靠 26 个单字母音就能完整拼出的词：**296** 条（40%）。教完 50 张多字母音图卡后涨到 **705** 条（95%）。
- 也就是说：**音图的价值是409 条词的解锁，不是"块数变少"**。
- 真需要新录音的素材：**76 条**（26 个单字母音 + 50 个多字母音图）。另 11 个双写辅音可复用单字母音，6 个词尾（ing/ed/s/ly…）靠整词录音即可，不必单独录。

## 1. 词条构成

| 类别 | 条数 | 说明 |
|---|---|---|
| 单字（纯字母） | 883 | 可进拼读练习 |
| 短语/含空格·连字符·撇号 | 40 | 只播整词，不拆 |
| 缩写/非英语词 | 8 | OK、Ms、Mr、yuan、Mrs、PE、TV、kcal |
| 合计 | 923 | |

单字里：可切分 **740**（其中复合词 49），可切分+例外 **38**，整体认读 **97**。

## 2. 按词长看收益

| 词长 | 词数 | 平均字母 | 平均块数 | 完全可拼 | 整体认读 |
|---|---|---|---|---|---|
| 2–3 字母 | 128 | 2.93 | 2.56 | 102 | 26 |
| 4–5 字母 | 415 | 4.46 | 3.67 | 368 | 47 |
| 6–7 字母 | 186 | 6.44 | 5.25 | 170 | 16 |
| 8+ 字母 | 108 | 8.79 | 6.96 | 100 | 8 |

短词（≤5 字母）切完几乎和字母数一样，收益主要在 6 字母以上。

## 3. 音图卡清单（按出现词数排序）

| 音图 | 出现在多少词里 | 例词 |
|---|---|---|
| `er` | 66 | clever(c·l·e·v·er)、afternoon(a·f·t·er·n·oo·n)、butterfly(b·u·tt·er·f·l·y) |
| `ee` | 34 | meet(m·ee·t)、green(g·r·ee·n)、three(th·r·ee) |
| `th` | 33 | think(th·i·n·k)、birthday(b·ir·th·d·ay)、thank(th·a·n·k) |
| `sh` | 28 | English(e·ng·l·i·sh)、show(sh·ow)、shake(sh·a·k·e) |
| `ar` | 28 | start(s·t·ar·t)、scared(s·c·ar·ed)、arm(ar·m) |
| `ea` | 27 | easy(ea·s·y)、speak(s·p·ea·k)、read(r·ea·d) |
| `ll`（双写） | 27 | hello(h·e·ll·o)、all(a·ll)、yellow(y·e·ll·ow) |
| `or` | 27 | morning(m·or·n·ing)、world(w·or·l·d)、for(f·or) |
| `oo` | 26 | afternoon(a·f·t·er·n·oo·n)、too(t·oo)、classroom(c·l·a·ss·r·oo·m) |
| `ow` | 25 | yellow(y·e·ll·ow)、brown(b·r·ow·n)、rainbow(r·ai·n·b·ow) |
| `ng` | 22 | English(e·ng·l·i·sh)、sing(s·i·ng)、wrong(wr·o·ng) |
| `ch` | 21 | chair(ch·air)、much(m·u·ch)、chess(ch·e·ss) |
| `ay` | 19 | play(p·l·ay)、birthday(b·ir·th·d·ay)、today(t·o·d·ay) |
| `ou` | 18 | about(a·b·ou·t)、out(ou·t)、mouse(m·ou·s·e) |
| `ing`（词尾） | 16 | morning(m·or·n·ing)、feeling(f·ee·l·ing)、drawing(d·r·aw·ing) |
| `ck` | 16 | black(b·l·a·ck)、necklace(n·e·ck·l·a·c·e)、duck(d·u·ck) |
| `ir` | 12 | bird(b·ir·d)、birthday(b·ir·th·d·ay)、tired(t·ir·ed) |
| `ai` | 12 | rainbow(r·ai·n·b·ow)、paint(p·ai·n·t)、rain(r·ai·n) |
| `ur` | 11 | purple(p·ur·p·l·e)、Thursday(th·ur·s·d·ay)、Saturday(s·a·t·ur·d·ay) |
| `ear` | 11 | dear(d·ear)、ear(ear)、wear(w·ear) |
| `rr`（双写） | 11 | hurry(h·u·rr·y)、tomorrow(t·o·m·o·rr·ow)、sorry(s·o·rr·y) |
| `ss`（双写） | 10 | classroom(c·l·a·ss·r·oo·m)、class(c·l·a·ss)、dress(d·r·e·ss) |
| `ly`（词尾） | 9 | lovely(l·o·v·e·ly)、family(f·a·m·i·ly)、carefully(c·a·r·e·ful·ly) |
| `ie` | 9 | worried(w·o·rr·ie·d)、tie(t·ie)、friendly(f·r·ie·n·d·ly) |
| `oi` | 6 | join(j·oi·n)、oil(oi·l)、toilet(t·oi·l·e·t) |
| `mb` | 6 | umbrella(u·mb·r·e·ll·a)、September(s·e·p·t·e·mb·er)、November(n·o·v·e·mb·er) |

全部多字母块共 **67** 个 = 待教音图卡 **50** + 双写 11 + 词尾 6。

- 待录音图卡（50）：`er` `ee` `th` `sh` `ar` `ea` `or` `oo` `ow` `ng` `ch` `ay` `ou` `ck` `ir` `ai` `ur` `ear` `ie` `oi` `mb` `wh` `oa` `wr` `ue` `ight` `air` `au` `tch` `aw` `eigh` `our` `ph` `ui` `ure` `oor` `ew` `kn` `gh` `qu` `oy` `ey` `augh` `oe` `de` `et` `la` `rh` `ei` `ough`
- 双写（复用单字母音）：`ll` `rr` `ss` `pp` `ff` `dd` `tt` `nn` `mm` `bb` `gg`
- 词尾（不单独录）：`ing` `ly` `ed` `tion` `ful` `ment`

## 4. 学卡顺序（贪心：每次挑能新解锁最多词的卡）

| 步 | 音图 | 累计卡数 | 已能完全拼读 | 本步新增 |
|---|---|---|---|---|
| 1 | `er` | 1 | 330 | +34 |
| 2 | `ar` | 2 | 356 | +26 |
| 3 | `ee` | 3 | 381 | +25 |
| 4 | `ea` | 4 | 401 | +20 |
| 5 | `oo` | 5 | 420 | +19 |
| 6 | `ow` | 6 | 439 | +19 |
| 7 | `or` | 7 | 458 | +19 |
| 8 | `th` | 8 | 478 | +20 |
| 9 | `sh` | 9 | 497 | +19 |
| 10 | `ng` | 10 | 517 | +20 |
| 11 | `ch` | 11 | 532 | +15 |
| 12 | `ou` | 12 | 548 | +16 |
| 13 | `ay` | 13 | 563 | +15 |
| 14 | `ck` | 14 | 576 | +13 |
| 15 | `ir` | 15 | 587 | +11 |
| 16 | `ear` | 16 | 598 | +11 |
| 17 | `ai` | 17 | 608 | +10 |
| 18 | `ur` | 18 | 617 | +9 |
| 19 | `ie` | 19 | 624 | +7 |
| 20 | `oi` | 20 | 630 | +6 |
| 21 | `mb` | 21 | 636 | +6 |
| 22 | `oa` | 22 | 641 | +5 |
| 23 | `wh` | 23 | 645 | +4 |
| 24 | `ue` | 24 | 649 | +4 |

第 10 张卡时能完全拼读 **517** 条，第 20 张 **630** 条，全部 50 张 **705** 条（基线 296 条）。

## 5. 可切分 + 一处例外 38 条（照样能拆，例外块单独标色）

这类词原算「整体认读」，其实只有一个块不按基本规则读，其余都能拼。渲染时例外块换成琥珀色（数据里用 ^ 前缀标记），孩子看得见哪一块特殊。

| 词 | 切分（加粗=例外块） | 例外原因 |
| --- | --- | --- |
| ready | r · **ea** · d · y | 例外：ea 读 /e/ |
| look | l · **oo** · k | 例外：oo 读 /ʊ/ |
| colour | c · o · l · **our** | 例外：ou 读 /ʌ/ |
| good | g · **oo** · d | 例外：oo 读 /ʊ/ |
| nice | n · i · **ce** | 半规则：ce 读 /s/ |
| goodbye | g · **oo** · d · b · y · e | 例外：oo 读 /ʊ/ + 哑 e 前的 y 读 /aɪ/ |
| colourful | c · o · l · **our** · ful | 例外：ou 读 /ʌ/ |
| great | g · r · **ea** · t | 例外：ea 读 /eɪ/ |
| people | p · **eo** · p · l · e | 例外：eo 读 /iː/ |
| school | s · **ch** · oo · l | 例外：ch 读 /k/ |
| schoolbag | s · **ch** · oo · l · b · a · g | 例外：ch 读 /k/ |
| book | b · **oo** · k | 例外：oo 读 /ʊ/ |
| cousin | c · **ou** · s · i · n | 例外：ou 读 /ʌ/ |
| touch | t · **ou** · ch | 例外：ou 读 /ʌ/ |
| head | h · **ea** · d | 例外：ea 读 /e/ |
| foot | f · **oo** · t | 例外：oo 读 /ʊ/ |
| clothes | c · l · o · **th** · e · s | 例外：th 读 /ð/ + 哑 e |
| sweater | s · w · **ea** · t · er | 例外：ea 读 /e/ |
| beautiful | b · **eau** · t · i · ful | 例外：eau 读 /juː/ |
| weather | w · **ea** · th · er | 例外：ea 读 /e/ |
| again | a · g · **ai** · n | 例外：ai 读 /e/ |
| walk | w · **al** · k | 例外：al 读 /ɔː/ |
| cook | c · **oo** · k | 例外：oo 读 /ʊ/ |
| bread | b · r · **ea** · d | 例外：ea 读 /e/ |
| rice | r · i · **ce** | 半规则：ce 读 /s/ |
| juice | j · ui · **ce** | 半规则：ce 读 /s/ |
| restaurant | r · e · s · t · **au** · r · a · n · t | 例外：au 读 /ɒ/ + 哑 e |
| because | b · e · c · **au** · s · e | 例外：au 读 /ɒ/ |
| healthy | h · **ea** · l · th · y | 例外：ea 读 /e/ |
| friend | f · r · **ie** · n · d | 例外：ie 读 /e/ |
| heavy | h · **ea** · v · y | 例外：ea 读 /e/ |
| talk | t · **al** · k | 例外：al 读 /ɔː/ |
| breakfast | b · r · **ea** · k · f · a · s · t | 例外：ea 读 /e/ |
| deaf | d · **ea** · f | 例外：ea 读 /e/ |
| break | b · r · **ea** · k | 例外：ea 读 /eɪ/ |
| health | h · **ea** · l · th | 例外：ea 读 /e/ |
| unhealthy | u · n · h · **ea** · l · th · y | 例外：ea 读 /e/ |
| stomach | s · t · o · m · a · **ch** | 例外：ch 读 /k/ |

## 6. 整体认读 97 条（不该拆的词）

### 视觉词 / 半规则高频词（48）

`be` `you` `what` `your` `go` `we` `this` `to` `how` `my` `hi` `the` `old` `me` `no` `that` `number` `tiger` `do` `please` `have` `pencil` `where` `of` `they` `who` `their` `he` `she` `so` `magic` `them` `why` `cold` `these` `every` `ice` `very` `there` `everyone` `climb` `city` `when` `whose` `everybody` `hold` `yours` `gold`  

### 其他例外（27）

`guess` `orange` `favourite` `one` `many` `eye` `here` `want` `any` `wash` `water` `bookshop` `busy` `Chinese` `sure` `wind` `cinema` `buy` `often` `scientist` `science` `chocolate` `guy` `bookshelf` `watch` `woman` `sugar`  

### o 读 /ʌ/ 家族（11）

`come` `love` `front` `brother` `mother` `some` `month` `monkey` `money` `another` `other`  

### 含不发音字母（7）

`listen` `two` `autumn` `half` `hour` `answer` `island`  

### ind / ild 例外（4）

`children` `behind` `find` `kind`  


## 7. 待人工核（切块数 ≥ 6 的多音节词）

这些词即使按音图拆，块数也太多，逐块拼读对小学生不现实，建议走"整词听读 + 首音提示"或"缺字母填空"。

≥8 字母且 ≥8 块的有 **33** 条（下面全列）；另有 122 条是 6–7 块的，属"可拆但偏累"，可按需处理。

- `grandfather` → g·r·a·n·d·f·a·th·er（11 字母 / 9 块）
- `grandmother` → g·r·a·n·d·m·o·th·er（11 字母 / 9 块）
- `supermarket` → s·u·p·er·m·ar·k·e·t（11 字母 / 9 块）
- `interesting` → i·n·t·e·r·e·s·t·ing（11 字母 / 9 块）
- `basketball` → b·a·s·k·e·t·b·a·ll（10 字母 / 9 块）
- `skateboard` → s·k·a·t·e·b·oa·r·d（10 字母 / 9 块）
- `grandchild` → g·r·a·n·d·ch·i·l·d（10 字母 / 9 块）
- `vegetable` → v·e·g·e·t·a·b·l·e（9 字母 / 9 块）
- `policeman` → p·o·l·i·c·e·m·a·n（9 字母 / 9 块）
- `detective` → d·e·t·e·c·t·i·v·e（9 字母 / 9 块）
- `celebrate` → c·e·l·e·b·r·a·t·e（9 字母 / 9 块）
- `fantastic` → f·a·n·t·a·s·t·i·c（9 字母 / 9 块）
- `storyteller` → s·t·or·y·t·e·ll·er（11 字母 / 8 块）
- `celebration` → c·e·l·e·b·r·a·tion（11 字母 / 8 块）
- `blackboard` → b·l·a·ck·b·oa·r·d（10 字母 / 8 块）
- `playground` → p·l·ay·g·r·ou·n·d（10 字母 / 8 块）
- `friendship` → f·r·ie·n·d·sh·i·p（10 字母 / 8 块）
- `Wednesday` → w·e·d·n·e·s·d·ay（9 字母 / 8 块）
- `astronaut` → a·s·t·r·o·n·au·t（9 字母 / 8 块）
- `rectangle` → r·e·c·t·a·ng·l·e（9 字母 / 8 块）
- `lunchtime` → l·u·n·ch·t·i·m·e（9 字母 / 8 块）
- `different` → d·i·ff·e·r·e·n·t（9 字母 / 8 块）
- `assistant` → a·ss·i·s·t·a·n·t（9 字母 / 8 块）
- `difficult` → d·i·ff·i·c·u·l·t（9 字母 / 8 块）
- `hurricane` → h·u·rr·i·c·a·n·e（9 字母 / 8 块）
- `seventeen` → s·e·v·e·n·t·ee·n（9 字母 / 8 块）
- `activity` → a·c·t·i·v·i·t·y（8 字母 / 8 块）
- `hospital` → h·o·s·p·i·t·a·l（8 字母 / 8 块）
- `festival` → f·e·s·t·i·v·a·l（8 字母 / 8 块）
- `sentence` → s·e·n·t·e·n·c·e（8 字母 / 8 块）
- `complete` → c·o·m·p·l·e·t·e（8 字母 / 8 块）
- `volcanic` → v·o·l·c·a·n·i·c（8 字母 / 8 块）
- `wildfire` → w·i·l·d·f·i·r·e（8 字母 / 8 块）

## 8. 口径与局限（重要）

1. **切分 ≠ 读音正确。** 本表保证块拼接后与单词字母完全一致，并标注了所需规则；但每个块的真实读音未做词典校验。
2. 例外判定基于人工维护的 `WHOLE` 表（189 条），不是语音词典自动比对，**可能漏判**。
3. 英式/美式差异未区分（教材为英式 Join In，`colour`、`favourite` 等按英式处理）。
4. 缩写（`PE` `TV` `Mr`）、拼音词（`yuan`）、短语不进拼读练习，已在表里单列。

## 9. 怎么接到小游戏里

三条路彼此独立，可分批上：

**方案 A｜视觉切分（零新素材）**  
- 查词页/拼写页按块渲染，块间留 2px 空隙 + 淡灰分隔点；喇叭仍播整词，点某块只高亮不出声。  
- 数据：只存「切分与字母不同」的 493 条，压成 `{词: "b|ir|d"}` 写进一个 JS，主包增重约 **9.9 KB**（未 gzip，其余按原样逐字母渲染即可）。  
- 效果：长词从"一坨字母"变成 3–5 块，结构一眼可见。

**方案 B｜音图拼合（要录 73 条短音）**  
- 素材：26 个单字母音 + 50 个音图音，放 `assets/audio/graphemes/`，文件名就用块本身（`ir.mp3`、`sh.mp3`），每条 0.3–0.5s；开头别留静音，可复用 `tools/shorten_letter_audio.py` 的裁剪逻辑。  
- 交互：b → ir → d → bird 四步一链；拼错再退到 ABC 单字母兜底（现有逻辑）。  
- 收益：50 张卡学完可完全拼读 **705/740** 条；第 10 张就到 **517** 条。

**方案 C｜整体认读闪卡（服务那 97 条例外）**  
- 不拆不拼，整词听读 + 间隔复习，复用现有 944 条整词录音和错词本，零新素材。  
- 这些词本来就不该拿拼读去为难孩子。

建议顺序：**A 先上** → **C 并行** → **B 单独排期**（唯一需要录音、也最吃产品设计的一步）。
