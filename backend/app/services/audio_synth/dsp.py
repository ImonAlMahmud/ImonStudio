"""Small numpy DSP toolkit used to synthesize the SFX library and BGM (100% original, license-free)."""
from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

SR = 48000
TAU = 2.0 * np.pi


def tvec(dur: float) -> np.ndarray:
    return np.arange(int(round(dur * SR))) / SR


def env_exp(dur: float, attack: float = 0.003, decay: float = 0.1) -> np.ndarray:
    x = tvec(dur)
    return np.minimum(x / max(attack, 1e-4), 1.0) * np.exp(-x / max(decay, 1e-4))


def env_swell(dur: float, peak: float = 0.5, power: float = 2.0) -> np.ndarray:
    """Rises to a peak (fraction of duration) then falls: bell-like whoosh envelope."""
    x = np.linspace(0, 1, int(round(dur * SR)), endpoint=False)
    up = np.clip(x / peak, 0, 1) ** power
    dn = np.clip((1 - x) / (1 - peak), 0, 1) ** power
    return np.where(x < peak, up, dn)


def sine(freq, dur: float, phase: float = 0.0) -> np.ndarray:
    n = int(round(dur * SR))
    f = np.full(n, float(freq)) if np.isscalar(freq) else np.asarray(freq, dtype=float)
    return np.sin(phase + np.cumsum(TAU * f / SR))


def sweep(f0: float, f1: float, dur: float, curve: str = "exp") -> np.ndarray:
    n = int(round(dur * SR))
    if curve == "exp":
        return f0 * (f1 / f0) ** (np.arange(n) / max(n - 1, 1))
    return np.linspace(f0, f1, n)


def saw(freq, dur: float, harmonics: int = 12) -> np.ndarray:
    n = int(round(dur * SR))
    f = np.full(n, float(freq)) if np.isscalar(freq) else np.asarray(freq, dtype=float)
    ph = np.cumsum(TAU * f / SR)
    out = np.zeros(n)
    for k in range(1, harmonics + 1):
        out += np.sin(k * ph) / k
    return out * (2 / np.pi)


def noise(dur: float, rng: np.random.Generator) -> np.ndarray:
    return rng.uniform(-1, 1, int(round(dur * SR)))


def lp_static(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = 1.0 / np.sqrt(1.0 + (f / max(fc, 1.0)) ** (2 * order))
    return np.fft.irfft(X * g, n)


def hp_static(x: np.ndarray, fc: float, order: int = 2) -> np.ndarray:
    n = len(x)
    if n == 0:
        return x
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    r = (np.maximum(f, 1e-3) / max(fc, 1.0)) ** (2 * order)
    g = np.sqrt(r / (1.0 + r))
    return np.fft.irfft(X * g, n)


def svf_bandpass(x: np.ndarray, fc, q: float = 0.25) -> np.ndarray:
    """Time-varying resonant band-pass (state variable filter). q: damping (smaller = more resonant)."""
    n = len(x)
    fc_arr = np.full(n, float(fc)) if np.isscalar(fc) else np.asarray(fc, dtype=float)
    fc_arr = np.clip(fc_arr, 30, SR / 6.5)
    f = (2.0 * np.sin(np.pi * fc_arr / SR)).tolist()
    xs = x.tolist()
    out = [0.0] * n
    low = band = 0.0
    for i in range(n):
        low += f[i] * band
        high = xs[i] - low - q * band
        band += f[i] * high
        out[i] = band
    y = np.asarray(out)
    peak = np.max(np.abs(y)) or 1.0
    return y / peak


def reverb(x: np.ndarray, rt60: float, mix: float, rng: np.random.Generator, predelay: float = 0.012,
           damp: float = 6000.0) -> np.ndarray:
    """Stereo convolution reverb from synthetic decaying noise. Returns (n, 2)."""
    n = len(x)
    ir_len = int(rt60 * SR)
    t = np.arange(ir_len) / SR
    chans = []
    for _ in range(2):
        ir = rng.uniform(-1, 1, ir_len) * np.exp(-t * 6.9 / max(rt60, 0.05))
        ir = lp_static(ir, damp, 1)
        pd = int(predelay * SR)
        ir = np.concatenate([np.zeros(pd), ir])
        size = n + len(ir) - 1
        nfft = 1 << (size - 1).bit_length()
        wet = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(ir, nfft), nfft)[:size]
        wet /= (np.sqrt(np.sum(ir ** 2)) + 1e-9)
        chans.append(wet)
    total = max(len(chans[0]), n)
    out = np.zeros((total, 2))
    dry = np.zeros(total)
    dry[:n] = x
    for c in range(2):
        out[: len(chans[c]), c] = chans[c] * mix
        out[:, c] += dry * (1.0 - mix * 0.5)
    return out


def to_stereo(x: np.ndarray, pan=0.0) -> np.ndarray:
    """pan: scalar or array in [-1, 1]."""
    p = np.asarray(pan, dtype=float)
    ang = (p + 1.0) * np.pi / 4.0
    return np.stack([x * np.cos(ang), x * np.sin(ang)], axis=1)


def fade(x: np.ndarray, fin: float = 0.002, fout: float = 0.02) -> np.ndarray:
    n = len(x)
    a = min(int(fin * SR), n // 2)
    b = min(int(fout * SR), n // 2)
    y = x.copy()
    if a > 0:
        y[:a] *= (np.linspace(0, 1, a) if y.ndim == 1 else np.linspace(0, 1, a)[:, None])
    if b > 0:
        y[-b:] *= (np.linspace(1, 0, b) if y.ndim == 1 else np.linspace(1, 0, b)[:, None])
    return y


def trim_tail(x: np.ndarray, thresh_db: float = -60.0) -> np.ndarray:
    a = np.abs(x if x.ndim == 1 else x.max(axis=1))
    lim = np.max(a) * 10 ** (thresh_db / 20.0)
    idx = np.where(a > lim)[0]
    return x[: idx[-1] + 1] if len(idx) else x


def normalize(x: np.ndarray, peak_db: float = -6.0) -> np.ndarray:
    p = np.max(np.abs(x)) or 1.0
    return x * (10 ** (peak_db / 20.0) / p)


def write_wav(path: str | Path, x: np.ndarray) -> float:
    """Write 16-bit stereo WAV at 48 kHz. Returns duration in seconds."""
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = np.nan_to_num(x)
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return len(x) / SR


def midi_hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12.0)
