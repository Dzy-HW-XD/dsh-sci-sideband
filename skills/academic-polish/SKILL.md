---
name: academic-polish
description: Polish Chinese academic prose without changing facts, numbers, citations, claim strength, or structure. Use after drafting to remove stiff nominalizations, template openings, list-like assertions, and AI cadence.
source: adapted from public paper-polish skill ideas (Linshan-Ding/SKILLs-Paper-Polish, HKUSTDial/Supervisor-Skills)
---

# Academic Polish (adapted)

This is a language-editing pass, not a content pass. Preserve:
- every number, unit, denominator, citation, formula, figure/table reference;
- every hedge, negation, comparison direction, and scope qualifier;
- the author's claim strength and section structure.

Do not add evidence, examples, citations, or new claims.

## Diagnose first

Mark sentences that:
- open with process narration: "可核查证据目前不支持……能支持的只有两点", "本文给出的答案是", "本综述认为";
- use answer-sheet signposting: "答案是：", "会推翻本答案的结果很具体：", "本综述给出的答案是";
- replace progression with announcement: a good review moves from who first framed the question → who advanced it → current technical paths → conflict/gap, without labeling these moves;
- open with corpus meta-commentary: "材料能回答的问题比……窄得多", "现有材料只能……", "语料/数据能回答……";
- summarize a paper as "证据不足，无法判断" without stating what the evidence does show; an abstract must give a substantive thesis (construct, measurement tradition, mechanism, or historical path) and then qualify it;
- confuse the article topic with the retrieval coverage: the introduction must discuss the research object, not the source list;
- stack nominalizations: "可核查性/可检验性/证据边界/系统性差异/机制层面";
- turn an argument into a bullet list in prose: "只有两点：第一……第二……";
- use a template several times: "不是 A，而是 B" / "一方面……另一方面" / "不仅……而且";
- put three or more clauses in one sentence without a main claim;
- use vague intensifiers: "显著/大幅/明显/一定程度上" without a measured basis;
- rely on colons or dashes to hold the argument together.

## Rewrite moves

1. Put the answer first, then the evidence. Example:
   - stiff: "可核查证据目前不支持“中西方黑色幽默存在系统性差异”这一断言；能支持的只有两点：……"
   - better: "现有材料不足以判定中西方黑色幽默存在系统性差异。能直接比较的只有两项：……"
2. Split a list-like sentence into claim + evidence + boundary, not "只有两点".
3. Replace abstract nominalizations with verbs:
   - "进行系统性比较" → "比较"
   - "存在系统性差异" → "差异是否稳定"
   - "证据可核查性不足" → "缺少可核对的分母"
4. Use contrast only when the contrast is real: "不是 A，而是 B" requires both sides to be evidenced.
5. Vary sentence length; one main claim per sentence; do not stack four comparisons in one sentence.
6. Prefer concrete subjects and verbs: "7 篇来源中，3 篇……" over "在证据结构层面呈现出……".
7. Keep citations adjacent to the claim they support; do not move them to the end of a paragraph as decoration.
8. Do not "improve" uncertainty into certainty. If the draft says "尚不能判定", keep it.

## Chinese academic register

- 一段一个判断；段首是主张，不是“本文要讨论……”。
- 少用“层面/维度/机制/路径/范式/结构性/系统性”等大词，除非后面有可检验的定义。
- 不用“值得注意的是/综上所述/首先其次最后/赋能/范式”等套话。
- 不把“没有差异”写成“无法比较”，也不把“无法比较”写成“没有差异”。
- 术语首次出现给中文解释；英文只保留必要术语。
- 结论句不要重复摘要原句；用更具体的边界或机制收束。

## Review rubric

Score language 0–10:
- 9–10: natural academic Chinese, claim-first, no template artifacts, all qualifications preserved.
- 7–8: clear and publishable, minor stiff sentences.
- 5–6: understandable but visibly template-driven, nominalized, or list-like.
- <5: reads as generated text or changes claim strength.

Do not reward decorative complexity. A simple, precise sentence is better than a formal-sounding one.
