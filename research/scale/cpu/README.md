# Daero Flow · 228K CPU 실험

[사전 계획](PROTOCOL.ko.md) · [요약과 문항별 변화](summary.json) · [새 요청 64개](fresh.json) · [전체 판정](fresh-results.json) · [브라우저 가중치 15개](weights.zip)

**학습 데이터의 양만 늘렸을 때 한국어 요청에 대한 개선은 일관되지 않았다.** 같은 연산 그래프를 일상적인 표현으로 다시 학습한 효과는 세 시드 모두에서 보였다. 공개 Flow와 비교하면 새 문항 성공 수의 중앙값은 한 건 늘었다. 시드 의존성과 구조 정확도 하락 때문에 배포를 보류했다.

## 결과

한 칸의 세 수는 시드 403, 404, 405 순이다. 괄호는 중앙값이다. 공개 Flow는 이전의 다른 학습 절차를 거친 참고 모델이다. 구조는 FP32 검증, 문항은 int8 모델의 JavaScript 직접 예측과 실행 결과다.

| 조건 | 구조 완전 일치 /4,096 | 일상 표현 개발 /32 | 대조 문장 /8 | 두 문장 모두 성공 /4쌍 | 새 요청 /64 |
|---|---:|---:|---:|---:|---:|
| 공개 Flow | 미측정 | 12 | 6 | 2 | 13 |
| 32,768행 | 3880·3839·3864 (3864) | 5·5·7 | 2·3·0 | 0·0·0 | 1·2·15 (2) |
| 300,000행 | 3915·3863·3880 (3880) | 3·6·5 | 1·1·1 | 0·0·0 | 5·3·6 (5) |
| 30만 + 기존 문장 반복 | 3890·3863·3852 (3863) | 4·4·7 | 3·3·0 | 1·0·0 | 4·2·6 (4) |
| 30만 + 규칙 문장 | 3867·3849·3856 (3856) | 3·4·7 | 3·2·2 | 0·0·1 | 5·5·11 (5) |
| 30만 + 일상 표현 | 3628·3659·3646 (3646) | 13·15·13 | 6·3·2 | 2·0·0 | 14·14·30 (14) |

- **규모.** 228,428개 파라미터로 4,688회씩 갱신했다. 32,768행을 반복해 300,032건을 읽은 군과 서로 다른 300,000행을 한 번 읽은 군을 맞췄다. 구조 일치 중앙값은 94.34%에서 94.73%로 올랐다. 새 요청에서는 시드별로 +4, +1, −9건이었다. 3회 평균은 6.00건과 4.67건으로 중앙값 순서와 다르다.
- **표현.** 세 후속 조건은 각 시드의 30만 행 모델에서 시작해 384회씩 갱신했다. 규칙 문장과 일상 표현은 정답 그래프와 학습량이 같다. 일상 표현이 규칙 문장보다 새로 맞힌 수와 놓친 수는 각각 10 대 1, 12 대 3, 21 대 2였다. 문장 길이, 배치, 중복 정도까지 같지는 않다. [데이터 생성](../refresh.py) · [고유 문장 수](extra-manifest.json) · [실행 검사](natural-check.json)
- **회귀.** 일상 표현을 보강한 모델은 구조 일치가 89.01%로 하락했다. 시드 403과 404는 공개 Flow 대비 각각 5개를 새로 맞히고 4개를 놓쳤다. 405는 21개를 새로 맞히고 4개를 놓쳤다. 시험 결과로 시드를 고르면 성능을 과대평가한다. 동일한 64건을 세 번 썼으므로 독립 표본은 192개가 아니다. 요약의 정확 McNemar 검정은 다중 비교 보정 전 탐색치다.

## 무엇을 검사했나

기본 비교의 첫 시드와 개발 결과를 보고 후속 학습 조건을 정했다. [학습 고정](https://github.com/goonbamm/Daero/commit/dee028e) 후 모델과 훈련 자료에 접근하지 않은 두 AI 에이전트가 32문항씩 작성했다. 8개 항목 × 4개 집계 × 전체 또는 그룹별 계산으로 유형을 지정했다. [정규화 대조](fresh-audit.json)에서 훈련·검증·후속 자료 및 기존 평가 136건과 같은 문장은 없었다. 같은 의미나 구조는 있을 수 있다. [채점기와 문항 고정](https://github.com/goonbamm/Daero/commit/d73486d) 후 한 차례 평가하고 저장한 가중치로 재현했다.

[채점기](../fresh.mjs)는 입력 항목, 대표 집계, 그룹 범위를 검사한다. 두 그룹에 9·3·5·13을 번갈아 넣고, 1·17을 더 넣어 두 시점의 실제 수치를 확인한다. 직접 생성 거절도 실패다. 예를 들어 일상 표현 403은 14건 성공, 14건 거절, 36건 의도 불일치였다. 평가 단위는 지정된 기록·집계 요청이다. 자유로운 앱 설계 능력, 화면의 사용성, 지연 시간이나 다른 프레임워크와의 상대 성능은 이 실험으로 알 수 없다.

## 재현

저장소 루트, Python 3.12, Node 24 기준이다. 저장한 모델의 재채점에는 PyTorch와 네트워크가 필요 없다. 가중치는 기존 앱과 분리된 파일이다.

```bash
set -euo pipefail
d=research/scale
work=$(mktemp -d)
python3 -m zipfile -e "$d/cpu/weights.zip" "$work"
python3 "$d/audit_fresh.py" --oracle | node "$d/fresh.mjs" --oracle
node "$d/fresh.mjs" "$work" > "$work/fresh.json"
cmp "$work/fresh.json" "$d/cpu/fresh-results.json"
python3 "$d/summarize_cpu.py" | cmp - "$d/cpu/summary.json"
```

처음부터 학습하려면 [데이터 생성](../README.md#재현) 후 아래를 실행한다. 실측 환경은 CPU PyTorch 2.8.0, 실행당 스레드 1개다. 동시 실행 부하가 달라 로그의 학습 시간을 추론 속도로 비교할 수 없다. 각 폴더에 학습 로그, FP32 보고서, 개발 문항의 FP32 및 int8 판정과 해시를 남겼다. 재학습한 가중치의 해시가 다르면 기존 결과를 덮어쓰지 말고 별도 경로에서 평가한다.

```bash
set -euo pipefail
d=research/scale
base=$(mktemp -d)
for split in train valid; do
  gzip -dc "${DATA:?}/$split.jsonl.gz" > "$base/$split.jsonl"
done
args=(--train "$base/train.jsonl" --valid "$base/valid.jsonl")
python3 "$d/refresh.py" "$base/extra" "${args[@]}"
python3 "$d/audit_fresh.py" --data "$base" --extra "$base/extra" | cmp - "$d/cpu/fresh-audit.json"
for seed in 403 404 405; do
  for n in 32768 300000; do
    name=228k-$n-$seed
    python3 "$d/train_scale.py" --device cpu --size 228k --seed "$seed" --rows "$n" \
      --steps 4688 "${args[@]}" --out "$base/$name" > "$base/$name.log"
    python3 "$d/check_cpu.py" "$base/$name" "$base/js-$name"
  done
  for kind in repeat plain natural; do
    name=tune-$kind-$seed
    python3 "$d/refresh.py" "$base/extra" --valid "$base/valid.jsonl" --style "$kind" \
      --checkpoint "$base/228k-300000-$seed" --out "$base/$name" > "$base/$name.log"
    python3 "$d/check_cpu.py" "$base/$name" "$base/js-$name"
  done
done
```
