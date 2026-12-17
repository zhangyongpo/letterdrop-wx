# 音图音录音清单（65 条）

> 生成方式：`node tools/grapheme/split.js && node tools/audio/gen_phoneme_list.js`  
> 进度：已就位 **65 / 65**。

当前 56 条**已用开源 TTS 合成**（`python tools/audio/gen_phoneme_audio.py`，Piper + en_US-amy-medium，按 IPA 合成而非念字母），
规格为 44100Hz / 单声道 / MPEG-1 Layer3 / 64kbps，时长 0.27–0.47 秒，开头无静音。
要换成真人录音：直接把同名 mp3 覆盖到 `assets/audio/phonemes/`，再重跑本脚本即可，代码不用动。
试听全部 56 条：`node tools/gen_preview_phoneme.js` → `docs/preview-phoneme.html`。

| 块 | 出现词数 | 例词 | 建议念法 |
| --- | --- | --- | --- |
| `er` | 134 | clever | ɜːr（bird 里的 ir 同音） |
| `ea` | 81 | easy | iː |
| `th` | 72 | think | θ |
| `ee` | 63 | meet | iː |
| `oo` | 62 | look | uː |
| `or` | 55 | morning | ɔːr |
| `sh` | 54 | English | ʃ |
| `ow` | 50 | yellow | aʊ |
| `ch` | 49 | school | tʃ |
| `ar` | 46 | start | ɑːr |
| `ing` | 36 | morning | ɪŋ |
| `ou` | 36 | about | aʊ |
| `ay` | 33 | play | eɪ |
| `ck` | 32 | black | k |
| `ng` | 27 | English | ŋ |
| `ai` | 24 | rainbow | eɪ |
| `ir` | 23 | bird | ɜːr |
| `le` | 21 | purple | — |
| `ur` | 20 | purple | ɜːr |
| `ce` | 19 | nice | — |
| `ear` | 19 | dear | ɪə |
| `ly` | 15 | lovely | li |
| `ie` | 14 | worried | aɪ |
| `oi` | 12 | join | ɔɪ |
| `se` | 12 | case | — |
| `wh` | 10 | white | w |
| `ed` | 9 | tired | d |
| `air` | 8 | chair | eə |
| `ful` | 8 | colourful | fʊl |
| `tch` | 8 | stretch | tʃ |
| `wr` | 8 | write | r |
| `au` | 7 | aunt | ɔː |
| `ight` | 7 | right | — |
| `oa` | 7 | blackboard | əʊ |
| `our` | 7 | colour | aʊə |
| `tion` | 7 | station | ʃn |
| `ue` | 7 | blue | juː |
| `aw` | 6 | draw | ɔː |
| `eigh` | 6 | eight | eɪ |
| `la` | 6 | koala | — |
| `mb` | 6 | umbrella | m |
| `ph` | 6 | elephant | f |
| `al` | 5 | walk | — |
| `ew` | 5 | new | juː |
| `ui` | 5 | juice | uː |
| `ey` | 4 | key | eɪ |
| `ge` | 4 | message | — |
| `kn` | 4 | know | n |
| `oor` | 4 | door | ɔːr |
| `oy` | 4 | toy | ɔɪ |
| `ure` | 4 | picture | jʊə |
| `board` | 3 | skateboarding | — |
| `qu` | 3 | question | kw |
| `eau` | 2 | beautiful | — |
| `eo` | 2 | people | — |
| `gh` | 2 | straight | f |
| `ment` | 2 | instrument | mənt |
| `oe` | 2 | shoe | əʊ |
| `ore` | 2 | before | — |
| `ough` | 2 | through | ɔː |
| `rh` | 2 | rhino | r |
| `augh` | 1 | laugh | ɔː |
| `ei` | 1 | receive | eɪ |
| `et` | 1 | diet | — |
| `ye` | 1 | goodbye | — |

## 单字母音（已有，无需重录）

`assets/audio/A.mp3` … `Z.mp3` 共 26 条已在包内，拼读时直接按字母音播。
