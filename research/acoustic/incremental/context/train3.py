"""Fixed 4,976-example CPU trial. Only development data select epochs."""

import argparse
import re
from pathlib import Path

import torch
from splits import rows

# isort: split
from fit import Batches, fit, get_rows
from targets import OP, mark

# These annotations only apply to the training complement. Unsupported
# requests can also omit a number. Absence does not imply an invalid filter.
FIELD = r"점수|득점|총점|최고점|몇점|십점|무게|중량|킬로|그램|시간|분간|몇분|십분|금액|총액|달러|비용|입금액|판매액|지출액|후원금"
REDUCTION = r"정렬|개수|중앙|최소|최솟|최저|분산|두번째|알려주는알림|백분위|비율|횟수|순위|편차|몇건|최빈"


def separate(items):
    count = [0, 0, 0]
    for r, y in zip(items.rows, items.y, strict=True):
        if r["target"]:
            continue
        t = re.sub(r"[^가-힣0-9]", "", r["text"])
        if not mark(t, FIELD):
            y[:, 0] = 4
            count[0] += 1
        if "팀" not in t:
            y[:, 1] = 0
            count[1] += 1
        if mark(t, REDUCTION) or sum(bool(mark(t, p)) for p in OP.values()) != 1:
            y[:, 2] = 3
            count[2] += 1
        assert (y[:, 3:5] == -1).all() and (y[:, -1] == 0).all()
    return count


def run(args):
    source = (
        "control"
        if args.classic
        else ("intermediate" if args.intermediate else "round3")
    )
    args.stage = source + "/" + args.label
    args.output = args.work / args.stage
    args.absent = args.label == "absent"
    args.wait_cut = False
    args.reject_parts = False
    train, dev = rows(intermediate=args.intermediate)
    if args.classic:
        train = get_rows("full")[0]
    if args.kind == "guard":
        from guard_train import fit as train_guard

        cfg = argparse.Namespace(
            old=args.old,
            work=args.work,
            output=args.output / args.kind,
            seed=6583,
            width=80,
            aux=2.5,
            epochs=16,
            context=True,
        )
        train_guard(cfg, dataset=(train, dev))
        return
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    training = Batches(train, args.old, args.work, False, args.absent)
    testing = Batches(dev, args.old, args.work, False)
    assert not set(training.audio.values()) & set(testing.audio.values())
    if args.label == "separated":
        print("weak negative annotations", separate(training), flush=True)
    fit(args, training, testing, args.kind)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("old", type=Path)
    p.add_argument("work", type=Path)
    p.add_argument("label", choices=["simple", "separated", "absent"])
    p.add_argument(
        "kind", choices=["pool", "gru", "slots", "causal", "channels", "guard"]
    )
    p.add_argument("--epochs", type=int, default=20)
    p.add_argument("--batch", type=int, default=48)
    p.add_argument("--seed", type=int, default=17021)
    p.add_argument("--lr", type=float, default=0.0023)
    p.add_argument("--balance", action="store_true")
    source = p.add_mutually_exclusive_group()
    source.add_argument(
        "--intermediate",
        action="store_true",
        help="Replace 1,536 examples, keep 576 growth templates",
    )
    source.add_argument(
        "--classic",
        action="store_true",
        help="Use the previous training corpus for a development-only ablation",
    )
    run(p.parse_args())
