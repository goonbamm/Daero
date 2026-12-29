"""Approximate *training-only* cue positions. The serving head gets encoder frames alone."""

import re

import numpy as np

OPTIONS = (
    ("점수", "금액", "시간", "무게", None),
    (False, True),
    ("sum", "mean", "high", None),
    ("none", "ge", "gt", None),
    (0, 10, 20, None),
    (False, True),
)
WIDTHS = tuple(map(len, OPTIONS))
N = len(WIDTHS)
WIDTH = 96
STRIDE = 4

OP = {
    "sum": r"합계|총합|총액|합산|합친|합해|합쳐|합한|합치|합이|합을|합은|합$|더하|더한|더해|더했|더했|더할|덧셈|누적|누계|총얼마|전부얼마|총점|총금액|총시간|총무게",
    "mean": r"평균|산술",
    "high": r"최[대댓고장]|제일(?:큰|높|오래|무거|많|비[싼쌌]|길)|가장(?:큰|높|오래|무거|많|비[싼쌌]|길)|으뜸|큼직",
}
CUT = r"이상|초과|미만|이하|부터|빼고|제외|넘[는은겨겼어긴기]|같[거은]|보다(?:더)?(?:큰|크|높|무겁|무거|긴|길|많|작|낮|짧|가벼)|넘|더큰|포함해"
NUM = r"이십|십|스물|스무|열"


def mark(text, pattern):
    hit = list(re.finditer(pattern, text))
    return hit[-1].end() if hit else 0


def encode(target):
    return (
        [a.index(v) for a, v in zip(OPTIONS, target + [True], strict=True)]
        if target
        else [-1] * 5 + [0]
    )


def invalid_parts(text):
    """Weak training annotations for negative examples. Do not label other
    components as positive, even when a phrase looks like a known operation."""
    fields = [f for f in OPTIONS[0][:-1] if f in text]
    if len(fields) != 1 or mark(
        text,
        r"월별|날짜|요일|사람|개인|제품|가게|지역|학급|학생|직원|과목|장소|부서|회사|이름별|이름마다|종류별|사진|메모",
    ):
        yield 0, 4
    ops = sum(bool(mark(text, pattern)) for pattern in OP.values())
    if ops != 1 or mark(
        text,
        r"세어|세줘|몇번|몇개|건수|횟수|개수|편차|중앙|중간|최빈|순서|정렬|순위|등수|최소|최솟|최저|가장작|제일작|낮은값|최단|비율|비교|차이|평균낸다음|높은팀|중에가장|두배|반올림|곱해|알람|읽어|보내|엑셀|그래프|문자로|저장|삭제|수정|진동|소리|지우|달력",
    ):
        yield 2, 3
    if mark(
        text,
        r"이하|미만|같은것|넘지않|안되|뺀나머지|보다(?:작|적|낮|짧)|더(?:작|낮)|이전|부터구하고|팀만|총합이|합계가|총액이|평균이|최댓값이|최대값이|경우에만|합친다음|지난|이번|월요일|어제|오늘|오전|오후|매주|최근|가장마지막|처음|주간|하루|마지막|번째|달에|주말|일주일|주에|중복",
    ):
        yield 3, 3
    if mark(
        text,
        r"십[일이삼사오육칠팔구]|삼십|사십|오십|마흔|서른|스물[한두세네다]|다섯|백|아홉|일곱|두번|세번|둘|스무다섯|칠십|아흔",
    ):
        yield 4, 3


def supervision(row, frames, samples, wait_cut=False, absent=False, reject_parts=False):
    """Ignore a band near uncertain boundaries. Last two updates always carry the final label."""
    y = encode(row["target"])
    steps = frames // 8
    labels = np.tile(np.array(y, dtype=np.int64), (steps, 1))
    text = re.sub(r"[^가-힣0-9]", "", row["text"])
    if row["target"] is None:
        if absent:
            # Use a weak negative only for a missing cue. If a keyword does
            # occur, the whole task can still be unsupported. No positive
            # program labels are inferred from rejected task descriptions.
            if not any(field in text for field in OPTIONS[0][:-1]):
                labels[:, 0] = 4
            if "팀" not in text:
                labels[:, 1] = 0
            if not any(mark(text, x) for x in OP.values()):
                labels[:, 2] = 3
            if not mark(text, NUM):
                labels[:, 3] = 3
                labels[:, 4] = 3
        if reject_parts:
            for i, unknown in invalid_parts(text):
                labels[:, i] = unknown
        return labels
    f, g, op, _c, v = row["target"]
    noun = mark(text, f) or len(text) // 2
    metric = mark(text, OP[op]) or int(0.7 * len(text))
    n = mark(text, NUM)
    cuts = mark(text, CUT)
    # Allow repeated mentions to be recognized early. Only the final
    # interpretation of a correction is encouraged in the loss.
    if text.count(f) > 1:
        noun = text.index(f) + len(f)
    at = [
        noun,
        mark(text, "팀") if g else 0,
        metric,
        max(n, cuts) if v else 0,
        n if v else 0,
    ]
    at.append(max(at))
    seconds = np.array(at) * samples / (16000 * len(text))
    t = np.arange(1, steps + 1) * 0.32
    for i, unknown in enumerate([4, 0, 3, 3, 0, 0]):
        if not at[i]:
            continue
        # Before a spoken number: no row predicate yet. While waiting for
        # its comparator: do not prematurely choose 'greater' or 'at least'.
        labels[t < seconds[i] - 0.12, i] = unknown
        labels[(t >= seconds[i] - 0.12) & (t < seconds[i] + 0.12), i] = -1
    # A late filter is not evidence for 'no filter'. Teach a pending
    # comparator until the speaker supplies the bound and relation.
    if v and not wait_cut:
        labels[t < seconds[4] - 0.15, 3] = 0
    labels[-2:] = y
    return labels
