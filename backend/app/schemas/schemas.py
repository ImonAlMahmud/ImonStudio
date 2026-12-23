from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field, ConfigDict


# ── Projects ────────────────────────────────────────────────────────────────
class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    product_name: str = ""
    category: str = "saas"
    description: str = ""
    target_audience: str = ""
    language: str = "en"
    aspect_ratio: str = "16:9"
    resolution: str = "1080p"
    custom_width: int | None = None
    custom_height: int | None = None
    fps: int = 30
    default_duration: float = 30.0
    notes: str = ""


class ProjectUpdate(BaseModel):
    name: str | None = None
    product_name: str | None = None
    category: str | None = None
    description: str | None = None
    target_audience: str | None = None
    language: str | None = None
    aspect_ratio: str | None = None
    resolution: str | None = None
    custom_width: int | None = None
    custom_height: int | None = None
    fps: int | None = None
    default_duration: float | None = None
    status: str | None = None
    brand_preset_id: str | None = None
    audio_config_json: str | None = None
    notes: str | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    product_name: str
    category: str
    description: str
    target_audience: str
    language: str
    aspect_ratio: str
    resolution: str
    custom_width: int | None = None
    custom_height: int | None = None
    fps: int
    default_duration: float = 30.0
    status: str
    thumbnail_path: str | None = None
    brand_preset_id: str | None = None
    audio_config_json: str = "{}"
    notes: str = ""
    created_at: datetime
    updated_at: datetime


# ── Keyframes ───────────────────────────────────────────────────────────────
class KeyframeCreate(BaseModel):
    property: str
    timestamp: float = Field(ge=0.0)
    value: float
    easing: str = "easeInOut"
    bezier_json: str = "[0.42,0,0.58,1]"


class KeyframeUpdate(BaseModel):
    property: str | None = None
    timestamp: float | None = Field(default=None, ge=0.0)
    value: float | None = None
    easing: str | None = None
    bezier_json: str | None = None


class KeyframeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    layer_id: str
    property: str
    timestamp: float
    value: float
    easing: str
    bezier_json: str


# ── Layers ──────────────────────────────────────────────────────────────────
class LayerCreate(BaseModel):
    asset_id: str | None = None
    name: str = "New Layer"
    layer_type: str = "text"
    content: str = ""
    x: float = 960.0
    y: float = 540.0
    width: float = 600.0
    height: float = 140.0
    scale_x: float = 1.0
    scale_y: float = 1.0
    rotation: float = 0.0
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    z_index: int | None = None
    track_index: int = 0
    start_time: float = Field(default=0.0, ge=0.0)
    end_time: float = Field(default=6.0, ge=0.0)
    visible: bool = True
    locked: bool = False
    style_json: str = "{}"
    animation_json: str = "{}"


class LayerUpdate(BaseModel):
    asset_id: str | None = None
    name: str | None = None
    layer_type: str | None = None
    content: str | None = None
    x: float | None = None
    y: float | None = None
    width: float | None = None
    height: float | None = None
    scale_x: float | None = None
    scale_y: float | None = None
    rotation: float | None = None
    opacity: float | None = Field(default=None, ge=0.0, le=1.0)
    z_index: int | None = None
    track_index: int | None = None
    start_time: float | None = Field(default=None, ge=0.0)
    end_time: float | None = Field(default=None, ge=0.0)
    visible: bool | None = None
    locked: bool | None = None
    style_json: str | None = None
    animation_json: str | None = None


class LayerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    scene_id: str
    asset_id: str | None = None
    name: str
    layer_type: str
    content: str
    x: float
    y: float
    width: float
    height: float
    scale_x: float
    scale_y: float
    rotation: float
    opacity: float
    z_index: int
    track_index: int
    start_time: float
    end_time: float
    visible: bool
    locked: bool
    style_json: str
    animation_json: str
    keyframes: list[KeyframeOut] = []


# ── Scenes ──────────────────────────────────────────────────────────────────
class SceneCreate(BaseModel):
    name: str = "New Scene"
    scene_type: str = "feature"
    narration: str = ""
    on_screen_text: str = ""
    duration_seconds: float = Field(default=6.0, ge=0.5, le=300)
    transition: str = "fade"
    transition_duration: float = Field(default=0.5, ge=0.0, le=5.0)
    background_json: str = '{"type":"gradient","color1":"#0f172a","color2":"#1e293b","angle":135}'
    notes: str = ""
    config_json: str = "{}"


class SceneUpdate(BaseModel):
    name: str | None = None
    scene_type: str | None = None
    narration: str | None = None
    on_screen_text: str | None = None
    duration_seconds: float | None = Field(default=None, ge=0.5, le=300)
    transition: str | None = None
    transition_duration: float | None = Field(default=None, ge=0.0, le=5.0)
    background_json: str | None = None
    notes: str | None = None
    config_json: str | None = None
    position: int | None = None


class SceneOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    project_id: str
    position: int
    name: str
    scene_type: str
    narration: str
    on_screen_text: str
    duration_seconds: float
    transition: str
    transition_duration: float = 0.5
    background_json: str = '{"type":"gradient","color1":"#0f172a","color2":"#1e293b","angle":135}'
    notes: str = ""
    thumbnail_path: str | None = None
    config_json: str
    layers: list[LayerOut] = []


class ReorderRequest(BaseModel):
    ordered_ids: list[str]


# ── Assets ──────────────────────────────────────────────────────────────────
class AssetUpdate(BaseModel):
    display_name: str | None = None
    tags_json: str | None = None


class AssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    project_id: str
    filename: str
    original_filename: str
    display_name: str | None = None
    media_type: str
    mime_type: str
    relative_path: str
    thumbnail_path: str | None = None
    size_bytes: int
    width: int | None = None
    height: int | None = None
    duration_seconds: float | None = None
    tags_json: str = "[]"
    metadata_json: str = "{}"
    created_at: datetime


# ── Audio Tracks ────────────────────────────────────────────────────────────
class AudioTrackCreate(BaseModel):
    scene_id: str | None = None
    asset_id: str | None = None
    name: str = "Audio Track"
    track_type: str = "voiceover"
    start_time: float = Field(default=0.0, ge=0.0)
    duration: float = Field(default=6.0, ge=0.1)
    trim_start: float = Field(default=0.0, ge=0.0)
    trim_end: float = Field(default=0.0, ge=0.0)
    volume: float = Field(default=1.0, ge=0.0, le=2.0)
    fade_in: float = Field(default=0.0, ge=0.0)
    fade_out: float = Field(default=0.0, ge=0.0)
    muted: bool = False
    solo: bool = False
    locked: bool = False
    ducking_enabled: bool = False
    ducking_level: float = Field(default=0.25, ge=0.0, le=1.0)
    voice_meta_json: str = "{}"


class AudioTrackUpdate(BaseModel):
    scene_id: str | None = None
    asset_id: str | None = None
    name: str | None = None
    track_type: str | None = None
    start_time: float | None = Field(default=None, ge=0.0)
    duration: float | None = Field(default=None, ge=0.1)
    trim_start: float | None = Field(default=None, ge=0.0)
    trim_end: float | None = Field(default=None, ge=0.0)
    volume: float | None = Field(default=None, ge=0.0, le=2.0)
    fade_in: float | None = Field(default=None, ge=0.0)
    fade_out: float | None = Field(default=None, ge=0.0)
    muted: bool | None = None
    solo: bool | None = None
    locked: bool | None = None
    ducking_enabled: bool | None = None
    ducking_level: float | None = Field(default=None, ge=0.0, le=1.0)
    voice_meta_json: str | None = None


class AudioTrackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    project_id: str
    scene_id: str | None = None
    asset_id: str | None = None
    name: str
    track_type: str
    start_time: float
    duration: float
    trim_start: float
    trim_end: float
    volume: float
    fade_in: float
    fade_out: float
    muted: bool
    solo: bool
    locked: bool
    ducking_enabled: bool
    ducking_level: float
    voice_meta_json: str


# ── Subtitles ───────────────────────────────────────────────────────────────
class SubtitleCreate(BaseModel):
    scene_id: str | None = None
    text: str = ""
    start_time: float = Field(default=0.0, ge=0.0)
    end_time: float = Field(default=3.0, ge=0.0)
    style_json: str = "{}"
    animation: str = "fade"
    position_order: int = 0


class SubtitleUpdate(BaseModel):
    scene_id: str | None = None
    text: str | None = None
    start_time: float | None = Field(default=None, ge=0.0)
    end_time: float | None = Field(default=None, ge=0.0)
    style_json: str | None = None
    animation: str | None = None
    position_order: int | None = None


class SubtitleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    project_id: str
    scene_id: str | None = None
    text: str
    start_time: float
    end_time: float
    style_json: str
    animation: str
    position_order: int


# ── Templates ───────────────────────────────────────────────────────────────
class TemplateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category: str = "saas"
    description: str = ""
    thumbnail_color: str = "#1e3a5f"
    aspect_ratio: str = "16:9"
    data_json: str = "{}"


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    category: str
    description: str
    is_builtin: bool
    thumbnail_color: str
    aspect_ratio: str
    data_json: str
    created_at: datetime


# ── Brand Presets ───────────────────────────────────────────────────────────
class BrandPresetCreate(BaseModel):
    name: str
    primary_color: str = "#e11d48"
    secondary_color: str = "#0f172a"
    accent_color: str = "#38bdf8"
    bg_color: str = "#090d16"
    text_color: str = "#f8fafc"
    font_heading: str = "Inter"
    font_body: str = "Inter"
    logo_asset_id: str | None = None


class BrandPresetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    primary_color: str
    secondary_color: str
    accent_color: str
    bg_color: str
    text_color: str
    font_heading: str
    font_body: str
    logo_asset_id: str | None = None


# ── Render Jobs ─────────────────────────────────────────────────────────────
class RenderRequest(BaseModel):
    render_type: str = "full"  # full | scene | preview
    scene_id: str | None = None
    resolution: str | None = None
    fps: int | None = None
    engine: str = "remotion"  # remotion | hyperframes | auto
    quality_preset: str = "balanced"  # draft | balanced | studio
    output_dir: str | None = None


class RenderJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    project_id: str
    scene_id: str | None = None
    render_type: str
    engine: str = "remotion"
    quality_preset: str = "balanced"
    status: str
    progress: float
    message: str
    output_path: str | None = None
    resolution: str
    fps: int
    width: int
    height: int
    file_size_bytes: int | None = None
    duration_seconds: float | None = None
    log_text: str
    error_text: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


# ── ElevenLabs ──────────────────────────────────────────────────────────────
class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    voice_id: str
    model_id: str = "eleven_multilingual_v2"
    emotion: str = "professional"
    stability: float | None = None
    similarity_boost: float | None = None
    style: float | None = None
    use_speaker_boost: bool = True
    scene_id: str | None = None
    add_to_timeline: bool = True
    start_time: float = 0.0
    output_format: str = "mp3_44100_128"


class LocalTTSRequest(BaseModel):
    engine: str = "edge_tts"  # chatterbox | edge_tts | pyttsx3
    text: str = Field(min_length=1, max_length=5000)
    voice: str = "en-US-AriaNeural"
    exaggeration: float = Field(default=0.5, ge=0.0, le=1.0)
    cfg_weight: float = Field(default=0.5, ge=0.0, le=1.0)
    rate: str = "+0%"
    prompt_asset_id: str | None = None
    cloned_voice_id: str | None = None
    scene_id: str | None = None
    add_to_timeline: bool = True
    start_time: float = 0.0


class ClonedVoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    language: str
    source_type: str
    relative_path: str
    duration_seconds: float | None = None
    description: str
    default_exaggeration: float
    default_cfg_weight: float
    emotion_profile_json: str
    created_at: datetime


# ── Settings ────────────────────────────────────────────────────────────────
class SettingsUpdate(BaseModel):
    values: dict[str, Any]
    elevenlabs_api_key: str | None = None


# ── AI Director (.md -> Project) ────────────────────────────────────────────
class AISettingsUpdate(BaseModel):
    provider: str | None = None
    model: str | None = None
    cloudflare_account_id: str | None = None
    opencode_base_url: str | None = None
    api_keys: dict[str, str] | None = None


class AIImportMDRequest(BaseModel):
    md_content: str = Field(min_length=10, max_length=200000)
    provider: str | None = None
    model: str | None = None
    project_name_override: str | None = None
    auto_voice: bool = True
    auto_audio: bool = True
    auto_capture: bool = True


class WebCaptureRequest(BaseModel):
    url: str = Field(min_length=4, max_length=2000)
    mode: str = "desktop"  # "desktop" | "mobile" | "scroll_record"
    duration: float = Field(default=6.0, ge=2.0, le=30.0)
    display_name: str = ""


class AIRefineRequest(BaseModel):
    prompt: str = Field(default="", max_length=4000)
    scene_id: str | None = None
    scope: str = "scene"  # "scene" | "project"
    preset: str | None = None
    provider: str | None = None
    model: str | None = None


class AIRefineResponse(BaseModel):
    scenes: list[SceneOut]
    summary: str = ""
    used_ai: bool = False
