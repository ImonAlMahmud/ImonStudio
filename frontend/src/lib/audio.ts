import { sfxFileUrl } from "./api";

/** One shared <audio> so only one library sound plays at a time (SFX / BGM preview). */
let current: HTMLAudioElement | null = null;
let currentKey: string | null = null;
const listeners = new Set<(key: string | null) => void>();

function emit() {
  listeners.forEach((l) => l(currentKey));
}

export function onPlayingChange(cb: (key: string | null) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function stopLibraryAudio() {
  if (current) {
    current.pause();
    current.src = "";
  }
  current = null;
  currentKey = null;
  emit();
}

export function toggleLibraryAudio(key: string, url: string, opts?: { volume?: number; loop?: boolean }) {
  if (currentKey === key) {
    stopLibraryAudio();
    return;
  }
  stopLibraryAudio();
  const a = new Audio(url);
  a.volume = opts?.volume ?? 0.9;
  a.loop = !!opts?.loop;
  a.onended = () => {
    if (current === a) stopLibraryAudio();
  };
  a.onerror = () => {
    if (current === a) stopLibraryAudio();
  };
  current = a;
  currentKey = key;
  emit();
  void a.play().catch(() => stopLibraryAudio());
}

export function getPlayingAudio(): HTMLAudioElement | null {
  return current;
}

// ---------------------------------------------------------------------------------------
// Auto-SFX cue mapper (rule based).  The same rules will drive the backend render mix.
// ---------------------------------------------------------------------------------------
export interface SfxCue {
  t: number;        // seconds from video start
  file: string;     // relative path inside assets/sfx
  label: string;
  volume: number;
}

const CATEGORY: Record<string, string> = {
  whoosh_soft: "transition", whoosh_fast: "transition", swoosh_air: "transition", light_sweep: "transition",
  push_slide: "transition", zoom_through: "transition", pop: "ui", pop_small: "ui", click: "ui",
  stat_hit: "data", sparkle: "emphasis", impact_soft: "emphasis", impact_deep: "emphasis", chime_success: "notification",
};

const TRANSITION_SFX: Record<string, string> = {
  slide: "push_slide", push: "push_slide", zoom: "zoom_through", wipe: "whoosh_fast",
  fade: "swoosh_air", crossfade: "swoosh_air", blur: "light_sweep", dipToBlack: "whoosh_soft",
};

const POP_PRESETS = new Set(["popIn", "bounceIn", "scaleUp", "zoomIn"]);

export function buildSfxCues(scenes: any[], look: "light" | "dark"): SfxCue[] {
  const cues: SfxCue[] = [];
  const add = (t: number, sfx: string, volume: number, label: string, variation: number) => {
    const maxVar = ["zoom_through", "light_sweep", "stat_hit", "impact_soft"].includes(sfx) ? 2 : 3;
    const v = (variation % maxVar) + 1;
    cues.push({ t: Math.max(0, t), file: `${look}/${CATEGORY[sfx]}/${sfx}_v${v}.wav`, label, volume });
  };
  let offset = 0;
  scenes.forEach((sc, si) => {
    const dur = sc.duration_seconds || 4;
    if (si === 0) add(0.05, "light_sweep", 0.45, "Intro sweep", 0);
    else add(offset - 0.1, TRANSITION_SFX[sc.transition as string] || "swoosh_air", 0.55, `Transition (${sc.transition || "fade"})`, si);
    let pops = 0;
    let lastPop = -1;
    const layers = [...(sc.layers || [])].sort((a: any, b: any) => (a.animation?.entrance?.delay ?? 0) - (b.animation?.entrance?.delay ?? 0));
    for (const l of layers) {
      const ent = l.animation?.entrance;
      const t = offset + (l.start_time ?? 0) + (ent?.delay ?? 0);
      const name = String(l.name || "");
      if (name === "Big Stat") add(t + 0.05, "stat_hit", 0.6, "Stat reveal", si);
      else if (name === "CTA Button") add(t + 0.15, "sparkle", 0.5, "CTA sparkle", si);
      else if (ent && POP_PRESETS.has(ent.preset) && pops < 4 && t - lastPop > 0.12) {
        add(t, "pop", 0.38, `Pop: ${name.slice(0, 18)}`, pops + si);
        pops++;
        lastPop = t;
      }
    }
    offset += dur;
  });
  return cues.sort((a, b) => a.t - b.t);
}

export const cueUrl = (c: SfxCue) => sfxFileUrl(c.file);
