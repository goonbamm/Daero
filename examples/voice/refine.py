"""Optional second pass over one bounded in-memory utterance, without network."""
from pathlib import Path


def refiner(directory: Path, language: str, threads=2):
    import numpy as np
    from faster_whisper import WhisperModel

    if not directory.is_dir() or not (directory / "tokenizer.json").is_file():
        raise ValueError("Provide a local CTranslate2 Whisper model including its tokenizer")
    model = WhisperModel(str(directory.resolve()), device="cpu", cpu_threads=threads,
                         compute_type="int8", local_files_only=True)

    def recognize(pcm):
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        parts, _ = model.transcribe(samples, language=language, beam_size=1,
                                    temperature=0, condition_on_previous_text=False)
        return " ".join(part.text.strip() for part in parts).strip()

    return recognize
