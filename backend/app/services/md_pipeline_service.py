"""Structured Video Direction (.md) Parser & Full Auto-Production Pipeline.

Upload a filled .md file -> automatically builds:
- Project + Scenes (Aurora Light / Cinematic Dark mesh backgrounds + transitions)
- Local Asset Locate (copies referenced files from Asset Root)
- Live Website Capture (headless Chrome desktop/mobile screenshots or scroll MP4)
- Device Mockups (Browser Window, Phone Mockup, Terminal Code Preview) + SaaS Zoom Keyframes
- Emotional Voiceover per Scene + Synced Styled Subtitles
- Custom Auto-Ducking BGM + Auto-SFX Mix
"""
from __future__ import annotations

import json
import re
import shutil
import uuid
import wave
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from sqlalchemy.orm import Session

from app.core.config import ASSETS_DIR, PROJECTS_DIR, ROOT_DIR
from app.models import Asset, AudioTrack, Keyframe, Layer, Project, Scene, SubtitleTrack
from app.services.audio_synth import bgm as bgm_synth
from app.services.audio_synth.dsp import SR, normalize, write_wav
from app.services.local_tts_service import generate_local_speech
from app.services.media_service import probe_media
from app.services.web_capture_service import capture_screenshot, capture_scroll_video

DEMO_DIRECTION_MD = """# Project: FlowDesk SaaS Launch Promo
Product: FlowDesk
Category: saas
Aspect Ratio: 16:9
Resolution: 1080p
FPS: 30
Language: en
Look: light
Accent: indigo
Voice: en-US-AndrewNeural
BGM: airy_corporate
SFX: rich
Asset Root: D:\\Product_Video_Studio_Local_Windows_Pro\\Product_Video_Studio_Local\\MHVideo\\Video\\screenshots

## Scene 1: Opening Hook (5s, fade)
- Look: light
- Accent: indigo
- Eyebrow: INTRODUCING FLOWDESK
- Headline: Run your whole team\\nfrom one calm workspace
- Subline: Plan, automate, and ship together without tab chaos.
- Cards: Zero Manual Reports; Instant Lead Alerts; 1-Click Automations
- Emotion: excited
- Narration: Stop juggling ten disconnected tools. Meet FlowDesk, the calm workspace built for modern teams.

## Scene 2: Live App Showcase (7s, slide)
- Look: light
- Accent: teal
- Headline: Live Web App Demo
- Asset: 02-booking-wizard.png
- Asset Mobile: 10-mobile-booking.png
- Mockup: browser
- Frame Title: app.flowdesk.io/dashboard
- Zoom: true
- Eyebrow: ZERO SETUP · INSTANT SYNC
- Emotion: friendly
- Narration: Every workflow, schedule, and customer update stays in sync across desktop and mobile in real time.

## Scene 3: Live Website Auto-Capture (6s, zoom)
- Look: dark
- Accent: sky
- Headline: Capture Any Live Website Automatically
- Capture URL: https://example.com
- Capture Mode: desktop
- Mockup: browser
- Frame Title: example.com
- Zoom: true
- Emotion: friendly
- Narration: Need fresh visuals from your live web app? Studio opens the URL automatically and frames it in a clean device mockup.

## Scene 4: Developer & AI Ready (6s, slide)
- Look: dark
- Accent: teal
- Headline: API & AI Agent Ready
- Terminal: GET /api/v2/status -> 200 OK; Accept: application/json -> READY; OpenAPI 3.1 + Webhooks -> PASS
- Frame Title: bash — flowdesk-cli
- Asset: 07-photo-gallery.png
- Mockup: browser
- Zoom: true
- Emotion: serious
- Narration: Built for developers and AI agents out of the box with clean REST endpoints and instant webhooks.

## Scene 5: Call to Action (5s, crossfade)
- Look: dark
- Accent: indigo
- Eyebrow: START FREE TODAY
- Headline: Ready to ship faster?
- Subline: flowdesk.io · No credit card required
- CTA: Start Free Trial ->
- Emotion: excited
- Narration: Start your free trial today and see how effortless team operations can be.
"""

EMOTION_RATES = {
    "excited": "+6%",
    "friendly": "+3%",
    "calm": "+0%",
    "neutral": "+0%",
    "serious": "-3%",
    "dramatic": "-5%",
}

TR_SFX_MAP = {
    "fade": "swoosh_air",
    "crossfade": "swoosh_air",
    "slide": "push_slide",
    "wipe": "whoosh_fast",
    "zoom": "zoom_through",
    "push": "push_slide",
    "blur": "light_sweep",
}

ACCENT_COLORS = {
    "indigo": ("#4f46e5", "#818cf8"),
    "sky": ("#0284c7", "#38bdf8"),
    "pink": ("#db2777", "#f472b6"),
    "teal": ("#0d9488", "#2dd4bf"),
    "orange": ("#ea580c", "#fb923c"),
}


def is_structured_direction_md(md_text: str) -> bool:
    return bool(re.search(r"^##\s+Scene\s+\d+", md_text, flags=re.IGNORECASE | re.MULTILINE))


def parse_direction_md(md_text: str) -> dict[str, Any]:
    lines = md_text.splitlines()
    meta: dict[str, str] = {}
    scenes: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.startswith("# ") and "project" not in meta:
            m = re.match(r"^#\s*(?:Project\s*:\s*)?(.+)$", line, re.I)
            if m:
                meta["project"] = m.group(1).strip()
            continue

        sec = re.match(r"^##\s+(?:Scene\s+\d+\s*[:\-]\s*)?(.+?)(?:\(([^)]+)\))?\s*$", line, re.I)
        if sec:
            name = sec.group(1).strip()
            paren = (sec.group(2) or "").strip()
            dur = 5.0
            tr = "fade"
            if paren:
                dm = re.search(r"(\d+(?:\.\d+)?)\s*s", paren, re.I)
                if dm:
                    dur = float(dm.group(1))
                for cand in ("crossfade", "dipToBlack", "fade", "slide", "wipe", "zoom", "blur", "push", "none"):
                    if cand.lower() in paren.lower():
                        tr = cand
                        break
            cur = {"name": name, "duration_seconds": dur, "transition": tr, "fields": {}}
            scenes.append(cur)
            continue

        kv = re.match(r"^(?:[-*]\s+)?([A-Za-z][A-Za-z0-9 _\-]{1,30})\s*:\s*(.+)$", line)
        if kv:
            k = kv.group(1).strip().lower().replace(" ", "_").replace("-", "_")
            v = kv.group(2).strip()
            if cur is None:
                meta[k] = v
            else:
                cur["fields"][k] = v

    return {"meta": meta, "scenes": scenes}


def _resolve_local_file(path_str: str, asset_root: str) -> Path | None:
    raw = (path_str or "").strip().strip('"').strip("'")
    if not raw:
        return None
    p = Path(raw)
    if p.is_file():
        return p
    if asset_root:
        cand = Path(asset_root.strip().strip('"')) / raw
        if cand.is_file():
            return cand
    cand2 = ROOT_DIR / raw
    if cand2.is_file():
        return cand2
    return None


def _import_asset_file(db: Session, project_id: str, src: Path, display_name: str, dest_dir: Path) -> Asset:
    ext = src.suffix.lower() or ".png"
    fname = f"{uuid.uuid4().hex[:10]}{ext}"
    dest = dest_dir / fname
    shutil.copy2(src, dest)
    is_vid = ext in (".mp4", ".mov", ".webm")
    w = h = None
    dur = None
    if is_vid:
        info = probe_media(dest)
        dur = info.get("duration_seconds")
        w, h = info.get("width"), info.get("height")
    else:
        try:
            with Image.open(dest) as im:
                w, h = im.width, im.height
        except Exception:
            pass
    rel = dest.relative_to(PROJECTS_DIR.parent).as_posix()
    asset = Asset(
        project_id=project_id,
        filename=fname,
        original_filename=src.name,
        display_name=display_name,
        media_type="video" if is_vid else "image",
        mime_type="video/mp4" if is_vid else f"image/{ext.lstrip('.') or 'png'}",
        relative_path=rel,
        size_bytes=dest.stat().st_size,
        width=w,
        height=h,
        duration_seconds=dur,
    )
    db.add(asset)
    db.flush()
    return asset


def _add_zoom_keyframes(db: Session, lyr: Layer, dur: float, zscale: float = 1.15):
    t1, t2 = 1.0, 2.2
    t3, t4 = max(3.2, dur - 1.4), max(4.0, dur - 0.4)
    for prop, pts in [
        ("scale_x", [(0.0, 1.0), (t1, 1.0), (t2, zscale), (t3, zscale), (t4, 1.0)]),
        ("scale_y", [(0.0, 1.0), (t1, 1.0), (t2, zscale), (t3, zscale), (t4, 1.0)]),
    ]:
        for ts, val in pts:
            db.add(Keyframe(layer_id=lyr.id, property=prop, timestamp=round(ts, 2), value=float(val), easing="easeInOut"))


async def build_complete_project_from_md(
    db: Session,
    md_content: str,
    project_name_override: str | None = None,
    auto_voice: bool = True,
    auto_audio: bool = True,
    auto_capture: bool = True,
) -> Project:
    parsed = parse_direction_md(md_content)
    meta = parsed["meta"]
    raw_scenes = parsed["scenes"]
    if not raw_scenes:
        raise ValueError("No '## Scene N: ...' blocks found in Markdown.")

    default_look = "dark" if (meta.get("look", "light").lower() == "dark") else "light"
    default_accent = meta.get("accent", "indigo").lower()
    if default_accent not in ACCENT_COLORS:
        default_accent = "indigo"
    asset_root = meta.get("asset_root", "")
    lang = meta.get("language", "en").lower()[:12]
    voice_id = meta.get("voice") or ("bn-BD-PradeepNeural" if lang == "bn" else "en-US-AndrewNeural")
    bgm_preset = meta.get("bgm", "airy_corporate" if default_look == "light" else "cinematic_pulse").lower()
    if bgm_preset not in bgm_synth.PRESETS:
        bgm_preset = "airy_corporate"
    sfx_level = meta.get("sfx", "rich").lower()

    p = Project(
        name=(project_name_override or meta.get("project") or "Direction Video Project")[:160],
        product_name=(meta.get("product") or meta.get("project") or "")[:160],
        category=meta.get("category", "saas")[:60],
        description=meta.get("description", "Generated from structured Video Direction (.md)"),
        language=lang,
        aspect_ratio=meta.get("aspect_ratio", "16:9")[:12],
        resolution=meta.get("resolution", "1080p")[:12],
        fps=int(meta.get("fps") or 30),
        status="draft",
    )
    db.add(p)
    db.flush()

    proj_dir = PROJECTS_DIR / p.id
    assets_dir = proj_dir / "assets"
    for d in (proj_dir, assets_dir, proj_dir / "thumbnails"):
        d.mkdir(parents=True, exist_ok=True)

    created_scenes: list[tuple[Scene, dict[str, Any]]] = []
    LIGHT_SHADOW = "0 2px 4px rgba(15,23,42,0.05), 0 18px 40px rgba(79,70,229,0.14), 0 40px 80px rgba(15,23,42,0.08)"
    DARK_SHADOW = "0 24px 60px rgba(0,0,0,0.55), 0 0 70px rgba(79,70,229,0.22)"

    for idx, sc_spec in enumerate(raw_scenes):
        f = sc_spec["fields"]
        look = f.get("look", default_look).lower()
        dark = look == "dark"
        accent = f.get("accent", default_accent).lower()
        if accent not in ACCENT_COLORS:
            accent = default_accent
        acc_dark, acc_light = ACCENT_COLORS[accent]
        acc_col = acc_light if dark else acc_dark
        txt_col = "#f8fafc" if dark else "#0b1020"
        soft_col = "#cbd5e1" if dark else "#475069"
        shadow = DARK_SHADOW if dark else LIGHT_SHADOW

        dur = max(1.5, float(sc_spec.get("duration_seconds") or 5.0))
        tr = f.get("transition") or sc_spec.get("transition") or "fade"
        narration = f.get("narration", "")
        headline = (f.get("headline") or f.get("on_screen_text") or sc_spec["name"]).replace("\\n", "\n")
        subline = f.get("subline", "").replace("\\n", "\n")
        eyebrow = f.get("eyebrow", "")
        cta_txt = f.get("cta", "")
        terminal_raw = f.get("terminal", "")
        cards_raw = f.get("cards", "")
        mockup = f.get("mockup", "browser").lower()
        frame_title = f.get("frame_title", "")
        want_zoom = f.get("zoom", "false").lower() in ("true", "yes", "1")

        sc = Scene(
            project_id=p.id,
            position=idx,
            name=sc_spec["name"][:160],
            scene_type="outro" if cta_txt else ("hook" if idx == 0 else "feature"),
            narration=narration,
            on_screen_text=headline,
            duration_seconds=dur,
            transition=tr[:40],
            transition_duration=0.55,
            background_json=json.dumps({"type": "mesh", "look": look, "accent": accent}),
        )
        db.add(sc)
        db.flush()

        # Resolve main asset (local file OR live website capture)
        main_asset: Asset | None = None
        mobile_asset: Asset | None = None

        local_src = _resolve_local_file(f.get("asset", ""), asset_root)
        if local_src:
            main_asset = _import_asset_file(db, p.id, local_src, f"S{idx+1} · {local_src.name}", assets_dir)

        mob_src = _resolve_local_file(f.get("asset_mobile", ""), asset_root)
        if mob_src:
            mobile_asset = _import_asset_file(db, p.id, mob_src, f"S{idx+1} · {mob_src.name}", assets_dir)

        cap_url = f.get("capture_url", "").strip()
        if auto_capture and cap_url and not main_asset:
            cap_mode = f.get("capture_mode", "desktop").lower()
            try:
                if cap_mode in ("scroll_record", "record", "video"):
                    out_mp4 = assets_dir / f"cap_s{idx+1}_{uuid.uuid4().hex[:6]}.mp4"
                    capture_scroll_video(cap_url, out_mp4, duration=dur, viewport="desktop", fps=p.fps)
                    main_asset = _import_asset_file(db, p.id, out_mp4, f"Web Record · {cap_url}", assets_dir)
                else:
                    out_png = assets_dir / f"cap_s{idx+1}_{uuid.uuid4().hex[:6]}.png"
                    capture_screenshot(cap_url, out_png, viewport="mobile" if cap_mode == "mobile" else "desktop")
                    main_asset = _import_asset_file(db, p.id, out_png, f"Web Capture · {cap_url}", assets_dir)
                    if cap_mode == "both":
                        out_mob = assets_dir / f"cap_s{idx+1}_mob_{uuid.uuid4().hex[:6]}.png"
                        capture_screenshot(cap_url, out_mob, viewport="mobile")
                        mobile_asset = _import_asset_file(db, p.id, out_mob, f"Mobile Capture · {cap_url}", assets_dir)
            except Exception as cap_err:
                sc.notes = f"Web capture note: {cap_err}"

        has_visual = bool(main_asset or terminal_raw)
        zoom_layers: list[Layer] = []

        # Layout composition
        if has_visual:
            # Top title + optional eyebrow
            db.add(Layer(
                scene_id=sc.id, name="Headline", layer_type="text", content=headline,
                x=960 if not eyebrow else 620, y=95, width=1400 if not eyebrow else 1080, height=85,
                start_time=0, end_time=dur, z_index=4,
                style_json=json.dumps({"fontSize": 56, "fontWeight": 800, "color": txt_col, "letterSpacing": -2, "textAlign": "center" if not eyebrow else "left"}),
                animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.6, "delay": 0.1}}),
            ))
            if eyebrow:
                db.add(Layer(
                    scene_id=sc.id, name="Eyebrow Badge", layer_type="text", content=eyebrow,
                    x=1540, y=95, width=480, height=50, start_time=0.2, end_time=dur, z_index=6,
                    style_json=json.dumps({"fontSize": 20, "fontWeight": 700, "color": "#ffffff", "backgroundColor": acc_dark, "borderRadius": 25, "padding": 10}),
                    animation_json=json.dumps({"entrance": {"preset": "popIn", "duration": 0.5, "delay": 0.25}}),
                ))

            if terminal_raw and main_asset:
                term_text = "\n".join(x.strip() for x in re.split(r";|\|", terminal_raw) if x.strip())
                db.add(Layer(
                    scene_id=sc.id, name="Terminal Card", layer_type="text", content=term_text,
                    x=490, y=555, width=720, height=400, start_time=0.2, end_time=dur, z_index=3,
                    style_json=json.dumps({"deviceFrame": "terminal", "codeTheme": "terminal", "frameTitle": frame_title or "bash — terminal", "fontSize": 23, "borderRadius": 18, "shadow": DARK_SHADOW}),
                    animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.65, "delay": 0.2}}),
                ))
                m_lyr = Layer(
                    scene_id=sc.id, asset_id=main_asset.id, name="Visual Showcase",
                    layer_type="video" if main_asset.media_type == "video" else "image",
                    x=1390, y=555, width=760, height=480, start_time=0.3, end_time=dur, z_index=2,
                    style_json=json.dumps({"deviceFrame": mockup, "frameTitle": frame_title or main_asset.display_name, "borderRadius": 18, "shadow": shadow}),
                    animation_json=json.dumps({"entrance": {"preset": "zoomIn", "duration": 0.65, "delay": 0.3}}),
                )
                db.add(m_lyr)
                db.flush()
                if want_zoom:
                    zoom_layers.append(m_lyr)
            elif terminal_raw:
                term_text = "\n".join(x.strip() for x in re.split(r";|\|", terminal_raw) if x.strip())
                db.add(Layer(
                    scene_id=sc.id, name="Terminal Card", layer_type="text", content=term_text,
                    x=960, y=555, width=1160, height=460, start_time=0.2, end_time=dur, z_index=3,
                    style_json=json.dumps({"deviceFrame": "terminal", "codeTheme": "terminal", "frameTitle": frame_title or "bash — terminal", "fontSize": 26, "borderRadius": 18, "shadow": DARK_SHADOW}),
                    animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.65, "delay": 0.2}}),
                ))
            elif main_asset:
                has_mob = mobile_asset is not None
                m_lyr = Layer(
                    scene_id=sc.id, asset_id=main_asset.id, name="Main Visual",
                    layer_type="video" if main_asset.media_type == "video" else "image",
                    x=680 if has_mob else 960, y=535, width=1120 if has_mob else 1320, height=640 if has_mob else 680,
                    start_time=0.15, end_time=dur, z_index=2,
                    style_json=json.dumps({"deviceFrame": mockup, "frameTitle": frame_title or cap_url or main_asset.display_name, "borderRadius": 18, "shadow": shadow}),
                    animation_json=json.dumps({"entrance": {"preset": "zoomIn", "duration": 0.65, "delay": 0.15}}),
                )
                db.add(m_lyr)
                db.flush()
                if want_zoom:
                    zoom_layers.append(m_lyr)
                if mobile_asset:
                    db.add(Layer(
                        scene_id=sc.id, asset_id=mobile_asset.id, name="Mobile Visual", layer_type="image",
                        x=1560, y=545, width=310, height=620, start_time=0.4, end_time=dur, z_index=4,
                        style_json=json.dumps({"deviceFrame": "phone", "borderRadius": 34, "shadow": shadow}),
                        animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.65, "delay": 0.4}}),
                    ))
        else:
            # Hero Typography + Optional Cards / CTA
            if eyebrow:
                db.add(Layer(
                    scene_id=sc.id, name="Eyebrow Badge", layer_type="text", content=eyebrow,
                    x=960, y=240, width=540, height=54, start_time=0.1, end_time=dur, z_index=5,
                    style_json=json.dumps({"fontSize": 21, "fontWeight": 700, "letterSpacing": 3, "color": "#ffffff", "backgroundColor": acc_dark, "borderRadius": 27, "padding": 10}),
                    animation_json=json.dumps({"entrance": {"preset": "popIn", "duration": 0.5, "delay": 0.1}}),
                ))
            db.add(Layer(
                scene_id=sc.id, name="Headline", layer_type="text", content=headline,
                x=960, y=445, width=1460, height=250, start_time=0.15, end_time=dur, z_index=4,
                style_json=json.dumps({"fontSize": 90, "fontWeight": 800, "color": txt_col, "lineHeight": 1.08, "letterSpacing": -2.5, "textAlign": "center"}),
                animation_json=json.dumps({"entrance": {"preset": "slideUp", "duration": 0.65, "delay": 0.2}}),
            ))
            if subline:
                db.add(Layer(
                    scene_id=sc.id, name="Subline", layer_type="text", content=subline,
                    x=960, y=625, width=1220, height=80, start_time=0.45, end_time=dur, z_index=3,
                    style_json=json.dumps({"fontSize": 34, "fontWeight": 400, "color": soft_col, "textAlign": "center"}),
                    animation_json=json.dumps({"entrance": {"preset": "fadeIn", "duration": 0.6, "delay": 0.45}}),
                ))
            if cards_raw:
                card_items = [c.strip() for c in re.split(r";|\|", cards_raw) if c.strip()][:3]
                xs = [360, 960, 1560] if len(card_items) == 3 else ([640, 1280] if len(card_items) == 2 else [960])
                card_bg = "#101a3a" if dark else "#ffffff"
                card_border = "rgba(148,163,255,0.25)" if dark else "rgba(255,255,255,0.95)"
                for ci, ctxt in enumerate(card_items):
                    db.add(Layer(
                        scene_id=sc.id, name=f"Card {ci+1}", layer_type="text", content=ctxt,
                        x=xs[ci], y=810, width=480, height=115, start_time=0.6 + ci * 0.15, end_time=dur, z_index=3,
                        style_json=json.dumps({"fontSize": 25, "fontWeight": 700, "color": txt_col, "backgroundColor": card_bg, "borderColor": card_border, "borderWidth": 1, "borderRadius": 24, "shadow": shadow, "padding": 18}),
                        animation_json=json.dumps({"entrance": {"preset": "popIn", "duration": 0.6, "delay": 0.6 + ci * 0.15}}),
                    ))
            if cta_txt:
                db.add(Layer(
                    scene_id=sc.id, name="CTA Button", layer_type="text", content=cta_txt,
                    x=960, y=790, width=520, height=88, start_time=0.6, end_time=dur, z_index=6,
                    style_json=json.dumps({"fontSize": 30, "fontWeight": 700, "color": "#ffffff", "backgroundColor": acc_dark, "borderRadius": 24, "padding": 20, "shadow": f"0 18px 40px {acc_dark}66"}),
                    animation_json=json.dumps({"entrance": {"preset": "bounceIn", "duration": 0.65, "delay": 0.6}, "emphasis": {"preset": "pulse", "intensity": 0.35}}),
                ))

        created_scenes.append((sc, {"fields": f, "look": look, "zoom_layers": zoom_layers}))

    db.flush()

    # Step 2: Emotional Voiceover + Synced Subtitles
    sub_style = json.dumps({
        "fontFamily": "'Hind Siliguri', 'Noto Sans Bengali', sans-serif" if lang == "bn" else "'Plus Jakarta Sans', 'Inter', sans-serif",
        "fontSize": 36, "fontWeight": 600, "color": "#f8fafc",
        "backgroundColor": "rgba(9, 13, 22, 0.88)", "borderRadius": 14, "bottom": 52,
        "outlineWidth": 0, "textShadow": "0 2px 6px rgba(0,0,0,0.45)",
    })

    offset = 0.0
    for idx, (sc, info) in enumerate(created_scenes):
        f = info["fields"]
        text = (sc.narration or "").strip()
        emo = f.get("emotion", "friendly").lower()
        rate = EMOTION_RATES.get(emo, "+2%")

        if auto_voice and text:
            try:
                out_vo = await generate_local_speech(
                    text=text,
                    output_base=assets_dir / f"vo_s{idx+1}_{uuid.uuid4().hex[:6]}",
                    engine="edge_tts",
                    voice=voice_id,
                    rate=rate,
                )
                vdur = probe_media(out_vo).get("duration_seconds") or sc.duration_seconds
                if vdur + 0.35 > sc.duration_seconds:
                    sc.duration_seconds = round(vdur + 0.4, 2)
                    for lyr in sc.layers:
                        if lyr.end_time < sc.duration_seconds:
                            lyr.end_time = sc.duration_seconds
                rel = out_vo.relative_to(PROJECTS_DIR.parent).as_posix()
                va = Asset(
                    project_id=p.id, filename=out_vo.name, original_filename=f"Scene_{idx+1}_Voice_{emo}.mp3",
                    display_name=f"Voice S{idx+1} ({emo})", media_type="audio", mime_type="audio/mpeg",
                    relative_path=rel, size_bytes=out_vo.stat().st_size, duration_seconds=vdur,
                )
                db.add(va)
                db.flush()
                db.add(AudioTrack(
                    project_id=p.id, scene_id=sc.id, asset_id=va.id,
                    name=f"Voice S{idx+1} ({emo})", track_type="voiceover",
                    start_time=round(offset + 0.15, 2), duration=round(vdur, 2),
                    volume=1.0, fade_in=0.05, fade_out=0.08, ducking_enabled=False,
                ))
            except Exception:
                pass

        for zlyr in info["zoom_layers"]:
            _add_zoom_keyframes(db, zlyr, sc.duration_seconds, 1.15)

        if text:
            db.add(SubtitleTrack(
                project_id=p.id, scene_id=sc.id, text=text,
                start_time=round(offset + 0.15, 2), end_time=round(offset + sc.duration_seconds - 0.15, 2),
                style_json=sub_style, position_order=idx,
            ))
        offset += sc.duration_seconds

    total_dur = max(4.0, offset)

    # Step 3: Auto-Ducking BGM + Auto-SFX Mix
    if auto_audio:
        try:
            bgm_audio = bgm_synth.generate_bgm(bgm_preset, duration=total_dur, seed=7)
            bgm_path = assets_dir / f"bgm_{uuid.uuid4().hex[:6]}.wav"
            bgm_dur = write_wav(bgm_path, bgm_audio)
            ba = Asset(
                project_id=p.id, filename=bgm_path.name, original_filename=f"BGM_{bgm_preset}.wav",
                display_name=f"BGM · {bgm_preset.replace('_', ' ').title()}", media_type="audio",
                mime_type="audio/wav", relative_path=bgm_path.relative_to(PROJECTS_DIR.parent).as_posix(),
                size_bytes=bgm_path.stat().st_size, duration_seconds=bgm_dur,
            )
            db.add(ba)
            db.flush()
            db.add(AudioTrack(
                project_id=p.id, asset_id=ba.id, name=f"BGM · {bgm_preset} (Auto-Duck)",
                track_type="music", start_time=0.0, duration=round(bgm_dur, 2),
                volume=0.45, fade_in=0.8, fade_out=1.8, ducking_enabled=True, ducking_level=0.25,
            ))
        except Exception:
            pass

        if sfx_level != "off":
            try:
                sfx_buf = np.zeros((int(round((total_dur + 1.0) * SR)), 2))

                def mix_sfx(rel_wav: str, at_sec: float, gain: float = 0.55):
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
                for idx, (sc, info) in enumerate(created_scenes):
                    lk = info["look"]
                    if idx == 0:
                        mix_sfx(f"{lk}/transition/light_sweep_v1.wav", 0.05, 0.55)
                    else:
                        tr_sfx = TR_SFX_MAP.get(sc.transition, "swoosh_air")
                        mix_sfx(f"{lk}/transition/{tr_sfx}_v{(idx % 2) + 1}.wav", max(0.0, cur_off - 0.12), 0.62)
                    mix_sfx(f"{lk}/emphasis/impact_soft_v{(idx % 2) + 1}.wav", cur_off + 0.18, 0.4)
                    if sfx_level != "minimal":
                        mix_sfx(f"{lk}/ui/pop_v{(idx % 3) + 1}.wav", cur_off + 0.35, 0.42)
                    if info["fields"].get("terminal"):
                        for k in range(4):
                            mix_sfx(f"{lk}/ui/type_key_v{(k % 4) + 1}.wav", cur_off + 0.35 + k * 0.18, 0.4)
                    if info["fields"].get("cta"):
                        mix_sfx(f"{lk}/emphasis/impact_deep_v1.wav", cur_off + 0.65, 0.52)
                        mix_sfx(f"{lk}/notification/chime_success_v1.wav", cur_off + 0.85, 0.48)
                    cur_off += sc.duration_seconds

                sfx_buf = normalize(sfx_buf[: int(round(total_dur * SR))], -5.5)
                sfx_path = assets_dir / f"sfx_{uuid.uuid4().hex[:6]}.wav"
                sfx_dur = write_wav(sfx_path, sfx_buf)
                sa = Asset(
                    project_id=p.id, filename=sfx_path.name, original_filename="Auto_SFX_Mix.wav",
                    display_name="Auto SFX Mix", media_type="audio", mime_type="audio/wav",
                    relative_path=sfx_path.relative_to(PROJECTS_DIR.parent).as_posix(),
                    size_bytes=sfx_path.stat().st_size, duration_seconds=sfx_dur,
                )
                db.add(sa)
                db.flush()
                db.add(AudioTrack(
                    project_id=p.id, asset_id=sa.id, name="Auto SFX (Transitions & UI)",
                    track_type="sfx", start_time=0.0, duration=round(sfx_dur, 2),
                    volume=0.7, fade_in=0.0, fade_out=0.2, ducking_enabled=True, ducking_level=0.55,
                ))
            except Exception:
                pass

    db.commit()
    db.refresh(p)
    return p
