"""An independent false-activation check on natural Korean read speech, with no ASR."""

import argparse
import io
import json
import tarfile
from pathlib import Path

import numpy as np
import soundfile as sf
from common import HERE, sha
from features import blocks
from live import Staged
from replay import Comparison, file_hash

ARCHIVE_SHA = "3489e529f2aad18d3357b746c5f955941d258b79dc60d8a102d5bced2a223184"


def select(path, offset=0, *, count=64, longer=False):
    if file_hash(path) != ARCHIVE_SHA:
        raise ValueError("Expected pinned FLEURS ko_kr test.tar.gz")
    # No file extraction, transcripts, signal-based trim or clip selection by model response.
    # Sampling key is a fixed digest of a public file id. Ignore the spoken content.
    rows = []
    with tarfile.open(path, "r|gz") as f:
        for info in f:
            if not info.isfile() or not info.name.endswith(".wav"):
                continue
            assert info.size < 10_000_000
            y, sr = sf.read(io.BytesIO(f.extractfile(info).read()), dtype="float32")
            assert y.ndim == 1 and sr == 16000 and np.isfinite(y).all()
            eligible = (
                12 * sr < len(y) <= 14 * sr if longer else 2 * sr <= len(y) <= 12 * sr
            )
            if eligible:
                rank = sha(("voice-control-1/" + info.name).encode())
                pcm = np.clip(np.rint(y * 32768), -32768, 32767).astype("<i2").tobytes()
                rows.append((rank, pcm))
    assert len(rows) == (95 if longer else 173)
    assert 0 < count and 0 <= offset <= len(rows) - count
    ranked = sorted(rows)
    sample = ranked[offset : offset + count]
    assert len({sha(x) for _, x in sample}) == count
    assert not {sha(x) for _, x in ranked[:offset]} & {sha(x) for _, x in sample}
    return sample


def run(args, *, profile=None, count=64, longer=False, previous_profile=None):
    rows = select(args.input, args.offset, count=count, longer=longer)
    routes = ("staged", "direct")
    models = Comparison(args.zipformer, args.head, routes)
    if profile is not None:
        assert not profile.decode
        models.routes["staged"] = profile
    if args.previous or previous_profile is not None:
        if previous_profile is not None:
            assert not previous_profile.decode and not args.previous
        models.routes["previous"] = (
            previous_profile if previous_profile is not None else Staged(args.previous)
        )
        routes = ("staged", "previous", "direct")
    result = []
    try:
        for digest, pcm in rows:
            case = {"clip": digest, "ms": len(pcm) / 32}
            for mode in routes:
                turn = models.start(mode)
                events = [e for b in blocks(pcm) if (e := turn.accept(b))]
                last = turn.finish()
                assert turn.audio.decode_ms == 0 and last["transcript"] is None
                case[mode] = {
                    "final": bool(last["source"]),
                    "draft": any(x["source"] for x in events),
                    "partial": any(x.get("partial") for x in events),
                    "input": any(
                        x.get("partial", {}).get("field")
                        or x.get("partial", {}).get("team")
                        for x in events
                    ),
                }
            result.append(case)
    finally:
        models.close()
    summary = {
        mode: {k: sum(row[mode][k] for row in result) for k in result[0][mode]}
        for mode in routes
    }
    print(summary)
    args.out.write_text(
        json.dumps(
            {
                "n": len(rows),
                "sourceSHA256": ARCHIVE_SHA,
                **({"profile": type(profile).__name__} if profile else {}),
                **(
                    {"previousProfile": type(previous_profile).__name__}
                    if previous_profile is not None
                    else {}
                ),
                **(
                    {"durationSeconds": "(12,14]" if longer else "[2,12]"}
                    if profile
                    else {}
                ),
                **({"offset": args.offset} if args.offset else {}),
                "counts": summary,
                "rows": result,
            },
            indent=2,
        )
        + "\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("zipformer", "input", "out"):
        p.add_argument(name, type=Path)
    p.add_argument("--head", type=Path, default=HERE / "model")
    p.add_argument("--previous", type=Path)
    p.add_argument("--offset", type=int, default=0)
    run(p.parse_args())
