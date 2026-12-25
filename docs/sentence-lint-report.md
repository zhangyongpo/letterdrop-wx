# 例句语料体检报告

- 日期：2026-12-25
- 范围：`data/sentences.js` 全量 **1677 条**例句，按原文去重后 **1676 条**，覆盖 12 册 / 76 章
- 工具：LanguageTool 官方 HTTP API（`language=en-US`，`level=picky` 全量规则，含 picky 类），分 8 批请求；外加本地 12 项格式/一致性规则扫描

## 一、总体结论

**没有发现真实的语法、拼写或标点错误。** 108 处提示全部可归类为「文体风格噪声」或「英式拼写被当成美式拼写」，没有一条属于需要改的错句。

## 二、108 处提示的处置

| 规则 | 数量 | 性质 | 处置 |
|---|---|---|---|
| `ENGLISH_WORD_REPEAT_BEGINNING_RULE` | 55 | 风格：连续三句同一开头词 | **忽略**。批量送检把独立句子拼成一段，机器误判为「连续段落」 |
| `MORFOLOGIK_RULE_EN_US` | 35 | 拼写：英式拼写被 en-US 词典判错 | **忽略**。语料 100% 英式，与教材一致 |
| `EN_REPEATEDWORDS_NICE` / `_NEED` | 7 | 风格：跨句重复用词（nice / need） | **忽略**。同上，跨句重复是拼接造成的 |
| `MISSING_PERIOD_AFTER_ABBREVIATION` | 4 | 标点：Mr / Mrs 后缺缩写点 | **忽略**。英式写法 `Mr Li` 不带点，全库 12 处统一 |
| `COMMA_COMPOUND_SENTENCE_2` | 3 | 标点：并列句 and 前缺逗号 | **可忽略**。短分句并列可省逗号，全库口径统一 |
| `MISSING_COMMA_AFTER_INTRODUCTORY_PHRASE` | 2 | 标点：前置状语后缺逗号 | **建议改**（见第三节） |
| `SUBJECT_DROP` | 1 | 风格：`I like this music and I can sing.` | **忽略**。教材句式，重复主语不算错 |
| `AT_THE_WEEKEND` | 1 | 英式表达 `at the weekend` | **忽略**。英式固配，教材用法 |

## 三、真正的改动建议（只有 2 条，均为标点）

| 句子 | 位置 | 建议 |
|---|---|---|
| `In summer we swim in the park.` | g3b / summer | `In summer, we swim in the park.` |
| `In June the sun is hot.` | g4b / June | `In June, the sun is hot.` |

理由：全库唯一两处「介词短语前置但无逗号」的句子。「Then we can go to the cinema.」属副词前置，不带逗号是常态，不算问题。

## 四、一致性核查（全部通过）

| 项目 | 结果 |
|---|---|
| 句首大写 | 1676 / 1676 全大写 |
| 句末标点 | 1676 / 1676 全有标点 |
| 连续空格 / 标点前空格 | 0 |
| 连续重复词（同句内） | 0 |
| 中文标点 / 全角字符 | 0 |
| `a` + 元音、`an` + 辅音 | 0 |
| 主谓明显不一致（they is / he are） | 0 |
| 引号、分号、冒号 | 0（全为单句陈述，无对话引述） |
| 感叹句 / 问句 | 6 / 51 |
| 含逗号句 | 33 / 1676，全部用于呼语、感叹词、插入语、please 结尾，口径统一 |
| 称谓缩写 | 12 处（Mr / Mrs / Ms / Miss），**全部**不带点，统一 |

## 五、英美拼写口径

全库**零美式拼写**，英式命中如下：

`colour` 10、`favourite` 8、`maths` 4、`colourful` 3、`centre` 2、`neighbour` 1、`kilometre` 1、`yoghurt` 1

意味着两件事：

1. 这类「错」永远不要改，改了就和教材原句不一致了。
2. **以后任何英文检查器都必须用 `en-GB`**，用 en-US 会稳定产出 30+ 条假错误。

## 六、LT 标了但属专有名词 / 中国特有名物（不是错）

`mooncake`、`dogsled`、`taikonaut`（中国航天员专用词，人教版原文）、`Jinggangshan Revolution Museum`、`Hong Kong-Zhuhai-Macao Bridge`。

## 七、这次体检覆盖不到的地方

1. **语义对不上词条**：LT 只判句子本身对不对，不判「这句是否用到了目标词、词义是否对得上」。这块依赖现有自检的形式规则，仍属人工范畴。
2. **事实性错误**：如颜色、季节、年龄等常识判断，LT 不管。
3. **是否教材原句**：无法自动核对，只能人工对书。
4. **多解语序**（连句子玩法关心的「换个顺序也成立」）：LT 不判，需要 spaCy 依存分析那套离线挖掘。

## 附：可复现脚本

全部在 `D:\his\`，未删除：

- `_dump_sent.js`：导出全量例句 → `_sent_dump.json`
- `_lt_run.js`：分批调用 LanguageTool → `_lt_raw.json`
- `_lt_report.js`：规则/类别汇总 + 明细 → `_lt_report.txt`
- `_lint_sent.js`：本地 12 项格式扫描 → `_lint_report.json`
- `_check_consistency.js`、`_check_comma.js`：逗号与称谓一致性核查
