import json
import mimetypes
import os
import platform
import re
import shutil
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, Form
from fastapi.responses import FileResponse, PlainTextResponse
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.db import get_db
from app.models import (
    Project, Scene, Asset, Layer, Keyframe, AudioTrack,
    SubtitleTrack, Template, BrandPreset, RenderJob, AppSetting, ClonedVoice,
)
from app.schemas.schemas import (
    ProjectCreate, ProjectUpdate, ProjectOut,
    SceneCreate, SceneUpdate, SceneOut, ReorderRequest,
    AssetUpdate, AssetOut,
    LayerCreate, LayerUpdate, LayerOut,
    KeyframeCreate, KeyframeUpdate, KeyframeOut,
    AudioTrackCreate, AudioTrackUpdate, AudioTrackOut,
    SubtitleCreate, SubtitleUpdate, SubtitleOut,
    TemplateCreate, TemplateOut,
    BrandPresetCreate, BrandPresetOut,
    RenderRequest, RenderJobOut,
    TTSRequest, LocalTTSRequest, ClonedVoiceOut, SettingsUpdate, AISettingsUpdate, AIImportMDRequest, WebCaptureRequest, AIRefineRequest, AIRefineResponse,
)
from app.services import local_tts_service, ai_director_service, md_pipeline_service, web_capture_service, tutorial_pipeline_service
from app.services.secrets_service import get_ai_api_key, set_ai_api_key
from app.core.config import (
    STORAGE_DIR, RENDERS_DIR, PROJECTS_DIR, RENDERER_DIR,
    MAX_UPLOAD_MB, ALLOWED_EXTENSIONS, APP_VERSION,
)
from app.services.media_service import (
    safe_resolve_storage_path, find_ffmpeg, find_ffprobe,
    probe_media, extract_image_info_and_thumbnail, extract_video_thumbnail,
    directory_size_bytes,
)
from app.services.secrets_service import get_elevenlabs_api_key, set_elevenlabs_api_key, mask_key
from app.services.subtitle_service import parse_srt_or_vtt, export_srt
from app.services import elevenlabs_service
from app.services.render_service import enqueue_render_job, cancel_render_job, detect_hardware_profile

router = APIRouter(prefix="/api")


def _get_setting(db: Session, key: str, default=None):
    row = db.get(AppSetting, key)
    if not row:
        return default
    try:
        return json.loads(row.value_json)
    except Exception:
        return default


def _set_setting(db: Session, key: str, value) -> None:
    row = db.get(AppSetting, key)
    encoded = json.dumps(value)
    if row:
        row.value_json = encoded
    else:
        db.add(AppSetting(key=key, value_json=encoded))


def _ensure_project_dirs(project_id: str) -> None:
    for folder in ("assets", "thumbs", "audio", "renders", "exports"):
        (PROJECTS_DIR / project_id / folder).mkdir(parents=True, exist_ok=True)


# ── Health & Diagnostics ────────────────────────────────────────────────────
@router.get("/health")
def health():
    return {"status": "ok", "app": "Product Video Studio", "version": APP_VERSION, "mode": "local"}


@router.get("/diagnostics")
def diagnostics(db: Session = Depends(get_db)):
    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    ffmpeg = find_ffmpeg(cfg_ffmpeg)
    ffprobe = find_ffprobe(cfg_ffmpeg)
    node = shutil.which("node")
    remotion_ok = (RENDERER_DIR / "node_modules" / "@remotion" / "renderer").exists() and (RENDERER_DIR / "render-entry.mjs").exists()
    hw = detect_hardware_profile(cfg_ffmpeg)
    node_ver = None
    if node:
        try:
            node_ver = subprocess.run([node, "--version"], capture_output=True, text=True, timeout=5).stdout.strip()
        except Exception:
            pass
    el_key = get_elevenlabs_api_key()
    return {
        "version": APP_VERSION,
        "platform": platform.platform(),
        "python_version": sys.version.split()[0],
        "node_path": node,
        "node_version": node_ver,
        "ffmpeg_path": ffmpeg,
        "ffprobe_path": ffprobe,
        "remotion_ready": remotion_ok,
        "hyperframes_ready": hw["hyperframes_ready"],
        "hardware": hw,
        "elevenlabs_configured": bool(el_key),
        "storage_dir": str(STORAGE_DIR),
        "renders_dir": str(RENDERS_DIR),
        "storage_bytes": directory_size_bytes(STORAGE_DIR),
        "counts": {
            "projects": db.query(Project).count(),
            "scenes": db.query(Scene).count(),
            "assets": db.query(Asset).count(),
            "render_jobs": db.query(RenderJob).count(),
        },
    }


# ── Projects ────────────────────────────────────────────────────────────────
@router.get("/projects", response_model=list[ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    return list(db.scalars(select(Project).order_by(Project.updated_at.desc())).all())


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    p = Project(**payload.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    _ensure_project_dirs(p.id)
    return p


@router.get("/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: str, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    return p


@router.patch("/projects/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, payload: ProjectUpdate, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    p.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(p)
    return p



@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    shutil.rmtree(PROJECTS_DIR / p.id, ignore_errors=True)
    shutil.rmtree(RENDERS_DIR / p.id, ignore_errors=True)
    db.delete(p)
    db.commit()
    return None


@router.post("/projects/{project_id}/duplicate", response_model=ProjectOut, status_code=201)
def duplicate_project(project_id: str, db: Session = Depends(get_db)):
    src = db.get(Project, project_id)
    if not src:
        raise HTTPException(404, "Project not found")
    dup = Project(
        name=f"{src.name} (Copy)",
        product_name=src.product_name,
        category=src.category,
        description=src.description,
        target_audience=src.target_audience,
        language=src.language,
        aspect_ratio=src.aspect_ratio,
        resolution=src.resolution,
        custom_width=src.custom_width,
        custom_height=src.custom_height,
        fps=src.fps,
        default_duration=src.default_duration,
        status="draft",
        brand_preset_id=src.brand_preset_id,
        audio_config_json=src.audio_config_json,
        notes=src.notes,
    )
    db.add(dup)
    db.flush()
    _ensure_project_dirs(dup.id)
    for sc in src.scenes:
        new_sc = Scene(
            project_id=dup.id,
            position=sc.position,
            name=sc.name,
            scene_type=sc.scene_type,
            narration=sc.narration,
            on_screen_text=sc.on_screen_text,
            duration_seconds=sc.duration_seconds,
            transition=sc.transition,
            transition_duration=sc.transition_duration,
            background_json=sc.background_json,
            notes=sc.notes,
            config_json=sc.config_json,
        )
        db.add(new_sc)
        db.flush()
        for lyr in sc.layers:
            new_lyr = Layer(
                scene_id=new_sc.id,
                name=lyr.name,
                layer_type=lyr.layer_type,
                content=lyr.content,
                x=lyr.x, y=lyr.y, width=lyr.width, height=lyr.height,
                scale_x=lyr.scale_x, scale_y=lyr.scale_y, rotation=lyr.rotation,
                opacity=lyr.opacity, z_index=lyr.z_index, track_index=lyr.track_index,
                start_time=lyr.start_time, end_time=lyr.end_time,
                visible=lyr.visible, locked=lyr.locked,
                style_json=lyr.style_json, animation_json=lyr.animation_json,
            )
            db.add(new_lyr)
            db.flush()
            for kf in lyr.keyframes:
                db.add(Keyframe(
                    layer_id=new_lyr.id, property=kf.property, timestamp=kf.timestamp,
                    value=kf.value, easing=kf.easing, bezier_json=kf.bezier_json,
                ))
    db.commit()
    db.refresh(dup)
    return dup


@router.get("/projects/{project_id}/bundle")
def get_project_bundle(project_id: str, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    scenes = list(db.scalars(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position)).all())
    assets = list(db.scalars(select(Asset).where(Asset.project_id == project_id).order_by(Asset.created_at.desc())).all())
    audio_tracks = list(db.scalars(select(AudioTrack).where(AudioTrack.project_id == project_id).order_by(AudioTrack.start_time)).all())
    subtitles = list(db.scalars(select(SubtitleTrack).where(SubtitleTrack.project_id == project_id).order_by(SubtitleTrack.start_time)).all())
    renders = list(db.scalars(select(RenderJob).where(RenderJob.project_id == project_id).order_by(RenderJob.created_at.desc())).all())
    return {
        "project": ProjectOut.model_validate(p),
        "scenes": [SceneOut.model_validate(s) for s in scenes],
        "assets": [AssetOut.model_validate(a) for a in assets],
        "audio_tracks": [AudioTrackOut.model_validate(t) for t in audio_tracks],
        "subtitles": [SubtitleOut.model_validate(sub) for sub in subtitles],
        "render_jobs": [RenderJobOut.model_validate(r) for r in renders],
    }


# ── Scenes ──────────────────────────────────────────────────────────────────
@router.get("/projects/{project_id}/scenes", response_model=list[SceneOut])
def list_scenes(project_id: str, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    return list(db.scalars(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position)).all())


@router.post("/projects/{project_id}/scenes", response_model=SceneOut, status_code=201)
def create_scene(project_id: str, payload: SceneCreate, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    count = db.query(Scene).filter(Scene.project_id == project_id).count()
    s = Scene(project_id=project_id, position=count, **payload.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


@router.post("/projects/{project_id}/scenes/reorder", response_model=list[SceneOut])
def reorder_scenes(project_id: str, payload: ReorderRequest, db: Session = Depends(get_db)):
    scenes = {s.id: s for s in db.scalars(select(Scene).where(Scene.project_id == project_id)).all()}
    for idx, sid in enumerate(payload.ordered_ids):
        if sid in scenes:
            scenes[sid].position = idx
    db.commit()
    return list(db.scalars(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position)).all())


@router.patch("/scenes/{scene_id}", response_model=SceneOut)
def update_scene(scene_id: str, payload: SceneUpdate, db: Session = Depends(get_db)):
    s = db.get(Scene, scene_id)
    if not s:
        raise HTTPException(404, "Scene not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(s, k, v)
    s.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(s)
    return s


@router.post("/scenes/{scene_id}/duplicate", response_model=SceneOut, status_code=201)
def duplicate_scene(scene_id: str, db: Session = Depends(get_db)):
    src = db.get(Scene, scene_id)
    if not src:
        raise HTTPException(404, "Scene not found")
    count = db.query(Scene).filter(Scene.project_id == src.project_id).count()
    dup = Scene(
        project_id=src.project_id,
        position=count,
        name=f"{src.name} (Copy)",
        scene_type=src.scene_type,
        narration=src.narration,
        on_screen_text=src.on_screen_text,
        duration_seconds=src.duration_seconds,
        transition=src.transition,
        transition_duration=src.transition_duration,
        background_json=src.background_json,
        notes=src.notes,
        config_json=src.config_json,
    )
    db.add(dup)
    db.flush()
    for lyr in src.layers:
        new_lyr = Layer(
            scene_id=dup.id, asset_id=lyr.asset_id, name=lyr.name, layer_type=lyr.layer_type,
            content=lyr.content, x=lyr.x, y=lyr.y, width=lyr.width, height=lyr.height,
            scale_x=lyr.scale_x, scale_y=lyr.scale_y, rotation=lyr.rotation, opacity=lyr.opacity,
            z_index=lyr.z_index, track_index=lyr.track_index, start_time=lyr.start_time,
            end_time=lyr.end_time, visible=lyr.visible, locked=lyr.locked,
            style_json=lyr.style_json, animation_json=lyr.animation_json,
        )
        db.add(new_lyr)
        db.flush()
        for kf in lyr.keyframes:
            db.add(Keyframe(
                layer_id=new_lyr.id, property=kf.property, timestamp=kf.timestamp,
                value=kf.value, easing=kf.easing, bezier_json=kf.bezier_json,
            ))
    db.commit()
    db.refresh(dup)
    return dup


@router.delete("/scenes/{scene_id}", status_code=204)
def delete_scene(scene_id: str, db: Session = Depends(get_db)):
    s = db.get(Scene, scene_id)
    if not s:
        raise HTTPException(404, "Scene not found")
    db.delete(s)
    db.commit()
    return None


# ── Layers ──────────────────────────────────────────────────────────────────
@router.get("/scenes/{scene_id}/layers", response_model=list[LayerOut])
def list_layers(scene_id: str, db: Session = Depends(get_db)):
    if not db.get(Scene, scene_id):
        raise HTTPException(404, "Scene not found")
    return list(db.scalars(select(Layer).where(Layer.scene_id == scene_id).order_by(Layer.z_index)).all())


@router.post("/scenes/{scene_id}/layers", response_model=LayerOut, status_code=201)
def create_layer(scene_id: str, payload: LayerCreate, db: Session = Depends(get_db)):
    sc = db.get(Scene, scene_id)
    if not sc:
        raise HTTPException(404, "Scene not found")
    data = payload.model_dump()
    if data["z_index"] is None:
        max_z = db.query(Layer).filter(Layer.scene_id == scene_id).count()
        data["z_index"] = max_z
    lyr = Layer(scene_id=scene_id, **data)
    db.add(lyr)
    db.commit()
    db.refresh(lyr)
    return lyr


@router.post("/scenes/{scene_id}/layers/reorder", response_model=list[LayerOut])
def reorder_layers(scene_id: str, payload: ReorderRequest, db: Session = Depends(get_db)):
    layers = {l.id: l for l in db.scalars(select(Layer).where(Layer.scene_id == scene_id)).all()}
    for idx, lid in enumerate(payload.ordered_ids):
        if lid in layers:
            layers[lid].z_index = idx
    db.commit()
    return list(db.scalars(select(Layer).where(Layer.scene_id == scene_id).order_by(Layer.z_index)).all())


@router.patch("/layers/{layer_id}", response_model=LayerOut)
def update_layer(layer_id: str, payload: LayerUpdate, db: Session = Depends(get_db)):
    lyr = db.get(Layer, layer_id)
    if not lyr:
        raise HTTPException(404, "Layer not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(lyr, k, v)
    lyr.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(lyr)
    return lyr


@router.post("/layers/{layer_id}/duplicate", response_model=LayerOut, status_code=201)
def duplicate_layer(layer_id: str, db: Session = Depends(get_db)):
    src = db.get(Layer, layer_id)
    if not src:
        raise HTTPException(404, "Layer not found")
    max_z = db.query(Layer).filter(Layer.scene_id == src.scene_id).count()
    dup = Layer(
        scene_id=src.scene_id, asset_id=src.asset_id, name=f"{src.name} (Copy)",
        layer_type=src.layer_type, content=src.content,
        x=src.x + 24, y=src.y + 24, width=src.width, height=src.height,
        scale_x=src.scale_x, scale_y=src.scale_y, rotation=src.rotation, opacity=src.opacity,
        z_index=max_z, track_index=src.track_index,
        start_time=src.start_time, end_time=src.end_time,
        visible=src.visible, locked=False,
        style_json=src.style_json, animation_json=src.animation_json,
    )
    db.add(dup)
    db.flush()
    for kf in src.keyframes:
        db.add(Keyframe(
            layer_id=dup.id, property=kf.property, timestamp=kf.timestamp,
            value=kf.value, easing=kf.easing, bezier_json=kf.bezier_json,
        ))
    db.commit()
    db.refresh(dup)
    return dup


@router.delete("/layers/{layer_id}", status_code=204)
def delete_layer(layer_id: str, db: Session = Depends(get_db)):
    lyr = db.get(Layer, layer_id)
    if not lyr:
        raise HTTPException(404, "Layer not found")
    db.delete(lyr)
    db.commit()
    return None


# ── Keyframes ───────────────────────────────────────────────────────────────
@router.post("/layers/{layer_id}/keyframes", response_model=KeyframeOut, status_code=201)
def create_keyframe(layer_id: str, payload: KeyframeCreate, db: Session = Depends(get_db)):
    if not db.get(Layer, layer_id):
        raise HTTPException(404, "Layer not found")
    # Upsert if a keyframe already exists at same timestamp & property
    existing = db.scalar(
        select(Keyframe).where(
            Keyframe.layer_id == layer_id,
            Keyframe.property == payload.property,
            Keyframe.timestamp == payload.timestamp,
        )
    )
    if existing:
        existing.value = payload.value
        existing.easing = payload.easing
        existing.bezier_json = payload.bezier_json
        db.commit()
        db.refresh(existing)
        return existing
    kf = Keyframe(layer_id=layer_id, **payload.model_dump())
    db.add(kf)
    db.commit()
    db.refresh(kf)
    return kf


@router.patch("/keyframes/{keyframe_id}", response_model=KeyframeOut)
def update_keyframe(keyframe_id: str, payload: KeyframeUpdate, db: Session = Depends(get_db)):
    kf = db.get(Keyframe, keyframe_id)
    if not kf:
        raise HTTPException(404, "Keyframe not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(kf, k, v)
    db.commit()
    db.refresh(kf)
    return kf


@router.delete("/keyframes/{keyframe_id}", status_code=204)
def delete_keyframe(keyframe_id: str, db: Session = Depends(get_db)):
    kf = db.get(Keyframe, keyframe_id)
    if not kf:
        raise HTTPException(404, "Keyframe not found")
    db.delete(kf)
    db.commit()
    return None


# ── Assets ──────────────────────────────────────────────────────────────────
@router.post("/projects/{project_id}/assets", response_model=AssetOut, status_code=201)
async def upload_asset(project_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    safe_name = Path(file.filename or "upload.bin").name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(415, f"Unsupported file type: {ext}")
    _ensure_project_dirs(project_id)
    dest_dir = PROJECTS_DIR / project_id / "assets"
    stored = f"{uuid.uuid4().hex}{ext}"
    dest = dest_dir / stored
    size = 0
    max_bytes = MAX_UPLOAD_MB * 1024 * 1024
    try:
        with dest.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    out.close()
                    dest.unlink(missing_ok=True)
                    raise HTTPException(413, f"File exceeds {MAX_UPLOAD_MB} MB limit")
                out.write(chunk)
    finally:
        await file.close()

    mime = file.content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    if ext in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
        media_type = "image"
    elif ext in {".mp4", ".mov", ".webm"}:
        media_type = "video"
    elif ext in {".mp3", ".wav", ".aac", ".m4a", ".ogg"}:
        media_type = "audio"
    elif ext in {".ttf", ".otf", ".woff", ".woff2"}:
        media_type = "font"
    elif ext in {".srt", ".vtt"}:
        media_type = "subtitle"
    else:
        media_type = "other"

    width = height = duration = None
    thumb_rel = None
    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    thumb_file = PROJECTS_DIR / project_id / "thumbs" / f"{uuid.uuid4().hex}.jpg"
    if media_type == "image":
        if ext == ".svg":
            thumb_rel = str(dest.relative_to(STORAGE_DIR))
        else:
            width, height, ok = extract_image_info_and_thumbnail(dest, thumb_file)
            if ok:
                thumb_rel = str(thumb_file.relative_to(STORAGE_DIR))
    elif media_type in ("video", "audio"):
        info = probe_media(dest, cfg_ffmpeg)
        width = info.get("width")
        height = info.get("height")
        duration = info.get("duration_seconds")
        if media_type == "video":
            if extract_video_thumbnail(dest, thumb_file, cfg_ffmpeg):
                thumb_rel = str(thumb_file.relative_to(STORAGE_DIR))

    a = Asset(
        project_id=project_id,
        filename=stored,
        original_filename=safe_name,
        display_name=safe_name,
        media_type=media_type,
        mime_type=mime,
        relative_path=str(dest.relative_to(STORAGE_DIR)),
        thumbnail_path=thumb_rel,
        size_bytes=size,
        width=width,
        height=height,
        duration_seconds=duration,
    )
    db.add(a)
    db.commit()
    db.refresh(a)
    return a


@router.get("/projects/{project_id}/assets", response_model=list[AssetOut])
def list_assets(
    project_id: str,
    media_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    sort: str = Query(default="newest"),
    db: Session = Depends(get_db),
):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    q = select(Asset).where(Asset.project_id == project_id)
    if media_type and media_type != "all":
        q = q.where(Asset.media_type == media_type)
    if search:
        like = f"%{search.strip()}%"
        q = q.where((Asset.display_name.ilike(like)) | (Asset.original_filename.ilike(like)))
    if sort == "name":
        q = q.order_by(Asset.display_name.asc())
    elif sort == "size":
        q = q.order_by(Asset.size_bytes.desc())
    else:
        q = q.order_by(Asset.created_at.desc())
    return list(db.scalars(q).all())


@router.patch("/assets/{asset_id}", response_model=AssetOut)
def update_asset(asset_id: str, payload: AssetUpdate, db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise HTTPException(404, "Asset not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(a, k, v)
    db.commit()
    db.refresh(a)
    return a


@router.post("/assets/{asset_id}/replace", response_model=AssetOut)
async def replace_asset(asset_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise HTTPException(404, "Asset not found")
    safe_name = Path(file.filename or a.original_filename).name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(415, f"Unsupported file type: {ext}")

    project_id = a.project_id
    _ensure_project_dirs(project_id)
    dest_dir = PROJECTS_DIR / project_id / "assets"
    new_stored = f"{uuid.uuid4().hex}{ext}"
    dest = dest_dir / new_stored
    size = 0
    max_bytes = MAX_UPLOAD_MB * 1024 * 1024
    try:
        with dest.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    out.close()
                    dest.unlink(missing_ok=True)
                    raise HTTPException(413, f"File exceeds {MAX_UPLOAD_MB} MB limit")
                out.write(chunk)
    finally:
        await file.close()

    # Remove old files safely
    try:
        old_path = safe_resolve_storage_path(a.relative_path)
        if old_path != dest:
            old_path.unlink(missing_ok=True)
        if a.thumbnail_path and a.thumbnail_path != a.relative_path:
            safe_resolve_storage_path(a.thumbnail_path).unlink(missing_ok=True)
    except Exception:
        pass

    mime = file.content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    if ext in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
        media_type = "image"
    elif ext in {".mp4", ".mov", ".webm"}:
        media_type = "video"
    elif ext in {".mp3", ".wav", ".aac", ".m4a", ".ogg"}:
        media_type = "audio"
    elif ext in {".ttf", ".otf", ".woff", ".woff2"}:
        media_type = "font"
    elif ext in {".srt", ".vtt"}:
        media_type = "subtitle"
    else:
        media_type = "other"

    width = height = duration = None
    thumb_rel = None
    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    thumb_file = PROJECTS_DIR / project_id / "thumbs" / f"{uuid.uuid4().hex}.jpg"
    if media_type == "image":
        if ext == ".svg":
            thumb_rel = str(dest.relative_to(STORAGE_DIR))
        else:
            width, height, ok = extract_image_info_and_thumbnail(dest, thumb_file)
            if ok:
                thumb_rel = str(thumb_file.relative_to(STORAGE_DIR))
    elif media_type in ("video", "audio"):
        info = probe_media(dest, cfg_ffmpeg)
        width = info.get("width")
        height = info.get("height")
        duration = info.get("duration_seconds")
        if media_type == "video" and extract_video_thumbnail(dest, thumb_file, cfg_ffmpeg):
            thumb_rel = str(thumb_file.relative_to(STORAGE_DIR))

    a.filename = new_stored
    a.original_filename = safe_name
    a.media_type = media_type
    a.mime_type = mime
    a.relative_path = str(dest.relative_to(STORAGE_DIR))
    a.thumbnail_path = thumb_rel
    a.size_bytes = size
    a.width = width
    a.height = height
    a.duration_seconds = duration
    a.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(a)
    return a


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: str, db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise HTTPException(404, "Asset not found")
    try:
        safe_resolve_storage_path(a.relative_path).unlink(missing_ok=True)
        if a.thumbnail_path and a.thumbnail_path != a.relative_path:
            safe_resolve_storage_path(a.thumbnail_path).unlink(missing_ok=True)
    except Exception:
        pass
    db.delete(a)
    db.commit()
    return None


@router.get("/assets/{asset_id}/file")
def serve_asset_file(asset_id: str, db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise HTTPException(404, "Asset not found")
    try:
        path = safe_resolve_storage_path(a.relative_path)
    except ValueError:
        raise HTTPException(400, "Invalid path")
    if not path.exists():
        raise HTTPException(404, "File missing on disk")
    return FileResponse(path, media_type=a.mime_type, filename=a.original_filename)


@router.get("/assets/{asset_id}/thumbnail")
def serve_asset_thumbnail(asset_id: str, db: Session = Depends(get_db)):
    a = db.get(Asset, asset_id)
    if not a:
        raise HTTPException(404, "Asset not found")
    rel = a.thumbnail_path or a.relative_path
    try:
        path = safe_resolve_storage_path(rel)
    except ValueError:
        raise HTTPException(400, "Invalid path")
    if not path.exists():
        raise HTTPException(404, "Thumbnail missing")
    return FileResponse(path)


# ── Audio Tracks ────────────────────────────────────────────────────────────
@router.get("/projects/{project_id}/audio", response_model=list[AudioTrackOut])
def list_audio(project_id: str, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    return list(db.scalars(select(AudioTrack).where(AudioTrack.project_id == project_id).order_by(AudioTrack.start_time)).all())


@router.post("/projects/{project_id}/audio", response_model=AudioTrackOut, status_code=201)
def create_audio(project_id: str, payload: AudioTrackCreate, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    t = AudioTrack(project_id=project_id, **payload.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.patch("/audio/{track_id}", response_model=AudioTrackOut)
def update_audio(track_id: str, payload: AudioTrackUpdate, db: Session = Depends(get_db)):
    t = db.get(AudioTrack, track_id)
    if not t:
        raise HTTPException(404, "Audio track not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/audio/{track_id}", status_code=204)
def delete_audio(track_id: str, db: Session = Depends(get_db)):
    t = db.get(AudioTrack, track_id)
    if not t:
        raise HTTPException(404, "Audio track not found")
    db.delete(t)
    db.commit()
    return None


# ── Subtitles ───────────────────────────────────────────────────────────────
@router.get("/projects/{project_id}/subtitles", response_model=list[SubtitleOut])
def list_subtitles(project_id: str, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    return list(db.scalars(select(SubtitleTrack).where(SubtitleTrack.project_id == project_id).order_by(SubtitleTrack.start_time)).all())


@router.post("/projects/{project_id}/subtitles", response_model=SubtitleOut, status_code=201)
def create_subtitle(project_id: str, payload: SubtitleCreate, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    sub = SubtitleTrack(project_id=project_id, **payload.model_dump())
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


@router.patch("/subtitles/{sub_id}", response_model=SubtitleOut)
def update_subtitle(sub_id: str, payload: SubtitleUpdate, db: Session = Depends(get_db)):
    sub = db.get(SubtitleTrack, sub_id)
    if not sub:
        raise HTTPException(404, "Subtitle not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(sub, k, v)
    db.commit()
    db.refresh(sub)
    return sub


@router.delete("/subtitles/{sub_id}", status_code=204)
def delete_subtitle(sub_id: str, db: Session = Depends(get_db)):
    sub = db.get(SubtitleTrack, sub_id)
    if not sub:
        raise HTTPException(404, "Subtitle not found")
    db.delete(sub)
    db.commit()
    return None


@router.post("/projects/{project_id}/subtitles/import", response_model=list[SubtitleOut])
async def import_subtitles(project_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    raw = (await file.read()).decode("utf-8", errors="replace")
    entries = parse_srt_or_vtt(raw)
    if not entries:
        raise HTTPException(400, "No valid SRT/VTT subtitle entries found.")
    created = []
    for idx, e in enumerate(entries):
        sub = SubtitleTrack(
            project_id=project_id,
            text=e["text"],
            start_time=e["start_time"],
            end_time=e["end_time"],
            position_order=idx,
        )
        db.add(sub)
        created.append(sub)
    db.commit()
    for s in created:
        db.refresh(s)
    return created


@router.get("/projects/{project_id}/subtitles/export", response_class=PlainTextResponse)
def export_subtitles(project_id: str, db: Session = Depends(get_db)):
    if not db.get(Project, project_id):
        raise HTTPException(404, "Project not found")
    subs = list(db.scalars(select(SubtitleTrack).where(SubtitleTrack.project_id == project_id).order_by(SubtitleTrack.start_time)).all())
    return PlainTextResponse(
        content=export_srt(subs),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="subtitles_{project_id[:8]}.srt"'},
    )


# ── Templates ───────────────────────────────────────────────────────────────
@router.get("/templates", response_model=list[TemplateOut])
def list_templates(db: Session = Depends(get_db)):
    return list(db.scalars(select(Template).order_by(Template.is_builtin.desc(), Template.created_at.desc())).all())


@router.post("/templates", response_model=TemplateOut, status_code=201)
def create_template(payload: TemplateCreate, db: Session = Depends(get_db)):
    tpl = Template(**payload.model_dump(), is_builtin=False)
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.post("/projects/{project_id}/save-template", response_model=TemplateOut, status_code=201)
def save_project_as_template(project_id: str, name: str = Query(...), description: str = Query(""), db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    scenes_data = []
    for sc in p.scenes:
        layers_data = []
        for lyr in sc.layers:
            layers_data.append({
                "name": lyr.name,
                "layer_type": lyr.layer_type,
                "content": lyr.content,
                "x": lyr.x, "y": lyr.y, "width": lyr.width, "height": lyr.height,
                "start_time": lyr.start_time, "end_time": lyr.end_time, "z_index": lyr.z_index,
                "style": json.loads(lyr.style_json or "{}"),
                "animation": json.loads(lyr.animation_json or "{}"),
            })
        scenes_data.append({
            "name": sc.name,
            "scene_type": sc.scene_type,
            "duration_seconds": sc.duration_seconds,
            "transition": sc.transition,
            "narration": sc.narration,
            "background": json.loads(sc.background_json or "{}"),
            "layers": layers_data,
        })
    tpl = Template(
        name=name.strip() or f"{p.name} Template",
        category=p.category,
        description=description or p.description,
        is_builtin=False,
        thumbnail_color="linear-gradient(135deg,#0f172a,#c94552)",
        aspect_ratio=p.aspect_ratio,
        data_json=json.dumps({"scenes": scenes_data}),
    )
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.post("/templates/{template_id}/apply", response_model=ProjectOut, status_code=201)
def apply_template(template_id: str, project_name: str = Query(default=""), db: Session = Depends(get_db)):
    tpl = db.get(Template, template_id)
    if not tpl:
        raise HTTPException(404, "Template not found")
    data = json.loads(tpl.data_json or "{}")
    p = Project(
        name=project_name.strip() or f"{tpl.name} Project",
        product_name=tpl.name,
        category=tpl.category,
        description=tpl.description,
        aspect_ratio=tpl.aspect_ratio,
        resolution="1080p",
        fps=30,
    )
    db.add(p)
    db.flush()
    _ensure_project_dirs(p.id)
    for idx, sc_data in enumerate(data.get("scenes", [])):
        sc = Scene(
            project_id=p.id,
            position=idx,
            name=sc_data.get("name", f"Scene {idx+1}"),
            scene_type=sc_data.get("scene_type", "feature"),
            duration_seconds=float(sc_data.get("duration_seconds", 5.0)),
            transition=sc_data.get("transition", "fade"),
            narration=sc_data.get("narration", ""),
            background_json=json.dumps(sc_data.get("background", {"type": "gradient", "color1": "#0f172a", "color2": "#1e293b", "angle": 135})),
        )
        db.add(sc)
        db.flush()
        for lidx, ld in enumerate(sc_data.get("layers", [])):
            db.add(Layer(
                scene_id=sc.id,
                name=ld.get("name", "Layer"),
                layer_type=ld.get("layer_type", "text"),
                content=ld.get("content", ""),
                x=float(ld.get("x", 960)),
                y=float(ld.get("y", 540)),
                width=float(ld.get("width", 600)),
                height=float(ld.get("height", 140)),
                start_time=float(ld.get("start_time", 0)),
                end_time=float(ld.get("end_time", sc.duration_seconds)),
                z_index=int(ld.get("z_index", lidx)),
                style_json=json.dumps(ld.get("style", {})),
                animation_json=json.dumps(ld.get("animation", {})),
            ))
    db.commit()
    db.refresh(p)
    return p



@router.delete("/templates/{template_id}", status_code=204)
def delete_template(template_id: str, db: Session = Depends(get_db)):
    tpl = db.get(Template, template_id)
    if not tpl:
        raise HTTPException(404, "Template not found")
    if tpl.is_builtin:
        raise HTTPException(400, "Built-in templates cannot be deleted")
    db.delete(tpl)
    db.commit()
    return None


# ── Brand Presets ───────────────────────────────────────────────────────────
@router.get("/brands", response_model=list[BrandPresetOut])
def list_brands(db: Session = Depends(get_db)):
    return list(db.scalars(select(BrandPreset).order_by(BrandPreset.created_at.desc())).all())


@router.post("/brands", response_model=BrandPresetOut, status_code=201)
def create_brand(payload: BrandPresetCreate, db: Session = Depends(get_db)):
    b = BrandPreset(**payload.model_dump())
    db.add(b)
    db.commit()
    db.refresh(b)
    return b


@router.delete("/brands/{brand_id}", status_code=204)
def delete_brand(brand_id: str, db: Session = Depends(get_db)):
    b = db.get(BrandPreset, brand_id)
    if not b:
        raise HTTPException(404, "Brand preset not found")
    db.delete(b)
    db.commit()
    return None


# ── ElevenLabs AI Voice ─────────────────────────────────────────────────────
@router.get("/elevenlabs/meta")
def elevenlabs_meta():
    return {
        "configured": bool(get_elevenlabs_api_key()),
        "models": elevenlabs_service.MODELS,
        "emotions": list(elevenlabs_service.EMOTION_PRESETS.keys()),
        "emotion_presets": elevenlabs_service.EMOTION_PRESETS,
    }


@router.post("/elevenlabs/test")
async def elevenlabs_test():
    return await elevenlabs_service.test_connection()


@router.get("/elevenlabs/voices")
async def elevenlabs_voices():
    try:
        return await elevenlabs_service.list_voices()
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, str(e))


@router.post("/projects/{project_id}/elevenlabs/generate")
async def generate_voiceover(project_id: str, payload: TTSRequest, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    try:
        audio_bytes = await elevenlabs_service.generate_speech(
            text=payload.text,
            voice_id=payload.voice_id,
            model_id=payload.model_id,
            emotion=payload.emotion,
            stability=payload.stability,
            similarity_boost=payload.similarity_boost,
            style=payload.style,
            use_speaker_boost=payload.use_speaker_boost,
            output_format=payload.output_format,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, str(e))

    _ensure_project_dirs(project_id)
    stored = f"vo_{uuid.uuid4().hex}.mp3"
    dest = PROJECTS_DIR / project_id / "audio" / stored
    dest.write_bytes(audio_bytes)
    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    info = probe_media(dest, cfg_ffmpeg)
    duration = info.get("duration_seconds") or max(1.0, len(payload.text) / 14.0)

    asset = Asset(
        project_id=project_id,
        filename=stored,
        original_filename=f"Voiceover_{payload.emotion}_{datetime.now().strftime('%H%M%S')}.mp3",
        display_name=f"VO: {payload.text[:36]}...",
        media_type="audio",
        mime_type="audio/mpeg",
        relative_path=str(dest.relative_to(STORAGE_DIR)),
        size_bytes=len(audio_bytes),
        duration_seconds=duration,
        metadata_json=json.dumps({"provider": "elevenlabs", "voice_id": payload.voice_id, "emotion": payload.emotion, "model_id": payload.model_id}),
    )
    db.add(asset)
    db.flush()

    audio_track = None
    if payload.add_to_timeline:
        audio_track = AudioTrack(
            project_id=project_id,
            scene_id=payload.scene_id,
            asset_id=asset.id,
            name=f"Voiceover ({payload.emotion})",
            track_type="voiceover",
            start_time=payload.start_time,
            duration=duration,
            volume=1.0,
            voice_meta_json=json.dumps({"text": payload.text, "voice_id": payload.voice_id, "emotion": payload.emotion, "model_id": payload.model_id}),
        )
        db.add(audio_track)
    db.commit()
    db.refresh(asset)
    if audio_track:
        db.refresh(audio_track)
    return {
        "asset": AssetOut.model_validate(asset),
        "audio_track": AudioTrackOut.model_validate(audio_track) if audio_track else None,
        "duration_seconds": duration,
    }


# ── Local Python TTS (Chatterbox / Edge TTS / pyttsx3) ──────────────────────
@router.get("/tts/local/status")
def local_tts_status():
    return local_tts_service.get_local_tts_status()


@router.post("/projects/{project_id}/tts/local/generate")
async def generate_local_voiceover(project_id: str, payload: LocalTTSRequest, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    _ensure_project_dirs(project_id)

    prompt_path = None
    exaggeration = payload.exaggeration
    cfg_weight = payload.cfg_weight
    if payload.cloned_voice_id:
        cv = db.get(ClonedVoice, payload.cloned_voice_id)
        if cv:
            prompt_path = str(safe_resolve_storage_path(cv.relative_path))
            if payload.exaggeration == 0.5:
                exaggeration = cv.default_exaggeration
            if payload.cfg_weight == 0.5:
                cfg_weight = cv.default_cfg_weight
    elif payload.prompt_asset_id:
        pa = db.get(Asset, payload.prompt_asset_id)
        if pa:
            prompt_path = str(safe_resolve_storage_path(pa.relative_path))

    base_out = PROJECTS_DIR / project_id / "audio" / f"vo_{payload.engine}_{uuid.uuid4().hex}"
    try:
        out_file = await local_tts_service.generate_local_speech(
            engine=payload.engine,
            text=payload.text,
            output_base=base_out,
            voice=payload.voice,
            exaggeration=exaggeration,
            cfg_weight=cfg_weight,
            rate=payload.rate,
            audio_prompt_path=prompt_path,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    except RuntimeError as e:
        raise HTTPException(503, str(e))
    except Exception as e:
        raise HTTPException(500, f"Local TTS generation failed: {e}")

    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    info = probe_media(out_file, cfg_ffmpeg)
    duration = info.get("duration_seconds") or max(1.0, len(payload.text) / 14.0)
    ext = out_file.suffix.lower()
    mime = "audio/wav" if ext == ".wav" else "audio/mpeg"

    asset = Asset(
        project_id=project_id,
        filename=out_file.name,
        original_filename=f"LocalVO_{payload.engine}_{datetime.now().strftime('%H%M%S')}{ext}",
        display_name=f"{payload.engine}: {payload.text[:32]}",
        media_type="audio",
        mime_type=mime,
        relative_path=str(out_file.relative_to(STORAGE_DIR)),
        size_bytes=out_file.stat().st_size,
        duration_seconds=duration,
        metadata_json=json.dumps({"provider": payload.engine, "voice": payload.voice}),
    )
    db.add(asset)
    db.flush()

    audio_track = None
    if payload.add_to_timeline:
        audio_track = AudioTrack(
            project_id=project_id,
            scene_id=payload.scene_id,
            asset_id=asset.id,
            name=f"VO ({payload.engine})",
            track_type="voiceover",
            start_time=payload.start_time,
            duration=duration,
            volume=1.0,
            voice_meta_json=json.dumps({"provider": payload.engine, "text": payload.text, "voice": payload.voice}),
        )
        db.add(audio_track)
    db.commit()
    db.refresh(asset)
    if audio_track:
        db.refresh(audio_track)
    return {
        "asset": AssetOut.model_validate(asset),
        "audio_track": AudioTrackOut.model_validate(audio_track) if audio_track else None,
        "duration_seconds": duration,
    }


# ── Chatterbox Voice Cloning Studio ─────────────────────────────────────────
CLONE_SCRIPTS = {
    "en": {
        "language": "en",
        "title": "English Multi-Emotion Calibration Script (~1–2 min)",
        "sections": [
            {"emotion": "Neutral & Clear", "text": "Hello, and welcome. Today I am going to walk you through how our new platform simplifies your daily workflow in just a few minutes."},
            {"emotion": "Excited & Energetic", "text": "This is honestly a game changer! Imagine launching an entire campaign in seconds instead of spending hours stuck in complex menus!"},
            {"emotion": "Confident & Persuasive", "text": "Built for modern teams who demand speed, clarity, and reliability — this is the smarter way to grow your product without compromise."},
            {"emotion": "Warm & Friendly", "text": "Don't worry if you're just getting started. Everything is designed to feel natural, simple, and effortless right from your very first click."},
            {"emotion": "Calm & Storytelling", "text": "Every great product begins with a quiet moment of frustration — and the determination to build something genuinely better."},
            {"emotion": "Dramatic & Emphatic", "text": "Wait until you see what happens next. One click changes everything."},
        ],
    },
    "bn": {
        "language": "bn",
        "title": "বাংলা মাল্টি-ইমোশন ক্যালিব্রেশন স্ক্রিপ্ট (~১–২ মিনিট)",
        "sections": [
            {"emotion": "সাধারণ ও স্পষ্ট (Neutral)", "text": "নমস্কার এবং স্বাগতম। আজ আমি আপনাদের দেখাবো কীভাবে আমাদের নতুন সফটওয়্যার আপনার প্রতিদিনের কাজকে আরও সহজ ও দ্রুত করে তুলবে।"},
            {"emotion": "উৎসাহী ও প্রাণবন্ত (Excited)", "text": "এটি সত্যিই অসাধারণ একটি পরিবর্তন! ভাবুন তো, ঘণ্টার পর ঘণ্টা সময় নষ্ট না করে মাত্র কয়েক সেকেন্ডেই পুরো প্রজেক্ট তৈরি হয়ে যাচ্ছে!"},
            {"emotion": "আত্মবিশ্বাসী ও প্রভাবশালী (Confident)", "text": "আধুনিক টিম ও ক্রিয়েটরদের জন্য তৈরি — যেখানে গতি, মান এবং নির্ভরযোগ্যতা একই সাথে পাওয়া যায়।"},
            {"emotion": "আন্তরিক ও বন্ধুত্বপূর্ণ (Friendly)", "text": "আপনি যদি একদম নতুনও হন, চিন্তার কোনো কারণ নেই। প্রতিটি অপশন এমনভাবে সাজানো যেন প্রথম ক্লিকেই সব কিছু সহজে বুঝতে পারেন।"},
            {"emotion": "শান্ত ও গল্প বলার ভঙ্গি (Calm)", "text": "প্রতিটি বড় উদ্ভাবনের পেছনে থাকে একটি ছোট সমস্যার সমাধান করার দৃঢ় ইচ্ছা — আর সেখান থেকেই শুরু হয় নতুন কিছু।"},
            {"emotion": "নাটকীয় ও জোরালো (Dramatic)", "text": "এবার দেখুন এর পর কী ঘটে। মাত্র একটি ক্লিকই বদলে দিতে পারে আপনার পুরো অভিজ্ঞতা!"},
        ],
    },
}


@router.get("/voices/clone/scripts")
def get_clone_scripts():
    return CLONE_SCRIPTS


@router.get("/voices/cloned", response_model=list[ClonedVoiceOut])
def list_cloned_voices(db: Session = Depends(get_db)):
    return list(db.scalars(select(ClonedVoice).order_by(ClonedVoice.created_at.desc())).all())


@router.post("/voices/cloned", response_model=ClonedVoiceOut, status_code=201)
async def create_cloned_voice(
    name: str = Form(...),
    language: str = Form("en"),
    source_type: str = Form("upload"),
    description: str = Form(""),
    default_exaggeration: float = Form(0.5),
    default_cfg_weight: float = Form(0.5),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    safe_name = Path(file.filename or "voice.wav").name
    ext = Path(safe_name).suffix.lower() or ".wav"
    if ext not in {".wav", ".mp3", ".ogg", ".m4a", ".aac", ".webm", ".flac"}:
        raise HTTPException(415, f"Unsupported audio format: {ext}")

    voices_dir = STORAGE_DIR / "voices"
    voices_dir.mkdir(parents=True, exist_ok=True)
    voice_id = str(uuid.uuid4())
    raw_path = voices_dir / f"{voice_id}_raw{ext}"
    final_wav = voices_dir / f"{voice_id}.wav"

    try:
        with raw_path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                out.write(chunk)
    finally:
        await file.close()

    # Convert to clean 24kHz mono WAV via FFmpeg for optimal Chatterbox cloning
    cfg_ffmpeg = _get_setting(db, "ffmpeg_path")
    ffmpeg = find_ffmpeg(cfg_ffmpeg)
    stored_path = raw_path
    if ffmpeg:
        proc = subprocess.run(
            [ffmpeg, "-y", "-i", str(raw_path), "-ac", "1", "-ar", "24000", "-sample_fmt", "s16", str(final_wav)],
            capture_output=True, text=True, timeout=60,
        )
        if proc.returncode == 0 and final_wav.exists() and final_wav.stat().st_size > 0:
            raw_path.unlink(missing_ok=True)
            stored_path = final_wav

    info = probe_media(stored_path, cfg_ffmpeg)
    duration = info.get("duration_seconds")

    cv = ClonedVoice(
        id=voice_id,
        name=name.strip()[:160] or "Cloned Voice",
        language=language.strip()[:16] or "en",
        source_type="record" if source_type == "record" else "upload",
        relative_path=str(stored_path.relative_to(STORAGE_DIR)),
        duration_seconds=duration,
        description=description.strip(),
        default_exaggeration=max(0.0, min(1.0, float(default_exaggeration))),
        default_cfg_weight=max(0.0, min(1.0, float(default_cfg_weight))),
        emotion_profile_json=json.dumps(
            {"calibrated": source_type == "record", "emotions": ["neutral", "excited", "confident", "friendly", "calm", "dramatic"]}
        ),
    )
    db.add(cv)
    db.commit()
    db.refresh(cv)
    return cv


@router.get("/voices/cloned/{voice_id}/sample")
def serve_cloned_voice_sample(voice_id: str, db: Session = Depends(get_db)):
    cv = db.get(ClonedVoice, voice_id)
    if not cv:
        raise HTTPException(404, "Cloned voice not found")
    path = safe_resolve_storage_path(cv.relative_path)
    if not path.exists():
        raise HTTPException(404, "Voice sample file missing")
    mime = "audio/wav" if path.suffix.lower() == ".wav" else "audio/mpeg"
    return FileResponse(path, media_type=mime, filename=path.name)


@router.delete("/voices/cloned/{voice_id}", status_code=204)
def delete_cloned_voice(voice_id: str, db: Session = Depends(get_db)):
    cv = db.get(ClonedVoice, voice_id)
    if not cv:
        raise HTTPException(404, "Cloned voice not found")
    try:
        safe_resolve_storage_path(cv.relative_path).unlink(missing_ok=True)
    except Exception:
        pass
    db.delete(cv)
    db.commit()
    return None


# ── Render Queue ────────────────────────────────────────────────────────────
@router.post("/system/pick-folder")
def pick_destination_folder():
    """Open native Windows folder picker dialog and return selected path."""
    import subprocess
    ps = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$f = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$f.Description = 'Select Export Destination Folder'; "
        "$f.ShowNewFolderButton = $true; "
        "if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }"
    )
    try:
        proc = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", ps], capture_output=True, text=True, timeout=120)
        path = (proc.stdout or "").strip()
        return {"path": path}
    except Exception as e:
        raise HTTPException(500, f"Folder picker failed: {e}")


@router.post("/projects/{project_id}/render", response_model=RenderJobOut, status_code=202)
def start_render(project_id: str, payload: RenderRequest, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if payload.output_dir is not None:
        cleaned = payload.output_dir.strip()
        row = db.get(AppSetting, "output_dir")
        if row:
            row.value_json = json.dumps(cleaned)
        else:
            db.add(AppSetting(key="output_dir", value_json=json.dumps(cleaned)))
        db.commit()
    return enqueue_render_job(db, p, payload.render_type, payload.scene_id, payload.resolution, payload.fps, payload.engine, payload.quality_preset)


@router.get("/projects/{project_id}/renders", response_model=list[RenderJobOut])
def list_project_renders(project_id: str, db: Session = Depends(get_db)):
    return list(db.scalars(select(RenderJob).where(RenderJob.project_id == project_id).order_by(RenderJob.created_at.desc())).all())


@router.get("/renders", response_model=list[RenderJobOut])
def list_all_renders(db: Session = Depends(get_db)):
    return list(db.scalars(select(RenderJob).order_by(RenderJob.created_at.desc()).limit(50)).all())


@router.get("/renders/{job_id}", response_model=RenderJobOut)
def get_render_job(job_id: str, db: Session = Depends(get_db)):
    job = db.get(RenderJob, job_id)
    if not job:
        raise HTTPException(404, "Render job not found")
    return job


@router.post("/renders/{job_id}/cancel", response_model=RenderJobOut)
def cancel_render(job_id: str, db: Session = Depends(get_db)):
    job = cancel_render_job(db, job_id)
    if not job:
        raise HTTPException(404, "Render job not found")
    return job


@router.get("/renders/{job_id}/download")
def download_render(job_id: str, db: Session = Depends(get_db)):
    job = db.get(RenderJob, job_id)
    if not job or not job.output_path:
        raise HTTPException(404, "Rendered video not found")
    path = Path(job.output_path)
    if not path.exists():
        raise HTTPException(404, "Output file missing on disk")
    return FileResponse(path, media_type="video/mp4", filename=path.name)


@router.post("/renders/{job_id}/open-folder")
def open_render_folder(job_id: str, db: Session = Depends(get_db)):
    job = db.get(RenderJob, job_id)
    if not job or not job.output_path:
        raise HTTPException(404, "Output not available")
    folder = Path(job.output_path).parent
    if not folder.exists():
        raise HTTPException(404, "Output folder does not exist")
    try:
        if os.name == "nt":
            os.startfile(str(folder))  # type: ignore[attr-defined]
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(folder)])
        else:
            subprocess.Popen(["xdg-open", str(folder)])
        return {"opened": True, "folder": str(folder)}
    except Exception as e:
        raise HTTPException(500, f"Could not open folder: {e}")


# ── Settings ────────────────────────────────────────────────────────────────
DEFAULT_SETTINGS = {
    "app_name": "Product Video Studio",
    "default_resolution": "1080p",
    "default_fps": 30,
    "default_aspect_ratio": "16:9",
    "ffmpeg_path": "",
    "output_dir": str(RENDERS_DIR),
    "render_quality": "high",
    "render_concurrency": 2,
}


@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    values = dict(DEFAULT_SETTINGS)
    for row in db.scalars(select(AppSetting)).all():
        try:
            values[row.key] = json.loads(row.value_json)
        except Exception:
            pass
    key = get_elevenlabs_api_key()
    return {
        "values": values,
        "elevenlabs_configured": bool(key),
        "elevenlabs_key_masked": mask_key(key),
    }


@router.patch("/settings")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db)):
    for k, v in payload.values.items():
        if k in DEFAULT_SETTINGS:
            _set_setting(db, k, v)
    if payload.elevenlabs_api_key is not None:
        set_elevenlabs_api_key(payload.elevenlabs_api_key)
    db.commit()
    return get_settings(db)


# ── AI Director (.md Script & Direction -> Project) ─────────────────────────
@router.get("/ai/settings")
def get_ai_settings(db: Session = Depends(get_db)):
    provider = _get_setting(db, "ai_provider", "gemini")
    model = _get_setting(db, "ai_model", "gemini-2.0-flash")
    cf_account_id = _get_setting(db, "ai_cloudflare_account_id", "")
    opencode_base_url = _get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1")
    keys_status = {}
    for p in ("gemini", "groq", "cloudflare", "opencode"):
        k = get_ai_api_key(p)
        keys_status[p] = {"configured": bool(k), "masked": mask_key(k)}
    return {
        "provider": provider,
        "model": model,
        "cloudflare_account_id": cf_account_id,
        "opencode_base_url": opencode_base_url,
        "providers": ai_director_service.PROVIDERS,
        "keys": keys_status,
    }


@router.patch("/ai/settings")
def update_ai_settings(payload: AISettingsUpdate, db: Session = Depends(get_db)):
    if payload.provider is not None:
        _set_setting(db, "ai_provider", payload.provider.strip().lower())
    if payload.model is not None:
        _set_setting(db, "ai_model", payload.model.strip())
    if payload.cloudflare_account_id is not None:
        _set_setting(db, "ai_cloudflare_account_id", payload.cloudflare_account_id.strip())
    if payload.opencode_base_url is not None:
        _set_setting(db, "ai_opencode_base_url", payload.opencode_base_url.strip())
    if payload.api_keys:
        for prov, key in payload.api_keys.items():
            if key is not None and key.strip():
                set_ai_api_key(prov, key.strip())
    db.commit()
    return get_ai_settings(db)


@router.post("/ai/test")
async def test_ai_endpoint(
    provider: str | None = Query(default=None),
    model: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    prov = provider or _get_setting(db, "ai_provider", "gemini")
    mdl = model or _get_setting(db, "ai_model", "gemini-2.0-flash")
    cf_acc = _get_setting(db, "ai_cloudflare_account_id", "")
    oc_url = _get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1")
    return await ai_director_service.test_ai_connection(prov, mdl, cf_acc, oc_url)


@router.get("/ai/demo-direction-md")
def get_demo_direction_md():
    return {
        "filename": "video_direction_demo.md",
        "content": md_pipeline_service.DEMO_DIRECTION_MD,
    }


@router.post("/tutorials/auto-build", response_model=ProjectOut, status_code=201)
async def auto_build_saas_tutorial(
    video: UploadFile = File(...),
    srt: UploadFile | None = File(default=None),
    project_name: str = Form(default=""),
    language: str = Form(default="auto"),
    look: str = Form(default="light"),
    accent: str = Form(default="teal"),
    voice_mode: str = Form(default="generate"),
    voice_id: str = Form(default=""),
    add_annotations: bool = Form(default=True),
    add_zoom: bool = Form(default=True),
    add_bgm_sfx: bool = Form(default=True),
    db: Session = Depends(get_db),
):
    tmp_dir = STORAGE_DIR / "tmp_tutorials"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(video.filename or "recording.mp4").suffix.lower() or ".mp4"
    tmp_video = tmp_dir / f"raw_{uuid.uuid4().hex[:10]}{ext}"
    with tmp_video.open("wb") as fh:
        shutil.copyfileobj(video.file, fh)

    srt_content = None
    if srt and srt.filename:
        srt_content = (await srt.read()).decode("utf-8", errors="replace")

    prov = _get_setting(db, "ai_provider", "gemini").lower()
    mdl = _get_setting(db, "ai_model", "gemini-2.0-flash")
    cf_acc = _get_setting(db, "ai_cloudflare_account_id", "")
    oc_url = _get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1")

    try:
        res = await tutorial_pipeline_service.build_saas_tutorial_project(
            db=db,
            video_path=tmp_video,
            original_filename=video.filename or "tutorial.mp4",
            project_name=project_name,
            language=language,
            look=look,
            accent=accent,
            voice_mode=voice_mode,
            voice_id=voice_id,
            srt_text=srt_content,
            add_annotations=add_annotations,
            add_zoom=add_zoom,
            add_bgm_sfx=add_bgm_sfx,
            ai_provider=prov,
            ai_model=mdl,
            cf_acc=cf_acc,
            oc_url=oc_url,
        )
        return res["project"]
    except Exception as e:
        raise HTTPException(500, f"Tutorial auto-build failed: {e}")
    finally:
        if tmp_video.is_file():
            tmp_video.unlink(missing_ok=True)


@router.post("/projects/{project_id}/auto-bgm")
async def auto_create_project_bgm(project_id: str, db: Session = Depends(get_db)):
    """AI-guided / script-aware local BGM synthesis (tiny token direction -> local numpy audio)."""
    from app.services.audio_synth import bgm as bgm_synth
    from app.services.audio_synth.dsp import write_wav

    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    scenes = list(db.scalars(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position)).all())
    total_dur = max(10.0, sum(s.duration_seconds for s in scenes))
    script_text = " ".join((s.narration or "") + " " + (s.name or "") for s in scenes).lower()
    dark_count = sum(1 for s in scenes if '"look": "dark"' in (s.background_json or "").lower() or '"look":"dark"' in (s.background_json or "").lower())
    mostly_dark = dark_count > len(scenes) / 2

    # Determine creative direction (tiny local rule engine; optionally guided by AI if key is configured)
    preset = "airy_corporate"
    bpm = None
    reason = "Clean SaaS promo vibe"
    if any(w in script_text for w in ("tutorial", "step", "guide", "how to", "walkthrough")):
        preset, reason = "calm_tutorial", "Calm, low-density bed for tutorial narration"
    elif any(w in script_text for w in ("security", "launch", "ai agent", "cinematic", "dark", "power")) or mostly_dark:
        preset, reason = "cinematic_pulse", "Cinematic pulse matching dark/high-impact scenes"
    elif any(w in script_text for w in ("fast", "10x", "boost", "ship", "automate", "growth")):
        preset, reason = "upbeat_tech", "Energetic upbeat tech groove for fast-paced SaaS promo"
    elif any(w in script_text for w in ("story", "care", "patient", "trust", "community", "help")):
        preset, reason = "emotional", "Warm emotional underscore for human-centered story"

    # Optional tiny-token AI Creative Director override (<80 tokens)
    prov = _get_setting(db, "ai_provider", "gemini").lower()
    mdl = _get_setting(db, "ai_model", "gemini-2.0-flash")
    if get_ai_api_key(prov) and script_text.strip():
        try:
            raw = await ai_director_service._call_provider(
                provider=prov,
                model=mdl,
                system_prompt=(
                    "You are a concise Music Director. Pick the best BGM preset from "
                    "[airy_corporate, cinematic_pulse, upbeat_tech, calm_tutorial, emotional] and BPM (70-126). "
                    'Return ONLY JSON: {"preset":"...","bpm":100,"reason":"max 10 words"}'
                ),
                user_prompt=f"Category: {p.category}\nScript: {script_text[:600]}",
                api_key=get_ai_api_key(prov) or "",
                cloudflare_account_id=_get_setting(db, "ai_cloudflare_account_id", ""),
                opencode_base_url=_get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1"),
            )
            m = re.search(r"\{[\s\S]*\}", raw)
            if m:
                d = json.loads(m.group(0))
                if d.get("preset") in bgm_synth.PRESETS:
                    preset = d["preset"]
                    if d.get("bpm"):
                        bpm = max(65, min(135, int(d["bpm"])))
                    if d.get("reason"):
                        reason = str(d["reason"])[:120]
        except Exception:
            pass

    _ensure_project_dirs(project_id)
    assets_dir = PROJECTS_DIR / project_id / "assets"
    seed = abs(hash(p.id + preset)) % 9000 + 1
    audio = bgm_synth.generate_bgm(preset, duration=total_dur, seed=seed, bpm=bpm)
    out_wav = assets_dir / f"auto_bgm_{preset}_{uuid.uuid4().hex[:6]}.wav"
    dur = write_wav(out_wav, audio)

    # Replace existing music tracks so we don't stack duplicate BGMs
    for old_m in db.scalars(select(AudioTrack).where(AudioTrack.project_id == project_id, AudioTrack.track_type == "music")).all():
        db.delete(old_m)

    asset = Asset(
        project_id=project_id,
        filename=out_wav.name,
        original_filename=f"Auto_BGM_{preset}.wav",
        display_name=f"Auto BGM · {bgm_synth.PRESETS[preset].label}",
        media_type="audio",
        mime_type="audio/wav",
        relative_path=out_wav.relative_to(PROJECTS_DIR.parent).as_posix(),
        size_bytes=out_wav.stat().st_size,
        duration_seconds=dur,
    )
    db.add(asset)
    db.flush()

    trk = AudioTrack(
        project_id=project_id,
        asset_id=asset.id,
        name=f"BGM · {bgm_synth.PRESETS[preset].label} (Auto-Duck)",
        track_type="music",
        start_time=0.0,
        duration=round(dur, 2),
        volume=0.45,
        fade_in=0.8,
        fade_out=2.0,
        ducking_enabled=True,
        ducking_level=0.25,
    )
    db.add(trk)
    db.commit()
    db.refresh(trk)
    return {"preset": preset, "bpm": bpm or bgm_synth.PRESETS[preset].bpm, "reason": reason, "duration": round(dur, 2), "track_id": trk.id}


@router.post("/projects/{project_id}/capture-web", response_model=AssetOut, status_code=201)
def capture_website_asset(project_id: str, payload: WebCaptureRequest, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    _ensure_project_dirs(project_id)
    assets_dir = PROJECTS_DIR / project_id / "assets"
    mode = (payload.mode or "desktop").lower()
    try:
        if mode in ("scroll_record", "record", "video"):
            out_file = assets_dir / f"web_rec_{uuid.uuid4().hex[:8]}.mp4"
            web_capture_service.capture_scroll_video(payload.url, out_file, duration=payload.duration, viewport="desktop", fps=p.fps)
        else:
            out_file = assets_dir / f"web_cap_{uuid.uuid4().hex[:8]}.png"
            web_capture_service.capture_screenshot(payload.url, out_file, viewport="mobile" if mode == "mobile" else "desktop")
    except Exception as e:
        raise HTTPException(400, f"Website capture failed: {e}")

    label = payload.display_name.strip() or f"Web {mode.title()} · {payload.url[:40]}"
    asset = md_pipeline_service._import_asset_file(db, project_id, out_file, label, assets_dir)
    if out_file.is_file() and out_file.name != asset.filename:
        out_file.unlink(missing_ok=True)
    db.commit()
    db.refresh(asset)
    return asset


@router.post("/ai/import-md", response_model=ProjectOut, status_code=201)
async def import_project_from_md(payload: AIImportMDRequest, db: Session = Depends(get_db)):
    # Fast, complete local pipeline when structured '## Scene N:' direction format is provided
    if md_pipeline_service.is_structured_direction_md(payload.md_content):
        try:
            return await md_pipeline_service.build_complete_project_from_md(
                db=db,
                md_content=payload.md_content,
                project_name_override=payload.project_name_override,
                auto_voice=payload.auto_voice,
                auto_audio=payload.auto_audio,
                auto_capture=payload.auto_capture,
            )
        except ValueError as e:
            raise HTTPException(400, str(e))
        except Exception as e:
            raise HTTPException(500, f"Auto-build failed: {e}")

    prov = (payload.provider or _get_setting(db, "ai_provider", "gemini")).lower()
    mdl = payload.model or _get_setting(db, "ai_model", "gemini-2.0-flash")
    cf_acc = _get_setting(db, "ai_cloudflare_account_id", "")
    oc_url = _get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1")

    try:
        bp = await ai_director_service.generate_blueprint_from_md(
            md_content=payload.md_content,
            provider=prov,
            model=mdl,
            cloudflare_account_id=cf_acc,
            opencode_base_url=oc_url,
        )
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, str(e))

    p = Project(
        name=(payload.project_name_override or bp.get("name") or "AI Generated Video")[:160],
        product_name=str(bp.get("product_name") or "")[:160],
        category=str(bp.get("category") or "saas")[:60],
        description=str(bp.get("description") or ""),
        language=str(bp.get("language") or "en")[:12],
        aspect_ratio=str(bp.get("aspect_ratio") or "16:9")[:12],
        resolution=str(bp.get("resolution") or "1080p")[:12],
        fps=int(bp.get("fps") or 30),
        status="draft",
    )
    db.add(p)
    db.flush()
    _ensure_project_dirs(p.id)

    for idx, sc_data in enumerate(bp.get("scenes") or []):
        dur = max(0.5, min(300.0, float(sc_data.get("duration_seconds") or 5.0)))
        sc = Scene(
            project_id=p.id,
            position=idx,
            name=str(sc_data.get("name") or f"Scene {idx + 1}")[:160],
            scene_type=str(sc_data.get("scene_type") or "feature")[:60],
            narration=str(sc_data.get("narration") or ""),
            on_screen_text=str(sc_data.get("on_screen_text") or ""),
            duration_seconds=dur,
            transition=str(sc_data.get("transition") or "fade")[:40],
            notes=str(sc_data.get("notes") or ""),
            background_json=json.dumps(
                sc_data.get("background") or {"type": "gradient", "color1": "#0f172a", "color2": "#1e293b", "angle": 135}
            ),
        )
        db.add(sc)
        db.flush()

        for lidx, ld in enumerate(sc_data.get("layers") or []):
            db.add(
                Layer(
                    scene_id=sc.id,
                    name=str(ld.get("name") or f"Layer {lidx + 1}")[:160],
                    layer_type=str(ld.get("layer_type") or "text")[:40],
                    content=str(ld.get("content") or ""),
                    x=float(ld.get("x") if ld.get("x") is not None else 960),
                    y=float(ld.get("y") if ld.get("y") is not None else 540),
                    width=float(ld.get("width") if ld.get("width") is not None else 800),
                    height=float(ld.get("height") if ld.get("height") is not None else 160),
                    start_time=max(0.0, float(ld.get("start_time") or 0.0)),
                    end_time=max(0.2, float(ld.get("end_time") or dur)),
                    z_index=int(ld.get("z_index") if ld.get("z_index") is not None else lidx),
                    style_json=json.dumps(ld.get("style") or {}),
                    animation_json=json.dumps(ld.get("animation") or {}),
                )
            )

    for sidx, sub in enumerate(bp.get("subtitles") or []):
        st = max(0.0, float(sub.get("start_time") or 0.0))
        et = max(st + 0.3, float(sub.get("end_time") or (st + 2.5)))
        db.add(
            SubtitleTrack(
                project_id=p.id,
                text=str(sub.get("text") or ""),
                start_time=st,
                end_time=et,
                position_order=sidx,
            )
        )

    db.commit()
    db.refresh(p)
    return p


@router.post("/projects/{project_id}/ai/refine", response_model=AIRefineResponse)
async def refine_project_scene(project_id: str, payload: AIRefineRequest, db: Session = Depends(get_db)):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")

    if payload.scope == "project":
        target_scenes = list(
            db.scalars(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position)).all()
        )
    elif payload.scene_id:
        sc = db.get(Scene, payload.scene_id)
        target_scenes = [sc] if sc and sc.project_id == project_id else []
    else:
        sc = db.scalar(select(Scene).where(Scene.project_id == project_id).order_by(Scene.position))
        target_scenes = [sc] if sc else []

    if not target_scenes:
        raise HTTPException(404, "Scene not found")
    if not payload.preset and len(payload.prompt.strip()) < 3:
        raise HTTPException(400, "Please choose a visual preset or enter a prompt.")

    prov = (payload.provider or _get_setting(db, "ai_provider", "gemini")).lower()
    mdl = payload.model or _get_setting(db, "ai_model", "gemini-2.0-flash")
    cf_acc = _get_setting(db, "ai_cloudflare_account_id", "")
    oc_url = _get_setting(db, "ai_opencode_base_url", "https://api.openai.com/v1")

    used_ai = False
    summaries: list[str] = []

    for sc in target_scenes:
        snapshot = {
            "name": sc.name,
            "scene_type": sc.scene_type,
            "duration_seconds": sc.duration_seconds,
            "transition": sc.transition,
            "narration": sc.narration,
            "background": json.loads(sc.background_json or "{}"),
            "layers": [
                {
                    "id": l.id,
                    "name": l.name,
                    "layer_type": l.layer_type,
                    "content": l.content,
                    "x": l.x, "y": l.y, "width": l.width, "height": l.height,
                    "style": json.loads(l.style_json or "{}"),
                    "animation": json.loads(l.animation_json or "{}"),
                }
                for l in sc.layers
            ],
        }

        try:
            updated, sc_used_ai = await ai_director_service.improve_scene_visuals(
                scene_snapshot=snapshot,
                prompt=payload.prompt,
                provider=prov,
                model=mdl,
                preset=payload.preset,
                cloudflare_account_id=cf_acc,
                opencode_base_url=oc_url,
            )
            used_ai = used_ai or sc_used_ai
        except ValueError as e:
            raise HTTPException(400, str(e))
        except Exception as e:
            raise HTTPException(502, str(e))

        if updated.get("transition"):
            sc.transition = str(updated["transition"])[:40]
        if isinstance(updated.get("background"), dict):
            sc.background_json = json.dumps(updated["background"])
        if isinstance(updated.get("narration"), str) and updated["narration"].strip():
            sc.narration = updated["narration"]
        if isinstance(updated.get("notes"), str) and updated["notes"].strip():
            sc.notes = updated["notes"]
            summaries.append(updated["notes"])

        layer_map = {l.id: l for l in sc.layers}
        for ul in updated.get("layers") or []:
            lid = ul.get("id")
            if lid and lid in layer_map:
                lyr = layer_map[lid]
                if isinstance(ul.get("content"), str) and lyr.layer_type in ("text", "subtitle"):
                    clean_txt = re.sub(r"<[^>]*>", "", ul["content"])
                    clean_txt = re.sub(r'\bstyle\s*=\s*"[^"]*"\s*>?', "", clean_txt).strip()
                    if clean_txt:
                        lyr.content = clean_txt
                for num_k in ("x", "y", "width", "height"):
                    if ul.get(num_k) is not None:
                        setattr(lyr, num_k, float(ul[num_k]))
                if isinstance(ul.get("style"), dict):
                    lyr.style_json = json.dumps(ul["style"])
                if isinstance(ul.get("animation"), dict):
                    lyr.animation_json = json.dumps(ul["animation"])

        if isinstance(updated.get("subtitle_style"), dict):
            sub_patch = updated["subtitle_style"]
            subs = db.scalars(select(SubtitleTrack).where(SubtitleTrack.project_id == project_id)).all()
            for sub in subs:
                st = json.loads(sub.style_json or "{}")
                st.update(sub_patch)
                sub.style_json = json.dumps(st)

    db.commit()
    for sc in target_scenes:
        db.refresh(sc)

    summary = summaries[0] if summaries else f"Updated {len(target_scenes)} scene(s)"
    return AIRefineResponse(scenes=target_scenes, summary=summary, used_ai=used_ai)
