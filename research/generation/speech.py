"""Generate synthetic trials using the same speech synthesis and trim pipeline."""
import argparse
import json
import sys
from pathlib import Path
import wave

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "voice"))
from run import TTS, STT, RATE, ort, vosk, synthesize, recognize


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--audio", type=Path)
    parser.add_argument("--wishes", action="store_true", help="speak the goal-only corpus")
    parser.add_argument("--more", action="store_true", help="use the later set with --questions")
    parser.add_argument("--order", action="store_true", help="compare entry and ranking time")
    parser.add_argument("--ending", action="store_true", help="use new questions with --order")
    parser.add_argument("--questions", action="store_true", help="new grouped questions in Korean")
    parser.add_argument("--field", action="store_true", help="new Korean goals, alternate F1/M1")
    parser.add_argument("--everyday", action="store_true", help="use independent goals with --field")
    parser.add_argument("--speakers", action="store_true", help="same field goals, alternate F4/M4")
    parser.add_argument("--study", type=Path, help="independently authored Korean goals, using --field --everyday")
    args = parser.parse_args()
    if args.study and not args.everyday:
        parser.error("--study requires --field --everyday")
    if args.everyday and (not args.field or args.speakers):
        parser.error("--everyday needs --field and already specifies the speakers")
    if args.ending and not args.order:
        parser.error("--ending needs --order")
    if args.order and (not args.audio or any((args.field, args.wishes, args.speakers,
                                              args.more, args.questions))):
        parser.error("--order is a separate experiment and needs --audio")
    if args.speakers and not (args.field or args.questions):
        parser.error("--speakers needs --field or --questions")
    if args.more and not args.questions:
        parser.error("--more needs --questions")
    if args.questions and args.field:
        parser.error("Choose one experiment")
    if args.audio:
        args.audio.mkdir(parents=True, exist_ok=True)
    ort.disable_telemetry_events()
    vosk.SetLogLevel(-1)
    tts = TTS(model="supertonic-2", model_dir=args.models / "supertonic-2",
              auto_download=False, intra_op_num_threads=1)
    prompts = [json.loads(s) for s in (HERE / "speech.jsonl").read_text().splitlines()]
    if args.field or args.questions or args.order:
        if not args.audio or args.wishes:
            parser.error("This run needs --audio and is separate from --wishes")
        if args.order:
            corpus = ("questions", "ending.jsonl" if args.ending else "order.jsonl")
        elif args.questions:
            corpus = ("questions", "more.jsonl" if args.more else "challenge.jsonl")
        else:
            corpus = ("goals", "everyday.jsonl" if args.everyday else "field.jsonl")
        rows = (args.study or HERE.parent.joinpath(*corpus)).read_text().splitlines()
        for i, row in enumerate(map(json.loads, rows)):
            if args.questions and not row["id"].startswith("ko-"):
                continue
            voice = (("F4", "M4") if args.speakers else ("F1", "M1"))[i % 2]
            if args.order or args.everyday:
                voice = row["speaker"]
            pcm = synthesize(tts, dict(text=row["request"], lang="ko"),
                             tts.get_voice_style(voice), row.get("seed", 10891 + i))
            uid = row["id"] + "-" + voice
            with wave.open(str(args.audio / (uid + ".wav")), "wb") as out:
                out.setparams((1, 2, RATE, 0, "NONE", ""))
                out.writeframes(pcm.tobytes())
            print(uid, round(len(pcm) * 1000 / RATE), flush=True)
        return
    if args.wishes:
        rows = (HERE.parent / "goals" / "wishes.jsonl").read_text().splitlines()
        prompts = []
        for row in map(json.loads, rows):
            text = (row["request"].replace("120만", "백이십만").replace("$850", "eight hundred fifty dollars")
                    .replace("360", "three hundred sixty").replace("12 days", "twelve days"))
            prompts.append({"id": row["id"], "text": text, "lang": row["id"][:2]})
    for lang, name in STT.items():
        recognizer = vosk.Model(str(args.models / name))
        for j, voice in enumerate(["F2", "M2"]):
            for i, prompt in enumerate(prompts):
                if prompt["lang"] != lang:
                    continue
                uid = prompt["id"] + "-" + voice
                pcm = synthesize(tts, prompt, tts.get_voice_style(voice), (9401 if args.wishes else 8101) + i * 2 + j)
                events, end = recognize(recognizer, pcm)
                if args.audio:
                    with wave.open(str(args.audio / (uid + ".wav")), "wb") as out:
                        out.setparams((1, 2, RATE, 0, "NONE", ""))
                        out.writeframes(pcm.tobytes())
                print(json.dumps({"id": uid, "case": prompt["id"], "synthetic": True,
                                  "speechEnd": round(len(pcm) * 1000 / RATE),
                                  "events": events, "end": end}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
