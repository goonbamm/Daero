# Daero offline demos

[Try Daero online](https://goonbamm.github.io/Daero/) · [Download Daero](Daero.zip?raw=true) · [한국어](#한국어) · [SDK](../docs/sdk.md) · [Experiments](../docs/research-guide.md)

Unzip **Daero.zip** and open **Daero.html** in a modern browser. The file includes the text planner, renderer and example audio. Typing a request works offline without an API key. Live microphone input depends on the browser and may use an external speech service. [Data handling](../SECURITY.md)

Try this question, then press **Enter**.

> What is the average depth where coating is amber and diameter is greater than 8?

1. Record two amber samples. Use depth 10 and diameter 8 for the first, depth 20 and diameter 9 for the second.
2. Check the answer. Only the second sample has a diameter greater than 8, so the average is **20**.
3. Lower the diameter threshold to 7. Both entries now count and the average changes to **15**.

Refreshing the tab clears the data. An exported HTML app contains your starting program and defaults. It opens with an empty history.

## 한국어

[웹 데모](https://goonbamm.github.io/Daero/) · [생성 과정](https://goonbamm.github.io/Daero/#process) · [음성 예시](https://goonbamm.github.io/Daero/#listen)

[Daero.zip](Daero.zip?raw=true)의 압축을 풀고 **Daero.html**을 여세요. 인터넷이나 API 키 없이 글로 요청할 수 있습니다. 마이크 권한 없이 음성 인식 과정을 살펴보려면 **예시 듣기**를 선택하세요.

> 비 오는 날에 내가 평균 몇 걸음이나 걸었을까?

위 문장을 입력하고 **Enter**를 누르세요. 날씨를 ‘비’로 두고 8,400걸음을 기록한 뒤, 입력란의 날씨를 ‘눈’으로 바꿔 6,000걸음을 기록하세요. 비 오는 날의 평균은 **8,400**입니다. 검색 조건의 날씨를 ‘눈’으로 바꾸면 기존 기록을 유지한 채 평균이 **6,000**으로 바뀝니다.

새로고침하면 입력한 기록이 사라집니다. 별도 HTML로 내보내면 앱의 동작과 초기값이 저장됩니다. 직접 입력한 기록은 포함되지 않습니다. [사용법과 호환성](../docs/daero.md) · [실험과 예제](../docs/research-guide.ko.md)

## Research demos and viewers

Each ZIP contains one HTML file. The specialist editors accept new inputs. The comparison and results viewers let you explore recorded trials. For the full planner, open [Daero](Daero.zip?raw=true).

| Study | Files |
| --- | --- |
| Recording models | [Build a record app and compare two 80-goal trials](Daero-records-lab.zip?raw=true) · [Compare Flow selectors on 64 goals](Daero-flow-lab.zip?raw=true) |
| Record questions | [Record editor](Daero-fields.zip?raw=true) · [Speech comparison](Daero-records.zip?raw=true) |
| Arithmetic | [Calculator](Daero-math.zip?raw=true) · [Results](Daero-math-results.zip?raw=true) |
| Spoken goals | [Goal inference](Daero-goals.zip?raw=true) · [Speech timelines](Daero-sprint.zip?raw=true) · [Daily tasks](Daero-purpose.zip?raw=true) |
| Program generation | [Recorded programs](Daero-study.zip?raw=true) · [Model outputs](Daero-models.zip?raw=true) |
| Output formats | [48-goal benchmark and calculator editor](Daero-calculator-benchmark.zip?raw=true) · [Earlier runtime comparison](Daero-compare.zip?raw=true) |

Open **Daero-records-lab.html** to try the [Korean specialist](../research/scale/local/README.md#english). The examples include sample values. Switch to an empty app to add your own. The two archives preserve all four responses to each request. **Daero-flow-lab.html** compares the two earlier graph selectors with the same public Transformer.

[기록 앱 데모](Daero-records-lab.zip?raw=true)를 풀고 HTML을 여세요. 독서 시간 예시에서 기준을 20분에서 25분으로 바꿔 보거나 직접 문장을 입력할 수 있습니다. **시험 결과 비교**에서 성공과 실패를 모두 확인하세요. [기존 Flow 실험](Daero-flow-lab.zip?raw=true)은 같은 가중치에서 연산 선택만 바꾼 비교입니다.

The [calculator benchmark](../research/comparison/six/README.md#english) opens in Korean with an English toggle. Switch the time budget, compare two formats on the same question and inspect the exact replies. Try editing a passing Daero app or convert a one-line calculation into four formats. **Save calculator as HTML** exports just the calculator, with inputs set to 1. The archive includes recorded measurements, a local interpreter and the MIT license. It makes no model calls.

[계산 앱 비교 도구](Daero-calculator-benchmark.zip?raw=true)의 압축을 풀고 HTML을 여세요. 시간 제한을 바꾸거나 문항별 원문을 펼칠 수 있습니다. 통과한 Daero 앱에서 직접 값을 바꾸고 **계산기 HTML 저장**을 누르면 해당 앱만 따로 열 수 있습니다. 숫자는 초기값 1부터 시작합니다. **한 줄 계산기**에서 예시 식을 수정해 내 계산기를 만들어도 됩니다.

See [the first-exposure evaluation](../research/unseen/README.md) for newer text trials, including the [fee calculator](../research/unseen/Daero-k19.zip?raw=true) generated from a single request.
