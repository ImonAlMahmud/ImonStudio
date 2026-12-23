import React, { useState } from "react";
import { Plus, Trash2, Sparkles, Diamond } from "lucide-react";
import { Layer, Scene, Keyframe } from "../lib/api";

interface Props {
  scene: Scene | null;
  layer: Layer | null;
  sceneTime: number;
  onUpdateLayerLocal: (id: string, patch: Partial<Layer>) => void;
  onCommitLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateScene: (id: string, patch: Partial<Scene>) => void;
  onAddKeyframe: (layerId: string, property: string, value: number, easing: string) => void;
  onDeleteKeyframe: (kfId: string) => void;
  onSeek: (t: number) => void;
  onOpenAiImprove?: () => void;
}

const ENTRANCE_PRESETS = ["none", "fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "zoomIn", "angleZoomIn", "morphIn", "popIn", "bounceIn", "scaleUp", "typewriter", "textReveal", "maskReveal", "drawOn", "animatedBorder"];
const EXIT_PRESETS = ["none", "fadeOut", "slideOut", "zoomOut", "scaleDown"];
const EMPHASIS_PRESETS = ["none", "pulse", "shake", "bounce", "glow", "flash", "floating", "attentionHighlight"];
const ADVANCED_PRESETS = ["none", "angleZoom", "focusZoom", "morphPulse", "kenBurns", "parallax", "cameraZoom", "drawOn", "animatedBorder"];
const EASINGS = ["linear", "easeIn", "easeOut", "easeInOut", "cubicBezier"];
const KF_PROPS = [
  { id: "x", label: "Position X" },
  { id: "y", label: "Position Y" },
  { id: "scale_x", label: "Scale X" },
  { id: "scale_y", label: "Scale Y" },
  { id: "rotation", label: "Rotation" },
  { id: "opacity", label: "Opacity" },
  { id: "width", label: "Width" },
  { id: "height", label: "Height" },
  { id: "blur", label: "Blur" },
  { id: "border_radius", label: "Border Radius" },
];

function parseJson<T>(s: string | undefined, fb: T): T {
  try {
    return s ? JSON.parse(s) : fb;
  } catch {
    return fb;
  }
}

export const Inspector: React.FC<Props> = ({
  scene,
  layer,
  sceneTime,
  onUpdateLayerLocal,
  onCommitLayer,
  onUpdateScene,
  onAddKeyframe,
  onDeleteKeyframe,
  onSeek,
  onOpenAiImprove,
}) => {
  const [kfProp, setKfProp] = useState("opacity");
  const [kfEasing, setKfEasing] = useState("easeInOut");

  if (!scene) {
    return (
      <aside className="ed-right">
        <div className="ed-panel-head">Inspector</div>
        <div className="ed-panel-scroll" style={{ color: "#64748b" }}>Select a scene to inspect properties.</div>
      </aside>
    );
  }

  // Scene Inspector when no layer selected
  if (!layer) {
    const bg = parseJson<Record<string, any>>(scene.background_json, {
      type: "gradient", color1: "#0f172a", color2: "#1e293b", angle: 135,
    });
    const setBg = (patch: Record<string, any>) => {
      onUpdateScene(scene.id, { background_json: JSON.stringify({ ...bg, ...patch }) });
    };
    return (
      <aside className="ed-right">
        <div className="ed-panel-head">
          <span>Scene Properties</span>
          {onOpenAiImprove && (
            <button className="ed-ai-pill" onClick={onOpenAiImprove} title="Improve visuals with AI">
              <Sparkles size={11} /> AI Improve
            </button>
          )}
        </div>
        <div className="ed-panel-scroll">
          <div className="ed-sec">
            <div className="ed-sec-title">General</div>
            <div className="ed-field">
              <label>Scene Name</label>
              <input className="ed-input" value={scene.name} onChange={(e) => onUpdateScene(scene.id, { name: e.target.value })} />
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Type</label>
                <select className="ed-select" value={scene.scene_type} onChange={(e) => onUpdateScene(scene.id, { scene_type: e.target.value })}>
                  {["hook", "intro", "feature", "demo", "comparison", "security", "pricing", "outro", "custom"].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="ed-field">
                <label>Duration (s)</label>
                <input
                  className="ed-input"
                  type="number"
                  min={0.5}
                  max={300}
                  step={0.5}
                  value={scene.duration_seconds}
                  onChange={(e) => onUpdateScene(scene.id, { duration_seconds: Math.max(0.5, Number(e.target.value)) })}
                />
              </div>
            </div>
          </div>

          <div className="ed-sec">
            <div className="ed-sec-title">Transition</div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Preset</label>
                <select className="ed-select" value={scene.transition} onChange={(e) => onUpdateScene(scene.id, { transition: e.target.value })}>
                  {["fade", "crossfade", "slide", "wipe", "zoom", "blur", "push", "dipToBlack", "none"].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="ed-field">
                <label>Duration (s)</label>
                <input
                  className="ed-input"
                  type="number"
                  min={0}
                  max={4}
                  step={0.1}
                  value={scene.transition_duration ?? 0.5}
                  onChange={(e) => onUpdateScene(scene.id, { transition_duration: Math.max(0, Number(e.target.value)) })}
                />
              </div>
            </div>
          </div>

          <div className="ed-sec">
            <div className="ed-sec-title">Background</div>
            <div className="ed-field">
              <label>Mode</label>
              <select
                className="ed-select"
                value={bg.type || "gradient"}
                onChange={(e) => {
                  const t = e.target.value;
                  if (t === "mesh") {
                    setBg({ type: "mesh", look: bg.look || "light", accent: bg.accent || "indigo" });
                  } else {
                    setBg({ type: t });
                  }
                }}
              >
                <option value="mesh">Animated Mesh (Premium)</option>
                <option value="gradient">Linear Gradient</option>
                <option value="solid">Solid Color</option>
              </select>
            </div>
            {bg.type === "mesh" ? (
              <>
                <div className="ed-field">
                  <label>Look</label>
                  <div className="ed-look-toggle">
                    <button
                      type="button"
                      className={`ed-look-btn ${(bg.look || "light") === "light" ? "active" : ""}`}
                      onClick={() => setBg({ look: "light" })}
                    >
                      Aurora Light
                    </button>
                    <button
                      type="button"
                      className={`ed-look-btn ${bg.look === "dark" ? "active" : ""}`}
                      onClick={() => setBg({ look: "dark" })}
                    >
                      Cinematic Dark
                    </button>
                  </div>
                </div>
                <div className="ed-field">
                  <label>Accent Glow</label>
                  <div className="ed-accent-dots">
                    {([
                      ["indigo", "#6366f1"],
                      ["sky", "#38bdf8"],
                      ["pink", "#ec4899"],
                      ["teal", "#14b8a6"],
                      ["orange", "#f97316"],
                    ] as const).map(([id, hex]) => (
                      <button
                        key={id}
                        type="button"
                        className={`ed-accent-dot ${(bg.accent || "indigo") === id ? "active" : ""}`}
                        style={{ background: hex }}
                        title={id}
                        onClick={() => setBg({ accent: id })}
                      />
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="ed-field-row">
                  <div className="ed-field">
                    <label>Color 1</label>
                    <input className="ed-input" type="color" value={bg.color1 || "#0f172a"} onChange={(e) => setBg({ color1: e.target.value })} />
                  </div>
                  {bg.type !== "solid" && (
                    <div className="ed-field">
                      <label>Color 2</label>
                      <input className="ed-input" type="color" value={bg.color2 || "#1e293b"} onChange={(e) => setBg({ color2: e.target.value })} />
                    </div>
                  )}
                </div>
                {bg.type !== "solid" && (
                  <div className="ed-field">
                    <label>Angle ({bg.angle ?? 135}°)</label>
                    <input className="ed-input" type="range" min={0} max={360} value={bg.angle ?? 135} onChange={(e) => setBg({ angle: Number(e.target.value) })} />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="ed-sec">
            <div className="ed-sec-title">Narration & Notes</div>
            <div className="ed-field">
              <label>Voiceover Script</label>
              <textarea className="ed-textarea" rows={3} value={scene.narration} onChange={(e) => onUpdateScene(scene.id, { narration: e.target.value })} />
            </div>
            <div className="ed-field">
              <label>Internal Notes</label>
              <textarea className="ed-textarea" rows={2} value={scene.notes || ""} onChange={(e) => onUpdateScene(scene.id, { notes: e.target.value })} />
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // Layer Inspector
  const style = parseJson<Record<string, any>>(layer.style_json, {});
  const anim = parseJson<Record<string, any>>(layer.animation_json, {});

  const setStyle = (patch: Record<string, any>) => {
    const next = JSON.stringify({ ...style, ...patch });
    onUpdateLayerLocal(layer.id, { style_json: next });
    onCommitLayer(layer.id, { style_json: next });
  };

  const setAnim = (slot: "entrance" | "exit" | "emphasis" | "advanced", patch: Record<string, any>) => {
    const next = JSON.stringify({ ...anim, [slot]: { ...(anim[slot] || {}), ...patch } });
    onUpdateLayerLocal(layer.id, { animation_json: next });
    onCommitLayer(layer.id, { animation_json: next });
  };

  const getCurrentPropValue = (prop: string): number => {
    if (prop === "border_radius") return Number(style.borderRadius ?? 0);
    if (prop === "blur") return Number(style.blur ?? 0);
    return Number((layer as any)[prop] ?? 0);
  };

  const numField = (label: string, key: keyof Layer, step = 1) => (
    <div className="ed-field">
      <label>{label}</label>
      <input
        className="ed-input"
        type="number"
        step={step}
        value={Number(layer[key] ?? 0)}
        onChange={(e) => {
          const val = Number(e.target.value);
          onUpdateLayerLocal(layer.id, { [key]: val });
          onCommitLayer(layer.id, { [key]: val });
        }}
      />
    </div>
  );

  return (
    <aside className="ed-right">
      <div className="ed-panel-head">
        <span>{layer.layer_type.replace("_", " ")}</span>
        <span style={{ color: "#38bdf8", fontSize: 9 }}>#{layer.z_index}</span>
      </div>
      <div className="ed-panel-scroll">
        <div className="ed-sec">
          <div className="ed-sec-title">Layer</div>
          <div className="ed-field">
            <label>Name</label>
            <input
              className="ed-input"
              value={layer.name}
              onChange={(e) => {
                onUpdateLayerLocal(layer.id, { name: e.target.value });
                onCommitLayer(layer.id, { name: e.target.value });
              }}
            />
          </div>
          <div className="ed-field-row">
            {numField("Start (s)", "start_time", 0.1)}
            {numField("End (s)", "end_time", 0.1)}
          </div>
        </div>

        <div className="ed-sec">
          <div className="ed-sec-title">Transform</div>
          <div className="ed-field-row">
            {numField("X", "x", 5)}
            {numField("Y", "y", 5)}
          </div>
          <div className="ed-field-row">
            {numField("Width", "width", 5)}
            {numField("Height", "height", 5)}
          </div>
          <div className="ed-field-row">
            {numField("Scale X", "scale_x", 0.05)}
            {numField("Scale Y", "scale_y", 0.05)}
          </div>
          <div className="ed-field-row">
            {numField("Rotate (°)", "rotation", 1)}
            <div className="ed-field">
              <label>Opacity ({Math.round(layer.opacity * 100)}%)</label>
              <input
                className="ed-input"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={layer.opacity}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateLayerLocal(layer.id, { opacity: v });
                  onCommitLayer(layer.id, { opacity: v });
                }}
              />
            </div>
          </div>
          {(layer.layer_type === "image" || layer.layer_type === "video" || layer.layer_type === "screen_recording" || layer.layer_type === "text") && (
            <div className="ed-field">
              <label>Device / Code Mockup</label>
              <select
                className="ed-select"
                value={style.deviceFrame || (style.codeTheme === "terminal" ? "terminal" : "none")}
                onChange={(e) => setStyle({ deviceFrame: e.target.value, codeTheme: e.target.value === "terminal" ? "terminal" : undefined })}
              >
                <option value="none">None</option>
                <option value="browser">Browser Window (macOS)</option>
                <option value="phone">Phone Mockup (Mobile)</option>
                <option value="terminal">Terminal Code Preview</option>
              </select>
            </div>
          )}
        </div>

        {(layer.layer_type === "text" || layer.layer_type === "subtitle") && (
          <div className="ed-sec">
            <div className="ed-sec-title">Typography</div>
            <div className="ed-field">
              <label>Text Content</label>
              <textarea
                className="ed-textarea"
                rows={3}
                value={layer.content}
                onChange={(e) => {
                  onUpdateLayerLocal(layer.id, { content: e.target.value });
                  onCommitLayer(layer.id, { content: e.target.value });
                }}
              />
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Font Size</label>
                <input className="ed-input" type="number" value={style.fontSize ?? 56} onChange={(e) => setStyle({ fontSize: Number(e.target.value) })} />
              </div>
              <div className="ed-field">
                <label>Weight</label>
                <select className="ed-select" value={style.fontWeight ?? 700} onChange={(e) => setStyle({ fontWeight: Number(e.target.value) })}>
                  {[300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </div>
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Text Color</label>
                <input className="ed-input" type="color" value={style.color || "#ffffff"} onChange={(e) => setStyle({ color: e.target.value })} />
              </div>
              <div className="ed-field">
                <label>Align</label>
                <select className="ed-select" value={style.textAlign || "center"} onChange={(e) => setStyle({ textAlign: e.target.value })}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>BG Color</label>
                <input className="ed-input" value={style.backgroundColor || ""} placeholder="transparent" onChange={(e) => setStyle({ backgroundColor: e.target.value })} />
              </div>
              <div className="ed-field">
                <label>Radius</label>
                <input className="ed-input" type="number" value={style.borderRadius ?? 0} onChange={(e) => setStyle({ borderRadius: Number(e.target.value) })} />
              </div>
            </div>
          </div>
        )}

        {(["rectangle", "circle", "ellipse", "highlight_box", "arrow", "line", "shape"].includes(layer.layer_type)) && (
          <div className="ed-sec">
            <div className="ed-sec-title">Shape & Highlight Style</div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Fill</label>
                <input className="ed-input" type="color" value={style.fill || "#1e293b"} onChange={(e) => setStyle({ fill: e.target.value })} />
              </div>
              <div className="ed-field">
                <label>Border/Stroke</label>
                <input className="ed-input" type="color" value={style.borderColor || style.strokeColor || "#38bdf8"} onChange={(e) => setStyle({ borderColor: e.target.value, strokeColor: e.target.value })} />
              </div>
            </div>
            <div className="ed-field-row">
              <div className="ed-field">
                <label>Stroke Width</label>
                <input className="ed-input" type="number" min={0} max={30} value={style.borderWidth ?? style.strokeWidth ?? 4} onChange={(e) => setStyle({ borderWidth: Number(e.target.value), strokeWidth: Number(e.target.value) })} />
              </div>
              <div className="ed-field">
                <label>Radius</label>
                <input className="ed-input" type="number" min={0} max={200} value={style.borderRadius ?? 12} onChange={(e) => setStyle({ borderRadius: Number(e.target.value) })} />
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10, color: "#cbd5e1", cursor: "pointer" }}>
              <input type="checkbox" checked={Boolean(style.glow)} onChange={(e) => setStyle({ glow: e.target.checked })} />
              Glow Effect
            </label>
          </div>
        )}

        {/* Animation Presets */}
        <div className="ed-sec">
          <div className="ed-sec-title"><span style={{ display: "flex", alignItems: "center", gap: 4 }}><Sparkles size={11} /> Animation Presets</span></div>
          <div className="ed-field">
            <label>Entrance</label>
            <div className="ed-field-row">
              <select className="ed-select" value={anim.entrance?.preset || "none"} onChange={(e) => setAnim("entrance", { preset: e.target.value })}>
                {ENTRANCE_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input className="ed-input" type="number" step={0.1} min={0.1} max={5} placeholder="Dur" value={anim.entrance?.duration ?? 0.6} onChange={(e) => setAnim("entrance", { duration: Number(e.target.value) })} />
            </div>
          </div>
          <div className="ed-field">
            <label>Exit</label>
            <div className="ed-field-row">
              <select className="ed-select" value={anim.exit?.preset || "none"} onChange={(e) => setAnim("exit", { preset: e.target.value })}>
                {EXIT_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input className="ed-input" type="number" step={0.1} min={0.1} max={5} value={anim.exit?.duration ?? 0.5} onChange={(e) => setAnim("exit", { duration: Number(e.target.value) })} />
            </div>
          </div>
          <div className="ed-field">
            <label>Emphasis</label>
            <select className="ed-select" value={anim.emphasis?.preset || "none"} onChange={(e) => setAnim("emphasis", { preset: e.target.value, intensity: 0.6 })}>
              {EMPHASIS_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="ed-field">
            <label>Advanced</label>
            <select className="ed-select" value={anim.advanced?.preset || "none"} onChange={(e) => setAnim("advanced", { preset: e.target.value, intensity: 1 })}>
              {ADVANCED_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>

        {/* Keyframes */}
        <div className="ed-sec">
          <div className="ed-sec-title">
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Diamond size={10} color="#fbbf24" /> Keyframes (@ {sceneTime.toFixed(2)}s)</span>
          </div>
          <div className="ed-field-row">
            <select className="ed-select" value={kfProp} onChange={(e) => setKfProp(e.target.value)}>
              {KF_PROPS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <select className="ed-select" value={kfEasing} onChange={(e) => setKfEasing(e.target.value)}>
              {EASINGS.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </div>
          <button
            className="ed-btn xs active"
            onClick={() => onAddKeyframe(layer.id, kfProp, getCurrentPropValue(kfProp), kfEasing)}
          >
            <Plus size={11} /> Add Keyframe ({getCurrentPropValue(kfProp)})
          </button>

          {(layer.keyframes || []).length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 140, overflowY: "auto" }}>
              {layer.keyframes.map((k: Keyframe) => (
                <div
                  key={k.id}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0e1118", padding: "4px 6px", borderRadius: 4, fontSize: 10, cursor: "pointer" }}
                  onClick={() => onSeek(k.timestamp)}
                >
                  <span><b style={{ color: "#fbbf24" }}>{k.property}</b> = {k.value} @ {k.timestamp.toFixed(2)}s</span>
                  <button className="ed-btn xs icon danger" style={{ padding: 2, border: 0 }} onClick={(e) => { e.stopPropagation(); onDeleteKeyframe(k.id); }}>
                    <Trash2 size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
