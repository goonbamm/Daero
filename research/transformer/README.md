# Daero · Pointer Transformer

[한국어](#한국어) · [Offline experiment](Daero-transformer.zip?raw=true) · [Test plan](PLAN.md) · [First-attempt decisions](assessment.md) · [Reproduction](#reproduce)

**Can a small model compose an app it has never seen from a goal alone?** On the primary test, none of the three systems solved a complete request. On simpler requests the Transformer helped, but its successful programs used structures and logic seen in training. It did execute unseen combinations when the user explicitly named the operations. The published app and Pages demo remain unchanged.

## Three builds, same requests

| Test | Daero [ef913a2](https://github.com/goonbamm/Daero/commit/ef913a2) | + [GRU](../tiny/README.md) | + Transformer |
| --- | ---: | ---: | ---: |
| [24 fresh goals](goals.json), all required behavior | 0/24 | 0/24 | 0/24 |
| First attempts that displayed an app | 17 | 20 | 21 |
| Input through synchronous submission, median | 36.3 ms | 42.9 ms | 52.2 ms |
| Second frame, median | 50.20 ms | 54.45 ms | 68.70 ms |
| Second frame, p95 | 103.0 ms | 114.3 ms | 119.3 ms |
| Page load, median | 391.9 ms | 451.6 ms | 433.8 ms |
| Standalone HTML, bytes | 3,693,310 | 4,455,536 | 4,086,057 |

Two independent AI authors, given no project files, history, example requests or operation list, wrote 12 Korean goals each after [the freeze](https://github.com/goonbamm/Daero/commit/4405392). We [committed every goal and action scenario](https://github.com/goonbamm/Daero/commit/ed2cc98) before evaluation. The authors converged on compound requests with some repeated themes. All 24 stayed in. This small synthetic sample cannot estimate real-world success rates. Full normalized strings had zero matches among the two generated training corpora or [1,026 tracked text files](overlap.json). Similar problems or phrases can still overlap.

All three builds missed essential steps. For example, the table tennis request needed service changes at deuce and a two-point winning margin. Two score counters or a table of scores do not implement those rules. See [the manual decisions](assessment.md) and [captured screens and programs](runs.jsonl). An absent required input or operation ruled out a pass without needing to play the full scenario. Of 11 accepted standalone Transformer suggestions, five reached the UI. None solved its goal. [Each source](predictions.json) is available for review.

The speed gate failed. Relative to the original, C added **18.5 ms** at the median and **16.3 ms** at p95, above the predeclared +5/+10 ms margins. Median paired difference was +17.6 ms. [Chromium 156](summary.json) loaded a new document per trial, rotated the order and measured two visits per goal and arm. Times include errors and declines, exclude load, speech recognition and network generation, and end at the second animation frame. They are a rendering proxy, not time to a correct app. All 144 trials had identical inline styles, no page errors or page overflow at 1280 and 360 px, and consistent outputs across repeats. These checks do not measure aesthetic quality.

## Two separate diagnostics

| Additional evaluation | Daero | + GRU | + Transformer |
| --- | ---: | ---: | ---: |
| [12 short goals](short.json), working behavior | 3/12 | 4/12 | 6/12 |
| Same goals, excluding a malformed label | 3/12 | 4/12 | 5/12 |
| Short goals, median / p95 | 37.25 / 83.3 ms | 35.35 / 59.9 ms | 35.75 / 66.8 ms |
| [12 withheld operation pairs](controlled.json), integrated behavior | 1/12 | 1/12 | 5/12 |

**Short goals.** We added this exploratory set [after seeing the primary questions](SUPPLEMENT.md). A third isolated author wrote single-purpose requests. [Interaction traces](short-actions.json) check changed values in the VM or browser. All six successes came from the Transformer. A knitting counter worked but displayed “질몇단떴”. Reading progress yielded 25 and 62.5 without a percent sign. Counting distinct entries failed the character-count request. [No accepted free prediction](novelty.json) across either set had both a new structure and new logic. Keep the two sets separate. A [post-hoc startup experiment](PREWARM.md) preserved every observed output and still missed both latency margins.

**Withheld pairs.** We blocked 12 pairs in every target in both training stages, even inside longer programs. These developer-written probes explicitly name desired operations. The raw model produced the right typed program ignoring field names in 9/12 cases. **4/12** matched all labels and executed the expected actions, including mean with minimum, unique items with completion, mean with last change and mean with remaining target. All four had [zero matches on both signatures](controlled-novelty.json). The [integrated check](paired-control.json) also accepts clear equivalent labels. In case 03 “항구별로어획량” conveyed the requested quantity despite being awkward, and lowering the cutoff from 17 to 4 changed the east port total from 17 to 21 while the west stayed at 25. This accounts for the fifth pass. All five were network-generated. These probes demonstrate recombination within a fixed language only.

## How it works

Try “염도 측정해서 평균과 최솟값 알려줘” in the extracted HTML. Enter 6 and 2, then add 7. Mean and minimum should move from 4 and 2 to 5 and 2. **생성 과정** exposes the generated program. This is a disclosed control example.

1. The encoder reads Korean characters, Latin letters and normalized number tokens plus adjacent character pairs. The autoregressive decoder selects an operation or points into the request to copy field names and numbers.
2. For this example it emits a numeric log field named 염도 with two reductions, MEAN and MIN, referencing that same field. A [constrained decoder](../../public/transformer.js) restricts field references, types and expression stack depth. A [compiler](../../public/transformer-compiler.js) lowers the program into Daero's bounded VM. The existing renderer supplies controls and styling. No generated JavaScript runs.
3. The integrated planner prioritizes eligible proposals with a geometric mean token probability ≥0.90 and minimum ≥0.35, requiring an operation for logs. Weaker proposals down to 0.70 and 0.10 respectively can fill a gap left by the existing planner. These scores are uncalibrated. Some edits, timers and custom recipes bypass the model. The GRU build uses fallback only. Routing and training data both changed, so this is a system comparison with standalone diagnostics.
4. [Novelty checks](signatures.py) count every emitted positive training target. Structure retains field types, bindings and expression order. The coarser logic signature keeps the mode and set of operations. Both ignore label changes and chart styling. Neither signature proves semantic equivalence. A novel success requires zero matches on both plus correct behavior.

| Model property | Transformer |
| --- | --- |
| Initialization | Random, seed 1107, no pretrained checkpoint |
| Parameters | 246,355 vs 447,161 in the earlier GRU |
| Layers | 1 encoder, 2 decoder, width 48, 3 attention heads, feed-forward width 96 |
| Vocabulary | 335 character tokens, 2,920 bigrams, 67 output tokens and source pointers |
| Limits | 80 input units, 32 decoding steps, log, calculator or counter programs |
| Training | 44,000 synthetic pairs + 24,000 contextual pairs, 67,587 distinct normalized prompts, 2,252 negative examples |
| Optimization | AdamW, batch 40, three CPU threads, [3,400 updates](stage1.txt) then [1,600](stage2.txt) from the quantized export |
| Time | 232.1 s + 125.4 s in the training logs. Teacher-forced diagnostics are not user-task scores. |
| Deployment | Symmetric int8 per tensor, [360,765-byte module](../../public/transformer-weights.js) including vocabulary and Base64, local float32 [JS inference](../../public/transformer-net.js) with attention caches |

## Reproduce

Use Node 22+ (recorded with 24.22.3), Chromium, Python 3.12 and PyTorch 2.8.0 for retraining. From the repository root, use the checked-in weights for inference. The ordinary build excludes both language model experiments.

```sh
npm ci
d=research/transformer
node scripts/build.js --transformer
python3 "$d/pack.py"
node "$d/compiler.test.mjs"
node "$d/combinations.mjs" > /tmp/controlled.json
node "$d/predict.mjs" > /tmp/predictions.json
python3 "$d/signatures.py" /tmp/predictions.json /tmp/controlled.json
python3 "$d/overlap.py"
node "$d/paired-control.mjs" "$d/control-runs.jsonl" "$d/control-goals.json"
node "$d/verify.mjs"
```

Follow [the replay protocol](timing.md) to extract both baselines, set up Chromium and collect new timing data. For the other sets, substitute `short.json` or `control-goals.json` and separate output paths. To recheck short actions on the archived first attempts, use the same extracted HTML paths.

```sh
node "$d/short-actions.mjs" "$work/base.html" "$work/gru.html" dist/Daero-transformer.html
```

To retrain in a Python environment with PyTorch installed, write both exports outside the checkout. The second stage reloads the first export and resets the optimizer. CPU implementations can affect exact weights.

```sh
python3 "$d/train.py" /tmp/stage-one.js
python3 "$d/train.py" /tmp/retrained.js /tmp/stage-one.js
```

## 한국어

**목적만 말했을 때 학습에 없던 앱 구조와 로직을 스스로 만드는 데는 아직 성공하지 못했습니다.** 새 문장 처리와 새로운 계산 규칙의 조합을 구별해서 측정했습니다. [실험판 다운로드](Daero-transformer.zip?raw=true) · [판정표](assessment.md) · [실행 기록 대조](audit.json)

| 평가 | 기존 Daero | GRU 실험판 | Transformer 실험판 |
| --- | ---: | ---: | ---: |
| 새 자유 요청 24개 중 필수 동작 통과 | 0개 | 0개 | 0개 |
| 입력 후 두 번째 프레임 중앙값 | 50.20ms | 54.45ms | 68.70ms |
| 같은 측정의 95백분위 | 103.0ms | 114.3ms | 119.3ms |
| 별도 단문 12개 중 동작 통과 | 3개 | 4개 | 6개 |
| 단문에서 깨진 항목명까지 제외 | 3개 | 4개 | 5개 |
| 학습에서 뺀 연산 조합 12개 중 동작 통과 | 1개 | 1개 | 5개 |

### 앱이 만들어지는 과정

1. 한국어 문장을 글자와 인접한 두 글자 단위로 읽습니다. 숫자 위치를 보존하고, 입력의 각 부분이 다른 부분과 맺는 관계를 인코더가 계산합니다.
2. 디코더가 입력 항목의 종류, 이름이 있는 위치, 계산 방법과 연결할 항목을 순서대로 결정합니다. 예컨대 “염도 측정해서 평균과 최솟값 알려줘”에서는 숫자 항목 하나를 만들고 그 항목에 평균과 최소 연산을 연결합니다.
3. 컴파일러가 이를 Daero가 읽는 작은 프로그램으로 변환합니다. 기존 실행기가 유효성을 확인하고 같은 디자인의 입력창, 버튼, 결과 화면을 만듭니다. 다운로드한 HTML에 위 문장을 입력하고 6, 2, 7을 차례로 추가하면 평균은 5, 최솟값은 2가 됩니다. **생성 과정**에서 실제 코드를 확인할 수 있습니다.
4. 모델의 확신이 낮으면 기존 방식의 결과를 우선합니다. [단독 출력](predictions.json)과 화면에 실제 채택된 코드를 대조해서 기존 방식의 성공을 모델 성과로 집계하지 않았습니다.

### 학습과 검증

사전 학습 가중치 없이 246,355개 파라미터의 Transformer를 직접 학습했습니다. 인코더 1층, 디코더 2층, 어텐션 헤드 3개를 사용했습니다. 합성 데이터 44,000쌍에 문맥을 보강한 24,000쌍을 더해 총 5,000번 업데이트했습니다. 브라우저용 8비트 가중치 파일은 어휘까지 360,765바이트입니다. 이전 GRU는 447,161개 파라미터입니다. 학습 데이터와 결과 선택 방식도 달라 모델 구조만의 효과로 해석할 수 없습니다.

학습과 구현을 고정한 후 개발 내용을 모르는 두 AI가 [자유 요청 24개와 통과 조건](goals.json)을 작성했습니다. 기존 자료와 정규화한 완전 일치는 없었지만 출제자들이 고른 주제가 일부 겹쳤습니다. 사람을 대상으로 한 사용성 조사와는 차이가 있습니다. Transformer 실험판은 화면을 21번 띄웠고 그중 5번은 모델이 직접 만든 코드였습니다. 어느 경우도 필수 동작을 끝까지 처리하지 못했습니다.

짧은 한 가지 목적은 세 번째 출제자가 [별도 12개](short.json)로 평가했습니다. 독서 진도는 320쪽 중 80쪽과 200쪽을 각각 25와 62.5로 계산했지만 퍼센트 기호가 빠졌습니다. 뜨개질 카운터는 동작해도 이름이 “질몇단떴”으로 잘렸습니다. [실행값과 판정](short-actions.json)을 함께 남겼습니다. 자유 요청과 단문에서 성공한 앱 중 이름과 숫자를 제거해도 구조와 연산 조합이 모두 새로운 경우는 없었습니다.

반면 학습에서 특정 연산 쌍을 완전히 뺀 뒤 원하는 연산을 명시한 [통제 실험](controlled.json)에서는 이름을 제외한 프로그램이 9개 맞았습니다. 이름과 동작까지 맞춘 모델 단독 결과는 4개입니다. “항구별로어획량”처럼 의미를 알 수 있는 긴 이름도 인정한 실제 앱 판정에서는 5개가 통과했습니다. 다섯 건 모두 학습에 등장하지 않은 구조와 연산 조합이었습니다. 이 결과는 알려진 연산을 재조합한 범위에 해당합니다.

속도는 음성 인식과 초기 로딩을 제외하고 같은 브라우저에서 비교했습니다. 초기 실험은 기존판 대비 중앙값 +5ms, 95백분위 +10ms 이내라는 두 목표를 모두 넘겼습니다. 추가로 [시작 때 더 많은 계산을 준비](PREWARM.md)해 보니 출력은 144회 모두 같았지만 [재측정](warm-summary.json)에서도 기존판보다 중앙값 5.95ms, 95백분위 38.1ms가 더 걸렸습니다. 따라서 기존 배포판과 Pages는 유지했습니다.
