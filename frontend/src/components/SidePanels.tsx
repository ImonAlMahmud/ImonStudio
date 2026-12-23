import React, { useEffect, useState } from "react";
import {
  Upload, Trash2, Plus, Search, Mic, Volume2, VolumeX, Download,
  FileAudio, FileVideo, Image as ImageIcon, Type as FontIcon, Sparkles, Globe,
} from "lucide-react";
import {
  Asset, AudioTrack, ClonedVoice, SubtitleTrack, api, assetFileUrl, assetThumbUrl,
} from "../lib/api";

// ── Assets Panel ────────────────────────────────────────────────────────────
export const AssetsPanel: React.FC<{
  projectId: string;
  assets: Asset[];
  onRefresh: () => void;
  onAddAssetLayer: (asset: Asset) => void;
  onAddAudioAsset: (asset: Asset) => void;
  onToast: (msg: string) => void;
}> = ({ projectId, assets, onRefresh, onAddAssetLayer, onAddAudioAsset, onToast }) => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [uploading, setUploading] = useState(false);
  const [capUrl, setCapUrl] = useState("");
  const [capMode, setCapMode] = useState<"desktop" | "mobile" | "scroll_record">("desktop");
  const [capturing, setCapturing] = useState(false);

  const handleWebCapture = async () => {
    if (!capUrl.trim()) return;
    setCapturing(true);
    try {
      const a = await api.captureWeb(projectId, { url: capUrl.trim(), mode: capMode, duration: 6 });
      setCapUrl("");
      onRefresh();
      onAddAssetLayer(a);
      onToast(`Captured ${capMode} from website!`);
    } catch (err: any) {
      onToast(`Capture failed: ${err.message}`);
    } finally {
      setCapturing(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      for (const f of files) {
        await api.uploadAsset(projectId, f);
      }
      onRefresh();
      onToast(`Uploaded ${files.length} asset(s)`);
    } catch (err: any) {
      onToast(`Upload error: ${err.message}`);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const filtered = assets
    .filter((a) => filter === "all" || a.media_type === filter)
    .filter((a) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (a.display_name || a.original_filename).toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sort === "name") return (a.display_name || a.original_filename).localeCompare(b.display_name || b.original_filename);
      if (sort === "size") return b.size_bytes - a.size_bytes;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  return (
    <div className="ed-panel-scroll">
      <label className="ed-btn primary" style={{ justifyContent: "center", cursor: "pointer" }}>
        <Upload size={12} /> {uploading ? "Uploading..." : "Upload Assets"}
        <input
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.svg,.mp4,.mov,.webm,.mp3,.wav,.aac,.m4a,.ogg,.srt,.vtt,.ttf,.otf,.woff,.woff2"
          style={{ display: "none" }}
          onChange={handleUpload}
        />
      </label>

      <div className="ed-sub-style-box" style={{ marginTop: 4 }}>
        <div className="ed-sec-title" style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Globe size={11} color="#38bdf8" /> Capture Live Website
        </div>
        <input
          className="ed-input"
          placeholder="https://your-app.com or localhost:3000"
          value={capUrl}
          onChange={(e) => setCapUrl(e.target.value)}
        />
        <div style={{ display: "flex", gap: 5 }}>
          <select
            className="ed-select"
            style={{ flex: 1 }}
            value={capMode}
            onChange={(e) => setCapMode(e.target.value as any)}
          >
            <option value="desktop">Desktop Screenshot</option>
            <option value="mobile">Mobile Screenshot</option>
            <option value="scroll_record">Scroll Record (MP4)</option>
          </select>
          <button
            type="button"
            className="ed-btn xs ai-primary"
            disabled={capturing || !capUrl.trim()}
            onClick={handleWebCapture}
          >
            {capturing ? "Capturing…" : "Capture"}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={11} style={{ position: "absolute", left: 7, top: 7, color: "#64748b" }} />
          <input
            className="ed-input"
            style={{ paddingLeft: 23 }}
            placeholder="Search..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="ed-field-row">
        <select className="ed-select" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All types</option>
          <option value="image">Images</option>
          <option value="video">Videos</option>
          <option value="audio">Audio</option>
          <option value="font">Fonts</option>
          <option value="subtitle">Subtitles</option>
        </select>
        <select className="ed-select" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Newest</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div style={{ color: "#64748b", fontSize: 11, textAlign: "center", padding: 18 }}>
          No matching assets. Upload images, videos, audio, fonts, or SRT/VTT files.
        </div>
      ) : (
        <div className="ed-asset-grid">
          {filtered.map((a) => (
            <div key={a.id} className="ed-asset-tile">
              <div className="ed-asset-thumb">
                {a.media_type === "image" || (a.media_type === "video" && a.thumbnail_path) ? (
                  <img src={assetThumbUrl(a.id)} alt={a.original_filename} />
                ) : a.media_type === "video" ? (
                  <FileVideo size={22} />
                ) : a.media_type === "audio" ? (
                  <FileAudio size={22} color="#34d399" />
                ) : a.media_type === "font" ? (
                  <FontIcon size={22} color="#a78bfa" />
                ) : (
                  <ImageIcon size={22} />
                )}
              </div>
              <div className="ed-asset-info">
                <b title={a.display_name || a.original_filename}>{a.display_name || a.original_filename}</b>
                <small>
                  {a.media_type} · {(a.size_bytes / 1024 / 1024).toFixed(2)} MB
                  {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
                  {a.duration_seconds ? ` · ${a.duration_seconds.toFixed(1)}s` : ""}
                </small>
                <div style={{ display: "flex", gap: 3, marginTop: 3 }}>
                  {(a.media_type === "image" || a.media_type === "video") && (
                    <button className="ed-btn xs active" style={{ flex: 1, justifyContent: "center" }} onClick={() => onAddAssetLayer(a)}>
                      <Plus size={10} /> Add
                    </button>
                  )}
                  {a.media_type === "audio" && (
                    <button className="ed-btn xs active" style={{ flex: 1, justifyContent: "center" }} onClick={() => onAddAudioAsset(a)}>
                      <Plus size={10} /> Track
                    </button>
                  )}
                  <label className="ed-btn xs" title="Replace this asset file" style={{ cursor: "pointer" }}>
                    Replace
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg,.mp4,.mov,.webm,.mp3,.wav,.aac,.m4a,.ogg,.srt,.vtt,.ttf,.otf,.woff,.woff2"
                      style={{ display: "none" }}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          await api.replaceAsset(a.id, f);
                          onToast(`Replaced "${a.display_name || a.original_filename}"`);
                          onRefresh();
                        } catch (err: any) {
                          onToast(`Replace error: ${err.message}`);
                        } finally {
                          e.target.value = "";
                        }
                      }}
                    />
                  </label>
                  <button
                    className="ed-btn xs icon danger"
                    onClick={async () => {
                      if (!confirm(`Delete "${a.original_filename}"?`)) return;
                      await api.deleteAsset(a.id);
                      onRefresh();
                    }}
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
                {a.media_type === "audio" && (
                  <audio controls src={assetFileUrl(a.id)} style={{ width: "100%", height: 24, marginTop: 4 }} />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Audio Mixer & ElevenLabs Panel ──────────────────────────────────────────
export const AudioPanel: React.FC<{
  projectId: string;
  activeSceneId: string | null;
  sceneTime: number;
  audioTracks: AudioTrack[];
  assets: Asset[];
  onRefresh: () => void;
  onToast: (msg: string) => void;
}> = ({ projectId, activeSceneId, sceneTime, audioTracks, assets, onRefresh, onToast }) => {
  const [provider, setProvider] = useState<"local" | "elevenlabs">("local");
  const [localEngines, setLocalEngines] = useState<{ id: string; name: string; installed: boolean; install_hint: string; description: string; voices: { id: string; name: string; lang: string }[] }[]>([]);
  const [localEngine, setLocalEngine] = useState("edge_tts");
  const [localVoice, setLocalVoice] = useState("en-IN-PrabhatNeural");
  const [exaggeration, setExaggeration] = useState(0.5);
  const [bgmBusy, setBgmBusy] = useState(false);

  const runAutoBgm = async () => {
    setBgmBusy(true);
    try {
      const r = await api.autoCreateBgm(projectId);
      onRefresh();
      onToast(`Auto BGM (${r.preset}, ${r.bpm} BPM): ${r.reason}`);
    } catch (e: any) {
      onToast(`Auto BGM failed: ${e.message}`);
    } finally {
      setBgmBusy(false);
    }
  };
  const [cfgWeight, setCfgWeight] = useState(0.5);
  const [promptAssetId, setPromptAssetId] = useState<string>("");
  const [clonedVoices, setClonedVoices] = useState<ClonedVoice[]>([]);
  const [clonedVoiceId, setClonedVoiceId] = useState<string>("");

  const [configured, setConfigured] = useState(false);
  const [emotions, setEmotions] = useState<string[]>(["neutral", "professional", "excited", "friendly", "confident", "dramatic", "calm", "persuasive", "storytelling"]);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [voices, setVoices] = useState<{ voice_id: string; name: string }[]>([]);
  const [voiceId, setVoiceId] = useState("");
  const [modelId, setModelId] = useState("eleven_multilingual_v2");
  const [emotion, setEmotion] = useState("professional");
  const [text, setText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [lastGenerated, setLastGenerated] = useState<{ id: string; name: string; duration: number } | null>(null);

  useEffect(() => {
    api.clonedVoices().then(setClonedVoices).catch(() => {});

    api.localTtsStatus().then((res) => {
      setLocalEngines(res.engines);
      const firstInstalled = res.engines.find((e) => e.installed) || res.engines[0];
      if (firstInstalled) {
        setLocalEngine(firstInstalled.id);
        setLocalVoice(firstInstalled.voices[0]?.id || "default");
      }
    }).catch(() => {});

    api.elevenlabsMeta().then((m) => {
      setConfigured(m.configured);
      setEmotions(m.emotions);
      setModels(m.models);
      if (m.configured) {
        api.elevenlabsVoices().then((v) => {
          setVoices(v);
          if (v.length && !voiceId) setVoiceId(v[0].voice_id);
        }).catch((e) => setVoiceError(e.message));
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generate = async () => {
    if (!text.trim() || !voiceId) return;
    setGenerating(true);
    setVoiceError("");
    try {
      const res = await api.elevenlabsGenerate(projectId, {
        text,
        voice_id: voiceId,
        model_id: modelId,
        emotion,
        scene_id: activeSceneId,
        add_to_timeline: true,
        start_time: sceneTime,
      });
      onToast(`Generated voiceover (${res.duration_seconds.toFixed(1)}s)`);
      setLastGenerated({ id: res.asset.id, name: res.asset.display_name || res.asset.original_filename, duration: res.duration_seconds });
      setText("");
      onRefresh();
    } catch (e: any) {
      setVoiceError(e.message);
    } finally {
      setGenerating(false);
    }
  };

  const generateLocal = async () => {
    if (!text.trim()) return;
    setGenerating(true);
    setVoiceError("");
    try {
      const res = await api.localTtsGenerate(projectId, {
        engine: localEngine,
        text,
        voice: localVoice,
        exaggeration,
        cfg_weight: cfgWeight,
        prompt_asset_id: clonedVoiceId ? null : (promptAssetId || null),
        cloned_voice_id: clonedVoiceId || null,
        scene_id: activeSceneId,
        add_to_timeline: true,
        start_time: sceneTime,
      });
      onToast(`Generated ${localEngine} voiceover (${res.duration_seconds.toFixed(1)}s)`);
      setLastGenerated({ id: res.asset.id, name: res.asset.display_name || res.asset.original_filename, duration: res.duration_seconds });
      setText("");
      onRefresh();
    } catch (e: any) {
      setVoiceError(e.message);
    } finally {
      setGenerating(false);
    }
  };

  const activeLocal = localEngines.find((e) => e.id === localEngine);
  const audioAssets = assets.filter((a) => a.media_type === "audio");

  return (
    <div className="ed-panel-scroll">
      <div className="ed-sub-style-box" style={{ marginBottom: 4 }}>
        <div className="ed-sec-title" style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Sparkles size={11} color="#38bdf8" /> AI-Directed Local BGM
        </div>
        <div style={{ fontSize: 10, color: "#94a3b8", lineHeight: 1.4 }}>
          Reads your script & scene look, picks mood/BPM, and synthesizes exact-length Auto-Ducking BGM locally.
        </div>
        <button
          type="button"
          className="ed-btn xs ai-primary"
          style={{ justifyContent: "center" }}
          disabled={bgmBusy}
          onClick={runAutoBgm}
        >
          <Sparkles size={11} /> {bgmBusy ? "Synthesizing BGM…" : "Auto-Create BGM from Script"}
        </button>
      </div>

      {/* Provider Switcher */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
        <button className={`ed-btn xs ${provider === "local" ? "active" : ""}`} style={{ justifyContent: "center" }} onClick={() => setProvider("local")}>
          Local Python TTS
        </button>
        <button className={`ed-btn xs ${provider === "elevenlabs" ? "active" : ""}`} style={{ justifyContent: "center" }} onClick={() => setProvider("elevenlabs")}>
          ElevenLabs API
        </button>
      </div>

      {provider === "local" ? (
        <div className="ed-sec">
          <div className="ed-sec-title">
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Mic size={11} color="#34d399" /> Local Voiceover</span>
            <span style={{ color: activeLocal?.installed ? "#34d399" : "#f59e0b" }}>
              {activeLocal?.installed ? "READY" : "INSTALL"}
            </span>
          </div>
          {voiceError && <div style={{ color: "#fda4af", fontSize: 10 }}>{voiceError}</div>}
          <div className="ed-field">
            <label>TTS Library</label>
            <select
              className="ed-select"
              value={localEngine}
              onChange={(e) => {
                const next = e.target.value;
                setLocalEngine(next);
                const eng = localEngines.find((x) => x.id === next);
                if (eng?.voices[0]) setLocalVoice(eng.voices[0].id);
              }}
            >
              {localEngines.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.name} {eng.installed ? "✓" : "(not installed)"}
                </option>
              ))}
            </select>
          </div>
          {activeLocal && !activeLocal.installed && (
            <div style={{ fontSize: 9, color: "#fbbf24", background: "#0e1118", padding: 6, borderRadius: 5, border: "1px solid #422006" }}>
              Install in backend venv:<br />
              <code>backend\.venv\Scripts\{activeLocal.install_hint}</code>
            </div>
          )}
          {activeLocal && activeLocal.voices.length > 0 && localEngine !== "chatterbox" && (
            <div className="ed-field">
              <label>Voice</label>
              <select className="ed-select" value={localVoice} onChange={(e) => setLocalVoice(e.target.value)}>
                {activeLocal.voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          )}
          {localEngine === "chatterbox" && (
            <>
              <div className="ed-field-row">
                <div className="ed-field">
                  <label>Exaggeration ({exaggeration.toFixed(2)})</label>
                  <input className="ed-input" type="range" min={0} max={1} step={0.05} value={exaggeration} onChange={(e) => setExaggeration(Number(e.target.value))} />
                </div>
                <div className="ed-field">
                  <label>CFG Weight ({cfgWeight.toFixed(2)})</label>
                  <input className="ed-input" type="range" min={0} max={1} step={0.05} value={cfgWeight} onChange={(e) => setCfgWeight(Number(e.target.value))} />
                </div>
              </div>
              {clonedVoices.length > 0 && (
                <div className="ed-field">
                  <label>Saved Cloned Voice</label>
                  <select className="ed-select" value={clonedVoiceId} onChange={(e) => setClonedVoiceId(e.target.value)}>
                    <option value="">None (use default or project audio)</option>
                    {clonedVoices.map((cv) => (
                      <option key={cv.id} value={cv.id}>
                        {cv.name} ({cv.language.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {audioAssets.length > 0 && !clonedVoiceId && (
                <div className="ed-field">
                  <label>Clone Reference Audio (optional)</label>
                  <select className="ed-select" value={promptAssetId} onChange={(e) => setPromptAssetId(e.target.value)}>
                    <option value="">Default Voice</option>
                    {audioAssets.map((a) => <option key={a.id} value={a.id}>{a.display_name || a.original_filename}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="ed-field">
            <label>Script</label>
            <textarea className="ed-textarea" rows={3} placeholder="Enter narration text (English or Bangla)..." value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <button
            className="ed-btn primary xs"
            disabled={generating || !text.trim() || !activeLocal?.installed}
            onClick={generateLocal}
          >
            <Sparkles size={11} /> {generating ? "Generating..." : "Generate & Add to Timeline"}
          </button>
        </div>
      ) : (
      /* ElevenLabs AI Voiceover */
      <div className="ed-sec">
        <div className="ed-sec-title">
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Mic size={11} color="#38bdf8" /> ElevenLabs AI Voice</span>
          <span style={{ color: configured ? "#34d399" : "#f59e0b" }}>{configured ? "READY" : "NO KEY"}</span>
        </div>
        {!configured ? (
          <div style={{ fontSize: 10, color: "#94a3b8", lineHeight: 1.5 }}>
            Voiceover generation is optional. Configure your ElevenLabs API key in <b>Dashboard → Settings</b> to generate AI narration.
          </div>
        ) : (
          <>
            {voiceError && <div style={{ color: "#fda4af", fontSize: 10 }}>{voiceError}</div>}
            <div className="ed-field">
              <label>Voice</label>
              <select className="ed-select" value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
                {voices.map((v) => <option key={v.voice_id} value={v.voice_id}>{v.name}</option>)}
              </select>
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Emotion</label>
                <select className="ed-select" value={emotion} onChange={(e) => setEmotion(e.target.value)}>
                  {emotions.map((em) => <option key={em} value={em}>{em}</option>)}
                </select>
              </div>
              <div className="ed-field">
                <label>Model</label>
                <select className="ed-select" value={modelId} onChange={(e) => setModelId(e.target.value)}>
                  {models.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
                </select>
              </div>
            </div>
            <div className="ed-field">
              <label>Script</label>
              <textarea className="ed-textarea" rows={3} placeholder="Enter narration text..." value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <button className="ed-btn primary xs" disabled={generating || !text.trim() || !voiceId} onClick={generate}>
              <Sparkles size={11} /> {generating ? "Generating..." : "Generate & Add to Timeline"}
            </button>
          </>
        )}
      </div>
      )}

      {/* Last Generated Audio Preview */}
      {lastGenerated && (
        <div className="ed-sec" style={{ borderColor: "#059669" }}>
          <div className="ed-sec-title" style={{ color: "#34d399" }}>
            <span>Latest Generated Audio ({lastGenerated.duration.toFixed(1)}s)</span>
          </div>
          <div style={{ fontSize: 10, color: "#cbd5e1", marginBottom: 4 }}>{lastGenerated.name}</div>
          <audio controls autoPlay src={assetFileUrl(lastGenerated.id)} style={{ width: "100%", height: 28 }} />
        </div>
      )}

      {/* Add existing audio asset */}
      {audioAssets.length > 0 && (
        <div className="ed-sec">
          <div className="ed-sec-title">Quick Add Audio Asset</div>
          {audioAssets.slice(0, 5).map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10 }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 170 }}>{a.display_name || a.original_filename}</span>
              <button
                className="ed-btn xs"
                onClick={async () => {
                  await api.createAudio(projectId, {
                    asset_id: a.id,
                    name: a.display_name || a.original_filename,
                    track_type: "music",
                    start_time: 0,
                    duration: a.duration_seconds || 10,
                    volume: 0.35,
                    ducking_enabled: true,
                    ducking_level: 0.25,
                  });
                  onRefresh();
                }}
              >
                + Music
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Active Mixer Tracks */}
      <div className="ed-sec">
        <div className="ed-sec-title">Audio Mixer ({audioTracks.length})</div>
        {audioTracks.length === 0 ? (
          <div style={{ color: "#64748b", fontSize: 10 }}>No audio tracks yet. Upload MP3/WAV or generate a voiceover.</div>
        ) : (
          audioTracks.map((t) => (
            <div key={t.id} style={{ background: "#0e1118", border: "1px solid #262e40", borderRadius: 6, padding: 7, display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 5 }}>
                <b style={{ fontSize: 10, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</b>
                <div style={{ display: "flex", gap: 3 }}>
                  <button className="ed-btn xs icon" onClick={async () => { await api.updateAudio(t.id, { muted: !t.muted }); onRefresh(); }}>
                    {t.muted ? <VolumeX size={10} color="#f43f5e" /> : <Volume2 size={10} color="#34d399" />}
                  </button>
                  <button className={`ed-btn xs ${t.solo ? "active" : ""}`} onClick={async () => { await api.updateAudio(t.id, { solo: !t.solo }); onRefresh(); }}>
                    S
                  </button>
                  <button className="ed-btn xs icon danger" onClick={async () => { await api.deleteAudio(t.id); onRefresh(); }}>
                    <Trash2 size={10} />
                  </button>
                </div>
              </div>
              {t.asset_id && <audio controls src={assetFileUrl(t.asset_id)} style={{ width: "100%", height: 26 }} />}
              <div className="ed-field-row">
                <div className="ed-field">
                  <label>Vol {Math.round(t.volume * 100)}%</label>
                  <input
                    className="ed-input"
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={t.volume}
                    onChange={async (e) => {
                      await api.updateAudio(t.id, { volume: Number(e.target.value) });
                      onRefresh();
                    }}
                  />
                </div>
                <div className="ed-field">
                  <label>Start (s)</label>
                  <input
                    className="ed-input"
                    type="number"
                    min={0}
                    step={0.2}
                    value={t.start_time}
                    onChange={async (e) => {
                      await api.updateAudio(t.id, { start_time: Math.max(0, Number(e.target.value)) });
                      onRefresh();
                    }}
                  />
                </div>
              </div>
              {t.track_type !== "voiceover" && (
                <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 9, color: "#94a3b8" }}>
                  <input
                    type="checkbox"
                    checked={t.ducking_enabled}
                    onChange={async (e) => {
                      await api.updateAudio(t.id, { ducking_enabled: e.target.checked });
                      onRefresh();
                    }}
                  />
                  Auto-duck under voiceover ({Math.round(t.ducking_level * 100)}%)
                </label>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// ── Subtitles Panel ─────────────────────────────────────────────────────────
const SUB_FONTS = [
  { label: "Plus Jakarta Sans", value: "'Plus Jakarta Sans', 'Inter', sans-serif" },
  { label: "Inter", value: "'Inter', 'Segoe UI', sans-serif" },
  { label: "DM Sans", value: "'DM Sans', sans-serif" },
  { label: "Manrope", value: "'Manrope', sans-serif" },
  { label: "Hind Siliguri (বাংলা)", value: "'Hind Siliguri', 'Noto Sans Bengali', sans-serif" },
  { label: "Noto Sans Bengali (বাংলা)", value: "'Noto Sans Bengali', sans-serif" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', monospace" },
];

const SUB_PRESETS: Record<string, { label: string; style: Record<string, any> }> = {
  dark_pill: {
    label: "Dark Pill",
    style: { color: "#f8fafc", backgroundColor: "rgba(9, 13, 22, 0.84)", borderRadius: 14, fontWeight: 600, outlineWidth: 0, textShadow: "0 2px 6px rgba(0,0,0,0.45)" },
  },
  light_glass: {
    label: "Light Glass",
    style: { color: "#0b1020", backgroundColor: "rgba(255, 255, 255, 0.90)", borderRadius: 14, fontWeight: 700, outlineWidth: 0, textShadow: "none" },
  },
  clean_shadow: {
    label: "Clean Shadow",
    style: { color: "#ffffff", backgroundColor: "transparent", borderRadius: 0, fontWeight: 700, outlineWidth: 0, textShadow: "0 4px 18px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.9)" },
  },
  bold_outline: {
    label: "Bold Outline",
    style: { color: "#fde047", backgroundColor: "transparent", borderRadius: 0, fontWeight: 800, outlineWidth: 2, outlineColor: "#090d16", textShadow: "0 4px 12px rgba(0,0,0,0.9)" },
  },
  accent_tag: {
    label: "Accent Tag",
    style: { color: "#ffffff", backgroundColor: "#4f46e5", borderRadius: 12, fontWeight: 700, outlineWidth: 0, textShadow: "0 2px 6px rgba(0,0,0,0.3)" },
  },
};

function parseBgColor(bg: string): { hex: string; opacity: number } {
  if (!bg || bg === "transparent") return { hex: "#090d16", opacity: 0 };
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(bg);
  if (rgba) {
    const h = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
    return {
      hex: `#${h(rgba[1])}${h(rgba[2])}${h(rgba[3])}`,
      opacity: rgba[4] !== undefined ? Math.round(parseFloat(rgba[4]) * 100) : 100,
    };
  }
  if (/^#[0-9a-f]{6}$/i.test(bg)) return { hex: bg, opacity: 100 };
  return { hex: "#090d16", opacity: 86 };
}

function toRgba(hex: string, opacityPct: number): string {
  if (opacityPct <= 0) return "transparent";
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(9, 13, 22, ${(opacityPct / 100).toFixed(2)})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${(opacityPct / 100).toFixed(2)})`;
}

export const SubtitlesPanel: React.FC<{
  projectId: string;
  subtitles: SubtitleTrack[];
  projectTime: number;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}> = ({ projectId, subtitles, projectTime, onRefresh, onToast }) => {
  const [text, setText] = useState("");
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(3);
  const [savingStyle, setSavingStyle] = useState(false);

  const initialStyle = (() => {
    try {
      const first = subtitles[0]?.style_json ? JSON.parse(subtitles[0].style_json) : {};
      return {
        fontFamily: first.fontFamily || SUB_FONTS[0].value,
        fontSize: Number(first.fontSize) || 36,
        fontWeight: Number(first.fontWeight) || 600,
        color: first.color || "#f8fafc",
        backgroundColor: first.backgroundColor || "rgba(9, 13, 22, 0.84)",
        borderRadius: Number(first.borderRadius ?? 14),
        bottom: Number(first.bottom ?? 58),
        outlineWidth: Number(first.outlineWidth ?? 0),
        outlineColor: first.outlineColor || "#090d16",
        textShadow: first.textShadow ?? "0 2px 6px rgba(0,0,0,0.45)",
      };
    } catch {
      return {
        fontFamily: SUB_FONTS[0].value,
        fontSize: 36,
        fontWeight: 600,
        color: "#f8fafc",
        backgroundColor: "rgba(9, 13, 22, 0.84)",
        borderRadius: 14,
        bottom: 58,
        outlineWidth: 0,
        outlineColor: "#090d16",
        textShadow: "0 2px 6px rgba(0,0,0,0.45)",
      };
    }
  })();

  const [subStyle, setSubStyle] = useState<Record<string, any>>(initialStyle);

  const applyStyleToAll = async (nextStyle = subStyle) => {
    if (subtitles.length === 0) {
      onToast("Style saved for new subtitles");
      return;
    }
    setSavingStyle(true);
    try {
      const sj = JSON.stringify(nextStyle);
      await Promise.all(subtitles.map((s) => api.updateSubtitle(s.id, { style_json: sj })));
      onRefresh();
      onToast(`Updated style on ${subtitles.length} subtitle(s)`);
    } catch (err: any) {
      onToast(`Style update failed: ${err.message}`);
    } finally {
      setSavingStyle(false);
    }
  };

  const add = async () => {
    if (!text.trim()) return;
    await api.createSubtitle(projectId, {
      text,
      start_time: start,
      end_time: Math.max(start + 0.5, end),
      style_json: JSON.stringify(subStyle),
    });
    setText("");
    setStart(end);
    setEnd(end + 3);
    onRefresh();
  };

  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const list = await api.importSubtitles(projectId, f);
      onToast(`Imported ${list.length} subtitle(s)`);
      onRefresh();
    } catch (err: any) {
      onToast(`Import failed: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="ed-panel-scroll">
      <div style={{ display: "flex", gap: 5 }}>
        <label className="ed-btn xs" style={{ flex: 1, justifyContent: "center", cursor: "pointer" }}>
          <Upload size={11} /> Import SRT/VTT
          <input type="file" accept=".srt,.vtt" style={{ display: "none" }} onChange={importFile} />
        </label>
        <a className="ed-btn xs" href={api.exportSubtitlesUrl(projectId)} download style={{ flex: 1, justifyContent: "center" }}>
          <Download size={11} /> Export SRT
        </a>
      </div>

      <div className="ed-sub-style-box">
        <div className="ed-sec-title">Subtitle Style</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {Object.entries(SUB_PRESETS).map(([k, p]) => (
            <button
              key={k}
              type="button"
              className="ed-btn xs"
              style={{ fontSize: 9, padding: "3px 7px" }}
              onClick={() => {
                const merged = { ...subStyle, ...p.style };
                setSubStyle(merged);
                void applyStyleToAll(merged);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="ed-field">
          <label>Font Family</label>
          <select
            className="ed-select"
            value={subStyle.fontFamily}
            onChange={(e) => setSubStyle((s) => ({ ...s, fontFamily: e.target.value }))}
          >
            {SUB_FONTS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
        </div>

        <div className="ed-field-row">
          <div className="ed-field">
            <label>Size ({subStyle.fontSize}px)</label>
            <input
              className="ed-input"
              type="number"
              min={20}
              max={84}
              value={subStyle.fontSize}
              onChange={(e) => setSubStyle((s) => ({ ...s, fontSize: Math.min(84, Math.max(18, Number(e.target.value) || 36)) }))}
            />
          </div>
          <div className="ed-field">
            <label>Weight</label>
            <select
              className="ed-select"
              value={subStyle.fontWeight}
              onChange={(e) => setSubStyle((s) => ({ ...s, fontWeight: Number(e.target.value) }))}
            >
              <option value={500}>Medium (500)</option>
              <option value={600}>SemiBold (600)</option>
              <option value={700}>Bold (700)</option>
              <option value={800}>ExtraBold (800)</option>
            </select>
          </div>
        </div>

        <div className="ed-field-row">
          <div className="ed-field">
            <label>Text Color</label>
            <input
              className="ed-input"
              type="color"
              value={subStyle.color.startsWith("#") ? subStyle.color : "#ffffff"}
              onChange={(e) => setSubStyle((s) => ({ ...s, color: e.target.value }))}
            />
          </div>
          <div className="ed-field">
            <label>Box Color</label>
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input
                className="ed-input"
                type="color"
                value={parseBgColor(subStyle.backgroundColor).hex}
                onChange={(e) => {
                  const curOp = parseBgColor(subStyle.backgroundColor).opacity || 86;
                  setSubStyle((s) => ({ ...s, backgroundColor: toRgba(e.target.value, curOp) }));
                }}
              />
              <button
                type="button"
                className={`ed-btn xs ${subStyle.backgroundColor === "transparent" ? "active" : ""}`}
                onClick={() =>
                  setSubStyle((s) => ({
                    ...s,
                    backgroundColor: s.backgroundColor === "transparent" ? "rgba(9, 13, 22, 0.86)" : "transparent",
                  }))
                }
                title="Toggle transparent background"
              >
                None
              </button>
            </div>
          </div>
        </div>

        <div className="ed-field">
          <label>Box Opacity ({parseBgColor(subStyle.backgroundColor).opacity}%)</label>
          <input
            className="ed-input"
            type="range"
            min={0}
            max={100}
            step={2}
            value={parseBgColor(subStyle.backgroundColor).opacity}
            onChange={(e) => {
              const op = Number(e.target.value);
              const { hex } = parseBgColor(subStyle.backgroundColor);
              setSubStyle((s) => ({ ...s, backgroundColor: toRgba(hex, op) }));
            }}
          />
        </div>

        <div className="ed-field">
          <label>Bottom Offset ({subStyle.bottom}px)</label>
          <input
            className="ed-input"
            type="range"
            min={24}
            max={220}
            value={subStyle.bottom}
            onChange={(e) => setSubStyle((s) => ({ ...s, bottom: Number(e.target.value) }))}
          />
        </div>

        <button
          type="button"
          className="ed-btn primary xs"
          style={{ justifyContent: "center" }}
          disabled={savingStyle}
          onClick={() => applyStyleToAll()}
        >
          {savingStyle ? "Applying…" : `Apply Style to All (${subtitles.length})`}
        </button>
      </div>

      <div className="ed-sec">
        <div className="ed-sec-title">Add Subtitle</div>
        <textarea className="ed-textarea" rows={2} placeholder="Subtitle text..." value={text} onChange={(e) => setText(e.target.value)} />
        <div className="ed-field-row">
          <div className="ed-field">
            <label>Start (s)</label>
            <input className="ed-input" type="number" step={0.1} value={start} onChange={(e) => setStart(Number(e.target.value))} />
          </div>
          <div className="ed-field">
            <label>End (s)</label>
            <input className="ed-input" type="number" step={0.1} value={end} onChange={(e) => setEnd(Number(e.target.value))} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 5 }}>
          <button className="ed-btn xs" onClick={() => { setStart(+projectTime.toFixed(2)); setEnd(+(projectTime + 3).toFixed(2)); }}>
            Use Playhead
          </button>
          <button className="ed-btn primary xs" style={{ flex: 1 }} onClick={add} disabled={!text.trim()}>
            <Plus size={11} /> Add Cue
          </button>
        </div>
      </div>

      <div className="ed-sec">
        <div className="ed-sec-title">Subtitle Cues ({subtitles.length})</div>
        {subtitles.length === 0 ? (
          <div style={{ color: "#64748b", fontSize: 10 }}>No subtitles yet.</div>
        ) : (
          subtitles.map((s) => (
            <div key={s.id} style={{ background: "#0e1118", border: "1px solid #262e40", borderRadius: 5, padding: 6, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#38bdf8" }}>
                <span>{s.start_time.toFixed(2)}s → {s.end_time.toFixed(2)}s</span>
                <button className="ed-btn xs icon danger" style={{ padding: 1, border: 0 }} onClick={async () => { await api.deleteSubtitle(s.id); onRefresh(); }}>
                  <Trash2 size={10} />
                </button>
              </div>
              <textarea
                className="ed-textarea"
                rows={2}
                defaultValue={s.text}
                onBlur={async (e) => {
                  if (e.target.value !== s.text) {
                    await api.updateSubtitle(s.id, { text: e.target.value });
                    onRefresh();
                  }
                }}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
};
