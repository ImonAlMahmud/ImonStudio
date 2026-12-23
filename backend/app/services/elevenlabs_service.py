import httpx
from app.services.secrets_service import get_elevenlabs_api_key

ELEVENLABS_BASE = "https://api.elevenlabs.io/v1"

# Mapped to actual supported ElevenLabs voice_settings parameters
EMOTION_PRESETS: dict[str, dict] = {
    "neutral":      {"stability": 0.50, "similarity_boost": 0.75, "style": 0.00, "use_speaker_boost": True},
    "professional": {"stability": 0.65, "similarity_boost": 0.80, "style": 0.15, "use_speaker_boost": True},
    "excited":      {"stability": 0.30, "similarity_boost": 0.78, "style": 0.65, "use_speaker_boost": True},
    "friendly":     {"stability": 0.45, "similarity_boost": 0.75, "style": 0.35, "use_speaker_boost": True},
    "confident":    {"stability": 0.60, "similarity_boost": 0.85, "style": 0.30, "use_speaker_boost": True},
    "dramatic":     {"stability": 0.28, "similarity_boost": 0.82, "style": 0.75, "use_speaker_boost": True},
    "calm":         {"stability": 0.78, "similarity_boost": 0.72, "style": 0.05, "use_speaker_boost": False},
    "persuasive":   {"stability": 0.42, "similarity_boost": 0.82, "style": 0.50, "use_speaker_boost": True},
    "storytelling": {"stability": 0.38, "similarity_boost": 0.78, "style": 0.55, "use_speaker_boost": True},
}

MODELS = [
    {"id": "eleven_multilingual_v2", "name": "Multilingual v2 (Best quality, 29 languages)"},
    {"id": "eleven_turbo_v2_5", "name": "Turbo v2.5 (Fast, low latency)"},
    {"id": "eleven_flash_v2_5", "name": "Flash v2.5 (Ultra fast)"},
    {"id": "eleven_monolingual_v1", "name": "English v1 (Legacy)"},
]


def _headers(api_key: str) -> dict[str, str]:
    return {"xi-api-key": api_key, "Accept": "application/json"}


async def test_connection(api_key: str | None = None) -> dict:
    key = api_key or get_elevenlabs_api_key()
    if not key:
        return {"connected": False, "error": "ElevenLabs API key is not configured."}
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{ELEVENLABS_BASE}/user", headers=_headers(key))
        if r.status_code == 200:
            data = r.json()
            sub = data.get("subscription", {})
            return {
                "connected": True,
                "tier": sub.get("tier", "unknown"),
                "character_count": sub.get("character_count", 0),
                "character_limit": sub.get("character_limit", 0),
            }
        return {"connected": False, "error": f"ElevenLabs returned HTTP {r.status_code}: {r.text[:200]}"}


async def list_voices(api_key: str | None = None) -> list[dict]:
    key = api_key or get_elevenlabs_api_key()
    if not key:
        raise ValueError("ElevenLabs API key is not configured.")
    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.get(f"{ELEVENLABS_BASE}/voices", headers=_headers(key))
        if r.status_code != 200:
            raise RuntimeError(f"ElevenLabs API error ({r.status_code}): {r.text[:300]}")
        voices = r.json().get("voices", [])
        return [
            {
                "voice_id": v.get("voice_id"),
                "name": v.get("name"),
                "category": v.get("category", "premade"),
                "labels": v.get("labels", {}),
                "preview_url": v.get("preview_url"),
            }
            for v in voices
        ]


async def generate_speech(
    text: str,
    voice_id: str,
    model_id: str = "eleven_multilingual_v2",
    emotion: str = "professional",
    stability: float | None = None,
    similarity_boost: float | None = None,
    style: float | None = None,
    use_speaker_boost: bool = True,
    output_format: str = "mp3_44100_128",
    api_key: str | None = None,
) -> bytes:
    key = api_key or get_elevenlabs_api_key()
    if not key:
        raise ValueError("ElevenLabs API key is not configured.")
    preset = EMOTION_PRESETS.get(emotion.lower(), EMOTION_PRESETS["neutral"])
    voice_settings = {
        "stability": float(stability if stability is not None else preset["stability"]),
        "similarity_boost": float(similarity_boost if similarity_boost is not None else preset["similarity_boost"]),
        "style": float(style if style is not None else preset["style"]),
        "use_speaker_boost": bool(use_speaker_boost),
    }
    payload = {
        "text": text,
        "model_id": model_id,
        "voice_settings": voice_settings,
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        r = await client.post(
            f"{ELEVENLABS_BASE}/text-to-speech/{voice_id}",
            params={"output_format": output_format},
            headers={**_headers(key), "Content-Type": "application/json", "Accept": "audio/mpeg"},
            json=payload,
        )
        if r.status_code != 200:
            raise RuntimeError(f"ElevenLabs TTS error ({r.status_code}): {r.text[:300]}")
        return r.content
