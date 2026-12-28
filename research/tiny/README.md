# Daero · experimental program language model

[한국어](#한국어) · [Protocol](PLAN.md) · [Training log](training.txt) · [Decoder](../../public/tiny.js)

This experiment asks if a small model trained from scratch can rescue requests the existing planner declines. The [frozen candidate](https://github.com/goonbamm/Daero/commit/01ac4f9) uses the ordinary planner first. On a miss it runs a conditional autoregressive GRU locally. The original renderer, styles and VM are unchanged. The language model has no access to the DOM and emits Daero program tokens only. Standard builds leave this experiment out.

## What happened on unseen requests?

[Download the experimental build](Daero-tiny.zip?raw=true) · [Question-level decisions](assessment.md) · [Reproduce](replay.md)

| First try on the same 24 requests | Existing planner | Planner + GRU |
| --- | ---: | ---: |
| Verified behavior | 6/24 | 7/24 |
| Median time to second frame | 66.15 ms | 77.50 ms |
| p95 | 126.8 ms | 117.0 ms |
| Median page setup via Playwright setContent | 916.9 ms | 1,065.0 ms |

A separate local Qwen model authored the requests after the code freeze. All 24 were retained. None matched a complete normalized request in training or 980 checked development files. Many asked for notes, several were ambiguous or impossible, and there was no human validation. Each arm had 48 fresh page measurements in Chromium 156 with alternating order. Timing includes incorrect apps and excludes startup and speech. The median of paired differences was +1.65 ms. The difference between the arm medians was +11.35 ms, over the 5 ms margin. The p95 delta was −9.8 ms. These estimates are noisy. The CSS hashes matched, with no page errors or document overflow at 360 px in 96 trials.

Only three requests reached a displayed GRU proposal. One recovered a building-name list. Two were wrong. The original six successes were preserved. In the untimed model-only diagnostic, 3/24 met the minimum behavior in the VM. All six accepted outputs exactly matched training programs, including three identical successful lists. **This experiment does not demonstrate new program synthesis on free requests.** Keep the candidate opt-in.

## Try it

Use Node 22 or later. From the repository root run

```sh
npm ci
node scripts/build.js --tiny
node research/tiny/check.mjs
```

Open `dist/Daero-tiny.html`. Try the development request “외워야 하는 단어가 많아서 스스로 퀴즈를 내 보고 싶어”. Press Enter. Look for **실험 모델 · 결과 확인**. Add a question and an answer, then reveal the answer. **생성 과정** shows the generated code. This demonstration was used during development and earns no test credit.

## Model card

| Property | Measurement |
| --- | --- |
| Base checkpoint | None, seed 728 |
| Training data | [17,696 synthetic pairs](data.py), 17,247 distinct prompts, 338 distinct target programs |
| Encoder | Sum of character bigram and trigram embeddings, 8,358 × 48, tanh |
| Decoder | 32-dimensional output embeddings, one 64-unit GRU, 185 output tokens including BOS and EOS |
| Stored scalars | 447,161 including 401,184 input embedding entries |
| Deployment | Symmetric signed int8 per tensor, eight scales, decoded to float32 for CPU inference |
| Weight module | 691,412 bytes including token strings and Base64 |
| Standalone HTML | 3,693,310 → 4,455,536 bytes |
| Training | 1,901 AdamW steps, batch 48, learning rate 0.009 then 0.003, three CPU threads, 136.4 s for the final training loop |

The model estimates the next program token given the preceding tokens and the same input vector at every step. Training uses teacher forcing and cross entropy. Each batch samples 30 programs uniformly over the full set and 18 from the original 46 programs. An earlier 46-program prototype was superseded before testing. The [log](training.txt) gives step, elapsed seconds, training loss and exact teacher-forced sequences in that batch. These are training diagnostics.

Greedy inference stops at EOS or rejects after 96 steps. Any token below probability 0.65 rejects the proposal. This threshold is a heuristic, not calibrated confidence. The bounded VM validates syntax and the initial view. It cannot verify the meaning. The encoder drops punctuation and Latin letters. There is no copying mechanism for arbitrary field names, numbers or strings. The decoder can recombine tokens, but training covers a narrow set of functions and a plausible program can solve the wrong problem. Existing incorrect proposals bypass this fallback.

## Reproduce training

Use Python 3.12, PyTorch 2.8.0 CPU and NumPy 2.5.5. No pretrained checkpoint or external training corpus is required. The exact bytes can depend on CPU and library versions. Train to a separate path to preserve the tested weights.

```sh
python research/tiny/train.py /tmp/retrained.js
sha256sum /tmp/retrained.js public/tiny-weights.js
```

The shipped weight file has SHA-256 `0718c3701f56ef8a9756121cddebbec2a79ec50c92db6531d409184731503d17`. Two developer probes exclude the combination of sum and maximum for temperature and reading volume during training. Both generate working sums and maxima for 9 and 4. The temperature app adds an unsolicited minimum. Neither case is part of the free-request score.

## 한국어

일반 설계기가 거절한 한국어 요청에 한해 작은 언어 모델이 Daero 코드를 한 토큰씩 작성합니다. 모델의 입력은 글자 두세 개 단위의 특징을 합친 벡터입니다. 출력은 기존 실행기가 검사하고 같은 UI로 그립니다. 새 모델은 실험용 HTML에서만 켜집니다. 라이브 데모와 기본 SDK에는 적용하지 않았습니다.

위 명령으로 빌드한 뒤 `dist/Daero-tiny.html`을 여세요. “외워야 하는 단어가 많아서 스스로 퀴즈를 내 보고 싶어”라고 입력하고 Enter를 누르면 복습 카드를 만들 수 있습니다. 문제와 정답을 추가하고 **확인**을 누르세요. 이 문장은 개발 예제입니다.

## 새 요청 24개에서의 결과

[실험용 ZIP](Daero-tiny.zip?raw=true) · [문항별 결과와 실패 이유](assessment.md) · [측정 원본](runs.jsonl) · [재현](replay.md)

기준 버전 `ef913a2`와 모델을 추가한 버전 `01ac4f9`를 고정한 뒤 별도 Qwen 모델이 작성한 요청 24개 전부를 사용했습니다. 학습 문장과 고정한 개발 자료 980개 파일에서 정규화한 요청 전체와 일치한 경우는 0건입니다. 의미가 비슷한 요청까지 배제할 수는 없습니다. 메모 요청이 많고 일부 문장은 목적이 불명확합니다.

| 같은 24개 요청 | 기존 | 기존 + 언어 모델 |
| --- | ---: | ---: |
| 첫 시도 동작 통과 | 6/24 | 7/24 |
| 화면 시간 중앙값 | 66.15 ms | 77.50 ms |
| 화면 시간 p95 | 126.8 ms | 117.0 ms |
| 브라우저에 HTML을 넣고 로드하는 시간 중앙값 | 916.9 ms | 1,065.0 ms |

각 요청마다 새 페이지에서 두 버전을 각각 두 번, 번갈아 실행했습니다. 입력과 제출부터 두 번째 화면 갱신까지 측정했습니다. 오답도 포함했고 페이지 로드와 마이크 시간은 제외했습니다. 같은 문항의 대응 측정값끼리 뺀 차이의 중앙값은 +1.65 ms였습니다. 두 버전의 중앙값을 비교하면 +11.35 ms로 사전에 정한 5 ms 여유를 넘었습니다. p95는 9.8 ms 줄었습니다. 96회 측정에서 CSS가 같았고 360 px 가로 넘침과 페이지 오류는 없었습니다.

447,161개 파라미터를 처음부터 학습했습니다. 17,696쌍의 합성 데이터에는 서로 다른 요청 17,247개와 목표 프로그램 338개가 들어 있습니다. 새 모델이 추가로 제안한 앱 3개 중 건물 이름 목록 1개만 통과했습니다. 기존 설계기 없이 실행한 별도 진단에서는 3/24가 최소 동작을 충족했습니다. 모델 단독으로 출력한 프로그램 6개 모두 학습 코드와 정확히 같았습니다. 이번 자유 요청 실험에서 새로운 구조의 앱을 만들어 냈다는 근거는 없습니다.
