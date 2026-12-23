// Deterministic frame-based keyframe & animation preset engine
// Shared identically between the Editor Preview Canvas and Remotion Renderer.

export type EasingName = "linear" | "easeIn" | "easeOut" | "easeInOut" | "cubicBezier";

export interface EngineKeyframe {
  id?: string;
  property: string;
  timestamp: number; // seconds relative to scene start
  value: number;
  easing: string;
  bezier?: number[];
}

export interface PresetConfig {
  preset?: string;
  duration?: number;
  delay?: number;
  easing?: string;
  intensity?: number; // 0..1
  direction?: string;
}

export interface LayerAnimation {
  entrance?: PresetConfig;
  exit?: PresetConfig;
  emphasis?: PresetConfig;
  advanced?: PresetConfig;
}

export interface EngineLayer {
  id: string;
  name: string;
  layer_type: string;
  content: string;
  asset_url?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  scale_x: number;
  scale_y: number;
  rotation: number;
  opacity: number;
  z_index: number;
  start_time: number;
  end_time: number;
  visible: boolean;
  style: Record<string, any>;
  animation: LayerAnimation;
  keyframes: EngineKeyframe[];
}

export interface ComputedTransform {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  rotateX: number;
  rotateY: number;
  perspective: number;
  opacity: number;
  blur: number;
  borderRadius: number;
  drawProgress: number; // 0..1 for drawOn / animatedBorder
  revealChars: number | null; // for typewriter
  clipPath: string | null; // for maskReveal / textReveal
  glowIntensity: number; // 0..1
  visibleAtTime: boolean;
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// Newton-Raphson cubic bezier evaluator
function cubicBezierAt(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  let u = t;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - t;
    if (Math.abs(err) < 1e-4) break;
    const dx = sampleDX(u);
    if (Math.abs(dx) < 1e-6) break;
    u -= err / dx;
  }
  return sampleY(clamp01(u));
}

export function applyEasing(t: number, easing = "easeInOut", bezier?: number[]): number {
  const x = clamp01(t);
  switch (easing) {
    case "linear":
      return x;
    case "easeIn":
      return x * x * x;
    case "easeOut":
      return 1 - Math.pow(1 - x, 3);
    case "cubicBezier":
      if (bezier && bezier.length === 4) {
        return cubicBezierAt(x, bezier[0], bezier[1], bezier[2], bezier[3]);
      }
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "easeInOut":
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

function easeOutBounce(x: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}

function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function interpolateKeyframes(
  keyframes: EngineKeyframe[],
  property: string,
  time: number,
  fallback: number
): number {
  const list = keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.timestamp - b.timestamp);
  if (list.length === 0) return fallback;
  if (time <= list[0].timestamp) return list[0].value;
  if (time >= list[list.length - 1].timestamp) return list[list.length - 1].value;

  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (time >= a.timestamp && time <= b.timestamp) {
      const span = b.timestamp - a.timestamp;
      if (span <= 0) return b.value;
      const rawT = (time - a.timestamp) / span;
      const easedT = applyEasing(rawT, b.easing || a.easing, b.bezier || a.bezier);
      return a.value + (b.value - a.value) * easedT;
    }
  }
  return fallback;
}

export function computeLayerState(
  layer: EngineLayer,
  sceneTime: number
): ComputedTransform {
  const baseRadius = Number(layer.style?.borderRadius ?? 0);
  const baseBlur = Number(layer.style?.blur ?? 0);

  const visibleAtTime =
    layer.visible !== false &&
    sceneTime >= layer.start_time &&
    sceneTime <= layer.end_time;

  let x = interpolateKeyframes(layer.keyframes || [], "x", sceneTime, layer.x);
  let y = interpolateKeyframes(layer.keyframes || [], "y", sceneTime, layer.y);
  let width = interpolateKeyframes(layer.keyframes || [], "width", sceneTime, layer.width);
  let height = interpolateKeyframes(layer.keyframes || [], "height", sceneTime, layer.height);
  let scaleX = interpolateKeyframes(layer.keyframes || [], "scale_x", sceneTime, layer.scale_x ?? 1);
  let scaleY = interpolateKeyframes(layer.keyframes || [], "scale_y", sceneTime, layer.scale_y ?? 1);
  let rotation = interpolateKeyframes(layer.keyframes || [], "rotation", sceneTime, layer.rotation ?? 0);
  let rotateX = Number(layer.style?.tiltAngleX ?? 0);
  let rotateY = Number(layer.style?.tiltAngleY ?? 0);
  const perspective = Number(layer.style?.perspective ?? 920);
  let opacity = interpolateKeyframes(layer.keyframes || [], "opacity", sceneTime, layer.opacity ?? 1);
  let blur = interpolateKeyframes(layer.keyframes || [], "blur", sceneTime, baseBlur);
  let borderRadius = interpolateKeyframes(layer.keyframes || [], "border_radius", sceneTime, baseRadius);

  let drawProgress = 1;
  let revealChars: number | null = null;
  let clipPath: string | null = null;
  let glowIntensity = layer.style?.glow ? 0.6 : 0;

  const localTime = Math.max(0, sceneTime - layer.start_time);
  const clipDuration = Math.max(0.05, layer.end_time - layer.start_time);
  const anim = layer.animation || {};

  // ── Entrance Presets ──
  const ent = anim.entrance;
  if (ent?.preset && ent.preset !== "none") {
    const delay = ent.delay ?? 0;
    const dur = Math.max(0.05, ent.duration ?? 0.6);
    const intensity = ent.intensity ?? 1;
    const raw = clamp01((localTime - delay) / dur);
    const t = applyEasing(raw, ent.easing || "easeOut");

    switch (ent.preset) {
      case "fadeIn":
        opacity *= t;
        break;
      case "slideUp":
        opacity *= t;
        y += (1 - t) * 70 * intensity;
        break;
      case "slideDown":
        opacity *= t;
        y -= (1 - t) * 70 * intensity;
        break;
      case "slideLeft":
        opacity *= t;
        x += (1 - t) * 110 * intensity;
        break;
      case "slideRight":
        opacity *= t;
        x -= (1 - t) * 110 * intensity;
        break;
      case "zoomIn":
        opacity *= t;
        scaleX *= 0.65 + 0.35 * t;
        scaleY *= 0.65 + 0.35 * t;
        break;
      case "scaleUp":
        opacity *= t;
        scaleX *= 0.3 + 0.7 * t;
        scaleY *= 0.3 + 0.7 * t;
        break;
      case "popIn": {
        const b = easeOutBack(raw);
        opacity *= clamp01(raw * 2);
        scaleX *= Math.max(0, b);
        scaleY *= Math.max(0, b);
        break;
      }
      case "bounceIn": {
        const b = easeOutBounce(raw);
        opacity *= clamp01(raw * 2);
        scaleX *= 0.4 + 0.6 * b;
        scaleY *= 0.4 + 0.6 * b;
        break;
      }
      case "typewriter":
        if (layer.content) {
          revealChars = Math.floor(raw * layer.content.length);
        }
        break;
      case "textReveal":
      case "maskReveal": {
        const pct = Math.round((1 - t) * 100);
        clipPath = `inset(0 ${pct}% 0 0)`;
        break;
      }
      case "drawOn":
      case "animatedBorder":
        drawProgress = t;
        break;
      case "angleZoomIn": {
        const dir = ent.direction === "left" ? -1 : 1;
        opacity *= clamp01(raw * 2.0);
        const back = easeOutBack(raw);
        scaleX *= 0.68 + 0.32 * back;
        scaleY *= 0.68 + 0.32 * back;
        rotateY += (1 - t) * 26 * intensity * dir;
        rotateX += (1 - t) * 12 * intensity;
        y += (1 - t) * 55 * intensity;
        break;
      }
      case "morphIn": {
        opacity *= clamp01(raw * 2.4);
        const m = easeOutBack(raw);
        scaleX *= 0.42 + 0.58 * m;
        scaleY *= 0.42 + 0.58 * m;
        const targetR = baseRadius > 0 ? baseRadius : 20;
        borderRadius = targetR + (1 - t) * 180 * intensity;
        const radPct = Math.round(18 + 82 * t);
        clipPath = `inset(0% 0% 0% 0% round ${Math.round((1 - t) * 140)}px)`;
        if (radPct < 98) {
          clipPath = `circle(${radPct}% at 50% 50%)`;
        }
        break;
      }
        break;
      case "kenBurns": {
        const kp = clamp01(localTime / clipDuration);
        scaleX *= 1 + 0.12 * intensity * kp;
        scaleY *= 1 + 0.12 * intensity * kp;
        x += Math.sin(kp * Math.PI * 0.5) * 20 * intensity;
        break;
      }
      case "cameraZoom": {
        const kp = applyEasing(clamp01(localTime / clipDuration), "easeInOut");
        scaleX *= 1 + 0.25 * intensity * kp;
        scaleY *= 1 + 0.25 * intensity * kp;
        break;
      }
      case "parallax": {
        const kp = clamp01(localTime / clipDuration);
        y += (kp - 0.5) * -60 * intensity;
        break;
      }
      default:
        break;
    }
  }

  // ── Exit Presets ──
  const ext = anim.exit;
  if (ext?.preset && ext.preset !== "none") {
    const dur = Math.max(0.05, ext.duration ?? 0.5);
    const intensity = ext.intensity ?? 1;
    const exitStart = layer.end_time - dur;
    if (sceneTime >= exitStart) {
      const raw = clamp01((sceneTime - exitStart) / dur);
      const t = applyEasing(raw, ext.easing || "easeIn");
      switch (ext.preset) {
        case "fadeOut":
          opacity *= 1 - t;
          break;
        case "slideOut":
          opacity *= 1 - t;
          y -= t * 70 * intensity;
          break;
        case "zoomOut":
          opacity *= 1 - t;
          scaleX *= 1 + 0.25 * t;
          scaleY *= 1 + 0.25 * t;
          break;
        case "scaleDown":
          opacity *= 1 - t;
          scaleX *= Math.max(0.01, 1 - 0.6 * t);
          scaleY *= Math.max(0.01, 1 - 0.6 * t);
          break;
        default:
          break;
      }
    }
  }

  // ── Emphasis Presets ──
  const emp = anim.emphasis;
  if (emp?.preset && emp.preset !== "none") {
    const intensity = emp.intensity ?? 0.5;
    switch (emp.preset) {
      case "pulse": {
        const s = 1 + Math.sin(localTime * 4.5) * 0.045 * intensity;
        scaleX *= s;
        scaleY *= s;
        break;
      }
      case "shake": {
        const envelope = Math.max(0, 1 - (localTime % 2.0) / 0.8);
        x += Math.sin(localTime * 42) * 10 * intensity * envelope;
        break;
      }
      case "bounce": {
        y -= Math.abs(Math.sin(localTime * 4)) * 18 * intensity;
        break;
      }
      case "floating": {
        y += Math.sin(localTime * 2.2) * 12 * intensity;
        break;
      }
      case "glow":
      case "attentionHighlight": {
        glowIntensity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(localTime * 4)) * intensity;
        break;
      }
      case "flash": {
        opacity *= 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(localTime * 10));
        break;
      }
      default:
        break;
    }
  }

  // ── Advanced Presets ──
  const adv = anim.advanced;
  if (adv?.preset && adv.preset !== "none") {
    const intensity = adv.intensity ?? 1;
    const kp = clamp01(localTime / clipDuration);
    if (adv.preset === "kenBurns") {
      scaleX *= 1 + 0.14 * intensity * kp;
      scaleY *= 1 + 0.14 * intensity * kp;
    } else if (adv.preset === "parallax") {
      y += (kp - 0.5) * -50 * intensity;
    } else if (adv.preset === "cameraZoom") {
      const eased = applyEasing(kp, "easeInOut");
      scaleX *= 1 + 0.3 * intensity * eased;
      scaleY *= 1 + 0.3 * intensity * eased;
    } else if (adv.preset === "angleZoom") {
      const eased = applyEasing(kp, "easeInOut");
      const dir = adv.direction === "left" ? -1 : 1;
      scaleX *= 0.93 + 0.14 * intensity * eased;
      scaleY *= 0.93 + 0.14 * intensity * eased;
      rotateY += (0.5 - eased) * 20 * intensity * dir;
      rotateX += Math.sin(kp * Math.PI) * 6 * intensity;
    } else if (adv.preset === "focusZoom") {
      // Smoothly zooms into target area during middle of clip, holds, and eases back
      const focusCurve = Math.sin(kp * Math.PI);
      const zAmt = 0.28 * intensity * focusCurve;
      scaleX *= 1 + zAmt;
      scaleY *= 1 + zAmt;
      rotateY += focusCurve * 4 * intensity;
    } else if (adv.preset === "morphPulse") {
      const wave = 0.5 + 0.5 * Math.sin(localTime * 2.4);
      const baseR = borderRadius > 0 ? borderRadius : 18;
      borderRadius = baseR + wave * 12 * intensity;
      scaleX *= 1 + wave * 0.025 * intensity;
      scaleY *= 1 + wave * 0.025 * intensity;
    } else if (adv.preset === "drawOn" || adv.preset === "animatedBorder") {
      drawProgress = clamp01(localTime / Math.max(0.2, adv.duration ?? 0.8));
    }
  }

  return {
    x,
    y,
    width,
    height,
    scaleX,
    scaleY,
    rotation,
    rotateX,
    rotateY,
    perspective,
    opacity: clamp01(opacity),
    blur: Math.max(0, blur),
    borderRadius: Math.max(0, borderRadius),
    drawProgress,
    revealChars,
    clipPath,
    glowIntensity,
    visibleAtTime,
  };
}

export function buildBackgroundCss(bg: Record<string, any> | null | undefined): string {
  if (!bg || typeof bg !== "object") {
    return "linear-gradient(135deg, #0f172a, #1e293b)";
  }
  if (bg.type === "mesh") {
    const dark = bg.look === "dark";
    const acc = String(bg.accent || "indigo");
    const lightAcc: Record<string, [string, string]> = {
      teal: ["rgba(20,184,166,0.28)", "rgba(56,189,248,0.22)"],
      sky: ["rgba(14,165,233,0.28)", "rgba(99,102,241,0.20)"],
      pink: ["rgba(236,72,153,0.24)", "rgba(168,85,247,0.20)"],
      orange: ["rgba(249,115,22,0.24)", "rgba(251,191,36,0.20)"],
      indigo: ["rgba(99,102,241,0.26)", "rgba(56,189,248,0.20)"],
    };
    const darkAcc: Record<string, [string, string]> = {
      teal: ["rgba(13,148,136,0.34)", "rgba(56,189,248,0.20)"],
      sky: ["rgba(2,132,199,0.34)", "rgba(99,102,241,0.22)"],
      pink: ["rgba(219,39,119,0.32)", "rgba(139,92,246,0.22)"],
      orange: ["rgba(234,88,12,0.32)", "rgba(245,158,11,0.20)"],
      indigo: ["rgba(79,70,229,0.34)", "rgba(56,189,248,0.20)"],
    };
    const [g1, g2] = (dark ? darkAcc : lightAcc)[acc] || (dark ? darkAcc.indigo : lightAcc.indigo);
    const base = dark
      ? "linear-gradient(135deg, #070b14 0%, #0f172a 55%, #091124 100%)"
      : "linear-gradient(135deg, #f8fafc 0%, #eef2ff 52%, #e0f2fe 100%)";
    return `radial-gradient(65% 60% at 18% 22%, ${g1} 0%, transparent 70%), radial-gradient(60% 55% at 82% 76%, ${g2} 0%, transparent 70%), ${base}`;
  }
  if (bg.type === "solid") {
    return bg.color1 || "#0f172a";
  }
  const c1 = bg.color1 || "#0f172a";
  const c2 = bg.color2 || "#1e293b";
  const angle = bg.angle ?? 135;
  return `linear-gradient(${angle}deg, ${c1}, ${c2})`;
}

export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, seconds);
  const totalFrames = Math.round(safe * fps);
  const ff = totalFrames % fps;
  const totalSec = Math.floor(totalFrames / fps);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60);
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}:${String(ff).padStart(2, "0")}`;
}

export function snapToFrame(seconds: number, fps = 30): number {
  return Math.round(Math.max(0, seconds) * fps) / fps;
}
