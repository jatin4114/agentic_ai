"""Sound for Tanya's intro reel: print-shop foley + an original 60s-lounge score at 120 BPM in F major.

Writes three mixes (48 kHz stereo) to out/:
  mix_bed.wav    music + foley, no voice, with room left where Tanya's voice goes (the version she voices over)
  mix_guide.wav  the same with the guide voice (Kokoro TTS) on top, to show the pacing
Inputs: timeline.json, events.json (from index.html), vo/*.wav + vo/dur.json (guide voice).
Run with the library's Python:  "$LIB/.venv/bin/python" mix.py
"""
import json, os, sys
import numpy as np, soundfile as sf, soxr
LIB = os.environ.get('LIB') or os.path.expanduser('~/lemo-opuscar')
sys.path.insert(0, LIB)
from core.audio import sampler as S
from core.audio.sfx import SR, bp, lp, hp, add, compress, limit, click, whoosh, thump

HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, 'timeline.json')))
EV = json.load(open(os.path.join(HERE, 'events.json')))['ev']
DUR = float(TL['dur']); N = int(DUR * SR)
rng = np.random.default_rng(5)
tt = np.arange(N) / SR
rms = lambda x: float(np.sqrt(np.mean(np.square(x)) + 1e-12))
db = lambda x: 20 * np.log10(x + 1e-12)
def smooth(x, sec): k = max(1, int(sec * SR)); return np.convolve(x, np.ones(k) / k, 'same')
def nz(d): return rng.standard_normal(max(1, int(d * SR)))
def env(n, a, r): e = np.ones(n); a = min(n, int(a * SR)); r = min(n - a, int(r * SR)); e[:a] = np.linspace(0, 1, a) if a else 1; e[n - r:] = np.linspace(1, 0, r) if r else 1; return e
def shelf(x, f, gdb):   # zero-phase low shelf (FFT), per channel
    X = np.fft.rfft(x, axis=0); fq = np.fft.rfftfreq(len(x), 1 / SR)
    g = 1 + (10 ** (gdb / 20) - 1) / (1 + (fq / f) ** 4)
    return np.fft.irfft(X * g[:, None], n=len(x), axis=0)
def ev_t(ty): return [e['t'] for e in EV if e['type'] == ty]

# ---------------- guide voice ----------------
DURS = json.load(open(os.path.join(HERE, 'vo', 'dur.json')))
vo = np.zeros(N); vmask = np.zeros(N)
for L in TL['lines']:
    x, sr = sf.read(os.path.join(HERE, 'vo', L['id'] + '.wav'), dtype='float32')
    if x.ndim > 1: x = x.mean(1)
    if sr != SR: x = soxr.resample(x, sr, SR)
    i = int(L['t'] * SR); n = min(len(x), N - i); vo[i:i + n] += x[:n]; vmask[i:i + n] = 1
vo = hp(vo, 85)
vo = compress(vo / (np.abs(vo).max() + 1e-9) * 0.9, thr=0.2, ratio=3.2, att=0.003, rel=0.12)
# where the voice will be: from the guide windows, widened a little so a slower or faster read still fits
win = smooth(np.minimum(1, smooth(vmask, .5) * 3), .25)
duck = np.clip(win, 0, 1)

# ---------------- foley: the print shop ----------------
fo = np.zeros((N, 2))
def squeegee(v=1.0):
    d = .32; x = nz(d)
    return bp(x, 700, 4200) * env(len(x), .03, .12) * (.6 + .4 * np.sin(np.linspace(0, 9, len(x))) ** 2) * .22 * v
def stamp(v=1.0):
    th = thump(v=1.0, f=95)[:int(.25 * SR)] * .55
    sl = hp(nz(.06), 900) * np.exp(-np.arange(int(.06 * SR)) / SR / .012) * .35
    out = np.zeros(max(len(th), len(sl))); out[:len(th)] += th; out[:len(sl)] += sl
    return out * v
def flick(v=1.0):
    d = .05; return bp(nz(d), 1800, 7000) * np.exp(-np.arange(int(d * SR)) / SR / .01) * .45 * v
def bellsnd(v=1.0):
    d = 1.6; t = np.arange(int(d * SR)) / SR
    y = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / tau) for f, a, tau in [(1318, .5, .7), (1975, .3, .45), (2637, .22, .3), (3520, .12, .2), (1320.5, .3, .9)])
    y *= 1 + .25 * np.sin(2 * np.pi * 7 * t)     # the swing
    return y * .22 * v
for e in EV:
    t, ty, v, pan = e['t'], e['type'], e.get('v', 1.0), e.get('pan', 0.0)
    if ty == 'stamp': add(fo, stamp(.55 * v), t, 1.0, pan)
    elif ty == 'stampbig': add(fo, stamp(1.15), t, 1.0, .1); add(fo, lp(nz(.5), 220) * env(int(.5 * SR), .004, .45) * .3, t, 1.0, 0)
    elif ty == 'print': add(fo, squeegee(v), t - .3, 1.0, -.2); add(fo, stamp(.4 * v), t, 1.0, -.2)
    elif ty in ('pull', 'dive', 'crane'):
        d = round(min(max(e.get('d', .6), .3), 2.5), 2)
        add(fo, lp(whoosh(d, 1.0), 2600) * (.2 if ty == 'dive' else .15), t, 1.0, 0.0)
    elif ty == 'flip': add(fo, flick(v), t + .15, 1.0, pan)
    elif ty == 'plate': add(fo, stamp(.6) * (1 + .12 * e['k']), t, 1.0, -.3 + .2 * e['k'])
    elif ty == 'press': add(fo, hp(click(pitch=.9, v=1.0), 600) * .35, t, 1.0, .2); add(fo, stamp(.35), t + .02, 1.0, .1)
    elif ty == 'bell': add(fo, bellsnd(1.0), t, 1.0, -.35)
    elif ty == 'grow':
        for k in range(3): add(fo, stamp(.3 + .08 * k), t + .15 + k * .22, 1.0, .25)
fo *= (1 - .3 * duck)[:, None]
room = lp(rng.standard_normal(N), 400, 2) * .0025
fo += np.stack([room, np.roll(room, 811)], 1)

# ---------------- score: 60s lounge, 120 bpm, F major ----------------
B = .5                                   # one beat
F_, Dm, Bb, C, Gm, Am = [41, 53, 57, 60, 65], [38, 50, 57, 62, 65], [34, 50, 53, 58, 62], [36, 52, 55, 60, 64], [43, 50, 55, 58, 62], [45, 52, 57, 60, 64]
PROG_A = [F_, Dm, Bb, C]
CLIMB = [Bb, C, Dm, Bb, C, C]
HUSH0, HUSH1 = 44.15, 45.65
STAR = [e['t'] for e in EV if e['type'] == 'stampbig' and e.get('star')][0]
ev = []
def bar_chord(t):
    if t < 32.0: return PROG_A[int((t - .5) // 2) % 4]
    if t < HUSH0: return CLIMB[min(5, int((t - 32.5) // 2))] if t < STAR - .05 else F_
    if t < 50.25: return [Dm, Bb, F_, C][int((t - 45.75) // 2) % 4]
    return PROG_A[int((t - 50.5) // 2) % 4]
def mood(t):
    if t < .5: return 'pick'
    if t < 18.0: return 'A'
    if t < 32.0: return 'B'
    if t < HUSH0: return 'climb'
    if t < HUSH1: return 'hush'
    if t < 50.25: return 'turn'
    if t < 56.5: return 'full'
    return 'end'

# pickup: a vibraphone run into the first stamp
for i, p in enumerate([60, 65, 69, 72, 77]): ev.append((.05 + i * .08, 'vibraphone_hard', p, .4, .45, -.3 + .15 * i, .5))
ev += [(.5, 'jazz_bass', 29 + 12, 1.0, .8, 0, .9), (.5, 'claps', 'group', .4, .8, 0, .55)]
for p in [65, 69, 72]: ev.append((.5, 'trumpet_stac', p, .3, .7, 0, .4))

k = 0; t = .5
while t < DUR - .01:
    m = mood(t); ch = bar_chord(t); beat = k % 4; bar = k // 4
    if m in ('A', 'B', 'climb', 'full'):
        # bass: root on 1, fifth on 3, walking 8th pickup into the next bar in the climb
        if beat == 0: ev.append((t, 'jazz_bass', ch[0], B * .9, .7, 0, .9))
        if beat == 2: ev.append((t, 'jazz_bass', ch[0] + 7, B * .9, .6, 0, .8))
        if beat == 3 and m == 'climb': ev.append((t + B * .5, 'jazz_bass', ch[0] + 11, B * .4, .55, 0, .7))
        if beat in (1, 3): ev.append((t, 'jazz_bass', ch[0] + (12 if beat == 1 else 10), B * .5, .45, 0, .55))
        # percussion
        ev.append((t, 'shaker', None, B * .5, .22 + .1 * (beat % 2), .35, .3))
        ev.append((t + B * .5, 'shaker', None, B * .5, .18, .35, .25))
        if beat in (1, 3): ev.append((t + B * .5, 'conga', None, .3, .38, -.35, .45))
        if beat == 3: ev.append((t, 'conga', 'tumba', .3, .34, -.4, .4))
        if beat in (1, 3) and m in ('climb', 'full'): ev.append((t, 'claps', None, .3, .42, .1, .38))
        # vibes comping on the off-beats of 1 and 3
        if beat in (0, 2): ev.append((t + B * .5, 'vibraphone', ch[2 + (k // 2) % 3], B * 1.1, .3, .25, .42))
        # marimba ostinato (groove B, the climb an octave up, the end)
        if m in ('B', 'climb', 'full'):
            up = 12 if m == 'climb' else 0
            mot = [ch[4] + up, ch[3] + up, ch[2] + 12 + up, ch[3] + up]
            ev.append((t, 'marimba', mot[beat], .3, .28, .2, .36))
            ev.append((t + B * .5, 'marimba', mot[(beat + 2) % 4], .25, .2, .25, .3))
    elif m == 'turn':
        if beat == 0: ev.append((t, 'jazz_bass', ch[0], B * 3.5, .55, 0, .8))
        if beat in (0, 2): ev.append((t + B * .5, 'vibraphone', ch[2 + (k // 2) % 3], B * 1.4, .26, .25, .38))
        if beat == 0 and bar % 2 == 0: ev.append(dict(t=t, inst='vibraphone_bowed', pitch=ch[3], dur=B * 7.5, vel=.3, pan=-.2, gain=.32, attack=.4))
        if beat == 2: ev.append((t, 'conga', 'tumba', .4, .22, -.3, .3))
    t += B; k += 1

# the hush: one held low note under the silence
ev.append(dict(t=HUSH0, inst='contrabass', pitch=31, dur=HUSH1 - HUSH0 + .25, vel=.35, pan=0, gain=.55, attack=.08))
ev.append(dict(t=HUSH0 + .1, inst='vibraphone_bowed', pitch=57, dur=HUSH1 - HUSH0, vel=.25, pan=.2, gain=.25, attack=.3))
# the four promises: muted-trumpet stabs
for e in EV:
    if e['type'] == 'stamp' and 'stab' in e:
        for p in [[65, 69, 72], [67, 70, 74], [69, 72, 77], [72, 77, 81]][e['stab']]: ev.append((e['t'], 'trumpet_stac', p, .28, .62, -.1, .32))
# who-tiles and climb steps: one vibraphone note each, climbing
for e in EV:
    if e['type'] == 'stamp' and 'note' in e: ev.append((e['t'], 'vibraphone_hard', [72, 74, 77][e['note']], .8, .5, .2, .45))
    if e['type'] == 'stamp' and 'step' in e: ev.append((e['t'], 'vibraphone_hard', [65, 69, 72, 77][e['step']], 1.0, .55, -.2, .5))
# topic cards: one note per card, climbing
for e in EV:
    if e['type'] in ('flip', 'note') and 'note' in e and e['t'] < 32:
        ev.append((e['t'] + .15, 'vibraphone_hard', [72, 74, 77, 79, 81][e['note']], .9, .5, .25, .45))
# the star: the band hits together
for p in [53, 57, 60, 65]: ev.append((STAR, 'trumpet_stac', p + 12, .45, .8, 0, .42))
ev += [(STAR, 'claps', 'group', .5, .85, 0, .6), (STAR, 'glockenspiel', 89, 2.0, .55, .3, .45), (STAR, 'jazz_bass', 29, 1.5, .8, 0, .9)]
# the turn: the first colour face rings out alone
ONE = [e['t'] for e in EV if e['type'] == 'flip' and e.get('one')][0]
ev += [(ONE + .15, 'glockenspiel', 84, 1.6, .6, .1, .55), (ONE + .15, 'vibraphone', 65, 2.5, .45, -.1, .45)]
# the wave: one marimba note per flip, climbing F major
scale = [65, 67, 69, 70, 72, 74, 76, 77, 79, 81, 82, 84]
for e in EV:
    if e['type'] == 'flip' and 'wave' in e:
        n = e['wave']; ev.append((e['t'] + .15, 'marimba', scale[min(len(scale) - 1, n // 2)], .3, .4, -.4 + .8 * ((n * 37) % 11) / 10, .42))
# follow: a press stab, the bell doubled, a rising run for "grow"
PRESS = ev_t('press')[0]; GROW = ev_t('grow')[0]; BELL = ev_t('bell')[0]
for p in [65, 69, 72]: ev.append((PRESS, 'trumpet_stac', p, .25, .6, .1, .35))
ev.append((BELL, 'glockenspiel', 88, 1.2, .45, -.3, .35))
for i, p in enumerate([65, 69, 72, 77, 81]): ev.append((GROW + .15 + i * .11, 'marimba', p, .3, .45, .2, .42))
# the end: the key plate lands on the final chord
KEY = [e['t'] for e in EV if e['type'] == 'plate' and e['k'] == 3][0]
for i, p in enumerate([53, 57, 60, 65, 69, 72, 77]): ev.append((KEY + i * .035, 'vibraphone', p, 3.5, .55, -.3 + .1 * i, .65))
ev += [(KEY, 'jazz_bass', 29, 3.0, .8, 0, .95), (KEY, 'marimba', 77, 1.5, .5, .3, .45), (KEY + .08, 'glockenspiel', 89, 2.5, .45, .3, .4),
       (KEY, 'claps', 'group', .5, .8, 0, .55)]
for p in [65, 69, 72]: ev.append((KEY, 'trumpet_mute', p, 1.8, .45, 0, .32))
for i, p in enumerate([72, 77, 81, 84]): ev.append((59.2 + i * .12, 'vibraphone_hard', p, 1.5, .35, .3, .35))

S.seed(21)
music = S.render(ev, dur=DUR + 4, master=False)[:N]
music = S.room(music, size=.35, mix=.16)
music = music - .35 * np.stack([bp(music[:, 0], 300, 4000), bp(music[:, 1], 300, 4000)], 1)   # room where the voice lives
music *= (1 - .42 * duck)[:, None]
hush = np.ones(N); i0, i1 = int(HUSH0 * SR), int((HUSH1 + .1) * SR); hush[i0:i1] = .45; hush = smooth(hush, .1); music *= hush[:, None]
music *= np.clip((DUR - tt) / 1.4, 0, 1)[:, None] ** 1.5

def master(mx):
    mx = np.stack([compress(mx[:, c], thr=.3, ratio=2.5) for c in (0, 1)], 1)
    ceil = rms(mx.mean(1)) * 10 ** (11 / 20)
    mx = np.stack([limit(mx[:, c], ceil=ceil) for c in (0, 1)], 1)
    return mx / (np.abs(mx).max() + 1e-9) * .9

bed = fo + music
bed = shelf(bed, 140, -12)   # keep 20–120 Hz near -3 dB of the rest
spk = vmask > 0
vg = (rms(music[spk].mean(1)) * 10 ** (10 / 20)) / rms(vo[spk])
guide = bed + np.stack([vo * vg, vo * vg], 1)
print(f'voice vs music (RMS while speaking): {db(rms(vo[spk]) * vg) - db(rms(music[spk].mean(1))):.1f} dB;'
      f' voice vs foley: {db(rms(vo[spk]) * vg) - db(rms(fo[spk].mean(1))):.1f} dB')
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
sf.write(os.path.join(HERE, 'out', 'mix_bed.wav'), master(bed).astype(np.float32), SR)
sf.write(os.path.join(HERE, 'out', 'mix_guide.wav'), master(guide).astype(np.float32), SR)
# low-end check: 20–120 Hz against the rest
spec = np.abs(np.fft.rfft(bed.mean(1))) ** 2; fq = np.fft.rfftfreq(N, 1 / SR)
lo, rest = spec[(fq > 20) & (fq < 120)].sum(), spec[(fq >= 120) & (fq < 16000)].sum()
print(f'low end (20–120 Hz vs rest): {10 * np.log10(lo / rest):.1f} dB')
print('wrote out/mix_bed.wav, out/mix_guide.wav')
