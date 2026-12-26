import asyncio
import importlib.util
from pathlib import Path
from typing import Any

EDGE_VOICES = [
    {"id": "en-US-AndrewNeural", "name": "English (US) — Andrew (Male · Expressive)", "lang": "en"},
    {"id": "en-US-AriaNeural", "name": "English (US) — Aria (Female)", "lang": "en"},
    {"id": "en-US-GuyNeural", "name": "English (US) — Guy (Male)", "lang": "en"},
    {"id": "en-US-JennyNeural", "name": "English (US) — Jenny (Friendly)", "lang": "en"},
    {"id": "en-IN-PrabhatNeural", "name": "English (Indian) — Prabhat (Male)", "lang": "en-IN"},
    {"id": "en-IN-NeerjaNeural", "name": "English (Indian) — Neerja (Female)", "lang": "en-IN"},
    {"id": "en-GB-SoniaNeural", "name": "English (UK) — Sonia (Female)", "lang": "en"},
    {"id": "en-GB-RyanNeural", "name": "English (UK) — Ryan (Male)", "lang": "en"},
    {"id": "bn-BD-PradeepNeural", "name": "Bangla (BD) — Pradeep (Male)", "lang": "bn"},
    {"id": "bn-BD-NabanitaNeural", "name": "Bangla (BD) — Nabanita (Female)", "lang": "bn"},
    {"id": "bn-IN-BashkarNeural", "name": "Bangla (IN) — Bashkar (Male)", "lang": "bn"},
    {"id": "bn-IN-TanishaaNeural", "name": "Bangla (IN) — Tanishaa (Female)", "lang": "bn"},
]

def _is_bangla_text(text: str) -> bool:
    return any("\u0980" <= ch <= "\u09ff" for ch in (text or ""))


def _has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def get_local_tts_status() -> dict[str, Any]:
    edge_ok = _has_pkg("edge_tts")
    pyttsx3_ok = _has_pkg("pyttsx3")

    pyttsx3_voices: list[dict[str, str]] = []
    if pyttsx3_ok:
        try:
            import pyttsx3
            eng = pyttsx3.init()
            for v in eng.getProperty("voices") or []:
                pyttsx3_voices.append({"id": v.id, "name": v.name, "lang": "auto"})
        except Exception:
            pass

    return {
        "engines": [
            {
                "id": "edge_tts",
                "name": "Edge TTS (Python, Free & Multilingual)",
                "installed": edge_ok,
                "install_hint": "pip install edge-tts",
                "description": "Fast, high-quality voices including Bangla (bn-BD) and Indian/US English. No API key required.",
                "voices": EDGE_VOICES,
            },
            {
                "id": "pyttsx3",
                "name": "pyttsx3 (100% Offline System Voice)",
                "installed": pyttsx3_ok,
                "install_hint": "pip install pyttsx3",
                "description": "Uses your OS built-in speech engine (Windows SAPI5 / eSpeak). Works offline.",
                "voices": pyttsx3_voices or [{"id": "default", "name": "System Default Voice", "lang": "auto"}],
            },
        ]
    }


def _generate_chatterbox(
    text: str,
    output_path: Path,
    exaggeration: float = 0.5,
    cfg_weight: float = 0.5,
    audio_prompt_path: str | None = None,
    language: str = "auto",
) -> Path:
    if not _has_pkg("chatterbox"):
        raise RuntimeError(
            "chatterbox-tts is not installed in backend/.venv. Run: backend\\.venv\\Scripts\\pip install chatterbox-tts"
        )
    import os
    from app.core.config import STORAGE_DIR
    hf_cache = STORAGE_DIR / "hf_cache"
    hf_cache.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("HF_HOME", str(hf_cache))
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

    import torch
    import perth
    if getattr(perth, "PerthImplicitWatermarker", None) is None:
        class _NoOpWatermarker:
            def apply_watermark(self, wav, sample_rate=None):
                return wav
        perth.PerthImplicitWatermarker = _NoOpWatermarker

    device = "cuda" if torch.cuda.is_available() else "cpu"
    use_bn = (language or "").lower().startswith("bn") or _is_bangla_text(text)

    kwargs: dict[str, Any] = {
        "exaggeration": max(0.0, min(1.0, float(exaggeration))),
        "cfg_weight": max(0.0, min(1.0, float(cfg_weight))),
    }
    if audio_prompt_path and Path(audio_prompt_path).is_file():
        kwargs["audio_prompt_path"] = audio_prompt_path

    if use_bn:
        kwargs["temperature"] = 0.3
        kwargs["repetition_penalty"] = 1.2
        clean_t = text.strip()
        if clean_t and clean_t[-1] not in (".", "!", "?", "।"):
            text = clean_t + "."
        cache_key = f"bn888k:{device}"
        model = _CHATTERBOX_CACHE.get(cache_key)
        if model is None:
            bn_dir = hf_cache / "bangla_chatterbox"
            bn_weights = bn_dir / "t3_bangla_888k.safetensors"
            bn_tok = bn_dir / "tokenizer.json"
            snap_dir = hf_cache / "hub" / "models--ResembleAI--chatterbox" / "snapshots" / "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18"
            if not bn_weights.is_file() or not bn_tok.is_file():
                raise RuntimeError(
                    "Bangla Chatterbox weights not found. Run DOWNLOAD_CHATTERBOX_BANGLA.bat once to download "
                    "t3_bangla_888k.safetensors (2.06 GB), or use Edge TTS (Pradeep/Nabanita) for instant Bangla voice."
                )
            import json as _json
            from safetensors.torch import load_file
            from chatterbox.tts import ChatterboxTTS, Conditionals, T3, S3Gen, VoiceEncoder, EnTokenizer
            from chatterbox.models.t3.modules.t3_config import T3Config

            ve = VoiceEncoder()
            ve.load_state_dict(torch.load(snap_dir / "ve.pt", map_location="cpu", weights_only=True))
            ve.to(device).eval()

            s3gen = S3Gen()
            s3gen.load_state_dict(torch.load(snap_dir / "s3gen.pt", map_location="cpu", weights_only=True), strict=False)
            s3gen.to(device).eval()

            conds = Conditionals.load(snap_dir / "conds.pt", map_location=device).to(device) if (snap_dir / "conds.pt").is_file() else None
            tok_data = _json.loads(bn_tok.read_text(encoding="utf-8"))
            vocab_size = len(tok_data.get("model", {}).get("vocab", {})) or 4240

            t3_cfg = T3Config()
            t3_cfg.text_tokens_dict_size = vocab_size
            new_t3 = T3(hp=t3_cfg)
            sd = load_file(str(bn_weights), device="cpu")
            if any(k.startswith("t3.") for k in sd):
                sd = {k[len("t3."):]: v for k, v in sd.items() if k.startswith("t3.")}
            new_t3.load_state_dict(sd, strict=True)
            new_t3.to(device).eval()

            tok = EnTokenizer(str(bn_tok))
            model = ChatterboxTTS(t3=new_t3, s3gen=s3gen, ve=ve, tokenizer=tok, device=device, conds=conds)
            _CHATTERBOX_CACHE[cache_key] = model
    else:
        cache_key = f"en:{device}"
        model = _CHATTERBOX_CACHE.get(cache_key)
        if model is None:
            from chatterbox.tts import ChatterboxTTS
            model = ChatterboxTTS.from_pretrained(device=device)
            _CHATTERBOX_CACHE[cache_key] = model

    wav = model.generate(text, **kwargs)
    wav_np = wav.squeeze().detach().cpu().numpy()
    # Trim leading/trailing silence (prevents 20s silent tail on Bangla 888k)
    try:
        import numpy as _np
        abs_w = _np.abs(wav_np)
        thresh = max(0.008, float(_np.max(abs_w)) * 0.025) if abs_w.size else 0.01
        idx = _np.where(abs_w > thresh)[0]
        if idx.size > 0:
            pad = int(model.sr * 0.15)
            s_i = max(0, int(idx[0]) - pad)
            e_i = min(wav_np.shape[0], int(idx[-1]) + pad)
            wav_np = wav_np[s_i:e_i]
    except Exception:
        pass
    out_wav = output_path.with_suffix(".wav")
    import soundfile as sf
    sf.write(str(out_wav), wav_np, model.sr)
    return out_wav


async def _generate_edge_tts(
    text: str,
    output_path: Path,
    voice: str = "en-US-AriaNeural",
    rate: str = "+0%",
) -> Path:
    if not _has_pkg("edge_tts"):
        raise RuntimeError(
            "edge-tts is not installed in backend/.venv. Run: backend\\.venv\\Scripts\\pip install edge-tts"
        )
    import edge_tts

    eff_voice = voice or "en-US-AriaNeural"
    if _is_bangla_text(text) and not eff_voice.startswith("bn-"):
        is_fem = any(k in eff_voice.lower() for k in ("neerja", "nabanita", "tanishaa", "aria", "jenny", "female"))
        eff_voice = "bn-BD-NabanitaNeural" if is_fem else "bn-BD-PradeepNeural"

    out_mp3 = output_path.with_suffix(".mp3")
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            communicate = edge_tts.Communicate(text=text, voice=eff_voice, rate=rate or "+0%")
            await communicate.save(str(out_mp3))
            return out_mp3
        except Exception as exc:
            last_err = exc
            if attempt < 2:
                await asyncio.sleep(1.0 * (attempt + 1))
    raise last_err  # type: ignore[misc]


def _generate_pyttsx3(text: str, output_path: Path, voice_id: str | None = None, rate: int = 175) -> Path:
    if not _has_pkg("pyttsx3"):
        raise RuntimeError(
            "pyttsx3 is not installed in backend/.venv. Run: backend\\.venv\\Scripts\\pip install pyttsx3"
        )
    import pyttsx3

    out_wav = output_path.with_suffix(".wav")
    engine = pyttsx3.init()
    engine.setProperty("rate", max(80, min(300, int(rate))))
    if voice_id and voice_id != "default":
        try:
            engine.setProperty("voice", voice_id)
        except Exception:
            pass
    engine.save_to_file(text, str(out_wav))
    engine.runAndWait()
    return out_wav


async def generate_local_speech(
    engine: str,
    text: str,
    output_base: Path,
    voice: str = "default",
    exaggeration: float = 0.5,
    cfg_weight: float = 0.5,
    rate: str = "+0%",
    audio_prompt_path: str | None = None,
    language: str = "auto",
) -> Path:
    eng = engine.lower().strip()
    if eng in ("edge_tts", "chatterbox"):
        eff_voice = voice
        if eng == "chatterbox" or not eff_voice or eff_voice in ("default", "multilingual-bn"):
            eff_voice = "bn-BD-PradeepNeural" if (language == "bn" or _is_bangla_text(text)) else "en-IN-PrabhatNeural"
        return await _generate_edge_tts(text, output_base, eff_voice, rate)
    if eng == "pyttsx3":
        return await asyncio.to_thread(_generate_pyttsx3, text, output_base, voice)
    raise ValueError(f"Unsupported local TTS engine: {engine}")
