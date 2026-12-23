import React, { useEffect, useState } from "react";
import { Sparkles, Upload, Download, Copy, Check, Globe, Volume2, Music2 } from "lucide-react";
import { Project, api } from "../lib/api";

interface Props {
  onClose: () => void;
  onCreated: (project: Project) => void;
}

export const AIImportModal: React.FC<Props> = ({ onClose, onCreated }) => {
  const [md, setMd] = useState("");
  const [demoMd, setDemoMd] = useState("");
  const [projectName, setProjectName] = useState("");
  const [provider, setProvider] = useState("gemini");
  const [model, setModel] = useState("gemini-2.0-flash");
  const [providers, setProviders] = useState<{ id: string; name: string; default_model: string; models: string[] }[]>([]);
  const [keys, setKeys] = useState<Record<string, { configured: boolean; masked: string }>>({});
  const [autoVoice, setAutoVoice] = useState(true);
  const [autoAudio, setAutoAudio] = useState(true);
  const [autoCapture, setAutoCapture] = useState(true);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.aiSettings().then((s) => {
      setProvider(s.provider);
      setModel(s.model);
      setProviders(s.providers);
      setKeys(s.keys);
    }).catch((e) => setError(e.message));
    api.demoDirectionMd().then((d) => setDemoMd(d.content)).catch(() => undefined);
  }, []);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setMd(text);
    if (!projectName) {
      setProjectName(file.name.replace(/\.md$/i, "").replace(/[-_]/g, " "));
    }
    e.target.value = "";
  };

  const downloadDemo = () => {
    if (!demoMd) return;
    const blob = new Blob([demoMd], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "video_direction_demo.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPromptGuide = async () => {
    if (!demoMd) return;
    const prompt = `Fill out this exact Video Direction Markdown format for my product. Keep every field name (Look, Accent, Eyebrow, Headline, Subline, Asset, Capture URL, Capture Mode, Mockup, Zoom, Terminal, Cards, Emotion, Narration) intact so Product Video Studio can auto-build the full video, voiceover, subtitles, BGM, and SFX:\n\n${demoMd}`;
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const generate = async () => {
    if (md.trim().length < 10) return;
    setBusy(true);
    setError("");
    try {
      const p = await api.importProjectFromMd({
        md_content: md,
        provider,
        model,
        project_name_override: projectName.trim() || undefined,
        auto_voice: autoVoice,
        auto_audio: autoAudio,
        auto_capture: autoCapture,
      });
      onCreated(p);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const isStructured = /^##\s+Scene\s+\d+/im.test(md);
  const activeProv = providers.find((x) => x.id === provider);
  const isKeyOk = Boolean(keys[provider]?.configured);

  return (
    <div className="modalShade" onClick={onClose}>
      <div className="modal" style={{ width: "min(820px, 100%)" }} onClick={(e) => e.stopPropagation()}>
        <div className="modalHead">
          <div>
            <div className="eyebrow">VIDEO DIRECTION ENGINE · .MD TO FULL STUDIO PROJECT</div>
            <h2>Import Video Direction (.md)</h2>
          </div>
          <button className="iconBtn" onClick={onClose}>✕</button>
        </div>

        {error && <div className="error">{error}</div>}

        <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 11, color: "#0c4a6e", lineHeight: 1.5 }}>
          <b>How it works:</b> Download or load the Demo Format below, fill in your scenes, local <code>Asset:</code> paths, or live <code>Capture URL:</code> links, and upload. Studio automatically creates the scenes, device mockups, transitions, emotional voiceover, subtitles, BGM, and SFX — <b>no external AI key required</b> for the structured format.
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          <label className="primary" style={{ cursor: "pointer", padding: "7px 12px", fontSize: 11 }}>
            <Upload size={13} /> Upload Filled .md
            <input type="file" accept=".md,.txt,.markdown" style={{ display: "none" }} onChange={handleFile} />
          </label>
          <button type="button" className="secondary" style={{ padding: "7px 12px", fontSize: 11 }} disabled={!demoMd} onClick={() => setMd(demoMd)}>
            <Sparkles size={13} /> Load Demo Format
          </button>
          <button type="button" className="secondary" style={{ padding: "7px 12px", fontSize: 11 }} disabled={!demoMd} onClick={downloadDemo}>
            <Download size={13} /> Download Demo .md
          </button>
          <button type="button" className="secondary" style={{ padding: "7px 12px", fontSize: 11 }} disabled={!demoMd} onClick={copyPromptGuide}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Prompt Copied!" : "Copy AI Prompt"}
          </button>
        </div>

        <div className="formGrid">
          <label className="full">Project Name (optional override)
            <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Auto-detected from '# Project:' inside .md if left blank" />
          </label>

          <div className="full" style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "8px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 11 }}>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={autoCapture} onChange={(e) => setAutoCapture(e.target.checked)} />
              <Globe size={13} color="#0284c7" /> Locate Local Assets & Capture Website URLs
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={autoVoice} onChange={(e) => setAutoVoice(e.target.checked)} />
              <Volume2 size={13} color="#4f46e5" /> Auto Emotional Voiceover & Subtitles
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: "auto" }} checked={autoAudio} onChange={(e) => setAutoAudio(e.target.checked)} />
              <Music2 size={13} color="#0d9488" /> Auto BGM (Ducking) & Auto-SFX
            </label>
          </div>

          <label className="full">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Video Direction & Asset Locate Markdown (.md)</span>
              <span style={{ fontSize: 10, color: isStructured ? "#0d9488" : "#64748b", fontWeight: 700 }}>
                {isStructured ? "✓ Structured Format Detected (Instant Local Pipeline)" : "Freeform Markdown (uses AI Provider below)"}
              </span>
            </div>
            <textarea
              rows={11}
              value={md}
              onChange={(e) => setMd(e.target.value)}
              placeholder="Click 'Load Demo Format' or upload a filled .md file..."
              style={{ fontFamily: "Consolas, 'JetBrains Mono', monospace", fontSize: 11, lineHeight: 1.45 }}
            />
          </label>

          {!isStructured && (
            <>
              <label>AI Provider (only needed for freeform text)
                <select
                  value={provider}
                  onChange={(e) => {
                    const next = e.target.value;
                    setProvider(next);
                    const found = providers.find((x) => x.id === next);
                    if (found) setModel(found.default_model);
                  }}
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {keys[p.id]?.configured ? "✓" : "(no key)"}
                    </option>
                  ))}
                </select>
              </label>
              <label>Model
                <input value={model} onChange={(e) => setModel(e.target.value)} list="ai-model-list" />
                <datalist id="ai-model-list">
                  {(activeProv?.models || []).map((m) => <option key={m} value={m} />)}
                </datalist>
              </label>
              {!isKeyOk && (
                <div className="full" style={{ fontSize: 11, color: "#d97706" }}>
                  Tip: Use the structured Demo Format (`## Scene 1: ...`) to build without an API key, or add your <b>{provider}</b> key in Settings.
                </div>
              )}
            </>
          )}
        </div>

        <div className="modalFoot">
          <button className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || md.trim().length < 10} onClick={generate}>
            <Sparkles size={14} /> {busy ? "Building Video, Audio & Captures…" : "Build Full Project & Open Studio"}
          </button>
        </div>
      </div>
    </div>
  );
};
