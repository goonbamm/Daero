# Daero · 마이크 입력을 언제 끝낼까

기본은 **입력 종료** 버튼이다. [로컬 마이크 설치](../REPRODUCE.md#microphone) 후 아래 주소에서 자동 종료를 선택할 수 있다. 마이크를 켜기 전에 **1.6초간 조용하면 마이크 입력 종료**를 선택해도 같다.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 \
  python research/acoustic/serve.py ../daero-voice-data/zip-stream --agreement
```

[자동 종료 켜기](http://127.0.0.1:8787/?mode=staged&end=auto) · [직접 끝내기](http://127.0.0.1:8787/?mode=staged) · [음성 모델](../incremental/agreement/README.md) · [기존 시험 결과](../incremental/agreement/RESULTS.ko.md)

말을 하는 중에 편집과 계산을 시작할 수 있다. 1.6초는 마이크를 닫기 전 기다리는 시간이다. 중간에 ‘이어 말해도 돼요’가 뜨면 조건을 더 말할 수 있다. 기다리지 않고 **입력 종료**를 누르거나 **취소**할 수 있다. 무음이 길어도 14초 입력 제한은 유지한다. 마이크에서만 사용하는 선택 기능이다. 예시 파일은 끝에서 자동으로 마친다.

**한계** · 배경 소리, 조용한 목소리, 긴 생각 시간으로 인해 늦게 끝나거나 중간에 잘릴 수 있다. 말이 없을 경우에는 14초까지 자동 감지가 시작되지 않을 수 있다. 같은 발화를 끝까지 들었을 때도 추가된 무음에 따라 모델의 결론이 달라졌다. 여러 조건을 덧붙이거나 끝을 확실히 정해야 할 때는 수동 종료를 권장한다.

## 입력이 끝날 때까지

- [AudioWorklet](../web/pcm.js)이 80ms마다 16kHz 모노 PCM16 1,280개를 전송한다. 마이크 입력에서는 조용한 구간도 서버에 같은 간격으로 보낸다. 녹음이나 인식문을 파일에 남기지 않는다.
- [에너지 검사](../web/endpoint.js)는 전송한 패킷을 20ms씩 나눠 인접 네 샘플의 평균을 낸 뒤 직류 성분을 뺀 전력을 계산한다. 최근 최대 2.4초의 음량 분포 중 하위 10% 부근을 배경으로 본다. 시작하려면 대략 배경보다 9dB 큰 소리가 최근 320ms 중 160ms 이상 있어야 한다. 시작 후에는 더 약한 소리도 계속 말하는 신호로 취급한다. 실제 임계값에 상하한을 둔다. 음성과 다른 소리를 분류하는 학습 모델은 없다.
- 조용한 시간이 1.6초가 돼도 같은 패킷 안에서 다시 소리가 나면 대기를 취소한다. [브라우저](../web/app.js)가 종료를 결정하면 장치를 먼저 멈추고 대기열과 마지막 부분 패킷을 비운 다음 종료 메시지를 한 번 보낸다. 사용자 취소는 확정 메시지를 보내지 않는다. 음성 입력 중 새로고침하면 입력은 사라진다.

## 살펴본 문장에서 고른 값

[기존 개발 발화 144건](results/dev.json)과 [이미 공개한 세 번째 시험의 180건](results/pauses.json)을 사용했다. 같은 발화에 320~640ms의 시작 무음을 더했다. ‘잡음’은 음량을 4분의 1로 줄이고 약 −48dBFS의 균일 분포 잡음을 더했다. ‘중간 쉼’은 각 발화의 샘플 절반 지점에 320ms의 무음을 넣었다. 세 조건의 사례는 같은 원음에서 나왔으므로 합치지 않는다.

| 무음을 기다린 길이 | 원음에서 이른 종료 /180 | 잡음 /180 | 중간 쉼 /180 |
| ---: | ---: | ---: | ---: |
| 960ms | 5 | 8 | 19 |
| 1,120ms | 1 | 4 | 8 |
| 1,280ms | 0 | 1 | 5 |
| 1,440ms | 0 | 0 | 1 |
| **1,600ms** | **0** | **0** | **0** |

처음의 단순 음량 비교에서는 개발용 원음 144건 중 39건이 320ms에서 잘렸다. 음량 평활과 시작·계속 기준을 분리하고 960ms로 늘리자 개발용 세 조건에서 조기 종료가 없었다. 그러나 이전 시험에서는 중간에 조건을 덧붙일 때 문제가 다시 드러났다. 그래서 위 다섯 값을 비교해 가장 긴 값을 선택했다. **이 180건은 개발에 사용했다.** 사람이 실제로 부탁하는 180건이나 새 블라인드 결과로 볼 수 없다.

[선택한 설정](results/selected.json)은 원음 끝에서 감지 신호까지 중앙값 1,633.5ms, p95 1,673.5ms였다. 오디오 패킷 시각 기준이다. 장치, 큐, VM과 화면이 더 쓰는 시간은 포함하지 않는다.

## 무음이 앱의 동작에도 영향을 주나

[같은 180건](results/effect.json)의 원음에 동일한 짧은 시작 무음을 더한 뒤, 마지막 음성이 담긴 패킷에서 누른 이상적인 수동 종료와 감지기가 멈춘 패킷을 각각 별도 Zipformer 스트림에 넣어 [앱을 실행했다](report.mjs). 이 실험에는 잡음이나 중간 쉼을 넣지 않았다. 이전 시험과 시작 정렬이 달라서 이전 분모나 처리 시간에 합치지 않는다.

| 종료 방식 | 지원 정답 /120 | 지원 오답 | 지원 보류 | 범위 밖 확정 /60 |
| --- | ---: | ---: | ---: | ---: |
| 직접 끝내기 | 102 | 2 | 16 | 7 |
| 자동으로 끝내기 | 106 | 2 | 12 | 10 |

수동으로 맞힌 102건은 유지했고 보류 4건이 정답으로 바뀌었다. 범위 밖 입력에서는 보류 3건이 오답으로 바뀌었다. 마이크가 붙이는 부분 패킷과 브라우저 대기열은 [별도 가상 마이크 실험](results/browser.json)에서 확인했다. 약 3.01초 길이의 합성 문장 뒤에 3초의 무음을 붙였다. 파일 끝 자체는 무음으로 간주할 수 없어서 원래 파일만 넣은 첫 시도는 실패했다. 무음이 포함된 검사에서는 58번째 패킷에서 종료했고 팀별 점수 합계에 47을 추가했다. 자동·수동·취소 모두 장치를 해제했다. 실제 마이크와 사람의 요청 성공률은 알 수 없다.
## 파일 재생 시각과 실제 화면

가상 마이크와 별개로 예시 재생기도 손봤다. 기존 구현은 80ms를 기다리고 한 블록을 보낸 다음 다시 80ms를 기다렸다. 그 사이에 화면을 그리거나 타이머가 늦어지면 지연이 누적됐다. 지금은 발화 시작 시각을 기준으로 매 패킷이 도착할 시점을 미리 계산한다. 앞선 타이머가 늦게 끝나도 다음 목표 시각은 그대로다. 브라우저의 단조 시계와 오디오 재생 시계가 모두 해당 지점을 넘을 때만 보낸다. 마지막 블록은 남은 음성의 길이만 기다리고 무음으로 채운다.

[기존 54회](../incremental/agreement/results/live.json)와 [변경 후 54회](results/timed.json)를 대조했다. [사전에 정했던 18개 요청](../incremental/agreement/BROWSER.ko.md)을 세 경로로 한 번씩 재생했다. [전체 3,609개 패킷](results/clock.json) 중 음성 길이를 기준으로 한 전송 가능 시각보다 일찍 전송한 패킷은 없었다. 모든 실행에서 PCM, 최종 프로그램, VM 정답 여부와 47을 추가한 결과가 원래 기록과 일치했다. 이는 과거 시험의 재생기를 바꾼 후속 검사다.

| 경로 | 변경 | 음성 끝→종료 신호 | 종료 신호→화면 | 음성 끝→화면 |
| --- | --- | ---: | ---: | ---: |
| 동의 확인 | 전 | 136.4 / 246.8 | 72.6 / 106.0 | 210.7 / 319.4 |
| 동의 확인 | 후 | 24.7 / 318.3 | 81.0 / 176.9 | 113.1 / 398.8 |
| 직전 직접 | 전 | 114.2 / 248.4 | 85.7 / 116.4 | 205.9 / 339.5 |
| 직전 직접 | 후 | 37.4 / 155.5 | 95.6 / 201.0 | 144.8 / 280.0 |
| 전사 후 설계 | 전 | 158.5 / 348.9 | 81.8 / 98.9 | 251.1 / 437.0 |
| 전사 후 설계 | 후 | 26.5 / 95.9 | 97.2 / 177.9 | 135.9 / 185.9 |

단위는 ms, 각 칸은 지원 요청 12건의 중앙값과 p95다. 여기에서 p95는 최댓값이다. 음성 끝은 재생 시작 시각에 WAV 길이를 더한 값이고, 종료 신호는 **브라우저가 보낸 시각**이다. 화면은 최종 상태가 관찰된 첫 애니메이션 프레임이다. 동의 확인 경로에서 음성 끝부터 화면까지 중앙값은 줄었지만 최댓값은 늘었다. 가장 늦은 `sealca003`은 음성 길이 6,594ms에 종료 신호를 6,912.3ms에 보냈다. 개별 실행은 시스템 부하와 장치 시계의 영향을 받는다. 이 수치에는 물리 마이크나 자동 종료 대기가 들어 있지 않다.


## 재현

[세 번째 시험 설치](../incremental/agreement/REPRODUCE.md)를 따라 Node 22 이상, Chromium, Playwright, Python, 모델과 합성 음성 폴더를 준비한다. 저장소에는 원음이 없다. 아래에서 `M`은 한국어 Zipformer 폴더, `W`는 개발 음성 작업 폴더, `T`는 세 번째 시험 작업 폴더다. 시간이나 하드웨어에 따른 차이가 있는 브라우저 결과는 다시 잰 파일을 원본과 별도로 보관한다.

```sh
A=research/acoustic
E="$A/endpoint"
J="$A/incremental/agreement"
V="$A/incremental/context"
R=$(mktemp -d)
node --test "$E/endpoint.test.mjs"
node "$E/report.mjs" "$E/results/selected.json" "$E/results/turns.jsonl.gz" > "$R/effect.json"
cmp "$E/results/effect.json" "$R/effect.json"
node "$J/verify_browser.mjs" "$J/results" "$E/results/timed.json"
node "$E/clock.mjs" "$J/results/live.json" "$E/results/timed.json" > "$R/clock.json"
cmp "$E/results/clock.json" "$R/clock.json"
```

위 검사는 내려받은 기록만 사용한다. 아래에서는 실제 합성 WAV를 읽는다. `W/wav`는 [두 번째 개발 발화](../incremental/context/data/dev.jsonl), `T/wav`는 [세 번째 시험 발화](../incremental/agreement/data/holdout.jsonl)와 `example.wav`가 들어 있는 폴더다.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
node "$E/measure.mjs" "$V/data/dev.jsonl" "$W/wav" development > "$R/dev.json"
node "$E/measure.mjs" "$J/data/holdout.jsonl" "$T/wav" diagnose > "$R/pauses.json"
node "$E/measure.mjs" "$J/data/holdout.jsonl" "$T/wav" check > "$R/selected.json"
for f in dev.json pauses.json selected.json
do
  cmp "$E/results/$f" "$R/$f"
done
python "$E/replay.py" "$M" "$T/wav" "$R/selected.json" "$R/turns.jsonl.gz"
node "$E/report.mjs" "$R/selected.json" "$R/turns.jsonl.gz" > "$R/effect-new.json"
cmp "$E/results/effect.json" "$R/effect-new.json"
```

[두 로컬 서버](../incremental/agreement/REPRODUCE.md)를 각각 18644(`--agreement`), 18645(`--head "$V/model"`)에서 실행한다. 두 서버에 모두 `--example "$T/wav/example.wav"`를 준다. 시스템 Chromium을 쓰는 경우 `CHROMIUM_PATH`에 실행 파일 경로를 지정한다.

```sh
node "$E/browser.mjs" http://127.0.0.1:18644 "$T/wav/example.wav"
node "$J/browser.mjs" http://127.0.0.1:18644 http://127.0.0.1:18645 "$T/wav" "$R/timed.json"
node "$J/verify_browser.mjs" "$J/results" "$R/timed.json"
node "$E/clock.mjs" "$J/results/live.json" "$R/timed.json"
```

**English** · Local microphone sessions default to manual stop. To try the optional energy detector, use `?mode=staged&end=auto`. It keeps listening through pauses up to about 1.6 seconds, while the UI still updates during speech. The 14-second cap, manual stop and cancel remain available. In a post hoc comparison using the same leading silence, automatic stopping increased both correct supported programs (102 to 106 out of 120) and unsupported activations (7 to 10 out of 60). We tuned the silence duration on these same synthetic utterances. These numbers do not establish performance on human requests.
