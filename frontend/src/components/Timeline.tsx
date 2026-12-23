import React, { useRef, useState } from "react";
import {
  Play, Pause, Square, SkipBack, SkipForward, ZoomIn, ZoomOut,
  Eye, EyeOff, Lock, Unlock, Volume2, VolumeX, Copy, Trash2,
} from "lucide-react";
import { AudioTrack, Layer, Scene, SubtitleTrack } from "../lib/api";
import { formatTimecode, snapToFrame } from "../engine/animationEngine";

interface Props {
  scene: Scene | null;
  fps: number;
  sceneTime: number;
  playing: boolean;
  playAll?: boolean;
  totalDuration?: number;
  onTogglePlay: () => void;
  onTogglePlayAll?: () => void;
  onStop: () => void;
  onSeek: (t: number) => void;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onUpdateLayerLocal: (id: string, patch: Partial<Layer>) => void;
  onCommitLayer: (id: string, patch: Partial<Layer>) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  audioTracks: AudioTrack[];
  subtitles: SubtitleTrack[];
  onToggleAudioMute: (track: AudioTrack) => void;
  sceneOffset: number;
}

export const Timeline: React.FC<Props> = ({
  scene,
  fps,
  sceneTime,
  playing,
  playAll = false,
  totalDuration = 0,
  onTogglePlay,
  onTogglePlayAll,
  onStop,
  onSeek,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayerLocal,
  onCommitLayer,
  onDuplicateLayer,
  onDeleteLayer,
  audioTracks,
  subtitles,
  onToggleAudioMute,
  sceneOffset,
}) => {
  const [pxPerSec, setPxPerSec] = useState(110);
  const [snap, setSnap] = useState(true);
  const lanesRef = useRef<HTMLDivElement>(null);

  const duration = Math.max(1, scene?.duration_seconds || 6);
  const totalWidth = Math.max(800, Math.ceil((duration + 2) * pxPerSec));

  const seekFromClientX = (clientX: number) => {
    if (!lanesRef.current) return;
    const rect = lanesRef.current.getBoundingClientRect();
    const x = clientX - rect.left + lanesRef.current.scrollLeft;
    const rawT = Math.max(0, Math.min(duration, x / pxPerSec));
    onSeek(snap ? snapToFrame(rawT, fps) : rawT);
  };

  const startClipDrag = (
    e: React.MouseEvent,
    layer: Layer,
    mode: "move" | "trim-left" | "trim-right"
  ) => {
    if (layer.locked) return;
    e.stopPropagation();
    onSelectLayer(layer.id);
    const startX = e.clientX;
    const origStart = layer.start_time;
    const origEnd = layer.end_time;
    const clipLen = origEnd - origStart;
    let latest: Partial<Layer> = {};

    const onMove = (me: MouseEvent) => {
      const dt = (me.clientX - startX) / pxPerSec;
      const quant = (v: number) => (snap ? snapToFrame(v, fps) : Math.max(0, +v.toFixed(2)));
      if (mode === "move") {
        const ns = Math.max(0, Math.min(duration - 0.1, quant(origStart + dt)));
        latest = { start_time: ns, end_time: Math.min(duration, +(ns + clipLen).toFixed(3)) };
      } else if (mode === "trim-left") {
        const ns = Math.max(0, Math.min(origEnd - 0.2, quant(origStart + dt)));
        latest = { start_time: ns };
      } else {
        const ne = Math.max(origStart + 0.2, Math.min(duration, quant(origEnd + dt)));
        latest = { end_time: ne };
      }
      onUpdateLayerLocal(layer.id, latest);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (Object.keys(latest).length) onCommitLayer(layer.id, latest);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const ticks: number[] = [];
  const step = pxPerSec < 60 ? 2 : 1;
  for (let t = 0; t <= Math.ceil(duration + 1); t += step) ticks.push(t);

  const layers = scene ? [...scene.layers].sort((a, b) => b.z_index - a.z_index) : [];

  return (
    <div className="ed-timeline">
      <div className="ed-tl-controls">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button className="ed-btn xs icon" onClick={() => onSeek(0)} title="Go to start">
            <SkipBack size={13} />
          </button>
          <button className="ed-btn xs icon" onClick={() => onSeek(Math.max(0, snapToFrame(sceneTime - 1 / fps, fps)))} title="Prev frame">
            -1f
          </button>
          <button className="ed-btn xs primary" onClick={onTogglePlay} title="Play / Pause (Space)">
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? "Pause" : "Play"}
          </button>
          {onTogglePlayAll && (
            <button
              className={`ed-btn xs ${playAll ? "active" : ""}`}
              onClick={onTogglePlayAll}
              title="Play all scenes continuously from current position"
            >
              {playAll ? "All Scenes" : "This Scene"}
            </button>
          )}
          <button className="ed-btn xs icon" onClick={onStop} title="Stop">
            <Square size={11} />
          </button>
          <button className="ed-btn xs icon" onClick={() => onSeek(Math.min(duration, snapToFrame(sceneTime + 1 / fps, fps)))} title="Next frame">
            +1f
          </button>
          <button className="ed-btn xs icon" onClick={() => onSeek(duration)} title="Go to end">
            <SkipForward size={13} />
          </button>
          <span className="ed-timecode">
            {playAll && totalDuration > 0
              ? `${formatTimecode(sceneOffset + sceneTime, fps)} / ${formatTimecode(totalDuration, fps)}`
              : `${formatTimecode(sceneTime, fps)} / ${formatTimecode(duration, fps)}`}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {selectedLayerId && (
            <>
              <button className="ed-btn xs" onClick={() => onDuplicateLayer(selectedLayerId)} title="Duplicate (Ctrl+D)">
                <Copy size={11} /> Dup
              </button>
              <button className="ed-btn xs danger" onClick={() => onDeleteLayer(selectedLayerId)} title="Delete (Del)">
                <Trash2 size={11} /> Del
              </button>
            </>
          )}
          <button className={`ed-btn xs ${snap ? "active" : ""}`} onClick={() => setSnap(!snap)}>
            Snap
          </button>
          <button className="ed-btn xs icon" onClick={() => setPxPerSec((p) => Math.max(40, p - 25))}>
            <ZoomOut size={12} />
          </button>
          <span style={{ fontSize: 10, color: "#64748b", minWidth: 36, textAlign: "center" }}>{pxPerSec}px</span>
          <button className="ed-btn xs icon" onClick={() => setPxPerSec((p) => Math.min(280, p + 25))}>
            <ZoomIn size={12} />
          </button>
        </div>
      </div>

      <div className="ed-tl-body">
        {/* Track Headers */}
        <div className="ed-tl-headers">
          {layers.map((l) => (
            <div
              key={l.id}
              className="ed-tl-track-hdr"
              style={{ background: l.id === selectedLayerId ? "#172336" : undefined, cursor: "pointer" }}
              onClick={() => onSelectLayer(l.id)}
            >
              <span title={l.name}>{l.name}</span>
              <button
                className="ed-btn xs icon"
                style={{ padding: 2, border: 0, background: "transparent" }}
                title={l.visible ? "Hide layer" : "Show layer"}
                onClick={(e) => {
                  e.stopPropagation();
                  const next = !l.visible;
                  onUpdateLayerLocal(l.id, { visible: next });
                  onCommitLayer(l.id, { visible: next });
                }}
              >
                {l.visible ? <Eye size={11} /> : <EyeOff size={11} color="#64748b" />}
              </button>
              <button
                className="ed-btn xs icon"
                style={{ padding: 2, border: 0, background: "transparent" }}
                title={l.locked ? "Unlock layer" : "Lock layer"}
                onClick={(e) => {
                  e.stopPropagation();
                  const next = !l.locked;
                  onUpdateLayerLocal(l.id, { locked: next });
                  onCommitLayer(l.id, { locked: next });
                }}
              >
                {l.locked ? <Lock size={11} color="#fbbf24" /> : <Unlock size={11} color="#64748b" />}
              </button>
            </div>
          ))}
          {subtitles.length > 0 && (
            <div className="ed-tl-track-hdr">
              <span style={{ color: "#fda4af" }}>Subtitles</span>
            </div>
          )}
          {audioTracks.map((t) => (
            <div key={t.id} className="ed-tl-track-hdr">
              <span style={{ color: "#6ee7b7" }} title={t.name}>{t.name}</span>
              <button
                className="ed-btn xs icon"
                style={{ padding: 2, border: 0, background: "transparent" }}
                onClick={() => onToggleAudioMute(t)}
              >
                {t.muted ? <VolumeX size={11} color="#f43f5e" /> : <Volume2 size={11} color="#34d399" />}
              </button>
            </div>
          ))}
        </div>

        {/* Lanes & Ruler */}
        <div className="ed-tl-lanes" ref={lanesRef}>
          <div style={{ width: totalWidth, position: "relative", minHeight: "100%" }}>
            <div
              className="ed-tl-ruler"
              onMouseDown={(e) => {
                seekFromClientX(e.clientX);
                const onMove = (me: MouseEvent) => seekFromClientX(me.clientX);
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
            >
              {ticks.map((t) => (
                <div key={t} className="ed-tl-tick" style={{ left: t * pxPerSec }}>
                  {t}s
                </div>
              ))}
            </div>

            {layers.map((l) => (
              <div key={l.id} className="ed-tl-lane">
                <div
                  className={`ed-clip ${l.layer_type} ${l.id === selectedLayerId ? "selected" : ""}`}
                  style={{
                    left: l.start_time * pxPerSec,
                    width: Math.max(18, (l.end_time - l.start_time) * pxPerSec),
                    opacity: l.visible ? 1 : 0.4,
                  }}
                  onMouseDown={(e) => startClipDrag(e, l, "move")}
                >
                  <div className="ed-clip-handle left" onMouseDown={(e) => startClipDrag(e, l, "trim-left")} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", paddingLeft: 4 }}>
                    {l.name}
                  </span>
                  <div className="ed-clip-handle right" onMouseDown={(e) => startClipDrag(e, l, "trim-right")} />
                </div>
                {(l.keyframes || []).map((k) => (
                  <div
                    key={k.id}
                    title={`${k.property} = ${k.value} @ ${k.timestamp.toFixed(2)}s (${k.easing})`}
                    style={{
                      position: "absolute",
                      left: k.timestamp * pxPerSec - 4,
                      top: "50%",
                      width: 8,
                      height: 8,
                      background: "#fbbf24",
                      border: "1px solid #000",
                      transform: "translateY(-50%) rotate(45deg)",
                      zIndex: 12,
                      pointerEvents: "none",
                    }}
                  />
                ))}
              </div>
            ))}

            {subtitles.length > 0 && (
              <div className="ed-tl-lane">
                {subtitles
                  .filter((s) => s.end_time > sceneOffset && s.start_time < sceneOffset + duration)
                  .map((s) => {
                    const relStart = Math.max(0, s.start_time - sceneOffset);
                    const relEnd = Math.min(duration, s.end_time - sceneOffset);
                    return (
                      <div
                        key={s.id}
                        className="ed-clip subtitle"
                        style={{
                          left: relStart * pxPerSec,
                          width: Math.max(18, (relEnd - relStart) * pxPerSec),
                        }}
                      >
                        {s.text}
                      </div>
                    );
                  })}
              </div>
            )}

            {audioTracks.map((t) => {
              const relStart = Math.max(0, t.start_time - sceneOffset);
              const relEnd = Math.min(duration, t.start_time + t.duration - sceneOffset);
              if (relEnd <= 0 || relStart >= duration) return <div key={t.id} className="ed-tl-lane" />;
              return (
                <div key={t.id} className="ed-tl-lane">
                  <div
                    className="ed-clip audio"
                    style={{
                      left: relStart * pxPerSec,
                      width: Math.max(20, (relEnd - relStart) * pxPerSec),
                      opacity: t.muted ? 0.35 : 0.9,
                    }}
                  >
                    {t.name} ({Math.round(t.volume * 100)}%)
                  </div>
                </div>
              );
            })}

            <div className="ed-playhead" style={{ left: sceneTime * pxPerSec }} />
          </div>
        </div>
      </div>
    </div>
  );
};
