import argparse
import json
import random
from pathlib import Path

import torch
import torchaudio
from torch.utils.data import DataLoader, Dataset
from transformers import Wav2Vec2ForCTC, get_linear_schedule_with_warmup

VOCAB = ["<pad>", "|"] + list("abcdefghijklmnopqrstuvwxyz'")
STOI = {c: i for i, c in enumerate(VOCAB)}


def encode(text):
    t = "".join(c for c in text.lower().replace(" ", "|") if c in STOI)
    return [STOI[c] for c in t]


def decode(ids):
    out, prev = [], None
    for i in ids:
        if i != prev and i != 0:
            out.append(VOCAB[i])
        prev = i
    return "".join(out).replace("|", " ").strip()


def edit_distance(a, b):
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (ca != cb))
    return d[-1]


class Segments(Dataset):
    def __init__(self, manifest, train):
        self.rows = [json.loads(x) for x in Path(manifest).read_text(encoding="utf-8").splitlines() if x.strip()]
        self.train = train

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        sr = torchaudio.info(r["audio"]).sample_rate
        wav, _ = torchaudio.load(r["audio"], frame_offset=int(r["start"] * sr), num_frames=int((r["end"] - r["start"]) * sr))
        wav = wav.mean(0)
        if sr != 16000:
            wav = torchaudio.functional.resample(wav, sr, 16000)
        if self.train:
            wav = wav * random.uniform(0.6, 1.2) + torch.randn_like(wav) * random.uniform(0, 0.004)
        wav = (wav - wav.mean()) / (wav.std() + 1e-7)
        return wav, torch.tensor(encode(r["text"])), r["text"]


def collate(batch):
    n = max(w.shape[0] for w, _, _ in batch)
    m = max(t.shape[0] for _, t, _ in batch)
    x = torch.zeros(len(batch), n)
    mask = torch.zeros(len(batch), n, dtype=torch.long)
    y = torch.full((len(batch), m), -100, dtype=torch.long)
    for i, (w, t, _) in enumerate(batch):
        x[i, : w.shape[0]] = w
        mask[i, : w.shape[0]] = 1
        y[i, : t.shape[0]] = t
    return x, mask, y, [b[2] for b in batch]


@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    err = tot = 0
    for x, mask, _, texts in loader:
        with torch.autocast("cuda", dtype=torch.bfloat16):
            logits = model(x.to(device), attention_mask=mask.to(device)).logits
        for ids, ref in zip(logits.argmax(-1).cpu().tolist(), texts):
            ref = "".join(c for c in ref.lower() if c in STOI or c == " ")
            err += edit_distance(decode(ids), ref)
            tot += max(1, len(ref))
    model.train()
    return err / tot


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--train", required=True)
    ap.add_argument("--val", required=True)
    ap.add_argument("--base", default="facebook/mms-300m")
    ap.add_argument("--out", default="out/lyrics-ctc")
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--bs", type=int, default=44)
    ap.add_argument("--lr", type=float, default=5e-5)
    ap.add_argument("--head-lr", type=float, default=1e-3)
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()

    device = "cuda"
    model = Wav2Vec2ForCTC.from_pretrained(
        a.base, vocab_size=len(VOCAB), pad_token_id=0, ctc_loss_reduction="mean", ctc_zero_infinity=True, mask_time_prob=0.05, layerdrop=0.05
    ).to(device)
    model.freeze_feature_encoder()
    model.train()

    train = DataLoader(Segments(a.train, True), batch_size=a.bs, shuffle=True, collate_fn=collate, num_workers=a.workers, drop_last=True)
    val = DataLoader(Segments(a.val, False), batch_size=a.bs, collate_fn=collate, num_workers=a.workers)

    head = [p for n, p in model.named_parameters() if n.startswith("lm_head") and p.requires_grad]
    body = [p for n, p in model.named_parameters() if not n.startswith("lm_head") and p.requires_grad]
    opt = torch.optim.AdamW([{"params": body, "lr": a.lr}, {"params": head, "lr": a.head_lr}], weight_decay=0.01)
    steps = a.epochs * len(train)
    sched = get_linear_schedule_with_warmup(opt, int(0.06 * steps), steps)

    best = 9.0
    for epoch in range(a.epochs):
        for i, (x, mask, y, _) in enumerate(train):
            with torch.autocast("cuda", dtype=torch.bfloat16):
                loss = model(x.to(device), attention_mask=mask.to(device), labels=y.to(device)).loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            opt.zero_grad(set_to_none=True)
            if i % 50 == 0:
                print(f"epoch {epoch} step {i}/{len(train)} loss {loss.item():.3f}", flush=True)
        cer = evaluate(model, val, device)
        print(f"epoch {epoch} val CER {cer:.4f}", flush=True)
        if cer < best:
            best = cer
            model.save_pretrained(a.out)
            Path(a.out, "vocab.json").write_text(json.dumps(VOCAB))


if __name__ == "__main__":
    main()
