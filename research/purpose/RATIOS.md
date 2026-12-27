# 수량과 집단 비율을 스스로 계산하는가

목적은 세 가지 관계를 새 이름과 말투에 적용할 수 있는지 확인하는 것이다. 개발자가 구현을 알고 문장을 작성하는 기능 시험이다. 일반적인 발화 성공률을 추정할 수 없다. 앞선 네 묶음의 40건이나 기존 음성 16건에 더하지 않는다.

[처음 비교할 판본](https://github.com/goonbamm/realtime-genapp/tree/149ebe6dc4c781cc0ab6a832e041d105b36dbf8a)과 [새 판본](https://github.com/goonbamm/realtime-genapp/tree/83b41e35e1a365a0f08924c37f911b91291a2355) 두 개, [판정 코드](ratio-check.js), 이 계획을 먼저 고정한다. 그 뒤에 문장을 쓰고 최초 실행 전에 원문과 해시를 공개한다. 목표나 수치를 예시 또는 학습 자료에서 가져오지 않는다. 문장에 필요한 관측값과 결과를 담되 어떤 화면을 만들고 어떤 버튼을 누를지는 지시하지 않는다.

## 세 가지 검사

| 유형 | 건수 | 필요한 동작 |
| --- | ---: | --- |
| 일정 시간의 생산량 | 8 | 한 묶음을 재는 시간, 수량, 전체 작업 시간이 말한 값과 단위로 들어가야 한다. 세 입력을 각각 바꿔 매번 결과를 확인한다. |
| 두 총량의 비 | 8 | 장소나 대상별로 두 수치를 따로 합한 뒤 나눠야 한다. 네 번의 관측으로 순위가 두 번 뒤집혀야 한다. |
| 전체 중 일부의 비율 | 8 | 관측마다 전체와 해당 건수를 넣는다. 집단별 백분율과 순위가 같이 바뀌어야 한다. |

- 수량에는 익숙한 개수 단위 4개와 두 번 언급되는 새 단위 4개를 쓴다. 개수는 완성된 정수만 세고 나머지는 연속량으로 본다. 표본 시간은 분, 전체 시간은 분 또는 시간이다. 원래 값으로 한 번, 수량을 17로, 표본 시간을 13분으로, 전체 시간을 원래 단위로 5로 바꿀 때마다 다시 계산한다.
- 비교에는 각 유형별로 높은 값 4개, 낮은 값 4개를 요청한다. 서라와 동루 두 집단에 총량은 (1, 20), (2, 12), (9, 18), (2, 58)을, 백분율은 (2, 2), (10, 3), (18, 0), (20, 20)을 넣는다. 순서대로 서라, 동루, 서라, 서라에 관측을 추가한다. 두 번째부터 한 번 추가할 때마다 양쪽 수치와 순서를 검사한다. 서라의 값은 각각 20 → 3.8 → 8과 100% → 10% → 55%다. 기록별 비율을 평균하면 통과하지 못한다.
- 검사기는 보이는 항목 이름과 자료형을 통해 역할을 구별한다. 수치 오차는 0.0051 미만이다. 올바른 앱도 다른 동의어나 표현을 쓰면 통과하지 못할 수 있다. [검사기 자체 테스트](../../tests/ratio-check.test.js)는 잘못된 단위, 역할, 순위, 수치, 평균, 누락된 동작을 거부해야 한다.
- 두 판본에 동일한 합성 음성을 주고, 같은 문장을 글로도 따로 준다. 판정 정보와 음원 길이는 설계기에 전달하지 않는다. 음성 입력 중에 모두 조작한 최초 시점부터 끝까지 결과가 유지돼야 한다. [본 시험](PROTOCOL.md)의 말끝, +250ms, +2초, 최종 성공 여부를 기록한다. 글 입력은 최종 성공 여부만 비교한다. 재생 중 음성 인식으로 단위가 달라져도 원문 기준을 유지한다.
- 모든 질문과 실패를 남긴다. 자동 통과를 받은 경우 내보낸 앱을 다시 조작한다. 질문의 조건이나 의미가 손상되었으면 양쪽에 같은 검토 기준을 적용해 제외한다. 검토로 실패를 통과시킬 수 없다. 앱을 수정해 다시 실험하면 별도 항목으로 표시한다.

## 재현

[판정 기준을 정한 뒤](https://github.com/goonbamm/realtime-genapp/commit/40ea68cbdb27fce570e32e7aa887c120eef0f962) [질문 24건](corpus/ratios.jsonl)을 작성했다. SHA-256은 `bbde7ec7517f4f00cc40d2ea285dd0810ddeb7d52ee1aabb3b255aefb95cb302`이다. [모델과 합성 환경](README.md)을 준비한 후 Git 이력이 있는 소스에서 실행한다.

```sh
out=$(mktemp -d)
input=research/purpose/corpus/ratios.jsonl
python3 research/generation/speech.py --models "$MODELS" --field --everyday --study "$input" --audio "$out/wav"
for tag in before after
do
  rev=$(node -p "require('./research/purpose/ratios.lock.json').$tag")
  bash research/purpose/trial.sh "$rev" "$input" "$out/wav" "$out/ratios-$tag" voice
  bash research/purpose/trial.sh "$rev" "$input" "$out/wav" "$out/ratios-$tag-typed" typed
done
node research/purpose/ratios.js --directory="$out"
```
