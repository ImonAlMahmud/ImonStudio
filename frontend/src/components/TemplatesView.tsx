import React, { useEffect, useMemo, useRef, useState } from "react";
import { Layers, Sparkles, Trash2, Play } from "lucide-react";
import { Project, Template, api } from "../lib/api";
import { TemplatePreviewModal } from "./TemplatePreviewModal";
import {
  EngineLayer,
  buildBackgroundCss,
  computeLayerState,
} from "../engine/animationEngine";

interface TemplateScene {
  name: string;
  duration_seconds?: number;
  transition?: string;
  background?: Record<string, any>;
  layers?: any[];
}

export const TemplateAnimatedPreview: React.FC<{
  tpl: Template;
  hovering: boolean;
  controlledTime?: number;
  height?: number;
}> = ({ tpl, hovering, controlledTime, height }) => {
  const scenes: TemplateScene[] = useMemo(() => {
    try {
      return JSON.parse(tpl.data_json || "{}").scenes || [];
    } catch {
      return [];
    }
  }, [tpl.data_json]);

  const totalDur = useMemo(
    () => Math.max(1, scenes.reduce((acc, s) => acc + (s.duration_seconds || 4), 0)),
    [scenes]
  );

  // When idle, show a settled frame (1.2s into scene 1) so typography & layout are crisp
  const [autoElapsed, setElapsed] = useState(1.2);
  const elapsed = controlledTime ?? autoElapsed;
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (controlledTime !== undefined) return;
    if (!hovering || scenes.length === 0) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setElapsed(Math.min(1.2, (scenes[0]?.duration_seconds || 4) * 0.5));
      return;
    }
    startRef.current = performance.now();
    const tick = (now: number) => {
      const sec = ((now - startRef.current) / 1000) % totalDur;
      setElapsed(sec);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [hovering, scenes, totalDur, controlledTime]);

  if (scenes.length === 0) {
    return (
      <div className="projectThumb" style={{ background: tpl.thumbnail_color }}>
        <div className="thumbMark"><Layers size={26} /></div>
        <span>{tpl.aspect_ratio} · 0 scenes</span>
      </div>
    );
  }

  // Find active scene at current elapsed time
  let acc = 0;
  let sceneIndex = 0;
  let sceneTime = elapsed;
  for (let i = 0; i < scenes.length; i++) {
    const d = scenes[i].duration_seconds || 4;
    if (elapsed >= acc && elapsed < acc + d) {
      sceneIndex = i;
      sceneTime = elapsed - acc;
      break;
    }
    acc += d;
  }
  const activeScene = scenes[sceneIndex] || scenes[0];
  const isPortrait = tpl.aspect_ratio === "9:16";
  const lw = isPortrait ? 1080 : 1920;
  const lh = isPortrait ? 1920 : 1080;

  // Render at fixed 320px logical width preview inside card thumb
  const previewH = height ?? 156;
  const previewW = Math.round((lw / lh) * previewH);
  const scale = previewW / lw;

  const layers = [...(activeScene.layers || [])].sort(
    (a, b) => (a.z_index ?? 0) - (b.z_index ?? 0)
  );

  return (
    <div
      className="projectThumb"
      style={{
        height: previewH,
        background: "#090b0f",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          width: previewW,
          height: previewH,
          background: buildBackgroundCss(activeScene.background),
          overflow: "hidden",
          boxShadow: "0 6px 24px rgba(0,0,0,0.45)",
          transition: "transform 0.25s ease",
          transform: hovering ? "scale(1.03)" : "scale(1)",
        }}
      >
        {layers.map((raw, idx) => {
          const engLayer: EngineLayer = {
            id: `${tpl.id}-${idx}`,
            name: raw.name || "Layer",
            layer_type: raw.layer_type || "text",
            content: raw.content || "",
            x: Number(raw.x ?? lw / 2),
            y: Number(raw.y ?? lh / 2),
            width: Number(raw.width ?? 600),
            height: Number(raw.height ?? 140),
            scale_x: 1,
            scale_y: 1,
            rotation: Number(raw.rotation ?? 0),
            opacity: 1,
            z_index: Number(raw.z_index ?? idx),
            start_time: Number(raw.start_time ?? 0),
            end_time: Number(raw.end_time ?? (activeScene.duration_seconds || 5)),
            visible: true,
            style: raw.style || {},
            animation: raw.animation || {},
            keyframes: raw.keyframes || [],
          };
          const cs = computeLayerState(engLayer, sceneTime);
          if (!cs.visibleAtTime || cs.opacity <= 0.01) return null;

          const st = engLayer.style;
          const base: React.CSSProperties = {
            position: "absolute",
            left: cs.x * scale,
            top: cs.y * scale,
            width: cs.width * scale,
            height: cs.height * scale,
            transform: `translate(-50%, -50%) rotate(${cs.rotation}deg) scale(${cs.scaleX}, ${cs.scaleY})`,
            opacity: cs.opacity,
            filter: cs.blur > 0 ? `blur(${cs.blur * scale}px)` : undefined,
            clipPath: cs.clipPath || undefined,
            zIndex: engLayer.z_index,
            display: "flex",
            alignItems: "center",
            justifyContent:
              st.textAlign === "left"
                ? "flex-start"
                : st.textAlign === "right"
                ? "flex-end"
                : "center",
            pointerEvents: "none",
          };

          if (engLayer.layer_type === "text" || engLayer.layer_type === "subtitle") {
            return (
              <div
                key={engLayer.id}
                style={{
                  ...base,
                  color: st.color || "#ffffff",
                  fontSize: Math.max(5, (Number(st.fontSize) || 56) * scale),
                  fontWeight: st.fontWeight || 700,
                  lineHeight: st.lineHeight || 1.15,
                  textAlign: st.textAlign || "center",
                  backgroundColor: st.backgroundColor || "transparent",
                  borderRadius: `${cs.borderRadius * scale}px`,
                  padding: st.padding ? `${st.padding * scale}px` : undefined,
                  whiteSpace: "pre-wrap",
                  overflow: "hidden",
                }}
              >
                {cs.revealChars !== null
                  ? engLayer.content.slice(0, cs.revealChars)
                  : engLayer.content}
              </div>
            );
          }

          if (engLayer.layer_type === "highlight_box") {
            return (
              <div
                key={engLayer.id}
                style={{
                  ...base,
                  border: `${Math.max(1, (Number(st.borderWidth) || 4) * scale)}px solid ${st.borderColor || "#38bdf8"}`,
                  borderRadius: `${cs.borderRadius * scale}px`,
                  boxShadow: cs.glowIntensity > 0 ? `0 0 ${14 * cs.glowIntensity}px ${st.borderColor || "#38bdf8"}` : undefined,
                  backgroundColor: "rgba(56,189,248,0.08)",
                }}
              />
            );
          }

          if (engLayer.layer_type === "circle" || engLayer.layer_type === "ellipse") {
            return (
              <div
                key={engLayer.id}
                style={{
                  ...base,
                  backgroundColor: st.fill || "#6366f1",
                  borderRadius: "50%",
                }}
              />
            );
          }

          if (engLayer.layer_type === "line" || engLayer.layer_type === "arrow") {
            return (
              <div
                key={engLayer.id}
                style={{
                  ...base,
                  backgroundColor: st.strokeColor || st.fill || "#38bdf8",
                  height: Math.max(2, cs.height * scale),
                }}
              />
            );
          }

          return (
            <div
              key={engLayer.id}
              style={{
                ...base,
                backgroundColor: st.fill || "#1e293b",
                border: st.borderWidth ? `1px solid ${st.borderColor || "#475569"}` : undefined,
                borderRadius: `${cs.borderRadius * scale}px`,
                boxShadow: st.shadow ? String(st.shadow).replace(/(\d+(?:\.\d+)?)px/g, (_m: string, n: string) => `${Number(n) * scale}px`) : undefined,
              }}
            >
              {engLayer.content && (
                <span style={{ fontSize: Math.max(5, 28 * scale), color: st.color || "#fff", whiteSpace: "nowrap" }}>
                  {engLayer.content}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Top-left live badge on hover */}
      {controlledTime === undefined && <div
        style={{
          position: "absolute",
          top: 8,
          left: 8,
          background: hovering ? "rgba(225,29,72,0.92)" : "rgba(15,23,42,0.75)",
          color: "#fff",
          fontSize: 9,
          fontWeight: 700,
          padding: "3px 7px",
          borderRadius: 99,
          display: "flex",
          alignItems: "center",
          gap: 4,
          letterSpacing: 0.4,
        }}
      >
        <Play size={8} fill="#fff" />
        {hovering ? `PREVIEW ${sceneIndex + 1}/${scenes.length}` : "HOVER TO PREVIEW"}
      </div>}

      <span
        style={{
          position: "absolute",
          bottom: 8,
          right: 10,
          fontSize: 9,
          color: "#e2e8f0",
          background: "rgba(0,0,0,0.55)",
          padding: "2px 6px",
          borderRadius: 4,
        }}
      >
        {tpl.aspect_ratio} · {scenes.length} scene(s)
      </span>

      {/* Animated playback progress bar */}
      {hovering && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            background: "rgba(255,255,255,0.2)",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${Math.min(100, (elapsed / totalDur) * 100)}%`,
              background: "linear-gradient(90deg, #e11d48, #38bdf8)",
            }}
          />
        </div>
      )}
    </div>
  );
};

export function templateMeta(tpl: Template): { look?: string; bgm_preset?: string; sfx_look?: string; premium?: boolean } {
  try {
    return JSON.parse(tpl.data_json || "{}").meta || {};
  } catch {
    return {};
  }
}

export const TemplatesView: React.FC<{ onApplied: (project: Project) => void }> = ({
  onApplied,
}) => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [category, setCategory] = useState("all");
  const [lookFilter, setLookFilter] = useState<"all" | "light" | "dark" | "classic">("all");
  const [previewTpl, setPreviewTpl] = useState<Template | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const load = async () => setTemplates(await api.templates());
  useEffect(() => {
    load();
  }, []);

  const categories = ["all", ...Array.from(new Set(templates.map((t) => t.category)))];
  const filtered = templates
    .filter((t) => category === "all" || t.category === category)
    .filter((t) => {
      const lk = templateMeta(t).look;
      return lookFilter === "all" || (lookFilter === "classic" ? !lk : lk === lookFilter);
    })
    .sort((a, b) => Number(!!templateMeta(b).premium) - Number(!!templateMeta(a).premium));

  const apply = async (tpl: Template) => {
    const name = prompt("Name for the new project:", `${tpl.name} Video`);
    if (name === null) return;
    setBusyId(tpl.id);
    try {
      const p = await api.applyTemplate(tpl.id, name);
      onApplied(p);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="pageHead">
        <div>
          <div className="eyebrow">REUSABLE BLUEPRINTS · LIVE ANIMATED PREVIEW</div>
          <h1>Template Library</h1>
          <p>Hover a card for a quick preview, or click it to watch the full template with background music and sound effects.</p>
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === "all" ? "All Categories" : c.replace("_", " ").toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      <div className="pillGroup" style={{ marginBottom: 18 }}>
        {([["all", "All looks"], ["light", "Aurora Light"], ["dark", "Cinematic Dark"], ["classic", "Classic"]] as const).map(([v, l]) => (
          <button key={v} className={lookFilter === v ? "pill on" : "pill"} onClick={() => setLookFilter(v)}>{l}</button>
        ))}
      </div>

      <div className="projectGrid">
        {filtered.map((tpl) => (
          <div
            className="projectCard"
            key={tpl.id}
            onMouseEnter={() => setHoveredId(tpl.id)}
            onMouseLeave={() => setHoveredId((cur) => (cur === tpl.id ? null : cur))}
          >
            <div style={{ cursor: "pointer" }} onClick={() => setPreviewTpl(tpl)} title="Click for full preview with sound">
              <TemplateAnimatedPreview tpl={tpl} hovering={hoveredId === tpl.id} />
            </div>
            <div className="projectInfo">
              <div className="projectMeta">
                <span>
                  {tpl.category.replace("_", " ").toUpperCase()}{" "}
                  {tpl.is_builtin ? "· BUILT-IN" : "· CUSTOM"}
                  {templateMeta(tpl).premium ? " · PREMIUM" : ""}
                </span>
                {!tpl.is_builtin && (
                  <button
                    className="iconBtn danger"
                    onClick={async () => {
                      if (!confirm(`Delete template "${tpl.name}"?`)) return;
                      await api.deleteTemplate(tpl.id);
                      load();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <h3>{tpl.name}</h3>
              <p style={{ lineHeight: 1.5, marginTop: 4 }}>{tpl.description}</p>
              <div className="projectFoot">
                <button className="textBtn" onClick={() => setPreviewTpl(tpl)}>▶ Preview with sound</button>
                <button
                  className="primary"
                  style={{ padding: "6px 12px", fontSize: 11 }}
                  disabled={busyId === tpl.id}
                  onClick={() => apply(tpl)}
                >
                  <Sparkles size={12} /> {busyId === tpl.id ? "Creating…" : "Use Template"}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {previewTpl && (
        <TemplatePreviewModal
          tpl={previewTpl}
          busy={busyId === previewTpl.id}
          onClose={() => setPreviewTpl(null)}
          onUse={() => {
            const t = previewTpl;
            setPreviewTpl(null);
            apply(t);
          }}
        />
      )}
    </div>
  );
};
