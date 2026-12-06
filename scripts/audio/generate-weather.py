#!/usr/bin/env python3
"""Original procedural weather, dawn and night ambience loops (no samples)."""
from __future__ import annotations
import hashlib, json, math
from pathlib import Path
import numpy as np, soundfile as sf

SR = 48_000
ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public' / 'audio'
MASTERS = ROOT / 'docs' / 'stage-13-v128' / 'audio' / 'masters'

def rng(seed): return np.random.default_rng(seed)
def t_axis(seconds): return np.arange(int(round(seconds * SR)), dtype=np.float64) / SR

def normalize(x, db=-6.0):
    return x * (10 ** (db / 20.0) / max(1e-9, float(np.max(np.abs(x)))))

def periodic_noise(n, shape, seed):
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    mag = np.maximum(0.0, shape(freqs))
    phase = rng(seed).uniform(0.0, 2.0 * math.pi, freqs.shape)
    spec = mag * np.exp(1j * phase)
    spec[0] = 0.0
    x = np.fft.irfft(spec, n)
    return x / max(1e-9, float(np.max(np.abs(x))))

def lp(fc, slope=2.0): return lambda f: 1.0 / (1.0 + (f / max(1.0, fc)) ** slope)
def hp(fc, slope=2.0): return lambda f: (f / max(1.0, fc)) ** slope / (1.0 + (f / max(1.0, fc)) ** slope)
def band(lo, hi, slope=2.0):
    return lambda f: hp(lo, slope)(f) * lp(hi, slope)(f)

def pan(sig, p=0.0):
    p = max(-1.0, min(1.0, float(p)))
    a = (p + 1.0) * math.pi / 4.0
    return np.stack([sig * math.cos(a), sig * math.sin(a)], axis=0)

def add_wrapped(buf, sig, start, gain=1.0):
    if sig.ndim == 1: sig = np.stack([sig, sig], axis=0)
    n = buf.shape[1]
    start_i = int(round(start * SR)) % n
    pos = 0
    while pos < sig.shape[1]:
        take = min(sig.shape[1] - pos, n - start_i)
        buf[:, start_i:start_i + take] += sig[:, pos:pos + take] * gain
        pos += take
        start_i = 0

def lfo(n, cycles, phase=0.0, depth=0.0):
    t = np.arange(n) / SR
    return 1.0 - depth * 0.5 + depth * 0.5 * np.sin(2.0 * math.pi * cycles * t / (n / SR) + phase)

def droplet(duration=0.055, seed=1):
    t = t_axis(duration); r = rng(seed)
    f0 = r.uniform(1400, 4200)
    sig = np.sin(2 * np.pi * f0 * t) * np.exp(-t / 0.012)
    sig += r.normal(0, 1, len(t)) * np.exp(-t / 0.004) * 0.35
    return sig / max(1e-9, float(np.max(np.abs(sig))))

def cricket(seed):
    r = rng(seed); parts = []
    for _ in range(3):
        t = t_axis(0.032)
        f = r.uniform(3900, 4700)
        parts.append(np.sin(2 * np.pi * f * t) * np.exp(-t / 0.009))
        parts.append(np.zeros(int(0.045 * SR)))
    return np.concatenate(parts)

def bird(seed):
    r = rng(seed); parts = []; count = int(r.integers(2, 5))
    for _ in range(count):
        dur = r.uniform(0.05, 0.12); t = t_axis(dur)
        f0 = r.uniform(2200, 4200); sweep = r.uniform(500, 1800) * (1 if r.random() > 0.35 else -1)
        phase = 2 * np.pi * (f0 * t + 0.5 * sweep * t * t / max(dur, 1e-6))
        sig = np.sin(phase) * np.sin(np.pi * np.minimum(1.0, t / dur)) ** 1.5
        parts.append(sig); parts.append(np.zeros(int(r.uniform(0.03, 0.09) * SR)))
    return np.concatenate(parts)

def rain_light(n):
    bed = periodic_noise(n, band(900.0, 11000.0, 1.6), 101) * 0.55
    bed += periodic_noise(n, band(120.0, 700.0, 2.0), 102) * 0.10
    bed *= lfo(n, 7, 0.3, 0.18)
    buf = np.stack([bed * 0.92, np.roll(bed, 941) * 0.92], axis=0)
    for i in range(170):
        add_wrapped(buf, pan(droplet(seed=1200 + i), i % 2 and 0.35 or -0.35), rng(1300 + i).uniform(0, n / SR), 0.08)
    return buf

def rain_heavy(n):
    bed = periodic_noise(n, band(60.0, 7600.0, 1.3), 201) * 0.7
    bed += periodic_noise(n, lp(240.0, 1.4), 202) * 0.5
    bed *= lfo(n, 5, 1.1, 0.12)
    buf = np.stack([bed * 0.9, np.roll(bed, 1733) * 0.9], axis=0)
    rumble = np.sin(2 * np.pi * 43.0 * t_axis(n / SR)) * 0.06 * lfo(n, 3, 0.0, 0.5)
    buf += np.stack([rumble, rumble], axis=0)
    for i in range(260):
        add_wrapped(buf, pan(droplet(seed=2200 + i), (i % 5 - 2) * 0.22), rng(2300 + i).uniform(0, n / SR), 0.10)
    return buf

def snow_wind(n):
    base = periodic_noise(n, lp(620.0, 1.2), 301) * 0.9
    base += periodic_noise(n, band(700.0, 2400.0, 2.0), 302) * 0.10
    gust = lfo(n, 4, 0.0, 0.65) * lfo(n, 7, 1.3, 0.35)
    base *= gust
    return np.stack([base * 0.9, np.roll(base, 1277) * 0.9], axis=0)

def fog_drone(n):
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f, amp in ((55.0, 0.16), (82.5, 0.10), (110.0, 0.07), (165.0, 0.035)):
        cycles = max(1, int(round(f * n / SR)))
        out += np.sin(2 * np.pi * cycles * t / (n / SR)) * amp
    out += periodic_noise(n, band(160.0, 900.0, 2.0), 401) * 0.14
    out *= lfo(n, 3, 0.4, 0.22)
    return np.stack([out, np.roll(out, 887)], axis=0)

def night_insects(n):
    base = periodic_noise(n, lp(500.0, 1.4), 501) * 0.20
    buf = np.stack([base, np.roll(base, 1511)], axis=0)
    for i in range(54):
        add_wrapped(buf, pan(cricket(5100 + i), math.sin(i * 1.7) * 0.7), rng(5200 + i).uniform(0, n / SR), 0.12)
    return buf

def dawn_birds(n):
    base = periodic_noise(n, lp(420.0, 1.2), 601) * 0.5
    buf = np.stack([base, np.roll(base, 991)], axis=0)
    for i in range(22):
        add_wrapped(buf, pan(bird(6100 + i), math.sin(i * 2.3) * 0.8), rng(6200 + i).uniform(0, n / SR), 0.16)
    return buf

SCENES = [
    {'id': 'ambience-rain-light', 'file': 'ambience/ambience-rain-light.ogg', 'title': '小雨·檐声', 'length': 48.0, 'gain': 0.34, 'tags': ['weather:rain', 'season:spring', 'season:summer', 'ambience'], 'prompt': 'Original procedural light rain with close droplets and soft roof wash; seamless 48 second loop; no third-party samples.', 'fn': rain_light},
    {'id': 'ambience-rain-heavy', 'file': 'ambience/ambience-rain-heavy.ogg', 'title': '大雨·河涨', 'length': 48.0, 'gain': 0.40, 'tags': ['weather:heavy-rain', 'season:summer', 'ambience'], 'prompt': 'Original procedural heavy rain, low river rumble and dense droplets; seamless 48 second loop; no third-party samples.', 'fn': rain_heavy},
    {'id': 'ambience-snow-wind', 'file': 'ambience/ambience-snow-wind.ogg', 'title': '雪夜·寒风', 'length': 48.0, 'gain': 0.32, 'tags': ['weather:snow', 'season:winter', 'ambience'], 'prompt': 'Original procedural winter wind over snow with soft low gusts; seamless 48 second loop; no third-party samples.', 'fn': snow_wind},
    {'id': 'ambience-fog', 'file': 'ambience/ambience-fog.ogg', 'title': '雾晨·低鸣', 'length': 48.0, 'gain': 0.26, 'tags': ['weather:fog', 'season:autumn', 'season:winter', 'ambience'], 'prompt': 'Original procedural fog drone and muffled air; seamless 48 second loop; no third-party samples.', 'fn': fog_drone},
    {'id': 'ambience-night-insects', 'file': 'ambience/ambience-night-insects.ogg', 'title': '夜虫·星河', 'length': 48.0, 'gain': 0.30, 'tags': ['time:night', 'season:spring', 'season:summer', 'ambience'], 'prompt': 'Original procedural night insects over a low field bed; seamless 48 second loop; no third-party samples.', 'fn': night_insects},
    {'id': 'ambience-dawn-birds', 'file': 'ambience/ambience-dawn-birds.ogg', 'title': '晨鸟·疏林', 'length': 48.0, 'gain': 0.28, 'tags': ['time:dawn', 'season:spring', 'season:summer', 'ambience'], 'prompt': 'Original procedural dawn birds and soft air; seamless 48 second loop; no third-party samples.', 'fn': dawn_birds},
]
def sha(p): h=hashlib.sha256(); h.update(p.read_bytes()); return h.hexdigest()
def write_ogg(x,path):
    path.parent.mkdir(parents=True,exist_ok=True)
    frames=np.ascontiguousarray(x.T,dtype=np.float32)
    with sf.SoundFile(path,'w',samplerate=SR,channels=2,format='OGG',subtype='VORBIS') as dst:
        for i in range(0,len(frames),65536): dst.write(frames[i:i+65536])

def main():
    mpath=PUBLIC/'audio-manifest.json'; doc=json.loads(mpath.read_text(encoding='utf-8')); doc['version']='0.3.0'
    for item in SCENES:
        n=int(round(item['length']*SR)); x=normalize(item['fn'](n))
        wav=MASTERS/(item['id']+'.wav'); ogg=PUBLIC/item['file']; MASTERS.mkdir(parents=True,exist_ok=True)
        sf.write(wav,np.ascontiguousarray(x.T,dtype=np.float32),SR,subtype='PCM_24'); write_ogg(x,ogg); info=sf.info(ogg)
        doc['assets']=[a for a in doc['assets'] if a.get('id')!=item['id']]
        doc['assets'].append({'id':item['id'],'path':item['file'],'type':'ambience','tags':item['tags'],'duration':round(info.frames/info.samplerate,3),'loopStart':0.0,'loopEnd':round(info.frames/info.samplerate,3),'gain':item['gain'],'priority':40,'cooldown':0,'license':'original-procedural','source':'local-numpy-synthesis','prompt':item['prompt'],'title':item['title'],'sha256':sha(ogg),'version':'0.3.0'})
        print(item['id'],wav.stat().st_size,ogg.stat().st_size,flush=True)
    doc['assets'].sort(key=lambda a:a['id']); mpath.write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8')
    print('manifest',len(doc['assets']),mpath.stat().st_size)
if __name__=='__main__': main()