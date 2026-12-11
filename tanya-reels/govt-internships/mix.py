"""Sound for Tanya's government-internships reel: print-shop foley + an original 60s-lounge score at 120 BPM in G major.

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
def slap(v=1.0):     # a card slapped on the pile: air, then paper
    a = lp(nz(.12), 1500) * env(int(.12 * SR), .1, .02) * .12
    s = bp(nz(.09), 500, 6000) * np.exp(-np.arange(int(.09 * SR)) / SR / .02) * .5
    out = np.zeros(len(a) + len(s)); out[:len(a)] += a; out[len(a) - int(.01 * SR):len(a) - int(.01 * SR) + len(s)] += s
    return out * v
def marker(d=.28, v=1.0):   # a fat marker dragged across a card
    x = nz(d); t = np.arange(len(x)) / SR
    return bp(x, 1200, 5000) * env(len(x), .02, .06) * (.7 + .3 * np.sign(np.sin(2 * np.pi * 38 * t))) * .3 * v
for e in EV:
    t, ty, v, pan = e['t'], e['type'], e.get('v', 1.0), e.get('pan', 0.0)
    if ty == 'stamp': add(fo, stamp(.55 * v), t, 1.0, pan)
    elif ty == 'stampbig': add(fo, stamp(1.15), t, 1.0, .1); add(fo, lp(nz(.5), 220) * env(int(.5 * SR), .004, .45) * .3, t, 1.0, 0)
    elif ty == 'print': add(fo, squeegee(v), t - .3, 1.0, -.2); add(fo, stamp(.4 * v), t, 1.0, -.2)
    elif ty in ('pull', 'dive'):
        d = round(min(max(e.get('d', .6), .3), 2.5), 2)
        add(fo, lp(whoosh(d, 1.0), 2600) * (.2 if ty == 'dive' else .15), t, 1.0, 0.0)
    elif ty == 'flip': add(fo, flick(v), t + .15, 1.0, pan)
    elif ty == 'slap': add(fo, slap(1.0), t - .1, 1.0, [-.2, .2, -.15, .15][e['k']]); add(fo, stamp(.3), t, 1.0, 0)
    elif ty == 'scratch': add(fo, marker(.16), t, 1.0, -.2); add(fo, marker(.16), t + .15, 1.0, .2)
    elif ty == 'plate': add(fo, stamp(.6) * (1 + .12 * e['k']), t, 1.0, -.3 + .2 * e['k'])
    elif ty == 'press': add(fo, hp(click(pitch=.9, v=1.0), 600) * .35, t, 1.0, .2); add(fo, stamp(.35), t + .02, 1.0, .1)
fo *= (1 - .3 * duck)[:, None]
room = lp(rng.standard_normal(N), 400, 2) * .0025
fo += np.stack([room, np.roll(room, 811)], 1)

# ---------------- score: 60s lounge, 120 bpm, G major ----------------
B = .5                                   # one beat
G_, Em, C, D, Am = [43, 55, 59, 62, 67], [40, 52, 59, 64, 67], [36, 52, 55, 60, 64], [38, 54, 57, 62, 66], [45, 52, 57, 60, 64]
PROG_A = [G_, Em, C, D]
PROG_T = [Em, C, G_, D]
HUSH0, HUSH1 = 61.4, 62.3              # the X over FINAL YEAR: the band stops, START NOW brings it back
def bar_chord(t):
    if 21.4 <= t < 24.4 or 36.3 <= t < 48.45: return PROG_T[int((t - .4) // 2) % 4]
    if 59.4 <= t < HUSH0: return [C, D][int((t - 59.4) // 1) % 2]
    return PROG_A[int((t - .4) // 2) % 4]
def mood(t):
    if t < .4: return 'pick'
    if t < 8.4: return 'A'
    if t < 21.4: return 'B'
    if t < 24.4: return 'turn'
    if t < 36.3: return 'full'
    if t < 48.45: return 'turn'
    if t < 59.4: return 'full'
    if t < HUSH0: return 'climb'
    if t < HUSH1: return 'hush'
    if t < 74.1: return 'full'
    return 'end'

ev = []
# pickup: a vibraphone run into the first stamp
for i, p in enumerate([62, 67, 71, 74, 79]): ev.append((.0 + i * .07, 'vibraphone_hard', p, .4, .45, -.3 + .15 * i, .5))
ev += [(.4, 'jazz_bass', 43, 1.0, .8, 0, .9), (.4, 'claps', 'group', .4, .8, 0, .55)]
for p in [67, 71, 74]: ev.append((.4, 'trumpet_stac', p, .3, .7, 0, .4))

k = 0; t = .4
while t < DUR - .01:
    m = mood(t); ch = bar_chord(t); beat = k % 4; bar = k // 4
    if m in ('A', 'B', 'climb', 'full'):
        if beat == 0: ev.append((t, 'jazz_bass', ch[0], B * .9, .7, 0, .9))
        if beat == 2: ev.append((t, 'jazz_bass', ch[0] + 7, B * .9, .6, 0, .8))
        if beat == 3 and m == 'climb': ev.append((t + B * .5, 'jazz_bass', ch[0] + 11, B * .4, .55, 0, .7))
        if beat in (1, 3): ev.append((t, 'jazz_bass', ch[0] + (12 if beat == 1 else 10), B * .5, .45, 0, .55))
        ev.append((t, 'shaker', None, B * .5, .22 + .1 * (beat % 2), .35, .3))
        ev.append((t + B * .5, 'shaker', None, B * .5, .18, .35, .25))
        if beat in (1, 3): ev.append((t + B * .5, 'conga', None, .3, .38, -.35, .45))
        if beat == 3: ev.append((t, 'conga', 'tumba', .3, .34, -.4, .4))
        if beat in (1, 3) and m in ('climb', 'full'): ev.append((t, 'claps', None, .3, .42, .1, .38))
        if beat in (0, 2): ev.append((t + B * .5, 'vibraphone', ch[2 + (k // 2) % 3], B * 1.1, .3, .25, .42))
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
        if beat in (1, 3): ev.append((t + B * .5, 'shaker', None, B * .5, .14, .35, .2))
    t += B; k += 1

def hit(T0, chord, big=1.0):   # the band hits together
    for p in chord: ev.append((T0, 'trumpet_stac', p, .4, .75 * big, 0, .4))
    ev.extend([(T0, 'claps', 'group', .5, .8 * big, 0, .55), (T0, 'jazz_bass', chord[0] - 24, 1.0, .8, 0, .85)])
# opening stamps: vibes
for e in EV:
    if e['type'] == 'stamp' and 'note' in e: ev.append((e['t'], 'vibraphone_hard', [74, 76, 79][e['note']], .8, .5, .2, .45))
hit(6.3, [67, 71, 74])                                     # FOR YOU!
ev.append((8.75, 'glockenspiel', 86, 1.4, .5, .2, .4))      # the textbook
# the four skills: muted-trumpet stabs, climbing
for e in EV:
    if e['type'] == 'stamp' and 'stab' in e:
        for p in [[67, 71, 74], [69, 72, 76], [71, 74, 79], [74, 79, 83]][e['stab']]: ev.append((e['t'], 'trumpet_stac', p, .28, .62, -.1, .32))
# where to start? a question in the vibes
for i, p in enumerate([71, 74, 76, 78]): ev.append((21.6 + i * .14, 'vibraphone_hard', p, .9, .45, .2, .4))
# the three institutions: a band hit each, climbing
INST_T = {e['inst']: e['t'] for e in EV if e['type'] == 'stampbig' and 'inst' in e}
for i, ch in enumerate([[67, 71, 74], [72, 76, 79], [74, 78, 81]]):
    hit(INST_T[i], ch, .9); ev.append((INST_T[i] + .05, 'glockenspiel', ch[-1] + 12, 1.6, .5, .3, .4))
# the passport stamps: glockenspiel, climbing; then 3 DIMENSIONS
for e in EV:
    if e['type'] == 'stampbig' and 'pass' in e:
        ev.append((e['t'], 'glockenspiel', [83, 86, 91][e['pass']], 1.5, .55, .2, .45)); ev.append((e['t'], 'vibraphone', [71, 74, 79][e['pass']], 2.0, .4, -.2, .4))
hit(46.1, [67, 71, 74, 79])
# advice: a marimba note per card, a vibes ding per check
for e in EV:
    if e['type'] == 'slap': ev.append((e['t'], 'marimba', [67, 71, 74, 79][e['k']], .3, .5, .2, .42))
    if e['type'] == 'stamp' and 'check' in e: ev.append((e['t'], 'vibraphone_hard', [79, 83, 86, 91][e['check']], .9, .45, .3, .4))
# don't wait: the band stops on the X, START NOW brings it back
ev.append(dict(t=HUSH0, inst='contrabass', pitch=38, dur=HUSH1 - HUSH0 + .2, vel=.35, pan=0, gain=.5, attack=.05))
hit(HUSH1, [67, 71, 74, 79], 1.1); ev.append((HUSH1, 'glockenspiel', 91, 1.8, .55, .3, .45))
# follow: press stab, then one vibes note per badge
for p in [67, 71, 74]: ev.append((65.05, 'trumpet_stac', p, .25, .6, .1, .35))
for e in EV:
    if e['type'] == 'stamp' and 'badge' in e: ev.append((e['t'], 'vibraphone_hard', [74, 79, 83][e['badge']], 1.0, .5, .2, .45))
# the end: the key plate lands on the final chord
KEY = [e['t'] for e in EV if e['type'] == 'plate' and e['k'] == 3][0]
for i, p in enumerate([55, 59, 62, 67, 71, 74, 79]): ev.append((KEY + i * .035, 'vibraphone', p, 3.5, .55, -.3 + .1 * i, .65))
ev += [(KEY, 'jazz_bass', 31, 3.0, .8, 0, .95), (KEY, 'marimba', 79, 1.5, .5, .3, .45), (KEY + .08, 'glockenspiel', 91, 2.5, .45, .3, .4),
       (KEY, 'claps', 'group', .5, .8, 0, .55)]
for p in [67, 71, 74]: ev.append((KEY, 'trumpet_mute', p, 1.8, .45, 0, .32))
for i, p in enumerate([74, 79, 83, 86]): ev.append((77.2 + i * .12, 'vibraphone_hard', p, 1.5, .35, .3, .35))

S.seed(21)
music = S.render(ev, dur=DUR + 4, master=False)[:N]
music = S.room(music, size=.35, mix=.16)
music = music - .35 * np.stack([bp(music[:, 0], 300, 4000), bp(music[:, 1], 300, 4000)], 1)   # room where the voice lives
music *= (1 - .42 * duck)[:, None]
hush = np.ones(N); i0, i1 = int(HUSH0 * SR), int((HUSH1 - .02) * SR); hush[i0:i1] = .45; hush = smooth(hush, .1); music *= hush[:, None]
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
