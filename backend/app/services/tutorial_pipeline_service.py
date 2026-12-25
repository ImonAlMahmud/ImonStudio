"""SaaS Video Tutorial Auto-Builder Pipeline.

Upload raw screen recording (.mp4/.webm/.mov) ->
1) Extract audio & Transcribe (Bangla / English) with faster-whisper (CPU int8) -> save .srt
   (or use uploaded .srt, or auto-segment silent recordings via FFmpeg)
2) Slice video into clean per-step clips via FFmpeg
3) Optional tiny-token AI Director pass to polish step titles, callouts & narration
4) Assemble full Studio project:
   - Aurora Light / Cinematic Dark mesh background
   - Browser-framed screen recording clips + SaaS Zoom-In / Zoom-Out Keyframes
   - Animated Step Badge (Unicode Bangla or English), Title, Highlight Box & Arrow Annotation
   - Studio Voiceover (Edge TTS / Chatterbox) OR Original Audio
   - 7-Word Highlight Subtitles (Unicode Bangla / English)
   - Auto-Ducking Calm Tutorial BGM + Auto-SFX Mix
"""
from __future__ import annotations

import base64
import importlib.util
import json
import re
import subprocess
import uuid
import wave
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from sqlalchemy.orm import Session

from app.core.config import ASSETS_DIR, PROJECTS_DIR, STORAGE_DIR
from app.models import Asset, AudioTrack, Keyframe, Layer, Project, Scene, SubtitleTrack
from app.services import ai_director_service
from app.services.audio_synth import bgm as bgm_synth
from app.services.audio_synth.dsp import SR, normalize, write_wav
from app.services.local_tts_service import generate_local_speech
from app.services.media_service import find_ffmpeg, probe_media
from app.services.secrets_service import get_ai_api_key
from app.services.subtitle_service import parse_srt_or_vtt

_WHISPER_CACHE: dict[str, Any] = {}

BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def _fmt_srt_ts(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt_text(cues: list[dict[str, Any]]) -> str:
    blocks = []
    for i, c in enumerate(cues, start=1):
        blocks.append(f"{i}\n{_fmt_srt_ts(c['start'])} --> {_fmt_srt_ts(c['end'])}\n{c['text'].strip()}\n")
    return "\n".join(blocks)


def transcribe_video_to_cues(
    video_path: Path,
    language: str = "auto",
    model_size: str = "base",
) -> tuple[list[dict[str, Any]], str]:
    """Extract 16kHz mono WAV and transcribe with faster-whisper (CPU int8). Returns (cues, detected_lang)."""
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        raise RuntimeError("FFmpeg not found.")

    wav_path = video_path.with_suffix(".16k.wav")
    proc = subprocess.run(
        [ffmpeg, "-y", "-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", str(wav_path)],
        capture_output=True, text=True, timeout=120,
    )
    has_audio = proc.returncode == 0 and wav_path.is_file() and wav_path.stat().st_size > 2000

    if not has_audio or importlib.util.find_spec("faster_whisper") is None:
        if wav_path.is_file():
            wav_path.unlink(missing_ok=True)
        return [], (language if language in ("en", "bn") else "en")

    try:
        model = _WHISPER_CACHE.get(model_size)
        if model is None:
            from faster_whisper import WhisperModel
            cache_dir = STORAGE_DIR / "whisper_cache"
            cache_dir.mkdir(parents=True, exist_ok=True)
            model = WhisperModel(model_size, device="cpu", compute_type="int8", download_root=str(cache_dir))
            _WHISPER_CACHE[model_size] = model

        import soundfile as sf
        audio_np, _sr = sf.read(str(wav_path), dtype="float32")
        if audio_np.ndim > 1:
            audio_np = audio_np.mean(axis=1).astype("float32")

        lang_arg = None if language in ("", "auto") else language
        bilingual_prompt = (
            "এই SaaS tutorial-এ আমরা Dashboard, Login, Settings, Button, Menu, Filter, Search, Export, Upload, Save, API এবং Email OTP অপশনগুলো দেখব।"
            if lang_arg in ("bn", None)
            else None
        )
        segments, info = model.transcribe(
            audio_np,
            language=lang_arg,
            initial_prompt=bilingual_prompt,
            vad_filter=True,
        )
        cues = []
        for seg in segments:
            txt = (seg.text or "").strip()
            if txt:
                cues.append({"start": round(float(seg.start), 2), "end": round(float(seg.end), 2), "text": txt})
        detected = getattr(info, "language", None) or (language if language != "auto" else "en")
        return cues, detected
    finally:
        if wav_path.is_file():
            wav_path.unlink(missing_ok=True)


def _group_cues_into_steps(
    cues: list[dict[str, Any]],
    total_dur: float,
    lang: str,
    target_step_sec: float = 8.0,
) -> list[dict[str, Any]]:
    """Group transcript cues into clean 6-12s tutorial steps (or equal segments if silent)."""
    if not cues:
        n_steps = max(2, min(8, int(round(total_dur / max(4.0, target_step_sec)))))
        seg_len = total_dur / n_steps
        steps = []
        for i in range(n_steps):
            st = round(i * seg_len, 2)
            et = round(min(total_dur, (i + 1) * seg_len), 2)
            title = f"ধাপ {str(i+1).translate(BN_DIGITS)}: ফিচার ডেমো" if lang == "bn" else f"Step {i+1}: Walkthrough"
            narr = (
                f"এই ধাপে আমরা সিস্টেমের {str(i+1).translate(BN_DIGITS)} নম্বর অংশটি দেখব।"
                if lang == "bn"
                else f"In step {i+1}, let us walk through this key part of the workflow."
            )
            steps.append({"start": st, "end": et, "title": title, "narration": narr, "callout": title})
        return steps

    steps: list[dict[str, Any]] = []
    bucket: list[dict[str, Any]] = []
    b_start = cues[0]["start"]

    for c in cues:
        bucket.append(c)
        span = c["end"] - b_start
        if span >= target_step_sec:
            text = " ".join(x["text"] for x in bucket)
            steps.append({"start": b_start, "end": c["end"], "narration": text})
            bucket = []
            b_start = c["end"]
    if bucket:
        text = " ".join(x["text"] for x in bucket)
        if steps and (bucket[-1]["end"] - b_start) < 2.5:
            steps[-1]["end"] = bucket[-1]["end"]
            steps[-1]["narration"] += " " + text
        else:
            steps.append({"start": b_start, "end": bucket[-1]["end"], "narration": text})

    for i, stp in enumerate(steps):
        words = stp["narration"].split()
        short_title = " ".join(words[:5]).rstrip(".,!?।")
        if not short_title:
            short_title = f"ধাপ {str(i+1).translate(BN_DIGITS)}" if lang == "bn" else f"Step {i+1}"
        stp["title"] = short_title
        stp["callout"] = " ".join(words[:4]).rstrip(".,!?।") or short_title
    return steps


def _slice_video_clip(src: Path, dest: Path, start: float, duration: float) -> bool:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return False
    cmd = [
        ffmpeg, "-y",
        "-i", str(src),
        "-ss", f"{max(0.0, start):.2f}",
        "-t", f"{max(0.8, duration):.2f}",
        "-an",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "22",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(dest),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return proc.returncode == 0 and dest.is_file() and dest.stat().st_size > 0


def _slice_audio_clip(src: Path, dest: Path, start: float, duration: float) -> bool:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return False
    cmd = [
        ffmpeg, "-y",
        "-i", str(src),
        "-ss", f"{max(0.0, start):.2f}",
        "-t", f"{max(0.8, duration):.2f}",
        "-vn",
        "-ac", "2",
        "-ar", "44100",
        "-af", "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-b:a", "192k",
        str(dest),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return proc.returncode == 0 and dest.is_file() and dest.stat().st_size > 1000


async def _polish_steps_with_ai_if_configured(
    steps: list[dict[str, Any]],
    product_name: str,
    lang: str,
    provider: str,
    model: str,
    cf_acc: str,
    oc_url: str,
) -> list[dict[str, Any]]:
    """AI Director pass to rewrite raw transcript into clear, easy-to-follow SaaS tutorial narration + titles & callouts."""
    api_key = get_ai_api_key(provider)
    if not api_key or not steps:
        return steps
    lang_label = (
        "natural conversational Unicode Bangla (বাংলা) mixed with English technical/UI words kept in English script "
        "(e.g., Dashboard, Login, Settings, Button, Filter, Export, API, Email OTP — never transliterate English words into Bangla)"
        if lang == "bn"
        else "clear, friendly SaaS tutorial English"
    )
    compact = [
        {"i": i, "dur": round(s["end"] - s["start"], 1), "text": s["narration"][:240]}
        for i, s in enumerate(steps)
    ]
    try:
        raw = await ai_director_service._call_provider(
            provider=provider,
            model=model,
            system_prompt=(
                f"You are a senior SaaS Tutorial Director. Given raw screen-recording transcript steps for '{product_name}', "
                f"rewrite each step in {lang_label} so viewers easily understand the feature & click actions: "
                "1) 'title': punchy step heading (max 5 words), "
                "2) 'callout': crisp UI annotation label (max 4 words), "
                "3) 'narration': smooth, polished tutorial voiceover script fitting roughly 'dur' seconds (keep all facts accurate). "
                'Return ONLY JSON array: [{"i":0,"title":"...","callout":"...","narration":"..."}]'
            ),
            user_prompt=f"Product: {product_name}\nSteps:\n{json.dumps(compact, ensure_ascii=False)}",
            api_key=api_key,
            cloudflare_account_id=cf_acc,
            opencode_base_url=oc_url,
        )
        m = re.search(r"\[[\s\S]*\]", raw)
        if m:
            arr = json.loads(m.group(0))
            for item in arr:
                idx = int(item.get("i", -1))
                if 0 <= idx < len(steps):
                    if item.get("title"):
                        steps[idx]["title"] = str(item["title"])[:60]
                    if item.get("callout"):
                        steps[idx]["callout"] = str(item["callout"])[:48]
                    if item.get("narration") and str(item["narration"]).strip():
                        steps[idx]["narration"] = str(item["narration"]).strip()
    except Exception:
        pass
    return steps


async def _analyze_video_with_gemini(
    video_path: Path,
    total_dur: float,
    product_name: str,
    language: str,
    model: str = "gemini-2.5-flash",
) -> dict[str, Any] | None:
    """Use Gemini multimodal (audio + video) to transcribe Banglish/English, write an explained script, and locate exact UI boxes."""
    api_key = get_ai_api_key("gemini")
    if not api_key or not video_path.is_file() or video_path.stat().st_size > 18 * 1024 * 1024:
        return None
    ext = video_path.suffix.lower()
    mime = "video/webm" if ext == ".webm" else ("video/quicktime" if ext == ".mov" else "video/mp4")
    b64 = base64.b64encode(video_path.read_bytes()).decode("ascii")
    lang_pref = (
        "CRITICAL: Write ALL 'title', 'callout', and 'narration' in natural conversational Unicode Bangla (বাংলা), "
        "keeping ONLY English UI button/menu names (e.g. Dashboard, + Add Worker, Registration, Settings, Filter, Search, Submit, Save) in English script. NEVER write pure English sentences for narration."
        if language == "bn"
        else ("auto-detect: if the speaker speaks Bangla, you MUST write 'language':'bn' and write ALL 'title', 'callout', and 'narration' in natural Unicode Bangla (বাংলা) keeping English UI terms in English script; if spoken in English, write clear English" if language == "auto" else "clear SaaS tutorial English")
    )
    prompt = (
        f"Analyze this {total_dur:.1f}-second SaaS screen recording for '{product_name}'. "
        f"Listen to the voiceover and watch every UI screen, button, and click carefully.\n"
        f"Language instruction: {lang_pref}.\n"
        "Return ONLY valid JSON with:\n"
        "1) 'language': 'bn' or 'en'\n"
        "2) 'cues': accurate transcript cues [{'start': 0.0, 'end': 4.5, 'text': '...'}]\n"
        "3) 'steps': 2 to 7 sequential tutorial steps covering the video [{'start': 0.0, 'end': 8.0, 'title': 'max 6 words', "
        "'callout': 'max 4 words for UI element', 'narration': '2-3 clear, well-explained tutorial sentences describing what is shown and what the user clicks', "
        "'box': [x_pct, y_pct, w_pct, h_pct]}]\n"
        "For 'box': give tight 0..100 percentage coordinates (top-left x_pct, y_pct, width w_pct, height h_pct) around the exact UI button/area clicked (for a top-right button like '+ Add Worker', w_pct is ~6-10 and h_pct is ~4-6; set 'box': null for general overview steps)."
    )
    mdl = model if model.startswith("gemini-") else "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"inline_data": {"mime_type": mime, "data": b64}}, {"text": prompt}]}],
        "generationConfig": {"temperature": 0.25, "responseMimeType": "application/json"},
    }
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                return None
            data = resp.json()
        txt = data["candidates"][0]["content"]["parts"][0]["text"]
        m = re.search(r"\{[\s\S]*\}", txt)
        if not m:
            return None
        parsed = json.loads(m.group(0))
        if isinstance(parsed.get("steps"), list) and len(parsed["steps"]) > 0:
            return parsed
    except Exception:
        return None
    return None


async def build_saas_tutorial_project(
    db: Session,
    video_path: Path,
    original_filename: str,
    project_name: str = "",
    language: str = "auto",
    look: str = "light",
    accent: str = "teal",
    voice_mode: str = "generate",  # "generate" | "original"
    voice_id: str = "",
    srt_text: str | None = None,
    add_annotations: bool = True,
    add_zoom: bool = True,
    add_bgm_sfx: bool = True,
    ai_provider: str = "gemini",
    ai_model: str = "gemini-2.0-flash",
    cf_acc: str = "",
    oc_url: str = "",
) -> dict[str, Any]:
    info = probe_media(video_path)
    total_vid_dur = max(3.0, float(info.get("duration_seconds") or 12.0))

    # 1. Try multimodal Gemini video+audio analysis first (unless user supplied custom .srt)
    cues: list[dict[str, Any]] = []
    steps: list[dict[str, Any]] = []
    title_base = project_name.strip() or Path(original_filename).stem.replace("_", " ").replace("-", " ").title()
    detected_lang = language if language in ("en", "bn") else "en"

    if not (srt_text and srt_text.strip()):
        gm = await _analyze_video_with_gemini(video_path, total_vid_dur, title_base, language, ai_model)
        if gm:
            detected_lang = "bn" if gm.get("language") == "bn" else "en"
            cues = [
                {"start": float(c.get("start", 0)), "end": float(c.get("end", 2)), "text": str(c.get("text", "")).strip()}
                for c in (gm.get("cues") or [])
                if str(c.get("text", "")).strip()
            ]
            for stp in gm.get("steps") or []:
                s_t = max(0.0, float(stp.get("start", 0)))
                e_t = min(total_vid_dur, max(s_t + 2.0, float(stp.get("end", s_t + 6.0))))
                box = stp.get("box") if isinstance(stp.get("box"), list) and len(stp.get("box")) == 4 else None
                steps.append({
                    "start": s_t,
                    "end": e_t,
                    "title": str(stp.get("title") or "Walkthrough")[:64],
                    "callout": str(stp.get("callout") or "Key Action")[:48],
                    "narration": str(stp.get("narration") or "").strip(),
                    "box": box,
                })

    if not steps:
        if srt_text and srt_text.strip():
            parsed_subs = parse_srt_or_vtt(srt_text)
            cues = [{"start": s["start_time"], "end": s["end_time"], "text": s["text"]} for s in parsed_subs]
            detected_lang = "bn" if any("\u0980" <= ch <= "\u09ff" for ch in srt_text) else (language if language != "auto" else "en")
        else:
            cues, detected_lang = transcribe_video_to_cues(video_path, language=language)

    lang = "bn" if (language == "bn" or (language == "auto" and detected_lang == "bn")) else "en"
    srt_output = build_srt_text(cues) if cues else ""

    if not steps:
        steps = _group_cues_into_steps(cues, total_vid_dur, lang)
        steps = await _polish_steps_with_ai_if_configured(steps, title_base, lang, ai_provider, ai_model, cf_acc, oc_url)

    p = Project(
        name=f"{title_base} · Tutorial"[:160],
        product_name=title_base[:160],
        category="education",
        description=f"Auto-generated SaaS Tutorial from {original_filename} ({len(steps)} steps, {lang.upper()})",
        language=lang,
        aspect_ratio="16:9",
        resolution="1080p",
        fps=30,
        status="draft",
    )
    db.add(p)
    db.flush()

    proj_dir = PROJECTS_DIR / p.id
    assets_dir = proj_dir / "assets"
    for d in (proj_dir, assets_dir, proj_dir / "thumbnails"):
        d.mkdir(parents=True, exist_ok=True)

    # Save generated SRT file in project folder
    srt_file = proj_dir / "transcript.srt"
    if srt_output:
        srt_file.write_text(srt_output, encoding="utf-8")

    dark = look == "dark"
    txt_col = "#f8fafc" if dark else "#0b1020"
    acc_map = {"indigo": "#4f46e5", "sky": "#0284c7", "pink": "#db2777", "teal": "#0d9488", "orange": "#ea580c"}
    acc_hex = acc_map.get(accent, "#0d9488")
    shadow = (
        "0 24px 60px rgba(0,0,0,0.55), 0 0 70px rgba(45,212,191,0.2)"
        if dark
        else "0 2px 4px rgba(15,23,42,0.05), 0 18px 40px rgba(13,148,136,0.14)"
    )
    font_fam = "'Kalpurush', 'Nirmala UI', 'Plus Jakarta Sans', 'Inter', sans-serif" if lang == "bn" else "'Plus Jakarta Sans', 'Inter', sans-serif"
    eff_voice = voice_id.strip() or ("bn-BD-PradeepNeural" if lang == "bn" else "en-IN-PrabhatNeural")

    sub_style = json.dumps({
        "fontFamily": font_fam, "fontSize": 36, "fontWeight": 700,
        "color": "#f8fafc", "backgroundColor": "rgba(9, 13, 22, 0.88)",
        "highlightColor": acc_hex, "borderRadius": 14, "bottom": 48,
        "outlineWidth": 0, "textShadow": "0 2px 6px rgba(0,0,0,0.45)",
    })

    # Annotation target positions rotated per step so tutorial feels alive
    ANNOT_POS = [(1180, 480), (760, 560), (1120, 620), (820, 440)]
    created_scenes: list[Scene] = []
    offset = 0.0

    for idx, stp in enumerate(steps):
        clip_dur = max(2.5, float(stp["end"] - stp["start"]))
        clip_path = assets_dir / f"clip_step_{idx+1}_{uuid.uuid4().hex[:6]}.mp4"
        sliced = _slice_video_clip(video_path, clip_path, stp["start"], clip_dur)

        clip_asset: Asset | None = None
        if sliced:
            cinfo = probe_media(clip_path)
            clip_asset = Asset(
                project_id=p.id, filename=clip_path.name, original_filename=f"Step_{idx+1}_Clip.mp4",
                display_name=f"Step {idx+1} Screen Clip", media_type="video", mime_type="video/mp4",
                relative_path=clip_path.relative_to(PROJECTS_DIR.parent).as_posix(),
                size_bytes=clip_path.stat().st_size,
                width=cinfo.get("width"), height=cinfo.get("height"),
                duration_seconds=cinfo.get("duration_seconds") or clip_dur,
            )
            db.add(clip_asset)
            db.flush()

        # Generate Studio Voiceover OR slice clean original voiceover from uploaded video
        vo_asset: Asset | None = None
        vo_dur = clip_dur
        if voice_mode == "original":
            out_vo = assets_dir / f"orig_vo_step_{idx+1}_{uuid.uuid4().hex[:6]}.mp3"
            if _slice_audio_clip(video_path, out_vo, stp["start"], clip_dur):
                vo_dur = probe_media(out_vo).get("duration_seconds") or clip_dur
                vo_asset = Asset(
                    project_id=p.id, filename=out_vo.name, original_filename=f"Step_{idx+1}_Original_Voice.mp3",
                    display_name=f"Step {idx+1} Original Voice", media_type="audio", mime_type="audio/mpeg",
                    relative_path=out_vo.relative_to(PROJECTS_DIR.parent).as_posix(),
                    size_bytes=out_vo.stat().st_size, duration_seconds=vo_dur,
                )
                db.add(vo_asset)
                db.flush()
        elif voice_mode == "generate" and stp["narration"].strip():
            try:
                step_voice = eff_voice
                if any("\u0980" <= ch <= "\u09ff" for ch in stp["narration"]) and not step_voice.startswith("bn-"):
                    is_fem = any(k in step_voice.lower() for k in ("neerja", "nabanita", "tanishaa"))
                    step_voice = "bn-BD-NabanitaNeural" if is_fem else "bn-BD-PradeepNeural"
                out_vo = await generate_local_speech(
                    engine="edge_tts", text=stp["narration"],
                    output_base=assets_dir / f"vo_step_{idx+1}_{uuid.uuid4().hex[:6]}",
                    voice=step_voice, rate="+2%",
                )
                vo_dur = probe_media(out_vo).get("duration_seconds") or clip_dur
                vo_asset = Asset(
                    project_id=p.id, filename=out_vo.name, original_filename=f"Step_{idx+1}_Voice.mp3",
                    display_name=f"Step {idx+1} Voiceover", media_type="audio", mime_type="audio/mpeg",
                    relative_path=out_vo.relative_to(PROJECTS_DIR.parent).as_posix(),
                    size_bytes=out_vo.stat().st_size, duration_seconds=vo_dur,
                )
                db.add(vo_asset)
                db.flush()
            except Exception:
                vo_asset = None

        scene_dur = round(max(clip_dur, vo_dur + 0.4), 2)
        step_label = f"ধাপ {str(idx+1).zfill(2).translate(BN_DIGITS)}" if lang == "bn" else f"STEP {str(idx+1).zfill(2)}"

        sc = Scene(
            project_id=p.id, position=idx,
            name=f"{step_label}: {stp['title']}"[:160],
            scene_type="demo",
            narration=stp["narration"],
            on_screen_text=stp["title"],
            duration_seconds=scene_dur,
            transition="fade" if idx == 0 else ("slide" if idx % 2 == 1 else "zoom"),
            transition_duration=0.5,
            background_json=json.dumps({"type": "mesh", "look": look, "accent": accent}),
        )
        db.add(sc)
        db.flush()

        # Step Badge + Unicode Title (kinetic word-by-word + morphIn)
        db.add(Layer(
            scene_id=sc.id, name="Step Badge", layer_type="text", content=step_label,
            x=260, y=92, width=210, height=50, start_time=0.05, end_time=scene_dur, z_index=6,
            style_json=json.dumps({"fontFamily": font_fam, "fontSize": 22, "fontWeight": 800, "color": "#ffffff", "backgroundColor": acc_hex, "borderRadius": 25, "padding": 10}),
            animation_json=json.dumps({"entrance": {"preset": "morphIn", "duration": 0.5, "delay": 0.05}}),
        ))
        db.add(Layer(
            scene_id=sc.id, name="Step Title", layer_type="text", content=stp["title"],
            x=1040, y=92, width=1240, height=74, start_time=0.1, end_time=scene_dur, z_index=5,
            style_json=json.dumps({"fontFamily": font_fam, "fontSize": 50, "fontWeight": 800, "color": txt_col, "textAlign": "left", "letterSpacing": -1.5, "kineticWords": True}),
            animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.55, "delay": 0.1}}),
        ))

        # Browser-Framed Screen Recording Clip (exact 1280x720 16:9 + 32px header = 1280x752, zero crop)
        if clip_asset:
            tilt_dir = "left" if idx % 2 == 0 else "right"
            v_lyr = Layer(
                scene_id=sc.id, asset_id=clip_asset.id, name=f"Screen Clip {idx+1}", layer_type="screen_recording",
                x=960, y=535, width=1280, height=752, start_time=0.0, end_time=scene_dur, z_index=2,
                style_json=json.dumps({"deviceFrame": "browser", "frameTitle": f"{title_base} — {step_label}", "objectFit": "contain", "borderRadius": 18, "shadow": shadow}),
                animation_json=json.dumps({
                    "entrance": {"preset": "angleZoomIn", "duration": 0.65, "delay": 0.0, "direction": tilt_dir, "intensity": 0.85},
                    "advanced": {"preset": "none"} if add_annotations else ({"preset": "angleZoom", "direction": tilt_dir, "intensity": 0.45} if add_zoom else {"preset": "none"}),
                }),
            )
            db.add(v_lyr)
            db.flush()
            if add_zoom and not add_annotations:
                t1, t2 = 1.0, 2.2
                t3, t4 = max(3.0, scene_dur - 1.4), max(3.8, scene_dur - 0.4)
                for prop, pts in [
                    ("scale_x", [(0.0, 1.0), (t1, 1.0), (t2, 1.15), (t3, 1.15), (t4, 1.0)]),
                    ("scale_y", [(0.0, 1.0), (t1, 1.0), (t2, 1.15), (t3, 1.15), (t4, 1.0)]),
                ]:
                    for ts, val in pts:
                        db.add(Keyframe(layer_id=v_lyr.id, property=prop, timestamp=round(ts, 2), value=float(val), easing="easeInOut"))

        # Animated Annotation (mapped to exact UI box inside Browser frame) + Live Cursor Click
        if add_annotations:
            box = stp.get("box")
            has_box = isinstance(box, list) and len(box) == 4
            if has_box:
                bx, by, bw, bh = [float(v) for v in box]
                # Exact 16:9 video frame sits at x=[320..1600], y=[191..911] (below 32px header)
                ax = round(320.0 + ((bx + bw * 0.5) / 100.0) * 1280.0)
                ay = round(191.0 + ((by + bh * 0.5) / 100.0) * 720.0)
                aw = round(max(110.0, min(520.0, (bw / 100.0) * 1280.0 + 22.0)))
                ah = round(max(44.0, min(250.0, (bh / 100.0) * 720.0 + 16.0)))
                ax = max(240, min(1680, ax))
                ay = max(210, min(860, ay))
                pill_y = ay + int(ah * 0.5) + 42 if ay < 350 else ay - int(ah * 0.5) - 42

                db.add(Layer(
                    scene_id=sc.id, name="Highlight Area", layer_type="highlight_box", content="",
                    x=ax, y=ay, width=aw, height=ah, start_time=0.8, end_time=max(1.5, scene_dur - 0.5), z_index=7,
                    style_json=json.dumps({"borderColor": acc_hex, "borderWidth": 4, "borderRadius": 14, "fill": acc_hex, "fillOpacity": 0.1, "glow": True}),
                    animation_json=json.dumps({"entrance": {"preset": "drawOn", "duration": 0.65, "delay": 0.0}, "emphasis": {"preset": "pulse", "intensity": 0.45}}),
                ))
                db.add(Layer(
                    scene_id=sc.id, name="Callout Pill", layer_type="text", content=stp["callout"],
                    x=max(260, min(1620, ax)), y=pill_y, width=360, height=52, start_time=1.0, end_time=max(1.6, scene_dur - 0.5), z_index=8,
                    style_json=json.dumps({"fontFamily": font_fam, "fontSize": 21, "fontWeight": 700, "color": "#ffffff", "backgroundColor": acc_hex, "borderRadius": 14, "padding": 10, "shadow": f"0 12px 28px {acc_hex}55"}),
                    animation_json=json.dumps({"entrance": {"preset": "morphIn", "duration": 0.45, "delay": 0.0}}),
                ))
                db.add(Layer(
                    scene_id=sc.id, name="UI Click Cursor", layer_type="saas_widget", content="",
                    x=ax, y=ay, width=120, height=120, start_time=0.9, end_time=min(scene_dur, 3.2), z_index=9,
                    style_json=json.dumps({"widgetType": "cursor_click", "clickTime": 0.95, "startOffsetX": -110, "startOffsetY": 70}),
                    animation_json=json.dumps({"entrance": {"preset": "fadeIn", "duration": 0.2}}),
                ))

        if vo_asset:
            db.add(AudioTrack(
                project_id=p.id, scene_id=sc.id, asset_id=vo_asset.id,
                name=f"Voice {step_label}", track_type="voiceover",
                start_time=round(offset + 0.15, 2), duration=round(vo_dur, 2),
                volume=1.0, fade_in=0.05, fade_out=0.08, ducking_enabled=False,
            ))

        # Create tight timestamped subtitle cues from cues overlapping this step (instead of 1 giant 25s block)
        step_cues = [
            c for c in cues
            if c["end"] > stp["start"] + 0.1 and c["start"] < stp["end"] - 0.1
        ]
        if step_cues:
            for c_i, c in enumerate(step_cues):
                cs = max(0.0, c["start"] - stp["start"])
                ce = min(scene_dur - 0.1, max(cs + 1.0, c["end"] - stp["start"]))
                db.add(SubtitleTrack(
                    project_id=p.id, scene_id=sc.id, text=c["text"],
                    start_time=round(offset + cs, 2), end_time=round(offset + ce, 2),
                    style_json=sub_style, position_order=idx * 20 + c_i,
                ))
        else:
            db.add(SubtitleTrack(
                project_id=p.id, scene_id=sc.id, text=stp["narration"],
                start_time=round(offset + 0.15, 2), end_time=round(offset + scene_dur - 0.15, 2),
                style_json=sub_style, position_order=idx,
            ))
        created_scenes.append(sc)
        offset += scene_dur

    total_dur = max(4.0, offset)

    # Auto-Ducking Calm Tutorial BGM + Auto-SFX Mix
    if add_bgm_sfx:
        try:
            bgm_wav = assets_dir / f"tutorial_bgm_{uuid.uuid4().hex[:6]}.wav"
            bgm_dur = write_wav(bgm_wav, bgm_synth.generate_bgm("calm_tutorial", duration=total_dur, seed=5))
            ba = Asset(
                project_id=p.id, filename=bgm_wav.name, original_filename="Calm_Tutorial_BGM.wav",
                display_name="BGM · Calm Tutorial", media_type="audio", mime_type="audio/wav",
                relative_path=bgm_wav.relative_to(PROJECTS_DIR.parent).as_posix(),
                size_bytes=bgm_wav.stat().st_size, duration_seconds=bgm_dur,
            )
            db.add(ba)
            db.flush()
            db.add(AudioTrack(
                project_id=p.id, asset_id=ba.id, name="BGM · Calm Tutorial (Auto-Duck)",
                track_type="music", start_time=0.0, duration=round(bgm_dur, 2),
                volume=0.14, fade_in=0.8, fade_out=1.8, ducking_enabled=True, ducking_level=0.15,
            ))
        except Exception:
            pass

        try:
            sfx_buf = np.zeros((int(round((total_dur + 1.0) * SR)), 2))

            def add_s(rel_wav: str, at_sec: float, gain: float = 0.5):
                fp = ASSETS_DIR / "sfx" / rel_wav
                if not fp.is_file():
                    return
                with wave.open(str(fp), "rb") as w:
                    raw = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768.0
                    sig = raw.reshape(-1, 2) if w.getnchannels() == 2 else np.stack([raw, raw], axis=1)
                i = max(0, int(round(at_sec * SR)))
                j = min(len(sfx_buf), i + len(sig))
                if j > i:
                    sfx_buf[i:j] += sig[: j - i] * gain

            cur_off = 0.0
            lk = "dark" if dark else "light"
            for idx, sc in enumerate(created_scenes):
                if idx == 0:
                    add_s(f"{lk}/transition/light_sweep_v1.wav", 0.05, 0.5)
                else:
                    add_s(f"{lk}/transition/push_slide_v{(idx % 2) + 1}.wav", max(0.0, cur_off - 0.12), 0.55)
                add_s(f"{lk}/ui/pop_v{(idx % 3) + 1}.wav", cur_off + 0.1, 0.42)
                if add_annotations:
                    add_s(f"{lk}/emphasis/shimmer_v1.wav", cur_off + 0.85, 0.42)
                cur_off += sc.duration_seconds

            sfx_wav = assets_dir / f"tutorial_sfx_{uuid.uuid4().hex[:6]}.wav"
            sfx_dur = write_wav(sfx_wav, normalize(sfx_buf[: int(round(total_dur * SR))], -6.0))
            sa = Asset(
                project_id=p.id, filename=sfx_wav.name, original_filename="Tutorial_Auto_SFX.wav",
                display_name="Tutorial Auto SFX", media_type="audio", mime_type="audio/wav",
                relative_path=sfx_wav.relative_to(PROJECTS_DIR.parent).as_posix(),
                size_bytes=sfx_wav.stat().st_size, duration_seconds=sfx_dur,
            )
            db.add(sa)
            db.flush()
            db.add(AudioTrack(
                project_id=p.id, asset_id=sa.id, name="Auto SFX (Steps & Annotations)",
                track_type="sfx", start_time=0.0, duration=round(sfx_dur, 2),
                volume=0.65, fade_in=0.0, fade_out=0.2, ducking_enabled=True, ducking_level=0.5,
            ))
        except Exception:
            pass

    db.commit()
    db.refresh(p)
    return {"project": p, "steps_count": len(created_scenes), "language": lang, "srt_generated": bool(srt_output)}
