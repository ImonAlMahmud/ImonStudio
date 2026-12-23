import React, { useEffect, useState } from "react";
import { Film, Download, FolderOpen, XCircle, CheckCircle2, AlertTriangle, Loader2, Cpu, Zap } from "lucide-react";
import { Diagnostics, Project, RenderJob, Scene, api, renderDownloadUrl } from "../lib/api";

interface Props {
  project: Project;
  activeScene: Scene | null;
  onClose: () => void;
}

export const RenderModal: React.FC<Props> = ({ project, activeScene, onClose }) => {
  const [renderType, setRenderType] = useState<"full" | "scene" | "preview">("full");
  const [engine, setEngine] = useState<"remotion" | "hyperframes" | "auto">("remotion");
  const [qualityPreset, setQualityPreset] = useState<"draft" | "balanced" | "studio">("balanced");
  const [resolution, setResolution] = useState(project.resolution || "1080p");
  const [fps, setFps] = useState(Math.min(30, project.fps || 30));
  const [outputDir, setOutputDir] = useState("");
  const [defaultDir, setDefaultDir] = useState("");
  const [pickingDir, setPickingDir] = useState(false);
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedJob, setSelectedJob] = useState<RenderJob | null>(null);

  const loadJobs = async () => {
    try {
      const list = await api.projectRenders(project.id);
      setJobs(list);
      if (selectedJob) {
        const updated = list.find((j) => j.id === selectedJob.id);
        if (updated) setSelectedJob(updated);
      } else if (list.length > 0) {
        setSelectedJob(list[0]);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadJobs();
    api.diagnostics().then((d) => {
      setDiag(d);
      setDefaultDir(d.renders_dir || "");
    }).catch(() => {});
    api.settings().then((s) => {
      setOutputDir(s.values.output_dir || "");
    }).catch(() => {});
    const timer = setInterval(loadJobs, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const handlePresetChange = (preset: "draft" | "balanced" | "studio") => {
    setQualityPreset(preset);
    if (preset === "draft") {
      setResolution("720p");
      setFps(24);
    } else if (preset === "balanced") {
      setResolution("1080p");
      setFps(30);
    } else {
      setResolution("1080p");
      setFps(30);
    }
  };

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      const job = await api.startRender(project.id, {
        render_type: renderType,
        scene_id: renderType === "scene" ? activeScene?.id || null : null,
        resolution,
        fps,
        engine,
        quality_preset: qualityPreset,
        output_dir: outputDir.trim(),
      });
      setSelectedJob(job);
      await loadJobs();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    await api.cancelRender(id);
    await loadJobs();
  };

  const openFolder = async (id: string) => {
    try {
      await api.openRenderFolder(id);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const browseFolder = async () => {
    setPickingDir(true);
    try {
      const r = await api.pickFolder();
      if (r.path) setOutputDir(r.path);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPickingDir(false);
    }
  };

  const hw = diag?.hardware;

  return (
    <div className="ed-modal-shade" onClick={onClose}>
      <div className="ed-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div>
            <h2>Export & Render Video</h2>
            <small style={{ color: "#64748b" }}>Dual Engine: Remotion (React) + HyperFrames (HTML/GSAP) · CPU-Optimized H.264 MP4</small>
          </div>
          <button className="ed-btn xs" onClick={onClose}>Close</button>
        </div>

        {hw && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              background: "#0b1324",
              border: "1px solid #1e3a5f",
              borderRadius: 7,
              padding: "7px 10px",
              marginBottom: 12,
              fontSize: 11,
              color: "#cbd5e1",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#38bdf8", fontWeight: 600 }}>
              <Cpu size={12} /> {hw.cpu_cores} Threads · {hw.ram_gb} GB RAM
            </span>
            {hw.low_spec_mode && (
              <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#34d399" }}>
                <Zap size={12} /> Low-RAM CPU Turbo Active (max {hw.recommended_concurrency} workers)
              </span>
            )}
            <span style={{ marginLeft: "auto", color: hw.hyperframes_ready ? "#34d399" : "#94a3b8" }}>
              HyperFrames CLI: {hw.hyperframes_ready ? "Ready" : "HTML Export + Remotion Fallback"}
            </span>
          </div>
        )}

        {error && <div style={{ background: "#4c0519", color: "#fecdd3", padding: 9, borderRadius: 6, marginBottom: 12, fontSize: 11 }}>{error}</div>}

        <div style={{ background: "#0e1118", border: "1px solid #262e40", borderRadius: 8, padding: 12, marginBottom: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <div className="ed-field">
              <label>Render Engine</label>
              <select className="ed-select" value={engine} onChange={(e) => setEngine(e.target.value as any)}>
                <option value="remotion">Remotion (React Studio — Full Video & Audio)</option>
                <option value="hyperframes">HyperFrames (HTML + GSAP — Lightweight & Editable)</option>
                <option value="auto">Auto (Smart Pick for this PC)</option>
              </select>
            </div>
            <div className="ed-field">
              <label>Speed / Quality Preset</label>
              <select className="ed-select" value={qualityPreset} onChange={(e) => handlePresetChange(e.target.value as any)}>
                <option value="draft">Fast Draft (720p · 24fps · Ultra-Fast Preview)</option>
                <option value="balanced">Balanced HD (1080p · 30fps · Best for i5 / 8GB RAM)</option>
                <option value="studio">Studio Master (1080p · 30fps · Max Sharpness)</option>
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8, alignItems: "end" }}>
            <div className="ed-field">
              <label>Render Scope</label>
              <select className="ed-select" value={renderType} onChange={(e) => setRenderType(e.target.value as any)}>
                <option value="full">Full Project</option>
                <option value="scene" disabled={!activeScene}>Selected Scene ({activeScene?.name || "None"})</option>
                <option value="preview">Fast Preview (Half Res)</option>
              </select>
            </div>
            <div className="ed-field">
              <label>Resolution</label>
              <select className="ed-select" value={resolution} onChange={(e) => setResolution(e.target.value)}>
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
                <option value="1440p">1440p</option>
                <option value="2160p">2160p (4K)</option>
              </select>
            </div>
            <div className="ed-field">
              <label>Frame Rate</label>
              <select className="ed-select" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                {[24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} FPS</option>)}
              </select>
            </div>
            <button className="ed-btn primary" disabled={busy} onClick={start} style={{ height: 29 }}>
              <Film size={13} /> {busy ? "Starting..." : "Render MP4"}
            </button>
          </div>
          <div className="ed-field" style={{ marginTop: 10 }}>
            <label>Export Destination Folder</label>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                className="ed-input"
                style={{ flex: 1, fontFamily: "Consolas, monospace", fontSize: 11 }}
                placeholder={defaultDir || "Default: storage/renders"}
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
              />
              <button type="button" className="ed-btn xs" disabled={pickingDir} onClick={browseFolder}>
                <FolderOpen size={12} /> {pickingDir ? "Opening…" : "Browse…"}
              </button>
              {outputDir && (
                <button type="button" className="ed-btn xs" onClick={() => setOutputDir("")} title="Reset to default storage/renders">
                  Default
                </button>
              )}
            </div>
          </div>
        </div>

        {selectedJob && (
          <div className="ed-sec" style={{ marginBottom: 14 }}>
            <div className="ed-sec-title">
              <span>
                Job: {selectedJob.render_type.toUpperCase()} · {(selectedJob.engine || "remotion").toUpperCase()} · {(selectedJob.quality_preset || "balanced").toUpperCase()} · {selectedJob.width}×{selectedJob.height} @ {selectedJob.fps}fps
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 4, color: selectedJob.status === "completed" ? "#34d399" : selectedJob.status === "failed" ? "#f43f5e" : "#fbbf24" }}>
                {selectedJob.status === "running" && <Loader2 size={11} className="spin" />}
                {selectedJob.status === "completed" && <CheckCircle2 size={11} />}
                {selectedJob.status === "failed" && <AlertTriangle size={11} />}
                {selectedJob.status.toUpperCase()}
              </span>
            </div>
            <div className="ed-progress-bar">
              <div className="ed-progress-fill" style={{ width: `${Math.round(selectedJob.progress * 100)}%` }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#94a3b8" }}>
              <span>{selectedJob.message}</span>
              <span>{Math.round(selectedJob.progress * 100)}%</span>
            </div>

            {selectedJob.status === "completed" && selectedJob.output_path && (
              <>
                <video
                  controls
                  src={renderDownloadUrl(selectedJob.id)}
                  style={{ width: "100%", maxHeight: 240, borderRadius: 6, background: "#000", marginTop: 6 }}
                />
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
                  <a className="ed-btn primary xs" href={renderDownloadUrl(selectedJob.id)} download>
                    <Download size={12} /> Download MP4
                  </a>
                  <button className="ed-btn xs" onClick={() => openFolder(selectedJob.id)}>
                    <FolderOpen size={12} /> Open Output Folder
                  </button>
                  <small style={{ color: "#64748b", marginLeft: "auto" }}>
                    {selectedJob.file_size_bytes ? `${(selectedJob.file_size_bytes / 1024 / 1024).toFixed(2)} MB` : ""} · {selectedJob.duration_seconds?.toFixed(1)}s
                  </small>
                </div>
              </>
            )}

            {(selectedJob.status === "running" || selectedJob.status === "queued") && (
              <button className="ed-btn danger xs" onClick={() => cancel(selectedJob.id)} style={{ alignSelf: "flex-start" }}>
                <XCircle size={12} /> Cancel Render
              </button>
            )}

            {selectedJob.error_text && (
              <div style={{ color: "#fda4af", fontSize: 11 }}>{selectedJob.error_text}</div>
            )}
            {selectedJob.log_text && (
              <div className="ed-log-box">{selectedJob.log_text}</div>
            )}
          </div>
        )}

        <div className="ed-sec">
          <div className="ed-sec-title">Render History ({Math.min(jobs.length, 5)})</div>
          {jobs.length === 0 ? (
            <div style={{ color: "#64748b", fontSize: 11 }}>No renders yet for this project.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {jobs.slice(0, 5).map((j) => (
                <div
                  key={j.id}
                  className={`ed-list-item ${selectedJob?.id === j.id ? "selected" : ""}`}
                  onClick={() => setSelectedJob(j)}
                >
                  <div className="ed-list-meta">
                    <b>{j.render_type.toUpperCase()} · {(j.engine || "remotion").toUpperCase()} · {j.width}×{j.height} · {j.fps}fps</b>
                    <small>{new Date(j.created_at).toLocaleString()} · {j.message}</small>
                  </div>
                  <span style={{ fontSize: 9, fontWeight: 700, color: j.status === "completed" ? "#34d399" : j.status === "failed" ? "#f43f5e" : "#fbbf24" }}>
                    {j.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
