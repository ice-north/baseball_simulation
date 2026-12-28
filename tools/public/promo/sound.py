# 紹介動画の音。全部ここで計算して作る（借りた音は無い）。
#   python3 tools/public/promo/sound.py <marks.json> <出す wav>
import json, sys, wave
import numpy as np

M = json.load(open(sys.argv[1])); SR = 48000; BEAT = 0.4
N = int((M['total'] + 0.05) * SR); L = np.zeros(N); R = np.zeros(N); rng = np.random.default_rng(5)
T = lambda d: np.arange(int(d * SR)) / SR

def put(at, x, vol=1.0, pan=0.0):
    i = int(at * SR)
    if i < 0 or i >= N: return
    x = x[:N - i]; L[i:i + len(x)] += x * vol * min(1, 1 - pan); R[i:i + len(x)] += x * vol * min(1, 1 + pan)
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR); s = np.fft.rfft(x)
    return np.fft.irfft(s * (1 / (1 + (lo / np.maximum(f, 1)) ** 4)) * (1 / (1 + (f / hi) ** 4)), len(x))
noise = lambda d: rng.standard_normal(int(d * SR))
def kick(): t = T(0.35); return np.sin(2 * np.pi * (48 * t + 9 * (1 - np.exp(-t * 32)))) * np.exp(-t * 11)
def clap(): t = T(0.22); e = np.exp(-t * 26) + 0.6 * np.exp(-np.abs(t - 0.012) * 300) + 0.5 * np.exp(-np.abs(t - 0.024) * 300); return band(noise(0.22), 900, 6500) * e
def hat(d=0.06): t = T(d); return band(noise(d), 7500, 16000) * np.exp(-t * 70)
def boom(): t = T(1.6); return np.sin(2 * np.pi * (38 * t + 14 * (1 - np.exp(-t * 14)))) * np.exp(-t * 3.2) + 0.35 * band(noise(1.6), 60, 900) * np.exp(-t * 9)
def crack():  # バットの音: 木の胴の響き＋当たった瞬間
    t = T(0.5); w = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, a, d in ((980, 1, 45), (1620, .8, 60), (2480, .5, 80), (420, .7, 30)))
    return w * 0.6 + band(noise(0.5), 1500, 9000) * np.exp(-t * 110) * 1.2
def swish(d=0.45): t = T(d); return band(noise(d), 500, 5200) * np.sin(np.pi * t / d) ** 2.2
def riser(d): t = T(d); p = t / d; return band(noise(d), 300, 7000) * p ** 3 * 0.5 + np.sin(2 * np.pi * (110 * t + 330 * d * p ** 3 / 3)) * p ** 2 * 0.25
def crowd(d):  # 歓声
    t = T(d); return band(noise(d), 350, 2400) * np.minimum(1, t / 0.25) * np.exp(-np.maximum(0, t - 0.5) * 1.7) * (1 + 0.25 * np.sin(2 * np.pi * 5.3 * t))
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
def saw(n, d, cut, decay):
    t = T(d); x = np.zeros(len(t))
    for det in (-0.06, 0, 0.07):
        f = hz(n + det); k = np.arange(1, max(2, int(min(cut * 2.5, 14000) / f)) + 1)
        for h in k: x += np.sin(2 * np.pi * f * h * t + h * det * 9) / h / (1 + (f * h / cut) ** 2)
    return x * np.exp(-t * decay) * np.minimum(1, t / 0.004)
def bell(n, d=0.7): t = T(d); f = hz(n); return (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 9)) * np.exp(-t * 6)

# --- オープニング ---
for i in range(11): put(0.15 + i * 0.045, bell(76, 0.12), 0.05, (-1) ** i * 0.3)                 # 字がせり上がる
for i, n in enumerate((69, 72, 76)): put(M['answer'] - 0.95 + i * 0.22, bell(n), 0.22)              # 「…」
put(M['answer'], swish(0.4), 0.5); put(M['answer'] + 0.1, boom(), 0.7)
for i in range(6): put(M['answer'] + 0.16 + i * 0.07, kick(), 0.4)
put(M['answer'] + 0.68, crack(), 0.35)
put(M['go'], swish(0.5), 0.45); put(M['go'] + 0.2, riser(M['crack'] - M['go'] - 0.2), 0.9)
put(M['crack'], crack(), 1.0); put(M['crack'], boom(), 0.95); put(M['crack'] + 0.15, crowd(2.4), 0.5)
W = (M['open'] - M['worlds']) / 3
for i, root in enumerate((45, 41, 48)):
    a = M['worlds'] + i * W; put(a - 0.12, swish(0.35), 0.4, (-1) ** i * 0.3); put(a + 0.04, boom(), 0.6)
    for n in (root + 12, root + 19, root + 24): put(a + 0.04, saw(n, 0.65, 1800, 4), 0.09)
    put(a + W / 2 + 0.04, clap(), 0.3)

# --- 章: 1拍0.4秒（150BPM） ---
beats = round((M['end'] - M['open']) / BEAT); chords = [(45, (57, 60, 64)), (41, (57, 60, 65)), (48, (55, 60, 64)), (43, (55, 59, 62))]
heads = [round((c - M['open']) / BEAT) for c in M['chapters']]
for b in range(beats):
    a = M['open'] + b * BEAT; root, tri = chords[(b // 4) % 4]; last = b >= beats - 2
    if not last: put(a, kick(), 0.85)
    if b % 2: put(a, clap(), 0.42)
    put(a + BEAT / 2, hat(), 0.32, 0.3); put(a + BEAT / 4, hat(0.04), 0.14, -0.3); put(a + BEAT * 0.75, hat(0.04), 0.14, -0.2)
    for e in (0.5, 0.75) if b % 4 else (0, 0.5, 0.75): put(a + e * BEAT, saw(root - 12, 0.2, 700, 9), 0.24)
    for e in ((0, 0.75) if b % 4 == 0 else (0.5,) if b % 4 == 1 else (0.25,) if b % 4 == 2 else (0, 0.5)):
        for j, n in enumerate(tri): put(a + e * BEAT, saw(n, 0.28, 2600, 11), 0.075, (j - 1) * 0.5)
    n = tri[(b * 2) % 3] + 12; put(a, bell(n + 12, 0.35), 0.06, 0.4); put(a + BEAT / 2, bell(tri[(b * 2 + 1) % 3] + 24, 0.35), 0.05, -0.4)
    if b in heads: put(a - 0.1, swish(0.4), 0.4); put(a + 0.05, boom(), 0.55); put(a + 0.75, swish(0.35), 0.28)
put(M['homer'], crack(), 0.8); put(M['homer'] + 0.05, crowd(2.0), 0.42)
put(M['end'] - 2 * BEAT, riser(2 * BEAT), 0.6)

# --- 題字 ---
E = M['end']; put(E, boom(), 1.0); put(E, swish(0.4), 0.4)
for i in range(9): put(E + 0.2 + i * 0.045, kick(), 0.22)
for k, (root, tri) in enumerate(((41, (57, 60, 65)), (43, (59, 62, 67)), (45, (60, 64, 69)))):
    a = E + 0.65 + k * 0.4 if k < 2 else E + 1.75; d = 0.5 if k < 2 else 3.2
    put(a, kick(), 0.7)
    for j, n in enumerate((root - 12, *tri, tri[0] + 12)): put(a, saw(n, d, 2200, 3 if k < 2 else 1.3), 0.1 if j else 0.2, (j - 2) * 0.25)
put(E + 1.75, crack(), 0.35); put(E + 1.75, boom(), 0.7)
for i, n in enumerate((81, 84, 88, 93)): put(E + 2.1 + i * 0.1, bell(n, 1.4), 0.12, (i - 1.5) * 0.3)

# 残響・音量をそろえる・終わりを消す
def room(x):
    y = x.copy()
    for d, g in ((0.031, .20), (0.047, .16), (0.071, .12), (0.113, .08), (0.173, .05)): k = int(d * SR); y[k:] += x[:-k] * g
    return y
mix = np.stack([room(L), room(R[:])], 1); mix = np.tanh(mix / np.percentile(np.abs(mix), 99.7) * 0.95); mix *= 0.89 / np.abs(mix).max()
fade = int(0.7 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
with wave.open(sys.argv[2], 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix * 32767).astype('<i2').tobytes())
