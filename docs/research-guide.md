# Daero experiments and examples

[Project home](../README.md) · [한국어](research-guide.ko.md) · [Offline demos](../demo/README.md) · [Research index](../research/README.md) · [SDK](sdk.md)

Follow a question from its first words to a working app. Each study specifies its test set and when timing begins. A short time to the first frame can include an incorrect app. An interaction test also checks the result after an edit.

| Explore | What to check |
| --- | --- |
| [Record books](#record-books) | Can the planner infer an unnamed field or a filter from a question? |
| [Arithmetic](#arithmetic) | Does a formula keep working when an input changes? |
| [Everyday goals](#everyday-goals) | Do edits survive revised speech recognition? |
| [Model generation](#when-the-model-designs-the-app) | How much time does a shorter description save? |
| [Open-source comparison](#open-source-comparison) | How do formats compare with the same model and task? |
| [Earlier speech studies](#earlier-speech-studies) | How often could someone use an app at speech end? |
| [Examples and rules](#examples-and-rules) | Can you teach an interaction from a few observations? |
| [Development](#development) | Which commands reproduce the studies? |

## Record books

The [offline Records lab](../demo/Daero-records-lab.zip?raw=true) lets you try a new Korean request, change a filter and save an independent HTML app. It uses a local classifier trained to find statistics and grouping cues. In a [separate 64-goal study](../research/scale/local/README.md#english) it passed 28 requests versus 9 for the released Flow Transformer. See [model size and training](../research/scale/width/README.md#english) and [what happens after deleting or undoing an entry](../research/scale/editing/README.md#english).

The [first-exposure study](../research/unseen/README.md) compares each frozen offline build with the same baseline. It separates Korean record questions, grouped analysis and open-ended local goals. See [the demo planner](sdk.md#the-demo-planner) and [an example with editable filters](media/composition.png).

The [earlier text study](../research/meaning/README.md) tested 40 new wordings from a local model. All 40 previously inspected questions passed on replay, but only one new question passed. Some generated questions dropped a necessary condition or ended early. None were excluded. In the [original speech study](../research/conversation/RESULTS.md) below, those 40 replay questions were still new.

**Korean example** · Choose **더 보기 → 비 오는 날**. Daero infers a weather filter and a step count from a question about rainy days. Check the suggested fields before using a generated book.

**[Try the main demo](../demo/Daero.zip?raw=true)** · Ask “What is the average depth where coating is amber and diameter is greater than 8?” Enter a few measurements and change the filter. The record book starts empty. Only the data you enter is used. You can also import [`realtime-genapp/records`](sdk.md#record-books). On a separate set, the [integration retest](../research/conversation/README.md) passed 39/40 previously seen Korean text prompts, with 24 ms median and 31 ms p95 to the second browser frame. On English WikiSQL, the main planner passed 3,318/4,485.

**[Compare 40 Korean requests](../demo/Daero-records.zip?raw=true)** · In the main app, standard speech recognition and early drafts passed 2 and 6 respectively by 250 ms after speech, and 9 and 10 by two seconds. Even the exact text passed only 18. Open **Daero-records.html** to see what changed and edit the programs. [Targets, misses and first logs](../research/conversation/RESULTS.md)

**[Try a question-derived record book](../demo/Daero-fields.zip?raw=true)** · Unzip and open `Daero-fields.html`. Ask “What is the average fermentation time where the cultivar is Avanta?” Try two values for Avanta and another variety. Change the filter and edit a record. The question supplies both field names. Only the records you enter supply the answer.

On [4,485 distinct eligible English questions](../research/fields/RESULTS.md) drawn from 15,878 WikiSQL test items, the new planner passed **3,496** editing tests. Nearest-example transfer passed **1,761**. The learned path took 3.36 ms at the median and 7.18 ms at p95 before display. On 40 separate Korean synthetic recordings, early drafts improved working apps **from 14 to 22 by +250 ms**, but only **23** worked by +2 s. Just 1 of 10 conversational requests passed even with typed input. [Scope and reproduction](../research/fields/README.md).

## Arithmetic

**[Try the arithmetic experiment](../demo/Daero-math.zip?raw=true)** · A small learner builds an editable calculator from a Korean word problem with two to six numbers. Try **음성 예시 재생** and edit a value before the recording ends. The browser generates formulas as the transcript arrives. [How it works and where it fails](../research/math/README.md).

[On the external DMath test](../research/math/RESULTS.md), 254 of 2,079 questions passed the arithmetic and deduplication filters. **199** first attempts survived input changes, compared with **104** for nearest-example retrieval. The model solved **5 of 15** with unseen formula structures. In 40 synthetic speech trials, **14** worked by speech end, **16** by +250 ms and **17** by +2 s. The everyday goals below use a separate sample.

**[Paired speech test](../research/math/EAR-RESULTS.md)** · On 40 newly synthesized recordings of previously evaluated text, a small model for numeric cues increased usable apps **from 15 to 31 by speech end, 16 to 31 by +250 ms, and 20 to 33 by +2 s**. This measures the Korean arithmetic path with local ASR. [Plan and reproduction](../research/math/EAR-PLAN.md).

[Inspect the 254 questions and 80 audio pairs](../demo/Daero-math-results.zip?raw=true). Select **음성 비교** to compare the two live timelines. The first 40 recordings are exposed retests. Select **글로 편집하기** to change quantities in the reference, retrieval and learned formulas.

The [main demo](../demo/Daero.zip?raw=true) recognizes these questions automatically. Choose **더 보기 → 컵 포장** or type “컵 8개씩 여섯 상자 중 5개가 깨졌다면 몇 개?” Change the box count from 6 to 7 and the answer goes from 43 to 51. [Use this planner in your app](sdk.md#optional-korean-word-problems).

## Everyday goals

[Study overview](../research/purpose/README.md) · [Goals and outcomes](../research/purpose/RESULTS.md)

Unzip [the demo](../demo/Daero.zip?raw=true), open **Daero.html** and select **예시 듣기** to hear three Korean examples. No microphone permission is needed. The lab plays synthetic speech and its recorded recognition events. The browser generates the app from those partial transcripts as they arrive. Return to **앱 만들기** to try your own text.

> 친구들이랑 여행 왔는데 누가 얼마를 냈는지 너무 헷갈려.

“I'm travelling with friends and I've lost track of who paid for what.” Add a non-payer, then record 138,000 and 15,000 for one friend and 72,000 for another. All three owe a share of 75,000. The first payer should receive 78,000.

![The live Korean demo showing a roster, three payments and a balanced settlement](media/purpose.jpg)

| Try a situation | Check the behavior |
| --- | --- |
| 냉장고에 있는 음식들이 자꾸 상해서 버리게 돼. | Enter groceries with dates out of order. The earliest expiry comes first. Mark one item used, then restore it. |
| 우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려. | Another carer cannot record the same pet, medication, date and dose slot twice. It compares manual entries in this tab. It gives no dosing advice. |
| 각 농장에 공통으로 있는 작물을 비교하고 싶어. | Record crops at two farms, then add a third. The intersection changes. Only farms present in the records count. |
| 집을 고르는데 월세는 낮고 면적은 넓었으면 좋겠어. | Add rents and areas for several homes. The table keeps the trade-offs. Uncheck rent to compare by area alone. Supports 2–4 directions and up to 10 candidates. |
| 공방별로 구운 접시 중 금이 간 비율이 가장 낮은 곳은? | Compare cracked plates by studio. With batches of 2 out of 2 and 0 out of 18, the studio rate is 10%. Follow up with **기록별 비율의 평균을 보여 줘** for the mean of both rates, 50%. The records stay in place. |
| 3분에 7장씩 인쇄하면 2시간 30분 동안 몇 장? | At 7 sheets every 3 minutes, the print job yields 350 sheets. Set the extra 30 minutes to zero to see 280. Change the batch size and time independently. |

The [phrase model](../scripts/signals.txt) identifies properties of a Korean request. A [planner](../public/purpose.js) binds names, fields, conditions, formulas and ordering. A [compiler](outline.md) writes controls and state transitions for the bounded interpreter. There is no need to register each combination. The recognizer covers a limited set of relationships. Check the units, inferred assumptions and output before relying on the result.

**On-device generation** · When the browser exposes a resident language model, enable **기기 AI로 보완** in the main demo. Goals the planner misses can then generate new rules in the browser. Korean requires an installed Korean-to-English translator. This option is off in the speech study. [Setup and scope](model.md) · [Alternate phrasings to try](../research/purpose/WORDING.md)

**Local AI experiment** · Try the [single-file hybrid lab](https://github.com/goonbamm/Daero/raw/refs/heads/experiments/open-fields/demo/Daero-Hybrid.zip) or review the [browser integration](https://github.com/goonbamm/Daero/tree/experiments/open-fields/examples/open-fields). It starts from a smaller rules engine. On a supported device you can enable local language-model generation with cancellation and reversible proposals. Korean needs a resident Korean-to-English translation pack. The speech results below do not use that optional model.

### Working interactions after speech

Chromium plays synthetic Korean speech in real time. Scripted edits must change the requested result and remain effective through recognition revisions. The clock includes early successes. It measures the scripted interaction, independent of human reaction time.

| Set of 40 synthetic utterances | By speech end | By +250 ms | By +2 s | Separate text | Legacy audio by +250 ms, of 16 |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.6 · first set | 8 | 8 | 8 | 8 | 14 |
| First attempt · first set | 27 | 28 | 28 | 28 | 15 |
| Retest after inspecting that set | 30 | 33 | 33 | 36 | 16 |
| v0.6 · replication | 3 | 3 | 3 | 3 | 14 |
| First attempt · replication | 19 | 20 | 23 | 22 | 16 |
| v0.6 · third wording set | 5 | 5 | 5 | 8 | 14 |
| First attempt · new wording of mostly familiar goals | 27 | 27 | 27 | 29 | 14 |
| v0.6 · final wording sample | 1 | 1 | 2 | 3 | 14 |
| Final validation · two duplicates counted as misses | **20** | **21** | **26** | **26** | **16** |

All four prospective tests reached **20 by +250 ms** and missed **32 by +2 s**. The 33 in the table is a retest on exposed prompts. The developer chose 40 task families. Assignments and wording within them were withheld. An independent local model wrote the requests. Speech trials used the browser planner and local ASR. There were no outside participants.

The [final validation](../research/purpose/VALIDATION.md) excluded two duplicates and five semantic errors from 33 automatic successes. A requested ceiling of 10,000 won, for instance, opened at 50,000 won. No further requests passed after two seconds. All 23 successful program structures had appeared in development. In the [offline viewer](../demo/Daero-purpose.zip?raw=true), select **최종 검증** and compare the actual app built from speech (**음성**) to the one generated from text (**글**).

All 21 structures in the replication's 23 successful programs were also present in the development examples. With just a setting and no assigned task, the first attempts solved 1 of 12 unrestricted requests and 0 of 24 notebook requests. On the new wordings, two of 27 successful structures were absent from the 81 development examples. The legacy set fell below the 15-case floor. A separate constructed test with explicit operations passed **39/40 typed requests**. All 39 structures were absent from the 161 reference prompts. Chromium checks compared 273 tables after edits.

After reading all four sets, we [replayed the same recordings on one revised build](../research/purpose/RETEST.md). It passed **36, 32, 33 and 32** by 250 ms and **36, 33, 35 and 37** by two seconds. Legacy speech passed 15/16 by 250 ms. Relative to each set’s first candidate, 41 cases gained a pass by two seconds and four lost one. These are regression results on exposed prompts. The original validation above remains the estimate for new wording in these task families.

[40 new wordings](../research/purpose/TRANSFER.md) · [40 operator combinations](../research/purpose/CROSSED.md)

A [separate feature test of rates and ratios](../research/purpose/RATIOS-RESULTS.md) passed 23 of 24 typed requests. Speech passed four by 250 ms, five by two seconds and six overall. The previous revision passed zero on both paths. The developer wrote these questions. Even [choosing among all recorded transcriptions with hindsight](../research/purpose/RATE-PATHS.md) covered only seven with this planner.

[Inspect each case](../demo/Daero-purpose.zip?raw=true) · [All outcomes](../research/purpose/RESULTS.md) · [Prospective criteria](../research/purpose/PROTOCOL.md) · [12 unrestricted settings](../research/purpose/OPEN.md) · [24 notebook prompts](../research/purpose/NOTEBOOK.md)

### When the model designs the app

Open **Daero-models.html** from the [offline model viewer](../demo/Daero-models.zip?raw=true). The first goal asks for peak foam height by yeast variety. Choose **검사 재현** to replay the checks. Moving back one step changes B’s maximum from 17 to 9. Switch to **직접 사용** for independent edits or **모델 출력** to inspect the generated text. Set a time budget to count correct programs returned within it. The file contains measured outputs and needs no model or network.

An optional selector tries a one-line design for likely formulas and observations. It sends other requests directly to the full generator. We [measured both approaches](../research/purpose/WORKER.md) on a warm local CPU. Each entry shows **behavioral passes and median response time** over all requests, including retries and errors.

| Model and workload | Full generation | Adaptive | Adaptive passes by 2 s |
| --- | ---: | ---: | ---: |
| Qwen3 4B · original 20 | 13 · 10.90 s | 13 · 12.38 s | 0 |
| Qwen3 4B · additional 8 | 1 · 9.85 s | 5 · 3.59 s | 0 |
| Qwen3.5 2B · original 20 | 4 · 5.27 s | 4 · 5.94 s | 0 |
| Qwen3.5 2B · additional 8 | 0 · 3.76 s | 0 · 5.09 s | 0 |
| Qwen3.5 0.8B · original 20 | 0 · 3.04 s | 0 · 2.71 s | 0 |
| Qwen3.5 0.8B · additional 8 | 0 · 2.64 s | 2 · 0.88 s | 2 |

The clock excludes speech recognition and rendering. Earlier failures on the eight goals informed the design. Compare times within each row. The historical 41.34-second experiment used different settings. Try [the optional worker](../research/purpose/DECODER.md#reproduction) with `GENLET_OUTLINE=adaptive`.

In [84 more paired attempts](../research/purpose/FOCUS-RESULTS.md), narrowing the grammar raised the 0.8B model from 2/8 to 4/8 working apps by two seconds. The 4B model went from 5/8 to 6/8, all over two seconds. Both 2B arms missed all eight. [Try the option](../research/purpose/FOCUS.md) with `GENLET_OUTLINE=focused`, or replay the comparisons in the [offline viewer](../demo/Daero-models.zip?raw=true).

In a [separate experiment with no task list](../research/purpose/SITUATIONS-RESULTS.md), the writer produced 15 questions with too little information. The sixteenth asked which lighting setting was most common. The two adaptive models passed in 7.97 s (4B) and 1.30 s (0.8B). The browser and full-generation arms failed. A single usable question cannot establish typical performance.

<details>
<summary>Earlier v0.6 results, reading-group video, savings and cafe examples</summary>

### v0.6 · A working interaction by 250 ms after speech

Chromium received real-time synthetic Korean speech. Automated edits had to work by the deadline and survive final recognition.

| Speech set | Matched baseline | v0.6 | Applied | New formulas |
| --- | ---: | ---: | ---: | ---: |
| Everyday development | 4/16 | **15/16** | 4/4 | 3/4 |
| Independent spatial measurement study | 0/8 | **5/8** | 2/4 | 3/4 |

The candidate kept all six historical successes. The last study tested transfer within everyday geometry and unit rates. Across 12 first attempts with evolving builds and new questions, the automated score was **13/96**, or **12/96** after excluding a result with unclear units. Both builds ran without external generation. These figures do not estimate performance on arbitrary app requests or the speed of a generative model.

[Offline comparison](../demo/Daero-sprint.zip?raw=true) · [All runs and misses](../research/sprint/RESULTS.md) · [Protocol](../research/sprint/PROTOCOL.md) · [Reproduction](../research/sprint/REPRODUCE.md)

**[Watch the 14-second demo](media/voice.mp4?raw=true)** · “I want to talk to a different partner each time our book club meets.” A first name is entered while the synthetic Korean voice is still speaking. The browser pairs four readers over three rounds, covering all six pairs exactly once. [Recording details and automated actions](../research/goals/README.md#record-the-reading-group-demo)

> I want to finish a 360 page novel in 12 days.

Enter 30 pages and press **Record**. The remaining work falls to 330. Set the days left to 11 and the daily target returns to 30. The request supplied two numbers. Daero inferred that you might want a log, an undoable action and a running target.

![Daero running offline in Korean, after saving 45,000 towards a 450,000 goal over 90 days](media/goals.jpg)

> Which cafe has the shortest average wait time?

Daero infers a text field for the cafe, a numeric field for each wait, an action to log a visit, and a ranked table. Record 12 at Neuti, 15 at Pado and 20 at Neuti. Pado takes the lead as Neuti's average reaches 16. The results use your entries. No live data is fetched.

![Ranking two cafes in the Korean version after three visits](media/questions.jpg)

</details>

## Open-source comparison

**[48 new requests](../research/comparison/six/README.md#english).** In a warm CPU test, Daero program passed 41/48 by 30 seconds, OpenUI Lang 40/48, json-render and A2UI Lit each 0/48. The clock includes generating the answer and verifying a first edit. Later checks must pass too. [Explore the raw replies offline](../demo/Daero-calculator-benchmark.zip?raw=true) or [reproduce the experiment](../research/comparison/six/REPRODUCE.md).

The character filter excluded four OpenUI answers that passed unchanged in a separate [label check](../research/comparison/six/README.md#문법-검사에-따른-차이). That brings OpenUI to **44 final passes** against Daero's **42**. Those four answers lack original edit times.

A [check of every excluded reply](../research/comparison/json-audit/README.md#english) also raised A2UI to 29 final passes. The [timing analysis](../research/comparison/latency/README.md#english) bounds the missing observations using generation times. The [formula analysis](../research/comparison/equivalence/README.md#english) checks arithmetic independently of the displayed labels.

### Earlier five-prompt pilot

One Qwen3 4B model generated five Korean calculators in each format, rotating the order. We requested two numeric inputs and one output. The model inferred the fields and calculation. We disabled the browser planner and exercised all 25 raw responses in their respective browser runtimes. **These times measure model generation only.**

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero outline | 3/5 | 4/5 | 4/5 | 3.32 s | 16.97 s | 25 |
| Daero program | 4/5 | 5/5 | 5/5 | 3.65 s | 21.75 s | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35 s | 23.41 s | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04 s | 60.40 s | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21 s | 92.31 s | 166 |

We checked the requested input order, then entry by label even if reversed, then initial values and changing one field at a time. The outline reduced median completion by 4.78 seconds vs. the full program. The model put spaces in its identifiers for the swim task, costing the outline an extra failure. Five questions on one CPU cannot establish an overall ranking.

[Study design and raw data](../research/comparison/FIVE.md) · [Scope and rendering measurements](../research/comparison/README.md)

### Earlier four-format study

We asked the same CPU Qwen3 4B model for four Korean calculators per format. The instructions specified two inputs and one result. The model inferred the labels and arithmetic. **These times measure model output.** Separate offline browser runs tested each original response with four input combinations using the actual runtimes.

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero | 3/4 | 4/4 | 4/4 | 2.41 s | 22.79 s | 42 |
| OpenUI Lang | 3/4 | 4/4 | 4/4 | 2.52 s | 25.79 s | 46.5 |
| json-render | 2/4 | 3/4 | 3/4 | 2.85 s | 77.72 s | 123 |
| A2UI · Lit | 2/4 | 3/4 | 3/4 | 3.54 s | 89.72 s | 166.5 |

“Ordered” uses the requested field order. The secondary “By label” check allows reversed fields if their labels and behavior match. The next column also checks both initial values and single-field updates. Daero's local planner was disabled. Four tasks cannot establish overall or voice performance.

[Scope, renderer timings and reproduction](../research/comparison/README.md) · [Inspect the outputs offline](../demo/Daero-compare.zip?raw=true) · [한국어 비교표](comparison.md)

## Earlier speech studies

**Earlier experiment with optional model generation.** We tested [16 everyday goals in speech and text](../research/goals/README.md#everyday-goals-in-speech-and-text). Six spoken requests worked by speech end. The same nine passed the automated tests in each mode, including one with a wrong interpretation. Counting that case as a failure, 7/16 written and 6/16 spoken requests worked within 250 ms. All six spoken successes were familiar goals (6/8). Applied calculations (0/4) and new formulas (0/4) missed this deadline. Inferring the original price from a discount and sale price took 52.45 s after speech.

**It depends on the goal.** Small models in the browser infer relations, numerical roles, measurements, comparisons and records. A solver uses the quantities in the utterance, fills in missing inputs and constructs a program for a [bounded interpreter](program.md). The number of resources, their names and paths between units can come from the user. An optional server can generate a single equation, a [data outline](model.md) or a full program if local inference declines.

The speed comes from moving useful inference into the browser and starting on partial speech. The vocabulary of the local models and solvers is finite. Free-form generation can still take tens of seconds and produce a plausible but wrong answer.

| Experiment | Passed | Passed by the time shown |
| --- | ---: | ---: |
| 20 requests that previously took a 4B CPU model 41.34 s to finish at the median, **after development** | 20/20 | 20 within 100 ms |
| 24 new goals, first attempt | 18/24 | 10 within 250 ms |
| Same 24, after revisions | 21/24 | 19 within 250 ms |
| Last 20 goals, force full 4B generation in the same interface | 5/20 | 0 within 250 ms |
| Last 20 new goals, first attempt | 9/20 | 8 within 250 ms |
| Same 20, after revisions | 14/20 | 13 within 250 ms |
| 16 synthetic Korean utterances, first attempt | 8/16 | 5 before speech ended |
| Same clips, after revisions and conditional recognition retry | 16/16 | 15 before speech ended |
| Same 16 requests, two other synthesized voices | 15/16 | 14 before speech ended |
| 16 new comparison questions, first attempt | 11/16 | 11 within 250 ms |
| Korean subset of those questions, synthesized speech | 4/8 | 3 before speech ended |

The old 4B run passed 9/20 behavioral probes. On those **seen** requests, the new warm browser-only run took a median **46.3 ms** through an actual interaction, p95 **82.7 ms**. These are different procedures. The new text sets and speech clips give a better picture of transfer. For the same last 20 prompts, time to stop including failures was 42.45 s at the median with full generation, 8.32 s on the first mixed attempt and 36.2 ms after revisions. Even then the p95 was 43.89 s. One of the revised speech trials took an extra 8.51 s. With different voices, one clip took an extra 9.05 s and a missed sales cue led to a wrong app. These small author-written tests exclude setup and use synthesized speech. We have no estimate for arbitrary users or human voices.

In the [comparison study](../research/questions/README.md) the 11 passing cases on new text took a median **61.3 ms** through verification. Failures include inferring a day-of-week field from two named days, losing a word in “charging speed” and mishearing the grouping cue in Korean speech.

[Inspect the data, methods, failure cases and prior work](../research/goals/README.md) or [download the offline trial reader](../demo/Daero-goals.zip?raw=true). Scrub to the end of speech, switch between versions of a trial and change values in the resulting program.

**Can you start before the last adjective?** Some Korean questions identify the fields before saying “highest” or “lowest.” Daero accepts entries and shows both extremes while waiting for the direction. In a [separate 12-clip test](../research/questions/README.md#can-a-person-do-useful-work-before-the-last-word), three recorded values survived from speech end through the final revision in 8/12 cases, up from 1/12. Final rankings passed in 7/12, down from 8/12. The revised run verified those seven rankings a median 443 ms after speech ended.

An [optional Korean speech experiment](../research/questions/README.md#can-we-hear-the-order-sooner) checked the most recent syllables while the primary recognizer waited for more sound. It verified six rankings by speech end and eight within 250 ms on those clips. With **12 new questions and four other synthetic voices**, both settings verified only one by speech end and two in total. Recognizing the wrong noun can defeat a fast planner.

After inspecting the misses, we separated Korean superlatives from field names and tried [scoring two complete transcripts](../research/questions/README.md#choosing-between-complete-transcripts). On the same recordings the later set went from two passes to five, two by speech end and four within 250 ms. The earlier set went from eight passes to seven. Recognition varied even on the same audio.

## Examples and rules

[Download Daero.zip](../demo/Daero.zip?raw=true), extract it and open `Daero.html`. The compiler, interpreter, exporter and speech replay lab work offline. To use the microphone, your browser may require a local web server. For source checkout use Node.js 22 or newer. The default demo needs no npm install or API key.

```sh
git clone https://github.com/goonbamm/Daero.git
cd Daero
npm start
```

Open [the playground](http://127.0.0.1:3000). The interface is in Korean. Switch the speech selector to **English** if needed. Type to preview, Enter to commit, Shift+Enter for a newline or Escape to cancel.

| Goal | What to try |
| --- | --- |
| `We want to raise $850 for a community mural.` | Change the amount and press Deposit twice. |
| `I want to see if my lap times are improving.` | Record several measurements, then remove one from the history. |
| `How many costumes can I sew before I run out of either fabric or zippers?` | Change one constraint at a time and try making a costume. |
| `Distribute $375 by points.` | Add names and weights. Change the total and check the shares. |

The offline file carries the trained browser models. [Server generation](model.md) and [local speech recognition](../examples/voice/README.md) require separate weights. Click the timing badge after speaking through the optional server or local Python adapter to compare the final controls with the last detected sound. Noise can distort this estimate. The display cannot verify correctness.

### Infer a new control from examples

> Press Pulse to change spark from 1 to 3, 3 to 7, 7 to 15

From these transitions Daero proposes `spark * 2 + 1`. Press **Pulse** four times. You should see 31, a value you never supplied. Continue with a second request.

> Press Cool to subtract 4 from spark. When spark is at least 20 show Hot

The new button starts from the current state. Press it three times and the warning disappears at 19. Treat the inferred formula as a hypothesis. Check it on an example you held back.

![A browser builds this behavior from examples in Korean and keeps the value 31 when a cooling rule is added](media/generation.gif)

*Real browser actions paced for reading. See the [timing data](../research/results/program-browser.json) for latency.*

| Try this | Check the behavior |
| --- | --- |
| `Glass: Start with 26 sand and zero beads. Press Melt to spend 4 sand and add 2 to beads. Show Revenue = beads * 7` | Press twice. You have 18 sand and revenue of 28. |
| `Mirror: Click the canvas to set east and north. Draw a blue circle at east north with radius 6. Draw a red circle at 100-east north with radius 3` | Tap to move two reflected points. Try changing the expression. |
| `Swatches: Enter red and blue. Show gap as the difference of red and blue` | Both inputs change the result. |
| `Signal: Press Next to change stateName from idle to armed, armed to active, active to idle` | Three presses take you back to idle. |
| `Press Hop to change east and north from 2 and 3 to 3 and 5 to 5 and 8 to 8 and 13 to 13 and 21` | Set east to 7 and north to 19. Hop now gives 19 and 26, then 26 and 45. |
| `Cables: 5 by 5 grid. Toggle diagonals on click` | Press the center. Nine cells change together. |

Use **규칙** to inspect the generated rules, change them and try the revision in an isolated preview. Choose **앱에 적용** to apply it. **명세 → HTML 저장** downloads the app with its initial values. The export omits data entered into the running app.

Daero has a small Korean and English compiler, an arithmetic search over examples, a transition-table compiler and an optional [streaming model adapter](model.md). If you describe something outside the local language, a model can attempt a new program. See the [language and limits](program.md).

## Earlier experiments with explicit behavior (v0.3)

We checked the old release and new compiler in the same warm Chromium process. The clock starts at a text input event. The program tests change names, numbers and expressions within supported sentence patterns. Each test changes a value or presses a control, then checks a result.

| Condition | Trials | Median to enabled control | p95 | Median to second animation frame |
| --- | ---: | ---: | ---: | ---: |
| v0.2 catalog | 140 | 5.4 ms | 8.8 ms | 33.1 ms |
| v0.3 catalog | 140 | 5.3 ms | 9.4 ms | 33.2 ms |
| Newly compiled programs | 140 | 7.0 ms | 14.6 ms | 32.5 ms |

**140/140 generated programs** passed the interaction check. This is a small synthetic timing study. It excludes page load, speech recognition and inference. The first request in a cold tab can take longer.

We also sampled **120 unknown systems of two or three simultaneous updates** with random coefficients. We showed only a short sequence of values. Daero inferred 107, each correct on two new starting states, at a median 7.6 ms to an enabled button. It deferred 13. In a separate simulation, asking for one or two more transitions recovered those 13. All were generated from affine functions. [Details](../research/generation/README.md#coupled-updates)

For **20 free-form requests** outside the local grammar, a grammar-guided 4B CPU model produced 16 runnable programs and **9 passed behavioral probes**. Median first control was 13.0 s among the 19 streams that had one. Median completion was 41.3 s. In a separate test of explicit instructions using 16 synthetic speech clips, 13 browser interactions were correct, one was wrong and two were declined. These experiments do not establish accuracy for arbitrary apps or human speech.

[Methods, attempts and failure cases](../research/generation/README.md) · [Korean research notes](generation.md)

**[Try the experiments offline](../demo/Daero-study.zip?raw=true).** Extract the ZIP and open `Daero-study.html` or build it with `npm ci` and `npm run study`. The reader shows each recorded draft, the model's raw output and the last valid program. You can interact with the result, including programs that failed a test. These recordings belong only to the reader.

## More ways to use Daero

The original seven tools remain available under **더 보기**. Try `10 minute timer and a notepad`, start the timer, write a note and request `add a checklist`. [The replay lab](http://127.0.0.1:3000/#lab) compares intermediate recognition events with waiting for the final transcript.

<details>
<summary>Built-in tools and custom Markdown recipes</summary>

### Compose an app

| Request | What it builds |
| --- | --- |
| `독서 모드` or `reading mode` | A 20-minute timer and a notepad. Try `read for 45 minutes` to set a different duration |
| `여행 가계부` or `travel budget` | A [trip ledger](media/ledger.jpg) with a live total shared by a bill splitter. Try `travel budget for six people` |
| `주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원` | Three editable numbers and a computed order total |
| `Cost calculator: Price 45 * Qty 3 * (1 - Discount 10%)` | An editable calculator with operator precedence and percentages |
| `Run tracker: Date, Route, Distance(km), Time(min)` | A custom form and table with numeric column totals |
| `장보기 체크리스트: 우유, 달걀, 빵` | A checklist with three initial items |
| `counter for eight glasses of water` | A goal and progress counter |

### Teach the playground a phrase

1. Commit `10 minute timer and notes` and open **명세 → 레시피 만들기**.
2. Replace the selected recipe name with `retro for {minutes} minutes`. Keep the two hash marks at the start. Press **이 탭에 적용**.
3. Enter `retro for 35 minutes`. Change 35 to 15. The timer duration comes from the phrase. The notes stay editable.

Personal recipes last until you close or refresh the tab. **가이드 → 내 레시피 편집** lets you copy the Markdown, paste other recipes or clear them. Adding a name does not upload your recipes. See [model privacy](../SECURITY.md) before enabling inference.

</details>

## Embed it

Install Daero from GitHub in a project that supports ES modules and CSS imports.

```sh
npm install "github:goonbamm/Daero"
```

```js
import { mount } from 'realtime-genapp/browser'
import 'realtime-genapp/widgets.css'

const { session, destroy } = mount(document.querySelector('#app'), { language: 'en' })
const turn = session.begin()
turn.preview('ten minutes')                 // wait for evidence
turn.preview('ten minute timer')            // render a working control
turn.commit('ten minute timer and notes')   // preserve the timer, add a notepad
// Call destroy() when unmounting.
```

Use `createSession` from `realtime-genapp` for a [headless integration](../examples/headless.js). Supply full replacement hypotheses, including corrections. Callbacks from superseded turns return `null`. The [SDK guide](sdk.md) covers streaming, custom planners, the record grammar and the state boundary.

<details>
<summary>Earlier experiments with the seven tools</summary>

![Synthetic speech replay from the original lab](media/replay.gif)

**Measuring actual audio processing changes the answer.** We fed 52 synthetic utterances through a Chromium MediaStream, a local Vosk recognizer and the UI. Of 40 app requests the final result was exact for 29, wrong for two timer settings and declined for nine. All 12 distractors were declined. The first requested change was ready before final recognition on all 29 successes, with a **median lead of 837 ms**. Only eight were ready before speech ended.

In five separate, illustrative trials Playwright actually clicked a generated control before the final recognition callback. All five actions survived the update. The larger sample measured enabled controls. Neither experiment used human microphone recordings. [Raw timing and reproduction](../research/voice/README.md).

### How much earlier could a preview appear on the audio timeline?

We decoded the same 52 utterances offline and replayed each transcript under four policies using timestamps from the audio. All four policies solved 31 of 40 requests, declined nine and rejected all 12 distractors. Applying a few intent and argument checks before displaying a guess cut total incorrect preview exposure from **11.76 to 6.00 seconds**. Immediate display and intent checks each produced 22 stable previews before speech ended.

| Preview policy | Correct before speech ended, out of 40 requests | Traces with incorrect previews, out of 52 | Median lead over waiting for the final transcript¹ |
| --- | ---: | ---: | ---: |
| Final only | 0 | 0 | 0 ms |
| Every recognized guess | 22 | 11 | 1,440 ms |
| Two distinct agreeing guesses | 12 | 8 | 720 ms |
| Intent and argument checks | 22 | 6 | 1,243 ms |

¹ Among the 31 final exact matches. A lead uses audio timeline timestamps. It excludes device computation and screen painting. The first correct changed control must stay correct through the end. Nine missed requests remain in the table denominator. We refined number parsing after inspecting failures. These are small synthetic experiments, with no human speech or user study. [Methods, raw traces and limitations](../research/README.md).

### Is a shorter language enough?

Across 24 reference apps the compact representation reduced o200k_base output tokens from 482 to 302. In [104 local model trials](../research/model/README.md), Qwen3 0.6B on CPU matched only 5/26 targets as objects and 4/26 as tuples. Reusing the fixed system prefix reduced median time to first text for objects from 11.79 s to 1.64 s in this environment. The exact-match counts stayed the same. That is why Daero's default path uses local rules, with optional model streaming for experimentation.

</details>

## Development

```sh
npm test                     # Node tests only
npm ci
npx playwright install chromium
npm run check                # tests, types, fixtures, replay, token counts, build, browser checks
npm run report               # inspect recorded browser and local model results
npm run report:goals         # goal inference, mixed generation and speech outcomes
npm run train                # rebuild local weights from authored phrases
npm run bench                # DOM and animation-frame timing, no speech or inference
npm run bench:program        # generated programs with action checks
npm run bench:dynamics       # new simultaneous updates from observations
npm run build                # portable playground at dist/index.html
npm run study                # standalone readers for recorded generation trials
npm run check:demo           # verify the GitHub ZIP files with Python 3
```

You can set `CHROMIUM_PATH` to an installed Chromium binary. Run `npm run recipes` after changing [recipes.md](../recipes.md). No hosted model is used by the test suite.

## Boundaries

- Programs run in a bounded interpreter with no JavaScript evaluation. A surface may contain a program and one of each of the seven built-in tools. The compiler can miss or misread a request.
- Microphone input depends on browser support and permissions. A browser may send audio to its recognition provider. Text and the replay lab work without speech services. For on-device speech, see the [local Vosk or Zipformer adapter](../examples/voice/README.md).
- [Optional models](model.md) run on the configured server or via a Chat Completions endpoint. The server-side GGUF worker receives unrecognized submitted prompts automatically. Early speech prefill is opt-in. The API provider receives a prompt only on an explicit AI request. Editing can include the previous program definition and its initial values.
- The demo keeps data in the tab. Refreshing clears live inputs. Bookmarks and exported files carry the initial specification and can expose its values. Use synthetic examples when reporting issues.
- The viewer has no external action primitives. See [security notes](../SECURITY.md) and [how to contribute](../CONTRIBUTING.md).
