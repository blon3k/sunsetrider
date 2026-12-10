"""The game's music, written and played here: a ride across the desert at sunset. Spaghetti-western surf rock in E minor, 140 a minute: a
baritone guitar that twangs through a spring, palm-muted chugs and open strums, a picked bass, a whistle off the canyon walls, two mariachi
trumpets, a mission bell, and a kit with a floor-tom gallop, a tambourine and a whip. 48 bars that join themselves: what rings on past the
end rings on at the start.

And the free spins' (bonus): the same road, faster and hotter, in E Phrygian dominant at 168, the guitar tremolo-picked, cowbell and
the kick on every beat. 32 bars.

    uv run --with numpy python tools/music.py [theme] [bonus]      (from the repo's root; needs afconvert. None: both)

Writes public/audio/<name>.m4a: 0.2 s of the end, the bars, 0.2 s of the start (src/sr/sound.js: TRACKS)."""
import os
import subprocess
import sys
import tempfile
import time
import wave

import numpy as np

SR = 44100
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
T = lambda d: np.arange(int(d * SR)) / SR


def start(bpm, bars, seed=7):
    """a piece: its tempo and length; everything put() from here's in it"""
    global BPM, BARS, BEAT, N, R, dry, wet, spr, HEARD, MEMO
    BPM, BARS, BEAT = bpm, bars, 60 / bpm
    N = round(BARS * 4 * BEAT * SR)
    R = np.random.default_rng(seed)
    dry, wet, spr = np.zeros((2, N)), np.zeros((2, N)), np.zeros((2, N))
    HEARD, MEMO = {}, {}


def put(sig, beat, gain, pan=0.0, room=0.15, spring=0.0, tag='?', late=0.0):
    """at a beat (a hair off it, as hands are), all the way round if it runs over: dry, to the canyon, to the spring"""
    at = round((beat * BEAT + late + R.normal(0, 0.0015)) * SR) % N
    s, n = sig * gain * MIX.get(tag, 1), len(sig)
    HEARD[tag] = HEARD.get(tag, 0) + (s ** 2).sum()
    for buf, k in ((dry, 1.0), (wet, room), (spr, spring)):
        if not k:
            continue
        for ch, g in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))):
            e = min(N, at + n)
            buf[ch, at:e] += s[:e - at] * g * k
            if at + n > N:
                buf[ch, :at + n - N] += s[e - at:] * g * k


# how loud each is in the band, over what it's played at
MIX = {'kick': 0.8, 'bass': 0.8, 'tom': 0.63, 'twang': 1.4, 'whistle': 1.8, 'echo': 1.8, 'trumpet': 1.8, 'snare': 2.0, 'strum': 1.5, 'chug': 1.5,
       'hat': 3.5, 'tamb': 2.5, 'ride': 2.2, 'crash': 2.5, 'whip': 3.0, 'bell': 1.4, 'cowbell': 2.0}


def kept(make, *args, n=3):
    """one of n takes of it (made once each): the same note's never quite the same twice"""
    k = (make.__name__, args)
    takes = MEMO.setdefault(k, [])
    if len(takes) < n:
        takes.append(make(*args))
    return takes[R.integers(len(takes))]


# ---- filters, by the spectrum
def lp(x, fc):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / fc) ** 2), len(x))


def hp(x, fc):
    return x - lp(x, fc)


def shape(x, peaks, floor=0.3):
    """what it's made of: [Hz, width (octaves), how much]"""
    f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1)
    g = floor + sum(a * np.exp(-(np.log2(f / c) / w) ** 2) for c, w, a in peaks)
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def norm(y):
    return y / (np.abs(y).max() + 1e-9)


def ends(y, a=0.002, r=0.03):
    """no click either end"""
    n = len(y)
    i = np.arange(n)
    return y * np.minimum(1, i / (a * SR + 1)) * np.minimum(1, (n - i) / (r * SR + 1))


# ---- strings
def string(m, d, bright=0.7, damp=0.997, pick=0.14):
    """a plucked string (a delay line that loses its highs each time round), picked `pick` of the way along"""
    n, p = int(d * SR), SR / hz(m)
    k = max(2, int(p))
    b = lp(R.uniform(-1, 1, k), 500 + 7000 * bright)
    b -= np.roll(b, max(1, int(pick * k))) # (where it's picked, its node)
    b -= b.mean()
    s = 0.5 - 0.38 * bright
    out = np.empty(n + 2 * k)
    for at in range(0, n + 2 * k, k):
        e = min(k, n + 2 * k - at)
        out[at:at + e] = b[:e]
        b = damp * ((1 - s) * b + s * np.roll(b, 1))
    i = np.arange(n) * (k / p) # (its period isn't whole samples: read at its true speed)
    i0 = i.astype(int)
    return norm(out[i0] * (1 - i % 1) + out[i0 + 1] * (i % 1))


def warp(y, depth, rate=5.4, late=0.25):
    """the vibrato arm, rocked once the note's sounding"""
    t = np.arange(len(y)) / SR
    v = 1 + depth * np.sin(2 * np.pi * rate * t) * np.clip((t - late) / 0.25, 0, 1)
    at = np.cumsum(v) - v[0]
    return np.interp(np.minimum(at, len(y) - 1), np.arange(len(y)), y)


def amp(y, drive=2.0, top=3600):
    """a small valve amp: it squashes, it's hollow in the low mids and forward in the high, and its speaker's dark"""
    y = np.tanh(drive * y) / np.tanh(drive)
    return norm(lp(hp(shape(y, ((750, 0.7, 0.8), (1900, 0.6, 0.55), (180, 0.5, -0.15)), 0.45), 90), top))


def twang(m, d, drive=2.0, wob=0.0):
    """the baritone guitar: bright off the bridge pickup, through the amp, rocked on the arm if it's long; muted at its end"""
    y = string(m, d + 0.05, 0.9, 0.9985 if m < 52 else 0.998, 0.1)
    y = amp(y, drive)
    if wob:
        y = warp(y, wob)
    return ends(y * np.exp(-np.arange(len(y)) / SR * 1.1), 0.001, 0.04)


def chug(root, d, drive=4.0):
    """a power chord, palm-muted: root, fifth, octave, choked by the hand, and driven hard"""
    t = T(d)
    y = sum(string(m, d, 0.45, 0.99, 0.2)[:len(t)] * g for m, g in ((root, 1), (root + 7, 0.8), (root + 12, 0.55)))
    y *= np.exp(-t * 16) * (1 + 0.3 * np.exp(-t * 80))
    return ends(amp(y, drive, 2600), 0.001, 0.02)


def strum(ms, d=1.6, down=True, drive=1.4):
    """an open chord, the strings swept 12 ms apart, left to ring"""
    y = np.zeros(int((d + 0.1) * SR))
    for i, m in enumerate(ms if down else ms[::-1]):
        s = string(m, d, 0.75, 0.9988, 0.13) * (0.9 if i else 1)
        at = int(i * 0.012 * SR)
        y[at:at + len(s)] += s[:len(y) - at]
    return ends(amp(y * np.exp(-np.arange(len(y)) / SR * 1.4), drive, 4200), 0.001, 0.08)


def bass(m, d):
    """picked electric bass: the string, a round fundamental under it and the pick's click"""
    t = T(d + 0.05)
    y = lp(string(m, d + 0.05, 0.4, 0.996, 0.18), 1500) + 0.6 * np.sin(2 * np.pi * hz(m) * t) * np.exp(-t * 2.5)
    y += 0.25 * hp(R.normal(0, 1, len(t)), 2500) * np.exp(-t * 600)
    return ends(np.tanh(1.6 * norm(y)), 0.001, 0.035)


# ---- winds and a bell
def whistle(m, d):
    """a man whistling across a canyon: a pure tone that scoops up into its note, a breath on it, the wobble coming late"""
    t, f = T(d + 0.06), hz(m)
    v = 1 + 0.011 * np.sin(2 * np.pi * 5.6 * t + R.random() * 6) * np.clip((t - 0.22) / 0.25, 0, 1)
    p = 2 * np.pi * np.cumsum(f * v * (1 - 0.045 * np.exp(-t / 0.035))) / SR
    y = np.sin(p) + 0.06 * np.sin(2 * p) + 0.02 * np.sin(3 * p)
    y += 0.06 * lp(hp(R.normal(0, 1, len(t)), f * 0.8), f * 1.6) * (1 + 2 * np.exp(-t / 0.03))
    e = np.minimum(1, t / 0.035) * np.clip((d + 0.05 - t) / 0.06, 0, 1) * (0.88 + 0.12 * np.exp(-t * 5))
    return norm(y) * e


def trumpet(m, d, bite=1.0):
    """a mariachi trumpet, two of them a hair apart: it's bright, it bites at the front, and it shakes wide"""
    t, f = T(d + 0.08), hz(m)
    e = np.minimum(1, t / 0.028) * (0.8 + 0.4 * bite * np.exp(-t * 14)) * np.clip((d + 0.06 - t) / 0.06, 0, 1)
    b = 0.55 + 0.45 * np.minimum(1, t / 0.05) # (the brass opens as it's blown)
    y = np.zeros(len(t))
    for c in (-7, 6):
        v = (1 + 0.013 * np.sin(2 * np.pi * (6.3 + c * 0.03) * t + R.random() * 6) * np.clip((t - 0.13) / 0.12, 0, 1)) * (1 - 0.025 * np.exp(-t / 0.025))
        p = 2 * np.pi * np.cumsum(f * 2 ** (c / 1200) * v) / SR
        for h in range(1, 22):
            if f * h < 9500:
                y += np.sin(h * p) * b ** (0.45 * h) / h ** 0.55
    y = shape(y, ((1350, 0.55, 0.9), (2800, 0.5, 0.5), (300, 0.6, -0.2)), 0.35)
    return norm(np.tanh(1.3 * norm(lp(y, 6500)))) * e


def bell(m=52, d=5.0):
    """the mission's bell: a hum an octave down, its minor third, its fifth, rung once"""
    t, f = T(d), hz(m)
    y = sum(a * np.sin(2 * np.pi * f * r * (1 + s) * t + R.random() * 6) * np.exp(-t / k)
            for r, a, k in ((0.5, 1, 3.2), (1, 0.7, 2.2), (1.19, 0.55, 1.7), (1.5, 0.35, 1.3), (2.0, 0.45, 1.0), (2.51, 0.22, 0.7), (2.99, 0.18, 0.5), (4.07, 0.1, 0.3), (5.3, 0.06, 0.2))
            for s in (0, 0.0016))
    y += 0.4 * lp(R.normal(0, 1, len(t)), 3000) * np.exp(-t * 90)
    return ends(norm(y) * np.minimum(1, t / 0.002), 0.001, 0.3)


# ---- the kit
def kick():
    t = T(0.4)
    f = 47 + 95 * np.exp(-t / 0.022)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8) + 0.45 * lp(R.normal(0, 1, len(t)), 3500) * np.exp(-t * 250)
    return ends(np.tanh(1.8 * y), 0.0005, 0.03)


def snare():
    """with the rim: its ring goes into the spring"""
    t = T(0.32)
    y = 0.9 * np.sin(2 * np.pi * 186 * t) * np.exp(-t * 24) + 0.35 * np.sin(2 * np.pi * 925 * t) * np.exp(-t * 32)
    y += 1.1 * lp(hp(R.normal(0, 1, len(t)), 1400), 9000) * np.exp(-t * 17)
    return ends(norm(y), 0.0005, 0.04)


def tom(f=82.4, hard=1.0):
    """the floor tom: a skin that drops into its note"""
    t = T(0.6)
    p = 2 * np.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t / 0.035))) / SR
    y = np.sin(p) * np.exp(-t * 6) + 0.3 * np.sin(1.5 * p) * np.exp(-t * 11) + 0.35 * hard * lp(R.normal(0, 1, len(t)), 1800) * np.exp(-t * 45)
    return ends(norm(np.tanh(1.4 * y)), 0.0005, 0.05)


def metal(t):
    """six squares out of tune with each other: cymbal stuff"""
    return sum(np.sign(np.sin(2 * np.pi * f * t + R.random() * 6)) for f in (317, 465, 563, 801, 841, 1253))


def hat(open_=False):
    t = T(0.45 if open_ else 0.09)
    y = hp(metal(t) + 1.5 * R.normal(0, 1, len(t)), 7000) * np.exp(-t * (9 if open_ else 55))
    return ends(norm(lp(y, 14000)), 0.0005, 0.01)


def ride():
    t = T(1.4)
    y = hp(metal(t) * 0.6 + R.normal(0, 1, len(t)), 4800) * np.exp(-t * 3.8) + 0.5 * np.sin(2 * np.pi * 2490 * t) * np.exp(-t * 6)
    return ends(norm(lp(y, 11000)) * (0.7 + 0.3 * np.exp(-t * 30)), 0.0005, 0.1)


def crash():
    t = T(2.4)
    y = hp(R.normal(0, 1, len(t)) + 0.5 * metal(t), 3200) * np.exp(-t * 2.0) * (0.75 + 0.6 * np.exp(-t * 18))
    return ends(norm(lp(y, 12000)), 0.0005, 0.2)


def tamb():
    """a tambourine: its jingles, not quite together"""
    t = T(0.2)
    y = np.zeros(len(t))
    for l in (0, 0.005, 0.011, 0.019):
        u = np.maximum(0, t - l)
        y += (t > l) * (hp(R.normal(0, 1, len(t)), 6500) + sum(np.sin(2 * np.pi * R.uniform(5200, 9800) * u) for _ in range(3)) * 0.4) * np.exp(-u * 38)
    return ends(norm(lp(y, 13000)), 0.0005, 0.02)


def whip():
    """it swings through the air, and cracks: the crack's 0.12 s in"""
    t = T(0.3)
    c = 0.12
    swish = hp(lp(R.normal(0, 1, len(t)), 4500), 900) * (np.clip(t / c, 0, 1) ** 3) * (t < c)
    u = np.maximum(0, t - c)
    crack = (t >= c) * (hp(R.normal(0, 1, len(t)), 1800) * np.exp(-u * 260) + 0.8 * np.sin(2 * np.pi * np.cumsum(1200 + 3000 * np.exp(-u / 0.004)) / SR) * np.exp(-u * 140))
    return ends(norm(0.35 * swish + crack), 0.002, 0.03)


def cowbell():
    t = T(0.35)
    y = sum(np.sign(np.sin(2 * np.pi * f * t)) * a for f, a in ((587, 1), (871, 0.7)))
    y = shape(lp(y, 4000), ((800, 0.6, 1.2),), 0.15) * (0.25 * np.exp(-t * 9) + 0.75 * np.exp(-t * 40))
    return ends(norm(y), 0.0005, 0.03)


# ---- writing it down
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def midi(s):
    return 12 * (int(s[-1]) + 1) + NOTE[s[0]] + s[1:-1].count('#') - s[1:-1].count('b')


def line(bars, at, play):
    """bars of eight eighths: a note, . a rest, - the last one held. play(midi, beat, beats long)"""
    for b, text in enumerate(bars):
        slots = text.split()
        assert len(slots) == 8, text
        for i, s in enumerate(slots):
            if s in '.-':
                continue
            n = 1
            while i + n < 8 and slots[i + n] == '-':
                n += 1
            play(midi(s), at * 4 + b * 4 + i / 2, n / 2)


def under(m, pcs):
    """the chord's note under m (a third or more down): the second trumpet's"""
    for k in range(3, 10):
        if (m - k) % 12 in pcs:
            return m - k
    return m - 5


# chords: the bass's root, an open-chord voicing for the strum
CH = {
    'Em': (40, (40, 47, 52, 55, 59, 64)), 'E': (40, (40, 47, 52, 56, 59, 64)), 'C': (36, (48, 52, 55, 60, 64)), 'D': (38, (50, 57, 62, 66)),
    'B7': (35, (47, 51, 57, 59, 66)), 'Am': (45, (45, 52, 57, 60, 64)), 'G': (43, (43, 47, 50, 55, 59, 67)), 'F': (41, (41, 48, 53, 57, 60, 65)),
    'Dm': (38, (50, 57, 62, 65)),
}
PCS = {k: {m % 12 for m in v[1]} for k, v in CH.items()}
halves = lambda c: c if isinstance(c, tuple) else (c, c)


def gallop(o, beats, g, f=82.4, pan=-0.2):
    """the floor tom's gallop: DUM da-da on each beat"""
    for at in beats:
        for q, k in ((0, 1), (0.5, 0.55), (0.75, 0.7)):
            put(kept(tom, f, k), o + at + q, g * k, pan, 0.2, tag='tom')


def trem(m, b, beats, g, pan=-0.3, drive=2.2, spring=0.3):
    """a held note, tremolo-picked: sixteenths, the down strokes harder"""
    for i in range(max(1, round(beats * 4))):
        put(kept(twang, m, round(BEAT * 0.3, 3), drive), b + i / 4, g * (1 if i % 2 == 0 else 0.78) * (1.08 if i == 0 else 1), pan, 0.15, spring, tag='twang')


def tw(m, b, beats, g, pan=-0.3, spring=0.35, drive=2.0):
    d = beats * BEAT * 1.05
    put(kept(twang, m, round(d, 2), drive, 0.0055 if d > 0.6 else 0.0), b, g, pan, 0.15, spring, tag='twang')


def bassline(root, o, at, beats, g, walk=(0, 0, 12, 0, 0, 0, 7, 12)):
    for i in range(int(beats * 2)):
        put(kept(bass, root + walk[(int(at * 2) + i) % 8], round(BEAT * 0.48, 3)), o + at + i / 2, g * (1 if i % 2 == 0 else 0.82), 0.02, 0.04, tag='bass')


# ---- the base game's
A = ['Em', 'Em', 'C', 'D', 'Em', 'Em', ('C', 'B7'), 'Em']
AND = ['Em', 'D', 'C', 'B7', 'Em', 'D', 'C', 'B7'] # (down the steps: the Andalusian)
BREAK = ['Em', 'Em', 'Em', 'Em', 'C', 'C', 'B7', 'B7']
FORM = A + A + AND + BREAK + A + AND
RIFF = ['E3 - - B2 E3 G3 F#3 E3', 'D3 - E3 - B2 - - .', 'C3 - - G2 C3 E3 D3 C3', 'D3 - - A2 D3 F#3 E3 D3',
        'E3 - - B2 E3 G3 A3 B3', 'D4 - B3 - G3 - E3 .', 'C4 - B3 A3 B3 - D#3 F#3', 'E3 - - - . . B2 D3']
TUNE = ['E5 - - - B4 - E5 F#5', 'G5 - - - F#5 - E5 .', 'E5 - - - G5 - C6 B5', 'A5 - - - - - . .',
        'B5 - - - A5 - G5 A5', 'B5 - E6 - D6 - B5 .', 'C6 - B5 A5 B5 - - F#5', 'E5 - - - - - . .']
HORNS = ['B4 - E5 - G5 - F#5 E5', 'F#5 - - - A5 - F#5 D5', 'E5 - - - G5 - E5 C5', 'D#5 - - - F#5 - A5 F#5',
         'G5 - B5 - E6 - D6 B5', 'A5 - - F#5 D5 - F#5 A5', 'G5 - E5 - C5 - E5 G5', 'F#5 - - - D#5 - B4 .']
TREM = ['E4 - - - - - - -', 'G4 - - - F#4 - - -', 'E4 - - - - - - -', 'B3 - - - D4 - - -',
        'E4 - - - - - - -', 'G4 - - - - - E4 -', 'F#4 - - - - - - -', 'D#4 - - - . . . .']


def theme():
    """the base game's: 48 bars at 140. The riff on the twang over the gallop | the whistle, the band in | the trumpets, down the
    Andalusian steps | the break: tremolo, the bell, a roll, a stop and the whip | all of it, the tune on the twang | the trumpets again"""
    start(140, 48, 11)
    chord = lambda b, at: halves(FORM[b])[int(at >= 2)]
    for b, c in enumerate(FORM):
        part, k, o = b // 8, b % 8, b * 4
        stop = b == 31
        # the bass: eighths on the root, an octave and a fifth thrown in; in the break, held
        for h, cc in enumerate(halves(c)):
            root = CH[cc][0]
            if part == 3:
                if h == 0 and not stop:
                    put(kept(bass, root, round(BEAT * 3.6, 3)), o, 0.42, 0.02, 0.05, tag='bass')
                if stop and h == 0:
                    put(kept(bass, root, round(BEAT * 0.9, 3)), o, 0.45, 0.02, 0.05, tag='bass')
            else:
                bassline(root, o, 2 * h, 2, 0.34 if part else 0.3, (0, 0, 0, 0, 0, 0, 7, 12) if part == 0 else (0, 0, 12, 0, 0, 0, 7, 12))
        # the guitars
        if part in (1, 4): # chugs on the eighths, the one and the and-of-two pushed
            for i in range(8):
                cc = chord(b, i / 2)
                put(kept(chug, CH[cc][0] + 12, round(BEAT * 0.45, 3)), o + i / 2, 0.15 * (1.25 if i in (0, 3) else 0.85), 0.45, 0.08, tag='chug')
                put(kept(chug, CH[cc][0] + 12, round(BEAT * 0.45, 3)), o + i / 2, 0.1 * (1.25 if i in (0, 3) else 0.85), -0.45, 0.08, late=0.011, tag='chug')
        if part == 0:
            for h, cc in enumerate(dict.fromkeys(halves(c))):
                put(kept(strum, CH[cc][1], 2.2), o + 2 * h, 0.1, 0.35, 0.2, 0.35, tag='strum')
        if part in (2, 5): # the western's strum: hit, and pushed into the third beat
            for at, g, dn in ((0, 0.16, True), (1.5, 0.09, False), (2.5, 0.13, True)):
                put(kept(strum, CH[chord(b, at)][1], round(BEAT * 1.5, 2), dn), o + at, g, 0.4, 0.2, 0.25, tag='strum')
        if part == 3 and not stop:
            put(kept(strum, CH[halves(c)[0]][1], 2.6), o, 0.11, 0.4, 0.3, 0.4, tag='strum')
        if part == 4 and k in (3, 7):
            put(kept(strum, CH[halves(c)[1]][1], 2.0), o + 2, 0.12, 0.4, 0.2, 0.3, tag='strum')

        # the kit
        if part == 0:
            put(kept(kick), o, 0.55, tag='kick')
            put(kept(kick), o + 2, 0.45, tag='kick')
            gallop(o, (0, 1, 2, 3), 0.3)
            put(kept(snare), o + 3, 0.22, 0.05, 0.15, 0.15, tag='snare')
            for i in range(8):
                put(kept(hat), o + i / 2, 0.05 if i % 2 else 0.035, 0.45, 0.05, tag='hat')
        elif part in (1, 4):
            for at, g in ((0, 0.62), (1.5, 0.4), (2, 0.55)) + (((3.5, 0.35),) if k % 2 else ()):
                put(kept(kick), o + at, g, tag='kick')
            for at in (1, 3):
                put(kept(snare), o + at, 0.36, 0.05, 0.15, 0.15, tag='snare')
                put(kept(tamb), o + at, 0.11, -0.5, 0.15, tag='tamb')
            for i in range(8):
                put(kept(hat), o + i / 2, 0.07 if i % 2 else 0.05, 0.45, 0.05, tag='hat')
            gallop(o, (0, 2), 0.2 if part == 1 else 0.24)
        elif part in (2, 5):
            for at, g in ((0, 0.6), (2, 0.5), (2.5, 0.35)):
                put(kept(kick), o + at, g, tag='kick')
            for at in (1, 3):
                put(kept(snare), o + at, 0.34, 0.05, 0.15, 0.15, tag='snare')
                put(kept(tamb), o + at, 0.1, -0.5, 0.15, tag='tamb')
            for at in range(4):
                put(kept(ride), o + at, 0.07, 0.35, 0.1, tag='ride')
            gallop(o, (0, 1, 2, 3), 0.26, pan=-0.25)
        else: # the break
            if not stop:
                put(kept(kick), o, 0.6, tag='kick')
                gallop(o, (0, 1, 2, 3), 0.34 + 0.02 * k, pan=-0.25)
                if k >= 4: # a roll that builds to the stop
                    for i in range(16):
                        put(kept(snare), o + i / 4, 0.035 + 0.006 * (i + 16 * (k - 4)), 0.05, 0.1, 0.1, tag='snare')
            else: # the stop: everything on one, then nothing but the whip
                put(kept(kick), o, 0.7, tag='kick')
                put(kept(snare), o, 0.45, 0.05, 0.2, 0.25, tag='snare')
                put(kept(crash), o, 0.22, 0.2, 0.3, tag='crash')
                put(kept(chug, 47, round(BEAT * 0.9, 3)), o, 0.22, 0.4, 0.2, tag='chug')
                for at, pan in ((2, -0.4), (3, 0.4), (3.5, 0)):
                    put(kept(whip), o + at, 0.3, pan, 0.4, late=-0.12, tag='whip')
                put(kept(tom, 110.0), o + 3.75, 0.25, 0.2, 0.2, tag='tom')
        if k == 0 and b != 24:
            put(kept(crash), o, 0.24 if part in (1, 4) else 0.14, 0.25, 0.3, tag='crash')
        if b in (0, 24, 28, 32):
            put(kept(bell), o, 0.2 if b != 0 else 0.13, -0.15, 0.5, tag='bell')
        if b in (7, 23, 39):
            put(kept(whip), o + 3.5, 0.24, 0.35, 0.4, late=-0.12, tag='whip')

    # the tunes
    line(RIFF, 0, lambda m, b, n: tw(m, b, n, 0.3))
    line(TUNE, 8, lambda m, b, n: (put(kept(whistle, m + 12, round(n * BEAT, 2)), b, 0.15, 0.08, 0.35, tag='whistle'),
                                    put(kept(whistle, m + 12, round(n * BEAT, 2)), b + 0.75, 0.05, -0.4, 0.6, tag='echo')))
    def horns(m, b, n, g=0.13):
        c = FORM[int(b // 4)]
        c = halves(c)[int(b % 4 >= 2)]
        d = round(n * BEAT * 0.94, 2)
        put(kept(trumpet, m, d), b, g, 0.15, 0.3, tag='trumpet')
        put(kept(trumpet, under(m, PCS[c]), d), b, g * 0.72, -0.2, 0.3, tag='trumpet')
    line(HORNS, 16, horns)
    for i, text in enumerate(TREM):
        line([text], 24 + i, lambda m, b, n: trem(m, b, n, 0.2))
    line(TUNE, 32, lambda m, b, n: (tw(m, b, n, 0.27, -0.25),
                                     put(kept(whistle, m + 12, round(n * BEAT, 2)), b, 0.11, 0.1, 0.35, tag='whistle'),
                                     put(kept(whistle, m + 12, round(n * BEAT, 2)), b + 0.75, 0.035, -0.4, 0.6, tag='echo'),
                                     n >= 2 and horns(m, b, n, 0.08)))
    line(HORNS, 40, lambda m, b, n: (horns(m, b, n, 0.13), tw(m - 12, b, n, 0.2, -0.35)))


# ---- the free spins': E Phrygian dominant (E F G# A B C D), hotter
B_VAMP = ['E', 'F', 'E', 'F', 'E', 'Dm', 'F', 'E']
B_DOWN = ['Am', 'G', 'F', 'E', 'Am', 'G', 'F', 'E']
B_FORM = B_VAMP + B_VAMP + B_DOWN + B_VAMP
LEAD = ['E4 - F4 G#4 B4 - G#4 -', 'A4 - - - C5 - A4 F4', 'G#4 - B4 - E5 - D5 -', 'C5 - - - A4 - - -',
        'B4 - C5 B4 G#4 - B4 -', 'A4 - F4 - D4 - F4 A4', 'C5 - B4 - A4 - G#4 F4', 'E4 - - - B3 C4 D4 -']
CALL = ['B4 - - G#4 B4 - E5 -', 'C5 - - A4 C5 - F5 -', 'E5 - D5 - C5 - B4 -', 'A4 - - - - - . .',
        'G#4 - B4 - D5 - E5 -', 'F5 - E5 - D5 - A4 -', 'C5 - - - A4 - C5 -', 'B4 - - - G#4 - . .']
ANSWER = ['. . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . F4 E4 D4 C4',
          '. . . . . . . .', '. . . . . . . .', '. . . . . . . .', '. . . . F4 E4 F4 G#4']
LONG = ['E5 - - - C5 - - -', 'D5 - - - B4 - - -', 'C5 - - - A4 - - -', 'B4 - - - G#4 - - -',
        'A5 - - - E5 - - -', 'G5 - - - D5 - - -', 'F5 - - - C5 - - -', 'G#5 - - - - - . .']


def bonus():
    """the free spins': 32 bars at 168. The vamp, the tremolo lead | the trumpets call, the twang answers | down the steps (Am G F E),
    the low string trembling, the bell, a roll | all of it, the lead with the trumpets on it, back round"""
    start(168, 32, 23)
    for b, c in enumerate(B_FORM):
        part, k, o = b // 8, b % 8, b * 4
        root = CH[c][0]
        bassline(root, o, 0, 4, 0.34, (0, 0, 12, 0, 0, 12, 0, 12) if part != 2 else (0, 0, 0, 0, 0, 0, 0, 0))
        # the guitars
        if part in (0, 1, 3):
            for i in range(8):
                put(kept(chug, root + 12, round(BEAT * 0.45, 3), 5.0), o + i / 2, 0.13 * (1.3 if i in (0, 3, 6) else 0.8), 0.45, 0.08, tag='chug')
                put(kept(chug, root + 12, round(BEAT * 0.45, 3), 5.0), o + i / 2, 0.09 * (1.3 if i in (0, 3, 6) else 0.8), -0.45, 0.08, late=0.01, tag='chug')
        else: # the low string, trembling under the steps down
            trem(root if root > 40 else root, o, 4, 0.13, 0.35, 2.6, 0.25)
            put(kept(strum, CH[c][1], 2.0), o, 0.1, -0.35, 0.25, 0.35, tag='strum')
        # the kit: the kick on every beat where it's hot
        hot = part in (0, 3)
        if part == 2:
            put(kept(kick), o, 0.6, tag='kick')
            put(kept(kick), o + 2.5, 0.4, tag='kick')
            gallop(o, (0, 1, 2, 3), 0.3, 98.0)
            put(kept(snare), o + 3, 0.3, 0.05, 0.15, 0.15, tag='snare')
            if k >= 6:
                for i in range(16):
                    put(kept(snare), o + i / 4, 0.04 + 0.007 * (i + 16 * (k - 6)), 0.05, 0.1, 0.1, tag='snare')
        else:
            for at in range(4):
                put(kept(kick), o + at, 0.58 if at % 2 == 0 else 0.48, tag='kick')
            for at in (1, 3):
                put(kept(snare), o + at, 0.38, 0.05, 0.15, 0.15, tag='snare')
                put(kept(tamb), o + at, 0.1, -0.5, 0.15, tag='tamb')
            for i in range(8):
                put(kept(hat, i == 7), o + i / 2, 0.075 if i % 2 else 0.05, 0.45, 0.05, tag='hat')
            for at in (0.5, 1.5, 2.5, 3.5) if hot else (1.5, 3.5):
                put(kept(cowbell), o + at, 0.1 if hot else 0.07, 0.3, 0.12, tag='cowbell')
            if part == 1:
                gallop(o, (0, 2), 0.22, 98.0)
            else:
                for at in (0.5, 0.75, 2.5, 2.75):
                    put(kept(tom, 98.0, 0.7), o + at, 0.16, -0.25, 0.15, tag='tom')
        if k == 0:
            put(kept(crash), o, 0.26 if part != 2 else 0.16, 0.25, 0.3, tag='crash')
        if b in (16, 20):
            put(kept(bell), o, 0.2, -0.15, 0.5, tag='bell')
        if k == 7:
            for at, pan in ((3, -0.35), (3.5, 0.35)) if part != 2 else ((3.5, 0),):
                put(kept(whip), o + at, 0.26, pan, 0.4, late=-0.12, tag='whip')

    def horns(m, b, n, g=0.13, low=True):
        c = B_FORM[int(b // 4) % 32]
        d = round(n * BEAT * 0.93, 2)
        put(kept(trumpet, m, d), b, g, 0.15, 0.3, tag='trumpet')
        if low:
            put(kept(trumpet, under(m, PCS[c]), d), b, g * 0.7, -0.2, 0.3, tag='trumpet')
    for i, text in enumerate(LEAD):
        line([text], i, lambda m, b, n: trem(m, b, n, 0.24, -0.3, 2.6))
    line(CALL, 8, lambda m, b, n: horns(m, b, n))
    line(ANSWER, 8, lambda m, b, n: tw(m, b, n, 0.26, -0.3, 0.35, 2.4))
    line(LONG, 16, lambda m, b, n: horns(m, b, n, 0.11))
    for i, text in enumerate(LEAD):
        line([text], 24 + i, lambda m, b, n: (trem(m, b, n, 0.22, -0.3, 2.8), horns(m + 12 if m < 64 else m, b, n, 0.09, False)))


# ---- the canyon round it all, the spring the guitar's in, and the master
def spring_ir(seed):
    """a spring tank: the drip (a chirp down, back every 33 ms, dying) and a dark wash under it"""
    r = np.random.default_rng(seed)
    n = int(2.4 * SR)
    t = np.arange(n) / SR
    u = T(0.03)
    chirp = np.sin(2 * np.pi * np.cumsum(260 + 3400 * np.exp(-u / 0.009)) / SR) * np.exp(-u * 70)
    ir = np.zeros(n)
    for i in range(70):
        at = int((0.006 + i * 0.0331 * r.normal(1, 0.004)) * SR)
        if at + len(chirp) < n:
            ir[at:at + len(chirp)] += (-1) ** i * np.exp(-i * 0.0331 / 0.5) * chirp * r.uniform(0.7, 1)
    ir += 0.3 * lp(r.normal(0, 1, n), 2600) * np.exp(-t * 2.4) * np.minimum(1, t / 0.03)
    ir = hp(ir, 220)
    return ir / np.sqrt((ir ** 2).sum())


def canyon_ir(seed, slap):
    """rock: one slap back off the far wall, and its second, and a short dark tail"""
    r = np.random.default_rng(seed)
    n = int(1.8 * SR)
    t = np.arange(n) / SR
    ir = 0.3 * lp(r.normal(0, 1, n), 2200) * np.exp(-t * 3.4) * np.clip((t - 0.02) / 0.06, 0, 1)
    for at, a in ((slap, 1.0), (2 * slap + 0.01, 0.45), (3 * slap + 0.03, 0.18)):
        i = int(at * SR)
        ir[i:i + 400] += a * lp(r.normal(0, 1, 400), 3000) * np.exp(-np.arange(400) / 90) * 2.2
    return ir / np.sqrt((ir ** 2).sum())


def conv(x, ir):
    """round the loop: what's left ringing at the end rings at the start"""
    full = np.zeros(N)
    full[:len(ir)] = ir
    return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(full), N)


def finish(level):
    """what's heard, at `level` dB rms"""
    for ch in (0, 1):
        dry[ch] += 0.55 * conv(spr[ch], spring_ir(3 + ch)) + 0.5 * hp(conv(wet[ch] + 0.25 * spr[ch], canyon_ir(7 + ch, (0.178, 0.193)[ch])), 140)
    mix = np.stack([hp(c, 32) + 0.35 * hp(c, 6000) for c in dry]) # (a little air on it)
    mix = np.tanh(mix / np.percentile(np.abs(mix), 99.8) * 0.8)
    return mix * 10 ** (level / 20) / np.sqrt((mix ** 2).mean())


def check(mix, name):
    """what can be checked without ears: no DC, where the energy is, each instrument's share"""
    m = mix.mean(0)
    f = np.fft.rfftfreq(len(m), 1 / SR)
    p = np.abs(np.fft.rfft(m)) ** 2
    bands = [(0, 150), (150, 600), (600, 2500), (2500, 8000), (8000, 22050)]
    share = [p[(f >= a) & (f < b)].sum() / p.sum() for a, b in bands]
    tot = sum(HEARD.values())
    print(f'  {name}: DC {mix.mean():.1e}; energy <150/600/2.5k/8k/top: {" ".join(f"{s:.0%}" for s in share)}')
    print('  each:', ', '.join(f'{k} {10 * np.log10(v / tot):.0f}' for k, v in sorted(HEARD.items(), key=lambda kv: -kv[1])), '(dB of all)')
    assert abs(mix.mean()) < 1e-3 and share[0] < 0.6 and share[3] + share[4] > 0.02, share


def write(mix, name):
    """public/audio/<name>.m4a, with 0.2 s either side so it joins itself wherever a decoder's padding puts it"""
    pad = round(0.2 * SR)
    out = np.concatenate([mix[:, -pad:], mix, mix[:, :pad]], 1)
    rms = 20 * np.log10(np.sqrt((mix ** 2).mean()))
    seam = np.abs(mix[:, 0] - mix[:, -1]).max()
    assert np.isfinite(mix).all() and np.abs(mix).max() < 0.99 and seam < 0.12 and -24 < rms < -10, (rms, seam)
    with tempfile.TemporaryDirectory() as d:
        with wave.open(f'{d}/a.wav', 'wb') as f:
            f.setnchannels(2), f.setsampwidth(2), f.setframerate(SR)
            f.writeframes((out.T * 32767).astype('<i2').tobytes())
        os.makedirs('public/audio', exist_ok=True)
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '128000', f'{d}/a.wav', f'public/audio/{name}.m4a'], check=True)
    parts = [20 * np.log10(np.sqrt((p ** 2).mean())) for p in np.split(mix[:, :N - N % 4], 4, 1)]
    print(f'{name}: {N / SR:.3f} s ({BARS} bars at {BPM}), {rms:.1f} dB rms, peak {np.abs(mix).max():.2f}, each quarter {[round(float(p), 1) for p in parts]}, seam {seam:.3f}')


SONGS = {'theme': (theme, -20.5), 'bonus': (bonus, -19.5)}

if __name__ == '__main__':
    for name in sys.argv[1:] or list(SONGS):
        t0 = time.time()
        make, level = SONGS[name]
        make()
        mix = finish(level)
        write(mix, name)
        check(mix, name)
        print(f'  made in {time.time() - t0:.0f} s')
