# 같은 음성으로 다시 측정하기

## 저장된 기록 검산

`npm run report:sprint`는 네트워크나 모델 없이 [측정 JSON](../results/sprint)을 읽습니다. 코퍼스 해시, 발화자, 음성 해시와 길이, 순서, 브라우저 버전과 인식 플래그를 대조합니다. 검증 세트에서 성공한 행은 마지막 입력값과 표시된 결과까지 다시 검사합니다. `npm test`에는 제한 시간 경계, 잘못된 입력 의미, 뒤바뀐 발화와 중간에 사라진 정답을 검출하는 테스트가 있습니다.

## 한국어 오디오부터 재현

브라우저에서 다시 재려면 이 브랜치의 이력과 기준 커밋 `90e52e1`이 있는 Git 저장소가 필요합니다. 루트에서 Node.js 22 이상과 Python 가상 환경으로 실행합니다. [음성 합성](../README.md#regenerate-the-synthetic-traces), [한국어 Zipformer 두 종류와 후처리](../../examples/voice/README.md), [Whisper](../../examples/voice/README.md) 설치 문서를 참고하세요. 각 모델의 라이선스가 적용됩니다. 모델과 WAV는 패키지에 포함하지 않았습니다.

```sh
npm ci
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r research/voice/requirements.txt \
  -r examples/voice/requirements-korean.txt \
  -r examples/voice/requirements-tail.txt \
  -r examples/voice/requirements-refine.txt
export PYTHON="$PWD/.venv/bin/python"
export MODELS=/absolute/path/to/models
export CHROMIUM_PATH=/usr/bin/chromium
bash research/sprint/reproduce.sh
```

`MODELS` 아래에 `supertonic-2`, `zip-stream`, `zip-batch`, `faster-whisper-small`을 둡니다. 인식과 합성 환경을 분리했다면 `TTS_PYTHON`을 지정합니다. 측정에 사용한 Node는 v24.22.3, OS는 Debian 13, CPU 할당은 4코어 상당이었습니다. 스크립트는 `OMP_NUM_THREADS=3`, `OPENBLAS_NUM_THREADS=1`, `HF_HUB_OFFLINE=1`로 실행합니다. CPU 부하, 오디오 콜백과 프레임 스케줄링이 매번 달라지므로 같은 환경에서도 타이밍과 일부 전사가 달라질 수 있습니다.

[실행 스크립트](reproduce.sh)는 별도의 임시 디렉터리에 기준판을 추출하고 양쪽에 같은 채점기를 사용합니다. 지정된 목소리와 시드로 각 문장을 한 번 합성합니다. URL로 정답을 주입하지 않습니다. Chromium의 `getUserMedia` 입력을 실시간 속도의 Web Audio 스트림으로 바꾸고, 마이크 버튼부터 실제 화면의 숫자 변경과 클릭까지 자동화합니다. 공개된 검증 세트는 이후 실험에서는 개발용으로만 쓰세요.

스크립트가 출력한 임시 경로를 사용해 재측정 결과만 다시 검산할 수 있습니다.

```sh
node research/sprint/report.js --directory=/tmp/daero-sprint.XXXXXXXX
```

실패한 실행도 그대로 남습니다. 두 최종 세트 중 한쪽이라도 기준을 통과하지 못하면 보고서 출력 후 종료 코드가 1입니다. `--record`는 기존 JSON 덮어쓰기를 거부합니다. 수치가 맞아도 레이블, 설명, 단위나 가정이 목적에 맞지 않으면 직접 검토하여 제외해야 합니다.
