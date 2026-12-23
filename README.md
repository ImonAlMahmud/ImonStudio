<div align="center">

# 🎬 ImonStudio — Product Video Studio (Local Edition)

**A local-first, studio-grade promotional & SaaS tutorial video production suite for Windows.**  
Create agency-quality SaaS promos, WordPress plugin launches, and bilingual (English + বাংলা) tutorials with **dual rendering (Remotion + HyperFrames)**, **procedural SFX/BGM synthesis**, **Whisper auto-transcription**, **live website capture**, and **one-click Windows setup** — running privately on your own PC.

[![Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?logo=windows&logoColor=white)](#quick-start-1-click-windows-setup)
[![Engine](https://img.shields.io/badge/Render%20Engine-Remotion%20%2B%20HyperFrames-4f46e5)](#-dual-engine-rendering--cpu-optimization)
[![Python](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLite-0d9488?logo=fastapi&logoColor=white)](#-tech-stack--architecture)
[![React](https://img.shields.io/badge/Frontend-React%20%2B%20Vite%20%2B%20TypeScript-38bdf8?logo=react&logoColor=white)](#-tech-stack--architecture)
[![Portfolio](https://img.shields.io/badge/Author-imonmrahman.com-111827)](https://www.imonmrahman.com)

</div>

---

## ✨ Why ImonStudio?

Most video tools force you into cloud subscriptions, watermarks, or heavy GPU requirements. **ImonStudio** runs **100% locally on standard Windows PCs** (tested on Intel Core i5-6500 · 8 GB RAM · No GPU) and automates the entire production pipeline:

- **Aurora Light & Cinematic Dark Design System**: Animated CPU-friendly mesh gradients, film-grain overlays, macOS browser windows, iPhone mockups, and syntax-highlighted Terminal code cards.
- **Auto SaaS Tutorial Builder**: Upload a raw screen recording (`.mp4`/`.webm`/`.mov`) → auto-transcribe with **Faster-Whisper** (English & Unicode বাংলা) → slice per-step clips → add step badges, highlight annotations, SaaS zoom-in/out keyframes, 7-word karaoke subtitles, voiceover, BGM & SFX.
- **Video Direction `.md` Engine + Live Web Capture**: Fill out a simple Markdown script (`video_direction_demo.md`) with local asset paths or live `Capture URL:` links — Studio captures desktop/mobile screenshots or smooth scrolling MP4s via headless Chrome and builds the complete timeline automatically.
- **100% Original, Royalty-Free Audio Suite**:
  - **152 Procedural SFX** (`whoosh`, `pop`, `click`, `sparkle`, `chime`, `impact`, `type_key`) tailored for Light & Dark looks.
  - **Procedural BGM Synthesizer** (`Airy Corporate`, `Cinematic Pulse`, `Upbeat Tech`, `Calm Tutorial`, `Emotional`) with exact-length endings and FFmpeg **auto-ducking** under voiceovers.
  - **Multilingual Voiceover & Cloning**: Edge TTS (including Indian English & Bangla Male/Female voices), ElevenLabs integration, and Chatterbox Multilingual (`en` + `bn`) zero-shot cloning support.

---

## 📸 Screenshots

### Studio Timeline Editor — Device Mockups, SaaS Zoom & 7-Word Highlight Subtitles
![Studio Editor with Browser, Phone Mockup, Email OTP Card & Karaoke Subtitles](docs/screenshots/studio-otp-zoom.png)

### Font Awesome Iconized Feature Cards & Role Isolation
![Studio Editor Scene with Font Awesome Iconized Role Cards](docs/screenshots/studio-role-cards.png)

### Cinematic Dark Look — Syntax-Highlighted Terminal & Browser Preview
![Cinematic Dark Scene with macOS Terminal Code Preview and Browser Window](docs/screenshots/studio-terminal-dark.png)

### Template Library (Live Animated Preview + Sound)
![Template Library with Aurora Light and Cinematic Dark Mesh Templates](docs/screenshots/template-library.png)

### Sound Library (152 SFX + Local Procedural BGM Generator)
![Sound Library with SFX Variations and Procedural BGM Generator](docs/screenshots/sound-library.png)

### Auto SaaS Tutorial Builder (Whisper Transcribe → Clips → Annotations)
![Auto SaaS Tutorial Modal](docs/screenshots/auto-saas-tutorial.png)

---

## 🚀 Quick Start (1-Click Windows Setup)

Run on **any Windows 10 / 11 PC** with zero manual configuration:

```bash
git clone https://github.com/ImonAlMahmud/ImonStudio.git
cd ImonStudio
```

Then **double-click `RUN_STUDIO.bat`**.  
*(Note: If you downloaded the ZIP from GitHub instead of `git clone`, Windows SmartScreen may show "Unknown Publisher" because `.bat` scripts cannot be code-signed — click **More info → Run anyway**.)*

On first launch, `RUN_STUDIO.bat` automatically:
1. Checks and installs **Python 3.12**, **Node.js LTS**, and **FFmpeg** via `winget` (if missing).
2. Creates `backend\.venv` and installs all Python packages (`FastAPI`, `SQLAlchemy`, `faster-whisper`, `edge-tts`, `numpy`, `Pillow`, etc.).
3. Installs `frontend` (`React + Vite + Font Awesome`) and `renderer` (`Remotion + GSAP + HyperFrames`) dependencies.
4. Synthesizes the local **152-sound SFX library**, **5 BGM presets**, and **film-grain texture**.
5. Detects your system RAM and applies safe concurrency/memory limits (`NODE_OPTIONS=--max-old-space-size=2048` on ≤10 GB RAM PCs).
6. Starts the Backend API (`http://127.0.0.1:8000`) and opens the Studio UI (`http://127.0.0.1:5173`) in your browser.

---

## 🎯 Core Workflows

| Workflow | How It Works |
| :--- | :--- |
| **1. Auto SaaS Tutorial** | Click **Auto SaaS Tutorial** → upload a raw screen recording → auto-transcribes (Bangla/English) to `.srt`, slices clips, adds browser mockups, zoom keyframes, callouts, voiceover, BGM & SFX. |
| **2. Video Direction `.md`** | Click **Import .md (AI)** → click **Load Demo Format** or upload your filled `.md` → locates local assets or captures live `Capture URL:` websites and builds the entire multi-scene project. |
| **3. Studio Visual Editor** | Drag/resize layers, set **Scene-by-Scene transitions**, switch **Aurora Light / Cinematic Dark** mesh backgrounds, customize **7-word Highlight Subtitles** (font, size, color, box opacity), and **Play Full Video** with synced audio before exporting. |
| **4. AI Visual Improve** | Click **AI Visual Improve** inside Studio to restyle one scene or all scenes (`Ctrl+Z` undoable) using one-click presets or natural-language prompts (works offline via the Local Smart Style Engine or with Gemini/Groq/OpenAI keys). |

---

## ⚡ Dual-Engine Rendering & CPU Optimization

- **Remotion (React Studio)**: Frame-accurate React composition with overlapping transitions, animated mesh backgrounds, device mockups, and karaoke subtitles.
- **HyperFrames (HTML + GSAP)**: Exports clean standalone HTML + GSAP compositions alongside MP4 renders.
- **No-GPU Friendly**: Persistent Remotion bundle caching, `radial-gradient` glow layers (avoiding slow CSS `filter: blur()`), JPEG frame pipeline, and automatic RAM-safe Chromium worker caps.

---

## 🛠 Tech Stack & Architecture

- **Frontend**: React 18, TypeScript, Vite, Lucide Icons, Font Awesome 6
- **Backend**: Python 3.12, FastAPI, SQLAlchemy (SQLite), Faster-Whisper (`int8`), Edge TTS, NumPy DSP (SFX & BGM synthesis), Headless Chrome capture
- **Renderer**: Remotion 4, GSAP 3, HyperFrames, FFmpeg (`libx264`, `sidechaincompress`/ducking, `loudnorm -16 LUFS`)

---

## 👨‍💻 Author & Portfolio

Built with ❤️ by **Mahmudur Rahman Imon**

- 🌐 Portfolio: **[www.imonmrahman.com](https://www.imonmrahman.com)**
- 💻 GitHub: **[@ImonAlMahmud](https://github.com/ImonAlMahmud)**

If **ImonStudio** helps you ship better product demos or inspires your workflow, please consider giving this repository a **⭐ Star**!
