"""Draw the original two-input, full-response comparison from saved receipts."""

import argparse
import json
import math
from pathlib import Path
from xml.etree import ElementTree as ET

from tables import NAMES, load

MEDIA = Path(__file__).resolve().parents[3] / "docs/media"
COLORS = {
    "genlet": "#244dcf",
    "openui": "#007967",
    "a2ui": "#ac5106",
    "jsonRender": "#8346ac",
}
INK, MUTE = "#16233c", "#536581"


def chart(rows, ko):
    def tr(a, b):
        return a if ko else b

    passed = {
        arm: sorted(r[arm].edit for r in rows.values() if math.isfinite(r[arm].edit))
        for arm in COLORS
    }
    limit = 30000
    early = {arm: sum(t <= limit for t in ts) for arm, ts in passed.items()}
    extras = sum(r["openui"].admitted_later for r in rows.values())
    daero = len(passed["genlet"])
    openui = len(passed["openui"]) + extras
    replay = Path(__file__).resolve().parents[1] / "json-audit/observations.json"
    counts = json.loads(replay.read_bytes())["counts"]
    for arm in ("a2ui", "jsonRender"):
        assert counts[arm]["original"] == len(passed[arm])
    a2ui = counts["a2ui"]["expanded"]
    jr = counts["jsonRender"]["expanded"]
    extra_a2ui = a2ui - len(passed["a2ui"])
    assert jr == len(passed["jsonRender"])
    assert early["a2ui"] == early["jsonRender"] == 0 and len(rows) == 48
    title = tr(
        "시간 안에 조작할 수 있었던 계산 앱",
        "How many calculators worked by each deadline?",
    )
    subtitle = tr(
        "한국어 요청 48개  ·  같은 Qwen3 4B 모델  ·  모든 검사를 통과한 첫 조작만 집계",
        "48 Korean requests   ·   One Qwen3 4B model   ·   Only first edits that passed every check count",
    )
    note = tr(
        f"사후 재검사에서 최종 통과한 앱은 OpenUI {openui}개, Daero {daero}개, A2UI {a2ui}개, json-render {jr}개입니다.",
        f"Final passes after a separate replay   ·   OpenUI {openui}   ·   Daero {daero}   ·   A2UI {a2ui}   ·   json-render {jr}",
    )
    caveat = tr(
        f"추가 통과한 OpenUI {extras}개와 A2UI {extra_a2ui}개는 원래 조작 시각이 없어 그래프에서 제외했습니다.",
        f"The extra passes ({extras} OpenUI, {extra_a2ui} A2UI) lack original edit times and are omitted from the curves.",
    )
    by_limit = tr(
        f"Daero {early['genlet']}개   ·   OpenUI {early['openui']}개   ·   json-render와 A2UI는 0개",
        f"Daero {early['genlet']}   ·   OpenUI {early['openui']}   ·   json-render and A2UI 0",
    )
    deadline = tr("30초 기준", "30 s deadline")
    x0, y0 = 80, 572

    def x(ms):
        return x0 + ms * 0.0086

    def y(n):
        return y0 - 8.5 * n

    svg = ET.Element(
        "svg",
        {
            "xmlns": "http://www.w3.org/2000/svg",
            "width": "1220",
            "height": "740",
            "viewBox": "0 0 1220 740",
            "role": "img",
            "aria-labelledby": "title desc",
            "font-family": "Arial, Noto Sans CJK KR, sans-serif",
        },
    )

    def shape(tag, **kwargs):
        return ET.SubElement(
            svg, tag, {k.replace("_", "-"): str(v) for k, v in kwargs.items()}
        )

    def text(px, py, s, size=19, weight=400, fill=MUTE, anchor="start"):
        shape(
            "text",
            x=px,
            y=py,
            font_size=size,
            font_weight=weight,
            fill=fill,
            text_anchor=anchor,
        ).text = str(s)

    def line(px, py, ex, ey, color="#dce3ed", width=1, **kw):
        shape(
            "line", x1=px, y1=py, x2=ex, y2=ey, stroke=color, stroke_width=width, **kw
        )

    shape("title", id="title").text = title
    shape(
        "desc", id="desc"
    ).text = f"{subtitle}. {deadline} · {by_limit}. {note} {caveat}"
    shape("rect", width=1220, height=740, rx=20, fill="#ffffff")
    text(40, 57, title, 33, 700, INK)
    text(40, 94, subtitle, 20)
    shape("rect", x=x0, y=y(48), width=x(limit) - x0, height=y0 - y(48), fill="#f1f5ff")
    for n in range(0, 49, 12):
        text(x0 - 20, y(n) + 7, n, 19, 400, MUTE, "end")
        line(x0, y(n), x(100000), y(n))
    for sec in range(0, 101, 10):
        p = x(sec * 1000)
        line(p, y0, p, y0 + 7, "#9aa9bf")
        text(
            p,
            y0 + 34,
            f"{sec}" + tr("초", "s") if sec else "0",
            18,
            700 if sec == 30 else 400,
            INK if sec == 30 else MUTE,
            "middle",
        )
    line(x(limit), y(48) - 5, x(limit), y0, "#536581", 1.8, stroke_dasharray="5 5")
    text(x(limit), y(48) - 20, deadline, 18, 700, INK, "middle")
    text(x(limit) + 92, y(48) - 20, by_limit, 18, 400)

    # The path is right-continuous. Horizontal segments extend to the
    # next observed success. Never interpolate or impute a failed attempt.
    line(x0, y0, x(max(ts[0] for ts in passed.values())), y0, "#93a2ba", 3)
    for arm, color in COLORS.items():
        events = passed[arm]
        assert 0 < events[0] <= events[-1] <= 100000
        path = [f"M{x(events[0]):.3f} {y0}"]
        for i, t in enumerate(events, 1):
            path.append(f"H{x(t):.3f} V{y(i)}")
        path.append(f"H{x(100000)}")
        shape(
            "path",
            d=" ".join(path),
            fill="none",
            stroke=color,
            stroke_width=4,
            stroke_linejoin="round",
            id="curve-" + arm,
        )
        n = len(events)
        right = x(100000)
        shape("circle", cx=right, cy=y(n), r=5, fill=color)
        py = y(n) + (-17 if arm in ("genlet", "a2ui") else 15)
        line(right, y(n), right + 23, py, color, 1.7)
        text(right + 33, py + 7, n, 24, 700, color)
        text(right + 74, py + 7, NAMES[arm], 20, 700, color)
    line(40, 634, 1180, 634)
    text(40, 674, note, 20, 700, INK)
    text(40, 707, caveat, 19)
    ET.indent(svg)
    return ET.tostring(svg, encoding="unicode") + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    a = p.parse_args()
    if not __debug__:
        p.error("Enable assertions")
    rows, _ = load("six", "qwen", 48)
    for lang in ("ko", "en"):
        svg = chart(rows, lang == "ko")
        file = MEDIA / f"daero-first-edit-{lang}.svg"
        if a.check:
            assert file.read_text() == svg
        else:
            file.write_text(svg)
    print("Bilingual calculator curves match the original timed passes.")
