import React, { useEffect, useState } from "react";
import { Save, CheckCircle2, AlertTriangle, RefreshCw, Key, HardDrive, Cpu } from "lucide-react";
import { Diagnostics, SettingsResponse, api } from "../lib/api";

export const SettingsView: React.FC = () => {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [elKeyInput, setElKeyInput] = useState("");
  const [elTestResult, setElTestResult] = useState<string>("");
  const [ai, setAi] = useState<{
    provider: string;
    model: string;
    cloudflare_account_id: string;
    opencode_base_url: string;
    providers: { id: string; name: string; default_model: string; models: string[] }[];
    keys: Record<string, { configured: boolean; masked: string }>;
  } | null>(null);
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [aiTestResult, setAiTestResult] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = async () => {
    try {
      setErrorMsg("");
      const [s, d, a] = await Promise.all([api.settings(), api.diagnostics(), api.aiSettings()]);
      setSettings(s);
      setDiag(d);
      setAi(a);
    } catch (e: any) {
      setErrorMsg(e.message || "Could not load settings from backend.");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setSavedMsg("");
    try {
      const updated = await api.updateSettings(
        settings.values,
        elKeyInput.trim() ? elKeyInput.trim() : undefined
      );
      setSettings(updated);
      setElKeyInput("");
      if (ai) {
        const updatedAi = await api.updateAiSettings({
          provider: ai.provider,
          model: ai.model,
          cloudflare_account_id: ai.cloudflare_account_id,
          opencode_base_url: ai.opencode_base_url,
          api_keys: aiKeyInput.trim() ? { [ai.provider]: aiKeyInput.trim() } : undefined,
        });
        setAi(updatedAi);
        setAiKeyInput("");
      }
      setSavedMsg("Settings saved securely to local database.");
      setDiag(await api.diagnostics());
    } finally {
      setSaving(false);
    }
  };

  const testEl = async () => {
    setElTestResult("Testing connection...");
    const res = await api.elevenlabsTest();
    if (res.connected) {
      setElTestResult(`Connected! Tier: ${res.tier}, chars used: ${res.character_count}/${res.character_limit}`);
    } else {
      setElTestResult(`Failed: ${res.error}`);
    }
  };

  if (errorMsg && (!settings || !diag)) {
    return (
      <div className="error">
        <span>Failed to load settings: {errorMsg}. Make sure the updated backend is running on port 8000.</span>
        <button onClick={load}>Retry</button>
      </div>
    );
  }
  if (!settings || !diag) return <div style={{ color: "#64748b" }}>Loading settings…</div>;

  const setVal = (k: keyof SettingsResponse["values"], v: any) =>
    setSettings({ ...settings, values: { ...settings.values, [k]: v } });

  return (
    <div>
      <div className="pageHead">
        <div>
          <div className="eyebrow">APPLICATION CONFIGURATION</div>
          <h1>Settings & Diagnostics</h1>
          <p>Manage local rendering paths, defaults, ElevenLabs credentials, and environment health.</p>
        </div>
        <button className="primary" onClick={save} disabled={saving}>
          <Save size={15} /> {saving ? "Saving…" : "Save Settings"}
        </button>
      </div>

      {savedMsg && <div className="error" style={{ background: "#ecfdf5", color: "#065f46", borderColor: "#a7f3d0" }}>{savedMsg}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
        {/* General & Rendering */}
        <div className="stat" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>General & Defaults</h3>
          <div className="formGrid">
            <label>Application Name
              <input value={settings.values.app_name} onChange={(e) => setVal("app_name", e.target.value)} />
            </label>
            <label>Default Aspect Ratio
              <select value={settings.values.default_aspect_ratio} onChange={(e) => setVal("default_aspect_ratio", e.target.value)}>
                <option>16:9</option><option>9:16</option><option>1:1</option><option>4:5</option>
              </select>
            </label>
            <label>Default Resolution
              <select value={settings.values.default_resolution} onChange={(e) => setVal("default_resolution", e.target.value)}>
                <option>720p</option><option>1080p</option><option>1440p</option><option>2160p</option>
              </select>
            </label>
            <label>Default FPS
              <select value={settings.values.default_fps} onChange={(e) => setVal("default_fps", Number(e.target.value))}>
                {[24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} FPS</option>)}
              </select>
            </label>
            <label className="full">Output Directory
              <input value={settings.values.output_dir} onChange={(e) => setVal("output_dir", e.target.value)} />
            </label>
            <label>FFmpeg Executable Path (optional)
              <input value={settings.values.ffmpeg_path} placeholder="Auto-detect" onChange={(e) => setVal("ffmpeg_path", e.target.value)} />
            </label>
            <label>Render Concurrency
              <input type="number" min={1} max={8} value={settings.values.render_concurrency} onChange={(e) => setVal("render_concurrency", Number(e.target.value))} />
            </label>
          </div>
        </div>

        {/* ElevenLabs API */}
        <div className="stat" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}><Key size={16} /> ElevenLabs AI Voice API</h3>
          <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
            Your API key is stored locally in <code>storage/.secrets.json</code> and is never exposed in frontend JavaScript or source control.
          </p>
          <div style={{ fontSize: 12 }}>
            Status:{" "}
            {settings.elevenlabs_configured ? (
              <b style={{ color: "#059669" }}>Configured ({settings.elevenlabs_key_masked})</b>
            ) : (
              <b style={{ color: "#d97706" }}>Not configured (optional)</b>
            )}
          </div>
          <div className="formGrid">
            <label className="full">New / Replace API Key
              <input
                type="password"
                placeholder="sk_..."
                value={elKeyInput}
                onChange={(e) => setElKeyInput(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="secondary" onClick={testEl}><RefreshCw size={13} /> Test Connection</button>
          </div>
          {elTestResult && <div style={{ fontSize: 11, color: "#334155", background: "#f1f5f9", padding: 8, borderRadius: 6 }}>{elTestResult}</div>}
        </div>

        {/* AI Director API (Gemini / Groq / Cloudflare / OpenCode) */}
        {ai && (
          <div className="stat" style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}>
              <Key size={16} /> AI Director API (.md Script → Project)
            </h3>
            <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
              Configure Gemini, Groq, Cloudflare Workers AI, or OpenCode API to automatically build projects from structured Markdown scripts. Keys are stored locally in <code>storage/.secrets.json</code>.
            </p>
            <div className="formGrid">
              <label>Active AI Provider
                <select
                  value={ai.provider}
                  onChange={(e) => {
                    const next = e.target.value;
                    const found = ai.providers.find((x) => x.id === next);
                    setAi({ ...ai, provider: next, model: found?.default_model || ai.model });
                    setAiKeyInput("");
                  }}
                >
                  {ai.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {ai.keys[p.id]?.configured ? "✓" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>Model ID
                <input value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} />
              </label>
              <label>
                API Key for {ai.provider.toUpperCase()}{" "}
                <span style={{ color: ai.keys[ai.provider]?.configured ? "#059669" : "#d97706" }}>
                  ({ai.keys[ai.provider]?.configured ? ai.keys[ai.provider].masked : "not set"})
                </span>
                <input
                  type="password"
                  placeholder="Enter API key to save/replace..."
                  value={aiKeyInput}
                  onChange={(e) => setAiKeyInput(e.target.value)}
                />
              </label>
              {ai.provider === "cloudflare" && (
                <label>Cloudflare Account ID
                  <input
                    value={ai.cloudflare_account_id}
                    placeholder="e.g. 1234567890abcdef..."
                    onChange={(e) => setAi({ ...ai, cloudflare_account_id: e.target.value })}
                  />
                </label>
              )}
              {ai.provider === "opencode" && (
                <label>OpenCode / OpenAI-Compatible Base URL
                  <input
                    value={ai.opencode_base_url}
                    placeholder="https://api.openai.com/v1"
                    onChange={(e) => setAi({ ...ai, opencode_base_url: e.target.value })}
                  />
                </label>
              )}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                className="secondary"
                onClick={async () => {
                  setAiTestResult("Testing AI connection...");
                  const res = await api.testAi(ai.provider, ai.model);
                  setAiTestResult(res.connected ? `Connected! Reply: ${res.reply}` : `Failed: ${res.error}`);
                }}
              >
                <RefreshCw size={13} /> Test AI Connection
              </button>
              {aiTestResult && <span style={{ fontSize: 11, color: "#334155" }}>{aiTestResult}</span>}
            </div>
          </div>
        )}

        {/* Environment Diagnostics */}
        <div className="stat" style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}><Cpu size={16} /> Environment Diagnostics (v{diag.version})</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, fontSize: 12 }}>
            <div><b>Python:</b> {diag.python_version}</div>
            <div><b>Node.js:</b> {diag.node_version || "Missing"}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <b>Remotion:</b>{" "}
              {diag.remotion_ready ? <span style={{ color: "#059669", display: "inline-flex", alignItems: "center", gap: 3 }}><CheckCircle2 size={13} /> Ready</span> : <span style={{ color: "#dc2626" }}><AlertTriangle size={13} /> Not installed</span>}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <b>FFmpeg:</b>{" "}
              {diag.ffmpeg_path ? <span style={{ color: "#059669" }}>Detected</span> : <span style={{ color: "#d97706" }}>Missing</span>}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, fontSize: 11, color: "#64748b", paddingTop: 8, borderTop: "1px solid #e2e8f0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}><HardDrive size={13} /> Storage: {(diag.storage_bytes / 1024 / 1024).toFixed(2)} MB</div>
            <div>Projects: {diag.counts.projects}</div>
            <div>Scenes: {diag.counts.scenes}</div>
            <div>Render Jobs: {diag.counts.render_jobs}</div>
          </div>
          <div style={{ fontSize: 10, color: "#94a3b8" }}>
            Platform: {diag.platform} · FFmpeg: {diag.ffmpeg_path || "N/A"} · Renders: {diag.renders_dir}
          </div>
        </div>
      </div>
    </div>
  );
};
