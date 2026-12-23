import React from "react";
import { staticFile } from "remotion";
import { resolveTheme } from "./theme";

/**
 * CPU-friendly animated mesh gradient: base colour + 4 drifting radial-gradient blobs + film grain.
 * No filter:blur / backdrop-filter (slow on GPU-less Chromium), only gradients and one tiled PNG.
 */
export const MeshBackground: React.FC<{ bg: Record<string, any>; time: number; scale: number }> = ({
  bg,
  scale,
}) => {
  const { look, accent } = resolveTheme(bg);
  const dark = look.id === "dark";
  const o = look.glowOpacity;

  const blob = (color: string, cx: number, cy: number, r: number, alpha: number) =>
    `radial-gradient(circle at ${cx}% ${cy}%, ${color}${alphaHex(alpha * o)} 0%, ${color}00 ${r}%)`;

  const layers = dark
    ? [
        blob(accent.a, 85, 95, 55, 1.0),
        blob(accent.c, 12, 88, 45, 0.7),
        blob(accent.b, 72, 4, 42, 0.55),
        blob(accent.a, 16, 12, 36, 0.35),
      ]
    : [
        blob(accent.b, 14, 92, 58, 1.0),
        blob(accent.c, 90, 86, 52, 0.9),
        blob(accent.a, 86, 8, 45, 0.7),
        blob(accent.c, 10, 10, 40, 0.55),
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
            opacity: look.grain * 0.75,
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
