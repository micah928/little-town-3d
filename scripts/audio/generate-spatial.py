#!/usr/bin/env python3
"""Original procedural school, footstep and vendor-call samples (no third-party audio)."""
from __future__ import annotations
import hashlib, json, math
from pathlib import Path
import numpy as np, soundfile as sf
from scipy import signal

SR = 48_000
ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public' / 'audio'
MASTERS = ROOT / 'docs' / 'stage-13-v128' / 'audio' / 'masters'

def rng(seed): return np.random.default_rng(seed)
def axis(seconds): return np.arange(int(round(seconds * SR)), dtype=np.float64) / SR

def filt(x, kind, cut, order=2):
    if kind == 'bandpass':
        lo = max(20.0, cut * 0.6) / (SR / 2); hi = min(18_000.0, cut * 1.8) / (SR / 2)
        wn = (lo, hi)
    else:
        wn = min(18_000.0, cut) / (SR / 2)
    b, a = signal.butter(order, wn, btype=kind)
    return signal.lfilter(b, a, x)

def norm(x, db=-1.0): return x * (10 ** (db / 20.0) / max(1e-9, float(np.max(np.abs(x)))))
def stereo(x, pan=0.0):
    p = max(-1.0, min(1.0, float(pan))); ang = (p + 1.0) * math.pi / 4.0
    return np.stack([x * math.cos(ang), x * math.sin(ang)], axis=0)

def reverb(x, length=0.7, decay=0.32):
    r = rng(44); n = int(length * SR)
    ir = r.standard_normal(n) * np.exp(-np.arange(n) / (SR * decay)); ir /= np.max(np.abs(ir))
    return signal.fftconvolve(x, ir, mode='full')[:len(x)]

def add_wrapped(buf, sig, start, gain=1.0):
    if sig.ndim == 1: sig = np.stack([sig, sig], axis=0)
    n = buf.shape[1]; start_i = int(round(start * SR)) % n; pos = 0
    while pos < sig.shape[1]:
        take = min(sig.shape[1] - pos, n - start_i)
        buf[:, start_i:start_i + take] += sig[:, pos:pos + take] * gain
        pos += take; start_i = 0

def periodic_noise(n, shape, seed):
    freqs = np.fft.rfftfreq(n, 1.0 / SR); mag = np.maximum(0.0, shape(freqs))
    phase = rng(seed).uniform(0.0, 2.0 * math.pi, freqs.shape)
    spec = mag * np.exp(1j * phase); spec[0] = 0.0
    x = np.fft.irfft(spec, n); return x / max(1e-9, float(np.max(np.abs(x))))

def lp(fc, slope=2.0): return lambda f: 1.0 / (1.0 + (f / max(1.0, fc)) ** slope)
def hp(fc, slope=2.0): return lambda f: (f / max(1.0, fc)) ** slope / (1.0 + (f / max(1.0, fc)) ** slope)
def band(lo, hi, slope=2.0): return lambda f: hp(lo, slope)(f) * lp(hi, slope)(f)

def sung_syllable(f0, duration, vowel=1.0, seed=1):
    t = axis(duration); n = len(t); r = rng(seed)
    glide = f0 * (1.0 + 0.035 * np.sin(2 * math.pi * 0.9 * t) + 0.05 * (t / duration))
    phase = 2 * math.pi * np.cumsum(glide) / SR
    # Vowel-like formants around 700/1200/2600 Hz; no intelligible words are synthesised.
    weights = [0.55, 0.32, 0.24, 0.16, 0.12, 0.08]
    sig = np.zeros(n)
    for h, weight in enumerate(weights, start=1):
        sig += np.sin(h * phase) * weight
    formant = np.sin(2 * math.pi * (650 + 180 * vowel) * t) * 0.08 * np.exp(-t / 0.5)
    breath = filt(r.standard_normal(n), 'bandpass', 2200, 1) * 0.025
    attack = np.minimum(1.0, t / 0.018); release = np.exp(-np.maximum(0.0, t - duration * 0.72) / (duration * 0.24))
    return (sig + formant + breath) * attack * release

def woodblock(duration=0.09, seed=1):
    t = axis(duration); r = rng(seed)
    body = np.sin(2 * math.pi * 780 * t) * np.exp(-t / 0.025) + np.sin(2 * math.pi * 1180 * t) * np.exp(-t / 0.014) * 0.5
    click = filt(r.standard_normal(len(t)), 'highpass', 1800) * np.exp(-t / 0.006) * 0.3
    return body + click

def school_room(seconds=24.0):
    n = int(seconds * SR)
    bed = np.stack([periodic_noise(n, lp(360.0, 1.4), 901), periodic_noise(n, lp(330.0, 1.4), 902)], axis=0) * 0.26
    bed[0] += periodic_noise(n, band(70.0, 230.0, 2.0), 903) * 0.05
    bed[1] += periodic_noise(n, band(80.0, 240.0, 2.0), 904) * 0.05
    r = rng(905)
    line = 0.0
    while line < seconds - 2.0:
        add_wrapped(bed, stereo(woodblock(0.11, 910 + int(line * 10)), -0.2), line + 0.05, 0.12)
        for voice in range(7):
            f0 = 172.0 + voice * 9.0 + r.uniform(-3.0, 3.0)
            for syllable in range(3):
                duration = r.uniform(0.22, 0.30)
                start = line + 0.22 + voice * 0.018 + syllable * 0.30
                vowel = 0.75 + (voice % 3) * 0.18
                sig = sung_syllable(f0, duration, vowel, 920 + voice * 13 + syllable)
                add_wrapped(bed, stereo(sig, math.sin(voice * 1.7 + line) * 0.55), start, 0.038)
        # Paper and sleeve rustle between recitation lines.
        rustle_len = 0.42; t = axis(rustle_len); rr = rng(930 + int(line * 10))
        rustle = filt(rr.standard_normal(len(t)), 'bandpass', 2600, 1) * np.minimum(1, t / 0.03) * np.exp(-np.maximum(0, t - 0.12) / 0.16) * 0.04
        add_wrapped(bed, stereo(rustle, r.uniform(-0.7, 0.7)), line + 1.72, 0.7)
        line += 2.35
    bed = bed[:, :n]
    # Short edge fades keep the loop seam inaudible without changing the bed.
    fade = int(0.04 * SR); ramp = np.linspace(0.0, 1.0, fade)
    bed[:, :fade] *= ramp; bed[:, -fade:] *= ramp[::-1]
    return norm(bed, -6.0)

def footstep_stone(seconds=0.42):
    t = axis(seconds); r = rng(1201)
    thud = np.sin(2 * math.pi * (92 * t - 18 * t * t)) * np.exp(-t / 0.045)
    heel = filt(r.standard_normal(len(t)), 'bandpass', 1500, 1) * np.exp(-t / 0.018) * 0.7
    scuff = filt(r.standard_normal(len(t)), 'bandpass', 3100, 1) * np.exp(-np.maximum(0, t - 0.055) / 0.08) * 0.28
    x = thud * 0.9 + heel + scuff
    x += reverb(x, 0.18, 0.11) * 0.12
    return stereo(norm(x, -2.0), 0.07)

def vendor_call(seconds=2.5):
    t = axis(seconds); r = rng(1301); x = np.zeros(len(t))
    # Three wordless, rising-falling market syllables with a bell-like onset.
    contour = [(0.02, 0.52, 226.0, 268.0), (0.58, 1.26, 292.0, 246.0), (1.34, 2.12, 214.0, 198.0)]
    for index, (start, end, f0a, f0b) in enumerate(contour):
        dur = end - start; seg_t = axis(dur); f0 = f0a + (f0b - f0a) * (seg_t / dur)
        phase = 2 * math.pi * np.cumsum(f0) / SR
        sig = np.sin(phase) * 0.55 + np.sin(2 * phase) * 0.26 + np.sin(3 * phase) * 0.18 + np.sin(4 * phase) * 0.1
        formant = np.sin(2 * math.pi * (720 + index * 90) * seg_t) * 0.08
        gate = np.minimum(1, seg_t / 0.035) * np.exp(-np.maximum(0, seg_t - dur * 0.66) / (dur * 0.3))
        voice = (sig + formant) * gate
        voice += filt(r.standard_normal(len(seg_t)), 'bandpass', 2400, 1) * gate * 0.025
        pos = int(start * SR); x[pos:pos + len(voice)] += voice[:max(0, len(x) - pos)]
    bell = np.sin(2 * math.pi * 1040 * t) * np.exp(-t / 0.06) * 0.12 + np.sin(2 * math.pi * 1560 * t) * np.exp(-t / 0.035) * 0.06
    x += bell
    x += reverb(x, 0.55, 0.28) * 0.18
    return stereo(norm(x, -3.5), 0.03)

SCENES = [
    {'id': 'ambience-school', 'file': 'ambience/ambience-school.ogg', 'title': '学堂·诵读', 'length': 24.0, 'gain': 0.22, 'tags': ['building:school', 'region:school', 'ambience'], 'prompt': 'Original procedural schoolroom: low room tone, group recitation cadence, woodblock and paper rustle; no intelligible speech and no third-party samples.', 'fn': school_room, 'type': 'ambience', 'priority': 45, 'cooldown': 0},
    {'id': 'footstep-stone', 'file': 'sfx/footstep-stone.ogg', 'title': '石板脚步', 'length': 0.42, 'gain': 0.34, 'tags': ['pedestrian:footstep', 'sfx', 'stone'], 'prompt': 'Original procedural stone-slab footstep: heel thud, short scuff and small room tail; no third-party samples.', 'fn': footstep_stone, 'type': 'sfx', 'priority': 55, 'cooldown': 0.18},
    {'id': 'vendor-call', 'file': 'sfx/vendor-call.ogg', 'title': '市声·叫卖', 'length': 2.5, 'gain': 0.38, 'tags': ['pedestrian:vendor', 'sfx', 'market'], 'prompt': 'Original procedural wordless market vendor call with three sung syllables and a small bell; no intelligible speech and no third-party samples.', 'fn': vendor_call, 'type': 'sfx', 'priority': 50, 'cooldown': 9.0},
]

def sha(p): h = hashlib.sha256(); h.update(p.read_bytes()); return h.hexdigest()

def write_ogg(x, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    frames = np.ascontiguousarray(x.T, dtype=np.float32)
    with sf.SoundFile(path, 'w', samplerate=SR, channels=2, format='OGG', subtype='VORBIS') as dst:
        for i in range(0, len(frames), 65536): dst.write(frames[i:i + 65536])

def main():
    mpath = PUBLIC / 'audio-manifest.json'
    doc = json.loads(mpath.read_text(encoding='utf-8')); doc['version'] = '0.4.0'
    for item in SCENES:
        x = item['fn'](item['length']); wav = MASTERS / (item['id'] + '.wav'); ogg = PUBLIC / item['file']; MASTERS.mkdir(parents=True, exist_ok=True)
        sf.write(wav, np.ascontiguousarray(x.T, dtype=np.float32), SR, subtype='PCM_24'); write_ogg(x, ogg); info = sf.info(ogg)
        doc['assets'] = [a for a in doc['assets'] if a.get('id') != item['id']]
        doc['assets'].append({'id': item['id'], 'path': item['file'], 'type': item['type'], 'tags': item['tags'], 'duration': round(info.frames / info.samplerate, 3), 'loopStart': 0.0, 'loopEnd': round(info.frames / info.samplerate, 3), 'gain': item['gain'], 'priority': item['priority'], 'cooldown': item['cooldown'], 'license': 'original-procedural', 'source': 'local-numpy-synthesis', 'prompt': item['prompt'], 'title': item['title'], 'sha256': sha(ogg), 'version': '0.4.0'})
        print(item['id'], wav.stat().st_size, ogg.stat().st_size, flush=True)
    doc['assets'].sort(key=lambda a: a['id'])
    mpath.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding='utf-8')
    print('manifest', len(doc['assets']), mpath.stat().st_size)

if __name__ == '__main__': main()