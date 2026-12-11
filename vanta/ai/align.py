import argparse
import json
import re
from pathlib import Path

import requests
import torch
import torchaudio
import torchaudio.functional as F

VOCAB = ["<pad>", "|"] + list("abcdefghijklmnopqrstuvwxyz'")


def normalize(word):
    return re.sub(r"[^a-z']", "", word.lower())


class Aligner:
    def __init__(self, model_path, device):
        self.device = device
        if model_path == "mms_fa":
            bundle = torchaudio.pipelines.MMS_FA
            self.model = bundle.get_model(with_star=False).to(device).eval()
            self.vocab = bundle.get_dict(star=None)
            self.blank = self.vocab["-"]
            self.sep = None
            self.hf = False
        else:
            from transformers import Wav2Vec2ForCTC

            self.model = Wav2Vec2ForCTC.from_pretrained(model_path).to(device).eval()
            self.vocab = {c: i for i, c in enumerate(VOCAB)}
            self.blank = 0
            self.sep = "|"
            self.hf = True

    @torch.inference_mode()
    def log_probs(self, wav):
        x = ((wav - wav.mean()) / (wav.std() + 1e-7))[None].to(self.device)
        with torch.autocast(self.device, dtype=torch.bfloat16, enabled=self.device == "cuda"):
            out = self.model(x).logits if self.hf else self.model(x)[0]
        return torch.log_softmax(out.float(), dim=-1)[0]

    def align_line(self, wav, text):
        words = [normalize(w) for w in text.split()]
        words = [w for w in words if w]
        if not words:
            return None
        tokens, owner = [], []
        for wi, w in enumerate(words):
            if self.sep and wi > 0:
                tokens.append(self.vocab[self.sep])
                owner.append(-1)
            for c in w:
                if c in self.vocab:
                    tokens.append(self.vocab[c])
                    owner.append(wi)
        lp = self.log_probs(wav)
        if lp.shape[0] < len(tokens):
            return None
        aligned, scores = F.forced_align(lp[None], torch.tensor([tokens], device=lp.device), blank=self.blank)
        spans = F.merge_tokens(aligned[0], scores[0].exp())
        if len(spans) != len(tokens):
            return None
        ratio = wav.shape[0] / lp.shape[0] / 16000
        out = [[] for _ in words]
        conf = []
        for sp, wi in zip(spans, owner):
            if wi >= 0:
                out[wi].append([sp.token, round(sp.start * ratio, 3), round(sp.end * ratio, 3)])
                conf.append(sp.score)
        return words, out, sum(conf) / max(1, len(conf))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--lyrics", required=True)
    ap.add_argument("--model", default="mms_fa")
    ap.add_argument("--separate", action="store_true")
    ap.add_argument("--min-confidence", type=float, default=0.25)
    ap.add_argument("--out")
    ap.add_argument("--supabase-url")
    ap.add_argument("--supabase-key")
    ap.add_argument("--track-key")
    a = ap.parse_args()

    audio = a.audio
    if a.separate:
        import subprocess

        subprocess.run(["python", "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs", "-o", "stems", a.audio], check=True)
        audio = str(next(Path("stems").glob(f"htdemucs/{Path(a.audio).stem}/vocals.wav")))

    wav, sr = torchaudio.load(audio)
    wav = torchaudio.functional.resample(wav.mean(0), sr, 16000)
    total = wav.shape[0] / 16000
    lines = json.loads(Path(a.lyrics).read_text(encoding="utf-8"))
    device = "cuda" if torch.cuda.is_available() else "cpu"
    al = Aligner(a.model, device)

    result = []
    for i, ln in enumerate(lines):
        nxt = lines[i + 1]["start"] if i + 1 < len(lines) else min(total, ln["start"] + 10)
        lo = max(0.0, ln["start"] - 1.5)
        hi = min(total, nxt + 1.0)
        seg = wav[int(lo * 16000) : int(hi * 16000)]
        got = al.align_line(seg, ln["text"])
        if got is None:
            continue
        words, chars, conf = got
        if conf < a.min_confidence:
            continue
        ws = [{"w": w, "s": c[0][1] + lo, "e": c[-1][2] + lo, "chars": [[x[0], round(x[1] + lo, 3), round(x[2] + lo, 3)] for x in c]} for w, c in zip(ln["text"].split(), chars) if c]
        if not ws:
            continue
        result.append({"start": ws[0]["s"], "end": ws[-1]["e"], "text": ln["text"], "words": ws, "confidence": round(conf, 3)})

    payload = {"version": 1, "model": a.model, "lines": result}
    if a.out:
        Path(a.out).write_text(json.dumps(payload), encoding="utf-8")
    if a.supabase_url and a.supabase_key and a.track_key:
        r = requests.post(
            f"{a.supabase_url}/rest/v1/lyrics_sync",
            headers={"apikey": a.supabase_key, "Authorization": f"Bearer {a.supabase_key}", "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates"},
            data=json.dumps({"track_key": a.track_key, "version": 1, "source": a.model, "lines": payload["lines"]}),
            timeout=30,
        )
        r.raise_for_status()
    print(f"aligned {len(result)}/{len(lines)} lines")


if __name__ == "__main__":
    main()
