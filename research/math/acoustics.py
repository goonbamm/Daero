"""Frozen Korean Zipformer features from local 16 kHz PCM. No network access."""
from pathlib import Path
import wave

import kaldi_native_fbank as knf
import numpy as np
import onnxruntime as ort


ort.disable_telemetry_events()
RATE = 16000


def read_mono(path):
    with wave.open(str(path), 'rb') as source:
        if (source.getframerate(), source.getnchannels(), source.getsampwidth()) != (RATE, 1, 2):
            raise ValueError("Expected mono 16 kHz PCM16")
        count = source.getnframes()
        samples = source.readframes(count)
        if not count or len(samples) != count * 2:
            raise ValueError("Incomplete waveform")
        return samples


def graph(directory, kind):
    paths = sorted(Path(directory).glob(kind + "*.int8.onnx"))
    if len(paths) != 1:
        raise ValueError("Expected exactly one local int8 " + kind)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    return ort.InferenceSession(str(paths[0]), sess_options=opts, providers=['CPUExecutionProvider'])


def features(pcm):
    signal = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768
    cfg = knf.FbankOptions()
    cfg.frame_opts.samp_freq = RATE
    cfg.frame_opts.dither = 0
    cfg.frame_opts.snip_edges = False
    cfg.mel_opts.num_bins = 80
    cfg.mel_opts.high_freq = -400
    bank = knf.OnlineFbank(cfg)
    bank.accept_waveform(RATE, signal.tolist())
    bank.input_finished()
    return np.stack([bank.get_frame(i) for i in range(bank.num_frames_ready)])


class Encoder:
    def __init__(self, directory):
        self.model = graph(directory, "encoder")
        if self.model.get_modelmeta().custom_metadata_map.get('model_type') != 'zipformer2':
            raise ValueError("Expected a non-streaming Zipformer 2 encoder")

    def __call__(self, pcm):
        frames = features(pcm)
        y, length = self.model.run(None, {'x': frames[None],
                                          'x_lens': np.array([len(frames)], dtype=np.int64)})
        if y.shape[-1] != 512 or not np.isfinite(y).all():
            raise ValueError("Invalid encoder output")
        return y[0, :int(length[0])]


def extract(directory, wav, output):
    encoder = Encoder(directory)
    output.mkdir(exist_ok=True, parents=True)
    count = 0
    for path in sorted(wav.glob('*.wav')):
        target = output / (path.stem + '.npy')
        if target.exists():
            continue
        values = encoder(read_mono(path))
        tmp = target.with_suffix('.part')
        with tmp.open('wb') as f:
            np.save(f, values.astype('<f2'), allow_pickle=False)
        tmp.replace(target)
        count += 1
        if count % 50 == 0:
            print(count, target.name, flush=True)
    print("New encodings", count)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip_batch", type=Path)
    parser.add_argument("wav", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    extract(args.zip_batch, args.wav, args.output)


class Transducer:
    """Decode words from the same encoder pass used by the numeric head."""
    def __init__(self, directory):
        self.decoder = graph(directory, "decoder")
        self.joiner = graph(directory, "joiner")
        vocab = (Path(directory) / 'tokens.txt').read_text(encoding='utf8')
        self.tokens = {int(k): v.replace('▁', ' ') for v, k in
                       (line.rsplit(maxsplit=1) for line in vocab.splitlines())}
        if self.tokens[0] != '<blk>' or self.tokens[2] != '<unk>':
            raise ValueError('Unexpected transducer alphabet')

    def __call__(self, frames):
        last = [-1, 0]
        parts = []

        def advance():
            return self.decoder.run(None, {'y': np.array([last], dtype=np.int64)})[0]

        dest = advance()
        for index, frame in enumerate(frames):
            logits = self.joiner.run(None, {'encoder_out': frame[None], 'decoder_out': dest})[0]
            token = int(logits.argmax())
            if token not in (0, 2):
                parts.append((index, self.tokens[token]))
                last = [last[1], token]
                dest = advance()
        return parts
