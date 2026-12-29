"""Build an offline worker trial and matched observer in a disposable copy."""

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build  # isort: skip


def emit(dest, data):
    with dest.open("xb") as f:
        f.write(data)
    print(hashlib.sha256(data).hexdigest(), len(data), dest.name)


def make(directory):
    directory.mkdir(exist_ok=True)
    build.DIST.mkdir(exist_ok=True)
    raw = subprocess.check_output(
        [
            "node_modules/.bin/esbuild",
            "research/relations/diagnosis/thread.mjs",
            "--bundle",
            "--minify",
            "--format=iife",
            "--platform=browser",
            "--target=es2022",
        ],
        cwd=build.ROOT,
    )
    emit(directory / "isolated.js", raw)
    with tempfile.TemporaryDirectory(prefix="worker-", dir=build.DIST) as name:
        stage = Path(name)
        build.stage(stage)
        bridge = stage / "research/relations/bridge.js"
        bridge.with_name("thread-hooks.js").write_text(
            (HERE / "thread-hooks.js")
            .read_text()
            .replace("'../../../public/schema.js'", "'../../public/schema.js'")
        )
        entry = "export function withTransformer(book) {"
        build.change(bridge, entry, "import {trial} from './thread-hooks.js'\n" + entry)
        marker = "  function run(text, base, preview) {"
        build.change(
            bridge,
            marker,
            "  const experiment = trial("
            + json.dumps(raw.decode())
            + ", infer, blocked, proposal, exact)\n"
            + marker
            + "\n    if (experiment.active()) return experiment.take(text,base,preview)",
        )
        build.change(bridge, "    ...book,", "    ...book, experiment,")
        app = stage / "public/app.js"
        build.change(
            app,
            "  } else update(true)\n  input.select()",
            """  } else {
    book.experiment.submit(input.value.trim(), session.state.committed, () => {
      update(true)
      input.select()
    })
    return
  }
  input.select()""",
        )
        subprocess.run(["node", "scripts/build.js", "--flow"], cwd=stage, check=True)
        emit(directory / "worker.html", (stage / "dist/Daero-flow.html").read_bytes())
        watch = stage / "measure.mjs"
        watch.write_bytes((HERE.parent / "ui/measure.mjs").read_bytes())
        # Keep the clock running while waiting for the worker, BEFORE either
        # of the two presentation callbacks. Use only mode === 'submit'.
        build.change(watch, "function watch({", "async function watch({")
        build.change(
            watch,
            "    input.form.requestSubmit()",
            """    globalThis.trialClock = { start }
    input.form.requestSubmit()
    if (globalThis.finished) await globalThis.finished
    globalThis.trialClock.returned = performance.now()""",
        )
        build.change(
            watch,
            "    const ms = end - start",
            "    globalThis.trialClock.end = end\n    const ms = end - start",
        )
        emit(directory / "measure.mjs", watch.read_bytes())


if __name__ == "__main__":
    make(Path(sys.argv[1]))
