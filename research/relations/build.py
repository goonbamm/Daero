"""Build a separate lab in a disposable directory. Never edit the release."""

import argparse
import hashlib
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DIST = ROOT / "dist"


def change(path, old, new):
    text = path.read_text()
    assert text.count(old) == 1, old
    path.write_text(text.replace(old, new))


def stage(s):
    public = s / "public"
    shutil.copytree(ROOT / "public", public)
    for f in ("scripts/build.js", "LICENSE", "package.json"):
        (s / f).parent.mkdir(exist_ok=True)
        shutil.copyfile(ROOT / f, s / f)
    lab = s / "research/relations"
    (lab / "model").mkdir(parents=True)
    for file in [*HERE.glob("*.js"), HERE / "model/selector.json"]:
        shutil.copyfile(file, lab / file.relative_to(HERE))
    subprocess.run(
        [
            "git",
            "apply",
            "--no-index",
            "--directory=.",
            str(ROOT / "research/flow/frame/guarded.patch"),
        ],
        cwd=s,
        check=True,
    )
    (public / "flow.js").write_text(
        "export {withTransformer} from '../research/relations/bridge.js'\n"
    )
    app = public / "app.js"
    change(
        app,
        "let lastGoal",
        """import {createScope,continuation} from '../research/relations/continuity.js'
import {unmet} from '../research/relations/arguments.js'
const scopeTurn=createScope()
let lastGoal""",
    )
    change(
        app,
        "const unavailable = pending && missingCapability(text)",
        "const unavailable = pending && (missingCapability(text) || unmet(text))",
    )
    change(
        app,
        """  const sameTurn = !!inferred && lastGoal === session.state.id
  render(specs, session.state.committed, { sameTurn, turn: session.state })
  lastGoal = inferred && session.state.phase === 'preview' ? session.state.id : null""",
        """  const turn = scopeTurn(session.state, design)
  const sameTurn = !!inferred && lastGoal === turn.id
  render(specs, session.state.committed, { sameTurn, turn })
  lastGoal = inferred && turn.phase === 'preview' ? turn.id : null""",
    )
    # A microtask coalesces same-task revisions and immediate submit while
    # preserving the editor flush. A stale task cannot cancel a newer one.
    change(app, "  cancelAnimationFrame(pendingPreview)\n", "")
    change(
        app, "  if (pendingPreview !== null) cancelAnimationFrame(pendingPreview)\n", ""
    )
    change(
        app,
        "  // Paint only the latest typed revision in a frame.",
        "  // Paint only the latest typed revision in this task.",
    )
    change(
        app,
        "  pendingPreview = requestAnimationFrame(() => {",
        """  const token = pendingPreview = {}
  queueMicrotask(() => {
    if (pendingPreview !== token) return""",
    )
    change(
        app,
        "const goals = [",
        "const goals = "
        + (HERE / "examples.json").read_text()
        + "\nconst previousGoals = [",
    )
    change(app, "const ideas = [", "const ideas = [...previousGoals,")
    change(
        app,
        "  const next = specs ?? ordinaryBook.planner(text, [])",
        "  const next = specs ?? book.planner(text, [])",
    )
    change(
        app,
        "'Flow Transformer · 결과 확인'",
        "'Flow Transformer · 결과 확인'\n"
        "  $('#editor').classList.toggle('ready', !!design?.relation)\n"
        "  if (design?.relation) $('#route').textContent = design.relation.learned ? 'Daero · 관계 모델' : 'Daero · 타입 규칙'",
    )
    change(
        app,
        "    recordPlan(session.state.design) &&",
        "    (recordPlan(session.state.design) || session.state.design?.relation) &&",
    )
    change(
        app,
        "    const canOpen = recordPlan(proposalFor(next))",
        "    const canOpen = recordPlan(proposalFor(next)) || proposalFor(next)?.relation",
    )
    # An incompatible final reading cannot overwrite edits. A changed
    # read-only result on exactly the same inputs/writes can reuse the VM.
    change(
        app,
        "    if (next?.length === 1 && next[0].source === session.state.design.source) return false",
        """    if (session.state.design?.relation) {
      if (continuation(session.state.design, proposalFor(next))) return false
    } else if (next?.length === 1 && next[0].source === session.state.design.source) return false""",
    )
    change(
        app,
        "'현재 모델이 연결되지 않았습니다. 지원하는 문장과 직접 쓴 규칙은 브라우저 안에서 실행합니다.'",
        "'작은 관계 모델과 규칙이 브라우저 안에서 동작합니다. 외부 언어 모델은 연결하지 않았습니다.'",
    )
    change(
        app,
        "  modal(\n    'AI가 제안한 설계',",
        """  if (design.relation) {
    const r = design.relation
    const view = el('ul', 'design-steps')
    for (const note of design.interpretation) view.append(el('li', null, note))
    groups.unshift(el('h3', null, '문장에서 읽은 조건'), view)
    groups.push(el('h3', null, '설계를 고른 과정'), el('p',null,
      (r.learned ? '규칙으로 만든 후보 ' + r.choices + '개를 관계 모델이 다시 비교했어요. ' +
        (r.rank === 1 ? '첫 후보를 유지했어요.' : '처음 ' + r.rank + '순위였던 후보를 골랐어요.')
        : '조건에 맞는 설계가 하나라서 규칙만 사용했어요.') +
      ' 연결한 입력과 연산은 ' + r.slots.length + '칸이에요.'))
  }
  modal(
    design.relation ? 'Daero가 해석한 요청' : 'AI가 제안한 설계',""",
    )
    change(
        app,
        "      design.features.includes('learned:records')\n        ? '질문에서",
        """      design.relation
        ? '실험 중인 기능이에요. 계산과 조건을 확인한 뒤 사용해 주세요.'
        : design.features.includes('learned:records')
        ? '질문에서""",
    )
    process = public / "process-view.js"
    change(
        process,
        "  if (design?.outline) explainOutline(actions, design)",
        """  if (design?.outline) explainOutline(actions, design)
  if (design?.relation) {
    const r = design.relation
    row(actions, '해석', design.interpretation.join(' · '))
    row(actions, '선택 방식', r.learned ? '후보 '+r.choices+'개에서 관계 모델이 규칙 순위 '+r.rank+'번을 선택했어요.' : '타입에 맞는 설계 한 개를 사용했어요.')
    row(actions, '설계 크기', r.slots.length+' / 16칸')
  }""",
    )
    change(
        process,
        "    if (design?.outline) source(rules, '설계 명세 보기', design.outline)",
        """    if (design?.outline) source(rules, '설계 명세 보기', design.outline)
    if (design?.relation) source(rules, '설계 명세 보기', design.relation.slots.map((s,i)=>i+'  '+JSON.stringify(s)).join('\\n'))""",
    )
    with (public / "style.css").open("a") as f:
        f.write("\n" + (HERE / "shell.css").read_text())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--pack", action="store_true", help="Also write a fixed-date ZIP in dist/"
    )
    args = cli.parse_args()
    DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lab-", dir=DIST) as tmp:
        s = Path(tmp)
        stage(s)
        subprocess.run(["node", "scripts/build.js", "--flow"], cwd=s, check=True)
        target = DIST / "Daero-relations-lab.html"
        shutil.copyfile(s / "dist/Daero-flow.html", target)
        print(target.name, hashlib.sha256(target.read_bytes()).hexdigest())
        if args.pack:
            path = target.with_suffix(".zip")
            info = zipfile.ZipInfo(target.name, (2026, 12, 29, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            info.create_system = 3
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr(info, target.read_bytes(), zipfile.ZIP_DEFLATED, 9)
            print(path.name, hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
