import { AudioTrack, assetFileUrl } from "./api";

/**
 * Synchronizes HTMLAudioElement instances with the Studio Editor playhead.
 * Supports multi-track voiceover + BGM + SFX with live auto-ducking.
 */
export class StudioAudioMixer {
  private elements = new Map<string, HTMLAudioElement>();

  sync(tracks: AudioTrack[], projectTime: number, playing: boolean) {
    const activeIds = new Set(tracks.map((t) => t.id));
    for (const [id, el] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        el.pause();
        el.src = "";
        this.elements.delete(id);
      }
    }

    if (!playing) {
      this.pauseAll();
      return;
    }

    const hasSolo = tracks.some((t) => t.solo);
    const voActive = tracks.some(
      (t) =>
        t.track_type === "voiceover" &&
        !t.muted &&
        (!hasSolo || t.solo) &&
        projectTime >= t.start_time &&
        projectTime < t.start_time + t.duration
    );

    for (const trk of tracks) {
      if (!trk.asset_id || trk.muted || (hasSolo && !trk.solo)) {
        this.elements.get(trk.id)?.pause();
        continue;
      }

      const inRange = projectTime >= trk.start_time && projectTime < trk.start_time + trk.duration;
      if (!inRange) {
        this.elements.get(trk.id)?.pause();
        continue;
      }

      let el = this.elements.get(trk.id);
      const srcUrl = assetFileUrl(trk.asset_id);
      if (!el) {
        el = new Audio(srcUrl);
        el.preload = "auto";
        this.elements.set(trk.id, el);
      }

      const baseVol = Math.max(0, Math.min(1, trk.volume));
      const targetVol =
        trk.ducking_enabled && trk.track_type !== "voiceover" && voActive
          ? Math.max(0, Math.min(1, baseVol * (trk.ducking_level ?? 0.25)))
          : baseVol;
      el.volume = targetVol;

      const targetTime = Math.max(0, (trk.trim_start || 0) + (projectTime - trk.start_time));
      if (Math.abs(el.currentTime - targetTime) > 0.22) {
        try {
          el.currentTime = targetTime;
        } catch {
          // ignore if metadata not loaded yet
        }
      }

      if (el.paused) {
        void el.play().catch(() => undefined);
      }
    }
  }

  pauseAll() {
    for (const el of this.elements.values()) {
      if (!el.paused) el.pause();
    }
  }

  dispose() {
    for (const el of this.elements.values()) {
      el.pause();
      el.src = "";
    }
    this.elements.clear();
  }
}
