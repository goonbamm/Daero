"""Build a deterministic offline corpus. Does not use an API, credentials or Torch."""

import argparse
import gzip
import hashlib
import json
import random
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESEARCH = HERE.parent
sys.path.insert(0, str(RESEARCH / "flow"))
import data as flow

# Each alternative names an observable quantity. The metric, predicate and keys
# come from the same sampled parameters as the target, never from an inferred label.
SUBJECTS = {
    "금액": (
        "장 보러 가서 쓴 돈",
        "모임에서 받은 회비",
        "배달 한 건에 든 금액",
        "거래처에 낸 운송비",
        "한 번 충전한 금액",
        "카페에서 결제한 금액",
    ),
    "점수": (
        "퀴즈에서 맞힌 점수",
        "경기에서 얻은 점수",
        "작품에 매긴 평점",
        "심사위원이 준 점수",
        "연습 문제에서 딴 점수",
    ),
    "거리": (
        "자전거로 달린 거리",
        "반려견과 걸은 거리",
        "배송한 거리",
        "수영한 거리",
        "한 번에 뛴 거리",
    ),
    "시간": (
        "진료를 기다린 시간",
        "외국어 공부 시간",
        "악기 연습 시간",
        "작업에 걸린 시간",
        "영상 편집 시간",
        "한 번에 집중한 시간",
    ),
    "수량": (
        "판매한 개수",
        "읽은 책의 권수",
        "불량품 수량",
        "창고로 들어온 수량",
        "수확한 개수",
    ),
    "온도": (
        "창고에서 잰 온도",
        "온실 기온",
        "냉장고 온도",
        "수조의 수온",
        "반죽의 온도",
    ),
    "무게": (
        "택배 상자의 무게",
        "쓰레기 봉투 무게",
        "수확물의 무게",
        "반죽 한 덩이의 무게",
        "수하물 무게",
    ),
    "횟수": (
        "운동 반복 횟수",
        "문의가 들어온 횟수",
        "시도한 횟수",
        "방문 횟수",
        "기계가 멈춘 횟수",
    ),
}
UNITS = dict(zip(SUBJECTS, ("원", "점", "km", "분", "개", "도", "kg", "회")))
METRICS = {
    "sum": ("총합", "합계", "전부 더한 값"),
    "mean": ("평균", "한 건당 평균", "평균값"),
    "max": ("최고 기록", "가장 큰 값", "최댓값"),
    "min": ("최저 기록", "가장 작은 값", "최솟값"),
    "count": ("기록 건수", "총 몇 건인지", "해당 건수"),
}
FORMULAS = {
    "mul": ("판매 단가와 수량으로 구한 매출", "개당 가격과 산 개수를 곱한 구매 금액"),
    "sub": ("판매가에서 원가를 뺀 이익", "판매 금액과 원가의 차액"),
    "add": ("상품 금액에 배송비를 더한 비용", "기본 금액과 부대비를 합한 비용"),
}
GROUPS = [
    ("모든 기록을 통틀어", "전체에서", "전부 모아서", "한데 모아"),
    (
        "사람별로",
        "팀마다",
        "항목별로",
        "지점마다",
        "날짜별로",
        "장소별로",
        "담당자별로",
    ),
    (
        "지점과 날짜별로",
        "사람과 항목이 모두 같은 것끼리",
        "팀과 장소별로",
        "날짜와 담당자별로",
        "항목과 날짜가 같은 기록끼리",
    ),
]


def goals(rng):
    """Generate contrast pairs differing in a behaviorally material decision."""
    pick = rng.choice
    while True:
        math = pick((None, None, None, None, "add", "sub", "mul"))
        unit = "금액" if math else pick(list(SUBJECTS))
        subject = pick(FORMULAS[math] if math else SUBJECTS[unit])
        k = pick((0, 1, 1, 2))
        grouping = pick(GROUPS[k])
        first, other = rng.sample(list(METRICS), 2)
        extra = pick([None, None, None, other])
        leader = k > 0 and rng.random() < 0.25
        edit = rng.random() < 0.5
        limit = pick((2, 5, 8, 10, 15, 20, 30, 50, 60, 80, 100, 120, 200, 500))
        if unit == "금액":
            limit *= 1000
        x = str(limit) + UNITS[unit]
        rules = {
            "ge": x + " 이상만",
            "gt": x + " 초과만",
            "le": x + " 이하만",
            "lt": x + " 미만인 건만",
            "lo": "각 기록을 최대 " + x + "까지만 인정해서",
            "hi": "각 기록에 최소 " + x + " 이상을 보장해서",
            None: "",
        }
        pair = pick((("ge", "gt"), ("le", "lt"), ("lo", "hi"), (None, None)))
        if "count" in (first, extra) and (
            "lo" in pair
            or (math and first == "count" and not extra and pair[0] is None)
        ):
            continue
        lead = pick(
            (
                "이런 게 궁금해.",
                "기록이 많아 비교하기 힘들어.",
                "내역을 정리하고 싶어.",
                "",
                "매번 다시 계산하기 번거로워.",
                "",
            )
        )
        metric = pick(METRICS[first])
        second = (" 그리고 " + pick(METRICS[extra]) + "도") if extra else ""
        top = (
            pick((" 기준으로 공동 선두까지 전부", " 기준으로 일등인 그룹 모두"))
            if leader
            else ""
        )
        change = pick(
            (
                "예전 기록도 고칠 수 있어야 해.",
                "입력 실수는 나중에 바로잡을래.",
                "지난 값을 수정하면 결과에도 반영해 줘.",
            )
        )
        end = pick(("알려줘.", "확인하고 싶어.", "볼 수 있을까?", "한눈에 보고 싶어."))
        for index, op in enumerate(pair):
            can_edit = bool(index) if op is None else edit
            g = flow.record(
                unit,
                first,
                k,
                can_edit,
                leader,
                extra,
                math,
                (op, limit) if op else None,
            )
            if not flow.allowed(g):
                continue
            text = " ".join(
                filter(
                    None,
                    (
                        lead,
                        subject + " 기록에서",
                        rules[op],
                        grouping,
                        metric + top + second,
                        end,
                        change if can_edit else "",
                    ),
                )
            )
            if op:
                g[5]["at"] = flow.tokens(text).index(str(limit))
            yield text, g


def candidates(seed):
    rng = random.Random(seed)
    streams = {
        "goals": goals(rng),
        "flow": flow.stream(2_000_000, seed + 1),
        "wiring": flow.old.stream(2_000_000, seed + 2),
    }
    while True:
        for source in ("goals", "goals", "flow", "wiring", "flow"):
            text, graph = next(streams[source])
            # Keep the legacy layout only for additional expressions.
            complex_row = (
                graph[13]["op"] != "none"
                or {"div", "markup", "discount", "clamp", "param"} & flow.tags(graph)
                or graph[8]["op"] != "none"
            )
            if source == "wiring" and graph[15]["op"] == "append" and not complex_row:
                continue
            yield source, text, graph


def norm(words):
    return hashlib.sha256(
        " ".join("#" if w[0].isdigit() else w for w in words).encode()
    ).digest()


def reserved():
    files = [
        p
        for d in ("flow", "wiring", "decomposition")
        for p in (RESEARCH / d / "open.json", RESEARCH / d / "targeted.json")
        if p.is_file()
    ]
    files.extend(
        [RESEARCH / "flow" / "reading.json", RESEARCH / "flow" / "contrast.json"]
    )
    return {
        norm(flow.tokens(r["text"])) for p in files for r in json.loads(p.read_text())
    }


def signature(g):
    # A canonical graph match must also share the multiset of node labels.
    # This split is coarser and keeps permutations and constant changes together.
    return " ".join(sorted(n["op"] + "/" + n["scope"] for n in g if n["op"] != "none"))


def held(key):
    return (
        key != "reject/scalar"
        and int.from_bytes(hashlib.sha256(key.encode()).digest()[:4], "big") % 13 == 0
    )


def check(g, words):
    assert len(g) == 16 and 0 < len(words) <= 48
    for i, n in enumerate(g):
        assert len(n["args"]) <= 3 and all(
            0 <= j < i and g[j]["op"] != "none" for j in n["args"]
        )
        if n["op"] == "fixed":
            assert words[n["at"]] == str(n["value"])


def generate(path, n=300000, v=4096, seed=17311):
    if n <= 0 or v <= 0:
        raise ValueError("Both splits must be nonempty")
    path.mkdir(parents=True, exist_ok=False)
    avoid = reserved()
    seen = set()
    counts = {"train": n, "valid": v}
    buckets = {s: Counter() for s in counts}
    by_source = {s: Counter() for s in counts}
    by_action = {s: Counter() for s in counts}
    accepted = Counter()
    skipped = Counter()
    rows = {s: [] for s in counts}
    for index, (source, text, g) in enumerate(candidates(seed)):
        if index >= 10 * (n + v) + 50000:
            raise RuntimeError("Candidate budget exhausted")
        if not flow.allowed(g):
            skipped["withheld"] += 1
            continue
        sig = signature(g)
        split = "valid" if held(sig) else "train"
        if accepted[split] == counts[split]:
            skipped["filled"] += 1
            continue
        if buckets[split][sig] >= (64 if split == "valid" else 3000):
            skipped["cap"] += 1
            continue
        words = flow.tokens(text)
        if len(words) > 48:
            skipped["length"] += 1
            continue
        identity = norm(words)
        if identity in seen or identity in avoid:
            skipped["reserved" if identity in avoid else "duplicate"] += 1
            continue
        check(g, words)
        seen.add(identity)
        family = g[15]["op"]
        row = {"text": text, "graph": g, "family": family, "source": source}
        rows[split].append(
            (json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
        )
        buckets[split][sig] += 1
        by_source[split][source] += 1
        by_action[split][family] += 1
        accepted[split] += 1
        if accepted == counts:
            break
    assert not buckets["train"].keys() & buckets["valid"].keys()
    assert len(seen) == n + v and accepted == counts
    report = {
        "seed": seed,
        "normalized_unique": len(seen),
        "reserved_prompts": len(avoid),
        "skipped": skipped,
        "files": {},
    }
    for split in counts:
        name = split + ".jsonl.gz"
        # The first 32,768 form a nested control. Remove ordering bias from caps.
        random.Random(f"{seed}-{split}").shuffle(rows[split])
        with gzip.GzipFile(
            filename=str(path / name), mode="xb", compresslevel=4, mtime=0
        ) as output:
            output.writelines(rows.pop(split))
        with (path / name).open("rb") as f:
            report["files"][name] = {
                "rows": accepted[split],
                "sha256": hashlib.file_digest(f, "sha256").hexdigest(),
                "bytes": (path / name).stat().st_size,
                "sources": by_source[split],
                "actions": by_action[split],
                "op_scope_multisets": len(buckets[split]),
            }
    (path / "manifest.json").write_text(
        json.dumps(report, indent=2, sort_keys=True) + "\n"
    )
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out", type=Path)
    p.add_argument("--train", type=int, default=300000)
    p.add_argument("--valid", type=int, default=4096)
    p.add_argument("--seed", type=int, default=17311)
    args = p.parse_args()
    print(json.dumps(generate(args.out, args.train, args.valid, args.seed)))
