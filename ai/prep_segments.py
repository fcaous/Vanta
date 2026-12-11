import argparse
import json
import subprocess
from pathlib import Path

import soundfile as sf
import torchaudio


def parse_lrc(path):
    rows = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line.startswith("[") or "]" not in line:
            continue
        stamp, text = line[1:].split("]", 1)
        try:
            m, s = stamp.split(":")
            t = int(m) * 60 + float(s)
        except ValueError:
            continue
        if text.strip():
            rows.append((t, text.strip()))
    return rows


def separate(audio, out_dir):
    subprocess.run(["python", "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs", "-o", str(out_dir), str(audio)], check=True)
    return next(Path(out_dir).glob(f"htdemucs/{Path(audio).stem}/vocals.wav"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--songs", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--pad", type=float, default=0.25)
    ap.add_argument("--max-seconds", type=float, default=20.0)
    a = ap.parse_args()

    out = Path(a.out)
    (out / "stems").mkdir(parents=True, exist_ok=True)
    rows = []
    for audio in sorted(Path(a.songs).glob("*.*")):
        lrc = audio.with_suffix(".lrc")
        if audio.suffix.lower() == ".lrc" or not lrc.exists():
            continue
        vocals = separate(audio, out / "stems")
        wav, sr = torchaudio.load(str(vocals))
        mono = torchaudio.functional.resample(wav.mean(0, keepdim=True), sr, 16000)
        stem16 = out / "stems" / f"{audio.stem}.16k.wav"
        sf.write(str(stem16), mono[0].numpy(), 16000)
        lines = parse_lrc(lrc)
        total = mono.shape[1] / 16000
        for i, (t, text) in enumerate(lines):
            end = lines[i + 1][0] if i + 1 < len(lines) else min(total, t + 8)
            if end - t > a.max_seconds or end - t < 0.8:
                continue
            rows.append({"audio": str(stem16), "start": max(0.0, t - a.pad), "end": min(total, end + a.pad), "text": text})
    manifest = out / "manifest.jsonl"
    manifest.write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
    print(f"{len(rows)} segments from {len(set(r['audio'] for r in rows))} songs -> {manifest}")


if __name__ == "__main__":
    main()
