#!/usr/bin/env python3
"""V1.2.8 sample-batch generator.

Five original procedural sketches: city theme, dawn, forest, river and market.
All sound is synthesized here; no third-party samples are used. Outputs
48 kHz / 24-bit WAV masters and OGG Vorbis runtime files.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

SR = 48_000
ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public" / "audio"
MASTERS = ROOT / "docs" / "stage-13-v128" / "audio" / "masters"


def rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def t_axis(seconds: float) -> np.ndarray:
    return np.arange(int(round(seconds * SR)), dtype=np.float64) / SR


def db_to_amp(db: float) -> float:
    return 10.0 ** (db / 20.0)


def peak_db(x: np.ndarray) -> float:
    return 20.0 * math.log10(max(1e-12, float(np.max(np.abs(x)))))


def rms_db(x: np.ndarray) -> float:
    return 20.0 * math.log10(max(1e-12, float(np.sqrt(np.mean(x * x)))))


def normalize(x: np.ndarray, target_db: float = -1.0) -> np.ndarray:
    return x * (db_to_amp(target_db) / max(1e-9, float(np.max(np.abs(x)))))


def soft_limit(x: np.ndarray, ceiling: float = 0.98) -> np.ndarray:
    return np.tanh(x / ceiling) * ceiling


def pan_stereo(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    p = max(-1.0, min(1.0, float(pan)))
    angle = (p + 1.0) * math.pi / 4.0
    return np.stack([mono * math.cos(angle), mono * math.sin(angle)], axis=0)


def add_wrapped(buf: np.ndarray, sig: np.ndarray, start: float, gain: float = 1.0) -> None:
    """Add a mono or stereo signal to a loop, wrapping its tail to the head."""
    n = buf.shape[1]
    if sig.ndim == 1:
        sig = np.stack([sig, sig], axis=0)
    start_i = int(round(start * SR)) % n
    length = sig.shape[1]
    pos = 0
    while pos < length:
        take = min(length - pos, n - start_i)
        buf[:, start_i:start_i + take] += sig[:, pos:pos + take] * gain
        pos += take
        start_i = 0


def add_linear(buf: np.ndarray, sig: np.ndarray, start: float, gain: float = 1.0) -> None:
    """Add a signal without wrapping, truncating at the buffer end."""
    if sig.ndim == 1:
        sig = np.stack([sig, sig], axis=0)
    n = buf.shape[1]
    start_i = max(0, int(round(start * SR)))
    if start_i >= n:
        return
    take = min(sig.shape[1], n - start_i)
    buf[:, start_i:start_i + take] += sig[:, :take] * gain


def periodic_noise(n: int, shape, seed: int) -> np.ndarray:
    """A loop-length noise whose FFT is periodic by construction."""
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    mag = np.maximum(0.0, shape(freqs))
    phase = rng(seed).uniform(0.0, 2.0 * math.pi, freqs.shape)
    spec = mag * np.exp(1j * phase)
    spec[0] = 0.0
    x = np.fft.irfft(spec, n)
    return x / max(1e-9, float(np.max(np.abs(x))))


def lowpass_shape(fc: float, slope: float = 2.0):
    return lambda f: 1.0 / (1.0 + (f / max(1.0, fc)) ** slope)


def highpass_shape(fc: float, slope: float = 2.0):
    return lambda f: (f / max(1.0, fc)) ** slope / (1.0 + (f / max(1.0, fc)) ** slope)


def band_shape(center: float, width: float):
    def shape(f):
        ratio = np.log(np.maximum(1.0, f) / center) / max(0.02, width)
        return np.exp(-0.5 * ratio * ratio)
    return shape


def slow_lfo(n: int, hz: float, phase: float = 0.0, depth: float = 1.0) -> np.ndarray:
    # Quantize to an integer number of cycles over the loop.
    cycles = max(1, int(round(hz * n / SR)))
    t = np.arange(n) / SR
    return 1.0 - depth * 0.5 + depth * 0.5 * np.sin(2.0 * math.pi * cycles * t / (n / SR) + phase)


def filter_audio(x: np.ndarray, kind: str, cutoff: float, order: int = 2) -> np.ndarray:
    if kind == "bandpass":
        lo = max(20.0, cutoff / 1.8)
        hi = min(SR * 0.45, cutoff * 1.8)
        sos = signal.butter(order, [lo / (SR / 2.0), hi / (SR / 2.0)], btype="bandpass", output="sos")
    else:
        sos = signal.butter(order, cutoff / (SR / 2.0), btype=kind, output="sos")
    return signal.sosfilt(sos, x, axis=-1)


def make_ir(seconds: float, decay: float, seed: int) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    env = np.exp(-t * decay)
    ir = np.stack([r.normal(0, 1, n), r.normal(0, 1, n)], axis=0) * env
    # A few early reflections make the room less like white-noise wash.
    for delay, amp in ((0.012, 0.55), (0.019, 0.32), (0.031, 0.22), (0.047, 0.14)):
        i = int(delay * SR)
        ir[:, i:i + 3] += amp
    ir = filter_audio(ir, "lowpass", 7200.0)
    ir /= math.sqrt(max(1e-12, float(np.sum(ir * ir))))
    return ir


def reverb(buf: np.ndarray, wet: float, seconds: float, decay: float, seed: int) -> np.ndarray:
    ir = make_ir(seconds, decay, seed)
    n = buf.shape[1]
    out = np.zeros_like(buf)
    for ch in range(2):
        full = signal.fftconvolve(buf[ch], ir[ch], mode="full")
        out[ch] = full[:n]
        # Fold the tail back into the head so the loop is seamless.
        if full.shape[0] > n:
            tail = full[n:]
            m = min(n, tail.shape[0])
            out[ch, :m] += tail[:m]
    return buf * (1.0 - wet) + out * wet


def pluck(freq: float, duration: float, amp: float, decay: float, bright: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    sig = np.zeros(n, dtype=np.float64)
    for h in range(1, 10):
        inh = 1.0 + 0.0007 * h * h
        a = (1.0 / (h ** bright)) * math.exp(-0.11 * h)
        sig += a * np.sin(2.0 * math.pi * freq * h * inh * t + r.uniform(0, 2 * math.pi))
    env = np.exp(-t / max(0.05, decay))
    attack = 1.0 - np.exp(-t / 0.0035)
    pick = r.normal(0, 1, n) * np.exp(-t / 0.012) * 0.16
    sig = (sig + pick) * env * attack
    # Gentle body resonance.
    sig = filter_audio(sig, "lowpass", 2800.0 + 1200.0 * bright)
    return sig * amp


def xiao(freq: float, duration: float, amp: float, breath: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    vib = 1.0 + 0.0055 * np.sin(2.0 * math.pi * 4.9 * t + r.uniform(0, 2 * math.pi))
    phase = 2.0 * math.pi * freq * np.cumsum(vib) / SR
    tone = np.sin(phase) + 0.18 * np.sin(2 * phase) + 0.06 * np.sin(3 * phase)
    noise = filter_audio(r.normal(0, 1, n), "bandpass", 1800.0) * breath
    env = np.minimum(1.0, t / 0.09) * np.minimum(1.0, (duration - t) / 0.22)
    return (tone + noise) * env * amp


def sheng(freq: float, duration: float, amp: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    sig = np.zeros(n)
    for det in (-0.004, 0.0, 0.005):
        sig += np.sin(2 * math.pi * freq * (1 + det) * t + r.uniform(0, 6.28))
        sig += 0.25 * np.sin(2 * math.pi * freq * 2 * (1 + det) * t + r.uniform(0, 6.28))
    env = np.minimum(1.0, t / 0.25) * np.minimum(1.0, (duration - t) / 0.5)
    return sig * env * amp / 3.0


def bell(freq: float, duration: float, amp: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    parts = ((1.0, 1.0), (2.01, 0.55), (2.98, 0.35), (4.22, 0.22), (5.43, 0.13))
    sig = np.zeros(n)
    for ratio, a in parts:
        sig += a * np.sin(2 * math.pi * freq * ratio * t + r.uniform(0, 6.28)) * np.exp(-t / (2.4 / ratio))
    return sig * np.minimum(1.0, t / 0.004) * amp


def frame_drum(duration: float, amp: float, low: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    f = low * (1.0 + 0.7 * np.exp(-t / 0.025))
    body = np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t / 0.18)
    skin = filter_audio(r.normal(0, 1, n), "bandpass", 850.0) * np.exp(-t / 0.045)
    return (body + 0.35 * skin) * amp


def woodblock(duration: float, amp: float, seed: int) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    r = rng(seed)
    tone = np.sin(2 * math.pi * 1180 * t) + 0.5 * np.sin(2 * math.pi * 1720 * t)
    noise = filter_audio(r.normal(0, 1, n), "bandpass", 2500.0) * np.exp(-t / 0.006)
    return (tone * np.exp(-t / 0.045) + 0.2 * noise) * amp


def music_theme(length: float = 72.0) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    bpm = 52.0
    beat = 60.0 / bpm
    # D major pentatonic, the mode used throughout this sample batch.
    d3, e3, fs3, a3, b3 = 146.83, 164.81, 185.00, 220.00, 246.94
    d4, e4, fs4, a4, b4 = 293.66, 329.63, 369.99, 440.00, 493.88
    d2, a2 = 73.42, 110.00

    # Low drone; slow swell, never loud enough to mask the plucks.
    t = np.arange(n) / SR
    drone = (np.sin(2 * math.pi * d2 * t) * 0.045 + np.sin(2 * math.pi * a2 * t) * 0.03)
    drone *= 0.75 + 0.25 * np.sin(2 * math.pi * t / length * 2)
    buf += pan_stereo(drone, -0.15)

    # Guqin motif, then a xiao answer, then a fuller ensemble.
    motif = [(0, 2.0, d3), (2, 1.0, fs3), (3, 2.0, a3), (5, 1.0, fs3),
             (6, 2.0, e3), (8, 3.0, d3), (12, 1.5, a3), (13.5, 1.5, b3),
             (15, 3.0, a3)]
    for start, dur, freq in motif:
        sig = pluck(freq, dur + 2.0, 0.26, 2.8, 1.05, int(start * 100 + freq))
        add_wrapped(buf, pan_stereo(sig, -0.25), start * beat)
    answer = [(16, 2.0, d4), (18, 1.0, b3), (19, 2.0, a3), (21, 1.0, fs3),
              (22, 3.0, e3), (25, 2.0, d3), (28, 4.0, a3)]
    for start, dur, freq in answer:
        sig = xiao(freq, dur + 0.8, 0.15, 0.035, int(start * 77 + freq))
        add_wrapped(buf, pan_stereo(sig, 0.28), start * beat)
    # Guzheng arpeggios in the second half.
    arp_roots = [(32, d3), (36, a3), (40, b3), (44, d4)]
    for base_beat, root in arp_roots:
        for i, note in enumerate((root, root * 1.25, root * 1.5, root * 2.0)):
            sig = pluck(note, 2.2, 0.10, 1.7, 0.9, int(base_beat * 13 + i))
            add_wrapped(buf, pan_stereo(sig, -0.55 + i * 0.22), (base_beat + i * 0.5) * beat)
    # A restrained frame drum and woodblock from bar 9.
    for b in range(32, 64, 4):
        add_wrapped(buf, frame_drum(1.2, 0.075, 78.0, b), b * beat, 0.9)
        add_wrapped(buf, woodblock(0.4, 0.035, b + 1), (b + 2) * beat)
    # Final xiao cadence, wrapped by the loop.
    for start, dur, freq in [(48, 3.0, a4), (51, 2.0, fs4), (53, 4.0, d4)]:
        add_wrapped(buf, pan_stereo(xiao(freq, dur + 1.0, 0.14, 0.03, start), 0.25), start * beat)
    buf = reverb(buf, 0.32, 2.4, 2.2, 1208)
    return normalize(soft_limit(buf, 0.92), -1.0)


def music_dawn(length: float = 72.0) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    bpm = 46.0
    beat = 60.0 / bpm
    d3, e3, fs3, a3, b3 = 146.83, 164.81, 185.00, 220.00, 246.94
    d4, a4, b4 = 293.66, 440.00, 493.88
    # Sparse harmonics, like a qin played before sunrise.
    for start, dur, freq in [(0, 4, d3), (5, 3, a3), (9, 4, fs3), (14, 3, e3),
                             (18, 4, d3), (24, 3, a3), (28, 4, b3), (34, 3, d4),
                             (40, 4, a3), (46, 3, fs3), (50, 4, e3), (56, 5, d3)]:
        sig = pluck(freq, dur + 2.5, 0.22, 3.2, 1.12, int(start * 19 + freq))
        add_wrapped(buf, pan_stereo(sig, -0.22), start * beat)
    for start, dur, freq in [(12, 4, a4), (30, 5, d4), (44, 4, b4), (58, 5, a4)]:
        sig = xiao(freq, dur + 1.2, 0.12, 0.045, start)
        add_wrapped(buf, pan_stereo(sig, 0.32), start * beat)
    # A distant temple bell at the top and the turn.
    for at in (0.0, length * 0.5):
        add_wrapped(buf, bell(196.0, 6.0, 0.035, int(at)), at)
    # Low, breathing drone.
    tt = np.arange(n) / SR
    drone = (np.sin(2 * math.pi * 73.42 * tt) * 0.03 + np.sin(2 * math.pi * 110.0 * tt) * 0.018)
    drone *= 0.7 + 0.3 * np.sin(2 * math.pi * tt / length * 2 + 1.1)
    buf += pan_stereo(drone, -0.1)
    buf = reverb(buf, 0.4, 3.0, 1.9, 2210)
    return normalize(soft_limit(buf, 0.92), -1.0)


def forest_loop(length: float = 60.0) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    # Wind: two decorrelated periodic low-pass beds, slowly breathing.
    wind_l = periodic_noise(n, lowpass_shape(520.0, 2.2), 101)
    wind_r = periodic_noise(n, lowpass_shape(500.0, 2.2), 102)
    wind = np.stack([wind_l, wind_r], axis=0) * 0.18
    wind *= np.stack([slow_lfo(n, 0.055, 0.2, 0.7), slow_lfo(n, 0.061, 1.1, 0.7)], axis=0)
    buf += wind
    # Leaves: high-frequency rustle, denser in gusts.
    leaves = np.stack([periodic_noise(n, highpass_shape(3500.0, 1.7), 111),
                       periodic_noise(n, highpass_shape(3700.0, 1.7), 112)], axis=0)
    gust = slow_lfo(n, 0.07, 1.7, 0.9)
    buf += leaves * (0.035 * gust)
    # Sparse birds, each a short pitch arc; wrap across the loop edge.
    r = rng(303)
    for i in range(14):
        at = r.uniform(0, length)
        freq = r.uniform(2200, 3900)
        dur = r.uniform(0.12, 0.28)
        tt = np.arange(int(dur * SR)) / SR
        f = freq * (1.0 + 0.12 * np.sin(math.pi * tt / dur))
        chirp = np.sin(2 * math.pi * np.cumsum(f) / SR) * np.sin(math.pi * tt / dur) ** 2
        add_wrapped(buf, pan_stereo(chirp, r.uniform(-0.8, 0.8)), at, r.uniform(0.04, 0.09))
    # A distant cuckoo-like two-note call.
    for at in (7.0, 31.0, 49.0):
        for j, freq in enumerate((660.0, 520.0)):
            dur = 0.36
            tt = np.arange(int(dur * SR)) / SR
            call = np.sin(2 * math.pi * freq * tt) * np.sin(math.pi * tt / dur) ** 2
            add_wrapped(buf, pan_stereo(call, 0.3), at + j * 0.42, 0.035)
    buf = reverb(buf, 0.18, 1.8, 2.4, 404)
    return normalize(soft_limit(buf, 0.9), -1.0)


def river_loop(length: float = 60.0) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    # Layered water: low bed, mid patter, high sparkle.
    low = np.stack([periodic_noise(n, lowpass_shape(420.0, 1.8), 501),
                    periodic_noise(n, lowpass_shape(410.0, 1.8), 502)], axis=0)
    mid = np.stack([periodic_noise(n, band_shape(900.0, 0.9), 511),
                    periodic_noise(n, band_shape(860.0, 0.9), 512)], axis=0)
    high = np.stack([periodic_noise(n, highpass_shape(2800.0, 1.6), 521),
                     periodic_noise(n, highpass_shape(3000.0, 1.6), 522)], axis=0)
    buf += low * 0.20 * slow_lfo(n, 0.08, 0.3, 0.4)
    buf += mid * 0.075 * slow_lfo(n, 0.13, 1.2, 0.7)
    buf += high * 0.018 * slow_lfo(n, 0.09, 2.0, 0.8)
    # Oar strokes, about every six seconds, with a little stereo drift.
    r = rng(606)
    for at in np.arange(1.5, length, 6.2):
        dur = 1.6
        tt = np.arange(int(dur * SR)) / SR
        swish = filter_audio(r.normal(0, 1, len(tt)), "bandpass", 1100.0)
        swish *= np.sin(math.pi * tt / dur) ** 2
        add_wrapped(buf, pan_stereo(swish, -0.45), at, 0.075)
        creak = np.sin(2 * math.pi * 72.0 * tt) * np.exp(-tt / 0.3) * 0.03
        add_wrapped(buf, pan_stereo(creak, -0.4), at + 0.25, 1.0)
    # Distant dock murmur.
    murmur = np.stack([periodic_noise(n, band_shape(700.0, 0.7), 611),
                       periodic_noise(n, band_shape(650.0, 0.7), 612)], axis=0)
    buf += murmur * 0.025 * slow_lfo(n, 0.12, 0.9, 0.6)
    buf = reverb(buf, 0.2, 1.9, 2.2, 707)
    return normalize(soft_limit(buf, 0.9), -1.0)


def market_loop(length: float = 60.0) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    # Crowd murmur: broad band, unsteady, politely distant.
    crowd = np.stack([periodic_noise(n, band_shape(850.0, 0.85), 801),
                      periodic_noise(n, band_shape(780.0, 0.9), 802)], axis=0)
    crowd *= np.stack([slow_lfo(n, 0.17, 0.2, 0.55), slow_lfo(n, 0.13, 1.4, 0.55)], axis=0)
    buf += crowd * 0.16
    # Stone footsteps.
    r = rng(808)
    for i in range(120):
        at = r.uniform(0, length)
        dur = 0.16
        tt = np.arange(int(dur * SR)) / SR
        step = filter_audio(r.normal(0, 1, len(tt)), "bandpass", r.uniform(900, 1800))
        step *= np.exp(-tt / 0.025) * (1.0 - np.exp(-tt / 0.002))
        add_wrapped(buf, pan_stereo(step, r.uniform(-0.9, 0.9)), at, r.uniform(0.03, 0.08))
    # Cart wheels and a wooden axle.
    for at in (4.0, 17.0, 29.0, 44.0):
        dur = 3.0
        tt = np.arange(int(dur * SR)) / SR
        creak = np.sin(2 * math.pi * (46.0 + 6.0 * np.sin(2 * math.pi * 1.3 * tt)) * tt)
        creak *= 0.5 + 0.5 * np.sin(2 * math.pi * 2.1 * tt)
        creak *= np.exp(-tt / 1.1) * np.minimum(1.0, tt / 0.2)
        add_wrapped(buf, pan_stereo(creak, -0.25), at, 0.028)
        for k in range(8):
            click = np.zeros(int(0.08 * SR))
            click[:8] = r.normal(0, 1, 8) * np.linspace(1, 0, 8)
            add_wrapped(buf, pan_stereo(click, -0.25), at + k * 0.36, 0.05)
    # Distant, deliberately unintelligible vendor calls.
    for at, base in ((2.5, 190.0), (12.0, 220.0), (23.0, 175.0), (37.0, 205.0), (52.0, 185.0)):
        for syl in range(3):
            dur = 0.28 + 0.08 * (syl % 2)
            tt = np.arange(int(dur * SR)) / SR
            f = base * (1.0 + 0.12 * np.sin(math.pi * tt / dur)) * (1.0 + 0.05 * syl)
            call = np.sin(2 * math.pi * f * tt) + 0.35 * np.sin(2 * math.pi * f * 2.1 * tt)
            call *= np.sin(math.pi * tt / dur) ** 2
            add_wrapped(buf, pan_stereo(call, 0.55), at + syl * (dur + 0.06), 0.035)
    buf = reverb(buf, 0.24, 2.0, 2.0, 909)
    return normalize(soft_limit(buf, 0.9), -1.0)


# --- V1.2.8 full-score expansion -------------------------------------------
# The five sketches above fixed the palette. These longer pieces reuse the
# same physical instruments and add hour, festival and season variants.

D_PENTA = [146.83, 164.81, 185.00, 220.00, 246.94, 293.66, 329.63, 369.99, 440.00, 493.88, 587.33]
A_PENTA = [110.00, 130.81, 146.83, 164.81, 196.00, 220.00, 261.63, 293.66, 329.63, 392.00, 440.00]
G_PENTA = [98.00, 110.00, 123.47, 146.83, 164.81, 196.00, 220.00, 246.94, 293.66, 329.63, 392.00]
D_MINOR_PENTA = [146.83, 174.61, 196.00, 220.00, 261.63, 293.66, 349.23, 392.00, 440.00, 523.25]


def music_scene(
    length: float,
    bpm: float,
    notes: list[float],
    seed: int,
    lead: str = "pluck",
    density: float = 0.55,
    arp_every: int = 0,
    drum_every: int = 0,
    bells: tuple[float, ...] = (),
    xiao_answer: bool = True,
    bright: float = 1.0,
) -> np.ndarray:
    n = int(length * SR)
    buf = np.zeros((2, n))
    beat = 60.0 / bpm
    beats = length / beat
    r = rng(seed)
    root = notes[0]
    fifth = notes[min(len(notes) - 1, 4)]
    t = np.arange(n) / SR
    drone = np.sin(2 * math.pi * (root / 2) * t) * 0.030 + np.sin(2 * math.pi * (fifth / 2) * t) * 0.018
    drone *= 0.72 + 0.28 * np.sin(2 * math.pi * t / length * 2 + 0.6)
    buf += pan_stereo(drone, -0.12)
    # A slow, random-walk pentatonic line; deterministic for reproducible hashes.
    at = 0.0
    idx = len(notes) // 2
    while at < beats - 0.5:
        step = float(r.choice([1.0, 1.5, 2.0, 3.0, 4.0]))
        if r.random() < density:
            idx = max(0, min(len(notes) - 1, idx + int(r.choice([-2, -1, 0, 1, 2]))))
            freq = notes[idx] * (2.0 if r.random() < 0.12 else 1.0)
            pan = float(r.uniform(-0.4, 0.4))
            if lead == "xiao":
                sig = xiao(freq, step * beat + 1.0, 0.11, 0.04, int(at * 31 + freq))
            elif lead == "sheng":
                sig = sheng(freq, step * beat + 0.7, 0.075, int(at * 41 + freq))
            else:
                sig = pluck(freq, step * beat + 1.8, 0.20, 2.6, bright, int(at * 19 + freq))
            add_wrapped(buf, pan_stereo(sig, pan), at * beat)
        at += step
    if xiao_answer:
        for start in range(8, int(beats) - 4, 10):
            freq = notes[(start // 2) % len(notes)] * 2.0
            sig = xiao(freq, 3.0, 0.09, 0.035, int(start * 53 + freq))
            add_wrapped(buf, pan_stereo(sig, 0.3), start * beat)
    if arp_every > 0:
        for start in range(0, int(beats) - 2, arp_every):
            for j in range(4):
                freq = notes[(start // max(1, arp_every) + j) % len(notes)] * 2.0
                sig = pluck(freq, 1.8, 0.055, 1.5, bright * 0.9, int(start * 7 + j * 17))
                add_wrapped(buf, pan_stereo(sig, -0.5 + j * 0.28), (start + j * 0.5) * beat)
    if drum_every > 0:
        for start in range(0, int(beats) - 1, drum_every):
            add_wrapped(buf, frame_drum(0.9, 0.06, root / 2, int(start * 11)), start * beat)
            if start % (drum_every * 2) == 0:
                add_wrapped(buf, woodblock(0.3, 0.025, start), (start + 0.5) * beat)
    for seconds in bells:
        add_wrapped(buf, bell(root * 1.5, 5.5, 0.03, int(seconds * 13)), seconds)
    buf = reverb(buf, 0.30, 2.6, 2.1, seed + 900)
    return normalize(soft_limit(buf, 0.92), -1.0)


def music_day(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 60.0, D_PENTA, 3101, lead="pluck", density=0.58, arp_every=8, drum_every=8, bells=(0.0, length * 0.5), bright=1.05)


def music_dusk(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 54.0, A_PENTA, 3102, lead="xiao", density=0.45, arp_every=12, drum_every=16, bells=(2.0, length * 0.55), bright=0.9)


def music_night(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 44.0, D_MINOR_PENTA, 3103, lead="pluck", density=0.36, arp_every=16, drum_every=0, bells=(1.0, length * 0.4, length * 0.8), bright=0.72)


def music_deepnight(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 36.0, D_MINOR_PENTA, 3104, lead="xiao", density=0.22, arp_every=0, drum_every=0, bells=(0.0, length * 0.33, length * 0.72), xiao_answer=False, bright=0.65)


def music_newyear(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 76.0, D_PENTA, 3105, lead="sheng", density=0.70, arp_every=4, drum_every=4, bells=(4.0, length * 0.5), bright=1.1)


def music_lantern(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 64.0, G_PENTA, 3106, lead="pluck", density=0.52, arp_every=8, drum_every=8, bells=(3.0, length * 0.46), bright=1.0)


def music_dragonboat(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 96.0, D_PENTA, 3107, lead="sheng", density=0.74, arp_every=2, drum_every=2, bells=(0.0, length * 0.5), bright=1.15)


def music_midautumn(length: float = 120.0) -> np.ndarray:
    return music_scene(length, 50.0, A_PENTA, 3108, lead="xiao", density=0.38, arp_every=12, drum_every=0, bells=(2.0, length * 0.55), bright=0.82)


def music_season_spring(length: float = 90.0) -> np.ndarray:
    return music_scene(length, 58.0, D_PENTA, 3111, lead="pluck", density=0.50, arp_every=8, drum_every=12, bells=(0.0, length * 0.5), bright=1.08)


def music_season_summer(length: float = 90.0) -> np.ndarray:
    return music_scene(length, 64.0, G_PENTA, 3112, lead="sheng", density=0.58, arp_every=6, drum_every=6, bells=(4.0,), bright=1.04)


def music_season_autumn(length: float = 90.0) -> np.ndarray:
    return music_scene(length, 52.0, A_PENTA, 3113, lead="pluck", density=0.46, arp_every=10, drum_every=8, bells=(1.0, length * 0.5), bright=0.78)


def music_season_winter(length: float = 90.0) -> np.ndarray:
    return music_scene(length, 40.0, D_MINOR_PENTA, 3114, lead="xiao", density=0.28, arp_every=0, drum_every=0, bells=(0.0, length * 0.4, length * 0.8), xiao_answer=False, bright=0.62)



SAMPLES = [
    {
        "id": "bgm-bianjing-theme",
        "file": "bgm/bgm-bianjing-theme.ogg",
        "title": "东京梦华（主题样片）",
        "type": "bgm",
        "length": 72.0,
        "tags": ["city-theme", "ensemble", "spring", "day"],
        "gain": 0.92,
        "priority": 10,
        "prompt": "Original instrumental theme for a Northern Song riverside city; guqin, xiao, guzheng, pipa, restrained frame drum; warm, graceful, no vocals, no modern beat.",
        "fn": music_theme,
    },
    {
        "id": "bgm-dawn",
        "file": "bgm/bgm-dawn.ogg",
        "title": "汴河春晓（清晨样片）",
        "type": "bgm",
        "length": 72.0,
        "tags": ["time:dawn", "spring", "calm"],
        "gain": 0.88,
        "priority": 30,
        "prompt": "Sparse original dawn music for a Song-era river city; guqin harmonics, xiao, distant bell, low drone; intimate and unhurried, no vocals.",
        "fn": music_dawn,
    },
    {
        "id": "forest-wind",
        "file": "ambience/forest/forest-wind.ogg",
        "title": "林间清风（森林样片）",
        "type": "ambience",
        "length": 60.0,
        "tags": ["region:forest", "spring", "day", "wind"],
        "gain": 0.9,
        "priority": 40,
        "prompt": "Seamless spring woodland ambience: wind through leaves, sparse distant birds, no music, no speech, gentle and spacious.",
        "fn": forest_loop,
    },
    {
        "id": "river-flow",
        "file": "ambience/river/river-flow.ogg",
        "title": "汴河水声（河岸样片）",
        "type": "ambience",
        "length": 60.0,
        "tags": ["region:river", "spring", "day", "water"],
        "gain": 0.9,
        "priority": 40,
        "prompt": "Seamless historic riverside ambience: flowing water, soft wooden oar strokes, faint dock murmur, no music, no speech, no engines.",
        "fn": river_loop,
    },
    {
        "id": "market-bed",
        "file": "ambience/market/market-bed.ogg",
        "title": "市井晨声（市集样片）",
        "type": "ambience",
        "length": 60.0,
        "tags": ["region:market", "spring", "day", "crowd"],
        "gain": 0.86,
        "priority": 40,
        "prompt": "Seamless Song-era market crowd bed: soft unintelligible conversation, stone footsteps, wooden cart creaks, distant vendor calls, no music, no clear speech.",
        "fn": market_loop,
    },
]

SAMPLES += [
    {"id": "bgm-day", "file": "bgm/bgm-day.ogg", "title": "汴京昼日", "type": "bgm", "length": 120.0,
     "tags": ["time:day", "spring", "city"], "gain": 0.90, "priority": 20,
     "prompt": "Original daylight music for a Northern Song river city; plucked guzheng, sheng, light frame drum, sunny and measured, no vocals.", "fn": music_day},
    {"id": "bgm-dusk", "file": "bgm/bgm-dusk.ogg", "title": "汴河暮色", "type": "bgm", "length": 120.0,
     "tags": ["time:dusk", "autumn", "city"], "gain": 0.88, "priority": 20,
     "prompt": "Original dusk music for a Song-era river city; xiao, guqin, distant bell, warm descending phrases, no vocals.", "fn": music_dusk},
    {"id": "bgm-night", "file": "bgm/bgm-night.ogg", "title": "东京夜话", "type": "bgm", "length": 120.0,
     "tags": ["time:night", "summer", "city"], "gain": 0.86, "priority": 20,
     "prompt": "Original night music for a Song-era city; sparse guqin, xiao, distant bells, low drone, intimate and nocturnal, no vocals.", "fn": music_night},
    {"id": "bgm-deepnight", "file": "bgm/bgm-deepnight.ogg", "title": "更深夜静", "type": "bgm", "length": 120.0,
     "tags": ["time:deepnight", "winter", "calm"], "gain": 0.82, "priority": 20,
     "prompt": "Original deep-night music for a sleeping Song city; long xiao tones, low drone, very sparse temple bell, no percussion.", "fn": music_deepnight},
    {"id": "bgm-newyear", "file": "bgm/bgm-newyear.ogg", "title": "元日迎春", "type": "bgm", "length": 120.0,
     "tags": ["festival:newyear", "winter", "celebration"], "gain": 0.92, "priority": 15,
     "prompt": "Original New Year festival music; sheng, plucked strings, frame drums and woodblock, joyful but historical, no vocals.", "fn": music_newyear},
    {"id": "bgm-lantern", "file": "bgm/bgm-lantern.ogg", "title": "上元灯月", "type": "bgm", "length": 120.0,
     "tags": ["festival:lantern", "spring", "night"], "gain": 0.90, "priority": 15,
     "prompt": "Original Lantern Festival music; guzheng, xiao, small bells and soft drums, luminous and lilting, no vocals.", "fn": music_lantern},
    {"id": "bgm-dragonboat", "file": "bgm/bgm-dragonboat.ogg", "title": "端午龙舟", "type": "bgm", "length": 120.0,
     "tags": ["festival:dragonboat", "summer", "river"], "gain": 0.92, "priority": 15,
     "prompt": "Original Dragon Boat festival music; strong frame-drum pulse, sheng calls, plucked strings, river race energy, no vocals.", "fn": music_dragonboat},
    {"id": "bgm-midautumn", "file": "bgm/bgm-midautumn.ogg", "title": "中秋望月", "type": "bgm", "length": 120.0,
     "tags": ["festival:midautumn", "autumn", "night"], "gain": 0.88, "priority": 15,
     "prompt": "Original Mid-Autumn music; xiao, guqin, distant bell and quiet drone, moonlit and restrained, no vocals.", "fn": music_midautumn},
    {"id": "bgm-season-spring", "file": "bgm/bgm-season-spring.ogg", "title": "春到汴京", "type": "bgm", "length": 90.0,
     "tags": ["season:spring", "day", "city"], "gain": 0.88, "priority": 25,
     "prompt": "Original spring variation; bright D-pentatonic plucks, sheng, light drum, fresh and open, no vocals.", "fn": music_season_spring},
    {"id": "bgm-season-summer", "file": "bgm/bgm-season-summer.ogg", "title": "夏荫长昼", "type": "bgm", "length": 90.0,
     "tags": ["season:summer", "day", "city"], "gain": 0.88, "priority": 25,
     "prompt": "Original summer variation; G-pentatonic sheng and plucks, steady frame drum, warm and shaded, no vocals.", "fn": music_season_summer},
    {"id": "bgm-season-autumn", "file": "bgm/bgm-season-autumn.ogg", "title": "秋声入巷", "type": "bgm", "length": 90.0,
     "tags": ["season:autumn", "day", "city"], "gain": 0.86, "priority": 25,
     "prompt": "Original autumn variation; A-pentatonic guqin and bell, slower phrases, dry and amber, no vocals.", "fn": music_season_autumn},
    {"id": "bgm-season-winter", "file": "bgm/bgm-season-winter.ogg", "title": "冬雪寒林", "type": "bgm", "length": 90.0,
     "tags": ["season:winter", "day", "calm"], "gain": 0.82, "priority": 25,
     "prompt": "Original winter variation; low D-minor-pentatonic drone, sparse xiao and bell, cold and still, no percussion.", "fn": music_season_winter},
]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="comma separated ids")
    args = parser.parse_args()
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    PUBLIC.mkdir(parents=True, exist_ok=True)
    MASTERS.mkdir(parents=True, exist_ok=True)
    manifest = {"version": "0.1.0", "basePath": "audio", "generatedAt": "2026-11-30T00:00:00Z", "assets": []}
    for item in SAMPLES:
        if only and item["id"] not in only:
            continue
        print("render", item["id"], flush=True)
        audio = item["fn"](item["length"])
        # Guard against any DC or supersonic fizz before the master.
        audio = filter_audio(audio, "highpass", 28.0)
        audio = filter_audio(audio, "lowpass", 18500.0)
        audio = normalize(soft_limit(audio, 0.94), -1.0)
        frames = np.ascontiguousarray(audio.T, dtype=np.float32)
        wav_path = MASTERS / (item["id"] + ".wav")
        ogg_path = PUBLIC / item["file"]
        ogg_path.parent.mkdir(parents=True, exist_ok=True)
        sf.write(wav_path, frames, SR, subtype="PCM_24")
        # Long Vorbis writes fail in libsndfile's one-shot writer; stream blocks.
        with sf.SoundFile(ogg_path, "w", samplerate=SR, channels=2, format="OGG", subtype="VORBIS") as dst:
            for i in range(0, len(frames), 65536):
                dst.write(frames[i:i + 65536])
        info = sf.info(ogg_path)
        manifest["assets"].append({
            "id": item["id"],
            "path": item["file"],
            "type": item["type"],
            "tags": item["tags"],
            "duration": round(info.frames / info.samplerate, 3),
            "loopStart": 0.0,
            "loopEnd": round(info.frames / info.samplerate, 3),
            "gain": item["gain"],
            "priority": item["priority"],
            "cooldown": 0,
            "license": "original-procedural",
            "source": "local-numpy-synthesis",
            "prompt": item["prompt"],
            "title": item["title"],
            "sha256": sha256(ogg_path),
            "version": "0.1.0",
        })
        print("  ", wav_path.stat().st_size, ogg_path.stat().st_size, "peak", round(peak_db(frames), 1), "rms", round(rms_db(frames), 1), flush=True)
    manifest_path = PUBLIC / "audio-manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("manifest", manifest_path, manifest_path.stat().st_size, flush=True)


if __name__ == "__main__":
    main()
