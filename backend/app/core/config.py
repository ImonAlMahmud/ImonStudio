from pathlib import Path
import os

APP_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = APP_DIR.parent
STORAGE_DIR = Path(os.getenv("PVS_STORAGE_DIR", ROOT_DIR / "storage")).resolve()
DATABASE_URL = os.getenv("PVS_DATABASE_URL", f"sqlite:///{(STORAGE_DIR / 'studio.db').as_posix()}")
SECRETS_FILE = STORAGE_DIR / ".secrets.json"
RENDERER_DIR = ROOT_DIR / "renderer"
ASSETS_DIR = ROOT_DIR / "assets"
BGM_CACHE_DIR = STORAGE_DIR / "bgm_generated"
RENDERS_DIR = STORAGE_DIR / "renders"
PROJECTS_DIR = STORAGE_DIR / "projects"
MAX_UPLOAD_MB = int(os.getenv("PVS_MAX_UPLOAD_MB", "500"))
APP_VERSION = "1.0.0"

ALLOWED_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "http://localhost:4173",
]

ALLOWED_EXTENSIONS = {
    # Images
    ".png", ".jpg", ".jpeg", ".webp", ".svg",
    # Video
    ".mp4", ".mov", ".webm",
    # Audio
    ".mp3", ".wav", ".aac", ".m4a", ".ogg",
    # Subtitles
    ".srt", ".vtt",
    # Fonts
    ".ttf", ".otf", ".woff", ".woff2",
}

def ensure_dirs():
    for d in (STORAGE_DIR, RENDERS_DIR, PROJECTS_DIR):
        d.mkdir(parents=True, exist_ok=True)
