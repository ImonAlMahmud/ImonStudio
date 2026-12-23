# Database Design

SQLite schema is created by SQLAlchemy on startup.

## Entity relationships
- Project 1:N Scene
- Project 1:N Asset
- Project 1:N BrandPreset
- Project 1:N RenderJob
- Scene 1:N Layer
- Scene 1:N AudioTrack
- Layer 1:N Animation
- Template 1:N TemplateScene (planned in later stage)

## Tables

### projects
`id, name, product_name, category, description, target_audience, language, aspect_ratio, resolution, fps, status, created_at, updated_at`

### scenes
`id, project_id, position, name, scene_type, narration, on_screen_text, duration_seconds, transition, config_json, created_at, updated_at`

### assets
`id, project_id, filename, original_filename, media_type, mime_type, relative_path, size_bytes, width, height, duration_seconds, metadata_json, created_at`

### layers (Stage 2)
`id, scene_id, name, layer_type, position, z_index, content_json, transform_json, style_json, visible`

### animations (Stage 2)
`id, layer_id, property_name, keyframes_json, easing, duration_frames`

### audio_tracks (Stage 3)
`id, scene_id, asset_id, track_type, start_seconds, trim_start, trim_end, volume, fade_in, fade_out, config_json`

### brand_presets (Stage 2)
`id, project_id, name, colors_json, fonts_json, logo_asset_id, settings_json`

### templates (Stage 2)
`id, name, category, description, aspect_ratio, manifest_json, preview_path`

### render_jobs (Stage 4)
`id, project_id, status, progress, output_path, settings_json, error_message, started_at, completed_at`

### app_settings
`key, value_json, updated_at`

Stage 1 creates the core `projects`, `scenes`, and `assets` tables. Remaining tables are intentionally deferred until their editor workflows are implemented.
