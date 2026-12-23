import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function findSystemBrowser() {
  const candidates = [
    process.env.PVS_BROWSER_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function getArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return fallback;
}

/**
 * Compute a deterministic hash of renderer/src so we reuse the Remotion webpack
 * bundle across renders instead of spending 20-40s re-bundling on every job.
 */
function hashSrcDir(srcDir) {
  const hash = crypto.createHash("sha256");
  const files = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name)
    .sort();
  for (const name of files) {
    hash.update(name);
    hash.update(fs.readFileSync(path.join(srcDir, name)));
  }
  return hash.digest("hex").slice(0, 16);
}

function getPresetOptions(presetName) {
  switch ((presetName || "balanced").toLowerCase()) {
    case "draft":
      return {
        imageFormat: "jpeg",
        jpegQuality: 78,
        x264Preset: "ultrafast",
        crf: 26,
      };
    case "studio":
      return {
        imageFormat: "jpeg",
        jpegQuality: 95,
        x264Preset: "fast",
        crf: 18,
      };
    case "balanced":
    default:
      return {
        imageFormat: "jpeg",
        jpegQuality: 88,
        x264Preset: "veryfast",
        crf: 21,
      };
  }
}

async function getOrCreateBundle(entryPoint) {
  const srcDir = path.join(__dirname, "src");
  const srcHash = hashSrcDir(srcDir);
  const cacheRoot = path.join(__dirname, ".bundle_cache");
  const cachedDir = path.join(cacheRoot, srcHash);

  if (fs.existsSync(path.join(cachedDir, "index.html"))) {
    console.log(`Using cached Remotion bundle (${srcHash}) — skipping rebuild.`);
    return cachedDir;
  }

  fs.mkdirSync(cacheRoot, { recursive: true });
  // Clean stale bundles to save disk space
  for (const entry of fs.readdirSync(cacheRoot)) {
    if (entry !== srcHash) {
      fs.rmSync(path.join(cacheRoot, entry), { recursive: true, force: true });
    }
  }

  console.log("Bundling Remotion composition (first run / source changed)...");
  const bundleLocation = await bundle({
    entryPoint,
    outDir: cachedDir,
    onProgress: (p) => {
      if (p % 25 === 0) console.log(`Bundle: ${p}%`);
    },
  });
  return bundleLocation;
}

async function main() {
  const propsPath = getArg("--props");
  const outputPath = getArg("--output");
  const preset = getArg("--preset", "balanced");
  const totalMemGb = os.totalmem() / (1024 ** 3);
  const cpuCount = os.cpus()?.length || 4;
  const safeDefaultConcurrency = totalMemGb <= 9.5 || cpuCount <= 4 ? 2 : Math.min(4, Math.floor(cpuCount / 2));
  const requestedConcurrency = Number(getArg("--concurrency", String(safeDefaultConcurrency)));
  const concurrency = Math.max(1, Math.min(8, Number.isFinite(requestedConcurrency) ? requestedConcurrency : safeDefaultConcurrency));

  if (!propsPath || !outputPath) {
    console.error(
      "Usage: node render-entry.mjs --props <props.json> --output <out.mp4> [--concurrency 2] [--preset draft|balanced|studio]"
    );
    process.exit(1);
  }

  const inputProps = JSON.parse(fs.readFileSync(propsPath, "utf-8"));
  const entryPoint = path.join(__dirname, "src", "index.ts");
  const presetOpts = getPresetOptions(preset);

  const bundleLocation = await getOrCreateBundle(entryPoint);
  const browserExecutable = findSystemBrowser();
  if (browserExecutable) {
    console.log(`Using system browser: ${browserExecutable}`);
  }

  console.log("Selecting composition...");
  const composition = await selectComposition({
    serveUrl: bundleLocation,
    id: "ProductVideo",
    inputProps,
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions: {
      gl: "angle",
      disableWebSecurity: true,
    },
  });

  console.log(
    `Rendering [Remotion | ${preset}] ${composition.width}x${composition.height} @ ${composition.fps}fps (${composition.durationInFrames} frames, concurrency=${concurrency}, x264=${presetOpts.x264Preset}, crf=${presetOpts.crf})...`
  );

  await renderMedia({
    composition,
    serveUrl: bundleLocation,
    codec: "h264",
    outputLocation: outputPath,
    inputProps,
    concurrency,
    imageFormat: presetOpts.imageFormat,
    jpegQuality: presetOpts.jpegQuality,
    x264Preset: presetOpts.x264Preset,
    crf: presetOpts.crf,
    pixelFormat: "yuv420p",
    hardwareAcceleration: "if-possible",
    offthreadVideoThreads: concurrency <= 2 ? 1 : 2,
    ...(browserExecutable ? { browserExecutable } : {}),
    chromiumOptions: {
      gl: "angle",
      disableWebSecurity: true,
    },
    onProgress: ({ progress }) => {
      console.log(`PROGRESS:${progress.toFixed(4)}`);
    },
  });

  console.log(`DONE:${outputPath}`);
}

main().catch((err) => {
  console.error("RENDER_FAILED:", err?.stack || err);
  process.exit(1);
});
