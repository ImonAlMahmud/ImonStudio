/**
 * Design system: two looks (Aurora Light / Cinematic Dark) x accent presets.
 * Scene background opts in with: { type: "mesh", look: "light" | "dark", accent: "indigo" | ... }
 */
export type LookId = "light" | "dark";
export type AccentId = "indigo" | "sky" | "pink" | "teal" | "orange";

export interface Accent {
  a: string; // primary
  b: string; // secondary glow
  c: string; // tertiary glow
}

export const ACCENTS: Record<AccentId, Accent> = {
  indigo: { a: "#6366f1", b: "#60a5fa", c: "#c084fc" },
  sky: { a: "#2563eb", b: "#38bdf8", c: "#818cf8" },
  pink: { a: "#ec4899", b: "#fb7185", c: "#f9a8d4" },
  teal: { a: "#0d9488", b: "#2dd4bf", c: "#60a5fa" },
  orange: { a: "#f97316", b: "#fbbf24", c: "#fb7185" },
};

export interface LookTheme {
  id: LookId;
  base: string;
  text: string;
  textSoft: string;
  cardBg: string;
  cardBorder: string;
  cardShadow: string;
  glowOpacity: number;
  grain: number;
  vignette: string;
}

export const LOOKS: Record<LookId, LookTheme> = {
  light: {
    id: "light",
    base: "#f5f7ff",
    text: "#0b1020",
    textSoft: "#475069",
    cardBg: "linear-gradient(180deg, rgba(255,255,255,0.92), rgba(255,255,255,0.72))",
    cardBorder: "1px solid rgba(255,255,255,0.9)",
    cardShadow: "0 1px 2px rgba(15,23,42,0.06), 0 12px 32px rgba(79,70,229,0.12), 0 40px 80px rgba(79,70,229,0.10)",
    glowOpacity: 0.55,
    grain: 0.035,
    vignette: "radial-gradient(ellipse 90% 85% at 50% 45%, rgba(255,255,255,0) 60%, rgba(99,102,241,0.07) 100%)",
  },
  dark: {
    id: "dark",
    base: "#05070f",
    text: "#f8fafc",
    textSoft: "#94a3b8",
    cardBg: "linear-gradient(180deg, rgba(30,41,75,0.78), rgba(12,18,40,0.82))",
    cardBorder: "1px solid rgba(148,163,255,0.22)",
    cardShadow: "0 1px 0 rgba(255,255,255,0.08) inset, 0 24px 60px rgba(0,0,0,0.55), 0 0 80px rgba(79,70,229,0.18)",
    glowOpacity: 0.9,
    grain: 0.05,
    vignette: "radial-gradient(ellipse 85% 80% at 50% 45%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.5) 100%)",
  },
};

export function resolveTheme(bg: Record<string, any> | null | undefined) {
  const look = (bg?.look === "dark" ? "dark" : "light") as LookId;
  const accentId = (bg?.accent && ACCENTS[bg.accent as AccentId] ? bg.accent : "indigo") as AccentId;
  return { look: LOOKS[look], accent: ACCENTS[accentId] };
}
