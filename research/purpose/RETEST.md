# 같은 말에 대한 수정 효과

[처음 들은 결과](VALIDATION.md) · [네 묶음의 원문](corpus) · [채점기](evidence.js) · [전체 기록](../results/purpose)

## 재시험 계획

처음 보는 문장으로 진행한 네 실험은 끝났다. 같은 과제군에서 추가로 뽑지 않는다. 이 재시험에서는 앞선 실패를 읽고 수정한 [6c3aaa3](https://github.com/goonbamm/realtime-genapp/commit/6c3aaa347b9a82ea0c27c62957fc9ee0bd2f8162)으로 40건씩 네 묶음의 음성과 글 입력을 다시 실행한다. 개발에 노출된 요청이다. 이 결과로 처음 보는 문제의 성공률을 추정할 수 없다.

- 네 묶음, 두 입력 경로, 기존 16건 모두 같은 코드로 실행한다. 원래 음성 해시와 순서를 대조한다. 음성은 앱이 말을 듣는 동안 실제 Chromium 화면에서 사용자의 목적에 해당하는 조작을 끝내야 한다. 말끝 직후와 2초까지도 집계한다. 글 입력은 별도로 측정한다.
- 앱이 작동해도 시간이나 날짜를 다른 역할의 입력란에 적었거나 요청의 중요한 조건을 잃었다면 제외한다. 자동 판정으로 실패한 앱을 검토로 통과시킬 수 없다. 마지막 묶음 중 앞선 문장과 겹친 두 건도 그대로 실패로 남긴다.
- [첫 화면 검사](evidence.js)는 이전 시험에서 읽은 문장 24건에 요구된 값과 역할을 추가로 확인한다. 사용자가 조작을 시작하는 화면과 내보낸 앱의 초기 상태를 점검한다. 예를 들어 앱이 가격 상한을 틀리게 설정하면 이후에 검사기가 상한을 바꿔 순위가 맞아도 통과시키지 않는다. 모호한 ‘한천 원’은 1,000원을 가정하고 추정임을 명시해야 한다. ‘한쪽수’는 보수적으로 하루 한 쪽을 요구한다. 횟수를 요청한 당번표는 네 번의 교대마다 직전 담당자의 수치만 증가해야 한다.
- 이 추가 검사를 과거 다섯 번의 비교에 적용했을 때 사람이 제외했던 사례와 일치했다. 기존 대비판의 제외 사유는 보존한다. [테스트](../../tests/purpose-evidence.test.js)에서 확인한다. 판정 항목과 ID는 제품에 전달하지 않는다.
- [개발 문장 81건의 출력](../results/purpose/design-v5.json)은 바로 앞 [검증 후보](../results/purpose/design-v4.json)와 같다. SHA-256은 `f957eec31a27a8663bf36ef93a2b1773b04676339a161b515d1df01af78bea2e`이다. 이 자료는 구조가 바뀌었는지 확인할 때만 사용한다.

## 재현

[모델과 음성 준비](README.md)를 마치고 기존 16건의 WAV 파일을 `$LEGACY`에, 네 묶음을 각각 `$AUDIO/first`, `$AUDIO/second`, `$AUDIO/third`, `$AUDIO/validation`에 둔다. Git 이력이 필요하다. 실제 수집 파일에는 기기별 부하와 인식 차이가 반영된다.

```sh
out=$(mktemp -d)
rev=6c3aaa347b9a82ea0c27c62957fc9ee0bd2f8162
bash research/purpose/trial.sh "$rev" research/goals/everyday.jsonl "$LEGACY" "$out/everyday-v5" everyday
for key in first second third validation
do
  for mode in voice typed
  do
    suffix=""
    if [ "$mode" = typed ]; then suffix="-typed"; fi
    bash research/purpose/trial.sh "$rev" "research/purpose/corpus/$key.jsonl" "$AUDIO/$key" "$out/$key-v5$suffix" "$mode"
  done
done
```
