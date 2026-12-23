"""Procedural SFX library generator.  `python -m app.services.audio_synth.sfx --out ../assets/sfx`

Every sound is synthesized from scratch (sine/noise/filters) => original, CC0-style, no licensing issues.
Two looks: "light" (glassy, airy, short) and "dark" (deep, sub-heavy, longer tails).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .dsp import (SR, tvec, env_exp, env_swell, sine, sweep, saw, noise, lp_static, hp_static, svf_bandpass,
                  reverb, to_stereo, fade, trim_tail, normalize, write_wav, midi_hz)

LOOKS = ("light", "dark")


def _pad(*parts: np.ndarray) -> np.ndarray:
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[: len(p)] += p
    return out


def _mix_at(base: np.ndarray, sig: np.ndarray, at: float) -> np.ndarray:
    i = int(at * SR)
    n = max(len(base), i + len(sig))
    out = np.zeros(n)
    out[: len(base)] += base
    out[i: i + len(sig)] += sig
    return out


def _bell(freq: float, dur: float, decay: float, bright: float = 1.0) -> np.ndarray:
    parts = [(1.0, 1.0), (2.76, 0.45 * bright), (5.4, 0.2 * bright), (8.93, 0.08 * bright)]
    out = np.zeros(int(dur * SR))
    for ratio, amp in parts:
        out += amp * sine(freq * ratio, dur) * env_exp(dur, 0.002, decay / (1 + 0.6 * (ratio - 1)))
    return out


# ---------------------------------------------------------------- Transition
def whoosh_soft(look, rng):
    dur = 0.75 if look == "light" else 0.95
    lo, hi = (500, 3200) if look == "light" else (180, 1500)
    x = noise(dur, rng)
    n = len(x)
    p = np.linspace(0, 1, n)
    fc = lo * (hi / lo) ** (np.sin(np.pi * p) ** 0.8)
    y = svf_bandpass(x, fc, 0.35) * env_swell(dur, 0.42, 1.8)
    if look == "dark":
        y += 0.35 * lp_static(noise(dur, rng), 260) * env_swell(dur, 0.45, 2.0)
    return to_stereo(y, np.linspace(-0.5, 0.5, n))


def whoosh_fast(look, rng):
    dur = 0.38
    lo, hi = (900, 7000) if look == "light" else (400, 4200)
    x = noise(dur, rng)
    fc = sweep(lo, hi, dur)
    y = svf_bandpass(x, fc, 0.3) * env_swell(dur, 0.7, 1.6)
    return to_stereo(y, np.linspace(-0.7, 0.7, len(y)))


def swoosh_air(look, rng):
    dur = 0.55
    x = hp_static(noise(dur, rng), 1800 if look == "light" else 900)
    y = lp_static(x, 9000 if look == "light" else 5000) * env_swell(dur, 0.35, 2.2)
    return to_stereo(y, np.linspace(0.6, -0.6, len(y)))


def light_sweep(look, rng):
    dur = 0.9
    f = sweep(500, 4200, dur) if look == "light" else sweep(220, 2200, dur)
    tone = sine(f, dur) * 0.5 + sine(f * 2.01, dur) * 0.25
    air = svf_bandpass(noise(dur, rng), f * 1.5, 0.3) * 0.7
    y = (tone + air) * env_swell(dur, 0.6, 2.0)
    return reverb(y, 0.6, 0.35, rng)


def push_slide(look, rng):
    dur = 0.5
    x = svf_bandpass(noise(dur, rng), sweep(300, 1800, dur), 0.4) * env_swell(dur, 0.3, 1.5)
    thump = sine(sweep(140, 60, 0.18), 0.18) * env_exp(0.18, 0.002, 0.06) * (0.9 if look == "dark" else 0.4)
    y = _mix_at(x, thump, 0.02)
    return to_stereo(y, np.linspace(-0.4, 0.4, len(y)))


def zoom_through(look, rng):
    dur = 1.0
    x = noise(dur, rng)
    p = np.linspace(0, 1, len(x))
    fc = 350 * (6000 / 350) ** (1 - np.abs(2 * p - 1) ** 1.5) if look == "light" else 200 * (3500 / 200) ** (1 - np.abs(2 * p - 1) ** 1.5)
    y = svf_bandpass(x, fc, 0.3) * env_swell(dur, 0.5, 1.4)
    return reverb(y, 0.5, 0.25, rng)


def glitch_cut(look, rng):
    parts = []
    for i in range(7):
        d = rng.uniform(0.012, 0.04)
        seg = noise(d, rng) if rng.random() < 0.5 else sine(rng.uniform(300, 3000), d)
        seg = np.round(seg * 6) / 6  # bit crush
        parts.append(seg * env_exp(d, 0.001, d))
        parts.append(np.zeros(int(rng.uniform(0.005, 0.03) * SR)))
    y = np.concatenate(parts)
    if look == "dark":
        y = lp_static(y, 3500)
    return to_stereo(y, rng.uniform(-0.3, 0.3))


# ---------------------------------------------------------------- UI
def pop(look, rng):
    f0, f1, dec = (950, 320, 0.06) if look == "light" else (520, 150, 0.09)
    f0 *= rng.uniform(0.93, 1.07)
    d = 0.2
    y = sine(sweep(f0, f1, d), d) * env_exp(d, 0.002, dec)
    return to_stereo(y, rng.uniform(-0.1, 0.1))


def pop_small(look, rng):
    f0 = (1500 if look == "light" else 800) * rng.uniform(0.94, 1.06)
    d = 0.12
    y = sine(sweep(f0, f0 * 0.4, d), d) * env_exp(d, 0.001, 0.035)
    return to_stereo(y, 0)


def click(look, rng):
    d = 0.05
    n = hp_static(noise(d, rng), 2500) * env_exp(d, 0.0005, 0.004)
    t = sine((2200 if look == "light" else 1300) * rng.uniform(0.95, 1.05), d) * env_exp(d, 0.0005, 0.012)
    return to_stereo(0.6 * n + 0.6 * t, 0)


def tap(look, rng):
    d = 0.12
    y = sine(sweep(260, 120, d), d) * env_exp(d, 0.001, 0.03) + 0.4 * lp_static(noise(d, rng), 1500) * env_exp(d, 0.0005, 0.01)
    if look == "light":
        y = hp_static(y, 150)
    return to_stereo(y, 0)


def toggle_on(look, rng):
    a = _bell(1300 if look == "light" else 800, 0.12, 0.03, 0.2)
    b = _bell(1950 if look == "light" else 1200, 0.2, 0.05, 0.2)
    return to_stereo(_mix_at(a, b, 0.06), 0)


def toggle_off(look, rng):
    a = _bell(1950 if look == "light" else 1200, 0.12, 0.03, 0.2)
    b = _bell(1300 if look == "light" else 800, 0.2, 0.05, 0.2)
    return to_stereo(_mix_at(a, b, 0.06), 0)


def cursor_move(look, rng):
    d = 0.16
    y = svf_bandpass(noise(d, rng), sweep(1500, 3500, d), 0.5) * env_swell(d, 0.5, 1.5) * 0.4
    return to_stereo(y, np.linspace(-0.2, 0.2, len(y)))


def tick(look, rng):
    d = 0.04
    f = (3200 if look == "light" else 1800) * rng.uniform(0.95, 1.05)
    return to_stereo(sine(f, d) * env_exp(d, 0.0005, 0.007), 0)


def type_key(look, rng):
    d = 0.06
    c = svf_bandpass(noise(d, rng), 2500, 0.6) * env_exp(d, 0.0005, 0.006)
    th = sine(sweep(220, 110, d), d) * env_exp(d, 0.0005, 0.02)
    return to_stereo(0.7 * c + 0.5 * th, rng.uniform(-0.15, 0.15))


# ---------------------------------------------------------------- Notification
def ding(look, rng):
    f = (1568 if look == "light" else 784) * rng.uniform(0.99, 1.01)
    y = _bell(f, 1.4, 0.35, 1.0 if look == "light" else 0.6)
    return reverb(y, 0.9, 0.25, rng)


def chime_success(look, rng):
    base = 72 if look == "light" else 60
    y = np.zeros(1)
    for i, semi in enumerate([0, 4, 7, 12]):
        y = _mix_at(y, _bell(midi_hz(base + semi), 1.2, 0.3, 0.8), i * 0.09)
    return reverb(y, 1.1, 0.3, rng)


def chime_soft(look, rng):
    f = midi_hz(79 if look == "light" else 67)
    y = sine(f, 1.5) * env_exp(1.5, 0.01, 0.4) + 0.3 * sine(f * 2, 1.5) * env_exp(1.5, 0.01, 0.25)
    return reverb(y, 1.3, 0.35, rng)


def error_buzz(look, rng):
    d = 0.14
    one = lp_static(saw(150 if look == "dark" else 190, d, 10), 1400) * env_exp(d, 0.003, 0.09)
    y = _mix_at(one, one, 0.17)
    return to_stereo(y, 0)


def message_in(look, rng):
    f = midi_hz(88 if look == "light" else 76)
    y = _mix_at(_bell(f, 0.4, 0.07, 0.5), _bell(f * 1.335, 0.7, 0.12, 0.5), 0.09)
    return reverb(y, 0.6, 0.2, rng)


# ---------------------------------------------------------------- Emphasis
def impact_soft(look, rng):
    d = 0.9 if look == "light" else 1.3
    body = sine(sweep(110 if look == "light" else 80, 42, d), d) * env_exp(d, 0.002, 0.18)
    thud = lp_static(noise(0.2, rng), 700) * env_exp(0.2, 0.001, 0.04)
    y = _pad(body, thud)
    return reverb(y, 0.9 if look == "light" else 1.5, 0.3, rng)


def impact_deep(look, rng):
    d = 1.6
    sub = sine(sweep(70, 28, d), d) * env_exp(d, 0.002, 0.4)
    crack = lp_static(noise(0.35, rng), 1200) * env_exp(0.35, 0.001, 0.08)
    mid = sine(sweep(180, 70, 0.4), 0.4) * env_exp(0.4, 0.001, 0.1) * 0.6
    y = _pad(sub, crack, mid)
    return reverb(y, 1.8, 0.35, rng)


def _riser(look, rng, dur):
    x = noise(dur, rng)
    lo, hi = (400, 9000) if look == "light" else (120, 5000)
    fc = sweep(lo, hi, dur)
    n = svf_bandpass(x, fc, 0.3)
    tone = sine(sweep(lo * 0.6, hi * 0.15, dur), dur) * 0.4
    p = np.linspace(0, 1, len(n)) ** 2.2
    y = (n * 0.9 + tone) * p
    y = fade(y, 0.01, 0.03)
    return to_stereo(y, np.linspace(-0.3, 0.3, len(y)))


def riser_2(look, rng): return _riser(look, rng, 2.0)
def riser_4(look, rng): return _riser(look, rng, 4.0)
def riser_6(look, rng): return _riser(look, rng, 6.0)


def sparkle(look, rng):
    y = np.zeros(1)
    for i in range(14):
        f = rng.uniform(3500, 9000) if look == "light" else rng.uniform(2000, 6000)
        d = 0.12
        y = _mix_at(y, sine(f, d) * env_exp(d, 0.001, 0.03) * rng.uniform(0.4, 1.0), rng.uniform(0, 0.55))
    return reverb(y, 0.9, 0.35, rng)


def shimmer(look, rng):
    d = 1.6
    base = 1400 if look == "light" else 700
    y = np.zeros(int(d * SR))
    for k, r in enumerate([1, 1.5, 2, 3, 4.01]):
        y += sine(base * r * rng.uniform(0.998, 1.002), d) / (k + 1)
    y *= (0.65 + 0.35 * np.sin(TAU_ * 7 * tvec(d))) * env_swell(d, 0.45, 1.6)
    return reverb(y, 1.0, 0.3, rng)


TAU_ = 2 * np.pi


def boom_sub(look, rng):
    d = 2.0
    y = sine(sweep(60, 32, d), d) * env_exp(d, 0.004, 0.55)
    return to_stereo(lp_static(y, 200), 0)


# ---------------------------------------------------------------- Data
def counter_tick(look, rng):
    d = 0.03
    f = (2600 if look == "light" else 1500) * rng.uniform(0.96, 1.04)
    return to_stereo(sine(f, d) * env_exp(d, 0.0003, 0.005) + 0.2 * hp_static(noise(d, rng), 4000) * env_exp(d, 0.0003, 0.003), 0)


def stat_hit(look, rng):
    a = impact_soft(look, rng)
    b = _bell(midi_hz(84 if look == "light" else 72), 0.8, 0.2, 0.6)
    b2 = np.zeros((len(b), 2)); b2[:, 0] = b * 0.5; b2[:, 1] = b * 0.5
    n = max(len(a), len(b2) + int(0.05 * SR))
    out = np.zeros((n, 2)); out[: len(a)] += a; out[int(0.05 * SR): int(0.05 * SR) + len(b2)] += b2
    return out


def progress_fill(look, rng):
    d = 1.0
    f = sweep(300, 1100, d, "lin") if look == "light" else sweep(160, 600, d, "lin")
    y = sine(f, d) * 0.5 * env_swell(d, 0.9, 1.0) + svf_bandpass(noise(d, rng), f * 2, 0.5) * 0.2
    return to_stereo(fade(y, 0.02, 0.05), 0)


# ---------------------------------------------------------------- Ambient
def air_pad_swell(look, rng):
    d = 3.0
    root = 57 if look == "light" else 45
    y = np.zeros(int(d * SR))
    for semi in (0, 7, 12, 16 if look == "light" else 15):
        y += lp_static(saw(midi_hz(root + semi) * rng.uniform(0.998, 1.002), d, 8), 1800 if look == "light" else 900)
    y *= env_swell(d, 0.55, 1.6)
    return reverb(y, 1.8, 0.35, rng)


def tail_reverb(look, rng):
    d = 0.1
    y = hp_static(noise(d, rng), 600) * env_exp(d, 0.001, 0.015)
    return reverb(y, 2.2 if look == "dark" else 1.6, 0.9, rng)


# id -> (function, category, tags, variations)
CATALOG = {
    "whoosh_soft": (whoosh_soft, "transition", ["transition", "slide", "fade"], 3),
    "whoosh_fast": (whoosh_fast, "transition", ["transition", "quick", "wipe"], 3),
    "swoosh_air": (swoosh_air, "transition", ["transition", "airy", "element"], 3),
    "light_sweep": (light_sweep, "transition", ["transition", "shine", "reveal"], 2),
    "push_slide": (push_slide, "transition", ["transition", "push", "slide"], 3),
    "zoom_through": (zoom_through, "transition", ["transition", "zoom"], 2),
    "glitch_cut": (glitch_cut, "transition", ["transition", "glitch", "tech"], 3),
    "pop": (pop, "ui", ["entrance", "card", "chip"], 3),
    "pop_small": (pop_small, "ui", ["entrance", "icon", "small"], 3),
    "click": (click, "ui", ["click", "button", "cursor"], 3),
    "tap": (tap, "ui", ["tap", "mobile"], 3),
    "toggle_on": (toggle_on, "ui", ["toggle", "on", "switch"], 2),
    "toggle_off": (toggle_off, "ui", ["toggle", "off", "switch"], 2),
    "cursor_move": (cursor_move, "ui", ["cursor", "move"], 3),
    "tick": (tick, "ui", ["tick", "text"], 3),
    "type_key": (type_key, "ui", ["typing", "keyboard"], 4),
    "ding": (ding, "notification", ["notification", "bell"], 2),
    "chime_success": (chime_success, "notification", ["success", "check", "complete"], 2),
    "chime_soft": (chime_soft, "notification", ["soft", "info"], 2),
    "error_buzz": (error_buzz, "notification", ["error", "warning"], 2),
    "message_in": (message_in, "notification", ["message", "chat"], 2),
    "impact_soft": (impact_soft, "emphasis", ["hit", "title", "reveal"], 2),
    "impact_deep": (impact_deep, "emphasis", ["hit", "cta", "logo"], 2),
    "riser_2": (riser_2, "emphasis", ["riser", "build", "2s"], 1),
    "riser_4": (riser_4, "emphasis", ["riser", "build", "4s"], 1),
    "riser_6": (riser_6, "emphasis", ["riser", "build", "6s"], 1),
    "sparkle": (sparkle, "emphasis", ["sparkle", "magic", "highlight"], 3),
    "shimmer": (shimmer, "emphasis", ["shimmer", "glow"], 2),
    "boom_sub": (boom_sub, "emphasis", ["sub", "bass", "boom"], 1),
    "counter_tick": (counter_tick, "data", ["counter", "number"], 3),
    "stat_hit": (stat_hit, "data", ["stat", "number", "reveal"], 2),
    "progress_fill": (progress_fill, "data", ["progress", "loading"], 1),
    "air_pad_swell": (air_pad_swell, "ambient", ["pad", "swell", "bed"], 1),
    "tail_reverb": (tail_reverb, "ambient", ["tail", "space"], 1),
}


def render_one(sfx_id: str, look: str, variation: int) -> np.ndarray:
    fn = CATALOG[sfx_id][0]
    seed = sum(map(ord, sfx_id)) * 131 + (7 if look == "dark" else 3) * 977 + variation * 7919
    rng = np.random.default_rng(seed)
    y = fn(look, rng)
    if y.ndim == 1:
        y = to_stereo(y, 0)
    y = trim_tail(y, -55)
    y = fade(y, 0.002, 0.03)
    return normalize(y, -6.0)


def build_library(out_dir: Path) -> dict:
    manifest = {"version": 1, "sample_rate": SR, "license": "Generated procedurally in-house; CC0 / free for any use.", "sounds": []}
    for look in LOOKS:
        for sfx_id, (_, cat, tags, nvar) in CATALOG.items():
            for v in range(1, nvar + 1):
                rel = f"{look}/{cat}/{sfx_id}_v{v}.wav"
                dur = write_wav(out_dir / rel, render_one(sfx_id, look, v))
                manifest["sounds"].append({
                    "id": f"{look}.{sfx_id}.v{v}", "sfx": sfx_id, "variation": v, "look": look,
                    "category": cat, "tags": tags, "file": rel, "duration": round(dur, 3),
                })
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (out_dir / "LICENSES.md").write_text(
        "# SFX License\n\nAll sounds in this folder were synthesized procedurally by "
        "`backend/app/services/audio_synth/sfx.py` (sine/noise/filter synthesis). "
        "They contain no third-party samples and are released CC0 (public domain). "
        "Free for commercial use, no attribution required.\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="../assets/sfx")
    a = ap.parse_args()
    m = build_library(Path(a.out))
    print(f"Generated {len(m['sounds'])} sounds -> {a.out}")
