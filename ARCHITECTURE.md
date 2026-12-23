# System Architecture — Product Video Studio Local Edition

## Product goals
A desktop-like web application for producing promotional videos for WordPress plugins, SaaS products, web apps and digital products. Local-first, single-user, offline-capable for project editing and asset management; network is needed only for external providers such as ElevenLabs.

## Runtime topology
Browser (React/Vite) → FastAPI (127.0.0.1:8000) → SQLite + local filesystem.
The future render worker invokes Remotion/Node and FFmpeg locally. The browser never runs long render jobs itself.

## Architectural boundaries
1. Presentation: React pages and reusable components.
2. Application API: FastAPI routes and Pydantic schemas.
3. Domain persistence: SQLAlchemy models and SQLite.
4. File storage: project-scoped local directories; DB stores relative paths and metadata.
5. Media pipeline (future): asset normalization, voice generation, timing/alignment, scene composition, render queue, FFmpeg post-processing.

## Project lifecycle
Create project → import assets → create storyboard scenes → configure layers/animation → generate narration → align captions → preview → render → export.

## Future-proofing
- UUID primary keys rather than sequential public IDs.
- Project-scoped assets and scenes.
- JSON configuration columns for flexible visual properties and provider-specific metadata.
- Template and brand preset entities separated from project content.
- Render jobs modeled independently from scenes.
- Provider adapters planned for ElevenLabs and local TTS alternatives.
- Composition renderer planned as a separate Remotion package consuming a versioned JSON project manifest.

## Local-only assumptions
- Single user; no user/tenant tables in Stage 1.
- SQLite is the only database.
- Bind services to loopback.
- All assets and renders stay under the application storage directory.
- No cloud upload or remote rendering.
