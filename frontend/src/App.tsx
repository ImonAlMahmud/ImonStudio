import { useEffect, useState } from "react";
import {
  Film, FolderOpen, Plus, Settings, Clapperboard, Layers, Trash2,
  Clock3, CheckCircle2, Copy, Edit3, Download, Sparkles, Mic, Music2,
} from "lucide-react";
import { api, Project, RenderJob, renderDownloadUrl } from "./lib/api";
import { EditorWorkspace } from "./components/EditorWorkspace";
import { SettingsView } from "./components/SettingsView";
import { TemplatesView } from "./components/TemplatesView";
import { AIImportModal } from "./components/AIImportModal";
import { TutorialBuilderModal } from "./components/TutorialBuilderModal";
import { VoiceStudioView } from "./components/VoiceStudioView";
import { SoundLibraryView } from "./components/SoundLibraryView";

type View = "projects" | "templates" | "sounds" | "voices" | "renders" | "settings";

const blankProject = {
  name: "",
  product_name: "",
  category: "saas",
  description: "",
  target_audience: "",
  language: "en",
  aspect_ratio: "16:9",
  resolution: "1080p",
  fps: 30,
};

export default function App() {
  const [view, setView] = useState<View>("projects");
  const [projects, setProjects] = useState<Project[]>([]);
  const [renders, setRenders] = useState<RenderJob[]>([]);
  const [editorProjectId, setEditorProjectId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [form, setForm] = useState<any>(blankProject);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const refresh = async () => {
    try {
      const [p, r] = await Promise.all([api.projects(), api.allRenders()]);
      setProjects(p);
      setRenders(r);
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const openCreate = () => {
    setEditingProject(null);
    setForm(blankProject);
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditingProject(p);
    setForm({
      name: p.name,
      product_name: p.product_name,
      category: p.category,
      description: p.description,
      target_audience: p.target_audience,
      language: p.language,
      aspect_ratio: p.aspect_ratio,
      resolution: p.resolution,
      fps: p.fps,
    });
    setModalOpen(true);
  };

  const submitProject = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      if (editingProject) {
        await api.updateProject(editingProject.id, form);
        setModalOpen(false);
        await refresh();
      } else {
        const p = await api.createProject(form);
        await api.createScene(p.id, {
          name: "Opening Hook",
          scene_type: "hook",
          duration_seconds: 5,
          transition: "fade",
        });
        setModalOpen(false);
        await refresh();
        setEditorProjectId(p.id);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const removeProject = async (p: Project) => {
    if (!confirm(`Delete "${p.name}" and all its local files?`)) return;
    await api.deleteProject(p.id);
    refresh();
  };

  const duplicate = async (p: Project) => {
    await api.duplicateProject(p.id);
    refresh();
  };

  if (editorProjectId) {
    return (
      <EditorWorkspace
        projectId={editorProjectId}
        onBack={() => {
          setEditorProjectId(null);
          refresh();
        }}
      />
    );
  }

  const filteredProjects = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.product_name.toLowerCase().includes(search.toLowerCase()) ||
      p.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandIcon"><Clapperboard size={20} /></div>
          <div>
            <b>PRODUCT VIDEO</b>
            <small>STUDIO · LOCAL</small>
          </div>
        </div>
        <div className="navLabel">WORKSPACE</div>
        <button className={view === "projects" ? "nav active" : "nav"} onClick={() => setView("projects")}>
          <FolderOpen size={17} /> Projects
        </button>
        <button className={view === "templates" ? "nav active" : "nav"} onClick={() => setView("templates")}>
          <Layers size={17} /> Template Library
        </button>
        <button className={view === "sounds" ? "nav active" : "nav"} onClick={() => setView("sounds")}>
          <Music2 size={17} /> Sound Library
        </button>
        <button className={view === "voices" ? "nav active" : "nav"} onClick={() => setView("voices")}>
          <Mic size={17} /> Voice Cloning
        </button>
        <button className={view === "renders" ? "nav active" : "nav"} onClick={() => { setView("renders"); refresh(); }}>
          <Film size={17} /> Render History
        </button>
        <button className={view === "settings" ? "nav active" : "nav"} onClick={() => setView("settings")}>
          <Settings size={17} /> Settings
        </button>
        <div className="sideBottom">
          <div className="localTag"><span /> LOCAL ENVIRONMENT</div>
          <small>Remotion + FFmpeg · Private on this device.</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            Studio <span>/</span> {view.charAt(0).toUpperCase() + view.slice(1)}
          </div>
          <div className="topRight">
            <span className="saved"><CheckCircle2 size={14} /> Local storage</span>
            <div className="avatar">PVS</div>
          </div>
        </header>

        <div className="content">
          {error && (
            <div className="error">
              {error}
              <button onClick={() => setError("")}>Dismiss</button>
            </div>
          )}

          {view === "projects" && (
            <>
              <div className="pageHead">
                <div>
                  <div className="eyebrow">YOUR CREATIVE WORKSPACE</div>
                  <h1>Projects</h1>
                  <p>Build cinematic promotional videos for plugins, SaaS, web apps, and digital products.</p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="secondary" onClick={() => setTutorialOpen(true)}>
                    <Film size={15} /> Auto SaaS Tutorial
                  </button>
                  <button className="secondary" onClick={() => setAiImportOpen(true)}>
                    <Sparkles size={15} /> Import .md (AI)
                  </button>
                  <button className="primary" onClick={openCreate}>
                    <Plus size={17} /> New project
                  </button>
                </div>
              </div>

              <div className="stats">
                <div className="stat">
                  <span>Total projects</span>
                  <b>{String(projects.length).padStart(2, "0")}</b>
                  <small>Saved locally in SQLite</small>
                </div>
                <div className="stat">
                  <span>Video engine</span>
                  <b>Remotion</b>
                  <small>Local H.264 MP4 + FFmpeg audio mix</small>
                </div>
                <div className="stat">
                  <span>Completed renders</span>
                  <b>{String(renders.filter((r) => r.status === "completed").length).padStart(2, "0")}</b>
                  <small>Ready to download & share</small>
                </div>
              </div>

              <div className="sectionTitle">
                <h2>Your projects ({filteredProjects.length})</h2>
                <input
                  placeholder="Search projects…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #d5dfe6", fontSize: 12, width: 220 }}
                />
              </div>

              {filteredProjects.length === 0 ? (
                <div className="empty">
                  <div className="emptyIcon"><Film size={27} /></div>
                  <h3>Your first video starts here</h3>
                  <p>Create a project or pick a ready-made blueprint from the Template Library.</p>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button className="primary" onClick={openCreate}><Plus size={16} /> Create first project</button>
                    <button className="secondary" onClick={() => setView("templates")}><Layers size={15} /> Browse templates</button>
                  </div>
                </div>
              ) : (
                <div className="projectGrid">
                  {filteredProjects.map((p) => (
                    <div className="projectCard" key={p.id}>
                      <div className="projectThumb" style={{ cursor: "pointer" }} onClick={() => setEditorProjectId(p.id)}>
                        <div className="thumbMark"><Clapperboard size={26} /></div>
                        <span>{p.aspect_ratio} · {p.resolution} · {p.fps}fps</span>
                      </div>
                      <div className="projectInfo">
                        <div className="projectMeta">
                          <span>{p.category.replace("_", " ").toUpperCase()}</span>
                          <div style={{ display: "flex", gap: 2 }}>
                            <button className="iconBtn" onClick={() => openEdit(p)} title="Edit metadata"><Edit3 size={14} /></button>
                            <button className="iconBtn" onClick={() => duplicate(p)} title="Duplicate"><Copy size={14} /></button>
                            <button className="iconBtn danger" onClick={() => removeProject(p)} title="Delete"><Trash2 size={14} /></button>
                          </div>
                        </div>
                        <h3>{p.name}</h3>
                        <p>{p.product_name || "Untitled product"}</p>
                        <div className="projectFoot">
                          <span><Clock3 size={13} /> {new Date(p.updated_at).toLocaleDateString()}</span>
                          <button className="textBtn" onClick={() => setEditorProjectId(p.id)}>Open in Studio →</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {view === "templates" && (
            <TemplatesView
              onApplied={(p) => {
                refresh();
                setEditorProjectId(p.id);
              }}
            />
          )}

          {view === "renders" && (
            <>
              <div className="pageHead">
                <div>
                  <div className="eyebrow">EXPORT QUEUE</div>
                  <h1>Render History</h1>
                  <p>All locally rendered MP4 exports across your projects.</p>
                </div>
                <button className="secondary" onClick={refresh}>Refresh</button>
              </div>
              {renders.length === 0 ? (
                <div className="empty small">
                  <Film size={26} />
                  <h3>No renders yet</h3>
                  <p>Open any project in the Studio Editor and click Export MP4.</p>
                </div>
              ) : (
                <div className="sceneList">
                  {renders.map((r) => (
                    <div className="sceneRow" key={r.id}>
                      <div className="sceneNum"><Film size={16} /></div>
                      <div className="sceneBody">
                        <div className="sceneTop">
                          <b>{r.render_type.toUpperCase()} · {r.width}×{r.height} @ {r.fps}fps</b>
                          <span>{r.status.toUpperCase()}</span>
                        </div>
                        <p>{r.message} {r.output_path ? `— ${r.output_path}` : ""}</p>
                        <small>{new Date(r.created_at).toLocaleString()} {r.file_size_bytes ? `· ${(r.file_size_bytes / 1024 / 1024).toFixed(2)} MB` : ""}</small>
                      </div>
                      <div className="sceneActions">
                        {r.status === "completed" && (
                          <a className="primary" style={{ padding: "8px 12px", fontSize: 11, textDecoration: "none" }} href={renderDownloadUrl(r.id)} download>
                            <Download size={13} /> Download
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {view === "voices" && <VoiceStudioView />}

          {view === "sounds" && <SoundLibraryView />}

          {view === "settings" && <SettingsView />}
        </div>
      </main>

      {aiImportOpen && (
        <AIImportModal
          onClose={() => setAiImportOpen(false)}
          onCreated={(p) => {
            setAiImportOpen(false);
            refresh();
            setEditorProjectId(p.id);
          }}
        />
      )}

      {tutorialOpen && (
        <TutorialBuilderModal
          onClose={() => setTutorialOpen(false)}
          onCreated={(p) => {
            setTutorialOpen(false);
            refresh();
            setEditorProjectId(p.id);
          }}
        />
      )}

      {modalOpen && (
        <div className="modalShade">
          <div className="modal">
            <div className="modalHead">
              <div>
                <div className="eyebrow">{editingProject ? "PROJECT SETTINGS" : "NEW WORKSPACE"}</div>
                <h2>{editingProject ? "Edit project" : "Create project"}</h2>
              </div>
              <button className="iconBtn" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <div className="formGrid">
              <label>Project name
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. SaaS Launch Promo" />
              </label>
              <label>Product name
                <input value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} placeholder="Product or brand name" />
              </label>
              <label>Product category
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="saas">SaaS</option>
                  <option value="wordpress_plugin">WordPress Plugin</option>
                  <option value="web_app">Web Application</option>
                  <option value="mobile_app">Mobile App</option>
                  <option value="digital_product">Digital Product</option>
                  <option value="education">Education</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>Language
                <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                  <option value="en">English</option>
                  <option value="bn">বাংলা</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="de">Deutsch</option>
                </select>
              </label>
              <label>Aspect ratio
                <select value={form.aspect_ratio} onChange={(e) => setForm({ ...form, aspect_ratio: e.target.value })}>
                  <option>16:9</option><option>9:16</option><option>1:1</option><option>4:5</option><option value="custom">custom</option>
                </select>
              </label>
              <label>Resolution
                <select value={form.resolution} onChange={(e) => setForm({ ...form, resolution: e.target.value })}>
                  <option>720p</option><option>1080p</option><option>1440p</option><option>2160p</option>
                </select>
              </label>
              <label>Frame rate
                <select value={form.fps} onChange={(e) => setForm({ ...form, fps: Number(e.target.value) })}>
                  {[24, 25, 30, 50, 60].map((f) => <option key={f} value={f}>{f} FPS</option>)}
                </select>
              </label>
              <label className="full">Product description
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What does this product do?" />
              </label>
            </div>
            <div className="modalFoot">
              <button className="secondary" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="primary" disabled={busy || !form.name.trim()} onClick={submitProject}>
                {busy ? "Saving…" : editingProject ? "Save changes" : "Create & Open Editor"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
