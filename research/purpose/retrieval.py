"""Development-only retrieval diagnostic. Does nearest wording preserve behavior?

No learned Daero parameters. Exclude each query's own transcript, references
are fixed development texts. Model choice here cannot access either speech test.
"""
from pathlib import Path
from collections import Counter
from hashlib import sha256
import argparse
import json
import math
import re
import numpy as np

HERE = Path(__file__).resolve().parent


def digest(path):
    with path.open("rb") as fd:
        return sha256(fd.read()).hexdigest()


def lexical(texts, documents):
    def features(text):
        s = re.sub(r"\s+", "", text.strip(" ?."))
        return {s[i:i+k] for k in (2, 3, 4) for i in range(len(s)-k+1)}
    samples = [features(s) for s in texts]
    counts = Counter(w for sample in samples[:documents] for w in sample)
    weights = {w: (i, 1 + math.log((documents+1)/(c+1)))
               for i, (w,c) in enumerate(sorted(counts.items()))}
    mat = np.zeros((len(samples), len(counts)), dtype=np.float32)
    for j, sample in enumerate(samples):
        for w in sample:
            if w in weights:
                i, v = weights[w]
                mat[j, i] = v
    return mat


def embed(texts, folder, prefix, pad):
    import onnxruntime as ort
    from tokenizers import Tokenizer
    ort.disable_telemetry_events()
    graph = next(folder.glob("*.onnx"))
    vocabulary = folder / "tokenizer.json"
    tokenizer = Tokenizer.from_file(str(vocabulary))
    tokenizer.enable_truncation(max_length=96)
    tokenizer.enable_padding(pad_id=pad, pad_token="<pad>" if pad else "[PAD]")
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    model = ort.InferenceSession(str(graph),options,providers=["CPUExecutionProvider"])
    chunks = []
    # Single texts so batching and order cannot determine padding or scales.
    for s in texts:
        item = tokenizer.encode(prefix+s)
        ids = np.asarray([item.ids], np.int64)
        mask = np.asarray([item.attention_mask], np.int64)
        values = dict(input_ids=ids,attention_mask=mask,token_type_ids=np.zeros_like(ids))
        feed = {arg.name:values[arg.name] for arg in model.get_inputs()}
        output = model.run(["last_hidden_state"],feed)[0]
        chunks.append((output*mask[:,:,None]).sum(axis=1))
    return np.concatenate(chunks),dict(onnx=digest(graph),tokenizer=digest(vocabulary),
                                        bytes=graph.stat().st_size+vocabulary.stat().st_size)


def compare(mat, groups, strata):
    n = len(groups)
    vectors = mat/np.maximum(1e-8,np.linalg.norm(mat,axis=1,keepdims=True))
    results = {}
    for i, form in enumerate(("typed","stream","batch")):
        similarity = vectors[i*n:(i+1)*n] @ vectors[:n].T
        np.fill_diagonal(similarity,-np.inf)
        ix = np.argmax(similarity,axis=1)
        results[form] = dict(domain=int(np.sum(groups[ix]==groups)),stratum=int(np.sum(strata[ix]==strata)),
                             nearest=ix.tolist())
    return results


def rows(path):
    return [json.loads(s) for s in path.read_text().splitlines()]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mini", type=Path,required=True)
    parser.add_argument("--e5", type=Path,required=True)
    args = parser.parse_args()
    goals = rows(HERE / "development.jsonl")
    speech = rows(HERE.parent / "results/purpose/development.jsonl")
    assert len(goals)==len(speech)==81
    assert all(a["id"]==b["id"] for a,b in zip(goals,speech))
    bands = json.loads((HERE/"briefs.json").read_text())
    index = {(group,key): group+"-"+str(i) for group,buckets in bands.items()
             for i,bucket in enumerate(buckets) for key in bucket}
    strata = np.asarray([index[g["group"],g["task"]] for g in goals])
    groups = np.asarray([g["group"] for g in goals])
    texts = ([g["request"] for g in goals] +
             [r["events"][-1][1] for r in speech] + [r["batch"] for r in speech])
    report = {"lexical":compare(lexical(texts,len(goals)),groups,strata)}
    for name, folder, prefix, pad in (("mini",args.mini,"",0),("e5",args.e5,"query: ",1)):
        matrix, meta = embed(texts,folder,prefix,pad)
        report[name] = dict(meta=meta,**compare(matrix,groups,strata))
    print(json.dumps(report,indent=2))


if __name__ == "__main__":
    main()
