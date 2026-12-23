"""Local headless Chrome + FFmpeg website capture service.

Captures desktop/mobile screenshots or smooth scrolling MP4 screen recordings
from any live URL (localhost or public web app) with zero external dependencies.
"""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlparse

from app.services.media_service import find_ffmpeg

_BROWSER_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


def find_browser() -> str | None:
    env_bin = os.getenv("PVS_BROWSER_PATH", "").strip()
    if env_bin and Path(env_bin).is_file():
        return env_bin
    for c in _BROWSER_CANDIDATES:
        if Path(c).is_file():
            return c
    return shutil.which("chrome") or shutil.which("msedge") or shutil.which("chromium")


def _validate_url(url: str) -> str:
    u = (url or "").strip()
    if not u:
        raise ValueError("URL is empty")
    if not re_scheme(u):
        u = "https://" + u
    parsed = urlparse(u)
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Unsupported URL scheme: {parsed.scheme}")
    return u


def re_scheme(u: str) -> bool:
    return u.startswith("http://") or u.startswith("https://")


def capture_screenshot(
    url: str,
    out_png: Path,
    viewport: str = "desktop",
    full_page: bool = False,
    wait_ms: int = 3000,
) -> Path:
    """Capture a desktop (1440x900) or mobile (390x844) PNG screenshot using headless Chrome."""
    browser = find_browser()
    if not browser:
        raise RuntimeError("Chrome or Edge browser not found on this PC.")
    target = _validate_url(url)
    out_png.parent.mkdir(parents=True, exist_ok=True)

    is_mobile = viewport.lower() in ("mobile", "phone")
    w = 390 if is_mobile else 1440
    h = (2000 if is_mobile else 2400) if full_page else (844 if is_mobile else 900)

    cmd = [
        browser,
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        f"--window-size={w},{h}",
        f"--virtual-time-budget={max(1000, min(15000, int(wait_ms)))}",
        f"--screenshot={out_png}",
    ]
    if is_mobile:
        cmd.append(
            "--user-agent=Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
            "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        )
    cmd.append(target)

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    if proc.returncode != 0 or not out_png.is_file() or out_png.stat().st_size == 0:
        raise RuntimeError(f"Browser capture failed for {target}: {(proc.stderr or '')[-300:]}")
    return out_png


def capture_scroll_video(
    url: str,
    out_mp4: Path,
    duration: float = 6.0,
    viewport: str = "desktop",
    fps: int = 30,
    wait_ms: int = 3000,
) -> Path:
    """Capture a tall screenshot of `url` and render a smooth vertical-scroll MP4 screen recording."""
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("FFmpeg not found; cannot create scroll recording.")

    is_mobile = viewport.lower() in ("mobile", "phone")
    tmp_png = out_mp4.with_suffix(".tall.png")
    capture_screenshot(url, tmp_png, viewport=viewport, full_page=True, wait_ms=wait_ms)

    out_w = 390 if is_mobile else 1440
    out_h = 844 if is_mobile else 900
    # Ensure even dimensions for H.264
    out_w = out_w - (out_w % 2)
    out_h = out_h - (out_h % 2)
    dur = max(2.0, min(30.0, float(duration)))

    # Smooth eased vertical scroll from top to bottom over `dur` seconds
    crop_expr = f"crop={out_w}:{out_h}:0:'(ih-{out_h})*(0.5-0.5*cos(PI*min(1,t/{dur:.2f})))'"
    cmd = [
        ffmpeg, "-y",
        "-loop", "1",
        "-i", str(tmp_png),
        "-t", f"{dur:.2f}",
        "-vf", f"{crop_expr},format=yuv420p",
        "-r", str(fps),
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "20",
        "-movflags", "+faststart",
        str(out_mp4),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        if proc.returncode != 0 or not out_mp4.is_file():
            raise RuntimeError(f"FFmpeg scroll render failed: {(proc.stderr or '')[-300:]}")
    finally:
        if tmp_png.is_file():
            tmp_png.unlink(missing_ok=True)
    return out_mp4
