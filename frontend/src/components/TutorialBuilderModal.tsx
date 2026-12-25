import React, { useState } from "react";
import { Upload, Sparkles, Video, Subtitles, Wand2, Music2, Focus } from "lucide-react";
import { Project, api } from "../lib/api";

interface Props {
  onClose: () => void;
  onCreated: (project: Project) => void;
}

export const TutorialBuilderModal: React.FC<Props> = ({ onClose, onCreated }) => {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [srtFile, setSrtFile] = useState<File | null>(null);
  const [projectName, setProjectName] = useState("");
  const [language, setLanguage] = useState<"auto" | "en" | "bn">("auto");
  const [look, setLook] = useState<"light" | "dark">("light");
  const [accent, setAccent] = useState("teal");
  const [voiceMode, setVoiceMode] = useState<"generate" | "original">("original");
  const [voiceId, setVoiceId] = useState("en-IN-PrabhatNeural");
  const [addAnnotations, setAddAnnotations] = useState(true);
  const [addZoom, setAddZoom] = useState(true);
  const [addBgmSfx, setAddBgmSfx] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const build = async () => {
    if (!videoFile) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("video", videoFile);
      if (srtFile) fd.append("srt", srtFile);
      fd.append("project_name", projectName.trim());
      fd.append("language", language);
      fd.append("look", look);
      fd.append("accent", accent);
      fd.append("voice_mode", voiceMode);
      fd.append("voice_id", voiceId);
      fd.append("add_annotations", String(addAnnotations));
      fd.append("add_zoom", String(addZoom));
      fd.append("add_bgm_sfx", String(addBgmSfx));
      const p = await api.autoBuildTutorial(fd);
      onCreated(p);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modalShade" onClick={onClose}>
      <div className="modal" style={{ width: "min(760px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="modalHead">
          <div>
            <div className="eyebrow">AUTO SAAS TUTORIAL · VIDEO TO COMPLETE STUDIO PROJECT</div>
            <h2>Create SaaS Video Tutorial Automatically</h2>
          </div>
          <button className="iconBtn" onClick={onClose}>✕</button>
        </div>

        {error && <div className="error">{error}</div>}

        <div style={{ background: "#f0fdfa", border: "1px solid #99f6e4", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 11, color: "#134e4a", lineHeight: 1.5 }}>
          <b>Pipeline:</b> Upload your raw screen recording (<code>.mp4</code>/<code>.webm</code>/<code>.mov</code>) → Auto-transcribe (<b>Bangla / English</b>) to <code>.srt</code> → Slice into per-step clips → Add Browser Mockup, Zoom In/Out, Step Badges, Highlight Annotations, Unicode Bangla/English Overlays, Studio Voiceover, 7-Word Highlight Subtitles, Calm BGM &amp; SFX.
        </div>

        <div className="formGrid">
          <label className="full">
            1. Raw Screen Recording (.mp4, .webm, .mov) *
            <label className="secondary" style={{ cursor: "pointer", padding: "12px 14px", justifyContent: "flex-start", border: "1.5px dashed #94a3b8" }}>
              <Video size={16} color="#0d9488" />
              <span>{videoFile ? `${videoFile.name} (${(videoFile.size / 1024 / 1024).toFixed(1)} MB)` : "Click to choose screen recording video…"}</span>
              <input
                type="file"
                accept=".mp4,.webm,.mov,.mkv"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setVideoFile(f);
                  if (f && !projectName) setProjectName(f.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " "));
                }}
              />
            </label>
          </label>

          <label>Project / Product Name
            <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. FlowDesk Onboarding" />
          </label>

          <label>Optional .SRT File (skip auto-transcribe)
            <label className="secondary" style={{ cursor: "pointer", padding: "9px 12px", fontSize: 11, justifyContent: "flex-start" }}>
              <Subtitles size={13} />
              <span>{srtFile ? srtFile.name : "Auto-transcribe with Whisper (or upload .srt)"}</span>
              <input type="file" accept=".srt,.vtt" style={{ display: "none" }} onChange={(e) => setSrtFile(e.target.files?.[0] || null)} />
            </label>
          </label>

          <label>Tutorial Language (Transcription + Overlays)
            <select
              value={language}
              onChange={(e) => {
                const l = e.target.value as any;
                setLanguage(l);
                if (l === "bn") setVoiceId("bn-BD-PradeepNeural");
                else if (l === "en") setVoiceId("en-IN-PrabhatNeural");
              }}
            >
              <option value="auto">Auto-Detect (Bangla / English)</option>
              <option value="bn">বাংলা (Unicode Bangla + Hind Siliguri)</option>
              <option value="en">English</option>
            </select>
          </label>

          <label>Voiceover Mode
            <select value={voiceMode} onChange={(e) => setVoiceMode(e.target.value as any)}>
              <option value="original">Keep Original Video Voice (Recommended)</option>
              <option value="generate">Generate Studio AI Voiceover (Edge TTS)</option>
            </select>
          </label>

          {voiceMode === "generate" && (
            <label>Studio Narrator Voice
              <select value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
                <option value="en-IN-PrabhatNeural">Arjun · Indian English (Male)</option>
                <option value="en-IN-NeerjaNeural">Priya · Indian English (Female)</option>
                <option value="en-US-AndrewNeural">Andrew · US English (Male)</option>
                <option value="bn-BD-PradeepNeural">Pradeep · বাংলা (Male)</option>
                <option value="bn-BD-NabanitaNeural">Nabanita · বাংলা (Female)</option>
              </select>
            </label>
          )}

          <label>Visual Look & Accent
            <div style={{ display: "flex", gap: 6 }}>
              <select value={look} onChange={(e) => setLook(e.target.value as any)} style={{ flex: 1 }}>
                <option value="light">Aurora Light</option>
                <option value="dark">Cinematic Dark</option>
              </select>
              <select value={accent} onChange={(e) => setAccent(e.target.value)} style={{ flex: 1 }}>
                <option value="teal">Teal</option>
                <option value="indigo">Indigo</option>
                <option value="sky">Sky Blue</option>
                <option value="pink">Pink</option>
                <option value="orange">Orange</option>
              </select>
            </div>
          </label>

          <div className="full" style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "9px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 11 }}>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={addAnnotations} onChange={(e) => setAddAnnotations(e.target.checked)} />
              <Wand2 size={13} color="#0d9488" /> Highlight Box & Callout Annotations
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={addZoom} onChange={(e) => setAddZoom(e.target.checked)} />
              <Focus size={13} color="#4f46e5" /> SaaS Zoom In/Out Keyframes
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={addBgmSfx} onChange={(e) => setAddBgmSfx(e.target.checked)} />
              <Music2 size={13} color="#0284c7" /> Calm Tutorial BGM + Auto-SFX
            </label>
          </div>
        </div>

        <div className="modalFoot">
          <button className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !videoFile} onClick={build}>
            <Sparkles size={14} /> {busy ? "Transcribing, Slicing & Building Tutorial…" : "Auto-Build SaaS Tutorial"}
          </button>
        </div>
      </div>
    </div>
  );
};
