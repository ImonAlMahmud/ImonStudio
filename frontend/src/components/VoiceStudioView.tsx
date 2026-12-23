import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload, Trash2, CheckCircle2, Volume2, Sparkles } from "lucide-react";
import { ClonedVoice, api, clonedVoiceSampleUrl } from "../lib/api";

export const VoiceStudioView: React.FC = () => {
  const [voices, setVoices] = useState<ClonedVoice[]>([]);
  const [scripts, setScripts] = useState<Record<string, { language: string; title: string; sections: { emotion: string; text: string }[] }>>({});
  const [mode, setMode] = useState<"record" | "upload">("record");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<"en" | "bn">("bn");
  const [description, setDescription] = useState("");
  const [exaggeration, setExaggeration] = useState(0.5);
  const [cfgWeight, setCfgWeight] = useState(0.5);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Microphone Recording
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recBlob, setRecBlob] = useState<Blob | null>(null);
  const [recUrl, setRecUrl] = useState<string>("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [v, s] = await Promise.all([api.clonedVoices(), api.cloneScripts()]);
      setVoices(v);
      setScripts(s);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    load();
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recUrl) URL.revokeObjectURL(recUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRecording = async () => {
    setError("");
    setMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || "audio/webm" });
        setRecBlob(blob);
        setRecUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecSeconds((s) => {
          if (s >= 179) {
            stopRecording();
            return 180;
          }
          return s + 1;
        });
      }, 1000);
    } catch (e: any) {
      setError(`Microphone access denied or unavailable: ${e.message}`);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const saveVoice = async () => {
    if (!name.trim()) {
      setError("Please enter a name for this voice.");
      return;
    }
    const fileToSend: File | null =
      mode === "record"
        ? recBlob
          ? new File([recBlob], `${name.trim().replace(/\s+/g, "_")}.webm`, { type: recBlob.type || "audio/webm" })
          : null
        : uploadFile;

    if (!fileToSend) {
      setError(mode === "record" ? "Record your voice first." : "Select an audio sample file first.");
      return;
    }

    setBusy(true);
    setError("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("language", language);
      fd.append("source_type", mode);
      fd.append("description", description.trim());
      fd.append("default_exaggeration", String(exaggeration));
      fd.append("default_cfg_weight", String(cfgWeight));
      fd.append("file", fileToSend);

      await api.createClonedVoice(fd);
      setMsg(`Voice "${name.trim()}" saved! Select it in any project's Audio → Chatterbox TTS tab.`);
      setName("");
      setDescription("");
      setUploadFile(null);
      setRecBlob(null);
      setRecUrl("");
      setRecSeconds(0);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const activeScript = scripts[language];
  const mm = String(Math.floor(recSeconds / 60)).padStart(2, "0");
  const ss = String(recSeconds % 60).padStart(2, "0");

  return (
    <div>
      <div className="pageHead">
        <div>
          <div className="eyebrow">CHATTERBOX TTS · VOICE LIBRARY</div>
          <h1>Voice Cloning Studio</h1>
          <p>Clone and save reusable voices from sample audio or direct microphone recording with multi-emotion calibration scripts.</p>
        </div>
      </div>

      {error && <div className="error">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
      {msg && <div className="error" style={{ background: "#ecfdf5", color: "#065f46", borderColor: "#a7f3d0" }}>{msg}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 0.85fr", gap: 18, alignItems: "start" }}>
        {/* Left: Create New Cloned Voice */}
        <div className="stat" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button className={mode === "record" ? "primary" : "secondary"} onClick={() => setMode("record")}>
              <Mic size={14} /> Direct Record to Voice
            </button>
            <button className={mode === "upload" ? "primary" : "secondary"} onClick={() => setMode("upload")}>
              <Upload size={14} /> Sample Audio to Voice
            </button>
          </div>

          <div className="formGrid">
            <label>Voice Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Founder Bangla Voice" />
            </label>
            <label>Language
              <select value={language} onChange={(e) => setLanguage(e.target.value as "en" | "bn")}>
                <option value="bn">বাংলা (Bangla)</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>Default Exaggeration ({exaggeration.toFixed(2)})
              <input type="range" min={0} max={1} step={0.05} value={exaggeration} onChange={(e) => setExaggeration(Number(e.target.value))} />
            </label>
            <label>Default CFG Weight ({cfgWeight.toFixed(2)})
              <input type="range" min={0} max={1} step={0.05} value={cfgWeight} onChange={(e) => setCfgWeight(Number(e.target.value))} />
            </label>
            <label className="full">Notes (optional)
              <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Warm promo narrator, studio mic" />
            </label>
          </div>

          {mode === "record" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 12, background: "#f1f5f9", borderRadius: 10 }}>
                {!recording ? (
                  <button className="primary" onClick={startRecording}>
                    <Mic size={15} /> Start Recording
                  </button>
                ) : (
                  <button className="primary" style={{ background: "#dc2626" }} onClick={stopRecording}>
                    <Square size={14} /> Stop ({mm}:{ss} / 03:00)
                  </button>
                )}
                <span style={{ fontSize: 12, color: "#475569" }}>
                  {recording
                    ? "Recording live… Read the multi-emotion script below clearly."
                    : recBlob
                    ? `Recorded ${mm}:${ss} — preview below and save.`
                    : "Max 3 minutes. Read with natural emotion changes."}
                </span>
              </div>

              {recUrl && <audio controls src={recUrl} style={{ width: "100%" }} />}

              {activeScript && (
                <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, background: "#f8fafc", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: "#0f172a" }}>{activeScript.title}</div>
                  {activeScript.sections.map((sec, idx) => (
                    <div key={idx} style={{ padding: 9, background: "#fff", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: "#be123c", textTransform: "uppercase", marginBottom: 3 }}>
                        {idx + 1}. {sec.emotion}
                      </div>
                      <div style={{ fontSize: 13, color: "#1e293b", lineHeight: 1.55 }}>{sec.text}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div style={{ border: "2px dashed #cbd5e1", borderRadius: 10, padding: 24, textAlign: "center", background: "#f8fafc" }}>
              <Upload size={26} color="#64748b" />
              <p style={{ fontSize: 12, color: "#475569", margin: "8px 0 12px" }}>
                Upload a clean 10s–3min audio sample (`.wav`, `.mp3`, `.m4a`, `.ogg`, `.flac`). Automatically converted to 24kHz mono WAV for Chatterbox.
              </p>
              <label className="secondary" style={{ cursor: "pointer" }}>
                Choose Audio File
                <input
                  type="file"
                  accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac"
                  style={{ display: "none" }}
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                />
              </label>
              {uploadFile && <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: "#0f172a" }}>{uploadFile.name}</div>}
            </div>
          )}

          <button className="primary" disabled={busy || !name.trim() || (mode === "record" ? !recBlob : !uploadFile)} onClick={saveVoice}>
            <Sparkles size={15} /> {busy ? "Saving & Optimizing WAV…" : "Save Cloned Voice"}
          </button>
        </div>

        {/* Right: Saved Voices Library */}
        <div className="stat" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
            <Volume2 size={16} /> Saved Cloned Voices ({voices.length})
          </h3>
          {voices.length === 0 ? (
            <div style={{ fontSize: 12, color: "#64748b", padding: "18px 0" }}>
              No cloned voices saved yet. Record or upload your first voice sample on the left.
            </div>
          ) : (
            voices.map((v) => (
              <div key={v.id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, background: "#f8fafc", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <b style={{ fontSize: 13, color: "#0f172a" }}>{v.name}</b>
                    <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                      {v.language.toUpperCase()} · {v.source_type === "record" ? "DIRECT RECORD (EMOTION CALIBRATED)" : "UPLOADED SAMPLE"}
                      {v.duration_seconds ? ` · ${v.duration_seconds.toFixed(1)}s` : ""}
                    </div>
                  </div>
                  <button
                    className="iconBtn danger"
                    onClick={async () => {
                      if (!confirm(`Delete cloned voice "${v.name}"?`)) return;
                      await api.deleteClonedVoice(v.id);
                      load();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <audio controls src={clonedVoiceSampleUrl(v.id)} style={{ width: "100%", height: 32 }} />
                <div style={{ fontSize: 10, color: "#059669", display: "flex", alignItems: "center", gap: 4 }}>
                  <CheckCircle2 size={12} /> Ready in Editor → Audio → Chatterbox TTS
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
