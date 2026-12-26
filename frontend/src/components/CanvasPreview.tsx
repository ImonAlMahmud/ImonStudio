import React, { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, Maximize2, Grid, Crosshair, Square } from "lucide-react";
import { Layer, Scene, SubtitleTrack, assetFileUrl } from "../lib/api";
import {
  EngineLayer,
  computeLayerState,
  buildBackgroundCss,
  applyEasing,
} from "../engine/animationEngine";
import { SaaSWidgetRenderer } from "./SaaSWidgetRenderer";

interface Props {
  scene: Scene | null;
  aspectRatio: string;
  sceneTime: number;
  projectTime: number;
  subtitles: SubtitleTrack[];
  selectedLayerId: string | null;
  playing?: boolean;
  onSelectLayer: (id: string | null) => void;
  onUpdateLayerLocal: (id: string, patch: Partial<Layer>) => void;
  onCommitLayer: (id: string, patch: Partial<Layer>) => void;
}

function parseJson<T>(raw: string | undefined, fallback: T): T {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const BrowserChrome: React.FC<{ scaleFactor: number; title?: string }> = ({ scaleFactor, title }) => {
  const barH = Math.max(12, Math.round(32 * scaleFactor));
  const dot = Math.max(4, Math.round(9 * scaleFactor));
  return (
    <div
      style={{
        height: barH,
        width: "100%",
        background: "linear-gradient(180deg, #1e293b 0%, #0f172a 100%)",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        display: "flex",
        alignItems: "center",
        padding: `0 ${Math.round(14 * scaleFactor)}px`,
        gap: Math.round(6 * scaleFactor),
        flexShrink: 0,
      }}
    >
      <span style={{ width: dot, height: dot, borderRadius: "50%", background: "#ef4444" }} />
      <span style={{ width: dot, height: dot, borderRadius: "50%", background: "#f59e0b" }} />
      <span style={{ width: dot, height: dot, borderRadius: "50%", background: "#22c55e" }} />
      {title && (
        <span
          style={{
            marginLeft: Math.round(10 * scaleFactor),
            padding: `${Math.max(1, Math.round(2 * scaleFactor))}px ${Math.round(10 * scaleFactor)}px`,
            borderRadius: 99,
            background: "rgba(255,255,255,0.06)",
            fontSize: Math.max(7, Math.round(11 * scaleFactor)),
            color: "rgba(226,232,240,0.75)",
            fontWeight: 500,
            letterSpacing: 0.2,
          }}
        >
          {title}
        </span>
      )}
    </div>
  );
};

const TerminalCard: React.FC<{
  text: string;
  scaleFactor: number;
  title?: string;
  fontSize: number;
  borderRadius: number;
  shadow?: string;
  localTime?: number;
}> = ({ text, scaleFactor, title, fontSize, borderRadius, shadow, localTime = 99 }) => {
  const lines = text.split("\n");
  const renderTokens = (line: string) => {
    return line.split(/(\s+)/).map((tok, i) => {
      let color = "#e2e8f0";
      if (/^(GET|POST|PUT|DELETE|Accept:|curl|npx|npm)$/i.test(tok)) color = "#38bdf8";
      else if (/^(\/[\w.\-/]+|https?:\/\/\S+)$/.test(tok)) color = "#c084fc";
      else if (/^(200|OK|READY|PASS|TRUE|✓)$/i.test(tok)) color = "#34d399";
      else if (/^(→|=>|\+|->)$/.test(tok)) color = "#64748b";
      else if (/^(OpenAPI|Schema\.org|text\/markdown)$/i.test(tok)) color = "#fbbf24";
      return <span key={i} style={{ color }}>{tok}</span>;
    });
  };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "linear-gradient(180deg, #0b1120 0%, #070b14 100%)",
        borderRadius: `${borderRadius * scaleFactor}px`,
        border: `${Math.max(1, scaleFactor)}px solid rgba(56,189,248,0.28)`,
        boxShadow: shadow || `0 ${24 * scaleFactor}px ${60 * scaleFactor}px rgba(0,0,0,0.55)`,
        overflow: "hidden",
      }}
    >
      <BrowserChrome scaleFactor={scaleFactor} title={title || "bash — api-verify"} />
      <div
        style={{
          flex: 1,
          padding: `${Math.round(22 * scaleFactor)}px ${Math.round(26 * scaleFactor)}px`,
          fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace",
          fontSize: fontSize * scaleFactor,
          lineHeight: 1.65,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: Math.round(6 * scaleFactor),
          textAlign: "left",
        }}
      >
        {lines.map((line, li) => {
          const lineStart = li * 0.55;
          const lineP = Math.max(0, Math.min(1, (localTime - lineStart) / 0.45));
          if (lineP <= 0.01) return null;
          const chars = Math.max(1, Math.round(line.length * lineP));
          const shownLine = line.slice(0, chars);
          const isTyping = lineP < 1;
          return (
            <div key={li} style={{ display: "flex", alignItems: "baseline", gap: Math.round(10 * scaleFactor), whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
              <span style={{ color: "#475569", userSelect: "none", fontSize: fontSize * 0.85 * scaleFactor }}>$</span>
              <span>
                {renderTokens(shownLine)}
                {isTyping && <span style={{ color: "#38bdf8", marginLeft: 2 * scaleFactor }}>▌</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SyncedVideo: React.FC<{
  src: string;
  localTime: number;
  playing: boolean;
  objectFit: any;
  borderRadiusPx: number;
}> = ({ src, localTime, playing, objectFit, borderRadiusPx }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const target = Math.max(0, localTime);
    if (!playing) {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.06) {
        try { el.currentTime = target; } catch {}
      }
    } else {
      if (Math.abs(el.currentTime - target) > 0.4) {
        try { el.currentTime = target; } catch {}
      }
      if (el.paused) {
        el.play().catch(() => {});
      }
    }
  }, [localTime, playing, src]);
  return (
    <video
      ref={ref}
      src={src}
      muted
      playsInline
      style={{
        width: "100%",
        height: "100%",
        flex: 1,
        objectFit,
        borderRadius: `${borderRadiusPx}px`,
        pointerEvents: "none",
      }}
    />
  );
};

export function getLogicalSize(aspectRatio: string): { lw: number; lh: number } {
  switch (aspectRatio) {
    case "9:16":
      return { lw: 1080, lh: 1920 };
    case "1:1":
      return { lw: 1080, lh: 1080 };
    case "4:5":
      return { lw: 1080, lh: 1350 };
    case "16:9":
    default:
      return { lw: 1920, lh: 1080 };
  }
}

export const CanvasPreview: React.FC<Props> = ({
  scene,
  aspectRatio,
  sceneTime,
  projectTime,
  subtitles,
  selectedLayerId,
  playing = false,
  onSelectLayer,
  onUpdateLayerLocal,
  onCommitLayer,
}) => {
  const [zoom, setZoom] = useState(0.45);
  const [showGrid, setShowGrid] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [showSafe, setShowSafe] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const { lw, lh } = getLogicalSize(aspectRatio);
  const displayW = Math.round(lw * zoom);
  const displayH = Math.round(lh * zoom);
  const scaleFactor = displayW / lw;

  const startDrag = (e: React.MouseEvent, layer: Layer, mode: "move" | "resize") => {
    if (layer.locked) return;
    e.stopPropagation();
    onSelectLayer(layer.id);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = layer.x;
    const origY = layer.y;
    const origW = layer.width;
    const origH = layer.height;

    let latestPatch: Partial<Layer> = {};

    const onMove = (me: MouseEvent) => {
      const dx = (me.clientX - startX) / scaleFactor;
      const dy = (me.clientY - startY) / scaleFactor;
      const snap = (v: number) => (snapToGrid ? Math.round(v / 20) * 20 : Math.round(v));

      if (mode === "move") {
        let nx = snap(origX + dx);
        let ny = snap(origY + dy);
        // Magnetic center snap
        if (Math.abs(nx - lw / 2) < 12) nx = lw / 2;
        if (Math.abs(ny - lh / 2) < 12) ny = lh / 2;
        latestPatch = { x: nx, y: ny };
      } else {
        latestPatch = {
          width: Math.max(24, snap(origW + dx * 2)),
          height: Math.max(16, snap(origH + dy * 2)),
        };
      }
      onUpdateLayerLocal(layer.id, latestPatch);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (Object.keys(latestPatch).length > 0) {
        onCommitLayer(layer.id, latestPatch);
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const bg = scene ? parseJson<Record<string, any>>(scene.background_json, {}) : {};
  const layers = scene ? [...scene.layers].sort((a, b) => a.z_index - b.z_index) : [];
  const activeSub = subtitles.find(
    (s) => projectTime >= s.start_time && projectTime <= s.end_time
  );

  // Live scene transition preview when playing across scene start
  let trStyle: React.CSSProperties = {};
  if (scene && playing && scene.transition && scene.transition !== "none") {
    const trDur = Math.max(0.05, scene.transition_duration || 0.5);
    if (sceneTime < trDur) {
      const raw = Math.min(1, sceneTime / trDur);
      const p = applyEasing(raw, "easeInOut");
      switch (scene.transition) {
        case "fade":
        case "crossfade":
          trStyle = { opacity: p };
          break;
        case "dipToBlack":
          trStyle = { opacity: raw >= 0.5 ? (raw - 0.5) * 2 : 0 };
          break;
        case "slide":
        case "push":
          trStyle = { transform: `translateX(${(1 - p) * 100}%)` };
          break;
        case "wipe":
          trStyle = { clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` };
          break;
        case "zoom":
          trStyle = { opacity: p, transform: `scale(${0.92 + 0.08 * p})` };
          break;
        case "blur":
          trStyle = { opacity: p, transform: `scale(${1.03 - 0.03 * p})` };
          break;
      }
    }
  }

  return (
    <div className="ed-center">
      <div className="ed-canvas-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "#64748b", fontSize: 10, fontWeight: 700 }}>
            {lw} × {lh} ({aspectRatio})
          </span>
          <button
            className={`ed-btn xs ${showGrid ? "active" : ""}`}
            onClick={() => setShowGrid(!showGrid)}
            title="Toggle Grid"
          >
            <Grid size={12} /> Grid
          </button>
          <button
            className={`ed-btn xs ${snapToGrid ? "active" : ""}`}
            onClick={() => setSnapToGrid(!snapToGrid)}
            title="Snap to Grid"
          >
            Snap
          </button>
          <button
            className={`ed-btn xs ${showGuides ? "active" : ""}`}
            onClick={() => setShowGuides(!showGuides)}
            title="Center Alignment Guides"
          >
            <Crosshair size={12} /> Center
          </button>
          <button
            className={`ed-btn xs ${showSafe ? "active" : ""}`}
            onClick={() => setShowSafe(!showSafe)}
            title="Safe Area Guides"
          >
            <Square size={11} /> Safe
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <button className="ed-btn xs icon" onClick={() => setZoom((z) => Math.max(0.15, +(z - 0.1).toFixed(2)))}>
            <ZoomOut size={12} />
          </button>
          <span style={{ fontSize: 10, color: "#cbd5e1", minWidth: 38, textAlign: "center" }}>
            {Math.round(zoom * 100)}%
          </span>
          <button className="ed-btn xs icon" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}>
            <ZoomIn size={12} />
          </button>
          <button
            className="ed-btn xs"
            onClick={() => setZoom(aspectRatio === "9:16" ? 0.28 : aspectRatio === "1:1" ? 0.42 : 0.45)}
          >
            <Maximize2 size={11} /> Fit
          </button>
        </div>
      </div>

      <div className="ed-canvas-stage" onMouseDown={() => onSelectLayer(null)}>
        {!scene ? (
          <div style={{ color: "#64748b", textAlign: "center" }}>
            Add or select a scene to start composing.
          </div>
        ) : (
          <div
            ref={frameRef}
            className="ed-composition-frame"
            style={{
              width: displayW,
              height: displayH,
              background: buildBackgroundCss(bg),
              ...trStyle,
            }}
          >
            {showGrid && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundImage:
                    "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
                  backgroundSize: `${Math.max(8, 40 * scaleFactor)}px ${Math.max(8, 40 * scaleFactor)}px`,
                  pointerEvents: "none",
                  zIndex: 9970,
                }}
              />
            )}
            {showSafe && <div className="ed-safe-area" />}
            {showGuides && (
              <>
                <div className="ed-guide-x" />
                <div className="ed-guide-y" />
              </>
            )}

            {layers.map((layer) => {
              const st = parseJson<Record<string, any>>(layer.style_json, {});
              const anim = parseJson<Record<string, any>>(layer.animation_json, {});
              const engineLayer: EngineLayer = {
                ...layer,
                asset_url: layer.asset_id ? assetFileUrl(layer.asset_id) : null,
                style: st,
                animation: anim,
                keyframes: (layer.keyframes || []).map((k) => ({
                  ...k,
                  bezier: parseJson<number[]>(k.bezier_json, [0.42, 0, 0.58, 1]),
                })),
              };
              const cs = computeLayerState(engineLayer, sceneTime);
              if (!cs.visibleAtTime) return null;

              const isSel = layer.id === selectedLayerId;
              const baseStyle: React.CSSProperties = {
                position: "absolute",
                left: cs.x * scaleFactor,
                top: cs.y * scaleFactor,
                width: cs.width * scaleFactor,
                height: cs.height * scaleFactor,
                transform: `translate(-50%, -50%) perspective(${cs.perspective}px) rotateX(${cs.rotateX}deg) rotateY(${cs.rotateY}deg) rotate(${cs.rotation}deg) scale(${cs.scaleX}, ${cs.scaleY})`,
                opacity: cs.opacity,
                filter: cs.blur > 0 ? `blur(${cs.blur * scaleFactor}px)` : undefined,
                clipPath: cs.clipPath || undefined,
                zIndex: layer.z_index,
                cursor: layer.locked ? "not-allowed" : "move",
                display: "flex",
                alignItems: "center",
                justifyContent:
                  st.textAlign === "left"
                    ? "flex-start"
                    : st.textAlign === "right"
                    ? "flex-end"
                    : "center",
              };

              let inner: React.ReactNode = null;
              if (layer.layer_type === "text" || layer.layer_type === "subtitle") {
                const shown =
                  cs.revealChars !== null ? layer.content.slice(0, cs.revealChars) : layer.content;
                if (st.deviceFrame === "terminal" || st.codeTheme === "terminal") {
                  inner = (
                    <TerminalCard
                      text={shown || "$ echo 'Terminal preview'"}
                      scaleFactor={scaleFactor}
                      title={st.frameTitle || layer.name}
                      fontSize={Number(st.fontSize) || 24}
                      borderRadius={cs.borderRadius > 0 ? cs.borderRadius : 18}
                      shadow={st.shadow}
                      localTime={Math.max(0, sceneTime - layer.start_time)}
                    />
                  );
                } else {
                  const rawSize = Number(st.fontSize) || 56;
                  const animObj = parseJson<any>(layer.animation_json, {});
                  const entPreset = animObj?.entrance?.preset;
                  const useKineticWords =
                    cs.revealChars === null &&
                    st.kinetic !== false &&
                    (rawSize >= 44 || st.kineticWords === true) &&
                    !st.backgroundColor &&
                    (entPreset === "slideUp" || entPreset === "fadeIn" || entPreset === "popIn") &&
                    shown.length > 0 &&
                    shown.length <= 120;
                  const localTime = Math.max(0, sceneTime - layer.start_time - (animObj?.entrance?.delay ?? 0));
                  let wordIdx = 0;

                  inner = (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        flexDirection: useKineticWords ? "column" : "row",
                        alignItems: useKineticWords
                          ? st.textAlign === "left"
                            ? "flex-start"
                            : st.textAlign === "right"
                            ? "flex-end"
                            : "center"
                          : "center",
                        justifyContent: useKineticWords
                          ? "center"
                          : st.textAlign === "left"
                          ? "flex-start"
                          : st.textAlign === "right"
                          ? "flex-end"
                          : "center",
                        color: st.color || "#ffffff",
                        fontFamily: st.fontFamily || "'Inter', 'Segoe UI', sans-serif",
                        fontSize: rawSize * scaleFactor,
                        fontWeight: st.fontWeight || 700,
                        lineHeight: st.lineHeight || 1.15,
                        letterSpacing: st.letterSpacing ? `${st.letterSpacing * scaleFactor}px` : undefined,
                        textAlign: st.textAlign || "center",
                        backgroundColor: st.backgroundColor || "transparent",
                        padding: st.padding ? `${st.padding * scaleFactor}px` : undefined,
                        borderRadius: `${cs.borderRadius * scaleFactor}px`,
                        border: st.borderWidth
                          ? `${Math.max(1, Number(st.borderWidth) * scaleFactor)}px solid ${st.borderColor || "rgba(255,255,255,0.16)"}`
                          : undefined,
                        boxShadow: st.shadow || undefined,
                        textShadow:
                          st.textShadow ||
                          (cs.glowIntensity > 0 ? `0 0 ${24 * scaleFactor}px ${st.color || "#38bdf8"}` : undefined),
                        WebkitTextStroke: st.outlineWidth
                          ? `${st.outlineWidth * scaleFactor}px ${st.outlineColor || "#000"}`
                          : undefined,
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        overflow: "hidden",
                      }}
                    >
                      {useKineticWords
                        ? shown.split("\n").map((line, li) => (
                            <div
                              key={li}
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                justifyContent:
                                  st.textAlign === "left"
                                    ? "flex-start"
                                    : st.textAlign === "right"
                                    ? "flex-end"
                                    : "center",
                                gap: `0 ${Math.round(rawSize * 0.25 * scaleFactor)}px`,
                              }}
                            >
                              {line.split(" ").map((w, wi) => {
                                const idx = wordIdx++;
                                const wRaw = Math.max(0, Math.min(1, (localTime - idx * 0.055) / 0.36));
                                const wt = applyEasing(wRaw, "easeOut");
                                return (
                                  <span
                                    key={wi}
                                    style={{
                                      display: "inline-block",
                                      opacity: wt,
                                      transform: `translateY(${(1 - wt) * 18 * scaleFactor}px)`,
                                    }}
                                  >
                                    {w}
                                  </span>
                                );
                              })}
                            </div>
                          ))
                        : shown || "Double-click inspector to edit"}
                    </div>
                  );
                }
              } else if (layer.layer_type === "image" || layer.layer_type === "logo") {
                const isBrowser = st.deviceFrame === "browser" || st.deviceFrame === "mac";
                const isPhone = st.deviceFrame === "phone" || st.deviceFrame === "mobile";
                const rad = cs.borderRadius > 0 ? cs.borderRadius : isPhone ? 34 : isBrowser ? 18 : 0;
                inner = layer.asset_id ? (
                  isPhone ? (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        padding: Math.max(4, Math.round(10 * scaleFactor)),
                        borderRadius: `${rad * scaleFactor}px`,
                        background: "linear-gradient(145deg, #1e293b 0%, #090d16 100%)",
                        border: `${Math.max(1, Math.round(2 * scaleFactor))}px solid rgba(255,255,255,0.18)`,
                        boxShadow: st.shadow || `0 ${24 * scaleFactor}px ${56 * scaleFactor}px rgba(0,0,0,0.45)`,
                        position: "relative",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                        boxSizing: "border-box",
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          top: Math.max(6, Math.round(14 * scaleFactor)),
                          left: "50%",
                          transform: "translateX(-50%)",
                          width: "30%",
                          height: Math.max(5, Math.round(13 * scaleFactor)),
                          borderRadius: 99,
                          background: "#020617",
                          zIndex: 4,
                        }}
                      />
                      <img
                        src={assetFileUrl(layer.asset_id)}
                        alt={layer.name}
                        draggable={false}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: (st.objectFit as any) || "cover",
                          borderRadius: `${Math.max(6, rad - 8) * scaleFactor}px`,
                          pointerEvents: "none",
                        }}
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        borderRadius: `${rad * scaleFactor}px`,
                        overflow: "hidden",
                        boxShadow: st.shadow || (layer.layer_type === "image" ? `0 ${20 * scaleFactor}px ${56 * scaleFactor}px rgba(0,0,0,0.45)` : undefined),
                        border: isBrowser ? `${Math.max(1, scaleFactor)}px solid rgba(255,255,255,0.16)` : undefined,
                      }}
                    >
                      {isBrowser && <BrowserChrome scaleFactor={scaleFactor} title={st.frameTitle || layer.name} />}
                      <img
                        src={assetFileUrl(layer.asset_id)}
                        alt={layer.name}
                        draggable={false}
                        style={{
                          width: "100%",
                          height: "100%",
                          flex: 1,
                          objectFit: (st.objectFit as any) || (layer.layer_type === "logo" ? "contain" : "cover"),
                          pointerEvents: "none",
                        }}
                      />
                    </div>
                  )
                ) : (
                  <div style={{ width: "100%", height: "100%", border: "2px dashed #475569", display: "grid", placeItems: "center", color: "#94a3b8", fontSize: 11 }}>
                    No Image
                  </div>
                );
              } else if (layer.layer_type === "saas_widget") {
                const localTime = Math.max(0, sceneTime - layer.start_time);
                inner = (
                  <SaaSWidgetRenderer
                    style={st}
                    localTime={localTime}
                    scaleFactor={scaleFactor}
                    width={cs.width}
                    height={cs.height}
                  />
                );
              } else if (layer.layer_type === "video" || layer.layer_type === "screen_recording") {
                const framed = st.deviceFrame !== "none" && (st.deviceFrame === "browser" || layer.layer_type === "screen_recording");
                const rad = cs.borderRadius > 0 ? cs.borderRadius : framed ? 18 : 0;
                inner = layer.asset_id ? (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      borderRadius: `${rad * scaleFactor}px`,
                      overflow: "hidden",
                      boxShadow: st.shadow || `0 ${20 * scaleFactor}px ${56 * scaleFactor}px rgba(0,0,0,0.45)`,
                      border: framed ? `${Math.max(1, scaleFactor)}px solid rgba(255,255,255,0.16)` : undefined,
                    }}
                  >
                    {framed && <BrowserChrome scaleFactor={scaleFactor} title={st.frameTitle || layer.name} />}
                    <SyncedVideo
                      src={assetFileUrl(layer.asset_id)}
                      localTime={Math.max(0, sceneTime - layer.start_time)}
                      playing={playing}
                      objectFit={(st.objectFit as any) || "cover"}
                      borderRadiusPx={framed ? 0 : cs.borderRadius * scaleFactor}
                    />
                  </div>
                ) : (
                  <div style={{ width: "100%", height: "100%", border: "2px dashed #0d9488", display: "grid", placeItems: "center", color: "#5eead4", fontSize: 11 }}>
                    No Video
                  </div>
                );
              } else if (layer.layer_type === "highlight_box") {
                const color = st.borderColor || "#38bdf8";
                const bw = Math.max(1, (Number(st.borderWidth) || 4) * scaleFactor);
                const perim = 2 * (cs.width + cs.height) * scaleFactor;
                inner = (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      position: "relative",
                      backgroundColor: st.fill
                        ? `${st.fill}${Math.round((st.fillOpacity ?? 0.1) * 255).toString(16).padStart(2, "0")}`
                        : "transparent",
                      borderRadius: `${cs.borderRadius * scaleFactor}px`,
                      boxShadow: cs.glowIntensity > 0 ? `0 0 ${28 * cs.glowIntensity * scaleFactor}px ${color}` : undefined,
                    }}
                  >
                    <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
                      <rect
                        x={bw / 2}
                        y={bw / 2}
                        width={Math.max(1, cs.width * scaleFactor - bw)}
                        height={Math.max(1, cs.height * scaleFactor - bw)}
                        rx={cs.borderRadius * scaleFactor}
                        fill="none"
                        stroke={color}
                        strokeWidth={bw}
                        strokeDasharray={cs.drawProgress < 1 ? perim : undefined}
                        strokeDashoffset={cs.drawProgress < 1 ? perim * (1 - cs.drawProgress) : undefined}
                      />
                    </svg>
                  </div>
                );
              } else if (layer.layer_type === "arrow") {
                const color = st.strokeColor || st.fill || "#38bdf8";
                inner = (
                  <svg width="100%" height="100%" viewBox="0 0 200 60" preserveAspectRatio="none">
                    <line
                      x1="10"
                      y1="30"
                      x2={10 + 160 * cs.drawProgress}
                      y2="30"
                      stroke={color}
                      strokeWidth={Number(st.strokeWidth) || 6}
                      strokeLinecap="round"
                    />
                    {cs.drawProgress > 0.7 && <polygon points="165,12 195,30 165,48" fill={color} />}
                  </svg>
                );
              } else if (layer.layer_type === "line") {
                inner = (
                  <div
                    style={{
                      width: `${Math.round(cs.drawProgress * 100)}%`,
                      height: "100%",
                      backgroundColor: st.strokeColor || st.fill || "#38bdf8",
                      borderRadius: `${cs.borderRadius * scaleFactor}px`,
                    }}
                  />
                );
              } else if (layer.layer_type === "circle" || layer.layer_type === "ellipse") {
                inner = (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      backgroundColor: st.fill || "#6366f1",
                      border: st.borderWidth ? `${st.borderWidth * scaleFactor}px solid ${st.borderColor || "#fff"}` : undefined,
                      borderRadius: "50%",
                      boxShadow: st.shadow || undefined,
                    }}
                  />
                );
              } else {
                inner = (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      backgroundColor: st.fill || "#1e293b",
                      border: st.borderWidth ? `${st.borderWidth * scaleFactor}px solid ${st.borderColor || "#475569"}` : undefined,
                      borderRadius: `${cs.borderRadius * scaleFactor}px`,
                      boxShadow: st.shadow || (cs.glowIntensity > 0 ? `0 0 ${24 * scaleFactor}px ${st.borderColor || "#38bdf8"}` : undefined),
                      display: "grid",
                      placeItems: "center",
                      color: st.color || "#fff",
                      fontSize: 28 * scaleFactor,
                    }}
                  >
                    {layer.content}
                  </div>
                );
              }

              return (
                <div
                  key={layer.id}
                  style={baseStyle}
                  className={isSel ? "ed-layer-sel" : undefined}
                  onMouseDown={(e) => startDrag(e, layer, "move")}
                >
                  {inner}
                  {isSel && !layer.locked && (
                    <div
                      className="ed-handle"
                      style={{ right: -5, bottom: -5, cursor: "nwse-resize" }}
                      onMouseDown={(e) => startDrag(e, layer, "resize")}
                    />
                  )}
                </div>
              );
            })}

            {activeSub && (() => {
              const ss = parseJson<Record<string, any>>(activeSub.style_json, {});
              const bgCol = ss.backgroundColor || "rgba(9, 13, 22, 0.88)";
              const noBox = bgCol === "transparent";
              const words = (activeSub.text || "").trim().split(/\s+/).filter(Boolean);
              const subDur = Math.max(0.25, activeSub.end_time - activeSub.start_time);
              const prog = Math.max(0, Math.min(0.999, (projectTime - activeSub.start_time) / subDur));
              const activeIdx = Math.floor(prog * words.length);
              const chunkSize = 7;
              const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
              const chunk = words.slice(chunkStart, chunkStart + chunkSize);
              const localActive = activeIdx - chunkStart;
              const hiBg = ss.highlightColor || "#0d9488";
              const fs = (Number(ss.fontSize) || 36) * scaleFactor;
              return (
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: (Number(ss.bottom) || 54) * scaleFactor,
                    transform: "translateX(-50%)",
                    maxWidth: "84%",
                    padding: noBox ? `${4 * scaleFactor}px ${10 * scaleFactor}px` : `${11 * scaleFactor}px ${22 * scaleFactor}px`,
                    borderRadius: (Number(ss.borderRadius ?? 14)) * scaleFactor,
                    backgroundColor: bgCol,
                    border: noBox ? undefined : `${Math.max(1, scaleFactor)}px solid rgba(255,255,255,0.14)`,
                    boxShadow: noBox ? undefined : `0 ${10 * scaleFactor}px ${28 * scaleFactor}px rgba(0,0,0,0.42)`,
                    color: ss.color || "#f8fafc",
                    fontFamily: ss.fontFamily || "'Plus Jakarta Sans', 'Inter', sans-serif",
                    fontSize: fs,
                    fontWeight: ss.fontWeight || 700,
                    textAlign: "center",
                    lineHeight: 1.35,
                    textShadow: ss.textShadow ?? "0 2px 6px rgba(0,0,0,0.45)",
                    WebkitTextStroke: ss.outlineWidth ? `${Number(ss.outlineWidth) * scaleFactor}px ${ss.outlineColor || "#090d16"}` : undefined,
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: `${4 * scaleFactor}px ${9 * scaleFactor}px`,
                    pointerEvents: "none",
                    zIndex: 9960,
                  }}
                >
                  {chunk.map((w, wi) => {
                    const isCur = wi === localActive;
                    const isPast = wi < localActive;
                    return (
                      <span
                        key={`${chunkStart}-${wi}`}
                        style={{
                          display: "inline-block",
                          padding: isCur ? `${2 * scaleFactor}px ${9 * scaleFactor}px` : `${2 * scaleFactor}px 0`,
                          borderRadius: isCur ? `${8 * scaleFactor}px` : undefined,
                          backgroundColor: isCur ? hiBg : "transparent",
                          color: isCur ? "#ffffff" : ss.color || "#f8fafc",
                          opacity: isCur ? 1 : isPast ? 0.95 : 0.42,
                          transform: isCur ? "scale(1.06)" : "scale(1)",
                          transition: "opacity 0.1s ease, transform 0.1s ease",
                        }}
                      >
                        {w}
                      </span>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
