# Daero 의도 자료 재현

기준판은 [goonbamm/Daero의 929a361](https://github.com/goonbamm/Daero/tree/929a3619be30b7f57f6331cbde125787cfa09033)이다. 작업 폴더는 저장소 루트 또는 재현 소스 ZIP을 푼 `Daero-Intent-Source`다. 모든 명령은 여기서 실행한다. 아래 예시는 Bash를 사용한다.

## 1. 저장된 실험을 인터넷 없이 확인

Linux x86-64, Node.js 24.22.3, Python 3.12.14, Bash, gzip, cmp, cp를 사용했다. Python 최적화 옵션은 끈다. 결과 폴더의 상위 폴더가 있어야 하며 결과 폴더는 존재하지 않아야 한다. 실패하면 실패한 폴더를 보존하고 다음 실행에 새 이름을 쓴다.

```sh
d=research/intent-data
out=../intent-run
DAERO_NO_HTML=1 PYTHON=python3 bash "$d/reproduce.sh" "$out"
python3 "$out/conservative/load_data.py" --holdout 0
python3 "$out/review_summary.py" --data "$out" "$out/review.json"
```

성공하면 `Verified`와 경로가 나온다. 검증 15개가 모두 실행돼야 한다. 표준 호출에서는 자료를 생성하고, 별도 계산과 오답을 대조하고, 개발 원문과 저장된 중간 전사로 기존 텍스트 설계기를 실제 실행한다. 음향 모델의 기존 출력·처리 시간과 브라우저 측정값은 재집계한다. 이 경로는 TTS 합성, Zipformer 추론, 브라우저 실행 또는 모델 학습을 시작하지 않는다. 별도 패키지 설치와 GPU가 필요 없다.

- `results`의 동결된 파일을 자동 대조한다. 원문의 정답, 반복 입력, 질문과 대안, 후속 이력은 분리한다. 선택 부록의 수정 전후 검사도 재현한다.
- 로더는 각 묶음에서 첫 요청 512/128, 후속 128/32, 정정 832/208, 인위적 선택 768/192, 외부 연결 구분 128/32를 출력한다. 단위는 학습용 행과 검증용 행이다. 상황 단위로는 64/16이다.
- 별도로 검사만 하려면 `DAERO_INTENT_DATA="$out" node --test --test-isolation=none "$d"/*.test.mjs`를 실행한다. 변수 없이 실행하면 생성된 자료가 필요한 테스트를 건너뛴다.

### 예전 Flow 30만 건까지 비교

기존 `train.jsonl.gz`와 `valid.jsonl.gz`가 있다면 아래처럼 지정한다. 압축 해제한 각 스트림의 해시가 `research/scale/evidence/expanded.json`과 일치해야 한다. 첫 요청 1,120건, 수동 입력으로 바꾼 추가 문장 80건을 비교한다. 원본이 없으면 이 단계만 건너뛴다. 이전 자료 자체는 ZIP에 포함하지 않는다.

```sh
DAERO_NO_HTML=1 DAERO_SCALE_DIR=/path/to/flow-corpus PYTHON=python3 \
  bash "$d/reproduce.sh" ../intent-prior-run
```

## 2. 로컬 HTML 만들기와 화면 측정

검수 HTML은 전체 자료에 포함되어 있다. 다시 만들려면 `package-lock.json`의 개발 의존성을 사용한다. `npm ci`는 새로 푼 소스에서 한 번 실행한다. 캐시가 없으면 네트워크가 필요하다. 저장된 화면은 esbuild 0.25.12, Playwright 1.56.1, axe-core 4.11.0, Chromium 156.0.8078.79에서 확인했다.

```sh
npm ci
node "$d/viewer/build.mjs" "$out" "$out/Daero-Intent-Lab.ko.html"
CHROMIUM_PATH=/usr/bin/chromium node "$d/viewer/check.mjs" \
  "$out" "$out/Daero-Intent-Lab.ko.html" "$out/screens"
```

브라우저 실행 파일은 환경에 맞춰 지정한다. 이 환경의 정책이 로컬 파일 주소 탐색을 막아 검사는 동일한 HTML 문자열을 `page.setContent`로 로드한다. 검증한 파일의 SHA-256은 `40f8375658fae3af03c9a8f84e0e5c37d920b70ec0082ea8efc7675da934de00`이다. 글꼴과 실행 환경이 달라지면 화면 픽셀이 달라질 수 있다.

실시간 화면 교체까지 새로 측정하려면 아래 명령을 사용한다. 브라우저 검사는 CPU를 사용한다. `screens`에는 검수 도구 결과가, `surface-repeat`에는 새 화면 재생 기록이 들어간다. 예전 `dev/surface-report.json`은 유지한다. 두 환경의 시간이 같을 필요는 없다.

```sh
DAERO_BROWSER_TEST=1 DAERO_SCREEN_REPLAY=1 CHROMIUM_PATH=/usr/bin/chromium \
  PYTHON=python3 bash "$d/reproduce.sh" ../intent-screen-run
```

## 3. 선택 사항 · 합성 음성과 음성 모델을 처음부터 실행

이 절차는 **전체 기준 저장소에 이 연구 폴더를 추가한 환경**에서만 사용한다. 재현 소스 ZIP은 저장된 결과를 확인하는 데 필요한 파일만 담았다. `changes.patch`를 기준판의 새 작업 사본에 적용하는 방법은 소스 ZIP의 안내를 따른다. 위의 기본 재현도 이 복사본에서 먼저 끝낸다.

[기준판 음성 환경 안내](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/REPRODUCE.md)의 수동 설치 절차를 따른다. FFmpeg, Python 환경, 고정된 한국어 Zipformer와 Supertonic 2 모델이 필요하다. Supertonic 2의 OpenRAIL 조건은 별도다. `TTS`와 `ZIP`은 각각 합성기와 인식기의 로컬 **디렉터리**다. `results/timed-env.json`에서 모델 해시, Python과 추론 모듈 버전을 확인한다. 새 합성 폴더를 사용한다. 첫 합성에서 지원하지 않았던 가운뎃점 처리 때문에 `pronunciation.jsonl`을 쓴다.

```sh
set -e
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
d=research/intent-data
out=../intent-run
TTS=/path/to/supertonic-2
ZIP=/path/to/zip-stream
fresh=../intent-audio-new
WAV="$fresh/wav"
mkdir "$fresh"
mkdir "$fresh/dev" "$WAV"
cp "$out/dev/voice.jsonl" "$out/dev/pronunciation.jsonl" "$fresh/dev/"
python3 research/acoustic/synthesize.py "$TTS" "$WAV" "$fresh/dev/pronunciation.jsonl" --jobs 1
python3 "$d/speech/recognize.py" "$ZIP" "$WAV" "$fresh/dev" --check
python3 "$d/speech/recognize.py" "$ZIP" "$WAV" "$fresh/dev"
cmp "$fresh/dev/streams.jsonl" "$out/dev/streams.jsonl"
node "$d/speech/limits.mjs" "$fresh/dev" "$WAV"
node "$d/speech/energy.mjs" "$fresh/dev" "$WAV"
python3 "$d/speech/timed.py" "$ZIP" "$WAV" "$fresh/dev"
node "$d/speech/plan-times.mjs" "$fresh/dev/timed.jsonl" > "$fresh/dev/plan-times.jsonl"
```

`cmp`가 다르면 여기서 중단하고 PCM과 인식 차이를 새 실험으로 분리한다. 정답과 음향 추론 기록을 묶는 검사를 해제하지 않는다. 추론과 화면 시간은 CPU와 부하에 따라 변한다. 측정 당시 `timed.py`와 현재 소스의 차이는 가져오는 두 함수의 나열 순서다. 측정 당시 파일은 소스 ZIP의 `measured/timed.py.txt`에 보존했다.

기존 검사에서 요구하는 원문·기준 제안·최초 시간 기록은 그대로 두고 새 패킷 시간만 다른 폴더에서 합산한다. 새로 얻은 `speech-times.jsonl`은 `fresh/dev`에서 따로 비교한다.

```sh
cp -R "$out/dev" "$fresh/join"
for f in limits.jsonl energy.jsonl timed.jsonl timed-env.json plan-times.jsonl
do
  cp "$fresh/dev/$f" "$fresh/join/$f"
done
node "$d/speech/latency.mjs" "$fresh/join"
```

`$fresh/join/latency-report.json`이 새 결과다. 그 폴더로 복사된 `surface` 파일들은 옛 브라우저 결과이므로 새 시간으로 인용하지 않는다. 앞 절의 화면 검사는 저장된 음성 측정과 새 브라우저 시간을 결합하는 방식이다.

## 4. 보존 확인

원래 저장소에서 `npm test`와 `python3 -B research/relations/field/freeze.py`를 실행했다. 기존 테스트 504개가 통과하고 동결한 파일 332개가 일치했다. 새 자료와 코드는 `research/intent-data/`에만 있다. 전체 저장소가 필요한 두 명령은 축약 소스의 검증 절차에 포함하지 않는다.
