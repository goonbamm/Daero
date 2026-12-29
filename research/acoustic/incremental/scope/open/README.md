# 자유 목표 36건에서 음성 인식과 설계를 나눠 봤다

[확인할 동작을 적은 계획](PLAN.ko.md) · [원래 36개 요청과 직접 음성 결과](../results/FREE.ko.md) · [실제 제안 전부](results/offers.json) · [동작별 결과](results/check.json)

**여행비 정산은 전사문으로 해결했다. 책을 빌려 간 사람을 기억하는 앱은 원문을 줘야 작동했다.** 나머지 요청 34건에서는 계획한 핵심 행동을 온전히 확인하지 못했다. 그중 화분 급수 한 건은 날짜를 정렬해 줘서 쓰는 방식에 따라 유용했다. 이 결과는 이전에 공개한 합성 음성 36건을 다시 살핀 것이다. 새 독립 평가나 실제 사용자의 성공률로 해석하지 않는다.

## 같은 요청으로 무엇을 바꿨나

- **직접 음성**은 네 번째 시험의 고정 결과를 읽었다. 기록 앱용 다섯 값을 선택하는 모델이다.
- **인식 중 갱신**은 저장된 PCM과 같은 음성을 [한국어 Zipformer](../../../zipstream.py)로 전사한 뒤 문장이 바뀔 때마다 보냈다. **최종 인식문**은 그 마지막 문장만 한 번 줬다. **원문**은 합성 전의 문장을 한 번 줬다. 모든 경우에 빈 세션으로 시작했다.
- [공개판 설계기](../../../../../public/book.js)와 [연구판 설계기](../../../../relations/bridge.js)는 이 브랜치의 로컬 코드다. 공개 사이트나 브라우저의 음성 인식 서비스를 호출하지 않았다. 36건의 표본은 네 번째 직접 시험에서 사용했고, 6건은 이미 [브라우저 비교](../SCREEN.ko.md)에 등장했다.

| 방법 | 입력 | 최종 화면 /36 | 제안 없음 | 핵심 행동 확인 | 해석에 따라 다름 |
| --- | --- | ---: | ---: | --- | --- |
| 직접 음성 | 인코더 특징 | 1 | 35 | 0건 | 없음 |
| 공개판 | 인식 중 갱신 | 12 | 24 | 1건 · 정산 | 급수 |
| 공개판 | 최종 인식문 | 12 | 24 | 1건 · 정산 | 급수 |
| 공개판 | 원문 | 13 | 23 | 2건 · 정산, 대여 | 급수 |
| 연구판 | 인식 중 갱신 | 12 | 24 | 1건 · 정산 | 급수 |
| 연구판 | 최종 인식문 | 12 | 24 | 1건 · 정산 | 급수 |
| 연구판 | 원문 | 14 | 22 | 2건 · 정산, 대여 | 급수 |

모든 최종 제안 76개 중 70개는 [실제 프로그램 실행기](../../../../../public/program.js)에서 열었다. 나머지 6개는 동일한 근무 수당 요청에 나온 목표 2의 카운터였다. [검사기](check.mjs)는 실행기의 입력과 버튼을 확인하고, 계산 및 기록을 확인할 수 있으면 값을 넣고 결과를 대조했다. 이 검사는 **이번에 나온 화면을 사람이 정한 기준에 따라 점검한 코드**다. 새 앱을 일반적으로 평가할 수 없으며 같은 문장의 중복 제안도 포함한다.

## 어떤 단계에서 막혔나

| 파일 번호 | 실제로 확인한 일 |
| --- | --- |
| 14 · 각자 쓴 여행비 | 전사 중 ‘각자 쓴’이 빠졌다. 두 설계기 모두 3만 원을 낸 민과 1만 원을 낸 현을 등록하자 분담금은 각각 2만 원, 차액은 민 +1만 원과 현 −1만 원이었다. 직접 음성은 보류했다. |
| 4 · 책 대여 | ‘책 빌려주고 나면 누구한테 줬는지 자꾸 까먹어’가 ‘책 누구지 자꾸’로 바뀌었다. 원문으로는 두 설계기 모두 ‘민–봄’, ‘현–여름’의 두 쌍을 저장했다. 첫 대여를 완료하자 ‘현–여름’만 남았다. |
| 6, 28 · 공통 날짜 | 휴가와 모임 모두 원문을 줘도 화면이 없었다. 6번은 띄어쓰기와 문장부호를 제외한 인식 결과도 같았다. 한편 [이전 요청 12번](../../agreement/OPEN.ko.md)은 ‘다들 비는 날’을 썼을 때 두 설계기 모두 두 사람이 함께 가능한 날을 구별했다. 이번에도 그 결과를 재현했다. 이미 있는 기능을 다른 표현에서 찾지 못한 사례다. |
| 3, 32 · 커피, 배달 음식 지출 | 커피 요청에 연구판은 금액 두 개를 합산했지만 기간과 분류가 없었다. 배달 음식 요청에는 두 설계기 모두 한 주문의 가격 1만 원과 배송비 2,500원을 더해 12,500원을 표시했다. 이번 달 합계가 빠졌다. |
| 10, 19 · 수유 시각, 간식과 증상 | 두 대상을 날짜별로 기록했다. 담당자를 요구하고 회차를 쓸 수 있지만 수유 시각 입력과 간식별 증상 비교가 빠졌다. |
| 29 · 마지막으로 바질에 물 준 날 | 날짜를 거꾸로 입력해도 10월 30일, 11월 2일 순으로 정렬했다. 바질만 넣으면 아래에서 최신 날짜를 확인할 수 있다. 11월 3일 장미를 추가하면 맨 아래에는 장미가 나온다. 특정 화분을 구별하는 계산이 없어 별도로 표시했다. 이 수준도 인정하면 두 텍스트 설계기는 전사에서 각각 2건, 원문에서 각각 3건이다. |
| 1, 13, 25 · 있는 재료로 저녁 메뉴 | 재고 수량, 할 일 또는 금액 합계가 나왔다. 재료에 맞춘 조리법은 나오지 않았다. 13번은 직접 음성 모델이 금액 합계를 실행한 유일한 사례였다. |
| 2, 9, 18, 21, 23, 30 · 나머지 제안 | 시간이나 수량의 합, 시작 시각 기록, 카운터가 나왔다. 비를 피할 시간, 첫차 도착, 낭독 시간, 취침 전 사용 제한이나 감축 목표, 야근 수당 대조와 입석 구간 단축은 처리하지 못했다. |

**진단의 의미** · 두 설계기 각각 36건 모두 중간 인식문을 보낸 경우와 마지막 인식문만 준 경우의 최종 화면 명세가 동일했다. 초안의 정확도나 속도 차이는 이 비교에서 알 수 없다. 진단용으로 한글 음절, 영문자, 숫자만 남기면 10건에서 인식문과 원문이 일치했다. 원문으로도 두 설계기가 모두 아무것도 제안하지 못한 요청은 21건이다. **음성을 완벽하게 문자로 옮겨도 현재 설계기의 한계가 남는다.** 기능을 아는지, 낯선 표현에 연결할 수 있는지, 필요한 외부 정보에 접근할 수 있는지 따로 측정할 필요가 있다.

## 재현

저장소 루트에서 Node 22 이상으로 두 설계기를 다시 실행한다. [합성 입력의 전사 이력](results/decoded.json)이 있으므로 이 단계에는 음성 파일이 필요 없다. 마지막 네 줄은 기존 공통 날짜 사례의 재확인이다.

```sh
U=research/acoustic/incremental
O="$U/scope/open"
J="$U/agreement"
R=$(mktemp -d)
node "$O/offers.mjs" "$O/results/decoded.json" > "$R/offers.json"
node "$O/check.mjs" "$R/offers.json" > "$R/check.json"
cmp "$R/offers.json" "$O/results/offers.json"
cmp "$R/check.json" "$O/results/check.json"
node "$J/free_routes.mjs" "$J/results/open-audio.json" "$R/prior.json"
cmp "$R/prior.json" "$J/results/open-specs.json"
node "$J/free_actions.mjs" "$R/prior.json" > "$R/prior-actions.json"
cmp "$R/prior-actions.json" "$J/results/open-actions.json"
```

합성 음성부터 대조하려면 [네 번째 요청 합성](../REPRODUCE.md#replay-the-fourth-trial-from-audio)에서 만든 고정 Zipformer 폴더 `M`과 합성 파일 폴더 `T/wav`를 사용한다. 기존 음성 지문이 다르면 멈춘다. 개인 녹음은 쓰지 않는다.

```sh
python "$O/decode.py" "$M" "$T/wav" > "$R/decoded.json"
cmp "$R/decoded.json" "$O/results/decoded.json"
```

**English** · We re-examined the 36 previously published unrestricted goals. Both text planners passed the shared-cost action using recognized speech. Clean text also recovered a book-loan app. A dated log for watering one plant is reported separately. With clean input, both planners remained silent on the same 21 requests, including two requests for a common date. The direct speech path solved none. This diagnostic does not add new test cases or change the model.
