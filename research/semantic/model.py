"""CPU only. No remote loading or custom model code."""
import hashlib
from pathlib import Path
import numpy as np
import os
TOKEN = '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'
MODEL = 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193'

def digest(path):
    with open(path,'rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

def unit(v):
    return v / np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-7)

class Encoder:
    def __init__(self, layers, threads=1):
        from tokenizers import Tokenizer
        import onnxruntime as ort
        ort.disable_telemetry_events()
        root=Path(os.environ.get('DAERO_E5',Path(__file__).parent / 'e5'))
        self.file=root/f'e5-{layers}.onnx'
        self.tokenizer=Tokenizer.from_file(str(root/'tokenizer.json'))
        self.tokenizer.enable_truncation(max_length=96)
        opts=ort.SessionOptions()
        opts.intra_op_num_threads=threads
        opts.inter_op_num_threads=1
        opts.add_session_config_entry('session.intra_op.allow_spinning','0')
        self.session=ort.InferenceSession(str(self.file),opts,providers=['CPUExecutionProvider'])
    def __call__(self,text):
        t=self.tokenizer.encode('query: '+text.strip())
        ids=np.asarray([t.ids],dtype=np.int64)
        x=self.session.run(None,dict(input_ids=ids,attention_mask=np.ones_like(ids),token_type_ids=np.zeros_like(ids)))[0][0]
        return unit(x.mean(axis=0)),bool(t.overflowing)

import re
import zlib
NCHAR=8192
def char_features(text):
    s='^'+re.sub(r'[^가-힣a-z#]', '', re.sub(r'\d+(?:\.\d+)?','#', text.lower()))+'$'
    out=np.zeros(NCHAR,np.float32)
    for n,w in ((1,.52),(2,1.),(3,.88),(4,.64)):
        for i in range(len(s)-n+1):
            out[zlib.crc32(s[i:i+n].encode())%NCHAR]=w
    return unit(out)

def features(chars,hidden,center,kind):
    if kind=='lexical':
        return chars
    x=unit(hidden-center)
    if kind=='encoder':
        return x
    return np.concatenate((chars*.68,x*.73),axis=-1)

class Classifier:
    def __init__(self,kind,archive=None):
        d=np.load(archive or Path(__file__).with_name('heads.npz'),allow_pickle=False)
        self.kind=kind
        self.labels=d['labels'].tolist()
        self.center=d['center']
        self.coef=d[kind]
        self.enc=Encoder(int(d['depth'])) if kind!='lexical' else None
        if self.enc and (digest(self.enc.file)!=str(d['model']) or digest(self.enc.file.parent/'tokenizer.json')!=TOKEN):
            raise ValueError('E5 revision mismatch')
    def __call__(self,text):
        x,truncated=self.enc(text) if self.enc else (None,False)
        v=features(None if self.kind=='encoder' else char_features(text),x,self.center,self.kind)
        scores=v@self.coef
        order=np.argsort(-scores)[:4]
        return dict(top=[[self.labels[i],round(float(scores[i]),6)] for i in order],truncated=truncated)
