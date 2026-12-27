# 유사한 요청에서 앱을 가져오면 충분할까?

사용자가 쓴 문장과 가장 비슷한 다른 문장을 골라 그 도구를 재사용할 수도 있다. 여기에는 ‘비슷한 상황이라면 필요한 동작도 비슷할 것’이라는 가정이 있다. 같은 카페를 이야기해도 사람에 따라 기다린 시간, 총지출, 단가, 방문 횟수 중 하나를 원할 수 있다.

## 개발용 81문장으로 확인

[개발 문장](development.jsonl) 하나마다 본인 문장을 뺀 나머지 80문장의 원문을 검색 대상으로 삼았다. 각각 직접 쓴 문장, 스트리밍 인식기의 최종 전사, 일괄 인식기의 최종 전사로 전체 검색 대상 중 코사인 유사도 1위 하나를 골랐다. 글자 방식은 공백을 없앤 2~4글자 조각의 TF-IDF다. 두 신경망은 공개된 다국어 양자화 모델의 마지막 은닉 상태를 마스크 평균한 뒤 길이를 정규화했다. E5에는 양쪽에 `query: `를 붙였다.

같은 6개 분야를 찾았는지와 같은 40개 세부 과제군에 속하는지를 구분했다. 한 과제군에 다른 문장은 한두 개뿐이다. 예컨대 날짜와 메모를 보관하는 두 상황은 같은 과제군이다. 반대로 같은 과제군으로 묶었어도 지출과 수입처럼 항목이나 안내 문구가 다를 수 있다.

| 가장 비슷한 다른 문장 | 원문에서 분야 일치 | 원문에서 과제군 일치 | 스트리밍 전사에서 과제군 일치 | 일괄 전사에서 과제군 일치 |
| --- | ---: | ---: | ---: | ---: |
| 글자 조각 | 42/81 | 8/81 | 6/81 | 8/81 |
| 다국어 MiniLM | 42/81 | 9/81 | 6/81 | 6/81 |
| 다국어 E5 small | 38/81 | 14/81 | 14/81 | 14/81 |

[원시 결과](../results/purpose/retrieval.json) · [재현 스크립트](retrieval.py)

이 수치는 **검색한 이웃의 분류가 일치한 횟수**다. 프로그램을 실제로 실행한 성공률과는 분리해서 읽어야 한다. 모델을 파인튜닝하지 않았고 예시 수도 적다. 따라서 모든 검색 방식의 성능을 대표하지 않는다. 이 설정에서는 문장 하나에서 앱 전체를 골라내는 경로보다 연산을 따로 추론하고 피연산자를 연결하는 방법을 먼저 시험할 근거가 됐다. 세 방식 모두 본평가 문장을 검색 자료로 사용하지 않았다.

실행 환경은 Python 3.12, NumPy 2.5.5, ONNX Runtime 1.32.0, tokenizers 0.23.3이다. 다음 두 디렉터리에 해당 판본의 `tokenizer.json`과 ONNX 파일 하나를 둔다. 모델 파일은 배포하지 않는다.

- [MiniLM](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/e8f8c211226b894fcb81acc59f3b34ba3efd5f42)의 `onnx/model_qint8_avx512_vnni.onnx`
- [E5](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78)의 `onnx/model_quantized.onnx`

```sh
python research/purpose/retrieval.py --mini /models/mini --e5 /models/e5
```

## 설계에 참고한 연구

- Dong과 Lapata, [Coarse-to-Fine Decoding for Neural Semantic Parsing](https://arxiv.org/abs/1805.04793). 출력 구조를 먼저 만들고 이름과 인자를 채우는 두 단계 접근을 참고했다. Daero에서 컴파일러가 타입과 참조를 검증한다.
- Oren 외, [Improving Compositional Generalization in Semantic Parsing](https://arxiv.org/abs/2010.05647). 이름을 익명화한 프로그램에 따라 평가를 나누는 논의가 있다. 여기서는 [구조 비교](structure.js)로 알려진 개발 문장과 겹치는 구조를 별도 집계한다. 훈련과 평가 사이에 모든 프로그램 구조가 겹치지 않도록 분할한 실험은 아니다.
- Jung 외, [Hiding Tool Latency in On-Device Cascaded Voice Agent through Speculative Execution](https://arxiv.org/abs/2610.07641). 부분 음성 인식에서 미리 시작한 작업과 확인 단계의 역할을 다룬다. Daero가 미리 실행하는 범위는 사용자가 브라우저 안에서 되돌릴 수 있는 앱이다. 별도 도구 호출이나 외부 쓰기를 포함하지 않는다.

세 논문의 다른 장비, 모델, 평가 과제에서 나온 수치를 이 저장소의 지연 시간에 대입하지 않았다.

## A pause inside a sentence

The [initial development run](../results/purpose/dev-a.json) at `a0c3a46` finished the scripted actions in time for 70/81 at 250 ms and 77/81 at two seconds. In d16 a 5.385 s utterance was cut at about 2.14 s. To separate decoder boundaries from browser scheduling, [segments.py](segments.py) varies the leading silence before the same waveform in a tight loop. It holds the Zipformer predictions fixed for each placement. Count a cut even one sample before the trimmed waveform end. There is no browser or wall-clock inference measurement here.

| Minimum quiet blocks | Consecutive flags to force a stop | Early cuts on [81 × 5 placements](../results/purpose/segments.json) | Early cuts on [d16 × 81 placements](../results/purpose/sweep.json) |
| ---: | ---: | ---: | ---: |
| 4 | 9 | 1 | 4 |
| 6 | 9 | 1 | 2 |
| 8 | 9 | 1 | 2 |
| 8 | 12 | 0 | 2 |
| 10 | 16 | 0 | 0 |
| 12 | 24 | 0 | 0 |

The first probe added 0, 16, 32, 48 and 64 ms to each file. Its one cut was 35.9 ms early on d12. A finer sweep of d16 with 0 through 640 ms in steps of 8 ms revealed cuts 3.33–3.39 seconds early at 24, 40, 80 and 120 ms. The d16 rows overlap the first probe, so keep the counts separate. The smallest tested setting with no early cut across both probes was ten recent quiet blocks or sixteen consecutive endpoint flags. The live stream now uses it. An explicit stop still flushes immediately. With steady noise the cap can add up to 560 ms compared to the former cap.

On the 405 placements this changed ten boundaries. Median and nearest-rank p95 boundary times from speech end remained 1,655.6 and 1,876.7 ms. Those times describe when capture stops. A user can edit the speculative program much earlier. Repeat the first probe with `python3 research/purpose/segments.py --stream "$MODELS/zip-stream" --audio "$DEV_AUDIO"` and the second with the same command plus `--sweep d16`.

## 실제 앱 제작 과제와의 관계

[MiniAppBench](https://arxiv.org/abs/2603.09652)는 6개 영역의 500개 과제를 다루며 의도, 정적 화면, 동작을 나누어 평가한다. [Asuka-Bench](https://arxiv.org/abs/2606.05920)는 요구가 덜 구체적인 상태에서 시작해 여러 번 수정하는 50개 과제에서 브라우저로 동작을 확인한다. 두 관점 모두 여기서 필요하다. 요청으로부터 어떤 동작을 만들었는지와 그 동작을 실제로 쓸 수 있는지, 요청을 고친 뒤 이전 입력이 살아 있는지는 별도 검사다.

[공개 데이터 예시](https://huggingface.co/datasets/MiniAppBench/Dataset)에는 화면과 동작을 자세히 지시하는 영문 요청도 있다. 두 연구의 과제, 언어, 시점, 채점 기준이 이 실험의 한국어 발화 직후 조작과 다르므로 보고된 숫자를 같은 지표처럼 비교하지 않는다. 해당 데이터는 학습, 평가, 배포 파일에 넣지 않았다. 이 저장소에 있는 문장은 모두 개발용으로 작성했거나 명시된 지침으로 모델이 합성한 것이다.

## Follow-up timing check

[What changed with another 80 ms of quiet](PAUSES.md) measures the live endpoint gate including the changing-energy grace on the first three released studies. The following candidate uses 11 quiet blocks. The older 10-block diagnostic above and its recordings are unchanged.
