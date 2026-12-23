import subprocess
import sys
from pathlib import Path

ROOT = Path(r"E:\Product_Video_Studio_Local")
RENDERER = ROOT / "renderer"
OUT_DIR = ROOT / "storage" / "renders" / "my_hospital"
VO_DIR = OUT_DIR / "vo_chatterbox"
OUT_DIR.mkdir(parents=True, exist_ok=True)
VO_DIR.mkdir(parents=True, exist_ok=True)

SCENES = [
    (0.0,  "Hospital websites shouldn't force patients through signups, or flood your front desk with fake spam bookings."),
    (4.0,  "Meet My Hospital version two point one. A complete, theme-agnostic WordPress core built for real clinical operations."),
    (9.0,  "Patients pick a department or doctor, choose an open slot, and verify with a six-digit Email OTP. Zero passwords, instant serial."),
    (17.0, "Searchable specialist profiles with live weekly shifts. Off-days and leave dates automatically lock as Not Available."),
    (24.0, "Patients can track, reschedule, or cancel anytime using just their Booking ID and OTP."),
    (31.0, "Six layers of anti-spam stop disposable emails, fake numbers, and bot floods, plus a branded login portal with Honeypot and Math Captcha."),
    (39.0, "Receptionists get a locked-down Appointment Manager role: fast walk-in booking, CSV exports, and A4 OPD serial sheets."),
    (46.0, "Plus encrypted SMTP, lightbox gallery, contact inbox, and full AI Agent Readiness out of the box."),
    (53.0, "My Hospital version two point one. Reliable clinical operations, built for humans and AI agents."),
]

def find_ffmpeg():
    sys.path.insert(0, str(ROOT / "backend"))
    from app.services.media_service import find_ffmpeg as _ff
    return _ff()

def generate_chatterbox_vo():
    print("=== [1/3] Generating 9 Promo Voiceover Clips with Chatterbox TTS ===")
    import torch
    import torchaudio
    import perth
    if getattr(perth, "PerthImplicitWatermarker", None) is None:
        class _NoOpWatermarker:
            def apply_watermark(self, wav, sample_rate=None):
                return wav
        perth.PerthImplicitWatermarker = _NoOpWatermarker
    from chatterbox.tts import ChatterboxTTS

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading ChatterboxTTS on device={device}...")
    model = ChatterboxTTS.from_pretrained(device=device)

    import soundfile as sf
    files = []
    for idx, (start_s, text) in enumerate(SCENES, start=1):
        out_wav = VO_DIR / f"scene_{idx}.wav"
        if out_wav.exists() and out_wav.stat().st_size > 1000:
            print(f"Skipping existing scene {idx}/9...")
            files.append((start_s, out_wav))
            continue
        print(f"Generating scene {idx}/9 (@ {start_s}s)...")
        wav = model.generate(text, exaggeration=0.65, cfg_weight=0.45)
        audio_np = wav.squeeze().detach().cpu().numpy()
        sf.write(str(out_wav), audio_np, model.sr)
        files.append((start_s, out_wav))
    return files

def render_remotion():
    print("=== [2/3] Rendering MyHospitalShowcase (1920x1080 @ 60fps, 3600 frames) ===")
    silent_mp4 = OUT_DIR / "silent_60fps.mp4"
    cmd = [
        "cmd", "/c", "npx", "remotion", "render",
        "src/index.ts", "MyHospitalShowcase",
        str(silent_mp4),
        "--codec=h264",
        "--concurrency=4",
    ]
    subprocess.run(cmd, cwd=str(RENDERER), check=True)
    return silent_mp4

def mux_audio(silent_mp4: Path, vo_files: list[tuple[float, Path]]):
    print("=== [3/3] Muxing Chatterbox Voiceover with FFmpeg (60fps MP4) ===")
    ffmpeg = find_ffmpeg()
    final_mp4 = OUT_DIR / "My_Hospital_v2.1.0_Showcase_1080p_60fps.mp4"
    cmd = [ffmpeg, "-y", "-i", str(silent_mp4)]
    filters = []
    labels = []
    for idx, (start_s, wav_path) in enumerate(vo_files, start=1):
        cmd.extend(["-i", str(wav_path)])
        delay_ms = int(round(start_s * 1000))
        lbl = f"a{idx}"
        filters.append(f"[{idx}:a]adelay={delay_ms}|{delay_ms},volume=1.0[{lbl}]")
        labels.append(f"[{lbl}]")
    filters.append(
        f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:dropout_transition=0,apad=whole_dur=60,loudnorm=I=-16:TP=-1.5:LRA=11[aout]"
    )
    cmd.extend([
        "-filter_complex", ";".join(filters),
        "-map", "0:v:0",
        "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        str(final_mp4),
    ])
    subprocess.run(cmd, check=True)
    print(f"DONE! Final video: {final_mp4} ({final_mp4.stat().st_size} bytes)")

if __name__ == "__main__":
    vo = generate_chatterbox_vo()
    video = render_remotion()
    mux_audio(video, vo)
