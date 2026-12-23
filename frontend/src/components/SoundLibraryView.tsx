import React, { useEffect, useMemo, useState } from "react";
import { Play, Square, Search, Music2, Volume2, Download, Wand2, Shuffle } from "lucide-react";
import { BgmPreset, SfxItem, bgmFileUrl, libraryApi, sfxFileUrl } from "../lib/api";
import { onPlayingChange, stopLibraryAudio, toggleLibraryAudio } from "../lib/audio";

function usePlayingKey(): string | null {
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => onPlayingChange(setKey), []);
  useEffect(() => () => stopLibraryAudio(), []);
  return key;
}

const Eq: React.FC = () => (
  <span className="eqBars">
    <i /><i /><i /><i />
  </span>
);

const LookBadge: React.FC<{ look: string }> = ({ look }) => (
  <span className={`lookBadge ${look}`}>{look === "dark" ? "Cinematic Dark" : look === "light" ? "Aurora Light" : look}</span>
);

const prettify = (s: string) => s.replace(/_/g, " ");

const SfxTab: React.FC<{ playing: string | null }> = ({ playing }) => {
  const [items, setItems] = useState<SfxItem[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [look, setLook] = useState<"light" | "dark" | "">("light");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [license, setLicense] = useState("");

  useEffect(() => {
    let alive = true;
    libraryApi
      .sfx({ look: look || undefined, category: cat || undefined, q: q || undefined })
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setCats(r.categories);
        setLicense(r.license);
        setErr("");
      })
      .catch((e) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [look, cat, q]);

  const grouped = useMemo(() => {
    const m = new Map<string, SfxItem[]>();
    items.forEach((i) => {
      const k = `${i.look}:${i.sfx}`;
      m.set(k, [...(m.get(k) || []), i]);
    });
    return Array.from(m.values());
  }, [items]);

  return (
    <div>
      <div className="libToolbar">
        <div className="pillGroup">
          {([["", "All looks"], ["light", "Aurora Light"], ["dark", "Cinematic Dark"]] as const).map(([v, l]) => (
            <button key={v} className={look === v ? "pill on" : "pill"} onClick={() => setLook(v as any)}>{l}</button>
          ))}
        </div>
        <div className="searchBox"><Search size={14} />
          <input placeholder="Search whoosh, pop, click…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="pillGroup" style={{ marginBottom: 16 }}>
        <button className={cat === "" ? "pill on" : "pill"} onClick={() => setCat("")}>All</button>
        {cats.map((c) => (
          <button key={c} className={cat === c ? "pill on" : "pill"} onClick={() => setCat(c)}>{c}</button>
        ))}
      </div>
      {err && <div className="error">{err}</div>}
      <div className="sfxGrid">
        {grouped.map((variants) => {
          const first = variants[0];
          return (
            <div className="sfxCard" key={first.id}>
              <div className="sfxHead">
                <b>{prettify(first.sfx)}</b>
                <LookBadge look={first.look} />
              </div>
              <div className="sfxMeta">
                <span>{first.category}</span>
                <span>{first.duration.toFixed(2)}s</span>
              </div>
              <div className="tagRow">{first.tags.map((t) => <em key={t}>{t}</em>)}</div>
              <div className="variantRow">
                {variants.map((v) => {
                  const on = playing === v.id;
                  return (
                    <button
                      key={v.id}
                      className={on ? "varBtn on" : "varBtn"}
                      onClick={() => toggleLibraryAudio(v.id, sfxFileUrl(v.file), { volume: 0.9 })}
                      title={`Variation ${v.variation} · ${v.duration.toFixed(2)}s`}
                    >
                      {on ? <><Square size={10} fill="#fff" /> <Eq /></> : <><Play size={10} fill="currentColor" /> v{v.variation}</>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {grouped.length === 0 && !err && <div className="empty small"><h3>No sounds match</h3><p>Try another look, category or search term.</p></div>}
      <p className="licenseNote">{license}</p>
    </div>
  );
};

const BgmTab: React.FC<{ playing: string | null }> = ({ playing }) => {
  const [presets, setPresets] = useState<BgmPreset[]>([]);
  const [err, setErr] = useState("");
  const [preset, setPreset] = useState("airy_corporate");
  const [duration, setDuration] = useState(30);
  const [bpm, setBpm] = useState<number | "">("");
  const [seed, setSeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ name: string; seconds: number; duration: number } | null>(null);

  useEffect(() => {
    libraryApi.bgm().then((r) => setPresets(r.presets)).catch((e) => setErr(e.message));
  }, []);

  const generate = async (s = seed) => {
    setBusy(true);
    setErr("");
    stopLibraryAudio();
    try {
      const r = await libraryApi.generateBgm({ preset, duration, bpm: bpm === "" ? null : Number(bpm), seed: s });
      setMade(r);
      toggleLibraryAudio("generated", bgmFileUrl(r.name, true), { volume: 0.8 });
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const sel = presets.find((p) => p.id === preset);

  return (
    <div>
      {err && <div className="error">{err}</div>}
      <div className="bgmGrid">
        {presets.map((p) => {
          const key = `bgm:${p.id}`;
          const on = playing === key;
          return (
            <div key={p.id} className={preset === p.id ? "bgmCard sel" : "bgmCard"} onClick={() => setPreset(p.id)}>
              <div className="bgmTop">
                <div className={`bgmArt ${p.look}`}><Music2 size={22} /></div>
                <div>
                  <b>{p.label}</b>
                  <small>{p.bpm} BPM · {p.mode}</small>
                </div>
                <LookBadge look={p.look} />
              </div>
              <div className="tagRow" style={{ marginBottom: 12 }}>{p.tags.map((t) => <em key={t}>{t}</em>)}</div>
              <button
                className={on ? "primary" : "secondary"}
                style={{ width: "100%", marginTop: "auto", paddingTop: 10, paddingBottom: 10 }}
                disabled={!p.sample}
                onClick={(e) => {
                  e.stopPropagation();
                  if (p.sample) toggleLibraryAudio(key, bgmFileUrl(p.sample), { volume: 0.8 });
                }}
              >
                {on ? <><Square size={12} fill="#fff" /> Stop <Eq /></> : <><Play size={12} fill="currentColor" /> Play 24s sample</>}
              </button>
            </div>
          );
        })}
      </div>

      <div className="genPanel">
        <div className="genHead">
          <Wand2 size={16} />
          <div>
            <b>Generate BGM for your video</b>
            <small>Created locally on your CPU in a few seconds. Fits the exact video length and ends cleanly.</small>
          </div>
        </div>
        <div className="genForm">
          <label>Preset
            <select value={preset} onChange={(e) => setPreset(e.target.value)}>
              {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label>Video length: {duration}s
            <input type="range" min={10} max={180} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </label>
          <label>BPM {sel ? `(default ${sel.bpm})` : ""}
            <input type="number" min={50} max={170} placeholder="auto" value={bpm} onChange={(e) => setBpm(e.target.value === "" ? "" : Number(e.target.value))} />
          </label>
          <label>Variation seed
            <div style={{ display: "flex", gap: 6 }}>
              <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 1)} />
              <button className="secondary" title="Random seed" onClick={() => setSeed(Math.floor(Math.random() * 9000) + 1)}><Shuffle size={13} /></button>
            </div>
          </label>
        </div>
        <div className="genActions">
          <button className="primary" disabled={busy || !presets.length} onClick={() => generate()}>
            <Volume2 size={14} /> {busy ? "Generating…" : "Generate & Play"}
          </button>
          {made && (
            <>
              <button
                className="secondary"
                onClick={() => toggleLibraryAudio("generated", bgmFileUrl(made.name, true), { volume: 0.8 })}
              >
                {playing === "generated" ? <><Square size={12} /> Stop</> : <><Play size={12} /> Replay</>}
              </button>
              <a className="secondary" style={{ textDecoration: "none" }} href={bgmFileUrl(made.name, true)} download={made.name}>
                <Download size={13} /> Download WAV
              </a>
              <small className="genInfo">{made.name} · rendered in {made.seconds}s</small>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const SoundLibraryView: React.FC = () => {
  const [tab, setTab] = useState<"sfx" | "bgm">("sfx");
  const playing = usePlayingKey();
  return (
    <div>
      <div className="pageHead">
        <div>
          <div className="eyebrow">ORIGINAL · LICENSE-FREE · GENERATED LOCALLY</div>
          <h1>Sound Library</h1>
          <p>Browse and listen to sound effects and background music for your videos. Click any sound to play it.</p>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === "sfx" ? "selected" : ""} onClick={() => { stopLibraryAudio(); setTab("sfx"); }}>
          <Volume2 size={14} /> Sound Effects
        </button>
        <button className={tab === "bgm" ? "selected" : ""} onClick={() => { stopLibraryAudio(); setTab("bgm"); }}>
          <Music2 size={14} /> Background Music
        </button>
      </div>
      {tab === "sfx" ? <SfxTab playing={playing} /> : <BgmTab playing={playing} />}
    </div>
  );
};
