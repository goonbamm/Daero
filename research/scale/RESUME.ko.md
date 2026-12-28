# CPU 학습을 끊었다 이어가기

[별도 실행기](resume_cpu.py) · [중단과 복구 시험](test_resume_cpu.py) · [훈련 자료 준비](README.md#재현) · [기존 고정 학습기](train_scale.py)

새 실험에서 중간 상태가 필요할 때 쓴다. 한 번에 CPU 한 스레드만 사용한다. GPU로 전환하거나 작업을 자동 재시작하지 않는다. [기존 학습기](train_scale.py)는 검증을 마쳐야 모델을 저장한다. **예전에 남은 진행 로그만으로 가중치나 AdamW 상태를 복구할 수 없다.**

## 작은 파일로 확인

저장소 루트에서 CPU PyTorch 2.8.0과 Python 3.12로 확인했다. 이 예시는 [30만 행 파일](README.md#재현)의 앞 67행과 검증 9행만 쓴다. `DATA`에는 `train.jsonl.gz`와 `valid.jsonl.gz`가 있어야 한다. Bash를 사용한다.

```bash
set -euo pipefail
umask 077
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
d=research/scale
python3 "$d/test_resume_cpu.py"
work=$(mktemp -d)
python3 - "${DATA:?}" "$work" <<'PY'
import gzip, sys
from itertools import islice
from pathlib import Path
src, out = map(Path, sys.argv[1:])
for key, count in (("train", 67), ("valid", 9)):
    with gzip.open(src / f"{key}.jsonl.gz", "rb") as z:
        (out / f"{key}.jsonl").write_bytes(b"".join(islice(z, count)))
PY
opts=(--train "$work/train.jsonl" --valid "$work/valid.jsonl" --size 228k
      --rows 67 --batch-size 4 --steps 21 --seed 403)
python3 "$d/train_scale.py" --device cpu "${opts[@]}" --out "$work/reference"
python3 "$d/resume_cpu.py" "${opts[@]}" --every 3 --until-step 11 --out "$work/first"
python3 "$d/resume_cpu.py" "${opts[@]}" --every 7 --resume "$work/first" --out "$work/second"
python3 - "$work" <<'PY'
import json, sys, torch
from pathlib import Path
def read(folder):
    p = Path(sys.argv[1]) / folder
    report = json.loads((p / "report.json").read_bytes())
    payload = torch.load(p / "model.pt", map_location="cpu", weights_only=True)
    return report, payload["state_dict"]
a, original = read("reference")
b, resumed = read("second")
assert b["resumed_step"] == 11 and b["steps"] == 21
for key in ("files", "size", "steps", "seed", "rows_seen", "first_update", "validation", "mean_loss"):
    assert a[key] == b[key], key
torch.testing.assert_close(original, resumed, rtol=0, atol=0)
print(len(original), "tensors matched")
PY
```

서로 다른 Python 프로세스로 위 조건을 비교했다. 두 실행 모두 83행을 읽었다. **45개 텐서의 값 228,428개가 모두 일치**했다. 첫 갱신 수치, 평균 손실과 검증 결과도 같았다. 이 시험은 학습 재개 동작을 확인한다. 새 앱을 생성하거나 정확도를 다시 평가하지 않았다. 별도 단위 시험에서는 중간 저장 직전과 검증 도중의 중단, 두 번 이어서 학습하기, 데이터나 설정 변경, 파일 손상 및 덮어쓰기 거부도 확인한다.

## 긴 실험에서 지킬 조건

- 전체 데이터로 시작할 때에는 입력을 [압축을 푼 두 JSONL](evidence/expanded.json)로 바꾸고 `--rows 300000 --batch-size 64 --steps 4688`을 처음부터 끝까지 유지한다. 크기는 `228k`, `2m`, `10m` 중 하나다. 먼저 한 조건의 소요 비용을 확인한다. 이 경로는 새 실험 전용이며 기존 고정 실험의 결과에는 포함하지 않는다.
- `--steps`는 전체 학습률 일정이다. 구간의 끝은 `--until-step`에 절대 갱신 번호로 지정한다. 재개할 때 이전 출력 폴더를 `--resume`으로, **존재하지 않는 새 폴더**를 `--out`으로 준다. 원본 폴더는 읽기만 한다. 마지막 구간에서는 `--until-step`을 생략해도 된다.
- `--every`는 중간 저장 간격이다. 기본 250회마다 두 파일을 번갈아 쓰며 구간 종료 시점에도 저장한다. 저장을 마친 파일의 해시를 `latest.json`에 반영한다. 이 파일이 처음 만들어지기 전에 중단되면 복구 지점이 없다. 파일 전환 도중 중단되면 직전 완료 지점을 사용한다. 일반 로컬 Linux 파일 시스템을 기준으로 검증했다.
- 네트워크 가중치, AdamW 모멘트, OneCycleLR 단계, CPU 난수 상태와 누적 손실을 같이 보존한다. 이전의 자료 순서는 같은 시드로 다시 읽어 복원한다. 이 시간은 들지만 이전 갱신을 반복하지 않는다. 재개 시 코드·훈련 파일·검증 파일·시드·배치·전체 일정·기록한 환경이 다르면 거절한다. 다른 CPU나 라이브러리 조합에서 비트 단위 일치를 보장하지 않는다.
- 저장 주기가 짧으면 손실 가능한 작업이 줄고 디스크 쓰기가 늘어난다. 10M에서 FP32 가중치와 두 모멘트만 합쳐 한 번에 약 121MB다. 두 슬롯, 교체용 파일과 최종 모델을 위한 공간을 확보한다. `train_seconds`는 데이터 배치 읽기와 갱신을 더한 값이다. 이전 프로세스의 마지막 저장 도중 걸린 시간과 구간 사이 대기는 누적 시간에 포함되지 않는다.
- 최종 검증까지 끝난 출력에만 `model.pt`와 `report.json`이 있다. 마지막 갱신까지 저장한 뒤 검증 중에 끊기면 이미 저장한 상태에서 검증만 이어간다. 중간 `.pt`는 직접 만든 신뢰할 수 있는 파일만 읽는다. 체크섬은 파일 손상 검사에 사용한다. 모델 파일이나 실행 폴더 전체를 공개 저장소에 넣지 않는다.

## English

Use this optional trainer for a new CPU run. Keep the full schedule fixed and choose a segment boundary with `--until-step`. Point `--resume` at a trusted previous segment and `--out` at a new directory. It restores the optimizer, scheduler and CPU RNG, then reconstructs the seeded data stream. The example above matched all 228,428 parameter values across three separate processes. Only the small recovery test ran here. The archived scale experiments used their original trainer.
