export const API_BASE = "http://127.0.0.1:8000/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API_BASE}${path}`, init);
  if (!r.ok) {
    const d = await r.json().catch(() => ({ detail: r.statusText }));
    throw new Error(typeof d.detail === "string" ? d.detail : JSON.stringify(d.detail || "Request failed"));
  }
  if (r.status === 204) return undefined as T;
  return r.json();
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export interface Project {
  id: string;
  name: string;
  product_name: string;
  category: string;
  description: string;
  target_audience: string;
  language: string;
  aspect_ratio: string;
  resolution: string;
  custom_width?: number | null;
  custom_height?: number | null;
  fps: number;
  default_duration: number;
  status: string;
  thumbnail_path?: string | null;
  brand_preset_id?: string | null;
  audio_config_json: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Keyframe {
  id: string;
  layer_id: string;
  property: string;
  timestamp: number;
  value: number;
  easing: string;
  bezier_json: string;
}

export interface Layer {
  id: string;
  scene_id: string;
  asset_id?: string | null;
  name: string;
  layer_type: string;
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale_x: number;
  scale_y: number;
  rotation: number;
  opacity: number;
  z_index: number;
  track_index: number;
  start_time: number;
  end_time: number;
  visible: boolean;
  locked: boolean;
  style_json: string;
  animation_json: string;
  keyframes: Keyframe[];
}

export interface Scene {
  id: string;
  project_id: string;
  position: number;
  name: string;
  scene_type: string;
  narration: string;
  on_screen_text: string;
  duration_seconds: number;
  transition: string;
  transition_duration: number;
  background_json: string;
  notes: string;
  thumbnail_path?: string | null;
  config_json: string;
  layers: Layer[];
}

export interface Asset {
  id: string;
  project_id: string;
  filename: string;
  original_filename: string;
  display_name?: string | null;
  media_type: string;
  mime_type: string;
  relative_path: string;
  thumbnail_path?: string | null;
  size_bytes: number;
  width?: number | null;
  height?: number | null;
  duration_seconds?: number | null;
  tags_json: string;
  metadata_json: string;
  created_at: string;
}

export interface AudioTrack {
  id: string;
  project_id: string;
  scene_id?: string | null;
  asset_id?: string | null;
  name: string;
  track_type: string;
  start_time: number;
  duration: number;
  trim_start: number;
  trim_end: number;
  volume: number;
  fade_in: number;
  fade_out: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  ducking_enabled: boolean;
  ducking_level: number;
  voice_meta_json: string;
}

export interface SubtitleTrack {
  id: string;
  project_id: string;
  scene_id?: string | null;
  text: string;
  start_time: number;
  end_time: number;
  style_json: string;
  animation: string;
  position_order: number;
}

export interface Template {
  id: string;
  name: string;
  category: string;
  description: string;
  is_builtin: boolean;
  thumbnail_color: string;
  aspect_ratio: string;
  data_json: string;
  created_at: string;
}

export interface RenderJob {
  id: string;
  project_id: string;
  scene_id?: string | null;
  render_type: string;
  engine?: string;
  quality_preset?: string;
  status: string;
  progress: number;
  message: string;
  output_path?: string | null;
  resolution: string;
  fps: number;
  width: number;
  height: number;
  file_size_bytes?: number | null;
  duration_seconds?: number | null;
  log_text: string;
  error_text?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface ProjectBundle {
  project: Project;
  scenes: Scene[];
  assets: Asset[];
  audio_tracks: AudioTrack[];
  subtitles: SubtitleTrack[];
  render_jobs: RenderJob[];
}

export interface SettingsResponse {
  values: {
    app_name: string;
    default_resolution: string;
    default_fps: number;
    default_aspect_ratio: string;
    ffmpeg_path: string;
    output_dir: string;
    render_quality: string;
    render_concurrency: number;
  };
  elevenlabs_configured: boolean;
  elevenlabs_key_masked: string;
}

export interface HardwareProfile {
  cpu_cores: number;
  ram_gb: number;
  low_spec_mode: boolean;
  recommended_concurrency: number;
  qsv_available: boolean;
  hyperframes_ready: boolean;
  recommended_preset: string;
}

export interface Diagnostics {
  version: string;
  platform: string;
  python_version: string;
  node_path: string | null;
  node_version: string | null;
  ffmpeg_path: string | null;
  ffprobe_path: string | null;
  remotion_ready: boolean;
  hyperframes_ready?: boolean;
  hardware?: HardwareProfile;
  elevenlabs_configured: boolean;
  storage_dir: string;
  renders_dir: string;
  storage_bytes: number;
  counts: { projects: number; scenes: number; assets: number; render_jobs: number };
}

export interface ClonedVoice {
  id: string;
  name: string;
  language: string;
  source_type: string;
  relative_path: string;
  duration_seconds?: number | null;
  description: string;
  default_exaggeration: number;
  default_cfg_weight: number;
  emotion_profile_json: string;
  created_at: string;
}

export const clonedVoiceSampleUrl = (id: string) => `${API_BASE}/voices/cloned/${id}/sample`;

export const assetFileUrl = (id: string) => `${API_BASE}/assets/${id}/file`;
export const assetThumbUrl = (id: string) => `${API_BASE}/assets/${id}/thumbnail`;
export const renderDownloadUrl = (jobId: string) => `${API_BASE}/renders/${jobId}/download`;

// ---- Sound library ----------------------------------------------------------------------
export interface SfxItem {
  id: string;
  sfx: string;
  variation: number;
  look: "light" | "dark";
  category: string;
  tags: string[];
  file: string;
  duration: number;
}
export interface BgmPreset {
  id: string;
  label: string;
  bpm: number;
  look: string;
  tags: string[];
  mode: string;
  sample: string | null;
}
export const sfxFileUrl = (rel: string) => `${API_BASE}/library/sfx/file?path=${encodeURIComponent(rel)}`;
export const bgmFileUrl = (name: string, generated = false) =>
  `${API_BASE}/library/bgm/file?name=${encodeURIComponent(name)}${generated ? "&generated=true" : ""}`;

export const libraryApi = {
  sfx: (p?: { look?: string; category?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (p?.look) qs.set("look", p.look);
    if (p?.category) qs.set("category", p.category);
    if (p?.q) qs.set("q", p.q);
    const s = qs.toString();
    return req<{ total: number; categories: string[]; license: string; items: SfxItem[] }>(`/library/sfx${s ? `?${s}` : ""}`);
  },
  bgm: () => req<{ presets: BgmPreset[] }>("/library/bgm"),
  generateBgm: (data: { preset: string; duration: number; bpm?: number | null; seed: number }) =>
    req<{ name: string; generated: boolean; seconds: number; duration: number }>("/library/bgm/generate", jsonInit("POST", data)),
};

export const api = {
  // Projects
  projects: () => req<Project[]>("/projects"),
  createProject: (data: Partial<Project>) => req<Project>("/projects", jsonInit("POST", data)),
  updateProject: (id: string, data: Partial<Project>) => req<Project>(`/projects/${id}`, jsonInit("PATCH", data)),
  deleteProject: (id: string) => req<void>(`/projects/${id}`, { method: "DELETE" }),
  duplicateProject: (id: string) => req<Project>(`/projects/${id}/duplicate`, { method: "POST" }),
  bundle: (id: string) => req<ProjectBundle>(`/projects/${id}/bundle`),

  // Scenes
  scenes: (id: string) => req<Scene[]>(`/projects/${id}/scenes`),
  createScene: (id: string, data: Partial<Scene>) => req<Scene>(`/projects/${id}/scenes`, jsonInit("POST", data)),
  updateScene: (id: string, data: Partial<Scene>) => req<Scene>(`/scenes/${id}`, jsonInit("PATCH", data)),
  duplicateScene: (id: string) => req<Scene>(`/scenes/${id}/duplicate`, { method: "POST" }),
  reorderScenes: (projectId: string, ordered_ids: string[]) =>
    req<Scene[]>(`/projects/${projectId}/scenes/reorder`, jsonInit("POST", { ordered_ids })),
  deleteScene: (id: string) => req<void>(`/scenes/${id}`, { method: "DELETE" }),

  // Layers
  createLayer: (sceneId: string, data: Partial<Layer>) => req<Layer>(`/scenes/${sceneId}/layers`, jsonInit("POST", data)),
  updateLayer: (id: string, data: Partial<Layer>) => req<Layer>(`/layers/${id}`, jsonInit("PATCH", data)),
  duplicateLayer: (id: string) => req<Layer>(`/layers/${id}/duplicate`, { method: "POST" }),
  reorderLayers: (sceneId: string, ordered_ids: string[]) =>
    req<Layer[]>(`/scenes/${sceneId}/layers/reorder`, jsonInit("POST", { ordered_ids })),
  deleteLayer: (id: string) => req<void>(`/layers/${id}`, { method: "DELETE" }),

  // Keyframes
  createKeyframe: (layerId: string, data: Omit<Keyframe, "id" | "layer_id">) =>
    req<Keyframe>(`/layers/${layerId}/keyframes`, jsonInit("POST", data)),
  deleteKeyframe: (id: string) => req<void>(`/keyframes/${id}`, { method: "DELETE" }),

  // Assets
  assets: (id: string, params?: { media_type?: string; search?: string; sort?: string }) => {
    const qs = new URLSearchParams();
    if (params?.media_type) qs.set("media_type", params.media_type);
    if (params?.search) qs.set("search", params.search);
    if (params?.sort) qs.set("sort", params.sort);
    const s = qs.toString();
    return req<Asset[]>(`/projects/${id}/assets${s ? `?${s}` : ""}`);
  },
  uploadAsset: (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<Asset>(`/projects/${projectId}/assets`, { method: "POST", body: fd });
  },
  updateAsset: (id: string, data: { display_name?: string; tags_json?: string }) =>
    req<Asset>(`/assets/${id}`, jsonInit("PATCH", data)),
  replaceAsset: (id: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<Asset>(`/assets/${id}/replace`, { method: "POST", body: fd });
  },
  deleteAsset: (id: string) => req<void>(`/assets/${id}`, { method: "DELETE" }),

  // Audio
  createAudio: (projectId: string, data: Partial<AudioTrack>) =>
    req<AudioTrack>(`/projects/${projectId}/audio`, jsonInit("POST", data)),
  updateAudio: (id: string, data: Partial<AudioTrack>) => req<AudioTrack>(`/audio/${id}`, jsonInit("PATCH", data)),
  deleteAudio: (id: string) => req<void>(`/audio/${id}`, { method: "DELETE" }),

  // Subtitles
  createSubtitle: (projectId: string, data: Partial<SubtitleTrack>) =>
    req<SubtitleTrack>(`/projects/${projectId}/subtitles`, jsonInit("POST", data)),
  updateSubtitle: (id: string, data: Partial<SubtitleTrack>) =>
    req<SubtitleTrack>(`/subtitles/${id}`, jsonInit("PATCH", data)),
  deleteSubtitle: (id: string) => req<void>(`/subtitles/${id}`, { method: "DELETE" }),
  importSubtitles: (projectId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<SubtitleTrack[]>(`/projects/${projectId}/subtitles/import`, { method: "POST", body: fd });
  },
  exportSubtitlesUrl: (projectId: string) => `${API_BASE}/projects/${projectId}/subtitles/export`,

  // Templates
  templates: () => req<Template[]>("/templates"),
  applyTemplate: (templateId: string, projectName = "") =>
    req<Project>(`/templates/${templateId}/apply?project_name=${encodeURIComponent(projectName)}`, { method: "POST" }),
  saveProjectAsTemplate: (projectId: string, name: string, description = "") =>
    req<Template>(
      `/projects/${projectId}/save-template?name=${encodeURIComponent(name)}&description=${encodeURIComponent(description)}`,
      { method: "POST" }
    ),
  deleteTemplate: (id: string) => req<void>(`/templates/${id}`, { method: "DELETE" }),

  // ElevenLabs
  elevenlabsMeta: () =>
    req<{ configured: boolean; models: { id: string; name: string }[]; emotions: string[]; emotion_presets: Record<string, any> }>(
      "/elevenlabs/meta"
    ),
  elevenlabsTest: () => req<{ connected: boolean; tier?: string; character_count?: number; character_limit?: number; error?: string }>("/elevenlabs/test", { method: "POST" }),
  elevenlabsVoices: () => req<{ voice_id: string; name: string; category: string; preview_url?: string }[]>("/elevenlabs/voices"),
  elevenlabsGenerate: (projectId: string, data: {
    text: string;
    voice_id: string;
    model_id: string;
    emotion: string;
    stability?: number;
    similarity_boost?: number;
    style?: number;
    use_speaker_boost?: boolean;
    scene_id?: string | null;
    add_to_timeline?: boolean;
    start_time?: number;
  }) => req<{ asset: Asset; audio_track: AudioTrack | null; duration_seconds: number }>(`/projects/${projectId}/elevenlabs/generate`, jsonInit("POST", data)),

  // Local Python TTS (Chatterbox / Edge TTS / pyttsx3)
  localTtsStatus: () =>
    req<{
      engines: {
        id: string;
        name: string;
        installed: boolean;
        install_hint: string;
        description: string;
        voices: { id: string; name: string; lang: string }[];
      }[];
    }>("/tts/local/status"),
  localTtsGenerate: (projectId: string, data: {
    engine: string;
    text: string;
    voice?: string;
    exaggeration?: number;
    cfg_weight?: number;
    rate?: string;
    prompt_asset_id?: string | null;
    cloned_voice_id?: string | null;
    scene_id?: string | null;
    add_to_timeline?: boolean;
    start_time?: number;
  }) => req<{ asset: Asset; audio_track: AudioTrack | null; duration_seconds: number }>(`/projects/${projectId}/tts/local/generate`, jsonInit("POST", data)),

  // Chatterbox Voice Cloning Studio
  cloneScripts: () =>
    req<Record<string, { language: string; title: string; sections: { emotion: string; text: string }[] }>>("/voices/clone/scripts"),
  clonedVoices: () => req<ClonedVoice[]>("/voices/cloned"),
  createClonedVoice: (formData: FormData) =>
    req<ClonedVoice>("/voices/cloned", { method: "POST", body: formData }),
  deleteClonedVoice: (id: string) => req<void>(`/voices/cloned/${id}`, { method: "DELETE" }),

  // Renders
  startRender: (
    projectId: string,
    data: {
      render_type: string;
      scene_id?: string | null;
      resolution?: string;
      fps?: number;
      engine?: string;
      quality_preset?: string;
      output_dir?: string;
    }
  ) => req<RenderJob>(`/projects/${projectId}/render`, jsonInit("POST", data)),
  pickFolder: () => req<{ path: string }>("/system/pick-folder", { method: "POST" }),
  projectRenders: (projectId: string) => req<RenderJob[]>(`/projects/${projectId}/renders`),
  allRenders: () => req<RenderJob[]>("/renders"),
  getRender: (jobId: string) => req<RenderJob>(`/renders/${jobId}`),
  cancelRender: (jobId: string) => req<RenderJob>(`/renders/${jobId}/cancel`, { method: "POST" }),
  openRenderFolder: (jobId: string) => req<{ opened: boolean; folder: string }>(`/renders/${jobId}/open-folder`, { method: "POST" }),

  // Settings & Diagnostics
  settings: () => req<SettingsResponse>("/settings"),
  updateSettings: (values: Record<string, any>, elevenlabs_api_key?: string) =>
    req<SettingsResponse>("/settings", jsonInit("PATCH", { values, elevenlabs_api_key })),
  diagnostics: () => req<Diagnostics>("/diagnostics"),

  // AI Director (.md -> Project)
  aiSettings: () =>
    req<{
      provider: string;
      model: string;
      cloudflare_account_id: string;
      opencode_base_url: string;
      providers: { id: string; name: string; default_model: string; models: string[] }[];
      keys: Record<string, { configured: boolean; masked: string }>;
    }>("/ai/settings"),
  updateAiSettings: (data: {
    provider?: string;
    model?: string;
    cloudflare_account_id?: string;
    opencode_base_url?: string;
    api_keys?: Record<string, string>;
  }) => req<any>("/ai/settings", jsonInit("PATCH", data)),
  testAi: (provider?: string, model?: string) => {
    const qs = new URLSearchParams();
    if (provider) qs.set("provider", provider);
    if (model) qs.set("model", model);
    return req<{ connected: boolean; reply?: string; error?: string }>(`/ai/test?${qs.toString()}`, { method: "POST" });
  },
  demoDirectionMd: () => req<{ filename: string; content: string }>("/ai/demo-direction-md"),
  autoBuildTutorial: (formData: FormData) =>
    req<Project>("/tutorials/auto-build", { method: "POST", body: formData }),
  autoCreateBgm: (projectId: string) =>
    req<{ preset: string; bpm: number; reason: string; duration: number; track_id: string }>(`/projects/${projectId}/auto-bgm`, { method: "POST" }),
  captureWeb: (projectId: string, data: { url: string; mode: string; duration?: number; display_name?: string }) =>
    req<Asset>(`/projects/${projectId}/capture-web`, jsonInit("POST", data)),
  importProjectFromMd: (data: {
    md_content: string;
    provider?: string;
    model?: string;
    project_name_override?: string;
    auto_voice?: boolean;
    auto_audio?: boolean;
    auto_capture?: boolean;
  }) => req<Project>("/ai/import-md", jsonInit("POST", data)),
  refineSceneWithAi: (projectId: string, data: {
    prompt?: string;
    scene_id?: string | null;
    scope?: "scene" | "project";
    preset?: string | null;
    provider?: string;
    model?: string;
  }) => req<{ scenes: Scene[]; summary: string; used_ai: boolean }>(`/projects/${projectId}/ai/refine`, jsonInit("POST", data)),
};
