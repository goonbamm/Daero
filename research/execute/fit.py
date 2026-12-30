"""CPU-only training. Reads training rows and intervention outcomes, no development text."""
import argparse
import hashlib
import json
import pathlib
import time
import torch
import torch.nn.functional as F

torch.manual_seed(179)
torch.set_num_threads(1)
torch.set_num_interop_threads(1)
torch.use_deterministic_algorithms(True)


def fit(rows, meta, variant):
    # Separate log-linear heads permit different local features to generalize
    # to an unseen product of field, reducer, predicate and projection.
    axes, cols = meta["axes"], meta["cols"]
    cuts, labels, mask, weights = {}, [], [], []
    offset = 0
    for k, values in axes.items():
        cuts[k] = (offset, offset + len(values))
        offset += len(values)
        labels.append([values.index(r["y"][k]) for r in rows])
        use = torch.zeros(cols)
        use[:meta["buckets"]] = {"A": 1., "B": .14, "C": .055}[variant]
        if variant != "A":
            use[meta["routes"][k]] = 1.
            if k in ("filter", "numbers"):
                use[-2] = 1.
            if k in ("key", "group"):
                use[-1] = 1.
        mask.extend([use] * len(values))
    mask = torch.stack(mask)
    x = torch.zeros(len(rows), cols)
    for i, r in enumerate(rows):
        x[i, r["grams"]] = 1.
        x[i, r["cues"]] = 1.
    labels = torch.tensor(labels).T
    for j, values in enumerate(axes.values()):
        freq = torch.bincount(labels[:, j], minlength=len(values))
        weights.append((len(rows) / freq.clamp(min=1)).pow(.42))
    corrupt, strength = [], []
    for i, row in enumerate(rows):
        for k, v, margin in row["bad"]:
            start = cuts[k][0]
            corrupt.append((i, start + axes[k].index(row["y"][k]), start + axes[k].index(v)))
            strength.append(margin)
    ri, pos, neg = torch.tensor(corrupt).T
    strength = torch.tensor(strength)
    w = torch.zeros(offset, cols, requires_grad=True)
    b = torch.zeros(offset, requires_grad=True)
    opt = torch.optim.Adam([w, b], lr=.16)
    for epoch in range(70):
        logits = F.linear(x, w * mask, b)
        losses = []
        for j, (start, end) in enumerate(cuts.values()):
            losses.append(F.cross_entropy(logits[:, start:end], labels[:, j], weight=weights[j]))
        cost = sum(losses) + .00026 * (w ** 2).sum()
        if variant == "C":
            # Pairwise ranking of correct choices above counterfactuals
            # whose divergence was witnessed by actual VM execution.
            gap = logits[ri, pos] - logits[ri, neg]
            cost = cost + 5 * (strength * F.softplus(1.5 - gap)).mean()
        opt.zero_grad()
        cost.backward()
        opt.step()
    effective = (w * mask).detach()
    rounded = lambda xs: [round(float(v), 6) for v in xs]
    return dict(variant=variant, bias=rounded(b.detach().tolist()),
                columns=[rounded(c) for c in effective.T.tolist()],
                size=w.numel() + b.numel(), active=mask.count_nonzero().item() + b.numel())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dir", type=pathlib.Path)
    d = parser.parse_args().dir
    start = time.monotonic()
    buf = (d / "learning.jsonl").read_bytes()
    rows = list(map(json.loads, buf.splitlines()))
    meta = json.loads((d / "meta.json").read_text())
    report = dict(rows=len(rows), torch=torch.__version__,
                  inputSha256=hashlib.sha256(buf).hexdigest(), models=[])
    for variant in "ABC":
        model = fit(rows, meta, variant)
        target = d / (variant + ".json")
        target.write_text(json.dumps(model, separators=(",", ":")) + "\n")
        record = dict(variant=variant, parameters=model["size"], active=model["active"],
                      sha256=hashlib.sha256(target.read_bytes()).hexdigest())
        report["models"].append(record)
        print(record, flush=True)
    report["seconds"] = round(time.monotonic() - start, 3)
    (d / "training.json").write_text(json.dumps(report, indent=2) + "\n")
