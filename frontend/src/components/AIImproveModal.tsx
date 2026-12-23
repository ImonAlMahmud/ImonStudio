import React, { useState } from "react";
import { Sparkles, X, Wand2, Layers, Film } from "lucide-react";
import { Scene } from "../lib/api";

interface PresetItem {
  id: string;
  label: string;
  desc: string;
  swatch: string;
}

const VISUAL_PRESETS: PresetItem[] = [
  { id: "aurora_light", label: "Aurora Light", desc: "Soft pastel mesh & crisp dark type", swatch: "linear-gradient(135deg,#e0e7ff,#f3e8ff,#bfdbfe)" },
  { id: "cinematic_dark", label: "Cinematic Dark", desc: "Deep navy glow & luminous text", swatch: "linear-gradient(135deg,#05070f,#1e1b4b,#4f46e5)" },
  { id: "teal_glow", label: "Teal Glow", desc: "Fresh emerald & cyan highlights", swatch: "linear-gradient(135deg,#0d9488,#2dd4bf)" },
  { id: "pink_pop", label: "Pink Pop", desc: "Vibrant magenta & rose accent", swatch: "linear-gradient(135deg,#db2777,#f472b6)" },
  { id: "sky_fresh", label: "Sky Fresh", desc: "Clean SaaS blue & sky gradient", swatch: "linear-gradient(135deg,#0284c7,#38bdf8)" },
  { id: "orange_warm", label: "Orange Warm", desc: "Warm amber & energetic accent", swatch: "linear-gradient(135deg,#ea580c,#fb923c)" },
  { id: "kinetic_bold", label: "Bold Kinetic Type", desc: "Tighter tracking & slide-up motion", swatch: "linear-gradient(135deg,#334155,#6366f1)" },
  { id: "clean_cards", label: "Clean Glass Cards", desc: "Rounded 24px cards & soft shadows", swatch: "linear-gradient(135deg,#475569,#94a3b8)" },
  { id: "dynamic_motion", label: "Dynamic Motion", desc: "Zoom transition & staggered pops", swatch: "linear-gradient(135deg,#4f46e5,#0ea5e9)" },
];

const EXAMPLE_PROMPTS = [
  "Make it Aurora Light with teal accent and bolder headline",
  "Switch to Cinematic Dark with glowing indigo cards",
  "Use a zoom transition and bigger, punchier typography",
  "Make it clean Apple-style light with sky blue highlights",
];

export const AIImproveModal: React.FC<{
  activeScene: Scene;
  totalScenes: number;
  busy: boolean;
  onClose: () => void;
  onApply: (opts: { prompt?: string; preset?: string | null; scope: "scene" | "project" }) => Promise<void>;
}> = ({ activeScene, totalScenes, busy, onClose, onApply }) => {
  const [scope, setScope] = useState<"scene" | "project">("scene");
  const [prompt, setPrompt] = useState("");

  return (
    <div className="ed-modal-shade" onClick={onClose}>
      <div className="ed-modal ed-ai-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ed-ai-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="ed-ai-icon"><Sparkles size={17} /></div>
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>AI Visual Improve</h2>
              <small style={{ color: "#94a3b8", fontSize: 11 }}>
                Transform colors, lighting, typography, and motion in one click — Undo anytime with Ctrl+Z
              </small>
            </div>
          </div>
          <button className="ed-btn xs icon" onClick={onClose}><X size={14} /></button>
        </div>

        <div className="ed-ai-scope-bar">
          <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.6 }}>
            Apply To
          </span>
          <div className="ed-look-toggle" style={{ width: "auto" }}>
            <button
              type="button"
              className={`ed-look-btn ${scope === "scene" ? "active" : ""}`}
              onClick={() => setScope("scene")}
            >
              <Layers size={11} /> This Scene ({activeScene.name})
            </button>
            <button
              type="button"
              className={`ed-look-btn ${scope === "project" ? "active" : ""}`}
              onClick={() => setScope("project")}
            >
              <Film size={11} /> All Scenes ({totalScenes})
            </button>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <div className="ed-sec-title" style={{ marginBottom: 8 }}>One-Click Visual Styles</div>
          <div className="ed-preset-grid">
            {VISUAL_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={busy}
                className="ed-preset-card"
                onClick={() => onApply({ preset: p.id, scope })}
              >
                <span className="ed-preset-swatch" style={{ background: p.swatch }} />
                <div>
                  <b>{p.label}</b>
                  <small>{p.desc}</small>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <div className="ed-sec-title" style={{ marginBottom: 6 }}>Or Describe Your Visual Change</div>
          <textarea
            className="ed-textarea"
            rows={3}
            placeholder="e.g. Make the background Aurora Light with pink accent, bold headline, and smooth zoom transition…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className="ed-example-chips">
            {EXAMPLE_PROMPTS.map((ex) => (
              <button key={ex} type="button" className="ed-example-chip" onClick={() => setPrompt(ex)}>
                {ex}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
          <span style={{ fontSize: 10, color: "#64748b" }}>
            Works with your configured AI key or built-in Local Smart Style Engine.
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ed-btn" onClick={onClose}>Cancel</button>
            <button
              className="ed-btn ai-primary"
              disabled={busy || prompt.trim().length < 3}
              onClick={() => onApply({ prompt: prompt.trim(), scope })}
            >
              <Wand2 size={13} /> {busy ? "Improving…" : "Apply Visual Change"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
