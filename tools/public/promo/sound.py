# 紹介動画の音。ドラムとベースだけ（和音・旋律は入れない＝2026-12-28）。全部ここで計算して作る（借りた音は無い）。
#   python3 tools/public/promo/sound.py <marks.json> <出す wav> [zutto|nama|omoi|yotsu]
#   zutto: 使っているもの。nama の太鼓を、出だしの形のまま最後まで続ける（止め・連打・バットの音・拍より早い入りは無し。
#          ベースは太鼓と同じ所で1つの音だけ、小さく＝2026-12-28）
import json, sys, wave
import numpy as np

M = json.load(open(sys.argv[1])); KIND = sys.argv[3] if len(sys.argv) > 3 else 'zutto'
STEADY = KIND == 'zutto'; KIND = 'nama' if STEADY else KIND
SR = 48000; STEP = 0.1  # 16分音符。1小節1.6秒（150BPM）で、章の変わり目と小節の頭がそろう
N = int((M['total'] + 0.05) * SR); rng = np.random.default_rng(5)
drums, wet, bass, duck = np.zeros((N, 2)), np.zeros((N, 2)), np.zeros(N), np.ones(N)
T = lambda d: np.arange(int(d * SR)) / SR

def put(bus, at, x, vol=1.0, pan=0.0):
    i = int(at * SR)
    if i < 0 or i >= N: return
    x = x[:N - i] * vol
    if bus.ndim == 1: bus[i:i + len(x)] += x
    else: bus[i:i + len(x)] += np.stack([x * min(1, 1 - pan), x * min(1, 1 + pan)], 1)
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (lo / np.maximum(f, 1)) ** 6) / (1 + (f / hi) ** 6), len(x))
noise = lambda d: rng.standard_normal(int(d * SR))

# --- 太鼓 ---
def make_kick(low, d, decay):
    t = T(d); x = np.sin(2 * np.pi * (low * t + 2.6 * (1 - np.exp(-t * 55)) + 0.9 * (1 - np.exp(-t * 14)))) * np.exp(-t * decay)
    return np.tanh(x * 2.2) * 0.8 + band(noise(d), 1800, 6000) * np.exp(-t * 320) * 0.35
def make_snare(tone, d, bright):
    t = T(d); body = np.sin(2 * np.pi * (tone * t + 0.5 * (1 - np.exp(-t * 60)))) * np.exp(-t * 24) + 0.5 * np.sin(2 * np.pi * tone * 1.78 * t) * np.exp(-t * 32)
    return np.tanh(body * 1.3 + band(noise(d), 1200, bright) * np.exp(-t * 19) * 1.1)
def make_hat(d, decay):
    t = T(d); x = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (3170, 4210, 5430, 6790, 8210, 9370)) / 6
    return band(x + 0.5 * noise(d), 7000, 15000) * np.exp(-t * decay)
def make_crack():
    t = T(0.4); x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, a, d in ((940, 1, 48), (1580, .8, 62), (2430, .5, 85), (400, .8, 34)))
    return x * 0.6 + band(noise(0.4), 1500, 9000) * np.exp(-t * 120) * 1.2
KICK = {'omoi': make_kick(43, 0.7, 6), 'yotsu': make_kick(48, 0.32, 12), 'nama': make_kick(52, 0.26, 15)}[KIND]
SNARE = {'omoi': make_snare(172, 0.4, 7500), 'yotsu': make_snare(210, 0.25, 9000), 'nama': make_snare(196, 0.3, 8500)}[KIND]
HAT, OPEN, CRACK = make_hat(0.07, 60), make_hat(0.3, 14), make_crack()
def kick(at, v=1.0):
    put(drums, at, KICK, 0.8 * v); i = int(at * SR)  # 太鼓が鳴る間はベースを少し下げる
    if 0 <= i < N: e = 1 - 0.65 * v * np.exp(-T(0.25) * 16); duck[i:i + len(e)] = np.minimum(duck[i:i + len(e)], e[:N - i])
def snare(at, v=1.0): put(drums, at, SNARE, 1.0 * v); put(wet, at, SNARE, 0.4 * v)
def hat(at, v=1.0, opened=False): put(drums, at, OPEN if opened else HAT, (0.75 if opened else 1.0) * v, 0.22)

# --- ベース: 倍音ほど早く消える弦。小さいスピーカーでも聞こえるように、少し歪ませる ---
def pluck(note, steps, v=1.0, grit=1.0):
    d = steps * STEP + 0.03; t = T(d); f = 440 * 2 ** ((note - 69) / 12); x = np.zeros(len(t))
    for h in range(1, 26): x += np.sin(2 * np.pi * f * h * t + 0.4 * h) / h ** 0.75 * np.exp(-t * (1.2 + h * 1.1 / grit)) * (0.42 if h == 1 else 1)
    x *= np.minimum(1, t / 0.003) * np.minimum(1, (d - t) / 0.025)
    return np.tanh(x * 0.9 * grit) * v
def low(at, note, steps, v=1.0): put(bass, at, pluck(note, steps, v, 0.5 if STEADY else {'omoi': 1.5, 'yotsu': 1.1, 'nama': 0.8}[KIND]), 0.62 if STEADY else 0.42)

A, C, D, G, E1 = 33, 36, 38, 31, 28
def groove(at, bar, only_drums=False):
    """1小節（16拍ぶんの刻み）。`omoi` は2小節でひと回り"""
    s = lambda n, late=0.0: at + n * STEP + (late if n % 2 else 0)
    if KIND == 'omoi':  # 重い: 小節2つで太鼓が大きく1回打つ、ゆっくりした揺れ
        half = bar % 2
        for n in ((0, 10) if not half else (4, 6)): kick(s(n), 1 if n in (0, 4) else 0.8)
        if half: snare(s(0))
        for n in range(0, 16, 2): hat(s(n), 0.9 if n % 4 == 0 else 0.5)
        if half and bar % 4 == 3:
            for n in range(12, 16): hat(s(n) + 0.05, 0.5)
        line = ((0, A, 7), (10, A, 3), (14, C, 2)) if not half else ((4, A, 2), (6, A, 5), (12, G, 4))
    elif KIND == 'yotsu':  # 四つ打ち: 同じ音を刻み続ける
        for n in (0, 4, 8, 12): kick(s(n))
        for n in (4, 12): snare(s(n), 0.7)
        for n in (2, 6, 10, 14): hat(s(n), 1, True)
        for n in range(16): hat(s(n), 0.35 if n % 2 else 0.6)
        line = [(n, C if bar % 4 == 3 and n >= 14 else G if bar % 4 == 1 and n >= 14 else A, 1) for n in range(16) if n % 4]
    elif STEADY:  # まっすぐ: 太鼓は1・3拍、小太鼓は2・4拍、刻みは8分
        for n in (0, 8): kick(s(n))
        for n in (4, 12): snare(s(n))
        for n in range(0, 16, 2): hat(s(n), 1 if n % 4 == 0 else 0.6)
        line = ((0, A, 4), (8, A, 4))
    else:  # 生っぽい: 跳ねるバンドの刻み
        w = 0.022
        for n in (0, 7, 10): kick(s(n, w), 1 if n != 7 else 0.7)
        for n in (4, 12): snare(s(n))
        for n in (9, 15): snare(s(n, w), 0.16)
        for n in range(0, 16, 2): hat(s(n), 1 if n % 4 == 0 else 0.6, n == 14)
        line = ((0, A, 2), (3, A, 1), (6, C, 1), (7, D, 2), (10, A, 2), (13, G, 1), (14, A, 2)) if bar % 4 != 3 else ((0, A, 2), (3, A, 1), (6, C, 1), (7, D, 2), (10, E1, 2), (12, G, 2), (14, G, 2))
    if not only_drums:
        for n, note, k in line: low(s(n, 0.022 if KIND == 'nama' else 0), note, k)

# --- 並べる ---
BAR = 16 * STEP; first = M['open'] - 5 * BAR  # 2.1秒 =「アマチュアだ！」
for i in range(10): hat(first - (10 - i) * 2 * STEP, 0.25 + 0.05 * i)          # 問いの間は、刻む音だけ
kick(first); low(first, A, 8)
if STEADY:
    for b in range(round((M['end'] - first) / BAR)): groove(first + b * BAR, b, b < 2)
else:
    groove(first, 0, True) if KIND != 'omoi' else [hat(first + n * STEP, 0.6) for n in range(0, 16, 2)]
    groove(first + BAR, 1, True)
    for n in range(3): snare(first + 2 * BAR + n * STEP, 0.3 + n * 0.2)              # 打つ直前は、いちど止める
    c = M['crack']; put(drums, c, CRACK, 0.95); put(wet, c, CRACK, 0.5); kick(c); low(c, A, 9, 1.1)
    for n in range(1, 10): hat(c + n * 2 * STEP, 0.55)
    kick(c + 1.0, 0.7); low(c + 1.0, A, 3); kick(c + 1.6, 0.8); low(c + 1.6, G, 3)
    wide = (M['open'] - M['worlds']) / 3
    for i, note in enumerate((A, C, D)):                                              # 3つの球界は、絵に合わせて1発ずつ
        a = M['worlds'] + 0.04 + i * wide; kick(a); snare(a, 0.8); low(a, note, 5)
        for n in (2, 4): hat(a + n * STEP, 0.6)
    for n in range(3): snare(M['open'] - (3 - n) * STEP, 0.35 + n * 0.2)
    bars = round((M['end'] - M['open']) / BAR)
    for b in range(bars): groove(M['open'] + b * BAR, b)
if not STEADY: put(drums, M['homer'], CRACK, 0.85); put(wet, M['homer'], CRACK, 0.5)
for b in range(2): groove(M['end'] + b * BAR, b)
last = M['end'] + 2 * BAR; kick(last); snare(last); low(last, A, 12, 1.1)         # 最後の1発で止める

# 太鼓の部屋の響き → まとめて少し押さえる
ir = np.stack([noise(0.5), noise(0.5)], 1) * np.exp(-T(0.5) * 13)[:, None]
size = N + len(ir); room = np.fft.irfft(np.fft.rfft(wet, size, axis=0) * np.fft.rfft(ir, size, axis=0), size, axis=0)[:N]
mix = drums + room / max(1e-9, np.abs(room).max()) * 0.28 + (bass * duck)[:, None]
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.8) * 0.95); mix *= (0.64 if STEADY else 0.89) / np.abs(mix).max()  # zutto は全体を下げ、その分ベースを上げてある
fade = int(0.5 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
with wave.open(sys.argv[2], 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix * 32767).astype('<i2').tobytes())
