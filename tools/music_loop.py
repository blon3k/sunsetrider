"""A seamless loop of whole bars, cut out of a recorded take (tools/music.mjs: ElevenLabs' music).

    uv run --with numpy python tools/music_loop.py <take> <file> <bpm> <bars> <level dB rms>

How: the take's tempo is found near the bpm asked for (its onsets' autocorrelation, read at every beat of eight); then, of every start
clear of the first and last 6 s and every length within 1.5% of `bars` bars, the pair whose bar either side of the seam sounds most like
the bar either side of the start (log band energies, frame by frame) wins, the start nudged onto the nearest strong low onset (a kick, as
like as not the one) and the seam set to the sample by the waveforms' cross-correlation. The loop's last beat is crossfaded (equal power)
into the beat that led into its start in the take, so its end runs on into its own start. It's levelled to `level` dB rms and written as
public/audio/<file>.m4a with 0.2 s of its end before it and 0.2 s of its start after it, as tools/music.py writes its own (src/sr/sound.js:
TRACKS plays from 0.2 to 0.2 + bars * 240 / bpm, so wherever an AAC decoder's padding puts it, what plays joins itself).
Prints the bpm to put in TRACKS (the loop's length, exact to the sample at that bpm)."""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

SR, HOP, WIN = 44100, 512, 2048


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').reshape(-1, 2).T.astype(np.float64)


def frames(m):
    n = 1 + (len(m) - WIN) // HOP
    idx = np.arange(WIN)[None, :] + HOP * np.arange(n)[:, None]
    return np.abs(np.fft.rfft(m[idx] * np.hanning(WIN), axis=1))


def bands(S, k=40):
    f = np.fft.rfftfreq(WIN, 1 / SR)
    edges = np.geomspace(40, 16000, k + 1)
    E = np.stack([S[:, (f >= a) & (f < b)].sum(1) for a, b in zip(edges[:-1], edges[1:])], 1)
    return np.log(E + 1e-6)


def tempo(onset, bpm):
    """the tempo played: the lag whose 1st..8th beats all line up with onsets, within 20% of what was asked"""
    o = onset - onset.mean()
    ac = np.fft.irfft(np.abs(np.fft.rfft(o, 2 * len(o))) ** 2)[:len(o)]
    ac /= ac[0]
    grid = np.arange(bpm * 0.8, bpm * 1.2, 0.02)
    score = [sum(np.interp(k * 60 / b * SR / HOP, np.arange(len(ac)), ac) for k in range(1, 9)) for b in grid]
    return grid[int(np.argmax(score))]


def main(take, name, bpm, bars, level):
    x = decode(take)
    m = x.mean(0)
    S = frames(m)
    B = bands(S)
    logS = np.log(S + 1e-4)
    onset = np.maximum(0, np.diff(logS, axis=0, prepend=logS[:1])).sum(1)
    f = np.fft.rfftfreq(WIN, 1 / SR)
    low = np.maximum(0, np.diff(logS[:, f < 150], axis=0, prepend=logS[:1, f < 150])).sum(1)
    played = tempo(onset, bpm)
    bar = 4 * 60 / played * SR / HOP # frames
    nominal = bars * bar
    Bn = B - B.mean(1, keepdims=True)
    Bn /= np.linalg.norm(Bn, axis=1, keepdims=True) + 1e-9
    edge, W = int(6 * SR / HOP), int(round(bar))
    best = (-9, 0, 0, 0, 0)
    for L in range(int(nominal * 0.985), int(nominal * 1.015) + 1):
        lo, hi = max(edge, W + int(bar / 4) + 1), len(Bn) - L - max(edge, W)
        if hi <= lo:
            continue
        sim = (Bn[:-L] * Bn[L:]).sum(1) # how like frame t is to frame t + L
        local = np.convolve(sim, np.ones(2 * W) / (2 * W), 'same') # a bar either side of the seam
        whole = sim[lo:hi + L - 1].mean() if hi + L - 1 < len(sim) else sim[lo:].mean()
        a = lo + int(np.argmax(local[lo:hi]))
        sc = local[a] + 0.5 * whole
        if sc > best[0]:
            best = (sc, a, L, local[a], whole)
    sc, a, L, seam_sim, whole_sim = best
    if not L:
        raise SystemExit(f'{name}: the take is too short for {bars} bars at {played:.1f}')
    # the start onto the strongest low onset within a beat whose seam's as good (within 3%)
    sim = (Bn[:-L] * Bn[L:]).sum(1)
    local = np.convolve(sim, np.ones(2 * W) / (2 * W), 'same')
    beat = int(round(bar / 4))
    near = [t for t in range(a - beat, a + beat + 1) if edge <= t < len(local) - W and local[t] >= local[a] - 0.03]
    a = max(near, key=lambda t: low[t])
    # to the sample: where the seam's waveform best matches the start's
    A, Bs = a * HOP, (a + L) * HOP
    w = 4096
    ref = m[A - w:A + w]
    shifts = np.arange(-HOP, HOP + 1)
    corr = [np.dot(ref, m[Bs + s - w:Bs + s + w]) for s in shifts]
    Bs += int(shifts[int(np.argmax(corr))])
    n = Bs - A
    bpm_r = round(bars * 240 * SR / n, 4)
    n = round(bars * 240 / bpm_r * SR) # (as sound.js works it out from the bpm printed)
    fade = round(60 / bpm_r * SR) # a beat
    assert A >= fade and A + n <= x.shape[1], (A, n, fade)
    y = x[:, A:A + n].copy()
    t = np.arange(fade) / fade
    y[:, n - fade:] = y[:, n - fade:] * np.cos(t * np.pi / 2) + x[:, A - fade:A] * np.sin(t * np.pi / 2)
    y -= y.mean(1, keepdims=True)
    y *= 10 ** (level / 20) / np.sqrt((y ** 2).mean())
    peak = np.abs(y).max()
    if peak > 0.95:
        y = np.tanh(y / 0.95) * 0.95
    rms = 20 * np.log10(np.sqrt((y ** 2).mean()))
    seam = np.abs(y[:, 0] - y[:, -1]).max()
    bar_n = round(4 * 60 / bpm_r * SR)
    each = [20 * np.log10(np.sqrt((y[:, i:i + bar_n] ** 2).mean()) + 1e-9) for i in range(0, n - bar_n + 1, bar_n)]
    assert np.isfinite(y).all() and seam < 0.15, seam
    pad = round(0.2 * SR)
    out = np.concatenate([y[:, -pad:], y, y[:, :pad]], 1)
    with tempfile.TemporaryDirectory() as d:
        with wave.open(f'{d}/a.wav', 'wb') as fw:
            fw.setnchannels(2), fw.setsampwidth(2), fw.setframerate(SR)
            fw.writeframes((np.clip(out.T, -1, 1) * 32767).astype('<i2').tobytes())
        os.makedirs('public/audio', exist_ok=True)
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '128000', f'{d}/a.wav', f'public/audio/{name}.m4a'], check=True)
    size = os.path.getsize(f'public/audio/{name}.m4a')
    print(f'{name}: {bars} bars at {bpm_r} (asked {bpm}, heard {played:.2f}) = {n / SR:.3f} s, cut from {A / SR:.2f} s of the take; '
          f'seam likeness {seam_sim:.3f} (whole loop {whole_sim:.3f}), seam step {seam:.3f}; {rms:.1f} dB rms, peak {min(peak, 0.95):.2f}; '
          f'quietest bar {min(each) - rms:+.1f} dB, loudest {max(each) - rms:+.1f} dB; {size // 1024} KB')
    print(f"  TRACKS: track('{name}', {bars}, {bpm_r})")


if __name__ == '__main__':
    take, name, bpm, bars, level = sys.argv[1:6]
    main(take, name, float(bpm), int(bars), float(level))
