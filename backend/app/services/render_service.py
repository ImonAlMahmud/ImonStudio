import ctypes
import json
import os
import shutil
import subprocess
import threading
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.core.config import RENDERER_DIR, RENDERS_DIR
from app.db import SessionLocal
from app.models import Project, Scene, Layer, Asset, AudioTrack, SubtitleTrack, RenderJob, AppSetting
from app.services.media_service import compute_dimensions, find_ffmpeg, probe_media, safe_resolve_storage_path

# Track active subprocesses for cancellation
_ACTIVE_PROCS: dict[str, subprocess.Popen] = {}
_LOCK = threading.Lock()
_HW_CACHE: dict | None = None


def _get_total_ram_gb() -> float:
    """Detect total system RAM in GB without external dependencies (Windows & Linux)."""
    try:
        if os.name == "nt":
            class MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):  # type: ignore[attr-defined]
                return round(stat.ullTotalPhys / (1024 ** 3), 1)
        else:
            with open("/proc/meminfo", "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("MemTotal:"):
                        kb = int(line.split()[1])
                        return round(kb / (1024 ** 2), 1)
    except Exception:
        pass
    return 8.0


def _detect_qsv(ffmpeg_bin: str | None) -> bool:
    """Check whether FFmpeg supports Intel Quick Sync (h264_qsv) on this machine."""
    if not ffmpeg_bin:
        return False
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-encoders"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        return proc.returncode == 0 and "h264_qsv" in (proc.stdout or "")
    except Exception:
        return False


def is_hyperframes_ready() -> bool:
    """Check if the HyperFrames CLI or local builder script is available."""
    bin_dir = RENDERER_DIR / "node_modules" / ".bin"
    if (bin_dir / "hyperframes.cmd").exists() or (bin_dir / "hyperframes").exists():
        return True
    if shutil.which("hyperframes"):
        return True
    return False


def detect_hardware_profile(configured_ffmpeg: str | None = None) -> dict:
    """Return CPU/RAM/encoder profile so low-RAM / no-GPU PCs (e.g. i5-6500 + 8GB) run fast."""
    global _HW_CACHE
    if _HW_CACHE is not None and not configured_ffmpeg:
        return dict(_HW_CACHE)

    cpu_cores = os.cpu_count() or 4
    ram_gb = _get_total_ram_gb()
    low_spec = ram_gb <= 10.0 or cpu_cores <= 4
    if ram_gb <= 6.0:
        rec_concurrency = 1
    elif low_spec:
        rec_concurrency = 2
    else:
        rec_concurrency = min(4, max(2, cpu_cores // 2))

    ffmpeg_bin = find_ffmpeg(configured_ffmpeg)
    qsv = _detect_qsv(ffmpeg_bin)
    profile = {
        "cpu_cores": cpu_cores,
        "ram_gb": ram_gb,
        "low_spec_mode": low_spec,
        "recommended_concurrency": rec_concurrency,
        "qsv_available": qsv,
        "hyperframes_ready": is_hyperframes_ready(),
        "recommended_preset": "balanced" if low_spec else "studio",
    }
    if not configured_ffmpeg:
        _HW_CACHE = dict(profile)
    return profile


def _get_setting(db: Session, key: str, default=None):
    row = db.get(AppSetting, key)
    if not row:
        return default
    try:
        return json.loads(row.value_json)
    except Exception:
        return default


def _optimize_image_for_render(
    src_path: Path,
    max_w: int,
    max_h: int,
    cache_dir: Path,
    log_lines: list[str],
) -> Path:
    """
    Pre-resize oversized product photos/screenshots once before rendering so
    headless Chromium doesn't decode 12MP/4K images 30 times per second on CPU.
    """
    ext = src_path.suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp"):
        return src_path
    try:
        from PIL import Image

        with Image.open(src_path) as img:
            w, h = img.size
            if w <= max_w and h <= max_h:
                return src_path
            cache_dir.mkdir(parents=True, exist_ok=True)
            resized = img.copy()
            resized.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
            has_alpha = resized.mode in ("RGBA", "LA", "P")
            out_ext = ".png" if has_alpha else ".jpg"
            out_path = cache_dir / f"{src_path.stem}_{resized.width}x{resized.height}{out_ext}"
            if has_alpha:
                resized.save(out_path, format="PNG", optimize=True)
            else:
                resized.convert("RGB").save(out_path, format="JPEG", quality=90, optimize=True)
            log_lines.append(
                f"Pre-optimized image {src_path.name}: {w}x{h} -> {resized.width}x{resized.height} for faster CPU rendering."
            )
            return out_path
    except Exception:
        return src_path


def _build_render_payload(
    db: Session,
    project: Project,
    scenes: list[Scene],
    width: int,
    height: int,
    fps: int,
    img_cache_dir: Path,
    log_lines: list[str],
) -> dict:
    assets_map = {
        a.id: a
        for a in db.scalars(select(Asset).where(Asset.project_id == project.id)).all()
    }
    scene_payloads = []
    current_offset = 0.0
    max_img_w = max(width, 1280)
    max_img_h = max(height, 720)

    for scene in scenes:
        layers = list(
            db.scalars(select(Layer).where(Layer.scene_id == scene.id).order_by(Layer.z_index)).all()
        )
        layer_payloads = []
        for lyr in layers:
            asset_url = None
            if lyr.asset_id and lyr.asset_id in assets_map:
                asset_path = safe_resolve_storage_path(assets_map[lyr.asset_id].relative_path)
                if asset_path.exists():
                    if lyr.layer_type in ("image", "logo"):
                        asset_path = _optimize_image_for_render(
                            asset_path, max_img_w, max_img_h, img_cache_dir, log_lines
                        )
                    asset_url = asset_path.as_uri()
            try:
                style = json.loads(lyr.style_json or "{}")
            except Exception:
                style = {}
            try:
                anim = json.loads(lyr.animation_json or "{}")
            except Exception:
                anim = {}
            kfs = [
                {
                    "id": k.id,
                    "property": k.property,
                    "timestamp": k.timestamp,
                    "value": k.value,
                    "easing": k.easing,
                    "bezier": json.loads(k.bezier_json or "[0.42,0,0.58,1]"),
                }
                for k in lyr.keyframes
            ]
            layer_payloads.append({
                "id": lyr.id,
                "name": lyr.name,
                "layer_type": lyr.layer_type,
                "content": lyr.content,
                "asset_url": asset_url,
                "x": lyr.x,
                "y": lyr.y,
                "width": lyr.width,
                "height": lyr.height,
                "scale_x": lyr.scale_x,
                "scale_y": lyr.scale_y,
                "rotation": lyr.rotation,
                "opacity": lyr.opacity,
                "z_index": lyr.z_index,
                "start_time": lyr.start_time,
                "end_time": lyr.end_time,
                "visible": lyr.visible,
                "style": style,
                "animation": anim,
                "keyframes": kfs,
            })
        try:
            bg = json.loads(scene.background_json or "{}")
        except Exception:
            bg = {"type": "solid", "color1": "#0f172a"}
        scene_payloads.append({
            "id": scene.id,
            "name": scene.name,
            "duration_seconds": scene.duration_seconds,
            "start_offset": current_offset,
            "transition": scene.transition,
            "transition_duration": scene.transition_duration,
            "background": bg,
            "layers": layer_payloads,
        })
        current_offset += scene.duration_seconds

    subtitles = list(
        db.scalars(select(SubtitleTrack).where(SubtitleTrack.project_id == project.id).order_by(SubtitleTrack.start_time)).all()
    )
    sub_payloads = []
    for sub in subtitles:
        try:
            style = json.loads(sub.style_json or "{}")
        except Exception:
            style = {}
        sub_payloads.append({
            "id": sub.id,
            "text": sub.text,
            "start_time": sub.start_time,
            "end_time": sub.end_time,
            "animation": sub.animation,
            "style": style,
        })

    audio_tracks = list(
        db.scalars(select(AudioTrack).where(AudioTrack.project_id == project.id)).all()
    )
    has_solo = any(t.solo for t in audio_tracks)
    audio_payloads = []
    for trk in audio_tracks:
        if trk.muted or (has_solo and not trk.solo):
            continue
        if not trk.asset_id or trk.asset_id not in assets_map:
            continue
        ap = safe_resolve_storage_path(assets_map[trk.asset_id].relative_path)
        if not ap.exists():
            continue
        audio_payloads.append({
            "id": trk.id,
            "name": trk.name,
            "track_type": trk.track_type,
            "file_path": str(ap),
            "start_time": trk.start_time,
            "duration": trk.duration,
            "trim_start": trk.trim_start,
            "volume": trk.volume,
            "fade_in": trk.fade_in,
            "fade_out": trk.fade_out,
            "ducking_enabled": trk.ducking_enabled,
            "ducking_level": trk.ducking_level,
        })

    return {
        "project": {
            "id": project.id,
            "name": project.name,
            "width": width,
            "height": height,
            "fps": fps,
            "total_duration": max(0.5, current_offset),
        },
        "scenes": scene_payloads,
        "subtitles": sub_payloads,
        "audio_tracks": audio_payloads,
    }


def _mux_audio_with_ffmpeg(
    video_in: Path,
    audio_tracks: list[dict],
    total_duration: float,
    video_out: Path,
    configured_ffmpeg: str | None,
    log_lines: list[str],
) -> bool:
    ffmpeg = find_ffmpeg(configured_ffmpeg)
    if not ffmpeg or not audio_tracks:
        return False

    cmd: list[str] = [ffmpeg, "-y", "-i", str(video_in)]
    filter_parts: list[str] = []
    mix_labels: list[str] = []

    vo_ranges = [
        (t["start_time"], t["start_time"] + t["duration"])
        for t in audio_tracks
        if t["track_type"] == "voiceover"
    ]

    for idx, trk in enumerate(audio_tracks, start=1):
        cmd.extend(["-i", trk["file_path"]])
        chain: list[str] = []
        if trk["trim_start"] > 0:
            chain.append(f"atrim=start={trk['trim_start']:.3f}:duration={trk['duration']:.3f}")
        else:
            chain.append(f"atrim=duration={trk['duration']:.3f}")
        chain.append("asetpts=PTS-STARTPTS")

        vol = float(trk["volume"])
        if trk.get("ducking_enabled") and trk["track_type"] != "voiceover" and vo_ranges:
            duck_lvl = float(trk.get("ducking_level", 0.25))
            cond = "+".join([f"between(t,{s:.2f},{e:.2f})" for s, e in vo_ranges])
            chain.append(f"volume='if({cond},{vol * duck_lvl:.3f},{vol:.3f})':eval=frame")
        else:
            chain.append(f"volume={vol:.3f}")

        if trk["fade_in"] > 0:
            chain.append(f"afade=t=in:st=0:d={trk['fade_in']:.3f}")
        if trk["fade_out"] > 0 and trk["duration"] > trk["fade_out"]:
            fo_start = max(0.0, trk["duration"] - trk["fade_out"])
            chain.append(f"afade=t=out:st={fo_start:.3f}:d={trk['fade_out']:.3f}")

        delay_ms = int(round(trk["start_time"] * 1000))
        if delay_ms > 0:
            chain.append(f"adelay={delay_ms}|{delay_ms}")

        label = f"a{idx}"
        filter_parts.append(f"[{idx}:a]{','.join(chain)}[{label}]")
        mix_labels.append(f"[{label}]")

    if len(mix_labels) == 1:
        filter_parts.append(f"{mix_labels[0]}apad=whole_dur={total_duration:.3f},loudnorm=I=-16:TP=-1.5:LRA=11[aout]")
    else:
        filter_parts.append(
            f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=longest:dropout_transition=2,apad=whole_dur={total_duration:.3f},loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
        )

    cmd.extend([
        "-filter_complex", ";".join(filter_parts),
        "-map", "0:v:0",
        "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        "-shortest",
        str(video_out),
    ])
    log_lines.append(f"Muxing {len(audio_tracks)} audio track(s) with FFmpeg (stream-copy video, zero re-encode overhead)...")
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if proc.returncode != 0:
        log_lines.append(f"FFmpeg audio mux failed: {proc.stderr[-800:]}")
        return False
    return video_out.exists() and video_out.stat().st_size > 0


def _pick_effective_engine(requested_engine: str, payload: dict, hw: dict) -> str:
    eng = (requested_engine or "remotion").strip().lower()
    if eng == "hyperframes":
        return "hyperframes"
    if eng == "auto":
        has_video_layers = any(
            lyr.get("layer_type") in ("video", "screen_recording")
            for sc in payload.get("scenes", [])
            for lyr in sc.get("layers", [])
        )
        if hw.get("hyperframes_ready") and not has_video_layers:
            return "hyperframes"
        return "remotion"
    return "remotion"


def _run_render_job(job_id: str) -> None:
    db = SessionLocal()
    log_lines: list[str] = []
    props_file: Path | None = None
    silent_mp4: Path | None = None
    img_cache_dir: Path | None = None
    try:
        job = db.get(RenderJob, job_id)
        if not job or job.status == "cancelled":
            return
        project = db.get(Project, job.project_id)
        if not project:
            job.status = "failed"
            job.error_text = "Project not found"
            db.commit()
            return

        job.status = "running"
        job.started_at = datetime.now(timezone.utc)
        job.message = "Preparing & optimizing assets..."
        job.progress = 0.05
        db.commit()

        if job.render_type == "scene" and job.scene_id:
            s = db.get(Scene, job.scene_id)
            scenes = [s] if s else []
        else:
            scenes = list(db.scalars(select(Scene).where(Scene.project_id == project.id).order_by(Scene.position)).all())

        if not scenes:
            raise RuntimeError("Project has no scenes to render. Add at least one scene first.")

        configured_ffmpeg = _get_setting(db, "ffmpeg_path")
        configured_output = _get_setting(db, "output_dir")
        hw = detect_hardware_profile(configured_ffmpeg)

        user_concurrency = int(_get_setting(db, "render_concurrency", hw["recommended_concurrency"]) or hw["recommended_concurrency"])
        # Protect 8GB / 4-core machines from RAM swap thrashing
        if hw["low_spec_mode"]:
            concurrency = max(1, min(user_concurrency, hw["recommended_concurrency"]))
        else:
            concurrency = max(1, min(8, user_concurrency))

        out_base = Path(configured_output) if configured_output else (RENDERS_DIR / project.id)
        out_base.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in project.name)[:40] or "video"
        final_mp4 = out_base / f"{safe_name}_{job.render_type}_{timestamp}.mp4"
        silent_mp4 = out_base / f".tmp_{job_id}_silent.mp4"
        props_file = out_base / f".tmp_{job_id}_props.json"
        img_cache_dir = out_base / f".tmp_{job_id}_imgs"

        payload = _build_render_payload(db, project, scenes, job.width, job.height, job.fps, img_cache_dir, log_lines)
        props_file.write_text(json.dumps(payload), encoding="utf-8")

        effective_engine = _pick_effective_engine(job.engine, payload, hw)
        preset = (job.quality_preset or "balanced").lower()
        if job.render_type == "preview":
            preset = "draft"

        log_lines.append(
            f"Hardware profile: {hw['cpu_cores']} CPU threads, {hw['ram_gb']} GB RAM, "
            f"low_spec={hw['low_spec_mode']}, QSV={hw['qsv_available']}, concurrency={concurrency}"
        )
        log_lines.append(
            f"Render job {job_id}: engine={effective_engine} preset={preset} "
            f"{job.width}x{job.height} @ {job.fps}fps, {len(scenes)} scene(s), {payload['project']['total_duration']:.2f}s"
        )
        job.log_text = "\n".join(log_lines)
        job.message = f"Launching {effective_engine.title()} ({preset})..."
        job.progress = 0.1
        db.commit()

        node_bin = shutil.which("node")
        if not node_bin:
            raise RuntimeError("Node.js is not installed or not on PATH.")

        entry_script = (
            RENDERER_DIR / "hyperframes-render.mjs"
            if effective_engine == "hyperframes"
            else RENDERER_DIR / "render-entry.mjs"
        )
        if not entry_script.exists():
            raise RuntimeError(f"Render script missing: {entry_script}")

        env = os.environ.copy()
        if hw["low_spec_mode"] and "NODE_OPTIONS" not in env:
            env["NODE_OPTIONS"] = "--max-old-space-size=2048"
        ffmpeg_bin = find_ffmpeg(configured_ffmpeg)
        if ffmpeg_bin:
            env["PVS_FFMPEG_PATH"] = ffmpeg_bin

        # If we have audio tracks to mux via FFmpeg, render video to temp silent MP4 first
        target_video = silent_mp4 if (payload["audio_tracks"] and ffmpeg_bin) else final_mp4

        cmd = [
            node_bin,
            str(entry_script),
            "--props", str(props_file),
            "--output", str(target_video),
            "--concurrency", str(concurrency),
            "--preset", preset,
        ]
        log_lines.append(f"Running: {' '.join(cmd)}")

        proc = subprocess.Popen(
            cmd,
            cwd=str(RENDERER_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        with _LOCK:
            _ACTIVE_PROCS[job_id] = proc

        assert proc.stdout is not None
        for line in proc.stdout:
            clean = line.strip()
            if not clean:
                continue
            if clean.startswith("PROGRESS:"):
                try:
                    val = float(clean.split(":", 1)[1])
                    db.refresh(job)
                    if job.status == "cancelled":
                        proc.terminate()
                        break
                    job.progress = round(0.1 + val * 0.78, 3)
                    job.message = f"Rendering [{effective_engine.title()}]... {int(val * 100)}%"
                    db.commit()
                except Exception:
                    pass
            else:
                log_lines.append(clean)
                if len(log_lines) % 5 == 0:
                    job.log_text = "\n".join(log_lines[-120:])
                    db.commit()

        ret = proc.wait()
        with _LOCK:
            _ACTIVE_PROCS.pop(job_id, None)

        db.refresh(job)
        if job.status == "cancelled":
            log_lines.append("Render cancelled by user.")
            job.log_text = "\n".join(log_lines[-120:])
            job.message = "Cancelled"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        if ret != 0 or not target_video.exists() or target_video.stat().st_size == 0:
            raise RuntimeError(f"Renderer ({effective_engine}) exited with code {ret}. Check render logs for details.")

        # Mix audio tracks via FFmpeg if present
        if payload["audio_tracks"] and ffmpeg_bin:
            job.message = "Mixing and normalizing audio..."
            job.progress = 0.9
            db.commit()
            muxed = _mux_audio_with_ffmpeg(
                target_video,
                payload["audio_tracks"],
                payload["project"]["total_duration"],
                final_mp4,
                configured_ffmpeg,
                log_lines,
            )
            if not muxed:
                shutil.move(str(target_video), str(final_mp4))
                log_lines.append("Warning: Audio mux failed; exported video without mixed audio.")
        else:
            log_lines.append("No audio tracks attached; exporting video track.")

        if not final_mp4.exists() or final_mp4.stat().st_size == 0:
            raise RuntimeError("Output MP4 file was not created or is empty.")

        meta = probe_media(final_mp4, configured_ffmpeg)
        job.status = "completed"
        job.progress = 1.0
        job.message = f"Render complete ({effective_engine.title()} · {preset})"
        job.output_path = str(final_mp4)
        job.file_size_bytes = final_mp4.stat().st_size
        job.duration_seconds = meta.get("duration_seconds") or payload["project"]["total_duration"]
        job.completed_at = datetime.now(timezone.utc)
        log_lines.append(f"Verified output: {final_mp4} ({job.file_size_bytes} bytes, {job.duration_seconds}s)")
        job.log_text = "\n".join(log_lines[-150:])
        db.commit()
    except Exception as exc:
        db.rollback()
        job = db.get(RenderJob, job_id)
        if job and job.status != "cancelled":
            job.status = "failed"
            job.error_text = str(exc)
            job.message = f"Failed: {str(exc)[:140]}"
            log_lines.append(f"ERROR: {exc}")
            job.log_text = "\n".join(log_lines[-150:])
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        if props_file and props_file.exists():
            props_file.unlink(missing_ok=True)
        if silent_mp4 and silent_mp4.exists():
            silent_mp4.unlink(missing_ok=True)
        if img_cache_dir and img_cache_dir.exists():
            shutil.rmtree(img_cache_dir, ignore_errors=True)
        db.close()


def enqueue_render_job(
    db: Session,
    project: Project,
    render_type: str,
    scene_id: str | None,
    resolution: str | None,
    fps: int | None,
    engine: str = "remotion",
    quality_preset: str = "balanced",
) -> RenderJob:
    res = resolution or project.resolution
    out_fps = fps or project.fps
    preset = (quality_preset or "balanced").strip().lower()
    if preset not in ("draft", "balanced", "studio"):
        preset = "balanced"
    eng = (engine or "remotion").strip().lower()
    if eng not in ("remotion", "hyperframes", "auto"):
        eng = "remotion"

    width, height = compute_dimensions(project.aspect_ratio, res, project.custom_width, project.custom_height)
    if render_type == "preview":
        width = max(320, (width // 2) - ((width // 2) % 2))
        height = max(180, (height // 2) - ((height // 2) % 2))
        preset = "draft"

    job = RenderJob(
        project_id=project.id,
        scene_id=scene_id,
        render_type=render_type,
        engine=eng,
        quality_preset=preset,
        status="queued",
        progress=0.0,
        message="Queued",
        resolution=res,
        fps=out_fps,
        width=width,
        height=height,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    t = threading.Thread(target=_run_render_job, args=(job.id,), daemon=True)
    t.start()
    return job


def cancel_render_job(db: Session, job_id: str) -> RenderJob | None:
    job = db.get(RenderJob, job_id)
    if not job:
        return None
    if job.status in ("completed", "failed"):
        return job
    with _LOCK:
        proc = _ACTIVE_PROCS.get(job_id)
    if proc:
        try:
            proc.terminate()
        except Exception:
            pass
    job.status = "cancelled"
    job.message = "Cancelled by user"
    if not job.completed_at:
        job.completed_at = datetime.utcnow()
    db.commit()
    db.refresh(job)
    return job
