import fs from "node:fs";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildHyperFramesProject } from "./hyperframes-builder.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function findHyperFramesBin() {
  const isWin = process.platform === "win32";
  const localBin = path.join(
    __dirname,
    "node_modules",
    ".bin",
    isWin ? "hyperframes.cmd" : "hyperframes"
  );
  if (fs.existsSync(localBin)) return localBin;

  const probe = spawnSync(isWin ? "where" : "which", ["hyperframes"], {
    encoding: "utf-8",
    shell: isWin,
  });
  if (probe.status === 0 && probe.stdout.trim()) {
    return probe.stdout.trim().split(/\r?\n/)[0];
  }
  return null;
}

function runFallbackRemotion(propsPath, outputPath, concurrency, preset) {
  console.log("[HyperFrames] Falling back to optimized Remotion engine so render completes seamlessly...");
  const remotionScript = path.join(__dirname, "render-entry.mjs");
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        remotionScript,
        "--props", propsPath,
        "--output", outputPath,
        "--concurrency", String(concurrency),
        "--preset", String(preset),
      ],
      { cwd: __dirname, stdio: "inherit" }
    );
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Remotion fallback exited with code ${code}`));
    });
    child.on("error", reject);
  });
}

async function main() {
  const propsPath = getArg("--props");
  const outputPath = getArg("--output");
  const concurrency = Math.max(1, Number(getArg("--concurrency", "2")));
  const preset = getArg("--preset", "balanced");

  if (!propsPath || !outputPath) {
    console.error(
      "Usage: node hyperframes-render.mjs --props <props.json> --output <out.mp4> [--concurrency 2] [--preset draft|balanced|studio]"
    );
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(propsPath, "utf-8"));
  const outDir = path.dirname(path.resolve(outputPath));
  const baseName = path.basename(outputPath, path.extname(outputPath));
  const hfDir = path.join(outDir, `${baseName}_hyperframes`);

  console.log(`[HyperFrames] Generating editable HTML + GSAP composition in: ${hfDir}`);
  const { indexPath } = buildHyperFramesProject(payload, hfDir);
  console.log(`[HyperFrames] HTML composition ready: ${indexPath}`);
  console.log("PROGRESS:0.0800");

  const hfBin = findHyperFramesBin();
  if (!hfBin) {
    console.log("[HyperFrames] CLI not installed in node_modules (run: cd renderer && npm install hyperframes).");
    await runFallbackRemotion(propsPath, outputPath, concurrency, preset);
    return;
  }

  const crfMap = { draft: "26", balanced: "21", studio: "18" };
  const crf = crfMap[preset] || "21";
  const fps = String(payload.project?.fps || 30);

  console.log(`[HyperFrames] Rendering with CLI: ${hfBin} (fps=${fps}, crf=${crf}, workers=${concurrency})`);

  const args = [
    "render",
    hfDir,
    "--output", path.resolve(outputPath),
    "--fps", fps,
    "--crf", crf,
    "--workers", String(concurrency),
  ];

  const isWin = process.platform === "win32";
  const code = await new Promise((resolve) => {
    const child = spawn(hfBin, args, {
      cwd: hfDir,
      shell: isWin,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const handleLine = (chunk) => {
      const text = chunk.toString("utf-8");
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        // Parse percentage progress if HyperFrames CLI prints it (e.g., "42%" or "42/150")
        const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        if (pctMatch) {
          const pct = Math.max(0, Math.min(100, parseFloat(pctMatch[1]))) / 100;
          console.log(`PROGRESS:${(0.1 + pct * 0.88).toFixed(4)}`);
        } else {
          console.log(`[HyperFrames] ${line}`);
        }
      }
    };
    child.stdout.on("data", handleLine);
    child.stderr.on("data", handleLine);
    child.on("close", (c) => resolve(c ?? 1));
    child.on("error", () => resolve(1));
  });

  if (code !== 0 || !fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    console.log(`[HyperFrames] CLI returned code ${code}; using optimized Remotion fallback (HyperFrames HTML project kept at ${hfDir}).`);
    await runFallbackRemotion(propsPath, outputPath, concurrency, preset);
    return;
  }

  console.log("PROGRESS:1.0000");
  console.log(`DONE:${outputPath}`);
}

main().catch((err) => {
  console.error("HYPERFRAMES_RENDER_FAILED:", err?.stack || err);
  process.exit(1);
});
