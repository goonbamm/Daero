# 자료를 안전하게 나눠 읽는 방법

모든 표는 UTF-8이다. `.jsonl`은 한 줄에 JSON 객체 하나, `.json`은 파일 전체가 한 값이다. 이 문서의 경로는 재현 출력 폴더 기준이다. 생성에 사용한 코드는 소스 트리의 `research/intent-data`에 있다.

## 첫 실험에는 선별본을 사용한다

`conservative`는 정답 후보가 잘 나오는 순으로 고르지 않았다. 개발 자료와 필수 계산 지문이 겹친 5개 상황, 응답 방식이 다른 29개 상황, 질문의 선택지가 달라진 15개 학습 상황을 제외했다. 마지막 두 집합에 T008이 한 번씩 들어 있다. 총 48개 상황을 제외하고 80개를 보존했다.

| 파일 | 행 | 관측 가능한 정보 | 지도 신호 |
| --- | ---: | --- | --- |
| `examples.jsonl` | 640 | `input`에 담긴 첫 문장 | `target`의 실행 480, 질문 80, 기능 한계 80 |
| `followups.jsonl` | 160 | `history`의 사용자 요청, 이미 제시한 확인 질문, 사용자 답변 | 답변까지 듣고 생성할 앱 |
| `updates.jsonl` | 1,040 | `input`의 첫 문장, 이미 제시된 질문과 현재까지의 답변, 종료 여부 | `ask` 240, `preview` 160, `wait` 160, `build` 480 |
| `comparisons.jsonl` | 960 | `input`과 이미 제공한 두 `options` | `choice`의 0 또는 1. 순서를 바꾼 두 행에 가중치 0.5씩 |
| `groups.jsonl` | 2,800 | 분할에만 사용하는 파일명, 행 번호, SHA-256, 원상황, 묶음 번호 | 모델에 주지 않는다 |
| `manifest.json` | — | 파일 해시, 묶음 크기, 공유된 계산 지문으로 묶인 상황 | 로딩과 무결성 확인에만 사용한다 |

첫 문장을 기준으로 세 종류의 후속 자료가 서로 겹친다. **학습 요청의 수는 640건**이다. 두 후보 중 하나를 고르는 960행을 모두 맞혀도 자유 요청에서 올바른 앱을 만들 수 있는지는 알 수 없다.

### 누수를 막는 로더

Python 3.12 표준 라이브러리로 동작한다. `conservative`로 이동한 뒤 아래처럼 실행한다. 선별본 ZIP 전체를 풀었다면 `load_data.py`가 있는 곳으로 이동한다.

```sh
python3 load_data.py --holdout 0
```

```python
from load_data import load

fit, validation = load(".", "examples", holdout=0)
assert (len(fit), len(validation)) == (512, 128)
x, y = fit[0]["input"], fit[0]["target"]
print(x, y["action"])
```

다섯 묶음의 번호는 0부터 4까지다. 여러 종류를 함께 사용하면 **모든 파일에 같은 번호**를 쓴다. 같은 원상황의 여덟 첫 문장과 후속 사례, 같은 필수 계산 형태를 공유하는 다른 상황을 그래프로 연결했다. 연결된 한 집합을 자르지 않고 72개 집합을 16개 상황씩 다섯 묶음으로 분배했다. 같은 계산의 다른 구현이 모두 잡혔다는 보장은 없다. 사람 검수용 무작위 표본은 전체 128개 상황에서 먼저 뽑았으므로 이 분할의 독립 검증 점수가 될 수 없다.

### 응답을 해석하는 규칙

- `build`는 `title`과 최대 16개의 `slots`를 갖는다. 한 슬롯의 첫 항목은 연산 이름, 두 번째는 레이블이다. 뒤는 보통 앞선 슬롯을 가리키는 0부터 시작하는 인덱스다. `num`은 초깃값, `const`는 숫자 상수를 쓴다. 텍스트를 코드로 바로 실행하지 않는다. `research/relations/codec.js`의 `encode`로 검사하고 `lower.js`로 프로그램을 만든 뒤 `public/program.js`의 `createMachine`을 사용한다.
- `ask`는 `question`으로 결과가 달라지는 두 해석을 구분한다. `updates`에선 공통 입력란인 `fields`도 있다. `limit`은 필요한 기능 `missing`과 가능한 대안을 담은 `reply`를 준다. 사용자의 대안 동의는 아직 없다. 외부 서비스를 실행했다고 표시하면 안 된다.
- `updates`의 첫 상태는 `{request}`, 이후 상태는 `{request, question, reply, final}`이다. `reply`는 현재 전체 가설이다. 글자 단위로 기존 값에 이어 붙이지 않는다. `preview`에선 입력만 받아 두고, `wait`에선 방금 부정한 계산을 내린다. 종료된 발화도 이전 답을 철회하기만 했다면 `ask`가 된다. `build`라도 사용자가 저장을 누르기 전에는 행을 제출하지 않는다.
- `updates`는 입력란을 두 해석에서 동일하게 쓰기 위해 T024의 반납일을 반납 기한으로, T046의 무급 휴게를 휴게로 표시한다. `examples` 및 `followups`에는 동결 당시 이름이 남아 있다. T024는 48개 보류 상황에 속하므로 전체 자료에만 있다. 단위가 다른 입력값은 서로 바꿔 쓰지 않는다.

## 전체 보관본

| 자료 | 의미 |
| --- | --- |
| `ideas.jsonl` | 4개 AI 작성 세션이 쓴 200개 생활 목표. 첫말 `goal`과 뒤에 밝힌 `wish`가 함께 있다. `derivedRoot`는 소재를 가져간 상황이다. 같은 정답이라는 뜻이 아니다. |
| `original/requests.jsonl` | 채택된 56개 첫마디를 원문과 12자리 해시만 남겨 분리했다. |
| `original/responses.jsonl` | 첫마디만 본 AI가 판단한 목적과 질문을 뒤의 기대에 연결했다. `initial`은 검토자 의견이다. |
| `original/apps.jsonl`, `evidence.jsonl` | 원문과 뒤의 기대를 모두 읽고 만든 16개 구현, 조건·대안·입력·독립 계산·오답. d07은 수동 대안이다. |
| `train/requests.jsonl`, `dev/requests.jsonl` | `{id,text}`. 원문의 SHA-256 앞 20자리와 원문이다. 모델에는 문장만 사용한다. |
| 각 분할의 `targets.jsonl` | `root`가 원상황을 가리킨다. `action`은 실행·질문·한계다. 실행의 `side`는 0 또는 1이다. `index`가 0이면 기준 문장, 1·2면 재서술이다. |
| 각 분할의 `cases.jsonl` | `scene`에 필드와 기본 입력, `solutions[side]`에 코드·슬롯·동작 이력·오답, `differences`에 답이 달라진 1부터의 입력 순번이 있다. |
| 각 분할의 `profiles.jsonl` | 필수 계산 지문 `core`, 직접 연결 `edges`, 해석 보류 `ambiguous`. 정답과 가까운 구조이므로 추론 입력에 쓰지 않는다. |
| 각 분할의 `evidence.jsonl` | 기준 실행 문장만 수록한다. 원문의 입력 단서와 수량 위치는 0부터 시작하는 UTF-16 구간 `[시작, 끝)`이다. 중복된 문구는 전부 남겼다. |
| 각 분할의 `provenance.jsonl` | 원상황, 출처, AI 검토·사람 검토·재배포 상태. 미정은 허용을 뜻하지 않는다. |
| `train/isolated-examples.jsonl` | 계산 지문만 기준으로 다섯 상황을 제외한 984행. 의미 검토까지 반영한 640행과 구분한다. |
| `fresh.jsonl` | 별도 작성자의 추가 입력에 대한 검증이다. 기본 160개 상황을 반복해서 쓴다. |
| `routing/ratings.jsonl` | 첫 문장만 읽은 AI의 응답 방식과 기존 분류를 합친 448행. 불일치 판단·이유와 제3의 해석을 검토한다. |
| `routing/drafts.jsonl`, `episodes.jsonl`, `states.jsonl`, `stop-pairs.jsonl` | 공통 칸, 답변 교체 경로, 1,664개 관측 상태, 철회와 재확인 256쌍. 제외한 사례도 보존한다. |
| `dev/observations.jsonl`, `dev/grading.jsonl` | 기존 설계기의 실제 후보 및 선택과 별도 채점 결과다. |
| `dev/turns.jsonl`, `turn-targets.jsonl`, `turn-grades.jsonl` | 공통 접두어와 정정을 위한 모의 대화다. 실제 인식기 시간은 없다. |
| `dev/voice.jsonl`, `pronunciation.jsonl`, `streams.jsonl` | 합성 전 원문과 실제 발음용 입력, 두 음색의 중간·최종 인식 및 직접 경로 기록이다. |
| `dev/latency.jsonl`, `surface-joined.jsonl` | 패킷 대기, 종료 방식, 코드 준비, 브라우저 갱신 기회, 초안 입력 유지 관측치다. 수치의 측정 범위는 결과 보고서에서 확인한다. |
| `review.json` | 60개 무작위 표본의 빈 검수표다. 도구에서 판단을 추가하면 별도 파일로 저장한다. |

## 주의할 누수

1. `cases`, `targets`, `evidence`, `profiles`, `ratings`, `groups`와 단계별 정답은 채점 자료다. 발화의 앞부분만 볼 때 뒤의 글자 수, 정답 제목, 전체 단계 수, 응답 방향 또는 음성 파일명을 주지 않는다.
2. `train`을 행 단위로 섞어 분할하지 않는다. 같은 목적을 설명하는 문장, 대조 목표와 정정이 양쪽에 들어가면 의도 파악 실력을 부풀릴 수 있다.
3. 기존 개발 문제, 검수 화면, 정답 예시, 검색 색인을 전부 본 상태에서 새 모델을 설계한다면 새로운 최종 시험이 필요하다. 이 자료는 그 시험의 대체물이 아니다.

## 다섯 묶음의 난도와 기능 한계 부록

`routing/coverage.jsonl`에는 선별본의 동작 160개를 각각 한 번씩 기록했다. 자기 묶음을 뺀 나머지 네 묶음의 필수 계산만 비교한다. `unresolved` 24개는 구조 판정에 모호성이 남아 있다. 나머지는 연산부터 새로운 `newOperation` 23개, 연산은 봤고 직접 연결이 새로운 `newConnection` 55개, 개별 연산과 직접 연결을 모두 본 `knownParts` 58개다. 이름을 지운 전체 계산 지문은 훈련 쪽에 없다. 이전 Daero 지식이나 외부 모델이 어디서 본 동작인지는 이 파일로 알 수 없다.

한계 요청에서 `missing`은 설명을 찾는 메모로 쓴다. 다섯 묶음을 돌아가며 가리면 80건 중 72건은 나머지 네 묶음에 같은 값이 한 번도 없다. `calendar`처럼 같은 값도 읽기와 쓰기가 다를 수 있다. 대안은 이미 보인 사용자 요청에 없던 권한이나 동의를 가정해서는 안 된다.

`load(".", "boundary", holdout=0)`은 보조 과제를 128행과 32행으로 읽는다. `boundary/`는 전용 `manifest.json`과 `groups.jsonl`을 가지고 기본 분할의 해시도 대조한다. `boundary/boundary.jsonl`의 160행 중 80행은 `examples`의 기존 한계 요청을 재사용하고, 80행은 같은 상황에서 원문의 일부를 새로 썼다. 이를 160개의 새 목표로 합산하지 않는다.

- `input`만 모델에 준다. `target.requires`는 앱·서비스에서 가져오기 `external`, 직접 기기 연결 `device`, 자료 인식 `extract`, 외부 실행 `write`의 부분집합이다. 한 요청에 둘 이상의 기능이 필요할 수 있다. 빈 목록은 해당 조작을 사용자가 맡는다는 뜻이다. 전체 요구가 명확한지는 별도 문제다.
- `target.span`은 표시할 근거 구간이다. 자바스크립트 `input.slice(...target.span)`으로 읽는다. Python에서는 `a, b = target["span"]`을 구한 다음 `text.encode("utf-16-le")[2*a:2*b].decode("utf-16-le")`로 읽는다.
- `routing/boundary-pairs.jsonl`은 원본 ID와 수동 입력 변형의 ID, 동일한 명사, 교체 구절, 원래 대안 동작을 보관한다. `routing/boundary-first.json`과 `routing/boundary-report.json`은 수동 표현 22개를 검토하기 전후의 단서 검사다. 이 파일들을 추론에 넣지 않는다.
