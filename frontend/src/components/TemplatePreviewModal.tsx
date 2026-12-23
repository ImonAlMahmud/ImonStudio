import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Volume2, VolumeX, Music2, Sparkles, X } from "lucide-react";
import { Template, bgmFileUrl } from "../lib/api";
import { SfxCue, buildSfxCues, cueUrl, stopLibraryAudio } from "../lib/audio";
import { TemplateAnimatedPreview, templateMeta } from "./TemplatesView";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const TemplatePreviewModal: React.FC<{
  tpl: Template;
  busy: boolean;
  onClose: () => void;
  onUse: () => void;
}> = ({ tpl, busy, onClose, onUse }) => {
  const meta = templateMeta(tpl);
  const look: "light" | "dark" = meta.sfx_look === "light" || meta.look === "light" ? "light" : "dark";
  const bgmPreset = meta.bgm_preset || (look === "light" ? "airy_corporate" : "cinematic_pulse");

  const scenes: any[] = useMemo(() => {
    try {
      return JSON.parse(tpl.data_json || "{}").scenes || [];
    } catch {
      return [];
    }
  }, [tpl.data_json]);
  const total = useMemo(() => Math.max(1, scenes.reduce((a, s) => a + (s.duration_seconds || 4), 0)), [scenes]);
  const cues: SfxCue[] = useMemo(() => buildSfxCues(scenes, look), [scenes, look]);

  const [time, setTime] = useState(1.2);
  const [playing, setPlaying] = useState(false);
  const [sfxOn, setSfxOn] = useState(true);
  const [bgmOn, setBgmOn] = useState(true);

  const timeRef = useRef(1.2);
  const raf = useRef<number | null>(null);
  const last = useRef(0);
  const bgm = useRef<HTMLAudioElement | null>(null);
  const sfxOnRef = useRef(sfxOn);
  sfxOnRef.current = sfxOn;
  const liveSfx = useRef<HTMLAudioElement[]>([]);

  const playCue = (c: SfxCue) => {
    if (!sfxOnRef.current) return;
    const a = new Audio(cueUrl(c));
    a.volume = Math.min(1, c.volume);
    liveSfx.current.push(a);
    a.onended = () => {
      liveSfx.current = liveSfx.current.filter((x) => x !== a);
    };
    void a.play().catch(() => undefined);
  };

  const stopAll = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    bgm.current?.pause();
    liveSfx.current.forEach((a) => a.pause());
    liveSfx.current = [];
  };

  useEffect(() => {
    stopLibraryAudio();
    return () => {
      stopAll();
      bgm.current = null;
    };
  }, []);

  useEffect(() => {
    if (!playing) {
      stopAll();
      return;
    }
    if (bgmOn) {
      if (!bgm.current) {
        bgm.current = new Audio(bgmFileUrl(`${bgmPreset}.wav`));
        bgm.current.loop = true;
        bgm.current.volume = 0.45;
      }
      bgm.current.currentTime = timeRef.current % 24;
      void bgm.current.play().catch(() => undefined);
    }
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      const prev = timeRef.current;
      let cur = prev + dt;
      let wrapped = false;
      if (cur >= total) {
        cur = cur % total;
        wrapped = true;
      }
      cues.forEach((c) => {
        const hit = wrapped ? c.t > prev || c.t <= cur : c.t > prev && c.t <= cur;
        if (hit) playCue(c);
      });
      timeRef.current = cur;
      setTime(cur);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return stopAll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, bgmOn]);

  const seek = (t: number) => {
    timeRef.current = t;
    setTime(t);
    if (bgm.current && playing) bgm.current.currentTime = t % 24;
  };

  // active scene label
  let acc = 0;
  let sceneName = scenes[0]?.name || "";
  for (const s of scenes) {
    const d = s.duration_seconds || 4;
    if (time >= acc && time < acc + d) sceneName = s.name;
    acc += d;
  }
  const upcoming = cues.find((c) => c.t > time);

  return (
    <div className="modalShade" onClick={onClose}>
      <div className="modal previewModal" onClick={(e) => e.stopPropagation()}>
        <div className="modalHead">
          <div>
            <div className="eyebrow">TEMPLATE PREVIEW · {look === "light" ? "AURORA LIGHT" : "CINEMATIC DARK"}</div>
            <h2>{tpl.name}</h2>
          </div>
          <button className="iconBtn" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="stageWrap">
          <TemplateAnimatedPreview tpl={tpl} hovering={false} controlledTime={time} height={360} />
        </div>

        <div className="player">
          <button className="primary" style={{ width: 92 }} onClick={() => setPlaying((p) => !p)}>
            {playing ? <><Pause size={13} fill="#fff" /> Pause</> : <><Play size={13} fill="#fff" /> Play</>}
          </button>
          <div className="scrub">
            <input type="range" min={0} max={total} step={0.05} value={time} onChange={(e) => seek(Number(e.target.value))} />
            <div className="cueTicks">
              {cues.map((c, i) => (
                <i key={i} style={{ left: `${(c.t / total) * 100}%` }} title={`${c.t.toFixed(1)}s · ${c.label}`} />
              ))}
            </div>
          </div>
          <span className="timeLabel">{fmt(time)} / {fmt(total)}</span>
        </div>

        <div className="audioRow">
          <button className={bgmOn ? "pill on" : "pill"} onClick={() => setBgmOn((v) => !v)}>
            <Music2 size={12} /> BGM: {bgmPreset.replace(/_/g, " ")} {bgmOn ? "ON" : "OFF"}
          </button>
          <button className={sfxOn ? "pill on" : "pill"} onClick={() => setSfxOn((v) => !v)}>
            {sfxOn ? <Volume2 size={12} /> : <VolumeX size={12} />} SFX ({cues.length} auto cues) {sfxOn ? "ON" : "OFF"}
          </button>
          <span className="nowLine">Scene: <b>{sceneName}</b>{upcoming ? <> · next sound: {upcoming.label} @ {upcoming.t.toFixed(1)}s</> : null}</span>
        </div>

        <p className="previewNote">
          Preview is approximate (editor-style canvas). Final render uses the Remotion engine with mesh background, grain and the same sound cues.
        </p>

        <div className="modalFoot">
          <button className="secondary" onClick={onClose}>Close</button>
          <button className="primary" disabled={busy} onClick={onUse}><Sparkles size={13} /> {busy ? "Creating…" : "Use this template"}</button>
        </div>
      </div>
    </div>
  );
};
