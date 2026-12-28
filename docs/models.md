# Daero browser models

[한국어](#한국어) · [Size calculation](../scripts/model-size.js) · [Evaluation](../research/unseen/README.md) · [Optional generators](model.md)

The default text path in [Daero](https://goonbamm.github.io/Daero/) uses small task-specific predictors, rules, a compiler and an interpreter. It has no pretrained language-model checkpoint or remote model dependency. A given request can use only a subset of the predictors. Eleven files supply learned data to the browser build.

| Artifact | Stored coefficients | File bytes |
| --- | ---: | ---: |
| public/goal-weights.js | 31,657 | 295,408 |
| public/measure-weights.js | 4,600 | 57,698 |
| public/effect-weights.js | 3,109 | 43,070 |
| public/signal-weights.js | 20,366 | 260,168 |
| public/slot-weights.js | 30,050 | 153,927 |
| public/semantic-weights.js | 7,285 | 79,749 |
| public/intent-record-weights.js | 6,920 | 47,828 |
| research/math/weights.bin | 35,028 | 58,392 |
| research/conversation/focus.bin | 48,285 | 53,110 |
| research/fields/words.bin | 90,886 | 104,252 |
| research/fields/phrases.bin | 42,515 | 48,375 |
| Total | 320,701 | 1,201,977 |

## What is counted

- [Ridge regression](../scripts/ridge.js) maps short phrases to goals, measurements, effects and situational cues. The [training examples](../research/goals/) and [signals](../scripts/signals.txt) are maintained in the repository.
- Averaged perceptrons infer [slots](../scripts/slots.js), [grouping and aggregation](../scripts/semantic.js) and [Korean record roles](../scripts/intent-records.js). Training includes annotated phrases and synthetic sentences.
- The [arithmetic classifier](../research/math/fit.js) scores six labels for a pair of quantities. The three [convolutional parsers](../research/fields/model.js) cover Korean and two English tokenizations. The latter use [WikiSQL](../research/fields/README.md) data. The browser loads the relevant parsers on demand from embedded data.

Count each stored scalar weight or bias, including embeddings and explicit zeros in dense rows. For sparse index/value pairs count only the values. Omitted zeros, indices, quantization scales and vocabulary entries do not add coefficients. The sum describes several independent models with different representations. It cannot be compared directly to a dense LLM parameter count.

Bytes are the uncompressed lengths of seven JS data modules including metadata and four binary files before Base64 embedding. Count each once. The HTML also carries executable code, graphics and audio. The total excludes speech recognition, optional generators and research-only checkpoints. It does not measure heap usage or HTTP transfer.

## Reproduce

From a checkout with Node.js 22+ run the following commands. The first command reads the files and verifies that the binary weights are embedded in the two inference modules. The second checks the published inventory and both README totals.

```sh
npm run size:models
npm run size:models -- --check
```

Use `npm ci` and `npm run check:data` for the generated assets. See [the first-exposure protocol](../research/unseen/README.md) for the frozen builds and tasks. The scores compare complete planners and cannot isolate the contribution of an individual model.

## 한국어

기본 텍스트 설계기는 과제별 예측 모델과 규칙을 함께 사용합니다. 사전 학습한 기반 언어 모델이나 외부 API가 필요하지 않습니다. 요청에 따라 일부 모델만 사용합니다.

- 릿지 회귀 모델 4개가 목표, 측정 항목, 동작, 상황의 단서를 읽습니다. 평균 퍼셉트론 3개가 문장에서 항목의 역할과 묶음·집계 조건을 찾습니다.
- 수량 분류기 1개가 두 수 사이의 관계를 추정합니다. 합성곱 신경망 3개는 한국어 기록 질문과 두 가지 방식으로 나눈 영어 기록 질문을 처리합니다.
- 표의 계수 수에는 저장된 가중치와 편향, 임베딩이 들어갑니다. 희소 행렬의 인덱스와 생략한 0, 양자화 배율은 제외합니다. 서로 다른 모델의 저장 계수를 합친 값이라 대형 언어 모델의 파라미터 수와 단순 비교하기 어렵습니다.
- 파일 크기는 메타데이터를 포함한 JS 모듈 7개와 Base64로 넣기 전 바이너리 4개의 합입니다. 음성 인식기와 선택형 생성 모델은 제외합니다. 실제 메모리 사용량과 네트워크 전송량은 별도로 측정해야 합니다.

Node.js 22 이상에서 `npm run size:models`로 위 표를 재생성합니다. [새 질문 평가](../research/unseen/README.md#한국어)는 두 버전의 전체 설계기를 비교했습니다. 개별 모델을 제거한 실험은 이 점수에 포함되지 않습니다.
