# Generating before the transcript is final

A partial transcript can persist while the speech recognizer waits for more audio. A resident browser model or an optional loopback GGUF worker can use part of that time. [The browser](../../public/anticipate-stream.js) starts at most one generation per utterance. It requires a likely sentence ending, a quiet interval in recognition updates and a request the browser cannot already solve. No result becomes visible during speculation. On exact confirmation, the normal program stream decoder validates every prefix and the final program. A text change aborts the stream. Manual edits and follow-up turns disable reuse. If the connection fails before any response byte arrives, the confirmed request can start a fresh generation once. A partial response, a model error or cancellation never triggers automatic regeneration. This mode is off by default.

## How much opportunity was there?

[Replay](ahead.js) uses the recognized utterance events from the first-set retest and the second and third prospective sets. It does not see the final wording when choosing a provisional request. The final transcript and audio duration are used only for scoring. It assumes a blank task context and no edits. The timing assumption is a timer firing exactly on its deadline. A loaded device can differ.

| Wait · ms | Require local miss | Would start | Exact through final | Exact by audio end | Median head start on final · ms |
| ---: | --- | ---: | ---: | ---: | ---: |
| 160 | no | 104 | 69 | 0 | 1128.9 |
| 160 | yes | 4 | 0 | 0 | — |
| 260 | no | 104 | 71 | 0 | 1028.9 |
| 260 | yes | 4 | 0 | 0 | — |
| 380 | no | 104 | 85 | 0 | 911.3 |
| 380 | yes | 4 | 0 | 0 | — |
| 500 | no | 103 | 86 | 0 | 792.4 |
| 500 | yes | 4 | 0 | 0 | — |

The rows without the local filter model a hypothetical workload where every user wants a new model-generated design. They ignore local support and capability checks, and provide a diagnostic upper bound on eligible input, without measuring whether a model would understand it. At 380 ms that counterfactual retained a potential match on 85 utterances. None was ready to *start* by actual speech end. With the normal local gate, four would have begun and every one of those transcripts changed. These are known browser-planner tasks with synthetic voices. **The traces provide no evidence of an end-to-end speedup.** The feature is experimental and remains off.

The local gate uses a 380 ms delay chosen after examining these logs. This gives the recognizer time to resolve final punctuation. A longer delay can reduce wasted work, but also reduces the time overlap. Timings in the table measure opportunities to start a request. They exclude network, model, UI and operator time.

## Run the checks

```sh
node research/purpose/ahead.js
node --test tests/anticipate-stream.test.js tests/server.test.js
node tests/ahead-browser.js
```

The Chromium test sends browser-recognition events through the UI and a delayed same-machine fixture through the actual generation endpoint. It checks that nothing is shown until confirmation, a pending response can be adopted, corrections replace a stale stream, the resulting UI can be edited, and cancellation reaches the worker. It uses neither an acoustic model nor a language model. See the [local server instructions](../../docs/model.md) for the opt-in and data handling.
