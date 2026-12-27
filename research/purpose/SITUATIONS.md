# Open questions without a task list

The [spoken study](PROTOCOL.md) provides a known family of tasks to a writer. That design tests wording transfer. Here we want to know what happens if the writer can invent the problem as well. A pass requires an observable answer that changes when the facts change. A recognizably different topic can still lead to a familiar operation.

## Before looking at the questions

* [An independent local writer](situations.py) sees one setting and a common instruction in Korean. The instruction asks for an everyday question with a variable answer, solvable from the speaker's own observations. It provides no operations, example requests or app features. The researcher picked 16 settings. This selection favors things people can observe. It is neither a user survey nor a sample of arbitrary software.
* Use the first completion from Qwen3.5 2B Q4_K_M in each setting. Keep malformed questions, repeats and truncations. If interrupted, continue after the last complete record. Publish both file hashes before reading the sentences. Keep every request in the denominator. Any repeat within this set or of a previous question in the four 40-item sets, the free 12, notebook 24 or eight additional model requests is a miss after NFC normalization and deletion of non-letter and non-number characters.
* Freeze the browser planner and model runtime at `149ebe6dc4c781cc0ab6a832e041d105b36dbf8a`, and use `ba6218395df146db8ab94174786c2035478080f0` as the earlier browser comparison. Do not generate a program on any new sentence until requirements for each question and tests have been recorded in Git. The developer writes the requirements after seeing the questions, with knowledge of the product. An assessment error can bias both arms.
* Require at least two distinct observations or sets of input values. Identify values by visible role. Check the requested association and result after a change that would invalidate the earlier answer. A placeholder, a static answer, mere storage for a calculation, and missing outside knowledge or unsupported devices all fail. Keep an unsuitable or unanswerable question as a miss across all arms. Inspect passing programs for semantic errors and only subtract credit.
* Measure the two planners in a real browser with both the original text and the same synthetic recordings. Use the same timing convention and retention check as [the speech study](PROTOCOL.md#timing-and-gates). Do not combine these 16 with the earlier 40 or the legacy 16. Record all failures.
* In separate text-only experiments, run full generation and adaptive generation on each question in the [paired CPU setup](DECODER.md#reproduction). Use Qwen3 4B and Qwen3.5 0.8B with separate reports. Keep raw streams, retries and errors. Count a correct terminal program received by the worker in 2 s separately from median elapsed time on all 16. These clocks exclude audio, startup, rendering and testing. The two models differ from the writer, but all three belong to the same model family.
* Expose only the request to the generation path. No setting, grading code, speech metadata or layout instructions accompany it. Retests after inspecting results must be marked separately. This is an exploratory study without a target score. Do not substitute any result for the preregistered speech study.

```sh
work=$(mktemp -d)
python3 research/purpose/situations.py --dir "$work" --model "$WRITER"
python3 research/purpose/situations.py --dir "$work"
```

## Writer output before reading the questions

The independent writer completed one question per setting. The primary planner and model code had already been frozen in [the initial plan](https://github.com/goonbamm/realtime-genapp/commit/36a2e175083b7548be51142410f31af73e430983). At this point only the completion count and these SHA-256 values were inspected.

| File | SHA-256 |
| --- | --- |
| situations.attempts | `94d8d070530ab12cfa828fe032f6f665b665dd8ee774357f73d5300bc7f8db19` |
| situations.jsonl | `60ba2eefeaf29e06652664a9c36339226f855e21bd70259aaeed2402d90d25fb` |
