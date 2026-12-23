import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Clapperboard, Layers, Image as ImageIcon, Shapes, Mic,
  Subtitles, Film, Undo2, Redo2, Save, Plus, Copy, Trash2, Eye, EyeOff,
  Lock, Unlock, Type, Square, Circle, Minus, ArrowRight, Highlighter,
  ArrowUp, ArrowDown, Bookmark, CheckCircle2, Sparkles, Loader2, Play, Pause, Palette,
} from "lucide-react";
import {
  Asset, AudioTrack, Layer, Project, RenderJob, Scene, SubtitleTrack, api,
} from "../lib/api";
import { StudioAudioMixer } from "../lib/studioAudio";
import { CanvasPreview, getLogicalSize } from "./CanvasPreview";
import { Timeline } from "./Timeline";
import { Inspector } from "./Inspector";
import { AssetsPanel, AudioPanel, SubtitlesPanel } from "./SidePanels";
import { RenderModal } from "./RenderModal";
import { AIImproveModal } from "./AIImproveModal";
import { buildBackgroundCss } from "../engine/animationEngine";

interface Props {
  projectId: string;
  onBack: () => void;
}

type LeftTab = "scenes" | "layers" | "assets" | "elements" | "audio" | "subtitles";

export const EditorWorkspace: React.FC<Props> = ({ projectId, onBack }) => {
  const [project, setProject] = useState<Project | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);

  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>("scenes");
  const [sceneTime, setSceneTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playAll, setPlayAll] = useState(false);
  const [renderOpen, setRenderOpen] = useState(false);
  const [activeRenderJob, setActiveRenderJob] = useState<RenderJob | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [themeScope, setThemeScope] = useState<"scene" | "project">("project");
  const [customThemeColor, setCustomThemeColor] = useState("#0d9488");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("saved");
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(true);

  // Undo/Redo stacks storing JSON snapshots of scenes array
  const [history, setHistory] = useState<Scene[][]>([]);
  const [future, setFuture] = useState<Scene[][]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2800);
  }, []);

  const loadBundle = useCallback(async () => {
    try {
      const b = await api.bundle(projectId);
      setProject(b.project);
      setScenes(b.scenes);
      setAssets(b.assets);
      setAudioTracks(b.audio_tracks);
      setSubtitles(b.subtitles);
      setActiveSceneId((cur) => {
        if (cur && b.scenes.some((s) => s.id === cur)) return cur;
        return b.scenes[0]?.id || null;
      });
    } catch (e: any) {
      showToast(`Load failed: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [projectId, showToast]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  // Poll live render progress for this project so Studio always shows it
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const list = await api.projectRenders(projectId);
        if (!alive) return;
        const running = list.find((j) => j.status === "running" || j.status === "queued") || list[0] || null;
        setActiveRenderJob(running);
      } catch {
        // ignore transient poll errors
      }
    };
    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [projectId]);

  const runAiRefine = async (opts: { prompt?: string; preset?: string | null; scope: "scene" | "project" }) => {
    if (!activeScene) return;
    setAiBusy(true);
    try {
      pushHistory();
      const res = await api.refineSceneWithAi(projectId, {
        prompt: opts.prompt || "",
        preset: opts.preset || null,
        scope: opts.scope,
        scene_id: activeScene.id,
      });
      const updatedMap = new Map(res.scenes.map((s) => [s.id, s]));
      setScenes((prev) => prev.map((s) => updatedMap.get(s.id) || s));
      try {
        const b = await api.bundle(projectId);
        setSubtitles(b.subtitles);
      } catch {
        // non-blocking
      }
      setAiOpen(false);
      setThemeOpen(false);
      showToast(res.summary || (res.used_ai ? "AI updated visuals!" : "Visual style applied!"));
    } catch (e: any) {
      showToast(`AI Error: ${e.message}`);
    } finally {
      setAiBusy(false);
    }
  };

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) || null,
    [scenes, activeSceneId]
  );
  const activeLayer = useMemo(
    () => activeScene?.layers.find((l) => l.id === selectedLayerId) || null,
    [activeScene, selectedLayerId]
  );
  const sceneOffset = useMemo(() => {
    let off = 0;
    for (const s of scenes) {
      if (s.id === activeSceneId) break;
      off += s.duration_seconds;
    }
    return off;
  }, [scenes, activeSceneId]);

  const totalDuration = useMemo(
    () => scenes.reduce((acc, s) => acc + s.duration_seconds, 0),
    [scenes]
  );

  // Synchronized multi-track audio mixer (Voiceover + Auto-Ducking BGM + SFX)
  const audioMixerRef = useRef<StudioAudioMixer | null>(null);
  useEffect(() => {
    audioMixerRef.current = new StudioAudioMixer();
    return () => {
      audioMixerRef.current?.dispose();
      audioMixerRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioMixerRef.current?.sync(audioTracks, sceneOffset + sceneTime, playing);
  }, [audioTracks, sceneOffset, sceneTime, playing]);

  // Playback loop synchronized to project FPS (supports both single-scene and Play Full Video)
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const sceneTimeRef = useRef(0);
  sceneTimeRef.current = sceneTime;

  useEffect(() => {
    if (!playing || !activeScene) return;
    lastTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTsRef.current) / 1000;
      lastTsRef.current = now;
      const next = sceneTimeRef.current + dt;
      if (next >= activeScene.duration_seconds) {
        if (playAll) {
          const idx = scenes.findIndex((s) => s.id === activeScene.id);
          if (idx >= 0 && idx + 1 < scenes.length) {
            const overflow = next - activeScene.duration_seconds;
            setActiveSceneId(scenes[idx + 1].id);
            setSelectedLayerId(null);
            sceneTimeRef.current = overflow;
            setSceneTime(overflow);
            return;
          }
          // Reached end of full video
          setPlaying(false);
          if (scenes[0]) setActiveSceneId(scenes[0].id);
          sceneTimeRef.current = 0;
          setSceneTime(0);
          return;
        }
        setPlaying(false);
        sceneTimeRef.current = 0;
        setSceneTime(0);
        return;
      }
      sceneTimeRef.current = next;
      setSceneTime(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, activeScene, playAll, scenes]);

  const pushHistory = useCallback(() => {
    setHistory((h) => [...h.slice(-24), JSON.parse(JSON.stringify(scenes))]);
    setFuture([]);
  }, [scenes]);

  const updateLayerLocal = useCallback((id: string, patch: Partial<Layer>) => {
    setScenes((prev) =>
      prev.map((sc) => ({
        ...sc,
        layers: sc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      }))
    );
  }, []);

  const commitLayer = useCallback(async (id: string, patch: Partial<Layer>) => {
    setSaveState("saving");
    try {
      await api.updateLayer(id, patch);
      setSaveState("saved");
    } catch (e: any) {
      showToast(`Save error: ${e.message}`);
      setSaveState("idle");
    }
  }, [showToast]);

  const updateScene = useCallback(async (id: string, patch: Partial<Scene>) => {
    setSaveState("saving");
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    try {
      await api.updateScene(id, patch);
      setSaveState("saved");
    } catch (e: any) {
      showToast(`Save error: ${e.message}`);
      setSaveState("idle");
    }
  }, [showToast]);

  const addScene = async () => {
    const s = await api.createScene(projectId, {
      name: `Scene ${scenes.length + 1}`,
      duration_seconds: 5,
      transition: "fade",
    });
    setScenes((prev) => [...prev, s]);
    setActiveSceneId(s.id);
    setSceneTime(0);
    showToast("Scene added");
  };

  const duplicateScene = async (id: string) => {
    const dup = await api.duplicateScene(id);
    setScenes((prev) => [...prev, dup]);
    setActiveSceneId(dup.id);
    showToast("Scene duplicated");
  };

  const moveScene = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setScenes(copy);
    await api.reorderScenes(projectId, copy.map((s) => s.id));
  };

  const addElementLayer = async (layerType: string) => {
    if (!activeScene || !project) return;
    pushHistory();
    const { lw, lh } = getLogicalSize(project.aspect_ratio);
    const defaults: Record<string, Partial<Layer>> = {
      text: {
        name: "Text Layer",
        content: "New Headline",
        width: Math.round(lw * 0.65),
        height: 150,
        style_json: JSON.stringify({ fontSize: 72, fontWeight: 800, color: "#ffffff", textAlign: "center" }),
        animation_json: JSON.stringify({ entrance: { preset: "slideUp", duration: 0.6 } }),
      },
      highlight_box: {
        name: "Highlight Box",
        width: 460,
        height: 180,
        style_json: JSON.stringify({ borderColor: "#38bdf8", borderWidth: 5, borderRadius: 16, glow: true, fill: "#38bdf8", fillOpacity: 0.08 }),
        animation_json: JSON.stringify({ entrance: { preset: "drawOn", duration: 0.7 }, emphasis: { preset: "pulse", intensity: 0.5 } }),
      },
      rectangle: {
        name: "Rectangle",
        width: 520,
        height: 300,
        style_json: JSON.stringify({ fill: "#1e293b", borderColor: "#475569", borderWidth: 2, borderRadius: 16 }),
      },
      circle: {
        name: "Circle",
        width: 260,
        height: 260,
        style_json: JSON.stringify({ fill: "#6366f1", borderRadius: 999 }),
      },
      line: {
        name: "Line",
        width: 360,
        height: 8,
        style_json: JSON.stringify({ strokeColor: "#38bdf8", fill: "#38bdf8" }),
      },
      arrow: {
        name: "Arrow",
        width: 240,
        height: 70,
        style_json: JSON.stringify({ strokeColor: "#f43f5e", strokeWidth: 7 }),
        animation_json: JSON.stringify({ entrance: { preset: "drawOn", duration: 0.5 } }),
      },
    };
    const cfg = defaults[layerType] || { name: layerType, width: 320, height: 140 };
    const created = await api.createLayer(activeScene.id, {
      layer_type: layerType,
      x: lw / 2,
      y: lh / 2,
      start_time: 0,
      end_time: activeScene.duration_seconds,
      ...cfg,
    });
    setScenes((prev) =>
      prev.map((s) => (s.id === activeScene.id ? { ...s, layers: [...s.layers, created] } : s))
    );
    setSelectedLayerId(created.id);
    setLeftTab("layers");
  };

  const addAssetLayer = async (asset: Asset) => {
    if (!activeScene || !project) return;
    const { lw, lh } = getLogicalSize(project.aspect_ratio);
    const created = await api.createLayer(activeScene.id, {
      asset_id: asset.id,
      name: asset.display_name || asset.original_filename,
      layer_type: asset.media_type === "video" ? "video" : "image",
      x: lw / 2,
      y: lh / 2,
      width: Math.round(lw * 0.55),
      height: Math.round(lh * 0.55),
      start_time: 0,
      end_time: activeScene.duration_seconds,
      style_json: JSON.stringify({ objectFit: "contain", borderRadius: 12 }),
      animation_json: JSON.stringify({ entrance: { preset: "zoomIn", duration: 0.6 } }),
    });
    setScenes((prev) =>
      prev.map((s) => (s.id === activeScene.id ? { ...s, layers: [...s.layers, created] } : s))
    );
    setSelectedLayerId(created.id);
    showToast("Added to canvas");
  };

  const addAudioAsset = async (asset: Asset) => {
    await api.createAudio(projectId, {
      asset_id: asset.id,
      name: asset.display_name || asset.original_filename,
      track_type: "music",
      start_time: sceneOffset,
      duration: asset.duration_seconds || 10,
      volume: 0.6,
      ducking_enabled: true,
      ducking_level: 0.25,
    });
    await loadBundle();
    showToast("Audio added to timeline");
  };

  const duplicateLayer = useCallback(async (id: string) => {
    if (!activeScene) return;
    const dup = await api.duplicateLayer(id);
    setScenes((prev) =>
      prev.map((s) => (s.id === activeScene.id ? { ...s, layers: [...s.layers, dup] } : s))
    );
    setSelectedLayerId(dup.id);
  }, [activeScene]);

  const deleteLayer = useCallback(async (id: string) => {
    if (!activeScene) return;
    pushHistory();
    await api.deleteLayer(id);
    setScenes((prev) =>
      prev.map((s) =>
        s.id === activeScene.id ? { ...s, layers: s.layers.filter((l) => l.id !== id) } : s
      )
    );
    if (selectedLayerId === id) setSelectedLayerId(null);
  }, [activeScene, pushHistory, selectedLayerId]);

  const moveLayerZ = async (layerId: string, dir: 1 | -1) => {
    if (!activeScene) return;
    const sorted = [...activeScene.layers].sort((a, b) => a.z_index - b.z_index);
    const idx = sorted.findIndex((l) => l.id === layerId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= sorted.length) return;
    const [moved] = sorted.splice(idx, 1);
    sorted.splice(target, 0, moved);
    const updated = sorted.map((l, i) => ({ ...l, z_index: i }));
    setScenes((prev) =>
      prev.map((s) => (s.id === activeScene.id ? { ...s, layers: updated } : s))
    );
    await api.reorderLayers(activeScene.id, updated.map((l) => l.id));
  };

  const addKeyframe = async (layerId: string, property: string, value: number, easing: string) => {
    const kf = await api.createKeyframe(layerId, {
      property,
      timestamp: +sceneTime.toFixed(2),
      value,
      easing,
      bezier_json: "[0.42,0,0.58,1]",
    });
    setScenes((prev) =>
      prev.map((s) => ({
        ...s,
        layers: s.layers.map((l) => {
          if (l.id !== layerId) return l;
          const rest = (l.keyframes || []).filter((x) => !(x.property === property && Math.abs(x.timestamp - kf.timestamp) < 0.01));
          return { ...l, keyframes: [...rest, kf].sort((a, b) => a.timestamp - b.timestamp) };
        }),
      }))
    );
    showToast(`Keyframe saved @ ${sceneTime.toFixed(2)}s`);
  };

  const deleteKeyframe = async (kfId: string) => {
    await api.deleteKeyframe(kfId);
    setScenes((prev) =>
      prev.map((s) => ({
        ...s,
        layers: s.layers.map((l) => ({
          ...l,
          keyframes: (l.keyframes || []).filter((k) => k.id !== kfId),
        })),
      }))
    );
  };

  const undo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [JSON.parse(JSON.stringify(scenes)), ...f]);
    setScenes(prev);
    showToast("Undone (local)");
  };

  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, JSON.parse(JSON.stringify(scenes))]);
    setScenes(next);
    showToast("Redone (local)");
  };

  const saveAsTemplate = async () => {
    const name = prompt("Save current project as reusable template:", `${project?.name || "Custom"} Template`);
    if (!name) return;
    await api.saveProjectAsTemplate(projectId, name);
    showToast("Saved to Template Library");
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        showToast("All changes saved locally");
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedLayerId) {
        e.preventDefault();
        duplicateLayer(selectedLayerId);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedLayerId) {
        e.preventDefault();
        deleteLayer(selectedLayerId);
      } else if (selectedLayerId && activeLayer && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 20 : 4;
        const patch: Partial<Layer> =
          e.key === "ArrowUp" ? { y: activeLayer.y - step } :
          e.key === "ArrowDown" ? { y: activeLayer.y + step } :
          e.key === "ArrowLeft" ? { x: activeLayer.x - step } :
          { x: activeLayer.x + step };
        updateLayerLocal(selectedLayerId, patch);
        commitLayer(selectedLayerId, patch);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading || !project) {
    return (
      <div className="ed-shell" style={{ display: "grid", placeItems: "center" }}>
        <div style={{ color: "#94a3b8" }}>Loading studio workspace…</div>
      </div>
    );
  }

  return (
    <div className="ed-shell">
      {/* Top Toolbar */}
      <header className="ed-topbar">
        <div className="ed-top-left">
          <button className="ed-btn xs" onClick={onBack}>
            <ArrowLeft size={13} /> Projects
          </button>
          <span className="ed-title">{project.name}</span>
          <span className="ed-brand-badge">{project.aspect_ratio} · {project.resolution} · {project.fps} FPS</span>
        </div>

        <div className="ed-top-center">
          <button className="ed-btn xs icon" onClick={undo} disabled={history.length === 0} title="Undo (Ctrl+Z)">
            <Undo2 size={13} />
          </button>
          <button className="ed-btn xs icon" onClick={redo} disabled={future.length === 0} title="Redo (Ctrl+Shift+Z)">
            <Redo2 size={13} />
          </button>
          <span className={`ed-save-status ${saveState === "saving" ? "busy" : "ok"}`}>
            <CheckCircle2 size={12} /> {saveState === "saving" ? "Saving..." : "Saved locally"}
          </span>
        </div>

        <div className="ed-top-right">
          {activeRenderJob && (activeRenderJob.status === "running" || activeRenderJob.status === "queued") && (() => {
            const pct = Math.max(1, Math.min(100, Math.round(activeRenderJob.progress * 100)));
            let etaText = "calculating…";
            if (activeRenderJob.started_at && activeRenderJob.progress > 0.03) {
              const rawTs = activeRenderJob.started_at;
              const utcTs = rawTs.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(rawTs) ? rawTs : `${rawTs}Z`;
              const elapsedSec = Math.max(0, (Date.now() - new Date(utcTs).getTime()) / 1000);
              const remSec = Math.max(0, Math.round((elapsedSec / activeRenderJob.progress) * (1 - activeRenderJob.progress)));
              const m = Math.floor(remSec / 60);
              const s = remSec % 60;
              etaText = m > 0 ? `~${m}m ${s}s left` : `~${s}s left`;
            }
            return (
              <button
                className="ed-btn xs active"
                onClick={() => setRenderOpen(true)}
                title={`${activeRenderJob.message} (${etaText})`}
                style={{ gap: 8, padding: "4px 10px" }}
              >
                <Loader2 size={12} />
                <span>{pct}%</span>
                <div style={{ width: 64, height: 6, background: "rgba(255,255,255,0.18)", borderRadius: 99, overflow: "hidden" }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: "linear-gradient(90deg, #e11d48, #38bdf8)", transition: "width 0.3s ease" }} />
                </div>
                <span style={{ color: "#bae6fd", fontSize: 10 }}>{etaText}</span>
              </button>
            );
          })()}
          <button
            className={`ed-btn xs ${playing && playAll ? "active" : ""}`}
            disabled={scenes.length === 0}
            onClick={() => {
              if (playing && playAll) {
                setPlaying(false);
              } else {
                setPlayAll(true);
                if (!activeSceneId && scenes[0]) setActiveSceneId(scenes[0].id);
                setPlaying(true);
              }
            }}
            title="Play entire video across all scenes with sound and transitions"
          >
            {playing && playAll ? <Pause size={12} /> : <Play size={12} />}
            {playing && playAll ? "Pause Video" : "Play Full Video"}
          </button>
          <div style={{ position: "relative" }}>
            <button
              className="ed-btn xs"
              onClick={() => setThemeOpen((v) => !v)}
              disabled={!activeScene || aiBusy}
              title="1-click Color Theme (Background, Pills & Subtitle Highlight)"
            >
              <Palette size={12} /> Color Theme
            </button>
            {themeOpen && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 8px)",
                  right: 0,
                  width: 260,
                  background: "#0f172a",
                  border: "1px solid rgba(148,163,184,0.28)",
                  borderRadius: 12,
                  padding: 12,
                  boxShadow: "0 18px 44px rgba(0,0,0,0.55)",
                  zIndex: 10060,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, fontWeight: 700, color: "#e2e8f0" }}>
                  <span>Quick Color Theme</span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      className={`ed-btn xs ${themeScope === "scene" ? "primary" : ""}`}
                      onClick={() => setThemeScope("scene")}
                    >
                      Scene
                    </button>
                    <button
                      className={`ed-btn xs ${themeScope === "project" ? "primary" : ""}`}
                      onClick={() => setThemeScope("project")}
                    >
                      All
                    </button>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="ed-btn xs"
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={() => runAiRefine({ preset: "aurora_light", scope: themeScope })}
                  >
                    Aurora Light
                  </button>
                  <button
                    className="ed-btn xs"
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={() => runAiRefine({ preset: "cinematic_dark", scope: themeScope })}
                  >
                    Cinematic Dark
                  </button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                  {[
                    { id: "teal_glow", label: "Teal", hex: "#0d9488" },
                    { id: "sky_fresh", label: "Sky", hex: "#0284c7" },
                    { id: "indigo_pro", label: "Indigo", hex: "#4f46e5" },
                    { id: "pink_pop", label: "Pink", hex: "#db2777" },
                    { id: "orange_warm", label: "Orange", hex: "#ea580c" },
                  ].map((sw) => (
                    <button
                      key={sw.id}
                      onClick={() => runAiRefine({ preset: sw.id, scope: themeScope })}
                      title={`Apply ${sw.label} accent to ${themeScope === "project" ? "All Scenes" : "This Scene"} + Pills + Subtitles`}
                      style={{
                        flex: 1,
                        height: 30,
                        borderRadius: 8,
                        border: "2px solid rgba(255,255,255,0.22)",
                        background: sw.hex,
                        cursor: "pointer",
                        color: "#fff",
                        fontSize: 10,
                        fontWeight: 700,
                      }}
                    >
                      {sw.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, paddingTop: 4, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
                  <input
                    type="color"
                    value={customThemeColor}
                    onChange={(e) => setCustomThemeColor(e.target.value)}
                    title="Pick any custom theme color"
                    style={{ width: 32, height: 28, padding: 0, border: "1px solid rgba(255,255,255,0.25)", borderRadius: 6, background: "transparent", cursor: "pointer" }}
                  />
                  <span style={{ fontSize: 11, color: "#cbd5e1", fontFamily: "monospace", flex: 1 }}>
                    {customThemeColor.toUpperCase()}
                  </span>
                  <button
                    className="ed-btn xs primary"
                    onClick={() => runAiRefine({ prompt: `custom_hex:${customThemeColor}`, preset: null, scope: themeScope })}
                  >
                    Apply Color
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            className="ed-btn xs ai-primary"
            onClick={() => setAiOpen(true)}
            disabled={!activeScene}
            title="Improve active scene or entire video with AI Visual Presets or custom prompt"
          >
            <Sparkles size={12} /> AI Visual Improve
          </button>
          <button className="ed-btn xs" onClick={saveAsTemplate} title="Save as Template">
            <Bookmark size={12} /> Save Template
          </button>
          <button className="ed-btn xs" onClick={() => showToast("Project saved locally")}>
            <Save size={12} /> Save
          </button>
          <button className="ed-btn primary" onClick={() => setRenderOpen(true)}>
            <Film size={13} /> Export MP4
          </button>
        </div>
      </header>

      {/* Main Middle Area */}
      <div className="ed-body">
        {/* Left Sidebar */}
        <aside className="ed-left">
          <div className="ed-left-tabs">
            {([
              ["scenes", "Scenes", Clapperboard],
              ["layers", "Layers", Layers],
              ["elements", "Add", Shapes],
              ["assets", "Assets", ImageIcon],
              ["audio", "Audio", Mic],
              ["subtitles", "Subs", Subtitles],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                className={`ed-left-tab ${leftTab === key ? "active" : ""}`}
                onClick={() => setLeftTab(key)}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>

          {leftTab === "scenes" && (
            <div className="ed-panel-scroll">
              <button className="ed-btn primary xs" onClick={addScene} style={{ justifyContent: "center" }}>
                <Plus size={12} /> Add Scene
              </button>
              {scenes.map((sc, i) => {
                let bgCss = "#0f172a";
                try {
                  bgCss = buildBackgroundCss(JSON.parse(sc.background_json || "{}"));
                } catch {}
                return (
                <div
                  key={sc.id}
                  className={`ed-list-item ${sc.id === activeSceneId ? "selected" : ""}`}
                  onClick={() => { setActiveSceneId(sc.id); setSelectedLayerId(null); setSceneTime(0); setPlaying(false); }}
                >
                  <div style={{ width: 28, height: 22, borderRadius: 5, background: bgCss, border: "1px solid rgba(255,255,255,0.18)", display: "grid", placeItems: "center", fontSize: 10, fontWeight: 800, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,0.7)", flexShrink: 0 }}>
                    {i + 1}
                  </div>
                  <div className="ed-list-meta">
                    <b>{sc.name}</b>
                    <small>{sc.duration_seconds}s · {sc.layers.length} layers</small>
                    <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 3 }} onClick={(e) => e.stopPropagation()}>
                      <span style={{ fontSize: 9, color: "#64748b" }}>Transition:</span>
                      <select
                        className="ed-select"
                        style={{ padding: "1px 4px", fontSize: 9, height: 18, width: "auto", minWidth: 74 }}
                        value={sc.transition || "fade"}
                        onChange={(e) => updateScene(sc.id, { transition: e.target.value })}
                        title={`Transition into ${sc.name}`}
                      >
                        {["fade", "crossfade", "slide", "wipe", "zoom", "blur", "push", "dipToBlack", "none"].map((tr) => (
                          <option key={tr} value={tr}>{tr}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 2 }}>
                    <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); moveScene(i, -1); }}><ArrowUp size={10} /></button>
                    <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); moveScene(i, 1); }}><ArrowDown size={10} /></button>
                    <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); duplicateScene(sc.id); }}><Copy size={10} /></button>
                    <button
                      className="ed-btn xs icon danger"
                      style={{ padding: 2 }}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!confirm(`Delete "${sc.name}"?`)) return;
                        await api.deleteScene(sc.id);
                        const rem = scenes.filter((x) => x.id !== sc.id);
                        setScenes(rem);
                        if (activeSceneId === sc.id) setActiveSceneId(rem[0]?.id || null);
                      }}
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {leftTab === "layers" && (
            <div className="ed-panel-scroll">
              <div style={{ fontSize: 10, color: "#64748b" }}>
                {activeScene ? `${activeScene.name} (${activeScene.layers.length} layers)` : "No scene selected"}
              </div>
              {activeScene && [...activeScene.layers].sort((a, b) => b.z_index - a.z_index).map((l) => (
                <div
                  key={l.id}
                  className={`ed-list-item ${l.id === selectedLayerId ? "selected" : ""}`}
                  onClick={() => setSelectedLayerId(l.id)}
                >
                  <div className="ed-list-meta">
                    <b>{l.name}</b>
                    <small>{l.layer_type} · {l.start_time.toFixed(1)}–{l.end_time.toFixed(1)}s</small>
                  </div>
                  <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); moveLayerZ(l.id, 1); }}><ArrowUp size={10} /></button>
                  <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); moveLayerZ(l.id, -1); }}><ArrowDown size={10} /></button>
                  <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); updateLayerLocal(l.id, { visible: !l.visible }); commitLayer(l.id, { visible: !l.visible }); }}>
                    {l.visible ? <Eye size={10} /> : <EyeOff size={10} />}
                  </button>
                  <button className="ed-btn xs icon" style={{ padding: 2 }} onClick={(e) => { e.stopPropagation(); updateLayerLocal(l.id, { locked: !l.locked }); commitLayer(l.id, { locked: !l.locked }); }}>
                    {l.locked ? <Lock size={10} color="#fbbf24" /> : <Unlock size={10} />}
                  </button>
                </div>
              ))}
            </div>
          )}

          {leftTab === "elements" && (
            <div className="ed-panel-scroll">
              <div style={{ fontSize: 10, color: "#64748b", marginBottom: 4 }}>Click to add to active scene</div>
              <div className="ed-element-grid">
                <button className="ed-element-btn" onClick={() => addElementLayer("text")}><Type size={18} color="#818cf8" /> Text</button>
                <button className="ed-element-btn" onClick={() => addElementLayer("highlight_box")}><Highlighter size={18} color="#38bdf8" /> Highlight Box</button>
                <button className="ed-element-btn" onClick={() => addElementLayer("rectangle")}><Square size={18} color="#94a3b8" /> Rectangle</button>
                <button className="ed-element-btn" onClick={() => addElementLayer("circle")}><Circle size={18} color="#a78bfa" /> Circle</button>
                <button className="ed-element-btn" onClick={() => addElementLayer("line")}><Minus size={18} color="#22d3ee" /> Line</button>
                <button className="ed-element-btn" onClick={() => addElementLayer("arrow")}><ArrowRight size={18} color="#fb7185" /> Arrow</button>
              </div>
            </div>
          )}

          {leftTab === "assets" && (
            <AssetsPanel
              projectId={projectId}
              assets={assets}
              onRefresh={loadBundle}
              onAddAssetLayer={addAssetLayer}
              onAddAudioAsset={addAudioAsset}
              onToast={showToast}
            />
          )}

          {leftTab === "audio" && (
            <AudioPanel
              projectId={projectId}
              activeSceneId={activeSceneId}
              sceneTime={sceneOffset + sceneTime}
              audioTracks={audioTracks}
              assets={assets}
              onRefresh={loadBundle}
              onToast={showToast}
            />
          )}

          {leftTab === "subtitles" && (
            <SubtitlesPanel
              projectId={projectId}
              subtitles={subtitles}
              projectTime={sceneOffset + sceneTime}
              onRefresh={loadBundle}
              onToast={showToast}
            />
          )}
        </aside>

        {/* Center Canvas */}
        <CanvasPreview
          scene={activeScene}
          aspectRatio={project.aspect_ratio}
          sceneTime={sceneTime}
          projectTime={sceneOffset + sceneTime}
          subtitles={subtitles}
          selectedLayerId={selectedLayerId}
          playing={playing}
          onSelectLayer={setSelectedLayerId}
          onUpdateLayerLocal={updateLayerLocal}
          onCommitLayer={commitLayer}
        />

        {/* Right Properties Inspector */}
        <Inspector
          scene={activeScene}
          layer={activeLayer}
          sceneTime={sceneTime}
          onUpdateLayerLocal={updateLayerLocal}
          onCommitLayer={commitLayer}
          onUpdateScene={updateScene}
          onAddKeyframe={addKeyframe}
          onDeleteKeyframe={deleteKeyframe}
          onSeek={setSceneTime}
          onOpenAiImprove={() => setAiOpen(true)}
        />
      </div>

      {/* Bottom Multi-Track Timeline */}
      <Timeline
        scene={activeScene}
        fps={project.fps}
        sceneTime={sceneTime}
        playing={playing}
        playAll={playAll}
        totalDuration={totalDuration}
        onTogglePlay={() => setPlaying((p) => !p)}
        onTogglePlayAll={() => setPlayAll((a) => !a)}
        onStop={() => { setPlaying(false); setSceneTime(0); }}
        onSeek={setSceneTime}
        selectedLayerId={selectedLayerId}
        onSelectLayer={setSelectedLayerId}
        onUpdateLayerLocal={updateLayerLocal}
        onCommitLayer={commitLayer}
        onDuplicateLayer={duplicateLayer}
        onDeleteLayer={deleteLayer}
        audioTracks={audioTracks}
        subtitles={subtitles}
        onToggleAudioMute={async (t) => { await api.updateAudio(t.id, { muted: !t.muted }); loadBundle(); }}
        sceneOffset={sceneOffset}
      />

      {renderOpen && (
        <RenderModal
          project={project}
          activeScene={activeScene}
          onClose={() => setRenderOpen(false)}
        />
      )}

      {aiOpen && activeScene && (
        <AIImproveModal
          activeScene={activeScene}
          totalScenes={scenes.length}
          busy={aiBusy}
          onClose={() => setAiOpen(false)}
          onApply={runAiRefine}
        />
      )}

      {toast && <div className="ed-toast">{toast}</div>}
    </div>
  );
};
