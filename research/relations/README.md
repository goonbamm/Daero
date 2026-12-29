# Daero · 말로 만드는 기록 앱

[실험판 ZIP 다운로드](demo/Daero-relations-lab.zip?raw=true) · [다음 설계와 중단 기준](NEXT.ko.md) · [모델 카드](model/README.md) · [검증 방법](REPRODUCE.md) · [평가 원칙](field/PROTOCOL.ko.md) · [English](#english)

[**실시간 음성 실험**](../acoustic/README.md)에서는 같은 Zipformer 인코더에서 이 설계기로 이어지는 전사 경로와, 음성 특징으로 기록 앱을 직접 구성하는 경로를 CPU에서 비교합니다.

**[처음 본 자유 요청은 2/32](field/RESULTS.ko.md)였다.** 야간 근무와 새 관찰 기록을 맞혔고, 두 계산 모두 학습에 있었다. [64개 원문과 실행 결과](field/TABLES.md)에서 성공과 실패를 비교할 수 있다. 이 실험판은 범용 앱 생성 기준에 미달했다.

> 기념사진을 고를 거야. 한 사람당 한 표씩, 선택을 바꾸면 전에 준 표를 옮겨서 최다 득표작을 동점까지 알려 줘.

Daero는 이 문장을 읽고 두 입력란, 저장 동작, 득표 집계와 공동 1등 목록을 만든다. 사람이 같은 이름으로 다시 투표하면 이전 표가 사라진다. 이 연구에서 확인하는 것은 **사용자가 목적만 말했을 때 작은 모델이 계산과 행동을 제대로 연결할 수 있는지**다.

![사진 선택을 바꾼 후 들판에 두 표가 모인 Daero 실행 화면](demo/vote.png)

## 직접 써 보기

**[첫 답 비교 ZIP](demo/Daero-first-answers.zip?raw=true)**은 별도의 오프라인 도구다. [36개 사례](diagnosis/compare/README.md)에서 실험판이 낸 답과 채점 뒤 정답표를 보고 작성한 앱을 나란히 조작할 수 있다. H5a의 노랑 팀은 65점과 35점을 받는다. 첫 답은 35점, 선택하지 않은 세 번째 후보는 100점이다. 사례 재생은 새 추론이나 추가 성적에 포함하지 않는다.

새 문장을 입력하려면 [실험판 ZIP](demo/Daero-relations-lab.zip?raw=true)을 풀어 `Daero-relations-lab.html`을 브라우저에서 연다. 텍스트 입력과 계산은 오프라인에서 돌아간다. **사진 투표**를 누르고 다음 순서대로 입력하면 동점 처리와 표 이동을 확인할 수 있다.

| 이름 | 대상 | 저장 후 최고 항목 |
| --- | --- | --- |
| 가 | 바다 | 바다 1표 |
| 나 | 들판 | 바다와 들판 각 1표 |
| 가 | 들판 | 들판 2표 |

**실행 취소**를 누르면 다시 한 표씩이다. **생성 과정**에서 해석한 조건과 선택 방식을, **규칙**에서 만들어진 프로그램을 확인할 수 있다. [모바일 화면](demo/saving.png)에서는 입력 아래에 결과가 놓인다. 주요 계산은 직접 확인하고 민감한 정보는 입력하지 않는 편이 좋다.

사진 투표 등 여섯 예시는 개발에 사용했다. 자동 설계가 어려운 문장은 이전 Daero 경로로 넘기거나 생성을 보류한다. 앱 아래의 경로 표시로 구분할 수 있다. [기존 배포판](../../demo/Daero.zip?raw=true)은 그대로 유지한다.

## 마이크에서 설계기까지

**이 실험판은 인식된 문장을 읽는다.** [마이크](../../public/app.js)를 켜면 브라우저의 Web Speech API가 중간·최종 인식문을 준다. 브라우저에 따라 음성이 외부로 전송될 수 있다. [로컬 음성 인식](../../examples/voice/README.md#한국어-설정)은 별도 서버 구성이다. Zipformer를 선택하면 그 인식기 안에서 음성 인코더가 동작한다.

[![음성 또는 키보드에서 온 텍스트가 공개판과 연구판에서 각각 팀별 점수 집계 앱이 되는 과정](../../docs/media/daero-voice-ko.svg)](../../docs/media/daero-voice-ko.svg)

[세션](../../public/session.js)에 아래 세 문장을 차례로 넘긴 예다. 중간 문장을 교체하므로 인식기가 앞부분을 고쳐도 따라갈 수 있다. 이 예시는 텍스트를 주입해 확인했다.

| 인식 상태 | 현재까지 들은 문장 | 연구판에서 일어난 일 |
| --- | --- | --- |
| 중간 | 팀별 점수 | 필요한 계산을 기다린다. |
| 중간 | 팀별 점수 합계 | 합계표를 미리 보여 준다. |
| 최종 | 팀별 점수 합계를 보여 줘 | 설계를 확정한다. 파랑 팀에 12점과 8점을 추가하면 20점이 된다. |

이 문장에서는 [관계 선택기](model/README.md#네-후보의-점수)가 네 후보를 비교한다. 후보가 하나면 모델 채점을 건너뛴다. [합성 음성 8건](speech/README.md)은 Vosk가 만든 인식 이력을 재생한 별도 시험이다. 기본 브라우저 인식기의 정확도나 실제 마이크 입력의 지연을 측정한 수치는 없다.

## 한 문장이 실행 화면이 되기까지

1. **목적 읽기** · [한국어 분석기](arguments.js)가 대상을 식별할 이름, 기록할 항목과 조건을 찾는다. ‘한 사람당 한 표’에선 저장할 때의 기준이 사람이다. 표를 합칠 때의 기준은 사진이다.
2. **후보 구성** · [조합기](compose.js)가 추가와 교체, 묶는 기준, 비교와 계산의 순서를 조합한다. 타입과 규칙에 맞는 [후보](candidates.js)를 최대 4개 보관한다.
3. **선택** · 후보가 여럿이면 [관계 모델](score.js)이 문장 전체와 관련된 짧은 구절에서 8가지 판단의 점수를 구한다. [순위 계산](planner.js)에서 점수를 규칙에 합친다. 후보가 하나면 점수로 선택을 바꿀 수 없다.
4. **실행** · 16칸 이내의 [설계](codec.js)를 [그래프](lower.js)로 옮긴다. 기존 [컴파일러](../../public/flow-compiler.js)와 [제한된 실행기](../../public/program.js)에서 검증한 후 [공용 위젯](../../public/widgets.js)에 표시한다. 입력이 바뀌면 앞부분의 글자 점수와 동일한 후보를 재사용할 수 있지만 바뀐 조건과 최종 순위는 다시 확인한다.

사진 투표의 설계는 실제로 여덟 칸이다. 숫자는 앞서 계산한 칸의 번호다.

```text
0  ["text","이름"]
1  ["text","대상"]
2  ["upsert","저장",0,1]
3  ["gCount","건수",2,1]
4  ["top","",3,3]
5  ["list","최고 항목",4,1]
6  ["table","대상별 건수",3,1,3]
7  ["remove","삭제",2]
```

예시에서 2번은 같은 이름의 행을 바꾸고, 3번은 대상별 행 수를 센다. 2번에서 이름을 식별자로 사용하지 않고 매번 추가하면 표를 바꾼 사람이 두 번 집계된다. 이렇게 잘못된 연결도 문법 검사를 통과할 수 있어서, 시험에서는 실제 값을 입력해 결과가 달라지는지 본다.

## 어떤 부분을 학습했나

[계획](../scale/decision/README.md)에 따라 8,192개의 합성 문장과 실행할 수 있는 반대 동작을 만들었다. 32차원 특징을 8차원에 투영한 **99,496개 계수의 저랭크 관계 선택기**를 CPU에서 학습했다. 생성형 LLM이나 Transformer를 추가로 학습한 실험은 아니다. 표현을 읽는 규칙과 사용할 수 있는 연산, 후보를 조합하는 방법은 사람이 작성했다. 따라서 새 설계를 맞혀도 모델이 새로운 연산을 발명했다는 뜻은 아니다.

| 같은 개발 문장 32쌍 | 공통 규칙 | 선형 모델 | 관계 모델 | ‘별’ 표현 우선 규칙 |
| --- | ---: | ---: | ---: | ---: |
| [구절 특징을 학습한 시점](training/ALIGNED.ko.md) | 18 | 19 | 21 | 21 |
| [입력·계산 해석을 확장한 뒤](training/EXPANDED.ko.md) | 29 | 31 | 32 | 32 |

숫자는 두 요청을 **모두** 맞힌 쌍 수다. 모델은 두 행에서 모두 시드 404를 썼다. 최초의 실패, [채점 오류와 정정](training/AUDIT.ko.md), [간단한 규칙으로 결과를 설명한 실험](training/CHALLENGER.ko.md)을 함께 남겼다. 개발 문장 64개는 모두 [학습에 있던 필수 계산](novelty/README.md)이다. 이 결과만으로 학습한 모델의 필요성이나 처음 보는 목적의 성공률을 주장할 수 없다.

기존 공개 시험에서 직접 쓴 프로그램을 실행하면 [16/16](regression/README.md)을 통과했다. 해당 명세를 주지 않고 같은 목적을 문장으로만 주면 [6/16](results/public.json)이다. 나머지는 잘못 만든 앱 한 개와 생성 보류 아홉 개다. 실행기가 표현할 수 있는 범위와 언어에서 실제로 찾는 범위에 차이가 있다.

## 새로운 요청에서도 맞았나

앱과 평가 방법을 [동결](field/frozen.json)한 뒤 세 작성 에이전트가 원문과 조작을 만들었다. 새 화면을 열어 문장당 한 번씩 전체 제출했다. 오답과 보류를 포함한 시간이다.

| 판 | 자유 성공 /32 | 지정 성공 /16 | 외부 연동 오답 /16 | 자유 p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: |
| 공개판 | 0 | 0 | 9 | 60.75 / 110.20 |
| Flow 수정판 | 0 | 1 | 15 | 36.55 / 76.50 |
| 실험판 | 2 | 4 | 4 | 73.90 / 110.30 |

자유 요청 23개는 직접 설계한 후보가 없었고 7개는 네 후보가 모두 틀렸다. [사후 진단](diagnosis/README.md)에서 정답을 보고 직접 연결하자 같은 16칸 형식으로 9개, 공용 프로그램 문법으로 11개를 더 재현했다. 자동 생성이 놓친 계산을 후보로 제안하는 것이 다음 과제다. 지정 요청에서 맞힌 네 문장의 필수 연산은 세 종류였고, 학습에서는 빠졌지만 개발 때 모두 봤다.

[조합기의 연산 범위](diagnosis/CAPACITY.ko.md)와 [학습한 계산 조각](diagnosis/FRAGMENTS.ko.md)을 따로 조사했다. 학습에서 본 인수 구성만 허용하면 실제로 맞힌 지정 네 건을 모두 잃는다. [참조 한 칸을 가린 대조](diagnosis/EDGE.ko.md)에서는 정답 명세의 나머지를 전부 주고도 자유 사례 97곳 중 67곳에서 여러 연결이 컴파일을 통과했다. 다음 설계에는 타입 검증과 문장에 맞는 연결 선택이 둘 다 필요하다.

## 속도에서 무엇을 줄였나

[CPU에서 완성된 64문장을 네 번씩](results/deferred-latency.json) 처리했다. 후보 전부를 컴파일했을 때 1.082ms이던 중앙값이 먼저 선택하고 검증하자 0.657ms로 줄었다. 같은 최적화를 적용한 규칙만 쓰면 0.517ms였다. 입력 도중에 직전 후보를 재사용하는 별도 시험의 중앙값은 [0.604ms에서 0.063ms](results/cache-latency.json)로 줄었다. 두 개선율을 더하지 않는다. 전부 설계기만의 시간이다.

말끝과 화면 표시도 구분했다. [합성 음성 8건](results/speech/README.md)을 재생해 말끝 250ms 안에 첫 입력과 클릭을 확인하고 최종 인식 뒤에도 그 값이 남는지 봤다. 정답은 공개판과 Flow 수정판이 각각 1건, 실험판은 두 측정에서 각각 5건이었다. 공개판이 빠르게 맞힌 금액 합산에는 실험판이 약 1.4초 걸렸다. 이 과제는 한 가지 숫자를 기록하는 개발용 요청이며 실제 마이크 환경은 측정하지 않았다.

[첫 호출을 앞당긴 대조](diagnosis/FIRST-USE.ko.md)와 [작업 스레드 660회 대조](diagnosis/WORKER.ko.md)는 기존 개발·공개 문장만 사용했다. 화면 스레드에서 미리 준비하면 132회 중 82회가 준비에만 50ms 넘게 걸렸다. 작업 스레드는 500ms 먼저 시작해도 제출 후 p95가 87.8ms에서 89.8ms로 바뀌었고 파일이 53.6% 커졌다. 두 방식 모두 실험판에 반영하지 않았다.

## 다른 오픈소스와의 관계

아래는 같은 **Qwen3-4B-Instruct-2507 Q4_K_M**에 48개 한국어 계산기 요청을 주고 출력 형식을 바꾼 [이전 실험](../comparison/six/README.md)이다. 위 관계 선택기를 사용하지 않았다. 같은 조건의 이전 결과를 독립된 표로 인용한다.

| 출력 형식 | 30초 안에 첫 조작 후 전체 통과 | 최종 통과 | 생성 시간 중앙값 |
| --- | ---: | ---: | ---: |
| Daero program | 41/48 | 42/48 | 17.15초 |
| OpenUI Lang | 40/48 | 40/48 | 19.76초 |
| json-render | 0/48 | 26/48 | 43.52초 |
| A2UI Lit | 0/48 | 28/48 | 59.34초 |

OpenUI와의 30초 차이는 한 문항이며 [실행 순서에도 편향](../comparison/replication/README.md)이 있었다. [세 입력 계산기](../comparison/transfer/README.md)에서는 출력을 짧게 하자 정답도 줄었다. 다른 도구의 생성 초 단위 수치와 로컬 선택기의 밀리초 수치를 나누어 속도 배수로 제시하지 않는다. 같은 사용자 목표, 입력 제한, 설계기와 실행기 범위를 맞춘 별도 제품 비교가 필요하다.

## 재현

```sh
node research/relations/cli.mjs --json "약속 이름과 날짜를 적어 두고 기준일 당일까지인 것만 보여 줘."
npm ci
python3 -B research/relations/verify.py
```

[회귀 검사](diagnosis/REPLAY.ko.md)로 저장한 후보나 직접 만든 코드를 같은 입력에서 비교할 수 있다. [재현 절차](REPRODUCE.md)에는 빌드, 보관한 결과 재채점, 학습 자료와 반대 동작 검증, 선택적 CPU 재학습 명령이 있다. [MIT 라이선스](../../LICENSE)를 따른다. [이전 연구](../scale/README.md)의 모델과 기록은 보존한다.

## English

[Speech and planner diagram](../../docs/media/daero-voice-en.svg) · [Ranker internals and scores](../../docs/media/daero-ranker-ko.svg)

The microphone uses the browser’s Web Speech API. The lab receives full interim and final text. Its 99,496-parameter ranker embeds text fragments and scores candidate plans. The optional local Zipformer recognizer has its own audio encoder. The eight synthetic speech cases replayed saved Vosk transcripts.

Open the [offline comparison](demo/Daero-first-answers.zip?raw=true) for 36 interactive examples. Switch H5a from the original output to candidate 3 to see why two scores were overwritten. The right pane shows a separately written reference app. These examples do not change the evaluation.

Daero turns a Korean goal into a small editable app. The [offline lab](demo/Daero-relations-lab.zip?raw=true) uses a handwritten parser, up to four typed plans, a 99,496-parameter low-rank ranker and a checked interpreter. Only the relation scores are learned. The new path has a 16-slot limit and can defer to earlier Daero functionality. The six examples were used during development.

The [sealed evaluation](field/RESULTS.ko.md) failed the promotion criteria. The lab solved **2 of 32 open-ended requests**, both using previously trained computations. It solved 4 of 16 targeted compositions. Their three training-excluded dependency graphs had all appeared during development. Of 32 open requests, 23 had no direct candidate and seven had only incorrect candidates. A rule matched the learned ranker. A linear control solved one more targeted case. Median time to a second screen frame on open requests was 73.90 ms versus 60.75 ms for the release and 36.55 ms for guarded Flow. No new GPU jobs were used.

The [next study](NEXT.ko.md) targets value extraction and data dependencies. See the [task table](field/TABLES.md), [post-score diagnostic programs](diagnosis/README.md), [reproduction guide](REPRODUCE.md) and [model card](model/README.md). Keep the earlier open-source format comparison separate from the current end-to-end study.
