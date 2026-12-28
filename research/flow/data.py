"""Generate paired supervision. Holdouts are asserted in every training mode."""

import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(1, str(HERE.parent / "wiring"))
import corpus as old

OPS = old.OPS + [
    "key",
    "rows",
    "space",
    "insert",
    "select",
    "replace",
    "leaders",
    "state",
    "one",
    "increase",
    "decrease",
    "clear",
]
UNITS = old.UNITS
SCOPES = old.SCOPES
tokens = old.tokens
HOLD = [
    set(x.split())
    for x in (
        "lo mean",
        "ge max",
        "mul min",
        "gt count",
        "two max",
        "two count",
        "leaders mean",
        "leaders min",
    )
]


def tags(g):
    return {n["op"] for n in g} | (
        {"two"} if sum(n["op"] == "key" for n in g) == 2 else set()
    )


def allowed(g):
    t = tags(g)
    return not any(x <= t for x in HOLD)


def blank():
    return [node("none") for _ in range(16)]


def node(op, *args, unit="값", scope="scalar", **kw):
    return dict(op=op, args=list(args), scope=scope, unit=unit, **kw)


def record(
    unit,
    metric,
    k=0,
    edit=False,
    leaders=False,
    extra=None,
    math=None,
    where=None,
    oldform=False,
):
    g = blank()
    row = "row"
    scope = "group" if k else "all"
    g[0] = node("input", unit=unit, scope=row)
    p = 0
    if math:
        g[0]["unit"], second = {
            "mul": ("단가", "수량"),
            "sub": ("판매가", "원가"),
            "add": ("금액", "비용"),
        }[math]
        g[1] = node("input", unit=second, scope=row)
        g[6] = node(math, 0, 1, scope=row)
        p = 6
    if where:
        f, value = where
        g[5] = node(
            "fixed", unit={"hi": "하한", "lo": "상한"}.get(f, "기준"), value=value
        )
        slot = 7 if f in ("hi", "lo") else 8
        g[slot] = node(f, p, 5, scope=row)
        if slot == 7:
            p = 7
    if oldform:
        assert not edit and not leaders and k <= 1
        g[15] = node("append")
    else:
        for i in range(k):
            g[i + 2] = node("key", scope=row)
        g[4] = node("rows")
        g[9] = node("space", 4)
        if leaders:
            g[11] = node("leaders", 10, scope="group")
        if edit:
            g[13] = node("select", 4)
            g[14] = node("replace", 4, 13, 9)
        g[15] = node("insert", 4, 9)
    for i, m in [(10, metric), (12, extra)]:
        if not m:
            continue
        args = [] if m == "count" else [p]
        if not oldform:
            args = [4 if m == "count" else p, *range(2, 2 + k)]
        g[i] = node(m, *args, scope=scope)
    return g


def counter(goal, unit, down, reset):
    g = blank()
    if goal:
        g[0] = node("fixed", unit="목표", value=goal)
    g[1] = node("input", unit=unit) if unit else node("one")
    g[4] = node("state")
    g[6] = node("add", 4, 1)
    if goal:
        g[8] = node("le", 6, 0)
        g[10] = node("sub", 0, 4)
    if down:
        g[7] = node("sub", 4, 1)
        g[9] = node("ge", 4, 1)
        g[14] = node("decrease", 4, 7, 9)
    if reset:
        g[13] = node("clear", 4)
    g[15] = node("increase", 4, 6, *([8] if goal else []))
    return g


units = {
    "금액": "금액|지출|쓴 돈|매출|식비|여행 비용|가격|통장에 들어온 돈|지불한 금액|결제액|이용료",
    "점수": "점수|성적|경기 득점|점수|시험 성적|평점|판마다 얻은 점수|포인트|게임 점수",
    "거리": "거리|달린 거리|주행 거리|걸은 거리|이동 거리|몇 km 뛰었는지",
    "시간": "시간|몇 분 걸렸는지|독서 시간|연습 시간|공부 시간|작업 시간|머문 시간|몇 시간 했는지",
    "수량": "수량|개수|수확량|판매량|상품 수량|수집한 개수|몇 개 모았는지",
    "온도": "온도|기온|실내 온도|수온|체온|온도계 수치",
    "무게": "무게|몸무게|중량|짐 무게|몇 kg인지|체중",
    "횟수": "횟수|운동 횟수|걸음 수|연습한 횟수|방문 횟수|몇 번 했는지",
}
metrics = {
    "sum": "합계|다 더한 값|총합|누적 합계|합산|모두 합치면 얼마나 되는지|누적치|총 얼마인지|총량",
    "mean": "평균|평균적으로 얼마인지|평균값|평균치|보통 얼마인지",
    "max": "가장 높은 값|최댓값|최고 기록|최고치|가장 큰 값|제일 많이 나온 값|최고점",
    "min": "가장 작은 값|최소값|최저점|가장 낮은 값|최솟값|최저 기록|최저치",
    "count": "몇 건인지|기록 건수|몇 번이나 되는지|해당 건수|기록이 몇 개인지|개수",
}


def stream(n, seed, mode="rule"):
    rng = random.Random(seed)
    choose = rng.choice

    def pick(s):
        return choose(s.split("|"))

    previous = old.stream(n * 5, seed + 11)
    control = mode in ("common", "old")
    total = 0
    while total < n:
        prefix = pick(
            "|우리 모임에선|주말마다|친구들과|나중에|이번 달에|학교에서|집에서|운동할 때|요새|하루하루|나 혼자|회사에서|가족 여행 때|야외에서|매일"
        )
        end = pick(
            "|보고 싶어|알려줘|확인하려고 해|볼 수 있을까|부탁해|궁금해|한눈에 볼래|계산해 줘|찾고 있어|놓치지 않게 해 줘"
        )
        r = rng.random()
        if r < 0.22 and not control:
            text, g = next(
                (s, g)
                for s, g in previous
                if g[15]["op"] in ("toggle", "calculate", "reject")
            )
        elif r < 0.4 and not control:
            goal = choose([None, None, 5, 10, 20, 30, 50, 100, 150, 200])
            unit = choose([None, None, None, "수량", "점수", "금액", "시간"])
            down = rng.random() < 0.72
            reset = rng.random() < 0.4
            g = counter(goal, unit, down, reset)
            clauses = [
                pick(
                    "어디까지 했는지|진행 정도를|얼마나 모았는지|현재 기록을|지금까지 한 걸|자꾸 까먹어서|얼마나 쌓였는지|"
                )
            ]
            if goal:
                clauses.append(
                    f"{goal}"
                    + pick(
                        "까지 채우면 끝나게 남은 양도|을 목표로 남은 양을 보면서|까지 더 얼마나 필요한지|을 넘지 않게 목표를 두고|까지 남은 것도"
                    )
                )
            clauses.append(
                pick(units[unit])
                + "만큼 "
                + pick("늘려 가고|더하고|누적하고|추가하면서")
                if unit
                else pick(
                    "한 번씩 세고|하나씩 더하고|한 단씩 올리고|한 개씩 세고|누를 때마다 세고|한 명씩 늘리고|한 점씩 추가하고|하나씩 증가시키고"
                )
            )
            if down:
                clauses.append(
                    pick(
                        "다시 빼기도 하고|실수하면 줄이고|반대로 뺄 수도 있고|거꾸로 줄일 수도 있게|잘못 세면 되돌리고|감소도 하면서"
                    )
                )
            if reset:
                clauses.append(
                    pick("처음부터 다시 시작도|초기화도|다 지우기도|새로 시작하기도")
                )
            text = " ".join([prefix, *clauses, end])
        else:
            unit = choose(list(units))
            metric = choose(list(metrics))
            k = choose([0, 0, 1, 1] if control else [0, 0, 1, 1, 1, 2, 2])
            leaders = not control and k > 0 and rng.random() < 0.34
            edit = not control and rng.random() < 0.46
            extra = (
                choose([m for m in metrics if m != metric])
                if rng.random() < 0.15
                else None
            )
            math = (
                choose(["mul", "mul", "sub", "add"])
                if rng.random() < 0.16 and metric != "count"
                else None
            )
            raw = (
                pick(units[unit])
                if not math
                else pick(
                    {
                        "mul": "단가와 수량을 곱한 금액|가격과 개수로 구매액|개당 가격이랑 수량으로 총액|산 개수와 단가로 비용",
                        "sub": "판매가에서 원가를 뺀 이익|매출과 원가로 마진|수입에서 원가를 뺀 값",
                        "add": "금액에 배송비를 더한 값|가격과 부대 비용을 더한 값|금액과 비용의 합",
                    }[math]
                )
            )
            clauses = [
                pick("여러 번의 |매일 |판마다 |매번 |각각의 |그동안의 |")
                + raw
                + pick(
                    " 기록해 두고| 모아 놓고| 내역에서| 하나씩 적어| 그때그때 남기고| 기록을 모아서| 쌓이면|"
                )
            ]
            where = None
            if rng.random() < 0.42:
                op = (
                    pick("ge|le|lt|gt|hi|lo")
                    if metric != "count"
                    else pick("ge|le|lt|gt")
                )
                value = choose(
                    [
                        2,
                        3,
                        4,
                        5,
                        8,
                        10,
                        15,
                        20,
                        30,
                        40,
                        50,
                        80,
                        100,
                        200,
                        300,
                        500,
                        1000,
                        10000,
                    ]
                )
                where = (op, value)
                amount = str(value) + pick(
                    "|"
                    + {
                        "점수": "점",
                        "금액": "원",
                        "시간": "분",
                        "무게": "kg",
                        "거리": "km",
                        "수량": "개",
                        "온도": "도",
                        "횟수": "회",
                    }[unit]
                    if not math
                    else "|원"
                )
                descriptions = {
                    "ge": "이상만|부터만|보다 작으면 빼고|이상이면 포함해서",
                    "le": "이하만|보다 크면 제외하고|을 넘지 않는 경우만",
                    "gt": "초과한 것만|을 넘긴 건만|보다 큰 것만|보다 많을 때만",
                    "lt": "미만인 것만|보다 낮은 건만|에 못 미치는 것만|보다 적은 것만",
                    "lo": "까지만 인정해서|을 넘으면 거기까지만 반영하고|으로 상한을 두고",
                    "hi": "는 보장하고|보다 작아도 이만큼은 인정해서|까지는 최소한 보장해서",
                }
                clauses.append(
                    (
                        pick("건당 |하루에 |회당 |하나마다 |매번 ")
                        if op in ("lo", "hi")
                        else ""
                    )
                    + amount
                    + pick(descriptions[op])
                )
            if k:
                clauses.append(
                    pick(
                        "사람별로|각자|팀마다|종류별로|항목별로|참가자마다|개인별로|이름별로|각 사람의|반별로|품목별로|분류해서|각 그룹의|동료별로|한 사람씩 나눠서"
                    )
                    if k == 1
                    else pick(
                        "사람과 종목별로|품목과 가게별로|팀과 날짜별로|장소와 날짜가 같은 것끼리|팀별로 다시 종목별로|각자 과목마다|이름과 분류별로|사람마다 종류별로|지점하고 품목이 모두 같은 것끼리"
                    )
                )
            clauses.append(pick(metrics[metric]))
            if leaders:
                clauses.append(
                    pick(
                        "가 가장 높은 사람 전부|기준으로 공동 선두까지|가 제일 큰 곳 모두|로 일등이 누군지 동점자까지|로 1등을 모두".replace(
                            "1등", "일등"
                        )
                    )
                )
            if extra:
                clauses.append("그리고 " + pick(metrics[extra]) + "도")
            if edit:
                clauses.insert(
                    rng.randrange(len(clauses) + 1),
                    pick(
                        "지난 기록도 고칠 수 있게|잘못 적으면 수정하고|예전 값도 바꾸고|앞에 쓴 것도 수정 가능하게|중간에 고쳐도|과거 입력도 정정하고|나중에 기록을 바로잡아도"
                    ),
                )
            text = " ".join([prefix, *clauses, end])
            g = record(
                unit, metric, k, edit, leaders, extra, math, where, mode == "old"
            )
        if not allowed(g):
            continue
        text = " ".join(text.split())
        words = tokens(text)
        if len(words) > 48:
            continue
        for i, x in enumerate(g):
            if x["op"] == "fixed" and "at" not in x:
                x["at"] = words.index(str(x["value"]))
            assert all(0 <= j < i and g[j]["op"] != "none" for j in x["args"])
        yield text, g
        total += 1


def training(mode, n, seed=403):
    if mode in ("old", "common"):
        yield from stream(n, seed, mode)
        return
    audit = json.loads((HERE / "review.json").read_text())
    assert audit["passGate"]
    pilot = json.loads((HERE / "pilot.json").read_text())
    kept = [r for r in audit["items"] if r["accepted"]]
    copies = 6
    yield from stream(n - len(kept) * copies, seed)
    for _ in range(copies):
        for item in kept:
            row = pilot[item["graph"]]
            text = item["text"] if mode == "teacher" else row["text"]
            g = record(row["unit"], row["op"], int(row["scope"] == "group"))
            assert allowed(g)
            yield text, g
