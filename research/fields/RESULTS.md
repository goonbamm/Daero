# First test of question-derived record books

[Offline desk](../../demo/Daero-fields.zip?raw=true) · [Frozen plan and source](https://github.com/goonbamm/realtime-genapp/tree/d2ba217648bdca1337d714cdfce4f3129da1159a/research/fields) · [Machine-readable results](../results/fields/summary.json) · [Reproduction](README.md)

## English questions with their tables withheld

**3,496 of 4,485** distinct eligible test questions produced a working app on the first attempt. The same-length nearest-example baseline passed **1,761**. The smaller, faster retrieval baseline was right on 76 items the learned planner missed. The learned planner was right on 1,811 that retrieval missed. Both passed 1,685 and both failed 913.

Start with all **15,878** [WikiSQL](https://github.com/salesforce/WikiSQL/tree/cffb423077756d04c1bac5bcd45167c86903fbcb) test questions. Before inference, 288 missed the form limits, 3,477 failed the column rules, 2,929 failed the value rules and 4,672 lacked uniquely alignable spans. The categories follow the order of checks. **4,512** passed admission. On these, including duplicates, the results were 3,521 learned and 1,780 retrieved. Remove 11 overlaps with earlier splits and 16 later occurrences of the same test wording. **28.25%** of the original test remains. Score only the declared task within this subset.

The original table is absent at inference. A prompt supplies field names and condition values. The output is an empty record book with a rule for matching and summarizing subsequently entered observations. COUNT counts matching complete rows. New observations are synthetic and numeric when needed. The edits exercise the generated rules. They do not verify historical facts or the exact data types of the underlying tables. No SQL executes. This is a separate task from the standard WikiSQL benchmark.

| Primary method | Passes | Successful state checks | Median | p95 |
| --- | ---: | ---: | ---: | ---: |
| Role models and constrained decoding | 3,496 / 4,485 (77.95%) | 38,626 | 3.355 ms | 7.182 ms |
| Nearest template with new words | 1,761 / 4,485 (39.26%) | 18,198 | 0.445 ms | 1.200 ms |

Warm Node 24.22.3 on an Intel Xeon Platinum 8573C. Each timing distribution includes all primary attempts in three passes, even wrong proposals and abstentions. Both predictors share the same decoder, surface checks, compiler and bounded interpreter. Model loading, index construction, speech, grading and rendering are excluded. The selected English models occupy 152,627 bytes. The retrieval implementation keeps a training index in memory.

| Novelty relative to eligible training annotations | Questions | Learned | Retrieved |
| --- | ---: | ---: | ---: |
| Masked form unseen | 2,391 | 1,618 | 413 |
| At least one unseen field | 615 | 408 | 161 |
| Every required field unseen | 191 | 128 | 49 |
| **Masked form and at least one field unseen** | **350** | **195 (55.71%)** | **37 (10.57%)** |

These rows overlap. The mask hides the required field and value spans. A new arrangement of words can still express a familiar computation, and the human target sometimes depends on schema information that the predictor never gets.

| Result | Questions | Learned | Retrieved |
| --- | ---: | ---: | ---: |
| Value list | 3,064 | 2,564 | 1,516 |
| Maximum | 273 | 183 | 35 |
| Minimum | 261 | 184 | 33 |
| Count | 503 | 356 | 131 |
| Sum | 184 | 77 | 15 |
| Average | 200 | 132 | 31 |

| Number of conditions | Questions | Learned | Retrieved |
| --- | ---: | ---: | ---: |
| One | 3,233 | 2,569 | 1,581 |
| Two | 1,053 | 794 | 172 |
| Three | 199 | 133 | 8 |

**Where it broke.** Value lists dominate the benchmark. Sum was weakest at 77/184. The learned planner missed 989 questions. In grading order, 13 produced no plan, 430 chose the wrong operation, 206 chose the wrong target and 340 missed one or more conditions. All 4,512 reference programs passed the interaction tests. A false positive with the wrong calculation can still look convincing. Verify the generated field names and the comparison sign before using a book.

**Browser check.** Chromium 156.0.8078.79 opened 100 fresh offline pages, one for each question in the frozen sample. It agreed with Node on the program digest and pass or failure **100/100**. **80/100** passed the visible interaction tests, including 852 state checks on those passes. Input handling took a median 13.4 ms and p95 27.3 ms. Through two animation-frame callbacks it took 25.0 ms and 42.1 ms. The page and its default example were loaded before timing. Two callbacks approximate an opportunity to paint. They do not measure display hardware.

The first test passed all six English targets in the [plan](PLAN.md). This includes a minimum coverage requirement and a stricter test on unfamiliar fields and phrasing. It provides no estimate for arbitrary app requests.

### How certain are the English percentages?

An **exploratory analysis added after the test** groups questions by their original table. There are 2,399 tables among the 4,485 primary questions and 239 among the 350 hard questions. Sampling whole tables with replacement 2,000 times gives these 95% percentile intervals. The difference uses paired predictions on the same resampled questions.

| Subset | Learned | Retrieved | Difference in percentage points |
| --- | ---: | ---: | ---: |
| Primary | 76.42–79.43% | 37.48–41.00% | +37.01 to +40.44 |
| Hard | 49.85–61.40% | 7.01–14.37% | +39.17 to +51.14 |

The hard point estimate clears 50%, but its lower interval reaches below 50%. Resampling does not address selection bias, repeated phrasings across different tables, ambiguous reference labels or transfer to real users. [Code and seed](clusters.js) · [Table membership codes](../results/fields/test-clusters.jsonl)

## Korean speech

The developer wrote these 40 new prompts before the freeze. Both arms heard identical synthetic audio, with the arm order reversed after each pair of requests. Only the draft policy changed. All text and live pages used the same offline desk. The final program checks and browser actions agreed on all 40 typed questions and 80 audio trials.

| Recognition | By speech end | By +250 ms | By +2 s | Final | Final passing state checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard | 10 | 14 | 19 | 20 | 225 |
| Extra draft endings | 13 | 22 | 23 | 23 | 262 |
| Newly correct / newly wrong | 5 / 2 | 10 / 2 | 5 / 1 | 4 / 1 | |

The draft path exceeded the 20-case early target and improved on standard at +250 ms. **The overall Korean goal was missed.** It needed 32 by +2 s and 32 on text. It produced 23 and 28. At speech end, **13 of 40** were already usable. Do not treat a successful draft later in the timeline as an instantaneous result.

| Group of 10 | Typed | Standard +250 ms | Draft +250 ms | Standard +2 s | Draft +2 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Equality | 9 | 7 | 7 | 6 | 7 |
| Threshold | 8 | 4 | 7 | 6 | 8 |
| Several conditions | 10 | 3 | 7 | 6 | 7 |
| Conversational | 1 | 0 | 1 | 1 | 1 |

In the final draft-policy outputs, six questions had no usable display, five picked the wrong target, four missed conditions and two picked the wrong reduction. Standard had two successful earlier readings that later disappeared. There were none with drafts. This count uses every recorded frame. The 40 recordings and two synthetic voices cannot establish the population error rate for natural microphones, accents or ambient noise.

For typed questions the two-frame proxy was 22.1 ms at the median and 45.6 ms at p95. In the audio trials the final recognition event through the last two frame callbacks arrived a median 1,811.6 ms after speech with standard and 1,752.6 ms with drafts. Among final successes only, the median first frame that stayed correct was 211.6 ms after speech with standard and 14.4 ms **before** speech end with drafts. Conditioning on success omits many failures. Use the fixed-time counts above to judge readiness.

### A concrete failure

“말린 꽃들 중에 품종이 장미인 건 평균 길이가 얼마나 될까?” asks for mean length where the variety is rose. The text model made an extra condition with “꽃” as a field and “말린” as its value. It would have silently hidden records for a reason the user never specified. Better recognition alone cannot fix that failure. Sometimes the labels themselves permit more than one interpretation. For “좌석이 통로인 승객 이름은?” the model chose “승객 이름” while the target was “이름”. We kept the strict failure.

## 한국어 요약

외부 영어 자료 15,878문항 중 항목명과 조건값이 드러나고 중복되지 않는 4,485개를 평가했습니다. 위키백과 표나 정답 열 이름은 입력으로 주지 않았습니다. **질문 한 문장으로 새 기록과 조회 규칙을 만들고, 입력값을 바꿔도 맞는지** 검사했습니다. 학습 모델은 3,496개, 유사 예시 검색은 1,761개를 통과했습니다. 처음 보는 문장 구조와 처음 보는 항목명이 함께 나온 350개에서는 각각 195개와 37개였습니다.

한국어 40개는 개발자가 쓴 별도 문장입니다. 같은 합성 음성을 사용해 중간 발화의 끝을 미리 해석하는 방법을 비교했습니다. 발화 종료 시점에는 10개에서 13개로, 250ms 안에는 14개에서 22개로, 2초 안에는 19개에서 23개로 늘었습니다. 250ms 목표 20개를 넘었지만 2초와 글 입력 목표인 32개에는 미달했습니다. 배경 설명이 섞인 일상 문장은 글로도 10개 중 1개만 통과했습니다.

## Audit the first run

[Per-question English results](../results/fields/test-text.jsonl) · [Browser checks](../results/fields/test-dom.jsonl) · [Korean text](../results/fields/test-ko.jsonl) · [Standard speech](../results/fields/test-standard.jsonl) · [Draft speech](../results/fields/test-drafts.jsonl)

```sh
npm run report:fields
# With the separately prepared raw data and locally synthesized WAVs
npm run report:fields -- --data="$W" --audio="$W/voice"
```

The first command checks the logs and their digests, recomputes the tables and intervals and reruns semantic and state checks against the Korean frame sources. The second also verifies each English case, both predictions, the reference program, table grouping and audio digests. The public English logs omit source questions, tables and application text. To repeat the independent browser measurements or regenerate group codes, follow [the instructions](README.md). The original timings describe the recorded run and will vary on replay.
