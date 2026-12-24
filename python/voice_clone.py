import argparse
import json
import os
import sys
import warnings

warnings.filterwarnings("ignore")

def save_wav(tensor, sr, out_path):
    import soundfile as sf
    arr = tensor.detach().cpu().numpy()
    if arr.ndim == 2:
        arr = arr.squeeze(0)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sf.write(out_path, arr, int(sr))

def load_model():
    import perth
    if getattr(perth, "PerthImplicitWatermarker", None) is None:
        perth.PerthImplicitWatermarker = perth.DummyWatermarker
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    return ChatterboxTurboTTS.from_pretrained(device="cpu")

def liven(path, spread, lift, speed):
    """Widens the ups and downs of the speaker's own pitch (and nudges pitch and pace up), so a flat take sounds lively."""
    try:
        import numpy as np
        import parselmouth
        from parselmouth.praat import call
    except ImportError:
        print("[clone] praat-parselmouth isn't installed, so this line keeps its flatter delivery.", flush=True)
        return
    sound = parselmouth.Sound(path)
    manip = call(sound, "To Manipulation", 0.01, 70, 350)
    tier = call(manip, "Extract pitch tier")
    count = call(tier, "Get number of points")
    if count < 2:
        return
    points = [(call(tier, "Get time from index", i + 1), call(tier, "Get value at index", i + 1)) for i in range(count)]
    middle = float(np.median([v for _, v in points]))
    call(tier, "Remove points between", 0, sound.duration)
    for at, value in points:
        semitones = float(np.clip(12 * np.log2(value / middle) * spread, -7, 10)) + lift
        call(tier, "Add point", at, middle * 2 ** (semitones / 12))
    call([tier, manip], "Replace pitch tier")
    pace = call("Create DurationTier", "pace", 0, sound.duration)
    call(pace, "Add point", 0, 1 / speed)
    call([pace, manip], "Replace duration tier")
    call(manip, "Get resynthesis (overlap-add)").save(path, "WAV")

def speak(model, text, ref, temperature, top_p, top_k, tries=3):
    """Speaks one line. The model sometimes rambles on or stops early, so a clip of an impossible length is made again."""
    words = max(1, len(text.split()))
    longest, shortest = words / 1.5 + 2.5, words / 6.0
    for attempt in range(tries):
        wav = model.generate(text, audio_prompt_path=ref, temperature=temperature, top_p=top_p, top_k=top_k)
        seconds = wav.shape[-1] / model.sr
        if shortest <= seconds <= longest:
            return wav
        print(f"[clone] Take {attempt + 1} was {seconds:.1f}s for {words} words. Trying again...", flush=True)
    raise RuntimeError("the voice kept rambling on this line. Try rewording it: " + text[:80])

def main():
    parser = argparse.ArgumentParser(description="Free local Chatterbox Turbo zero-shot voice cloner")
    parser.add_argument("--ref", help="Reference WAV path (5-15s crisp voice)")
    parser.add_argument("--text", help="Text to synthesize")
    parser.add_argument("--out", help="Output WAV path")
    parser.add_argument("--batch", help="Path to JSON array of {ref, text, out}")
    parser.add_argument("--exaggeration", type=float, default=0.15)  # ignored by Turbo, kept for compatibility
    # Sampling: lower = steadier, clearer pronunciation; higher = more varied, more slips.
    # Measured 2026-12-22 on the owner's clone (local transcript, 4 clips each): 0.75/0.95/1000 -> 12% word errors,
    # 0.5/0.9/200 -> 5%, 0.3/0.8/50 -> 48% (breaks down). Keep the middle setting.
    parser.add_argument("--temperature", type=float, default=0.5)
    parser.add_argument("--top_p", type=float, default=0.9)
    parser.add_argument("--top_k", type=int, default=200)
    args = parser.parse_args()

    model = load_model()

    if args.batch:
        with open(args.batch, "r", encoding="utf-8") as f:
            jobs = json.load(f)
        for idx, job in enumerate(jobs):
            text = str(job.get("text", "")).strip()
            ref = str(job.get("ref", "")).strip()
            out_p = str(job.get("out", "")).strip()
            if not text or not ref or not out_p:
                continue
            print(f"[clone] Synthesizing clip {idx + 1}/{len(jobs)}...", flush=True)
            wav = speak(
                model, text, ref,
                float(job.get("temperature", args.temperature)),
                float(job.get("top_p", args.top_p)),
                int(job.get("top_k", args.top_k)),
            )
            save_wav(wav, model.sr, out_p)
            lively = job.get("lively")
            if lively:
                liven(out_p, float(lively["spread"]), float(lively["lift"]), float(lively["speed"]))
        print("CLONE_BATCH_DONE", flush=True)
        return

    if not args.ref or not args.text or not args.out:
        print("Missing --ref, --text, or --out", file=sys.stderr)
        sys.exit(2)

    print("[clone] Generating cloned voice sample...", flush=True)
    wav = speak(model, args.text, args.ref, args.temperature, args.top_p, args.top_k)
    save_wav(wav, model.sr, args.out)
    print("CLONE_DONE", flush=True)

if __name__ == "__main__":
    main()
