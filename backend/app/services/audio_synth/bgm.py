"""Procedural, video-friendly BGM generator (no AI model, no downloads, license-free).

python -m app.services.audio_synth.bgm --preset airy_corporate --duration 30 --seed 1 --out out.wav

Layers: pad (detuned saw, low-passed), pluck/bell arpeggio, bass, soft drums, all sidechain-pumped
and reverbed.  Output always ends cleanly at exactly `duration` seconds (outro + tail) so it fits any video.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .dsp import (SR, tvec, env_exp, sine, sweep, saw, noise, lp_static, hp_static, reverb, to_stereo,
                  normalize, write_wav, midi_hz, svf_bandpass)

MAJOR = [0, 2, 4, 5, 7, 9, 11]
MINOR = [0, 2, 3, 5, 7, 8, 10]


@dataclass
class Preset:
    label: str
    bpm: int
    root: int                      # MIDI root (e.g. 57 = A3)
    scale: list
    prog: list                     # chord degrees (0-based), one chord per bar
    arp: str                       # "bell" | "pluck" | "piano" | "none"
    arp_div: int                   # notes per beat
    arp_pattern: list              # chord-tone indices
    pad_cut: float
    pad_gain: float = 0.5
    bass: str = "sub"              # "sub" | "pulse" | "none"
    drums: str = "soft"            # "soft" | "four" | "pulse" | "none"
    rev: float = 1.6
    swing: float = 0.0
    look: str = "light"
    arp_gain: float = 0.45
    drum_gain: float = 0.5
    tags: list = field(default_factory=list)


PRESETS = {
    "airy_corporate": Preset("Airy Corporate", 100, 57, MAJOR, [0, 4, 5, 3], "bell", 2, [0, 1, 2, 1, 3, 2, 1, 2],
                             2600, 0.5, "sub", "soft", 1.8, 0.0, "light", 0.42, 0.42, ["promo", "saas", "bright"]),
    "cinematic_pulse": Preset("Cinematic Pulse", 92, 45, MINOR, [0, 5, 2, 6], "bell", 2, [0, 2, 1, 2],
                              1500, 0.6, "pulse", "pulse", 2.4, 0.0, "dark", 0.28, 0.55, ["launch", "dark", "tension"]),
    "upbeat_tech": Preset("Upbeat Tech", 120, 52, MAJOR, [0, 5, 3, 4], "pluck", 4, [0, 1, 2, 3, 2, 1, 2, 1, 0, 1, 2, 4, 2, 1, 3, 2],
                          3200, 0.38, "pulse", "four", 1.2, 0.0, "light", 0.4, 0.5, ["tech", "energetic", "promo"]),
    "calm_tutorial": Preset("Calm Tutorial", 76, 55, MAJOR, [0, 2, 3, 4], "piano", 1, [0, 2, 1, 3],
                            1800, 0.45, "sub", "none", 2.0, 0.0, "light", 0.35, 0.0, ["tutorial", "calm", "bed"]),
    "emotional": Preset("Emotional", 70, 57, MINOR, [5, 3, 0, 4], "piano", 2, [0, 1, 2, 1, 3, 2, 1, 2],
                        1700, 0.55, "sub", "none", 2.6, 0.0, "dark", 0.4, 0.0, ["story", "emotional", "explainer"]),
}


def _chord(p: Preset, deg: int, octave_shift: int = 0, seventh: bool = False) -> list:
    sc = p.scale
    notes = []
    for k in ([0, 2, 4, 6] if seventh else [0, 2, 4]):
        idx = deg + k
        oct_, i = divmod(idx, 7)
        notes.append(p.root + sc[i] + 12 * oct_ + 12 * octave_shift)
    return notes


def _place(buf: np.ndarray, sig: np.ndarray, at: float, gain: float = 1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def _pad_note(freqs, dur, cut, rng):
    n = int(round(dur * SR))
    y = np.zeros(n)
    for f in freqs:
        for det in (-0.07, 0.0, 0.07):
            y += saw(f * 2 ** (det / 12), dur, 6) * 0.2
    y = lp_static(y, cut, 2)
    a = np.minimum(tvec(dur) / min(1.4, dur * 0.35), 1.0)
    r = np.minimum((dur - tvec(dur)) / min(1.2, dur * 0.3), 1.0)
    return y * a * np.clip(r, 0, 1)


def _bell(f, dur):
    y = np.zeros(int(round(dur * SR)))
    for ratio, amp, dec in ((1, 1, 0.55), (2.0, 0.35, 0.35), (3.01, 0.18, 0.2), (4.2, 0.08, 0.12)):
        y += amp * sine(f * ratio, dur) * env_exp(dur, 0.003, dec)
    return y


def _pluck(f, dur):
    y = np.zeros(int(round(dur * SR)))
    for k, amp in enumerate((1, 0.5, 0.3, 0.2, 0.12), start=1):
        y += amp * sine(f * k, dur) * env_exp(dur, 0.002, 0.18 / k ** 0.5)
    return lp_static(y, 5000)


def _piano(f, dur):
    y = np.zeros(int(round(dur * SR)))
    for k, (amp, dec) in enumerate(((1, 0.9), (0.5, 0.6), (0.3, 0.4), (0.15, 0.25), (0.08, 0.15), (0.04, 0.1)), start=1):
        y += amp * sine(f * k * (1 + 0.0004 * k * k), dur) * env_exp(dur, 0.003, dec)
    hammer = lp_static(noise(0.02, np.random.default_rng(int(f))), 3000) * env_exp(0.02, 0.0005, 0.005)
    y[: len(hammer)] += hammer * 0.2
    return lp_static(y, 4500)


def _kick(look, soft=False):
    d = 0.35
    y = sine(sweep(120 if not soft else 95, 45, d), d) * env_exp(d, 0.002, 0.11)
    return y * (0.8 if soft else 1.0)


def _hat(rng, d=0.05, gain=1.0):
    return hp_static(noise(d, rng), 7000) * env_exp(d, 0.0005, d / 3) * gain


def _clap(rng):
    d = 0.18
    n = svf_bandpass(noise(d, rng), 1500, 0.8)
    e = env_exp(d, 0.001, 0.05)
    for off in (0.012, 0.024):
        e[int(off * SR):] += env_exp(d - off, 0.001, 0.05) * 0.8
    return n * e


def generate_bgm(preset: str = "airy_corporate", duration: float = 30.0, seed: int = 1, bpm: int | None = None) -> np.ndarray:
    p = PRESETS[preset]
    rng = np.random.default_rng(seed)
    bpm = bpm or p.bpm
    spb = 60.0 / bpm
    bar = spb * 4
    tail = 2.5
    body = max(4.0, duration - tail)
    bars = max(2, int(round(body / bar)))
    total = int((bars * bar + tail) * SR)
    # stretch tempo slightly so bars*bar fits body exactly
    spb = (body / bars) / 4.0
    bar = spb * 4

    pad = np.zeros(total)
    mel = np.zeros(total)
    bass = np.zeros(total)
    drums = np.zeros(total)
    kick_times = []

    for b in range(bars):
        t0 = b * bar
        deg = p.prog[b % len(p.prog)]
        chord = _chord(p, deg)
        last = b == bars - 1
        # pad
        pd = bar + (tail if last else 0.6)
        _place(pad, _pad_note([midi_hz(m) for m in chord + [chord[0] + 12]], pd, p.pad_cut, rng), t0, p.pad_gain)
        # bass
        if p.bass != "none":
            root = midi_hz(chord[0] - 24)
            if p.bass == "sub":
                bd = bar + (1.5 if last else 0.0)
                _place(bass, sine(root, bd) * env_exp(bd, 0.02, bar * 0.9 if not last else 2.0), t0, 0.55)
            else:
                for e in range(8):
                    if last and e > 0:
                        break
                    d = spb * 0.5 if not last else tail
                    s = lp_static(saw(root, d, 5), 500) * env_exp(d, 0.004, 0.2 if not last else 1.5)
                    _place(bass, s, t0 + e * spb * 0.5, 0.5)
        # arpeggio / melody
        intro = b < 2
        if p.arp != "none" and not (last and False):
            tones = chord + [chord[0] + 12, chord[1] + 12, chord[2] + 12]
            steps = int(4 * p.arp_div)
            step = spb / p.arp_div
            for s in range(steps):
                if last and s > 0:
                    break
                if p.arp_div == 1 and rng.random() < 0.0:
                    continue
                idx = p.arp_pattern[(b * steps + s) % len(p.arp_pattern)]
                m = tones[idx % len(tones)] + (12 if p.arp in ("bell", "pluck") else 0)
                f = midi_hz(m)
                sw = step * p.swing if s % 2 else 0.0
                vel = (0.7 + 0.3 * rng.random()) * (0.55 if intro else 1.0)
                d = 1.2 if p.arp in ("bell", "piano") else 0.5
                if last:
                    d = tail
                sig = _bell(f, d) if p.arp == "bell" else (_pluck(f, d) if p.arp == "pluck" else _piano(f, d))
                _place(mel, sig, t0 + s * step + sw, vel * p.arp_gain)
        # drums
        if p.drums != "none" and 2 <= b < bars - 1:
            full = b >= 4 or bars <= 6
            for beat in range(4):
                tb = t0 + beat * spb
                if p.drums == "four" or (p.drums == "soft" and beat in (0, 2)) or (p.drums == "pulse" and beat in (0, 2)):
                    if full or beat == 0:
                        _place(drums, _kick(p.look, p.drums == "soft"), tb, p.drum_gain)
                        kick_times.append(tb)
                if p.drums in ("four", "soft") and full:
                    _place(drums, _hat(rng, 0.05, 0.35), tb + spb * 0.5, p.drum_gain)
                if p.drums == "four" and beat in (1, 3) and full:
                    _place(drums, _clap(rng), tb, p.drum_gain * 0.45)
                if p.drums == "soft" and full:
                    _place(drums, _hat(rng, 0.03, 0.18), tb + spb * 0.25, p.drum_gain)
                    _place(drums, _hat(rng, 0.03, 0.18), tb + spb * 0.75, p.drum_gain)
                if p.drums == "pulse" and full:
                    _place(drums, _hat(rng, 0.04, 0.3), tb + spb * 0.5, p.drum_gain)
            if p.drums == "pulse" and full:
                _place(drums, _clap(rng), t0 + spb * 3, p.drum_gain * 0.4)

    # sidechain pump on pad / bass from kicks
    duck = np.ones(total)
    for kt in kick_times:
        i = int(kt * SR)
        d = int(0.28 * SR)
        curve = 1 - 0.38 * np.exp(-np.arange(min(d, total - i)) / (0.09 * SR))
        duck[i: i + len(curve)] = np.minimum(duck[i: i + len(curve)], curve)
    pad *= duck
    bass *= duck

    mel_rev = reverb(mel, p.rev, 0.45, rng)
    pad_rev = reverb(pad, p.rev * 1.2, 0.35, rng)
    n = max(len(mel_rev), len(pad_rev), total)
    out = np.zeros((n, 2))
    out[: len(mel_rev)] += mel_rev
    out[: len(pad_rev)] += pad_rev
    out[:total] += to_stereo(bass, 0) + to_stereo(drums, 0) * 1.0
    out = out[: int(duration * SR)] if len(out) >= int(duration * SR) else np.pad(out, ((0, int(duration * SR) - len(out)), (0, 0)))
    # global fades: gentle intro, clean outro
    fi = int(0.5 * SR); fo = int(1.6 * SR)
    out[:fi] *= np.linspace(0, 1, fi)[:, None]
    out[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 1.5
    out = hp_static(out[:, 0], 28), hp_static(out[:, 1], 28)
    out = np.stack(out, axis=1)
    # soft saturation then loudness: BGM is meant to sit low under voice
    out = np.tanh(out * 1.4) / np.tanh(1.4)
    return normalize(out, -14.0)


def build_samples(out_dir: Path, duration: float = 24.0) -> list:
    meta = []
    for name, p in PRESETS.items():
        path = out_dir / f"{name}.wav"
        write_wav(path, generate_bgm(name, duration, seed=7))
        meta.append({"id": name, "label": p.label, "bpm": p.bpm, "look": p.look, "tags": p.tags, "file": f"{name}.wav"})
    return meta


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preset", default="airy_corporate", choices=list(PRESETS))
    ap.add_argument("--duration", type=float, default=30.0)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--bpm", type=int, default=None)
    ap.add_argument("--out", default=None)
    ap.add_argument("--samples", default=None, help="generate all presets into this folder")
    a = ap.parse_args()
    if a.samples:
        import json
        meta = build_samples(Path(a.samples), a.duration)
        (Path(a.samples) / "manifest.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        print("samples ->", a.samples)
    else:
        write_wav(a.out or f"{a.preset}.wav", generate_bgm(a.preset, a.duration, a.seed, a.bpm))
        print("done")

