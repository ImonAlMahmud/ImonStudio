import fs from "node:fs";
import path from "node:path";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildBackgroundCss(bg) {
  if (!bg || typeof bg !== "object") {
    return "linear-gradient(135deg, #0f172a, #1e293b)";
  }
  if (bg.type === "solid") {
    return bg.color1 || "#0f172a";
  }
  const c1 = bg.color1 || "#0f172a";
  const c2 = bg.color2 || "#1e293b";
  const angle = bg.angle ?? 135;
  return `linear-gradient(${angle}deg, ${c1}, ${c2})`;
}

/**
 * Generates a deterministic, self-contained HyperFrames HTML + GSAP composition
 * from the Product Video Studio JSON payload.
 *
 * Follows HyperFrames' HTML-to-video spec:
 * - Root stage with data-composition-id, data-start, data-duration, data-width, data-height, data-fps
 * - Timed scene containers with data-start, data-duration, data-track-index
 * - Paused deterministic GSAP timeline (plus pure-JS fallback seek function)
 * - CPU-friendly CSS (zero backdrop-filter or heavy blur filters)
 */
export function buildHyperFramesProject(payload, outDir) {
  fs.mkdirSync(outDir, { recursive: true });

  const proj = payload.project || {};
  const width = Number(proj.width || 1920);
  const height = Number(proj.height || 1080);
  const fps = Number(proj.fps || 30);
  const totalDuration = Math.max(0.5, Number(proj.total_duration || 5));
  const logicalWidth = height > width ? 1080 : 1920;
  const scaleFactor = width / logicalWidth;
  const compId = String(proj.id || "product-video").replace(/[^a-zA-Z0-9_-]/g, "_");

  const scenes = payload.scenes || [];
  const subtitles = payload.subtitles || [];

  // Copy local gsap.min.js if installed in renderer/node_modules so it works 100% offline
  let gsapScriptTag = "";
  const localGsap = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "node_modules", "gsap", "dist", "gsap.min.js");
  if (fs.existsSync(localGsap)) {
    fs.copyFileSync(localGsap, path.join(outDir, "gsap.min.js"));
    gsapScriptTag = '<script src="./gsap.min.js"></script>';
  }

  const sceneHtml = scenes
    .map((scene, idx) => {
      const bgCss = buildBackgroundCss(scene.background);
      const start = Number(scene.start_offset || 0).toFixed(3);
      const dur = Number(scene.duration_seconds || 5).toFixed(3);
      return `    <section
      class="hf-scene"
      id="scene-${idx}"
      data-scene-index="${idx}"
      data-start="${start}"
      data-duration="${dur}"
      data-track-index="${idx}"
      style="background: ${escapeHtml(bgCss)};"
    >
      <div class="hf-grid"></div>
      <div class="hf-vignette"></div>
      <div class="hf-layers" id="scene-layers-${idx}"></div>
    </section>`;
    })
    .join("\n");

  const safePayloadJson = JSON.stringify(payload).replace(/<\/script>/gi, "<\\/script>");
  const gridStep = Math.max(24, Math.round(56 * scaleFactor));

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, initial-scale=1.0" />
  <title>${escapeHtml(proj.name || "Product Video Studio")} — HyperFrames Composition</title>
  ${gsapScriptTag}
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background: #04070d;
      font-family: 'Plus Jakarta Sans', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    #stage {
      position: relative;
      width: ${width}px;
      height: ${height}px;
      overflow: hidden;
      background: #04070d;
    }
    .hf-scene {
      position: absolute;
      inset: 0;
      overflow: hidden;
      opacity: 0;
      visibility: hidden;
      will-change: transform, opacity;
    }
    .hf-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px);
      background-size: ${gridStep}px ${gridStep}px;
      pointer-events: none;
    }
    .hf-vignette {
      position: absolute;
      inset: 0;
      background: radial-gradient(ellipse 85% 80% at 50% 45%, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.38) 100%);
      pointer-events: none;
    }
    .hf-layers { position: absolute; inset: 0; }
    .hf-layer {
      position: absolute;
      display: flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      will-change: transform, opacity;
    }
    .hf-chrome {
      height: ${Math.max(20, Math.round(32 * scaleFactor))}px;
      width: 100%;
      background: linear-gradient(180deg, #1e293b 0%, #0f172a 100%);
      border-bottom: 1px solid rgba(255,255,255,0.08);
      display: flex;
      align-items: center;
      padding: 0 ${Math.round(14 * scaleFactor)}px;
      gap: ${Math.round(7 * scaleFactor)}px;
      flex-shrink: 0;
    }
    .hf-dot {
      width: ${Math.max(6, Math.round(10 * scaleFactor))}px;
      height: ${Math.max(6, Math.round(10 * scaleFactor))}px;
      border-radius: 50%;
    }
    #hf-subtitle {
      position: absolute;
      left: 50%;
      bottom: ${Math.round(58 * scaleFactor)}px;
      transform: translateX(-50%);
      max-width: 82%;
      padding: ${Math.round(13 * scaleFactor)}px ${Math.round(28 * scaleFactor)}px;
      border-radius: ${Math.round(14 * scaleFactor)}px;
      background: rgba(9, 13, 22, 0.84);
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-shadow: 0 ${Math.round(12 * scaleFactor)}px ${Math.round(32 * scaleFactor)}px rgba(0,0,0,0.45);
      color: #f8fafc;
      font-size: ${Math.round(36 * scaleFactor)}px;
      font-weight: 600;
      text-align: center;
      line-height: 1.32;
      opacity: 0;
      pointer-events: none;
      z-index: 9999;
    }
  </style>
</head>
<body>
  <div
    id="stage"
    data-composition-id="${escapeHtml(compId)}"
    data-start="0"
    data-duration="${totalDuration.toFixed(3)}"
    data-width="${width}"
    data-height="${height}"
    data-fps="${fps}"
  >
${sceneHtml}
    <div id="hf-subtitle"></div>
  </div>

  <script>
    const PAYLOAD = ${safePayloadJson};
    const SCALE = ${scaleFactor};
    const TOTAL_DURATION = ${totalDuration};

    function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
    function easeOut(t) { const x = clamp01(t); return 1 - Math.pow(1 - x, 3); }
    function easeIn(t) { const x = clamp01(t); return x * x * x; }
    function easeInOut(t) { const x = clamp01(t); return x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x+2, 3)/2; }
    function easeOutBack(x) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3*Math.pow(x-1,3) + c1*Math.pow(x-1,2); }
    function applyEasing(t, name) {
      if (name === "linear") return clamp01(t);
      if (name === "easeIn") return easeIn(t);
      if (name === "easeOut") return easeOut(t);
      return easeInOut(t);
    }

    // Build DOM nodes for each scene's layers once
    const sceneEls = [];
    const layerNodes = new Map();

    PAYLOAD.scenes.forEach((scene, si) => {
      const sEl = document.getElementById("scene-" + si);
      const container = document.getElementById("scene-layers-" + si);
      sceneEls.push({ el: sEl, scene });
      const sorted = [...(scene.layers || [])].sort((a, b) => a.z_index - b.z_index);
      sorted.forEach((lyr) => {
        const div = document.createElement("div");
        div.className = "hf-layer";
        div.dataset.layerId = lyr.id;
        div.style.zIndex = String(lyr.z_index || 1);
        const st = lyr.style || {};

        if (lyr.layer_type === "text" || lyr.layer_type === "subtitle") {
          div.style.color = st.color || "#ffffff";
          div.style.fontSize = ((Number(st.fontSize) || 56) * SCALE) + "px";
          div.style.fontWeight = String(st.fontWeight || 700);
          div.style.lineHeight = String(st.lineHeight || 1.12);
          div.style.textAlign = st.textAlign || "center";
          div.style.justifyContent = st.textAlign === "left" ? "flex-start" : st.textAlign === "right" ? "flex-end" : "center";
          div.style.whiteSpace = "pre-wrap";
          div.style.wordBreak = "break-word";
          if (st.letterSpacing) div.style.letterSpacing = (Number(st.letterSpacing) * SCALE) + "px";
          if (st.backgroundColor) {
            div.style.backgroundColor = st.backgroundColor;
            if (st.padding) div.style.padding = (Number(st.padding) * SCALE) + "px " + (Number(st.padding) * 1.45 * SCALE) + "px";
            div.style.boxShadow = st.shadow || "0 " + (10*SCALE) + "px " + (28*SCALE) + "px rgba(0,0,0,0.32)";
          } else {
            div.style.textShadow = st.textShadow || "0 " + (4*SCALE) + "px " + (18*SCALE) + "px rgba(0,0,0,0.35)";
          }
          div.textContent = lyr.content || "";
        } else if ((lyr.layer_type === "image" || lyr.layer_type === "logo") && lyr.asset_url) {
          div.style.flexDirection = "column";
          div.style.overflow = "hidden";
          if (st.deviceFrame === "browser" || st.deviceFrame === "mac") {
            const bar = document.createElement("div");
            bar.className = "hf-chrome";
            bar.innerHTML = '<span class="hf-dot" style="background:#ef4444"></span><span class="hf-dot" style="background:#f59e0b"></span><span class="hf-dot" style="background:#22c55e"></span>';
            div.appendChild(bar);
          }
          const img = document.createElement("img");
          img.src = lyr.asset_url;
          img.style.width = "100%";
          img.style.height = "100%";
          img.style.flex = "1";
          img.style.objectFit = st.objectFit || (lyr.layer_type === "logo" ? "contain" : "cover");
          div.appendChild(img);
          if (lyr.layer_type === "image") {
            div.style.boxShadow = st.shadow || "0 " + (20*SCALE) + "px " + (56*SCALE) + "px rgba(0,0,0,0.45)";
          }
        } else if (lyr.layer_type === "circle" || lyr.layer_type === "ellipse") {
          div.style.borderRadius = "50%";
          const fill = st.fill || "#6366f1";
          if (Number(st.blur || 0) > 6) {
            div.style.background = "radial-gradient(circle, " + fill + " 0%, transparent 70%)";
          } else {
            div.style.backgroundColor = fill;
          }
        } else if (lyr.layer_type === "line") {
          div.style.backgroundColor = st.strokeColor || st.fill || "#38bdf8";
        } else if (lyr.layer_type === "highlight_box") {
          const color = st.borderColor || "#38bdf8";
          const bw = (Number(st.borderWidth) || 4) * SCALE;
          div.style.border = bw + "px solid " + color;
          div.style.backgroundColor = st.fill ? st.fill + "1a" : "transparent";
        } else {
          div.style.backgroundColor = st.fill || "#1e293b";
          div.style.border = st.borderWidth ? (Number(st.borderWidth)*SCALE) + "px solid " + (st.borderColor || "#475569") : "1px solid rgba(255,255,255,0.08)";
          div.style.boxShadow = st.shadow || "0 " + (16*SCALE) + "px " + (44*SCALE) + "px rgba(0,0,0,0.35)";
          if (lyr.content) div.textContent = lyr.content;
        }
        container.appendChild(div);
        layerNodes.set(lyr.id, div);
      });
    });

    const subEl = document.getElementById("hf-subtitle");

    function updateLayerAt(lyr, sceneTime) {
      const el = layerNodes.get(lyr.id);
      if (!el) return;
      if (lyr.visible === false || sceneTime < lyr.start_time || sceneTime > lyr.end_time) {
        el.style.opacity = "0";
        return;
      }
      const st = lyr.style || {};
      let x = lyr.x, y = lyr.y, w = lyr.width, h = lyr.height;
      let sx = lyr.scale_x ?? 1, sy = lyr.scale_y ?? 1, rot = lyr.rotation ?? 0, op = lyr.opacity ?? 1;
      const rad = Number(st.borderRadius || 0);
      const localTime = Math.max(0, sceneTime - lyr.start_time);
      const anim = lyr.animation || {};

      if (anim.entrance && anim.entrance.preset && anim.entrance.preset !== "none") {
        const dur = Math.max(0.05, anim.entrance.duration ?? 0.6);
        const delay = anim.entrance.delay ?? 0;
        const intensity = anim.entrance.intensity ?? 1;
        const raw = clamp01((localTime - delay) / dur);
        const t = applyEasing(raw, anim.entrance.easing || "easeOut");
        switch (anim.entrance.preset) {
          case "fadeIn": op *= t; break;
          case "slideUp": op *= t; y += (1 - t) * 70 * intensity; break;
          case "slideDown": op *= t; y -= (1 - t) * 70 * intensity; break;
          case "slideLeft": op *= t; x += (1 - t) * 110 * intensity; break;
          case "slideRight": op *= t; x -= (1 - t) * 110 * intensity; break;
          case "zoomIn": op *= t; sx *= 0.65 + 0.35 * t; sy *= 0.65 + 0.35 * t; break;
          case "scaleUp": op *= t; sx *= 0.3 + 0.7 * t; sy *= 0.3 + 0.7 * t; break;
          case "popIn": { const b = easeOutBack(raw); op *= clamp01(raw * 2); sx *= Math.max(0, b); sy *= Math.max(0, b); break; }
          case "typewriter":
            if (lyr.content) el.textContent = lyr.content.slice(0, Math.floor(raw * lyr.content.length));
            break;
          default: break;
        }
      }

      if (anim.exit && anim.exit.preset && anim.exit.preset !== "none") {
        const dur = Math.max(0.05, anim.exit.duration ?? 0.5);
        if (sceneTime >= lyr.end_time - dur) {
          const t = applyEasing(clamp01((sceneTime - (lyr.end_time - dur)) / dur), anim.exit.easing || "easeIn");
          op *= (1 - t);
        }
      }

      if (anim.emphasis && anim.emphasis.preset === "pulse") {
        const s = 1 + Math.sin(localTime * 4.5) * 0.045 * (anim.emphasis.intensity ?? 0.5);
        sx *= s; sy *= s;
      }

      if ((lyr.layer_type === "circle" || lyr.layer_type === "ellipse") && Number(st.blur || 0) > 6) {
        op *= Number(st.opacity || 0.35);
      }

      el.style.left = (x * SCALE) + "px";
      el.style.top = (y * SCALE) + "px";
      el.style.width = (w * SCALE) + "px";
      el.style.height = (h * SCALE) + "px";
      el.style.borderRadius = (lyr.layer_type === "circle" || lyr.layer_type === "ellipse") ? "50%" : (rad * SCALE) + "px";
      el.style.opacity = String(clamp01(op));
      el.style.transform = "translate(-50%, -50%) rotate(" + rot + "deg) scale(" + sx + ", " + sy + ")";
    }

    function renderAtTime(t) {
      let activeIdx = PAYLOAD.scenes.findIndex((s) => t >= s.start_offset && t < s.start_offset + s.duration_seconds);
      if (activeIdx === -1) activeIdx = PAYLOAD.scenes.length - 1;

      sceneEls.forEach(({ el, scene }, idx) => {
        if (idx === activeIdx) {
          const st = Math.max(0, t - scene.start_offset);
          const trDur = Math.max(0.05, scene.transition_duration || 0.5);
          const p = easeInOut(Math.min(1, st / trDur));
          el.style.visibility = "visible";
          el.style.zIndex = "2";
          el.style.opacity = (scene.transition && scene.transition !== "none" && st < trDur) ? String(p) : "1";
          el.style.transform = scene.transition === "slide" && st < trDur ? "translateX(" + ((1-p)*100) + "%)" : "none";
          (scene.layers || []).forEach((l) => updateLayerAt(l, st));
        } else if (idx === activeIdx - 1) {
          const next = PAYLOAD.scenes[activeIdx];
          const st = Math.max(0, t - next.start_offset);
          const trDur = Math.max(0.05, next.transition_duration || 0.5);
          if (st < trDur && next.transition && next.transition !== "none") {
            el.style.visibility = "visible";
            el.style.zIndex = "1";
            el.style.opacity = "1";
            (scene.layers || []).forEach((l) => updateLayerAt(l, scene.duration_seconds));
          } else {
            el.style.visibility = "hidden";
            el.style.opacity = "0";
          }
        } else {
          el.style.visibility = "hidden";
          el.style.opacity = "0";
        }
      });

      const sub = (PAYLOAD.subtitles || []).find((s) => t >= s.start_time && t <= s.end_time);
      if (sub) {
        subEl.textContent = sub.text;
        subEl.style.opacity = "1";
      } else {
        subEl.style.opacity = "0";
      }
    }

    // Register deterministic paused GSAP master timeline for HyperFrames frame-by-frame capture
    const proxy = { t: 0 };
    if (window.gsap) {
      const master = window.gsap.timeline({ paused: true });
      master.to(proxy, {
        t: TOTAL_DURATION,
        duration: TOTAL_DURATION,
        ease: "none",
        onUpdate: () => renderAtTime(proxy.t),
      });
      window.__HYPERFRAMES_TIMELINE__ = master;
      if (typeof window.hyperframesRegisterTimeline === "function") {
        window.hyperframesRegisterTimeline(master);
      }
    }

    // Deterministic seek hook compatible with HyperFrames & browser preview
    window.__hyperframesSeek = (seconds) => {
      const clamped = Math.max(0, Math.min(TOTAL_DURATION, Number(seconds) || 0));
      if (window.__HYPERFRAMES_TIMELINE__) {
        window.__HYPERFRAMES_TIMELINE__.time(clamped);
      }
      renderAtTime(clamped);
    };

    // Initial frame 0 render
    renderAtTime(0);

    // If opened interactively in a normal browser with ?autoplay=1, play in real time
    if (new URLSearchParams(location.search).get("autoplay") === "1") {
      const startMs = performance.now();
      const tick = (now) => {
        const elapsed = ((now - startMs) / 1000) % TOTAL_DURATION;
        window.__hyperframesSeek(elapsed);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  </script>
</body>
</html>
`;

  const indexPath = path.join(outDir, "index.html");
  fs.writeFileSync(indexPath, html, "utf-8");
  fs.writeFileSync(
    path.join(outDir, "composition.json"),
    JSON.stringify({ id: compId, width, height, fps, duration: totalDuration }, null, 2),
    "utf-8"
  );
  return { indexPath, outDir };
}
