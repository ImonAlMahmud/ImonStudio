import React from "react";
import { staticFile } from "remotion";
import { resolveTheme } from "./theme";

/**
 * CPU-friendly animated mesh gradient: base colour + 4 drifting radial-gradient blobs + film grain.
 * No filter:blur / backdrop-filter (slow on GPU-less Chromium), only gradients and one tiled PNG.
 */
export const MeshBackground: React.FC<{ bg: Record<string, any>; time: number; scale: number }> = ({
  bg,
  time,
  scale,
}) => {
  const { look, accent } = resolveTheme(bg);
  const speed = Number(bg?.speed ?? 0.35);
  const t = time * speed;
  const dark = look.id === "dark";
  const o = look.glowOpacity;

  const blob = (
    color: string,
    cx: number,
    cy: number,
    r: number,
    ax: number,
    ay: number,
    ph: number,
    alpha: number
  ) => {
    const x = cx + Math.sin(t * 1.0 + ph) * ax;
    const y = cy + Math.cos(t * 0.8 + ph * 1.7) * ay;
    return `radial-gradient(circle at ${x.toFixed(2)}% ${y.toFixed(2)}%, ${color}${alphaHex(alpha * o)} 0%, ${color}00 ${r}%)`;
  };

  const layers = dark
    ? [
        blob(accent.a, 85, 100, 55, 6, 5, 0.0, 1.0),
        blob(accent.c, 10, 90, 45, 5, 6, 2.1, 0.7),
        blob(accent.b, 70, 0, 40, 6, 4, 4.0, 0.55),
        blob(accent.a, 15, 10, 35, 4, 5, 5.5, 0.35),
      ]
    : [
        blob(accent.b, 12, 95, 60, 6, 5, 0.0, 1.0),
        blob(accent.c, 92, 88, 52, 5, 6, 2.1, 0.9),
        blob(accent.a, 88, 6, 45, 6, 4, 4.0, 0.7),
        blob(accent.c, 8, 8, 40, 4, 5, 5.5, 0.55),
      ];

  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `${layers.join(",")}, ${look.base}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: look.vignette,
          pointerEvents: "none",
        }}
      />
      {bg?.grain !== false && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `url(${staticFile("grain.png")})`,
            backgroundSize: `${256 * scale}px ${256 * scale}px`,
            opacity: look.grain * 1.4,
            pointerEvents: "none",
          }}
        />
      )}
    </>
  );
};

function alphaHex(a: number): string {
  return Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, "0");
}
