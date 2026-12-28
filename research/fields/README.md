# 질문으로 만드는 기록장

[오프라인 데모](../../demo/Daero-fields.zip?raw=true) · [평가 계획](PLAN.md) · [실행 언어](../../docs/program.md) · [한국어 40문장](goals.jsonl)

**“색상이 파랑인 제품 중 재고가 열 개 미만인 이름은?”**

파일을 풀고 **Daero-fields.html**을 열어 이 질문을 입력하세요. 앱이 이름, 색상, 재고를 기록할 입력란과 두 가지 조회 조건을 만듭니다. 예시 데이터를 넣거나, 재고가 9개, 10개, 11개인 파란 제품을 직접 기록해 보세요. 조건을 10개 미만에서 10개 이하로 바꾸면 10개인 제품도 보입니다. 이전 질문을 다시 열면 원래 조건과 기록이 남습니다.

* **음성 예시 듣기**는 한국어 합성 음성과 실제 인식기가 보냈던 문장을 재생합니다. 앱은 이 문장으로 브라우저에서 생성합니다. 인식 중에도 입력을 시작할 수 있습니다. 뒤늦게 들린 말이 입력하던 앱과 충돌하면 새 질문을 적용할지 선택할 수 있습니다.
* **말하기**는 기기 내 한국어 인식이 준비된 브라우저나 직접 실행한 로컬 인식 서버를 사용합니다. 클라우드 인식 서비스로 자동 전환하지 않습니다. 영어는 글로 입력하세요.
* **코드 보기**에서 비교 기호와 계산식을 확인하세요. **빈 앱 저장**은 처음 만든 프로그램을 독립 HTML로 내보냅니다. 직접 넣은 기록과 예시 행은 제외하지만, 질문에서 추출한 이름과 조건값은 들어갑니다. 공유 전에 확인하세요.
* **이 탭에서 만든 기록장**은 작성한 기록을 메모리에만 둡니다. 탭을 닫거나 새로 고침하면 사라집니다. 같은 순서와 형식의 입력란을 가진 질문끼리는 기록을 복사할 수 있습니다. 원본과 복사본은 독립적으로 편집됩니다.

통계나 사실을 외부에서 가져오지 않습니다. 빈 기록장과 조회 규칙을 만듭니다. 입력한 데이터에만 답합니다. 한 번에 한 가지 결과와 최대 세 가지 조건을 함께 처리합니다. 결과는 값 목록, 건수, 합계, 평균, 최솟값 또는 최댓값입니다. 텍스트 비교는 양 끝 공백과 대소문자를 무시합니다. 각 기록장은 최대 100건, 한 칸은 최대 80자입니다. 항목명이나 비교 조건을 잘못 알아들을 수 있으니 저장 전에 확인하세요.

## Run the offline desk

Use Node 24 and npm from the repository root.

```sh
npm ci
npm run fields
node --test tests/fields.test.js
# With Playwright Chromium installed or CHROMIUM_PATH set
node tests/fields-browser.js
```

Open `dist/Daero-fields.html`. The default page is local and self-contained. To try a microphone with the optional CPU bridge, follow [the Korean setup](../../examples/voice/README.md) and put the two external models in `zip-stream` and `zip-batch` under the same model directory.

```sh
python3 -m pip install -r examples/voice/requirements-tail.txt
PYTHON=python3 node research/math/serve.js /path/to/models --fields
```

## How a sentence becomes an app

1. [Tokenization](tokens.js) preserves exact offsets and encodes local word shapes. The Korean path uses individual syllables to separate grammatical particles. The English path uses words. No list of valid fields or supported industries is required.
2. [Compact convolutional models](model.js) infer roles for each token, a reduction and a condition count. English sums two models' logits. Korean uses a smaller independent model. Quantized files total **196,121 bytes**, including 43,494 bytes for Korean. The public artifact also contains the interpreter, interface, export renderer and sample recording.
3. [Constrained decoding](parse.js) selects disjoint spans and pairs fields and values by order. [Surface checks](design.js) preserve explicit numeric bounds, repair word boundaries and decline some out-of-scope requests. The parser can still return plausible, incorrect answers. It cannot infer all missing context.
4. [The compiler](compile.js) emits an editable program with typed inputs, constants, conditions, state updates and a filtered view. [The interpreter](../../public/program.js) evaluates a closed language. The compiler only emits checked identifiers and quoted literals from the sentence. The browser runs no generated JavaScript.
5. [The desk](desk.js) binds that program to controls. Filter changes recalculate immediately, including for rows that were not visible in the filtered result. The separate ledger exposes the originals for editing. The optional speech path can suggest a draft before the final recognizer is done.

This is an experimental task-specific planner. It has no access to other tabs, calendars, databases or saved user data. Avoid relying on its inferences without checking them. A request to group by category, apply OR conditions, calculate a median, join tables or modify an external data store is outside this experiment.

## Reproduce the data and models

The demo does not download or require WikiSQL. The research path uses the original [pinned release](https://github.com/salesforce/WikiSQL/tree/cffb423077756d04c1bac5bcd45167c86903fbcb). Retain its [BSD license](WIKISQL-LICENSE). The archive itself, the original table data and the full question collection are not included here. See [the admission protocol](PLAN.md) for the exact boundary. Run all commands from the repository root with a new working directory.

```sh
W=$(mktemp -d)
curl -fL https://raw.githubusercontent.com/salesforce/WikiSQL/cffb423077756d04c1bac5bcd45167c86903fbcb/data.tar.bz2 -o "$W/data.tar.bz2"
python3 research/fields/prepare.py "$W/data.tar.bz2" "$W" train dev
node research/fields/evaluate.js dev "$W" "$W/dev-text.jsonl"
node research/fields/browser.js "$W" "$W/dev-text.jsonl" "$W/dev-dom.jsonl"
```

Optional training used Python 3.12, PyTorch 2.8.0 CPU, NumPy 2.5.5 and two CPU threads. The inputs for the dedicated Korean model are 26,000 synthetic sentences with invented words, followed by 2,000 independent synthetic validation rows from the same grammar. The model does not train on WikiSQL or the forty authored Korean questions. The English models train on eligible English train only.

```sh
mkdir "$W/small" "$W/wide" "$W/korean"
node research/fields/examples.js "$W" "$W/small"
node research/fields/examples.js "$W" "$W/wide" --expanded
node research/fields/examples.js "$W" "$W/korean" --hangul
python3 research/fields/train_parser.py "$W/small" phrases
python3 research/fields/train_parser.py "$W/wide" words --width 64 --depth 6
python3 research/fields/train_parser.py "$W/korean" syllables --epochs 20
```

The committed weights correspond to `phrases-24.bin`, `words-24.bin` and `syllables-20.bin`. Each is a fixed-layout data file with a small vocabulary, row scales, biases and signed int8 arrays. No checkpoint deserialization is needed. Rebuilding from source on different CPUs can give different weights. Use the published binaries for direct comparisons.

In development, the smaller English tagger recovered 90 of 184 distinct questions with both a new masked form and an unseen label. The wider one recovered 89, and their joint decoder recovered 96 before application-level checks. The wider bilingual alternative recovered 93. With the wide English model and the bilingual model together, 92 passed. Masking training spans at random gave 94 for the single model and 95 alongside the wider English model. We selected the two English models for the difficult subgroup and their combined size. The Korean-specific model also recovered multiword fields that were often clipped by the bilingual model. These are exploratory results.

## Run the frozen tests

Use the supplied weights and build the desk with `npm run fields` first. Use a different output path if you already ran the trial. The commands refuse to overwrite completed measurements.

```sh
python3 research/fields/prepare.py "$W/data.tar.bz2" "$W" test
node research/fields/evaluate.js test "$W" "$W/test-text.jsonl"
node research/fields/browser.js "$W" "$W/test-text.jsonl" "$W/test-dom.jsonl"
node research/fields/typed.js research/fields/goals.jsonl "$W/test-ko.jsonl"
```

For the live trial, install [the voice dependencies](../voice/requirements.txt) in addition to the bridge requirements, set `MODELS` to the model directory and supply Supertonic 2 under `supertonic-2`. The model files are separate downloads. See [the method](PLAN.md) before comparing notebooks or machines.

```sh
mkdir "$W/voice"
python3 research/generation/speech.py --models "$MODELS" --field --everyday \
  --study research/fields/goals.jsonl --audio "$W/voice"
PYTHON=python3 node research/math/listen.js research/fields/goals.jsonl "$W/voice" \
  "$W/test-standard.jsonl" --fields --pair="$W/test-drafts.jsonl"
```

The [demo recording](sample.mp3) uses [Supertonic 2](https://huggingface.co/Supertone/supertonic-2/tree/75e6727618a02f323c720cba9478152d4bc16ca4), M1, seed 712094 and [timed recognition events](sample.json). It is a development sample, separate from the test cohort. The ZIP includes the Daero MIT license and the WikiSQL notice.

## Verify the archived study

[First results and limitations](RESULTS.md) · [Saved summary](../results/fields/summary.json)

```sh
npm run report:fields
# After generating your own output files using this page's commands
node research/fields/clusters.js "$W/test-text.jsonl" "$W" "$W/test-clusters.jsonl"
node research/fields/report.js --results="$W" --data="$W" --audio="$W/voice" --write
```

The direct report verifies the frozen HTML hash. Use the [first test commit](https://github.com/goonbamm/realtime-genapp/tree/d2ba217648bdca1337d714cdfce4f3129da1159a) to build that artifact if using a later revision. The reporting scripts were added after the first measurements.
