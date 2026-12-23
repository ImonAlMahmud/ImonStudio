import json
import re
import shutil
import subprocess
from pathlib import Path
from app.core.config import STORAGE_DIR


def safe_resolve_storage_path(relative_path: str) -> Path:
    """Resolve a relative storage path and prevent path traversal."""
    root = STORAGE_DIR.resolve()
    target = (root / relative_path).resolve()
    if root not in target.parents and target != root:
        raise ValueError("Invalid storage path")
    return target


def find_ffmpeg(configured_path: str | None = None) -> str | None:
    if configured_path and Path(configured_path).is_file():
        return str(Path(configured_path))
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and Path(exe).is_file():
            return exe
    except Exception:
        pass
    return None


def find_ffprobe(configured_ffmpeg: str | None = None) -> str | None:
    sys_bin = shutil.which("ffprobe")
    if sys_bin:
        return sys_bin
    ffmpeg = find_ffmpeg(configured_ffmpeg)
    if ffmpeg:
        sibling = Path(ffmpeg).with_name("ffprobe.exe" if ffmpeg.lower().endswith(".exe") else "ffprobe")
        if sibling.is_file():
            return str(sibling)
    return None


def probe_media(file_path: Path, configured_ffmpeg: str | None = None) -> dict:
    """Extract width, height, duration_seconds, and codec info using ffprobe or ffmpeg."""
    info: dict = {"width": None, "height": None, "duration_seconds": None, "has_audio": False, "has_video": False}
    ffprobe = find_ffprobe(configured_ffmpeg)
    if ffprobe:
        try:
            proc = subprocess.run(
                [ffprobe, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(file_path)],
                capture_output=True, text=True, timeout=20,
            )
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                fmt = data.get("format", {})
                if fmt.get("duration"):
                    info["duration_seconds"] = round(float(fmt["duration"]), 3)
                for s in data.get("streams", []):
                    if s.get("codec_type") == "video":
                        info["has_video"] = True
                        info["width"] = s.get("width")
                        info["height"] = s.get("height")
                        info["video_codec"] = s.get("codec_name")
                        if s.get("r_frame_rate") and "/" in s["r_frame_rate"]:
                            num, den = s["r_frame_rate"].split("/", 1)
                            if float(den) > 0:
                                info["fps"] = round(float(num) / float(den), 2)
                    elif s.get("codec_type") == "audio":
                        info["has_audio"] = True
                        info["audio_codec"] = s.get("codec_name")
                return info
        except Exception:
            pass

    # Fallback: parse `ffmpeg -i` stderr
    ffmpeg = find_ffmpeg(configured_ffmpeg)
    if ffmpeg:
        try:
            proc = subprocess.run(
                [ffmpeg, "-i", str(file_path), "-hide_banner"],
                capture_output=True, text=True, timeout=20,
            )
            stderr = proc.stderr or ""
            m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
            if m_dur:
                h, m, s = int(m_dur.group(1)), int(m_dur.group(2)), float(m_dur.group(3))
                info["duration_seconds"] = round(h * 3600 + m * 60 + s, 3)
            m_vid = re.search(r"Video:.*?\s(\d{2,5})x(\d{2,5})", stderr)
            if m_vid:
                info["has_video"] = True
                info["width"] = int(m_vid.group(1))
                info["height"] = int(m_vid.group(2))
            if "Audio:" in stderr:
                info["has_audio"] = True
            m_fps = re.search(r"(\d+(?:\.\d+)?)\s*fps", stderr)
            if m_fps:
                info["fps"] = float(m_fps.group(1))
        except Exception:
            pass
    return info


def extract_image_info_and_thumbnail(src: Path, thumb_dest: Path) -> tuple[int | None, int | None, bool]:
    """Use Pillow to read image dimensions and create a lightweight thumbnail."""
    if src.suffix.lower() == ".svg":
        return None, None, False
    try:
        from PIL import Image
        with Image.open(src) as img:
            width, height = img.size
            thumb = img.copy()
            thumb.thumbnail((420, 420))
            thumb_dest.parent.mkdir(parents=True, exist_ok=True)
            if thumb.mode in ("RGBA", "P"):
                thumb.save(thumb_dest, format="PNG")
            else:
                thumb.convert("RGB").save(thumb_dest, format="JPEG", quality=82)
            return width, height, True
    except Exception:
        return None, None, False


def extract_video_thumbnail(src: Path, thumb_dest: Path, configured_ffmpeg: str | None = None) -> bool:
    ffmpeg = find_ffmpeg(configured_ffmpeg)
    if not ffmpeg:
        return False
    try:
        thumb_dest.parent.mkdir(parents=True, exist_ok=True)
        proc = subprocess.run(
            [ffmpeg, "-y", "-ss", "0.5", "-i", str(src), "-vframes", "1", "-vf", "scale=420:-1", str(thumb_dest)],
            capture_output=True, text=True, timeout=20,
        )
        return proc.returncode == 0 and thumb_dest.exists() and thumb_dest.stat().st_size > 0
    except Exception:
        return False


def compute_dimensions(aspect_ratio: str, resolution: str, custom_width: int | None = None, custom_height: int | None = None) -> tuple[int, int]:
    """Compute even pixel output dimensions from aspect ratio & resolution."""
    if aspect_ratio == "custom" and custom_width and custom_height:
        w = max(320, min(7680, int(custom_width)))
        h = max(320, min(4320, int(custom_height)))
        return w - (w % 2), h - (h % 2)

    res_map = {"720p": 720, "1080p": 1080, "1440p": 1440, "2160p": 2160, "4K": 2160}
    short_side = res_map.get(resolution, 1080)

    ratios = {
        "16:9": (16, 9),
        "9:16": (9, 16),
        "1:1": (1, 1),
        "4:5": (4, 5),
    }
    rw, rh = ratios.get(aspect_ratio, (16, 9))
    if rw >= rh:
        h = short_side
        w = int(round(h * rw / rh))
    else:
        w = short_side
        h = int(round(w * rh / rw))
    return w - (w % 2), h - (h % 2)


def directory_size_bytes(path: Path) -> int:
    if not path.exists():
        return 0
    total = 0
    for p in path.rglob("*"):
        if p.is_file():
            try:
                total += p.stat().st_size
            except OSError:
                pass
    return total
