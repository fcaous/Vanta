import sys
import numpy as np
import soundfile as sf
import lameenc

OUT = sys.argv[1] if len(sys.argv) > 1 else "web/src/audio/fixtures"
SECONDS = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0

def tone(sr, seconds, f=330.0, ch=2):
    t = np.arange(int(sr * seconds)) / sr
    x = 0.35 * np.sin(2 * np.pi * f * t) * (0.6 + 0.4 * np.sin(2 * np.pi * 2 * t))
    return np.stack([x] * ch, axis=1)

def mp3(path, sr, kbps, x, vbr=False):
    enc = lameenc.Encoder()
    enc.set_bit_rate(kbps)
    enc.set_in_sample_rate(sr)
    enc.set_channels(2)
    enc.set_quality(2)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    open(path, "wb").write(enc.encode(pcm) + enc.flush())

sf.write(f"{OUT}/lossless-44k16.flac", tone(44100, SECONDS), 44100, format="FLAC", subtype="PCM_16")
sf.write(f"{OUT}/lossless-96k24.flac", tone(96000, SECONDS, 440.0), 96000, format="FLAC", subtype="PCM_24")
sf.write(f"{OUT}/plain-44k16.wav", tone(44100, SECONDS), 44100, format="WAV", subtype="PCM_16")
mp3(f"{OUT}/cbr-320.mp3", 44100, 320, tone(44100, SECONDS))
mp3(f"{OUT}/cbr-128.mp3", 44100, 128, tone(44100, SECONDS))
sf.write(f"{OUT}/vorbis.ogg", tone(44100, SECONDS), 44100, format="OGG", subtype="VORBIS")
try:
    sf.write(f"{OUT}/opus.opus", tone(48000, SECONDS), 48000, format="OGG", subtype="OPUS")
except Exception as e:
    print("opus skipped:", e)
print("ok")
