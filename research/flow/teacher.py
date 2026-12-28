"""Produce training language only, never graph labels or scores."""

import json
import sys
import time
from pathlib import Path

from llama_cpp import Llama

llm = Llama(
    model_path=sys.argv[1],
    n_threads=3,
    n_threads_batch=3,
    n_ctx=1024,
    n_gpu_layers=0,
    verbose=False,
    seed=31,
)
system = """같은 목적을 표현하는 짧은 한국어 일상 요청 두 가지를 한 줄에 하나씩 써. 서로 다른 상황을 상상하되 측정 항목, 통계 종류, 사람별인지 전체인지 반드시 그대로 유지해. 수치나 새 조건을 추가하지 마. 각 문장 12어절 이내. 번호, 설명 없이 두 줄만 출력해.
예시 입력: 비용 기록을 모아서 사람별로 따로 합계를 알고 싶어.
예시 출력: 친구들끼리 여행하는데 각자 쓴 돈을 다 더해 보고 싶어.
우리 동호회에서 한 사람당 지출이 총 얼마였는지 궁금해."""
for i, row in enumerate(json.loads(Path(__file__).with_name("pilot.json").read_text())):
    s = f"""<|im_start|>system
{system}<|im_end|>
<|im_start|>user
{row["text"]}<|im_end|>
<|im_start|>assistant
"""
    t = time.monotonic()
    r = llm(
        llm.tokenize(s.encode(), special=True),
        temperature=0.35,
        seed=130 + i,
        max_tokens=90,
        stop=["<|im_end|>"],
    )
    a = r["choices"][0]
    print(
        json.dumps(
            {
                "i": i,
                "raw": a["text"],
                "stop": a["finish_reason"],
                "s": round(time.monotonic() - t, 3),
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
