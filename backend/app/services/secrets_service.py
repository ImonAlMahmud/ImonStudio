import json
import os
from app.core.config import SECRETS_FILE, ensure_dirs


def _load_secrets() -> dict:
    ensure_dirs()
    if not SECRETS_FILE.exists():
        return {}
    try:
        return json.loads(SECRETS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_secrets(data: dict) -> None:
    ensure_dirs()
    SECRETS_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(SECRETS_FILE, 0o600)
    except Exception:
        pass


def get_secret(name: str, env_var: str | None = None) -> str | None:
    if env_var:
        env_val = os.getenv(env_var)
        if env_val and env_val.strip():
            return env_val.strip()
    data = _load_secrets()
    val = data.get(name)
    return val.strip() if isinstance(val, str) and val.strip() else None


def set_secret(name: str, value: str) -> None:
    data = _load_secrets()
    if value.strip():
        data[name] = value.strip()
    else:
        data.pop(name, None)
    _save_secrets(data)


def get_elevenlabs_api_key() -> str | None:
    return get_secret("elevenlabs_api_key", "ELEVENLABS_API_KEY")


def set_elevenlabs_api_key(api_key: str) -> None:
    set_secret("elevenlabs_api_key", api_key)


def get_ai_api_key(provider: str) -> str | None:
    mapping = {
        "gemini": ("ai_gemini_api_key", "GEMINI_API_KEY"),
        "groq": ("ai_groq_api_key", "GROQ_API_KEY"),
        "cloudflare": ("ai_cloudflare_api_token", "CLOUDFLARE_API_TOKEN"),
        "opencode": ("ai_opencode_api_key", "OPENCODE_API_KEY"),
    }
    entry = mapping.get(provider.lower())
    if not entry:
        return None
    return get_secret(entry[0], entry[1])


def set_ai_api_key(provider: str, api_key: str) -> None:
    mapping = {
        "gemini": "ai_gemini_api_key",
        "groq": "ai_groq_api_key",
        "cloudflare": "ai_cloudflare_api_token",
        "opencode": "ai_opencode_api_key",
    }
    key_name = mapping.get(provider.lower())
    if key_name:
        set_secret(key_name, api_key)


def mask_key(key: str | None) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "•" * len(key)
    return f"{key[:4]}{'•' * 8}{key[-4:]}"
