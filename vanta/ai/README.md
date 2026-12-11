# Lyrics alignment model

Goal: syllable-accurate timing for every song, computed once on a GPU and shared with every user through the `lyrics_sync` table.

## How it works

1. `prep_segments.py` separates vocals (Demucs) and cuts every lyric line into a 16 kHz clip paired with its text.
2. `train_ctc.py` fine-tunes a wav2vec2-style CTC model (default `facebook/mms-300m`) on those clips. CTC needs only audio and text, no hand-made alignments. Singing stretches vowels and adds vibrato, which speech models handle badly, so fine-tuning is what makes it "trained for lyrics".
3. `align.py` forced-aligns a whole song with the model (or the stock MMS_FA model with `--model mms_fa`), producing per-character times. The app turns those into syllables.
4. Results are uploaded to `lyrics_sync`. The app uses them when present and falls back to the on-device audio analysis.

## Run on the H200

```
pip install -r requirements.txt
python prep_segments.py --songs /data/songs --out /data/prep      # songs/*.mp3 + matching *.lrc
python train_ctc.py --train /data/prep/train.jsonl --val /data/prep/val.jsonl --bs 44
python align.py --audio song.mp3 --lyrics lines.json --model out/lyrics-ctc --separate --out song.json
```

Split `manifest.jsonl` into `train.jsonl` and `val.jsonl` by song, never by line, or the validation score will lie.

## Data

You need audio you are allowed to train on plus its lyrics.

- Jamendo music (Creative Commons) with lyrics from lrclib line timestamps.
- Research sets: DALI, DSing / Smule DAMP, JamendoLyrics (the standard word-timing benchmark). Check each set's licence.
- Do not train on audio you ripped from streaming sites.

## Measuring it

Score on JamendoLyrics: mean absolute error of word start times. Compare `--model mms_fa` (baseline) against your fine-tuned checkpoint. Do not ship the checkpoint unless it beats the baseline.

## Status

These scripts are written but have not been run: there is no GPU or training data in the build environment. Expect small fixes on first run.
