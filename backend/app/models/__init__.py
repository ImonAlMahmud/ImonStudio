import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    product_name: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    category: Mapped[str] = mapped_column(String(60), default="saas", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    target_audience: Mapped[str] = mapped_column(Text, default="", nullable=False)
    language: Mapped[str] = mapped_column(String(12), default="en", nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(12), default="16:9", nullable=False)
    resolution: Mapped[str] = mapped_column(String(12), default="1080p", nullable=False)
    custom_width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    custom_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fps: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    default_duration: Mapped[float] = mapped_column(Float, default=30.0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="draft", nullable=False)
    thumbnail_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    brand_preset_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    audio_config_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=False)

    scenes: Mapped[list["Scene"]] = relationship("Scene", back_populates="project", cascade="all, delete-orphan")
    assets: Mapped[list["Asset"]] = relationship("Asset", back_populates="project", cascade="all, delete-orphan")
    audio_tracks: Mapped[list["AudioTrack"]] = relationship("AudioTrack", back_populates="project", cascade="all, delete-orphan")
    subtitles: Mapped[list["SubtitleTrack"]] = relationship("SubtitleTrack", back_populates="project", cascade="all, delete-orphan")
    render_jobs: Mapped[list["RenderJob"]] = relationship("RenderJob", back_populates="project", cascade="all, delete-orphan")


class Scene(Base):
    __tablename__ = "scenes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    name: Mapped[str] = mapped_column(String(160), default="New Scene", nullable=False)
    scene_type: Mapped[str] = mapped_column(String(60), default="feature", nullable=False)
    narration: Mapped[str] = mapped_column(Text, default="", nullable=False)
    on_screen_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=6.0, nullable=False)
    transition: Mapped[str] = mapped_column(String(40), default="fade", nullable=False)
    transition_duration: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    start_time_offset: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    background_json: Mapped[str] = mapped_column(
        Text,
        default='{"type":"gradient","color1":"#0f172a","color2":"#1e293b","angle":135}',
        nullable=False,
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    thumbnail_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    config_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="scenes")
    layers: Mapped[list["Layer"]] = relationship(
        "Layer",
        back_populates="scene",
        cascade="all, delete-orphan",
        order_by="Layer.z_index",
    )


class Asset(Base):
    __tablename__ = "assets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    media_type: Mapped[str] = mapped_column(String(30), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    relative_path: Mapped[str] = mapped_column(Text, nullable=False)
    thumbnail_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    tags_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=True)

    project: Mapped["Project"] = relationship("Project", back_populates="assets")


class Layer(Base):
    __tablename__ = "layers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    scene_id: Mapped[str] = mapped_column(String(36), ForeignKey("scenes.id", ondelete="CASCADE"), nullable=False)
    asset_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("assets.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160), default="New Layer", nullable=False)
    layer_type: Mapped[str] = mapped_column(String(40), default="text", nullable=False)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    x: Mapped[float] = mapped_column(Float, default=960.0, nullable=False)
    y: Mapped[float] = mapped_column(Float, default=540.0, nullable=False)
    width: Mapped[float] = mapped_column(Float, default=600.0, nullable=False)
    height: Mapped[float] = mapped_column(Float, default=140.0, nullable=False)
    scale_x: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    scale_y: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    rotation: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    opacity: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    z_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    track_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    start_time: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    end_time: Mapped[float] = mapped_column(Float, default=6.0, nullable=False)
    visible: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    style_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    animation_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=False)

    scene: Mapped["Scene"] = relationship("Scene", back_populates="layers")
    keyframes: Mapped[list["Keyframe"]] = relationship(
        "Keyframe",
        back_populates="layer",
        cascade="all, delete-orphan",
        order_by="Keyframe.timestamp",
    )


class Keyframe(Base):
    __tablename__ = "keyframes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    layer_id: Mapped[str] = mapped_column(String(36), ForeignKey("layers.id", ondelete="CASCADE"), nullable=False)
    property: Mapped[str] = mapped_column(String(40), nullable=False)
    timestamp: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    value: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    easing: Mapped[str] = mapped_column(String(32), default="easeInOut", nullable=False)
    bezier_json: Mapped[str] = mapped_column(Text, default="[0.42,0,0.58,1]", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)

    layer: Mapped["Layer"] = relationship("Layer", back_populates="keyframes")


class AudioTrack(Base):
    __tablename__ = "audio_tracks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    scene_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("scenes.id", ondelete="SET NULL"), nullable=True)
    asset_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("assets.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160), default="Audio Track", nullable=False)
    track_type: Mapped[str] = mapped_column(String(30), default="voiceover", nullable=False)
    start_time: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    duration: Mapped[float] = mapped_column(Float, default=6.0, nullable=False)
    trim_start: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    trim_end: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    volume: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    fade_in: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fade_out: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    muted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    solo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ducking_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ducking_level: Mapped[float] = mapped_column(Float, default=0.25, nullable=False)
    voice_meta_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="audio_tracks")


class SubtitleTrack(Base):
    __tablename__ = "subtitles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    scene_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("scenes.id", ondelete="SET NULL"), nullable=True)
    text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    start_time: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    end_time: Mapped[float] = mapped_column(Float, default=3.0, nullable=False)
    style_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    animation: Mapped[str] = mapped_column(String(40), default="fade", nullable=False)
    position_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="subtitles")


class Template(Base):
    __tablename__ = "templates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(60), default="saas", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_builtin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    thumbnail_color: Mapped[str] = mapped_column(String(64), default="#1e3a5f", nullable=False)
    aspect_ratio: Mapped[str] = mapped_column(String(12), default="16:9", nullable=False)
    data_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=False)


class BrandPreset(Base):
    __tablename__ = "brand_presets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    primary_color: Mapped[str] = mapped_column(String(24), default="#e11d48", nullable=False)
    secondary_color: Mapped[str] = mapped_column(String(24), default="#0f172a", nullable=False)
    accent_color: Mapped[str] = mapped_column(String(24), default="#38bdf8", nullable=False)
    bg_color: Mapped[str] = mapped_column(String(24), default="#090d16", nullable=False)
    text_color: Mapped[str] = mapped_column(String(24), default="#f8fafc", nullable=False)
    font_heading: Mapped[str] = mapped_column(String(120), default="Inter", nullable=False)
    font_body: Mapped[str] = mapped_column(String(120), default="Inter", nullable=False)
    logo_asset_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)


class RenderJob(Base):
    __tablename__ = "render_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    scene_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("scenes.id", ondelete="SET NULL"), nullable=True)
    render_type: Mapped[str] = mapped_column(String(20), default="full", nullable=False)
    engine: Mapped[str] = mapped_column(String(32), default="remotion", nullable=False)
    quality_preset: Mapped[str] = mapped_column(String(32), default="balanced", nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="queued", nullable=False)
    progress: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    output_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution: Mapped[str] = mapped_column(String(16), default="1080p", nullable=False)
    fps: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    width: Mapped[int] = mapped_column(Integer, default=1920, nullable=False)
    height: Mapped[int] = mapped_column(Integer, default=1080, nullable=False)
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    log_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="render_jobs")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, default="null", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_now, onupdate=_now, nullable=False)


class ClonedVoice(Base):
    __tablename__ = "cloned_voices"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    source_type: Mapped[str] = mapped_column(String(20), default="upload", nullable=False)
    relative_path: Mapped[str] = mapped_column(Text, nullable=False)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    default_exaggeration: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    default_cfg_weight: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    emotion_profile_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_now, nullable=False)
