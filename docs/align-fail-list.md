# 音素切分对不齐的词（51 条）

> 由 `node tools/gen_align_fail_report.js` 生成；数据来自 `tools/grapheme/align-table.json` + CMUdict。
> 「池」= 是否在「拼写 · 整体认读」词池里。这 51 条**保留原来的音图切分**，没有被音素切分替换。

## B 哑字母（该字母不发音）（2）

| 词 | 现在的切法 | 音标 | 卡在哪 | 池 |
| --- | --- | --- | --- | --- |
| `hurricane` | h·u·rr·i·c·a·n·e | HH ER1 AH0 K EY2 N | 末尾 a 不发音 | 是 |
| `restaurant` | r·e·s·t·au·r·a·n·t | R EH1 S T ER0 AA2 N T | au 读 /ɒ/，末尾 a 不发音 | 是 |

## C 读音不规则（字母在，音不对）（42）

| 词 | 现在的切法 | 音标 | 卡在哪 | 池 |
| --- | --- | --- | --- | --- |
| `blood` | b·l·oo·d | B L AH1 D | oo 读 /ʌ/ | 是 |
| `flood` | f·l·oo·d | F L AH1 D | oo 读 /ʌ/ | 是 |
| `friend` | f·r·ie·n·d | F R EH1 N D | ie 读 /e/ | 是 |
| `friendly` | f·r·ie·n·d·ly | F R EH1 N D L IY0 | ie 读 /e/ | 是 |
| `friendship` | f·r·ie·n·d·sh·i·p | F R EH1 N D SH IH0 P | ie 读 /e/，sh 后连读 | 是 |
| `ocean` | o·c·ea·n | OW1 SH AH0 N | o 读 /oʊ/，cea 合成 /ʃə/ | 是 |
| `really` | r·ea·l·ly | R IH1 L IY0 | ea 读 /ɪə/ | 是 |
| `our` | our | AW1 ER0 | 整块读 /aʊər/，两个音压成一块 | 否 |
| `music` | m·u·s·i·c | M Y UW1 Z IH0 K | u 读 /juː/，s 读 /z/ | 否 |
| `musical` | m·u·s·i·c·a·l | M Y UW1 Z IH0 K AH0 L | u 读 /juː/，s 读 /z/ | 否 |
| `museum` | m·u·s·e·u·m | M Y UW0 Z IY1 AH0 M | u 读 /juː/，s 读 /z/ | 否 |
| `cute` | c·u·t·e | K Y UW1 T | u 读 /juː/ | 否 |
| `use` | u·s·e | Y UW1 S | u 读 /juː/，se 读 /s/ | 否 |
| `reuse` | r·e·u·s·e | R IY0 Y UW1 S | re + use，u 读 /juː/ | 否 |
| `excited` | e·x·c·i·t·ed | IH0 K S AY1 T AH0 D | x 读 /ks/，ed 读 /ɪd/ 还多一个 /ə/ | 是 |
| `excitedly` | e·x·c·i·t·ed·ly | IH0 K S AY1 T AH0 D L IY0 | 同上，再加 -ly | 是 |
| `question` | qu·e·s·tion | K W EH1 S CH AH0 N | tion 读 /tʃən/（不是 /ʃən/） | 是 |
| `astronaut` | a·s·t·r·o·n·au·t | AE1 S T R AH0 N AA2 T | 8 块 8 音但对不齐，au 读 /ɔː/ | 是 |
| `kangaroo` | k·a·ng·a·r·oo | K AE2 NG G ER0 UW1 | ng 读 /ŋg/，oo 读 /uː/ | 是 |
| `penguin` | p·e·ng·ui·n | P EH1 NG G W AH0 N | ng 读 /ŋg/，ui 读 /w/ | 是 |
| `sugary` | s·u·g·ar·y | SH UH1 G ER0 IY0 | s 读 /ʃ/ | 是 |
| `usually` | u·s·u·a·l·ly | Y UW1 ZH AH0 W AH0 L IY0 | s 读 /ʒ/，ua 弱读 | 是 |
| `centre` | c·e·n·t·r·e | S EH1 N T ER0 | c 读 /s/，re 读 /ər/ | 否 |
| `thirty` | th·ir·t·y | TH ER1 D IY0 | t 变闪音 /d/ | 是 |
| `diary` | d·i·ar·y | D AY1 ER0 IY0 | ar 读 /aɪər/ | 是 |
| `tired` | t·ir·ed | T AY1 ER0 D | ir 读 /aɪər/ | 是 |
| `fire` | f·i·r·e | F AY1 ER0 | re 读 /ər/ | 否 |
| `wildfire` | w·i·l·d·f·i·r·e | W AY1 L D F AY2 ER0 | re 读 /ər/ | 否 |
| `firework` | f·i·r·e·w·or·k | F AY1 R W ER2 K | re 读 /ər/ | 是 |
| `firefighter` | f·i·r·e·f·ight·er | F AY1 R F AY2 T ER0 | fire 读 /faɪər/，跨块 | 是 |
| `hurry` | h·u·rr·y | HH ER1 IY0 | u 读 /ɜːr/，rr 前不分音 | 是 |
| `worry` | w·o·rr·y | W ER1 IY0 | o 读 /ɜːr/ | 是 |
| `worried` | w·o·rr·ie·d | W ER1 IY0 D | o 读 /ɜːr/ | 是 |
| `arrive` | a·rr·i·v·e | ER0 AY1 V | a 读 /ə/，rr | 是 |
| `around` | a·r·ou·n·d | ER0 AW1 N D | a 读 /ə/ | 是 |
| `lunar` | l·u·n·ar | L UW1 N ER0 | ar 弱读成 /ər/ | 是 |
| `polar` | p·o·l·ar | P OW1 L ER0 | ar 弱读成 /ər/ | 是 |
| `carefully` | c·a·r·e·ful·ly | K EH1 R F AH0 L IY0 | care + ful + ly，音多一块 | 是 |
| `skateboarding` | s·k·a·t·e·board·ing | S K EY1 T B AO2 R D IH0 NG | skate + board + ing，音多一块 | 是 |
| `laugh` | l·augh | L AE1 F | augh 读 /æ/（不是 /ɔː/），gh 读 /f/ | 是 |
| `computer` | c·o·m·p·u·t·er | K AH0 M P Y UW1 T ER0 | u 读 /juː/，末尾 er 弱读 | 是 |
| `heart` | h·ear·t | HH AA1 R T | ear 读 /ɑːr/（不是 /ɪə/） | 是 |

## D 星期与月份（弱读 + 重音）（7）

| 词 | 现在的切法 | 音标 | 卡在哪 | 池 |
| --- | --- | --- | --- | --- |
| `monday` | m·o·n·d·ay | M AH1 N D IY0 | -day 弱读 /di/ | 否 |
| `tuesday` | t·ue·s·d·ay | T UW1 Z D IY0 | -day 弱读 /di/，s 读 /z/ | 否 |
| `friday` | f·r·i·d·ay | F R AY1 D IY0 | -day 弱读 /di/ | 否 |
| `saturday` | s·a·t·ur·d·ay | S AE1 T ER0 D IY0 | -day 弱读 /di/，中间 u 弱读 | 否 |
| `january` | j·a·n·u·ar·y | JH AE1 N Y UW0 EH2 R IY0 | 重音 + ua 连读 /juːə/ | 否 |
| `february` | f·e·b·r·u·ar·y | F EH1 B Y AH0 W EH2 R IY0 | r 脱落（/febjuəri/） | 否 |
| `august` | au·g·u·s·t | AA1 G AH0 S T | au 读 /ɔː/，u 读 /ə/ | 否 |
