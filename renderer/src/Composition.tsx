import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig, Img, OffthreadVideo } from "remotion";
import {
  EngineLayer,
  computeLayerState,
  buildBackgroundCss,
  applyEasing,
} from "./animationEngine";
import { MeshBackground } from "./MeshBackground";
import { SaaSWidgetRenderer } from "./SaaSWidgetRenderer";

export interface ScenePayload {
  id: string;
  name: string;
  duration_seconds: number;
  start_offset: number;
  transition: string;
  transition_duration: number;
  background: Record<string, any>;
  layers: EngineLayer[];
}

export interface SubtitlePayload {
  id: string;
  text: string;
  start_time: number;
  end_time: number;
  animation: string;
  style: Record<string, any>;
}

export interface CompositionProps {
  project: {
    id: string;
    name: string;
    width: number;
    height: number;
    fps: number;
    total_duration: number;
  };
  scenes: ScenePayload[];
  subtitles: SubtitlePayload[];
}

function isDarkColor(c?: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum < 0.45;
}

const STUDIO_FONT = "'Plus Jakarta Sans', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif";

/**
 * Pure-CSS CPU-friendly studio atmosphere overlay (NO filter: blur() or backdrop-filter).
 * Adds subtle architectural grid + soft vignette for agency-grade visual depth.
 */
const StudioAtmosphere: React.FC<{ bg: Record<string, any>; scaleFactor: number }> = ({
  bg,
  scaleFactor,
}) => {
  if (bg?.studioOverlay === false) return null;
  const gridStep = Math.max(24, Math.round(56 * scaleFactor));
  // Premium default: grid is opt-in (bg.grid === true); mesh looks never draw it.
  const showGrid = bg?.grid === true && bg?.type !== "mesh";
  const showVignette = bg?.vignette !== false && bg?.type !== "mesh";

  return (
    <>
      {showGrid && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)",
            backgroundSize: `${gridStep}px ${gridStep}px`,
            pointerEvents: "none",
          }}
        />
      )}
      {showVignette && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse 85% 80% at 50% 45%, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.38) 100%)",
            pointerEvents: "none",
          }}
        />
      )}
    </>
  );
};

/**
 * Subtle macOS/Browser window header bar for screen recordings or framed product screenshots.
 */
const BrowserChrome: React.FC<{ scaleFactor: number; title?: string }> = ({ scaleFactor, title }) => {
  const barH = Math.max(20, Math.round(32 * scaleFactor));
  const dot = Math.max(6, Math.round(10 * scaleFactor));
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
        gap: Math.round(7 * scaleFactor),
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
            fontSize: Math.max(10, Math.round(12 * scaleFactor)),
            color: "rgba(226,232,240,0.65)",
            fontFamily: STUDIO_FONT,
            fontWeight: 500,
            letterSpacing: 0.3,
          }}
        >
          {title}
        </span>
      )}
    </div>
  );
};

const LayerRenderer: React.FC<{ layer: EngineLayer; sceneTime: number; scaleFactor: number }> = ({
  layer,
  sceneTime,
  scaleFactor,
}) => {
  const state = computeLayerState(layer, sceneTime);
  if (!state.visibleAtTime || state.opacity <= 0.001) return null;

  const st = layer.style || {};
  // CPU-optimization: avoid expensive filter: blur(>6px) in headless Chromium without GPU.
  const isSoftGlowCircle =
    (layer.layer_type === "circle" || layer.layer_type === "ellipse") && state.blur > 6;
  const safeBlurPx = !isSoftGlowCircle && state.blur > 0 ? Math.min(state.blur, 8) * scaleFactor : 0;

  const baseStyle: React.CSSProperties = {
    position: "absolute",
    left: state.x * scaleFactor,
    top: state.y * scaleFactor,
    width: state.width * scaleFactor,
    height: state.height * scaleFactor,
    transform: `translate(-50%, -50%) perspective(${state.perspective}px) rotateX(${state.rotateX}deg) rotateY(${state.rotateY}deg) rotate(${state.rotation}deg) scale(${state.scaleX}, ${state.scaleY})`,
    opacity: state.opacity,
    filter: safeBlurPx > 0 ? `blur(${safeBlurPx}px)` : undefined,
    clipPath: state.clipPath || undefined,
    zIndex: layer.z_index,
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    justifyContent:
      st.textAlign === "left"
        ? "flex-start"
        : st.textAlign === "right"
        ? "flex-end"
        : "center",
  };

  if (layer.layer_type === "text" || layer.layer_type === "subtitle") {
    const fontSize = (Number(st.fontSize) || 56) * scaleFactor;
    const rawSize = Number(st.fontSize) || 56;
    const displayed =
      state.revealChars !== null ? layer.content.slice(0, state.revealChars) : layer.content;

    // Subtle kinetic word stagger on large headlines when entrance preset is slideUp/fadeIn/popIn
    const entPreset = layer.animation?.entrance?.preset;
    const useKineticWords =
      state.revealChars === null &&
      st.kinetic !== false &&
      rawSize >= 54 &&
      !st.backgroundColor &&
      (entPreset === "slideUp" || entPreset === "fadeIn" || entPreset === "popIn") &&
      displayed.length > 0 &&
      displayed.length <= 120;

    const localTime = Math.max(0, sceneTime - layer.start_time - (layer.animation?.entrance?.delay ?? 0));
    const defaultLetterSpacing =
      st.letterSpacing !== undefined
        ? `${Number(st.letterSpacing) * scaleFactor}px`
        : rawSize >= 64
        ? `${-1.6 * scaleFactor}px`
        : undefined;

    const defaultShadow =
      st.textShadow ||
      (state.glowIntensity > 0
        ? `0 0 ${22 * scaleFactor}px ${st.color || "#38bdf8"}`
        : !st.backgroundColor && !isDarkColor(st.color)
        ? `0 ${Math.round(4 * scaleFactor)}px ${Math.round(18 * scaleFactor)}px rgba(0,0,0,0.35)`
        : undefined);

    const commonTextStyle: React.CSSProperties = {
      ...baseStyle,
      color: st.color || "#ffffff",
      fontFamily: st.fontFamily || STUDIO_FONT,
      fontSize,
      fontWeight: st.fontWeight || 700,
      lineHeight: st.lineHeight || 1.12,
      letterSpacing: defaultLetterSpacing,
      textAlign: st.textAlign || "center",
      backgroundColor: st.backgroundColor || "transparent",
      padding: st.padding ? `${Number(st.padding) * scaleFactor}px ${Number(st.padding) * 1.45 * scaleFactor}px` : undefined,
      borderRadius: `${state.borderRadius * scaleFactor}px`,
      border: st.borderWidth ? `${Number(st.borderWidth) * scaleFactor}px solid ${st.borderColor || "rgba(255,255,255,0.16)"}` : undefined,
      boxShadow: st.backgroundColor
        ? st.shadow || `0 ${10 * scaleFactor}px ${28 * scaleFactor}px rgba(0,0,0,0.32)`
        : undefined,
      textShadow: defaultShadow,
      WebkitTextStroke: st.outlineWidth ? `${Number(st.outlineWidth) * scaleFactor}px ${st.outlineColor || "#000"}` : undefined,
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
    };

    if (st.deviceFrame === "terminal" || st.codeTheme === "terminal") {
      const termLines = displayed.split("\n");
      const termRad = state.borderRadius > 0 ? state.borderRadius : 18;
      const renderToks = (line: string) =>
        line.split(/(\s+)/).map((tok, ti) => {
          let c = "#e2e8f0";
          if (/^(GET|POST|PUT|DELETE|Accept:|curl|npx|npm)$/i.test(tok)) c = "#38bdf8";
          else if (/^(\/[\w.\-/]+|https?:\/\/\S+)$/.test(tok)) c = "#c084fc";
          else if (/^(200|OK|READY|PASS|TRUE|✓)$/i.test(tok)) c = "#34d399";
          else if (/^(→|=>|\+|->)$/.test(tok)) c = "#64748b";
          else if (/^(OpenAPI|Schema\.org|text\/markdown)$/i.test(tok)) c = "#fbbf24";
          return <span key={ti} style={{ color: c }}>{tok}</span>;
        });
      return (
        <div
          style={{
            ...baseStyle,
            flexDirection: "column",
            alignItems: "stretch",
            justifyContent: "flex-start",
            background: "linear-gradient(180deg, #0b1120 0%, #070b14 100%)",
            borderRadius: `${termRad * scaleFactor}px`,
            border: `${Math.max(1, scaleFactor)}px solid rgba(56,189,248,0.28)`,
            boxShadow: st.shadow || `0 ${24 * scaleFactor}px ${60 * scaleFactor}px rgba(0,0,0,0.55)`,
            overflow: "hidden",
          }}
        >
          <BrowserChrome scaleFactor={scaleFactor} title={st.frameTitle || layer.name} />
          <div
            style={{
              flex: 1,
              padding: `${Math.round(22 * scaleFactor)}px ${Math.round(26 * scaleFactor)}px`,
              fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace",
              fontSize,
              lineHeight: 1.65,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: Math.round(6 * scaleFactor),
              textAlign: "left",
            }}
          >
            {termLines.map((line, li) => {
              const lineStart = li * 0.55;
              const lineP = Math.max(0, Math.min(1, (localTime - lineStart) / 0.45));
              if (lineP <= 0.01) return null;
              const chars = Math.max(1, Math.round(line.length * lineP));
              const shownLine = line.slice(0, chars);
              const isTyping = lineP < 1;
              return (
                <div key={li} style={{ display: "flex", alignItems: "baseline", gap: Math.round(10 * scaleFactor), whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  <span style={{ color: "#475569", fontSize: fontSize * 0.85 }}>$</span>
                  <span>
                    {renderToks(shownLine)}
                    {isTyping && <span style={{ color: "#38bdf8", marginLeft: 2 * scaleFactor }}>▌</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (useKineticWords && (rawSize >= 44 || st.kineticWords === true)) {
      const lines = displayed.split("\n");
      let wordIndex = 0;
      return (
        <div
          style={{
            ...commonTextStyle,
            flexDirection: "column",
            alignItems:
              st.textAlign === "left"
                ? "flex-start"
                : st.textAlign === "right"
                ? "flex-end"
                : "center",
          }}
        >
          {lines.map((line, li) => {
            const words = line.split(" ");
            return (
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
                  gap: `0 ${Math.round(fontSize * 0.25)}px`,
                }}
              >
                {words.map((w, wi) => {
                  const idx = wordIndex++;
                  const wStart = idx * 0.055;
                  const wRaw = Math.max(0, Math.min(1, (localTime - wStart) / 0.36));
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
            );
          })}
        </div>
      );
    }

    return <div style={commonTextStyle}>{displayed}</div>;
  }

  if (layer.layer_type === "image" || layer.layer_type === "logo") {
    if (!layer.asset_url) return null;
    const isPhone = st.deviceFrame === "phone" || st.deviceFrame === "mobile";
    const framed = st.deviceFrame === "browser" || st.deviceFrame === "mac";
    const radius = state.borderRadius > 0 ? state.borderRadius : isPhone ? 34 : framed ? 16 : 0;
    if (isPhone) {
      return (
        <div
          style={{
            ...baseStyle,
            padding: Math.max(4, Math.round(10 * scaleFactor)),
            borderRadius: `${radius * scaleFactor}px`,
            background: "linear-gradient(145deg, #1e293b 0%, #090d16 100%)",
            border: `${Math.max(1, Math.round(2 * scaleFactor))}px solid rgba(255,255,255,0.18)`,
            boxShadow: st.shadow || `0 ${24 * scaleFactor}px ${56 * scaleFactor}px rgba(0,0,0,0.45)`,
            overflow: "hidden",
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
          <Img
            src={layer.asset_url}
            style={{
              width: "100%",
              height: "100%",
              objectFit: (st.objectFit as any) || "cover",
              borderRadius: `${Math.max(6, radius - 8) * scaleFactor}px`,
            }}
          />
        </div>
      );
    }
    return (
      <div
        style={{
          ...baseStyle,
          flexDirection: "column",
          borderRadius: `${radius * scaleFactor}px`,
          overflow: "hidden",
          boxShadow:
            st.shadow ||
            (layer.layer_type === "image"
              ? `0 ${20 * scaleFactor}px ${56 * scaleFactor}px rgba(0,0,0,0.45)`
              : undefined),
          border:
            st.borderWidth
              ? `${Number(st.borderWidth) * scaleFactor}px solid ${st.borderColor || "rgba(255,255,255,0.14)"}`
              : framed
              ? `${Math.max(1, scaleFactor)}px solid rgba(255,255,255,0.14)`
              : undefined,
        }}
      >
        {framed && <BrowserChrome scaleFactor={scaleFactor} title={st.frameTitle || layer.name} />}
        <Img
          src={layer.asset_url}
          style={{
            width: "100%",
            height: framed ? "calc(100% - 32px)" : "100%",
            flex: 1,
            objectFit: (st.objectFit as any) || (layer.layer_type === "logo" ? "contain" : "cover"),
          }}
        />
      </div>
    );
  }

  if (layer.layer_type === "saas_widget") {
    const localTime = Math.max(0, sceneTime - layer.start_time);
    return (
      <div style={baseStyle}>
        <SaaSWidgetRenderer
          style={st}
          localTime={localTime}
          scaleFactor={scaleFactor}
          width={state.width}
          height={state.height}
        />
      </div>
    );
  }

  if (layer.layer_type === "video" || layer.layer_type === "screen_recording") {
    if (!layer.asset_url) return null;
    const framed = st.deviceFrame !== "none" && (st.deviceFrame === "browser" || layer.layer_type === "screen_recording");
    const radius = state.borderRadius > 0 ? state.borderRadius : framed ? 18 : 0;
    return (
      <div
        style={{
          ...baseStyle,
          flexDirection: "column",
          borderRadius: `${radius * scaleFactor}px`,
          overflow: "hidden",
          boxShadow: st.shadow || `0 ${24 * scaleFactor}px ${64 * scaleFactor}px rgba(0,0,0,0.5)`,
          border: st.borderWidth
            ? `${Number(st.borderWidth) * scaleFactor}px solid ${st.borderColor || "#334155"}`
            : `${Math.max(1, scaleFactor)}px solid rgba(255,255,255,0.14)`,
        }}
      >
        {framed && <BrowserChrome scaleFactor={scaleFactor} title={st.frameTitle || layer.name} />}
        <OffthreadVideo
          src={layer.asset_url}
          style={{ width: "100%", height: "100%", flex: 1, objectFit: (st.objectFit as any) || "cover" }}
        />
      </div>
    );
  }

  if (layer.layer_type === "highlight_box") {
    const color = st.borderColor || "#38bdf8";
    const bw = (Number(st.borderWidth) || 4) * scaleFactor;
    const perim = 2 * ((state.width + state.height) * scaleFactor);
    const dashOffset = perim * (1 - state.drawProgress);
    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: st.fill
            ? `${st.fill}${Math.round((st.fillOpacity ?? 0.1) * 255)
                .toString(16)
                .padStart(2, "0")}`
            : "transparent",
          borderRadius: `${state.borderRadius * scaleFactor}px`,
          boxShadow:
            state.glowIntensity > 0
              ? `0 0 ${24 * state.glowIntensity * scaleFactor}px ${color}`
              : undefined,
        }}
      >
        <svg
          width="100%"
          height="100%"
          style={{ position: "absolute", inset: 0, overflow: "visible" }}
        >
          <rect
            x={bw / 2}
            y={bw / 2}
            width={Math.max(1, state.width * scaleFactor - bw)}
            height={Math.max(1, state.height * scaleFactor - bw)}
            rx={state.borderRadius * scaleFactor}
            fill="none"
            stroke={color}
            strokeWidth={bw}
            strokeDasharray={state.drawProgress < 1 ? perim : undefined}
            strokeDashoffset={state.drawProgress < 1 ? dashOffset : undefined}
          />
        </svg>
      </div>
    );
  }

  if (layer.layer_type === "arrow") {
    const color = st.strokeColor || st.fill || "#38bdf8";
    const sw = (Number(st.strokeWidth) || 6) * scaleFactor;
    return (
      <div style={baseStyle}>
        <svg width="100%" height="100%" viewBox="0 0 200 60" preserveAspectRatio="none">
          <line
            x1="10"
            y1="30"
            x2={10 + 160 * state.drawProgress}
            y2="30"
            stroke={color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          {state.drawProgress > 0.7 && (
            <polygon points="165,12 195,30 165,48" fill={color} />
          )}
        </svg>
      </div>
    );
  }

  if (layer.layer_type === "line") {
    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: st.strokeColor || st.fill || "#38bdf8",
          borderRadius: `${Math.max(2, state.borderRadius) * scaleFactor}px`,
          width: state.width * scaleFactor * state.drawProgress,
        }}
      />
    );
  }

  if (layer.layer_type === "circle" || layer.layer_type === "ellipse") {
    const fill = st.fill || "#6366f1";
    // CPU-fast radial gradient replacement for blurred glow circles (10x faster than filter: blur(60px))
    if (isSoftGlowCircle) {
      return (
        <div
          style={{
            ...baseStyle,
            opacity: state.opacity * (Number(st.opacity) || 0.35),
            background: `radial-gradient(circle, ${fill} 0%, transparent 70%)`,
            borderRadius: "50%",
            pointerEvents: "none",
          }}
        />
      );
    }
    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: fill,
          border: st.borderWidth ? `${Number(st.borderWidth) * scaleFactor}px solid ${st.borderColor || "#fff"}` : undefined,
          borderRadius: "50%",
          boxShadow: st.shadow || undefined,
        }}
      />
    );
  }

  // Default: rectangle / card / shape
  return (
    <div
      style={{
        ...baseStyle,
        backgroundColor: st.fill || "#1e293b",
        border: st.borderWidth
          ? `${Number(st.borderWidth) * scaleFactor}px solid ${st.borderColor || "#475569"}`
          : "1px solid rgba(255,255,255,0.08)",
        borderRadius: `${state.borderRadius * scaleFactor}px`,
        boxShadow:
          st.shadow ||
          (state.glowIntensity > 0
            ? `0 0 ${24 * scaleFactor}px ${st.borderColor || "#38bdf8"}`
            : `0 ${16 * scaleFactor}px ${44 * scaleFactor}px rgba(0,0,0,0.35)`),
      }}
    >
      {layer.content && (
        <span style={{ color: st.color || "#fff", fontSize: 28 * scaleFactor, fontFamily: STUDIO_FONT }}>
          {layer.content}
        </span>
      )}
    </div>
  );
};

const SceneCanvas: React.FC<{
  scene: ScenePayload;
  sceneTime: number;
  scaleFactor: number;
  style?: React.CSSProperties;
}> = ({ scene, sceneTime, scaleFactor, style }) => {
  const sortedLayers = [...scene.layers].sort((a, b) => a.z_index - b.z_index);
  return (
    <AbsoluteFill
      style={{
        background: scene.background?.type === "mesh" ? "#f5f7ff" : buildBackgroundCss(scene.background),
        overflow: "hidden",
        ...style,
      }}
    >
      {scene.background?.type === "mesh" && (
        <MeshBackground bg={scene.background} time={sceneTime + scene.start_offset} scale={scaleFactor} />
      )}
      <StudioAtmosphere bg={scene.background || {}} scaleFactor={scaleFactor} />
      {sortedLayers.map((layer) => (
        <LayerRenderer
          key={layer.id}
          layer={layer}
          sceneTime={sceneTime}
          scaleFactor={scaleFactor}
        />
      ))}
    </AbsoluteFill>
  );
};

export const ProductVideoComposition: React.FC<CompositionProps> = ({
  project,
  scenes,
  subtitles,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const currentTime = frame / fps;

  // Logical coordinate system matches the editor canvas (1920 base for landscape, 1080 for portrait)
  const logicalWidth = height > width ? 1080 : 1920;
  const scaleFactor = width / logicalWidth;

  let activeIdx = scenes.findIndex(
    (s) =>
      currentTime >= s.start_offset &&
      currentTime < s.start_offset + s.duration_seconds
  );
  if (activeIdx === -1) activeIdx = scenes.length - 1;
  const activeScene = scenes[activeIdx];
  const prevScene = activeIdx > 0 ? scenes[activeIdx - 1] : null;

  const activeSub = subtitles.find(
    (sub) => currentTime >= sub.start_time && currentTime <= sub.end_time
  );

  if (!activeScene) {
    return <AbsoluteFill style={{ backgroundColor: "#090d16" }} />;
  }

  const sceneTime = Math.max(0, currentTime - activeScene.start_offset);
  const trDur = Math.max(0.6, activeScene.transition_duration || 0.65);
  const rawProgress = Math.min(1, sceneTime / trDur);
  const enterProgress = applyEasing(rawProgress, "easeInOut");
  const isTransitioning =
    rawProgress < 1 && activeScene.transition && activeScene.transition !== "none";

  let inStyle: React.CSSProperties = {};
  let outStyle: React.CSSProperties = {};
  let showPrev = false;

  if (isTransitioning) {
    switch (activeScene.transition) {
      case "fade":
      case "crossfade":
        showPrev = Boolean(prevScene);
        inStyle = { opacity: enterProgress };
        outStyle = { opacity: 1 - enterProgress };
        break;
      case "dipToBlack":
        showPrev = Boolean(prevScene) && rawProgress < 0.5;
        inStyle = { opacity: rawProgress >= 0.5 ? (rawProgress - 0.5) * 2 : 0 };
        outStyle = { opacity: rawProgress < 0.5 ? 1 - rawProgress * 2 : 0 };
        break;
      case "slide":
        showPrev = Boolean(prevScene);
        inStyle = {
          transform: `translateX(${(1 - enterProgress) * 100}%)`,
          boxShadow: `-24px 0 60px rgba(0,0,0,0.28)`,
        };
        outStyle = {
          transform: `translateX(${-enterProgress * 28}%)`,
          opacity: 1 - enterProgress * 0.45,
        };
        break;
      case "push":
        showPrev = Boolean(prevScene);
        inStyle = { transform: `translateX(${(1 - enterProgress) * 100}%)` };
        outStyle = { transform: `translateX(${-enterProgress * 100}%)` };
        break;
      case "wipe":
        showPrev = Boolean(prevScene);
        inStyle = { clipPath: `inset(0 ${(1 - enterProgress) * 100}% 0 0)` };
        outStyle = {
          opacity: 1 - enterProgress * 0.65,
          transform: `scale(${1 - 0.03 * enterProgress})`,
        };
        break;
      case "zoom":
        showPrev = Boolean(prevScene);
        inStyle = {
          opacity: enterProgress,
          transform: `scale(${0.92 + 0.08 * enterProgress})`,
        };
        outStyle = {
          opacity: 1 - enterProgress,
          transform: `scale(${1 + 0.06 * enterProgress})`,
        };
        break;
      case "blur":
        showPrev = Boolean(prevScene);
        inStyle = {
          opacity: enterProgress,
          transform: `scale(${1.04 - 0.04 * enterProgress})`,
        };
        outStyle = { opacity: 1 - enterProgress };
        break;
      default:
        break;
    }
  }

  // Smooth subtitle entrance
  let subOpacity = 1;
  let subLift = 0;
  if (activeSub) {
    const subIn = Math.min(1, (currentTime - activeSub.start_time) / 0.18);
    const subOut = Math.min(1, (activeSub.end_time - currentTime) / 0.15);
    const subEase = applyEasing(Math.min(subIn, subOut), "easeOut");
    subOpacity = subEase;
    subLift = (1 - applyEasing(subIn, "easeOut")) * 12 * scaleFactor;
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#04070d", overflow: "hidden" }}>
      {showPrev && prevScene && (
        <SceneCanvas
          scene={prevScene}
          sceneTime={prevScene.duration_seconds}
          scaleFactor={scaleFactor}
          style={outStyle}
        />
      )}

      <SceneCanvas
        scene={activeScene}
        sceneTime={sceneTime}
        scaleFactor={scaleFactor}
        style={inStyle}
      />

      {activeSub && (() => {
        const subBg = activeSub.style?.backgroundColor || "rgba(9, 13, 22, 0.88)";
        const noBox = subBg === "transparent";
        const words = (activeSub.text || "").trim().split(/\s+/).filter(Boolean);
        const subDur = Math.max(0.25, activeSub.end_time - activeSub.start_time);
        const prog = Math.max(0, Math.min(0.999, (currentTime - activeSub.start_time) / subDur));
        const activeIdx = Math.floor(prog * words.length);
        const chunkSize = 7;
        const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
        const chunk = words.slice(chunkStart, chunkStart + chunkSize);
        const localActive = activeIdx - chunkStart;
        const hiBg = activeSub.style?.highlightColor || "#0d9488";
        return (
          <div
            style={{
              position: "absolute",
              left: "50%",
              bottom: (Number(activeSub.style?.bottom) || 54) * scaleFactor,
              transform: `translate(-50%, ${subLift}px)`,
              opacity: subOpacity,
              maxWidth: "84%",
              padding: noBox ? `${4 * scaleFactor}px ${10 * scaleFactor}px` : `${12 * scaleFactor}px ${24 * scaleFactor}px`,
              borderRadius: (Number(activeSub.style?.borderRadius ?? 14)) * scaleFactor,
              backgroundColor: subBg,
              border: noBox ? undefined : `${Math.max(1, scaleFactor)}px solid rgba(255, 255, 255, 0.14)`,
              boxShadow: noBox ? undefined : `0 ${12 * scaleFactor}px ${32 * scaleFactor}px rgba(0, 0, 0, 0.45)`,
              color: activeSub.style?.color || "#f8fafc",
              fontFamily: activeSub.style?.fontFamily || STUDIO_FONT,
              fontSize: (Number(activeSub.style?.fontSize) || 36) * scaleFactor,
              fontWeight: activeSub.style?.fontWeight || 700,
              textAlign: "center",
              lineHeight: 1.35,
              letterSpacing: -0.2 * scaleFactor,
              textShadow: activeSub.style?.textShadow ?? "0 2px 6px rgba(0,0,0,0.45)",
              WebkitTextStroke: activeSub.style?.outlineWidth
                ? `${Number(activeSub.style.outlineWidth) * scaleFactor}px ${activeSub.style.outlineColor || "#090d16"}`
                : undefined,
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              alignItems: "center",
              gap: `${4 * scaleFactor}px ${10 * scaleFactor}px`,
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
                    padding: isCur ? `${2 * scaleFactor}px ${10 * scaleFactor}px` : `${2 * scaleFactor}px 0`,
                    borderRadius: isCur ? `${8 * scaleFactor}px` : undefined,
                    backgroundColor: isCur ? hiBg : "transparent",
                    color: isCur ? "#ffffff" : activeSub.style?.color || "#f8fafc",
                    opacity: isCur ? 1 : isPast ? 0.95 : 0.42,
                    transform: isCur ? "scale(1.06)" : "scale(1)",
                  }}
                >
                  {w}
                </span>
              );
            })}
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};
