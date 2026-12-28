# Kaggle에서 Daero Flow 실행 준비

[pack.py](pack.py)는 네트워크를 사용하지 않는다. 로컬의 새 디렉터리에만 파일을 만들며 로그인, 제출, GPU 할당은 별도 작업이다. 아래 명령은 Bash와 Kaggle 공식 CLI 2.2.6 기준이다. 저장소 루트에서 실행한다.

## 이번 실험의 자동 실행 한도

기존 두 검증 작업 상한 600초와 300초, 네 조건을 한 작업에서 비교하는 예비 실행 900초와 본 실행 3,300초를 합쳐 최대 85분이다. 두 장을 모두 계산해도 **170 GPU분**이다. 무료 잔여 시간과 갱신 시각을 확인하고, CUDA 업데이트 검증과 예비 실행이 성공한 경우에만 다음 작업으로 진행한다. 예상 본 실행이 2,600초를 넘으면 멈춘다. 재제출과 추가 시드는 허용하지 않는다. 로컬 감시 한도는 별도로 3시간이며 원격 배정 대기는 GPU 실행 시간과 다르다. [자세한 조건](cpu/PROTOCOL.ko.md)

아래는 별도 재현 절차다. 이미 제출한 작업에 더해 실행하지 않는다.

## 오프라인 준비

`OWNER`는 Kaggle 사용자명, `DATA`는 검증한 데이터 디렉터리로 설정한다. 인증 파일은 저장소와 모든 업로드 폴더 밖에 둔다. 토큰은 스크립트, 명령 인자, 노트북에 넣지 않는다.

```bash
umask 077
work=$(mktemp -d)
slug=daero-flow-300k-v1
pack=research/scale/pack.py
python3 research/scale/test_pack.py
smoke=$(python3 "$pack" "$work/smoke" --owner "${OWNER:?}")
corpus=(--owner "$OWNER" --data "${DATA:?}" --dataset "$slug")
dataset=$(python3 "$pack" "$work/corpus" "${corpus[@]}" --prepare-dataset)
trial=$(python3 "$pack" "$work/trial" "${corpus[@]}" --size 228k --steps 20)
printf '%s\n' "$work" "$smoke" "$dataset" "$trial"
```

- 셋 중 첫 커널은 데이터 없이 228,428개 파라미터로 CUDA 업데이트 한 번을 시도한다. 두 번째 커널은 입력 속도와 메모리 확인용 20스텝이다. GPU가 없으면 종료한다.
- 데이터 폴더에는 `train.jsonl.gz` 30만 행과 `valid.jsonl.gz` 4,096행, `manifest.json`, 비공개 생성용 메타데이터만 복사한다. 로컬에서 매니페스트의 행 수 필드와 파일 해시를 검사한다. 실제 행과 정답 검사는 생성 단계에서 별도로 한다.
- 커널에는 지정한 Python 파일 5개와 LICENSE를 포함한다. 인터넷 접근은 끈다. 데이터 변경을 감지하기 위해 Kaggle이 압축을 풀면 JSONL 본문 해시를, 압축 파일이 남아 있으면 압축본 해시를 검사한다. 매니페스트도 대조한다. 코드, 설정 또는 데이터가 바뀌면 커널 ID의 마지막 해시도 달라진다.

## GPU 검증 순서

여기부터는 인증 후 수행할 **별도 원격 작업**이다. 아래 항목을 한꺼번에 실행하지 않는다. 기존 결과를 덮어쓰지 않도록 새 ID만 사용한다.

1. 공식 CLI에서 `kaggle quota --format json`을 실행한다. 매 제출 직전에 GPU의 실제 잔여 무료 시간과 갱신 시점을 확인한다. 주간 30시간 전부가 남았다고 가정하지 않는다. 유료 전환이나 과금, 한도 불명, 다른 작업과의 충돌이 예상되면 제출하지 않는다. 요청 시간과 여유분을 합친 만큼 남아야 한다.
2. `$work/smoke/kernel-metadata.json`의 소유자, 비공개 설정, GPU와 인터넷 설정을 확인한다. 첫 제출은 `kaggle kernels push -p "$work/smoke" --timeout 600`으로 제한한다. 단위는 초다. `kaggle kernels status "$smoke"`로 상태를 확인하고 완료 후 `kaggle kernels output "$smoke" -p "$work/smoke-result"`로 결과를 받는다.
3. `daero/report.json`의 장치가 cuda이고 GPU 이름, 1스텝, 유한한 손실, 양수인 `first_update.max_abs_delta`가 기록됐는지 확인한다. `daero/bundle.json`에 코드 해시와 인자가 남아야 한다. 이 조건을 충족하기 전에는 다음 작업을 실행하지 않는다.
4. `$work/corpus`의 파일 네 개와 메타데이터를 확인한다. `kaggle datasets create -p "$work/corpus" --keep-tabular`로 **비공개** 생성한다. 공개 옵션을 사용하지 않는다. `kaggle datasets status "$dataset"`으로 준비 상태를 확인한다. 계정 소유와 비공개 여부를 확인한 뒤 잔여 무료 시간을 다시 조회한다.
5. `kaggle kernels push -p "$work/trial" --timeout 900`으로 20스텝을 측정한다. 위와 같은 절차로 `$trial`의 결과를 새 경로에 받는다. 모델별 처리량과 검증 비용을 측정해 실행 상한을 정한다. 예상 소요 시간과 여유분이 무료 한도 안에 들어가는 작업만 하나씩 제출한다.

## 확대 실험

아래 예시는 2M 학습용 디렉터리만 준비한다. 4,688은 배치 크기 64에서 30만 건 한 차례 분량의 예시다. 실제 처리량을 확인한 뒤 전체 비교군의 업데이트 수를 동일하게 고정한다.

```bash
python3 "$pack" "$work/scale-2m" "${corpus[@]}" --size 2m --rows 300000 --steps 4688 --seed 403
```

모델 크기는 `228k`, `2m`, `10m` 중에서 선택한다. 데이터 효과를 비교하려면 `--rows 32768`로 같은 파일의 앞부분을 사용한다. 새 디렉터리에 매 실행의 `model.pt`, `report.json`, `bundle.json`을 보관한 뒤 해시를 대조한다. 학습 체크포인트를 기존 배포용 모델에 덮어쓰지 않는다.

## 비교군을 한 번에 준비하기

`--size comparison`은 같은 비공개 GPU 작업 안에서 네 조건을 순차 실행한다. 228K의 32,768행과 300,000행, 2M과 10M의 300,000행 순서다. 각 결과는 `daero/모델-행수/`에 따로 저장된다. 하나라도 실패하면 중단한다. 20단계 예비 실행과 4,688단계 본 실행을 지원한다.

```bash
python3 "$pack" "$work/check" "${corpus[@]}" --size comparison --steps 20
python3 "$pack" "$work/group-403" "${corpus[@]}" --size comparison --steps 4688 --seed 403
```

이 명령은 로컬 파일만 작성한다. CUDA 단일 갱신을 검증한 다음 예비 실행을 제출한다. 네 모델의 처리 시간, 검증 결과, 가중치 파일 해시와 무료 시간을 확인해야 본 실행으로 넘어간다. 작업 대기 시간은 실제 학습 시간과 분리한다. 태스크를 다시 시작하기 전 동일 ID의 기존 작업과 결과를 조회한다.
